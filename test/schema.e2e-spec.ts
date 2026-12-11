import { PrismaService } from '../src/platform/database/prisma.service.js';
import { createTestApp, resetDatabase, type TestApp } from './app.js';

/** A valid EVENT; each case overrides one field to break one rule. */
const event = {
  name: 'Шинэ жил 2027',
  startsAt: new Date('2026-12-31T12:00:00Z'),
  location: 'Төв цэнгэлдэх',
  capacity: 100,
  salesOpenAt: new Date('2026-12-01T00:00:00Z'),
  salesCloseAt: new Date('2026-12-30T00:00:00Z'),
};

describe('database rules (D-16)', () => {
  let app: TestApp;
  let prisma: PrismaService;

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(() => resetDatabase(prisma));
  afterAll(() => app.close());

  it('stores a valid EVENT with the defaults D-06 and D-07 name, under a uuidv7 id', async () => {
    const saved = await prisma.event.create({ data: event });
    expect(saved).toMatchObject({ buyerLimit: 20, price: 100_000 });
    expect(saved.id[14]).toBe('7');
  });

  it.each([
    ['event_buyer_limit_range', { capacity: 0, buyerLimit: 0 }],
    ['event_sales_window', { salesCloseAt: event.salesOpenAt }],
    ['event_buyer_limit_range', { buyerLimit: 0 }],
    ['event_buyer_limit_range', { capacity: 10, buyerLimit: 11 }],
    ['event_price_positive', { price: 0 }],
    ['event_name_present', { name: '  ' }],
    ['event_location_present', { location: '' }],
  ])('refuses an EVENT that breaks %s', async (constraint, change) => {
    await expect(
      prisma.event.create({ data: { ...event, ...change } }),
    ).rejects.toThrow(constraint);
  });

  it('refuses a capacity lowered below the buyer limit', async () => {
    const saved = await prisma.event.create({ data: event });
    await expect(
      prisma.event.update({ where: { id: saved.id }, data: { capacity: 19 } }),
    ).rejects.toThrow('event_buyer_limit_range');
  });

  it('keeps staff emails lower-case and unique', async () => {
    const staff = { name: 'Админ', role: 'admin', passwordHash: 'x' } as const;
    await prisma.staff.create({ data: { ...staff, email: 'admin@an.test' } });
    await expect(
      prisma.staff.create({ data: { ...staff, email: 'Other@an.test' } }),
    ).rejects.toThrow('staff_email_lower');
    await expect(
      prisma.staff.create({ data: { ...staff, email: 'admin@an.test' } }),
    ).rejects.toThrow(/Unique constraint/);
  });

  it('records a buyer limit change only when the limit actually changes', async () => {
    const saved = await prisma.event.create({ data: event });
    const admin = await prisma.staff.create({
      data: {
        email: 'a@an.test',
        name: 'Админ',
        role: 'admin',
        passwordHash: 'x',
      },
    });
    const change = { eventId: saved.id, changedById: admin.id, oldLimit: 20 };
    await prisma.eventBuyerLimitChange.create({
      data: { ...change, newLimit: 5 },
    });
    await expect(
      prisma.eventBuyerLimitChange.create({
        data: { ...change, newLimit: 20 },
      }),
    ).rejects.toThrow('event_buyer_limit_change_values');
    // The history outlives nothing: an EVENT that has some cannot be deleted.
    await expect(
      prisma.event.delete({ where: { id: saved.id } }),
    ).rejects.toThrow();
  });
});
