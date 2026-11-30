import { Router } from 'express';
import Notification from '../../models/Notification.js';
import { authenticate, requireOrganization } from '../core/auth.js';
import { AppError } from '../utils/AppError.js';

const router = Router();
const asyncRoute = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
router.use(authenticate, requireOrganization);
router.get('/', asyncRoute(async (req, res) => res.json({ success: true, data: await Notification.find({ organization: req.organization._id, user: req.user._id }).sort({ createdAt: -1 }).limit(100) })));
router.post('/:id/read', asyncRoute(async (req, res) => {
  const notification = await Notification.findOneAndUpdate({ _id: req.params.id, organization: req.organization._id, user: req.user._id }, { $set: { readAt: new Date() } }, { new: true });
  if (!notification) throw new AppError('Notification not found', 404, 'NOT_FOUND');
  res.json({ success: true, data: notification });
}));
router.post('/read-all', asyncRoute(async (req, res) => {
  const result = await Notification.updateMany({ organization: req.organization._id, user: req.user._id, readAt: null }, { $set: { readAt: new Date() } });
  res.json({ success: true, data: { updated: result.modifiedCount } });
}));
export default router;
