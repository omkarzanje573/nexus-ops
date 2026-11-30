import authRoutes from './routes/auth.routes.js';
import organizationRoutes from './routes/organizations.routes.js';
import operationsV1Routes from './routes/operations.routes.js';
import industryProfilesRoutes from './routes/industryProfiles.routes.js';
import maintenanceRoutes from './routes/maintenance.routes.js';
import resourceRoutes, { bookingRoutes } from './routes/resources.routes.js';
import peopleRoutes from './routes/people.routes.js';
import configRoutes from './routes/config.routes.js';
import workflowRoutes from './routes/workflows.routes.js';
import notificationRoutes from './routes/notifications.routes.js';
import tasksRoutes from './routes/tasks.routes.js';
import projectRoutes from './routes/projects.routes.js';
import teamRoutes from './routes/teams.routes.js';
import employeeRoutes from './routes/employees.routes.js';
import onboardingRoutes from './routes/onboarding.routes.js';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import { env } from './config/env.js';
import healthRoutes from './routes/health.routes.js';
import { notFoundHandler, errorHandler } from './middleware/errorHandler.js';

const app = express();

app.use(helmet());

app.use(
  cors({
    origin: env.CLIENT_URL,
    credentials: true,
  })
);

app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true, limit: '2mb' }));
app.use(cookieParser());

app.use((req, res, next) => {
  if (req.cookies?.nexus_session && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    const origin = req.get('origin');
    if (origin && origin !== env.CLIENT_URL) return res.status(403).json({ success: false, error: { code: 'CSRF_REJECTED', message: 'Request origin is not allowed.' } });
  }
  next();
});

if (env.NODE_ENV !== 'test') {
  app.use(morgan('dev'));
}

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: {
      code: 'RATE_LIMIT_EXCEEDED',
      message: 'Too many requests, please try again later.',
    },
  },
});
app.use('/api', apiLimiter);

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 12,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: { code: 'AUTH_RATE_LIMIT_EXCEEDED', message: 'Too many authentication attempts. Please try again later.' } },
});

app.use('/api/health', healthRoutes);
app.use('/api/auth/register', authLimiter);
app.use('/api/auth/login', authLimiter);
app.use('/api/auth/verify-email', authLimiter);
app.use('/api/auth/resend-verification', authLimiter);
app.use('/api/auth/forgot-password', authLimiter);
app.use('/api/auth/reset-password', authLimiter);
app.use('/api/v1/invitations/request-link', authLimiter);
app.use('/api/v1/invitations/verify-email-code', authLimiter);
app.use('/api/auth', authRoutes);
app.use('/api/v1/organizations', organizationRoutes);
app.use('/api/v1/industry-profiles', industryProfilesRoutes);
app.use('/api/v1/maintenance', maintenanceRoutes);
app.use('/api/v1/resources', resourceRoutes);
app.use('/api/v1/bookings', bookingRoutes);
// Specific routes must run before the generic operations router, which requires
// an existing organization. Invitation acceptance is how a new member gets one.
// Keep the dedicated team endpoint ahead of the broad people router so the
// canonical /api/v1/teams route is always registered and handled explicitly.
app.use('/api/v1/teams', teamRoutes);
app.use('/api/v1', peopleRoutes);
app.use('/api/v1', configRoutes);
app.use('/api/v1/workflows', workflowRoutes);
app.use('/api/v1/notifications', notificationRoutes);
app.use('/api/v1/tasks', tasksRoutes);
app.use('/api/v1/projects', projectRoutes);
app.use('/api/v1/employees', employeeRoutes);
app.use('/api/v1/onboarding', onboardingRoutes);
app.use('/api/v1', operationsV1Routes);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
