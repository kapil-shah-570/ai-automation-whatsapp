import type { WaTemplate } from '@/types/api';

export interface TemplateFields { name: string; language: string; category: string; headerText: string; bodyText: string; footerText: string; examples: string }
type Btn = { type: 'QUICK_REPLY' | 'URL'; text: string; url?: string };
type Component = { type: string; text?: string; format?: string; example?: { body_text?: string[][] }; buttons?: Btn[] };

export const EMPTY_TEMPLATE: TemplateFields = { name: '', language: 'en_US', category: 'UTILITY', headerText: '', bodyText: '', footerText: '', examples: '' };

/** Form values from a template's Meta components (text header, body, footer, example values). */
export const fieldsFromTemplate = (t: WaTemplate): TemplateFields => {
  const c = t.components as Component[];
  const part = (type: string) => c.find((x) => x.type === type);
  return {
    name: t.name, language: t.language, category: t.category,
    headerText: part('HEADER')?.format === 'TEXT' ? part('HEADER')?.text ?? '' : '',
    bodyText: part('BODY')?.text ?? '', footerText: part('FOOTER')?.text ?? '',
    examples: (part('BODY')?.example?.body_text?.[0] ?? []).join(' | '),
  };
};

/** Quick-reply and link buttons of a template, kept as they are when it is edited. */
export const buttonsOf = (t: WaTemplate) => ((t.components as Component[]).find((x) => x.type === 'BUTTONS')?.buttons ?? [])
  .filter((b) => b.type === 'QUICK_REPLY' || b.type === 'URL').map((b) => ({ type: b.type, text: b.text, ...(b.url ? { url: b.url } : {}) }));
