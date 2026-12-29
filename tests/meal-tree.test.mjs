// Unit tests for the Meals tab maths. Lifts the pure engine block out of
// src/App.jsx and runs it under node against the real data files.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const src = read('../src/App.jsx');
const a = src.indexOf('// >>> MEAL TREE ENGINE'), b = src.indexOf('// <<< MEAL TREE ENGINE');
assert.ok(a >= 0 && b > a);
const api = new Function(`${src.slice(a, b)}\nreturn { mealBuildAround, mealNowList, mealDeal, mealPrepOption, mealLandText, MEAL_NOW, mealPinnedSlot, MEAL_PIN_MS, mealSlotWants, mealClaimSlot, mealClaimSitting, MEAL_CLAIM, MEAL_SLOTS, MEAL_OPTIONS, parseFoodsCsv, mealFoodIndex, mealMacros, mealRoundGrams, mealTargetsFor, mealRemaining, mealBuildTree, mealInRange, mealSwaps, mealResolveParsed, mealTargetsFromGoals, mealBuildRoll, mealBuildLabel, mealFitsWant, MEAL_BUILDS, mealOtherMatch, mealMixedMacros, mealAdd, mealZero, MEAL_EFFORTS, MEAL_EFFORT_SLOTS, mealApplyVariant, mealSwapIndex, mealTier1Chips, mealIngredientOptions, mealCostText, mealOrderOptions, mealStallCheck, mealUnitText, mealShortName, mealFit, MEAL_UNITS, mealYield, mealCost, mealUrgency, MEAL_DISH_TYPES, mealDishType, mealLibOption, mealLibEffort, mealAllOptions, mealFolders, mealSlotList, mealSlotBase, MEAL_EXTRA_SLOTS, MEAL_EYE, mealEyeball, mealEyeFraction, MEAL_MAINS, mealMainOf, mealOptionMains, mealMainSwap, mealMainVariants, mealFilterByMain, mealSizeOption, mealApplyVariant, mealMissing, mealKitchenVariants, mealFilterByKitchen, MEAL_KITCHEN, mealTargetsShift, mealTargetsFor };`)();
const foods = api.parseFoodsCsv(read('../src/data/foods.csv'));
const ix = api.mealFoodIndex(foods);
const targets = JSON.parse(read('../src/data/targets.json'));
const tree = JSON.parse(read('../src/data/breakfast_tree_1.json'));
const tierText = (f) => read(`../src/data/swaps/${f}.csv`);
const swapIx = api.mealSwapIndex([[1, tierText('tier1_same_dish')], [2, tierText('tier2_same_macros')], [3, tierText('tier3_looser')]]);
let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log(`ok - ${name}`); };
const near = (x, y, tol, msg) => assert.ok(Math.abs(x - y) <= tol, `${msg || ''} got ${x}, want ${y} ±${tol}`);
const dayTotal = (dayType) => {
  let t = api.mealZero();
  for (const s of api.MEAL_SLOTS) t = api.mealAdd(t, api.mealMacros(tree.days[dayType].meals[s], ix));
  return t;
};

test('food table loads: 196 foods, quoted names, confidence flags', () => {
  assert.equal(foods.length, 196);
  assert.ok(ix['Bagel, plain'] && ix['Egg, whole boiled']);
  assert.ok(foods.some((f) => f.flagged) && foods.some((f) => !f.flagged));
  for (const s of api.MEAL_SLOTS) for (const o of api.MEAL_OPTIONS[s]) for (const [food] of o.parts) assert.ok(ix[food], `option food missing from foods.csv: ${food}`);
});

test('acceptance 1: the worked day matches expected_totals within 1 kcal and 1 g', () => {
  for (const d of ['lift', 'cardio', 'rest']) {
    const t = dayTotal(d), e = tree.days[d].expected_totals;
    near(t.kcal, e.kcal, 1, d); near(t.protein, e.protein, 1, d); near(t.carbs, e.carbs, 1, d); near(t.fat, e.fat, 1, d);
  }
});

test('acceptance 2: breakfast only on a lift day leaves about 2430 / 131 / 337 / 57', () => {
  const eaten = api.mealMacros(tree.days.lift.meals.breakfast, ix);
  const r = api.mealRemaining(api.mealTargetsFor(targets, 'lift', false), eaten);
  near(r.kcal, 2430, 5); near(r.protein, 131, 1); near(r.carbs, 337, 1); near(r.fat, 57, 1);
});

test('acceptance 3: chicken breast swaps to tilapia with new grams and protein in tolerance', () => {
  const swaps = api.mealSwaps('Chicken breast, cooked', 130, foods);
  const t = swaps.find((x) => x.food === 'Tilapia, cooked');
  assert.ok(t, 'tilapia offered');
  assert.ok(t.ratio >= 0.6 && t.ratio <= 1.67);
  assert.ok(!t.off.includes('protein'));
  assert.notEqual(Math.round(t.grams), 130);
  for (const x of swaps) assert.equal(ix[x.food].role, ix['Chicken breast, cooked'].role);
});

test('acceptance 5: day type changes the carb target and the suggestions', () => {
  const mk = (dayType) => api.mealBuildTree({ tree, targets, dayType, stall: false, eaten: api.mealZero(), doneSlots: [], ix });
  const lift = mk('lift'), rest = mk('rest');
  assert.equal(lift.target.carbs.aim, 430); assert.equal(rest.target.carbs.aim, 320);
  const rice = (t) => t.slots.lunch.options.find((o) => o.id === 'burrito-bowl').items.find((i) => i.food === 'White rice, cooked').grams;
  assert.ok(rice(lift) > rice(rest) + 20);
});

test('stall rule adds 150 kcal, all from carbs, to every day type', () => {
  for (const d of ['lift', 'cardio', 'rest']) {
    const a0 = api.mealTargetsFor(targets, d, false), a1 = api.mealTargetsFor(targets, d, true);
    assert.equal(a1.kcal.aim - a0.kcal.aim, 150); assert.equal(a1.kcal.min - a0.kcal.min, 150);
    assert.equal(a1.carbs.aim - a0.carbs.aim, 37.5);
    assert.equal(a1.protein.aim, a0.protein.aim); assert.equal(a1.fat.aim, a0.fat.aim);
  }
});

const OK = { kcal: 'ok', protein: 'ok', carbs: 'ok', fat: 'ok' };
test('every path through the tree lands inside all four ranges, on every day type', () => {
  let paths = 0;
  for (const d of ['lift', 'cardio', 'rest']) {
    const tgt = api.mealTargetsFor(targets, d, false);
    const go = (eaten, done, path) => {
      const s = api.MEAL_SLOTS[done.length];
      if (!s) { paths++; assert.deepEqual(api.mealInRange(tgt, eaten), OK, `${d}: ${path.join(' > ')}: ${JSON.stringify(eaten)}`); return; }
      const t = api.mealBuildTree({ tree, targets, dayType: d, stall: false, eaten, doneSlots: done, ix });
      for (const o of t.slots[s].options) go(api.mealAdd(eaten, o.macros), [...done, s], [...path, o.id]);
    };
    go(api.mealZero(), [], []);
  }
  assert.ok(paths > 50000, `walked ${paths} paths`);
});

test('meals 1 to 4 each offer at least three recipes at every effort level, with a method and a time', () => {
  assert.deepEqual(api.MEAL_EFFORT_SLOTS, ['breakfast', 'lunch', 'dinner', 'snack_1']);
  for (const s of api.MEAL_EFFORT_SLOTS) for (const [e] of api.MEAL_EFFORTS) {
    assert.ok(api.MEAL_OPTIONS[s].filter((o) => o.effort === e).length >= 3, `${s} ${e}`);
  }
  const ids = new Set();
  for (const s of api.MEAL_SLOTS) for (const o of api.MEAL_OPTIONS[s]) {
    assert.ok(!ids.has(`${s}:${o.id}`), `duplicate id ${o.id}`); ids.add(`${s}:${o.id}`);
    assert.ok(o.mins > 0 && o.how.length >= 1, `${o.id} needs a time and a method`);
  }
  // Effort is about time: minimal is quicker than average, which is quicker than all out.
  for (const s of api.MEAL_EFFORT_SLOTS) {
    const max = (e) => Math.max(...api.MEAL_OPTIONS[s].filter((o) => o.effort === e).map((o) => o.mins));
    const min = (e) => Math.min(...api.MEAL_OPTIONS[s].filter((o) => o.effort === e).map((o) => o.mins));
    assert.ok(max('min') <= min('mid') && max('mid') <= min('max'), `${s} effort times overlap`);
  }
});

test('swap database loads: 226 / 495 / 1149 pairs, every name is in the food table, indexed both ways', () => {
  const count = (tier) => Object.values(swapIx).reduce((n, row) => n + Object.values(row).filter((p) => p.tier === tier).length, 0) / 2;
  assert.equal(count(1), 226); assert.equal(count(2), 495); assert.equal(count(3), 1149);
  for (const [a, row] of Object.entries(swapIx)) { assert.ok(ix[a], a); for (const p of Object.values(row)) assert.ok(ix[p.food], p.food); }
  const ab = swapIx['Chicken breast, cooked']['Tilapia, cooked'], ba = swapIx['Tilapia, cooked']['Chicken breast, cooked'];
  assert.equal(ab.tier, 1); near(ab.ratio * ba.ratio, 1, 1e-9);
  assert.ok(ab.ratio >= 0.6 && ab.ratio <= 1.67);
});

