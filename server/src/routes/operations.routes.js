import { Router } from 'express';
import Asset from '../../models/Asset.js';
import Incident from '../../models/Incident.js';
import Membership from '../../models/Membership.js';
import SlaPolicy from '../../models/SlaPolicy.js';
import Notification from '../../models/Notification.js';
import Location from '../../models/Location.js';
import Department from '../../models/Department.js';
import Maintenance from '../../models/Maintenance.js';
import Task from '../../models/Task.js';
import Project from '../../models/Project.js';
import Workflow from '../../models/Workflow.js';
import WorkflowInstance from '../../models/WorkflowInstance.js';
import { authenticate, requireOrganization, requireModule, requireRole } from '../core/auth.js';
import { recordAudit } from '../core/audit.js';
import { nextNumber } from '../core/sequence.js';
import { AppError } from '../utils/AppError.js';

const router = Router();
const asyncRoute = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const ensureWritable = (req) => { if (['auditor', 'viewer'].includes(req.membership.role)) throw new AppError('Your workspace role is read-only', 403, 'FORBIDDEN'); };
const orgWideOps = ['owner', 'ceo', 'admin', 'manager', 'operations_manager', 'asset_manager', 'auditor', 'viewer'];
const assetScope = (req) => {
  const filter = { organization: req.organization._id };
  if (orgWideOps.includes(req.membership.role)) return filter;
  if (['department_manager', 'supervisor'].includes(req.membership.role) && req.membership.department) return { ...filter, department: req.membership.department };
  return { ...filter, assignedTo: req.user._id };
};
const incidentScope = (req) => {
  const filter = { organization: req.organization._id };
  if (orgWideOps.includes(req.membership.role)) return filter;
  if (['department_manager', 'supervisor'].includes(req.membership.role) && req.membership.department) return { ...filter, department: req.membership.department };
  if (req.membership.role === 'technician') return { ...filter, assignedTo: req.user._id };
  return { ...filter, reporter: req.user._id };
};
router.use(authenticate, requireOrganization);

router.get('/assets', requireModule('assets'), asyncRoute(async (req, res) => {
  const filter = assetScope(req);
  if (req.query.status) filter.status = req.query.status;
  if (req.query.search) {
    const search = escapeRegex(String(req.query.search).slice(0, 80));
    filter.$or = [{ name: new RegExp(search, 'i') }, { code: new RegExp(search, 'i') }];
  }
  const data = await Asset.find(filter).sort({ updatedAt: -1 }).limit(200);
  res.json({ success: true, data });
}));
router.get('/assets/:id', requireModule('assets'), asyncRoute(async (req, res) => {
  const asset = await Asset.findOne({ _id: req.params.id, ...assetScope(req) }).populate('assignedTo', 'name email').populate('department', 'name').populate('locationId', 'name type');
  if (!asset) throw new AppError('Asset not found', 404, 'NOT_FOUND');
  res.json({ success: true, data: asset });
}));
router.get('/assets/:id/history', requireModule('assets'), asyncRoute(async (req, res) => {
  const asset = await Asset.findOne({ _id: req.params.id, ...assetScope(req) }).select('history');
  if (!asset) throw new AppError('Asset not found', 404, 'NOT_FOUND');
  res.json({ success: true, data: asset.history });
}));
router.get('/assets/:id/incidents', requireModule('assets'), asyncRoute(async (req, res) => {
  const asset = await Asset.exists({ _id: req.params.id, ...assetScope(req) });
  if (!asset) throw new AppError('Asset not found', 404, 'NOT_FOUND');
  res.json({ success: true, data: await Incident.find({ organization: req.organization._id, asset: req.params.id }).sort({ createdAt: -1 }) });
}));
router.get('/assets/:id/maintenance', requireModule('assets'), asyncRoute(async (req, res) => {
  const asset = await Asset.exists({ _id: req.params.id, ...assetScope(req) });
  if (!asset) throw new AppError('Asset not found', 404, 'NOT_FOUND');
  res.json({ success: true, data: await Maintenance.find({ organization: req.organization._id, asset: req.params.id }).sort({ dueAt: -1 }) });
}));

