import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { rateLimit } from '../../middleware/rate-limit';
import { asyncHandler as h } from '../../common/utils/async-handler';
import { created, ok } from '../../common/responses';
import { pageMeta, paginationSchema, toSkip } from '../../common/utils/pagination';
import { Forbidden, NotFound } from '../../common/errors';
import { logger } from '../../common/logger';
import { CONTACT_STATUSES, CONTACT_TOPICS, ContactMessageModel } from './contact-message.model';

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The public website: "Contact us" form (no login), and the owner's inbox of those messages. */
export const websiteRouter = Router();

const contactBody = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.email().max(200),
  phone: z.string().trim().max(40).optional(),
  company: z.string().trim().max(160).optional(),
  topic: z.enum(CONTACT_TOPICS).default('other'),
  message: z.string().trim().min(10).max(5000),
  /** Hidden field: people never fill it, simple bots do. */
  website: z.string().max(200).optional(),
});

websiteRouter.post('/contact', rateLimit({ windowSec: 600, max: 5, prefix: 'contact', key: (req) => req.ip ?? 'anon' }), validate({ body: contactBody }), h(async (req, res) => {
  const { website, ...data } = req.body as z.infer<typeof contactBody>;
  // Pretend success to bots so they do not retry.
  if (!website) {
    const m = await ContactMessageModel.create({ ...data, ip: req.ip, userAgent: String(req.headers['user-agent'] ?? '').slice(0, 300) });
    logger.info({ id: String(m._id), topic: m.topic }, 'Website contact message received');
  }
  created(res, { received: true });
}));

/** Owner's inbox of website messages: super admins only. */
const ownerOnly = h(async (req, _res, next) => {
  if (req.auth?.role !== 'super_admin') throw Forbidden('Only the platform owner (super admin) can read website messages');
  next();
});

websiteRouter.get('/messages', authenticate, ownerOnly, validate({ query: paginationSchema.extend({ status: z.enum(CONTACT_STATUSES).optional(), topic: z.enum(CONTACT_TOPICS).optional() }) }), h(async (req, res) => {
  const q = req.vquery;
  const filter: Record<string, unknown> = {};
  if (q.status) filter.status = q.status;
  if (q.topic) filter.topic = q.topic;
  if (q.search) { const rx = new RegExp(escapeRegex(q.search), 'i'); filter.$or = [{ name: rx }, { email: rx }, { company: rx }, { message: rx }]; }
  const [items, total, counts] = await Promise.all([
    ContactMessageModel.find(filter).sort({ createdAt: -1 }).skip(toSkip(q)).limit(q.limit).select('-ip -userAgent').lean(),
    ContactMessageModel.countDocuments(filter),
    ContactMessageModel.aggregate<{ _id: string; n: number }>([{ $group: { _id: '$status', n: { $sum: 1 } } }]),
  ]);
  ok(res, items, { ...pageMeta(q, total), counts: Object.fromEntries(counts.map((c) => [c._id, c.n])) });
}));

websiteRouter.patch('/messages/:id', authenticate, ownerOnly, validate({ params: z.object({ id: z.string().regex(/^[a-f0-9]{24}$/) }), body: z.object({ status: z.enum(CONTACT_STATUSES).optional(), note: z.string().max(2000).optional() }) }), h(async (req, res) => {
  const m = await ContactMessageModel.findByIdAndUpdate(req.params.id, { $set: req.body }, { returnDocument: 'after' }).select('-ip -userAgent').lean();
  if (!m) throw NotFound('Message');
  ok(res, m);
}));
