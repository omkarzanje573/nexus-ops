import crypto from 'crypto';
import { Router } from 'express';
import Membership from '../../models/Membership.js';
import User from '../../models/User.js';
import Invitation from '../../models/Invitation.js';
import Department from '../../models/Department.js';
import Team from '../../models/Team.js';
import Location from '../../models/Location.js';
import Project from '../../models/Project.js';
import Employee from '../../models/Employee.js';
import Onboarding from '../../models/Onboarding.js';
import { authenticate, hashPassword, issueToken, requireOrganization, requireModule, requireRole } from '../core/auth.js';
import { recordAudit } from '../core/audit.js';
import { sendEmail } from '../core/mailer.js';
import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';

const router = Router();
const assignableRoles = ['ceo', 'admin', 'hr_manager', 'operations_manager', 'manager', 'department_manager', 'supervisor', 'asset_manager', 'technician', 'employee', 'auditor', 'viewer'];
const peopleManagers = ['owner', 'ceo', 'admin', 'manager', 'operations_manager', 'department_manager', 'supervisor', 'asset_manager', 'hr_manager'];
const peopleQuery = (req) => {
  const org = { organization: req.organization._id };
  if (['owner', 'ceo', 'admin', 'hr_manager'].includes(req.membership.role)) return org;
  if (['manager', 'operations_manager', 'department_manager', 'supervisor', 'asset_manager'].includes(req.membership.role)) return req.membership.department ? { ...org, department: req.membership.department } : { ...org, _id: null };
  return { ...org, user: req.user._id };
};
const asyncRoute = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const invitationByToken = async (rawToken) => {
  if (typeof rawToken !== 'string' || rawToken.length < 32) return null;
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
  return Invitation.findOne({ tokenHash, acceptedAt: null, revokedAt: null, expiresAt: { $gt: new Date() } }).select('+tokenHash').populate('organization', 'name slug industry modules');
};

const createInvitation = async (req, payload) => {
  const email = String(payload.email || '').trim().toLowerCase();
  const employeeRecord = email ? await Employee.findOne({ organization: req.organization._id, email }) : null;
  const name = String(payload.name || employeeRecord?.fullName || '').trim();
  const role = String(payload.role || employeeRecord?.role || 'employee').toLowerCase();
  if (name.length > 120 || !/^\S+@\S+\.\S+$/.test(email) || !assignableRoles.includes(role)) throw new AppError('Provide a valid email, optional name, and allowed role', 400, 'VALIDATION_ERROR');
  const ownerLevel = ['owner', 'ceo'].includes(req.membership.role);
  if (!ownerLevel && !['employee', 'technician'].includes(role)) throw new AppError('You cannot invite this role', 403, 'FORBIDDEN');
  if (!ownerLevel && ['manager', 'operations_manager', 'department_manager', 'supervisor', 'asset_manager'].includes(req.membership.role) && !req.membership.department) throw new AppError('Your account needs a department assignment before you can invite team members', 403, 'SCOPE_REQUIRED');
  const department = payload.department || employeeRecord?.department || (req.membership.department ? String(req.membership.department) : undefined);
  if (['manager', 'operations_manager', 'department_manager', 'supervisor', 'asset_manager'].includes(req.membership.role) && req.membership.department && String(department || '') !== String(req.membership.department)) throw new AppError('You can only invite people into your department', 403, 'FORBIDDEN');
  if (department && !(await Department.exists({ _id: department, organization: req.organization._id }))) throw new AppError('Department not found in this workspace', 400, 'INVALID_RELATION');
  const reportingManager = payload.reportingManager || employeeRecord?.reportingManager || undefined;
  const supervisor = payload.supervisor || employeeRecord?.supervisor || undefined;
  for (const userId of [reportingManager, supervisor].filter(Boolean)) {
    const relatedMember = await Membership.findOne({ organization: req.organization._id, user: userId, active: true }).select('department');
    if (!relatedMember || (department && String(relatedMember.department || '') !== String(department))) throw new AppError('Reporting manager and supervisor must be active members of the selected department', 400, 'INVALID_RELATION');
  }
  const projects = Array.isArray(payload.projects) ? [...new Set(payload.projects.map(String))] : (payload.project ? [String(payload.project)] : (employeeRecord?.projects || []).map(String));
  if (projects.length && await Project.countDocuments({ _id: { $in: projects }, organization: req.organization._id }) !== projects.length) throw new AppError('One or more projects are outside this workspace', 400, 'INVALID_RELATION');
  const invitedUser = await User.findOne({ email }).select('_id');
  if (invitedUser && await Membership.exists({ organization: req.organization._id, active: true, user: invitedUser._id })) throw new AppError('This user already belongs to the workspace', 409, 'MEMBER_EXISTS');
  if (await Invitation.exists({ organization: req.organization._id, email, acceptedAt: null, revokedAt: null, expiresAt: { $gt: new Date() } })) throw new AppError('An active invitation already exists for this email', 409, 'INVITATION_EXISTS');
  const token = crypto.randomBytes(32).toString('base64url');
  const invitation = await Invitation.create({ organization: req.organization._id, name, email, role, department, reportingManager, supervisor, projects, message: String(payload.message || '').slice(0, 1000), tokenHash: crypto.createHash('sha256').update(token).digest('hex'), expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000), invitedBy: req.user._id });
  const acceptanceUrl = `${env.CLIENT_URL}/join?token=${encodeURIComponent(token)}`;
  let sent;
  try {
    const safeMessage = String(payload.message || '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
    sent = await sendEmail({ to: email, subject: `Invitation to ${req.organization.name} on NexusOps`, text: `${payload.message ? `${payload.message}\n\n` : ''}You have been invited to ${req.organization.name} as ${role}. Accept: ${acceptanceUrl}`, html: `<p>${safeMessage}</p><p>You have been invited to <strong>${req.organization.name}</strong> as ${role}.</p><p><a href="${acceptanceUrl}">Accept invitation</a></p><p>This invitation expires in seven days.</p>` });
  } catch (error) { invitation.revokedAt = new Date(); await invitation.save(); throw error; }
  await recordAudit({ organization: req.organization._id, actor: req.user._id, action: 'membership.invitation.created', entityType: 'invitation', entityId: invitation._id, summary: `Invitation created for ${email}` });
  return { invitation, delivery: sent ? 'email' : 'manual', ...(!sent ? { acceptanceToken: token } : {}) };
};

