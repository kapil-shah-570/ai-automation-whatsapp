import { Router } from 'express';
import { z } from 'zod';
import { authorize } from '../../../middleware/auth';
import { validate } from '../../../middleware/validate';
import { asyncHandler as h } from '../../../common/utils/async-handler';
import { ok } from '../../../common/responses';
import { audit } from '../../audit-logs/audit-logs.service';
import { htmlToText } from '../sending/email.service';
import { footerDraftSchema, footerSchema } from './email-footer.schema';
import { saveLogo } from './footer-logo';
import { getFooter, saveFooter, withFooter } from './email-footer.service';

/** Mounted under /email/footer (already signed in). */
export const emailFooterRouter = Router();

emailFooterRouter.get('/', authorize('campaigns:read'), h(async (req, res) => ok(res, await getFooter(req.auth!.orgId))));

emailFooterRouter.put('/', authorize('email:manage'), validate({ body: footerSchema }), h(async (req, res) => {
  const r = await saveFooter(req.auth!.orgId, req.body);
  await audit(req, 'email_footer.updated', 'organization', req.auth!.orgId, { enabled: r.footer.enabled, style: r.footer.style });
  ok(res, r);
}));

/** Uploads a logo for the footer. It is shown once the footer is saved with it. */
emailFooterRouter.post('/logo', authorize('email:manage'), validate({ body: z.object({ png: z.string().min(1).max(700_000) }) }), h(async (req, res) => ok(res, { logo: await saveLogo(req.auth!.orgId, req.body.png) })));

/** An email as it will arrive, with the saved footer or one still being designed. */
emailFooterRouter.post('/preview', authorize('campaigns:read'), validate({ body: z.object({
  html: z.string().max(500_000), text: z.string().max(200_000).optional(), purpose: z.enum(['marketing', 'service']).default('marketing'), footer: footerDraftSchema.optional(),
}) }), h(async (req, res) => {
  const { html, purpose, footer } = req.body;
  const mail = { html, text: req.body.text ?? htmlToText(html) };
  const r = await withFooter(req.auth!.orgId, mail, { marketing: purpose === 'marketing', unsubscribeUrl: '{{unsubscribeUrl}}' }, footer);
  ok(res, { ...(r ?? mail), hasFooter: !!r });
}));
