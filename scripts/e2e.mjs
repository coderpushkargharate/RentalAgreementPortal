// End-to-end HTTP tests against the PRODUCTION build (`npm run build` first).
//
//   npm run test:e2e
//
// Starts a throwaway MongoDB + `next start`, then drives the real API the way
// the three panels do: auth, CSRF, RBAC, privacy, nearest-agent offer, accept,
// field statuses, consented tracking, agreement PDF, signed upload, completion,
// document access control, page gating, headers and CSV export.
// Uses random throwaway credentials for test accounts only (never real ones).
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { MongoMemoryServer } from 'mongodb-memory-server';

if (!existsSync('.next/BUILD_ID')) {
  console.error('No production build found. Run `npm run build` first.');
  process.exit(1);
}

const PORT = 3100 + Math.floor(Math.random() * 500);
const BASE = `http://127.0.0.1:${PORT}`;
const uploads = mkdtempSync(path.join(tmpdir(), 'ra-e2e-'));
const mongo = await MongoMemoryServer.create();
const pw = () => `T${randomBytes(9).toString('hex')}9`;
const ADMIN = { email: 'e2e.admin@example.invalid', password: pw(), name: 'E2E Admin', mobile: '9811111111' };

// Provider credentials are deliberately removed so no real message is ever sent.
const env = {
  PATH: process.env.PATH,
  SystemRoot: process.env.SystemRoot,
  NODE_ENV: 'production',
  MONGODB_URI: mongo.getUri(),
  MONGODB_DB: 'ra_e2e',
  AUTH_SECRET: randomBytes(32).toString('hex'),
  APP_URL: BASE,
  COOKIE_SECURE: 'false',
  STORAGE_DRIVER: 'local',
  STORAGE_LOCAL_DIR: uploads,
  CRON_SECRET: randomBytes(16).toString('hex'),
  ADMIN_SEED_EMAIL: ADMIN.email,
  ADMIN_SEED_PASSWORD: ADMIN.password,
  ADMIN_SEED_NAME: ADMIN.name,
  ADMIN_SEED_MOBILE: ADMIN.mobile,
};