const finishEmployeeOnboarding = async (invite, userId, userName) => {
  const employeeFields = { user: userId, fullName: invite.name || userName, role: invite.role, employmentStatus: 'active' };
  for (const field of ['department', 'reportingManager', 'supervisor']) if (invite[field]) employeeFields[field] = invite[field];
  if (invite.projects?.length) employeeFields.projects = invite.projects;
  const employee = await Employee.findOneAndUpdate(
    { organization: invite.organization._id, email: invite.email },
    { $set: employeeFields, $setOnInsert: { organization: invite.organization._id, email: invite.email, createdBy: invite.invitedBy } },
    { new: true, upsert: true, runValidators: true },
  );
  await Onboarding.findOneAndUpdate(
    { organization: invite.organization._id, employee: employee._id },
    { $setOnInsert: { organization: invite.organization._id, employee: employee._id, createdBy: invite.invitedBy, status: 'in-progress', startedAt: new Date(), checklist: [{ title: 'Complete employee profile', assignedTo: userId }, { title: 'Review workspace policies', assignedTo: userId }, { title: 'Meet the team', assignedTo: invite.reportingManager || userId }] } },
    { upsert: true, runValidators: true },
  );
};

const acceptInvitationAndStartSession = async (invite, res, password) => {
  let user = await User.findOne({ email: invite.email }).select('+authVersion');
  if (!user) {
    if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
      throw new AppError('Choose a password between 8 and 128 characters to finish creating your account', 400, 'PASSWORD_REQUIRED');
    }
    const name = invite.name || invite.email.split('@')[0];
    const passwordHash = await hashPassword(password);
    user = await User.create({ name, email: invite.email, passwordHash, emailVerified: true });
  }
  if (!user.isActive) throw new AppError('This account is unavailable. Contact your workspace manager.', 403, 'ACCOUNT_UNAVAILABLE');
  if (!user.emailVerified) { user.emailVerified = true; await user.save(); }

  let membership = await Membership.findOne({ organization: invite.organization._id, user: user._id });
  if (!membership) membership = await Membership.create({ organization: invite.organization._id, user: user._id, role: invite.role, department: invite.department, reportingManager: invite.reportingManager, supervisor: invite.supervisor });
  else if (!membership.active) {
    membership.active = true;
    membership.role = invite.role;
    membership.department = invite.department;
    membership.reportingManager = invite.reportingManager;
    membership.supervisor = invite.supervisor;
    await membership.save();
  }
  if (invite.projects?.length) await Project.updateMany({ _id: { $in: invite.projects }, organization: invite.organization._id }, { $addToSet: { members: user._id } });
  invite.acceptedAt = new Date();
  invite.emailVerificationCodeHash = undefined;
  invite.emailVerificationExpiresAt = undefined;
  await invite.save();
  await finishEmployeeOnboarding(invite, user._id, user.name);
  res.cookie('nexus_session', issueToken(user.id, user.authVersion || 0), { httpOnly: true, secure: env.NODE_ENV === 'production', sameSite: env.NODE_ENV === 'production' ? 'none' : 'strict', maxAge: 12 * 60 * 60 * 1000, path: '/' });
  await recordAudit({ organization: invite.organization._id, actor: user._id, action: 'membership.invitation.accepted', entityType: 'membership', entityId: membership._id, summary: `${user.email} joined the workspace` });
  return { user: { id: user.id, name: user.name, email: user.email }, organization: invite.organization, membership };
};