test('tap-to-swap uses the database first, Tier 1 before 2 before 3, at its portions', () => {
  const swaps = api.mealSwaps('Chicken breast, cooked', 130, foods, swapIx);
  assert.deepEqual(swaps.filter((x) => x.tier === 1).map((x) => x.food).sort(), ['Pork tenderloin, cooked', 'Tilapia, cooked']);
  const tiers = swaps.map((x) => x.tier);
  assert.deepEqual(tiers, [...tiers].sort((x, y) => x - y));
  const t = swaps.find((x) => x.food === 'Tilapia, cooked');
  near(t.grams, 130 * swapIx['Chicken breast, cooked']['Tilapia, cooked'].ratio, 1e-9);
  assert.ok(t.exact, 'a Tier 1 pair is inside tolerance at the database portion');
  for (const x of swaps.filter((y) => y.tier === 1)) assert.ok(x.exact, x.food);
});

test('a food with no pairs falls back to the role rule and says so', () => {
  assert.equal(swapIx['Tyson grilled chicken bites cup'], undefined);
  const swaps = api.mealSwaps('Tyson grilled chicken bites cup', 150, foods, swapIx);
  assert.ok(swaps.length > 0);
  for (const x of swaps) { assert.equal(x.tier, 0); assert.equal(ix[x.food].role, ix['Tyson grilled chicken bites cup'].role); }
});

test('variation chips are Tier 1 pairs only, and every one keeps the day in range', () => {
  let n = 0, withChips = 0, total = 0;
  for (const slot of api.MEAL_SLOTS) for (const o of api.MEAL_OPTIONS[slot]) {
    const chips = api.mealTier1Chips(o, swapIx, ix);
    total++; if (chips.length) withChips++;
    for (const c of chips) {
      assert.equal(swapIx[c.from][c.to].tier, 1, `${o.id}: ${c.from} -> ${c.to}`);
      assert.ok(o.parts.some((p) => p[0] === c.from) && !o.parts.some((p) => p[0] === c.to));
      for (const d of ['lift', 'cardio', 'rest']) {
        // Eat the average-effort default everywhere else, this variation in its own slot.
        let eaten = api.mealZero(); const done = [];
        for (const s of api.MEAL_SLOTS) {
          const t = api.mealBuildTree({ tree, targets, dayType: d, stall: false, eaten, doneSlots: done, ix, swapIx, variantOf: { [`${slot}:${o.id}`]: { [c.from]: c.to } } });
          const list = t.slots[s].options;
          const opt = s === slot ? list.find((x) => x.id === o.id) : (list.find((x) => x.effort === 'mid') || list[0]);
          if (s === slot) {
            assert.ok(opt.items.every((i) => i.food !== c.from), `${o.id} still has ${c.from}`);
            assert.equal(opt.swaps[c.from], c.to);
          }
          eaten = api.mealAdd(eaten, opt.macros); done.push(s);
        }
        assert.deepEqual(api.mealInRange(api.mealTargetsFor(targets, d, false), eaten), OK, `${d} ${o.id}: ${c.from} -> ${c.to}: ${JSON.stringify(eaten)}`);
        n++;
      }
    }
  }
  console.log(`   (${withChips} of ${total} recipes have Tier 1 variations; ${n / 3} chips checked on 3 day types)`);
  assert.ok(n > 300);
});

test('chips combine, start from the database portion, and unknown swaps are ignored', () => {
  const base = api.MEAL_OPTIONS.lunch.find((o) => o.id === 'burrito-bowl');
  const v = api.mealApplyVariant(base, { 'Chicken breast, cooked': 'Tilapia, cooked', 'White rice, cooked': 'Brown rice, cooked' }, ix, swapIx);
  const g = (o, f) => o.parts.find((p) => p[0] === f)[1];
  near(g(v, 'Tilapia, cooked'), g(base, 'Chicken breast, cooked') * swapIx['Chicken breast, cooked']['Tilapia, cooked'].ratio, 1e-9);
  assert.ok(v.parts.some((p) => p[0] === 'Brown rice, cooked') && !v.parts.some((p) => p[0] === 'White rice, cooked'));
  assert.equal(v.variantLabel, 'Tilapia, Brown rice');
  assert.equal(api.mealApplyVariant(base, { 'Chicken breast, cooked': 'Unicorn' }, ix, swapIx), base);
  assert.equal(api.mealApplyVariant(base, null, ix, swapIx), base);
});

test('ingredient swaps: every food offered fits the dish, covers the newer foods, and keeps the day in range', () => {
  let offered = 0, ingredients = 0, empty = 0; const tiers = {};
  for (const slot of api.MEAL_SLOTS) for (const o of api.MEAL_OPTIONS[slot]) for (const [from] of o.parts) {
    ingredients++;
    const want = api.mealBuildTree({ tree, targets, dayType: 'lift', stall: false, eaten: api.mealZero(), doneSlots: [], ix, swapIx }).slots[slot].want;
    const choices = api.mealIngredientOptions(o, null, from, want, ix, swapIx, foods);
    if (!choices.length) empty++;
    const order = choices.map((c) => c.tier); assert.deepEqual(order, [...order].sort((x, y) => x - y), `${o.id} ${from}: tier order`);
    for (const c of choices) {
      tiers[c.tier] = (tiers[c.tier] || 0) + 1; offered++;
      if (o.build) assert.ok(o.pools[from].includes(c.food), `${o.id}: ${c.food} is not in the ${from} slot`);
      else assert.ok(api.mealFit(ix[c.food]).some((g) => api.mealFit(ix[from]).includes(g)), `${from} -> ${c.food} is not a fit`);
      assert.ok(!o.parts.some((p) => p[0] === c.food));
      for (const d of ['lift', 'cardio', 'rest']) {
        let eaten = api.mealZero(); const done = [];
        for (const s of api.MEAL_SLOTS) {
          const t = api.mealBuildTree({ tree, targets, dayType: d, stall: false, eaten, doneSlots: done, ix, swapIx, variantOf: { [`${slot}:${o.id}`]: { [from]: c.food } } });
          const list = t.slots[s].options;
          const opt = s === slot ? list.find((x) => x.id === o.id) : (list.find((x) => x.effort === 'mid') || list[0]);
          eaten = api.mealAdd(eaten, opt.macros); done.push(s);
        }
        assert.deepEqual(api.mealInRange(api.mealTargetsFor(targets, d, false), eaten), OK, `${d} ${o.id}: ${from} -> ${c.food}: ${JSON.stringify(eaten)}`);
      }
    }
  }
  console.log(`   (${offered} swaps over ${ingredients} ingredients, ${empty} ingredients with none; by tier ${JSON.stringify(tiers)})`);
  // Foods the database has no pairs for now get swaps too.
  const bowl = api.MEAL_OPTIONS.lunch.find((o) => o.id === 'chicken-bites-bowl');
  const w = api.mealBuildTree({ tree, targets, dayType: 'lift', stall: false, eaten: api.mealZero(), doneSlots: [], ix, swapIx }).slots.lunch.want;
  assert.ok(api.mealIngredientOptions(bowl, null, 'Tyson grilled chicken bites cup', w, ix, swapIx, foods).length >= 3);
  // Steak and shrimp fit a chicken burrito bowl even though they are not Tier 1.
  const bb = api.MEAL_OPTIONS.lunch.find((o) => o.id === 'burrito-bowl');
  const names = api.mealIngredientOptions(bb, null, 'Chicken breast, cooked', w, ix, swapIx, foods, 99).map((c) => c.food);
  for (const f of ['Tilapia, cooked', 'Sirloin steak, lean cooked', 'Shrimp, cooked']) assert.ok(names.includes(f), f);
  assert.ok(!names.includes('Tuna, canned in water') && !names.includes('Realgood lightly breaded chicken nuggets (20 oz bag)'));
});

test('eggs and bread slices come out as whole pieces, everywhere', () => {
  for (const d of ['lift', 'cardio', 'rest']) {
    const t = api.mealBuildTree({ tree, targets, dayType: d, stall: false, eaten: api.mealZero(), doneSlots: [], ix, swapIx });
    for (const s of api.MEAL_SLOTS) for (const o of t.slots[s].options) for (const it of o.items) {
      const u = api.MEAL_UNITS[it.food]; const base = api.MEAL_OPTIONS[s].find((x) => x.id === o.id).parts.find((p) => p[0] === it.food);
      if (!u || base[2] === 'fixed' || base[2] === 'veg') continue;
      near(it.grams / u[0], Math.round(it.grams / u[0]), 1e-9, `${d} ${o.id} ${it.food}`);
      assert.ok(it.grams >= u[0]);
    }
  }
  assert.equal(api.mealUnitText('Egg, whole boiled', 150), '3 eggs'); assert.equal(api.mealUnitText('Egg, whole boiled', 50), '1 egg'); assert.equal(api.mealUnitText('Banana', 120), '');
});

test('a swapped recipe is renamed after what is in it', () => {
  const bb = api.MEAL_OPTIONS.lunch.find((o) => o.id === 'burrito-bowl');
  assert.equal(api.mealApplyVariant(bb, { 'Chicken breast, cooked': 'Tilapia, cooked' }, ix, swapIx).label, 'Tilapia burrito bowl');
  assert.equal(api.mealApplyVariant(bb, { 'Chicken breast, cooked': 'Sirloin steak, lean cooked', 'White rice, cooked': 'Brown rice, cooked' }, ix, swapIx).label, 'Steak burrito bowl, with brown rice');
  const tacos = api.MEAL_OPTIONS.lunch.find((o) => o.id === 'turkey-tacos');
  assert.equal(api.mealApplyVariant(tacos, { 'Ground turkey 93%, cooked': 'Ground beef 93%, cooked' }, ix, swapIx).label, 'Beef tacos');
  assert.equal(api.mealApplyVariant(bb, { 'Avocado': 'Cheddar' }, ix, swapIx).label, 'Chicken burrito bowl');
});