const runNode = (args) =>
  new Promise((resolve, reject) => {
    const p = spawn(process.execPath, args, { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (out += d));
    p.on('exit', (c) => (c === 0 ? resolve(out) : reject(new Error(`${args.join(' ')} exited ${c}\n${out}`))));
  });

let server;
let passed = 0;
const failures = [];
async function step(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (e) {
    failures.push(name);
    console.log(`  ✗ ${name}\n      ${e.message}`);
  }
}
function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

/** Minimal browser-like client: cookie jar + Origin header on mutations. */
function client(origin = BASE) {
  let cookie = '';
  async function req(method, url, { body, form, headers = {}, redirect = 'manual' } = {}) {
    const h = { ...headers };
    if (cookie) h.cookie = cookie;
    if (method !== 'GET' && origin) h.origin = origin;
    let payload;
    if (form) payload = form;
    else if (body !== undefined) {
      payload = JSON.stringify(body);
      h['content-type'] = 'application/json';
    }
    const res = await fetch(BASE + url, { method, headers: h, body: payload, redirect });
    const set = res.headers.getSetCookie?.() || [];
    for (const c of set) {
      const [pair] = c.split(';');
      if (pair.startsWith('ra_session=')) cookie = pair.endsWith('=') ? '' : pair;
    }
    const ct = res.headers.get('content-type') || '';
    const json = ct.includes('json') ? await res.json() : null;
    return { status: res.status, json, data: json?.data, res };
  }
  return { get: (u, o) => req('GET', u, o), post: (u, body, o = {}) => req('POST', u, { ...o, body }), put: (u, body) => req('PUT', u, { body }), patch: (u, body) => req('PATCH', u, { body }), del: (u) => req('DELETE', u), form: (u, form) => req('POST', u, { form }), raw: req };
}

const tomorrow = new Date(Date.now() + 5.5 * 3600_000 + 86400_000).toISOString().slice(0, 10);
const pdfBlob = () => new Blob([Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n')], { type: 'application/pdf' });

try {
  console.log('• Seeding base data and admin…');
  await runNode(['--import', 'tsx', 'scripts/seed-base.ts']);
  await runNode(['--import', 'tsx', 'scripts/seed-admin.ts']);

  console.log(`• Starting production server on ${BASE}…`);
  server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-p', String(PORT), '-H', '127.0.0.1'], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  let serverLog = '';
  server.stdout.on('data', (d) => (serverLog += d));
  server.stderr.on('data', (d) => (serverLog += d));
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`${BASE}/api/health`);
      if (r.ok) break;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 500));
    if (i === 59) throw new Error(`Server did not start:\n${serverLog}`);
  }

  const anon = client();
  const cust = client();
  const cust2 = client();
  const admin = client();
  const agent = client();
  const agent2 = client();
  const evil = client('https://evil.example');
  let enquiryId, agentProfileId, agentMobile, agentPassword, preparedDocId;

  console.log('\nPublic site & security');
  await step('health reports database up', async () => {
    const r = await anon.get('/api/health');
    assert(r.status === 200 && r.data.db === 'up', JSON.stringify(r.json));
  });
  await step('home page renders and sends security headers', async () => {
    const r = await fetch(`${BASE}/`);
    const html = await r.text();
    assert(r.status === 200 && html.includes('Legalwing'), `status ${r.status}`);
    assert(r.headers.get('x-frame-options') === 'DENY', 'missing X-Frame-Options');
    assert((r.headers.get('content-security-policy') || '').includes("frame-ancestors 'none'") || (r.headers.get('content-security-policy') || '').includes('default-src'), 'missing CSP');
    assert(r.headers.get('x-content-type-options') === 'nosniff', 'missing nosniff');
    assert(!r.headers.get('x-powered-by'), 'x-powered-by exposed');
  });
  await step('public config exposes no secrets; seeded pricing is inactive', async () => {
    const r = await anon.get('/api/public/config');
    const s = JSON.stringify(r.data);
    assert(r.status === 200 && !/AUTH_SECRET|MONGODB|password/i.test(s), 'config leaks');
    assert(r.data.pricing.length === 0, 'inactive sample prices must not be public');
  });
  await step('cross-site POST is blocked (CSRF)', async () => {
    const r = await evil.post('/api/auth/login', { portal: 'customer', identifier: '9999999999', password: 'x' });
    assert(r.status === 403 && r.json?.error?.code === 'csrf', `got ${r.status}`);
  });
  await step('unauthenticated API access is rejected', async () => {
    assert((await anon.get('/api/enquiries')).status === 401, 'enquiries');
    assert((await anon.get('/api/admin/dashboard')).status === 401, 'admin');
  });
  await step('protected pages redirect to the right sign-in', async () => {
    const a = await anon.get('/admin/enquiries');
    const b = await anon.get('/agent');
    const c = await anon.get('/account');
    assert([307, 308].includes(a.status) && a.res.headers.get('location').includes('/admin/login'), `admin ${a.status}`);
    assert([307, 308].includes(b.status) && b.res.headers.get('location').includes('/agent/login'), `agent ${b.status}`);
    assert([307, 308].includes(c.status) && c.res.headers.get('location').includes('/login'), `account ${c.status}`);
  });
  await step('cron endpoint requires the secret', async () => {
    const r = await anon.raw('POST', '/api/cron/assignment');
    assert(r.status === 401 || r.status === 403, `got ${r.status}`);
    const ok = await anon.raw('POST', '/api/cron/assignment', { headers: { authorization: `Bearer ${env.CRON_SECRET}` } });
    assert(ok.status === 200, `with secret ${ok.status}`);
  });

  console.log('\nAccounts & RBAC');
  await step('customer registers (no OTP provider configured) and is signed in', async () => {
    const r = await cust.post('/api/auth/register', { name: 'E2E Customer', mobile: '9822222222', password: pw() });
    assert(r.status === 201 || r.status === 200, `register ${r.status} ${JSON.stringify(r.json)}`);
    const me = await cust.get('/api/auth/me');
    assert(me.data?.role === 'customer', 'not signed in');
  });
  await step('second customer registers', async () => {
    const r = await cust2.post('/api/auth/register', { name: 'Other Customer', mobile: '9833333333', password: pw() });
    assert(r.status < 300, `${r.status}`);
  });
  await step('duplicate registration is refused', async () => {
    const r = await anon.post('/api/auth/register', { name: 'Dup', mobile: '9822222222', password: pw() });
    assert(r.status === 409, `got ${r.status}`);
  });
  await step('wrong password is rejected with a generic message', async () => {
    const r = await anon.post('/api/auth/login', { portal: 'admin', identifier: ADMIN.email, password: 'Wrong12345' });
    assert(r.status === 401, `got ${r.status}`);
  });
  await step('customer cannot use admin APIs', async () => {
    assert((await cust.get('/api/admin/dashboard')).status === 403, 'dashboard');
    assert((await cust.post('/api/admin/pricing', { code: 'x1', name: 'X', price: 1 })).status === 403, 'pricing');
  });
  await step('admin signs in', async () => {
    const r = await admin.post('/api/auth/login', { portal: 'admin', identifier: ADMIN.email, password: ADMIN.password });
    assert(r.status === 200, `login ${r.status} ${JSON.stringify(r.json)}`);
    assert((await admin.get('/api/admin/dashboard')).status === 200, 'dashboard');
  });
  await step('admin sets a real price and activates a service', async () => {
    const list = await admin.get('/api/admin/pricing');
    const drafting = list.data.find((p) => p.code === 'drafting');
    const r = await admin.patch(`/api/admin/pricing/${drafting.id}`, { price: 999, active: true });
    assert(r.status === 200, `${r.status}`);
    const pub = await anon.get('/api/public/config');
    assert(pub.data.pricing.length === 1 && pub.data.pricing[0].price === 999, 'not public');
  });
  await step('admin creates an approved agent near the property', async () => {
    agentMobile = '9844444444';
    agentPassword = pw();
    const r = await admin.post('/api/admin/agents', {
      name: 'E2E Agent', mobile: agentMobile, email: 'e2e.agent@example.invalid', password: agentPassword,
      address: 'Kothrud, Pune', city: 'Pune', serviceAreas: 'kothrud', pinCodes: '411038', baseLat: 18.5164, baseLng: 73.8077, approve: true,
    });
    assert(r.status === 201, `${r.status} ${JSON.stringify(r.json)}`);
    agentProfileId = r.data.id;
  });
  await step('a pending (unapproved) agent cannot become available', async () => {
    const pend = client();
    const r = await pend.form('/api/agents/register', (() => {
      const f = new FormData();
      f.set('data', JSON.stringify({ name: 'Pending Agent', mobile: '9855555555', email: 'pending@example.invalid', password: pw(), address: 'Kothrud, Pune', city: 'Pune', serviceAreas: 'kothrud', pinCodes: '411038', baseLat: 18.508, baseLng: 73.808 }));
      return f;
    })());
    assert(r.status === 201, `register ${r.status} ${JSON.stringify(r.json)}`);
    const a = await pend.patch('/api/agent/me', { availability: 'available' });
    assert(a.status === 400, `availability ${a.status}`);
  });
  await step('agent signs in and goes available', async () => {
    const r = await agent.post('/api/auth/login', { portal: 'agent', identifier: agentMobile, password: agentPassword });
    assert(r.status === 200, `login ${r.status}`);
    assert((await agent.patch('/api/agent/me', { availability: 'available' })).status === 200, 'availability');
  });
  await step('a second approved agent nearby goes available', async () => {
    const p2 = pw();
    const c = await admin.post('/api/admin/agents', {
      name: 'E2E Agent Two', mobile: '9845555555', email: 'e2e.agent2@example.invalid', password: p2,
      address: 'Karve Nagar, Pune', city: 'Pune', baseLat: 18.4964, baseLng: 73.8077, approve: true,
    });
    assert(c.status === 201, `create ${c.status}`);
    assert((await agent2.post('/api/auth/login', { portal: 'agent', identifier: '9845555555', password: p2 })).status === 200, 'login');
    assert((await agent2.patch('/api/agent/me', { availability: 'available' })).status === 200, 'availability');
  });
  await step('agent cannot use admin or customer-only APIs', async () => {
    assert((await agent.get('/api/admin/agents')).status === 403, 'admin agents');
    assert((await agent.post('/api/enquiries', {})).status === 403, 'create enquiry');
  });

  console.log('\nEnquiry → assignment → field visit → agreement');
  await step('customer submits an enquiry; nearest agent is offered it', async () => {
    const r = await cust.post('/api/enquiries', {
      idempotencyKey: `e2e-${Date.now()}-abcdef`,
      customerName: 'E2E Customer',
      customerRole: 'tenant',
      property: { address: 'Flat 4, Test Society, Kothrud', area: 'Kothrud', city: 'Pune', pinCode: '411038', type: '2bhk', lat: 18.5074, lng: 73.8077, locationSource: 'gps' },
      owner: { name: 'Owner Person', mobile: '9866666666', address: 'Owner address, Pune' },
      tenant: { name: 'E2E Customer', mobile: '9822222222', address: 'Tenant permanent address' },
      terms: { durationMonths: 11, monthlyRent: 25000, securityDeposit: 100000, startDate: tomorrow },
      requiredServices: ['drafting'],
      preferredVisit: { date: tomorrow, slot: 'morning' },
      instructions: 'Gate 2',
    });
    assert(r.status === 201, `${r.status} ${JSON.stringify(r.json)}`);
    enquiryId = r.data.id;
    assert(r.data.status === 'offered', `status ${r.data.status}`);
  });
  await step('the offer notification shows the visit date in India time', async () => {
    const n = await agent.get('/api/notifications?limit=20');
    const want = new Date(tomorrow).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });
    assert(n.data.items.some((x) => x.body.includes(`Visit ${want}`)), JSON.stringify(n.data.items[0]));
  });
  await step('offered agent sees limited details only (no address, mobile or instructions)', async () => {
    const d = await agent.get('/api/agent/dashboard');
    assert(d.data.offers.some((o) => o.id === enquiryId), 'offer missing on dashboard');
    const v = await agent.get(`/api/enquiries/${enquiryId}`);
    const s = JSON.stringify(v.data);
    assert(v.data.relation === 'offered_agent', 'relation');
    assert(!s.includes('Flat 4') && !s.includes('9822222222') && !s.includes('Gate 2'), 'private data leaked to offered agent');
    const f = new FormData();
    f.set('kind', 'other');
    f.set('file', pdfBlob(), 'x.pdf');
    const up = await agent.form(`/api/enquiries/${enquiryId}/documents`, f);
    assert(up.status === 403, `offered agent upload must be refused (got ${up.status})`);
  });
  await step("another customer cannot see this enquiry", async () => {
    const r = await cust2.get(`/api/enquiries/${enquiryId}`);
    assert(r.status === 404, `got ${r.status}`);
  });
  await step('both nearby agents were offered; first accept wins, the other is refused', async () => {
    const d2 = await agent2.get('/api/agent/dashboard');
    assert(d2.data.offers.some((o) => o.id === enquiryId), 'second agent was not offered');
    const r = await agent.post(`/api/enquiries/${enquiryId}/accept`);
    assert(r.status === 200 && r.data.status === 'accepted', `${r.status} ${JSON.stringify(r.json)}`);
    const tap = await agent.post(`/api/enquiries/${enquiryId}/accept`);
    assert(tap.status === 200, `same-agent double tap should be idempotent (${tap.status})`);
    const other = await agent2.post(`/api/enquiries/${enquiryId}/accept`);
    assert(other.status === 409, `other agent accept ${other.status}`);
    const v = await agent2.get(`/api/enquiries/${enquiryId}`);
    assert(v.status === 404, `losing agent must lose access (${v.status})`);
  });
  await step('customer now sees the assigned agent and mobile (default privacy)', async () => {
    const r = await cust.get(`/api/enquiries/${enquiryId}`);
    assert(r.data.agent?.name === 'E2E Agent' && r.data.agent.mobile === agentMobile, JSON.stringify(r.data.agent));
    assert(r.data.tracking.active === false && r.data.tracking.location === null, 'tracking must be off by default');
  });
  await step('agent cannot skip steps (accepted → completed refused)', async () => {
    const r = await agent.post(`/api/enquiries/${enquiryId}/status`, { status: 'completed' });
    assert(r.status === 409, `got ${r.status}`);
  });
  await step('agent marks on the way and shares location with consent', async () => {
    assert((await agent.post(`/api/enquiries/${enquiryId}/status`, { status: 'on_the_way' })).status === 200, 'on_the_way');
    assert((await agent.post(`/api/enquiries/${enquiryId}/tracking`, { action: 'update', lat: 18.51, lng: 73.81 })).status === 409, 'update without consent must fail');
    assert((await agent.post(`/api/enquiries/${enquiryId}/tracking`, { action: 'start' })).status === 200, 'start');
    const u = await agent.post(`/api/enquiries/${enquiryId}/tracking`, { action: 'update', lat: 18.512, lng: 73.809, accuracy: 15 });
    assert(u.status === 200, `update ${u.status} ${JSON.stringify(u.json)}`);
    const c = await cust.get(`/api/enquiries/${enquiryId}`);
    assert(c.data.tracking.active && c.data.tracking.location?.lat === 18.512, 'customer cannot see live location');
    const route = await cust.get(`/api/enquiries/${enquiryId}/route-info`);
    assert(route.status === 200 && route.data?.minutes > 0, 'route-info');
    const other = await cust2.get(`/api/enquiries/${enquiryId}/route-info`);
    assert(other.status === 404, `other customer route-info ${other.status}`);
  });
  await step('agent arrives and starts service', async () => {
    assert((await agent.post(`/api/enquiries/${enquiryId}/status`, { status: 'arrived' })).status === 200, 'arrived');
    assert((await agent.post(`/api/enquiries/${enquiryId}/status`, { status: 'in_progress' })).status === 200, 'in_progress');
  });
  await step('agreement details: full Aadhaar number is refused, masked accepted', async () => {
    const bad = await agent.put(`/api/enquiries/${enquiryId}/agreement`, { ownerIdNumberMasked: '1234 5678 9012' });
    assert(bad.status === 400, `full 12-digit number must be refused (${bad.status})`);
    const r = await agent.put(`/api/enquiries/${enquiryId}/agreement`, {
      ownerName: 'Owner Person', ownerAddress: 'Owner address, Pune', ownerAge: 50, ownerIdType: 'Aadhaar', ownerIdNumberMasked: 'XXXX-XXXX-1234',
      tenantName: 'E2E Customer', tenantAddress: 'Tenant permanent address', tenantAge: 30,
      propertyAddress: 'Flat 4, Test Society, Kothrud, Pune 411038', monthlyRent: 25000, securityDeposit: 100000, durationMonths: 11, startDate: tomorrow, rentDueDay: 5, noticePeriodDays: 30,
    });
    assert(r.status === 200, `${r.status} ${JSON.stringify(r.json)}`);
  });
  await step('agent generates the agreement PDF (prepared, not registered)', async () => {
    const r = await agent.post(`/api/enquiries/${enquiryId}/agreement/generate`, {});
    assert(r.status === 200, `${r.status} ${JSON.stringify(r.json)}`);
    const e = await cust.get(`/api/enquiries/${enquiryId}`);
    assert(e.data.status === 'agreement_prepared' && e.data.agreement.stage === 'prepared', `status ${e.data.status}`);
    assert(!e.data.agreement.registrationReference && !e.data.agreement.eStampReference, 'must not claim e-stamp/registration');
    preparedDocId = e.data.documents.find((d) => d.kind === 'prepared_agreement')?.id;
    const pdf = await fetch(`${BASE}/api/documents/${preparedDocId}`, { headers: { cookie: '' } });
    assert(pdf.status === 401, `anonymous download must be refused (${pdf.status})`);
  });
  await step('customer downloads the prepared PDF; other customer cannot', async () => {
    const own = await cust.get(`/api/documents/${preparedDocId}`);
    assert(own.status === 200 && own.res.headers.get('content-type') === 'application/pdf', `own ${own.status}`);
    const buf = Buffer.from(await own.res.arrayBuffer());
    assert(buf.subarray(0, 5).toString() === '%PDF-', 'not a PDF');
    const other = await cust2.get(`/api/documents/${preparedDocId}`);
    assert(other.status === 403 || other.status === 404, `other ${other.status}`);
  });
  await step('statutory steps require proof (no e-stamp claim without certificate)', async () => {
    const r = await agent.post(`/api/enquiries/${enquiryId}/agreement/statutory`, { step: 'e_stamped', reference: 'IN-MH-123' });
    assert(r.status === 409, `got ${r.status}`);
  });
  await step('completion is refused before the signed agreement is uploaded', async () => {
    const adminTry = await admin.post(`/api/enquiries/${enquiryId}/status`, { status: 'completed', note: 'try to force' });
    assert(adminTry.status === 409, `admin ${adminTry.status}`);
  });
  await step('a disguised file (HTML named .pdf) is rejected', async () => {
    const f = new FormData();
    f.set('kind', 'signed_agreement');
    f.set('file', new Blob(['<html><script>alert(1)</script></html>'], { type: 'application/pdf' }), 'signed.pdf');
    const r = await agent.form(`/api/enquiries/${enquiryId}/documents`, f);
    assert(r.status === 400 || r.status === 415, `got ${r.status}`);
  });
  await step('agent uploads the signed agreement → status signed', async () => {
    const f = new FormData();
    f.set('kind', 'signed_agreement');
    f.set('file', pdfBlob(), 'signed.pdf');
    const r = await agent.form(`/api/enquiries/${enquiryId}/documents`, f);
    assert(r.status === 201, `${r.status} ${JSON.stringify(r.json)}`);
    const e = await cust.get(`/api/enquiries/${enquiryId}`);
    assert(e.data.status === 'signed' && e.data.agreement.stage === 'signed', `status ${e.data.status}`);
  });
  await step('agent records payment and completes; tracking stops automatically', async () => {
    assert((await agent.post(`/api/enquiries/${enquiryId}/payment`, { status: 'paid', method: 'upi' })).status === 200, 'payment');
    const r = await agent.post(`/api/enquiries/${enquiryId}/status`, { status: 'completed' });
    assert(r.status === 200, `${r.status} ${JSON.stringify(r.json)}`);
    const e = await cust.get(`/api/enquiries/${enquiryId}`);
    assert(e.data.status === 'completed' && e.data.tracking.active === false && e.data.tracking.location === null, 'tracking still on');
    const u = await agent.post(`/api/enquiries/${enquiryId}/tracking`, { action: 'update', lat: 18.5, lng: 73.8 });
    assert(u.status === 409, `post-completion update ${u.status}`);
  });
  await step("customer rates once; the agent cannot overwrite the customer's rating", async () => {
    assert((await cust.post(`/api/enquiries/${enquiryId}/feedback`, { rating: 4, comment: 'Good' })).status === 200, 'feedback');
    assert((await cust.post(`/api/enquiries/${enquiryId}/feedback`, { rating: 1 })).status === 409, 'second customer feedback');
    assert((await agent.post(`/api/enquiries/${enquiryId}/feedback`, { rating: 5 })).status === 409, 'agent overwrite');
    const e = await cust.get(`/api/enquiries/${enquiryId}`);
    assert(e.data.feedback.rating === 4, `rating ${e.data.feedback.rating}`);
  });

  console.log('\nBack office: challan → agent app → customer');
  const upload = (c, kind) => {
    const f = new FormData();
    f.set('kind', kind);
    f.set('file', pdfBlob(), `${kind}.pdf`);
    return c.form(`/api/enquiries/${enquiryId}/documents`, f);
  };
  const deliver = (c, action) => c.post(`/api/enquiries/${enquiryId}/delivery`, { action });
  await step('only admins upload challan / registered agreement; hidden until sent', async () => {
    assert((await upload(agent, 'government_challan')).status === 403, 'agent upload');
    const up = await upload(admin, 'government_challan');
    assert(up.status === 201, `admin upload ${up.status}`);
    assert((await deliver(admin, 'send')).status === 409, 'send needs both documents');
    assert((await upload(admin, 'registered_agreement')).status === 201, 'registered upload');
    assert((await agent.get(`/api/documents/${up.data.id}`)).status === 404, 'agent sees unsent file');
    const v = await agent.get(`/api/enquiries/${enquiryId}`);
    assert(!v.data.documents.some((d) => d.kind === 'government_challan'), 'unsent file listed');
    assert((await deliver(agent, 'send')).status === 403, 'agent cannot send');
  });
  await step('admin sends; agent acknowledges, delivers in order; customer gets copies', async () => {
    assert((await deliver(admin, 'send')).status === 200, 'send');
    assert((await deliver(admin, 'send')).status === 409, 'double send');
    assert((await upload(admin, 'government_challan')).status === 409, 'replace after send');
    assert((await deliver(agent, 'delivered')).status === 409, 'skipping steps');
    for (const a of ['acknowledge', 'out_for_delivery', 'delivered']) assert((await deliver(agent, a)).status === 200, a);
    const c = await cust.get(`/api/enquiries/${enquiryId}`);
    assert(c.data.delivery.deliveredAt && c.data.documents.some((d) => d.kind === 'registered_agreement'), 'customer copy');
  });
  await step('fee corrected after completion updates the commission', async () => {
    const read = async () => (await agent.get(`/api/enquiries/${enquiryId}`)).data.commission;
    const before = await read();
    assert((await admin.post(`/api/enquiries/${enquiryId}/payment`, { status: 'paid', amount: 500 })).status === 200, 'pay 500');
    assert((await read()).amount === Math.round((500 * before.ratePercent) / 100), JSON.stringify(await read()));
    assert((await admin.post(`/api/enquiries/${enquiryId}/payment`, { status: 'paid', amount: 999, method: 'upi' })).status === 200, 'pay 999');
    assert((await read()).amount === before.amount, 'restored');
  });
  await step('payout: agent requests once, admin records it', async () => {
    const r = await agent.post('/api/agent/payouts', { upiId: 'e2e@bank' });
    assert(r.status === 201 && r.data.amount > 0, `${r.status} ${JSON.stringify(r.json)}`);
    assert((await agent.post('/api/agent/payouts', { upiId: 'e2e@bank' })).status === 409, 'second request');
    assert((await agent.patch(`/api/admin/payouts/${r.data.id}`, { status: 'paid', reference: 'UPI1' })).status === 403, 'agent cannot approve');
    assert((await admin.patch(`/api/admin/payouts/${r.data.id}`, { status: 'paid', reference: 'UPI1' })).status === 200, 'paid');
    const b = await agent.get('/api/agent/payouts');
    assert(b.data.balance.available === 0 && b.data.balance.paid === r.data.amount, JSON.stringify(b.data.balance));
  });
  await step('admin books for a new customer, who can sign in with the temporary password', async () => {
    const body = {
      idempotencyKey: `adm-${Date.now()}-abcdef`, customerMobile: '9888888888', customerName: 'Walk In', customerRole: 'tenant',
      property: { address: 'Shop 1, Test Road', area: 'Far', city: 'Nagpur', pinCode: '440001', type: '1bhk', lat: 21.1458, lng: 79.0882, locationSource: 'map' },
      owner: {}, tenant: {}, terms: { durationMonths: 11, monthlyRent: 9000, securityDeposit: 0, startDate: tomorrow }, preferredVisit: { date: tomorrow, slot: 'evening' },
    };
    assert((await agent.post('/api/admin/bookings', body)).status === 403, 'agent');
    // A failed booking must not leave an account behind: the retry still returns the password.
    assert((await admin.post('/api/admin/bookings', { ...body, requiredServices: ['no_such_service'] })).status === 400, 'unknown service');
    const r = await admin.post('/api/admin/bookings', body);
    assert(r.status === 201 && r.data.newCustomer?.password, `${r.status} ${JSON.stringify(r.json)}`);
    const c = client();
    assert((await c.post('/api/auth/login', { portal: 'customer', identifier: '9888888888', password: r.data.newCustomer.password })).status === 200, 'login');
    assert((await c.get(`/api/enquiries/${r.data.id}`)).status === 200, 'own booking');
  });
  await step('admin sees every agent by name; customers see public facts only', async () => {
    const l = await cust.get('/api/enquiries');
    const all = await admin.get(`/api/enquiries/${l.data.items[0].id}/nearby-agents?all=1`);
    assert(all.status === 200 && all.data.some((a) => a.verificationStatus === 'pending') && all.data.every((a) => a.name), JSON.stringify(all.json).slice(0, 300));
    const near = await cust.get('/api/agents/nearby?lat=18.5074&lng=73.8077&pinCode=411038');
    assert(near.status === 200 && near.data.length > 0, `${near.status}`);
    assert(!/mobile|email|location/.test(JSON.stringify(near.data)), 'private fields');
    assert((await agent.get('/api/agents/nearby?lat=18.5&lng=73.8')).status === 403, 'agents may not list agents');
    assert((await cust.get(`/api/enquiries/${l.data.items[0].id}/nearby-agents?all=1`)).status === 403, 'customer cannot use the admin list');
  });
  await step('renewals, payments, areas and agent performance APIs respond', async () => {
    const w = await admin.get('/api/admin/renewals?window=30');
    assert(w.status === 200 && w.data.counts.in30 === 0, `renewals ${w.status} ${JSON.stringify(w.json)}`);
    const p = await admin.get('/api/admin/payments');
    assert(p.status === 200 && p.data.totals.paid.amount === 999, `payments ${JSON.stringify(p.data?.totals)}`);
    assert((await admin.get('/api/admin/areas')).data.items.some((z) => z.pinCode === '411038' && z.agents === 1), 'areas');
    const a = await agent.get('/api/agent/performance');
    assert(a.data.earnings.today.completed === 1 && a.data.performance.all.rating === 4, JSON.stringify(a.data));
  });

  console.log('\nAdmin views');
  await step('dashboard, reports and agent performance reflect the job', async () => {
    const d = await admin.get('/api/admin/dashboard');
    assert(d.data.stats.completed === 1 && d.data.stats.revenue === 999 && d.data.stats.awaitingBackOffice === 0, JSON.stringify(d.data.stats));
    const a = await admin.get(`/api/admin/agents/${agentProfileId}`);
    assert(a.data.performance.completed === 1 && a.data.performance.commission > 0, JSON.stringify(a.data.performance));
    assert(a.data.live === null, 'live location must be hidden after completion');
  });
  await step('CSV export downloads as text/csv', async () => {
    const r = await admin.get('/api/admin/reports?format=csv');
    const text = await r.res.text();
    assert(r.status === 200 && (r.res.headers.get('content-type') || '').includes('text/csv'), `${r.status}`);
    assert(text.split('\n').length >= 2, 'empty CSV');
  });
  await step('notification log never shows external messages as sent without providers', async () => {
    const r = await admin.get('/api/admin/notifications?pageSize=100');
    const ext = r.data.items.filter((n) => n.channel !== 'in_app');
    assert(ext.every((n) => n.status !== 'sent'), 'external notification marked sent without provider');
    assert(r.data.items.some((n) => n.channel === 'in_app' && n.status === 'delivered'), 'no in-app notifications');
  });
  await step('audit log records admin actions', async () => {
    const r = await admin.get('/api/admin/audit');
    const actions = r.data.items.map((a) => a.action);
    assert(actions.includes('agent_created') && actions.some((a) => a.includes('login')), actions.join(','));
  });
  await step('support role is read-only (settings, documents, status)', async () => {
    const sp = pw();
    assert((await admin.post('/api/admin/users', { name: 'Support User', email: 'support@example.invalid', mobile: '9877777777', password: sp, adminRole: 'support' })).status === 201, 'create');
    const s = client();
    assert((await s.post('/api/auth/login', { portal: 'admin', identifier: 'support@example.invalid', password: sp })).status === 200, 'login');
    assert((await s.get('/api/admin/settings')).status === 403, 'settings');
    assert((await s.get('/api/admin/dashboard')).status === 200, 'dashboard');
    assert((await s.get(`/api/documents/${preparedDocId}`)).status === 200, 'support can view documents');
    assert((await s.del(`/api/documents/${preparedDocId}`)).status === 403, 'support must not delete documents');
    assert((await s.post(`/api/enquiries/${enquiryId}/status`, { status: 'cancelled', note: 'x' })).status === 403, 'support must not change status');
  });
  console.log('\nNew flow: draft → booking → amount → back office → client');
  await step('spoken draft is parsed, saved and private to its owner', async () => {
    const p = await cust.post('/api/drafts/parse', { text: 'Owner name is Ramesh Patil. Rent 25000. For 11 months', smart: false });
    assert(p.status === 200, `parse ${p.status} ${JSON.stringify(p.json)}`);
    const f = new FormData();
    f.set('data', JSON.stringify({ source: 'voice', fields: { ownerName: 'Ramesh Patil', monthlyRent: 25000, durationMonths: 11 } }));
    const d = await cust.form('/api/drafts', f);
    assert(d.status === 201, `save ${d.status} ${JSON.stringify(d.json)}`);
    assert((await cust.get(`/api/drafts/${d.data.draft.id}`)).status === 200, 'own');
    assert((await cust2.get(`/api/drafts/${d.data.draft.id}`)).status === 404, 'other customer');
    assert((await anon.get('/api/drafts')).status === 401, 'anonymous');
  });
  await step('amount is shared, the file reaches the back office and returns registered', async () => {
    await agent2.patch('/api/agent/me', { availability: 'offline' });
    await agent.patch('/api/agent/me', { availability: 'available' });
    const b = await cust.post('/api/enquiries', {
      idempotencyKey: `new-${Date.now()}-abcdef`, customerName: 'E2E Customer', customerRole: 'tenant', visitType: 'instant',
      property: { address: 'Flat 9, Test Society', area: 'Kothrud', city: 'Pune', pinCode: '411038', type: '2bhk', lat: 18.5074, lng: 73.8077, locationSource: 'gps' },
      owner: { name: 'Owner Person', mobile: '9866666666', address: 'Owner address' }, tenant: { name: 'E2E Customer', mobile: '9822222222', address: 'Tenant address' },
      terms: { durationMonths: 11, monthlyRent: 25000, securityDeposit: 50000, startDate: tomorrow }, preferredVisit: { date: tomorrow, slot: 'morning' },
    });
    assert(b.status === 201, `book ${b.status} ${JSON.stringify(b.json)}`);
    const id = b.data.id;
    const go = async (c, path, body, want = 200) => {
      const r = await c.post(`/api/enquiries/${id}/${path}`, body);
      assert(r.status === want, `${path} ${JSON.stringify(body)} → ${r.status} ${JSON.stringify(r.json)}`);
      return r;
    };
    const file = async (c, kind) => {
      const f = new FormData();
      f.set('kind', kind);
      f.set('file', pdfBlob(), `${kind}.pdf`);
      const r = await c.form(`/api/enquiries/${id}/documents`, f);
      assert(r.status === 201, `${kind} ${r.status}`);
    };
    await go(agent, 'accept');
    await go(agent, 'field', { action: 'client_called' });
    await go(agent, 'status', { status: 'on_the_way' });
    await go(agent, 'status', { status: 'arrived', lat: 18.5075, lng: 73.8077 });
    await go(agent, 'status', { status: 'in_progress' });
    await go(agent, 'agreement/generate', {});
    await go(agent, 'field', { action: 'portal_done', reference: 'APP-100' });
    await go(agent, 'field', { action: 'biometric_done' });
    await file(agent, 'signed_agreement');
    await go(cust, 'charges', { items: [{ name: 'Free', price: 1 }], gstPercent: 0 }, 403);
    await go(agent, 'charges', { items: [{ name: 'Service Fee', price: 799 }, { name: 'Portal Charges', price: 200 }, { name: 'Handling', price: 100 }], gstPercent: 18 });
    const seen = await cust.get(`/api/enquiries/${id}`);
    assert(seen.data.pricing.total === 1297 && seen.data.pricing.sharedAt && seen.data.payment.status === 'unpaid', JSON.stringify(seen.data.pricing));
    assert((await cust.post(`/api/enquiries/${id}/pay`, {})).status === 409, 'pay without a provider must be refused');
    await go(agent, 'submit');

    const bp = pw();
    assert((await admin.post('/api/admin/users', { name: 'Office User', email: 'office@example.invalid', mobile: '9866600000', password: bp, adminRole: 'back_office' })).status === 201, 'create office user');
    const office = client();
    assert((await office.post('/api/auth/login', { portal: 'admin', identifier: 'office@example.invalid', password: bp })).status === 200, 'office login');
    const q = await office.get('/api/admin/back-office?stage=verify');
    assert(q.status === 200 && q.data.items.some((x) => x.id === id), 'file missing from the queue');
    assert((await office.get('/api/admin/expenses')).status === 403 && (await office.get(`/api/admin/agents/${agentProfileId}/hr`)).status === 403, 'office role too wide');
    await go(agent, 'back-office', { action: 'forward_to_challan' }, 403);
    await go(office, 'back-office', { action: 'save_checks', checks: { terms: true, kyc: true, property: true, draft: true, documents: true } });
    await go(office, 'back-office', { action: 'forward_to_challan' });
    await go(office, 'back-office', { action: 'save_challan', grn: 'MH12345', challanDate: tomorrow, challanAmount: '1000', dscNumber: 'DSC1', dscDate: tomorrow });
    await go(office, 'back-office', { action: 'submit_government', reference: 'GOV-1' });
    await file(office, 'government_challan');
    await file(office, 'registered_agreement');
    await go(office, 'back-office', { action: 'complete', registrationReference: 'REG-9' });
    const c = await cust.get(`/api/enquiries/${id}`);
    assert(c.data.documents.some((d) => d.kind === 'registered_agreement') && c.data.agreement.registrationReference === 'REG-9', 'client did not receive it');
    const html = await (await office.get('/admin/back-office')).res.text();
    assert(html.includes('</html>'), 'office page');
  });
  await step('overview, account summary, attendance, personnel record and expenses respond', async () => {
    const o = await admin.get('/api/admin/overview?period=month');
    assert(o.status === 200 && o.data.cards.received.value === 2 && o.data.visitTypes.find((v) => v.type === 'instant').bookings === 1, JSON.stringify(o.data?.cards));
    assert((await cust.get('/api/account/overview')).status === 200 && (await cust.get('/api/account/documents')).status === 200, 'account');
    const at = await agent.get('/api/agent/attendance');
    assert(at.status === 200 && at.data.workingDays === 1, JSON.stringify(at.json));
    assert((await agent.get(`/api/admin/agents/${agentProfileId}/hr`)).status === 403, 'agent reads HR');
    const hr = `/api/admin/agents/${agentProfileId}/hr`;
    assert((await admin.put(hr, { kyc: { aadhaarLast4: '123412341234' } })).status === 400, 'full Aadhaar must be refused');
    assert((await admin.put(hr, { hr: { role: 'field_executive', branch: 'Pune', joiningDate: '2026-01-05' }, bank: { ifsc: 'sbin0001234', accountLast4: '4587' } })).status === 200, 'hr save');
    const r = await admin.get(hr);
    assert(r.data.employeeId && r.data.bank.ifsc === 'SBIN0001234', JSON.stringify(r.data?.bank));
    const list = await admin.get('/api/admin/agents?branch=Pune');
    assert(list.data.total === 1 && list.data.counts.total >= 2, JSON.stringify(list.data?.counts));
    const x = await admin.post('/api/admin/expenses', { day: new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10), category: 'travel', amount: 250 });
    assert(x.status === 201 && (await admin.get('/api/admin/expenses')).data.total === 250, 'expense');
    assert((await admin.del(`/api/admin/expenses/${x.data.id}`)).status === 200, 'expense delete');
  });
  await step('every page of all three panels renders for its role', async () => {
    const pages = [
      [anon, ['/', '/login', '/register', '/enquiry/new', '/agent/login', '/agent/register', '/admin/login']],
      [cust, ['/account', '/draft', '/account/bookings', '/account/agreements', '/account/payments', '/account/documents', '/account/support', '/account/profile', `/account/enquiries/${enquiryId}`]],
      [agent, ['/agent', '/agent/drafts', '/agent/attendance', '/agent/processing', '/agent/enquiries', `/agent/enquiries/${enquiryId}`, '/agent/profile', '/agent/requests', '/agent/schedule', '/agent/map', '/agent/earnings', '/agent/performance', '/agent/wallet', '/agent/notifications', '/agent/support']],
      [admin, ['/admin', '/admin/back-office', '/admin/expenses', '/admin/drafts', '/admin/enquiries', '/admin/enquiries/new', '/admin/payments', '/admin/renewals', '/admin/areas', `/admin/enquiries/${enquiryId}`, '/admin/agents', `/admin/agents/${agentProfileId}`, '/admin/agents/new', '/admin/customers', '/admin/pricing', '/admin/templates', '/admin/documents', '/admin/notifications', '/admin/reports', '/admin/users', '/admin/content', '/admin/settings', '/admin/audit']],
    ];
    const bad = [];
    for (const [c, list] of pages) {
      for (const p of list) {
        const r = await c.get(p);
        const html = await r.res.text();
        if (r.status !== 200 || !html.includes('</html>')) bad.push(`${p} → ${r.status}`);
      }
    }
    assert(!bad.length, bad.join(', '));
  });
  await step('a customer is redirected away from admin pages', async () => {
    const r = await cust.get('/admin');
    assert([307, 308].includes(r.status) && r.res.headers.get('location').includes('/admin/login'), `got ${r.status}`);
  });
  await step('logout ends the session', async () => {
    await cust.post('/api/auth/logout');
    assert((await cust.get('/api/enquiries')).status === 401, 'still signed in');
  });
} catch (e) {
  failures.push(`setup: ${e.message}`);
  console.error(e);
} finally {
  server?.kill();
  await mongo.stop();
  rmSync(uploads, { recursive: true, force: true });
}

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) {
  for (const f of failures) console.log(`  - ${f}`);
  process.exit(1);
}
process.exit(0);
