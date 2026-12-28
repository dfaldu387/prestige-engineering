import type { Request, Response } from 'express';
import { changePasswordSchema, pageQuerySchema, profileUpdateSchema } from '@abvigor/shared';
import { parse } from '../../middleware/validate.js';
import { errors } from '../../utils/errors.js';
import { sendOk } from '../../utils/response.js';
import { profileService } from './profile.service.js';

const sessionIdOf = (req: Request) => req.params.id as string;

export const profileController = {
  async get(req: Request, res: Response) {
    sendOk(res, await profileService.getProfile(req.auth!.adminId));
  },

  async update(req: Request, res: Response) {
    const input = parse(profileUpdateSchema, req.body);
    sendOk(res, await profileService.updateProfile(req.auth!.adminId, input, req));
  },

  async changePassword(req: Request, res: Response) {
    const input = parse(changePasswordSchema, req.body);
    await profileService.changePassword(req.auth!.adminId, input, req);
    sendOk(res, { message: 'Password updated. Other sessions were signed out.' });
  },

  async uploadAvatar(req: Request, res: Response) {
    if (!req.file) throw errors.validation('Choose an image to upload');
    sendOk(res, await profileService.uploadAvatar(req.auth!.adminId, req.file, req));
  },

  async removeAvatar(req: Request, res: Response) {
    sendOk(res, await profileService.removeAvatar(req.auth!.adminId, req));
  },

  async sessions(req: Request, res: Response) {
    sendOk(res, await profileService.listSessions(req.auth!.adminId, req.auth!.sessionId));
  },

  async revokeSession(req: Request, res: Response) {
    await profileService.revokeSession(req.auth!.adminId, sessionIdOf(req), req);
    sendOk(res, { revoked: true });
  },

  async revokeOthers(req: Request, res: Response) {
    const count = await profileService.revokeOtherSessions(req.auth!.adminId, req.auth!.sessionId, req);
    sendOk(res, { revoked: count });
  },

  async loginHistory(req: Request, res: Response) {
    const { page, pageSize } = parse(pageQuerySchema, req.query);
    const result = await profileService.loginHistory(req.auth!.adminId, page, pageSize);
    sendOk(res, result.items, 200, result.meta);
  },

  async accountActivity(req: Request, res: Response) {
    sendOk(res, await profileService.accountActivity(req.auth!.adminId));
  },
};
