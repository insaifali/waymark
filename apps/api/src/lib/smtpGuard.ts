import { lookup as dnsLookup } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';

/**
 * SSRF guard for company SMTP hosts. A company could type 127.0.0.1, 10.x, 169.254.169.254
 * (cloud metadata) or an internal hostname to make OUR server connect inside our network.
 * Run this when saving settings AND right before every send (DNS can change).
 */
export const ALLOWED_SMTP_PORTS = [25, 465, 587, 2525];

const v4 = new BlockList();
const v6 = new BlockList();
// IPv4
v4.addSubnet('0.0.0.0', 8, 'ipv4');
v4.addSubnet('10.0.0.0', 8, 'ipv4');
v4.addSubnet('100.64.0.0', 10, 'ipv4');
v4.addSubnet('127.0.0.0', 8, 'ipv4');
v4.addSubnet('169.254.0.0', 16, 'ipv4');
v4.addSubnet('172.16.0.0', 12, 'ipv4');
v4.addSubnet('192.0.0.0', 24, 'ipv4');
v4.addSubnet('192.168.0.0', 16, 'ipv4');
v4.addSubnet('198.18.0.0', 15, 'ipv4');
v4.addSubnet('224.0.0.0', 4, 'ipv4');
v4.addSubnet('240.0.0.0', 4, 'ipv4');
// IPv6
v6.addAddress('::', 'ipv6');
v6.addAddress('::1', 'ipv6');
v6.addSubnet('fc00::', 7, 'ipv6');
v6.addSubnet('fe80::', 10, 'ipv6');
v6.addSubnet('ff00::', 8, 'ipv6');

export function isBlockedIp(ip: string): boolean {
  const v = isIP(ip);
  if (v === 4) return v4.check(ip, 'ipv4');
  if (v === 6) {
    // IPv4-mapped IPv6 (::ffff:1.2.3.4) is checked as IPv4; other ::ffff: forms are refused.
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
    if (mapped) return v4.check(mapped[1]!, 'ipv4');
    if (/^::ffff:/i.test(ip)) return true;
    return v6.check(ip, 'ipv6');
  }
  return true; // not an IP at all → refuse
}

export type LookupFn = (host: string) => Promise<Array<{ address: string }>>;
const defaultLookup: LookupFn = (host) => dnsLookup(host, { all: true, verbatim: true });

export class SmtpTargetError extends Error {
  constructor(public readonly reason: 'port' | 'host' | 'private_address' | 'dns') {
    super(`SMTP target rejected: ${reason}`);
  }
}

/** Returns the resolved addresses if safe; throws SmtpTargetError otherwise. */
export async function assertSafeSmtpTarget(
  host: string,
  port: number,
  opts: { allowLocal?: boolean; lookup?: LookupFn } = {},
): Promise<string[]> {
  if (opts.allowLocal && host === 'localhost' && port === 1025) return ['127.0.0.1'];
  if (!ALLOWED_SMTP_PORTS.includes(port)) throw new SmtpTargetError('port');
  const h = host.trim().toLowerCase();
  if (!/^[a-z0-9.-]{1,253}$/.test(h) && !isIP(h)) throw new SmtpTargetError('host');
  if (opts.allowLocal && (h === 'localhost' || h === '127.0.0.1' || h === 'mailpit')) {
    return [h]; // development only (Mailpit); loadEnv() forbids this flag in production
  }
  if (
    h === 'localhost' ||
    h.endsWith('.localhost') ||
    h.endsWith('.internal') ||
    h.endsWith('.local')
  ) {
    throw new SmtpTargetError('host');
  }
  let addresses: string[];
  try {
    addresses = isIP(h) ? [h] : (await (opts.lookup ?? defaultLookup)(h)).map((a) => a.address);
  } catch {
    throw new SmtpTargetError('dns');
  }
  if (addresses.length === 0) throw new SmtpTargetError('dns');
  if (addresses.some(isBlockedIp)) throw new SmtpTargetError('private_address');
  return addresses;
}