test('suggestion order: favourites, then not eaten recently, then most ingredients at home', () => {
  const o = ['a', 'b', 'c', 'd'].map((id) => ({ id }));
  const ids = (x) => api.mealOrderOptions(o, x).map((y) => y.id).join('');
  assert.equal(ids({}), 'abcd');
  assert.equal(ids({ recent: ['a'] }), 'bcda');
  assert.equal(ids({ favs: ['c'], recent: ['a'] }), 'cbda');
  assert.equal(ids({ coverage: { d: 5, b: 2 } }), 'dbac');
  assert.equal(ids({ favs: ['a'], recent: ['a'], coverage: { d: 9 } }), 'adbc');
});

test('stall check: needs enough weigh-ins, then flags a trend under 0.25 lb a week', () => {
  const mk = (per) => Array.from({ length: 8 }, (_, i) => ({ date: `2026-11-${String(12 + i * 2).padStart(2, '0')}`, weight: 200 + (per / 7) * i * 2 }));
  assert.equal(api.mealStallCheck([{ date: '2026-11-25', weight: 200 }], '2026-11-26').ready, false);
  assert.equal(api.mealStallCheck(mk(0.1).slice(-3), '2026-11-26').ready, false);
  const flat = api.mealStallCheck(mk(0.1), '2026-11-26'); assert.ok(flat.ready && flat.stalled); near(flat.perWeek, 0.1, 0.01);
  const good = api.mealStallCheck(mk(0.4), '2026-11-26'); assert.ok(good.ready && !good.stalled); near(good.perWeek, 0.4, 0.01);
  assert.equal(api.mealStallCheck(mk(0.4), '2026-12-20').ready, false, 'old weigh-ins do not count');
});

test('the tree corrects course after an off-plan meal', () => {
  // A heavy, fatty breakfast: later meals must shrink fat and still land in range.
  const eaten = { kcal: 1100, protein: 35, carbs: 90, fat: 60 };
  let total = eaten; const done = ['breakfast'];
  for (const s of api.MEAL_SLOTS.slice(1)) {
    const t = api.mealBuildTree({ tree, targets, dayType: 'lift', stall: false, eaten: total, doneSlots: done, ix });
    total = api.mealAdd(total, t.slots[s].options[0].macros); done.push(s);
  }
  const v = api.mealInRange(api.mealTargetsFor(targets, 'lift', false), total);
  assert.equal(v.protein, 'ok'); assert.equal(v.carbs, 'ok'); assert.equal(v.kcal, 'ok');
});

test('grams round to 5 for display only', () => {
  assert.equal(api.mealRoundGrams(132.4), 130); assert.equal(api.mealRoundGrams(133), 135); assert.equal(api.mealRoundGrams(2), 5); assert.equal(api.mealRoundGrams(0), 0);
});

test('acceptance 4 (the checking half): parsed text only resolves to foods in the table', () => {
  const r = api.mealResolveParsed([{ food: 'Egg, whole boiled', grams: 150 }, { food: 'brownberry 100% whole wheat bread (regular slice)', grams: 129 }, { food: 'Unicorn steak', grams: 100 }, { food: 'Banana', grams: -5 }], foods);
  assert.deepEqual(r.items.map((i) => i.food), ['Egg, whole boiled', 'Brownberry 100% Whole Wheat bread (regular slice)']);
  assert.deepEqual(r.unknown, ['Unicorn steak', 'Banana']);
});

const OTHERS = [
  { name: 'Fairlife Core Power Elite 42g', cal: 230, protein: 42, carbs: 7, fat: 4, from: 'log' },
  { name: 'Fairlife Core Power Protein Shake, Chocolate (26g)', tags: 'fairlife core power chocolate protein shake 26g', cal: 170, protein: 26, carbs: 9, fat: 4.5, serving: '1 bottle (414 ml)', from: 'built-in' },
  { name: 'Fairlife Nutrition Plan Chocolate Shake', tags: 'fairlife nutrition plan chocolate shake protein', cal: 150, protein: 30, carbs: 6, fat: 2.5, from: 'built-in' },
  { name: 'Quest Bar, Birthday Cake', tags: 'quest bar birthday cake protein', cal: 190, protein: 20, carbs: 22, fat: 8, from: 'built-in' },
];
test('a food outside the table is counted by the serving from the log or built-in list', () => {
  const r = api.mealResolveParsed([
    { food: 'Egg, whole boiled', grams: 100 },
    { food: 'fairlife core power elite 42g', servings: 1 },          // exact name, any case
    { food: 'quest bars birthday cake', servings: 2 },                // loose words, plural
  ], foods, OTHERS);
  assert.deepEqual(r.unknown, []);
  assert.deepEqual(r.items[1], { food: 'Fairlife Core Power Elite 42g', servings: 1, per: { cal: 230, protein: 42, carbs: 7, fat: 4 }, from: 'log' });
  assert.equal(r.items[2].food, 'Quest Bar, Birthday Cake');
  assert.equal(r.items[2].servings, 2);
  const eggs = api.mealMacros([{ food: 'Egg, whole boiled', grams: 100 }], ix);
  const m = api.mealMixedMacros(r.items, ix);
  assert.ok(Math.abs(m.kcal - (eggs.kcal + 230 + 380)) < 1e-9);
  assert.ok(Math.abs(m.protein - (eggs.protein + 42 + 40)) < 1e-9);
});

test('loose matching needs every word typed, and the better source wins', () => {
  assert.equal(api.mealOtherMatch('Fairlife protein shake', OTHERS).name, 'Fairlife Core Power Protein Shake, Chocolate (26g)');
  assert.equal(api.mealOtherMatch('fairlife', OTHERS).name, 'Fairlife Core Power Elite 42g'); // the log comes before the built-in list
  assert.equal(api.mealOtherMatch('fairlife strawberry shake', OTHERS), null);
  assert.equal(api.mealOtherMatch('', OTHERS), null);
});

test('with no match anywhere the AI estimate is used and labelled, and junk is still refused', () => {
  const r = api.mealResolveParsed([
    { food: 'Gas station burrito', servings: 1, est: { cal: 420, protein: 15, carbs: 50, fat: 17 } },
    { food: 'Mystery drink', servings: 1, est: { cal: -5, protein: 0, carbs: 0, fat: 0 } },
    { food: 'No numbers at all' },
    { food: 'Fairlife Nutrition Plan Chocolate Shake', servings: 99, est: { cal: 1, protein: 1, carbs: 1, fat: 1 } },
  ], foods, OTHERS);
  assert.deepEqual(r.items[0], { food: 'Gas station burrito', servings: 1, per: { cal: 420, protein: 15, carbs: 50, fat: 17 }, from: 'estimate' });
  assert.deepEqual(r.unknown, ['Mystery drink', 'No numbers at all']);
  assert.equal(r.items[1].from, 'built-in');   // a known food beats the estimate
  assert.equal(r.items[1].servings, 1);        // an absurd count falls back to one
});

const builds = () => api.MEAL_SLOTS.flatMap((slot) => api.MEAL_OPTIONS[slot].filter((o) => o.build).map((o) => [slot, o]));
test('builds: eight dishes made of slots, every slot food is in the table, and the name follows the picks', () => {
  const all = builds();
  assert.deepEqual(all.map(([, o]) => o.id).sort(), ['build-bowl', 'build-pasta', 'build-plate', 'build-sandwich', 'build-scramble', 'build-snack-bowl', 'build-stir-fry', 'build-wrap', 'build-yogurt-bowl']);
  for (const [, o] of all) {
    const defaults = o.parts.map((p) => p[0]);
    assert.equal(new Set(defaults).size, defaults.length, `${o.id}: a food sits in two slots`);
    for (const [food] of o.parts) {
      assert.ok(ix[food], `${o.id}: ${food} is not in the food table`);
      assert.ok(o.slotName[food] && o.slotKey[food]);
      for (const alt of o.pools[food]) { assert.ok(ix[alt], `${o.id}: ${alt} is not in the food table`); assert.ok(!defaults.includes(alt), `${o.id}: ${alt} is another slot's default`); }
    }
    assert.ok(!/[{}]/.test(o.label) && o.label.length > 5, o.label);
  }
  const bowl = api.MEAL_OPTIONS.lunch.find((o) => o.id === 'build-bowl');
  assert.equal(bowl.label, 'Steak bowl with jasmine rice');
  const v = api.mealApplyVariant(bowl, { 'Sirloin steak, lean cooked': 'Shrimp, cooked', 'Jasmine rice, cooked': 'Quinoa, cooked' }, ix, swapIx);
  assert.equal(v.label, 'Shrimp bowl with quinoa');
  // A slot only offers its own pool, not everything that fits the food.
  const want = api.mealBuildTree({ tree, targets, dayType: 'lift', stall: false, eaten: api.mealZero(), doneSlots: [], ix, swapIx }).slots.lunch.want;
  const offered = api.mealIngredientOptions(bowl, null, 'Avocado', want, ix, swapIx, foods).map((c) => c.food);
  assert.ok(offered.length > 0 && offered.every((f) => bowl.pools.Avocado.includes(f)), offered.join(', '));
});

