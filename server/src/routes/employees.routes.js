import { Router } from 'express';
import Employee from '../../models/Employee.js';
import Membership from '../../models/Membership.js';
import Department from '../../models/Department.js';
import Location from '../../models/Location.js';
import Project from '../../models/Project.js';
import Asset from '../../models/Asset.js';
import Task from '../../models/Task.js';
import AuditLog from '../../models/AuditLog.js';
import { authenticate, requireOrganization, requireRole } from '../core/auth.js';
import { recordAudit } from '../core/audit.js';
import { AppError } from '../utils/AppError.js';

const router = Router();
const asyncRoute = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const scopeFilter = (req) => {
  const filter = { organization: req.organization._id };
  if (['manager', 'operations_manager', 'department_manager', 'supervisor'].includes(req.membership.role)) {
    if (req.membership.department) filter.department = req.membership.department;
    else filter._id = null;
  }
  return filter;
};
const leads = ['owner', 'ceo', 'admin', 'hr_manager', 'manager', 'operations_manager', 'department_manager', 'supervisor'];
const employeeQuery = async (req, id) => {
  const filter = { _id: id, ...scopeFilter(req) };
  if (!leads.includes(req.membership.role)) filter.user = req.user._id;
  const employee = await Employee.findOne(filter);
  if (!employee) throw new AppError('Employee not found in your permitted scope', 404, 'NOT_FOUND');
  return employee;
};

router.use(authenticate, requireOrganization);
router.use((req, res, next) => req.membership?.role === 'asset_manager'
  ? next(new AppError('Employee management requires HR or manager authorization', 403, 'FORBIDDEN'))
  : next());
