#!/usr/bin/env npx tsx
/**
 * verify-teacher-badge-clear-undefined.ts
 *
 * Batch E (30 Nov 2026) — the teacher amber "cloud-এ যায়নি" badge did
 * NOT clear on its own live (30 Nov audit: TEST teacher MDR-T013 badge
 * still there at 12s/32s; instrumented re-test 09:27–09:31: badge stayed
 * the FULL 120s, last sync frozen at 9:28:15, no error toast; one manual
 * Retry cleared it at once). The student badge clears in <=10s on its
 * own, so this is staff-specific.
 *
 * Root cause (code, proven): the content-aware clear
 * (clearConfirmedUpsertRecords, 26 Nov edit reload-race fix) drops a
 * queued record ONLY when stableStringify(confirmed) ===
 * stableStringify(queued). The QUEUED record is read back from
 * localStorage, whose JSON round-trip DROPS undefined-valued keys.
 * The CONFIRMED list is in-memory and still carries them — the teacher
 * builder (buildCreateTeacherPayload) sets explicit `undefined` for
 * empty fields (nameBn, phone, email, additionalRoles). And
 * stableStringify renders an undefined value as the literal text
 * `"key":undefined`, so the two strings differ and the entry is NEVER
 * cleared. The manual Retry clears by item id (clearPendingPayload),
 * which is why Retry works while the automatic confirm does not.
 * The same mismatch also blocks pruneQueueAgainstRemoteData (the feed
 * fallback) whenever the staff feed echo is slow — and the student
 * clears fast because the main_store feed echoes within seconds.
 *
 * The fix: stableStringify must be JSON-consistent — skip
 * undefined-valued object keys (like JSON.stringify does) and render
 * undefined array elements as null. Then a record compares equal to
 * its own JSON round-trip, and the clear works for every field.
 * Applied to both copies: services/payloadQueue.ts (the badge path)
 * and context/AppContext.tsx (its local copy, used by diffRecords).
 *
 * Usage: npx tsx scripts/verify-teacher-badge-clear-undefined.ts
 * (package.json: test:teacher-badge-clear-undefined)
 * Exit code 0 when all checks pass, 1 otherwise.
 */

// localStorage does not exist in Node — the queue module reads it
// through try/catch, so install an in-memory shim first (dynamic
// import below runs after this assignment).
const store = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
  setItem: (k: string, v: string) => { store.set(k, v); },
  removeItem: (k: string) => { store.delete(k); },
};

import assert from 'node:assert/strict';

const { stableStringify, queuePendingPayload, readPendingPayloads, clearConfirmedUpsertRecords } =
  await import('../services/payloadQueue.js');

let passed = 0;
let total = 0;
function check(name: string, cond: boolean) {
  total += 1;
  assert.equal(cond, true, `(${total}) ${name}`);
  console.log(`ok (${total}) ${name}`);
  passed += 1;
}

// A teacher record exactly as buildCreateTeacherPayload builds it:
// explicit `undefined` for empty optional fields (nameBn, phone).
const teacherWithUndefineds: Record<string, any> = {
  id: 'tch_test_badge',
  institutionId: 'inst_madrasah_primary',
  name: 'TEST-Badge-1130',
  nameBn: undefined,
  employeeCode: 'MDR-T014',
  designation: 'সহকারী শিক্ষক',
  email: 'test-badge-1130@example.com',
  phone: undefined,
  status: 'ACTIVE',
  assignedClasses: [],
  assignedSubjects: [],
  additionalRoles: undefined,
  createdAt: '2026-11-30T03:28:00.000Z',
  createdBy: 'system',
  updatedAt: '2026-11-30T03:28:00.000Z',
  updatedBy: 'system',
};

// (1) Round-trip property: a record must stringify the same as its
// own JSON round-trip (what localStorage stores). Before the fix this
// FAILS — the in-memory form renders "nameBn":undefined etc.
const roundTripped = JSON.parse(JSON.stringify(teacherWithUndefineds));
check(
  'stableStringify is JSON-round-trip stable for a record with undefined fields',
  stableStringify(teacherWithUndefineds) === stableStringify(roundTripped)
);

// (2) The live bug, replayed: queue the JSON-round-tripped record
// (exactly what the queue holds after localStorage), then clear with
// the confirmed list holding the ORIGINAL record (with undefineds).
// Before the fix the entry SURVIVES (badge stays forever).
store.clear();
queuePendingPayload({
  field: 'teachers',
  op: 'upsert',
  records: [roundTripped],
  updatedBy: 'test',
});
check(
  'queue holds the teacher record before the clear',
  readPendingPayloads().some(
    (i: any) => i.field === 'teachers' && (i.records || []).some((r: any) => r.id === 'tch_test_badge')
  )
);
clearConfirmedUpsertRecords('teachers', [teacherWithUndefineds]);
check(
  'clearConfirmedUpsertRecords drops the queued teacher record when the confirmed list holds the same record (undefined fields and all)',
  !readPendingPayloads().some(
    (i: any) => i.field === 'teachers' && (i.records || []).some((r: any) => r.id === 'tch_test_badge')
  )
);

// (3) Guard — the 26 Nov edit reload-race protection must survive:
// a queued record that REALLY differs (different phone) must NOT be
// cleared by a confirm carrying the old value.
store.clear();
const queuedNew = { ...teacherWithUndefineds, id: 'tch_test_badge', phone: '01800000000' };
const queuedNewRoundTripped = JSON.parse(JSON.stringify(queuedNew));
queuePendingPayload({
  field: 'teachers',
  op: 'upsert',
  records: [queuedNewRoundTripped],
  updatedBy: 'test',
});
const confirmedOld = { ...teacherWithUndefineds, id: 'tch_test_badge', phone: undefined };
clearConfirmedUpsertRecords('teachers', [confirmedOld]);
check(
  'a queued record with a genuinely different value is NOT cleared by a confirm carrying the old value',
  readPendingPayloads().some(
    (i: any) => i.field === 'teachers' && (i.records || []).some((r: any) => r.id === 'tch_test_badge')
  )
);

// (4) Array semantics match JSON: undefined elements render as null.
check(
  'stableStringify renders undefined array elements as null (JSON semantics)',
  stableStringify([undefined]) === '[null]' && stableStringify(['a', undefined]) === '["a",null]'
);

console.log(`\n${passed}/${total} checks passed.`);
