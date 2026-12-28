import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ConnectModal } from '@/app/(dashboard)/integrations/_components/connect-modal';
import type { Integration, IntegrationCatalogItem } from '@/types/api';

const def: IntegrationCatalogItem = {
  provider: 'smtp', label: 'Any email account', category: 'email', description: '', steps: [], requirements: [], multiAccount: true, oauth: false,
  fields: [
    { key: 'fromEmail', label: 'Send from', type: 'email', required: true }, { key: 'password', label: 'Password', secret: true, required: true },
    { key: 'host', label: 'SMTP server', advanced: true }, { key: 'port', label: 'Port', type: 'number', advanced: true },
    { key: 'secure', label: 'Use SSL', type: 'toggle', advanced: true }, { key: 'hourlyLimit', label: 'Hourly sending limit', type: 'number', advanced: true },
  ],
  presets: [
    { key: 'gmail', label: 'Gmail', values: { host: 'smtp.gmail.com', port: 465, secure: true } },
    { key: 'cpanel', label: 'cPanel', values: { port: 465, secure: true, hourlyLimit: 200 }, ask: ['host', 'hourlyLimit'] },
    { key: 'other', label: 'Any other email', values: {}, ask: ['host', 'port'] },
  ],
};
let saved: { config: Record<string, unknown> } | null;
let detected: unknown;
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; }; // jsdom has no dialogs
  HTMLDialogElement.prototype.close = function () { this.open = false; };
  saved = null;
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const lookup = url.endsWith('/detect');
    if (!lookup) saved = JSON.parse(String(init?.body));
    return new Response(JSON.stringify({ success: true, data: lookup ? detected : { test: { ok: false, message: 'no' } } }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const open = (props: { existing?: Integration; preset?: string } = {}) => render(<QueryClientProvider client={new QueryClient()}><ConnectModal def={def} onClose={() => undefined} {...props} /></QueryClientProvider>);
const save = async () => { await userEvent.click(screen.getByRole('button', { name: 'Save & test' })); await waitFor(() => expect(saved).not.toBeNull()); return saved!.config; };

describe('connecting an email account', () => {
  it('fills in a cPanel server from the address alone', async () => {
    detected = { found: true, message: 'Found your mail server: mail.shop.test', smtp: { preset: 'cpanel', config: { host: 'mail.shop.test' } } };
    open();
    await userEvent.type(screen.getByLabelText(/Send from/), 'info@shop.test');
    await userEvent.type(screen.getByLabelText(/Password/), 'pw');
    expect(await screen.findByText(/Found your mail server/)).toBeInTheDocument();
    expect(screen.getByLabelText(/SMTP server/)).toHaveValue('mail.shop.test');
    expect(await save()).toEqual({ fromEmail: 'info@shop.test', host: 'mail.shop.test', port: 465, secure: true, hourlyLimit: 200 });
  });

  it('leaves SSL to the port for another server, and drops the cPanel limit when switching', async () => {
    detected = { found: false, message: 'Not found' };
    open({ preset: 'cpanel' });
    await userEvent.click(screen.getByRole('button', { name: 'Any other email' }));
    await userEvent.type(screen.getByLabelText(/Send from/), 'a@b.test');
    await userEvent.type(screen.getByLabelText(/Password/), 'pw');
    await userEvent.type(screen.getByLabelText(/SMTP server/), 'smtp.b.test');
    await userEvent.type(screen.getByLabelText('Port'), '465');
    expect(await save()).toEqual({ fromEmail: 'a@b.test', host: 'smtp.b.test', port: 465 });
  });

  it('opens a saved cPanel account as cPanel and can remove its limit', async () => {
    open({ existing: { id: '1', provider: 'smtp', accountKey: 'info@shop.test', status: 'connected', updatedAt: '', maskedCredentials: { password: '••' }, config: { fromEmail: 'info@shop.test', host: 'mail.shop.test', port: 465, secure: true, hourlyLimit: 300 } } });
    expect(screen.getByRole('button', { name: 'cPanel' })).toHaveAttribute('aria-pressed', 'true');
    const limit = screen.getByLabelText(/Hourly/);
    expect(limit).toHaveValue(300);
    await userEvent.clear(limit);
    expect(await save()).toMatchObject({ host: 'mail.shop.test', hourlyLimit: null });
  });
});
