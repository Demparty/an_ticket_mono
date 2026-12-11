import type { Server } from 'node:http';
import { randomBytes, randomUUID } from 'node:crypto';
import request from 'supertest';
import { PrismaService } from '../src/platform/database/prisma.service.js';
import { TicketsService } from '../src/tickets/services/tickets.service.js';
import { TicketLinks } from '../src/tickets/ticket-links.js';
import {
  bodyOf,
  createStaff,
  createTestApp,
  resetDatabase,
  signIn,
  type TestApp,
} from './app.js';

let app: TestApp;
let server: Server;
let prisma: PrismaService;
let links: TicketLinks;
let admin: { id: string; token: string };
let checker: { id: string; token: string };

beforeAll(async () => {
  app = await createTestApp();
  server = app.getHttpServer();
  prisma = app.get(PrismaService);
  links = app.get(TicketLinks);
});
beforeEach(async () => {
  await resetDatabase(prisma);
  const a = await createStaff(prisma, 'admin');
  const c = await createStaff(prisma, 'checker');
  admin = { id: a.id, token: (await signIn(server, a.email)).accessToken };
  checker = { id: c.id, token: (await signIn(server, c.email)).accessToken };
});
afterAll(() => app.close());

const HOUR = 60 * 60 * 1000;

/** An EVENT starting `startsIn` from now, the checker assigned to it unless told otherwise. */
async function event(startsIn = HOUR, assigned = true) {
  const now = Date.now();
  const created = await prisma.event.create({
    data: {
      name: 'Шинэ жил 2027',
      location: 'Төв цэнгэлдэх',
      capacity: 50,
      startsAt: new Date(now + startsIn),
      salesOpenAt: new Date(now - 48 * HOUR),
      salesCloseAt: new Date(now + startsIn - 1000),
      ...(assigned && { assignments: { create: { staffId: checker.id } } }),
    },
  });
  return created.id;
}

/** A paid order of `quantity` tickets, issued the way markPaid does; returns the ticket ids by number. */
async function tickets(eventId: string, quantity = 2) {
  const order = await prisma.order.create({
    data: {
      eventId,
      lastName: 'Бат',
      firstName: 'Дорж',
      email: 'bat@example.mn',
      phone: '99112233',
      quantity,
      unitPrice: 100_000,
      amount: quantity * 100_000,
      status: 'paid',
      soldAt: new Date(),
      expiresAt: new Date(Date.now() + 15 * 60_000),
      tokenHash: randomBytes(32).toString('hex'),
      ipKey: randomBytes(32).toString('hex'),
    },
  });
  await prisma.$transaction((tx) =>
    app.get(TicketsService).issue(tx, { id: order.id, eventId, quantity }),
  );
  const rows = await prisma.ticket.findMany({
    where: { orderId: order.id },
    orderBy: { number: 'asc' },
  });
  return { orderId: order.id, ids: rows.map((t) => t.id) };
}

interface CheckIn {
  result: string;
  title: string;
  ticket: { number: string; attendeeName: string | null } | null;
  usedAt: string | null;
}

const scan = (
  eventId: string,
  code: unknown,
  scanId: unknown = randomUUID(),
  token = checker.token,
) =>
  request(server)
    .post(`/v1/events/${eventId}/check-ins`)
    .set('Authorization', `Bearer ${token}`)
    .send({ code, scanId });

async function result(res: request.Test) {
  const done = await res.expect(200);
  return bodyOf<{ data: CheckIn }>(done).data;
}

