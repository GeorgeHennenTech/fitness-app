// The calorie bar on Food's top card. The pure code lives in src/App.jsx between the FOOD BAR markers.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const src = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
const a = src.indexOf('// >>> FOOD BAR'), b = src.indexOf('// <<< FOOD BAR');
assert.ok(a >= 0 && b > a, 'could not find the FOOD BAR block');
const { foodBarBlocks } = new Function(`${src.slice(a, b)}\nreturn { foodBarBlocks };`)();
let n = 0; const test = (name, fn) => { fn(); n++; console.log(`ok ${n} - ${name}`); };
const near = (x, y) => assert.ok(Math.abs(x - y) < 1e-9, `${x} is not ${y}`);

test('one block per meal eaten, then the planned meals, on the target scale', () => {
  const r = foodBarBlocks([{ cal: 400, mealSlot: 'breakfast' }, { cal: '100', mealSlot: 'breakfast' }, { cal: 500, mealSlot: 'lunch' }], { dinner: { kcal: 600 }, snack_1: { kcal: 0 } }, 2000);
  assert.deepEqual(r.blocks.map((x) => [x.key, x.kcal, x.eaten]), [['breakfast', 500, true], ['lunch', 500, true], ['dinner', 600, false]]);
  near(r.now, 50); near(r.blocks[2].left, 50); near(r.blocks[2].width, 30); near(r.target, 100);
});
test('heading past the target shrinks the scale and moves the target tick in', () => {
  const r = foodBarBlocks([{ cal: 2000 }], { dinner: { kcal: 500 } }, 2000);
  near(r.target, 80); near(r.now, 80); near(r.blocks[1].left + r.blocks[1].width, 100); assert.equal(r.blocks[0].key, 'other');
});
test('nothing logged, no plan, or no target', () => {
  assert.deepEqual(foodBarBlocks([], {}, 2000).blocks, []); assert.equal(foodBarBlocks([], null, 2000).now, 0);
  assert.deepEqual(foodBarBlocks(null, null, 0).blocks, []);
  near(foodBarBlocks([{ cal: 300 }], null, 0).now, 100);
});
console.log(`\n${n} food bar tests passed`);
