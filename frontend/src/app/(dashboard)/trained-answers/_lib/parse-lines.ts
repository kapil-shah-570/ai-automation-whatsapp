/** "question | answer" per line, or two columns pasted from Excel / Google Sheets (tab separated). */
export const parseLines = (text: string) => text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => {
  const sep = l.includes('\t') ? '\t' : '|';
  const [q, ...rest] = l.split(sep);
  return { question: (q ?? '').trim(), answer: rest.join(sep === '|' ? '|' : ' ').trim() };
}).filter((r) => r.question && r.answer && !/^questions?$/i.test(r.question));
