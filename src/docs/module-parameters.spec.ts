import type { OpenAPIObject } from '@nestjs/swagger';
import { moduleParameters } from './module-parameters.js';

// A variable, not a literal: TagObject's type does not list the `x-module` extension the docs read.
const ordersTag = { name: 'Тасалбар · Захиалга', 'x-module': 'orders' };

/** A route whose only parameter is the shared `eventId`. */
const eventRoute = (operationId: string): OpenAPIObject['paths'][string] => ({
  get: {
    tags: ['Тасалбар · Захиалга'],
    operationId,
    parameters: [
      {
        name: 'eventId',
        in: 'path',
        required: true,
        description: 'EVENT-ийн дугаар',
        schema: { type: 'string', format: 'uuid' },
      },
    ],
    responses: {},
  },
});

/** A contract small enough to read: four routes share a path parameter, one adds a query enum list. */
const spec: OpenAPIObject = {
  openapi: '3.1.0',
  info: { title: 'test', version: '0' },
  tags: [ordersTag],
  paths: {
    '/events/{eventId}/orders': {
      get: {
        tags: ['Тасалбар · Захиалга'],
        operationId: 'listOrders',
        parameters: [
          {
            name: 'eventId',
            in: 'path',
            required: true,
            description: 'EVENT-ийн дугаар',
            schema: { type: 'string', format: 'uuid' },
          },
          {
            name: 'status',
            in: 'query',
            description: 'Захиалгын төлөв',
            schema: {
              type: 'array',
              items: { type: 'string', enum: ['reserved', 'paid'] },
            },
          },
        ],
        responses: {},
      },
    },
    '/events/{eventId}/tickets': eventRoute('listTickets'),
    '/events/{eventId}/report': eventRoute('getReport'),
    '/events/{eventId}': {
      get: {
        tags: ['Тасалбар · Захиалга'],
        operationId: 'getEvent',
        parameters: [
          {
            name: 'eventId',
            in: 'path',
            required: true,
            description: 'EVENT-ийн дугаар',
            schema: { type: 'string', format: 'uuid' },
          },
        ],
        responses: {},
      },
    },
  },
};

describe('moduleParameters', () => {
  it('lists every parameter of a module once per meaning, path rows first', () => {
    const page = moduleParameters(spec, 'orders', 'Параметрүүд');
    expect(page?.title).toBe('Тасалбар · Параметрүүд');
    const rows =
      page?.markdown.split('\n').filter((line) => line.startsWith('| `')) ?? [];
    // A shared path parameter is one row however many routes use it, listing three and counting the rest.
    const eventId = rows.filter((row) =>
      row.startsWith('| `eventId` | path |'),
    );
    expect(eventId).toHaveLength(1);
    expect(eventId[0]).toMatch(/\+1 бусад \|$/);
    expect(
      rows.find((row) => row.startsWith('| `status` | query |')),
    ).toContain('string[]: reserved, paid');
    expect(rows.findIndex((row) => row.includes('| path |'))).toBeLessThan(
      rows.findIndex((row) => row.includes('| query |')),
    );
  });

  it('is null for a module the contract does not have', () => {
    expect(moduleParameters(spec, 'nope', 'Параметрүүд')).toBeNull();
  });
});
