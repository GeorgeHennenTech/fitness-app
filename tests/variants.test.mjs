// Tests for "Did it as" versions of a planned lift. The code lives in src/App.jsx. Run with: npm test
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const src = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
const cut = (a, b) => { const i = src.indexOf(a), j = src.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return src.slice(i, j); };
const store = {};
const V = new Function('store', `
const storage = { get: async (k) => store[k] ?? null, list: async (p) => Object.keys(store).filter((k) => k.startsWith(p)) };
const today = () => '2026-12-25';
const addDays = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);
${cut('// >>> OVERLOAD', '// <<< OVERLOAD')}\n${cut('// >>> WEIGHT WORDS', '// <<< WEIGHT WORDS')}\n${cut('// >>> VARIANTS', '// <<< VARIANTS')}
${cut('const EXERCISE_ROWS = [', '\n];')}\n];
const EXERCISE_LIBRARY = EXERCISE_ROWS.map(([name, group, equipment, pattern, muscles]) => ({ name, group, equipment, pattern, muscles }));
const exWeight = (e) => weightWords(e, EXERCISE_LIBRARY.find((l) => l.name === e.name)?.equipment, overloadOneSide(e));
${cut('const MUSCLE_MAP = {', '// >>> MEAL TREE ENGINE')}
for (const e of EXERCISE_LIBRARY) if (!MUSCLE_MAP[e.name] && e.muscles.length) MUSCLE_MAP[e.name] = e.muscles;
${cut('const PHASE_PROFILES = {', '// Decide what to recommend')}
${cut('function computeProgression(', '// The effort for a first session')}
return { EXERCISE_LIBRARY, exWeight, computeProgression, computeWeeklyVolume, variantClean, variantSuggest, variantsOf, variantFor, variantAs, variantMove, variantExercise, variantSet, variantSlotOf };`)(store);
let n = 0;
const test = async (name, fn) => { await fn(); n++; console.log(`ok ${n} - ${name}`); };
const row = { name: 'Barbell Row', sets: 3, reps: '8-10', repMin: 8, repMax: 10, track: true, progression: 5, rpe: '8' };
const sets = (w, r, k = 3) => Array.from({ length: k }, () => ({ weight: String(w), reps: String(r) }));
const histOf = (workouts, name) => workouts.filter((w) => w.entry.sets[name]).map((w) => ({ date: w.date, sets: w.entry.sets[name] })).sort((a, b) => b.date.localeCompare(a.date));

