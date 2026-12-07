// Tests for the weekly calorie check and branded-food matching. The pure code
// lives in src/App.jsx between the CALORIE CHECK and BRAND MATCH markers.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const src = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
const lift = (name) => { const a = src.indexOf(`// >>> ${name}`), b = src.indexOf(`// <<< ${name}`); assert.ok(a >= 0 && b > a, `no ${name} block`); return src.slice(a, b); };
const C = new Function(`${lift('CALORIE CHECK')}\n${lift('BRAND MATCH')}\nreturn { calorieCheck, calCheckWeek, brandMatchPick, brandApplyMatch, brandUse, brandTotals, labelFood };`)();

let n = 0;
const test = (name, fn) => { fn(); n++; console.log(`ok ${n} - ${name}`); };
const day = (d) => `2026-12-${String(d).padStart(2, '0')}`;
const macros = { lift: { cal: 2500, protein: 215, carbs: 250, fat: 70 }, cardio: { cal: 2300, protein: 205, carbs: 200, fat: 72 }, rest: { cal: 2300, protein: 205, carbs: 200, fat: 72 } };
const types = ['lift', 'lift', 'cardio', 'lift', 'rest', 'lift', 'rest'];
const intakeAll = (cal, from = 1, to = 20) => Object.fromEntries(Array.from({ length: to - from + 1 }, (_, i) => [day(from + i), cal]));
const base = { macros, types, lossMin: 1, lossMax: 1.5, phase: 'cut', todayStr: day(21), bmr: 2000 };

test('the week starts on Sunday', () => {
  assert.equal(C.calCheckWeek('2026-12-07'), '2026-12-06');
  assert.equal(C.calCheckWeek('2026-12-06'), '2026-12-06');
  assert.equal(C.calCheckWeek('2026-12-12'), '2026-12-06');
});

test('not enough data says why', () => {
  assert.match(C.calorieCheck({ ...base, weights: [{ date: day(1), weight: 227 }], intake: intakeAll(2400) }).reason, /4 weigh-ins/);
  const close = [3, 5, 7, 9].map((d) => ({ date: day(d), weight: 227 }));
  assert.match(C.calorieCheck({ ...base, weights: close, intake: intakeAll(2400) }).reason, /cover 14 days/);
  const ok = [1, 7, 14, 20].map((d) => ({ date: day(d), weight: 227 }));
  assert.match(C.calorieCheck({ ...base, weights: ok, intake: intakeAll(2400, 1, 5) }).reason, /10 days of logged food/);
  assert.match(C.calorieCheck({ ...base, phase: 'bulk', weights: ok, intake: intakeAll(2400) }).reason, /bulk/);
});

test('losing too slowly suggests a capped cut, carbs take it', () => {
  // 0.5 lb a week on 2,400 → maintenance 2,650; goal 1.25 lb → 2,025; targets average ~2,414.
  const w = [1, 6, 11, 16, 20].map((d) => ({ date: day(d), weight: 227 - (d - 1) * (0.5 / 7) }));
  const r = C.calorieCheck({ ...base, weights: w, intake: intakeAll(2400) });
  assert.equal(r.ready, true);
  assert.equal(r.trend.perWeek, -0.5);
  assert.equal(r.food.avg, 2400);
  assert.equal(r.fromTrend, 250);
  assert.equal(r.maintenance, 2650);
  assert.equal(r.goal.deficit, 625);
  assert.equal(r.wantAvg, 2025);
  assert.equal(r.currentAvg, 2414);
  assert.equal(r.capped, true);
  assert.equal(r.suggest.delta, -150);
  assert.equal(r.suggest.macros.lift.cal, 2350);
  assert.equal(r.suggest.macros.lift.carbs, 213);
  assert.equal(r.suggest.macros.lift.protein, 215);
  assert.equal(r.suggest.macros.rest.fat, 72);
});

test('on track means no change; today\'s food is left out', () => {
  // 1.25 lb a week on 2,414 → wants 2,414.
  const w = [1, 6, 11, 16, 20].map((d) => ({ date: day(d), weight: 227 - (d - 1) * (1.25 / 7) }));
  const r = C.calorieCheck({ ...base, weights: w, intake: { ...intakeAll(2414), [day(21)]: 9000 } });
  assert.equal(r.food.avg, 2414);
  assert.equal(r.suggest, null);
});

