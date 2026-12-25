// Tests for steps on Fuel and supplements on Today. The pure code lives in
// src/App.jsx between the DAILY EXTRAS markers. Run with: npm test
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const src = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
const a = src.indexOf('// >>> DAILY EXTRAS'), b = src.indexOf('// <<< DAILY EXTRAS');
assert.ok(a >= 0 && b > a, 'could not find the DAILY EXTRAS block');
const D = new Function(`${src.slice(a, b)}\nreturn { STEPS, STEPS_SHARES, OFF_PHONE, stepsOffPhone, stepsOffKcal, stepsShare, stepsStrideM, stepsKcal, stepsDayCalc, stepsApply, stepsStamp, stepsFlatEq, stepsAverage, stepsAverageDiffers, bmrFloorStatus, suppClean, suppProgress, SUPP_DEFAULT, SKIP, skipMove, skipMissed, skipIsoAdd };`)();

let n = 0;
const test = (name, fn) => { fn(); n++; console.log(`ok ${n} - ${name}`); };
const CM = (6 * 12 + 5) * 2.54; // 6'5"
const near = (x, y, tol, msg) => assert.ok(Math.abs(x - y) <= tol, `${msg}: ${x} vs ${y}`);

test('stride and walking calories follow the standard estimates', () => {
  assert.equal(D.stepsStrideM(CM), 0.81); assert.equal(D.stepsStrideM(null), 0.76);
  // 10,000 flat steps at 227 lb and 6'5": 8.1 km × 103 kg × 0.1 ml/kg/m × 5 kcal/L ≈ 417 kcal
  near(D.stepsKcal(10000, 227, CM), 417, 1, 'flat');
  // a 10% grade multiplies flat walking by (0.1 + 0.18) / 0.1 = 2.8
  near(D.stepsKcal(10000, 227, CM, 10) / D.stepsKcal(10000, 227, CM), 2.8, 0.001, 'incline ratio');
  assert.equal(D.stepsKcal(10000, 227, CM, 40), D.stepsKcal(10000, 227, CM, 15)); // grade capped at 15%
  assert.equal(D.stepsKcal(0, 227, CM), 0); assert.equal(D.stepsKcal(10000, 0, CM), 0);
});

test('a day: the difference from what the targets allow for', () => {
  const flat = D.stepsDayCalc({ steps: 12000 }, 227, CM, 7500);
  assert.equal(flat.ready, true); assert.equal(flat.steps, 12000); assert.equal(flat.inclineSteps, 0);
  assert.equal(flat.kcal, 500); assert.equal(flat.baseKcal, 313); assert.equal(flat.extra, 188); // 500.4 − 312.8, rounded once at the end assert.equal(flat.miles, 6);
  const low = D.stepsDayCalc({ steps: '4000' }, 227, CM, 7500);
  assert.equal(low.extra, -146); // fewer steps than the targets allow for
  // 3,000 of 12,000 steps at 12%: only those steps cost more
  const inc = D.stepsDayCalc({ steps: 12000, incline: true, grade: 12, inclineSteps: 3000 }, 227, CM, 7500);
  assert.equal(inc.inclineSteps, 3000); assert.equal(inc.grade, 12); assert.equal(inc.inclineExtra, 270); assert.equal(inc.extra, flat.extra + 270);
  // incline steps left blank means all of them; more than the total is capped; a 0% grade is flat
  assert.equal(D.stepsDayCalc({ steps: 5000, incline: true, grade: 10, inclineSteps: '' }, 227, CM).inclineSteps, 5000);
  assert.equal(D.stepsDayCalc({ steps: 5000, incline: true, grade: 10, inclineSteps: 9000 }, 227, CM).inclineSteps, 5000);
  assert.equal(D.stepsDayCalc({ steps: 5000, incline: true, grade: 0 }, 227, CM).inclineExtra, 0);
  assert.equal(D.stepsDayCalc({ steps: 5000, incline: false, grade: 10 }, 227, CM).inclineExtra, 0);
  // nothing logged, or no weight to work from
  assert.equal(D.stepsDayCalc(null, 227, CM), null); assert.equal(D.stepsDayCalc({ steps: '' }, 227, CM), null);
  assert.deepEqual(D.stepsDayCalc({ steps: 8000 }, null, CM), { ready: false, steps: 8000 });
});

