#!/usr/bin/env npx tsx
/**
 * verify-notice-header-opens-compose.ts
 *
 * Batch E (30 Nov 2026) — the 30 Nov morning audit found the header
 * "নতুন নোটিশ" button on the Notice page does NOTHING (no modal, no
 * navigation). Code cause (main 4a6f06d, proven):
 * components/settings/ReportsSettingsManager.tsx:489 — the PageHeader
 * button is labeled "নতুন নোটিশ" / "Post Notice" but its onClick only
 * does setActiveTab('notices'). On the Notice page the tab is already
 * 'notices', so the press is a no-op. The working buttons
 * (NoticeBoard:1245 "নতুন নোটিশ পোস্ট করুন" and :1369 empty-state)
 * both call openCompose().
 *
 * The fix: the header button bumps a composeSignal that ReportsSettingsManager
 * passes to NoticeBoard; NoticeBoard opens the composer when the signal
 * changes (openCompose itself keeps its ViewerMode guard, so in a
 * read-only session the press refuses with a clear toast instead of
 * failing silently — the same guard the working buttons already use).
 *
 * Usage: npx tsx scripts/verify-notice-header-opens-compose.ts
 * (package.json: test:notice-header-opens-compose)
 * Exit code 0 when all checks pass, 1 otherwise.
 */
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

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

const manager = readSource('components/settings/ReportsSettingsManager.tsx');
const board = readSource('components/NoticeBoard.tsx');

// (1) The header button no longer ONLY switches the tab: its onClick
// also bumps the compose signal. (Plain string match: the button is
// the one carrying the Megaphone icon + the "নতুন নোটিশ" label.)
const headerBtnIdx = manager.indexOf("setNoticeComposeSignal((s) => s + 1)");
const headerLabelIdx = manager.indexOf("isBn ? 'নতুন নোটিশ' : 'Post Notice'");
check(
  'header "নতুন নোটিশ" button switches to the notices tab AND bumps the compose signal',
  headerBtnIdx > 0 &&
    headerLabelIdx > headerBtnIdx &&
    headerLabelIdx - headerBtnIdx < 500 &&
    manager.slice(headerBtnIdx - 120, headerBtnIdx).includes("setActiveTab('notices')")
);

// (2) ReportsSettingsManager holds the signal state and passes it down.
check(
  'ReportsSettingsManager holds a noticeComposeSignal state',
  /const \[noticeComposeSignal, setNoticeComposeSignal\] = useState\(0\)/.test(manager)
);
check(
  'ReportsSettingsManager passes composeSignal to NoticeBoard',
  manager.includes('<NoticeBoard onBack={() => setActiveTab(\'admin_reports\')} composeSignal={noticeComposeSignal} />')
);

// (3) NoticeBoard accepts the signal and opens the composer on change.
check(
  'NoticeBoardProps declares composeSignal',
  /interface NoticeBoardProps \{[\s\S]*?composeSignal\?: number/.test(board)
);
check(
  'NoticeBoard opens the composer when composeSignal changes',
  /useEffect\(\(\) => \{[\s\S]*?composeSignal[\s\S]*?openCompose\(\)/.test(board)
);

// (4) The KPI card ("প্রকাশিত নোটিশ") still only navigates — untouched.
// (In the file the onClick comes before the label, so check forward.)
const kpiOnClickIdx = manager.indexOf("onClick={() => setActiveTab('notices')}");
const kpiLabelIdx = manager.indexOf("'প্রকাশিত নোটিশ'", kpiOnClickIdx);
check(
  'KPI "প্রকাশিত নোটিশ" card still only switches the tab (no compose)',
  kpiOnClickIdx > 0 && kpiLabelIdx > kpiOnClickIdx && kpiLabelIdx - kpiOnClickIdx < 600
);

// (5) openCompose still refuses in ViewerMode with a toast (the header
// button must never fail silently in a read-only session).
check(
  'openCompose still guards ViewerMode with an error toast',
  /if \(!noticeToEdit && isViewerMode\)[\s\S]{0,200}?showToast/.test(board)
);

console.log(`\n${passed}/${total} checks passed.`);
