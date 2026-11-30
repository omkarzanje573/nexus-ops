import { Router } from 'express';
import Workflow from '../../models/Workflow.js';
import WorkflowInstance from '../../models/WorkflowInstance.js';
import Incident from '../../models/Incident.js';
import Asset from '../../models/Asset.js';
import Maintenance from '../../models/Maintenance.js';
import Booking from '../../models/Booking.js';
import { authenticate, requireOrganization, requireModule, requireRole } from '../core/auth.js';
import { AppError } from '../utils/AppError.js';

const router = Router();
const asyncRoute = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
router.use(authenticate, requireOrganization, requireModule('workflows'));
router.get('/', asyncRoute(async (req, res) => {
  const filter = { organization: req.organization._id };
  if (req.query.module) filter.module = req.query.module;
  res.json({ success: true, data: await Workflow.find(filter).sort({ updatedAt: -1 }) });
}));
router.post('/', requireRole('owner', 'admin', 'manager'), asyncRoute(async (req, res) => {
  const { name, module, states, transitions } = req.body;
  if (!String(name || '').trim() || !['incidents', 'maintenance', 'bookings', 'assets'].includes(module) || !Array.isArray(states) || states.length < 2 || states.some((state) => typeof state !== 'string' || !state.trim())) throw new AppError('Provide a name, supported module, and at least two states', 400, 'VALIDATION_ERROR');
  const stateSet = new Set(states);
  if (!Array.isArray(transitions) || transitions.some((edge) => !stateSet.has(edge.from) || !stateSet.has(edge.to) || edge.from === edge.to)) throw new AppError('Every workflow transition must connect two different configured states', 400, 'VALIDATION_ERROR');
  if (module === 'incidents' && (!stateSet.has('new') || [...stateSet].some((state) => !['new', 'open', 'assigned', 'in-progress', 'waiting', 'resolved', 'closed'].includes(state)))) throw new AppError('Incident workflows must begin in new and use supported incident states', 400, 'VALIDATION_ERROR');
  const workflow = await Workflow.create({ organization: req.organization._id, name: name.trim(), module, states: [...stateSet], transitions, createdBy: req.user._id });
  res.status(201).json({ success: true, data: workflow });
}));
router.patch('/:id', requireRole('owner', 'admin', 'manager'), asyncRoute(async (req, res) => {
  const workflow = await Workflow.findOne({ _id: req.params.id, organization: req.organization._id });
  if (!workflow) throw new AppError('Workflow not found', 404, 'NOT_FOUND');
  if (workflow.module === 'incidents' && (!workflow.states.includes('new') || workflow.states.some((state) => !['new', 'open', 'assigned', 'in-progress', 'waiting', 'resolved', 'closed'].includes(state)))) throw new AppError('Incident workflows must begin in new and use supported incident states', 400, 'VALIDATION_ERROR');
  if (workflow.active) throw new AppError('Unpublish this workflow before editing it', 409, 'WORKFLOW_PUBLISHED');
  for (const key of ['name', 'states', 'transitions']) if (req.body[key] !== undefined) workflow[key] = req.body[key];
  const states = new Set(workflow.states);
  if (states.size < 2 || workflow.transitions.some((edge) => !states.has(edge.from) || !states.has(edge.to) || edge.from === edge.to)) throw new AppError('Workflow transitions must use the configured states', 400, 'VALIDATION_ERROR');
  workflow.version += 1;
  await workflow.save();
  res.json({ success: true, data: workflow });
}));
router.post('/:id/publish', requireRole('owner', 'admin', 'manager'), asyncRoute(async (req, res) => {
  const workflow = await Workflow.findOne({ _id: req.params.id, organization: req.organization._id });
  if (!workflow) throw new AppError('Workflow not found', 404, 'NOT_FOUND');
  if (workflow.module === 'incidents' && !workflow.states.includes('new')) throw new AppError('Incident workflows must include the new state', 400, 'VALIDATION_ERROR');
  await Workflow.updateMany({ organization: req.organization._id, module: workflow.module }, { $set: { active: false } });
  workflow.active = true; await workflow.save();
  res.json({ success: true, data: workflow });
}));
router.post('/:id/unpublish', requireRole('owner', 'admin', 'manager'), asyncRoute(async (req, res) => {
  const workflow = await Workflow.findOneAndUpdate({ _id: req.params.id, organization: req.organization._id, active: true }, { $set: { active: false } }, { new: true });
  if (!workflow) throw new AppError('Published workflow not found', 404, 'NOT_FOUND');
  res.json({ success: true, data: workflow });
}));
router.post('/:id/instances', asyncRoute(async (req, res) => {
  const workflow = await Workflow.findOne({ _id: req.params.id, organization: req.organization._id, active: true });
  if (!workflow) throw new AppError('Published workflow not found', 404, 'NOT_FOUND');
  if (!req.body.recordType || !req.body.recordId) throw new AppError('A record type and ID are required', 400, 'VALIDATION_ERROR');
  if (req.body.recordType !== workflow.module) throw new AppError('Workflow record type must match its configured module', 400, 'INVALID_RELATION');
  const records = { incidents: Incident, assets: Asset, maintenance: Maintenance, bookings: Booking };
  if (!(await records[workflow.module].exists({ _id: req.body.recordId, organization: req.organization._id }))) throw new AppError('Record not found in this workspace', 400, 'INVALID_RELATION');
  const instance = await WorkflowInstance.create({ organization: req.organization._id, workflow: workflow._id, recordType: req.body.recordType, recordId: req.body.recordId, state: workflow.states[0], history: [] });
  res.status(201).json({ success: true, data: instance });
}));
router.get('/instances', asyncRoute(async (req, res) => res.json({ success: true, data: await WorkflowInstance.find({ organization: req.organization._id }).sort({ updatedAt: -1 }).limit(200).populate('workflow', 'name module version') })));
router.post('/instances/:id/transition', asyncRoute(async (req, res) => {
  const instance = await WorkflowInstance.findOne({ _id: req.params.id, organization: req.organization._id }).populate('workflow');
  if (!instance) throw new AppError('Workflow execution not found', 404, 'NOT_FOUND');
  const transition = instance.workflow.transitions.find((edge) => edge.from === instance.state && edge.to === req.body.to);
  if (!transition) throw new AppError('That state transition is not available', 409, 'INVALID_TRANSITION');
  if (transition.roles?.length && !transition.roles.includes(req.membership.role)) throw new AppError('Your role cannot make this transition', 403, 'FORBIDDEN');
  const from = instance.state; instance.state = transition.to;
  instance.history.push({ from, to: transition.to, actor: req.user._id, note: String(req.body.note || '').slice(0, 500) });
  await instance.save();
  res.json({ success: true, data: instance });
}));
export default router;