describe('POST /events/{eventId}/check-ins (p5-checkin)', () => {
  it('admits a ticket once, then answers with the first entry time; the same scan again is admitted', async () => {
    const eventId = await event();
    const { orderId, ids } = await tickets(eventId);
    const scanId = randomUUID();

    const first = await result(scan(eventId, links.qrText(ids[0]), scanId));
    expect(first).toMatchObject({
      result: 'admitted',
      title: 'Нэвтрэхийг зөвшөөрөв',
      ticket: { number: '0001', attendeeName: null },
    });
    expect(first.usedAt).toMatch(/\+08:00$/);

    // A lost answer retried: the same scan, upper-cased id and all, gets its admission back.
    const retry = await result(
      scan(eventId, links.qrText(ids[0]), scanId.toUpperCase()),
    );
    expect(retry).toMatchObject({ result: 'admitted', usedAt: first.usedAt });
    // Another scan of it, a bare token, or another staff member with that scan id: already used.
    for (const again of [
      scan(eventId, links.qrText(ids[0])),
      scan(eventId, links.token(ids[0])),
      scan(eventId, links.qrText(ids[0]), scanId, admin.token),
    ])
      expect(await result(again)).toMatchObject({
        result: 'already_used',
        title: 'Өмнө ашигласан тасалбар',
        ticket: { number: '0001' },
        usedAt: first.usedAt,
      });

    const row = await prisma.ticket.findUniqueOrThrow({
      where: { id: ids[0] },
    });
    expect(row).toMatchObject({ usedById: checker.id, scanId });
    // The ticket's own pages show the entry; the other ticket is untouched; the name is now fixed.
    const guest = await request(server).get(
      `/v1/public/tickets/${links.token(ids[0])}`,
    );
    expect(guest.body).toMatchObject({ data: { usedAt: first.usedAt } });
    expect(await app.get(TicketsService).forOrder(orderId)).toMatchObject([
      { usedAt: first.usedAt },
      { usedAt: null },
    ]);
    await expect(
      app.get(TicketsService).setAttendeeName(orderId, ids[0], 'Сараа'),
    ).rejects.toMatchObject({ status: 409, code: 'ticket_used' });
    await app.get(TicketsService).setAttendeeName(orderId, ids[1], 'Сараа');
  });

  it('records one entry when many gates scan the same ticket together', async () => {
    const eventId = await event();
    const { ids } = await tickets(eventId, 1);
    const answers = await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        result(
          scan(
            eventId,
            links.qrText(ids[0]),
            randomUUID(),
            i % 2 ? admin.token : checker.token,
          ),
        ),
      ),
    );
    expect(answers.filter((a) => a.result === 'admitted')).toHaveLength(1);
    expect(answers.filter((a) => a.result === 'already_used')).toHaveLength(9);
    expect(new Set(answers.map((a) => a.usedAt)).size).toBe(1);
  });

  it('refuses unknown and forged codes and another EVENT’s ticket, recording nothing', async () => {
    const eventId = await event();
    const otherId = await event(HOUR, false);
    const { ids } = await tickets(eventId, 1);
    const other = await tickets(otherId, 1);
    const forged = links.token(ids[0]).slice(0, -2) + 'AA';

    for (const code of [
      'hello',
      forged,
      `https://evil.example/t/${links.token(ids[0])}x`,
      links.qrText(randomUUID()),
    ])
      expect(await result(scan(eventId, code))).toEqual({
        result: 'invalid',
        title: 'Танигдахгүй тасалбар',
        ticket: null,
        usedAt: null,
      });
    // Another EVENT's ticket says so, and nothing about that EVENT or ticket.
    expect(await result(scan(eventId, links.qrText(other.ids[0])))).toEqual({
      result: 'wrong_event',
      title: 'Өөр EVENT-ийн тасалбар',
      ticket: null,
      usedAt: null,
    });
    expect(
      await prisma.ticket.count({ where: { usedAt: { not: null } } }),
    ).toBe(0);
  });

  it('does not open the gate until 6 hours before the start (D-37)', async () => {
    const early = await event(7 * HOUR);
    const { ids } = await tickets(early, 1);
    expect(await result(scan(early, links.qrText(ids[0])))).toMatchObject({
      result: 'not_open',
      ticket: null,
    });
    expect(
      await prisma.ticket.count({ where: { usedAt: { not: null } } }),
    ).toBe(0);

    const soon = await event(6 * HOUR - 60_000);
    const later = await tickets(soon, 1);
    expect(await result(scan(soon, links.qrText(later.ids[0])))).toMatchObject({
      result: 'admitted',
    });
  });

  it('hides an unassigned EVENT from a checker, not from an admin, and checks the body', async () => {
    const unassigned = await event(HOUR, false);
    const { ids } = await tickets(unassigned, 1);
    await scan(unassigned, links.qrText(ids[0])).expect(404);
    await scan('nope', links.qrText(ids[0])).expect(404);
    await scan(
      randomUUID(),
      links.qrText(ids[0]),
      randomUUID(),
      admin.token,
    ).expect(404);
    expect(
      await result(
        // A capitalised id names the same EVENT, not another one.
        scan(
          unassigned.toUpperCase(),
          links.qrText(ids[0]),
          randomUUID(),
          admin.token,
        ),
      ),
    ).toMatchObject({ result: 'admitted' });

    for (const [code, scanId, field, problem] of [
      ['', randomUUID(), 'code', 'required'],
      [5, randomUUID(), 'code', 'required'],
      ['x'.repeat(513), randomUUID(), 'code', 'too_long'],
      ['abc', null, 'scanId', 'required'],
      ['abc', 'not-a-uuid', 'scanId', 'invalid_format'],
    ] as const) {
      const res = await scan(unassigned, code, scanId, admin.token);
      expect(res.status).toBe(422);
      expect(res.body).toMatchObject({ errors: [{ field, code: problem }] });
    }
  });

  it('keeps an entry whole in the database (D-36)', async () => {
    const eventId = await event();
    const { ids } = await tickets(eventId, 1);
    await expect(
      prisma.ticket.update({
        where: { id: ids[0] },
        data: { usedAt: new Date() },
      }),
    ).rejects.toThrow('ticket_use_fields');
  });
});
