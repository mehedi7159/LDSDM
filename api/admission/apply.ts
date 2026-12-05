/**
 * Vercel Serverless Function: POST /api/admission/apply
 *
 * Production counterpart of the Vite dev middleware / standalone server
 * route. The request handling logic lives in server/admissionApi.ts and
 * is shared unchanged between all three environments (Vite dev,
 * server.ts, Vercel).
 *
 * Required environment variable (set in the Vercel project settings):
 *   FIREBASE_SERVICE_ACCOUNT — the full service-account JSON (single line)
 *   for the Firebase project.
 */
import { handleAdmissionApplyApi } from '../../server/admissionApi.js';

export default handleAdmissionApplyApi;
