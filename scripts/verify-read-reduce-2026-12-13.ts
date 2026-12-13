#!/usr/bin/env npx tsx
/**
 * verify-read-reduce-2026-12-13.ts — Firestore read reduction Batch 1.
 *
 * 13 Dec 2026 morning: Spark daily read quota (50k) exhausted,
 * admission + guardian inbox 500 until 14:00 Dhaka reset. Sagor
 * chose: stay on Spark, reduce reads.
 *
 * Biggest sources found:
 *  (1) Client: EVERY confirmed save called rebuildPublicPortalFromCloud,
 *      which re-read notices+subjects+exams+assignments+classes+
 *      remarks+marks(2601)+students(173)+settings ≈ 3000 reads/save.
 *  (2) Server guardian inbox: list ALL students + ALL guardianMessages
 *      + ALL trxSubmissions per call. Submit-trx: ALL students + ALL
 *      submissions + ALL transactions.
 *  (3) Server admission apply: list ALL applications per submit.
 *
 * Batch 1 fix: targeted structured queries server-side; portal
 * rebuild from the in-memory confirmed baseline (lastConfirmedRef,
 * kept current by snapshots + confirm merges) with the old
 * collection-read path only as pre-hydration fallback, coalesced.
 *
 * This script mocks fetch + env credential and drives the real
 * handlers, asserting: no collection list GETs, runQuery shapes,
 * correct responses (duplicate/numbering/PIN/inbox scoping/TrxID dup).
 * Static checks cover the client portal rebuild.
 */
import fs from 'fs';
import path from 'path';
import { generateKeyPairSync } from 'node:crypto';
import { EventEmitter } from 'events';

let pass = 0, fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  if (ok) { pass++; console.log(`  ✓ ${name}`); }
  else { fail++; console.log(`  ✗ ${name} ${extra}`); }
};

// --- fake service account (real RSA key so JWT signing works) ---
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
process.env.FIREBASE_SERVICE_ACCOUNT = JSON.stringify({
  client_email: 'test@test.iam.gserviceaccount.com',
  private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }),
  project_id: 'testproj',
});

// --- mock Firestore REST ---
type Call = { url: string; method: string; body: any };
const calls: Call[] = [];
const doc = (collection: string, id: string, fields: Record<string, any>) => ({
  document: {
    name: `projects/testproj/databases/(default)/documents/institutions/inst_madrasah_primary/${collection}/${id}`,
    fields: Object.fromEntries(Object.entries(fields).map(([k, v]) =>
      [k, typeof v === 'boolean' ? { booleanValue: v } : typeof v === 'number' ? { integerValue: String(v) } : { stringValue: String(v) }])),
  },
});
const year = new Date().getFullYear();
const today = new Date().toISOString().slice(0, 10);

// In-memory collections the mock query engine filters like Firestore.
const DB: Record<string, { id: string; fields: Record<string, any> }[]> = {
  students: [
    { id: 'stu1', fields: { id: 'stu1', studentId: '2026101', name: 'Test One', nameBn: 'টেস্ট', classLevel: 'Class 6', guardianName: 'G', guardianPhone: '01711111111' } },
    { id: 'stu2', fields: { id: 'stu2', studentId: '2026102', name: 'Other', classLevel: 'Class 7' } },
  ],
  guardianMessages: [
    { id: 'm1', fields: { id: 'm1', studentId: 'stu1', title: 'A', body: 'x', sentAt: '2026-12-01' } },
    { id: 'm2', fields: { id: 'm2', studentId: 'stu2', title: 'B', body: 'y', sentAt: '2026-12-02' } },
  ],
  trxSubmissions: [
    { id: 's1', fields: { id: 's1', studentId: 'stu1', referenceNo: 'OLDTRX1', status: 'pending', amount: 500, method: 'BKASH', submittedAt: '2026-12-01' } },
    { id: 'CANCELLED1', fields: { id: 'CANCELLED1', studentId: 'stu2', referenceNo: 'CANCELLED1', status: 'cancelled', amount: 100, method: 'BKASH', submittedAt: '2026-12-01' } },
  ],
  transactions: [
    { id: 't1', fields: { id: 't1', referenceNo: 'TXNTRX9', paymentMethod: 'BKASH', amount: 700 } },
    { id: 't2', fields: { id: 't2', referenceNo: 'CASHREF', paymentMethod: 'CASH', amount: 700 } },
  ],
  admissionApplications: [
    { id: 'a1', fields: { id: 'a1', applicantName: 'Dup Kid', desiredClass: 'Class 6', guardianPhone: '01722222222', appliedDate: today, applicationNo: `ADM-${year}-007`, status: 'pending' } },
    { id: 'a2', fields: { id: 'a2', applicantName: 'Someone Else', desiredClass: 'Class 7', guardianPhone: '+8801722222222', appliedDate: today, applicationNo: `ADM-${year}-009`, status: 'pending' } },
    { id: 'a3', fields: { id: 'a3', applicantName: 'Old Year', desiredClass: 'Class 6', guardianPhone: '01733333333', appliedDate: `${year - 1}-06-01`, applicationNo: `ADM-${year - 1}-050`, status: 'pending' } },
  ],
};

