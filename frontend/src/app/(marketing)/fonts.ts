import { Geist_Mono, Inter, Plus_Jakarta_Sans } from 'next/font/google';

/** Typefaces of the public website: Plus Jakarta Sans for headlines, Inter for text, Geist Mono for small labels. */
export const display = Plus_Jakarta_Sans({ subsets: ['latin'], weight: ['500', '600', '700', '800'], variable: '--font-site-display', display: 'swap' });
export const sans = Inter({ subsets: ['latin'], variable: '--font-site-sans', display: 'swap' });
export const mono = Geist_Mono({ subsets: ['latin'], variable: '--font-site-mono', display: 'swap' });
