import { Injectable } from '@nestjs/common';
import { createHmac } from 'node:crypto';
import { isIPv4, isIPv6 } from 'node:net';
import type { Request } from 'express';
import { serverSecret } from '../crypto/server-secret.js';

/** The caller's address: req.ip honours TRUST_PROXY (app.setup.ts); without a proxy it is the socket address. */
export function clientIp(request: Request): string {
  return request.ip ?? request.socket.remoteAddress ?? 'unknown';
}

/**
 * What one caller controls: an IPv4 address, or an IPv6 /64, since one home or phone gets a whole /64 (D-42).
 * An IPv4-mapped IPv6 address counts as its IPv4.
 */
export function ipBlock(ip: string): string {
  const address = ip.split('%')[0].toLowerCase();
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(address);
  if (mapped && isIPv4(mapped[1])) return mapped[1];
  if (!isIPv6(address)) return address;
  const gap = address.indexOf('::');
  const parts = (text: string) => (text ? text.split(':') : []);
  const left = parts(gap < 0 ? address : address.slice(0, gap));
  const right = gap < 0 ? [] : parts(address.slice(gap + 2));
  const zeros = Array<string>(8 - left.length - right.length).fill('0');
  const groups = [...left, ...zeros, ...right];
  return `${groups
    .slice(0, 4)
    .map((group) => group.replace(/^0+(?=.)/, ''))
    .join(':')}::/64`;
}

/**
 * The key rate limits store for an address block: an HMAC, so the stored key cannot be reversed by trying
 * every IPv4 address (D-42), with the ticket-link secret.
 */
@Injectable()
export class IpKeys {
  private readonly secret = serverSecret();

  key(ip: string): string {
    return createHmac('sha256', this.secret)
      .update(`ip:${ipBlock(ip)}`)
      .digest('hex');
  }
}
