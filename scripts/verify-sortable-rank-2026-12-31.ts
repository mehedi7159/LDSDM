// Sagor, 31 Dec 2026 (voice): the promotion list cannot be sorted
// by rank, current roll or new roll. Wherever such a ranking list
// exists, tapping the header must toggle small-to-big / big-to-small.
// Sorting is display-only: data, selection and promotion maths
// never change, and a selected student stays selected.
import { nextSort, parseSortNumber, sortRowsByNumber } from '../services/sortableList';

let pass = 0, fail = 0;
const ok = (n: string, c: boolean) => { c ? pass++ : fail++; console.log(`${c ? '✓' : '✗'} ${n}`); };

type Row = { id: string; rank?: number | string; roll?: string; newRoll?: string; selected?: boolean };
const rows: Row[] = [
  { id: 'a', rank: 3, roll: '১০', newRoll: '2', selected: true },
  { id: 'b', rank: 1, roll: '2', newRoll: '১০' },
  { id: 'c', rank: 2, roll: '', newRoll: '' },
  { id: 'd', rank: undefined, roll: '01', newRoll: '1', selected: true },
];
const ids = (list: Row[]) => list.map(r => r.id).join(',');

// Header tap toggles direction; a new header starts ascending.
ok('first tap on rank sorts ascending', nextSort(null, 'rank').dir === 'asc');
ok('second tap on rank sorts descending', nextSort({ key: 'rank', dir: 'asc' }, 'rank').dir === 'desc');
ok('third tap returns to ascending', nextSort({ key: 'rank', dir: 'desc' }, 'rank').dir === 'asc');
ok('tapping roll after rank starts ascending', nextSort({ key: 'rank', dir: 'desc' }, 'roll').dir === 'asc');

// Bangla digits and leading zeros are numbers, blanks are not zero.
ok('Bangla roll ১০ reads as 10', parseSortNumber('১০') === 10);
ok('roll 01 reads as 1', parseSortNumber('01') === 1);
ok('blank roll has no number', parseSortNumber('') === null && parseSortNumber(undefined) === null);

// Rank ascending/descending; a student with no rank stays last both ways.
ok('rank ascending: 1,2,3 then no-rank', ids(sortRowsByNumber(rows, r => r.rank, 'asc')) === 'b,c,a,d');
ok('rank descending: 3,2,1 then no-rank', ids(sortRowsByNumber(rows, r => r.rank, 'desc')) === 'a,c,b,d');
// Current roll (Bangla digits included), blank last.
ok('roll ascending: 01,2,১০ then blank', ids(sortRowsByNumber(rows, r => r.roll, 'asc')) === 'd,b,a,c');
ok('roll descending: ১০,2,01 then blank', ids(sortRowsByNumber(rows, r => r.roll, 'desc')) === 'a,b,d,c');
// New roll likewise.
ok('new roll ascending: 1,2,১০ then blank', ids(sortRowsByNumber(rows, r => r.newRoll, 'asc')) === 'd,a,b,c');

// Display-only: input order and selection are untouched.
const before = ids(rows);
const sorted = sortRowsByNumber(rows, r => r.rank, 'desc');
ok('original list order unchanged', ids(rows) === before);
ok('selected students stay selected after sorting',
  sorted.filter(r => r.selected).map(r => r.id).sort().join(',') === 'a,d');

console.log(`\n${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
