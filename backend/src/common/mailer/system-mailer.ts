import nodemailer, { type Transporter } from 'nodemailer';
import { env, isProd } from '../../config/env';
import { logger } from '../logger';

let transporter: Transporter | null = null;
export const systemMailConfigured = () => Boolean(env.SMTP_HOST);

/**
 * Platform-level transactional email (password reset, invites, notifications).
 * Organization marketing email uses the email module providers instead.
 */
export const sendSystemEmail = async (to: string, subject: string, html: string, text?: string): Promise<{ delivered: boolean; messageId?: string }> => {
  if (!systemMailConfigured()) {
    if (!isProd) logger.warn({ to, subject, text: text ?? html }, 'SMTP not configured: system email NOT sent (content logged for development)');
    else logger.error({ to, subject }, 'SMTP not configured: system email NOT sent');
    return { delivered: false };
  }
  transporter ??= nodemailer.createTransport({
    host: env.SMTP_HOST, port: env.SMTP_PORT, secure: env.SMTP_SECURE,
    auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
  });
  const info = await transporter.sendMail({ from: env.SYSTEM_EMAIL_FROM, to, subject, html, text });
  return { delivered: true, messageId: info.messageId };
};
