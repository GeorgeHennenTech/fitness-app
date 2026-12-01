// Unit tests for the one-rep max rules. The pure block lives in src/App.jsx
// between the ONE REP MAX markers. Run with: npm test
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const src = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
const a = src.indexOf('// >>> ONE REP MAX'), b = src.indexOf('// <<< ONE REP MAX');
assert.ok(a >= 0 && b > a, 'could not find the ONE REP MAX block');
const R = new Function(`${src.slice(a, b)}\nreturn { oneRmEstimate, oneRmFromWorkouts, oneRmBest, oneRmRows, oneRmGrouped };`)();

let n = 0;
const test = (name, fn) => { fn(); n++; console.log(`ok ${n} - ${name}`); };
const near = (x, y, tol = 0.01) => assert.ok(Math.abs(x - y) <= tol, `got ${x}, want ${y}`);

test('Epley estimate, with a true single taken as is and long sets left out', () => {
  near(R.oneRmEstimate(225, 5), 262.5);
  near(R.oneRmEstimate('185', '8'), 185 * (1 + 8 / 30));
  assert.equal(R.oneRmEstimate(315, 1), 315);
  assert.equal(R.oneRmEstimate(100, 13), 0);
  assert.equal(R.oneRmEstimate(0, 5), 0); assert.equal(R.oneRmEstimate(100, 0), 0); assert.equal(R.oneRmEstimate('', ''), 0);
});

test('the best set per lift is found across workouts, in either stored shape', () => {
  const out = R.oneRmFromWorkouts([
    { date: '2026-11-10', entry: { sets: { Deadlift: [{ weight: '315', reps: '5' }, { weight: '335', reps: '3' }], 'Calf Raises': [{ weight: '90', reps: '20' }] }, completed: { Deadlift: true }, scheduleDay: 1 } },
    { date: '2026-11-17', entry: { Deadlift: [{ weight: '325', reps: '5' }], 'Back Squat': [{ weight: '225', reps: '8' }, { weight: '', reps: '' }], scheduleDay: 4, notes: 'x' } },
    { date: '2026-11-18', entry: null },
  ]);
  assert.deepEqual(Object.keys(out).sort(), ['Back Squat', 'Deadlift']); // calf raises were 20 reps
  near(out.Deadlift.est, 325 * (1 + 5 / 30)); assert.equal(out.Deadlift.date, '2026-11-17'); assert.equal(out.Deadlift.weight, 325); assert.equal(out.Deadlift.reps, 5);
  near(out['Back Squat'].est, 285);
  assert.deepEqual(R.oneRmFromWorkouts(undefined), {});
});

test('a tested max stands until logged sets point higher, then the estimate takes over', () => {
  assert.deepEqual(R.oneRmBest({ lb: 405, date: '2026-11-01' }, 380.4), { lb: 405, tested: true, beaten: false });
  assert.deepEqual(R.oneRmBest({ lb: 405, date: '2026-11-01' }, 405.2), { lb: 405, tested: true, beaten: false }); // rounds to the same number
  assert.deepEqual(R.oneRmBest({ lb: 405, date: '2026-11-01' }, 412.6), { lb: 413, tested: false, beaten: true });
  assert.deepEqual(R.oneRmBest(null, 380.4), { lb: 380, tested: false, beaten: false });
  assert.deepEqual(R.oneRmBest({ lb: 0 }, 380.4), { lb: 380, tested: false, beaten: false });
  assert.equal(R.oneRmBest(undefined, 0), null);
});

test('lifts are grouped by type, in library order, with unknown lifts last', () => {
  const group = { Deadlift: 'Back', 'Back Squat': 'Legs', 'Leg Press': 'Legs', 'Flat Barbell Bench Press': 'Chest' };
  const g = R.oneRmGrouped([{ name: 'Deadlift' }, { name: 'Leg Press' }, { name: 'zt custom lift' }, { name: 'Flat Barbell Bench Press' }, { name: 'Back Squat' }], (n) => group[n], ['Chest', 'Back', 'Shoulders', 'Legs']);
  assert.deepEqual(g.map((x) => x.group), ['Chest', 'Back', 'Legs', 'Other lifts']);
  assert.deepEqual(g[2].rows.map((r) => r.name), ['Leg Press', 'Back Squat']);
  assert.deepEqual(R.oneRmGrouped([], () => 'Legs', ['Legs']), []);
});

test('rows: plan lifts first, then anything else with a number, nothing empty', () => {
  const rows = R.oneRmRows(['Deadlift', 'Leg Press'], { Deadlift: { est: 379 }, 'Barbell Curl': { est: 95 } }, { 'Front Squat': { lb: 245, date: '2026-11-02' } });
  assert.deepEqual(rows.map((r) => r.name), ['Deadlift', 'Leg Press', 'Front Squat', 'Barbell Curl']);
  assert.equal(rows[1].inPlan && !rows[1].est && !rows[1].tested, true);
  assert.equal(rows[2].tested.lb, 245); assert.equal(rows[2].inPlan, false);
  assert.deepEqual(R.oneRmRows([], {}, {}), []);
});

console.log(`\n${n} one-rep max tests passed`);
