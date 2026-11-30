import crypto from 'crypto';
import { Router } from 'express';
import User from '../../models/User.js';
import Membership from '../../models/Membership.js';
import Organization from '../../models/Organization.js';
import { authenticate, authenticateWithoutOrganization, hashPassword, issueToken, verifyPassword } from '../core/auth.js';
import { sendEmail } from '../core/mailer.js';
import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';

const router = Router();
const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');
const newToken = () => crypto.randomBytes(32).toString('base64url');
const verificationUrl = (token) => `${env.CLIENT_URL}/verify-email?token=${encodeURIComponent(token)}`;
const resetUrl = (token) => `${env.CLIENT_URL}/reset-password?token=${encodeURIComponent(token)}`;
const membershipsFor = async (user) => {
  // Restore owner access for every workspace this account created, even if it
  // also belongs to other workspaces. Membership roles are workspace-scoped.
  const ownedOrganizations = await Organization.find({ createdBy: user._id }).select('_id');
  if (ownedOrganizations.length) {
    const repairs = ownedOrganizations.map(({ _id }) => ({
      updateOne: {
        filter: { organization: _id, user: user._id },
        update: { $set: { role: 'owner', active: true }, $setOnInsert: { organization: _id, user: user._id } },
        upsert: true,
      },
    }));
    await Membership.bulkWrite(repairs, { ordered: false });
  }
  return Membership.find({ user: user._id, active: true }).populate('organization', 'name slug industry modules');
};
const setSession = (res, user) => {
  res.cookie('nexus_session', issueToken(user.id, user.authVersion || 0), {
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: env.NODE_ENV === 'production' ? 'none' : 'strict',
    maxAge: 12 * 60 * 60 * 1000,
    path: '/',
  });
};
const deliverVerification = async (user) => {
  const token = newToken();
  user.verificationTokenHash = hashToken(token);
  user.verificationExpiresAt = new Date(Date.now() + 30 * 60 * 1000);
  await user.save();
  const url = verificationUrl(token);
  const sent = await sendEmail({ to: user.email, subject: 'Verify your NexusOps email', text: `Verify your account: ${url}`, html: `<p>Verify your NexusOps account.</p><p><a href="${url}">Verify email</a></p><p>This link expires in 30 minutes.</p>` });
  return sent ? {} : { developmentVerificationUrl: url };
};

router.post('/register', async (req, res, next) => {
  try {
    const name = String(req.body.name || req.body.fullName || '').trim();
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    if (name.length < 2 || name.length > 120 || !/^\S+@\S+\.\S+$/.test(email) || password.length < 8 || password.length > 128) throw new AppError('Enter a name, valid email, and password between 8 and 128 characters', 400, 'VALIDATION_ERROR');
    if (await User.exists({ email })) throw new AppError('An account already exists for this email', 409, 'EMAIL_IN_USE');
    const user = await User.create({ name, email, passwordHash: await hashPassword(password), emailVerified: false });
    const delivery = await deliverVerification(user);
    res.status(201).json({ success: true, data: { user: { id: user.id, name, email }, verificationRequired: true, ...delivery } });
  } catch (error) { next(error); }
});

router.post('/verify-email', async (req, res, next) => {
  try {
    const token = String(req.body.token || '');
    if (!token) throw new AppError('Verification token is required', 400, 'VALIDATION_ERROR');
    const user = await User.findOne({ verificationTokenHash: hashToken(token), verificationExpiresAt: { $gt: new Date() } }).select('+verificationTokenHash +verificationExpiresAt +authVersion');
    if (!user) throw new AppError('Verification link is invalid or expired. Request a new one.', 400, 'INVALID_VERIFICATION_TOKEN');
    user.emailVerified = true;
    user.verificationTokenHash = undefined;
    user.verificationExpiresAt = undefined;
    await user.save();
    setSession(res, user);
    res.json({ success: true, data: { user: { id: user.id, name: user.name, email: user.email }, verified: true } });
  } catch (error) { next(error); }
});