// Invite links can establish a first account without sending invitees through
// the public self-registration flow. Possession of the emailed token verifies
// the invited address.
router.get('/invitations/preview/:token', asyncRoute(async (req, res) => {
  const invite = await invitationByToken(req.params.token);
  if (!invite) throw new AppError('Invitation is invalid or expired. Ask the workspace owner to resend it.', 400, 'INVALID_INVITATION');
  const existingUser = await User.exists({ email: invite.email });
  res.json({ success: true, data: { name: invite.name, email: invite.email, role: invite.role, organization: { id: invite.organization.id, name: invite.organization.name }, expiresAt: invite.expiresAt, existingAccount: Boolean(existingUser) } });
}));
router.post('/invitations/request-link', asyncRoute(async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(email)) throw new AppError('Enter a valid email address', 400, 'VALIDATION_ERROR');
  const invite = await Invitation.findOne({ email, acceptedAt: null, revokedAt: null, expiresAt: { $gt: new Date() } })
    .sort({ createdAt: -1 }).populate('organization', 'name');
  let developmentCode;
  if (invite) {
    const code = String(crypto.randomInt(100000, 1000000));
    invite.emailVerificationCodeHash = crypto.createHash('sha256').update(`${invite._id}:${code}`).digest('hex');
    invite.emailVerificationExpiresAt = new Date(Date.now() + 15 * 60 * 1000);
    await invite.save();
    try {
      const delivered = await sendEmail({
        to: email,
        subject: `Your NexusOps verification code for ${invite.organization.name}`,
        text: `Your verification code is ${code}. Enter it on the Join your company page to access ${invite.organization.name}. This code expires in 15 minutes.`,
        html: `<p>Your verification code for <strong>${invite.organization.name}</strong> is:</p><p style="font-size:24px;font-weight:bold;letter-spacing:6px">${code}</p><p>Enter this code on the Join your company page. It expires in 15 minutes.</p>`,
      });
      if (!delivered && env.NODE_ENV === 'development') developmentCode = code;
    } catch (error) {
      invite.emailVerificationCodeHash = undefined;
      invite.emailVerificationExpiresAt = undefined;
      await invite.save();
      throw error;
    }
  }
  res.json({ success: true, data: { message: 'If an active invitation matches that email, a verification code has been sent.', ...(developmentCode ? { developmentCode } : {}) } });
}));
router.post('/invitations/verify-email-code', asyncRoute(async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const code = String(req.body.code || '').trim();
  if (!/^\S+@\S+\.\S+$/.test(email) || !/^\d{6}$/.test(code)) throw new AppError('Enter the six-digit code sent to your invited email', 400, 'VALIDATION_ERROR');
  const invite = await Invitation.findOne({
    email,
    acceptedAt: null,
    revokedAt: null,
    expiresAt: { $gt: new Date() },
    emailVerificationExpiresAt: { $gt: new Date() },
  }).select('+emailVerificationCodeHash').sort({ createdAt: -1 }).populate('organization', 'name slug industry modules');
  const suppliedHash = invite ? crypto.createHash('sha256').update(`${invite._id}:${code}`).digest() : Buffer.alloc(32);
  const expectedHash = invite?.emailVerificationCodeHash ? Buffer.from(invite.emailVerificationCodeHash, 'hex') : Buffer.alloc(32);
  if (!invite || expectedHash.length !== suppliedHash.length || !crypto.timingSafeEqual(expectedHash, suppliedHash)) {
    throw new AppError('The verification code is invalid or expired. Request a new code and try again.', 400, 'INVALID_VERIFICATION_CODE');
  }
  const result = await acceptInvitationAndStartSession(invite, res, req.body.password);
  res.json({ success: true, data: result });
}));
router.post('/invitations/complete-by-link', asyncRoute(async (req, res) => {
  const invite = await invitationByToken(String(req.body.token || ''));
  if (!invite) throw new AppError('Invitation is invalid or expired. Ask the workspace owner to resend it.', 400, 'INVALID_INVITATION');
  res.json({ success: true, data: await acceptInvitationAndStartSession(invite, res, req.body.password) });
}));
router.post('/invitations/complete', asyncRoute(async (req, res) => {
  const invite = await invitationByToken(String(req.body.token || ''));
  if (!invite) throw new AppError('Invitation is invalid or expired. Ask the workspace owner to resend it.', 400, 'INVALID_INVITATION');
  const existingUser = await User.exists({ email: invite.email });
  if (existingUser) throw new AppError('An account already exists for this email. Sign in to accept the invitation.', 409, 'ACCOUNT_EXISTS');
  const name = String(req.body.name || '').trim();
  const password = String(req.body.password || '');
  if (name.length < 2 || name.length > 120 || password.length < 8 || password.length > 128) throw new AppError('Enter your name and a password between 8 and 128 characters', 400, 'VALIDATION_ERROR');
  const user = await User.create({ name, email: invite.email, passwordHash: await hashPassword(password), emailVerified: true });
  const membership = await Membership.create({ organization: invite.organization._id, user: user._id, role: invite.role, department: invite.department, reportingManager: invite.reportingManager, supervisor: invite.supervisor });
  if (invite.projects?.length) await Project.updateMany({ _id: { $in: invite.projects }, organization: invite.organization._id }, { $addToSet: { members: user._id } });
  invite.acceptedAt = new Date();
  await invite.save();
  await finishEmployeeOnboarding(invite, user._id, user.name);
  res.cookie('nexus_session', issueToken(user.id, user.authVersion || 0), { httpOnly: true, secure: env.NODE_ENV === 'production', sameSite: env.NODE_ENV === 'production' ? 'none' : 'strict', maxAge: 12 * 60 * 60 * 1000, path: '/' });
  await recordAudit({ organization: invite.organization._id, actor: user._id, action: 'membership.invitation.accepted', entityType: 'membership', entityId: membership._id, summary: `${user.email} joined the workspace` });
  res.status(201).json({ success: true, data: { user: { id: user.id, name: user.name, email: user.email }, organization: invite.organization, membership } });
}));