test('shuffling a build: every combination rolled keeps the day inside all four ranges', () => {
  let seed = 7; const rand = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  let rolled = 0, none = 0; const distinct = {};
  for (const [slot, o] of builds()) for (const d of ['lift', 'cardio', 'rest']) {
    const want = api.mealBuildTree({ tree, targets, dayType: d, stall: false, eaten: api.mealZero(), doneSlots: [], ix, swapIx }).slots[slot].want;
    for (let k = 0; k < 15; k++) {
      const swaps = api.mealBuildRoll(o, want, ix, swapIx, rand);
      if (!swaps) { none++; continue; }
      rolled++; (distinct[o.id] = distinct[o.id] || new Set()).add(JSON.stringify(swaps));
      for (const [from, to] of Object.entries(swaps)) assert.ok(o.pools[from].includes(to), `${o.id}: ${to} is not in the ${from} slot`);
      let eaten = api.mealZero(); const done = [];
      for (const s of api.MEAL_SLOTS) {
        const t = api.mealBuildTree({ tree, targets, dayType: d, stall: false, eaten, doneSlots: done, ix, swapIx, variantOf: { [`${slot}:${o.id}`]: swaps } });
        const list = t.slots[s].options;
        const opt = s === slot ? list.find((x) => x.id === o.id) : (list.find((x) => x.effort === 'mid') || list[0]);
        eaten = api.mealAdd(eaten, opt.macros); done.push(s);
      }
      assert.deepEqual(api.mealInRange(api.mealTargetsFor(targets, d, false), eaten), OK, `${d} ${o.id}: ${JSON.stringify(swaps)}: ${JSON.stringify(eaten)}`);
    }
  }
  for (const [, o] of builds()) assert.ok((distinct[o.id]?.size || 0) >= 8, `${o.id} only rolled ${distinct[o.id]?.size || 0} different combinations`);
  console.log(`   (${rolled} rolls checked, ${none} gave up; different combinations per build: ${Object.entries(distinct).map(([k, v]) => `${k.replace('build-', '')} ${v.size}`).join(', ')})`);
  // The same roll twice in a row is refused.
  const bowl = api.MEAL_OPTIONS.lunch.find((o) => o.id === 'build-bowl');
  const w = api.mealBuildTree({ tree, targets, dayType: 'lift', stall: false, eaten: api.mealZero(), doneSlots: [], ix, swapIx }).slots.lunch.want;
  const first = api.mealBuildRoll(bowl, w, ix, swapIx, () => 0.5);
  assert.equal(api.mealBuildRoll(bowl, w, ix, swapIx, () => 0.5, first), null);
});

test('cost: priced foods add up, unpriced foods are named and left out, estimates are flagged', () => {
  const items = [{ food: 'Chicken breast, cooked', grams: 200 }, { food: 'Jasmine rice, cooked', grams: 300 }, { food: 'Avocado', grams: 50 }];
  const c = api.mealCost(items, { 'Chicken breast, cooked': { perGram: 0.012, source: 'receipt', line: 'Chicken breast', date: '2026-11-20' }, 'Jasmine rice, cooked': { perGram: 0.001, source: 'estimate' } });
  near(c.total, 2.7, 0.001); assert.equal(c.priced, 2); assert.deepEqual(c.missing, ['Avocado']); assert.equal(c.est, true);
  assert.equal(c.lines.find((l) => l.food === 'Avocado').cost, null);
  const none = api.mealCost(items, {});
  assert.equal(none.total, 0); assert.equal(none.priced, 0); assert.equal(none.missing.length, 3); assert.equal(none.est, false);
  assert.equal(api.mealCost(items.slice(0, 1), { 'Chicken breast, cooked': { perGram: 0.012, source: 'receipt' } }).est, false);
});

test('cost: raw-to-cooked yield is 0.75 for cooked meat, about 3 for rice, 1 for food eaten as bought', () => {
  assert.equal(api.mealYield(ix['Chicken breast, cooked']), 0.75);
  assert.equal(api.mealYield(ix['Salmon (farmed), cooked']), 0.75);
  assert.equal(api.mealYield(ix['Bacon, cooked']), 0.35);
  near(api.mealYield(ix['Jasmine rice, cooked']), 2.8, 0.4);
  near(api.mealYield(ix['Pasta, cooked']), 2.35, 0.4);
  assert.ok(api.mealYield(ix['Oats, cooked']) > 4);
  for (const f of ['Tuna, canned in water', 'Avocado', 'Oats, dry', 'Egg, whole boiled', 'Greek yogurt, nonfat', 'Black beans, cooked']) assert.equal(api.mealYield(ix[f]), 1, f);
  for (const f of foods) { const y = api.mealYield(f); assert.ok(y >= 0.35 && y <= 6, `${f.name}: ${y}`); }
});

test('use it up: recipes that use expiring food come first, ahead of favourites, and builds that could come next', () => {
  const bowl = api.MEAL_OPTIONS.lunch.find((o) => o.id === 'build-bowl');
  const [first] = bowl.parts[0]; const other = bowl.pools[first][0];
  assert.deepEqual(api.mealUrgency(bowl, null, null), { score: 0, uses: [], can: [] });
  assert.equal(api.mealUrgency(bowl, null, {}).score, 0);
  const uses = api.mealUrgency(bowl, null, { [first]: 1 });
  assert.equal(uses.score, 2); assert.deepEqual(uses.uses, [first]);
  const can = api.mealUrgency(bowl, null, { [other]: 2 });
  assert.equal(can.score, 1); assert.deepEqual(can.can[0], { from: first, food: other });
  assert.equal(api.mealUrgency(bowl, { [first]: other }, { [other]: 2 }).score, 2);
  // A plain recipe has no slots, so it only counts when it already contains the food.
  const plain = api.MEAL_OPTIONS.lunch.find((o) => !o.build);
  assert.equal(api.mealUrgency(plain, null, { 'Not in this recipe': 1 }).score, 0);
  assert.equal(api.mealUrgency(plain, null, { [plain.parts[0][0]]: 0 }).score, 2);
  const o = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }];
  const ids = (x) => api.mealOrderOptions(o, x).map((y) => y.id).join('');
  assert.equal(ids({ favs: ['b'], urgent: { d: 2, c: 1 } }), 'dcba');
  assert.equal(ids({ favs: ['b'] }), 'bacd');
});

test('use it up: the slot list puts expiring food first and shuffle keeps it, with the day still in range', () => {
  let seed = 11; const rand = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  let rolled = 0, kept = 0, lists = 0;
  for (const [slot, o] of builds()) for (const d of ['lift', 'cardio', 'rest']) {
    const want = api.mealBuildTree({ tree, targets, dayType: d, stall: false, eaten: api.mealZero(), doneSlots: [], ix, swapIx }).slots[slot].want;
    for (const [from] of o.parts) {
      const plainList = api.mealIngredientOptions(o, null, from, want, ix, swapIx, foods, 50);
      if (plainList.length < 2) continue;
      const hot = plainList[plainList.length - 1].food; // the food ranked last without urgency
      const list = api.mealIngredientOptions(o, null, from, want, ix, swapIx, foods, 10, { [hot]: 1 });
      assert.equal(list[0].food, hot, `${o.id} ${from}: ${hot} should lead`); assert.equal(list[0].daysLeft, 1);
      assert.ok(list.slice(1).every((c) => c.daysLeft == null)); lists++;
      for (let k = 0; k < 4; k++) {
        const swaps = api.mealBuildRoll(o, want, ix, swapIx, rand, null, 60, { [hot]: 1 });
        if (!swaps) continue;
        rolled++; if (swaps[from] === hot) kept++;
        let eaten = api.mealZero(); const done = [];
        for (const s of api.MEAL_SLOTS) {
          const t = api.mealBuildTree({ tree, targets, dayType: d, stall: false, eaten, doneSlots: done, ix, swapIx, variantOf: { [`${slot}:${o.id}`]: swaps } });
          const l = t.slots[s].options;
          const opt = s === slot ? l.find((x) => x.id === o.id) : (l.find((x) => x.effort === 'mid') || l[0]);
          eaten = api.mealAdd(eaten, opt.macros); done.push(s);
        }
        assert.deepEqual(api.mealInRange(api.mealTargetsFor(targets, d, false), eaten), OK, `${d} ${o.id}: ${JSON.stringify(swaps)}`);
      }
    }
  }
  assert.ok(lists > 20 && rolled > 100, `${lists} lists, ${rolled} rolls`);
  assert.ok(kept / rolled > 0.9, `expiring food kept in ${kept} of ${rolled} shuffles`);
  console.log(`   (${lists} slot lists led by the expiring food; it stayed in ${kept} of ${rolled} shuffles, every day in range)`);
});

