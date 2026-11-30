import { Router } from 'express';
import Project from '../../models/Project.js';
import Task from '../../models/Task.js';
import Membership from '../../models/Membership.js';
import Department from '../../models/Department.js';
import { authenticate, requireOrganization, requireRole, requireModule } from '../core/auth.js';
import { recordAudit } from '../core/audit.js';
import { AppError } from '../utils/AppError.js';

const router = Router();
const asyncRoute = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const managers = ['owner', 'ceo', 'admin', 'manager', 'operations_manager', 'department_manager', 'supervisor'];
const orgManagers = ['owner', 'ceo', 'admin', 'manager', 'operations_manager'];
const scope = (req) => {
  const filter = { organization: req.organization._id };
  if (orgManagers.includes(req.membership.role) || ['auditor', 'viewer'].includes(req.membership.role)) return filter;
  if (['department_manager', 'supervisor'].includes(req.membership.role) && req.membership.department) return { ...filter, department: req.membership.department };
  return { ...filter, members: req.user._id };
};
const cleanDate = (value, label) => {
  if (!value) return undefined;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw new AppError(`Choose a valid ${label}`, 400, 'VALIDATION_ERROR');
  return date;
};

router.use(authenticate, requireOrganization, requireModule('projects'));
router.get('/', asyncRoute(async (req, res) => {
  const projects = await Project.find(scope(req)).sort({ dueAt: 1, updatedAt: -1 }).limit(300).populate('owner', 'name email').populate('department', 'name').populate('members', 'name email').lean();
  const ids = projects.map((project) => project._id);
  const taskStats = await Task.aggregate([{ $match: { organization: req.organization._id, project: { $in: ids } } }, { $group: { _id: '$project', total: { $sum: 1 }, completed: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } } } }]);
  const stats = new Map(taskStats.map((row) => [String(row._id), row]));
  res.json({ success: true, data: projects.map((project) => ({ ...project, taskStats: stats.get(String(project._id)) || { total: 0, completed: 0 } })) });
}));
router.post('/', requireRole(...managers), asyncRoute(async (req, res) => {
  const name = String(req.body.name || '').trim();
  if (name.length < 3 || name.length > 180) throw new AppError('Project name must be between 3 and 180 characters', 400, 'VALIDATION_ERROR');
  const department = req.body.department || req.membership.department;
  if (department && !(await Department.exists({ _id: department, organization: req.organization._id }))) throw new AppError('Department must belong to this organization', 400, 'INVALID_RELATION');
  if (['department_manager', 'supervisor'].includes(req.membership.role) && String(department || '') !== String(req.membership.department || '')) throw new AppError('You can only create projects in your department', 403, 'FORBIDDEN');
  const memberIds = Array.isArray(req.body.members) ? [...new Set(req.body.members.map(String))] : [];
  if (memberIds.length && await Membership.countDocuments({ organization: req.organization._id, user: { $in: memberIds }, active: true }) !== memberIds.length) throw new AppError('Project members must be active workspace members', 400, 'INVALID_RELATION');
  const startAt = cleanDate(req.body.startAt, 'start date'); const dueAt = cleanDate(req.body.dueAt, 'due date');
  if (startAt && dueAt && dueAt < startAt) throw new AppError('Project due date must be after its start date', 400, 'VALIDATION_ERROR');
  const project = await Project.create({ organization: req.organization._id, name, description: String(req.body.description || '').trim(), department, owner: req.user._id, members: [...new Set([req.user.id, ...memberIds])], startAt, dueAt, status: 'planning' });
  await recordAudit({ organization: req.organization._id, actor: req.user._id, action: 'project.created', entityType: 'project', entityId: project._id, summary: `Project created: ${name}` });
  res.status(201).json({ success: true, data: project });
}));
router.get('/:id', asyncRoute(async (req, res) => {
  const project = await Project.findOne({ _id: req.params.id, ...scope(req) }).populate('owner', 'name email').populate('department', 'name').populate('members', 'name email');
  if (!project) throw new AppError('Project not found', 404, 'NOT_FOUND');
  const tasks = await Task.find({ organization: req.organization._id, project: project._id }).sort({ dueAt: 1 }).populate('assignedTo', 'name email');
  res.json({ success: true, data: { project, tasks } });
}));
router.patch('/:id', requireRole(...managers), asyncRoute(async (req, res) => {
  const project = await Project.findOne({ _id: req.params.id, ...scope(req) });
  if (!project) throw new AppError('Project not found', 404, 'NOT_FOUND');
  const allowed = ['name', 'description', 'status', 'dueAt'];
  for (const key of allowed) if (req.body[key] !== undefined) project[key] = key === 'name' || key === 'description' ? String(req.body[key]).trim() : key === 'dueAt' ? cleanDate(req.body[key], 'due date') : req.body[key];
  if (req.body.status && !['planning', 'active', 'on-hold', 'completed', 'cancelled'].includes(req.body.status)) throw new AppError('Choose a valid project status', 400, 'VALIDATION_ERROR');
  if (req.body.status === 'completed' && await Task.exists({ organization: req.organization._id, project: project._id, status: { $ne: 'completed' } })) throw new AppError('Complete or cancel every project task before closing the project', 409, 'PROJECT_TASKS_OPEN');
  await project.save();
  await recordAudit({ organization: req.organization._id, actor: req.user._id, action: 'project.updated', entityType: 'project', entityId: project._id, summary: `Project updated: ${project.name}` });
  res.json({ success: true, data: project });
}));
export default router;
