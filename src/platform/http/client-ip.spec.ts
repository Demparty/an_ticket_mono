import { describe, expect, it } from 'vitest';
import { ipBlock, IpKeys } from './client-ip.js';

describe('ipBlock', () => {
  it('keeps an IPv4 address, and an IPv4-mapped one as its IPv4', () => {
    expect(ipBlock('203.0.113.7')).toBe('203.0.113.7');
    expect(ipBlock('::ffff:203.0.113.7')).toBe('203.0.113.7');
  });

  it('cuts IPv6 to its /64 however it is spelled', () => {
    const block = '2001:db8:0:1::/64';
    expect(ipBlock('2001:db8:0:1:aaaa:bbbb:cccc:dddd')).toBe(block);
    expect(ipBlock('2001:DB8::1:0:0:0:5')).toBe(block);
    expect(ipBlock('2001:0db8:0000:0001::9%eth0')).toBe(block);
    expect(ipBlock('::1')).toBe('0:0:0:0::/64');
  });
});

describe('IpKeys', () => {
  it('gives one hex key per block, and different blocks different keys', () => {
    const keys = new IpKeys();
    expect(keys.key('2001:db8:0:1::a')).toBe(keys.key('2001:db8:0:1::b'));
    expect(keys.key('2001:db8:0:2::a')).not.toBe(keys.key('2001:db8:0:1::a'));
    expect(keys.key('203.0.113.7')).toMatch(/^[0-9a-f]{64}$/);
  });
});
