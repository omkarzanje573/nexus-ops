import { Router } from 'express';
import Task from '../../models/Task.js';
import Membership from '../../models/Membership.js';
import Notification from '../../models/Notification.js';
import Department from '../../models/Department.js';
import Location from '../../models/Location.js';
import Asset from '../../models/Asset.js';
import Project from '../../models/Project.js';
import TaskAttachment from '../../models/TaskAttachment.js';
import { authenticate, requireOrganization, requireRole } from '../core/auth.js';
import { recordAudit } from '../core/audit.js';
import { AppError } from '../utils/AppError.js';

const router = Router();
const asyncRoute = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const managers = ['owner', 'admin', 'manager', 'ceo', 'operations_manager', 'department_manager', 'supervisor', 'asset_manager'];
const organizationManagers = ['owner', 'admin', 'ceo', 'manager', 'operations_manager', 'asset_manager'];
const readOnlyRoles = ['auditor', 'viewer'];
const ensureWritable = (req) => { if (readOnlyRoles.includes(req.membership.role)) throw new AppError('Your workspace role is read-only', 403, 'FORBIDDEN'); };
const taskScope = (membership, userId, orgId) => {
  if (organizationManagers.includes(membership.role)) return { organization: orgId };
  if (readOnlyRoles.includes(membership.role)) return { organization: orgId };
  if (['department_manager', 'supervisor'].includes(membership.role) && membership.department) return { organization: orgId, department: membership.department };
  return { organization: orgId, $or: [{ assignedTo: userId }, { collaborators: userId }] };
};
const validOrgRelation = async (Model, id, organization) => !id || Boolean(await Model.exists({ _id: id, organization }));
router.use(authenticate, requireOrganization);

router.get('/', asyncRoute(async (req, res) => {
  const filter = taskScope(req.membership, req.user._id, req.organization._id);
  if (req.query.assignedTo && organizationManagers.includes(req.membership.role)) filter.assignedTo = req.query.assignedTo;
  if (['pending', 'in-progress', 'blocked', 'review', 'completed'].includes(req.query.status)) filter.status = req.query.status;
  const tasks = await Task.find(filter).sort({ dueAt: 1, updatedAt: -1 }).limit(500).populate('assignedTo', 'name email').populate('assignedBy', 'name email').populate('department', 'name').populate('project', 'name status');
  res.json({ success: true, data: tasks });
}));

