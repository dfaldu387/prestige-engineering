/**
 * One-time bootstrap for the first Super Admin.
 *
 *   npm run admin:create-super -- --email ops@example.com --name "Ops Lead"
 *
 * The password is taken from (in order):
 *   1. the SUPER_ADMIN_PASSWORD environment variable (unset after reading),
 *   2. piped stdin:  echo "$PW" | npm run admin:create-super -- --email ...
 *   3. a hidden interactive prompt.
 *
 * Refuses to run when an active Super Admin already exists. Nothing secret is
 * committed to source control.
 */
import readline from 'node:readline';
import { and, eq, isNull } from 'drizzle-orm';
import { SUPER_ADMIN_ROLE_SLUG, emailSchema, passwordSchema } from '@abvigor/shared';
import { db, pool } from '../database/db.js';
import { ensureCatalogAndDefaultRoles, findSuperAdminRoleId } from '../database/bootstrap.js';
import { adminRoles, admins, roles, activityLogs } from '../database/schema.js';
import { hashPassword } from '../utils/crypto.js';

function arg(name: string): string | undefined {
  const idx = process.argv.indexOf(`--${name}`);
  return idx >= 0 ? process.argv[idx + 1] : undefined;
}

function promptHidden(question: string): Promise<string> {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    const rlAny = rl as unknown as { _writeToOutput: (s: string) => void };
    const original = rlAny._writeToOutput.bind(rl);
    let muted = false;
    rlAny._writeToOutput = (s: string) => {
      if (!muted) original(s);
    };
    process.stdout.write(question);
    muted = true;
    rl.question('', (answer) => {
      muted = false;
      process.stdout.write('\n');
      rl.close();
      resolve(answer);
    });
  });
}

async function readPassword(): Promise<string> {
  const fromEnv = process.env.SUPER_ADMIN_PASSWORD;
  if (fromEnv) {
    delete process.env.SUPER_ADMIN_PASSWORD;
    return fromEnv;
  }
  if (!process.stdin.isTTY) {
    const chunks: Buffer[] = [];
    for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
    return Buffer.concat(chunks).toString('utf8').split(/\r?\n/)[0] ?? '';
  }
  const first = await promptHidden('Password: ');
  const second = await promptHidden('Confirm password: ');
  if (first !== second) throw new Error('Passwords do not match');
  return first;
}

async function main(): Promise<void> {
  const emailResult = emailSchema.safeParse(arg('email') ?? process.env.SUPER_ADMIN_EMAIL ?? '');
  if (!emailResult.success) throw new Error('Provide a valid --email');
  const email = emailResult.data;
  const fullName = (arg('name') ?? 'Super Administrator').trim();
  if (fullName.length < 2) throw new Error('--name must be at least 2 characters');

  const password = await readPassword();
  const pwResult = passwordSchema.safeParse(password);
  if (!pwResult.success) {
    throw new Error(`Password rejected: ${pwResult.error.issues.map((i) => i.message).join('; ')}`);
  }

  const passwordHash = await hashPassword(password);

  await db.transaction(async (tx) => {
    await ensureCatalogAndDefaultRoles(tx);

    const roleId = await findSuperAdminRoleId(tx);
    if (!roleId) throw new Error('Super Admin role is missing; run `npm run db:seed` first');

    const [existing] = await tx
      .select({ id: admins.id })
      .from(admins)
      .innerJoin(adminRoles, eq(adminRoles.adminId, admins.id))
      .innerJoin(roles, eq(roles.id, adminRoles.roleId))
      .where(and(eq(roles.slug, SUPER_ADMIN_ROLE_SLUG), eq(admins.status, 'active'), isNull(admins.deletedAt)))
      .limit(1);
    if (existing) throw new Error('An active Super Admin already exists. Refusing to create another.');

    const [admin] = await tx
      .insert(admins)
      .values({ email, passwordHash, fullName, status: 'active', passwordChangedAt: new Date() })
      .onConflictDoNothing()
      .returning({ id: admins.id });
    if (!admin) throw new Error(`An admin with email ${email} already exists. Choose a different email.`);

    await tx.insert(adminRoles).values({ adminId: admin.id, roleId, assignedBy: null });
    await tx.insert(activityLogs).values({
      actorId: null,
      action: 'admin.super_admin_bootstrapped',
      entityType: 'admin',
      entityId: admin.id,
      metadata: { email },
    });
    console.log(`[bootstrap] Super Admin created: ${email}`);
  });
}

main()
  .catch((err: unknown) => {
    console.error(`[bootstrap] ${err instanceof Error ? err.message : String(err)}`);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
