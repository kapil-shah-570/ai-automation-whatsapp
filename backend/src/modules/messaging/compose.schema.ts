import { z } from 'zod';

/** An email written in the editor: the formatted text plus its design. The HTML is made on the server. */
export const emailSourceFields = {
  source: z.string().max(100_000).optional(),
  design: z.enum(['letter', 'branded']).optional(),
  banner: z.object({ title: z.string().max(200).optional(), subtitle: z.string().max(300).optional(), imageUrl: z.string().max(500).regex(/^(https:\/\/\S+)?$/, 'Banner image must be an https:// link').optional() }).optional(),
  preheader: z.string().max(200).optional(),
};
