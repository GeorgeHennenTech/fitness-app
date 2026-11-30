// Unit tests for the meal prep guide. The pure block lives in src/App.jsx
// between the PREP GUIDE markers. Run with: npm test
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const src = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
const a = src.indexOf('// >>> PREP GUIDE'), b = src.indexOf('// <<< PREP GUIDE');
assert.ok(a >= 0 && b > a, 'could not find the PREP GUIDE block');
const { PREP_GUIDE, PREP_SOURCES, PREP_RECIPES, prepGuideSort, prepServings, prepRangeText } =
  new Function(`${src.slice(a, b)}\nreturn { PREP_GUIDE, PREP_SOURCES, PREP_RECIPES, prepGuideSort, prepServings, prepRangeText };`)();
// The Meals engine, for the food table and the macro maths.
const ea = src.indexOf('// >>> MEAL TREE ENGINE'), eb = src.indexOf('// <<< MEAL TREE ENGINE');
const eng = new Function(`${src.slice(ea, eb)}\nreturn { parseFoodsCsv, mealFoodIndex, mealMacros, MEAL_DISH_TYPES, mealYield };`)();
const ix = eng.mealFoodIndex(eng.parseFoodsCsv(readFileSync(new URL('../src/data/foods.csv', import.meta.url), 'utf8')));

let n = 0;
const test = (name, fn) => { fn(); n++; console.log(`ok ${n} - ${name}`); };
const by = (id) => PREP_GUIDE.find((x) => x.id === id);

test('every row is well formed and names its source', () => {
  assert.equal(new Set(PREP_GUIDE.map((x) => x.id)).size, PREP_GUIDE.length);
  for (const x of PREP_GUIDE) {
    assert.ok(x.name && PREP_SOURCES[x.src]?.url.startsWith('https://'), x.id);
    assert.ok(x.fridge[0] >= 1 && x.fridge[0] <= x.fridge[1], x.id);
    assert.ok(x.freezer === null || (x.freezer[0] >= 1 && x.freezer[0] <= x.freezer[1]), x.id);
    if (x.src === 'rule') { assert.deepEqual(x.fridge, [3, 4], x.id); assert.deepEqual(x.freezer, [3, 4], x.id); }
  }
});

test('the rows read from the FoodSafety.gov chart match it', () => {
  assert.deepEqual([by('eggs').fridge, by('eggs').freezer], [[7, 7], null]);
  assert.deepEqual([by('sausage').fridge, by('sausage').freezer], [[7, 7], [1, 2]]);
  assert.deepEqual([by('meat').fridge, by('meat').freezer], [[3, 4], [2, 6]]);
  assert.deepEqual([by('soup').fridge, by('soup').freezer], [[3, 4], [2, 3]]);
  assert.deepEqual([by('quiche').fridge, by('quiche').freezer], [[3, 5], [2, 3]]);
  assert.deepEqual([by('salad').fridge, by('salad').freezer], [[3, 4], null]);
  assert.deepEqual([by('pizza').fridge, by('pizza').freezer], [[3, 4], [1, 2]]);
  assert.deepEqual([by('deli').fridge, by('deli').freezer], [[3, 5], [1, 2]]);
});

test('fridge order puts the longest keepers first', () => {
  const f = prepGuideSort(PREP_GUIDE, 'fridge');
  assert.equal(f.length, PREP_GUIDE.length);
  for (let i = 1; i < f.length; i++) assert.ok(f[i - 1].fridge[1] >= f[i].fridge[1]);
  assert.equal(f[0].id, 'bread');
  assert.ok(f.findIndex((x) => x.id === 'eggs') < f.findIndex((x) => x.id === 'meat'));
  // Same fridge time: the one that freezes longer comes first.
  assert.ok(f.findIndex((x) => x.id === 'meat') < f.findIndex((x) => x.id === 'pizza'));
});

test('freezer order puts do-not-freeze last', () => {
  const z = prepGuideSort(PREP_GUIDE, 'freezer');
  const top = (x) => (x.freezer ? x.freezer[1] : -1);
  for (let i = 1; i < z.length; i++) assert.ok(top(z[i - 1]) >= top(z[i]));
  assert.deepEqual(z.slice(-2).map((x) => x.freezer), [null, null]);
  assert.ok(['meat', 'beans', 'muffins'].includes(z[0].id));
  assert.equal(PREP_GUIDE[0].id, 'eggs'); // sorting does not reorder the table itself
});

test('servings and the wording of a range', () => {
  assert.equal(prepServings(by('meat'), 1), 4);
  assert.equal(prepServings(by('meat'), 2), 8);
  assert.equal(prepServings(by('eggs'), 1), 7);
  assert.equal(prepServings(by('meat'), 0), 4);
  assert.equal(prepRangeText([3, 4], 'day'), '3 to 4 days');
  assert.equal(prepRangeText([7, 7], 'day'), '1 week');
  assert.equal(prepRangeText([14, 21], 'day'), '2 to 3 weeks');
  assert.equal(prepRangeText([7, 10], 'day'), '7 to 10 days');
  assert.equal(prepRangeText([6, 6], 'month'), '6 months');
  assert.equal(prepRangeText([1, 2], 'month'), '1 to 2 months');
});

test('every prep recipe uses foods from the table and a real storage row', () => {
  assert.ok(PREP_RECIPES.length >= 12);
  assert.equal(new Set(PREP_RECIPES.map((r) => r.id)).size, PREP_RECIPES.length);
  const types = eng.MEAL_DISH_TYPES.map((t) => t[0]);
  for (const r of PREP_RECIPES) {
    assert.ok(by(r.keeps), `${r.id}: no storage row ${r.keeps}`);
    assert.ok(types.includes(r.type), `${r.id}: dish type ${r.type}`);
    assert.ok(r.steps.length >= 3 && r.mins > 0 && r.mealType.length > 0, r.id);
    assert.equal(new Set(r.parts.map((pt) => pt[0])).size, r.parts.length, `${r.id}: a food is listed twice`);
    for (const [food, grams, kind] of r.parts) {
      assert.ok(ix[food], `${r.id}: ${food} is not in foods.csv`);
      assert.ok(grams >= 5 && grams <= 400 && ['protein', 'carb', 'fat', 'veg', 'fixed'].includes(kind), `${r.id}: ${food}`);
    }
    assert.ok(r.parts.some((pt) => pt[2] === 'protein'), `${r.id}: nothing for the tree to resize as protein`);
  }
});

test('prep recipes are meal sized and high in protein', () => {
  for (const r of PREP_RECIPES) {
    const m = eng.mealMacros(r.parts.map(([food, grams]) => ({ food, grams })), ix);
    const snack = r.mealType.includes('snack');
    assert.ok(snack ? m.kcal >= 150 && m.kcal <= 350 : m.kcal >= 400 && m.kcal <= 750, `${r.id}: ${Math.round(m.kcal)} kcal`);
    assert.ok(m.protein >= (snack ? 15 : 35), `${r.id}: ${Math.round(m.protein)} g protein`);
    assert.ok((m.protein * 4) / m.kcal >= 0.25, `${r.id}: protein is under a quarter of calories`);
  }
});

console.log(`\n${n} prep guide tests passed`);
