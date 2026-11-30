// Unit tests for the Body tab helpers. The pure blocks live in src/App.jsx
// between the BODY EXTRAS and ONE REP MAX markers. Run with: npm test
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const src = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
const cut = (m) => { const a = src.indexOf('// >>> ' + m), b = src.indexOf('// <<< ' + m); assert.ok(a >= 0 && b > a, m); return src.slice(a, b); };
const B = new Function(`${cut('BODY EXTRAS')}\nreturn { goalMilestones, tapeSummary, underTargetMuscles };`)();
const R = new Function(`${cut('ONE REP MAX')}\nreturn { oneRmSeries };`)();
const addDays = (d, n) => { const x = new Date(d + 'T12:00:00'); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };

let n = 0;
const test = (name, fn) => { fn(); n++; console.log(`ok ${n} - ${name}`); };

test('milestones are four even steps from baseline to target, with dates at the goal pace', () => {
  const goals = { baseline: 227.4, target: 200, weeklyLossMin: 1, weeklyLossMax: 1.5 };
  const m = B.goalMilestones(goals, 215, '2026-11-30', addDays);
  assert.deepEqual(m.map((x) => x.weight), [220.6, 213.7, 206.9, 200]);
  assert.deepEqual(m.map((x) => x.hit), [true, false, false, false]);
  assert.equal(m[0].eta, null);
  assert.equal(m[1].eta, addDays('2026-11-30', Math.round((1.3 / 1.25) * 7))); // 1.3 lb to go at 1.25 lb a week
  assert.equal(m[3].eta, addDays('2026-11-30', 84));                              // 15 lb at 1.25 lb a week is 12 weeks
  // No weigh-in yet: nothing is hit, and dates run from the baseline.
  assert.deepEqual(B.goalMilestones(goals, null, '2026-11-30', addDays).map((x) => x.hit), [false, false, false, false]);
  // A gaining goal works the other way round.
  assert.deepEqual(B.goalMilestones({ baseline: 160, target: 180, weeklyLossMin: 0.5, weeklyLossMax: 0.5 }, 171, '2026-11-30', addDays).map((x) => x.hit), [true, true, false, false]);
  assert.equal(B.goalMilestones({ baseline: 200, target: 200 }, 200, '2026-11-30', addDays).length, 0);
  assert.equal(B.goalMilestones({ baseline: 227.4, target: 200 }, 215, '2026-11-30', addDays)[3].eta, null); // no pace set, no date
  assert.deepEqual(B.goalMilestones(null, 200, '2026-11-30', addDays), []);
});

test('tape measurements: newest value and change since the first, per field', () => {
  const rows = B.tapeSummary([{ date: '2026-11-20', weight: 224, waist: '37.5' }, { date: '2026-10-01', weight: 227, waist: '38.5', arm: '15' }, { date: '2026-11-05', weight: 225 }, { date: '2026-11-28', waist: 37 }]);
  assert.deepEqual(rows.map((r) => r.key), ['waist', 'arm']);
  const w = rows[0];
  assert.equal(w.latest, 37); assert.equal(w.latestDate, '2026-11-28'); assert.equal(w.first, 38.5); assert.equal(w.change, -1.5); assert.equal(w.series.length, 3);
  assert.equal(rows[1].change, null); // one measurement, no change yet
  assert.deepEqual(B.tapeSummary([]), []); assert.deepEqual(B.tapeSummary(undefined), []);
});

test('the most under-target muscles come first, and ones at their minimum are left out', () => {
  const targets = { chest: { min: 10, max: 20 }, lats: { min: 10, max: 20 }, calves: { min: 6, max: 16 }, forearms: { min: 0, max: 16 }, quads: { min: 8, max: 20 } };
  const u = B.underTargetMuscles({ chest: 4, lats: 10, calves: 5.5, quads: 0 }, targets);
  assert.deepEqual(u.map((x) => x.muscle), ['quads', 'chest', 'calves']);
  assert.deepEqual(u[1], { muscle: 'chest', sets: 4, min: 10, short: 6 });
  assert.equal(B.underTargetMuscles({}, targets, 2).length, 2);
  assert.deepEqual(B.underTargetMuscles({ chest: 12, lats: 11, calves: 6, quads: 9 }, targets), []);
});

test('strength trend: best estimate per day, oldest first', () => {
  const s = R.oneRmSeries([
    { date: '2026-11-17', entry: { sets: { Deadlift: [{ weight: '325', reps: '5' }] } } },
    { date: '2026-11-10', entry: { sets: { Deadlift: [{ weight: '315', reps: '5' }, { weight: '335', reps: '3' }], 'Calf Raises': [{ weight: '90', reps: '20' }] } } },
  ]);
  assert.deepEqual(Object.keys(s), ['Deadlift']);
  assert.deepEqual(s.Deadlift, [{ date: '2026-11-10', value: 369 }, { date: '2026-11-17', value: 379 }]);
  assert.deepEqual(R.oneRmSeries([]), {});
});

console.log(`\n${n} body tests passed`);
