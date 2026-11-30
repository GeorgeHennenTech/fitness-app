// Unit tests for the Calendar's day rules. The pure block lives in src/App.jsx
// between the CALENDAR DAY markers. Run with: npm test
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const src = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
const a = src.indexOf('// >>> CALENDAR DAY'), b = src.indexOf('// <<< CALENDAR DAY');
assert.ok(a >= 0 && b > a, 'could not find the CALENDAR DAY block');
const { calendarEntry, calendarDayOf, calendarDone, calendarStatus, calendarFoodTotals, calendarFoodStatus, calendarProteinText } =
  new Function(`${src.slice(a, b)}\nreturn { calendarEntry, calendarDayOf, calendarDone, calendarStatus, calendarFoodTotals, calendarFoodStatus, calendarProteinText };`)();

let n = 0;
const test = (name, fn) => { fn(); n++; console.log(`ok ${n} - ${name}`); };
const lift = { type: 'lift', name: 'Push', blocks: [{ exercises: [{ name: 'Bench' }, { name: 'Press' }] }, { exercises: [{ name: 'Dips' }] }] };
const cardio = { type: 'cardio', name: 'Zone 2', blocks: [{ exercises: [{ name: 'Incline walk' }] }] };
const rest = { type: 'rest', name: 'Rest', blocks: [] };

test('an entry is read the same whether sets are nested or flat', () => {
  const nested = calendarEntry({ sets: { Bench: [{ weight: '185', reps: '8' }], Press: [{ weight: '', reps: '' }] }, completed: { Bench: true, Press: false }, scheduleDay: 3, date: '2026-11-20' });
  assert.deepEqual(nested, { scheduleDay: 3, exerciseCount: 1, hasLog: true, checked: ['Bench'], hasAnyEngagement: true });
  const flat = calendarEntry({ Bench: [{ weight: '185', reps: '8' }], scheduleDay: 9 }, 2);
  assert.equal(flat.exerciseCount, 1); assert.equal(flat.scheduleDay, null); // 9 is not a day
  assert.equal(calendarEntry({ Bench: [{ reps: '8' }] }, 2).scheduleDay, 2); // old key format carries the day
  assert.equal(calendarEntry({ sets: {}, completed: {} }).hasAnyEngagement, false);
});

test('a saved workout keeps its own day; other dates follow the cycle', () => {
  assert.equal(calendarDayOf({ scheduleDay: 3 }, 6), 3);
  assert.equal(calendarDayOf({ scheduleDay: null }, 6), 6);
  assert.equal(calendarDayOf(undefined, 6), 6);
});

test('only ticks for the session\'s own exercises finish it', () => {
  assert.deepEqual(calendarDone(lift, { checked: ['Bench', 'Press', 'Dips'] }), { total: 3, done: 3 });
  assert.equal(calendarStatus(lift, { checked: ['Bench', 'Press', 'Dips'] }, 'past', true), 'complete');
  // Three ticks, but two are for another day's exercises: not complete.
  assert.equal(calendarStatus(lift, { checked: ['Bench', 'Squat', 'Curl'] }, 'past', true), 'partial');
  assert.equal(calendarStatus(lift, { checked: ['Squat'] }, 'past', true), 'partial');
  assert.equal(calendarStatus(cardio, { checked: ['Incline walk'] }, 'today', true), 'complete');
});

test('set numbers alone do not mark a day, and missed days need the tracking window', () => {
  const wo = calendarEntry({ sets: { Bench: [{ weight: '185', reps: '8' }] }, completed: {} });
  assert.equal(calendarStatus(lift, wo, 'past', true), 'missed');
  assert.equal(calendarStatus(lift, undefined, 'past', true), 'missed');
  assert.equal(calendarStatus(lift, undefined, 'past', false), null);
  assert.equal(calendarStatus(lift, undefined, 'today', true), null);
  assert.equal(calendarStatus(lift, undefined, 'future', true), null);
});

test('rest days count as kept only inside the window and never in the future', () => {
  assert.equal(calendarStatus(rest, undefined, 'past', true), 'complete');
  assert.equal(calendarStatus(rest, undefined, 'today', true), 'complete');
  assert.equal(calendarStatus(rest, undefined, 'future', true), null);
  assert.equal(calendarStatus(rest, undefined, 'past', false), null);
  assert.equal(calendarStatus(undefined, undefined, 'past', true), null);
});

test('food totals add up a day and survive bad rows', () => {
  assert.deepEqual(calendarFoodTotals([{ cal: 500, protein: 40 }, { cal: '300.5', protein: '20' }, { name: 'water' }, null]), { cal: 800.5, protein: 60, count: 4 });
  assert.deepEqual(calendarFoodTotals(undefined), { cal: 0, protein: 0, count: 0 });
  assert.deepEqual(calendarFoodTotals({ not: 'a list' }), { cal: 0, protein: 0, count: 0 });
});

test('a food mark needs calories within 10% and protein at 90% or more', () => {
  const t = { cal: 2300, protein: 205 };
  const day = (cal, protein) => ({ cal, protein, count: 3 });
  assert.equal(calendarFoodStatus(day(2300, 205), t, 'past'), 'hit');
  assert.equal(calendarFoodStatus(day(2070, 185), t, 'past'), 'hit');   // both right at the edge
  assert.equal(calendarFoodStatus(day(2530, 300), t, 'past'), 'hit');
  assert.equal(calendarFoodStatus(day(2531, 300), t, 'past'), 'part');  // just over on calories
  assert.equal(calendarFoodStatus(day(2300, 184), t, 'past'), 'part');  // just under on protein
  assert.equal(calendarFoodStatus(day(1500, 120), t, 'past'), 'off');
  assert.equal(calendarFoodStatus(day(3200, 100), t, 'past'), 'off');
});

test('no food mark for empty days, future days or a day still in progress', () => {
  const t = { cal: 2300, protein: 205 };
  assert.equal(calendarFoodStatus(undefined, t, 'past'), null);
  assert.equal(calendarFoodStatus({ cal: 0, protein: 0, count: 0 }, t, 'past'), null);
  assert.equal(calendarFoodStatus({ cal: 2300, protein: 205, count: 2 }, t, 'future'), null);
  assert.equal(calendarFoodStatus({ cal: 2300, protein: 205, count: 2 }, null, 'past'), null);
  assert.equal(calendarFoodStatus({ cal: 900, protein: 80, count: 2 }, t, 'today'), null);  // not judged mid-day
  assert.equal(calendarFoodStatus({ cal: 2250, protein: 200, count: 5 }, t, 'today'), 'hit');
});

test('the protein line comes from the goals', () => {
  assert.equal(calendarProteinText({ lift: { protein: 215 }, cardio: { protein: 205 }, rest: { protein: 205 } }), '205-215g');
  assert.equal(calendarProteinText({ lift: { protein: 180 }, cardio: { protein: 180 }, rest: { protein: '180' } }), '180g');
  assert.equal(calendarProteinText({}), ''); assert.equal(calendarProteinText(undefined), '');
});

console.log(`\n${n} calendar tests passed`);