router.post('/assets', requireRole('owner', 'admin', 'manager'), requireModule('assets'), asyncRoute(async (req, res) => {
  const { code, name } = req.body;
  if (!String(code || '').trim() || !String(name || '').trim()) throw new AppError('Asset code and name are required', 400, 'VALIDATION_ERROR');
  if (req.body.category && req.organization.assetCategories.length && !req.organization.assetCategories.includes(req.body.category)) throw new AppError('Choose a category configured for this organization', 400, 'INVALID_CATEGORY');
  if (req.body.locationId && !(await Location.exists({ _id: req.body.locationId, organization: req.organization._id }))) throw new AppError('Location must belong to this organization', 400, 'INVALID_RELATION');
  if (req.body.department && !(await Department.exists({ _id: req.body.department, organization: req.organization._id }))) throw new AppError('Department must belong to this organization', 400, 'INVALID_RELATION');
  if (req.body.assignedTo && !(await Membership.exists({ organization: req.organization._id, user: req.body.assignedTo, active: true }))) throw new AppError('Assignee must be an active workspace member', 400, 'INVALID_RELATION');
  const data = await Asset.create({ ...req.body, code: String(code).trim(), name: String(name).trim(), organization: req.organization._id, createdBy: req.user._id, history: [{ actor: req.user._id, action: 'Asset registered', changes: {} }] });
  await recordAudit({ organization: req.organization._id, actor: req.user._id, action: 'asset.created', entityType: 'asset', entityId: data._id, summary: `${data.name} added to the asset register` });
  res.status(201).json({ success: true, data });
}));
router.patch('/assets/:id', requireRole('owner', 'admin', 'manager', 'technician'), requireModule('assets'), asyncRoute(async (req, res) => {
  const allowed = ['name', 'category', 'serialNumber', 'location', 'locationId', 'department', 'assignedTo', 'status', 'condition', 'customFields'];
  const changes = Object.fromEntries(Object.entries(req.body).filter(([key]) => allowed.includes(key)));
  if (changes.category && req.organization.assetCategories.length && !req.organization.assetCategories.includes(changes.category)) throw new AppError('Choose a category configured for this organization', 400, 'INVALID_CATEGORY');
  if (changes.locationId && !(await Location.exists({ _id: changes.locationId, organization: req.organization._id }))) throw new AppError('Location must belong to this organization', 400, 'INVALID_RELATION');
  if (changes.department && !(await Department.exists({ _id: changes.department, organization: req.organization._id }))) throw new AppError('Department must belong to this organization', 400, 'INVALID_RELATION');
  if (changes.assignedTo && !(await Membership.exists({ organization: req.organization._id, user: changes.assignedTo, active: true }))) throw new AppError('Assignee must be an active workspace member', 400, 'INVALID_RELATION');
  const data = await Asset.findOne({ _id: req.params.id, ...assetScope(req) });
  if (!data) throw new AppError('Asset not found', 404, 'NOT_FOUND');
  const before = { status: data.status, condition: data.condition, location: data.location };
  Object.assign(data, changes);
  data.history.push({ actor: req.user._id, action: 'Asset updated', changes: { before, after: { status: data.status, condition: data.condition, location: data.location } } });
  await data.save();
  await recordAudit({ organization: req.organization._id, actor: req.user._id, action: 'asset.updated', entityType: 'asset', entityId: data._id, summary: `${data.name} updated` });
  res.json({ success: true, data });
}));

