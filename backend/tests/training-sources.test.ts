import fs from 'node:fs';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { app, auth, registerOrg } from './helpers';
import { registerAllJobs } from '../src/jobs';
import { UPLOAD_ROOT } from '../src/storage/local-storage';
import { parseQaText } from '../src/modules/trained-answers/read-source';

const realFetch = globalThis.fetch;
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
let spy: ReturnType<typeof vi.spyOn>;
beforeAll(async () => {
  spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    if (!url.startsWith('https://api.openai.com/v1')) return realFetch(input, init);
    if (url.endsWith('/models')) return json(200, { data: [{ id: 'gpt-4o-mini' }] });
    if (url.endsWith('/embeddings')) return json(200, { data: (JSON.parse(String(init!.body)).input as string[]).map((_, index) => ({ index, embedding: [1, 0] })), usage: { total_tokens: 1 } });
    return json(200, { model: 'gpt-4o-mini', choices: [{ message: { content: JSON.stringify({ items: [{ question: 'Is parking free?', variations: ['parking?'], answer: 'Yes, parking is free.' }, { question: 'No answer', answer: '' }] }) } }], usage: { prompt_tokens: 5, completion_tokens: 5 } });
  });
  await registerAllJobs();
});
afterAll(() => spy.mockRestore());

const xlsx = async (sheets: Record<string, unknown[][]>) => {
  const wb = new ExcelJS.Workbook();
  for (const [name, rows] of Object.entries(sheets)) wb.addWorksheet(name).addRows(rows);
  return Buffer.from(await wb.xlsx.writeBuffer());
};
const send = (token: string, buf: Buffer, name: string) => request(app).post('/api/v1/trained-answers/read/file').set(auth(token)).attach('file', buf, name);
const download = (token: string, q = '') => request(app).get(`/api/v1/trained-answers/export${q}`).set(auth(token)).buffer(true)
  .parse((res, cb) => { const parts: Buffer[] = []; res.on('data', (d: Buffer) => parts.push(d)); res.on('end', () => cb(null, Buffer.concat(parts))); });

describe('training from files and text', () => {
  it('reads every sheet of an Excel file, saves nothing and keeps no copy of the file', async () => {
    const { token } = await registerOrg();
    const r = await send(token, await xlsx({ Cover: [], FAQ: [['No', 'Question', 'Reply'], [1, 'Do you deliver?', { richText: [{ text: 'Yes, ' }, { text: 'in 2 days.' }] }], [2, 'Price?', { formula: '1+1', result: 2 }]] }), 'faq.xlsx');
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.data).toEqual({ type: 'table', truncated: false, sheets: [{ name: 'FAQ', rows: [['No', 'Question', 'Reply'], ['1', 'Do you deliver?', 'Yes, in 2 days.'], ['2', 'Price?', '2']] }] });
    expect((await request(app).get('/api/v1/trained-answers').set(auth(token))).body.meta.total).toBe(0);
    const dir = path.join(UPLOAD_ROOT, 'training');
    const left = (await fs.promises.readdir(dir)).flatMap((d) => fs.readdirSync(path.join(dir, d)));
    expect(left).toEqual([]);
  });

  it('reads CSV with commas or semicolons, and explains a bad file', async () => {
    const { token } = await registerOrg();
    const semi = await send(token, Buffer.from('\uFEFFQuestion;Answer\nOpen today?;Yes, 9am to 6pm\n'), 'a.csv');
    expect(semi.body.data.sheets[0].rows).toEqual([['Question', 'Answer'], ['Open today?', 'Yes, 9am to 6pm']]);
    const comma = await send(token, Buffer.from('Question,Answer\n"Open, today?","Yes; 9am"\n'), 'b.csv');
    expect(comma.body.data.sheets[0].rows[1]).toEqual(['Open, today?', 'Yes; 9am']);
    for (const [body, name] of [['not a workbook', 'c.xlsx'], ['', 'd.csv'], ['PK\u0003\u0004broken', 'e.xlsx']] as const) {
      const bad = await send(token, Buffer.from(body), name);
      expect(bad.status, name).toBe(400);
    }
    expect((await send(token, Buffer.from('x'), 'old.xls')).status).toBe(400);
  });

  it('text written as Q: and A: needs no AI; other text needs an AI key', async () => {
    expect(parseQaText('Q1: Where are you? A1: In Thamel.\nQ2: Any question: ok? A2: Yes. Ask a question.')).toEqual([
      { question: 'Where are you?', answer: 'In Thamel.', variations: [] }, { question: 'Any question: ok?', answer: 'Yes. Ask a question.', variations: [] }]);
    const { token } = await registerOrg();
    const r = await send(token, Buffer.from('Question: Do you open on Saturday?\nAnswer: No, we are closed.\n\nQuestion: Is parking free?\nAnswer: Yes.\nFor 20 cars.'), 'faq.txt');
    expect(r.body.data).toMatchObject({ type: 'answers', by: 'text', items: [{ question: 'Do you open on Saturday?', answer: 'No, we are closed.' }, { answer: 'Yes.\nFor 20 cars.' }] });
    const plain = { text: 'Guests can park for free in front of the hotel at any time.' };
    const noKey = await request(app).post('/api/v1/trained-answers/read/text').set(auth(token)).send(plain);
    expect(noKey.status).toBeGreaterThanOrEqual(400);
    expect(noKey.status).toBeLessThan(500);
    const key = await request(app).put('/api/v1/integrations/openai').set(auth(token)).send({ credentials: { apiKey: 'sk-test-abcdefghijklmnop' }, config: {} });
    expect(key.status, JSON.stringify(key.body)).toBe(200);
    const ai = await request(app).post('/api/v1/trained-answers/read/text').set(auth(token)).send(plain);
    expect(ai.body.data).toEqual({ type: 'answers', by: 'ai', truncated: false, items: [{ question: 'Is parking free?', variations: ['parking?'], answer: 'Yes, parking is free.' }] });
    expect((await request(app).post('/api/v1/trained-answers/read/text').set(auth(token)).send({ url: 'http://127.0.0.1:4000/health' })).status).toBe(400);
  });

  it('downloads the answers as Excel (only this business\'s) and an example file', async () => {
    const a = await registerOrg(); const b = await registerOrg();
    await request(app).post('/api/v1/trained-answers').set(auth(a.token)).send({ question: 'Do you deliver?', answer: '=1+1', variations: ['delivery?', 'home delivery'], mode: 'ai', source: 'conversation' }).expect(201);
    const back = await send(a.token, (await download(a.token)).body, 'mine.xlsx');
    expect(back.body.data.sheets[0].rows).toEqual([
      ['Question', 'Answer', 'Other ways to ask it', 'Category', 'Reply type', 'Use on', 'Must contain words', 'On'],
      ['Do you deliver?', '=1+1', 'delivery?\nhome delivery', '', 'AI uses it', 'WhatsApp, Email', '', 'Yes']]);
    expect((await send(b.token, (await download(b.token)).body, 'b.xlsx')).body.data.sheets[0].rows).toHaveLength(1);
    expect((await send(b.token, (await download(b.token, '?template=true')).body, 't.xlsx')).body.data.sheets[0].rows).toHaveLength(4);
    expect((await request(app).get('/api/v1/trained-answers').set(auth(a.token))).body.data[0].source).toBe('conversation');
  });
});
