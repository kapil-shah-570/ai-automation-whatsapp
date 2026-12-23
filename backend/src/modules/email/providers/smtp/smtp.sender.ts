import { assertPublicHost } from '../../../../common/utils/safe-net';
import { mailAllowPrivateHosts } from '../../../../config/env';
import { EmailProviderError, type Creds, type OutgoingEmail, type Sender } from '../shared/email-provider';
import { classifySmtpError, dropSmtpPool, pooledSmtp, smtpSingle, type SmtpSettings } from './smtp-pool';

/** Login defaults to the sender address; SSL defaults to on for port 465 (the usual setups). */
const smtpSettings = (c: Creds, cfg: Creds): SmtpSettings => {
  const port = Number(cfg.port ?? 587);
  const secure = cfg.secure === undefined || cfg.secure === '' ? port === 465 : cfg.secure === true || cfg.secure === 'true';
  return { host: cfg.host, port, secure, user: c.username || cfg.fromEmail, pass: c.password || undefined };
};
/** Sends over a pooled SMTP connection and turns failures into retry / wait / permanent. */
export const sendViaSmtp = async (label: string, s: SmtpSettings, m: OutgoingEmail) => {
  try { await assertPublicHost(s.host, mailAllowPrivateHosts); } catch (e) { throw new EmailProviderError(`${label}: ${(e as Error).message}`, false); }
  try {
    const info = await pooledSmtp(s).sendMail({ from: m.from, to: m.to, subject: m.subject, html: m.html, text: m.text, replyTo: m.replyTo, headers: m.headers });
    return { providerMessageId: info.messageId };
  } catch (e) {
    const info = classifySmtpError(e);
    // A broken or refused connection should not be reused by the next email.
    // (A plain 5xx about one recipient, e.g. "mailbox does not exist", keeps the connection.)
    const rc = (e as { responseCode?: number }).responseCode ?? 0;
    if (info.authError || info.rateLimited || info.quotaExceeded || rc < 500) dropSmtpPool(s);
    throw new EmailProviderError(`${label}: ${info.message}`, info.retryable, info.authError, { rateLimited: info.rateLimited, quotaExceeded: info.quotaExceeded });
  }
};
export const smtpTransport = (c: Creds, cfg: Creds) => smtpSingle(smtpSettings(c, cfg));
export const smtpSend: Sender = (c, cfg, m) => sendViaSmtp('SMTP', smtpSettings(c, cfg), m);
