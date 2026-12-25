// Tests for Eating out: tags, place matching and ranking. The code lives in src/App.jsx. Run with: npm test
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const src = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
const block = src.slice(src.indexOf('// >>> EATING OUT'), src.indexOf('// <<< EATING OUT'));
const E = new Function(`${block}\nreturn { EATOUT_RULES, eatoutTargets, eatoutAutoTag, eatoutTag, eatoutWhy, eatoutShows, eatoutFilterFor, eatoutRange, eatoutSamePlace, eatoutMatch, eatoutPlaces, eatoutRank, eatoutClean, eatoutSource };`)();
let n = 0; const test = (name, fn) => { fn(); n++; console.log(`ok ${n} - ${name}`); };
const T = { cut: 2100, bulk: 3000 }; // cut line 735 kcal, bulk line 750
const o = (cal, protein, carbs, fat, more = {}) => ({ id: 'x', restaurant: 'Chipotle', name: 'Bowl', order: '', cal, protein, carbs, fat, tagAuto: true, ...more });
test('tags: cut, bulk, both and treat', () => {
  assert.equal(E.eatoutAutoTag(o(640, 52, 40, 30), T), 'cut');     // fat is 42% of kcal, so no bulk
  assert.equal(E.eatoutAutoTag(o(640, 60, 60, 16), T), 'both');    // lean, and a side takes it over the bulk line
  assert.equal(E.eatoutAutoTag(o(420, 45, 30, 12), T), 'cut');     // too small even with a side
  assert.equal(E.eatoutAutoTag(o(1050, 70, 120, 32), T), 'bulk');
  assert.equal(E.eatoutAutoTag(o(1200, 50, 90, 70), T), 'treat');  // too fatty
  assert.equal(E.eatoutAutoTag(o(500, 25, 60, 15), T), 'treat');   // too little protein
  assert.equal(E.eatoutAutoTag(o(700, 45, 90, 18), T), 'treat');   // 26% protein, and under the bulk line
});
test('a target change re-tags, but not a tag you set', () => {
  const x = o(820, 65, 80, 24);
  assert.equal(E.eatoutTag(x, T), 'bulk'); assert.equal(E.eatoutTag(x, { cut: 2500, bulk: 3400 }), 'both');
  assert.equal(E.eatoutTag({ ...x, tagAuto: false, tag: 'treat' }, T), 'treat');
});
test('cut and bulk days come from your phase, then maintenance', () => {
  assert.deepEqual(E.eatoutTargets(2100, 'cut', 2600), { cut: 2100, bulk: 2850 });
  assert.deepEqual(E.eatoutTargets(3000, 'bulk', 2700), { cut: 2200, bulk: 3000 });
  assert.deepEqual(E.eatoutTargets(2500, 'recomp', null), { cut: 2000, bulk: 2750 });
});
test('the reason line', () => assert.equal(E.eatoutWhy(o(640, 52, 40, 30), T), 'Cut · 640 kcal, 52 g protein (33% of kcal)'));
test('filters start on your phase, and both shows in each', () => {
  assert.equal(E.eatoutFilterFor('cut'), 'cut'); assert.equal(E.eatoutFilterFor('recomp'), 'all');
  assert.ok(E.eatoutShows('both', 'cut') && E.eatoutShows('both', 'bulk') && !E.eatoutShows('both', 'treat') && !E.eatoutShows('bulk', 'cut') && E.eatoutShows('treat', 'all'));
});
test('restaurant names match loosely', () => {
  assert.ok(E.eatoutSamePlace('Chipotle', 'chipotle mexican grill')); assert.ok(E.eatoutSamePlace("Wendy's", 'wendys'));
  assert.ok(E.eatoutSamePlace('Chiptole', 'Chipotle')); assert.ok(!E.eatoutSamePlace('Cava', 'Chipotle')); assert.ok(!E.eatoutSamePlace('Five Guys', 'Five Below'));
  assert.ok(E.eatoutMatch('chipotle mexican grill', o(1, 1, 1, 1))); assert.ok(E.eatoutMatch('chip', o(1, 1, 1, 1))); assert.ok(!E.eatoutMatch('cava', o(1, 1, 1, 1)));
  assert.equal(E.eatoutPlaces([o(1, 1, 1, 1), o(1, 1, 1, 1, { restaurant: 'Chipotle Mexican Grill' })]).length, 1);
});
test('eating out ranks by what is left', () => {
  const list = [o(1300, 45, 140, 60, { id: 'big' }), o(620, 58, 55, 16, { id: 'fit' }), o(350, 20, 40, 12, { id: 'small' })];
  assert.deepEqual(E.eatoutRank(list, { cal: 640, protein: 60, carbs: 55, fat: 18 }).map((x) => x.id), ['fit', 'small', 'big']);
  assert.equal(E.eatoutRank(list, { cal: 1400, protein: 60, carbs: 150, fat: 55 })[0].id, 'big');
});
test('AI numbers carry a range; published ones do not', () => {
  assert.deepEqual(E.eatoutRange(o(1000, 50, 0, 0, { source: 'ai', confidence: 'low' })).cal, [750, 1250]);
  assert.equal(E.eatoutRange(o(1000, 50, 0, 0, { source: 'official' })), null);
  assert.deepEqual(E.eatoutSource({ confidence: 'high' }, 'restaurant'), { source: 'official' });
  assert.equal(E.eatoutSource({ confidence: 'high' }, 'text').source, 'ai');
});
test('saving cleans the order', () => {
  const c = E.eatoutClean({ id: 'a', restaurant: ' Cava ', order: 'Bowl, chicken', cal: '640.4', protein: '52', price: '13.456', source: 'ai', confidence: 'medium' });
  assert.equal(c.name, 'Bowl'); assert.equal(c.cal, 640); assert.equal(c.price, 13.46); assert.ok(!('pairId' in c));
});
console.log(`\n${n} eating out tests passed`);
