import { z } from 'zod';

/** A colour like #1a5fd0, or empty for the normal one. */
export const hexColor = z.union([z.literal(''), z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Use a colour like #1a5fd0')]);

/** An email written in the editor: the formatted text plus its design. The HTML is made on the server. */
export const emailSourceFields = {
  source: z.string().max(100_000).optional(),
  design: z.enum(['letter', 'branded']).optional(),
  banner: z.object({ title: z.string().max(200).optional(), subtitle: z.string().max(300).optional(), imageUrl: z.string().max(500).regex(/^(https:\/\/\S+)?$/, 'Banner image must be an https:// link').optional() }).optional(),
  /** Own colours of a branded design. Empty = the brand colour from Settings. */
  colors: z.object({ main: hexColor.optional(), text: hexColor.optional(), background: hexColor.optional() }).optional(),
  preheader: z.string().max(200).optional(),
};
