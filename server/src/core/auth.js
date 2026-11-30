import crypto from 'crypto';
import User from '../../models/User.js';
import Membership from '../../models/Membership.js';
import { AppError } from '../utils/AppError.js';
import { env } from '../config/env.js';

const secret = env.JWT_ACCESS_SECRET;
export const hashPassword = async (password) => {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = await new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, 64, (error, key) => error ? reject(error) : resolve(key.toString('hex')));
  });
  return `${salt}:${hash}`;
};
export const verifyPassword = async (password, stored) => {
  const [salt, expected] = (stored || '').split(':');
  if (!salt || !expected) return false;
  const actual = await new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, 64, (error, key) => error ? reject(error) : resolve(key.toString('hex')));
  });
  const actualBuffer = Buffer.from(actual, 'hex');
  const expectedBuffer = Buffer.from(expected, 'hex');
  return actualBuffer.length === expectedBuffer.length && crypto.timingSafeEqual(actualBuffer, expectedBuffer);
};
export const issueToken = (userId, version = 0) => {
  const payload = Buffer.from(JSON.stringify({ sub: userId, ver: version, exp: Date.now() + 12 * 60 * 60 * 1000 })).toString('base64url');
  const signature = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  return `${payload}.${signature}`;
};
const decodeToken = (token) => {
  const [payload, signature] = (token || '').split('.');
  if (!payload || !signature) return null;
  const expected = crypto.createHmac('sha256', secret).update(payload).digest();
  let actual;
  try { actual = Buffer.from(signature, 'base64url'); } catch { return null; }
  if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) return null;
  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString());
    return decoded.exp > Date.now() ? decoded : null;
  } catch { return null; }
};

const authenticateRequest = async (req, res, next, { selectOrganization = true } = {}) => {
  try {
    const token = req.cookies?.nexus_session || req.get('authorization')?.replace(/^Bearer\s+/i, '');
    const claims = decodeToken(token);
    if (!claims) throw new AppError('Sign in to continue', 401, 'UNAUTHENTICATED');
    const user = await User.findById(claims.sub).select('+authVersion');
    if (!user?.isActive) throw new AppError('Account is unavailable', 401, 'UNAUTHENTICATED');
    if ((claims.ver || 0) !== (user.authVersion || 0)) throw new AppError('Session has expired. Sign in again.', 401, 'UNAUTHENTICATED');
    req.user = user;
    const membershipQuery = { user: user._id, active: true };
    // Workspace creation is user scoped. A stale browser selection must not
    // block a user from creating another workspace.
    const requestedOrg = selectOrganization ? (req.get('x-organization-id') || req.query.organizationId) : null;
    if (requestedOrg) membershipQuery.organization = requestedOrg;
    const membership = await Membership.findOne(membershipQuery).populate('organization');
    if (requestedOrg && !membership) throw new AppError('Organization access denied', 403, 'FORBIDDEN');
    req.membership = membership || null;
    req.organization = membership?.organization || null;
    next();
  } catch (error) { next(error); }
};

export const authenticate = (req, res, next) => authenticateRequest(req, res, next);
export const authenticateWithoutOrganization = (req, res, next) => authenticateRequest(req, res, next, { selectOrganization: false });

export const requireOrganization = (req, res, next) => {
  if (!req.organization) return next(new AppError('Create or select an organization first', 409, 'ORGANIZATION_REQUIRED'));
  next();
};

export const requireModule = (...modules) => (req, res, next) => {
  if (!req.organization || !modules.every((module) => req.organization.modules.includes(module))) return next(new AppError('This feature is not enabled for the organization', 403, 'MODULE_DISABLED'));
  next();
};

export const requireRole = (...roles) => (req, res, next) => {
  const managerRoles = ['operations_manager', 'department_manager', 'supervisor', 'asset_manager', 'hr_manager'];
  const allowed = new Set([...roles, ...(roles.includes('manager') ? managerRoles : [])]);
  if (!req.membership || !allowed.has(req.membership.role)) return next(new AppError('You do not have permission to perform this action', 403, 'FORBIDDEN'));
  next();
};
