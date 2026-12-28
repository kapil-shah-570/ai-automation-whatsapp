import dns from 'node:dns/promises';
import net from 'node:net';
import tls from 'node:tls';
import { isPrivateIp } from '../../../../common/utils/safe-net';
import { mailAllowPrivateHosts } from '../../../../config/env';
import { dnsResolver } from '../../sending/deliverability';
import { certNames } from './mail-errors';
import { hostByDomain, hostByMx } from './mail-hosts';

/** What the connect forms should be filled with. `config` holds only what the preset itself does not set. */
export interface MailSettings { preset: string; config: Record<string, string | number | boolean> }
export interface DetectResult { found: boolean; label?: string; message: string; warning?: boolean; smtp?: MailSettings; inbox?: MailSettings }

const TIMEOUT_MS = 4000;
const MICROSOFT_PERSONAL = /^(outlook|hotmail|live|msn)\.[a-z.]+$/;
interface Probe { ok: boolean; certNames?: string[] }

/**
 * Connects like a mail app does, waits for the server's greeting and hangs up. No login, nothing is sent.
 * Port 587 greets unencrypted; its certificate is checked by "Save & test".
 */
const greet = async (host: string, port: number): Promise<Probe> => {
  const addrs = await dns.lookup(host, { all: true }).catch(() => []);
  // Connect to the address that was checked, so a second DNS answer cannot lead somewhere private.
  if (!addrs.length || (!mailAllowPrivateHosts && addrs.some((a) => isPrivateIp(a.address)))) return { ok: false };
  const address = (addrs.find((a) => a.family === 4) ?? addrs[0]!).address;
  return new Promise((resolve) => {
    const socket = port === 587 ? net.connect(port, address) : tls.connect({ host: address, port, servername: host });
    const timer = setTimeout(() => done({ ok: false }), TIMEOUT_MS);
    const done = (r: Probe) => { clearTimeout(timer); socket.destroy(); resolve(r); };
    socket.once('data', (d: Buffer) => done({ ok: port === 993 ? /^\* (OK|PREAUTH)/.test(d.toString()) : /^220/.test(d.toString()) }));
    socket.on('error', (e: Error & { cert?: { subjectaltname?: string } }) => done({ ok: false, certNames: certNames(e.cert?.subjectaltname) }));
  });
};
/** Replaceable in tests. */
export const mailProbe = { greet };

const PORTS = [465, 587, 993] as const;
const checkHosts = async (hosts: string[]) => Promise.all(hosts.map(async (host) => {
  const [ssl, starttls, imap] = await Promise.all(PORTS.map((p) => mailProbe.greet(host, p)));
  return { host, smtpPort: ssl!.ok ? 465 : starttls!.ok ? 587 : null, imap: imap!.ok, names: [...(ssl!.certNames ?? []), ...(imap!.certNames ?? [])] };
}));

/** Finds the mail server of a domain on its own hosting (cPanel, Plesk, DirectAdmin…). */
const findOwnServer = async (domain: string, mx: string[]) => {
  const first = [...new Set([`mail.${domain}`, ...mx.slice(0, 2).map((m) => m.toLowerCase().replace(/\.$/, '')), domain])];
  let results = await checkHosts(first);
  if (!results.some((r) => r.smtpPort === 465)) {
    // Shared hosting often answers on mail.yourdomain.com with the certificate of the server's own name: use that name.
    const real = [...new Set(results.flatMap((r) => r.names))].filter((n) => !n.includes('*') && !first.includes(n)).slice(0, 4);
    if (real.length) results = [...(await checkHosts(real)), ...results];
  }
  return { smtp: results.find((r) => r.smtpPort === 465) ?? results.find((r) => r.smtpPort), imap: results.find((r) => r.imap) };
};

/** Works out the mail settings from just an email address: known services first, then the domain's own mail server. */
export const detectMailSettings = async (email: string): Promise<DetectResult> => {
  const domain = email.split('@')[1]!.toLowerCase();
  if (MICROSOFT_PERSONAL.test(domain)) return { found: false, warning: true, message: 'Microsoft no longer lets other apps send from personal Outlook or Hotmail addresses with a password. Use another address, for example one on your own domain.' };
  const mx = hostByDomain(domain) ? [] : (await dnsResolver.mx(domain).catch(() => [] as string[])).filter(Boolean); // an empty name means "no mail here"
  const known = hostByDomain(domain) ?? hostByMx(mx);
  if (known) {
    return {
      found: true, label: known.label, smtp: { preset: known.key, config: {} }, ...(known.imap ? { inbox: { preset: known.key, config: {} } } : {}),
      ...(known.key === 'outlook'
        ? { warning: true, message: 'This address is on Microsoft 365. Use the "Microsoft 365" connection to send: password sign-in is being switched off by Microsoft.' }
        : { message: `Found: ${known.label}. The server settings are filled in.` }),
    };
  }
  const { smtp, imap } = await findOwnServer(domain, mx);
  if (!smtp) return { found: false, message: `The mail server of ${domain} was not found automatically. Choose your provider below, or ask your email host for the SMTP server.` };
  const onSsl = smtp.smtpPort === 465;
  return {
    found: true, label: 'Your own mail server', message: `Found your mail server: ${smtp.host} (port ${smtp.smtpPort}).`,
    smtp: onSsl ? { preset: 'cpanel', config: { host: smtp.host } } : { preset: 'other', config: { host: smtp.host, port: 587, secure: false } },
    ...(imap ? { inbox: onSsl ? { preset: 'cpanel', config: { imapHost: imap.host, smtpHost: smtp.host } } : { preset: 'other', config: { imapHost: imap.host, imapPort: 993, smtpHost: smtp.host, smtpPort: 587 } } } : {}),
  };
};
