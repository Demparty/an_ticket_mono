import { Logger } from '@nestjs/common';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const MIN_SECRET_LENGTH = 32;
const DEV_WEB_URL = 'http://localhost:5173';
// 16 bytes of ticket id + 16 bytes of HMAC, each 22 base64url characters.
const PART_LENGTH = 22;
const MAC_BYTES = 16;

/**
 * A ticket's link (D-34, D-35): the token is the ticket id and its HMAC, so it is never stored and cannot be
 * guessed; the QR text is the frontend's ticket page for it.
 */
export class TicketLinks {
  constructor(
    private readonly secret: Buffer,
    /** The frontend's address, no trailing slash. */
    private readonly webUrl: string,
  ) {}

  /**
   * TICKET_TOKEN_SECRET (≥ 32 characters) and PUBLIC_WEB_URL (https) are required in production. Elsewhere an
   * unset secret is random per process (links die on restart) and the web address is the Vite dev server.
   */
  static fromEnv(env: NodeJS.ProcessEnv = process.env): TicketLinks {
    const production = env.NODE_ENV === 'production';
    const rawSecret = env.TICKET_TOKEN_SECRET?.trim();
    if (!rawSecret && production)
      throw new Error('TICKET_TOKEN_SECRET is required in production');
    if (rawSecret && rawSecret.length < MIN_SECRET_LENGTH)
      throw new Error(
        `TICKET_TOKEN_SECRET must be at least ${String(MIN_SECRET_LENGTH)} characters`,
      );
    const rawUrl = env.PUBLIC_WEB_URL?.trim();
    if (!rawUrl && production)
      throw new Error('PUBLIC_WEB_URL is required in production');
    const webUrl = (rawUrl || DEV_WEB_URL).replace(/\/+$/, '');
    // A bare origin: no path, query or user part ends up inside every QR.
    if (!/^https?:\/\//.test(webUrl) || originOf(webUrl) !== webUrl)
      throw new Error(
        `PUBLIC_WEB_URL must be a bare http(s) origin such as https://ticket.example.mn, got "${webUrl}"`,
      );
    if (production && !webUrl.startsWith('https://'))
      throw new Error('PUBLIC_WEB_URL must be https in production');
    // A staging host without NODE_ENV=production lands here too: say so, its links die on restart.
    if (!rawSecret)
      new Logger(TicketLinks.name).warn(
        'TICKET_TOKEN_SECRET is not set; ticket links are random per process',
      );
    return new TicketLinks(
      rawSecret ? Buffer.from(rawSecret) : randomBytes(MIN_SECRET_LENGTH),
      webUrl,
    );
  }

  token(ticketId: string): string {
    const id = Buffer.from(ticketId.replaceAll('-', ''), 'hex');
    return id.toString('base64url') + this.mac(id).toString('base64url');
  }

  /** What the QR encodes: the ticket page, which a phone camera opens and the gate reads the token from. */
  qrText(ticketId: string): string {
    return `${this.webUrl}/t/${this.token(ticketId)}`;
  }

  /** The ticket id a token names, or null for anything not issued by this secret. */
  ticketIdOf(token: string): string | null {
    if (token.length !== PART_LENGTH * 2) return null;
    const id = Buffer.from(token.slice(0, PART_LENGTH), 'base64url');
    const mac = Buffer.from(token.slice(PART_LENGTH), 'base64url');
    if (id.length !== 16 || mac.length !== MAC_BYTES) return null;
    // Only the canonical spelling: base64url also decodes a few other strings to the same bytes.
    if (
      id.toString('base64url') !== token.slice(0, PART_LENGTH) ||
      mac.toString('base64url') !== token.slice(PART_LENGTH)
    )
      return null;
    return timingSafeEqual(mac, this.mac(id)) ? uuidOf(id) : null;
  }

  /**
   * The ticket id a gate scan names: a ticket page URL or a bare token. Only the token after `/t/` counts, not
   * the host: the MAC proves the ticket, and a QR stays readable across http/https or a trailing slash.
   */
  ticketIdOfScan(code: string): string | null {
    const page = /\/t\/([^/?#]+)\/?(?:[?#].*)?$/.exec(code);
    return this.ticketIdOf(page ? page[1] : code);
  }

  private mac(id: Buffer): Buffer {
    return createHmac('sha256', this.secret)
      .update(id)
      .digest()
      .subarray(0, MAC_BYTES);
  }
}

function originOf(url: string): string | null {
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

function uuidOf(bytes: Buffer): string {
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
