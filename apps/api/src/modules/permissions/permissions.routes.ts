import { Router, type Request, type Response } from 'express';
import { asc } from 'drizzle-orm';
import { PERMISSION_CATEGORIES, PERMISSION_MODULES, type PermissionItem } from '@abvigor/shared';
import { db } from '../../database/db.js';
import { permissions } from '../../database/schema.js';
import { asyncRoute } from '../../utils/async.js';
import { sendOk } from '../../utils/response.js';
import { authenticate } from '../../middleware/authenticate.js';
import { requirePermission } from '../../middleware/authorize.js';

export const permissionsRouter = Router();
permissionsRouter.use(asyncRoute(authenticate));

async function allPermissions(): Promise<PermissionItem[]> {
  const rows = await db.select().from(permissions).orderBy(asc(permissions.module), asc(permissions.action));
  return rows.map((p) => ({
    id: p.id,
    key: p.key,
    module: p.module,
    action: p.action,
    category: p.category,
    label: p.label,
    description: p.description,
  }));
}

/**
 * @openapi
 * /permissions:
 *   get:
 *     tags: [Permissions]
 *     summary: Flat list of every permission in the catalogue
 *     responses:
 *       200: { description: Permissions }
 */
permissionsRouter.get(
  '/',
  requirePermission('permissions.view'),
  asyncRoute(async (_req: Request, res: Response) => {
    sendOk(res, await allPermissions());
  }),
);

/**
 * @openapi
 * /permissions/grouped:
 *   get:
 *     tags: [Permissions]
 *     summary: Permissions grouped by module, in display order (used by the permission matrix)
 *     responses:
 *       200: { description: Grouped permissions }
 */
permissionsRouter.get(
  '/grouped',
  requirePermission('permissions.view'),
  asyncRoute(async (_req: Request, res: Response) => {
    const all = await allPermissions();
    const groups = PERMISSION_MODULES.map((module) => ({
      module,
      category: PERMISSION_CATEGORIES[module],
      permissions: all.filter((p) => p.module === module),
    })).filter((g) => g.permissions.length > 0);
    sendOk(res, groups);
  }),
);
