import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import ExcelJS from 'exceljs';
import { app, registerOrg, auth, PASSWORD, uniq } from './helpers';
import { processLeadSearch } from '../src/modules/lead-finder/lead-finder.service';
import { buildOverpassQuery, osmSource, overpassError } from '../src/modules/lead-finder/sources/osm';
import { placeToLead } from '../src/modules/lead-finder/sources/google-places';
import { LeadModel, LeadSearchModel } from '../src/modules/lead-finder/lead.model';
import { detectAmenities, detectHiring, googleAmenities, osmAmenities, sameCompany } from '../src/modules/lead-finder/insights';
import { searchGoogleJobs } from '../src/modules/lead-finder/sources/serpapi';
import { mergeHiring } from '../src/modules/lead-finder/lead-finder.service';
import { extractContacts } from '../src/modules/lead-finder/enrich';
import { CustomerModel } from '../src/modules/customers/customer.model';
import { registerAllJobs } from '../src/jobs';

// A public IP literal: passes the SSRF guard without a DNS lookup; fetch is stubbed anyway.
const SITE = 'http://93.184.215.14';
const calls: string[] = [];
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const html = (body: string) => new Response(body, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } });

const OVERPASS = {
  elements: [
    { type: 'node', id: 1, lat: 27.71, lon: 85.31, tags: { name: 'Everest Momo House', amenity: 'restaurant', phone: '+977 1-4412345', website: SITE, 'addr:street': 'Thamel Marg', 'addr:city': 'Kathmandu', 'addr:country': 'NP' } },
    { type: 'way', id: 2, center: { lat: 27.72, lon: 85.32 }, tags: { name: 'Himalayan Kitchen', amenity: 'restaurant', email: 'hello@himalayan.test' } },
    { type: 'node', id: 3, lat: 27.73, lon: 85.33, tags: { name: 'No Contact Diner', amenity: 'restaurant' } },
    { type: 'node', id: 4, lat: 27.71, lon: 85.31, tags: { name: 'Everest Momo House', amenity: 'restaurant', phone: '+977 1 4412345' } }, // duplicate
    { type: 'node', id: 5, lat: 27.7, lon: 85.3, tags: { amenity: 'bench' } }, // no name: ignored
  ],
};

beforeAll(() => registerAllJobs());
beforeEach(() => {
  calls.length = 0;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: string | URL | Request) => {
    const url = String(input instanceof Request ? input.url : input);
    calls.push(url);
    if (url.includes('nominatim')) return json([{ lat: '27.7172', lon: '85.3240', display_name: 'Kathmandu, Nepal' }]);
    if (url.includes('overpass')) return json(OVERPASS);
    if (url === `${SITE}/robots.txt`) return new Response('User-agent: *\nDisallow: /private', { status: 200 });
    if (url === `${SITE}/`) return html(`<html><a href="/contact-us">Contact</a><a href="https://www.facebook.com/everestmomo">fb</a><p>Call <a href="tel:+977-1-4412345">us</a></p></html>`);
    if (url === `${SITE}/contact-us`) return html(`<p>Write to <a href="mailto:orders@everestmomo.test">orders</a> or info [at] everestmomo [dot] test. logo@2x.png</p><a href="https://instagram.com/everestmomo">ig</a>`);
    if (url.includes('places.googleapis.com')) return json({ places: [{ id: 'gp1', displayName: { text: 'Google Cafe' }, formattedAddress: '1 Road, Pokhara, Nepal', internationalPhoneNumber: '+977 61-555555', websiteUri: 'https://cafe.test', rating: 4.6, userRatingCount: 120, location: { latitude: 28.2, longitude: 83.98 }, addressComponents: [{ longText: 'Nepal', shortText: 'NP', types: ['country'] }] }] });
    if (url.includes('serpapi.com/search')) return json({ local_results: [{ place_id: 'sp1', title: 'Serp Bakery', address: 'Lakeside, Pokhara', phone: '+977 61-444444', website: 'https://bakery.test', rating: 4.2, reviews: 33, type: 'Bakery' }] });
    return new Response('not found', { status: 404 });
  });
});
afterEach(() => vi.restoreAllMocks());

