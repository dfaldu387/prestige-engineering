import { Router } from 'express';
import { jobQuerySchema, jobSchema } from '@abvigor/shared';
import { authenticate } from '../../middleware/authenticate.js';
import { requirePermission } from '../../middleware/authorize.js';
import { parse } from '../../middleware/validate.js';
import { asyncRoute } from '../../utils/async.js';
import { uuidParam } from '../../utils/query.js';
import { sendOk } from '../../utils/response.js';
import { jobsService as service } from './jobs.service.js';

export const jobsRouter = Router();
jobsRouter.use(asyncRoute(authenticate));

/**
 * @openapi
 * /jobs:
 *   get:
 *     tags: [Jobs]
 *     summary: Job cards with the state of every stage on their route
 *     responses:
 *       200: { description: Paginated job cards }
 *   post:
 *     tags: [Jobs]
 *     summary: Raise a job card, from a buyer order item or for stock
 *     responses:
 *       201: { description: The job card }
 * /jobs/{id}/{action}:
 *   post:
 *     tags: [Jobs]
 *     summary: Close a job short, cancel it, or reopen it
 *     parameters:
 *       - { name: id, in: path, required: true, schema: { type: string, format: uuid } }
 *       - { name: action, in: path, required: true, schema: { type: string, enum: [close, cancel, reopen] } }
 *     responses:
 *       200: { description: The job card }
 */
jobsRouter.get(
  '/',
  requirePermission('jobs.view'),
  asyncRoute(async (req, res) => {
    const { items, meta } = await service.list(parse(jobQuerySchema, req.query));
    sendOk(res, items, 200, meta);
  }),
);
jobsRouter.get(
  '/:id',
  requirePermission('jobs.view'),
  asyncRoute(async (req, res) => sendOk(res, await service.get(uuidParam(req)))),
);
jobsRouter.post(
  '/',
  requirePermission('jobs.edit'),
  asyncRoute(async (req, res) => sendOk(res, await service.save(null, parse(jobSchema, req.body), req), 201)),
);
jobsRouter.put(
  '/:id',
  requirePermission('jobs.edit'),
  asyncRoute(async (req, res) => sendOk(res, await service.save(uuidParam(req), parse(jobSchema, req.body), req))),
);
for (const [action, right] of [
  ['close', 'jobs.edit'],
  ['reopen', 'jobs.edit'],
  ['cancel', 'jobs.delete'],
] as const) {
  jobsRouter.post(
    `/:id/${action}`,
    requirePermission(right),
    asyncRoute(async (req, res) => sendOk(res, await service.act(uuidParam(req), action, req))),
  );
}
