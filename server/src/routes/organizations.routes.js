import { Router } from 'express';
import Organization from '../../models/Organization.js';
import Membership from '../../models/Membership.js';
import { authenticate, authenticateWithoutOrganization } from '../core/auth.js';
import { AppError } from '../utils/AppError.js';
import { industryProfiles } from '../config/industryProfiles.js';
import SlaPolicy from '../../models/SlaPolicy.js';

const router = Router();
const slugify = (value) => value.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 55);
router.post('/', authenticateWithoutOrganization, async (req, res, next) => {
  try {
    const name = String(req.body.name || '').trim();
    const industry = req.body.industry;
    const profile = industryProfiles[industry];
    if (name.length < 2 || !profile) throw new AppError('Organization name and a supported industry are required', 400, 'VALIDATION_ERROR');
    let slug = slugify(req.body.slug || name);
    if (!slug) throw new AppError('Choose a valid organization name', 400, 'VALIDATION_ERROR');
    const base = slug;
    for (let suffix = 2; await Organization.exists({ slug }); suffix += 1) slug = `${base}-${suffix}`;
    const organization = await Organization.create({ name, slug, industry, createdBy: req.user._id, size: req.body.size || '1-50', country: req.body.country || '', timeZone: req.body.timeZone || 'UTC', locale: req.body.locale || 'en', currency: req.body.currency || 'USD', modules: Array.isArray(req.body.modules) ? req.body.modules.filter((item) => ['assets', 'incidents', 'maintenance', 'bookings', 'workforce', 'projects', 'analytics', 'workflows', 'audit'].includes(item)) : profile.modules, assetCategories: profile.assetCategories, incidentCategories: profile.incidentCategories });
    await Membership.create({ organization: organization._id, user: req.user._id, role: 'owner' });
    await SlaPolicy.insertMany([
      { organization: organization._id, name: 'Critical response', priority: 'P1', responseMinutes: 15, resolutionMinutes: 60 },
      { organization: organization._id, name: 'High response', priority: 'P2', responseMinutes: 60, resolutionMinutes: 240 },
      { organization: organization._id, name: 'Standard response', priority: 'P3', responseMinutes: 240, resolutionMinutes: 1440 },
      { organization: organization._id, name: 'Low response', priority: 'P4', responseMinutes: 480, resolutionMinutes: 2880 },
    ]);
    res.status(201).json({ success: true, data: organization });
  } catch (error) { next(error); }
});
router.get('/current', authenticate, async (req, res, next) => {
  try {
    const membershipQuery = { user: req.user._id, active: true };
    if (req.get('x-organization-id')) membershipQuery.organization = req.get('x-organization-id');
    const memberships = await Membership.find(membershipQuery).populate('organization');
    if (!memberships.length) throw new AppError('No organization is available for this account', 404, 'ORGANIZATION_NOT_FOUND');
    res.json({ success: true, data: memberships[0].organization, memberships });
  } catch (error) { next(error); }
});
export default router;