router.get('/', asyncRoute(async (req, res) => {
  const filter = scopeFilter(req);
  if (!leads.includes(req.membership.role)) filter.user = req.user._id;
  res.json({ success: true, data: await Employee.find(filter).populate('department', 'name').populate('reportingManager supervisor', 'name email').populate('location', 'name').sort({ fullName: 1 }).limit(500) });
}));
router.get('/:id', asyncRoute(async (req, res) => {
  const employee = await employeeQuery(req, req.params.id);
  res.json({ success: true, data: await employee.populate('department reportingManager supervisor location projects assets', 'name email code type') });
}));
router.get('/:id/tasks', asyncRoute(async (req, res) => {
  const employee = await employeeQuery(req, req.params.id);
  if (!employee.user) return res.json({ success: true, data: [] });
  res.json({ success: true, data: await Task.find({ organization: req.organization._id, assignedTo: employee.user }).sort({ dueAt: 1 }).limit(300).populate('project', 'name').populate('department', 'name') });
}));
router.get('/:id/projects', asyncRoute(async (req, res) => {
  const employee = await employeeQuery(req, req.params.id);
  res.json({ success: true, data: await Project.find({ organization: req.organization._id, $or: [{ _id: { $in: employee.projects } }, ...(employee.user ? [{ members: employee.user }] : [])] }).sort({ updatedAt: -1 }) });
}));
router.get('/:id/progress', asyncRoute(async (req, res) => {
  const employee = await employeeQuery(req, req.params.id);
  const tasks = employee.user ? await Task.find({ organization: req.organization._id, assignedTo: employee.user }).select('status dueAt') : [];
  const completed = tasks.filter((task) => task.status === 'completed').length;
  res.json({ success: true, data: { total: tasks.length, completed, active: tasks.filter((task) => !['completed'].includes(task.status)).length, overdue: tasks.filter((task) => task.dueAt && task.dueAt < new Date() && task.status !== 'completed').length, completionRate: tasks.length ? Math.round((completed / tasks.length) * 100) : 0 } });
}));
router.get('/:id/assets', asyncRoute(async (req, res) => {
  const employee = await employeeQuery(req, req.params.id);
  res.json({ success: true, data: await Asset.find({ organization: req.organization._id, $or: [{ _id: { $in: employee.assets } }, ...(employee.user ? [{ assignedTo: employee.user }] : [])] }).sort({ name: 1 }) });
}));
router.get('/:id/activity', asyncRoute(async (req, res) => {
  const employee = await employeeQuery(req, req.params.id);
  if (!employee.user) return res.json({ success: true, data: [] });
  res.json({ success: true, data: await AuditLog.find({ organization: req.organization._id, actor: employee.user }).sort({ createdAt: -1 }).limit(100).select('action entityType summary createdAt') });
}));
router.post('/', requireRole('owner', 'admin', 'hr_manager', 'manager'), asyncRoute(async (req, res) => {
  const fullName = String(req.body.fullName || '').trim();
  const email = String(req.body.email || '').trim().toLowerCase();
  const role = req.body.role || 'employee';
  if (fullName.length < 2 || !/^\S+@\S+\.\S+$/.test(email)) throw new AppError('Provide a full name and valid email', 400, 'VALIDATION_ERROR');
  const managerScope = ['manager', 'operations_manager', 'department_manager', 'supervisor'].includes(req.membership.role);
  if (managerScope && role !== 'employee' && role !== 'technician') throw new AppError('Managers can create employee and technician records only', 403, 'FORBIDDEN');
  if (managerScope && !req.membership.department) throw new AppError('Your account needs a department assignment before you can create team records', 403, 'SCOPE_REQUIRED');
  const department = req.body.department || req.membership.department;
  if (managerScope && String(department || '') !== String(req.membership.department || '')) throw new AppError('You can only create a record inside your department', 403, 'FORBIDDEN');
  if (department && !(await Department.exists({ _id: department, organization: req.organization._id }))) throw new AppError('Department not found in this workspace', 400, 'INVALID_RELATION');
  for (const userId of [req.body.reportingManager, req.body.supervisor].filter(Boolean)) {
    const relation = await Membership.findOne({ organization: req.organization._id, user: userId, active: true }).select('department');
    if (!relation || (department && String(relation.department || '') !== String(department))) throw new AppError('Reporting manager and supervisor must be active members of the selected department', 400, 'INVALID_RELATION');
  }
  if (req.body.location && !(await Location.exists({ _id: req.body.location, organization: req.organization._id }))) throw new AppError('Location not found in this workspace', 400, 'INVALID_RELATION');
  const projects = Array.isArray(req.body.projects) ? [...new Set(req.body.projects.map(String))] : [];
  const projectFilter = { _id: { $in: projects }, organization: req.organization._id };
  if (managerScope) projectFilter.department = department;
  if (projects.length && await Project.countDocuments(projectFilter) !== projects.length) throw new AppError('One or more projects are outside your workspace or department scope', 400, 'INVALID_RELATION');
  const assets = Array.isArray(req.body.assets) ? [...new Set(req.body.assets.map(String))] : [];
  const assetFilter = { _id: { $in: assets }, organization: req.organization._id };
  if (managerScope) assetFilter.department = department;
  if (assets.length && await Asset.countDocuments(assetFilter) !== assets.length) throw new AppError('One or more assets are outside your workspace or department scope', 400, 'INVALID_RELATION');
  if (await Employee.exists({ organization: req.organization._id, email })) throw new AppError('An employee record already exists for this email', 409, 'EMPLOYEE_EXISTS');
  const employee = await Employee.create({ ...req.body, fullName, email, role, department, projects, assets, createdBy: req.user._id });
  await recordAudit({ organization: req.organization._id, actor: req.user._id, action: 'employee.created', entityType: 'employee', entityId: employee._id, summary: `Employee record created for ${email}` });
  res.status(201).json({ success: true, data: employee });
}));
router.patch('/:id', requireRole('owner', 'admin', 'hr_manager', 'manager'), asyncRoute(async (req, res) => {
  const employee = await Employee.findOne({ _id: req.params.id, ...scopeFilter(req) });
  if (!employee) throw new AppError('Employee not found in your permitted scope', 404, 'NOT_FOUND');
  const fields = ['fullName', 'phone', 'jobTitle', 'department', 'reportingManager', 'supervisor', 'location', 'joiningDate', 'employmentStatus', 'skills', 'qualifications', 'projects', 'assets'];
  for (const field of fields) if (req.body[field] !== undefined) employee[field] = req.body[field];
  if (employee.department && !(await Department.exists({ _id: employee.department, organization: req.organization._id }))) throw new AppError('Department not found in this workspace', 400, 'INVALID_RELATION');
  for (const userId of [employee.reportingManager, employee.supervisor].filter(Boolean)) {
    if (!(await Membership.exists({ organization: req.organization._id, user: userId, active: true, ...(employee.department ? { department: employee.department } : {}) }))) throw new AppError('Reporting manager and supervisor must be active members of the selected department', 400, 'INVALID_RELATION');
  }
  if (['manager', 'operations_manager', 'department_manager', 'supervisor'].includes(req.membership.role) && String(employee.department || '') !== String(req.membership.department || '')) throw new AppError('This employee is outside your department scope', 403, 'FORBIDDEN');
  await employee.save();
  res.json({ success: true, data: employee });
}));
router.post('/:id/deactivate', requireRole('owner', 'admin', 'hr_manager', 'manager'), asyncRoute(async (req, res) => {
  const employee = await Employee.findOne({ _id: req.params.id, ...scopeFilter(req) });
  if (!employee) throw new AppError('Employee not found in your permitted scope', 404, 'NOT_FOUND');
  employee.employmentStatus = 'inactive'; await employee.save();
  if (employee.user) await Membership.updateOne({ organization: req.organization._id, user: employee.user }, { active: false });
  await recordAudit({ organization: req.organization._id, actor: req.user._id, action: 'employee.deactivated', entityType: 'employee', entityId: employee._id, summary: `Employee ${employee.email} deactivated` });
  res.json({ success: true, data: employee });
}));
router.post('/:id/activate', requireRole('owner', 'admin', 'hr_manager', 'manager'), asyncRoute(async (req, res) => {
  const employee = await Employee.findOne({ _id: req.params.id, ...scopeFilter(req) });
  if (!employee) throw new AppError('Employee not found in your permitted scope', 404, 'NOT_FOUND');
  employee.employmentStatus = 'active'; await employee.save();
  if (employee.user) await Membership.updateOne({ organization: req.organization._id, user: employee.user }, { active: true });
  res.json({ success: true, data: employee });
}));
router.post('/:id/transfer', requireRole('owner', 'admin', 'hr_manager'), asyncRoute(async (req, res) => {
  const employee = await Employee.findOne({ _id: req.params.id, organization: req.organization._id });
  if (!employee) throw new AppError('Employee not found', 404, 'NOT_FOUND');
  if (!req.body.department || !(await Department.exists({ _id: req.body.department, organization: req.organization._id }))) throw new AppError('Select a department in this workspace', 400, 'INVALID_RELATION');
  employee.department = req.body.department; await employee.save();
  if (employee.user) await Membership.updateOne({ organization: req.organization._id, user: employee.user }, { department: req.body.department });
  await recordAudit({ organization: req.organization._id, actor: req.user._id, action: 'employee.transferred', entityType: 'employee', entityId: employee._id, summary: `Employee ${employee.email} transferred departments` });
  res.json({ success: true, data: employee });
}));

export default router;
