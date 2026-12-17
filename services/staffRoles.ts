/**
 * Security step 5 (17 Dec 2026): staff role registry for Firestore Rules.
 *
 * Rules cannot read the `users` collection cheaply per write by email, so
 * each staff account gets one small doc:
 *   institutions/inst_madrasah_primary/staffRoles/{email-lowercase}
 *   { email, roles: ['teacher'|'accountant'|...], updatedAt }
 * Rules `get()` that doc and check the collection being written.
 * Only principal/owner may write staffRoles (rules), so a teacher can
 * never promote themselves. Principal/owner are ALSO recognised by
 * email directly in rules — they can never be locked out by a missing
 * or wrong role doc. A staff account with NO role doc gets read-only
 * after publish (writes queue amber, data not lost) until the
 * principal opens the app once (backfill below) or re-saves the staff
 * record.
 */
import { collection, doc, writeBatch } from 'firebase/firestore';
import { db } from './firebase';
import { CANONICAL_PRIMARY_INSTITUTION_ID } from './dataAdapter';
import type { AppUser } from '../types';

export const STAFF_ROLES_COLLECTION = 'staffRoles';

/** Collections a teacher may write (plan step 5 table). */
export const TEACHER_WRITE_COLLECTIONS = [
  'dailyStudentAttendance',
  'marks',
  'remarks',
  'staffLeaves',
  'guardianMessages',
  'trash',
] as const;

/** Collections a cashier/accountant may write. */
export const CASHIER_WRITE_COLLECTIONS = [
  'transactions',
  'trxSubmissions',
  'guardianMessages',
  'staffLeaves',
  'trash',
] as const;

export function staffRoleDocId(email: string): string {
  return String(email || '').trim().toLowerCase();
}

/** Pure: role doc payload for one user, or null when not a staff login. */
export function buildStaffRoleDoc(user: Partial<AppUser> | null | undefined): { email: string; roles: string[] } | null {
  if (!user || !user.email || !user.role) return null;
  if (user.role === 'guardian') return null; // guardians never write Firestore directly
  if (user.status && user.status !== 'active') return null;
  const roles = [user.role, ...((user.additionalRoles as string[] | undefined) || [])]
    .map((r) => String(r).trim().toLowerCase())
    .filter(Boolean);
  return { email: staffRoleDocId(user.email), roles: [...new Set(roles)] };
}

export function staffRolesCollectionRef() {
  return collection(db, 'institutions', CANONICAL_PRIMARY_INSTITUTION_ID, STAFF_ROLES_COLLECTION);
}

/**
 * Sync role docs for the given users. Best-effort by design: before the
 * rules publish any authenticated user can write these; after publish
 * only principal/owner can (and only they write staff records anyway).
 * A failure here must never fail the staff save itself — the backfill
 * on principal login repairs it.
 */
export async function syncStaffRoleDocs(users: AppUser[]): Promise<void> {
  const docs = (users || []).map(buildStaffRoleDoc).filter(Boolean) as { email: string; roles: string[] }[];
  if (docs.length === 0) return;
  try {
    const col = staffRolesCollectionRef();
    for (let i = 0; i < docs.length; i += 500) {
      const batch = writeBatch(db);
      for (const d of docs.slice(i, i + 500)) {
        batch.set(doc(col, d.email), { ...d, updatedAt: new Date().toISOString() }, { merge: true });
      }
      await batch.commit();
    }
  } catch (err) {
    console.warn('staffRoles sync notice (backfill will repair):', err);
  }
}
