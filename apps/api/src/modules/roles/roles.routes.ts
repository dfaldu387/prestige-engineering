import { Router, type Request, type Response } from 'express';
import { roleCreateSchema, roleListQuerySchema, rolePermissionsSchema, roleUpdateSchema } from '@abvigor/shared';
import { asyncRoute } from '../../utils/async.js';
import { sendOk } from '../../utils/response.js';
import { parse } from '../../middleware/validate.js';
import { authenticate } from '../../middleware/authenticate.js';
import { requirePermission } from '../../middleware/authorize.js';
import { rolesService } from './roles.service.js';

export const rolesRouter = Router();
rolesRouter.use(asyncRoute(authenticate));

/**
 * @openapi
 * /roles:
 *   get:
 *     tags: [Roles]
 *     summary: List roles with search, active filter and pagination
 *     parameters:
 *       - { name: search, in: query, schema: { type: string } }
 *       - { name: isActive, in: query, schema: { type: string, enum: ['true', 'false'] } }
 *       - { name: page, in: query, schema: { type: integer, default: 1 } }
 *       - { name: pageSize, in: query, schema: { type: integer, default: 10, maximum: 100 } }
 *     responses:
 *       200: { description: Paginated roles }
 */
rolesRouter.get(
  '/',
  requirePermission('roles.view'),
  asyncRoute(async (req: Request, res: Response) => {
    const q = parse(roleListQuerySchema, req.query);
    const { items, meta } = await rolesService.list(q);
    sendOk(res, items, 200, meta);
  }),
);

/**
 * @openapi
 * /roles:
 *   post:
 *     tags: [Roles]
 *     summary: Create a role with an optional initial permission set
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/RoleCreate' }
 *     responses:
 *       201: { description: Created role }
 *       403: { $ref: '#/components/responses/Forbidden' }
 *       409: { $ref: '#/components/responses/Conflict' }
 */
rolesRouter.post(
  '/',
  requirePermission('roles.create'),
  asyncRoute(async (req: Request, res: Response) => {
    const input = parse(roleCreateSchema, req.body);
    sendOk(res, await rolesService.create(input, req), 201);
  }),
);

/**
 * @openapi
 * /roles/{id}:
 *   get:
 *     tags: [Roles]
 *     summary: Role details including its permissions
 *     parameters:
 *       - { name: id, in: path, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: Role }
 *       404: { $ref: '#/components/responses/NotFound' }
 */
rolesRouter.get(
  '/:id',
  requirePermission('roles.view'),
  asyncRoute(async (req: Request, res: Response) => {
    sendOk(res, await rolesService.get(req.params.id as string));
  }),
);

/**
 * @openapi
 * /roles/{id}:
 *   patch:
 *     tags: [Roles]
 *     summary: Update role name, description or active status
 *     parameters:
 *       - { name: id, in: path, required: true, schema: { type: string, format: uuid } }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/RoleUpdate' }
 *     responses:
 *       200: { description: Updated role }
 *       409: { $ref: '#/components/responses/Conflict' }
 */
rolesRouter.patch(
  '/:id',
  requirePermission('roles.edit'),
  asyncRoute(async (req: Request, res: Response) => {
    const input = parse(roleUpdateSchema, req.body);
    sendOk(res, await rolesService.update(req.params.id as string, input, req));
  }),
);

/**
 * @openapi
 * /roles/{id}:
 *   delete:
 *     tags: [Roles]
 *     summary: Soft-delete a custom role (system roles and assigned roles are refused)
 *     parameters:
 *       - { name: id, in: path, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: Deleted }
 *       409: { $ref: '#/components/responses/Conflict' }
 */
rolesRouter.delete(
  '/:id',
  requirePermission('roles.delete'),
  asyncRoute(async (req: Request, res: Response) => {
    await rolesService.remove(req.params.id as string, req);
    sendOk(res, { deleted: true });
  }),
);

/**
 * @openapi
 * /roles/{id}/permissions:
 *   put:
 *     tags: [Roles]
 *     summary: Replace a role's permission set (anti-escalation enforced)
 *     description: Returns the added and removed permission keys so clients can confirm changes.
 *     parameters:
 *       - { name: id, in: path, required: true, schema: { type: string, format: uuid } }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/RolePermissionsReplace' }
 *     responses:
 *       200: { description: Updated role with diff }
 *       403: { $ref: '#/components/responses/Forbidden' }
 *       409: { $ref: '#/components/responses/Conflict' }
 */
rolesRouter.put(
  '/:id/permissions',
  requirePermission('permissions.assign'),
  asyncRoute(async (req: Request, res: Response) => {
    const input = parse(rolePermissionsSchema, req.body);
    sendOk(res, await rolesService.setPermissions(req.params.id as string, input, req));
  }),
);
