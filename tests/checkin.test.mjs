// Tests for the morning check-in and streaks. The pure code lives in src/App.jsx
// between the CHECKIN markers. Run with: npm test
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const src = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
const a = src.indexOf('// >>> CHECKIN'), b = src.indexOf('// <<< CHECKIN');
assert.ok(a >= 0 && b > a, 'could not find the CHECKIN block');
const C = new Function(`${src.slice(a, b)}\nreturn { CHECKIN, checkinClean, checkinRough, sleepRecent, streakRun, checkinCompare, checkinDay };`)();

let n = 0;
const test = (name, fn) => { fn(); n++; console.log(`ok ${n} - ${name}`); };

test('a check-in is tidied: time, half hours of sleep, energy 1-5', () => {
  assert.deepEqual(C.checkinClean({ wake: '7:05', sleep: '6.7', energy: '3', at: 5 }), { wake: '07:05', sleep: 6.5, energy: 3, at: 5 });
  assert.deepEqual(C.checkinClean({ wake: '25:00', sleep: 30, energy: 9, at: 5, sore: 'yes' }), null);
  assert.equal(C.checkinClean(null), null);
  assert.equal(C.checkinClean({ sleep: 0, at: 1 }).sleep, 0);
});

test('a rough morning is short sleep or low energy', () => {
  assert.equal(C.checkinRough({ sleep: 5.5, energy: 4 }), true);
  assert.equal(C.checkinRough({ sleep: 6, energy: 4 }), false);
  assert.equal(C.checkinRough({ sleep: 8, energy: 2 }), true);
  assert.equal(C.checkinRough({ sleep: 6, energy: 4 }, 8), true); // 8 h goal: 6 is 2 short
  assert.equal(C.checkinRough(null), false);
});

test('recent sleep: average and short nights, judged only with enough nights', () => {
  const ci = (arr) => Object.fromEntries(arr.map((h, i) => [C.checkinDay('2026-12-10', i), { sleep: h }]));
  assert.deepEqual(C.sleepRecent(ci([7, 7.5, 8, 7, 6.5]), '2026-12-10'), { n: 5, avg: 7.2, short: 0, low: false });
  assert.equal(C.sleepRecent(ci([6, 6, 5.5, 6]), '2026-12-10').low, true); // average 5.9, an hour+ under 7
  assert.equal(C.sleepRecent(ci([5, 8, 5, 8, 5, 8, 8]), '2026-12-10').low, true); // 3 short nights
  assert.equal(C.sleepRecent(ci([4, 4]), '2026-12-10').low, false); // 2 nights is too few
  const three = Object.fromEntries(Array.from({ length: 21 }, (_, i) => [C.checkinDay('2026-12-10', i), { sleep: i < 3 ? 5 : 7.5 }]));
  assert.equal(C.sleepRecent(three, '2026-12-10', 7, 21).low, false); // 3 short in 21 nights is not a pattern
  assert.equal(C.sleepRecent({}, '2026-12-10').avg, null);
});

test('streaks: skip days neither count nor break; today adds only once done', () => {
  const t = '2026-12-10';
  const days = { '2026-12-09': 'hit', '2026-12-08': 'skip', '2026-12-07': 'hit', '2026-12-06': 'miss', '2026-12-05': 'hit' };
  const st = (d) => days[d] || 'miss';
  assert.equal(C.streakRun(st, t), 2);
  assert.equal(C.streakRun((d) => (d === t ? 'hit' : st(d)), t), 3);
  assert.equal(C.streakRun((d) => (d === t ? 'miss' : st(d)), t), 2); // not done yet today: still 2
  assert.equal(C.streakRun(() => 'hit', t, 30), 31);
  assert.equal(C.streakRun(() => 'skip', t, 30), 0);
});

test('good nights vs short nights: share of the day done', () => {
  const ci = { a: { sleep: 8 }, b: { sleep: 7 }, c: { sleep: 5 }, d: { sleep: 6 }, e: { energy: 3 } };
  const sc = { a: { did: 9, total: 10 }, b: { did: 7, total: 10 }, c: { did: 5, total: 10 }, d: { did: 3, total: 10 }, e: { did: 1, total: 1 } };
  assert.deepEqual(C.checkinCompare(ci, sc), { good: { days: 2, pct: 80 }, short: { days: 2, pct: 40 } });
  assert.deepEqual(C.checkinCompare({}, {}), { good: { days: 0, pct: null }, short: { days: 0, pct: null } });
});

console.log(`\n${n} check-in tests passed`);
