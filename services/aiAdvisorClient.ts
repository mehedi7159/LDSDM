/**
 * Client caller for POST /api/ai/advisor (security step 2, 17 Dec 2026).
 * The endpoint verifies a real Firebase ID token server-side and only
 * answers the principal / super-admin accounts, so every call must
 * carry the signed-in user's token. There is no AI advisor UI wired
 * yet — this is the one approved way to call it when one is built.
 */
import { auth } from './firebase';

export interface AiAdvisorClientRequest {
  prompt: string;
  userName?: string;
  conversationHistory?: Array<{ role: 'user' | 'model'; text: string }>;
  context?: Record<string, unknown>;
}

export async function callAiAdvisor(payload: AiAdvisorClientRequest): Promise<any> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('AI সহকারী ব্যবহার করতে লগইন থাকতে হবে।');
  }
  const idToken = await user.getIdToken();
  const res = await fetch('/api/ai/advisor', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.reply || data?.error || 'AI সহকারী এখন উত্তর দিতে পারছে না।');
  }
  return data;
}
