import type { Request, Response } from 'express';
import { forgotPasswordSchema, resetPasswordSchema } from '@abvigor/shared';
import { errors } from '../../utils/errors.js';
import { ACCESS_TOKEN_TTL_SECONDS } from '../../utils/jwt.js';
import { clearAuthCookies, REFRESH_COOKIE, setAuthCookies } from '../../utils/cookies.js';
import { sendOk } from '../../utils/response.js';
import { parse } from '../../middleware/validate.js';
import { buildCurrentAdmin, authService } from './auth.service.js';

export const authController = {
  async login(req: Request, res: Response) {
    const result = await authService.login(req.body, req);
    setAuthCookies(res, result.accessToken, result.refreshToken);
    sendOk(res, { admin: result.admin, accessTokenExpiresIn: ACCESS_TOKEN_TTL_SECONDS });
  },

  async refresh(req: Request, res: Response) {
    const token = req.cookies?.[REFRESH_COOKIE];
    if (typeof token !== 'string' || !token) throw errors.unauthenticated('No active session');
    const result = await authService.refresh(token);
    setAuthCookies(res, result.accessToken, result.refreshToken);
    sendOk(res, { accessTokenExpiresIn: ACCESS_TOKEN_TTL_SECONDS });
  },

  async logout(req: Request, res: Response) {
    await authService.logout(req.auth!.adminId, req.auth!.sessionId, req);
    clearAuthCookies(res);
    sendOk(res, { loggedOut: true });
  },

  async me(req: Request, res: Response) {
    sendOk(res, await buildCurrentAdmin(req.auth!.adminId));
  },

  async forgotPassword(req: Request, res: Response) {
    await authService.requestPasswordReset(parse(forgotPasswordSchema, req.body), req);
    sendOk(
      res,
      {
        message: 'If an account exists for that email, a password reset link has been sent.',
      },
      202,
    );
  },

  async resetPassword(req: Request, res: Response) {
    await authService.resetPassword(parse(resetPasswordSchema, req.body), req);
    sendOk(res, { message: 'Your password has been reset. Please sign in again.' });
  },
};
