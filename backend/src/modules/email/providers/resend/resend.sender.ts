import { httpJson } from '../../../../common/utils/http';
import { statusError, type Sender } from '../shared/email-provider';

export const resendSend: Sender = async (c, _cfg, m) => {
  const r = await httpJson('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: `Bearer ${c.apiKey}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ from: m.from, to: [m.to], subject: m.subject, html: m.html, text: m.text, reply_to: m.replyTo || undefined, headers: m.headers }) });
  if (!r.ok) throw statusError('Resend', r.status, r.data?.message ?? `HTTP ${r.status}`, r.headers, r.data?.name);
  return { providerMessageId: r.data.id };
};