await test('suggestions: same movement and main muscle, other equipment', () => {
  const s = (x) => V.variantSuggest(x, V.EXERCISE_LIBRARY);
  assert.deepEqual(s('Barbell Row').slice(0, 3), ['Smith Machine Row', 'Pendlay Row', 'Chest-Supported Row']);
  assert.ok(s('Lat Pulldown (med grip)').includes('Machine Lat Pulldown') && s('Lat Pulldown (med grip)').includes('Assisted Pull-Ups'));
  assert.ok(s('Flat Barbell Bench Press').includes('Flat DB Bench Press') && s('Flat Barbell Bench Press').includes('Smith Machine Bench Press'));
  assert.ok(!s('Seated Cable Row').some((x) => /Pulldown/.test(x))); assert.deepEqual(s('My Own Lift'), []);
  for (const l of V.EXERCISE_LIBRARY) for (const v of s(l.name)) assert.ok(V.EXERCISE_LIBRARY.some((e) => e.name === v) && v !== l.name);
});
await test('your own list wins, holds four, and can be empty', () => {
  assert.deepEqual(V.variantsOf({ ...row, variants: [] }, V.EXERCISE_LIBRARY), []);
  assert.deepEqual(V.variantsOf({ ...row, variants: ['Barbell Row', 'A', 'A', 'B', 'C', 'D', 'E'] }, V.EXERCISE_LIBRARY), ['A', 'B', 'C', 'D']);
  assert.deepEqual(V.variantsOf({ ...row, track: false }, V.EXERCISE_LIBRARY), []);
});
await test('Barbell Row progression ignores Smith sets', () => {
  const w = [['2026-12-01', 'Barbell Row', 135, 10], ['2026-12-08', 'Smith Machine Row', 185, 10], ['2026-12-15', 'Smith Machine Row', 185, 6]]
    .map(([date, name, lb, r]) => ({ date, entry: { sets: { [name]: sets(lb, r) }, ...(name !== 'Barbell Row' ? { as: { 'Barbell Row': name } } : {}) } }));
  const bar = V.computeProgression(row, histOf(w, 'Barbell Row'), 'bulk');
  assert.equal(bar.from ?? bar.weight, 135);
  assert.deepEqual(bar, V.computeProgression(row, histOf(w.slice(0, 1), 'Barbell Row'), 'bulk'));
  const smith = V.computeProgression(V.variantExercise(row, 'Smith Machine Row'), histOf(w, 'Smith Machine Row'), 'bulk');
  assert.equal(smith.weight, 185);
});
await test('weekly volume counts Smith Row sets for back and lats', async () => {
  for (const k of Object.keys(store)) delete store[k];
  store['workout:2026-12-24'] = { sets: { 'Smith Machine Row': sets(185, 8) }, completed: { 'Barbell Row': true }, as: { 'Barbell Row': 'Smith Machine Row' } };
  const v = await V.computeWeeklyVolume();
  assert.equal(v.counts.back, 3); assert.ok(v.counts.lats > 0); assert.deepEqual(v.untracked, []);
  // a version the map doesn't know counts as the planned lift, so no volume is lost
  store['workout:2026-12-24'] = { sets: { 'Gym Special Row': sets(100, 8) }, as: { 'Barbell Row': 'Gym Special Row' } };
  assert.equal((await V.computeWeeklyVolume()).counts.back, 3);
});
await test('the version used last time is preselected', () => {
  const o = { remembered: { 'Barbell Row': 'Smith Machine Row' }, variants: ['Smith Machine Row'] };
  assert.equal(V.variantFor('Barbell Row', { ...o, as: {}, sets: {}, completed: {} }), 'Smith Machine Row');
  assert.equal(V.variantFor('Barbell Row', { ...o, variants: [] }), 'Barbell Row'); // since taken off the list
  assert.equal(V.variantFor('Barbell Row', { ...o, as: { 'Barbell Row': 'Pendlay Row' } }), 'Pendlay Row');
});
await test('old logs with no `as` read as the planned lift', async () => {
  const o = { remembered: { 'Barbell Row': 'Smith Machine Row' }, variants: ['Smith Machine Row'] };
  assert.equal(V.variantFor('Barbell Row', { ...o, sets: { 'Barbell Row': sets(135, 8) } }), 'Barbell Row');
  assert.equal(V.variantFor('Barbell Row', { ...o, sets: {}, completed: { 'Barbell Row': true } }), 'Barbell Row');
  for (const k of Object.keys(store)) delete store[k];
  store['workout:2026-12-24'] = { 'Barbell Row': sets(135, 8) }; // the oldest shape, sets at the top level
  assert.equal((await V.computeWeeklyVolume()).counts.back, 3);
});
await test('`as` is saved only for slots done as something else', () => {
  const s = { 'Smith Machine Row': sets(185, 8), 'Back Squat': sets(225, 5) };
  assert.deepEqual(V.variantAs(['Barbell Row', 'Back Squat'], { 'Barbell Row': 'Smith Machine Row', 'Back Squat': 'Back Squat' }, s, {}, {}), { 'Barbell Row': 'Smith Machine Row' });
  assert.deepEqual(V.variantAs(['Barbell Row'], { 'Barbell Row': 'Smith Machine Row' }, {}, {}, {}), {});
  assert.deepEqual(V.variantAs(['Barbell Row'], { 'Barbell Row': 'Smith Machine Row' }, {}, { 'Barbell Row': true }, {}), { 'Barbell Row': 'Smith Machine Row' });
});
await test('moving sets keeps every one of them', () => {
  assert.deepEqual(V.variantMove({ 'Barbell Row': sets(135, 8, 2) }, 'Barbell Row', 'Pendlay Row'), { 'Pendlay Row': sets(135, 8, 2) });
  assert.equal(V.variantMove({ A: sets(1, 1, 2), B: sets(2, 2, 1) }, 'A', 'B').B.length, 3);
});
await test('the weight wording follows the version, with its own settings', () => {
  const lat = { ...row, name: 'Lat Pulldown (med grip)', equip: 'stack' };
  assert.equal(V.exWeight(V.variantExercise(lat, 'Pull-Ups')).unit, 'lb added');
  assert.equal(V.exWeight(V.variantExercise(row, 'Chest-Supported Row')).head, 'lb per dumbbell');
  assert.equal(V.exWeight(V.variantExercise({ ...lat, vset: { 'Machine Lat Pulldown': { equip: 'plates', sled: false } } }, 'Machine Lat Pulldown')).head, 'lb of plates, total');
  assert.equal(V.variantSet({ X: { equip: 'db' } }, ['Y']), null);
});
console.log(`\n${n} variants tests passed`);
