// Unit tests for micronutrient trends and weak spots. Lifts the pure block out
// of src/App.jsx and runs it under node.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const src = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
const a = src.indexOf('// >>> MICRO TRENDS'), b = src.indexOf('// <<< MICRO TRENDS');
assert.ok(a >= 0 && b > a);
const T = new Function(`${src.slice(a, b)}\nreturn { MICRO_TREND, microTrendDate, microTrendDay, microSuppFor, microWeakSpots, microFoodPicks, microFoodsEaten };`)();
let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log(`ok - ${name}`); };

const targets = { magnesium: { rdv: 400, type: 'target' }, vitaminC: { rdv: 90, type: 'target' }, vitaminD: { rdv: 15, type: 'target' }, sodium: { rdv: 2300, type: 'limit' }, sugar: { rdv: null, type: null } };
const today = '2026-12-15';
// n days back from today, each with one 2000 kcal entry carrying these micros.
const daysOf = (n, micros, from = 0, cal = 2000) => Array.from({ length: n }, (_, i) => ({ date: T.microTrendDate(today, -(i + from)), entries: [{ name: 'Day food', cal, micros }] }));

test('half-logged days and days without nutrient data do not count', () => {
  const day = T.microTrendDay([{ cal: 600, micros: { magnesium: 50 } }], ['magnesium'], 1400);
  assert.equal(day.full, false);
  const noData = T.microTrendDay([{ cal: 1500, micros: { magnesium: 50 } }, { cal: 900 }], ['magnesium'], 1400);
  assert.equal(noData.full, false, 'only 62% of calories have data');
  const ok = T.microTrendDay([{ cal: 1500, micros: { magnesium: 50 } }, { cal: 200 }], ['magnesium'], 1400);
  assert.equal(ok.full, true);
});

test('needs 5 full days in the last 14 before naming weak spots', () => {
  const r = T.microWeakSpots({ days: [...daysOf(4, { magnesium: 100 }), ...daysOf(6, { magnesium: 100 }, 14)], targets, todayStr: today, minKcal: 1400, supps: [] });
  assert.equal(r.full, 4);
  assert.equal(r.spots.length, 0);
});

test('finds low and over, lowest first, and skips nutrients with no target', () => {
  const r = T.microWeakSpots({ days: daysOf(10, { magnesium: 240, vitaminC: 100, vitaminD: 3, sodium: 3400 }), targets, todayStr: today, minKcal: 1400, supps: [] });
  assert.deepEqual(r.spots.map((s) => [s.key, s.level]), [['vitaminD', 'veryLow'], ['magnesium', 'low'], ['sodium', 'over']]);
  assert.equal(r.ok, 1);
  assert.equal(Math.round(r.spots[1].pct * 100), 60);
  assert.equal(r.spots[1].daysUnder, 10);
});

test('a supplement that covers a nutrient moves it last among the lows', () => {
  const supps = [{ name: 'Vitamin D3' }, { name: 'Creatine' }];
  assert.deepEqual(T.microSuppFor(supps, 'vitaminD'), ['Vitamin D3']);
  assert.deepEqual(T.microSuppFor(supps, 'magnesium'), []);
  assert.deepEqual(T.microSuppFor([{ name: 'Daily multivitamin' }], 'zinc'), ['Daily multivitamin']);
  const r = T.microWeakSpots({ days: daysOf(10, { magnesium: 240, vitaminC: 100, vitaminD: 3, sodium: 1000 }), targets, todayStr: today, minKcal: 1400, supps });
  assert.deepEqual(r.spots.map((s) => s.key), ['magnesium', 'vitaminD']);
});

test('trend compares the last 2 weeks with the 4 before', () => {
  const days = [...daysOf(14, { magnesium: 280, vitaminC: 100, vitaminD: 15 }), ...daysOf(28, { magnesium: 120, vitaminC: 100, vitaminD: 15 }, 14)];
  const r = T.microWeakSpots({ days, targets, todayStr: today, minKcal: 1400, supps: [] });
  const mg = r.spots.find((s) => s.key === 'magnesium');
  assert.equal(mg.trend, 'up');
  assert.equal(mg.weeks.length, 8);
  assert.equal(mg.weeks[0], null, 'week 8 back has no logs');
  assert.equal(Math.round(mg.weeks[7] * 100), 70);
});

test('food picks favour what closes several gaps and skip foods heavy in a limit you are over', () => {
  const spots = [{ key: 'magnesium', pct: 0.6, level: 'low', supps: [] }, { key: 'vitaminC', pct: 0.5, level: 'low', supps: [] }, { key: 'sodium', pct: 1.4, level: 'over', supps: [] }];
  const foods = [
    { name: 'Spinach salad', cal: 150, micros: { magnesium: 80, vitaminC: 30 }, n: 3 },
    { name: 'Almonds', cal: 160, micros: { magnesium: 80 }, n: 5 },
    { name: 'Canned soup', cal: 200, micros: { magnesium: 100, vitaminC: 40, sodium: 900 }, n: 2 },
    { name: 'White rice', cal: 200, micros: { magnesium: 10 }, n: 9 },
  ];
  const p = T.microFoodPicks({ spots, foods, targets });
  assert.deepEqual(p.map((x) => x.name), ['Spinach salad', 'Almonds']);
  assert.deepEqual(p[0].helps.map((h) => h.key), ['vitaminC', 'magnesium']);
});

test('foods eaten are counted per name, per serving', () => {
  const days = [
    { date: '2026-12-10', entries: [{ name: 'Greek yogurt × 2', food: 'Greek yogurt', servings: 2, cal: 200, micros: { calcium: 400 } }, { name: 'Mystery', cal: 300 }] },
    { date: '2026-12-11', entries: [{ name: 'Greek yogurt', cal: 100, micros: { calcium: 200 } }] },
  ];
  const f = T.microFoodsEaten(days);
  assert.equal(f.length, 1);
  assert.equal(f[0].n, 2);
  assert.equal(f[0].cal, 100);
  assert.equal(f[0].micros.calcium, 200);
});

test('a nutrient your foods rarely report is no data, not zero', () => {
  const days = daysOf(10, { magnesium: 400, vitaminC: 100, sodium: 1000 }).map((d, i) => (i < 3 ? { ...d, entries: [{ ...d.entries[0], micros: { ...d.entries[0].micros, vitaminD: 2 } }] } : d));
  const r = T.microWeakSpots({ days, targets, todayStr: today, minKcal: 1400, supps: [] });
  assert.deepEqual(r.noData, ['vitaminD']);
  assert.equal(r.spots.length, 0);
});

console.log(`\n${passed} tests passed`);
