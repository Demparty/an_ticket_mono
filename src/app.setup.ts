import { ConsoleLogger } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { NextFunction, Request, Response } from 'express';
import { REQUEST_ID_HEADER, requestId } from './platform/http/request-id.js';
import { ProblemFilter } from './platform/problems/problem.filter.js';

export const API_PREFIX = 'v1';

/** The frontend's dev servers (Next.js, Vite), allowed when CORS_ORIGINS is unset outside production. */
const DEV_ORIGINS = ['http://localhost:3000', 'http://localhost:5173'];

/** LOG_FORMAT=json → one JSON object per line (Nest's built-in JSON logger); otherwise the default console. */
export function appLogger(): ConsoleLogger | undefined {
  return process.env.LOG_FORMAT === 'json'
    ? new ConsoleLogger({ json: true })
    : undefined;
}

/** The TCP port to listen on: PORT, default 4000 (the frontend's dev server owns 3000). Anything else stops the boot. */
export function listenPort(env = process.env): number {
  const raw = env.PORT || '4000';
  const port = Number(raw);
  if (!/^\d+$/.test(raw) || port < 1 || port > 65_535)
    throw new Error(`PORT must be a TCP port (1-65535), got "${raw}"`);
  return port;
}

/**
 * Browser origins allowed to call the API: the frontend lives in its own repo and origin.
 * CORS_ORIGINS is a comma-separated list of bare origins; production must name them.
 */
export function corsOrigins(env = process.env): string[] {
  const raw = env.CORS_ORIGINS?.trim();
  if (!raw) {
    if (env.NODE_ENV === 'production')
      throw new Error('CORS_ORIGINS is required in production');
    return DEV_ORIGINS;
  }
  return raw.split(',').map((entry) => {
    const value = entry.trim();
    let origin: string;
    try {
      origin = new URL(value).origin;
    } catch {
      origin = 'null';
    }
    if (origin !== value || !/^https?:/.test(value))
      throw new Error(
        `CORS_ORIGINS entries must be bare http(s) origins such as https://ticket.example.mn, got "${value}"`,
      );
    return value;
  });
}

/**
 * TRUST_PROXY: how many reverse proxies stand in front of the app (D-22). Unset or 0 → the socket address is the
 * client; X-Forwarded-For is read only when set, so a client cannot fake its IP to dodge the order limit.
 */
export function trustedProxies(env = process.env): number {
  const raw = env.TRUST_PROXY || '0';
  if (!/^\d{1,2}$/.test(raw))
    throw new Error(
      `TRUST_PROXY must be a number of proxies (0-99), got "${raw}"`,
    );
  return Number(raw);
}

function securityHeaders(_req: Request, res: Response, next: NextFunction) {
  // Browsers ignore it over plain HTTP, so it is safe outside production too.
  res.setHeader(
    'Strict-Transport-Security',
    'max-age=31536000; includeSubDomains',
  );
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  // Responses carry buyer data and ticket links; a handler that serves something cacheable says so itself.
  res.setHeader('Cache-Control', 'no-store');
  next();
}

/** Everything the HTTP app needs, shared by main.ts and the e2e harness. */
export function configureApp(app: NestExpressApplication): void {
  app.disable('x-powered-by');
  app.set('trust proxy', trustedProxies());
  app.use(requestId);
  app.use(securityHeaders);
  app.enableCors({
    origin: corsOrigins(),
    exposedHeaders: [REQUEST_ID_HEADER, 'Retry-After'],
  });
  app.setGlobalPrefix(API_PREFIX);
  app.useGlobalFilters(new ProblemFilter());
}