test('added ingredients: kept at the amount given, the recipe re-sizes around them, the day stays in range', () => {
  const extra = [{ food: 'Feta', grams: 30 }, { food: 'Banana peppers', servings: 1, per: { cal: 5, protein: 0, carbs: 1, fat: 0 }, from: 'estimate' }];
  const em = api.mealMixedMacros(extra, ix);
  let checked = 0;
  for (const d of ['lift', 'cardio', 'rest']) for (const slot of api.MEAL_EFFORT_SLOTS) for (const o of api.MEAL_OPTIONS[slot]) {
    const key = `${slot}:${o.id}`;
    const plain = api.mealBuildTree({ tree, targets, dayType: d, stall: false, eaten: api.mealZero(), doneSlots: [], ix, swapIx }).slots[slot];
    const withX = api.mealBuildTree({ tree, targets, dayType: d, stall: false, eaten: api.mealZero(), doneSlots: [], ix, swapIx, extrasOf: { [key]: extra } }).slots[slot];
    const a = plain.options.find((x) => x.id === o.id), b = withX.options.find((x) => x.id === o.id);
    assert.deepEqual(b.extras, extra); assert.deepEqual(a.extras, []);
    for (const m of ['kcal', 'protein', 'carbs', 'fat']) near(b.want[m], Math.max(0, plain.want[m] - em[m]), 1e-9);
    // Every other recipe in the slot is untouched.
    for (const other of withX.options) if (other.id !== o.id) assert.deepEqual(other.macros, plain.options.find((x) => x.id === other.id).macros);
    if (!a.fits) continue;
    // The meal never ends up smaller than without the extra, and at most the extra bigger (when nothing can shrink).
    assert.ok(b.macros.kcal >= a.macros.kcal - 25 && b.macros.kcal <= a.macros.kcal + em.kcal + 25, `${d} ${key}: ${b.macros.kcal} vs ${a.macros.kcal}`);
    let eaten = api.mealZero(); const done = [];
    for (const s of api.MEAL_SLOTS) {
      const t = api.mealBuildTree({ tree, targets, dayType: d, stall: false, eaten, doneSlots: done, ix, swapIx, extrasOf: { [key]: extra } });
      const l = t.slots[s].options;
      const opt = s === slot ? l.find((x) => x.id === o.id) : (l.find((x) => x.effort === 'mid') || l[0]);
      eaten = api.mealAdd(eaten, opt.macros); done.push(s);
    }
    assert.deepEqual(api.mealInRange(api.mealTargetsFor(targets, d, false), eaten), OK, `${d} ${key}: ${JSON.stringify(eaten)}`);
    checked++;
  }
  assert.ok(checked > 60, `${checked} recipes checked`);
  console.log(`   (${checked} recipe and day-type pairs with 30 g feta and banana peppers added, every day in range)`);
});

test('dish types: every built-in recipe and build is filed, and the folders cover each effort level', () => {
  const ids = api.MEAL_DISH_TYPES.map((t) => t[0]); const by = {};
  for (const s of api.MEAL_SLOTS) for (const o of api.MEAL_OPTIONS[s]) { assert.ok(ids.includes(o.type), `${o.id}: ${o.type}`); (by[o.type] = by[o.type] || []).push(o.label); }
  const expect = { 'Chicken burrito bowl': 'bowl', 'Breakfast burritos': 'handheld', 'Greek yogurt, granola and banana': 'yogurt', 'Lox bagel with skyr and an orange': 'handheld', 'Eggs, toast and a banana': 'eggs',
    'Shakshuka with feta and sourdough': 'eggs', 'Spaghetti bolognese': 'pasta', 'Shrimp rice noodles with peanuts': 'pasta', 'Steak, sweet potato and asparagus': 'plate', 'Protein shake and a banana': 'shake',
    'Chocolate banana baked oats': 'bake', 'Overnight protein oats': 'oats', 'Coconut chicken curry with rice': 'bowl', 'Turkey and Swiss on sourdough, with an apple': 'handheld', 'Chicken parmesan with spaghetti': 'pasta' };
  for (const [name, type] of Object.entries(expect)) assert.equal(api.mealDishType(name), type, name);
  // Main meals never land in the catch-all folder.
  for (const s of ['breakfast', 'lunch', 'dinner']) for (const o of api.MEAL_OPTIONS[s]) assert.notEqual(o.type, 'other', `${s} ${o.label}`);
  const t = api.mealBuildTree({ tree, targets, dayType: 'lift', stall: false, eaten: api.mealZero(), doneSlots: [], ix, swapIx });
  const f = api.mealFolders(t.slots.lunch.options.filter((o) => o.effort === 'mid'));
  assert.ok(f.length >= 2 && f.every((x) => x.options.length > 0)); assert.equal(f.reduce((n, x) => n + x.options.length, 0), t.slots.lunch.options.filter((o) => o.effort === 'mid').length);
  console.log(`   (${Object.entries(by).map(([k, v]) => `${k} ${v.length}`).join(', ')})`);
});

test('Library recipes: adjustable when the conversion explains the macros, kept whole otherwise', () => {
  const r = { id: 'r1', name: 'Honey garlic chicken and rice', mealType: ['dinner', 'lunch'], totalTime: 25, difficulty: 'easy', servings: 4, macros: { cal: 700, protein: 56, carbs: 86, fat: 15 }, instructions: ['Cook it.'], ingredients: [] };
  const good = { parts: [{ food: 'Chicken breast, cooked', grams: 150, kind: 'protein' }, { food: 'Jasmine rice, cooked', grams: 220, kind: 'carb' }, { food: 'Broccoli, raw', grams: 80, kind: 'veg' }, { food: 'Olive oil', grams: 5, kind: 'fat' }, { food: 'Not a food', grams: 50, kind: 'fat' }, { food: 'Olive oil', grams: 9, kind: 'fat' }], alter: true, type: 'bowl' };
  const o = api.mealLibOption(r, good, ix);
  assert.equal(o.id, 'lib:r1'); assert.ok(!o.fixed); assert.equal(o.parts.length, 4); assert.equal(o.type, 'bowl'); assert.equal(o.effort, 'mid'); assert.deepEqual(o.slots, ['dinner', 'lunch']);
  assert.ok(o.rest && o.rest.cal > 15 && o.rest.cal < 700 * 0.5, JSON.stringify(o.rest)); // the sauce rides along
  assert.equal(api.mealLibOption(r, null, ix).why, 'new');
  assert.equal(api.mealLibOption(r, { ...good, alter: false }, ix).why, 'set');
  assert.equal(api.mealLibOption(r, { ...good, parts: good.parts.slice(2, 4) }, ix).why, 'mismatch');           // explains too little
  assert.equal(api.mealLibOption(r, { ...good, parts: [{ food: 'Olive oil', grams: 120, kind: 'fat' }] }, ix).why, 'mismatch'); // explains too much
  assert.equal(api.mealLibOption(r, { ...good, parts: [{ food: 'Broccoli, raw', grams: 1400, kind: 'veg' }] }, ix).why, 'mismatch'); // nothing to flex
  assert.equal(api.mealLibOption({ ...r, macros: {} }, good, ix), null);
  assert.equal(api.mealLibOption({ ...r, name: 'Banana bread' }, { ...good, type: 'nonsense' }, ix).type, 'bake');
  assert.equal(api.mealLibEffort({ totalTime: 5 }), 'min'); assert.equal(api.mealLibEffort({ totalTime: 45 }), 'max'); assert.equal(api.mealLibEffort({ totalTime: 20, difficulty: 'hard' }), 'max');
  assert.deepEqual(api.mealLibOption({ ...r, mealType: ['snack'] }, null, ix).slots, ['snack_1', 'snack_2']);

  const whole = api.mealLibOption({ ...r, id: 'r2', name: 'Turkey chili' }, { ...good, alter: false }, ix);
  const all = api.mealAllOptions([o, whole, null]);
  assert.ok(all.dinner.includes(o) && all.lunch.includes(whole) && !all.breakfast.includes(o));
  for (const d of ['lift', 'cardio', 'rest']) {
    const t = api.mealBuildTree({ tree, targets, dayType: d, stall: false, eaten: api.mealZero(), doneSlots: [], ix, swapIx, optionsOf: all });
    const z = t.slots.dinner.options.find((x) => x.id === 'lib:r1');
    assert.ok(z.lib && !z.fixed && z.fits, `${d}: ${JSON.stringify(z.macros)}`); assert.ok(z.extras[0].rest); assert.ok(z.items.length >= 3);
    const w = t.slots.dinner.options.find((x) => x.id === 'lib:r2');
    assert.ok(w.fixed && w.items.length === 0 && w.extras[0].whole); assert.equal((w.extras[0].servings * 2) % 1, 0); near(w.macros.kcal, 700 * w.extras[0].servings, 1e-6);
    assert.ok(Math.abs(w.macros.kcal - t.slots.dinner.want.kcal) <= 700 / 4 + 1, `${d}: ${w.macros.kcal} vs ${t.slots.dinner.want.kcal}`);
    // With the adjustable Library recipe at dinner, the day still lands in range.
    let eaten = api.mealZero(); const done = [];
    for (const s of api.MEAL_SLOTS) {
      const tt = api.mealBuildTree({ tree, targets, dayType: d, stall: false, eaten, doneSlots: done, ix, swapIx, optionsOf: all });
      const l = tt.slots[s].options; const opt = s === 'dinner' ? l.find((x) => x.id === 'lib:r1') : (l.find((x) => x.effort === 'mid' && !x.lib) || l[0]);
      eaten = api.mealAdd(eaten, opt.macros); done.push(s);
    }
    assert.deepEqual(api.mealInRange(api.mealTargetsFor(targets, d, false), eaten), OK, `${d}: ${JSON.stringify(eaten)}`);
    // Swaps work on it like on a built-in recipe.
    const sw = api.mealIngredientOptions(o, null, 'Chicken breast, cooked', z.want, ix, swapIx, foods);
    assert.ok(sw.length > 0, 'no swaps offered for the Library recipe');
  }
});

