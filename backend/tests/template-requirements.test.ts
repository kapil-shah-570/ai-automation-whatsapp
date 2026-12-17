import { describe, expect, it } from 'vitest';
import { templateRequirements } from '../src/modules/whatsapp/template-requirements';

describe('templateRequirements', () => {
  it('plain text templates need nothing extra', () => {
    expect(templateRequirements([{ type: 'HEADER', format: 'TEXT', text: 'Hello' }, { type: 'BODY', text: 'Hi' }])).toEqual({ headerMedia: undefined, unsupported: null });
  });
  it('image header needs an image link', () => {
    expect(templateRequirements([{ type: 'HEADER', format: 'IMAGE' }, { type: 'BODY', text: 'x' }]).headerMedia).toBe('image');
  });
  it('flags carousels and variable button links as unsupported', () => {
    expect(templateRequirements([{ type: 'BODY', text: 'x' }, { type: 'CAROUSEL', cards: [] }]).unsupported).toMatch(/Carousel/);
    expect(templateRequirements([{ type: 'BUTTONS', buttons: [{ type: 'URL', url: 'https://x.com/{{1}}' }] }]).unsupported).toMatch(/button link/);
  });
});