function evalFilter(f: any, fields: Record<string, any>): boolean {
  if (f.compositeFilter) {
    const parts = f.compositeFilter.filters.map((x: any) => evalFilter(x, fields));
    return f.compositeFilter.op === 'OR' ? parts.some(Boolean) : parts.every(Boolean);
  }
  const ff = f.fieldFilter;
  const actual = fields[ff.field.fieldPath];
  const vals = ff.value.arrayValue ? ff.value.arrayValue.values.map((v: any) => v.stringValue) : [ff.value.stringValue];
  switch (ff.op) {
    case 'EQUAL': return String(actual ?? '') === vals[0];
    case 'IN': return vals.includes(String(actual ?? ''));
    case 'GREATER_THAN_OR_EQUAL': return String(actual ?? '') >= vals[0];
    case 'LESS_THAN': return String(actual ?? '') < vals[0];
    default: throw new Error(`mock: unhandled op ${ff.op}`);
  }
}

(globalThis as any).fetch = async (url: string, init: any = {}) => {
  const method = init.method || 'GET';
  const body = init.body && String(init.body).startsWith('{') ? JSON.parse(init.body) : null;
  calls.push({ url: String(url), method, body });
  const json = (status: number, data: any) => ({
    ok: status < 300, status,
    json: async () => data, text: async () => JSON.stringify(data),
  });
  if (String(url).includes('oauth2.googleapis.com')) return json(200, { access_token: 'tok', expires_in: 3600 });
  if (String(url).endsWith(':runQuery')) {
    const q = body.structuredQuery;
    const collection = q.from[0].collectionId;
    let rows = (DB[collection] || []).filter(r => !q.where || evalFilter(q.where, r.fields));
    if (q.limit) rows = rows.slice(0, q.limit);
    return json(200, rows.map(r => doc(collection, r.id, r.fields)));
  }
  if (method === 'POST' && String(url).includes('documentId=')) return json(200, {});
  if (method === 'GET' && String(url).includes('/trxSubmissions/')) return json(404, {});
  // Any collection list GET = the old behaviour; return everything so
  // handlers still work, but the checks below will flag it.
  const m = /\/inst_madrasah_primary\/(\w+)(\?|$)/.exec(String(url));
  if (method === 'GET' && m) {
    return json(200, { documents: (DB[m[1]] || []).map(r => doc(m[1], r.id, r.fields).document) });
  }
  return json(404, {});
};

function fakeReqRes(payload: any) {
  const req: any = new EventEmitter();
  req.method = 'POST';
  const res: any = {
    statusCode: 0, body: '',
    setHeader() {}, end(b: string) { this.body = b; },
  };
  const done = new Promise<void>((resolve) => {
    const origEnd = res.end.bind(res);
    res.end = (b: string) => { origEnd(b); resolve(); };
  });
  setImmediate(() => { req.emit('data', JSON.stringify(payload)); req.emit('end'); });
  return { req, res, done };
}

