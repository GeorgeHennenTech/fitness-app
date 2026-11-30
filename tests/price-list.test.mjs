// Unit tests for the ingredient price list. The pure block lives in
// src/App.jsx between the PRICE LIST markers. Run with: npm test
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const src = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
const a = src.indexOf('// >>> PRICE LIST'), b = src.indexOf('// <<< PRICE LIST');
assert.ok(a >= 0 && b > a, 'could not find the PRICE LIST block');
const P = new Function(`${src.slice(a, b)}\nreturn { WHOLE_FOODS, WHOLE_FOOD_LIST, BLS_FOODS, blsPrice, priceStamp, priceListRows, priceRefreshPlan, priceCheckMatch, priceCheckLine, priceCheckSummary };`)();

let n = 0;
const test = (name, fn) => { fn(); n++; console.log(`ok ${n} - ${name}`); };
const near = (x, y, tol) => assert.ok(Math.abs(x - y) <= tol, `got ${x}, want ${y}`);
const bls = (name) => P.BLS_FOODS.find((f) => f.name === name);

test('the whole foods list is long, lower case and has no doubles', () => {
  assert.ok(P.WHOLE_FOOD_LIST.length >= 140, `${P.WHOLE_FOOD_LIST.length} foods`);
  const names = P.WHOLE_FOOD_LIST.map((f) => f.name);
  assert.equal(new Set(names).size, names.length);
  for (const x of names) assert.equal(x, x.toLowerCase().trim());
  assert.ok(Object.keys(P.WHOLE_FOODS).length >= 8);
});

test('every government-priced food is in the list, with a valid code', () => {
  const names = new Set(P.WHOLE_FOOD_LIST.map((f) => f.name));
  assert.ok(P.BLS_FOODS.length >= 35 && P.BLS_FOODS.length <= 50); // the API takes 25 a request, the server caps at 50
  assert.equal(new Set(P.BLS_FOODS.map((f) => f.code)).size, P.BLS_FOODS.length);
  for (const f of P.BLS_FOODS) { assert.ok(names.has(f.name), f.name); assert.ok(/^[A-Z0-9]{6}$/.test(f.code), f.code); assert.ok(f.grams > 0 && f.unit); }
});

test('a BLS reading becomes a price per gram, and per item where it is sold by count', () => {
  const chicken = P.blsPrice(bls('chicken breast'), { value: '4.099', year: '2026', period: 'M10' });
  near(chicken.perGram, 4.099 / 453.6, 1e-9); assert.equal(chicken.perEach, 0);
  assert.equal(chicken.source, 'estimate'); assert.equal(chicken.via, 'bls'); assert.equal(chicken.asOf, '2026-10');
  assert.equal(chicken.refPrice, 4.099); assert.equal(chicken.refUnit, 'lb');
  const eggs = P.blsPrice(bls('eggs'), { value: 2.32, year: '2026', period: 'M10' });
  near(eggs.perEach, 2.32 / 12, 0.001); assert.equal(eggs.refUnit, 'dozen');
  near(P.blsPrice(bls('whole milk'), { value: '4.101', year: '2026', period: 'M10' }).perGram * 3900, 4.101, 1e-9);
  near(P.blsPrice(bls('bananas'), { value: '0.655', year: '2026', period: 'M10' }).perEach, 0.17, 0.005);
  assert.equal(P.blsPrice(bls('eggs'), { value: '-', year: '2025', period: 'M10' }), null); // BLS prints "-" for no data
  assert.equal(P.blsPrice(bls('eggs'), undefined), null);
});

test('the stamp says when a price was updated and which month a US average is for', () => {
  const t = new Date(2026, 10, 30, 9).getTime();
  assert.equal(P.priceStamp({ updatedAt: t, via: 'ai' }), 'updated Nov 30, 2026');
  assert.equal(P.priceStamp({ updatedAt: t, via: 'bls', asOf: '2026-10' }), 'US average for Oct 2026, updated Nov 30, 2026');
  assert.equal(P.priceStamp({ via: 'bls' }), 'US average');
  assert.equal(P.priceStamp({}), ''); assert.equal(P.priceStamp(null), '');
});

test('the list shows every whole food, priced or not, then your other ingredients', () => {
  const rows = P.priceListRows({ eggs: { perEach: 0.2, source: 'estimate' }, 'gochujang paste': { perGram: 0.02, source: 'manual' }, kale: { perGram: 0, perEach: 0 } });
  assert.equal(rows.length, P.WHOLE_FOOD_LIST.length + 1);
  assert.equal(rows.find((r) => r.name === 'eggs').priced, true);
  assert.equal(rows.find((r) => r.name === 'kale').priced, false);
  assert.equal(rows.find((r) => r.name === 'salmon').priced, false);
  assert.deepEqual(rows[rows.length - 1], { name: 'gochujang paste', cat: 'Your other ingredients', perGram: 0.02, source: 'manual', priced: true });
  assert.equal(P.priceListRows(undefined).length, P.WHOLE_FOOD_LIST.length);
});

