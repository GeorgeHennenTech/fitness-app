// Unit tests for written set schemes. The pure code lives in src/App.jsx
// inside the PLAN BUILDER markers. Run with: npm test
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const src = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
const a = src.indexOf('// >>> PLAN BUILDER'), b = src.indexOf('// <<< PLAN BUILDER');
const S = new Function(`${src.slice(a, b)}\nreturn { schemeHeavyBackoff, schemeClean, schemeTotalSets, schemeSummary, schemeRuleText, schemeSets, schemeWorkWeight, schemePlan, schemeRestText, planClean, planExerciseLine, planRampApply };`)();

let n = 0;
const test = (name, fn) => { fn(); n++; console.log(`ok ${n} - ${name}`); };
const HB = S.schemeClean(S.schemeHeavyBackoff());
const day = (...sets) => [{ date: '2026-12-01', sets: sets.map(([weight, reps]) => ({ weight: String(weight), reps: String(reps) })) }];

test('the heavy and back-off example reads back the way it was written', () => {
  assert.equal(S.schemeTotalSets(HB), 4);
  assert.equal(S.schemeSummary(HB), '3 warm-ups · 2 × 3-5 · 2 × 6-8 at 87.5%');
  assert.equal(S.schemeRuleText(HB), 'If you hit 5 reps on both heavy sets, add 5 lb next time.');
  assert.deepEqual(S.schemeSets(HB).map((s) => [s.label, s.reps, s.repMin, s.repMax, s.rest]), [['Heavy 1', '3-5', 3, 5, 180], ['Heavy 2', '3-5', 3, 5, 180], ['Lighter 1', '6-8', 6, 8, 180], ['Lighter 2', '6-8', 6, 8, 180]]);
  assert.equal(S.schemeRestText(180), '3:00'); assert.equal(S.schemeRestText(90), '1:30');
});

test('first session: no weight yet, so it says how to find one', () => {
  const p = S.schemePlan(HB, [], 0);
  assert.equal(p.top, null); assert.equal(p.change, 'first');
  assert.equal(p.why, 'First time: find a weight you can lift for 3-5 reps (stop 1-2 reps short of failure), and log it.');
  assert.ok(p.sets.every((s) => s.weight === null)); assert.equal(p.warmups.length, 3); assert.equal(p.warmups[0].bar, true);
});

test('the bump rule: add weight only when every heavy set hits the top', () => {
  const up = S.schemePlan(HB, day([225, 5], [225, 5], [195, 8], [195, 7]), 0);
  assert.equal(up.top, 230); assert.equal(up.change, 'up'); assert.equal(up.why, 'You hit 5 on both sets at 225 lb last time, so add 5 lb.');
  const same = S.schemePlan(HB, day([225, 5], [225, 4], [195, 8], [195, 8]), 0);
  assert.equal(same.top, 225); assert.equal(same.change, 'same'); assert.equal(same.why, 'Stay at 225 lb until both sets hit 5 (last time: 5, 4).');
  // the lighter sets do not count toward the rule, and only one heavy set logged is not enough
  assert.equal(S.schemePlan(HB, day([225, 5]), 0).change, 'same');
  // only the newest session counts
  assert.equal(S.schemePlan(HB, [...day([225, 3], [225, 3]), ...day([225, 5], [225, 5])], 0).top, 225);
});

test('lighter sets are a percentage of today\'s heavy weight, rounded', () => {
  const p = S.schemePlan(HB, day([225, 5], [225, 5]), 0);
  assert.deepEqual(p.sets.map((s) => s.weight), [230, 230, 200, 200]); // 230 x 87.5% = 201.25 → 200
  const fine = S.schemePlan({ ...HB, round: 2.5 }, day([225, 5], [225, 5]), 0);
  assert.deepEqual(fine.sets.map((s) => s.weight), [230, 230, 202.5, 202.5]);
});

test('warm-ups build from the empty bar toward the heavy weight', () => {
  const p = S.schemePlan(HB, day([225, 4], [225, 4]), 0);
  assert.deepEqual(p.warmups.map((w) => [w.weight, w.reps]), [[45, 10], [135, 5], [180, 3]]);
  assert.deepEqual(S.schemePlan({ ...HB, warmups: 0 }, day([225, 4], [225, 4]), 0).warmups, []);
  // a light lift never warms up heavier than the work
  const light = S.schemePlan(HB, day([50, 4], [50, 4]), 0);
  assert.ok(light.warmups.every((w) => w.weight <= 50 && w.weight >= 45));
});

