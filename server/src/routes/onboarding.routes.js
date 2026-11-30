import { Router } from 'express';
import Onboarding from '../../models/Onboarding.js';
import Employee from '../../models/Employee.js';
import Membership from '../../models/Membership.js';
import { authenticate, requireOrganization, requireRole } from '../core/auth.js';
import { recordAudit } from '../core/audit.js';
import { AppError } from '../utils/AppError.js';

const router = Router();
const asyncRoute = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const managers = ['owner', 'ceo', 'admin', 'hr_manager', 'manager', 'operations_manager', 'department_manager', 'supervisor'];
const scope = (req) => ['manager', 'operations_manager', 'department_manager', 'supervisor'].includes(req.membership.role) ? (req.membership.department ? { organization: req.organization._id, department: req.membership.department } : { organization: req.organization._id, _id: null }) : { organization: req.organization._id };
router.use(authenticate, requireOrganization);
router.use((req, res, next) => req.membership?.role === 'asset_manager'
  ? next(new AppError('Onboarding requires HR or manager authorization', 403, 'FORBIDDEN'))
  : next());
router.get('/', requireRole(...managers), asyncRoute(async (req, res) => {
  const employees = await Employee.find(scope(req)).select('_id fullName email department').lean();
  const rows = await Onboarding.find({ organization: req.organization._id, employee: { $in: employees.map((item) => item._id) } }).populate('employee', 'fullName email role department joiningDate').populate('mentor', 'name email').sort({ updatedAt: -1 });
  const employeeIds = new Set(rows.map((item) => String(item.employee?._id)));
  res.json({ success: true, data: [...rows, ...employees.filter((item) => !employeeIds.has(String(item._id))).map((employee) => ({ employee, status: 'not-started', checklist: [] }))] });
}));
router.get('/:id', requireRole(...managers), asyncRoute(async (req, res) => {
  const row = await Onboarding.findOne({ _id: req.params.id, organization: req.organization._id }).populate('employee', 'fullName email role department joiningDate').populate('mentor', 'name email');
  if (!row || (['manager', 'operations_manager', 'department_manager', 'supervisor'].includes(req.membership.role) && String(row.employee?.department || '') !== String(req.membership.department || ''))) throw new AppError('Onboarding record not found in your permitted scope', 404, 'NOT_FOUND');
  res.json({ success: true, data: row });
}));
router.post('/', requireRole(...managers), asyncRoute(async (req, res) => {
  const employee = await Employee.findOne({ _id: req.body.employee, ...scope(req) });
  if (!employee) throw new AppError('Employee not found in your permitted scope', 404, 'NOT_FOUND');
  const checklist = Array.isArray(req.body.checklist) ? req.body.checklist.slice(0, 50).map((item) => ({ title: String(item.title || '').trim(), assignedTo: item.assignedTo || req.user._id, dueAt: item.dueAt || undefined })).filter((item) => item.title) : [];
  const row = await Onboarding.findOneAndUpdate({ organization: req.organization._id, employee: employee._id }, { $setOnInsert: { organization: req.organization._id, employee: employee._id, createdBy: req.user._id, checklist, mentor: req.body.mentor, status: 'in-progress', startedAt: new Date() } }, { new: true, upsert: true, runValidators: true }).populate('employee', 'fullName email role department joiningDate');
  await recordAudit({ organization: req.organization._id, actor: req.user._id, action: 'onboarding.started', entityType: 'onboarding', entityId: row._id, summary: `Onboarding started for ${employee.fullName}` });
  res.status(201).json({ success: true, data: row });
}));
router.post('/:id/tasks', requireRole(...managers), asyncRoute(async (req, res) => {
  const row = await Onboarding.findOne({ _id: req.params.id, organization: req.organization._id }).populate('employee', 'department');
  if (!row || (['manager', 'operations_manager', 'department_manager', 'supervisor'].includes(req.membership.role) && String(row.employee?.department || '') !== String(req.membership.department || ''))) throw new AppError('Onboarding record not found in your permitted scope', 404, 'NOT_FOUND');
  const title = String(req.body.title || '').trim(); if (!title) throw new AppError('Checklist task title is required', 400, 'VALIDATION_ERROR');
  row.checklist.push({ title, assignedTo: req.body.assignedTo || req.user._id, dueAt: req.body.dueAt || undefined }); row.status = 'in-progress'; await row.save();
  res.status(201).json({ success: true, data: row });
}));
router.patch('/:id', requireRole(...managers), asyncRoute(async (req, res) => {
  const row = await Onboarding.findOne({ _id: req.params.id, organization: req.organization._id }).populate('employee', 'department');
  if (!row || (['manager', 'operations_manager', 'department_manager', 'supervisor'].includes(req.membership.role) && String(row.employee?.department || '') !== String(req.membership.department || ''))) throw new AppError('Onboarding record not found in your permitted scope', 404, 'NOT_FOUND');
  if (req.body.mentor !== undefined) {
    if (req.body.mentor && !(await Membership.exists({ organization: req.organization._id, user: req.body.mentor, active: true }))) throw new AppError('Mentor must be an active workspace member', 400, 'INVALID_RELATION');
    row.mentor = req.body.mentor || undefined;
  }
  await row.save(); res.json({ success: true, data: row });
}));
router.post('/:id/tasks/:taskId/complete', requireRole(...managers), asyncRoute(async (req, res) => {
  const row = await Onboarding.findOne({ _id: req.params.id, organization: req.organization._id }).populate('employee', 'department');
  if (!row || (['manager', 'operations_manager', 'department_manager', 'supervisor'].includes(req.membership.role) && String(row.employee?.department || '') !== String(req.membership.department || ''))) throw new AppError('Onboarding record not found in your permitted scope', 404, 'NOT_FOUND');
  const task = row.checklist.id(req.params.taskId); if (!task) throw new AppError('Onboarding task not found', 404, 'NOT_FOUND');
  task.status = 'completed'; task.completedAt = new Date();
  if (row.checklist.length && row.checklist.every((item) => item.status === 'completed')) { row.status = 'completed'; row.completedAt = new Date(); }
  await row.save(); res.json({ success: true, data: row });
}));
router.post('/:id/complete', requireRole('owner', 'admin', 'hr_manager', 'manager'), asyncRoute(async (req, res) => {
  const row = await Onboarding.findOne({ _id: req.params.id, organization: req.organization._id }).populate('employee', 'department');
  if (!row || (['manager', 'operations_manager', 'department_manager', 'supervisor'].includes(req.membership.role) && String(row.employee?.department || '') !== String(req.membership.department || ''))) throw new AppError('Onboarding record not found in your permitted scope', 404, 'NOT_FOUND');
  if (row.checklist.some((item) => item.status !== 'completed')) throw new AppError('Complete all onboarding checklist items first', 409, 'CHECKLIST_INCOMPLETE');
  row.status = 'completed'; row.completedAt = new Date(); await row.save();
  res.json({ success: true, data: row });
}));
export default router;