test('a refresh never touches a price you typed', () => {
  const plan = P.priceRefreshPlan({ eggs: { perEach: 0.4, source: 'manual' }, salmon: { perGram: 0.03, source: 'manual' }, 'gochujang paste': { perGram: 0.02, source: 'estimate' } });
  assert.ok(!plan.bls.some((f) => f.name === 'eggs') && plan.bls.some((f) => f.name === 'chicken breast'));
  assert.ok(!plan.ai.includes('salmon') && !plan.ai.includes('eggs') && !plan.ai.includes('chicken breast'));
  assert.ok(plan.ai.includes('gochujang paste') && plan.ai.includes('greek yogurt'));
  const fresh = P.priceRefreshPlan({});
  assert.equal(fresh.bls.length + fresh.ai.length, P.WHOLE_FOOD_LIST.length);
});

const book = {
  'chicken breast': { perGram: 4.099 / 453.6, source: 'estimate', via: 'bls' },
  'ground beef': { perGram: 6.755 / 453.6, source: 'estimate', via: 'bls' },
  'lean ground beef': { perGram: 8.401 / 453.6, source: 'estimate', via: 'bls' },
  eggs: { perGram: 2.32 / 600, perEach: 2.32 / 12, source: 'estimate', via: 'bls' },
  'greek yogurt': { perGram: 0.0055, source: 'estimate', via: 'ai' },
  salmon: { perGram: 0.02, source: 'manual' },
};

test('a receipt line finds the most specific food on the price list', () => {
  assert.equal(P.priceCheckMatch('Boneless Skinless Chicken Breasts', book).key, 'chicken breast');
  assert.equal(P.priceCheckMatch('Lean Ground Beef 93/7', book).key, 'lean ground beef');
  assert.equal(P.priceCheckMatch('Ground Beef 80/20', book).key, 'ground beef');
  assert.equal(P.priceCheckMatch('Large Eggs', book).key, 'eggs');
  assert.equal(P.priceCheckMatch('Atlantic Salmon Fillet', book), null); // a price you typed is not a reference
  assert.equal(P.priceCheckMatch('Paper Towels', book), null);
});

test('paid against typical, by weight or by count', () => {
  const chicken = P.priceCheckLine({ name: 'Chicken Breast', qty: 3.2, unit: 'lb', totalPrice: 15.97 }, book);
  near(chicken.paid, 15.97 / 3.2, 0.001); near(chicken.typical, 4.099, 0.001);
  assert.equal(chicken.pct, 22); assert.equal(chicken.verdict, 'over'); assert.equal(chicken.via, 'bls'); assert.equal(chicken.per, 'lb');
  near(chicken.typicalTotal, 4.099 * 3.2, 0.01);
  const eggs = P.priceCheckLine({ name: 'Eggs Large', qty: 1, unit: 'dozen', totalPrice: 1.99 }, book);
  assert.equal(eggs.per, 'each'); assert.equal(eggs.pct, -14); assert.equal(eggs.verdict, 'under');
  const yog = P.priceCheckLine({ name: 'Greek Yogurt Plain', qty: 32, unit: 'oz', totalPrice: 5.19 }, book);
  assert.equal(yog.via, 'estimate'); assert.equal(yog.verdict, 'typical');
  // Not comparable: no price, no usable amount, or a gap too big to be the same thing.
  assert.equal(P.priceCheckLine({ name: 'Chicken Breast', qty: 1, unit: 'lb', totalPrice: 0 }, book), null);
  assert.equal(P.priceCheckLine({ name: 'Chicken Breast', qty: 1, unit: 'ea', totalPrice: 12 }, book), null); // no per-item price for chicken
  assert.equal(P.priceCheckLine({ name: 'Chicken Breast', qty: 1, unit: 'oz', totalPrice: 4 }, book), null);  // $64 a pound: a mis-read line
  assert.equal(P.priceCheckLine({ name: 'Dish Soap', qty: 1, unit: 'ea', totalPrice: 3 }, book), null);
});

test('a basket is summed against what it would cost at typical prices', () => {
  const sum = P.priceCheckSummary([{ items: [{ name: 'Chicken Breast', qty: 3.2, unit: 'lb', totalPrice: 15.97 }, { name: 'Eggs Large', qty: 1, unit: 'dozen', totalPrice: 1.99 }, { name: 'Dish Soap', qty: 1, unit: 'ea', totalPrice: 3 }] }, { items: [] }, null], book);
  assert.equal(sum.lines.length, 2); assert.equal(sum.bls, 2);
  near(sum.paid, 17.96, 0.001); near(sum.typical, 4.099 * 3.2 + 2.32, 0.01); near(sum.diff, sum.paid - sum.typical, 1e-9);
  assert.equal(sum.pct, 16);
  assert.deepEqual(P.priceCheckSummary([], book).lines, []); assert.equal(P.priceCheckSummary(undefined, book).pct, 0);
});

console.log(`\n${n} price list tests passed`);
