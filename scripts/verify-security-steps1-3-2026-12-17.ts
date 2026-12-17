/**
 * Security steps 1-3 (17 Dec 2026, Sagor approved):
 *  1. Public portal doc carries NO guardianPhone.
 *  2. /api/ai/advisor verifies a real Firebase ID token (body role
 *     is not trusted), CORS limited to own site.
 *  3. Guardian PIN server lock: 5 wrong -> 15 min (pure logic here,
 *     server record in guardianTransportApi).
 * Run: npx tsx scripts/verify-security-steps1-3-2026-12-17.ts
 */
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { buildPublicPortalData, PUBLIC_STUDENT_FIELDS } from '../services/publicPortal';
import {
  evaluatePinAttemptLock,
  nextPinAttemptState,
  PIN_LOCK_MAX_FAILURES,
  PIN_LOCK_MINUTES,
} from '../services/guardianTransportIdentity';

let pass = 0;
const ok = (cond: unknown, msg: string) => { assert.ok(cond, msg); pass++; };

// ---- Step 1: no guardianPhone in public doc, result fields intact
ok(!PUBLIC_STUDENT_FIELDS.includes('guardianPhone'), 'guardianPhone not in public field list');
const portal = buildPublicPortalData({
  schoolProfile: { name: 'LDSDM' },
  students: [{
    id: 's1', studentId: '2026001', name: 'TEST', nameBn: 'টেস্ট', classLevel: '6',
    roll: 1, fatherName: 'F', guardianPhone: '01XXXXXXXXX', bloodGroup: 'B+',
    motherName: 'M', dateOfBirth: '2012-01-01',
  }],
  subjects: [], exams: [], marks: [{ id: 'm1', studentId: 's1', obtained: 80 }],
  remarks: [], classes: [], examSubjectAssignments: [], notices: [],
});
const stu = portal.students[0];
ok(!('guardianPhone' in stu), 'public student has no guardianPhone key');
ok(stu.name === 'TEST' && stu.fatherName === 'F' && stu.roll === 1, 'result/marksheet fields unchanged');
ok(portal.marks[0].obtained === 80, 'marks unchanged');
ok(!JSON.stringify(portal).includes('01XXXXXXXXX'), 'phone number nowhere in public doc');

// ---- Step 3 pure lock logic
ok(PIN_LOCK_MAX_FAILURES === 5 && PIN_LOCK_MINUTES === 15, 'lock rule 5 wrong / 15 min');
const t0 = Date.parse('2026-12-17T08:00:00Z');
let state: any = null;
for (let i = 1; i <= 4; i++) {
  state = nextPinAttemptState(state, false, t0);
  ok(!evaluatePinAttemptLock(state, t0).locked, `not locked after ${i} wrong`);
}
state = nextPinAttemptState(state, false, t0); // 5th wrong
const locked = evaluatePinAttemptLock(state, t0 + 60_000);
ok(locked.locked && locked.retryAfterSeconds > 13 * 60 && locked.retryAfterSeconds <= 15 * 60,
  'locked after 5th wrong with honest retry-after');
ok(!evaluatePinAttemptLock(state, t0 + 16 * 60_000).locked, 'lock expires after 15 min');
// success clears
ok(nextPinAttemptState(state, true, t0) === null, 'success clears attempt state');
// after expiry, counting restarts from zero (one wrong does not re-lock)
const after = nextPinAttemptState(state, false, t0 + 16 * 60_000);
ok(!evaluatePinAttemptLock(after, t0 + 16 * 60_000).locked, 'fresh count after lock expiry');

// ---- Step 2 + 3 wiring (source assertions)
const ai = readFileSync('server/aiAssistantApi.ts', 'utf8');
ok(ai.includes('verifyFirebaseIdToken'), 'AI API verifies Firebase ID token');
ok(!ai.includes("Access-Control-Allow-Origin', '*'"), 'AI CORS is not wildcard');
ok(ai.includes('ldsdma.vercel.app'), 'AI CORS allows own site');
ok(!/isAllowedRole[\s\S]{0,200}body\.userRole/.test(ai), 'AI does not trust body userRole');
const client = readFileSync('services/aiAdvisorClient.ts', 'utf8');
ok(client.includes('getIdToken') && client.includes('Authorization'), 'client sends ID token');

const guardian = readFileSync('server/guardianTransportApi.ts', 'utf8');
ok(guardian.includes('guardianPinAttempts'), 'server keeps PIN attempt record');
ok(guardian.includes('PIN_LOCKED') && guardian.includes('429'), 'locked answer is honest 429');
ok(guardian.includes('evaluatePinAttemptLock') && guardian.includes('nextPinAttemptState'),
  'server uses the verified pure lock logic');

console.log(`security-steps1-3: ${pass} pass`);