test('cardio without your phone adds its own distance and calories', () => {
  // 45 min at 3.2 mph = 2.4 mi = 3,862 m; at 12%: (0.1 + 0.216) × 3862 × 102.97 kg / 1000 × 5 ≈ 628 kcal
  const off = { on: true, mins: 45, mph: 3.2, grade: 12 };
  near(D.stepsOffKcal(off, 227), 628.3, 1, 'treadmill kcal');
  const day = D.stepsDayCalc({ steps: 9000, offPhone: off }, 227, CM, 7500);
  const plain = D.stepsDayCalc({ steps: 9000 }, 227, CM, 7500);
  assert.equal(day.offKcal, 628); assert.equal(day.offMiles, 2.4);
  assert.ok(Math.abs(day.extra - (plain.extra + 628)) <= 1); assert.ok(Math.abs(day.miles - (plain.miles + 2.4)) <= 0.1);
  // off is off; no speed counts nothing; only treadmill logged still counts
  assert.equal(D.stepsDayCalc({ steps: 9000, offPhone: { ...off, on: false } }, 227, CM, 7500).offKcal, 0);
  assert.equal(D.stepsOffPhone({ mins: 30, mph: '' }), null);
  assert.equal(D.stepsDayCalc({ offPhone: off }, 227, CM, 7500).offKcal, 628);
  // the walking equation stops at 4.5 mph
  assert.equal(D.stepsOffPhone({ mins: 10, mph: 7 }).mph, 4.5);
});

test('eating it back moves carbs; banking it leaves the target alone', () => {
  const t = { cal: 2400, protein: 215, carbs: 220, fat: 70 };
  const up = D.stepsApply(t, { ready: true, extra: 187 }, 'eat');
  assert.deepEqual(up, { cal: 2588, protein: 215, carbs: 267, fat: 70, fromSteps: 188 }); // whole grams of carbs, so the calories follow them
  assert.equal(D.stepsApply(t, { ready: true, extra: 187 }, 'bank'), t);
  const down = D.stepsApply(t, { ready: true, extra: -146 }, 'eat');
  assert.equal(down.carbs, 184); assert.equal(down.cal, 2256); assert.equal(down.fromSteps, -144);
  assert.equal(D.stepsApply({ cal: 1000, carbs: 10 }, { ready: true, extra: -400 }, 'eat').carbs, 0); // never below zero carbs
  assert.equal(D.stepsApply(t, { ready: true, extra: 0 }, 'eat'), t); assert.equal(D.stepsApply(t, null, 'eat'), t); assert.equal(D.stepsApply(t, { ready: false }, 'eat'), t);
});

test('eating back part of it: a share of the difference goes on carbs', () => {
  const t = { cal: 2400, protein: 215, carbs: 220, fat: 70 };
  assert.equal(D.stepsShare(null), 0); assert.equal(D.stepsShare({ use: 'bank' }), 0);
  assert.equal(D.stepsShare({ steps: 9000 }), 1); assert.equal(D.stepsShare({ use: 'eat' }), 1); // older entries: all of it
  assert.equal(D.stepsShare({ use: 'eat', pct: 50 }), 0.5); assert.equal(D.stepsShare({ use: 'eat', pct: 250 }), 1);
  const half = D.stepsApply(t, { ready: true, extra: 400 }, 'eat', 0.5);
  assert.equal(half.carbs, 270); assert.equal(half.cal, 2600); assert.equal(half.fromSteps, 200); assert.equal(half.protein, 215); assert.equal(half.fat, 70);
  const qDown = D.stepsApply(t, { ready: true, extra: -400 }, 'eat', 0.25);
  assert.equal(qDown.carbs, 195); assert.equal(qDown.fromSteps, -100);
  assert.equal(D.stepsApply(t, { ready: true, extra: 400 }, 'eat', 0), t);
  assert.equal(D.stepsApply(t, { ready: true, extra: 4 }, 'eat', 0.25), t); // under a gram: no change
  assert.deepEqual(D.STEPS_SHARES, [0, 25, 50, 75, 100]);
});

test('supplements: tidy list and a daily count', () => {
  const list = D.suppClean([{ id: 'a', name: ' Creatine ', dose: '5 g' }, { id: 'a', name: 'Dup' }, { id: 'b', name: '' }, { id: 'c', name: 'Vitamin D', dose: '' }, null]);
  assert.deepEqual(list, [{ id: 'a', name: 'Creatine', dose: '5 g' }, { id: 'c', name: 'Vitamin D', dose: '' }]);
  assert.deepEqual(D.suppProgress(list, { a: true }), { n: 1, total: 2, all: false });
  assert.deepEqual(D.suppProgress(list, { a: true, c: true, gone: true }), { n: 2, total: 2, all: true });
  assert.deepEqual(D.suppProgress([], {}), { n: 0, total: 0, all: false });
  assert.deepEqual(D.suppClean(D.SUPP_DEFAULT), D.SUPP_DEFAULT);
});

