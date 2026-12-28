import { Router } from 'express';
import { loginSchema } from '@abvigor/shared';
import { asyncRoute } from '../../utils/async.js';
import { authenticate } from '../../middleware/authenticate.js';
import { validateBody } from '../../middleware/validate.js';
import { loginRateLimit, passwordResetRateLimit } from '../../middleware/rate-limit.js';
import { authController } from './auth.controller.js';

export const authRouter = Router();

/**
 * @openapi
 * /auth/login:
 *   post:
 *     tags: [Authentication]
 *     summary: Sign in with email and password
 *     description: Sets HttpOnly `access_token` and `refresh_token` cookies and a readable `csrf_token` cookie.
 *     security: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/LoginRequest' }
 *     responses:
 *       200: { description: Signed in, content: { application/json: { schema: { $ref: '#/components/schemas/LoginResponse' } } } }
 *       400: { $ref: '#/components/responses/ValidationError' }
 *       401: { $ref: '#/components/responses/InvalidCredentials' }
 *       403: { $ref: '#/components/responses/Forbidden' }
 *       423: { $ref: '#/components/responses/Locked' }
 *       429: { $ref: '#/components/responses/RateLimited' }
 */
authRouter.post('/login', loginRateLimit, validateBody(loginSchema), asyncRoute(authController.login));

/**
 * @openapi
 * /auth/refresh:
 *   post:
 *     tags: [Authentication]
 *     summary: Rotate the refresh token and issue a new access token
 *     security: [{ csrfHeader: [] }]
 *     responses:
 *       200: { description: Session renewed }
 *       401: { $ref: '#/components/responses/Unauthenticated' }
 */
authRouter.post('/refresh', asyncRoute(authController.refresh));

/**
 * @openapi
 * /auth/logout:
 *   post:
 *     tags: [Authentication]
 *     summary: Revoke the current session and clear cookies
 *     security: [{ cookieAuth: [] }, { csrfHeader: [] }]
 *     responses:
 *       200: { description: Signed out }
 *       401: { $ref: '#/components/responses/Unauthenticated' }
 */
authRouter.post('/logout', asyncRoute(authenticate), asyncRoute(authController.logout));

/**
 * @openapi
 * /auth/me:
 *   get:
 *     tags: [Authentication]
 *     summary: Current admin, roles and resolved permissions
 *     security: [{ cookieAuth: [] }]
 *     responses:
 *       200: { description: Current admin, content: { application/json: { schema: { $ref: '#/components/schemas/CurrentAdmin' } } } }
 *       401: { $ref: '#/components/responses/Unauthenticated' }
 */
authRouter.get('/me', asyncRoute(authenticate), asyncRoute(authController.me));

/**
 * @openapi
 * /auth/forgot-password:
 *   post:
 *     tags: [Authentication]
 *     summary: Request a password reset email (always returns 202)
 *     security: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { type: object, required: [email], properties: { email: { type: string, format: email } } }
 *     responses:
 *       202: { description: Generic acknowledgement }
 *       429: { $ref: '#/components/responses/RateLimited' }
 */
authRouter.post('/forgot-password', passwordResetRateLimit, asyncRoute(authController.forgotPassword));

/**
 * @openapi
 * /auth/reset-password:
 *   post:
 *     tags: [Authentication]
 *     summary: Set a new password using a single-use reset token
 *     security: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [token, password, confirmPassword]
 *             properties:
 *               token: { type: string }
 *               password: { type: string, format: password }
 *               confirmPassword: { type: string, format: password }
 *     responses:
 *       200: { description: Password updated; all sessions revoked }
 *       400: { $ref: '#/components/responses/ValidationError' }
 */
authRouter.post('/reset-password', asyncRoute(authController.resetPassword));
