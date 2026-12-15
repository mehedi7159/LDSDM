// Principal/admin home quick actions (15 Dec 2026, Sagor): ফি আদায়
// tile below the hero becomes সব মডিউল (opens the directory).
// Fee collect stays reachable via bottom nav ফি + finance/dues pages.
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../components/StaffMobileApp.tsx', import.meta.url), 'utf8');
let pass = 0, fail = 0;
const check = (name: string, ok: boolean) => {
  if (ok) { pass++; console.log('PASS', name); }
  else { fail++; console.log('FAIL', name); }
};

// Principal quick-action block (the four daily doors).
const qaStart = src.indexOf("if (userRole === 'principal') {\n      // Quick actions");
const qa = src.slice(qaStart, src.indexOf('return [', qaStart + 200) + 600);
check('principal quick actions found', qaStart > 0 && qa.length > 200);
check('quick actions: নতুন ভর্তি', qa.includes("id: 'admission'") && qa.includes("moduleKey: 'student_admission'"));
check('quick actions: সব মডিউল grid tile', qa.includes("id: 'all_modules'") && qa.includes('LayoutGrid'));
check('quick actions: no ফি আদায় tile', !qa.includes('finance_collect') && !qa.includes('cashier_collect'));
check('quick actions: হাজিরা + নোটিশ kept', qa.includes("id: 'attendance'") && qa.includes("id: 'notices'"));

// Tile label + tap opens the directory, not a module.
check('tile label সব মডিউল', src.includes("all_modules: 'সব মডিউল'"));
const tileRender = src.slice(src.indexOf('Quick-action tiles'), src.indexOf('PRINCIPAL needs-attention'));
check('all_modules tile opens directory', tileRender.includes("a.id === 'all_modules'") && tileRender.includes('setShowAllModules(true)'));

// Fee collect doors still exist: bottom nav ফি, finance + dues pages.
check('bottom nav ফি -> cashier_collect', src.includes("label: 'ফি', icon: Wallet, targetModule: 'cashier_collect'"));
check('dues page আদায় door kept', (src.match(/handleOpenModule\('cashier_collect'\)/g) ?? []).length >= 1);
check('cashier quick action unchanged', src.includes("{ id: 'finance_collect', title: 'ফি আদায় ও রসিদ', icon: Wallet, moduleKey: 'cashier_collect', chip: 'bg-[#d1fae5]"));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
