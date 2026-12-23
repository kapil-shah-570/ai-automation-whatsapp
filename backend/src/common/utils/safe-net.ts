import dns from 'node:dns';
import net from 'node:net';
import { Agent } from 'undici';

/** Loopback, private, link-local (cloud metadata 169.254.169.254), CGNAT, benchmark, multicast and reserved ranges. */
export const isPrivateIp = (ip: string): boolean => {
  if (net.isIPv4(ip)) {
    const [a, b, c] = ip.split('.').map(Number) as [number, number, number];
    return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)
      || (a === 100 && b >= 64 && b <= 127) || (a === 192 && b === 0 && c === 0) || (a === 198 && (b === 18 || b === 19)) || a >= 224;
  }
  if (!net.isIPv6(ip)) return true; // not an address at all: refuse
  const v = ip.toLowerCase();
  // IPv4-mapped / NAT64 forms carry an IPv4 address: judge that address.
  const mapped = v.match(/^(?:::ffff:|64:ff9b::)(\d+\.\d+\.\d+\.\d+)$/)?.[1];
  if (mapped) return isPrivateIp(mapped);
  const hex = v.match(/^(?:::ffff:|64:ff9b::)([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
  if (hex) { const n = (parseInt(hex[1]!, 16) << 16) >>> 0 | parseInt(hex[2]!, 16); return isPrivateIp([n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.')); }
  return v === '::' || v === '::1' || v.startsWith('fc') || v.startsWith('fd') || /^fe[89ab]/.test(v) || v.startsWith('ff') || v.startsWith('2001:db8');
};

type LookupCb = (err: NodeJS.ErrnoException | null, address: string | dns.LookupAddress[], family?: number) => void;

/**
 * DNS lookup that refuses private addresses at the moment a connection is made. Checking a URL before fetching
 * is not enough: a hostile DNS server can answer with a public address for the check and 127.0.0.1 (or the cloud
 * metadata address) for the real connection ("DNS rebinding"). This closes that gap.
 */
const publicLookup = (hostname: string, options: dns.LookupOptions, cb: LookupCb) => {
  dns.lookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return cb(err, []);
    const list = addresses as dns.LookupAddress[];
    const bad = list.find((a) => isPrivateIp(a.address));
    if (!list.length || bad) {
      const e = Object.assign(new Error(`Blocked connection to a private or reserved address (${hostname})`), { code: 'EPRIVATEADDR' });
      return cb(e, []);
    }
    if (options.all) return cb(null, list);
    cb(null, list[0]!.address, list[0]!.family);
  });
};

/**
 * For mail servers an organization types in (SMTP / IMAP): in production they must be public hosts, so the
 * connection test cannot be used to probe this server's own network (Redis, MongoDB, cloud metadata…).
 * Throws an Error whose message is safe to show.
 */
const publicHostOk = new Map<string, number>(); // host -> checked until (bulk sends reuse the answer)
export const assertPublicHost = async (host: string, allowPrivate: boolean) => {
  if (allowPrivate) return;
  const h = String(host ?? '').trim().replace(/^\[|\]$/g, '');
  if (!h) throw new Error('Mail server address is missing');
  if ((publicHostOk.get(h) ?? 0) > Date.now()) return;
  const addrs = net.isIP(h) ? [{ address: h }] : await dns.promises.lookup(h, { all: true }).catch(() => { throw new Error(`Mail server ${h} could not be found`); });
  if (!addrs.length || addrs.some((a) => isPrivateIp(a.address))) throw new Error(`Mail server ${h} is a private or reserved address`);
  if (publicHostOk.size > 5000) publicHostOk.clear();
  publicHostOk.set(h, Date.now() + 5 * 60_000);
};

/** Pass as `dispatcher` to fetch() for any request to a URL a user typed in. */
export const publicOnlyDispatcher = new Agent({ connect: { lookup: publicLookup as never } });

/** fetch() options that pin a request to public addresses (no-op when private targets are explicitly allowed). */
export const publicFetchInit = (allowPrivate = false) => (allowPrivate ? {} : { dispatcher: publicOnlyDispatcher }) as RequestInit;