router.use(authenticate);
router.post('/invitations/accept', asyncRoute(async (req, res) => {
  const rawToken = String(req.body.token || '');
  if (rawToken.length < 32) throw new AppError('Invitation is invalid or expired', 400, 'INVALID_INVITATION');
  const invite = await invitationByToken(rawToken);
  if (!invite || invite.email !== req.user.email) throw new AppError('Invitation is invalid, expired, or belongs to another email', 400, 'INVALID_INVITATION');
  let membership = await Membership.findOne({ organization: invite.organization._id, user: req.user._id });
  if (!membership) membership = await Membership.create({ organization: invite.organization._id, user: req.user._id, role: invite.role, department: invite.department, reportingManager: invite.reportingManager, supervisor: invite.supervisor });
  else if (!membership.active) { membership.active = true; membership.role = invite.role; membership.department = invite.department; membership.reportingManager = invite.reportingManager; membership.supervisor = invite.supervisor; await membership.save(); }
  if (invite.projects?.length) await Project.updateMany({ _id: { $in: invite.projects }, organization: invite.organization._id }, { $addToSet: { members: req.user._id } });
  invite.acceptedAt = new Date(); await invite.save();
  await finishEmployeeOnboarding(invite, req.user._id, req.user.name);
  await recordAudit({ organization: invite.organization._id, actor: req.user._id, action: 'membership.invitation.accepted', entityType: 'membership', entityId: membership._id, summary: `${req.user.email} joined the workspace` });
  res.json({ success: true, data: { membership, organization: invite.organization } });
}));

router.use(requireOrganization);
router.use('/invitations', (req, res, next) => req.membership?.role === 'asset_manager'
  ? next(new AppError('People invitations require owner, HR, or manager authorization', 403, 'FORBIDDEN'))
  : next());
