import { describe, expect, it } from 'vitest';
import { buttonsIn, emailPreheader, hasLink, linkHosts, restrictLinks, toArticleHtml, toEmailHtml, toPlainText, toWhatsApp, whatsAppCtaMessage } from '../src/common/utils/rich-text';

const reply = `Hi Sita,

A deluxe room is **Rs 3500 per night**, breakfast included.

- Free parking
- Airport pickup on request
- Late checkout until 2 pm

You can [book your room here](https://www.hotel.test/book) or see https://hotel.test/rooms.

Best regards,
Hotel team`;

describe('rich text', () => {
  it('turns a list typed right under a line of text into a real list', () => {
    const html = toEmailHtml('What we do\n- Support\n- Bookings\n  for hotels\nWhy us\n1. Fast\n2. Cheap\n> Note\nThanks');
    expect(html).toContain('<p style="margin:0 0 16px">What we do</p>');
    expect(html).toContain('<li style="margin:0 0 6px">Support</li><li style="margin:0 0 6px">Bookings for hotels</li></ul>');
    expect(html).toMatch(/<ol[^>]*><li[^>]*>Fast<\/li><li[^>]*>Cheap<\/li><\/ol>/);
    expect(html).toContain('>Note</blockquote>');
    expect(html).not.toContain('- Support');
  });

  it('makes a professional HTML email with bold, lists and links', () => {
    const html = toEmailHtml(reply);
    expect(html).toContain('font-family:Arial');
    expect(html).toContain('<strong>Rs 3500 per night</strong>');
    expect(html).toMatch(/<ul[^>]*><li[^>]*>Free parking<\/li>/);
    expect(html).toContain('<a href="https://www.hotel.test/book" style="color:#1a5fd0;text-decoration:underline">book your room here</a>');
    expect(html).toContain('>hotel.test/rooms</a>');
    expect(html).toContain('Best regards,<br>Hotel team');
  });

  it('never turns customer or AI text into HTML', () => {
    const html = toEmailHtml('<script>alert(1)</script> **<img src=x onerror=alert(1)>** [x](https://a.test/"onmouseover="y)');
    expect(html).not.toContain('<script');
    expect(html).not.toContain('<img');
    expect(html).not.toMatch(/href="[^"]*"onmouseover/);
  });

  it('writes the plain-text email part without markup', () => {
    const t = toPlainText(reply);
    expect(t).toContain('A deluxe room is Rs 3500 per night');
    expect(t).toContain('book your room here (https://www.hotel.test/book)');
    expect(t).not.toContain('**');
  });

  it('uses WhatsApp formatting', () => {
    const w = toWhatsApp(reply);
    expect(w).toContain('*Rs 3500 per night*');
    expect(w).toContain('• Free parking');
    expect(w).toContain('book your room here: https://www.hotel.test/book');
    expect(hasLink(w)).toBe(true);
    expect(hasLink('no links here')).toBe(false);
  });

  it('keeps links to the business website and removes invented ones', () => {
    const allowed = linkHosts(['hotel.test', 'Menu: https://menu.cafe.test/today']);
    const r = restrictLinks('Book at [our site](https://www.hotel.test/book) or [here](https://fake-deals.test/x). Menu https://menu.cafe.test/today and https://evil.test/login now.', allowed);
    expect(r.text).toContain('[our site](https://www.hotel.test/book)');
    expect(r.text).toContain('https://menu.cafe.test/today');
    expect(r.text).toContain('or here.');
    expect(r.text).not.toContain('fake-deals');
    expect(r.text).not.toContain('evil.test');
    expect(r.removed).toEqual(['https://fake-deals.test/x', 'https://evil.test/login']);
  });
});

describe('headings, buttons, images and designed emails', () => {
  const rich = `# Spring sale

Hi {{customer.fullName|there}},

## Why you'll love it
- **20% off** all rooms

![Lake view room](https://hotel.test/room.jpg)

---

[button: Book now](https://hotel.test/book)`;

  it('renders headings, dividers, images and table-based buttons', () => {
    const html = toEmailHtml(rich);
    expect(html).toMatch(/<h1 style="[^"]+">Spring sale<\/h1>/);
    expect(html).toMatch(/<h2 style="[^"]+">Why you&#39;ll love it<\/h2>/);
    expect(html).toContain('<hr style=');
    expect(html).toContain('<img src="https://hotel.test/room.jpg" alt="Lake view room"');
    // Long links break onto the next line instead of pushing the email off a phone's screen.
    expect(html).toContain('word-break:break-word');
    expect(html).toMatch(/<table role="presentation"[^>]*><tr><td style="border-radius:6px;background:#1a5fd0"><a href="https:\/\/hotel.test\/book"[^>]*>Book now<\/a>/);
    expect(html).toContain('{{customer.fullName|there}}');
  });

  it('wraps a marketing email in a branded design with banner, logo, footer and unsubscribe link', () => {
    const html = toEmailHtml(rich, { color: '#e4572e', brandName: 'Lake Hotel', logoUrl: 'https://hotel.test/logo.png', website: 'hotel.test', banner: { title: 'Spring sale', subtitle: '20% off this week' }, unsubscribe: true });
    expect(html).toContain('background:#e4572e');
    expect(html).toContain('<img src="https://hotel.test/logo.png" alt="Lake Hotel"');
    expect(html).toContain('20% off this week');
    expect(html).toContain('<a href="https://hotel.test" style="color:#666666">hotel.test</a>');
    expect(html).toContain('<a href="{{unsubscribeUrl}}"');
    // An unsafe colour or a non-https logo is ignored.
    const bad = toEmailHtml('Hi', { color: 'red;background:url(x)', logoUrl: 'javascript:alert(1)', brandName: 'X' });
    expect(bad).not.toContain('javascript:');
    expect(bad).not.toContain('red;background');
  });

  it('turns one call-to-action into a real WhatsApp button, and formats the rest', () => {
    const m = whatsAppCtaMessage('Our rooms are **Rs 3500** a night.\n\n[button: Book now](https://hotel.test/book)');
    expect(m).toEqual({ type: 'interactive', interactive: { type: 'cta_url', body: { text: 'Our rooms are *Rs 3500* a night.' }, action: { name: 'cta_url', parameters: { display_text: 'Book now', url: 'https://hotel.test/book' } } } });
    expect(whatsAppCtaMessage('No button here')).toBeNull();
    expect(toWhatsApp(rich)).toContain('👉 *Book now*: https://hotel.test/book');
    expect(toWhatsApp(rich)).toContain('━━━━━━━━━━');
    expect(toWhatsApp(rich)).not.toContain('room.jpg');
    expect(buttonsIn(rich)).toEqual([{ label: 'Book now', url: 'https://hotel.test/book' }]);
  });

  it('removes invented images and buttons, or swaps them for a placeholder in drafts', () => {
    const t = '![x](https://fake.test/a.jpg)\n\n[button: Buy](https://fake.test/buy)';
    expect(restrictLinks(t, new Set(['hotel.test'])).text).toBe('Buy');
    expect(restrictLinks(t, new Set(['hotel.test']), 'https://example.com/add-your-link').text).toBe('![x](https://example.com/add-your-link)\n\n[button: Buy](https://example.com/add-your-link)');
  });

  it('makes blog HTML and a hidden inbox preview line', () => {
    expect(toArticleHtml('# Title\n\nText')).toMatch(/^<article[^>]*>\n<h1/);
    expect(emailPreheader('Hi <there>')).toContain('display:none');
    expect(emailPreheader('Hi <there>')).toContain('Hi &lt;there&gt;');
  });
});
