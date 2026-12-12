import { randomBytes, randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { vi } from 'vitest';
import { configureApp } from '../src/app.setup.js';
import { BuyerSessionsService } from '../src/auth/buyer/buyer-sessions.service.js';
import { Smtp2Go } from '../src/email/smtp2go.js';
import { PrismaService } from '../src/platform/database/prisma.service.js';
import { TicketLinks } from '../src/tickets/ticket-links.js';

it('runs staff operations on production settings with online sales paused', async () => {
  for (const [name, value] of Object.entries({
    NODE_ENV: 'production',
    SALES_ENABLED: 'false',
    PUBLIC_WEB_URL: 'https://tickets.example.test',
    CORS_ORIGINS: 'https://tickets.example.test',
    TICKET_TOKEN_SECRET: randomBytes(32).toString('hex'),
    VERIFY_API_KEY: '',
    VERIFY_WEBHOOK_SECRET: '',
    PUBLIC_API_URL: '',
    SMTP2GO_API_KEY: '',
    SMTP2GO_SENDER: '',
    GOOGLE_CLIENT_IDS: '',
  }))
    vi.stubEnv(name, value);

  let app: NestExpressApplication | undefined;
  try {
    const { AppModule } = await import('../src/app.module.js');
    const { createStaff, resetDatabase, signIn } = await import('./app.js');
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = module.createNestApplication<NestExpressApplication>();
    configureApp(app);
    await app.init();
    const server: Server = app.getHttpServer();
    const api = request(server);
    const prisma = app.get(PrismaService);
    await resetDatabase(prisma);
    const admin = await createStaff(prisma, 'admin');
    const checker = await createStaff(prisma, 'checker');
    const adminToken = (await signIn(server, admin.email)).accessToken;
    const checkerToken = (await signIn(server, checker.email)).accessToken;
    const now = Date.now();
    const event = await prisma.event.create({
      data: {
        name: 'EVENT',
        location: 'Төв',
        capacity: 20,
        salesOpenAt: new Date(now - 60_000),
        salesCloseAt: new Date(now + 60_000),
        startsAt: new Date(now + 120_000),
        assignments: { create: { staffId: checker.id } },
      },
    });
    const buyer = await prisma.buyer.create({
      data: { googleSub: 'previous-buyer', email: 'buyer@example.test' },
    });
    const session = await app.get(BuyerSessionsService).start(buyer.id);
    const order = await prisma.order.create({
      data: {
        eventId: event.id,
        buyerId: buyer.id,
        status: 'paid',
        soldAt: new Date(now),
        expiresAt: new Date(now + 60_000),
        firstName: 'Демо',
        lastName: 'Демо',
        email: buyer.email,
        phone: '99112233',
        quantity: 1,
        unitPrice: 100_000,
        amount: 100_000,
        tokenHash: randomBytes(32).toString('hex'),
        ipKey: randomBytes(32).toString('hex'),
      },
    });
    const ticket = await prisma.ticket.create({
      data: { orderId: order.id, eventId: event.id, number: 1 },
    });
    const links = app.get(TicketLinks);

    await api.get('/v1/health').expect(200);
    const publicEvent = await api
      .get(`/v1/public/events/${event.id}`)
      .expect(200);
    expect(publicEvent.body).toMatchObject({
      data: { id: event.id, salesOpen: false },
    });
    for (const response of await Promise.all([
      api
        .post('/v1/auth/buyer/google')
        .send({ idToken: 'not-used' })
        .expect(503),
      api
        .post('/v1/auth/buyer/refresh')
        .send({ refreshToken: session.refreshToken })
        .expect(503),
      api
        .post(`/v1/public/events/${event.id}/orders`)
        .auth(session.accessToken, { type: 'bearer' })
        .send({
          lastName: 'Демо',
          firstName: 'Демо',
          email: buyer.email,
          phone: '99112233',
          quantity: 1,
        })
        .expect(503),
      api
        .post('/v1/public/orders/not-used/payment')
        .auth(session.accessToken, { type: 'bearer' })
        .expect(503),
    ]))
      expect(response.body).toMatchObject({ code: 'sales_paused' });
    expect(await prisma.order.count()).toBe(1);
    expect(await prisma.payment.count()).toBe(0);
    expect(app.get(Smtp2Go).enabled()).toBe(false);
    await api.get('/v1/payments/verify-mn/callback').expect(401);
    await api.get(`/v1/public/tickets/${links.token(ticket.id)}`).expect(200);
    const scan = await api
      .post(`/v1/events/${event.id}/check-ins`)
      .auth(checkerToken, { type: 'bearer' })
      .send({ code: links.qrText(ticket.id), scanId: randomUUID() })
      .expect(200);
    expect(scan.body).toMatchObject({ data: { result: 'admitted' } });
    const report = await api
      .get(`/v1/events/${event.id}/report`)
      .auth(adminToken, { type: 'bearer' })
      .expect(200);
    expect(report.body).toMatchObject({
      data: { attendance: { attended: 1 } },
    });
    await api
      .get(`/v1/events/${event.id}/report.xlsx`)
      .auth(adminToken, { type: 'bearer' })
      .expect(200);
  } finally {
    await app?.close();
    vi.unstubAllEnvs();
  }
});
