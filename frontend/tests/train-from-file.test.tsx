import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const upload = vi.fn(); const post = vi.fn();
vi.mock('@/lib/api-client', () => ({ api: { post: (...a: unknown[]) => post(...a) }, uploadWithProgress: (...a: unknown[]) => upload(...a), downloadFile: vi.fn(), errorMessage: (e: Error) => e.message }));
import { BulkModal } from '@/app/(dashboard)/trained-answers/_components/bulk-modal';
import { guessColumns, tableToRows } from '@/app/(dashboard)/trained-answers/_lib/from-table';

// jsdom has no <dialog> support.
HTMLDialogElement.prototype.showModal = function () { this.open = true; };
HTMLDialogElement.prototype.close = function () { this.open = false; };
afterEach(() => { cleanup(); vi.clearAllMocks(); });
const read = (rows: string[][]) => tableToRows(rows, guessColumns(rows));

describe('questions and answers from a spreadsheet', () => {
  it('finds the columns by their titles, below a heading, in any order', () => {
    const r = read([['Hotel FAQ', '', '', ''], ['Reply', 'S.No', 'Customer Question', 'Other ways to ask it'], ['Yes, free.', '1', 'Parking?', 'car park\nis parking free'], ['', '2', 'No answer yet', '']]);
    expect(r).toEqual({ items: [{ question: 'Parking?', answer: 'Yes, free.', variations: ['car park', 'is parking free'] }], skipped: 1 });
  });
  it('works without titles, skipping a number column', () => {
    expect(read([['1', 'Do you deliver?', 'Yes, in 2 days.'], ['2', 'Open today?', 'Yes, until 6pm.']]).items).toEqual([{ question: 'Do you deliver?', answer: 'Yes, in 2 days.' }, { question: 'Open today?', answer: 'Yes, until 6pm.' }]);
  });
  it('joins an answer written over several rows, and reads the downloaded file\'s settings', () => {
    expect(read([['Question', 'Answer'], ['Rooms?', 'Single 1,000'], ['', 'Double 2,000'], ['Rooms?', 'Suite 5,000']]).items).toEqual([{ question: 'Rooms?', answer: 'Single 1,000\nDouble 2,000\nSuite 5,000' }]);
    expect(read([['Question', 'Answer', 'Reply type', 'Use on', 'On', 'Must contain words'], ['a?', 'b', 'AI uses it', 'WhatsApp', 'No', 'refund, policy']]).items[0]).toEqual({ question: 'a?', answer: 'b', mode: 'ai', channels: ['whatsapp'], enabled: false, keywords: ['refund', 'policy'] });
  });
});

describe('Upload screen', () => {
  const open = () => { const onClose = vi.fn(); render(<QueryClientProvider client={new QueryClient()}><BulkModal onClose={onClose} /></QueryClientProvider>); return onClose; };
  const choose = (name: string) => fireEvent.change(screen.getByLabelText('File with questions and answers'), { target: { files: [new File(['x'], name)] } });

  it('shows what is in the file, lets me change and remove rows, and saves only then', async () => {
    upload.mockResolvedValue({ type: 'table', truncated: false, sheets: [{ name: 'Cover', rows: [['Welcome']] }, { name: 'FAQ', rows: [['Question', 'Answer'], ['Deliver?', 'Yes'], ['Parking?', 'No'], ['Open?', '9 to 6']] }] });
    post.mockResolvedValue({ added: 2, updated: 0, skipped: 0 });
    const onClose = open();
    choose('faq.xlsx');
    fireEvent.change(await screen.findByLabelText('Answer 1'), { target: { value: 'Yes, in 2 days' } });
    fireEvent.click(screen.getByLabelText('Remove question 2'));
    expect(post).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Add 2'));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(post).toHaveBeenCalledWith('/trained-answers/bulk', { items: [{ question: 'Deliver?', answer: 'Yes, in 2 days' }, { question: 'Open?', answer: '9 to 6' }], mode: 'exact' });
  });
  it('saves a long file in groups and lets me choose another answer column', async () => {
    upload.mockResolvedValue({ type: 'table', truncated: false, sheets: [{ name: 'S', rows: [['Question', 'Answer', 'New'], ...Array.from({ length: 150 }, (_, i) => [`Q${i}?`, `A${i}`, `N${i}`])] }] });
    post.mockResolvedValue({ added: 1, updated: 0, skipped: 0 });
    open(); choose('big.csv');
    fireEvent.change(await screen.findByLabelText('Answer column'), { target: { value: '2' } });
    fireEvent.click(screen.getByText('Add 150'));
    await waitFor(() => expect(post).toHaveBeenCalledTimes(2));
    expect(post.mock.calls.map((c) => (c[1] as { items: { answer: string }[] }).items.length)).toEqual([100, 50]);
    expect((post.mock.calls[0]![1] as { items: { answer: string }[] }).items[0]!.answer).toBe('N0');
  });
  it('explains an old .xls file without uploading it', () => {
    open(); choose('old.xls');
    expect(screen.getByRole('alert').textContent).toMatch(/Save As/);
    expect(upload).not.toHaveBeenCalled();
  });
});
