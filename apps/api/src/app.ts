import path from 'node:path';
import express, { type Express } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import swaggerUi from 'swagger-ui-express';
import { env } from './config/env.js';
import { db } from './database/db.js';
import { sql } from 'drizzle-orm';
import { openApiSpec } from './docs/openapi.js';
import { csrfProtection } from './middleware/csrf.js';
import { errorHandler, notFoundHandler, requestId } from './middleware/error-handler.js';
import { apiRateLimit } from './middleware/rate-limit.js';
import { authRouter } from './modules/auth/auth.routes.js';
import { productionRouter } from './modules/production/production.routes.js';
import { profileRouter } from './modules/profile/profile.routes.js';
import { dashboardRouter } from './modules/dashboard/dashboard.routes.js';
import { usersRouter } from './modules/users/users.routes.js';
import { rolesRouter } from './modules/roles/roles.routes.js';
import { permissionsRouter } from './modules/permissions/permissions.routes.js';
import { notificationsRouter } from './modules/notifications/notifications.routes.js';
import { settingsRouter } from './modules/settings/settings.routes.js';
import { mastersRouter } from './modules/masters/masters.routes.js';
import { ordersRouter } from './modules/orders/orders.routes.js';
import { purchasesRouter } from './modules/purchases/purchases.routes.js';
import { jobsRouter } from './modules/jobs/jobs.routes.js';
import { inspectionsRouter } from './modules/inspections/inspections.routes.js';
import { jobworkRouter } from './modules/jobwork/jobwork.routes.js';
import { dispatchesRouter } from './modules/dispatches/dispatches.routes.js';
import { attendanceRouter } from './modules/attendance/attendance.routes.js';
import { filesRouter } from './modules/files/files.routes.js';
import { summaryRouter } from './modules/summary/summary.routes.js';
import { serveWeb } from './middleware/serve-web.js';
import { apiRoute } from './utils/route-prefix.js';

export function createApp(): Express {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', env.TRUST_PROXY);

  app.use(requestId);

  // Swagger UI needs inline scripts, so it gets its own relaxed CSP and is disabled in production.
  if (env.NODE_ENV !== 'production') {
    app.get('/api/v1/openapi.json', (_req, res) => res.json(openApiSpec));
    app.use('/api/docs', helmet({ contentSecurityPolicy: false }), swaggerUi.serve, swaggerUi.setup(openApiSpec));
  }

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          imgSrc: ["'self'", 'data:', 'blob:'],
          // Document scanning runs in the browser: a worker with WebAssembly, all served from here.
          scriptSrc: ["'self'", "'wasm-unsafe-eval'"],
          workerSrc: ["'self'"],
          connectSrc: ["'self'", 'data:', 'blob:'],
          objectSrc: ["'none'"],
          frameAncestors: ["'none'"],
          baseUri: ["'none'"],
          formAction: ["'self'"],
        },
      },
      strictTransportSecurity: env.COOKIE_SECURE ? { maxAge: 31_536_000, includeSubDomains: true } : false,
      crossOriginResourcePolicy: { policy: 'same-site' },
      referrerPolicy: { policy: 'no-referrer' },
    }),
  );

  app.use(
    cors({
      origin: env.WEB_ORIGIN.split(',').map((o) => o.trim()),
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
      allowedHeaders: ['Content-Type', 'X-CSRF-Token', 'X-Request-Id', 'Authorization'],
      exposedHeaders: ['X-Request-Id'],
      maxAge: 600,
    }),
  );

  app.use(cookieParser());
  app.use(express.json({ limit: '500kb', strict: true }));

  app.use('/api', apiRateLimit);

  // Only profile pictures are public. Business documents go through /files, which checks permissions.
  app.use(
    '/uploads/avatars',
    express.static(path.resolve(process.cwd(), env.UPLOAD_DIR, 'avatars'), {
      dotfiles: 'deny',
      index: false,
      setHeaders: (res) => {
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self'");
        res.setHeader('Cache-Control', 'private, max-age=3600');
      },
    }),
  );

  app.get(apiRoute('/health'), async (_req, res, next) => {
    try {
      await db.execute(sql`select 1`);
      res.json({ success: true, data: { status: 'ok', database: 'up' } });
    } catch (err) {
      next(err);
    }
  });

  app.use('/api/v1', csrfProtection);
  app.use(apiRoute('/auth'), authRouter);
  app.use(apiRoute('/profile'), profileRouter);
  app.use(apiRoute('/dashboard'), dashboardRouter);
  app.use(apiRoute('/masters'), mastersRouter);
  app.use(apiRoute('/orders'), ordersRouter);
  app.use(apiRoute('/purchases'), purchasesRouter);
  app.use(apiRoute('/jobs'), jobsRouter);
  app.use(apiRoute('/inspections'), inspectionsRouter);
  app.use(apiRoute('/jobwork'), jobworkRouter);
  app.use(apiRoute('/dispatches'), dispatchesRouter);
  app.use(apiRoute('/attendance'), attendanceRouter);
  app.use(apiRoute('/production'), productionRouter);
  app.use(apiRoute('/files'), filesRouter);
  app.use(apiRoute('/summary'), summaryRouter);
  app.use(apiRoute('/users'), usersRouter);
  app.use(apiRoute('/roles'), rolesRouter);
  app.use(apiRoute('/permissions'), permissionsRouter);
  app.use(apiRoute('/notifications'), notificationsRouter);
  app.use(apiRoute('/settings'), settingsRouter);

  if (env.NODE_ENV === 'production') serveWeb(app);
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
