// Tests for the guide (the lessons that point at parts of the app). The pure
// code lives in src/App.jsx between the TOUR markers. Run with: npm test
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const src = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
const a = src.indexOf('// >>> TOUR'), b = src.indexOf('// <<< TOUR');
assert.ok(a >= 0 && b > a, 'could not find the TOUR block');
const T = new Function(`${src.slice(a, b)}\nreturn { TOUR_TABS, TOUR_CHAPTERS, tourClean, tourNext, tourAfter, tourScrollBy, tourPlace };`)();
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
      assert.ok(!/[—–]/.test(s.title + s.text + (s.miss || '')), `${c.id}: ${s.title} has a dash`);
      // the line shown when the thing is not there says why, and stays short
      if (s.miss) { assert.ok(s.target, `${c.id}: ${s.title} has a miss line but no target`); assert.ok(s.miss.length <= 170, `${c.id}: ${s.title} miss is ${s.miss.length} long`); }
      // a step is on a tab or in Settings, never both
      if (s.settings) assert.ok(!s.tab, `${c.id}: ${s.title} is in Settings and on a tab`);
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
  assert.deepEqual(T.tourClean(null), { done: {}, offer: true, at: null });
  assert.deepEqual(T.tourClean({ done: { start: 5, nope: 9, day: 'x' }, offer: false }), { done: { start: 5 }, offer: false, at: null });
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

test('a lesson left part way is remembered, and only a real step counts', () => {
  const day = T.TOUR_CHAPTERS.find((c) => c.id === 'day');
  assert.deepEqual(T.tourClean({ at: { id: 'day', i: 3 } }).at, { id: 'day', i: 3 });
  assert.deepEqual(T.tourClean({ at: { id: 'day', i: '2' } }).at, { id: 'day', i: 2 });
  assert.equal(T.tourClean({ at: { id: 'day', i: 0 } }).at, null);                    // the first step is just a fresh start
  assert.equal(T.tourClean({ at: { id: 'day', i: day.steps.length } }).at, null);     // past the end
  assert.equal(T.tourClean({ at: { id: 'nope', i: 2 } }).at, null);
  assert.equal(T.tourClean({ at: { id: 'day', i: 'x' } }).at, null);
  assert.equal(T.tourClean({ at: 'day' }).at, null);
});

test('the lesson offered after one is the next unfinished one', () => {
  const ids = T.TOUR_CHAPTERS.map((c) => c.id), all = Object.fromEntries(ids.map((id) => [id, 1]));
  assert.equal(T.tourAfter({}, ids[0]), ids[1]);
  assert.equal(T.tourAfter({ [ids[1]]: 1 }, ids[0]), ids[2]);                          // skips a finished one
  assert.equal(T.tourAfter({}, ids[ids.length - 1]), ids[0]);                          // wraps to one skipped earlier
  assert.equal(T.tourAfter(all, ids[0]), null);
  const butLast = { ...all }; delete butLast[ids[ids.length - 1]];
  assert.equal(T.tourAfter(butLast, ids[ids.length - 1]), null);                       // never offers itself
  assert.equal(T.tourAfter(null, 'nope'), ids[0]);
});

test('a target is scrolled to the middle, or near the top when tall', () => {
  assert.equal(T.tourScrollBy(600, 50, 812), 600 - 261);   // (812 - 50) / 2 - 120 = 261
  assert.equal(T.tourScrollBy(600, 400, 812), 600 - 96);   // taller than 40% of the screen
  assert.equal(T.tourScrollBy(261, 50, 812), 0);
  assert.equal(T.tourScrollBy(100, 300, 500), 4);          // short screen: never closer to the top than 96
});

test('a lesson never shares a React key with a tab', () => {
  // The lesson overlay and the tab's <main> are siblings. With the same key
  // (lesson "food", tab "food") React left the old tab on the page.
  assert.ok(rest.includes('<TourOverlay key={`lesson-${tourOn}`}'), 'the overlay key must be prefixed');
  assert.ok(rest.includes('<main key={tab}'), 'the tab view is keyed by tab');
});

console.log(`\n${n} tour tests passed`);
