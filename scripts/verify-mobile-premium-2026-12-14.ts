// Premium principal/admin mobile UI (14 Dec 2026): one calm palette —
// warm off-white page, deep ink, flat teal accent, hairline borders,
// unified icon chips (no rainbow), dark parity on every token.
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../components/StaffMobileApp.tsx', import.meta.url), 'utf8');
let pass = 0, fail = 0;
const check = (name: string, ok: boolean) => {
  if (ok) { pass++; console.log('PASS', name); }
  else { fail++; console.log('FAIL', name); }
};

// Shared premium tokens exist and carry dark variants.
for (const t of ['premiumPageCls', 'premiumCardCls', 'premiumIconChipCls', 'premiumSectionLabelCls', 'premiumNumberCls', 'premiumHeaderCls']) {
  const def = src.match(new RegExp(`const ${t} = '([^']+)'`))?.[1] ?? '';
  check(`${t} defined with dark variant`, def.length > 0 && def.includes('dark:'));
}
const tokenBlock = src.slice(src.indexOf('const premiumPageCls'), src.indexOf('const softBg'));
check('warm off-white page + deep ink', tokenBlock.includes('#f7f5f0') && tokenBlock.includes('#14201d'));
check('hairline border token', tokenBlock.includes('#e7e2d9'));
check('no gradient in premium tokens', !/gradient/.test(tokenBlock));
check('tabular numbers token', tokenBlock.includes('tabular-nums'));

// Principal quick actions: unified chips, no rainbow.
const principalActions = src.slice(src.indexOf("{ id: 'admission', title: 'নতুন ভর্তি'"), src.indexOf("return [\n      { id: 'students', title: 'নতুন শিক্ষার্থী"));
check('principal quick-action chips unified', principalActions.length > 0 && !/#d1fae5|#fee2e2|#dbeafe|emerald-500|rose-500|blue-500/.test(principalActions));

// Principal home sections: no rainbow icon chips (blue Sun / rose Wallet).
const homeStart = src.indexOf("data-dashboard-section=\"attendance\"");
const homeEnd = src.indexOf('{/* Next-task nudge');
const principalHome = src.slice(homeStart, homeEnd);
check('principal home icon chips unified', !/bg-\[#dbeafe\]|bg-\[#fee2e2\]|dark:bg-blue-500|dark:bg-rose-500\/15 text-\[#dc2626\] dark:text-rose-300 flex/.test(principalHome));

// Surfaces actually use the tokens.
check('directory uses premium page/header', (src.match(/premiumPageCls/g) ?? []).length >= 3 && (src.match(/premiumHeaderCls/g) ?? []).length >= 2);
check('home cards use premium card', (src.match(/premiumCardCls/g) ?? []).length >= 6);
check('icon chips use premium chip', (src.match(/premiumIconChipCls/g) ?? []).length >= 5);
check('section labels use premium label', (src.match(/premiumSectionLabelCls/g) ?? []).length >= 4);
check('key numbers use premium number', (src.match(/premiumNumberCls/g) ?? []).length >= 3);

// Bottom nav: active pill indicator, muted inactive, 44px+ targets.
check('bottom nav active pill', src.includes('premium-nav-pill') && src.includes('min-h-[56px]'));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
