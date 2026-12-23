/** Special values of the "where to go next" selects. */
export const NEXT = '__next';
export const END = '__end';
export const STOP = '__stop';
/** undefined ↔ "continue to the next step in the list", null ↔ "end", id ↔ jump. */
export const toSel = (v: string | null | undefined, undefinedValue = NEXT) => (v === undefined ? undefinedValue : v === null ? END : v);
export const fromSel = (s: string, undefinedValue = NEXT): string | null | undefined => (s === undefinedValue ? undefined : s === END ? null : s);