async function main() {
  const admission = await import('../server/admissionApi.ts');
  const guardian = await import('../server/guardianTransportApi.ts');

  console.log('— admission apply —');
  calls.length = 0;
  { // duplicate (exact phone+name+class+date)
    const { req, res, done } = fakeReqRes({ applicantName: 'dup kid', desiredClass: 'Class 6', guardianPhone: '01722222222' });
    await admission.handleAdmissionApplyApi(req, res); await done;
    const out = JSON.parse(res.body);
    check('duplicate → 409 with old number', res.statusCode === 409 && out.applicationNo === `ADM-${year}-007`, res.body);
  }
  { // accept: numbering must see ADM-year-009 (office +880 phone row) → 010
    const { req, res, done } = fakeReqRes({ applicantName: 'New Kid', desiredClass: 'Class 6', guardianPhone: '01744444444' });
    await admission.handleAdmissionApplyApi(req, res); await done;
    const out = JSON.parse(res.body);
    check('accept → next number ADM-year-010', res.statusCode === 200 && out.applicationNo === `ADM-${year}-010`, res.body);
  }
  check('admission: no collection list GET', !calls.some(c => c.method === 'GET'), JSON.stringify(calls.map(c => c.url)));
  check('admission: runQuery used', calls.some(c => c.url.endsWith(':runQuery')));
  const admQueries = calls.filter(c => c.url.endsWith(':runQuery')).map(c => JSON.stringify(c.body));
  check('admission: phone-variant query', admQueries.some(q => q.includes('guardianPhone') && q.includes('+88017')));
  check('admission: applicationNo range query', admQueries.some(q => q.includes('applicationNo') && q.includes(`ADM-${year}-`)));

  console.log('— guardian inbox —');
  calls.length = 0;
  {
    const { req, res, done } = fakeReqRes({ studentId: '2026101', pin: '6101' });
    await guardian.handleGuardianInboxApi(req, res); await done;
    const out = JSON.parse(res.body);
    check('inbox 200, own message only', res.statusCode === 200 && out.messages.length === 1 && out.messages[0].id === 'm1', res.body);
    check('inbox: own submission only', out.submissions.length === 1 && out.submissions[0].id === 's1', res.body);
  }
  {
    const { req, res, done } = fakeReqRes({ studentId: '2026101', pin: '0000' });
    await guardian.handleGuardianInboxApi(req, res); await done;
    check('wrong PIN → generic 401', res.statusCode === 401, res.body);
  }
  check('inbox: no collection list GET', !calls.some(c => c.method === 'GET'), JSON.stringify(calls.map(c => c.url)));
  const inboxQueries = calls.filter(c => c.url.endsWith(':runQuery')).map(c => JSON.stringify(c.body));
  check('inbox: student lookup by studentId', inboxQueries.some(q => q.includes('"students"') && q.includes('studentId')));
  check('inbox: messages filtered by internal id', inboxQueries.some(q => q.includes('guardianMessages') && q.includes('stu1')));

  console.log('— guardian submit-trx —');
  calls.length = 0;
  {
    const { req, res, done } = fakeReqRes({ studentId: '2026101', pin: '6101', amount: 500, method: 'BKASH', referenceNo: 'oldtrx1' });
    await guardian.handleGuardianTrxSubmitApi(req, res); await done;
    check('duplicate claim TrxID → 409', res.statusCode === 409, res.body);
  }
  {
    const { req, res, done } = fakeReqRes({ studentId: '2026101', pin: '6101', amount: 500, method: 'BKASH', referenceNo: 'txntrx9' });
    await guardian.handleGuardianTrxSubmitApi(req, res); await done;
    check('duplicate transaction TrxID → 409', res.statusCode === 409, res.body);
  }
  {
    const { req, res, done } = fakeReqRes({ studentId: '2026101', pin: '6101', amount: 500, method: 'BKASH', referenceNo: 'NEWTRX5' });
    await guardian.handleGuardianTrxSubmitApi(req, res); await done;
    check('fresh TrxID → 200 pending', res.statusCode === 200 && JSON.parse(res.body).submission.status === 'pending', res.body);
  }
  check('submit: no collection list GET', !calls.some(c => c.method === 'GET' && /inst_madrasah_primary\/\w+(\?|$)/.test(c.url)), JSON.stringify(calls.map(c => c.url)));
  const trxQueries = calls.filter(c => c.url.endsWith(':runQuery')).map(c => JSON.stringify(c.body));
  check('submit: duplicate check by referenceNo query', trxQueries.some(q => q.includes('referenceNo')));

  console.log('— client portal rebuild (static) —');
  const ctx = fs.readFileSync(path.join(process.cwd(), 'context/AppContext.tsx'), 'utf8');
  const rebuild = ctx.slice(ctx.indexOf('const rebuildPublicPortalFromCloud'), ctx.indexOf('const forcePullFromCloud'));
  check('rebuild uses confirmed baseline', rebuild.includes('lastConfirmedRef'));
  check('rebuild coalesces concurrent calls', /portalRebuild(InFlight|Queued)Ref/.test(ctx));
  check('rebuild still falls back pre-hydration', rebuild.includes('readMarksFromCollection'));

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
