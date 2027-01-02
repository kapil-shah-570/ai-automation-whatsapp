import nodemailer, { type Transporter } from 'nodemailer';
import { env, isProd } from '../../config/env';
import { logger } from '../logger';

let transporter: Transporter | null = null;
export const systemMailConfigured = () => Boolean(env.SMTP_HOST);

/**
 * Marks our own alerts as automatic (RFC 3834). Without it, an alert that lands in a mailbox connected as Support inbox
 * is read as a customer's message: the AI cannot answer it, sends another alert, and so on.
 */
export const SYSTEM_HEADERS = { 'Auto-Submitted': 'auto-generated', 'X-Auto-Response-Suppress': 'All' };

/**
 * Platform-level transactional email (password reset, invites, notifications).
 * Organization marketing email uses the email module providers instead.
 */
export const sendSystemEmail = async (to: string, subject: string, html: string, text?: string): Promise<{ delivered: boolean; messageId?: string; error?: string }> => {
  if (!systemMailConfigured()) {
    if (!isProd) logger.warn({ to, subject, text: text ?? html }, 'SMTP not configured: system email NOT sent (content logged for development)');
    else logger.error({ to, subject }, 'SMTP not configured: system email NOT sent');
    return { delivered: false };
  }
  transporter ??= nodemailer.createTransport({
    host: env.SMTP_HOST, port: env.SMTP_PORT, secure: env.SMTP_SECURE,
    auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
  });
  try {
    const info = await transporter.sendMail({ from: env.SYSTEM_EMAIL_FROM, to, subject, html, text, headers: SYSTEM_HEADERS });
    return { delivered: true, messageId: info.messageId };
  } catch (err) {
    // A wrong SMTP password or a mail server outage must not crash signup, password reset or invitations.
    const error = err instanceof Error ? err.message : String(err);
    const hint = /\b535\b|auth/i.test(error) ? ' (check SMTP_USER / SMTP_PASS in the backend .env)' : '';
    logger.error({ to, subject, err: error }, `System email could not be sent${hint}`);
    if (!isProd) logger.warn({ to, subject, text: text ?? html }, 'System email content (development only)');
    return { delivered: false, error };
  }
};
