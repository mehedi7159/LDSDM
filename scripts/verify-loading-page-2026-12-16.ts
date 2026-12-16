// Loading page redesign (16 Dec 2026): first splash in index.html and
// the App auth-loading screen share one premium design (warm off-white
// / dark variant, saved accent, madrasa name, book+crescent SVG mark,
// honest 'লোড হচ্ছে…' with a CSS progress shimmer, reduced-motion).
// Run: npx tsx scripts/verify-loading-page-2026-12-16.ts
import { readFileSync } from 'fs';
import { join } from 'path';

const root = process.cwd();
const read = (p: string) => readFileSync(join(root, p), 'utf8');
let pass = 0, fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  if (ok) { pass++; console.log(`  ✓ ${name}`); }
  else { fail++; console.log(`  ✗ ${name} ${extra}`); }
};

const html = read('index.html');
const app = read('App.tsx');

// --- index.html first-paint splash ---
check('splash markup present (ldsdm-splash)', /class="ldsdm-splash"/.test(html));
check('madrasa name on splash', html.includes('লস্করচালা দারুস সুন্নাহ দাখিল মাদ্রাসা'));
check('system name on splash', html.includes('মাদ্রাসা ম্যানেজমেন্ট সিস্টেম'));
check('inline SVG logo mark (no emoji icon)', /ldsdm-splash-logo[\s\S]{0,400}<svg/.test(html) && !html.includes('🕌'));
check('premium light bg #f7f5f0', /\.ldsdm-splash\s*\{[^}]*#f7f5f0/.test(html));
check('dark variant #0d1210', /html\.dark \.ldsdm-splash\s*\{[^}]*#0d1210/.test(html));
check('accent via --color-brand', /\.ldsdm-splash[^{]*\{[^}]*var\(--color-brand\)/.test(html));
check('saved accent read at splash time', html.includes("localStorage.getItem('ldsdm_accent_theme')"));
check('saved dark read, mobile-gated', html.includes("localStorage.getItem('ldsdm_dark_mode')") && html.includes('max-width: 767px'));
check('honest loading text, no fake %', html.includes('লোড হচ্ছে…') && !/ldsdm-splash[\s\S]{0,3000}%\s*</.test(html));
check('progress shimmer animation', /@keyframes ldsdm-splash-slide/.test(html));
check('reduced motion respected', /prefers-reduced-motion[\s\S]{0,200}ldsdm-splash/.test(html));
check('no gradient in splash CSS', !/\.ldsdm-splash[^{]*\{[^}]*gradient/.test(html) && !/@keyframes ldsdm-splash[^{]*\{[^}]*gradient/.test(html));
check('responsive: viewport-relative sizing', /\.ldsdm-splash-card\s*\{[^}]*(min\(|vw|clamp\()/.test(html));
check('splash inside #root (React replaces it)', html.indexOf('id="root"') < html.indexOf('class="ldsdm-splash"') && html.indexOf('class="ldsdm-splash"') < html.indexOf('/index.tsx'));

// --- App auth-loading matches the same design ---
check('auth-loading uses shared splash classes', /ldsdm-splash/.test(app));
check('auth-loading splash has no buttons (16 Dec evening)', !app.includes('অ্যাপে প্রবেশ করুন') && !app.includes('ldsdm-splash-actions'));
check('auth-loading keeps session status text', app.includes('অনুমোদন ও সেশন যাচাই করা হচ্ছে'));
check('old slate-900 auth screen gone', !/min-h-screen bg-slate-900 flex flex-col items-center justify-center text-white/.test(app));

// --- boot speed wins (same batch) ---
const vite = read('vite.config.ts');
check('Tailwind CDN after splash markup (splash paints first)',
  html.indexOf('class="ldsdm-splash"') < html.indexOf('src="https://cdn.tailwindcss.com"') &&
  html.indexOf('src="https://cdn.tailwindcss.com"') < html.indexOf('/index.tsx'));
check('Firebase preconnects', html.includes('https://firestore.googleapis.com') && html.includes('https://identitytoolkit.googleapis.com') && html.includes('https://securetoken.googleapis.com'));
check('theme-color matches splash bg', html.includes('<meta name="theme-color" content="#f7f5f0"'));
check('PWA manifest bg matches splash', vite.includes("background_color: '#f7f5f0'") && vite.includes("theme_color: '#f7f5f0'"));
check('AuthPage lazy (out of boot chunk)', !/import \{ AuthPage \}/.test(app) && /lazyWithRetry\(\(\) => import\('\.\/components\/AuthPage'\)/.test(app));
check('LandingView lazy (out of boot chunk)', !/import \{ LandingView \}/.test(app) && /lazyWithRetry\(\(\) => import\('\.\/components\/LandingView'\)/.test(app));
check('unauth fallback is splash, not skeleton', /unauthScreen === 'landing'/.test(app) && app.includes('<Suspense fallback={<SplashFallback />}>'));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