test('extra snacks: up to two more slots, the other meals shrink, and the day still lands in range', () => {
  assert.deepEqual(api.mealSlotList(0), api.MEAL_SLOTS); assert.deepEqual(api.mealSlotList(undefined), api.MEAL_SLOTS);
  assert.deepEqual(api.mealSlotList(1), [...api.MEAL_SLOTS, 'snack_3']); assert.equal(api.mealSlotList(9).length, api.MEAL_SLOTS.length + 4);
  assert.equal(api.mealSlotBase('snack_3'), 'snack_2'); assert.equal(api.mealSlotBase('lunch'), 'lunch');
  for (const d of ['lift', 'cardio', 'rest']) for (const n of [1, 2]) {
    const list = api.mealSlotList(n);
    const plain = api.mealBuildTree({ tree, targets, dayType: d, stall: false, eaten: api.mealZero(), doneSlots: [], ix, swapIx });
    const t = api.mealBuildTree({ tree, targets, dayType: d, stall: false, eaten: api.mealZero(), doneSlots: [], ix, swapIx, slotList: list });
    assert.deepEqual(t.open, list);
    near(t.slots.snack_3.want.kcal, t.slots.snack_2.want.kcal, 1e-9); assert.equal(t.slots.snack_3.options.length, t.slots.snack_2.options.length);
    for (const s of api.MEAL_SLOTS) assert.ok(t.slots[s].want.kcal < plain.slots[s].want.kcal, `${d} ${s} did not shrink`);
    near(list.reduce((sum, s) => sum + t.slots[s].want.kcal, 0), plain.target.kcal.aim, 1e-6);
    let eaten = api.mealZero(); const done = [];
    for (const s of list) {
      const tt = api.mealBuildTree({ tree, targets, dayType: d, stall: false, eaten, doneSlots: done, ix, swapIx, slotList: list });
      const l = tt.slots[s].options; const opt = l.find((x) => x.effort === 'mid') || l[0];
      eaten = api.mealAdd(eaten, opt.macros); done.push(s);
    }
    assert.deepEqual(api.mealInRange(api.mealTargetsFor(targets, d, false), eaten), OK, `${d} with ${n} extra: ${JSON.stringify(eaten)}`);
  }
  // Added after the planned meals are eaten, it gets whatever is left of the day.
  const all = api.MEAL_SLOTS; let eaten = api.mealZero(); const done = [];
  for (const s of all) { const tt = api.mealBuildTree({ tree, targets, dayType: 'lift', stall: false, eaten, doneSlots: done, ix, swapIx }); const l = tt.slots[s].options; eaten = api.mealAdd(eaten, (l.find((x) => x.effort === 'mid') || l[0]).macros); done.push(s); }
  const late = api.mealBuildTree({ tree, targets, dayType: 'lift', stall: false, eaten, doneSlots: done, ix, swapIx, slotList: api.mealSlotList(1) });
  assert.deepEqual(late.open, ['snack_3']); near(late.slots.snack_3.want.kcal, late.remaining.kcal, 1e-9);
});

test('targets from Settings goals: a band around each number, and the tree still lands in range', () => {
  const goals = { lift: { cal: 2500, protein: 215, carbs: 250, fat: 70 }, cardio: { cal: 2300, protein: 205, carbs: 200, fat: 72 }, rest: { cal: 2300, protein: 205, carbs: 200, fat: 72 } };
  const g = api.mealTargetsFromGoals(goals);
  const lift = api.mealTargetsFor(g, 'lift', false), rest = api.mealTargetsFor(g, 'rest', false);
  assert.deepEqual(lift.kcal, { min: 2375, max: 2625, aim: 2500 });
  assert.deepEqual(lift.protein, { min: 198, max: 232, aim: 215 });
  assert.deepEqual(rest.protein, { min: 189, max: 221, aim: 205 }); // protein can differ by day type
  assert.deepEqual(rest.carbs, { min: 180, max: 220, aim: 200 });
  assert.equal(api.mealTargetsFor(g, 'lift', true).kcal.aim, 2650);  // the stall rule still stacks on top
  assert.equal(api.mealTargetsFromGoals(null), null);
  assert.equal(api.mealTargetsFromGoals({ lift: { cal: 2500, protein: 0, carbs: 250, fat: 70 } }), null);
  // The spec file is untouched by the new per-day fields.
  assert.deepEqual(api.mealTargetsFor(targets, 'lift', false).protein, { min: 160, max: 190, aim: 175 });
  // Lift day on these cut numbers: every path through the recipes that fit lands in range.
  let paths = 0;
  const go = (eaten, done, path) => {
    const s = api.MEAL_SLOTS[done.length];
    if (!s) { paths++; assert.deepEqual(api.mealInRange(lift, eaten), OK, `${path.join(' > ')}: ${JSON.stringify(eaten)}`); return; }
    const t = api.mealBuildTree({ tree, targets: g, dayType: 'lift', stall: false, eaten, doneSlots: done, ix });
    const fit = t.slots[s].options.filter((o) => o.fits);
    for (const o of fit.length ? fit : t.slots[s].options) go(api.mealAdd(eaten, o.macros), [...done, s], [...path, o.id]);
  };
  go(api.mealZero(), [], []);
  assert.ok(paths > 20000, `walked ${paths} paths`);
});

test('food logged outside the tree fills the open meal it is closest to in size', () => {
  const wantsFor = (dayType, done, eaten) => api.mealSlotWants({ tree, targets, dayType, stall: false, eaten, doneSlots: done, ix });
  // The wants are the same numbers the tree itself sizes recipes to.
  for (const d of ['lift', 'cardio', 'rest']) {
    const eaten = api.mealMacros(tree.days[d].meals.breakfast, ix);
    const w = wantsFor(d, ['breakfast'], eaten), t = api.mealBuildTree({ tree, targets, dayType: d, stall: false, eaten, doneSlots: ['breakfast'], ix });
    assert.deepEqual(Object.keys(w), ['lunch', 'dinner', 'snack_1', 'snack_2']);
    for (const s of Object.keys(w)) near(w[s].kcal, t.slots[s].want.kcal, 0.01, `${d} ${s}`);
  }
  const eaten = api.mealMacros(tree.days.lift.meals.breakfast, ix);
  const w = wantsFor('lift', ['breakfast'], eaten);
  const claim = (kcal, wants = w) => api.mealClaimSlot({ kcal }, wants)?.slot || null;
  // Only breakfast eaten: rice cakes are a snack, a full plate is a meal.
  const snack = claim(140);
  assert.ok(snack === 'snack_1' || snack === 'snack_2', `140 kcal went to ${snack}`);
  assert.equal(claim(w.dinner.kcal), 'dinner');
  assert.equal(claim(w.lunch.kcal * 0.95), 'lunch');
  // Too small to be any meal (a splash of creamer), or far too big.
  assert.equal(claim(25), null);
  assert.equal(claim(Math.max(...Object.values(w).map((x) => x.kcal)) * 2), null);
  assert.equal(api.mealClaimSlot({ kcal: 0 }, w), null);
  assert.equal(api.mealClaimSlot({ kcal: 400 }, {}), null);
});

test('with one meal left, a portion that size fills it and a bite does not', () => {
  const done = ['breakfast', 'lunch', 'snack_1', 'snack_2'];
  let eaten = api.mealZero();
  for (const s of done) eaten = api.mealAdd(eaten, api.mealMacros(tree.days.lift.meals[s], ix));
  const w = api.mealSlotWants({ tree, targets, dayType: 'lift', stall: false, eaten, doneSlots: done, ix });
  assert.deepEqual(Object.keys(w), ['dinner']);
  assert.equal(api.mealClaimSlot({ kcal: w.dinner.kcal * 0.8 }, w).slot, 'dinner');
  assert.equal(api.mealClaimSlot({ kcal: w.dinner.kcal * 1.5 }, w).slot, 'dinner');
  assert.equal(api.mealClaimSlot({ kcal: w.dinner.kcal * 0.2 }, w), null);
  // Nothing left to eat today: nothing is claimed.
  assert.equal(api.mealClaimSlot({ kcal: 500 }, { dinner: { kcal: -40 } }), null);
});

test('near-equal meals go to the earlier one, and food within 20 minutes joins the same meal', () => {
  assert.equal(api.mealClaimSlot({ kcal: 250 }, { snack_1: { kcal: 240 }, snack_2: { kcal: 250 } }).slot, 'snack_1');
  assert.equal(api.mealClaimSlot({ kcal: 250 }, { snack_1: { kcal: 150 }, snack_2: { kcal: 250 } }).slot, 'snack_2');
  const now = 1_000_000_000;
  assert.equal(api.mealClaimSitting({ lunch: { from: 'fuel', at: now - 5 * 60000 } }, now), 'lunch');
  assert.equal(api.mealClaimSitting({ lunch: { from: 'fuel', at: now - 21 * 60000 } }, now), null);
  assert.equal(api.mealClaimSitting({ lunch: { at: now - 60000 } }, now), null); // logged in the tree, not Fuel
  assert.equal(api.mealClaimSitting({ lunch: { from: 'fuel', at: now - 9 * 60000 }, dinner: { from: 'fuel', at: now - 60000 } }, now), 'dinner');
  assert.equal(api.mealClaimSitting({}, now), null);
});

