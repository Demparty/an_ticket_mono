import { Logger } from '@nestjs/common';
import { onlineSalesEnabled } from '../platform/online-sales.js';
import { setTimeout as sleep } from 'node:timers/promises';
import { fieldOf } from '../platform/input/body.js';
import { Problem } from '../platform/problems/problem.js';

const DEFAULT_API_URL = 'https://api.verify.mn';
const TIMEOUT_MS = 10_000;
/** The route p3-callback serves; Verify.MN appends invoiceId, status, amount and paidAt. */
const CALLBACK_PATH = '/v1/payments/verify-mn/callback';
// A parallel request with the same Idempotency-Key gets 409 IDEMPOTENCY_IN_PROGRESS until the first finishes.
const IN_PROGRESS_RETRIES = 3;
const IN_PROGRESS_WAIT_MS = 500;

/** What Verify.MN answers for a new or repeated invoice (knowledge/wiki/sources/verify-mn-api.md §2). */
export interface Invoice {
  invoiceId: string;
  qrText: string;
  qrImage: string;
  urls: { name: string; logo: string; link: string }[];
  expiresAt: Date;
}

/** An invoice's state as Verify.MN reports it (verify-mn-api.md §4); `paidAt` is set once PAID. */
export interface InvoiceStatus {
  status: 'OPEN' | 'PAID' | 'EXPIRED';
  amount: number;
  paidAt: Date | null;
}

export interface InvoiceRequest {
  /** The order id: Idempotency-Key (the same key returns the same invoice, D-27) and the callback's `order`. */
  orderId: string;
  amount: number;
  description: string;
}

function httpsBase(name: string, raw: string) {
  if (!raw.startsWith('https://'))
    throw new Error(`${name} must be an https:// address, got "${raw}"`);
  return raw.replace(/\/+$/, '');
}

/** Verify.MN's QPay API. Every failure is a 502 to the caller: the order stays as it was and can be retried. */
export class VerifyMn {
  private readonly logger = new Logger(VerifyMn.name);

  constructor(
    private readonly apiKey: string | null,
    private readonly apiUrl: string,
    /** This API's public address; null → no callback: only the expiry job sees a payment, and only one made before the hold lapsed. */
    private readonly publicApiUrl: string | null,
  ) {}

