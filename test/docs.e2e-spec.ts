import { Module, type NestApplicationOptions } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { setupApiDocs } from '../src/docs/api-docs.js';
import { bodyOf } from './app.js';

interface OpenApiBody {
  paths: Record<string, unknown>;
  'x-tagGroups': { name: string; 'x-module': string }[];
}

describe('setupApiDocs', () => {
  it('serves the docs page and the contract as JSON, grouped for the sidebar', async () => {
    @Module({})
    class EmptyModule {}
    // Partial<>: the options type names a Nest class, which a plain literal would claim to be.
    const options: Partial<NestApplicationOptions> = { logger: false };
    const app = await NestFactory.create<NestExpressApplication>(
      EmptyModule,
      options,
    );
    setupApiDocs(app);
    await app.init();
    try {
      const page = await request(app.getHttpServer()).get('/api/docs');
      expect(page.status).toBe(200);
      expect(page.text).toContain('AN EVENT API');
      const spec = bodyOf<OpenApiBody>(
        await request(app.getHttpServer()).get('/api/docs-json'),
      );
      expect(Object.keys(spec.paths)).toContain('/health');
      // Groups are named in Mongolian; their Latin module key names the download.
      expect(spec['x-tagGroups'].map((g) => [g['x-module'], g.name])).toEqual([
        ['system', 'Систем'],
        ['auth', 'Нэвтрэлт'],
        ['staff', 'Ажилтан'],
        ['events', 'EVENT'],
        ['orders', 'Захиалга'],
        ['tickets', 'Тасалбар'],
        ['payments', 'Төлбөр'],
        ['reports', 'Тайлан'],
      ]);
      // One group's contract as a file to download.
      const system = await request(app.getHttpServer()).get(
        '/api/docs-json/system',
      );
      expect(system.headers['content-disposition']).toContain(
        'an-ticket-api-system.json',
      );
      expect(Object.keys(bodyOf<OpenApiBody>(system).paths)).toContain(
        '/version',
      );
      expect(
        (await request(app.getHttpServer()).get('/api/docs-json/nope')).status,
      ).toBe(404);
      // The guides listed in docs/README.md.
      const guides = await request(app.getHttpServer()).get('/api/docs-guides');
      expect(bodyOf<{ slug: string }[]>(guides).map((g) => g.slug)).toEqual(
        expect.arrayContaining([
          'event-business-logic',
          'roadmap',
          'changelog',
        ]),
      );
      const rules = await request(app.getHttpServer()).get(
        '/api/docs-guides/event-business-logic',
      );
      expect(JSON.stringify(rules.body)).toContain('EVENT');
    } finally {
      await app.close();
    }
  });
});
