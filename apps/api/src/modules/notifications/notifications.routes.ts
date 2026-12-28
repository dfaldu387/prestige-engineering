import { Router, type Request, type Response } from 'express';
import { asyncRoute } from '../../utils/async.js';
import { errors } from '../../utils/errors.js';
import { sendOk } from '../../utils/response.js';
import { authenticate } from '../../middleware/authenticate.js';
import { notificationService } from './notification.service.js';

export const notificationsRouter = Router();
notificationsRouter.use(asyncRoute(authenticate));

/**
 * @openapi
 * /notifications:
 *   get:
 *     tags: [Notifications]
 *     summary: Notifications for the signed-in admin (newest first) and unread count
 *     responses:
 *       200: { description: Notifications }
 */
notificationsRouter.get(
  '/',
  asyncRoute(async (req: Request, res: Response) => {
    sendOk(res, await notificationService.list(req.auth!.adminId));
  }),
);

/**
 * @openapi
 * /notifications/read-all:
 *   post:
 *     tags: [Notifications]
 *     summary: Mark all notifications as read
 *     responses:
 *       200: { description: Done }
 */
notificationsRouter.post(
  '/read-all',
  asyncRoute(async (req: Request, res: Response) => {
    await notificationService.markAllRead(req.auth!.adminId);
    sendOk(res, { ok: true });
  }),
);

/**
 * @openapi
 * /notifications/{id}/read:
 *   post:
 *     tags: [Notifications]
 *     summary: Mark one notification as read
 *     parameters:
 *       - { name: id, in: path, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: Marked }
 *       404: { $ref: '#/components/responses/NotFound' }
 */
notificationsRouter.post(
  '/:id/read',
  asyncRoute(async (req: Request, res: Response) => {
    const ok = await notificationService.markRead(req.auth!.adminId, req.params.id as string);
    if (!ok) throw errors.notFound('Notification');
    sendOk(res, { ok: true });
  }),
);