router.get('/incidents', requireModule('incidents'), asyncRoute(async (req, res) => {
  const filter = incidentScope(req);
  for (const field of ['status', 'priority']) if (req.query[field]) filter[field] = req.query[field];
  const data = await Incident.find(filter).sort({ createdAt: -1 }).limit(200).populate('reporter', 'name').populate('assignedTo', 'name').populate('department', 'name');
  res.json({ success: true, data });
}));
router.get('/incidents/:id', requireModule('incidents'), asyncRoute(async (req, res) => {
  const incident = await Incident.findOne({ _id: req.params.id, ...incidentScope(req) }).populate('reporter', 'name email').populate('assignedTo', 'name email').populate('asset', 'name code').populate('comments.actor', 'name');
  if (!incident) throw new AppError('Incident not found', 404, 'NOT_FOUND');
  res.json({ success: true, data: incident });
}));
router.post('/incidents', requireModule('incidents'), asyncRoute(async (req, res) => {
  ensureWritable(req);
  if (!String(req.body.title || '').trim()) throw new AppError('Incident title is required', 400, 'VALIDATION_ERROR');
  let asset;
  if (req.body.asset) {
    asset = await Asset.findOne({ _id: req.body.asset, organization: req.organization._id });
    if (!asset) throw new AppError('Linked asset was not found in this organization', 400, 'INVALID_RELATION');
  }
  if (req.body.category && req.organization.incidentCategories.length && !req.organization.incidentCategories.includes(req.body.category)) throw new AppError('Choose a category configured for this organization', 400, 'INVALID_CATEGORY');
  if (req.body.locationId && !(await Location.exists({ _id: req.body.locationId, organization: req.organization._id }))) throw new AppError('Location must belong to this organization', 400, 'INVALID_RELATION');
  if (req.body.department && !(await Department.exists({ _id: req.body.department, organization: req.organization._id }))) throw new AppError('Department must belong to this organization', 400, 'INVALID_RELATION');
  const priority = ['P1', 'P2', 'P3', 'P4'].includes(req.body.priority) ? req.body.priority : 'P3';
  const [number, policy] = await Promise.all([
    nextNumber(req.organization._id, 'incident', Incident, 1000),
    SlaPolicy.findOne({ organization: req.organization._id, priority, active: true }),
  ]);
  const now = new Date();
  const data = await Incident.create({ ...req.body, title: req.body.title.trim(), priority, organization: req.organization._id, reporter: req.user._id, number, asset: asset?._id, slaPolicy: policy?._id, responseDueAt: policy ? new Date(now.getTime() + policy.responseMinutes * 60000) : undefined, resolutionDueAt: policy ? new Date(now.getTime() + policy.resolutionMinutes * 60000) : undefined, activity: [{ actor: req.user._id, action: 'Incident created' }] });
  const incidentWorkflow = await Workflow.findOne({ organization: req.organization._id, module: 'incidents', active: true });
  if (incidentWorkflow) await WorkflowInstance.create({ organization: req.organization._id, workflow: incidentWorkflow._id, recordType: 'incidents', recordId: data._id, state: 'new' });
  const recipients = data.assignedTo ? [data.assignedTo] : await Membership.find({ organization: req.organization._id, active: true, role: { $in: ['owner', 'admin', 'manager'] } }).distinct('user');
  if (recipients.length) await Notification.insertMany(recipients.map((user) => ({ organization: req.organization._id, user, type: 'incident.created', title: `New incident INC-${data.number}`, message: data.title, entityType: 'incident', entityId: data._id })));
  await recordAudit({ organization: req.organization._id, actor: req.user._id, action: 'incident.created', entityType: 'incident', entityId: data._id, summary: `Incident INC-${data.number} created` });
  res.status(201).json({ success: true, data });
}));
router.post('/incidents/:id/comments', requireModule('incidents'), asyncRoute(async (req, res) => {
  ensureWritable(req);
  const body = String(req.body.body || '').trim();
  if (!body || body.length > 3000) throw new AppError('Comment must contain 1 to 3000 characters', 400, 'VALIDATION_ERROR');
  const incident = await Incident.findOne({ _id: req.params.id, ...incidentScope(req) });
  if (!incident) throw new AppError('Incident not found', 404, 'NOT_FOUND');
  if (['closed'].includes(incident.status) && !['owner', 'admin', 'manager'].includes(req.membership.role)) throw new AppError('Closed incidents are read-only', 409, 'INVALID_TRANSITION');
  incident.comments.push({ actor: req.user._id, body });
  incident.activity.push({ actor: req.user._id, action: 'Comment added' });
  await incident.save();
  res.status(201).json({ success: true, data: incident.comments.at(-1) });
}));
router.patch('/incidents/:id', requireModule('incidents'), asyncRoute(async (req, res) => {
  ensureWritable(req);
  const allowed = ['title', 'description', 'category', 'priority', 'status', 'location', 'assignedTo'];
  const changes = Object.fromEntries(Object.entries(req.body).filter(([key]) => allowed.includes(key)));
  const incident = await Incident.findOne({ _id: req.params.id, ...incidentScope(req) });
  if (!incident) throw new AppError('Incident not found', 404, 'NOT_FOUND');
  const manager = ['owner', 'ceo', 'admin', 'manager', 'operations_manager', 'department_manager', 'supervisor'].includes(req.membership.role);
  const assignedTechnician = req.membership.role === 'technician' && String(incident.assignedTo || '') === String(req.user._id);
  const canManage = manager || assignedTechnician;
  if (!canManage && String(incident.reporter) !== String(req.user._id)) throw new AppError('You may only update service requests you reported', 403, 'FORBIDDEN');
  if (changes.assignedTo && !['owner', 'ceo', 'admin', 'manager', 'operations_manager', 'department_manager', 'supervisor'].includes(req.membership.role)) throw new AppError('Only workspace managers can assign incidents', 403, 'FORBIDDEN');
  if (changes.assignedTo) {
    const assignee = await Membership.findOne({ organization: req.organization._id, user: changes.assignedTo, active: true });
    if (!assignee) throw new AppError('Assignee must be an active organization member', 400, 'INVALID_RELATION');
    if (['department_manager', 'supervisor'].includes(req.membership.role) && String(assignee.department || '') !== String(req.membership.department || '')) throw new AppError('The assignee must belong to your department', 400, 'INVALID_RELATION');
  }
  const transitions = { new: ['open', 'assigned'], open: ['assigned', 'in-progress', 'waiting', 'resolved'], assigned: ['in-progress', 'waiting', 'resolved'], 'in-progress': ['waiting', 'resolved'], waiting: ['open', 'in-progress', 'resolved'], resolved: ['closed', 'open'], closed: ['open'] };
  let workflowInstance;
  let customTransition;
  if (changes.status && changes.status !== incident.status) {
    if (!transitions[incident.status]?.includes(changes.status) || !canManage) throw new AppError('This incident status transition is not allowed', 409, 'INVALID_TRANSITION');
    const workflow = await Workflow.findOne({ organization: req.organization._id, module: 'incidents', active: true });
    if (workflow) {
      workflowInstance = await WorkflowInstance.findOne({ organization: req.organization._id, workflow: workflow._id, recordId: incident._id });
      if (!workflowInstance) workflowInstance = await WorkflowInstance.create({ organization: req.organization._id, workflow: workflow._id, recordType: 'incidents', recordId: incident._id, state: incident.status });
      if (workflowInstance.state !== incident.status) throw new AppError('Incident and workflow state are out of sync; contact an administrator', 409, 'WORKFLOW_STATE_MISMATCH');
      customTransition = workflow.transitions.find((edge) => edge.from === incident.status && edge.to === changes.status);
      if (!customTransition) throw new AppError('The active incident workflow does not allow that transition', 409, 'INVALID_TRANSITION');
      if (customTransition.roles?.length && !customTransition.roles.includes(req.membership.role)) throw new AppError('Your role cannot make this workflow transition', 403, 'FORBIDDEN');
    }
  }
  if (changes.status === 'resolved') {
    changes.resolution = String(req.body.resolution || '').trim();
    if (!changes.resolution) throw new AppError('Add a resolution summary before resolving this incident', 400, 'RESOLUTION_REQUIRED');
    incident.resolvedAt = new Date();
  }
  if (changes.status === 'closed') incident.closedAt = new Date();
  if (changes.status === 'open' && ['resolved', 'closed'].includes(incident.status)) { incident.resolvedAt = undefined; incident.closedAt = undefined; }
  if (changes.status && ['assigned', 'in-progress'].includes(changes.status) && !incident.firstRespondedAt) incident.firstRespondedAt = new Date();
  const action = changes.status ? `Status changed: ${incident.status} → ${changes.status}` : 'Incident updated';
  delete changes.resolution;
  Object.assign(incident, changes);
  if (req.body.resolution && req.body.status === 'resolved') incident.resolution = String(req.body.resolution).trim();
  incident.activity.push({ actor: req.user._id, action });
  await incident.save();
  if (workflowInstance && changes.status) {
    workflowInstance.history.push({ from: workflowInstance.state, to: changes.status, actor: req.user._id, note: changes.resolution || '' });
    workflowInstance.state = changes.status;
    await workflowInstance.save();
  }
  await recordAudit({ organization: req.organization._id, actor: req.user._id, action: 'incident.updated', entityType: 'incident', entityId: incident._id, summary: `Incident INC-${incident.number} updated` });
  res.json({ success: true, data: incident });
}));
router.get('/analytics/overview', asyncRoute(async (req, res) => {
  const organization = req.organization._id;
  let assetFilter = { organization, status: { $ne: 'retired' } };
  let incidentFilter = { organization, status: { $nin: ['resolved', 'closed'] } };
  if (['department_manager', 'supervisor'].includes(req.membership.role) && req.membership.department) {
    assetFilter.department = req.membership.department;
    incidentFilter.department = req.membership.department;
  } else if (!orgWideOps.includes(req.membership.role)) {
    assetFilter.assignedTo = req.user._id;
    incidentFilter = { organization, status: { $nin: ['resolved', 'closed'] }, ...(req.membership.role === 'technician' ? { assignedTo: req.user._id } : { reporter: req.user._id }) };
  }
  const [assets, incidents, highPriority, activeMaintenance] = await Promise.all([
    Asset.countDocuments(assetFilter),
    Incident.countDocuments(incidentFilter),
    Incident.countDocuments({ ...incidentFilter, priority: { $in: ['P1', 'P2'] } }),
    Asset.countDocuments({ ...assetFilter, status: 'maintenance' }),
  ]);
  const recent = await Incident.find(incidentFilter).sort({ createdAt: -1 }).limit(6).select('number title status priority createdAt');
  res.json({ success: true, data: { assets, incidents, highPriority, activeMaintenance, recent } });
}));
router.get('/analytics/executive', requireRole('owner', 'admin', 'manager'), asyncRoute(async (req, res) => {
  if (!['owner', 'ceo', 'admin', 'manager', 'operations_manager', 'department_manager', 'supervisor'].includes(req.membership.role)) throw new AppError('Executive reports are not available for this role', 403, 'FORBIDDEN');
  const organization = req.organization._id;
  const departmentLead = ['department_manager', 'supervisor'].includes(req.membership.role);
  const limitedDepartment = departmentLead ? req.membership.department : null;
  if (departmentLead && !limitedDepartment) throw new AppError('Assign this account to a department before opening department reports', 403, 'FORBIDDEN');
  const requestedDepartment = String(req.query.department || 'all');
  const departmentId = limitedDepartment || (requestedDepartment !== 'all' ? requestedDepartment : null);
  if (limitedDepartment && requestedDepartment !== 'all' && requestedDepartment !== String(limitedDepartment)) throw new AppError('This department is outside your scope', 403, 'FORBIDDEN');
  if (departmentId && !(await Department.exists({ _id: departmentId, organization }))) throw new AppError('Department not found in this workspace', 400, 'INVALID_RELATION');
  const range = ['7', '30', '90'].includes(String(req.query.range)) ? Number(req.query.range) : null;
  const startAt = range ? new Date(Date.now() - range * 86400000) : null;
  const createdFilter = startAt ? { createdAt: { $gte: startAt } } : {};
  const taskFilter = { organization, ...createdFilter, ...(departmentId ? { department: departmentId } : {}) };
  const incidentFilter = { organization, ...createdFilter, ...(departmentId ? { department: departmentId } : {}) };
  const projectFilter = { organization, ...createdFilter, ...(departmentId ? { department: departmentId } : {}) };
  const membershipFilter = { organization, active: true, ...(departmentId ? { department: departmentId } : {}) };
  const [employees, taskGroups, projects, incidentGroups, departmentRows, projectsTotal] = await Promise.all([
    Membership.countDocuments(membershipFilter),
    Task.aggregate([{ $match: taskFilter }, { $group: { _id: '$status', count: { $sum: 1 } } }]),
    Project.find(projectFilter).select('name department status dueAt').sort({ updatedAt: -1 }).limit(500),
    Incident.aggregate([{ $match: incidentFilter }, { $group: { _id: '$status', count: { $sum: 1 } } }]),
    Department.find({ organization, ...(departmentId ? { _id: departmentId } : {}) }).select('name').sort({ name: 1 }),
    Project.countDocuments(projectFilter),
  ]);
  const statusCount = (rows, status) => rows.find((row) => row._id === status)?.count || 0;
  const taskTotal = taskGroups.reduce((sum, row) => sum + row.count, 0);
  const completed = statusCount(taskGroups, 'completed');
  const openIncidentCount = incidentGroups.filter((row) => !['resolved', 'closed'].includes(row._id)).reduce((sum, row) => sum + row.count, 0);
  const [overdue, blocked, highPriority, overdueIncidents, departmentMembers, departmentTasks] = await Promise.all([
    Task.countDocuments({ ...taskFilter, status: { $ne: 'completed' }, dueAt: { $lt: new Date() } }),
    Task.countDocuments({ ...taskFilter, status: 'blocked' }),
    Incident.countDocuments({ ...incidentFilter, status: { $nin: ['resolved', 'closed'] }, priority: { $in: ['P1', 'P2'] } }),
    Incident.countDocuments({ ...incidentFilter, status: { $nin: ['resolved', 'closed'] }, resolutionDueAt: { $lt: new Date() } }),
    Membership.aggregate([{ $match: membershipFilter }, { $group: { _id: '$department', count: { $sum: 1 } } }]),
    Task.aggregate([{ $match: taskFilter }, { $group: { _id: { $ifNull: ['$department', null] }, total: { $sum: 1 }, completed: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } } } }]),
  ]);
  const departmentPerformance = departmentRows.map((department) => {
    const members = departmentMembers.find((row) => String(row._id) === String(department._id))?.count || 0;
    const work = departmentTasks.find((row) => String(row._id) === String(department._id)) || { total: 0, completed: 0 };
    return { id: department._id, name: department.name, employees: members, tasks: work.total, completed: work.completed, rate: work.total ? Math.round(work.completed * 100 / work.total) : 0 };
  });
  const projectIds = projects.map((project) => project._id);
  const projectTasks = projectIds.length ? await Task.aggregate([{ $match: { organization, project: { $in: projectIds }, ...(startAt ? { createdAt: { $gte: startAt } } : {}) } }, { $group: { _id: '$project', total: { $sum: 1 }, completed: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } } } }]) : [];
  const projectProgress = projects.slice(0, 12).map((project) => {
    const work = projectTasks.find((row) => String(row._id) === String(project._id)) || { total: 0, completed: 0 };
    return { id: project._id, name: project.name, status: project.status, departmentId: project.department, total: work.total, completed: work.completed, rate: work.total ? Math.round(work.completed * 100 / work.total) : 0, dueAt: project.dueAt };
  });
  const [overdueAlerts, blockedAlerts, incidentAlerts, slaAlerts] = await Promise.all([
    Task.find({ ...taskFilter, status: { $ne: 'completed' }, dueAt: { $lt: new Date() } }).sort({ dueAt: 1 }).limit(8).populate('assignedTo', 'name'),
    Task.find({ ...taskFilter, status: 'blocked' }).sort({ updatedAt: -1 }).limit(8).populate('assignedTo', 'name'),
    Incident.find({ ...incidentFilter, status: { $nin: ['resolved', 'closed'] }, priority: { $in: ['P1', 'P2'] } }).sort({ priority: 1, createdAt: 1 }).limit(8).populate('assignedTo', 'name'),
    Incident.find({ ...incidentFilter, status: { $nin: ['resolved', 'closed'] }, resolutionDueAt: { $lt: new Date() } }).sort({ resolutionDueAt: 1 }).limit(8).populate('assignedTo', 'name'),
  ]);
  const alerts = [
    ...incidentAlerts.map((item) => ({ id: item._id, kind: 'incident', title: `INC-${item.number} · ${item.title}`, detail: `${item.priority} · ${item.status} · ${item.assignedTo?.name || 'Unassigned'}` })),
    ...slaAlerts.map((item) => ({ id: `sla-${item._id}`, kind: 'sla', title: `INC-${item.number} · ${item.title}`, detail: `SLA overdue · ${item.assignedTo?.name || 'Unassigned'}` })),
    ...overdueAlerts.map((item) => ({ id: item._id, kind: 'overdue', title: item.title, detail: `Overdue task · ${item.assignedTo?.name || 'Unassigned'}` })),
    ...blockedAlerts.map((item) => ({ id: item._id, kind: 'blocked', title: item.title, detail: `Blocked task · ${item.assignedTo?.name || 'Unassigned'}` })),
  ].slice(0, 15);
  res.json({ success: true, data: { period: range || 'all', departmentId: departmentId || 'all', summary: { employees, projects: projectsTotal, tasks: taskTotal, completed, overdue, overdueIncidents, openIncidents: openIncidentCount, highPriority, blocked }, taskStatuses: taskGroups, projectProgress, departmentPerformance, alerts } });
}));
router.get('/analytics/report', requireModule('analytics'), asyncRoute(async (req, res) => {
  const organization = req.organization._id;
  const now = new Date();
  let incidentMatch = { organization };
  let assetMatch = { organization };
  if (['department_manager', 'supervisor'].includes(req.membership.role)) {
    const department = req.membership.department || { $in: [] };
    incidentMatch.department = department; assetMatch.department = department;
  } else if (!orgWideOps.includes(req.membership.role)) {
    incidentMatch.$or = [{ reporter: req.user._id }, { assignedTo: req.user._id }];
    assetMatch.assignedTo = req.user._id;
  }
  const taskMatch = req.membership.department && ['department_manager', 'supervisor'].includes(req.membership.role)
    ? { organization, department: req.membership.department }
    : orgWideOps.includes(req.membership.role) ? { organization } : { organization, $or: [{ assignedTo: req.user._id }, { collaborators: req.user._id }] };
  const dateFilter = {};
  if (req.query.from || req.query.to) {
    dateFilter.createdAt = {};
    if (req.query.from && !Number.isNaN(Date.parse(req.query.from))) dateFilter.createdAt.$gte = new Date(req.query.from);
    if (req.query.to && !Number.isNaN(Date.parse(req.query.to))) dateFilter.createdAt.$lte = new Date(req.query.to);
  }
  const [incidentStatuses, priorities, assetStatuses, assetCategories, overdue, resolved, resolutionTargets, taskStatuses, overdueTasks] = await Promise.all([
    Incident.aggregate([{ $match: { ...incidentMatch, ...dateFilter } }, { $group: { _id: '$status', count: { $sum: 1 } } }, { $sort: { count: -1 } }]),
    Incident.aggregate([{ $match: { ...incidentMatch, ...dateFilter } }, { $group: { _id: '$priority', count: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
    Asset.aggregate([{ $match: assetMatch }, { $group: { _id: '$status', count: { $sum: 1 } } }, { $sort: { count: -1 } }]),
    Asset.aggregate([{ $match: assetMatch }, { $group: { _id: '$category', count: { $sum: 1 } } }, { $sort: { count: -1 } }, { $limit: 8 }]),
    Incident.countDocuments({ ...incidentMatch, status: { $nin: ['resolved', 'closed'] }, resolutionDueAt: { $lt: now } }),
    Incident.countDocuments({ ...incidentMatch, status: { $in: ['resolved', 'closed'] }, ...dateFilter }),
    Incident.countDocuments({ ...incidentMatch, status: { $in: ['resolved', 'closed'] }, resolvedAt: { $ne: null }, resolutionDueAt: { $ne: null }, $expr: { $lte: ['$resolvedAt', '$resolutionDueAt'] }, ...dateFilter }),
    Task.aggregate([{ $match: taskMatch }, { $group: { _id: '$status', count: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
    Task.countDocuments({ ...taskMatch, status: { $nin: ['completed'] }, dueAt: { $lt: now } }),
  ]);
  res.json({ success: true, data: { incidentStatuses, priorities, assetStatuses, assetCategories, taskStatuses, overdueTasks, overdueIncidents: overdue, resolvedIncidents: resolved, resolvedWithinSla: resolutionTargets, resolutionSlaPercent: resolved ? Math.round((resolutionTargets / resolved) * 1000) / 10 : null } });
}));
export default router;
