'use client';
import { useMemo, useState } from 'react';
import { Download, Sparkles, UploadCloud } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { Button, Field, Input, Modal, Select, Spinner, Tabs, Textarea } from '@/components/ui';
import { api, downloadFile, errorMessage, uploadWithProgress } from '@/lib/api-client';
import { toast } from '@/stores/toast-store';
import { MODE_LABEL, type AnswerMode } from '../_lib/types';
import { guessColumns, rowProblem, tableToRows, type DraftRow, type SourceTable, type TableGuess } from '../_lib/from-table';
import { parseLines } from '../_lib/parse-lines';
import { ReviewRows } from './review-rows';

type ReadResult =
  | { type: 'table'; sheets: SourceTable[]; truncated: boolean }
  | { type: 'answers'; items: DraftRow[]; by: 'text' | 'ai'; truncated: boolean };
type Way = 'file' | 'web' | 'paste';
/** Saved in small groups, so a long list never makes one request too big. */
const GROUP = 100;
const FILES = '.xlsx,.csv,.pdf,.docx,.txt,.md,.html,.htm';

/** Many questions at once: from an Excel, CSV, PDF or Word file, a web page, or pasted text. Checked by the person before anything is saved. */
export function BulkModal({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const [way, setWay] = useState<Way>('file');
  const [text, setText] = useState('');
  const [url, setUrl] = useState('');
  const [mode, setMode] = useState<AnswerMode>('exact');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string>();
  const [drag, setDrag] = useState(false);
  const [table, setTable] = useState<{ sheets: SourceTable[]; sheet: number; guess: TableGuess } | null>(null);
  const [rows, setRows] = useState<DraftRow[] | null>(null);
  const [from, setFrom] = useState('');
  const [notes, setNotes] = useState<string[]>([]);
  const pasted = useMemo(() => parseLines(text), [text]);

  const openSheet = (sheets: SourceTable[], sheet: number, guess: TableGuess, more: string[] = []) => {
    const r = tableToRows(sheets[sheet]!.rows, guess);
    setTable({ sheets, sheet, guess }); setRows(r.items);
    setNotes([...more, ...(r.skipped ? [`${r.skipped} row${r.skipped === 1 ? ' has' : 's have'} no question or no answer and ${r.skipped === 1 ? 'is' : 'are'} left out.`] : [])]);
  };
  const show = (r: ReadResult, name: string) => {
    setFrom(name);
    const cut = r.truncated ? ['This is a long one: only the first part was read. Split the rest into another file.'] : [];
    if (r.type === 'answers') {
      setTable(null); setRows(r.items);
      setNotes([...(r.by === 'ai' ? ['The AI wrote these from your text. Check the facts before you add them.'] : []), ...cut]);
      return;
    }
    // Start on the sheet with the most questions (some files have a cover page first).
    const guesses = r.sheets.map((s) => guessColumns(s.rows));
    const counts = r.sheets.map((s, i) => tableToRows(s.rows, guesses[i]!).items.length);
    const best = counts.indexOf(Math.max(...counts));
    openSheet(r.sheets, best, guesses[best]!, cut);
  };
  const read = async (label: string, name: string, run: () => Promise<ReadResult>) => {
    setBusy(label); setError(undefined);
    try { show(await run(), name); } catch (e) { setError(errorMessage(e)); } finally { setBusy(null); }
  };
  const readFile = (file?: File) => {
    if (!file || busy) return;
    if (/\.xls$/i.test(file.name)) return setError('This is an old Excel file (.xls). Open it in Excel, choose Save As, pick .xlsx, and upload that one.');
    if (!FILES.split(',').some((x) => file.name.toLowerCase().endsWith(x))) return setError('Use an Excel (.xlsx), CSV, PDF, Word (.docx) or text file.');
    const form = new FormData();
    form.append('file', file);
    void read(/\.(xlsx|csv)$/i.test(file.name) ? 'Reading your file…' : 'Reading your document and finding the questions… this can take a minute.', file.name, () => uploadWithProgress<ReadResult>('/trained-answers/read/file', form));
  };

  const list = rows ?? (way === 'paste' ? pasted : []);
  const good = list.filter((r) => !rowProblem(r));
  const save = async () => {
    setError(undefined);
    const sum = { added: 0, updated: 0, skipped: 0 };
    let done = 0;
    try {
      for (; done < good.length; done += GROUP) {
        setBusy(`Adding ${Math.min(done + GROUP, good.length)} of ${good.length}…`);
        const r = await api.post<typeof sum>('/trained-answers/bulk', { items: good.slice(done, done + GROUP), mode });
        sum.added += r.added; sum.updated += r.updated; sum.skipped += r.skipped;
      }
      toast.success(`${sum.added} added, ${sum.updated} updated${sum.skipped ? `, ${sum.skipped} skipped` : ''}`);
      onClose();
    } catch (e) {
      setError(`${errorMessage(e)}${done ? ` The first ${done} were saved. You can press Add again: nothing is added twice.` : ''}`);
    } finally {
      setBusy(null);
      for (const k of ['trained-answers', 'trained-state', 'trained-suggestions']) void qc.invalidateQueries({ queryKey: [k] });
    }
  };
  const back = () => { setRows(null); setTable(null); setNotes([]); setError(undefined); };
  const get = (template: boolean) => downloadFile(`/trained-answers/export${template ? '?template=true' : ''}`, template ? 'questions-and-answers-example.xlsx' : 'trained-answers.xlsx').catch((e) => toast.error('Download failed', errorMessage(e)));

  const sheet = table?.sheets[table.sheet];
  const columnName = (c: number) => {
    const title = table!.guess.skip ? sheet!.rows[table!.guess.skip - 1]?.[c] : '';
    const example = sheet!.rows.slice(table!.guess.skip).find((r) => r[c])?.[c] ?? '';
    return `${String.fromCharCode(65 + (c % 26))}: ${(title || example || 'empty').slice(0, 40)}`;
  };
  const pick = (p: Partial<TableGuess['columns']>, skip = table!.guess.skip) => openSheet(table!.sheets, table!.sheet, { columns: { ...table!.guess.columns, ...p }, skip });

  return (
    <Modal open onClose={onClose} size="lg" title={rows ? `Check the questions${from ? ` from ${from}` : ''}` : 'Add many questions at once'}
      description={rows ? 'Change or remove anything you want. Nothing is saved until you press Add.' : 'From an Excel file, a document, your website, or pasted text.'}
      footer={<>
        {rows && <Button variant="ghost" disabled={!!busy} onClick={back}>Back</Button>}
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        {(rows || way === 'paste') && <Button disabled={!good.length || !!busy} loading={!!busy && !!list.length} onClick={() => void save()}>Add {good.length || ''}</Button>}
      </>}>
      <div className="space-y-4">
        {!rows && <Tabs value={way} onChange={(k) => { setWay(k as Way); setError(undefined); }} items={[{ key: 'file', label: 'Excel or document' }, { key: 'web', label: 'Web page' }, { key: 'paste', label: 'Paste text' }]} />}

        {!rows && way === 'file' && <>
          <label onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={(e) => { e.preventDefault(); setDrag(false); readFile(e.dataTransfer.files[0]); }}
            className={`flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed px-6 py-10 text-center ${drag ? 'border-brand-500 bg-brand-50/50 dark:bg-brand-900/10' : 'border-default hover:bg-surface-2'}`}>
            <UploadCloud className="h-8 w-8 text-muted" />
            <p className="font-medium">Drop a file here or click to choose</p>
            <p className="text-sm text-muted">Excel or CSV with a question column and an answer column. Or a PDF, Word or text file: the AI finds the questions in it.</p>
            <input type="file" aria-label="File with questions and answers" accept={FILES} className="sr-only" disabled={!!busy} onChange={(e) => { readFile(e.target.files?.[0]); e.target.value = ''; }} />
          </label>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <Button size="sm" variant="outline" onClick={() => void get(true)}><Download className="h-4 w-4" /> Example Excel file</Button>
            <Button size="sm" variant="outline" onClick={() => void get(false)}><Download className="h-4 w-4" /> My answers in Excel</Button>
            <span className="text-xs text-muted">Change your answers in Excel, then upload the file here again.</span>
          </div>
        </>}

        {!rows && way === 'web' && (
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (url.trim()) { const u = /^https?:\/\//i.test(url.trim()) ? url.trim() : `https://${url.trim()}`; void read('Reading the page and finding the questions… this can take a minute.', u, () => api.post<ReadResult>('/trained-answers/read/text', { url: u })); } }}>
            <Field label="Address of the page" hint="For example your FAQ, prices or delivery page. The AI finds the questions it answers."><Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://yourbusiness.com/faq" /></Field>
            <Button type="submit" disabled={!url.trim() || !!busy}><Sparkles className="h-4 w-4" /> Find questions</Button>
          </form>
        )}

        {!rows && way === 'paste' && <>
          <Textarea aria-label="Questions and answers" rows={9} value={text} onChange={(e) => setText(e.target.value)} placeholder={'One per line: question | answer\n\nWhat are your opening hours? | 9am to 6pm, Sunday to Friday.\nDo you deliver? | Yes, within 24 hours.\n\nOr paste two columns copied from Excel, or any text about your business.'} />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-muted">{pasted.length} question{pasted.length === 1 ? '' : 's'} found.</p>
            {!pasted.length && <Button size="sm" variant="outline" disabled={text.trim().length < 20 || !!busy} onClick={() => void read('Finding the questions… this can take a minute.', 'your text', () => api.post<ReadResult>('/trained-answers/read/text', { text }))}><Sparkles className="h-4 w-4" /> Find questions with AI</Button>}
          </div>
        </>}

        {rows && table && sheet && (
          <div className="grid gap-3 rounded-lg bg-surface-2 p-3 sm:grid-cols-3">
            {table.sheets.length > 1 && <Field label="Sheet"><Select aria-label="Sheet" value={table.sheet} onChange={(e) => { const i = Number(e.target.value); openSheet(table.sheets, i, guessColumns(table.sheets[i]!.rows)); }}>{table.sheets.map((s, i) => <option key={i} value={i}>{s.name}</option>)}</Select></Field>}
            {(['question', 'answer'] as const).map((k) => (
              <Field key={k} label={k === 'question' ? 'Question column' : 'Answer column'}>
                <Select aria-label={k === 'question' ? 'Question column' : 'Answer column'} value={table.guess.columns[k]} onChange={(e) => pick({ [k]: Number(e.target.value) })}>
                  <option value={-1}>Choose…</option>{sheet.rows[0]!.map((_, c) => <option key={c} value={c}>{columnName(c)}</option>)}
                </Select>
              </Field>
            ))}
            {table.guess.skip <= 1 && <label className="flex items-center gap-2 text-xs text-muted sm:col-span-3"><input type="checkbox" checked={table.guess.skip === 1} onChange={(e) => pick({}, e.target.checked ? 1 : 0)} /> The first row has titles, not a question</label>}
          </div>
        )}
        {rows && notes.map((n) => <p key={n} className="text-xs text-amber-700 dark:text-amber-400">{n}</p>)}
        {rows && (rows.length ? <ReviewRows rows={rows} onChange={setRows} /> : <p className="text-sm text-muted">{table ? 'No questions with answers were found. Choose the right columns above.' : 'No customer questions were found in this text.'}</p>)}

        {(rows || way === 'paste') && (
          <div className="flex flex-wrap items-end justify-between gap-4">
            <Field label="How to reply" className="w-56">
              <Select aria-label="How to reply" value={mode} onChange={(e) => setMode(e.target.value as AnswerMode)}>{(['exact', 'ai'] as const).map((m) => <option key={m} value={m}>{MODE_LABEL[m]}</option>)}</Select>
            </Field>
            <p className="max-w-xs text-xs text-muted">A question you already have gets the new answer; it is not added twice.</p>
          </div>
        )}
        {busy && <p role="status" className="flex items-center gap-2 text-sm text-muted"><Spinner className="h-4 w-4" /> {busy}</p>}
        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      </div>
    </Modal>
  );
}
