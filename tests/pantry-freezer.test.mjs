// Unit tests for the pantry freezer rules. The pure block lives in src/App.jsx
// between the PANTRY FREEZER markers. Run with: npm test
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const src = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
const a = src.indexOf('// >>> PANTRY FREEZER'), b = src.indexOf('// <<< PANTRY FREEZER');
assert.ok(a >= 0 && b > a, 'could not find the PANTRY FREEZER block');
const addDays = (d, n) => { const x = new Date(d + 'T12:00:00'); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };
const { freezerDays, pantryFreeze, pantryThaw, pantryAutoFreeze, FREEZER_POOR, FREEZER_NAME } =
  new Function('addDays', `${src.slice(a, b)}\nreturn { freezerDays, pantryFreeze, pantryThaw, pantryAutoFreeze, FREEZER_POOR, FREEZER_NAME };`)(addDays);

let n = 0;
const test = (name, fn) => { fn(); n++; console.log(`ok ${n} - ${name}`); };
const item = (o) => ({ id: 'p1', name: 'Chicken breast', category: 'protein', status: 'in-stock', purchasedDate: '2026-11-27', expiresAt: '2026-11-30', expiryEstimated: true, ...o });

test('moving to the freezer restarts the date and remembers the fridge days left', () => {
  const f = pantryFreeze(item(), '2026-11-28');
  assert.equal(f.frozen, true); assert.equal(f.frozenAt, '2026-11-28'); assert.equal(f.fridgeDaysLeft, 2);
  assert.equal(f.expiresAt, addDays('2026-11-28', 270)); assert.equal(f.expiryEstimated, true);
  assert.equal(pantryFreeze(item({ expiresAt: '2026-11-20' }), '2026-11-28').fridgeDaysLeft, 0); // already past its date
});

test('taking it out gives back the fridge days it had, between 1 and 5', () => {
  const back = pantryThaw(pantryFreeze(item(), '2026-11-28'), '2027-01-10');
  assert.equal(back.frozen, false); assert.equal(back.expiresAt, '2027-01-12'); assert.equal(back.thawedAt, '2027-01-10');
  assert.ok(!('frozenAt' in back) && !('fridgeDaysLeft' in back));
  assert.equal(pantryThaw(pantryFreeze(item({ expiresAt: '2026-11-20' }), '2026-11-28'), '2027-01-10').expiresAt, '2027-01-11'); // at least 1
  assert.equal(pantryThaw(pantryFreeze(item({ name: 'Apples', category: 'produce', expiresAt: '2026-12-27' }), '2026-11-28'), '2027-01-10').expiresAt, '2027-01-15'); // at most 5
});

test('a name that says frozen starts in the freezer, once, and a typed date is kept', () => {
  const blue = pantryAutoFreeze(item({ name: 'Frozen Blueberries', category: 'produce', expiresAt: '2026-12-02' }));
  assert.equal(blue.frozen, true); assert.equal(blue.boughtFrozen, true); assert.equal(blue.expiresAt, addDays('2026-11-27', 300));
  for (const nm of ['FRZN BROCCOLI', 'Ice Cream Vanilla', 'frozen chicken nuggets']) assert.equal(pantryAutoFreeze(item({ name: nm })).frozen, true, nm);
  const fresh = item({ name: 'Blueberries', category: 'produce' });
  assert.equal(pantryAutoFreeze(fresh), fresh); // same object: nothing to save
  const taken = item({ name: 'Frozen Blueberries', frozen: false });
  assert.equal(pantryAutoFreeze(taken), taken); // you took it out; it stays out
  const typed = pantryAutoFreeze(item({ name: 'Frozen Blueberries', expiresAt: '2027-03-01', expiryEstimated: false }));
  assert.equal(typed.frozen, true); assert.equal(typed.expiresAt, '2027-03-01'); assert.equal(typed.expiryEstimated, false);
  // thawing something bought frozen gives 3 days
  assert.equal(pantryThaw(blue, '2026-12-10').expiresAt, '2026-12-13');
});

test('freezer life: specific names beat the category, every answer is between 1 and 12 months', () => {
  assert.equal(freezerDays('protein', 'Ground beef 93%'), 105);
  assert.equal(freezerDays('protein', 'Chicken thighs'), 270);
  assert.equal(freezerDays('protein', 'Atlantic salmon'), 90);
  assert.equal(freezerDays('carbs', 'Whole wheat bread'), 90);
  assert.equal(freezerDays('produce', 'Frozen blueberries'), 300);
  assert.equal(freezerDays('protein', 'Realgood chicken nuggets'), 120);
  assert.equal(freezerDays('mystery', 'Thing'), 90);
  for (const c of ['protein', 'produce', 'dairy', 'carbs', 'snacks', 'other']) { const d = freezerDays(c, ''); assert.ok(d >= 30 && d <= 365); }
});

test('the does-not-freeze-well warning covers salad and whole eggs, not egg whites or meat', () => {
  for (const nm of ['Romaine lettuce', 'Cucumber', 'Large eggs', 'Sour cream']) assert.ok(FREEZER_POOR.test(nm), nm);
  for (const nm of ['Egg whites', 'Chicken breast', 'Blueberries', 'Bread']) assert.ok(!FREEZER_POOR.test(nm), nm);
});

test('shelf-stable food gets a long date, fresh food keeps its short one', () => {
  const x = src.indexOf('const SHELF_LIFE_DAYS'), y = src.indexOf('// Returns { status, daysLeft }');
  assert.ok(x >= 0 && y > x);
  const days = new Function('addDays', `${src.slice(x, y)}\nreturn computeExpiryDate;`)((d, k) => k);
  const long = [['canned tuna', 'protein'], ['chunk light tuna', 'protein'], ['salmon packet pink', 'protein'], ['canned chicken breast', 'protein'], ['beef jerky', 'protein'],
    ['canned black beans', 'protein'], ['black beans', 'other'], ['raisins', 'produce'], ['dried apricots', 'produce'], ['tomato sauce', 'other'], ['marinara sauce', 'other'],
    ['peanut butter', 'other'], ['protein powder', 'supplements'], ['almonds', 'snacks']];
  for (const [nm, cat] of long) assert.ok(days('x', cat, nm) >= 180, `${nm}: ${days('x', cat, nm)} days`);
  const short = [['chicken breast', 'protein', 3], ['ground beef', 'protein', 2], ['atlantic salmon fillet', 'protein', 2], ['ahi tuna steak', 'protein', 4], ['fresh tuna', 'protein', 2], ['baby spinach', 'produce', 5],
    ['tomato', 'produce', 7], ['greek yogurt', 'dairy', 14], ['milk', 'dairy', 7], ['bread', 'carbs', 7]];
  for (const [nm, cat, d] of short) assert.equal(days('x', cat, nm), d, nm);
});

test('products sold frozen start in the freezer; fresh versions do not', () => {
  for (const nm of ['Realgood lightly breaded chicken nuggets', 'chicken nuggets', 'Eggo waffles', 'pancake & sausage on a stick', 'hash browns', 'tater tots']) assert.ok(FREEZER_NAME.test(nm), nm);
  for (const nm of ['Chicken breast', 'Blueberries', 'Potatoes', 'Pancake mix', 'Bread', 'Greek yogurt']) assert.ok(!FREEZER_NAME.test(nm), nm);
});

console.log(`\n${n} tests passed`);
