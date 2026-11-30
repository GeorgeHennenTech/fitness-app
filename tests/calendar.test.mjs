// Unit tests for the Calendar's day rules. The pure block lives in src/App.jsx
// between the CALENDAR DAY markers. Run with: npm test
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const src = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
const a = src.indexOf('// >>> CALENDAR DAY'), b = src.indexOf('// <<< CALENDAR DAY');
assert.ok(a >= 0 && b > a, 'could not find the CALENDAR DAY block');
const { calendarEntry, calendarDayOf, calendarDone, calendarStatus } =
  new Function(`${src.slice(a, b)}\nreturn { calendarEntry, calendarDayOf, calendarDone, calendarStatus };`)();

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

console.log(`\n${n} calendar tests passed`);
