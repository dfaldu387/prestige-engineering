import { z } from 'zod';

/**
 * Environment is validated once at boot. The process refuses to start with
 * missing or weak secrets, so misconfiguration fails loudly instead of silently.
 */
const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(4100),
  API_PUBLIC_URL: z.url().default('http://localhost:4100'),
  WEB_ORIGIN: z.string().default('http://localhost:5180'),
  DATABASE_URL: z.string().min(10, 'DATABASE_URL is required'),
  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(7),
  PASSWORD_RESET_TTL_MINUTES: z.coerce.number().int().min(5).max(1440).default(30),
  LOGIN_MAX_FAILED_ATTEMPTS: z.coerce.number().int().min(3).max(20).default(5),
  LOGIN_LOCKOUT_MINUTES: z.coerce.number().int().min(1).max(1440).default(15),
  COOKIE_SECURE: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  COOKIE_DOMAIN: z.string().optional().default(''),
  UPLOAD_DIR: z.string().default('./uploads'),
  MAX_AVATAR_BYTES: z.coerce.number().int().min(10_000).max(10_000_000).default(2_097_152),
  MAX_FILE_BYTES: z.coerce.number().int().min(100_000).max(50_000_000).default(16_777_216),
  /** Folder for database backups, from the project folder. */
  BACKUP_DIR: z.string().default('Backups'),
  /** Hours between automatic backups; 0 turns them off. */
  BACKUP_HOURS: z.coerce.number().min(0).max(168).default(6),
  /** Number of reverse proxies (nginx) in front of the API; needed for real client addresses. */
  TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(0),
  APP_NAME: z.string().default('AB Vigor Precision LLP'),
});

export type Env = z.infer<typeof envSchema>;

function loadEnv(): Env {
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  const env = parsed.data;
  if (env.NODE_ENV === 'production') {
    if (env.JWT_ACCESS_SECRET.includes('replace-with')) {
      throw new Error('JWT_ACCESS_SECRET still contains the placeholder value');
    }
    if (!env.COOKIE_SECURE) {
      throw new Error('COOKIE_SECURE must be true in production');
    }
  }
  return env;
}

export const env: Env = loadEnv();
