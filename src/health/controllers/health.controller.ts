import { Controller, Get, Header } from '@nestjs/common';
import { readFileSync } from 'node:fs';
import { Public } from '../../platform/http/principal.js';
import { fieldOf } from '../../platform/input/body.js';
import { detailText } from '../../platform/problems/messages.js';
import { PrismaService } from '../../platform/database/prisma.service.js';
import { Problem } from '../../platform/problems/problem.js';

// src/health/controllers and dist/health/controllers both sit three levels below the project root.
const version: unknown = fieldOf(
  JSON.parse(
    readFileSync(new URL('../../../package.json', import.meta.url), 'utf8'),
  ),
  'version',
);

/** Probes for the proxy and the frontend; no session needed. */
@Public()
@Controller()
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('health')
  @Header('Cache-Control', 'no-store')
  async health() {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch (error) {
      throw new Problem(
        503,
        'upstream_unavailable',
        detailText('database_unreachable'),
        [],
        { cause: error },
      );
    }
    return { data: { status: 'ok' } };
  }

  @Get('version')
  version() {
    return { data: { version, commit: process.env.GIT_SHA || null } };
  }
}
