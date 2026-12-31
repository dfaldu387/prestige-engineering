import { Router, type Request } from 'express';
import { z } from 'zod';
import {
  PARTY_KINDS,
  calibrationSchema,
  employeeSchema,
  erpListSchema,
  instrumentSchema,
  machineSchema,
  partSchema,
  partyQuerySchema,
  partySchema,
  processSchema,
  type ErpListQuery,
  type PermissionKey,
} from '@abvigor/shared';
import { authenticate } from '../../middleware/authenticate.js';
import { requireAny, requirePermission } from '../../middleware/authorize.js';
import { parse } from '../../middleware/validate.js';
import { asyncRoute } from '../../utils/async.js';
import { uuidParam } from '../../utils/query.js';
import { sendOk } from '../../utils/response.js';
import { mastersService as service } from './masters.service.js';

export const mastersRouter = Router();
mastersRouter.use(asyncRoute(authenticate));

/**
 * @openapi
 * /masters/lookups:
 *   get:
 *     tags: [Masters]
 *     summary: Active records of every master, for drop-downs
 *     responses:
 *       200: { description: Lookups }
 * /masters/{list}:
 *   parameters:
 *     - { name: list, in: path, required: true, schema: { type: string, enum: [parties, parts, machines, processes, instruments, employees] } }
 *   get:
 *     tags: [Masters]
 *     summary: Search a master list. Parties also need `kind`.
 *     responses:
 *       200: { description: Paginated records }
 *   post:
 *     tags: [Masters]
 *     summary: Add a record
 *     responses:
 *       201: { description: Id of the new record }
 *       409: { $ref: '#/components/responses/Conflict' }
 */
mastersRouter.get(
  '/lookups',
  requireAny(
    'masters.view',
    'orders.view',
    'purchases.view',
    'jobs.view',
    'quality.view',
    'jobwork.view',
    'dispatch.view',
  ),
  asyncRoute(async (_req, res) => sendOk(res, await service.lookups())),
);

const partyKind = (req: Request) => parse(z.object({ kind: z.enum(PARTY_KINDS) }), req.query).kind;

interface Master {
  table: Parameters<typeof service.remove>[0];
  module: 'masters' | 'people';
  list: (q: ErpListQuery, req: Request) => Promise<{ items: unknown[]; meta: Parameters<typeof sendOk>[3] }>;
  save: (id: string | null, req: Request) => Promise<unknown>;
}
const MASTERS: Master[] = [
  {
    table: 'parties',
    module: 'masters',
    list: (q, req) => service.listParties(partyKind(req), { ...q, ...parse(partyQuerySchema, req.query) }),
    save: (id, req) => service.saveParty(partyKind(req), id, parse(partySchema, req.body), req),
  },
  {
    table: 'machines',
    module: 'masters',
    list: (q) => service.listMachines(q),
    save: (id, req) => service.saveMachine(id, parse(machineSchema, req.body), req),
  },
  {
    table: 'processes',
    module: 'masters',
    list: (q) => service.listProcesses(q),
    save: (id, req) => service.saveProcess(id, parse(processSchema, req.body), req),
  },
  {
    table: 'instruments',
    module: 'masters',
    list: (q) => service.listInstruments(q),
    save: (id, req) => service.saveInstrument(id, parse(instrumentSchema, req.body), req),
  },
  {
    table: 'employees',
    module: 'people',
    list: (q) => service.listEmployees(q),
    save: (id, req) => service.saveEmployee(id, parse(employeeSchema, req.body), req),
  },
  {
    table: 'parts',
    module: 'masters',
    list: (q) => service.listParts(q),
    save: (id, req) => service.savePart(id, parse(partSchema, req.body), req),
  },
];

for (const { table, module, list, save } of MASTERS) {
  const right = (action: string): PermissionKey => `${module}.${action}`;
  mastersRouter.get(
    `/${table}`,
    requirePermission(right('view')),
    asyncRoute(async (req, res) => {
      const { items, meta } = await list(parse(erpListSchema, req.query), req);
      sendOk(res, items, 200, meta);
    }),
  );
  mastersRouter.post(
    `/${table}`,
    requirePermission(right('edit')),
    asyncRoute(async (req, res) => sendOk(res, await save(null, req), 201)),
  );
  mastersRouter.put(
    `/${table}/:id`,
    requirePermission(right('edit')),
    asyncRoute(async (req, res) => sendOk(res, await save(uuidParam(req), req))),
  );
  mastersRouter.delete(
    `/${table}/:id`,
    requirePermission(right('delete')),
    asyncRoute(async (req, res) => sendOk(res, await service.remove(table, uuidParam(req), req))),
  );
}

mastersRouter.get(
  '/parts/:id',
  requirePermission('masters.view'),
  asyncRoute(async (req, res) => sendOk(res, await service.getPart(uuidParam(req)))),
);
mastersRouter.get(
  '/instruments/:id/calibrations',
  requirePermission('masters.view'),
  asyncRoute(async (req, res) => sendOk(res, await service.calibrations(uuidParam(req)))),
);
mastersRouter.post(
  '/instruments/:id/calibrations',
  requirePermission('masters.edit'),
  asyncRoute(async (req, res) =>
    sendOk(res, await service.addCalibration(uuidParam(req), parse(calibrationSchema, req.body), req), 201),
  ),
);