router.post('/', requireRole(...managers), asyncRoute(async (req, res) => {
  const title = String(req.body.title || '').trim();
  const assignedTo = String(req.body.assignedTo || '');
  if (title.length < 3 || title.length > 180 || !assignedTo) throw new AppError('Provide a task title and an active team member', 400, 'VALIDATION_ERROR');
  if (!(await Membership.exists({ organization: req.organization._id, user: assignedTo, active: true }))) throw new AppError('Assignee must be an active member of this workspace', 400, 'INVALID_RELATION');
  const dueAt = req.body.dueAt ? new Date(req.body.dueAt) : undefined;
  if (dueAt && Number.isNaN(dueAt.getTime())) throw new AppError('Choose a valid due date', 400, 'VALIDATION_ERROR');
  const assignee = await Membership.findOne({ organization: req.organization._id, user: assignedTo, active: true });
  const departmentId = req.body.department || assignee.department || req.membership.department;
  if (departmentId && !(await Department.exists({ _id: departmentId, organization: req.organization._id }))) throw new AppError('Department must belong to this organization', 400, 'INVALID_RELATION');
  if (['department_manager', 'supervisor'].includes(req.membership.role) && String(departmentId || '') !== String(req.membership.department || '')) throw new AppError('You can only assign work within your department', 403, 'FORBIDDEN');
  if (['department_manager', 'supervisor'].includes(req.membership.role) && String(assignee.department || '') !== String(req.membership.department || '')) throw new AppError('The assignee must belong to your department', 400, 'INVALID_RELATION');
  if (!(await validOrgRelation(Location, req.body.location, req.organization._id))) throw new AppError('Location must belong to this organization', 400, 'INVALID_RELATION');
  if (!(await validOrgRelation(Asset, req.body.asset, req.organization._id))) throw new AppError('Asset must belong to this organization', 400, 'INVALID_RELATION');
  const linkedProject = req.body.project ? await Project.findOne({ _id: req.body.project, organization: req.organization._id }) : null;
  if (req.body.project && !linkedProject) throw new AppError('Project must belong to this organization', 400, 'INVALID_RELATION');
  if (linkedProject?.department && String(linkedProject.department) !== String(departmentId || '')) throw new AppError('The task and project must use the same department', 400, 'INVALID_RELATION');
  const collaborators = Array.isArray(req.body.collaborators) ? [...new Set(req.body.collaborators.map(String))] : [];
  if (collaborators.length && await Membership.countDocuments({ organization: req.organization._id, user: { $in: collaborators }, active: true }) !== collaborators.length) throw new AppError('All collaborators must be active workspace members', 400, 'INVALID_RELATION');
  const checklist = Array.isArray(req.body.checklist) ? req.body.checklist.slice(0, 40).map((label) => ({ label: String(label).trim() })).filter((item) => item.label.length > 0 && item.label.length <= 300) : [];
  const task = await Task.create({ organization: req.organization._id, title, description: String(req.body.description || '').trim(), assignedTo, collaborators, assignedBy: req.user._id, department: departmentId, location: req.body.location, asset: req.body.asset, project: req.body.project, checklist, type: ['operational', 'maintenance', 'project', 'inspection', 'request'].includes(req.body.type) ? req.body.type : 'operational', priority: ['P1', 'P2', 'P3', 'P4'].includes(req.body.priority) ? req.body.priority : 'P3', dueAt, progressUpdates: [{ progress: 0, status: 'pending', workPerformed: 'Task assigned', createdBy: req.user._id }] });
  await Notification.insertMany([...new Set([assignedTo, ...collaborators])].map((user) => ({ organization: req.organization._id, user, type: 'task.assigned', title: 'New task assigned', message: title, entityType: 'task', entityId: task._id })));
  if (linkedProject) await Project.updateOne({ _id: linkedProject._id }, { $addToSet: { members: { $each: [assignedTo, ...collaborators] } } });
  await recordAudit({ organization: req.organization._id, actor: req.user._id, action: 'task.created', entityType: 'task', entityId: task._id, summary: `Task assigned: ${title}` });
  res.status(201).json({ success: true, data: await task.populate([{ path: 'assignedTo', select: 'name email' }, { path: 'assignedBy', select: 'name email' }, { path: 'department', select: 'name' }, { path: 'location', select: 'name type' }, { path: 'asset', select: 'name code' }]) });
}));

router.post('/:id/comments', asyncRoute(async (req, res) => {
  ensureWritable(req);
  const body = String(req.body.body || '').trim();
  if (!body || body.length > 3000) throw new AppError('Comment must contain 1 to 3000 characters', 400, 'VALIDATION_ERROR');
  const task = await Task.findOne({ _id: req.params.id, ...taskScope(req.membership, req.user._id, req.organization._id) });
  if (!task) throw new AppError('Task not found', 404, 'NOT_FOUND');
  task.comments.push({ body, author: req.user._id });
  await task.save();
  await recordAudit({ organization: req.organization._id, actor: req.user._id, action: 'task.comment.added', entityType: 'task', entityId: task._id, summary: `Comment added to ${task.title}` });
  res.status(201).json({ success: true, data: await task.populate('comments.author', 'name email') });
}));

