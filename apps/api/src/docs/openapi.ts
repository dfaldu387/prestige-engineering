import path from 'node:path';
import { fileURLToPath } from 'node:url';
import swaggerJsdoc from 'swagger-jsdoc';
import { env } from '../config/env.js';

const here = path.dirname(fileURLToPath(import.meta.url));

const errorResponse = (description: string) => ({
  description,
  content: {
    'application/json': {
      schema: { $ref: '#/components/schemas/ErrorEnvelope' },
    },
  },
});

const idParam = { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } };

/**
 * Hand-maintained component schemas. Route-level docs live next to each route
 * as `@openapi` JSDoc blocks, so documentation changes with the code.
 */
export const openApiSpec = swaggerJsdoc({
  definition: {
    openapi: '3.0.3',
    info: {
      title: 'AB Vigor Precision LLP – ERP API',
      version: '1.0.0',
      description:
        'REST API for the AB Vigor Precision LLP ERP. Authentication uses HttpOnly cookies. ' +
        'Mutating requests that carry cookies must send the `X-CSRF-Token` header, ' +
        'matching the readable `csrf_token` cookie. Every response uses a `{ success, data | error }` envelope.',
    },
    servers: [{ url: `${env.API_PUBLIC_URL}/api/v1`, description: 'API v1' }],
    tags: [
      { name: 'Authentication' },
      { name: 'Profile' },
      { name: 'Dashboard' },
      { name: 'Masters' },
      { name: 'Orders' },
      { name: 'Jobs' },
      { name: 'Inspections' },
      { name: 'Jobwork' },
      { name: 'Dispatches' },
      { name: 'Attendance' },
      { name: 'Production' },
      { name: 'Files' },
      { name: 'Users' },
      { name: 'Roles' },
      { name: 'Permissions' },
      { name: 'Notifications' },
      { name: 'Settings' },
    ],
    components: {
      securitySchemes: {
        cookieAuth: { type: 'apiKey', in: 'cookie', name: 'access_token' },
        csrfHeader: { type: 'apiKey', in: 'header', name: 'X-CSRF-Token' },
      },
      schemas: {
        ErrorEnvelope: {
          type: 'object',
          required: ['success', 'error'],
          properties: {
            success: { type: 'boolean', example: false },
            error: {
              type: 'object',
              required: ['code', 'message'],
              properties: {
                code: {
                  type: 'string',
                  enum: [
                    'VALIDATION_ERROR',
                    'UNAUTHENTICATED',
                    'INVALID_CREDENTIALS',
                    'ACCOUNT_LOCKED',
                    'ACCOUNT_INACTIVE',
                    'FORBIDDEN',
                    'NOT_FOUND',
                    'CONFLICT',
                    'LAST_SUPER_ADMIN',
                    'CSRF_FAILED',
                    'RATE_LIMITED',
                    'PAYLOAD_TOO_LARGE',
                    'UNSUPPORTED_MEDIA_TYPE',
                    'INTERNAL_ERROR',
                  ],
                },
                message: { type: 'string' },
                details: {
                  type: 'array',
                  items: { type: 'object', properties: { path: { type: 'string' }, message: { type: 'string' } } },
                },
                requestId: { type: 'string' },
              },
            },
          },
        },
        LoginRequest: {
          type: 'object',
          required: ['email', 'password'],
          properties: {
            email: { type: 'string', format: 'email', example: 'superadmin@abvigor.local' },
            password: { type: 'string', format: 'password' },
          },
        },
        LoginResponse: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            data: {
              type: 'object',
              properties: {
                admin: { $ref: '#/components/schemas/CurrentAdmin' },
                accessTokenExpiresIn: { type: 'integer', example: 900 },
              },
            },
          },
        },
        AdminProfile: {
          type: 'object',
          properties: {
            id: { type: 'string', format: 'uuid' },
            email: { type: 'string', format: 'email' },
            fullName: { type: 'string' },
            phone: { type: 'string', nullable: true },
            jobTitle: { type: 'string', nullable: true },
            department: { type: 'string', nullable: true },
            avatarUrl: { type: 'string', nullable: true },
            status: { type: 'string', enum: ['active', 'inactive'] },
            lastLoginAt: { type: 'string', format: 'date-time', nullable: true },
            createdAt: { type: 'string', format: 'date-time' },
            updatedAt: { type: 'string', format: 'date-time' },
          },
        },
        CurrentAdmin: {
          allOf: [
            { $ref: '#/components/schemas/AdminProfile' },
            {
              type: 'object',
              properties: {
                roles: { type: 'array', items: { type: 'object' } },
                permissions: { type: 'array', items: { type: 'string' }, example: ['dashboard.view', 'users.view'] },
                isSuperAdmin: { type: 'boolean' },
              },
            },
          ],
        },
        ProfileUpdate: {
          type: 'object',
          required: ['fullName', 'email'],
          properties: {
            fullName: { type: 'string', minLength: 2, maxLength: 120 },
            email: { type: 'string', format: 'email' },
            phone: { type: 'string', nullable: true },
            jobTitle: { type: 'string', nullable: true },
            department: { type: 'string', nullable: true },
          },
        },
        UserCreate: {
          type: 'object',
          required: ['fullName', 'email', 'password'],
          properties: {
            fullName: { type: 'string' },
            email: { type: 'string', format: 'email' },
            password: {
              type: 'string',
              format: 'password',
              description: '12+ chars with upper, lower, digit and symbol',
            },
            phone: { type: 'string', nullable: true },
            jobTitle: { type: 'string', nullable: true },
            department: { type: 'string', nullable: true },
            status: { type: 'string', enum: ['active', 'inactive'], default: 'active' },
            roleIds: { type: 'array', items: { type: 'string', format: 'uuid' } },
          },
        },
        UserUpdate: {
          type: 'object',
          properties: {
            fullName: { type: 'string' },
            email: { type: 'string', format: 'email' },
            phone: { type: 'string', nullable: true },
            jobTitle: { type: 'string', nullable: true },
            department: { type: 'string', nullable: true },
            status: { type: 'string', enum: ['active', 'inactive'] },
            roleIds: { type: 'array', items: { type: 'string', format: 'uuid' } },
          },
        },
        RoleCreate: {
          type: 'object',
          required: ['name'],
          properties: {
            name: { type: 'string', minLength: 2, maxLength: 80 },
            description: { type: 'string', nullable: true },
            isActive: { type: 'boolean', default: true },
            permissionIds: { type: 'array', items: { type: 'string', format: 'uuid' } },
          },
        },
        RoleUpdate: {
          type: 'object',
          properties: {
            name: { type: 'string' },
            description: { type: 'string', nullable: true },
            isActive: { type: 'boolean' },
          },
        },
        RolePermissionsReplace: {
          type: 'object',
          required: ['permissionIds'],
          properties: { permissionIds: { type: 'array', items: { type: 'string', format: 'uuid' } } },
        },
        DashboardSummary: {
          type: 'object',
          properties: {
            range: { type: 'string', enum: ['7d', '30d', '90d'] },
            totals: {
              type: 'object',
              properties: {
                adminUsers: { type: 'integer' },
                activeUsers: { type: 'integer' },
                inactiveUsers: { type: 'integer' },
                roles: { type: 'integer' },
                permissions: { type: 'integer' },
              },
            },
            recentLogins: {
              type: 'object',
              properties: { successful: { type: 'integer' }, failed: { type: 'integer' } },
            },
            roleDistribution: { type: 'array', items: { type: 'object' } },
            statusOverview: { type: 'array', items: { type: 'object' } },
          },
        },
        SystemInfo: {
          type: 'object',
          properties: {
            appName: { type: 'string' },
            environment: { type: 'string' },
            apiVersion: { type: 'string' },
            security: { type: 'object' },
          },
        },
      },
      responses: {
        ValidationError: errorResponse('Validation failed (details lists the offending fields)'),
        InvalidCredentials: errorResponse('Invalid email or password'),
        Unauthenticated: errorResponse('Missing, invalid or expired session'),
        Forbidden: errorResponse('Authenticated but lacks the required permission'),
        NotFound: errorResponse('Resource not found'),
        Conflict: errorResponse('Conflicts with current state'),
        LastSuperAdmin: errorResponse('Would remove the last active Super Admin (LAST_SUPER_ADMIN)'),
        Locked: errorResponse('Account temporarily locked after repeated failures'),
        RateLimited: errorResponse('Too many requests'),
        PayloadTooLarge: errorResponse('Payload exceeds the configured limit'),
        UnsupportedMedia: errorResponse('File type not allowed'),
      },
      parameters: { id: idParam },
    },
    security: [{ cookieAuth: [] }],
  },
  // Glob patterns need forward slashes, even on Windows.
  apis: [path.join(here, '..', 'modules', '**', '*.routes.{ts,js}').split(path.sep).join('/')],
});
