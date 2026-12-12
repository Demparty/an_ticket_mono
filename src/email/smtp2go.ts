import { Logger } from '@nestjs/common';

import { Problem } from '../platform/problems/problem.js';
import { onlineSalesEnabled } from '../platform/online-sales.js';

const DEFAULT_API_URL = 'https://api.smtp2go.com/v3';
const TIMEOUT_MS = 10_000;

export interface EmailMessage {
  to: string;
  subject: string;
  htmlBody: string;
  textBody: string;
}

/** SMTP2GO email API. Failures become 502 so the caller can retry without losing the paid order. */
export class Smtp2Go {
  private readonly logger = new Logger(Smtp2Go.name);

  constructor(
    private readonly apiKey: string | null,
    private readonly apiUrl: string,
    private readonly sender: string | null,
  ) {}

  /**
   * SMTP2GO_API_KEY (`api-…`) and SMTP2GO_SENDER (verified sender address) send ticket emails.
   * SMTP2GO_API_URL defaults to https://api.smtp2go.com/v3. Unset key/sender disables sending.
   */
  static fromEnv(env: NodeJS.ProcessEnv = process.env): Smtp2Go {
    if (!onlineSalesEnabled(env))
      return new Smtp2Go(null, DEFAULT_API_URL, null);
    const production = env.NODE_ENV === 'production';
    const apiKey = env.SMTP2GO_API_KEY?.trim() || null;
    if (!apiKey && production)
      throw new Error('SMTP2GO_API_KEY is required in production');
    const sender = env.SMTP2GO_SENDER?.trim() || null;
    if (!sender && production)
      throw new Error('SMTP2GO_SENDER is required in production');
    if (sender && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(sender))
      throw new Error('SMTP2GO_SENDER must be an email address');
    const apiUrl = (env.SMTP2GO_API_URL?.trim() || DEFAULT_API_URL).replace(
      /\/+$/,
      '',
    );
    if (!/^https?:\/\//.test(apiUrl))
      throw new Error('SMTP2GO_API_URL must be an http(s) URL');
    if (production && !apiUrl.startsWith('https://'))
      throw new Error('SMTP2GO_API_URL must be https in production');
    return new Smtp2Go(apiKey, apiUrl, sender);
  }

  enabled(): boolean {
    return this.apiKey !== null && this.sender !== null;
  }

  async send(message: EmailMessage): Promise<void> {
    if (!this.apiKey || !this.sender) {
      this.logger.warn('SMTP2GO is not configured; email skipped');
      return;
    }
    let response: Response;
    try {
      response = await fetch(`${this.apiUrl}/email/send`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'X-Smtp2go-Api-Key': this.apiKey,
        },
        body: JSON.stringify({
          sender: this.sender,
          to: [message.to],
          subject: message.subject,
          html_body: message.htmlBody,
          text_body: message.textBody,
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (error) {
      this.logger.warn(`SMTP2GO unreachable: ${String(error)}`);
      throw new Problem(502, 'upstream_unavailable');
    }
    const body = await readJson(response);
    if (response.status >= 200 && response.status < 300) {
      const failures = readFailures(body);
      if (failures.length > 0) {
        this.logger.warn(`SMTP2GO rejected email: ${JSON.stringify(failures)}`);
        throw new Problem(502, 'upstream_unavailable');
      }
      return;
    }
    this.logger.warn(`SMTP2GO /email/send answered ${String(response.status)}`);
    throw new Problem(
      response.status === 429 ? 503 : 502,
      'upstream_unavailable',
    );
  }
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return (await response.json()) as unknown;
  } catch {
    return null;
  }
}

function readFailures(body: unknown): unknown[] {
  if (!isRecord(body)) return [];
  const data = body.data;
  if (!isRecord(data)) return [];
  const failures = data.failures;
  return Array.isArray(failures) ? failures : [];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
