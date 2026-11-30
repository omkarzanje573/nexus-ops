import { Router } from 'express';
import Maintenance from '../../models/Maintenance.js';
import Asset from '../../models/Asset.js';
import Membership from '../../models/Membership.js';
import { authenticate, requireOrganization, requireModule, requireRole } from '../core/auth.js';
import { recordAudit } from '../core/audit.js';
import { nextNumber } from '../core/sequence.js';
import { AppError } from '../utils/AppError.js';

const router = Router();
const asyncRoute = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const ensureWritable = (req) => { if (['auditor', 'viewer'].includes(req.membership.role)) throw new AppError('Your workspace role is read-only', 403, 'FORBIDDEN'); };
const orgWide = ['owner', 'ceo', 'admin', 'manager', 'operations_manager', 'asset_manager', 'auditor', 'viewer'];
const maintenanceScope = async (req) => {
  const organization = req.organization._id;
  if (orgWide.includes(req.membership.role)) return { organization };
  if (['department_manager', 'supervisor'].includes(req.membership.role) && req.membership.department) {
    const assetIds = await Asset.find({ organization, department: req.membership.department }).distinct('_id');
    return { organization, $or: [{ assignedTo: req.user._id }, { asset: { $in: assetIds } }] };
  }
  return { organization, assignedTo: req.user._id };
};
router.use(authenticate, requireOrganization, requireModule('maintenance'));
router.get('/', asyncRoute(async (req, res) => {
  const filter = await maintenanceScope(req);
  if (req.query.status) filter.status = req.query.status;
  const items = await Maintenance.find(filter).sort({ dueAt: 1 }).limit(200).populate('asset', 'code name').populate('assignedTo', 'name');
  res.json({ success: true, data: items });
}));
router.post('/', requireRole('owner', 'admin', 'manager'), asyncRoute(async (req, res) => {
  const { title, asset: assetId, dueAt } = req.body;
  if (!String(title || '').trim() || !assetId || !dueAt || Number.isNaN(Date.parse(dueAt))) throw new AppError('Title, asset, and a valid due date are required', 400, 'VALIDATION_ERROR');
  const asset = await Asset.findOne({ _id: assetId, organization: req.organization._id });
  if (!asset) throw new AppError('Asset was not found in this organization', 400, 'INVALID_RELATION');
  if (req.body.assignedTo && !(await Membership.exists({ organization: req.organization._id, user: req.body.assignedTo, active: true }))) throw new AppError('Assignee must be an active organization member', 400, 'INVALID_RELATION');
  const number = await nextNumber(req.organization._id, 'maintenance', Maintenance, 2000);
  const item = await Maintenance.create({ ...req.body, title: title.trim(), organization: req.organization._id, number, asset: asset._id, previousAssetStatus: asset.status, dueAt: new Date(dueAt), createdBy: req.user._id });
  if (asset.status !== 'retired') { asset.status = 'maintenance'; await asset.save(); }
  await recordAudit({ organization: req.organization._id, actor: req.user._id, action: 'maintenance.created', entityType: 'maintenance', entityId: item._id, summary: `Maintenance ${item.number} scheduled for ${asset.name}` });
  res.status(201).json({ success: true, data: item });
}));
router.patch('/:id', asyncRoute(async (req, res) => {
  ensureWritable(req);
  const item = await Maintenance.findOne({ _id: req.params.id, ...await maintenanceScope(req) });
  if (!item) throw new AppError('Maintenance record not found', 404, 'NOT_FOUND');
  const role = req.membership.role;
  const canManage = ['owner', 'ceo', 'admin', 'manager', 'operations_manager', 'department_manager', 'supervisor', 'asset_manager'].includes(role);
  if (!canManage && String(item.assignedTo || '') !== String(req.user._id)) throw new AppError('You may only update work assigned to you', 403, 'FORBIDDEN');
  const changes = Object.fromEntries(Object.entries(req.body).filter(([key]) => ['title', 'description', 'type', 'priority', 'dueAt', 'assignedTo'].includes(key)));
  if (changes.dueAt) changes.dueAt = new Date(changes.dueAt);
  if (changes.assignedTo && !canManage) throw new AppError('Only managers can assign maintenance work', 403, 'FORBIDDEN');
  Object.assign(item, changes);
  await item.save();
  res.json({ success: true, data: item });
}));
router.post('/:id/start', asyncRoute(async (req, res) => {
  ensureWritable(req);
  const item = await Maintenance.findOne({ _id: req.params.id, ...await maintenanceScope(req) });
  if (!item) throw new AppError('Maintenance record not found', 404, 'NOT_FOUND');
  if (!['owner', 'ceo', 'admin', 'manager', 'operations_manager', 'department_manager', 'supervisor', 'asset_manager'].includes(req.membership.role) && String(item.assignedTo || '') !== String(req.user._id)) throw new AppError('You may only start work assigned to you', 403, 'FORBIDDEN');
  if (item.status !== 'scheduled') throw new AppError('Only scheduled work can be started', 409, 'INVALID_TRANSITION');
  item.status = 'in-progress'; await item.save();
  await recordAudit({ organization: req.organization._id, actor: req.user._id, action: 'maintenance.started', entityType: 'maintenance', entityId: item._id, summary: `Maintenance ${item.number} started` });
  res.json({ success: true, data: item });
}));
router.post('/:id/complete', asyncRoute(async (req, res) => {
  ensureWritable(req);
  const item = await Maintenance.findOne({ _id: req.params.id, ...await maintenanceScope(req) });
  if (!item) throw new AppError('Maintenance record not found', 404, 'NOT_FOUND');
  if (!['owner', 'ceo', 'admin', 'manager', 'operations_manager', 'department_manager', 'supervisor', 'asset_manager'].includes(req.membership.role) && String(item.assignedTo || '') !== String(req.user._id)) throw new AppError('You may only complete work assigned to you', 403, 'FORBIDDEN');
  if (!['scheduled', 'in-progress'].includes(item.status)) throw new AppError('This work cannot be completed from its current state', 409, 'INVALID_TRANSITION');
  item.status = 'completed'; item.completedAt = new Date(); await item.save();
  const asset = await Asset.findOne({ _id: item.asset, organization: req.organization._id });
  if (asset?.status === 'maintenance') { asset.status = item.previousAssetStatus && item.previousAssetStatus !== 'maintenance' ? item.previousAssetStatus : 'active'; await asset.save(); }
  await recordAudit({ organization: req.organization._id, actor: req.user._id, action: 'maintenance.completed', entityType: 'maintenance', entityId: item._id, summary: `Maintenance ${item.number} completed` });
  res.json({ success: true, data: item });
}));
export default router;
