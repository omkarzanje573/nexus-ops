import crypto from 'crypto';
import { Router } from 'express';
import Resource from '../../models/Resource.js';
import Booking from '../../models/Booking.js';
import { authenticate, requireOrganization, requireModule, requireRole } from '../core/auth.js';
import { recordAudit } from '../core/audit.js';
import { AppError } from '../utils/AppError.js';

const router = Router();
const asyncRoute = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
router.use(authenticate, requireOrganization, requireModule('bookings'));
router.get('/', asyncRoute(async (req, res) => {
  const filter = { organization: req.organization._id };
  if (req.query.status) filter.status = req.query.status;
  const resources = await Resource.find(filter).sort({ name: 1 }).limit(200);
  res.json({ success: true, data: resources });
}));
router.post('/', requireRole('owner', 'admin', 'manager'), asyncRoute(async (req, res) => {
  const name = String(req.body.name || '').trim(); const type = String(req.body.type || '').trim();
  if (!name || !type) throw new AppError('Resource name and type are required', 400, 'VALIDATION_ERROR');
  const resource = await Resource.create({ ...req.body, name, type, organization: req.organization._id, createdBy: req.user._id });
  await recordAudit({ organization: req.organization._id, actor: req.user._id, action: 'resource.created', entityType: 'resource', entityId: resource._id, summary: `${resource.name} added to the resource register` });
  res.status(201).json({ success: true, data: resource });
}));
router.patch('/:id', requireRole('owner', 'admin', 'manager'), asyncRoute(async (req, res) => {
  const allowed = ['name', 'type', 'description', 'location', 'capacity', 'status', 'requiresApproval'];
  const changes = Object.fromEntries(Object.entries(req.body).filter(([key]) => allowed.includes(key)));
  const resource = await Resource.findOneAndUpdate({ _id: req.params.id, organization: req.organization._id }, changes, { new: true, runValidators: true });
  if (!resource) throw new AppError('Resource not found', 404, 'NOT_FOUND');
  res.json({ success: true, data: resource });
}));
router.get('/:id/availability', asyncRoute(async (req, res) => {
  const resource = await Resource.findOne({ _id: req.params.id, organization: req.organization._id });
  if (!resource) throw new AppError('Resource not found', 404, 'NOT_FOUND');
  const start = new Date(req.query.start); const end = new Date(req.query.end);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start >= end) throw new AppError('Provide a valid start and end time', 400, 'VALIDATION_ERROR');
  const bookings = await Booking.find({ organization: req.organization._id, resource: resource._id, status: { $in: ['pending', 'approved'] }, startAt: { $lt: end }, endAt: { $gt: start } }).select('startAt endAt status');
  res.json({ success: true, data: { available: resource.status === 'available' && bookings.length === 0, bookings } });
}));

const bookings = Router();
bookings.use(authenticate, requireOrganization, requireModule('bookings'));
bookings.get('/', asyncRoute(async (req, res) => {
  const filter = { organization: req.organization._id };
  if (!['owner', 'ceo', 'admin', 'manager', 'operations_manager', 'department_manager', 'supervisor', 'asset_manager', 'auditor', 'viewer'].includes(req.membership.role)) filter.bookedBy = req.user._id;
  else if (req.query.status) filter.status = req.query.status;
  const rows = await Booking.find(filter).sort({ startAt: -1 }).limit(200).populate('resource', 'name type location').populate('bookedBy', 'name email');
  res.json({ success: true, data: rows });
}));
bookings.post('/', asyncRoute(async (req, res) => {
  if (['auditor', 'viewer'].includes(req.membership.role)) throw new AppError('Your workspace role is read-only', 403, 'FORBIDDEN');
  const startAt = new Date(req.body.startAt); const endAt = new Date(req.body.endAt);
  if (!req.body.resource || !String(req.body.purpose || '').trim() || Number.isNaN(startAt.getTime()) || Number.isNaN(endAt.getTime()) || startAt >= endAt || startAt <= new Date()) throw new AppError('Choose a resource, a future start/end time, and a purpose', 400, 'VALIDATION_ERROR');
  const token = crypto.randomUUID(); const lockUntil = new Date(Date.now() + 20_000);
  const resource = await Resource.findOneAndUpdate({ _id: req.body.resource, organization: req.organization._id, status: 'available', $or: [{ bookingLockExpiresAt: { $exists: false } }, { bookingLockExpiresAt: { $lt: new Date() } }] }, { $set: { bookingLockToken: token, bookingLockExpiresAt: lockUntil } }, { new: true }).select('+bookingLockToken');
  if (!resource) throw new AppError('Resource is unavailable or being booked. Try again.', 409, 'RESOURCE_UNAVAILABLE');
  try {
    const conflict = await Booking.exists({ organization: req.organization._id, resource: resource._id, status: { $in: ['pending', 'approved'] }, startAt: { $lt: endAt }, endAt: { $gt: startAt } });
    if (conflict) throw new AppError('This resource is already booked during that time', 409, 'BOOKING_CONFLICT');
    const status = resource.requiresApproval ? 'pending' : 'approved';
    const booking = await Booking.create({ organization: req.organization._id, resource: resource._id, bookedBy: req.user._id, startAt, endAt, purpose: req.body.purpose.trim(), status });
    await recordAudit({ organization: req.organization._id, actor: req.user._id, action: 'booking.created', entityType: 'booking', entityId: booking._id, summary: `${resource.name} booked (${status})` });
    res.status(201).json({ success: true, data: await booking.populate('resource', 'name type location') });
  } finally {
    await Resource.updateOne({ _id: resource._id, organization: req.organization._id, bookingLockToken: token }, { $unset: { bookingLockToken: 1, bookingLockExpiresAt: 1 } });
  }
}));
bookings.post('/:id/:decision', asyncRoute(async (req, res) => {
  if (!['approve', 'reject', 'cancel'].includes(req.params.decision)) throw new AppError('Unsupported booking action', 404, 'NOT_FOUND');
  const booking = await Booking.findOne({ _id: req.params.id, organization: req.organization._id });
  if (!booking) throw new AppError('Booking not found', 404, 'NOT_FOUND');
  const canManage = ['owner', 'ceo', 'admin', 'manager', 'operations_manager', 'department_manager', 'supervisor', 'asset_manager'].includes(req.membership.role);
  if (['auditor', 'viewer'].includes(req.membership.role)) throw new AppError('Your workspace role is read-only', 403, 'FORBIDDEN');
  if (req.params.decision === 'cancel') {
    if (!canManage && String(booking.bookedBy) !== String(req.user._id)) throw new AppError('You cannot cancel this booking', 403, 'FORBIDDEN');
    if (!['pending', 'approved'].includes(booking.status)) throw new AppError('Booking is already closed', 409, 'INVALID_TRANSITION');
    booking.status = 'cancelled';
  } else {
    if (!canManage) throw new AppError('Only workspace managers can review bookings', 403, 'FORBIDDEN');
    if (booking.status !== 'pending') throw new AppError('Only pending bookings can be reviewed', 409, 'INVALID_TRANSITION');
    booking.status = req.params.decision === 'approve' ? 'approved' : 'rejected';
  }
  booking.reviewedBy = req.user._id; booking.reviewedAt = new Date(); await booking.save();
  await recordAudit({ organization: req.organization._id, actor: req.user._id, action: `booking.${booking.status}`, entityType: 'booking', entityId: booking._id, summary: `Booking ${booking.status}` });
  res.json({ success: true, data: booking });
}));

export { bookings as bookingRoutes };
export default router;
