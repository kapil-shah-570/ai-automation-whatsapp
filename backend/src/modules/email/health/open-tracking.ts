import crypto from 'node:crypto';
import { Router } from 'express';
import { env } from '../../../config/env';
import { asyncHandler as h } from '../../../common/utils/async-handler';
import { MessageModel } from '../../conversations/message.model';
import { OrganizationModel } from '../../organizations/organization.model';
import { isPublicUrl } from '../../whatsapp/webhook-setup';
import { processEmailWebhook } from '../tracking/email.webhooks';

/**
 * Shows that a bulk email arrived, also for mailboxes and SMTP that report nothing back: a tiny invisible picture is
 * loaded when the email is opened. Off until an admin turns it on. Not opened does not mean not arrived: many mail
 * programs block pictures.
 */
const sign = (messageId: string) => crypto.createHmac('sha256', env.JWT_REFRESH_SECRET).update(`open:${messageId}`).digest('base64url').slice(0, 24);

/** The picture's address must be reachable by the recipient's mail program. */
export const openTrackingPossible = () => isPublicUrl(env.API_PUBLIC_URL);

export const withOpenPicture = async (orgId: string, messageId: string, html: string) => {
  if (!openTrackingPossible()) return html;
  const org = await OrganizationModel.findById(orgId).select('settings.emailOpenTracking').lean();
  if (!org?.settings?.emailOpenTracking) return html;
  const img = `<img src="${env.API_PUBLIC_URL.replace(/\/+$/, '')}/api/v1/public/email-open/${messageId}.${sign(messageId)}.gif" width="1" height="1" alt="" style="display:block;border:0">`;
  const end = html.search(/<\/body>(?![\s\S]*<\/body>)/i);
  return end >= 0 ? html.slice(0, end) + img + html.slice(end) : html + img;
};

const GIF = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64');
export const openTrackingRouter = Router();
openTrackingRouter.get('/email-open/:file', h(async (req, res) => {
  const [id, sig] = String(req.params.file).split('.');
  if (/^[a-f0-9]{24}$/.test(id ?? '') && sig === sign(id!)) {
    const msg = await MessageModel.findOne({ _id: id, channel: 'email', direction: 'outbound', status: { $in: ['sent', 'delivered'] } }).select('organizationId').lean();
    if (msg) await processEmailWebhook({ organizationId: String(msg.organizationId), provider: 'open', events: [{ messageId: id, kind: 'opened', at: new Date().toISOString() }] });
  }
  res.set({ 'Content-Type': 'image/gif', 'Cache-Control': 'no-store', 'Cross-Origin-Resource-Policy': 'cross-origin' }).send(GIF);
}));
