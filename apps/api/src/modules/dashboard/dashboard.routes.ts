import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { pageQuerySchema } from '@abvigor/shared';
import { asyncRoute } from '../../utils/async.js';
import { sendOk } from '../../utils/response.js';
import { parse } from '../../middleware/validate.js';
import { authenticate } from '../../middleware/authenticate.js';
import { requirePermission } from '../../middleware/authorize.js';
import { dashboardService } from './dashboard.service.js';

export const dashboardRouter = Router();
dashboardRouter.use(asyncRoute(authenticate));

const rangeSchema = z.enum(['7d', '30d', '90d']).default('30d');

/**
 * @openapi
 * /dashboard/summary:
 *   get:
 *     tags: [Dashboard]
 *     summary: Live statistics computed from the database
 *     parameters:
 *       - { name: range, in: query, schema: { type: string, enum: [7d, 30d, 90d], default: 30d } }
 *     responses:
 *       200: { description: Summary, content: { application/json: { schema: { $ref: '#/components/schemas/DashboardSummary' } } } }
 *       403: { $ref: '#/components/responses/Forbidden' }
 */
dashboardRouter.get(
  '/summary',
  requirePermission('dashboard.view'),
  asyncRoute(async (req: Request, res: Response) => {
    const range = parse(rangeSchema, req.query.range);
    sendOk(res, await dashboardService.summary(range));
  }),
);

/**
 * @openapi
 * /dashboard/activity:
 *   get:
 *     tags: [Dashboard]
 *     summary: Recent audit activity across all admins
 *     parameters:
 *       - { name: range, in: query, schema: { type: string, enum: [7d, 30d, 90d], default: 30d } }
 *       - { name: page, in: query, schema: { type: integer, default: 1 } }
 *       - { name: pageSize, in: query, schema: { type: integer, default: 10, maximum: 100 } }
 *     responses:
 *       200: { description: Paginated activity }
 */
dashboardRouter.get(
  '/activity',
  requirePermission('users.view'),
  asyncRoute(async (req: Request, res: Response) => {
    const q = parse(pageQuerySchema.extend({ range: rangeSchema }), req.query);
    const result = await dashboardService.activity(q);
    sendOk(res, result.items, 200, result.meta);
  }),
);

/**
 * @openapi
 * /dashboard/login-history:
 *   get:
 *     tags: [Dashboard]
 *     summary: Recent sign-in attempts across all admins
 *     parameters:
 *       - { name: range, in: query, schema: { type: string, enum: [7d, 30d, 90d], default: 30d } }
 *       - { name: outcome, in: query, schema: { type: string, enum: [success, failed] } }
 *       - { name: page, in: query, schema: { type: integer, default: 1 } }
 *       - { name: pageSize, in: query, schema: { type: integer, default: 10, maximum: 100 } }
 *     responses:
 *       200: { description: Paginated login history }
 */
dashboardRouter.get(
  '/login-history',
  requirePermission('users.view'),
  asyncRoute(async (req: Request, res: Response) => {
    const q = parse(
      pageQuerySchema.extend({
        range: rangeSchema,
        outcome: z.enum(['success', 'failed']).optional(),
      }),
      req.query,
    );
    const result = await dashboardService.loginHistory(q);
    sendOk(res, result.items, 200, result.meta);
  }),
);