test('no-scale guide: pieces, cups, spoons and palms', () => {
  const e = (food, g) => api.mealEyeball(food, g, ix)?.text;
  assert.equal(e('Pita, white', 20), 'about ⅓ of a 6½-inch pita');
  assert.equal(api.mealEyeball('Pita, white', 20, ix).cue, 'One is about 60 g.');
  assert.equal(e('Pita, white', 60), 'about one 6½-inch pita'); assert.equal(e('Pita, white', 90), 'about 1½ 6½-inch pitas');
  assert.equal(e('Banana', 120), 'about one medium banana'); assert.equal(e('Banana', 240), 'about 2 medium bananas');
  assert.equal(e('Almonds', 28), 'about one small handful (about 23 almonds)'); assert.equal(e('Almonds', 56), 'about 2 small handfuls (about 23 almonds)');
  assert.equal(e('White rice, cooked', 158), 'about 1 cup'); assert.equal(e('White rice, cooked', 80), 'about ½ cup'); assert.equal(e('White rice, cooked', 240), 'about 1½ cups');
  assert.equal(api.mealEyeball('White rice, cooked', 80, ix).cue, 'Half a cup is one cupped handful, or half a baseball.');
  assert.equal(e('Oats, dry', 40), 'about ½ cup');
  assert.equal(e('Olive oil', 13.5), 'about 1 tbsp'); assert.equal(e('Olive oil', 5), 'about 1 tsp'); assert.equal(e('Peanut butter', 32), 'about 2 tbsp');
  assert.equal(e('White rice, cooked', 20), 'about 2 tbsp'); // too little to call a fraction of a cup
  assert.equal(e('Milk, 2%', 244), 'about 1 cup'); assert.equal(api.mealEyeball('Milk, 2%', 244, ix).cue, 'A normal mug holds about 1¼ cups.');
  assert.equal(e('Chicken breast, cooked', 150), 'about 1½ palm-sized pieces'); assert.equal(e('Chicken breast, cooked', 100), 'about one palm-sized piece');
  assert.equal(e('Sirloin steak, lean cooked', 50), 'about ½ of a palm-sized piece');
  assert.equal(e('Spinach, raw', 60), 'about 2 cups'); assert.equal(api.mealEyeball('Spinach, raw', 60, ix).cue, 'A cup of loose leaves is one big handful.');
  assert.equal(e('Cheddar', 5), 'about 2 tsp shredded'); assert.equal(e('Cheddar', 28), 'about ¼ cup shredded'); assert.equal(e('Brussels sprouts, raw', 2), 'a sliver, well under ¼ of a sprout');
  // foods already counted in eggs or slices say nothing more; unknown foods and no amount say nothing
  assert.equal(api.mealEyeball('Egg, whole boiled', 100, ix), null);
  assert.equal(api.mealEyeball('Farm Girl cereal (Rainbow Hoops)', 40, ix), null);
  assert.equal(api.mealEyeball('Banana', 0, ix), null); assert.equal(api.mealEyeball('Nope', 50, ix), null);
  assert.equal(api.mealEyeFraction(0.33), '⅓'); assert.equal(api.mealEyeFraction(1.5), '1½'); assert.equal(api.mealEyeFraction(1.95), '2'); assert.equal(api.mealEyeFraction(2), '2');
});

test('no-scale guide covers the food table, and every entry names a real food', () => {
  for (const name of Object.keys(api.MEAL_EYE)) { assert.ok(ix[name], `${name} is not in foods.csv`); const sp = api.MEAL_EYE[name]; assert.ok(['each', 'cup', 'spoon'].includes(sp[0]) && sp[1] > 0, name); if (sp[0] === 'each') assert.ok(sp[2], name); }
  const covered = foods.filter((f) => api.mealEyeball(f.name, 100, ix) || api.MEAL_UNITS[f.name]);
  assert.ok(covered.length >= 185, `${covered.length} of ${foods.length} foods have a guide`);
  for (const f of foods) { const r = api.mealEyeball(f.name, 37, ix); if (r) assert.ok(r.text.length > 5 && r.cue.length > 10 && !/undefined|NaN/.test(r.text + r.cue), f.name); }
});

test('protein filter: which protein a food and a meal count as', () => {
  assert.equal(api.mealMainOf('Chicken breast, cooked'), 'chicken'); assert.equal(api.mealMainOf('Tyson grilled chicken bites cup'), 'chicken');
  assert.equal(api.mealMainOf('Ground beef 93%, cooked'), 'ground beef'); assert.equal(api.mealMainOf('Sirloin steak, lean cooked'), 'steak');
  assert.equal(api.mealMainOf('Turkey bacon, cooked'), 'turkey'); assert.equal(api.mealMainOf('Bacon, cooked'), 'pork'); assert.equal(api.mealMainOf('Ham, sliced deli'), 'pork');
  assert.equal(api.mealMainOf('Tofu, firm'), 'tofu'); assert.equal(api.mealMainOf('Tempeh'), 'tofu'); assert.equal(api.mealMainOf('Egg whites'), 'eggs');
  assert.equal(api.mealMainOf('Lox / smoked salmon'), 'fish'); assert.equal(api.mealMainOf('White rice, cooked'), null); assert.equal(api.mealMainOf('Graham crackers'), null);
  assert.deepEqual(api.mealOptionMains([{ food: 'Chicken breast, cooked', grams: 150 }, { food: 'White rice, cooked', grams: 200 }, { food: 'Egg whites', grams: 10 }]), ['chicken']); // 10 g of egg is a sprinkle
  // every protein in the filter matches at least one food in the table
  for (const [id] of api.MEAL_MAINS) assert.ok(foods.some((f) => api.mealMainOf(f.name) === id), id);
});

test('protein filter: meals that can take the protein are swapped to it, and only those show', () => {
  const build = (variantOf) => api.mealBuildTree({ tree, targets, dayType: 'lift', stall: false, eaten: api.mealZero(), doneSlots: [], ix, swapIx, variantOf });
  const plain = build(undefined);
  const direct = (id, s) => plain.slots[s].options.filter((o) => api.mealOptionMains(o.items).includes(id)).length;
  const auto = api.mealMainVariants(plain, api.MEAL_OPTIONS, 'ground beef', ix, swapIx, foods, {});
  const withBeef = build(auto);
  const dinner = api.mealFilterByMain(withBeef.slots.dinner.options, 'ground beef');
  assert.equal(dinner.none, false);
  assert.ok(dinner.list.length >= 6 && dinner.list.length > direct('ground beef', 'dinner'), `${dinner.list.length} beef dinners`);
  for (const o of dinner.list) assert.ok(o.items.some((it) => /ground beef/i.test(it.food) && it.grams >= 20), o.id);
  // a swap only ever replaces a protein part, with a ground beef food, and the meal still lands on its share
  for (const [key, sw] of Object.entries(auto)) {
    const [slot, id] = [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)];
    const base = api.MEAL_OPTIONS[slot].find((o) => o.id === id);
    const [from, to] = Object.entries(sw)[0];
    assert.equal(base.parts.find((p) => p[0] === from)[2], 'protein', key); assert.equal(api.mealMainOf(to), 'ground beef', key);
    const before = plain.slots[slot].options.find((o) => o.id === id).macros, after = withBeef.slots[slot].options.find((o) => o.id === id).macros;
    assert.ok(Math.abs(after.protein - before.protein) <= 8.5 && Math.abs(after.kcal - before.kcal) <= 120, `${key}: ${Math.round(before.kcal)} → ${Math.round(after.kcal)} kcal`);
  }
  // tofu has no built-in meal at all, so every tofu meal comes from a swap
  assert.equal(direct('tofu', 'dinner'), 0);
  const tofu = build(api.mealMainVariants(plain, api.MEAL_OPTIONS, 'tofu', ix, swapIx, foods, {}));
  assert.ok(api.mealFilterByMain(tofu.slots.dinner.options, 'tofu').list.length >= 5);
  // breakfast has nothing for ground beef: the whole list comes back, flagged
  const bf = api.mealFilterByMain(withBeef.slots.breakfast.options, 'ground beef');
  assert.equal(bf.none, true); assert.equal(bf.list.length, withBeef.slots.breakfast.options.length);
  // meals you swapped yourself are left alone; no filter means everything
  const mineKey = Object.keys(auto)[0];
  assert.equal(api.mealMainVariants(plain, api.MEAL_OPTIONS, 'ground beef', ix, swapIx, foods, { [mineKey]: { x: 'y' } })[mineKey], undefined);
  assert.deepEqual(api.mealFilterByMain(plain.slots.lunch.options, null), { list: plain.slots.lunch.options, none: false });
  assert.equal(api.mealMainSwap({ fixed: true, parts: [] }, {}, 'chicken', ix, swapIx, foods), null);
});