describe('lead finder', () => {
  it('builds category + name queries for OpenStreetMap', () => {
    const q = buildOverpassQuery('momo restaurant', 27.7, 85.3, 3000, 100);
    expect(q).toContain('nwr["amenity"="restaurant"]["name"](around:3000,27.7,85.3);');
    expect(q).toContain('nwr["name"~"momo restaurant",i](around:3000,27.7,85.3);');
    expect(q).toContain('out center tags 100;');
  });

  it('extracts emails, phones and socials from a page, ignoring junk', () => {
    const r = extractContacts('<a href="mailto:Sales@shop.test?subject=hi">x</a> a@b.png support (at) shop (dot) test <a href="tel:+1 (555) 010-0000">t</a> <a href="https://x.com/shop">x</a> <a href="/about">about</a>', 'https://shop.test/');
    expect(r.emails).toEqual(['sales@shop.test', 'support@shop.test']);
    expect(r.phones).toEqual(['+15550100000']);
    expect(r.socials.twitter).toBe('https://x.com/shop');
    expect(r.contactPages).toEqual(['https://shop.test/about']);
  });

  it('finds businesses for free, crawls their websites, imports to contacts and exports CSV', async () => {
    const { token } = await registerOrg();
    const sources = await request(app).get('/api/v1/lead-finder/sources').set(auth(token));
    expect(sources.body.data.find((s: { key: string }) => s.key === 'osm').available).toBe(true);
    expect(sources.body.data.find((s: { key: string }) => s.key === 'google_places').available).toBe(false);

    const created = await request(app).post('/api/v1/lead-finder/searches').set(auth(token)).send({ keyword: 'restaurant', location: 'Thamel, Kathmandu', radiusKm: 2 });
    expect(created.status).toBe(201);
    const id = created.body.data._id;
    await processLeadSearch({ organizationId: created.body.data.organizationId, searchId: id });

    const s = await request(app).get(`/api/v1/lead-finder/searches/${id}`).set(auth(token));
    expect(s.body.data).toMatchObject({ status: 'done', progress: { found: 3, enriched: 1 }, counts: { withEmail: 2, withPhone: 1 } });
    expect(calls.some((c) => c.includes('/private'))).toBe(false);

    const leads = (await request(app).get(`/api/v1/lead-finder/searches/${id}/leads?limit=50`).set(auth(token))).body.data;
    const momo = leads.find((l: { name: string }) => l.name === 'Everest Momo House');
    expect(momo.emails).toEqual(['orders@everestmomo.test', 'info@everestmomo.test']);
    expect(momo.socials).toMatchObject({ facebook: 'https://www.facebook.com/everestmomo', instagram: 'https://instagram.com/everestmomo' });

    // One contact already exists: it is linked, not duplicated.
    await request(app).post('/api/v1/customers').set(auth(token)).send({ fullName: 'Himalayan (existing)', email: 'hello@himalayan.test' });
    const imp = await request(app).post(`/api/v1/lead-finder/searches/${id}/import`).set(auth(token)).send({ filter: {}, tags: ['Restaurants'] });
    expect(imp.body.data).toMatchObject({ imported: 1, duplicates: 1, skipped: 1 });
    const c = await CustomerModel.findOne({ email: 'orders@everestmomo.test' }).lean({ flattenMaps: true });
    expect(c).toMatchObject({ fullName: 'Everest Momo House', phone: '+97714412345', source: 'lead_finder', tags: ['lead-finder', 'restaurants'], country: 'NP' });
    expect(c!.consent?.email?.status ?? 'unknown').toBe('unknown');
    expect((c!.customFields as Record<string, unknown>).facebook).toBe('https://www.facebook.com/everestmomo');

    const csv = await request(app).get(`/api/v1/lead-finder/searches/${id}/export?has=email`).set(auth(token));
    expect(csv.headers['content-type']).toMatch(/text\/csv/);
    expect(csv.text).toContain('Everest Momo House');
    expect(csv.text).not.toContain('No Contact Diner');
  });

  it('uses paid sources only when their key is connected', async () => {
    const { token } = await registerOrg();
    const refused = await request(app).post('/api/v1/lead-finder/searches').set(auth(token)).send({ keyword: 'cafe', location: 'Pokhara', source: 'google_places' });
    expect(refused.status).toBe(400);
    for (const [provider, field] of [['google_places', 'gp-key-0123456789abcdefghij'], ['serpapi', 'serp-key-0123456789abcdefghij']]) {
      if (provider === 'serpapi') vi.mocked(globalThis.fetch).mockImplementationOnce(async () => json({ total_searches_left: 99 }));
      const conn = await request(app).put(`/api/v1/integrations/${provider}`).set(auth(token)).send({ credentials: { apiKey: field }, config: {} });
      expect(conn.status).toBe(200);
    }
    for (const [source, name] of [['google_places', 'Google Cafe'], ['serpapi', 'Serp Bakery']]) {
      const created = await request(app).post('/api/v1/lead-finder/searches').set(auth(token)).send({ keyword: 'cafe', location: 'Pokhara', source, enrich: false });
      expect(created.status).toBe(201);
      await processLeadSearch({ organizationId: created.body.data.organizationId, searchId: created.body.data._id });
      const leads = (await request(app).get(`/api/v1/lead-finder/searches/${created.body.data._id}/leads`).set(auth(token))).body.data;
      expect(leads).toEqual([expect.objectContaining({ name, source })]);
    }
  });

  it('keeps each person\'s searches apart, filters like a spreadsheet, downloads Excel/CSV and adds filtered rows to contacts', async () => {
    const admin = await registerOrg();
    const member = async (name: string) => {
      const inv = await request(app).post('/api/v1/users/invitations').set(auth(admin.token)).send({ email: `mm${uniq()}@t.dev`, role: 'marketing_manager' });
      const acc = await request(app).post('/api/v1/auth/accept-invitation').send({ token: new URL(inv.body.data.inviteLink).searchParams.get('token'), fullName: name, password: PASSWORD });
      return { token: acc.body.data.accessToken as string, id: acc.body.data.user.id as string };
    };
    const sita = await member('Sita Sales');
    const hari = await member('Hari Sales');
    const created = await request(app).post('/api/v1/lead-finder/searches').set(auth(sita.token)).send({ keyword: 'restaurant', location: 'Thamel, Kathmandu' });
    const id = created.body.data._id;
    await processLeadSearch({ organizationId: created.body.data.organizationId, searchId: id });

    // Not mixed: only Sita sees her search; the admin can switch to everyone's.
    expect((await request(app).get('/api/v1/lead-finder/searches').set(auth(sita.token))).body.data).toHaveLength(1);
    expect((await request(app).get('/api/v1/lead-finder/searches').set(auth(hari.token))).body.data).toHaveLength(0);
    expect((await request(app).get(`/api/v1/lead-finder/searches/${id}`).set(auth(hari.token))).status).toBe(404);
    expect((await request(app).get(`/api/v1/lead-finder/leads?searchId=${id}`).set(auth(hari.token))).status).toBe(404);
    expect((await request(app).get('/api/v1/lead-finder/leads').set(auth(hari.token))).body.meta.total).toBe(0);
    expect((await request(app).get('/api/v1/lead-finder/searches').set(auth(admin.token))).body.data).toHaveLength(0);
    const all = (await request(app).get('/api/v1/lead-finder/searches?scope=all').set(auth(admin.token))).body.data;
    expect(all).toHaveLength(1);
    expect(all[0].createdBy.fullName).toBe('Sita Sales');
    expect((await request(app).get(`/api/v1/lead-finder/searches?scope=all&userId=${hari.id}`).set(auth(admin.token))).body.data).toHaveLength(0);

    // Column value lists with counts, like Excel's filter dropdown.
    const f = (await request(app).get(`/api/v1/lead-finder/leads/facets?searchId=${id}`).set(auth(sita.token))).body.data;
    expect(f.categories).toEqual([expect.objectContaining({ count: 3 })]);
    expect(f.cities).toEqual(expect.arrayContaining([{ value: 'Kathmandu', count: 1 }, { value: '__blank__', count: 2 }]));
    expect(f.totals).toMatchObject({ total: 3, withEmail: 2, withPhone: 1 });

    const q = (qs: string) => request(app).get(`/api/v1/lead-finder/leads?searchId=${id}&${qs}`).set(auth(sita.token));
    expect((await q('has=email')).body.meta.total).toBe(2);
    expect((await q('has=no_email')).body.data.map((l: { name: string }) => l.name)).toEqual(['No Contact Diner']);
    expect((await q('cities=Kathmandu')).body.meta.total).toBe(1);
    expect((await q('cities=__blank__&has=email')).body.data.map((l: { name: string }) => l.name)).toEqual(['Himalayan Kitchen']);
    expect((await q('sort=-name')).body.data[0].name).toBe('No Contact Diner');
    expect((await q('search=himalayan')).body.meta.total).toBe(1);
    expect((await request(app).get('/api/v1/lead-finder/leads?has=email').set(auth(sita.token))).body.meta.total).toBe(2); // across all her searches

    // Excel download: only the chosen columns, filter buttons, clickable links.
    const x = await request(app).get(`/api/v1/lead-finder/leads/export?searchId=${id}&format=xlsx&columns=name,email,website&has=email`).set(auth(sita.token))
      .buffer(true).parse((res, cb) => { const chunks: Buffer[] = []; res.on('data', (c: Buffer) => chunks.push(c)); res.on('end', () => cb(null, Buffer.concat(chunks))); });
    expect(x.status).toBe(200);
    expect(x.headers['content-type']).toMatch(/spreadsheetml/);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(x.body as unknown as ArrayBuffer);
    const ws = wb.getWorksheet('Leads')!;
    expect(ws.getRow(1).values).toEqual([undefined, 'Name', 'Email', 'Website']);
    expect(ws.rowCount).toBe(3);
    expect(ws.autoFilter).toBeTruthy();
    const web = ws.getRow(2).getCell(3).value as { hyperlink?: string } | null;
    const anyLink = [2, 3].some((r) => typeof ws.getRow(r).getCell(2).value === 'object');
    expect(anyLink || !!web?.hyperlink).toBe(true);
    const csv = await request(app).get(`/api/v1/lead-finder/leads/export?searchId=${id}&format=csv&cities=Kathmandu`).set(auth(sita.token));
    expect(csv.text.trim().split('\n')).toHaveLength(2);

    // One click: add the filtered rows to contacts.
    const imp = await request(app).post('/api/v1/lead-finder/leads/import').set(auth(sita.token)).send({ query: { searchId: id, has: ['email'] }, tags: ['thamel'] });
    expect(imp.body.data).toMatchObject({ imported: 2, matched: 2 });
    expect(await CustomerModel.countDocuments({ organizationId: created.body.data.organizationId, tags: 'thamel' })).toBe(2);

    // Admin: whose data is whose, and who is working.
    const data = (await request(app).get('/api/v1/admin/data').set(auth(admin.token))).body.data;
    expect(data.people.find((p: { id: string }) => p.id === sita.id)).toMatchObject({ leadSearches: 1, leadsFound: 3, leadsAdded: 2, contactsCreated: 2 });
    expect(data.people.find((p: { id: string }) => p.id === hari.id)).toMatchObject({ leadSearches: 0, contactsCreated: 0 });
    let presence = (await request(app).get('/api/v1/admin/presence').set(auth(admin.token))).body.data;
    for (let i = 0; i < 20 && presence.totals.onlineNow < 3; i++) {
      await new Promise((r) => setTimeout(r, 100));
      presence = (await request(app).get('/api/v1/admin/presence').set(auth(admin.token))).body.data;
    }
    expect(presence.totals).toMatchObject({ users: 3, onlineNow: 3, activeToday: 3 });
    expect(presence.daily[0].activeUsers).toBe(3);
    expect(presence.people.find((p: { id: string }) => p.id === sita.id)).toMatchObject({ online: true, activeDays: 1 });
    expect((await request(app).get('/api/v1/admin/platform').set(auth(admin.token))).status).toBe(403);
    expect((await request(app).get('/api/v1/admin/data').set(auth(sita.token))).status).toBe(403);
  });

  it('copes with Google places whose address parts have no types', () => {
    const l = placeToLead({ id: 'x1', displayName: { text: 'Odd Place' }, addressComponents: [{ longText: 'Somewhere' }, { longText: 'Kathmandu', shortText: 'KTM', types: ['locality'] }, { longText: 'Nepal', shortText: 'NP', types: ['country'] }] });
    expect(l.address).toMatchObject({ city: 'Kathmandu', country: 'NP' });
  });

  it('skips a free map server that answers "200 OK" with an error page and uses the next one', async () => {
    let overpassCalls = 0;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: string | URL | Request) => {
      const url = String(input instanceof Request ? input.url : input);
      if (url.includes('nominatim')) return json([{ lat: '27.7', lon: '85.3', display_name: 'Kathmandu' }]);
      if (url.includes('overpass')) {
        overpassCalls++;
        if (overpassCalls === 1) return new Response('<html><body><p><strong style="color:#FF0000">Error</strong>: runtime error: open64: 2 No such file or directory /opt/osm/db </p></body></html>', { status: 200, headers: { 'content-type': 'text/html' } });
        return json(OVERPASS);
      }
      return new Response('nf', { status: 404 });
    });
    const r = await osmSource.search({ keyword: 'restaurant', location: 'Kathmandu', radiusKm: 2, maxResults: 20 });
    expect(overpassCalls).toBe(2);
    expect(r.leads.length).toBe(4);
    expect(overpassError('<p><strong>Error</strong>: runtime error: open64: 2 No such file or directory</p>')).toMatch(/No such file/);
    expect(overpassError({ elements: [], remark: 'runtime error: Query timed out in "query" at line 1' })).toMatch(/timed out/);
  });

  it('ends a search as failed (not stuck "searching") when every free map server is down on the last try', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: string | URL | Request) => {
      const url = String(input instanceof Request ? input.url : input);
      if (url.includes('nominatim')) return json([{ lat: '27.7', lon: '85.3', display_name: 'Kathmandu' }]);
      return new Response('<p>Error: runtime error: open64: 2 No such file or directory</p>', { status: 200 });
    });
    const { token } = await registerOrg();
    const created = await request(app).post('/api/v1/lead-finder/searches').set(auth(token)).send({ keyword: 'restaurant', location: 'Kathmandu' });
    const base = { organizationId: created.body.data.organizationId, searchId: created.body.data._id };
    await expect(processLeadSearch({ ...base, finalAttempt: false })).rejects.toThrow(/free map servers/);
    expect((await LeadSearchModel.findById(base.searchId).lean())!.status).toBe('searching');
    await processLeadSearch({ ...base, finalAttempt: true });
    const s = (await LeadSearchModel.findById(base.searchId).lean())!;
    expect(s.status).toBe('failed');
    expect(s.error).toMatch(/No such file/);
  });

  it('recognises services & amenities from websites, map tags and Google details', () => {
    expect(detectAmenities('Relax by our rooftop infinity pool, enjoy the cocktail bar, free Wi-Fi, airport pickup and a full spa. Night club on Fridays.').sort())
      .toEqual(['airport_transfer', 'bar', 'nightclub', 'pool', 'rooftop', 'spa', 'wifi'].sort());
    expect(detectAmenities('Visit our sidebar menu or the barber next door')).toEqual([]); // no false "bar"
    expect(osmAmenities({ tourism: 'hotel', internet_access: 'wlan', swimming_pool: 'yes', wheelchair: 'yes' }).sort()).toEqual(['accessible', 'pool', 'wifi']);
    expect(googleAmenities({ servesCocktails: true, outdoorSeating: true, parkingOptions: { freeParkingLot: true }, liveMusic: false }).sort()).toEqual(['bar', 'outdoor', 'parking']);
  });

  it('detects hiring and international hiring from a careers page', () => {
    const careers = '<h1>Careers</h1><p>We are hiring! Visa sponsorship and accommodation & food provided. All nationalities welcome.</p><ul><li>Commis Chef</li><li>Waiter / Waitress</li><li>Front Office Executive</li></ul>';
    const h = detectHiring([{ url: 'https://h.test/', html: '<p>Welcome</p>', careers: false }, { url: 'https://h.test/careers', html: careers, careers: true }]);
    expect(h).toMatchObject({ status: 'hiring', international: true, careersUrl: 'https://h.test/careers' });
    expect(h.jobs.map((j) => j.title)).toEqual(['Commis Chef', 'Waiter / Waitress', 'Front Office Executive']);
    expect(detectHiring([{ url: 'https://h.test/careers', html: '<p>There are no current openings. Check back later.</p>', careers: true }]).status).toBe('no_openings');
    expect(detectHiring([{ url: 'https://h.test/', html: '<p>Rooms and suites</p>', careers: false }])).toMatchObject({ status: 'not_found', international: false });
    expect(sameCompany('Hotel Yak & Yeti Pvt. Ltd.', 'Hotel Yak & Yeti')).toBe(true);
    expect(sameCompany('Yeti Airlines', 'Hotel Yak & Yeti')).toBe(false);
    const merged = mergeHiring({ status: 'not_found', international: false, signals: [], jobs: [] }, { status: 'hiring', international: true, signals: ['listed on Google Jobs'], jobs: [{ title: 'Chef', source: 'Google Jobs' }] });
    expect(merged).toMatchObject({ status: 'hiring', international: true });
  });

  it('reads Google Jobs through SerpAPI', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => json({ jobs_results: [
      { title: 'Housekeeping Attendant', company_name: 'Hotel Himalaya', location: 'Lalitpur', via: 'LinkedIn', description: 'Visa sponsorship available for overseas candidates', share_link: 'https://jobs.test/1' },
      { title: 'Chef', company_name: 'Hotel Himalaya', location: 'Lalitpur', description: 'Local hire' },
      { title: 'No company' },
    ] }));
    const jobs = await searchGoogleJobs('key', 'hotel', 'Lalitpur', 1);
    expect(jobs).toHaveLength(2);
    expect(jobs[0]).toMatchObject({ company: 'Hotel Himalaya', international: true, url: 'https://jobs.test/1' });
    expect(jobs[1]!.international).toBe(false);
  });

  it('crawls careers and facilities pages, then filters by amenities and international hiring', async () => {
    const HOTEL = 'http://93.184.215.15';
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: string | URL | Request) => {
      const url = String(input instanceof Request ? input.url : input);
      if (url.includes('nominatim')) return json([{ lat: '27.7', lon: '85.3', display_name: 'Kathmandu' }]);
      if (url.includes('overpass')) return json({ elements: [
        { type: 'node', id: 11, lat: 27.71, lon: 85.31, tags: { name: 'Hotel Summit', tourism: 'hotel', website: HOTEL, internet_access: 'wlan', phone: '+977 1 5521810' } },
        { type: 'node', id: 12, lat: 27.72, lon: 85.32, tags: { name: 'Plain Lodge', tourism: 'hotel', phone: '+977 1 5521811' } },
      ] });
      if (url === `${HOTEL}/robots.txt`) return new Response('', { status: 404 });
      if (url === `${HOTEL}/`) return html('<a href="/facilities">Facilities</a> <a href="/join-us">Join our team</a> <a href="/contact">Contact</a>');
      if (url === `${HOTEL}/contact`) return html('<a href="mailto:hr@summit.test">hr</a>');
      if (url === `${HOTEL}/facilities`) return html('<h2>Facilities</h2><p>Outdoor swimming pool, rooftop bar, spa and massage, conference hall.</p>');
      if (url === `${HOTEL}/join-us`) return html('<p>We are hiring. Work visa and relocation assistance provided.</p><ul><li>Bartender</li><li>Spa Therapist</li></ul>');
      return new Response('nf', { status: 404 });
    });
    const { token } = await registerOrg();
    const created = await request(app).post('/api/v1/lead-finder/searches').set(auth(token)).send({ keyword: 'hotel', location: 'Kathmandu' });
    expect(created.body.data).toMatchObject({ checkHiring: true, details: true, checkJobs: false });
    const id = created.body.data._id;
    await processLeadSearch({ organizationId: created.body.data.organizationId, searchId: id });
    const summit = (await LeadModel.findOne({ searchId: id, name: 'Hotel Summit' }).lean())!;
    expect(summit.amenities.sort()).toEqual(['bar', 'events', 'pool', 'rooftop', 'spa', 'wifi']);
    expect(summit.hiring).toMatchObject({ status: 'hiring', international: true, careersUrl: `${HOTEL}/join-us` });
    expect(summit.hiring!.jobs.map((j) => j.title)).toEqual(['Bartender', 'Spa Therapist']);

    const q = (qs: string) => request(app).get(`/api/v1/lead-finder/leads?searchId=${id}&${qs}`).set(auth(token));
    expect((await q('amenities=pool&amenities=bar')).body.data.map((l: { name: string }) => l.name)).toEqual(['Hotel Summit']);
    expect((await q('hiring=international')).body.meta.total).toBe(1);
    expect((await q('hiring=unknown')).body.data.map((l: { name: string }) => l.name)).toEqual(['Plain Lodge']);
    const f = (await request(app).get(`/api/v1/lead-finder/leads/facets?searchId=${id}`).set(auth(token))).body.data;
    expect(f.amenities.find((a: { value: string }) => a.value === 'pool')).toMatchObject({ label: 'Swimming pool', count: 1 });
    expect(f.hiring.find((h: { value: string }) => h.value === 'international').count).toBe(1);
    expect(f.totals).toMatchObject({ hiring: 1, hiringInternational: 1 });

    const csv = await request(app).get(`/api/v1/lead-finder/leads/export?searchId=${id}&format=csv&columns=name,amenities,hiringStatus,international,jobs&hiring=hiring`).set(auth(token));
    expect(csv.text).toContain('Hotel Summit');
    expect(csv.text).toContain('Swimming pool');
    expect(csv.text).toContain('Bartender; Spa Therapist');

    await request(app).post('/api/v1/lead-finder/leads/import').set(auth(token)).send({ query: { searchId: id, hiring: ['international'] } });
    const c = (await CustomerModel.findOne({ organizationId: created.body.data.organizationId, fullName: 'Hotel Summit' }).lean())!;
    expect(c.tags).toEqual(expect.arrayContaining(['lead-finder', 'hiring', 'hiring-international']));
    expect((c.customFields as Record<string, unknown>).amenities).toContain('Swimming pool');
  });
});
