#!/usr/bin/env npx tsx
/**
 * verify-delete-writes-serialized.ts
 *
 * Batch F (30 Nov 2026) — the 30 Nov morning audit found two concurrent
 * deletes lose one write's trash entries: writeDeleteFieldsToCloud and
 * writeTrashOpToCloud both read-modify-write main_store.trashBin
 * (getDoc → merge → setDoc), so the last writer wins and the other's
 * entries vanish (MDR-T013's 2 entries, confirmed missing live 09:45).
 * The collection legs are race-free (setDoc merge / deleteDoc by id);
 * only the main_store trash leg needs ordering.
 *
 * The fix: one module-level promise chain in services/cloudConfirm.ts
 * (createWriteChain + a shared mainStoreTrashWriteChain) serializes
 * the two trash writers' whole writes — each re-reads main_store fresh
 * and sees the other's entries. A failing write still releases the
 * chain for the next caller, and each caller still sees its own error.
 *
 * Usage: npx tsx scripts/verify-delete-writes-serialized.ts
 * (package.json: test:delete-writes-serialized)
 * Exit code 0 when all checks pass, 1 otherwise.
 */
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import * as cloudConfirm from '../services/cloudConfirm';

const ROOT = process.cwd();

function readSource(rel: string): string {
  return readFileSync(`${ROOT}/${rel}`, 'utf8');
}

let passed = 0;
let total = 0;
function check(name: string, cond: boolean) {
  total += 1;
  assert.equal(cond, true, `(${total}) ${name}`);
  console.log(`ok (${total}) ${name}`);
  passed += 1;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// --- Behavioral: the chain itself (exported factory) ---
const createWriteChain = (cloudConfirm as any).createWriteChain;
check('createWriteChain is exported from cloudConfirm', typeof createWriteChain === 'function');

{
  const serialize = createWriteChain();
  const order: string[] = [];
  const p1 = serialize(async () => {
    order.push('1-start');
    await sleep(30);
    order.push('1-end');
    return 'one';
  });
  const p2 = serialize(async () => {
    order.push('2-start');
    await sleep(10);
    order.push('2-end');
    return 'two';
  });
  const [r1, r2] = await Promise.all([p1, p2]);
  check('two queued writes run one at a time, in order', order.join(',') === '1-start,1-end,2-start,2-end');
  check('each caller gets its own return value', r1 === 'one' && r2 === 'two');
}

{
  const serialize = createWriteChain();
  const order: string[] = [];
  const p1 = serialize(async () => {
    order.push('1-start');
    await sleep(10);
    throw new Error('boom');
  });
  const p2 = serialize(async () => {
    order.push('2-start');
    order.push('2-end');
    return 'two';
  });
  let firstError: any = null;
  try {
    await p1;
  } catch (e) {
    firstError = e;
  }
  const r2 = await p2;
  check('a failing write still releases the chain for the next caller', order.join(',') === '1-start,2-start,2-end' && r2 === 'two');
  check('the failing caller still sees its own error', firstError instanceof Error && firstError.message === 'boom');
}

// --- Static: both trash writers share the chain ---
const src = readSource('services/cloudConfirm.ts');
check(
  'one shared chain exists for the main_store trash writers',
  src.includes('mainStoreTrashWriteChain')
);
check(
  'delete writer runs through the shared chain',
  src.includes("serializeMainStoreTrashWrite(() => withTimeout(write(), CONFIRM_TIMEOUT_MS, 'delete cloud confirm'))")
);
check(
  'trash-op writer runs through the same shared chain',
  src.includes("serializeMainStoreTrashWrite(() => withTimeout(write(), CONFIRM_TIMEOUT_MS, 'trash op cloud confirm'))")
);

console.log(`\n${passed}/${total} checks passed.`);
