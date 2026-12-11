import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../../generated/prisma/client.js';

const POOL_SIZE = 20;

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  constructor() {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) throw new Error('DATABASE_URL is required');
    // The driver adapter decodes timestamptz as if the session were UTC; a server default such as
    // Asia/Ulaanbaatar would shift every Date by the offset. Pin the session timezone.
    // Orders for one EVENT queue on its row lock; at sales open a burst waits longer than Prisma's defaults
    // (2 s to start, 5 s to run). Past these limits the filter answers 503 busy with Retry-After.
    super({
      adapter: new PrismaPg({
        connectionString,
        options: '-c timezone=UTC',
        max: POOL_SIZE,
      }),
      transactionOptions: { maxWait: 10_000, timeout: 15_000 },
    });
  }

  /** Connects before the app serves, so an unreachable database stops the start with its own error. */
  async onModuleInit() {
    await this.$queryRaw`SELECT 1`;
  }

  onModuleDestroy() {
    return this.$disconnect();
  }
}