test('kitchen filter: missing ingredients are swapped for ones you have, and only makeable meals show', () => {
  const build = (variantOf) => api.mealBuildTree({ tree, targets, dayType: 'lift', stall: false, eaten: api.mealZero(), doneSlots: [], ix, swapIx, variantOf });
  const plain = build(undefined);
  const have = Object.fromEntries(['Ground beef 93%, cooked', 'White rice, cooked', 'Black beans, cooked', 'Corn kernels, cooked', 'Romaine, raw', 'Tomato, raw', 'Avocado', 'Olive oil', 'Broccoli, raw', 'Egg, whole boiled', 'Banana'].map((f) => [f, true]));
  assert.deepEqual(api.mealMissing([{ food: 'Banana', grams: 120 }, { food: 'Almonds', grams: 20 }, { food: 'Honey', grams: 10 }, { food: 'x', servings: 1, per: {} }], have), ['Almonds']); // 10 g of honey is a sprinkle
  const auto = api.mealKitchenVariants(plain, api.MEAL_OPTIONS, have, ix, swapIx, foods, {});
  const t = build(auto);
  const lunch = api.mealFilterByKitchen(t.slots.lunch.options, have);
  assert.equal(lunch.none, false); assert.ok(lunch.list.length >= 1);
  const miss = lunch.list.map((o) => api.mealMissing(o.items, have).length);
  assert.ok(miss.every((n) => n <= api.MEAL_KITCHEN.allow)); assert.deepEqual(miss, [...miss].sort((a, b) => a - b)); // nothing missing comes first
  // more meals are makeable after the swaps than before them
  const before = api.mealFilterByKitchen(plain.slots.lunch.options, have);
  assert.ok(lunch.list.length > (before.none ? 0 : before.list.length), `${before.none ? 0 : before.list.length} → ${lunch.list.length}`);
  // every swap lands on a food you have, and ingredients you already had are untouched
  for (const [key, sw] of Object.entries(auto)) for (const [from, to] of Object.entries(sw)) { assert.ok(have[to], `${key}: ${to}`); assert.ok(!have[from], `${key}: ${from} was already in the kitchen`); }
  // a swap you (or the protein filter) chose is kept, and the kitchen adds to it
  const key = 'lunch:burrito-bowl';
  const kept = api.mealKitchenVariants(plain, api.MEAL_OPTIONS, { ...have, 'Ground beef 93%, cooked': false }, ix, swapIx, foods, { [key]: { 'Chicken breast, cooked': 'Shrimp, cooked' } });
  if (kept[key]) assert.equal(kept[key]['Chicken breast, cooked'], 'Shrimp, cooked');
  // an empty kitchen changes nothing; a slot with nothing makeable shows everything, flagged
  assert.deepEqual(api.mealKitchenVariants(plain, api.MEAL_OPTIONS, {}, ix, swapIx, foods, {}), {});
  const none = api.mealFilterByKitchen(plain.slots.dinner.options, { Banana: true });
  assert.equal(none.none, true); assert.equal(none.list.length, plain.slots.dinner.options.length);
});

test('steps: the tree is sized for steps eaten back, in carbs, like Fuel', () => {
  const [up, k] = api.mealTargetsShift(targets, 'lift', 188);
  assert.equal(k, 188); // 47 g of carbs
  const before = api.mealTargetsFor(targets, 'lift', false), after = api.mealTargetsFor(up, 'lift', false);
  assert.equal(after.kcal.aim - before.kcal.aim, 188); assert.equal(after.carbs.aim - before.carbs.aim, 47);
  assert.equal(after.kcal.min - before.kcal.min, 188); assert.equal(after.carbs.max - before.carbs.max, 47);
  assert.deepEqual(after.protein, before.protein); assert.deepEqual(after.fat, before.fat);
  assert.deepEqual(api.mealTargetsFor(up, 'rest', false), api.mealTargetsFor(targets, 'rest', false)); // only today's day type moves
  assert.equal(targets.lift.kcal.aim, before.kcal.aim); // the table passed in is left alone
  const [down, k2] = api.mealTargetsShift(targets, 'rest', -146);
  assert.equal(k2, -144); assert.equal(api.mealTargetsFor(down, 'rest', false).kcal.aim, api.mealTargetsFor(targets, 'rest', false).kcal.aim - 144);
  assert.deepEqual(api.mealTargetsShift(targets, 'lift', 0), [targets, 0]); assert.deepEqual(api.mealTargetsShift(targets, 'lift', 1), [targets, 0]);
  // a huge negative never takes carbs below zero
  assert.ok(api.mealTargetsFor(api.mealTargetsShift(targets, 'rest', -99999)[0], 'rest', false).carbs.aim >= 0);
  // the whole tree follows: open meals share the extra
  const mk = (t) => api.mealBuildTree({ tree, targets: t, dayType: 'lift', stall: false, eaten: api.mealZero(), doneSlots: [], ix });
  assert.equal(Math.round(mk(up).remaining.kcal - mk(targets).remaining.kcal), 188);
});

test('skipping a meal moves its share to the meals left', () => {
  const eaten = api.mealZero();
  const all = api.mealSlotWants({ tree, targets, dayType: 'lift', stall: false, eaten, doneSlots: [], ix });
  const skip = api.mealSlotWants({ tree, targets, dayType: 'lift', stall: false, eaten, doneSlots: ['breakfast'], ix });
  assert.ok(!skip.breakfast);
  const sum = (w) => Object.values(w).reduce((t, x) => t + x.kcal, 0);
  near(sum(skip), sum(all), 1, 'the whole day is still planned');
  for (const s of Object.keys(skip)) assert.ok(skip[s].kcal > all[s].kcal, `${s} grows`);
  near(sum(skip), sum(all), 1);
  const pSkip = Object.values(skip).reduce((t, x) => t + x.protein, 0), pAll = Object.values(all).reduce((t, x) => t + x.protein, 0);
  near(pSkip, pAll, 1, 'protein moves too');
});

test('the meal picked in Counts as (or Ate other) takes the food logged', () => {
  const slots = ['breakfast', 'lunch', 'dinner', 'snack_1'];
  const now = 1_000_000_000;
  const pin = { date: '2026-12-11', slot: 'lunch', at: now - 60_000 };
  assert.equal(api.mealPinnedSlot(pin, '2026-12-11', {}, slots, now), 'lunch');
  assert.equal(api.mealPinnedSlot(pin, '2026-12-12', {}, slots, now), null, 'other day');
  assert.equal(api.mealPinnedSlot(pin, '2026-12-11', { lunch: { label: 'x' } }, slots, now), 'lunch', 'a done meal can be added to');
  assert.equal(api.mealPinnedSlot({ ...pin, slot: 'snack_4' }, '2026-12-11', {}, slots, now), null, 'not on today\'s list');
  assert.equal(api.mealPinnedSlot({ ...pin, at: now - api.MEAL_PIN_MS }, '2026-12-11', {}, slots, now), null, 'expired');
  assert.equal(api.mealPinnedSlot(null, '2026-12-11', {}, slots, now), null);
});

test('a chosen meal keeps its size and the other meals make up the difference', () => {
  const prep = api.mealPrepOption({ id: 'm1', name: 'Turkey chili', mode: 'prepped', status: 'active', servingsRemaining: 1, cal: 300, protein: 30, carbs: 25, fat: 8 });
  const args = { tree, targets, dayType: 'lift', stall: false, eaten: api.mealZero(), doneSlots: ['breakfast'], ix, optionsOf: api.mealAllOptions([], [prep]) };
  const base = api.mealBuildTree(args), t = api.mealBuildAround(args, [['dinner', 'prep:m1']]);
  assert.deepEqual(t.open, base.open);
  const chili = t.slots.dinner.options.find((o) => o.id === 'prep:m1');
  assert.equal(chili.macros.kcal, 300, 'one serving left is the most it can use'); assert.ok(chili.prep);
  const want = (x) => x.open.filter((s) => s !== 'dinner').reduce((n, s) => n + x.slots[s].want.kcal, 0);
  near(want(t) + 300, want(base) + base.slots.dinner.want.kcal, 1, 'the day still adds up');
  assert.deepEqual(api.mealBuildAround(args, []).slots.lunch.want, base.slots.lunch.want);
  assert.deepEqual(api.mealBuildAround(args, [['dinner', 'gone']]).slots.lunch.want, base.slots.lunch.want, 'a batch that ran out is ignored');
});
test('swap only offers what can be made now, and shows three at a time without repeats', () => {
  const none = { mode: 'prepped', servingsRemaining: 0, id: 'x', cal: 400 };
  assert.equal(api.mealPrepOption(none), null); assert.equal(api.mealPrepOption({ ...none, servingsRemaining: 2, mode: 'composed' }), null);
  const t = api.mealBuildTree({ tree, targets, dayType: 'lift', stall: false, eaten: api.mealZero(), doneSlots: [], ix });
  assert.equal(api.mealNowList(t.slots.dinner, {}).length, 0, 'empty kitchen, no meals');
  const have = Object.fromEntries(foods.map((f) => [f.name, true]));
  const all = api.mealNowList(t.slots.dinner, have);
  assert.ok(all.length > 3); assert.ok(!api.mealNowList(t.slots.dinner, have, all[0].id).some((o) => o.id === all[0].id));
  const less = { ...have }; delete less[all[0].items.find((i) => i.grams >= 15).food];
  assert.ok(!api.mealNowList(t.slots.dinner, less).some((o) => o.id === all[0].id), 'a missing food rules it out');
  const list = ['a', 'b', 'c', 'd', 'e', 'f', 'p'].map((id) => ({ id, prep: id === 'p' }));
  const one = api.mealDeal(list, null), two = api.mealDeal(list, one), three = api.mealDeal(list, two);
  assert.ok(one.ids.includes('p')); assert.equal(one.ids.length, 3);
  assert.equal(new Set([...one.ids, ...two.ids]).size, 6); assert.equal(new Set(three.ids).size, 3);
  assert.equal(new Set([...one.ids, ...two.ids, ...three.ids]).size, 7);
  assert.equal(api.mealDeal(list.slice(0, 2), null).ids.length, 2); assert.deepEqual(api.mealDeal([], null).ids, []);
  assert.equal(api.mealLandText(2454, 2460), '6 under'); assert.equal(api.mealLandText(250, 240, 'g'), '10g over'); assert.equal(api.mealLandText(5, 5.2), 'on target');
});

console.log(`\n${passed} tests passed`);
