import { afterEach, describe, expect, it, vi } from 'vitest';
import { Problem } from '../platform/problems/problem.js';
import { parseInvoice, parseInvoiceStatus, VerifyMn } from './verify-mn.js';

const invoice = {
  invoiceId: 'inv_1',
  status: 'OPEN',
  amount: 200_000,
  qrText: 'qr',
  qrImage: 'png',
  urls: [{ name: 'Хаан банк', logo: 'https://l', link: 'khanbank://q' }],
  expiresAt: '2026-12-12T10:00:00+08:00',
};

describe('VerifyMn.fromEnv', () => {
  it('needs a vrf_ key in production and an http(s) URL', () => {
    expect(() => VerifyMn.fromEnv({ NODE_ENV: 'production' })).toThrow(
      'VERIFY_API_KEY is required',
    );
    expect(() => VerifyMn.fromEnv({ VERIFY_API_KEY: 'sk_x' })).toThrow('vrf_');
    expect(() =>
      VerifyMn.fromEnv({ VERIFY_API_KEY: 'vrf_x', VERIFY_API_URL: 'ftp://x' }),
    ).toThrow('VERIFY_API_URL');
    expect(() =>
      VerifyMn.fromEnv({
        NODE_ENV: 'production',
        VERIFY_API_KEY: 'vrf_x',
        VERIFY_API_URL: 'http://api.verify.mn',
      }),
    ).toThrow('https');
    expect(VerifyMn.fromEnv({})).toBeInstanceOf(VerifyMn);
  });
});

describe('VerifyMn.createInvoice', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('sends the key, Idempotency-Key and body, and reads the invoice', async () => {
    const fetchMock = vi.fn<
      (url: string, init: RequestInit) => Promise<Response>
    >(() =>
      Promise.resolve(new Response(JSON.stringify(invoice), { status: 201 })),
    );
    vi.stubGlobal('fetch', fetchMock);
    const client = new VerifyMn('vrf_test', 'https://api.example', null);
    const result = await client.createInvoice({
      orderId: 'order-1',
      amount: 200_000,
      description: 'AN EVENT',
    });
    expect(result.invoiceId).toBe('inv_1');
    expect(result.expiresAt.toISOString()).toBe('2026-12-12T02:00:00.000Z');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.example/qpay/invoices');
    expect(init.headers).toMatchObject({
      Authorization: 'Bearer vrf_test',
      'Idempotency-Key': 'order-1',
    });
    expect(init.body).toBe(
      JSON.stringify({ amount: 200_000, description: 'AN EVENT' }),
    );
  });

  it.each([
    [
      'an error status',
      () => new Response('{"code":"THIRD_PARTY"}', { status: 424 }),
    ],
    ['a network failure', () => Promise.reject(new TypeError('fetch failed'))],
  ])('turns %s into 502', async (_, answer) => {
    vi.stubGlobal('fetch', vi.fn(answer));
    const client = new VerifyMn('vrf_test', 'https://api.example', null);
    await expect(
      client.createInvoice({
        orderId: 'k',
        amount: 100,
        description: 'd',
      }),
    ).rejects.toMatchObject({ code: 'upstream_unavailable' });
  });

  it('refuses an invoice for another amount', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(new Response(JSON.stringify(invoice), { status: 201 })),
      ),
    );
    await expect(
      new VerifyMn('vrf_test', 'https://api.example', null).createInvoice({
        orderId: 'k',
        amount: 100_000,
        description: 'd',
      }),
    ).rejects.toBeInstanceOf(Problem);
  });

  it('answers 502 without calling out when no key is set', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await expect(
      new VerifyMn(null, 'https://api.example', null).createInvoice({
        orderId: 'k',
        amount: 100,
        description: 'd',
      }),
    ).rejects.toBeInstanceOf(Problem);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('VerifyMn callback and retries', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('asks Verify.MN to call back with the order id, and waits out a parallel request', async () => {
    let answered = 0;
    const fetchMock = vi.fn<
      (url: string, init: RequestInit) => Promise<Response>
    >(() =>
      Promise.resolve(
        ++answered === 1
          ? new Response('{"code":"IDEMPOTENCY_IN_PROGRESS"}', { status: 409 })
          : new Response(JSON.stringify(invoice), { status: 201 }),
      ),
    );
    vi.stubGlobal('fetch', fetchMock);
    const client = VerifyMn.fromEnv({
      VERIFY_API_KEY: 'vrf_test',
      PUBLIC_API_URL: 'https://api.ticket.mn/',
    });
    await client.createInvoice({
      orderId: 'o-1',
      amount: 200_000,
      description: 'd',
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const sent = fetchMock.mock.calls[1][1].body;
    expect(typeof sent === 'string' ? JSON.parse(sent) : null).toMatchObject({
      callbackUrl:
        'https://api.ticket.mn/v1/payments/verify-mn/callback?order=o-1',
    });
  });

  it('needs PUBLIC_API_URL in production, over https', () => {
    expect(() =>
      VerifyMn.fromEnv({ NODE_ENV: 'production', VERIFY_API_KEY: 'vrf_x' }),
    ).toThrow('PUBLIC_API_URL is required');
    expect(() =>
      VerifyMn.fromEnv({ PUBLIC_API_URL: 'http://api.ticket.mn' }),
    ).toThrow('https');
  });
});

describe('parseInvoice', () => {
  it('refuses a bank link missing a field', () => {
    expect(() =>
      parseInvoice({ ...invoice, urls: [{ name: 'Хаан банк', logo: 'l' }] }),
    ).toThrow(Problem);
  });

  it('refuses an answer missing a field', () => {
    expect(() => parseInvoice({ ...invoice, qrText: undefined })).toThrow(
      Problem,
    );
    expect(() => parseInvoice({ ...invoice, expiresAt: 'soon' })).toThrow(
      Problem,
    );
  });
});

describe('VerifyMn.getInvoice', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('asks for the invoice by its encoded id and reads its state', async () => {
    const fetchMock = vi.fn<
      (url: string, init: RequestInit) => Promise<Response>
    >(() =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            invoiceId: 'inv/1',
            status: 'PAID',
            amount: 200_000,
            paidAt: '2026-12-11T10:00:00+08:00',
          }),
        ),
      ),
    );
    vi.stubGlobal('fetch', fetchMock);
    const state = await new VerifyMn(
      'vrf_test',
      'https://api.example',
      null,
    ).getInvoice('inv/1');
    expect(fetchMock.mock.calls[0][0]).toBe(
      'https://api.example/qpay/invoices/inv%2F1',
    );
    expect(fetchMock.mock.calls[0][1].method).toBe('GET');
    expect(state).toEqual({
      status: 'PAID',
      amount: 200_000,
      paidAt: new Date('2026-12-11T02:00:00Z'),
    });
  });
});

describe('parseInvoiceStatus', () => {
  it('reads OPEN without paidAt', () => {
    expect(
      parseInvoiceStatus({ status: 'OPEN', amount: 1, paidAt: null }),
    ).toEqual({ status: 'OPEN', amount: 1, paidAt: null });
  });

  it('refuses PAID without paidAt, an unknown state, or a bad amount', () => {
    for (const body of [
      { status: 'PAID', amount: 1, paidAt: null },
      { status: 'PAID', amount: 1, paidAt: 'soon' },
      { status: 'CANCELLED', amount: 1 },
      { status: 'OPEN', amount: '1' },
      { status: 'OPEN', amount: 0 },
      null,
    ])
      expect(() => parseInvoiceStatus(body)).toThrow(Problem);
  });
});
