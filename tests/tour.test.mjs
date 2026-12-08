// Tests for the guide (the lessons that point at parts of the app). The pure
// code lives in src/App.jsx between the TOUR markers. Run with: npm test
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const src = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
const a = src.indexOf('// >>> TOUR'), b = src.indexOf('// <<< TOUR');
assert.ok(a >= 0 && b > a, 'could not find the TOUR block');
const T = new Function(`${src.slice(a, b)}\nreturn { TOUR_TABS, TOUR_CHAPTERS, tourClean, tourNext, tourPlace };`)();
const rest = src.slice(0, a) + src.slice(b);

let n = 0;
const test = (name, fn) => { fn(); n++; console.log(`ok ${n} - ${name}`); };

test('lessons are well formed', () => {
  const ids = T.TOUR_CHAPTERS.map((c) => c.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(ids[0], 'start');
  for (const c of T.TOUR_CHAPTERS) {
    assert.ok(c.title && c.about, c.id);
    assert.ok(c.steps.length >= 3 && c.steps.length <= 10, `${c.id} has ${c.steps.length} steps`);
    for (const s of c.steps) {
      assert.ok(s.title && s.title.length <= 28, `${c.id}: ${s.title}`);
      assert.ok(s.text && s.text.length <= 240, `${c.id}: ${s.title} is ${s.text.length} long`);
      if (s.tab) assert.ok(T.TOUR_TABS.includes(s.tab), `${c.id}: tab ${s.tab}`);
      assert.ok(!/[—–]/.test(s.title + s.text), `${c.id}: ${s.title} has a dash`);
    }
  }
});

test('every element a lesson points at or taps exists in the app', () => {
  for (const c of T.TOUR_CHAPTERS) for (const s of c.steps) for (const sel of [s.target, ...(s.go || [])].filter(Boolean)) {
    const m = /^\[(data-[a-z0-9-]+)(?:="([^"]+)")?\]$/.exec(sel);
    assert.ok(m, `${c.id}: odd selector ${sel}`);
    const [, attr, val] = m;
    assert.ok(new RegExp(`\\b${attr}\\b`).test(rest), `${c.id}: nothing has ${attr}`);
    // a fixed value must be written out, or the attribute must take a computed value
    if (val) assert.ok(rest.includes(`${attr}="${val}"`) || rest.includes(`${attr}={`), `${c.id}: nothing has ${sel}`);
  }
});

test('saved state is tidied and the next lesson is found', () => {
  assert.deepEqual(T.tourClean(null), { done: {}, offer: true });
  assert.deepEqual(T.tourClean({ done: { start: 5, nope: 9, day: 'x' }, offer: false }), { done: { start: 5 }, offer: false });
  assert.equal(T.tourNext({}), 'start'); assert.equal(T.tourNext({ start: 1 }), 'day');
  assert.equal(T.tourNext(Object.fromEntries(T.TOUR_CHAPTERS.map((c) => [c.id, 1]))), null);
});

test('the card goes under, over, or along the bottom', () => {
  const none = T.tourPlace(null, 200, 375, 812);
  assert.equal(none.arrow, null); assert.equal(none.top, 306); assert.equal(none.width, 351); assert.equal(none.left, 12);
  const under = T.tourPlace({ top: 100, bottom: 150, left: 20, width: 100, height: 50 }, 200, 375, 812);
  assert.equal(under.arrow, 'up'); assert.equal(under.top, 166); assert.equal(under.arrowX, 58);
  const over = T.tourPlace({ top: 700, bottom: 780, left: 300, width: 60, height: 80 }, 200, 375, 812);
  assert.equal(over.arrow, 'down'); assert.equal(over.top, 484); assert.equal(over.arrowX, 318);
  const tall = T.tourPlace({ top: 96, bottom: 900, left: 12, width: 351, height: 804 }, 200, 375, 812);
  assert.equal(tall.top, 600); assert.equal(tall.clip, 584); assert.equal(tall.arrow, null);
  // the arrow stays inside the card on a target at the screen edge
  assert.equal(T.tourPlace({ top: 100, bottom: 150, left: 0, width: 10, height: 50 }, 200, 375, 812).arrowX, 26);
});

console.log(`\n${n} tour tests passed`);
