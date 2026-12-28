import { Router, type Request, type Response } from 'express';
import { PASSWORD_MIN_LENGTH, type SystemInfo } from '@abvigor/shared';
import { env } from '../../config/env.js';
import { asyncRoute } from '../../utils/async.js';
import { sendOk } from '../../utils/response.js';
import { authenticate } from '../../middleware/authenticate.js';
import { requirePermission } from '../../middleware/authorize.js';
import { change } from '../../utils/record.js';
import { listBackups, makeBackup } from './backups.js';

export const settingsRouter = Router();
settingsRouter.use(asyncRoute(authenticate));

/**
 * @openapi
 * /settings/system:
 *   get:
 *     tags: [Settings]
 *     summary: Read-only system information and the active security policy
 *     responses:
 *       200: { description: System info, content: { application/json: { schema: { $ref: '#/components/schemas/SystemInfo' } } } }
 *       403: { $ref: '#/components/responses/Forbidden' }
 */
settingsRouter.get(
  '/system',
  requirePermission('settings.view'),
  asyncRoute(async (_req: Request, res: Response) => {
    const info: SystemInfo = {
      appName: env.APP_NAME,
      environment: env.NODE_ENV,
      apiVersion: 'v1',
      security: {
        accessTokenTtl: '15m',
        refreshTokenTtlDays: env.REFRESH_TOKEN_TTL_DAYS,
        maxFailedLoginAttempts: env.LOGIN_MAX_FAILED_ATTEMPTS,
        lockoutMinutes: env.LOGIN_LOCKOUT_MINUTES,
        passwordMinLength: PASSWORD_MIN_LENGTH,
      },
    };
    sendOk(res, info);
  }),
);

settingsRouter.get(
  '/backups',
  requirePermission('settings.view'),
  asyncRoute(async (_req, res) => sendOk(res, await listBackups())),
);
settingsRouter.post(
  '/backups',
  requirePermission('settings.edit'),
  asyncRoute(async (req, res) => {
    await makeBackup();
    const [made] = await listBackups();
    await change(req, 'backup.created', {}, async () => ({ id: made!.name, ref: made!.name, result: null }));
    sendOk(res, made, 201);
  }),
);