test('percent of 1RM: weights come from the max, and say so when there is none', () => {
  const sc = S.schemeClean({ warmups: 2, groups: [{ name: 'Top', sets: 3, reps: '5', basis: 'pct1rm', pct: 80, rest: 180 }, { name: 'Volume', sets: 2, reps: '8', basis: 'pct1rm', pct: 65, rest: 120 }, { name: 'Pump', sets: 1, reps: '12-15', basis: 'pcttop', pct: 70 }] });
  const p = S.schemePlan(sc, day([200, 5]), 300);
  assert.deepEqual(p.sets.map((s) => s.weight), [240, 240, 240, 195, 195, 170]); // 80% and 65% of 300; 70% of 240 = 168 → 170
  assert.equal(p.change, '1rm'); assert.equal(p.why, '80% of your 300 lb 1RM.');
  assert.equal(S.schemeSummary(sc), '2 warm-ups · 3 × 5 at 80% of 1RM · 2 × 8 at 65% of 1RM · 1 × 12-15 at 70%');
  assert.ok(/follow your 1RM/.test(S.schemeRuleText(sc)));
  const none = S.schemePlan(sc, [], 0);
  assert.equal(none.change, 'need1rm'); assert.equal(none.top, null); assert.ok(none.sets.every((s) => s.weight === null));
});

test('taking weight off is optional and needs every set to miss the bottom', () => {
  const sc = S.schemeClean({ ...S.schemeHeavyBackoff(), drop: 10 });
  assert.equal(S.schemeRuleText(sc), 'If you hit 5 reps on both heavy sets, add 5 lb next time. If every one falls short of 3, take off 10 lb.');
  const down = S.schemePlan(sc, day([225, 2], [225, 2]), 0);
  assert.equal(down.top, 215); assert.equal(down.change, 'down');
  assert.equal(S.schemePlan(sc, day([225, 3], [225, 2]), 0).top, 225);
  assert.equal(S.schemePlan(HB, day([225, 2], [225, 2]), 0).top, 225); // drop is 0 in the example
});

test('cleaning: bad groups go, limits hold, the first group anchors the rest', () => {
  assert.equal(S.schemeClean(null), null); assert.equal(S.schemeClean({ groups: [] }), null); assert.equal(S.schemeClean({ groups: [{ sets: 2, reps: 'AMRAP' }] }), null);
  const c = S.schemeClean({ warmups: 9, add: 'x', round: 3, groups: [{ sets: 99, reps: '3 to 5', basis: 'pcttop', pct: 90 }, { reps: 'max' }, { name: ' Back-off ', sets: 2, reps: '8', basis: 'work', pct: 500 }] });
  assert.equal(c.warmups, 5); assert.equal(c.add, 5); assert.equal(c.round, 5); assert.equal(c.groups.length, 2);
  assert.deepEqual(c.groups[0], { name: 'Main', sets: 10, reps: '3-5', basis: 'work', pct: 100, rest: 120, effort: '' });
  assert.equal(c.groups[1].name, 'Back-off'); assert.equal(c.groups[1].basis, 'pcttop'); assert.equal(c.groups[1].pct, 120);
  assert.equal(S.schemeRuleText(S.schemeClean({ add: 0, groups: [{ sets: 1, reps: '5' }] })), 'The weight stays where you set it.');
});

test('a plan with a scheme: sets and reps come from it, it is logged, and it does not ramp', () => {
  const plan = S.planClean({ 1: { name: 'Push', type: 'lift', blocks: [{ name: 'Warm-Up', exercises: [{ name: 'Flat Barbell Bench Press', sets: 9, reps: '99', track: false, ramp: { to: 12, weeks: 4 }, scheme: S.schemeHeavyBackoff() }] }] } }, () => false, '2026-12-01');
  const e = plan[1].blocks[0].exercises[0];
  assert.equal(e.sets, 4); assert.equal(e.reps, '3-5'); assert.equal(e.repMin, 3); assert.equal(e.repMax, 5);
  assert.equal(e.track, true); assert.equal(e.progression, 5); assert.equal(e.ramp, undefined);
  assert.deepEqual(e.scheme, HB);
  assert.equal(S.planExerciseLine(e), '3 warm-ups · 2 × 3-5 · 2 × 6-8 at 87.5%');
  assert.equal(S.planRampApply(plan, '2027-06-01'), plan);
  // a broken scheme is dropped and the exercise goes back to plain sets and reps
  const plain = S.planClean({ 1: { name: 'Push', type: 'lift', blocks: [{ name: 'Main', exercises: [{ name: 'Dips', sets: 3, reps: '8-10', scheme: { groups: [] } }] }] } }, () => false, '2026-12-01')[1].blocks[0].exercises[0];
  assert.equal(plain.scheme, undefined); assert.equal(plain.sets, 3);
});

console.log(`\n${n} lift scheme tests passed`);