test("can't train today and missed workouts: where the session goes", () => {
  // today's session moves to tomorrow, and the cycle is anchored there
  assert.deepEqual(D.skipMove('2026-12-02', '2026-12-02', 3), { to: '2026-12-03', anchor: { date: '2026-12-03', scheduleDay: 3 } });
  // a session already past moves to today, not to the day after it
  assert.deepEqual(D.skipMove('2026-11-30', '2026-12-02', 1), { to: '2026-12-02', anchor: { date: '2026-12-02', scheduleDay: 1 } });
  assert.equal(D.skipMove('2026-12-31', '2026-12-31', 7).to, '2027-01-01');
  // the latest training day that never happened; rest days are passed over
  const row = (date, o) => ({ date, day: 1, name: 'Upper A', type: 'lift', logged: false, skipped: false, tracked: true, ...o });
  assert.deepEqual(D.skipMissed([row('2026-12-01', { type: 'rest' }), row('2026-11-30', { day: 6, name: 'Legs' }), row('2026-11-29')]), { date: '2026-11-30', day: 6, name: 'Legs' });
  // nothing missed when the day before was trained, or the days are already handled, or before you started
  assert.equal(D.skipMissed([row('2026-12-01', { logged: true }), row('2026-11-30')]), null);
  assert.deepEqual(D.skipMissed([row('2026-12-01', { skipped: true }), row('2026-11-30', { name: 'Pull' })]).name, 'Pull');
  assert.equal(D.skipMissed([row('2026-12-01', { tracked: false })]), null);
  assert.equal(D.skipMissed([]), null); assert.equal(D.skipMissed(null), null);
  assert.equal(D.SKIP.lookBack, 7);
});

test('BMR floor: nothing logged, still going, finished under, above', () => {
  assert.equal(D.bmrFloorStatus(0, 2100, false).text, 'Nothing logged yet');
  assert.equal(D.bmrFloorStatus(0, 2100, true).kind, 'none');
  assert.deepEqual(D.bmrFloorStatus(900, 2100, false), { kind: 'togo', text: '1,200 kcal to go' });
  assert.equal(D.bmrFloorStatus(900, 2100, true).kind, 'below');
  assert.equal(D.bmrFloorStatus(2100, 2100, false).kind, 'above');
  assert.equal(D.bmrFloorStatus(900, null, true), null);
});
test('new days eat back half of a positive difference; saved choices stay', () => {
  const day = D.stepsStamp(null, { steps: '12000' });
  assert.equal(D.stepsShare(day, 187), 0.5); assert.equal(D.stepsShare(day, -146), 1);
  assert.equal(D.stepsShare({ ...day, pct: 100, use: 'eat' }, 187), 1); assert.equal(D.stepsShare({ ...day, pct: 0, use: 'bank' }, 187), 0);
  assert.equal(D.stepsShare(D.stepsStamp({ steps: 9000 }, { steps: 9500 }), 187), 1); // a day logged before the change
  assert.equal(D.stepsStamp(day, { ...day, steps: '' }).auto, 50);
});
test('the parts on screen always add up, and miles are split', () => {
  const off = { on: true, mins: 45, mph: 3.2, grade: 12 };
  for (const steps of [0, 1, 3333, 9000, 12345]) for (const base of [0, 7500, 9999]) {
    const c = D.stepsDayCalc({ steps, offPhone: off }, 227, CM, base);
    assert.equal(c.phoneKcal + c.offKcal - c.sumBase, c.extra);
  }
  const c = D.stepsDayCalc({ steps: 9000, offPhone: off }, 227, CM, 7500);
  assert.equal(c.offMiles, 2.4); near(c.phoneMiles, 9000 * 0.81 / 1609.34, 0.06, 'phone miles');
});
test('baseline average: 10+ of the last 21 days, incline and treadmill as flat steps', () => {
  const days = (n, e) => Object.fromEntries(Array.from({ length: n }, (_, i) => [D.skipIsoAdd('2026-12-25', -(i + 1)), e]));
  assert.equal(D.stepsAverage(days(9, { steps: 10000 }), '2026-12-25', CM).ready, false);
  assert.deepEqual(D.stepsAverage(days(10, { steps: 10000 }), '2026-12-25', CM), { days: 10, need: 10, ready: true, steps: 10000 });
  assert.equal(D.stepsAverage({ ...days(10, { steps: 10000 }), '2026-12-25': { steps: 90000 } }, '2026-12-25', CM).steps, 10000); // today isn't over
  assert.equal(D.stepsAverage(days(30, { steps: 10000 }), '2026-12-25', CM).days, 21);
  near(D.stepsFlatEq({ steps: 10000, incline: true, grade: 10, inclineSteps: 5000 }, CM), 5000 + 5000 * 2.8, 1, 'incline');
  const off = { on: true, mins: 45, mph: 3.2, grade: 12 };
  near(D.stepsFlatEq({ steps: 1000, offPhone: off }, CM), 1000 + D.stepsOffKcal(off, 227) / D.stepsKcal(1, 227, CM), 1, 'treadmill');
  assert.equal(D.stepsAverageDiffers({ ready: true, steps: 7600 }, 7500), false); assert.equal(D.stepsAverageDiffers({ ready: true, steps: 9000 }, 7500), true);
  assert.equal(D.stepsAverageDiffers({ ready: false, steps: 9000 }, 7500), false);
});
console.log(`\n${n} daily extras tests passed`);
