import { Router } from 'express';
import Team from '../../models/Team.js';
import { authenticate, requireOrganization } from '../core/auth.js';
import { AppError } from '../utils/AppError.js';

const router = Router();
const organizationLeads = ['owner', 'ceo', 'admin', 'hr_manager', 'manager', 'operations_manager'];

router.use(authenticate, requireOrganization);
router.get('/', async (req, res, next) => {
  try {
    const filter = { organization: req.organization._id };
    if (['department_manager', 'supervisor'].includes(req.membership.role)) {
      if (req.membership.department) filter.department = req.membership.department;
      else filter.members = req.user._id;
    } else if (!organizationLeads.includes(req.membership.role)) {
      filter.members = req.user._id;
    }
    const teams = await Team.find(filter).sort({ name: 1 })
      .populate('department', 'name')
      .populate('manager supervisor members', 'name email');
    res.json({ success: true, data: teams });
  } catch (error) {
    next(error);
  }
});

export default router;