  /**
   * VERIFY_API_KEY (`vrf_…`), VERIFY_API_URL (default https://api.verify.mn) and PUBLIC_API_URL (where
   * Verify.MN calls back). Key and public address are required in production; unset elsewhere, calls answer
   * 502 and invoices carry no callback.
   */
  static fromEnv(env: NodeJS.ProcessEnv = process.env): VerifyMn {
    if (!onlineSalesEnabled(env))
      return new VerifyMn(null, DEFAULT_API_URL, null);
    const production = env.NODE_ENV === 'production';
    const apiKey = env.VERIFY_API_KEY?.trim() || null;
    if (!apiKey && production)
      throw new Error('VERIFY_API_KEY is required in production');
    if (apiKey && !apiKey.startsWith('vrf_'))
      throw new Error('VERIFY_API_KEY must be a Verify.MN project key (vrf_…)');
    const apiUrl = (env.VERIFY_API_URL?.trim() || DEFAULT_API_URL).replace(
      /\/+$/,
      '',
    );
    if (!/^https?:\/\//.test(apiUrl))
      throw new Error('VERIFY_API_URL must be an http(s) URL');
    // The key travels in a header: never in clear text in production.
    if (production && !apiUrl.startsWith('https://'))
      throw new Error('VERIFY_API_URL must be https in production');
    const rawPublic = env.PUBLIC_API_URL?.trim();
    if (!rawPublic && production)
      throw new Error('PUBLIC_API_URL is required in production');
    const publicApiUrl = rawPublic
      ? httpsBase('PUBLIC_API_URL', rawPublic)
      : null;
    return new VerifyMn(apiKey, apiUrl, publicApiUrl);
  }

  /**
   * The body is part of the idempotent request: a retry after PUBLIC_API_URL changed gets 422
   * IDEMPOTENCY_CONFLICT (a 502 here), so change that address only between sales.
   */
  async createInvoice(request: InvoiceRequest): Promise<Invoice> {
    const body = await this.call('/qpay/invoices', {
      method: 'POST',
      idempotencyKey: request.orderId,
      body: {
        amount: request.amount,
        description: request.description,
        ...(this.publicApiUrl
          ? {
              callbackUrl: `${this.publicApiUrl}${CALLBACK_PATH}?order=${encodeURIComponent(request.orderId)}`,
            }
          : {}),
      },
    });
    const invoice = parseInvoice(body);
    // An invoice for another sum would make the buyer pay the wrong amount.
    if (fieldOf(body, 'amount') !== request.amount) {
      this.logger.warn(
        `Verify.MN invoice ${invoice.invoiceId} has another amount`,
      );
      throw new Problem(502, 'upstream_unavailable');
    }
    return invoice;
  }

  /** The invoice's state, asked again so a callback's query values are never trusted (D-28). */
  async getInvoice(invoiceId: string): Promise<InvoiceStatus> {
    return parseInvoiceStatus(
      await this.call(`/qpay/invoices/${encodeURIComponent(invoiceId)}`, {
        method: 'GET',
      }),
    );
  }

  private async call(
    path: string,
    init: { method: string; idempotencyKey?: string; body?: object },
  ): Promise<unknown> {
    if (!this.apiKey) {
      this.logger.warn('VERIFY_API_KEY is not set; Verify.MN call skipped');
      throw new Problem(502, 'upstream_unavailable');
    }
    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.apiKey}`,
    };
    if (init.body) headers['Content-Type'] = 'application/json';
    if (init.idempotencyKey) headers['Idempotency-Key'] = init.idempotencyKey;
    for (let attempt = 0; ; attempt++) {
      let response: Response;
      try {
        response = await fetch(`${this.apiUrl}${path}`, {
          method: init.method,
          headers,
          body: init.body ? JSON.stringify(init.body) : undefined,
          // A redirect would carry the key to another host.
          redirect: 'error',
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
      } catch (error) {
        this.logger.warn(
          `Verify.MN ${path} unreachable: ${error instanceof Error ? error.name : 'error'}`,
        );
        throw new Problem(502, 'upstream_unavailable');
      }
      const body: unknown = await response.json().catch(() => null);
      if (response.ok) return body;
      // Only Verify.MN's error code is logged: never the key, the QR or the buyer.
      const code = fieldOf(body, 'code');
      if (code === 'IDEMPOTENCY_IN_PROGRESS' && attempt < IN_PROGRESS_RETRIES) {
        await sleep(IN_PROGRESS_WAIT_MS);
        continue;
      }
      this.logger.warn(
        `Verify.MN ${path} answered ${String(response.status)} ${typeof code === 'string' ? code : ''}`,
      );
      throw new Problem(502, 'upstream_unavailable');
    }
  }
}

const isText = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0;

/** Verify.MN's invoice, checked field by field: a changed answer is a 502, not a broken payment screen. */
export function parseInvoice(body: unknown): Invoice {
  const invoiceId = fieldOf(body, 'invoiceId');
  const qrText = fieldOf(body, 'qrText');
  const qrImage = fieldOf(body, 'qrImage');
  const rawUrls = fieldOf(body, 'urls');
  const rawExpiry = fieldOf(body, 'expiresAt');
  const expiresAt = typeof rawExpiry === 'string' ? new Date(rawExpiry) : null;
  const urls = Array.isArray(rawUrls)
    ? rawUrls.map((url: unknown) => ({
        name: fieldOf(url, 'name'),
        logo: fieldOf(url, 'logo'),
        link: fieldOf(url, 'link'),
      }))
    : null;
  if (
    !isText(invoiceId) ||
    !isText(qrText) ||
    !isText(qrImage) ||
    !urls ||
    !expiresAt ||
    Number.isNaN(expiresAt.getTime())
  )
    throw new Problem(502, 'upstream_unavailable');
  const links = urls.flatMap((u) =>
    isText(u.name) && isText(u.logo) && isText(u.link)
      ? [{ name: u.name, logo: u.logo, link: u.link }]
      : [],
  );
  if (links.length !== urls.length)
    throw new Problem(502, 'upstream_unavailable');
  return { invoiceId, qrText, qrImage, urls: links, expiresAt };
}

const INVOICE_STATES = ['OPEN', 'PAID', 'EXPIRED'] as const;

/** A status answer, checked field by field; PAID without a valid paidAt is refused. */
export function parseInvoiceStatus(body: unknown): InvoiceStatus {
  const status = INVOICE_STATES.find((s) => s === fieldOf(body, 'status'));
  const amount = fieldOf(body, 'amount');
  const rawPaidAt = fieldOf(body, 'paidAt');
  const paidAt = typeof rawPaidAt === 'string' ? new Date(rawPaidAt) : null;
  if (
    !status ||
    typeof amount !== 'number' ||
    !Number.isSafeInteger(amount) ||
    amount <= 0 ||
    (paidAt && Number.isNaN(paidAt.getTime())) ||
    (status === 'PAID' && !paidAt)
  )
    throw new Problem(502, 'upstream_unavailable');
  return { status, amount, paidAt };
}
