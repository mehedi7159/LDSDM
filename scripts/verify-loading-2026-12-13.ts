// Loading-time batch (13 Dec 2026): boot bundle must not preload the
// PDF chain (jspdf/html2canvas, ~243 kB gzip) or charts (recharts,
// ~118 kB gzip); heavy screens are lazy; fonts preconnect; hashed
// assets immutable-cached; PWA precache excludes pdf/charts.
// Run after `npm run build`: checks dist/index.html preloads + sizes.
import { readFileSync, existsSync, readdirSync, statSync } from 'fs';
import { gzipSync } from 'zlib';
import { join } from 'path';

const root = process.cwd();
const read = (p: string) => readFileSync(join(root, p), 'utf8');
let pass = 0, fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  if (ok) { pass++; console.log(`  ✓ ${name}`); }
  else { fail++; console.log(`  ✗ ${name} ${extra}`); }
};

const app = read('App.tsx');
const dash = read('components/Dashboard.tsx');
const html = read('index.html');
const vercel = read('vercel.json');
const vite = read('vite.config.ts');

check('VerifiedResultModal lazy (pdf out of boot)', !/import \{ VerifiedResultModal \}/.test(app) && /lazyWithRetry\(\(\) => import\('\.\/components\/VerifiedResultModal'\)/.test(app));
check('StudentProfileView lazy', !/import \{ StudentProfileView \}/.test(app) && /import\('\.\/components\/StudentProfileView'\)/.test(app));
check('PublicAdmissionForm lazy', !/import \{ PublicAdmissionForm \}/.test(app));
check('LocalDataRecoveryModal lazy', !/import \{ LocalDataRecoveryModal \}/.test(app));
check('Dashboard lazy', !/import \{ Dashboard \}/.test(app) && /import\('\.\/components\/Dashboard'\)/.test(app));
check('Dashboard has no eager recharts import', !/from 'recharts'/.test(dash));
check('Dashboard charts lazy component', /import\('\.\/DashboardCharts'\)/.test(dash));
check('unused analytics imports removed from Dashboard', !/SubjectPerformanceAnalytics|StudentPerformanceCard/.test(dash));
check('font preconnect googleapis+gstatic', /rel="preconnect" href="https:\/\/fonts\.googleapis\.com"/.test(html) && /rel="preconnect" href="https:\/\/fonts\.gstatic\.com" crossorigin/.test(html));
check('fonts via link not @import', !/@import url\('https:\/\/fonts\.googleapis/.test(html) && /rel="stylesheet" href="https:\/\/fonts\.googleapis\.com\/css2/.test(html));
check('tailwind CDN preconnect', /rel="preconnect" href="https:\/\/cdn\.tailwindcss\.com"/.test(html));
check('vercel immutable assets header', /immutable/.test(vercel) && /\/assets\/\(\.\*\)/.test(vercel));
check('PWA precache excludes pdf/charts', /globIgnores/.test(vite) && /vendor-pdf/.test(vite) && /vendor-charts/.test(vite));

// Bundle assertions (need dist)
const distIndex = join(root, 'dist/index.html');
if (existsSync(distIndex)) {
  const distHtml = readFileSync(distIndex, 'utf8');
  const preloadedFiles = [...distHtml.matchAll(/assets\/([A-Za-z0-9_-]+\.js)/g)].map(m => m[1]);
  const preloaded = preloadedFiles.map(f => f.replace(/-[A-Za-z0-9_]+\.js$/, ''));
  console.log('  preloaded chunks:', preloaded.join(', '));
  check('boot preload excludes vendor-pdf', !preloaded.includes('vendor-pdf'));
  check('boot preload excludes vendor-charts', !preloaded.includes('vendor-charts'));
  let bootGzip = 0;
  for (const f of readdirSync(join(root, 'dist/assets'))) {
    const base = f.replace(/-[A-Za-z0-9_]+\.js$/, '');
    if (preloadedFiles.includes(f)) {
      const gz = gzipSync(readFileSync(join(root, 'dist/assets', f))).length;
      bootGzip += gz;
      console.log(`    ${f}: ${(statSync(join(root, 'dist/assets', f)).size / 1024).toFixed(0)} kB, gzip ${(gz / 1024).toFixed(0)} kB`);
    }
  }
  console.log(`  boot JS gzip total: ${(bootGzip / 1024).toFixed(0)} kB (before batch ~873 kB)`);
  check('boot JS gzip < 560 kB', bootGzip < 560 * 1024, `(${(bootGzip / 1024).toFixed(0)} kB)`);
} else {
  check('dist exists (run build first)', false);
}

console.log(`\n${pass}/${pass + fail} passed`);
process.exit(fail ? 1 : 0);