test('losing too fast suggests eating more; BMR floors a cut', () => {
  const fast = [1, 6, 11, 16, 20].map((d) => ({ date: day(d), weight: 227 - (d - 1) * (2.5 / 7) }));
  assert.equal(C.calorieCheck({ ...base, weights: fast, intake: intakeAll(2386) }).suggest.delta, 150);
  const slow = [1, 6, 11, 16, 20].map((d) => ({ date: day(d), weight: 227 }));
  const r = C.calorieCheck({ ...base, bmr: 2240, weights: slow, intake: intakeAll(2400) });
  assert.equal(r.floored, true);
  assert.equal(r.suggest.delta, -60);
  assert.equal(C.calorieCheck({ ...base, bmr: 2300, weights: slow, intake: intakeAll(2400) }).suggest, null);
});

test('noisy weigh-ins are not trusted', () => {
  const w = [1, 5, 9, 13, 17, 20].map((d, i) => ({ date: day(d), weight: 227 + (i % 2 ? 4 : -4) }));
  const r = C.calorieCheck({ ...base, weights: w, intake: intakeAll(2400) });
  assert.equal(r.ready, false);
  assert.match(r.reason, /bounce/);
});

test('maintain aims for no loss', () => {
  const w = [1, 6, 11, 16, 20].map((d) => ({ date: day(d), weight: 227 }));
  const r = C.calorieCheck({ ...base, phase: 'maintain', weights: w, intake: intakeAll(2386) });
  assert.equal(r.goal.deficit, 0);
  assert.equal(r.suggest, null);
});

const results = [
  { name: 'Danone Vanilla Yogurt', cal: 140, protein: 5, carbs: 20, fat: 3, serving: '150 g' },
  { name: 'Chobani Greek Yogurt Vanilla', cal: 120, protein: 12, carbs: 13, fat: 0, serving: '1 container (150 g)' },
  { name: 'Chobani Oat Milk', cal: 120, protein: 3, carbs: 16, fat: 5, serving: '240 ml' },
];
test('matching needs the brand and most of the product words', () => {
  assert.equal(C.brandMatchPick({ brand: 'Chobani', product: 'Vanilla Greek Yogurt' }, results).name, 'Chobani Greek Yogurt Vanilla');
  assert.equal(C.brandMatchPick({ brand: 'Fage', product: 'Vanilla Greek Yogurt' }, results), null);
  assert.equal(C.brandMatchPick({ brand: '', product: 'yogurt' }, results), null);
  assert.equal(C.brandMatchPick({ brand: 'Chobani', product: 'Strawberry Smoothie Drink' }, results), null);
});

test('a match swaps in label numbers times servings, and can swap back', () => {
  const it = { name: 'Vanilla yogurt', grams: 150, cal: 150, protein: 15, carbs: 18, fat: 3, brand: 'Chobani', product: 'Vanilla Greek Yogurt', servings: 2 };
  const m = C.brandApplyMatch(it, results[1]);
  assert.deepEqual([m.cal, m.protein, m.carbs, m.fat], [240, 24, 26, 0]);
  assert.equal(m.matched.using, 'label');
  const back = C.brandUse(m, 'ai');
  assert.deepEqual([back.cal, back.protein], [150, 15]);
  assert.equal(C.brandUse(back, 'label').cal, 240);
  assert.deepEqual(C.brandTotals([m, { cal: 100, protein: 1, carbs: 2, fat: 3 }]), { cal: 340, protein: 25, carbs: 28, fat: 3 });
});

test('a read label becomes a saved food of one serving', () => {
  assert.equal(C.labelFood(null, 'Bar'), null);
  assert.equal(C.labelFood({ serving: '1 bar', cal: 200 }, '  '), null);
  const f = C.labelFood({ serving: '1 bar (60 g)', cal: 200, protein: 20.04, carbs: 22, fat: 7 }, ' Quest Bar ', { fiber: 14, sodium: 0 }, 400);
  assert.deepEqual(f, { name: 'Quest Bar', serving: '1 bar (60 g)', cal: 200, protein: 20, carbs: 22, fat: 7, micros: { fiber: 7 } });
});

console.log(`\n${n} tests passed`);
