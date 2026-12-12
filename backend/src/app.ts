import express, { Application, Request, Response } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env.js';
import { requestLogger } from './middlewares/requestLogger.js';
import { errorHandler } from './middlewares/errorHandler.js';
import { healthRouter } from './routes/health.routes.js';
import { authRouter } from './routes/auth.routes.js';
import { organisationRouter } from './routes/organisation.routes.js';
import { userRouter } from './routes/user.routes.js';
import { roleRouter } from './routes/role.routes.js';
import { agentRouter } from './routes/agent.routes.js';
import { attendanceRouter } from './routes/attendance.routes.js';
import { systemEventRouter } from './routes/systemEvent.routes.js';
import { appActivityRouter } from './routes/appActivity.routes.js';
import { browserActivityRouter } from './routes/browserActivity.routes.js';
import { screenshotRouter } from './routes/screenshot.routes.js';
import { reportRouter } from './routes/report.routes.js';
import { auditLogRouter } from './routes/auditLog.routes.js';
import { dashboardRouter } from './routes/dashboard.routes.js';
import { platformRouter } from './routes/platform.routes.js';
import { notificationRouter } from './routes/notification.routes.js';
import { apiGlobalRateLimiter } from './middlewares/rateLimiter.js';

export function createApp(): Application {
  const app: Application = express();

  // Trust reverse proxy (e.g. Render) so req.ip and rate-limiting use real client IP
  if (env.TRUST_PROXY) {
    app.set('trust proxy', env.TRUST_PROXY);
  }

  // Phase 13: Enhanced Security Headers via Helmet
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          imgSrc: ["'self'", 'data:', 'blob:', 'https://*.digitaloceanspaces.com'],
        },
      },
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
      hidePoweredBy: true,
      xssFilter: true,
      noSniff: true,
    })
  );

  // CORS configuration (supports comma-separated origins; allows requests with no Origin header such as Python agent)
  const allowedOrigins = env.CORS_ORIGIN.split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) {
          return callback(null, true);
        }
        const normalized = origin.trim().replace(/\/+$/, '');
        if (allowedOrigins.includes(normalized)) {
          return callback(null, true);
        }
        return callback(new Error(`Origin ${origin} not allowed by CORS`));
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'X-Device-Token', 'X-Organisation-Id'],
    })
  );

  // Body parsers
  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true, limit: '10mb' }));

  // HTTP Request logging
  app.use(requestLogger);

  // Health and Diagnostic Routes
  app.use(healthRouter);

  // Phase 13: General API rate limiting for /api/v1
  app.use('/api/v1', apiGlobalRateLimiter);

  // Core API Endpoints
  app.use('/api/v1/auth', authRouter);
  app.use('/api/v1/organisations', organisationRouter);
  app.use('/api/v1/users', userRouter);
  app.use('/api/v1/roles', roleRouter);
  app.use('/api/v1/agents', agentRouter);
  app.use('/api/v1/attendance', attendanceRouter);
  app.use('/api/v1/system-events', systemEventRouter);
  app.use('/api/v1/app-activity', appActivityRouter);
  app.use('/api/v1/browser-activity', browserActivityRouter);
  app.use('/api/v1/screenshots', screenshotRouter);
  app.use('/api/v1/reports', reportRouter);
  app.use('/api/v1/audit-logs', auditLogRouter);
  app.use('/api/v1/dashboard', dashboardRouter);
  app.use('/api/v1/platform', platformRouter);
  app.use('/api/v1/notifications', notificationRouter);

  // API Root Welcome
  app.get('/api/v1', (req: Request, res: Response) => {
    res.json({
      success: true,
      message: 'Workforce Monitoring & Multi-Tenant Management API v1',
      data: {
        documentation: '/docs',
        health: '/api/v1/health',
        auth: '/api/v1/auth',
        organisations: '/api/v1/organisations',
        users: '/api/v1/users',
        agents: '/api/v1/agents',
        attendance: '/api/v1/attendance',
        systemEvents: '/api/v1/system-events',
        appActivity: '/api/v1/app-activity',
        reports: '/api/v1/reports',
        auditLogs: '/api/v1/audit-logs',
      },
    });
  });

  // 404 Handler
  app.use((req: Request, res: Response) => {
    res.status(404).json({
      success: false,
      message: `Endpoint ${req.method} ${req.originalUrl} not found`,
      errorCode: 'ROUTE_NOT_FOUND',
    });
  });

  // Centralized Error Handler
  app.use(errorHandler);

  return app;
}
