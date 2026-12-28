import { Router } from 'express';
import { buyerOrderSchema, orderQuerySchema } from '@abvigor/shared';
import { authenticate } from '../../middleware/authenticate.js';
import { requireAny, requirePermission } from '../../middleware/authorize.js';
import { parse } from '../../middleware/validate.js';
import { asyncRoute } from '../../utils/async.js';
import { uuidParam } from '../../utils/query.js';
import { sendOk } from '../../utils/response.js';
import { ordersService as service } from './orders.service.js';

export const ordersRouter = Router();
ordersRouter.use(asyncRoute(authenticate));

/**
 * @openapi
 * /orders:
 *   get:
 *     tags: [Orders]
 *     summary: Buyer orders with quantities on job cards and dispatched
 *     responses:
 *       200: { description: Paginated orders }
 *   post:
 *     tags: [Orders]
 *     summary: Add a buyer order
 *     responses:
 *       201: { description: The order }
 *       409: { $ref: '#/components/responses/Conflict' }
 */
ordersRouter.get(
  '/',
  requirePermission('orders.view'),
  asyncRoute(async (req, res) => {
    const { items, meta } = await service.list(parse(orderQuerySchema, req.query));
    sendOk(res, items, 200, meta);
  }),
);
ordersRouter.get(
  '/lines',
  requirePermission('orders.view'),
  asyncRoute(async (_req, res) => sendOk(res, await service.exportLines())),
);
ordersRouter.get(
  '/open-lines',
  requireAny('orders.view', 'jobs.edit'),
  asyncRoute(async (_req, res) => sendOk(res, await service.openLines())),
);
ordersRouter.get(
  '/:id',
  requirePermission('orders.view'),
  asyncRoute(async (req, res) => sendOk(res, await service.get(uuidParam(req)))),
);
ordersRouter.post(
  '/',
  requirePermission('orders.edit'),
  asyncRoute(async (req, res) => sendOk(res, await service.save(null, parse(buyerOrderSchema, req.body), req), 201)),
);
ordersRouter.put(
  '/:id',
  requirePermission('orders.edit'),
  asyncRoute(async (req, res) =>
    sendOk(res, await service.save(uuidParam(req), parse(buyerOrderSchema, req.body), req)),
  ),
);
ordersRouter.post(
  '/:id/cancel',
  requirePermission('orders.delete'),
  asyncRoute(async (req, res) => sendOk(res, await service.cancel(uuidParam(req), true, req))),
);
ordersRouter.post(
  '/:id/reopen',
  requirePermission('orders.edit'),
  asyncRoute(async (req, res) => sendOk(res, await service.cancel(uuidParam(req), false, req))),
);
