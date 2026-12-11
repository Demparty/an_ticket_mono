import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../../generated/prisma/client.js';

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
    super({
      adapter: new PrismaPg({ connectionString, options: '-c timezone=UTC' }),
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
