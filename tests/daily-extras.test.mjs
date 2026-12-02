// Tests for steps on Fuel and supplements on Today. The pure code lives in
// src/App.jsx between the DAILY EXTRAS markers. Run with: npm test
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const src = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
const a = src.indexOf('// >>> DAILY EXTRAS'), b = src.indexOf('// <<< DAILY EXTRAS');
assert.ok(a >= 0 && b > a, 'could not find the DAILY EXTRAS block');
const D = new Function(`${src.slice(a, b)}\nreturn { STEPS, stepsStrideM, stepsKcal, stepsDayCalc, stepsApply, suppClean, suppProgress, SUPP_DEFAULT };`)();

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

test('supplements: tidy list and a daily count', () => {
  const list = D.suppClean([{ id: 'a', name: ' Creatine ', dose: '5 g' }, { id: 'a', name: 'Dup' }, { id: 'b', name: '' }, { id: 'c', name: 'Vitamin D', dose: '' }, null]);
  assert.deepEqual(list, [{ id: 'a', name: 'Creatine', dose: '5 g' }, { id: 'c', name: 'Vitamin D', dose: '' }]);
  assert.deepEqual(D.suppProgress(list, { a: true }), { n: 1, total: 2, all: false });
  assert.deepEqual(D.suppProgress(list, { a: true, c: true, gone: true }), { n: 2, total: 2, all: true });
  assert.deepEqual(D.suppProgress([], {}), { n: 0, total: 0, all: false });
  assert.deepEqual(D.suppClean(D.SUPP_DEFAULT), D.SUPP_DEFAULT);
});

console.log(`\n${n} daily extras tests passed`);
