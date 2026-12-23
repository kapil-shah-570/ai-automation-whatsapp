import { describe, expect, it } from 'vitest';
import { buildRaw } from '../src/modules/email/providers/shared/email-provider';
import { outgoingHeaders } from '../src/modules/email/sending/email.service';

const headerBlock = async (headers: Record<string, string>) => (await buildRaw({ from: '"Shop" <hello@shop.dev>', to: 'a@gmail.com', subject: 'Order update', html: '<p>Hi</p>', text: 'Hi', headers })).toString().split(/\r?\n\r?\n/)[0]!;
const header = (block: string, name: string) => block.match(new RegExp(`^${name}:\\s*(.*)$`, 'im'))?.[1];

describe('outgoing email headers', () => {
  it('one-to-one email: no newsletter headers, a unique ref id, no threading', () => {
    const h = outgoingHeaders({ messageId: 'm1', unsubscribeUrl: 'https://x/u', bulk: false });
    expect(h['List-Unsubscribe']).toBeUndefined();
    expect(h['List-Unsubscribe-Post']).toBeUndefined();
    expect(h['X-Entity-Ref-ID']).toBe('m1');
    expect(h['In-Reply-To']).toBeUndefined();
    expect(h.References).toBeUndefined();
  });

  it('bulk/marketing email keeps one-click unsubscribe', () => {
    const h = outgoingHeaders({ messageId: 'm2', unsubscribeUrl: 'https://x/u', bulk: true });
    expect(h['List-Unsubscribe']).toBe('<https://x/u>');
    expect(h['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
  });

  it('reply stays in its thread: In-Reply-To/References, no ref id, never unsubscribe headers', () => {
    const h = outgoingHeaders({ messageId: 'm3', unsubscribeUrl: 'https://x/u', bulk: true, threadHeaders: { 'In-Reply-To': '<a@b>', References: '<z@b> <a@b>' } });
    expect(h['In-Reply-To']).toBe('<a@b>');
    expect(h.References).toBe('<z@b> <a@b>');
    expect(h['X-Entity-Ref-ID']).toBeUndefined();
    expect(h['List-Unsubscribe']).toBeUndefined();
  });

  it('every built email gets the current Date (UTC offset) and its own Message-ID on the sender domain', async () => {
    const before = Date.now();
    const a = await headerBlock(outgoingHeaders({ messageId: 'a', unsubscribeUrl: 'u', bulk: false }));
    const b = await headerBlock(outgoingHeaders({ messageId: 'b', unsubscribeUrl: 'u', bulk: false }));
    const date = header(a, 'Date')!;
    expect(date).toMatch(/\+0000$/);
    expect(Math.abs(Date.parse(date) - before)).toBeLessThan(5000);
    const idA = header(a, 'Message-ID')!, idB = header(b, 'Message-ID')!;
    expect(idA).toMatch(/^<[^@\s]+@shop\.dev>$/);
    expect(idA).not.toBe(idB);
    expect(header(a, 'X-Entity-Ref-ID')).toBe('a');
  });
});
