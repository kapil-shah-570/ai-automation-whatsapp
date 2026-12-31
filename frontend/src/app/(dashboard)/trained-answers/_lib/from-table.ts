import type { AnswerChannel, AnswerMode } from './types';

/** One question and answer waiting to be checked before it is saved. */
export interface DraftRow {
  question: string; answer: string; variations?: string[]; category?: string; mode?: AnswerMode; channels?: AnswerChannel[]; keywords?: string[]; enabled?: boolean;
}
export interface SourceTable { name: string; rows: string[][] }
/** Column numbers (-1 = not in the file). */
export interface TableColumns { question: number; answer: number; variations: number; category: number; mode: number; channels: number; keywords: number; enabled: number }
export interface TableGuess { columns: TableColumns; /** Rows above the first question: titles. */ skip: number }

const NAMES: Record<keyof TableColumns, RegExp> = {
  question: /^(customer )?(questions?|ques|q|faqs?|asks?|customer asks|customer message|message|prompt|query|queries|प्रश्न|सवाल)$/,
  answer: /^(answers?|ans|a|repl(y|ies)|responses?|auto reply|our (answer|reply)|whatsapp reply|उत्तर|जवाब)$/,
  variations: /^(variations?|other ways( to ask( it)?)?|similar( questions?)?|also asked( as)?|synonyms?|alternatives?|other questions?)$/,
  category: /^(category|topic|group|section|type|subject)$/,
  mode: /^(reply type|mode|how to reply)$/,
  channels: /^(use on|channels?)$/,
  keywords: /^(must contain( words)?|keywords?|required words)$/,
  enabled: /^(on|enabled|active|switched on)$/,
};
const KEYS = Object.keys(NAMES) as (keyof TableColumns)[];
const norm = (s: string) => s.toLowerCase().replace(/[_\-.:*?()/]+/g, ' ').replace(/\s+/g, ' ').trim();
const none = (): TableColumns => ({ question: -1, answer: -1, variations: -1, category: -1, mode: -1, channels: -1, keywords: -1, enabled: -1 });
const isNumber = (s: string) => /^[\d\s.,#)-]+$/.test(s);

/** Finds the question and answer columns by their titles, or by what is in them when the titles say nothing. */
export const guessColumns = (rows: string[][]): TableGuess => {
  for (let i = 0; i < Math.min(rows.length, 10); i++) {
    const columns = none();
    rows[i]!.forEach((cell, c) => { const k = KEYS.find((x) => columns[x] < 0 && NAMES[x].test(norm(cell))); if (k) columns[k] = c; });
    if (columns.question >= 0 && columns.answer >= 0) return { columns, skip: i + 1 };
  }
  // No known titles: skip number columns; the question column has the most "?", the answer is the longest text next to it.
  const sample = rows.slice(0, 200);
  const stats = (rows[0] ?? []).map((_, c) => {
    const cells = sample.map((r) => r[c] ?? '').filter(Boolean);
    return { c, text: cells.filter((x) => !isNumber(x)).length, marks: cells.filter((x) => /[?？؟]\s*$/.test(x)).length, length: cells.reduce((n, x) => n + x.length, 0) / (cells.length || 1) };
  }).filter((s) => s.text >= sample.length / 3);
  const question = [...stats].sort((a, b) => b.marks - a.marks || a.c - b.c)[0]?.c ?? 0;
  const rest = stats.filter((s) => s.c !== question);
  const answer = (rest.filter((s) => s.c > question).sort((a, b) => b.length - a.length)[0] ?? rest[0])?.c ?? -1;
  return { columns: { ...none(), question, answer }, skip: 0 };
};

const list = (s: string, by: RegExp) => s.split(by).map((x) => x.trim()).filter(Boolean);
const at = (r: string[], c: number) => (c < 0 ? '' : (r[c] ?? '').trim());

/** Rows of the sheet as questions and answers. `skipped`: rows with text but no complete question and answer. */
export const tableToRows = (rows: string[][], { columns: c, skip }: TableGuess): { items: DraftRow[]; skipped: number } => {
  const items: DraftRow[] = [];
  let skipped = 0;
  for (const r of rows.slice(skip)) {
    const question = at(r, c.question); const answer = at(r, c.answer);
    const last = items.at(-1);
    // An answer written over several rows: the question cell is empty, or merged (the same question again).
    if (answer && last && (!question || question === last.question)) { if (!last.answer.split('\n').includes(answer)) last.answer += `\n${answer}`; continue; }
    if (!question || !answer) { skipped++; continue; }
    const variations = list(at(r, c.variations), /[\n;|]+/).map((v) => v.slice(0, 300)).slice(0, 30);
    const keywords = list(at(r, c.keywords), /[,;\n]+/).map((k) => k.slice(0, 40)).slice(0, 6);
    const mode = at(r, c.mode); const use = at(r, c.channels); const on = at(r, c.enabled);
    const channels = ([/whats/i.test(use) && 'whatsapp', /mail/i.test(use) && 'email'] as const).filter((x) => !!x) as AnswerChannel[];
    // Empty cells are left out, so uploading a file again never erases what is already saved.
    items.push({
      question, answer,
      ...(variations.length ? { variations } : {}), ...(keywords.length ? { keywords } : {}), ...(channels.length ? { channels } : {}),
      ...(at(r, c.category) ? { category: at(r, c.category).slice(0, 60) } : {}),
      ...(/exact/i.test(mode) ? { mode: 'exact' as const } : /\bai\b/i.test(mode) ? { mode: 'ai' as const } : {}),
      ...(/^(no|off|false|0)$/i.test(on) ? { enabled: false } : /^(yes|on|true|1)$/i.test(on) ? { enabled: true } : {}),
    });
  }
  return { items, skipped };
};

export const MAX_QUESTION = 500;
export const MAX_ANSWER = 4000;
/** Why a row cannot be saved, in plain words. */
export const rowProblem = (r: DraftRow) => !r.question.trim() || !r.answer.trim() ? 'Question or answer is empty'
  : r.question.trim().length < 2 ? 'Question is too short'
  : r.question.length > MAX_QUESTION ? `Question is too long (${MAX_QUESTION} letters at most)`
  : r.answer.length > MAX_ANSWER ? `Answer is too long (${MAX_ANSWER} letters at most)` : undefined;
