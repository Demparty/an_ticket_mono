import { MIN_PASSWORD_LENGTH, hashPassword } from './auth/password.js';
import type { PrismaService } from './platform/database/prisma.service.js';

/**
 * The first admin (D-17), from SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD / SEED_ADMIN_NAME. Creates nothing
 * when that email already exists, so a rerun never resets a password an admin has since changed.
 */
export async function seedAdmin(
  prisma: PrismaService,
  env: NodeJS.ProcessEnv = process.env,
): Promise<'created' | 'exists'> {
  const email = env.SEED_ADMIN_EMAIL?.trim().toLowerCase();
  const password = env.SEED_ADMIN_PASSWORD;
  if (!email || !password)
    throw new Error('SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD are required');
  if (password.length < MIN_PASSWORD_LENGTH)
    throw new Error(
      `SEED_ADMIN_PASSWORD must be at least ${String(MIN_PASSWORD_LENGTH)} characters`,
    );
  if (await prisma.staff.findUnique({ where: { email } })) return 'exists';
  await prisma.staff.create({
    data: {
      email,
      name: env.SEED_ADMIN_NAME?.trim() || 'Админ',
      role: 'admin',
      passwordHash: await hashPassword(password),
    },
  });
  return 'created';
}

if (import.meta.main) {
  try {
    process.loadEnvFile('.env');
  } catch {
    // variables come from the environment
  }
  const { PrismaService } =
    await import('./platform/database/prisma.service.js');
  const prisma = new PrismaService();
  try {
    const result = await seedAdmin(prisma);
    console.log(
      result === 'created'
        ? 'Admin created.'
        : 'Admin already exists; nothing changed.',
    );
  } finally {
    await prisma.$disconnect();
  }
}
