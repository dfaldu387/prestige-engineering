import { Router } from 'express';
import { jobworkInvoiceSchema, jobworkQuerySchema, jobworkReceiptSchema, jobworkSchema } from '@abvigor/shared';
import { authenticate } from '../../middleware/authenticate.js';
import { requirePermission } from '../../middleware/authorize.js';
import { parse } from '../../middleware/validate.js';
import { asyncRoute } from '../../utils/async.js';
import { uuidParam } from '../../utils/query.js';
import { sendOk } from '../../utils/response.js';
import { jobworkService as service } from './jobwork.service.js';

export const jobworkRouter = Router();
jobworkRouter.use(asyncRoute(authenticate));

/**
 * @openapi
 * /jobwork:
 *   get:
 *     tags: [Jobwork]
 *     summary: Outward challans with what came back
 *     responses:
 *       200: { description: Paginated challans }
 *   post:
 *     tags: [Jobwork]
 *     summary: Send material out to a processor
 *     responses:
 *       201: { description: The challan }
 * /jobwork/{id}/receipts:
 *   post:
 *     tags: [Jobwork]
 *     summary: Receive pieces back, all at once or in parts
 *     parameters:
 *       - { name: id, in: path, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       201: { description: The challan }
 */
jobworkRouter.get(
  '/',
  requirePermission('jobwork.view'),
  asyncRoute(async (req, res) => {
    const { items, meta } = await service.list(parse(jobworkQuerySchema, req.query));
    sendOk(res, items, 200, meta);
  }),
);
/** What went out and came back day by day, for one processor or all of them. */
jobworkRouter.get(
  '/summary',
  requirePermission('jobwork.view'),
  asyncRoute(async (req, res) => sendOk(res, await service.summary(parse(jobworkQuerySchema, req.query).processorId))),
);
jobworkRouter.get(
  '/:id',
  requirePermission('jobwork.view'),
  asyncRoute(async (req, res) => sendOk(res, await service.get(uuidParam(req)))),
);
jobworkRouter.post(
  '/',
  requirePermission('jobwork.edit'),
  asyncRoute(async (req, res) => sendOk(res, await service.save(null, parse(jobworkSchema, req.body), req), 201)),
);
jobworkRouter.put(
  '/:id',
  requirePermission('jobwork.edit'),
  asyncRoute(async (req, res) => sendOk(res, await service.save(uuidParam(req), parse(jobworkSchema, req.body), req))),
);
jobworkRouter.post(
  '/:id/receipts',
  requirePermission('jobwork.edit'),
  asyncRoute(async (req, res) =>
    sendOk(res, await service.receive(uuidParam(req), parse(jobworkReceiptSchema, req.body), req), 201),
  ),
);
jobworkRouter.patch(
  '/:id/invoice',
  requirePermission('jobwork.edit'),
  asyncRoute(async (req, res) =>
    sendOk(res, await service.setInvoice(uuidParam(req), parse(jobworkInvoiceSchema, req.body), req)),
  ),
);
jobworkRouter.delete(
  '/:id/receipts/:receiptId',
  requirePermission('jobwork.delete'),
  asyncRoute(async (req, res) =>
    sendOk(res, await service.removeReceipt(uuidParam(req), uuidParam(req, 'receiptId'), req)),
  ),
);
jobworkRouter.delete(
  '/:id',
  requirePermission('jobwork.delete'),
  asyncRoute(async (req, res) => sendOk(res, await service.remove(uuidParam(req), req))),
);
