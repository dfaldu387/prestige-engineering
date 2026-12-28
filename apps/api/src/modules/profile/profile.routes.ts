import { Router } from 'express';
import { asyncRoute } from '../../utils/async.js';
import { authenticate } from '../../middleware/authenticate.js';
import { requirePermission } from '../../middleware/authorize.js';
import { avatarUpload } from './avatar.js';
import { profileController as c } from './profile.controller.js';

export const profileRouter = Router();

profileRouter.use(asyncRoute(authenticate));

/**
 * @openapi
 * /profile:
 *   get:
 *     tags: [Profile]
 *     summary: Get the signed-in admin's profile
 *     responses:
 *       200: { description: Profile, content: { application/json: { schema: { $ref: '#/components/schemas/AdminProfile' } } } }
 *       403: { $ref: '#/components/responses/Forbidden' }
 */
profileRouter.get('/', requirePermission('profile.view'), asyncRoute(c.get));

/**
 * @openapi
 * /profile:
 *   patch:
 *     tags: [Profile]
 *     summary: Update personal information
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/ProfileUpdate' }
 *     responses:
 *       200: { description: Updated profile }
 *       400: { $ref: '#/components/responses/ValidationError' }
 *       409: { $ref: '#/components/responses/Conflict' }
 */
profileRouter.patch('/', requirePermission('profile.edit'), asyncRoute(c.update));

/**
 * @openapi
 * /profile/password:
 *   patch:
 *     tags: [Profile]
 *     summary: Change password (verifies current password, signs out other sessions)
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [currentPassword, newPassword, confirmPassword]
 *             properties:
 *               currentPassword: { type: string, format: password }
 *               newPassword: { type: string, format: password }
 *               confirmPassword: { type: string, format: password }
 *     responses:
 *       200: { description: Password changed }
 *       400: { $ref: '#/components/responses/ValidationError' }
 */
profileRouter.patch('/password', requirePermission('profile.edit'), asyncRoute(c.changePassword));

/**
 * @openapi
 * /profile/avatar:
 *   post:
 *     tags: [Profile]
 *     summary: Upload or replace the profile picture (PNG, JPEG or WebP, max 2 MB)
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             properties:
 *               avatar: { type: string, format: binary }
 *     responses:
 *       200: { description: Updated profile }
 *       413: { $ref: '#/components/responses/PayloadTooLarge' }
 *       415: { $ref: '#/components/responses/UnsupportedMedia' }
 */
profileRouter.post('/avatar', requirePermission('profile.edit'), avatarUpload, asyncRoute(c.uploadAvatar));

/**
 * @openapi
 * /profile/avatar:
 *   delete:
 *     tags: [Profile]
 *     summary: Remove the profile picture
 *     responses:
 *       200: { description: Updated profile }
 */
profileRouter.delete('/avatar', requirePermission('profile.edit'), asyncRoute(c.removeAvatar));

/**
 * @openapi
 * /profile/sessions:
 *   get:
 *     tags: [Profile]
 *     summary: List active sessions for the signed-in admin
 *     responses:
 *       200: { description: Sessions }
 */
profileRouter.get('/sessions', requirePermission('profile.view'), asyncRoute(c.sessions));

/**
 * @openapi
 * /profile/sessions/logout-others:
 *   post:
 *     tags: [Profile]
 *     summary: Revoke every session except the current one
 *     responses:
 *       200: { description: Number of sessions revoked }
 */
profileRouter.post('/sessions/logout-others', requirePermission('profile.edit'), asyncRoute(c.revokeOthers));

/**
 * @openapi
 * /profile/sessions/{id}:
 *   delete:
 *     tags: [Profile]
 *     summary: Revoke one of your own sessions
 *     parameters:
 *       - { name: id, in: path, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: Revoked }
 *       404: { $ref: '#/components/responses/NotFound' }
 */
profileRouter.delete('/sessions/:id', requirePermission('profile.edit'), asyncRoute(c.revokeSession));

/**
 * @openapi
 * /profile/login-history:
 *   get:
 *     tags: [Profile]
 *     summary: Recent sign-in attempts for this account (successful and failed)
 *     parameters:
 *       - { name: page, in: query, schema: { type: integer, minimum: 1, default: 1 } }
 *       - { name: pageSize, in: query, schema: { type: integer, minimum: 1, maximum: 100, default: 10 } }
 *     responses:
 *       200: { description: Paginated login history }
 */
profileRouter.get('/login-history', requirePermission('profile.view'), asyncRoute(c.loginHistory));

/**
 * @openapi
 * /profile/account-activity:
 *   get:
 *     tags: [Profile]
 *     summary: Account timestamps (creation, last login, last password change)
 *     responses:
 *       200: { description: Account activity }
 */
profileRouter.get('/account-activity', requirePermission('profile.view'), asyncRoute(c.accountActivity));
