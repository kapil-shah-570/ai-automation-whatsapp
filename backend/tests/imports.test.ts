import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import ExcelJS from 'exceljs';
import { app, registerOrg, auth } from './helpers';
import { registerAllJobs } from '../src/jobs';
import { startWorkers, stopWorkers } from '../src/queue/workers';
import { CustomerModel } from '../src/modules/customers/customer.model';

const waitFor = async (fn: () => Promise<boolean>, ms = 20000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await fn()) return; await new Promise((r) => setTimeout(r, 200)); }
  throw new Error('timeout');
};

beforeAll(async () => { await registerAllJobs(); startWorkers(['imports']); });
afterAll(async () => { await stopWorkers(); });

describe('customer import', () => {
  it('imports a CSV with mapping, validation, dedupe and error report', async () => {
    const { token } = await registerOrg();
    await request(app).post('/api/v1/customers').set(auth(token)).send({ fullName: 'Existing', email: 'exists@t.dev' });
    const csv = [
      'Name,Mobile,E-mail,City,Plan',
      'Sita Rai,9801234567,sita@t.dev,Kathmandu,gold',
      'Hari,+12025550123,hari@t.dev,NYC,silver',
      'Dup In File,9801234567,,Pokhara,',
      'No Contact,,,Lalitpur,',
      'Existing Person,,exists@t.dev,,',
      'Bad Email,,not-an-email,,',
    ].join('\n');
    const up = await request(app).post('/api/v1/imports/upload').set(auth(token)).attach('file', Buffer.from(csv), 'contacts.csv');
    expect(up.status).toBe(201);
    expect(up.body.data.totalRows).toBe(6);
    expect(up.body.data.suggestedMapping).toMatchObject({ Name: 'fullName', Mobile: 'phone', 'E-mail': 'email', City: 'address.city', Plan: 'ignore' });
    const id = up.body.data._id;

    const noConsent = await request(app).post(`/api/v1/imports/${id}/start`).set(auth(token)).send({ mapping: up.body.data.suggestedMapping, options: { consentWhatsapp: 'opted_in' } });
    expect(noConsent.status).toBe(400);

    const start = await request(app).post(`/api/v1/imports/${id}/start`).set(auth(token)).send({
      mapping: { ...up.body.data.suggestedMapping, Plan: 'custom:plan' },
      options: { defaultCountry: 'NP', tags: ['batch1'], duplicateStrategy: 'skip' },
    });
    expect(start.status).toBe(200);
    let detail: any; // eslint-disable-line @typescript-eslint/no-explicit-any
    await waitFor(async () => { detail = (await request(app).get(`/api/v1/imports/${id}`).set(auth(token))).body.data; return detail.status === 'completed'; });
    expect(detail.createdCount).toBe(2);
    expect(detail.skippedCount).toBe(2); // in-file dup + existing
    expect(detail.errorCount).toBe(2); // no contact + bad email (no other contact)
    const sita = await CustomerModel.findOne({ email: 'sita@t.dev' }).lean({ flattenMaps: true });
    expect(sita?.phone).toBe('+9779801234567');
    expect(sita?.tags).toContain('batch1');
    expect((sita?.customFields as Record<string, string>)?.plan).toBe('gold');
    expect(sita?.consent?.whatsapp?.status).toBe('unknown');
    const report = await request(app).get(`/api/v1/imports/${id}/errors.csv`).set(auth(token));
    expect(report.status).toBe(200);
    expect(report.text).toContain('Row needs a valid phone or email');
  });

  it('imports an XLSX file with update strategy', async () => {
    const { token } = await registerOrg();
    await request(app).post('/api/v1/customers').set(auth(token)).send({ fullName: 'Old Name', email: 'x1@t.dev' });
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Sheet1');
    ws.addRow(['Full Name', 'Email', 'Company']);
    ws.addRow(['New Name', 'x1@t.dev', 'Acme']);
    ws.addRow(['Second', 'x2@t.dev', { text: 'Linked Co', hyperlink: 'https://x' }]);
    const buf = Buffer.from(await wb.xlsx.writeBuffer());
    const up = await request(app).post('/api/v1/imports/upload').set(auth(token)).attach('file', buf, 'book.xlsx');
    expect(up.body.error).toBeUndefined();
    expect(up.status).toBe(201);
    expect(up.body.data.filePath).toBeUndefined();
    const id = up.body.data._id;
    await request(app).post(`/api/v1/imports/${id}/start`).set(auth(token)).send({ mapping: up.body.data.suggestedMapping, options: { duplicateStrategy: 'update' } });
    let detail: any; // eslint-disable-line @typescript-eslint/no-explicit-any
    await waitFor(async () => { detail = (await request(app).get(`/api/v1/imports/${id}`).set(auth(token))).body.data; return detail.status === 'completed'; });
    expect(detail.createdCount).toBe(1);
    expect(detail.updatedCount).toBe(1);
    const updated = await CustomerModel.findOne({ email: 'x1@t.dev' }).lean();
    expect(updated?.fullName).toBe('New Name');
    expect((await CustomerModel.findOne({ email: 'x2@t.dev' }).lean())?.companyName).toBe('Linked Co');
  });

  it('lists files by name and shows only the contacts of the chosen file', async () => {
    const { token } = await registerOrg();
    const get = async (path: string) => (await request(app).get(`/api/v1${path}`).set(auth(token)).expect(200)).body.data;
    await request(app).post('/api/v1/customers').set(auth(token)).send({ fullName: 'By Hand', email: 'hand@f.dev' }).expect(201);
    const importFile = async (name: string, csv: string) => {
      const up = await request(app).post('/api/v1/imports/upload').set(auth(token)).attach('file', Buffer.from(csv), name);
      await request(app).post(`/api/v1/imports/${up.body.data._id}/start`).set(auth(token)).send({ mapping: up.body.data.suggestedMapping, options: {} }).expect(200);
      await waitFor(async () => (await get(`/imports/${up.body.data._id}`)).status === 'completed');
      return up.body.data._id as string;
    };
    const a = await importFile('shops.csv', 'Name,E-mail\nAnu,anu@f.dev\nBoth,both@f.dev');
    const b = await importFile('hotels.csv', 'Name,E-mail\nBoth,both@f.dev\nChandra,chandra@f.dev'); // "Both" is skipped as a duplicate
    // Uploaded but never started: not shown.
    await request(app).post('/api/v1/imports/upload').set(auth(token)).attach('file', Buffer.from('Name,E-mail\nX,x@f.dev'), 'unused.csv');

    const files = await get('/customers/files');
    expect(files).toMatchObject({ total: 4, withoutFile: 1 });
    expect(files.files.map((f: { fileName: string; contacts: number }) => [f.fileName, f.contacts])).toEqual([['hotels.csv', 2], ['shops.csv', 2]]);
    const names = async (q: string) => (await get(`/customers?${q}`)).map((c: { fullName: string }) => c.fullName).sort();
    expect(await names(`importId=${a}`)).toEqual(['Anu', 'Both']);
    expect(await names(`importId=${b}`)).toEqual(['Both', 'Chandra']);
    expect(await names('importId=none')).toEqual(['By Hand']);
    const csv = await request(app).get(`/api/v1/customers/export?importId=${b}`).set(auth(token)).expect(200);
    expect(csv.text).toContain('chandra@f.dev');
    expect(csv.text).not.toContain('anu@f.dev');

    // Contacts imported before importIds existed carry only importId.
    await CustomerModel.updateOne({ email: 'anu@f.dev' }, { $unset: { importIds: 1 } });
    expect(await names(`importId=${a}`)).toEqual(['Anu', 'Both']);
    expect((await get('/customers/files')).files[1].contacts).toBe(2);
    // Another business sees none of it.
    const other = await registerOrg();
    expect((await request(app).get('/api/v1/customers/files').set(auth(other.token))).body.data).toEqual({ total: 0, withoutFile: 0, files: [] });
    expect((await request(app).get(`/api/v1/customers?importId=${a}`).set(auth(other.token))).body.data).toEqual([]);
  });

  it('reports a row whose phone and email belong to two customers, and still finishes the file', async () => {
    const { token } = await registerOrg();
    const mk = (b: object) => request(app).post('/api/v1/customers').set(auth(token)).send(b).expect(201);
    await mk({ fullName: 'Phone Owner', phone: '+9779811111111' });
    await mk({ fullName: 'Email Owner', email: 'owner@conflict.dev' });
    await mk({ fullName: 'Fine', email: 'fine@conflict.dev' });
    const csv = 'Name,Mobile,E-mail\nMixed,+9779811111111,owner@conflict.dev\nFine Updated,,fine@conflict.dev\nBrand New,,new@conflict.dev';
    const up = await request(app).post('/api/v1/imports/upload').set(auth(token)).attach('file', Buffer.from(csv), 'conflict.csv');
    const id = up.body.data._id;
    await request(app).post(`/api/v1/imports/${id}/start`).set(auth(token)).send({ mapping: up.body.data.suggestedMapping, options: { duplicateStrategy: 'update' } }).expect(200);
    let detail: any; // eslint-disable-line @typescript-eslint/no-explicit-any
    await waitFor(async () => { detail = (await request(app).get(`/api/v1/imports/${id}`).set(auth(token))).body.data; return ['completed', 'failed'].includes(detail.status); });
    expect(detail).toMatchObject({ status: 'completed', createdCount: 1, updatedCount: 1, skippedCount: 1 });
    expect(detail.errors[0].message).toMatch(/two different customers/);
    expect((await CustomerModel.findOne({ email: 'fine@conflict.dev' }).lean())?.fullName).toBe('Fine Updated');
    expect((await CustomerModel.findOne({ email: 'owner@conflict.dev' }).lean())?.fullName).toBe('Email Owner');
  });

  it('update: a file without names or streets keeps the saved name and street', async () => {
    const { token } = await registerOrg();
    await request(app).post('/api/v1/customers').set(auth(token)).send({ fullName: 'Asha Rai', email: 'asha@keep.dev', address: { line1: 'Main St 1' } }).expect(201);
    const up = await request(app).post('/api/v1/imports/upload').set(auth(token)).attach('file', Buffer.from('E-mail,City\nasha@keep.dev,Pokhara'), 'nonames.csv');
    const id = up.body.data._id;
    await request(app).post(`/api/v1/imports/${id}/start`).set(auth(token)).send({ mapping: up.body.data.suggestedMapping, options: { duplicateStrategy: 'update' } }).expect(200);
    await waitFor(async () => (await request(app).get(`/api/v1/imports/${id}`).set(auth(token))).body.data.status === 'completed');
    expect(await CustomerModel.findOne({ email: 'asha@keep.dev' }).lean()).toMatchObject({ fullName: 'Asha Rai', address: { line1: 'Main St 1', city: 'Pokhara' } });
  });

  it('rejects non-spreadsheet content', async () => {
    const { token } = await registerOrg();
    const r = await request(app).post('/api/v1/imports/upload').set(auth(token)).attach('file', Buffer.from([0, 1, 2, 3, 0, 0]), 'evil.csv');
    expect(r.status).toBe(400);
    const r2 = await request(app).post('/api/v1/imports/upload').set(auth(token)).attach('file', Buffer.from('x'), 'evil.exe');
    expect(r2.status).toBe(400);
  });
});
