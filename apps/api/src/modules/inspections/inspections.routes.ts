import { Router } from 'express';
import { inspectionQuerySchema, inspectionSchema } from '@abvigor/shared';
import { authenticate } from '../../middleware/authenticate.js';
import { requireAny, requirePermission } from '../../middleware/authorize.js';
import { parse } from '../../middleware/validate.js';
import { asyncRoute } from '../../utils/async.js';
import { uuidParam } from '../../utils/query.js';
import { sendOk } from '../../utils/response.js';
import { inspectionsService as service } from './inspections.service.js';

export const inspectionsRouter = Router();
inspectionsRouter.use(asyncRoute(authenticate));

/**
 * @openapi
 * /inspections:
 *   get:
 *     tags: [Inspections]
 *     summary: Inspection reports (receiving, cutting, setup, pipe, final)
 *     responses:
 *       200: { description: Paginated reports }
 *   post:
 *     tags: [Inspections]
 *     summary: Record a report. A failed reading cannot be saved as Accepted.
 *     responses:
 *       201: { description: The report }
 *       400: { $ref: '#/components/responses/ValidationError' }
 */
inspectionsRouter.get(
  '/',
  requirePermission('quality.view'),
  asyncRoute(async (req, res) => {
    const { items, meta } = await service.list(parse(inspectionQuerySchema, req.query));
    sendOk(res, items, 200, meta);
  }),
);
inspectionsRouter.get(
  '/lots',
  requireAny('jobs.view', 'quality.view'),
  asyncRoute(async (_req, res) => sendOk(res, await service.lots())),
);
inspectionsRouter.get(
  '/:id',
  requirePermission('quality.view'),
  asyncRoute(async (req, res) => sendOk(res, await service.get(uuidParam(req)))),
);
inspectionsRouter.post(
  '/',
  requirePermission('quality.edit'),
  asyncRoute(async (req, res) => sendOk(res, await service.save(null, parse(inspectionSchema, req.body), req), 201)),
);
inspectionsRouter.put(
  '/:id',
  requirePermission('quality.edit'),
  asyncRoute(async (req, res) =>
    sendOk(res, await service.save(uuidParam(req), parse(inspectionSchema, req.body), req)),
  ),
);
inspectionsRouter.delete(
  '/:id',
  requirePermission('quality.delete'),
  asyncRoute(async (req, res) => sendOk(res, await service.remove(uuidParam(req), req))),
);