router.get('/members', asyncRoute(async (req, res) => {
  const rows = await Membership.find(peopleQuery(req)).populate('user', 'name email isActive createdAt').populate('department', 'name').populate('reportingManager supervisor', 'name email');
  res.json({ success: true, data: rows });
}));
router.get('/invitations', requireRole(...peopleManagers), asyncRoute(async (req, res) => {
  const filter = { organization: req.organization._id };
  if (['manager', 'operations_manager', 'department_manager', 'supervisor', 'asset_manager'].includes(req.membership.role)) {
    if (req.membership.department) filter.department = req.membership.department;
    else filter._id = null;
  }
  const rows = await Invitation.find(filter).select('-tokenHash').populate('invitedBy', 'name email').populate('department', 'name').populate('projects', 'name').sort({ createdAt: -1 }).limit(200);
  res.json({ success: true, data: rows });
}));
router.post('/invitations', requireRole(...peopleManagers), asyncRoute(async (req, res) => {
  const result = await createInvitation(req, req.body);
  res.status(201).json({ success: true, data: { invitation: { id: result.invitation.id, email: result.invitation.email, role: result.invitation.role, expiresAt: result.invitation.expiresAt }, delivery: result.delivery, ...(result.acceptanceToken ? { acceptanceToken: result.acceptanceToken } : {}) } });
}));
router.post('/invitations/bulk', requireRole(...peopleManagers), asyncRoute(async (req, res) => {
  if (!Array.isArray(req.body.invitations) || req.body.invitations.length < 1 || req.body.invitations.length > 100) throw new AppError('Provide between 1 and 100 invitations per batch', 400, 'VALIDATION_ERROR');
  const results = [];
  for (const [index, payload] of req.body.invitations.entries()) {
    try {
      const result = await createInvitation(req, payload);
      results.push({ index, email: result.invitation.email, role: result.invitation.role, status: 'created', delivery: result.delivery, ...(result.acceptanceToken ? { acceptanceToken: result.acceptanceToken } : {}) });
    } catch (error) { results.push({ index, email: payload?.email || '', status: 'failed', error: error.message || 'Invitation failed' }); }
  }
  res.status(201).json({ success: true, data: { results, created: results.filter((item) => item.status === 'created').length, failed: results.filter((item) => item.status === 'failed').length } });
}));
router.patch('/invitations/:id', requireRole(...peopleManagers), asyncRoute(async (req, res) => {
  const filter = { _id: req.params.id, organization: req.organization._id, acceptedAt: null, revokedAt: null };
  if (['manager', 'operations_manager', 'department_manager', 'supervisor', 'asset_manager'].includes(req.membership.role)) {
    if (req.membership.department) filter.department = req.membership.department;
    else filter._id = null;
  }
  const invitation = await Invitation.findOne(filter);
  if (!invitation) throw new AppError('Pending invitation not found in your permitted scope', 404, 'NOT_FOUND');
  const fields = ['name', 'role', 'department', 'reportingManager', 'supervisor', 'projects', 'message'];
  for (const field of fields) if (req.body[field] !== undefined) invitation[field] = req.body[field];
  if (invitation.role && !assignableRoles.includes(invitation.role)) throw new AppError('Invalid invitation role', 400, 'VALIDATION_ERROR');
  if (!['owner', 'ceo'].includes(req.membership.role) && !['employee', 'technician'].includes(invitation.role)) throw new AppError('You cannot assign this role', 403, 'FORBIDDEN');
  if (invitation.department && !(await Department.exists({ _id: invitation.department, organization: req.organization._id }))) throw new AppError('Department not found in this workspace', 400, 'INVALID_RELATION');
  if (['manager', 'operations_manager', 'department_manager', 'supervisor', 'asset_manager'].includes(req.membership.role) && req.membership.department && String(invitation.department || '') !== String(req.membership.department)) throw new AppError('You can only manage invitations in your department', 403, 'FORBIDDEN');
  const projectIds = invitation.projects.map(String);
  if (projectIds.length && await Project.countDocuments({ _id: { $in: projectIds }, organization: req.organization._id }) !== projectIds.length) throw new AppError('One or more projects are outside this workspace', 400, 'INVALID_RELATION');
  await invitation.save();
  await recordAudit({ organization: req.organization._id, actor: req.user._id, action: 'membership.invitation.updated', entityType: 'invitation', entityId: invitation._id, summary: `Invitation updated for ${invitation.email}` });
  res.json({ success: true, data: await invitation.populate('department projects', 'name') });
}));
router.post('/invitations/:id/revoke', requireRole(...peopleManagers), asyncRoute(async (req, res) => {
  const filter = { _id: req.params.id, organization: req.organization._id, acceptedAt: null, revokedAt: null };
  if (['manager', 'operations_manager', 'department_manager', 'supervisor', 'asset_manager'].includes(req.membership.role)) {
    if (req.membership.department) filter.department = req.membership.department;
    else filter._id = null;
  }
  const invitation = await Invitation.findOneAndUpdate(filter, { revokedAt: new Date() }, { new: true }).select('-tokenHash');
  if (!invitation) throw new AppError('Active invitation not found', 404, 'NOT_FOUND');
  res.json({ success: true, data: invitation });
}));
router.post('/invitations/:id/resend', requireRole(...peopleManagers), asyncRoute(async (req, res) => {
  const filter = { _id: req.params.id, organization: req.organization._id, acceptedAt: null, revokedAt: null };
  if (['manager', 'operations_manager', 'department_manager', 'supervisor', 'asset_manager'].includes(req.membership.role)) {
    if (req.membership.department) filter.department = req.membership.department;
    else filter._id = null;
  }
  const invitation = await Invitation.findOne(filter);
  if (!invitation) throw new AppError('Invitation not found. Create a new invitation for this person.', 404, 'NOT_FOUND');
  const token = crypto.randomBytes(32).toString('base64url');
  invitation.tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  invitation.expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  await invitation.save();
  const acceptanceUrl = `${env.CLIENT_URL}/join?token=${encodeURIComponent(token)}`;
  const sent = await sendEmail({ to: invitation.email, subject: `Invitation to ${req.organization.name} on NexusOps`, text: `You have been invited to ${req.organization.name} as ${invitation.role}. Accept: ${acceptanceUrl}`, html: `<p>You have been invited to <strong>${req.organization.name}</strong> as ${invitation.role}.</p><p><a href="${acceptanceUrl}">Accept invitation</a></p><p>This link expires in seven days.</p>` });
  await recordAudit({ organization: req.organization._id, actor: req.user._id, action: 'membership.invitation.resent', entityType: 'invitation', entityId: invitation._id, summary: `Invitation resent to ${invitation.email}` });
  res.json({ success: true, data: { delivery: sent ? 'email' : 'manual', ...(sent ? {} : { acceptanceToken: token }), expiresAt: invitation.expiresAt } });
}));
router.patch('/members/:id', requireRole(...peopleManagers), asyncRoute(async (req, res) => {
  const scopedManager = ['manager', 'operations_manager', 'department_manager', 'supervisor', 'asset_manager'].includes(req.membership.role);
  const memberFilter = { _id: req.params.id, organization: req.organization._id };
  if (scopedManager) memberFilter.department = req.membership.department || null;
  const membership = await Membership.findOne(memberFilter).populate('user', 'name email');
  if (!membership) throw new AppError('Member not found', 404, 'NOT_FOUND');
  if (membership.role === 'owner') throw new AppError('Ownership changes require a dedicated transfer process', 409, 'OWNER_PROTECTED');
  if (scopedManager && ['ceo', 'admin', 'hr_manager', 'operations_manager', 'manager', 'department_manager'].includes(membership.role)) throw new AppError('You cannot change access for a management role', 403, 'FORBIDDEN');
  if (req.body.role) {
    if (!['owner', 'admin'].includes(req.membership.role) || !assignableRoles.includes(req.body.role)) throw new AppError('You cannot assign that role', 403, 'FORBIDDEN');
    if (req.body.role === 'ceo' && req.membership.role !== 'owner') throw new AppError('Only the owner can assign the executive role', 403, 'FORBIDDEN');
    if (req.membership.role === 'admin' && (membership.role === 'admin' || req.body.role === 'admin')) throw new AppError('Only an owner can manage admin access', 403, 'FORBIDDEN');
    membership.role = req.body.role;
  }
  if (typeof req.body.active === 'boolean') {
    if (!['owner', 'ceo'].includes(req.membership.role) && ['ceo', 'admin'].includes(membership.role)) throw new AppError('Only an owner can manage executive or admin access', 403, 'FORBIDDEN');
    if (req.membership.role === 'hr_manager' && ['hr_manager', 'operations_manager', 'manager', 'department_manager'].includes(membership.role)) throw new AppError('HR managers cannot suspend workspace managers', 403, 'FORBIDDEN');
    if (req.membership.role === 'manager' && ['admin', 'manager'].includes(membership.role)) throw new AppError('Managers cannot change access for admins or other managers', 403, 'FORBIDDEN');
    membership.active = req.body.active;
  }
  if (Array.isArray(req.body.skills)) membership.skills = req.body.skills.slice(0, 30).map((skill) => String(skill).trim()).filter(Boolean);
  if (req.body.department) {
    if (scopedManager && String(req.body.department) !== String(req.membership.department || '')) throw new AppError('You cannot move a member outside your department', 403, 'FORBIDDEN');
    if (!(await Department.exists({ _id: req.body.department, organization: req.organization._id }))) throw new AppError('Department not found in this workspace', 400, 'INVALID_RELATION');
    membership.department = req.body.department;
  }
  for (const field of ['reportingManager', 'supervisor']) if (req.body[field] !== undefined) {
    if (req.body[field] && !(await Membership.exists({ organization: req.organization._id, user: req.body[field], active: true, ...(membership.department ? { department: membership.department } : {}) }))) throw new AppError(`${field === 'reportingManager' ? 'Reporting manager' : 'Supervisor'} must be an active member of this department`, 400, 'INVALID_RELATION');
    membership[field] = req.body[field] || undefined;
  }
  await membership.save();
  await recordAudit({ organization: req.organization._id, actor: req.user._id, action: 'membership.updated', entityType: 'membership', entityId: membership._id, summary: `${membership.user?.email || 'Member'} updated` });
  res.json({ success: true, data: membership });
}));

