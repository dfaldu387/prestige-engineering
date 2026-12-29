import { Router, type Request, type Response } from 'express';
import { userCreateSchema, userListQuerySchema, userUpdateSchema } from '@abvigor/shared';
import { asyncRoute } from '../../utils/async.js';
import { sendOk } from '../../utils/response.js';
import { parse } from '../../middleware/validate.js';
import { authenticate } from '../../middleware/authenticate.js';
import { requirePermission } from '../../middleware/authorize.js';
import { usersService } from './users.service.js';

export const usersRouter = Router();
usersRouter.use(asyncRoute(authenticate));

/**
 * @openapi
 * /users:
 *   get:
 *     tags: [Users]
 *     summary: List admin users with search, status/role filters, sorting and pagination
 *     parameters:
 *       - { name: search, in: query, schema: { type: string } }
 *       - { name: status, in: query, schema: { type: string, enum: [active, inactive] } }
 *       - { name: roleId, in: query, schema: { type: string, format: uuid } }
 *       - { name: sortBy, in: query, schema: { type: string, enum: [fullName, email, createdAt, lastLoginAt, status, roles] } }
 *       - { name: sortDir, in: query, schema: { type: string, enum: [asc, desc] } }
 *       - { name: page, in: query, schema: { type: integer, default: 1 } }
 *       - { name: pageSize, in: query, schema: { type: integer, default: 10, maximum: 100 } }
 *     responses:
 *       200: { description: Paginated users }
 */
usersRouter.get(
  '/',
  requirePermission('users.view'),
  asyncRoute(async (req: Request, res: Response) => {
    const q = parse(userListQuerySchema, req.query);
    const { items, meta } = await usersService.list(q);
    sendOk(res, items, 200, meta);
  }),
);

/**
 * @openapi
 * /users:
 *   post:
 *     tags: [Users]
 *     summary: Create an admin user
 *     description: Roles can only be assigned if the creator holds every permission those roles grant.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/UserCreate' }
 *     responses:
 *       201: { description: Created user }
 *       403: { $ref: '#/components/responses/Forbidden' }
 *       409: { $ref: '#/components/responses/Conflict' }
 */
usersRouter.post(
  '/',
  requirePermission('users.create'),
  asyncRoute(async (req: Request, res: Response) => {
    const input = parse(userCreateSchema, req.body);
    sendOk(res, await usersService.create(input, req), 201);
  }),
);

/**
 * @openapi
 * /users/{id}:
 *   get:
 *     tags: [Users]
 *     summary: Get an admin user with roles
 *     parameters:
 *       - { name: id, in: path, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: User }
 *       404: { $ref: '#/components/responses/NotFound' }
 */
usersRouter.get(
  '/:id',
  requirePermission('users.view'),
  asyncRoute(async (req: Request, res: Response) => {
    sendOk(res, await usersService.get(req.params.id as string));
  }),
);

/**
 * @openapi
 * /users/{id}:
 *   patch:
 *     tags: [Users]
 *     summary: Update profile fields, status or role assignments
 *     parameters:
 *       - { name: id, in: path, required: true, schema: { type: string, format: uuid } }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/UserUpdate' }
 *     responses:
 *       200: { description: Updated user }
 *       403: { $ref: '#/components/responses/Forbidden' }
 *       409: { $ref: '#/components/responses/LastSuperAdmin' }
 */
usersRouter.patch(
  '/:id',
  requirePermission('users.edit'),
  asyncRoute(async (req: Request, res: Response) => {
    const input = parse(userUpdateSchema, req.body);
    sendOk(res, await usersService.update(req.params.id as string, input, req));
  }),
);

/**
 * @openapi
 * /users/{id}:
 *   delete:
 *     tags: [Users]
 *     summary: Soft-delete an admin user and revoke all of their sessions
 *     parameters:
 *       - { name: id, in: path, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: Deleted }
 *       409: { $ref: '#/components/responses/LastSuperAdmin' }
 */
usersRouter.delete(
  '/:id',
  requirePermission('users.delete'),
  asyncRoute(async (req: Request, res: Response) => {
    await usersService.remove(req.params.id as string, req);
    sendOk(res, { deleted: true });
  }),
);