router.post('/resend-verification', async (req, res, next) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const user = await User.findOne({ email, emailVerified: false });
    if (!user) return res.json({ success: true, data: { message: 'If the account can be verified, a new link has been issued.' } });
    const delivery = await deliverVerification(user);
    res.json({ success: true, data: { message: 'If the account can be verified, a new link has been issued.', ...(env.NODE_ENV === 'development' ? delivery : {}) } });
  } catch (error) { next(error); }
});

router.post('/login', async (req, res, next) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    if (password.length > 128) throw new AppError('Email or password is incorrect', 401, 'INVALID_CREDENTIALS');
    const user = await User.findOne({ email }).select('+passwordHash +authVersion');
    if (!user || !user.isActive || !(await verifyPassword(password, user.passwordHash))) throw new AppError('Email or password is incorrect', 401, 'INVALID_CREDENTIALS');
    if (!user.emailVerified) throw new AppError('Verify your email before signing in. Request a new link if needed.', 403, 'EMAIL_NOT_VERIFIED');
    setSession(res, user);
    const memberships = await membershipsFor(user);
    res.json({ success: true, data: { user: { id: user.id, name: user.name, email: user.email }, memberships } });
  } catch (error) { next(error); }
});

router.post('/forgot-password', async (req, res, next) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const user = await User.findOne({ email, emailVerified: true, isActive: true });
    if (!user) return res.json({ success: true, data: { message: 'If the account exists, reset instructions will be sent.' } });
    const token = newToken();
    user.passwordResetTokenHash = hashToken(token);
    user.passwordResetExpiresAt = new Date(Date.now() + 30 * 60 * 1000);
    await user.save();
    const url = resetUrl(token);
    const sent = await sendEmail({ to: user.email, subject: 'Reset your NexusOps password', text: `Reset your password: ${url}`, html: `<p>A password reset was requested for your NexusOps account.</p><p><a href="${url}">Reset password</a></p><p>This link expires in 30 minutes.</p>` });
    res.json({ success: true, data: { message: 'If the account exists, reset instructions will be sent.', ...(sent ? {} : { developmentResetUrl: url }) } });
  } catch (error) { next(error); }
});

router.post('/reset-password', async (req, res, next) => {
  try {
    const token = String(req.body.token || ''); const password = String(req.body.password || '');
    if (password.length < 8 || password.length > 128) throw new AppError('Password must be between 8 and 128 characters', 400, 'VALIDATION_ERROR');
    const user = await User.findOne({ passwordResetTokenHash: hashToken(token), passwordResetExpiresAt: { $gt: new Date() }, isActive: true }).select('+passwordResetTokenHash +passwordResetExpiresAt +authVersion');
    if (!user) throw new AppError('Password reset link is invalid or expired. Request another one.', 400, 'INVALID_RESET_TOKEN');
    user.passwordHash = await hashPassword(password);
    user.authVersion = (user.authVersion || 0) + 1;
    user.passwordResetTokenHash = undefined; user.passwordResetExpiresAt = undefined;
    await user.save();
    res.json({ success: true, data: { message: 'Password updated. You can now sign in.' } });
  } catch (error) { next(error); }
});

router.get('/me', authenticateWithoutOrganization, async (req, res, next) => {
  try {
    const memberships = await membershipsFor(req.user);
    res.json({ success: true, data: { user: { id: req.user.id, name: req.user.name, email: req.user.email }, memberships } });
  } catch (error) { next(error); }
});
router.post('/logout', (req, res) => {
  res.clearCookie('nexus_session', { httpOnly: true, secure: env.NODE_ENV === 'production', sameSite: env.NODE_ENV === 'production' ? 'none' : 'strict', path: '/' });
  res.json({ success: true, message: 'Signed out' });
});
router.post('/logout-all', authenticate, async (req, res, next) => {
  try {
    await User.updateOne({ _id: req.user._id }, { $inc: { authVersion: 1 } });
    res.clearCookie('nexus_session', { httpOnly: true, secure: env.NODE_ENV === 'production', sameSite: env.NODE_ENV === 'production' ? 'none' : 'strict', path: '/' });
    res.json({ success: true, data: { message: 'All sessions have been signed out.' } });
  } catch (error) { next(error); }
});

export default router;
