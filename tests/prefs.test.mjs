// Unit tests for the app preferences. The pure block lives in src/App.jsx
// between the APP PREFS markers. Run with: npm test
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const src = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
const cut = (m) => { const a = src.indexOf('// >>> ' + m), b = src.indexOf('// <<< ' + m); assert.ok(a >= 0 && b > a, m); return src.slice(a, b); };
const P = new Function(`${cut('APP PREFS')}\nreturn { PREF_DEFAULTS, PREF_LIMITS, prefsClean, weekdayLetters, weekLeadingBlanks };`)();
const C = new Function(`${cut('CALENDAR DAY')}\nreturn { calendarFoodStatus };`)();
const M = new Function(`${cut('MEAL TREE ENGINE')}\nreturn { mealClaimSlot };`)();

let n = 0;
const test = (name, fn) => { fn(); n++; console.log(`ok ${n} - ${name}`); };

test('missing or broken preferences fall back to the defaults', () => {
  assert.deepEqual(P.prefsClean(undefined), P.PREF_DEFAULTS);
  assert.deepEqual(P.prefsClean('nope'), P.PREF_DEFAULTS);
  assert.deepEqual(P.prefsClean({ restSec: 'abc', foodCal: null, extraSnacks: '', weekStart: 'x', treeMatch: 'yes' }), P.PREF_DEFAULTS);
  for (const k of Object.keys(P.PREF_LIMITS)) { const [lo, hi] = P.PREF_LIMITS[k]; assert.ok(P.PREF_DEFAULTS[k] >= lo && P.PREF_DEFAULTS[k] <= hi, k); }
});

test('values are kept, rounded and held inside their limits', () => {
  const p = P.prefsClean({ weekStart: 1, extraSnacks: 2, foodCal: 15, foodProtein: 85, treeMatch: false, matchLow: 50, matchHigh: 150, restSec: 120, restAuto: false });
  assert.deepEqual(p, { weekStart: 1, extraSnacks: 2, foodCal: 15, foodProtein: 85, treeMatch: false, matchLow: 50, matchHigh: 150, restSec: 120, restAuto: false });
  assert.equal(P.prefsClean({ extraSnacks: 9 }).extraSnacks, 4);
  assert.equal(P.prefsClean({ extraSnacks: -1 }).extraSnacks, 0);
  assert.equal(P.prefsClean({ restSec: 5 }).restSec, 15);
  assert.equal(P.prefsClean({ restSec: 9999 }).restSec, 600);
  assert.equal(P.prefsClean({ foodProtein: 150 }).foodProtein, 100);
  assert.equal(P.prefsClean({ matchLow: 0 }).matchLow, 10);
  assert.equal(P.prefsClean({ extraSnacks: 0 }).extraSnacks, 0);
});

test('the week can start on Sunday or Monday', () => {
  assert.deepEqual(P.weekdayLetters(0), ['S', 'M', 'T', 'W', 'T', 'F', 'S']);
  assert.deepEqual(P.weekdayLetters(1), ['M', 'T', 'W', 'T', 'F', 'S', 'S']);
  // November 2026 starts on a Sunday (getDay 0); December 2026 on a Tuesday (2).
  assert.equal(P.weekLeadingBlanks(0, 0), 0); assert.equal(P.weekLeadingBlanks(0, 1), 6);
  assert.equal(P.weekLeadingBlanks(2, 0), 2); assert.equal(P.weekLeadingBlanks(2, 1), 1);
  assert.equal(P.weekLeadingBlanks(1, 1), 0); assert.equal(P.weekLeadingBlanks(6, 1), 5);
});

test('the food mark follows the cut-offs you set', () => {
  const t = { cal: 2300, protein: 205 }, day = { cal: 2600, protein: 180, count: 3 }; // 13% over, 88% of protein
  assert.equal(C.calendarFoodStatus(day, t, 'past'), 'off');
  assert.equal(C.calendarFoodStatus(day, t, 'past', { calLow: 0.85, calHigh: 1.15, protein: 0.9 }), 'part');
  assert.equal(C.calendarFoodStatus(day, t, 'past', { calLow: 0.85, calHigh: 1.15, protein: 0.85 }), 'hit');
});

test('the Fuel matching window follows the sizes you set', () => {
  const wants = { dinner: { kcal: 900 } };
  assert.equal(M.mealClaimSlot({ kcal: 360 }, wants).slot, 'dinner');                       // 40%, inside the default 35%
  assert.equal(M.mealClaimSlot({ kcal: 360 }, wants, { low: 0.5, high: 1.75 }), null);       // now too small
  assert.equal(M.mealClaimSlot({ kcal: 1700 }, wants), null);                                // 189%, over the default
  assert.equal(M.mealClaimSlot({ kcal: 1700 }, wants, { low: 0.35, high: 2 }).slot, 'dinner');
});

console.log(`\n${n} preferences tests passed`);
