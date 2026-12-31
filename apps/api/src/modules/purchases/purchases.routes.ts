import { Router } from 'express';
import { orderLineQuerySchema, purchaseClosedSchema, purchaseQuerySchema, purchaseSchema } from '@abvigor/shared';
import { authenticate } from '../../middleware/authenticate.js';
import { requirePermission } from '../../middleware/authorize.js';
import { parse } from '../../middleware/validate.js';
import { asyncRoute } from '../../utils/async.js';
import { uuidParam } from '../../utils/query.js';
import { sendOk } from '../../utils/response.js';
import { purchasesService as service } from './purchases.service.js';

export const purchasesRouter = Router();
purchasesRouter.use(asyncRoute(authenticate));

/**
 * @openapi
 * /purchases:
 *   get:
 *     tags: [Purchases]
 *     summary: Purchase orders given to suppliers, or the bills they sent
 *     parameters:
 *       - { name: kind, in: query, required: true, schema: { type: string, enum: [order, bill] } }
 *     responses:
 *       200: { description: Paginated orders or bills }
 *   post:
 *     tags: [Purchases]
 *     summary: Add a purchase order or a supplier's bill
 *     responses:
 *       201: { description: The record }
 *       409: { $ref: '#/components/responses/Conflict' }
 */
purchasesRouter.get(
  '/',
  requirePermission('purchases.view'),
  asyncRoute(async (req, res) => {
    const { items, meta } = await service.list(parse(purchaseQuerySchema, req.query));
    sendOk(res, items, 200, meta);
  }),
);
purchasesRouter.get(
  '/order-lines',
  requirePermission('purchases.view'),
  asyncRoute(async (req, res) => {
    const { supplierId, billId } = parse(orderLineQuerySchema, req.query);
    sendOk(res, await service.orderLines(supplierId, billId));
  }),
);
purchasesRouter.get(
  '/:id',
  requirePermission('purchases.view'),
  asyncRoute(async (req, res) => sendOk(res, await service.get(uuidParam(req)))),
);
purchasesRouter.post(
  '/',
  requirePermission('purchases.edit'),
  asyncRoute(async (req, res) => sendOk(res, await service.save(null, parse(purchaseSchema, req.body), req), 201)),
);
purchasesRouter.put(
  '/:id',
  requirePermission('purchases.edit'),
  asyncRoute(async (req, res) => sendOk(res, await service.save(uuidParam(req), parse(purchaseSchema, req.body), req))),
);
purchasesRouter.patch(
  '/:id/closed',
  requirePermission('purchases.edit'),
  asyncRoute(async (req, res) =>
    sendOk(res, await service.setClosed(uuidParam(req), parse(purchaseClosedSchema, req.body).closed, req)),
  ),
);
purchasesRouter.delete(
  '/:id',
  requirePermission('purchases.delete'),
  asyncRoute(async (req, res) => sendOk(res, await service.remove(uuidParam(req), req))),
);