router.patch('/:id/checklist/:itemId', asyncRoute(async (req, res) => {
  ensureWritable(req);
  if (typeof req.body.completed !== 'boolean') throw new AppError('Checklist completion must be true or false', 400, 'VALIDATION_ERROR');
  const task = await Task.findOne({ _id: req.params.id, ...taskScope(req.membership, req.user._id, req.organization._id) });
  if (!task) throw new AppError('Task not found', 404, 'NOT_FOUND');
  const item = task.checklist.id(req.params.itemId);
  if (!item) throw new AppError('Checklist item not found', 404, 'NOT_FOUND');
  item.completed = req.body.completed;
  item.completedBy = req.body.completed ? req.user._id : undefined;
  item.completedAt = req.body.completed ? new Date() : undefined;
  await task.save();
  await recordAudit({ organization: req.organization._id, actor: req.user._id, action: 'task.checklist.updated', entityType: 'task', entityId: task._id, summary: `${item.completed ? 'Completed' : 'Reopened'} checklist item for ${task.title}` });
  res.json({ success: true, data: await task.populate('checklist.completedBy', 'name email') });
}));

router.post('/:id/evidence', asyncRoute(async (req, res) => {
  ensureWritable(req);
  const name = String(req.body.name || '').trim();
  const url = String(req.body.url || '').trim();
  if (name.length < 2 || name.length > 180 || (url && (!/^https:\/\//i.test(url) || url.length > 2000))) throw new AppError('Provide an evidence name and a valid HTTPS link', 400, 'VALIDATION_ERROR');
  const task = await Task.findOne({ _id: req.params.id, ...taskScope(req.membership, req.user._id, req.organization._id) });
  if (!task) throw new AppError('Task not found', 404, 'NOT_FOUND');
  task.evidence.push({ name, url, note: String(req.body.note || '').trim().slice(0, 1000), addedBy: req.user._id });
  await task.save();
  await recordAudit({ organization: req.organization._id, actor: req.user._id, action: 'task.evidence.added', entityType: 'task', entityId: task._id, summary: `Evidence added to ${task.title}` });
  res.status(201).json({ success: true, data: await task.populate('evidence.addedBy', 'name email') });
}));

router.post('/:id/attachments', asyncRoute(async (req, res) => {
  ensureWritable(req);
  const task = await Task.findOne({ _id: req.params.id, ...taskScope(req.membership, req.user._id, req.organization._id) });
  if (!task) throw new AppError('Task not found', 404, 'NOT_FOUND');
  const name = String(req.body.name || '').trim().replace(/[\r\n"\\/]/g, '').slice(0, 180);
  const match = /^data:(application\/pdf|image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(req.body.dataUrl || ''));
  if (name.length < 2 || !match) throw new AppError('Attach a PDF, PNG, JPEG, or WebP file', 400, 'INVALID_ATTACHMENT');
  const data = Buffer.from(match[2], 'base64');
  if (!data.length || data.length > 1024 * 1024) throw new AppError('Attachments must be no larger than 1 MB', 413, 'ATTACHMENT_TOO_LARGE');
  const attachment = await TaskAttachment.create({ organization: req.organization._id, task: task._id, name, mimeType: match[1], size: data.length, data, uploadedBy: req.user._id });
  task.attachments.push({ attachment: attachment._id, name, mimeType: attachment.mimeType, size: attachment.size, uploadedBy: req.user._id });
  await task.save();
  await recordAudit({ organization: req.organization._id, actor: req.user._id, action: 'task.attachment.added', entityType: 'task', entityId: task._id, summary: `Attachment added to ${task.title}` });
  res.status(201).json({ success: true, data: await task.populate('attachments.uploadedBy', 'name email') });
}));

router.get('/:id/attachments/:attachmentId', asyncRoute(async (req, res) => {
  const task = await Task.findOne({ _id: req.params.id, ...taskScope(req.membership, req.user._id, req.organization._id) }).select('_id');
  if (!task) throw new AppError('Task not found', 404, 'NOT_FOUND');
  const attachment = await TaskAttachment.findOne({ _id: req.params.attachmentId, organization: req.organization._id, task: task._id }).select('+data');
  if (!attachment) throw new AppError('Attachment not found', 404, 'NOT_FOUND');
  const safeName = encodeURIComponent(attachment.name.replace(/[\r\n"\\/]/g, '_'));
  res.set({ 'Content-Type': attachment.mimeType, 'Content-Length': String(attachment.size), 'Content-Disposition': `attachment; filename*=UTF-8''${safeName}`, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-store' });
  res.send(attachment.data);
}));

router.patch('/:id', asyncRoute(async (req, res) => {
  ensureWritable(req);
  const task = await Task.findOne({ _id: req.params.id, ...taskScope(req.membership, req.user._id, req.organization._id) });
  if (!task) throw new AppError('Task not found', 404, 'NOT_FOUND');
  const isManager = managers.includes(req.membership.role);
  const isAssignee = String(task.assignedTo) === String(req.user._id) || task.collaborators.some((userId) => String(userId) === String(req.user._id));
  const previousAssignee = String(task.assignedTo);
  if (!isManager && !isAssignee) throw new AppError('You may only update tasks assigned to you', 403, 'FORBIDDEN');

  if (!isManager) {
    const allowed = ['status', 'completionNote', 'progress', 'workPerformed', 'blocker'];
    if (Object.keys(req.body).some((key) => !allowed.includes(key))) throw new AppError('Team members can only submit work progress and status updates', 403, 'FORBIDDEN');
    const transitions = { pending: ['in-progress', 'blocked'], 'in-progress': ['blocked', 'review'], blocked: ['in-progress', 'review'], review: [], completed: [] };
    if (!transitions[task.status]?.includes(req.body.status)) throw new AppError('Use the allowed task workflow: start, report a blocker, or submit completed work for review.', 409, 'INVALID_TRANSITION');
    const status = req.body.status;
    const progress = req.body.progress === undefined ? (status === 'review' ? 100 : (status === 'in-progress' ? Math.max(task.reportedProgress || 0, 1) : task.reportedProgress || 0)) : Number(req.body.progress);
    if (!Number.isInteger(progress) || progress < 0 || progress > 100 || (status === 'review' && progress !== 100) || (status === 'in-progress' && progress > 99)) throw new AppError('Progress must be 0–99 while working and 100 when submitted for review', 400, 'VALIDATION_ERROR');
    const workPerformed = String(req.body.workPerformed ?? req.body.completionNote ?? '').trim().slice(0, 3000);
    const blocker = String(req.body.blocker || '').trim().slice(0, 1000);
    if (status === 'review' && workPerformed.length < 3) throw new AppError('Add a completion summary before submitting this task for review', 400, 'VALIDATION_ERROR');
    if (status === 'review' && task.checklist.some((item) => !item.completed)) throw new AppError('Complete every checklist item before submitting this task for review', 409, 'CHECKLIST_INCOMPLETE');
    if (status === 'blocked' && blocker.length < 3) throw new AppError('Describe what is blocking this task', 400, 'VALIDATION_ERROR');
    task.status = status;
    task.reportedProgress = progress;
    task.completionNote = workPerformed;
    task.progressUpdates.push({ progress, status, workPerformed, blocker, createdBy: req.user._id });
    if (status === 'review') task.completedAt = undefined;
  } else {
    if (req.body.title !== undefined) {
      const title = String(req.body.title).trim();
      if (title.length < 3 || title.length > 180) throw new AppError('Task title must be between 3 and 180 characters', 400, 'VALIDATION_ERROR');
      task.title = title;
    }
    if (req.body.description !== undefined) task.description = String(req.body.description).trim().slice(0, 5000);
    if (req.body.priority !== undefined) {
      if (!['P1', 'P2', 'P3', 'P4'].includes(req.body.priority)) throw new AppError('Choose a valid task priority', 400, 'VALIDATION_ERROR');
      task.priority = req.body.priority;
    }
    if (req.body.assignedTo !== undefined) {
      const newAssignee = await Membership.findOne({ organization: req.organization._id, user: req.body.assignedTo, active: true });
      if (!newAssignee) throw new AppError('Assignee must be an active member of this workspace', 400, 'INVALID_RELATION');
      if (['department_manager', 'supervisor'].includes(req.membership.role) && String(newAssignee.department || '') !== String(req.membership.department || '')) throw new AppError('The assignee must belong to your department', 400, 'INVALID_RELATION');
      task.assignedTo = req.body.assignedTo;
    }
    if (req.body.dueAt !== undefined) {
      const dueAt = req.body.dueAt ? new Date(req.body.dueAt) : null;
      if (dueAt && Number.isNaN(dueAt.getTime())) throw new AppError('Choose a valid due date', 400, 'VALIDATION_ERROR');
      task.dueAt = dueAt;
    }
    if (req.body.status !== undefined) {
      if (task.status === 'review' && !['completed', 'in-progress'].includes(req.body.status)) throw new AppError('Review submissions can only be approved or returned for correction', 409, 'INVALID_TRANSITION');
      if (req.body.status === 'review' && task.status !== 'review') throw new AppError('Only the assignee can submit work for review', 403, 'FORBIDDEN');
      if (req.body.status === 'completed' && task.status !== 'review') throw new AppError('Submit work for review before approving completion', 409, 'INVALID_TRANSITION');
      if (req.body.status === 'completed' && String(task.assignedTo) === String(req.user._id)) throw new AppError('You cannot verify your own task completion', 403, 'FORBIDDEN');
      if (!['pending', 'in-progress', 'blocked', 'review', 'completed'].includes(req.body.status)) throw new AppError('Choose a valid task status', 400, 'VALIDATION_ERROR');
      task.status = req.body.status;
      task.progressUpdates.push({ progress: req.body.status === 'completed' ? 100 : Math.min(task.reportedProgress || 0, 99), status: req.body.status, workPerformed: req.body.status === 'in-progress' ? String(req.body.reviewNote || 'Work returned to assignee').trim().slice(0, 3000) : String(req.body.completionNote || '').trim().slice(0, 3000), createdBy: req.user._id });
      if (req.body.status === 'completed') {
        task.completedAt = new Date(); task.verifiedProgress = 100; task.reviewedBy = req.user._id; task.reviewedAt = new Date();
      } else if (req.body.status === 'in-progress') {
        task.completedAt = undefined; task.reviewNote = String(req.body.reviewNote || '').trim().slice(0, 2000); task.reviewedBy = req.user._id; task.reviewedAt = new Date(); task.verifiedProgress = Math.min(task.reportedProgress || 0, 99);
      } else task.completedAt = undefined;
    }
    if (req.body.completionNote !== undefined) task.completionNote = String(req.body.completionNote).trim().slice(0, 2000);
  }
  await task.save();
  if (previousAssignee !== String(task.assignedTo)) {
    await Notification.insertMany([...new Set([String(task.assignedTo), ...task.collaborators.map(String)])].map((user) => ({ organization: req.organization._id, user, type: 'task.assigned', title: 'Task assigned to you', message: task.title, entityType: 'task', entityId: task._id })));
  } else if (req.body.status) {
    const user = isManager ? task.assignedTo : task.assignedBy;
    await Notification.create({ organization: req.organization._id, user, type: `task.${task.status}`, title: `Task ${task.status.replace('-', ' ')}`, message: task.title, entityType: 'task', entityId: task._id });
  }
  await recordAudit({ organization: req.organization._id, actor: req.user._id, action: `task.${task.status}`, entityType: 'task', entityId: task._id, summary: `${task.title} · ${task.status}` });
  res.json({ success: true, data: await task.populate([{ path: 'assignedTo', select: 'name email' }, { path: 'assignedBy', select: 'name email' }]) });
}));

router.get('/team-progress', requireRole(...managers), asyncRoute(async (req, res) => {
  if (!['owner', 'ceo', 'admin', 'manager', 'operations_manager', 'department_manager', 'supervisor'].includes(req.membership.role)) throw new AppError('Team progress is not available for this role', 403, 'FORBIDDEN');
  const limited = ['department_manager', 'supervisor'].includes(req.membership.role);
  const memberFilter = { organization: req.organization._id, active: true };
  const taskMatch = { organization: req.organization._id };
  if (limited && req.membership.department) { memberFilter.department = req.membership.department; taskMatch.department = req.membership.department; }
  else if (limited) { memberFilter.user = req.user._id; taskMatch.assignedTo = req.user._id; }
  const members = await Membership.find(memberFilter).populate('user', 'name email').populate('department', 'name');
  const grouped = await Task.aggregate([{ $match: taskMatch }, { $group: { _id: '$assignedTo', total: { $sum: 1 }, completed: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } }, pending: { $sum: { $cond: [{ $eq: ['$status', 'pending'] }, 1, 0] } }, inProgress: { $sum: { $cond: [{ $eq: ['$status', 'in-progress'] }, 1, 0] } }, blocked: { $sum: { $cond: [{ $eq: ['$status', 'blocked'] }, 1, 0] } }, review: { $sum: { $cond: [{ $eq: ['$status', 'review'] }, 1, 0] } } } }]);
  const totals = new Map(grouped.map((row) => [String(row._id), row]));
  const progress = members.map((member) => {
    const work = totals.get(String(member.user._id)) || { total: 0, completed: 0, pending: 0, inProgress: 0, blocked: 0, review: 0 };
    return { membershipId: member._id, userId: member.user._id, name: member.user.name, email: member.user.email, role: member.role, departmentId: member.department?._id || null, departmentName: member.department?.name || 'Unassigned', total: work.total, completed: work.completed, pending: work.pending, inProgress: work.inProgress, blocked: work.blocked, review: work.review, completionRate: work.total ? Math.round((work.completed / work.total) * 100) : 0 };
  });
  res.json({ success: true, data: progress });
}));

router.get('/:id', asyncRoute(async (req, res) => {
  const task = await Task.findOne({ _id: req.params.id, ...taskScope(req.membership, req.user._id, req.organization._id) })
    .populate('assignedTo', 'name email').populate('collaborators', 'name email').populate('assignedBy', 'name email')
    .populate('department', 'name').populate('location', 'name type').populate('asset', 'name code')
    .populate('progressUpdates.createdBy', 'name email').populate('checklist.completedBy', 'name email')
    .populate('comments.author', 'name email').populate('evidence.addedBy', 'name email').populate('attachments.uploadedBy', 'name email').populate('reviewedBy', 'name email');
  if (!task) throw new AppError('Task not found', 404, 'NOT_FOUND');
  res.json({ success: true, data: task });
}));

router.get('/team/:userId', requireRole(...managers), asyncRoute(async (req, res) => {
  const membership = await Membership.findOne({ organization: req.organization._id, user: req.params.userId, active: true }).populate('user', 'name email createdAt');
  if (!membership) throw new AppError('Active team member not found', 404, 'NOT_FOUND');
  if (['department_manager', 'supervisor'].includes(req.membership.role) && String(membership.department || '') !== String(req.membership.department || '')) throw new AppError('This team member is outside your department scope', 403, 'FORBIDDEN');
  const tasks = await Task.find({ organization: req.organization._id, department: membership.department, assignedTo: membership.user._id }).sort({ dueAt: 1, updatedAt: -1 }).populate('assignedBy', 'name email');
  const total = tasks.length;
  const completed = tasks.filter((task) => task.status === 'completed').length;
  res.json({ success: true, data: { member: { id: membership.user.id, name: membership.user.name, email: membership.user.email, role: membership.role, department: membership.department, skills: membership.skills, joinedAt: membership.createdAt }, tasks, progress: { total, completed, pending: tasks.filter((task) => task.status === 'pending').length, inProgress: tasks.filter((task) => task.status === 'in-progress').length, completionRate: total ? Math.round((completed / total) * 100) : 0 } } });
}));

export default router;
