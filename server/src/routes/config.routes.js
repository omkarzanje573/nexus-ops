import { Router } from 'express';
import Organization from '../../models/Organization.js';
import SlaPolicy from '../../models/SlaPolicy.js';
import AuditLog from '../../models/AuditLog.js';
import Membership from '../../models/Membership.js';
import { authenticate, requireOrganization, requireModule, requireRole } from '../core/auth.js';
import { industryProfiles } from '../config/industryProfiles.js';
import { AppError } from '../utils/AppError.js';

const router = Router();
const asyncRoute = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
router.use(authenticate, requireOrganization);
router.get('/settings', asyncRoute(async (req, res) => res.json({ success: true, data: req.organization })));
router.patch('/settings', requireRole('owner', 'admin'), asyncRoute(async (req, res) => {
  const allowed = ['name', 'size', 'country', 'timeZone', 'locale', 'currency'];
  const changes = Object.fromEntries(Object.entries(req.body).filter(([key]) => allowed.includes(key)));
  const updated = await Organization.findOneAndUpdate({ _id: req.organization._id }, { $set: changes, $inc: { configVersion: 1 } }, { new: true, runValidators: true });
  res.json({ success: true, data: updated });
}));
router.patch('/settings/modules', requireRole('owner', 'admin'), asyncRoute(async (req, res) => {
  const allowed = ['assets', 'incidents', 'maintenance', 'bookings', 'workforce', 'projects', 'analytics', 'workflows', 'audit'];
  if (!Array.isArray(req.body.modules) || req.body.modules.some((module) => !allowed.includes(module))) throw new AppError('Modules must be a list of supported module identifiers', 400, 'VALIDATION_ERROR');
  const organization = await Organization.findOneAndUpdate({ _id: req.organization._id }, { $set: { modules: [...new Set(req.body.modules)] }, $inc: { configVersion: 1 } }, { new: true });
  res.json({ success: true, data: organization });
}));
router.patch('/settings/industry', requireRole('owner', 'admin'), asyncRoute(async (req, res) => {
  const profile = industryProfiles[req.body.industry];
  if (!profile) throw new AppError('Select a supported industry profile', 400, 'VALIDATION_ERROR');
  const organization = await Organization.findOneAndUpdate({ _id: req.organization._id }, { $set: { industry: req.body.industry, assetCategories: profile.assetCategories, incidentCategories: profile.incidentCategories }, $inc: { configVersion: 1 } }, { new: true });
  res.json({ success: true, data: { organization, recommendedProfile: profile } });
}));
router.patch('/settings/categories', requireRole('owner', 'admin'), asyncRoute(async (req, res) => {
  const clean = (items) => Array.isArray(items) ? [...new Set(items.map((value) => String(value).trim()).filter(Boolean))].slice(0, 100) : null;
  const assetCategories = clean(req.body.assetCategories); const incidentCategories = clean(req.body.incidentCategories);
  if (!assetCategories || !incidentCategories) throw new AppError('Both category lists must be provided as arrays', 400, 'VALIDATION_ERROR');
  const organization = await Organization.findOneAndUpdate({ _id: req.organization._id }, { $set: { assetCategories, incidentCategories }, $inc: { configVersion: 1 } }, { new: true });
  res.json({ success: true, data: organization });
}));
router.get('/sla-policies', requireModule('incidents'), asyncRoute(async (req, res) => res.json({ success: true, data: await SlaPolicy.find({ organization: req.organization._id }).sort({ priority: 1 }) })));
router.post('/sla-policies', requireModule('incidents'), requireRole('owner', 'admin', 'manager'), asyncRoute(async (req, res) => {
  const { name, priority, responseMinutes, resolutionMinutes } = req.body;
  if (!String(name || '').trim() || !['P1', 'P2', 'P3', 'P4'].includes(priority) || !Number.isInteger(responseMinutes) || !Number.isInteger(resolutionMinutes) || responseMinutes < 1 || resolutionMinutes < responseMinutes) throw new AppError('Provide a name, valid priority, and valid response/resolution minutes', 400, 'VALIDATION_ERROR');
  const policy = await SlaPolicy.findOneAndUpdate({ organization: req.organization._id, priority }, { $set: { name: name.trim(), responseMinutes, resolutionMinutes, active: true } }, { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true });
  res.status(201).json({ success: true, data: policy });
}));
router.patch('/sla-policies/:id', requireModule('incidents'), requireRole('owner', 'admin', 'manager'), asyncRoute(async (req, res) => {
  const changes = Object.fromEntries(Object.entries(req.body).filter(([key]) => ['name', 'responseMinutes', 'resolutionMinutes', 'active'].includes(key)));
  const policy = await SlaPolicy.findOneAndUpdate({ _id: req.params.id, organization: req.organization._id }, changes, { new: true, runValidators: true });
  if (!policy) throw new AppError('SLA policy not found', 404, 'NOT_FOUND');
  res.json({ success: true, data: policy });
}));
router.get('/audit', requireModule('audit'), asyncRoute(async (req, res) => {
  const page = Math.max(1, Math.min(10000, Number.parseInt(req.query.page, 10) || 1));
  const limit = Math.max(1, Math.min(100, Number.parseInt(req.query.limit, 10) || 25));
  const filter = { organization: req.organization._id };
  if (['department_manager', 'supervisor'].includes(req.membership.role)) {
    const userIds = req.membership.department ? await Membership.find({ organization: req.organization._id, department: req.membership.department, active: true }).distinct('user') : [req.user._id];
    filter.actor = { $in: userIds };
  } else if (!['owner', 'ceo', 'admin', 'manager', 'operations_manager', 'asset_manager', 'auditor', 'viewer'].includes(req.membership.role)) filter.actor = req.user._id;
  const [items, total] = await Promise.all([
    AuditLog.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).populate('actor', 'name email'),
    AuditLog.countDocuments(filter),
  ]);
  res.json({ success: true, data: { items, pagination: { page, limit, total, pages: Math.ceil(total / limit) } } });
}));
export default router;