router.get('/departments', asyncRoute(async (req, res) => {
  const filter = { organization: req.organization._id };
  if (['manager', 'operations_manager', 'department_manager', 'supervisor', 'asset_manager'].includes(req.membership.role)) filter._id = req.membership.department || null;
  else if (!['owner', 'ceo', 'admin', 'hr_manager'].includes(req.membership.role)) filter._id = req.membership.department || null;
  res.json({ success: true, data: await Department.find(filter).sort({ name: 1 }).populate('manager', 'name').populate('location', 'name') });
}));
router.post('/departments', requireRole('owner', 'admin', 'manager'), asyncRoute(async (req, res) => {
  if (!['owner', 'ceo', 'admin', 'manager', 'operations_manager'].includes(req.membership.role)) throw new AppError('Only organization or operations managers can create departments', 403, 'FORBIDDEN');
  const name = String(req.body.name || '').trim(); if (!name) throw new AppError('Department name is required', 400, 'VALIDATION_ERROR');
  if (req.body.manager && !(await Membership.exists({ organization: req.organization._id, user: req.body.manager, active: true }))) throw new AppError('Manager must be an active workspace member', 400, 'INVALID_RELATION');
  if (req.body.location && !(await Location.exists({ _id: req.body.location, organization: req.organization._id }))) throw new AppError('Location not found in this workspace', 400, 'INVALID_RELATION');
  const department = await Department.create({ ...req.body, name, organization: req.organization._id, createdBy: req.user._id });
  res.status(201).json({ success: true, data: department });
}));
router.patch('/departments/:id', requireRole('owner', 'admin', 'manager'), asyncRoute(async (req, res) => {
  if (['department_manager', 'supervisor'].includes(req.membership.role) && String(req.params.id) !== String(req.membership.department || '')) throw new AppError('This department is outside your scope', 403, 'FORBIDDEN');
  const changes = Object.fromEntries(Object.entries(req.body).filter(([key]) => ['name', 'code', 'manager', 'location'].includes(key)));
  if (changes.manager && !(await Membership.exists({ organization: req.organization._id, user: changes.manager, active: true }))) throw new AppError('Manager must be an active workspace member', 400, 'INVALID_RELATION');
  if (changes.location && !(await Location.exists({ _id: changes.location, organization: req.organization._id }))) throw new AppError('Location not found in this workspace', 400, 'INVALID_RELATION');
  const department = await Department.findOneAndUpdate({ _id: req.params.id, organization: req.organization._id }, changes, { new: true, runValidators: true });
  if (!department) throw new AppError('Department not found', 404, 'NOT_FOUND');
  res.json({ success: true, data: department });
}));
router.get('/teams', asyncRoute(async (req, res) => {
  let filter = { organization: req.organization._id, members: req.user._id };
  if (['owner', 'ceo', 'admin', 'hr_manager'].includes(req.membership.role)) filter = { organization: req.organization._id };
  else if (['manager', 'operations_manager', 'department_manager', 'supervisor', 'asset_manager'].includes(req.membership.role)) filter = { organization: req.organization._id, department: req.membership.department || null };
  const teams = await Team.find(filter).sort({ name: 1 }).populate('department', 'name').populate('manager supervisor members', 'name email');
  res.json({ success: true, data: teams });
}));
router.post('/teams', requireRole('owner', 'admin', 'manager', 'department_manager'), asyncRoute(async (req, res) => {
  const name = String(req.body.name || '').trim();
  const department = req.body.department || req.membership.department;
  if (name.length < 2 || name.length > 120 || !department) throw new AppError('Provide a team name and department', 400, 'VALIDATION_ERROR');
  const departmentRecord = await Department.findOne({ _id: department, organization: req.organization._id });
  if (!departmentRecord) throw new AppError('Department not found in this workspace', 400, 'INVALID_RELATION');
  if (['manager', 'operations_manager', 'department_manager', 'supervisor', 'asset_manager'].includes(req.membership.role) && String(department) !== String(req.membership.department || '')) throw new AppError('You can only create a team in your department', 403, 'FORBIDDEN');
  const managerId = req.body.manager || departmentRecord.manager;
  const supervisorId = req.body.supervisor;
  for (const userId of [managerId, supervisorId].filter(Boolean)) {
    const membership = await Membership.findOne({ organization: req.organization._id, user: userId, active: true });
    if (!membership || String(membership.department || '') !== String(department)) throw new AppError('Team leads must be active members of the selected department', 400, 'INVALID_RELATION');
  }
  const requestedMembers = Array.isArray(req.body.members) ? [...new Set(req.body.members.map(String))] : [];
  if (requestedMembers.length && await Membership.countDocuments({ organization: req.organization._id, user: { $in: requestedMembers }, active: true, department }) !== requestedMembers.length) throw new AppError('All team members must be active in the selected department', 400, 'INVALID_RELATION');
  const members = [...new Set([managerId, supervisorId, ...requestedMembers].filter(Boolean).map(String))];
  const team = await Team.create({ organization: req.organization._id, department, name, code: String(req.body.code || '').trim(), manager: managerId, supervisor: supervisorId, members, createdBy: req.user._id });
  if (members.length) await Membership.updateMany({ organization: req.organization._id, user: { $in: members }, active: true }, { $addToSet: { teams: team._id } });
  await recordAudit({ organization: req.organization._id, actor: req.user._id, action: 'team.created', entityType: 'team', entityId: team._id, summary: `Team created: ${team.name}` });
  res.status(201).json({ success: true, data: await team.populate('department manager supervisor members', 'name email') });
}));
router.patch('/teams/:id', requireRole('owner', 'admin', 'manager', 'department_manager'), asyncRoute(async (req, res) => {
  const team = await Team.findOne({ _id: req.params.id, organization: req.organization._id });
  if (!team) throw new AppError('Team not found', 404, 'NOT_FOUND');
  if (['manager', 'operations_manager', 'department_manager', 'supervisor', 'asset_manager'].includes(req.membership.role) && String(team.department) !== String(req.membership.department || '')) throw new AppError('This team is outside your department scope', 403, 'FORBIDDEN');
  if (req.body.name !== undefined) team.name = String(req.body.name).trim();
  if (req.body.code !== undefined) team.code = String(req.body.code).trim();
  for (const field of ['manager', 'supervisor']) if (req.body[field] !== undefined) {
    const member = req.body[field] ? await Membership.findOne({ organization: req.organization._id, user: req.body[field], active: true, department: team.department }) : null;
    if (req.body[field] && !member) throw new AppError('Team leads must be active members of this department', 400, 'INVALID_RELATION');
    const oldUser = team[field]; team[field] = member?.user;
    if (oldUser) await Membership.updateOne({ organization: req.organization._id, user: oldUser }, { $pull: { teams: team._id } });
    if (member) { team.members.addToSet(member.user); await Membership.updateOne({ _id: member._id }, { $addToSet: { teams: team._id } }); }
  }
  if (Array.isArray(req.body.members)) {
    const memberIds = [...new Set(req.body.members.map(String))];
    const memberRecords = await Membership.find({ organization: req.organization._id, user: { $in: memberIds }, active: true, department: team.department });
    if (memberRecords.length !== memberIds.length) throw new AppError('All team members must be active in the team department', 400, 'INVALID_RELATION');
    await Membership.updateMany({ organization: req.organization._id, teams: team._id }, { $pull: { teams: team._id } });
    team.members = [...new Set([...memberIds, String(team.manager || ''), String(team.supervisor || '')].filter(Boolean))];
    await Membership.updateMany({ organization: req.organization._id, user: { $in: team.members }, active: true }, { $addToSet: { teams: team._id } });
  }
  await team.save();
  await recordAudit({ organization: req.organization._id, actor: req.user._id, action: 'team.updated', entityType: 'team', entityId: team._id, summary: `Team updated: ${team.name}` });
  res.json({ success: true, data: await team.populate('department manager supervisor members', 'name email') });
}));
router.get('/locations', asyncRoute(async (req, res) => res.json({ success: true, data: await Location.find({ organization: req.organization._id }).sort({ name: 1 }).populate('parent', 'name type') })));
router.post('/locations', requireRole('owner', 'admin', 'manager'), asyncRoute(async (req, res) => {
  const name = String(req.body.name || '').trim(); if (!name) throw new AppError('Location name is required', 400, 'VALIDATION_ERROR');
  if (req.body.parent && !(await Location.exists({ _id: req.body.parent, organization: req.organization._id }))) throw new AppError('Parent location not found in this workspace', 400, 'INVALID_RELATION');
  const location = await Location.create({ ...req.body, name, organization: req.organization._id, createdBy: req.user._id });
  res.status(201).json({ success: true, data: location });
}));
router.patch('/locations/:id', requireRole('owner', 'admin', 'manager'), asyncRoute(async (req, res) => {
  const changes = Object.fromEntries(Object.entries(req.body).filter(([key]) => ['name', 'type', 'parent', 'address'].includes(key)));
  const current = await Location.findOne({ _id: req.params.id, organization: req.organization._id });
  if (!current) throw new AppError('Location not found', 404, 'NOT_FOUND');
  if (changes.parent && (String(changes.parent) === String(current._id) || !(await Location.exists({ _id: changes.parent, organization: req.organization._id })))) throw new AppError('Parent must be a different location in this workspace', 400, 'INVALID_RELATION');
  const location = await Location.findOneAndUpdate({ _id: req.params.id, organization: req.organization._id }, changes, { new: true, runValidators: true });
  if (!location) throw new AppError('Location not found', 404, 'NOT_FOUND');
  res.json({ success: true, data: location });
}));
export default router;
