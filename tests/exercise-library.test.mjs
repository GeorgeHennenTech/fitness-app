// Unit tests for the exercise library. The pure block lives in src/App.jsx
// between the EXERCISE LIBRARY markers. Run with: npm test
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const src = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
const a = src.indexOf('// >>> EXERCISE LIBRARY'), b = src.indexOf('// <<< EXERCISE LIBRARY');
assert.ok(a >= 0 && b > a, 'could not find the EXERCISE LIBRARY block');
const L = new Function(`${src.slice(a, b)}\nreturn { EXERCISE_GROUPS, EXERCISE_LIBRARY, HEIGHT_CUES, HEIGHT_PICKS, heightBand, heightText, exercisePattern, exerciseHeightCues, exerciseRecommended, exercisePrefsToggle, exerciseAll, exerciseFilter, scheduleDaysWith, scheduleAddExercise, scheduleRemoveExercise, LIBRARY_GUIDES, EXERCISE_DEMOS, exerciseDemoPick };`)();
const MUSCLES = ['back', 'biceps', 'calves', 'chest', 'core', 'forearms', 'front delts', 'glutes', 'hamstrings', 'lats', 'quads', 'rear delts', 'side delts', 'traps', 'triceps', 'upper chest'];

let n = 0;
const test = (name, fn) => { fn(); n++; console.log(`ok ${n} - ${name}`); };
const cm = (ft, inch) => (ft * 12 + inch) * 2.54;

test('the library is well formed', () => {
  assert.ok(L.EXERCISE_LIBRARY.length >= 100);
  assert.equal(new Set(L.EXERCISE_LIBRARY.map((e) => e.name)).size, L.EXERCISE_LIBRARY.length);
  for (const e of L.EXERCISE_LIBRARY) {
    assert.ok(L.EXERCISE_GROUPS.includes(e.group), `${e.name}: group ${e.group}`);
    assert.ok(L.HEIGHT_CUES[e.pattern], `${e.name}: pattern ${e.pattern}`);
    for (const m of e.muscles) assert.ok(MUSCLES.includes(m), `${e.name}: muscle ${m}`);
    assert.ok(e.group === 'Cardio' || e.muscles.length > 0, `${e.name}: no muscles`);
  }
  for (const g of L.EXERCISE_GROUPS.slice(0, 8)) assert.ok(L.EXERCISE_LIBRARY.some((e) => e.group === g), g);
});

test('height bands and wording', () => {
  assert.equal(L.heightBand(cm(6, 5)), 'tall'); assert.equal(L.heightBand(cm(6, 2)), 'tall');
  assert.equal(L.heightBand(cm(6, 1)), 'mid'); assert.equal(L.heightBand(cm(5, 7)), 'mid');
  assert.equal(L.heightBand(cm(5, 6)), 'short'); assert.equal(L.heightBand(null), null); assert.equal(L.heightBand(0), null);
  assert.equal(L.heightText(cm(6, 5)), `6'5"`); assert.equal(L.heightText(cm(5, 11)), `5'11"`); assert.equal(L.heightText(null), '');
});

test('height cues follow the movement, and only tall or short lifters get them', () => {
  const tall = cm(6, 5);
  assert.ok(L.exerciseHeightCues('Back Squat', tall).length >= 3);
  assert.deepEqual(L.exerciseHeightCues('Back Squat', tall), L.HEIGHT_CUES.squat.tall);
  assert.deepEqual(L.exerciseHeightCues('Deadlift', tall), L.HEIGHT_CUES.hinge.tall);
  assert.deepEqual(L.exerciseHeightCues('Flat Barbell Bench Press', cm(5, 4)), L.HEIGHT_CUES.bench.short);
  assert.deepEqual(L.exerciseHeightCues('Back Squat', cm(5, 10)), []);
  assert.deepEqual(L.exerciseHeightCues('Back Squat', null), []);
  // Names that are only in a plan still find a pattern.
  assert.equal(L.exercisePattern('Goblet Squat (light)'), 'squat');
  assert.equal(L.exercisePattern('Light RDL (empty bar)'), 'hinge');
  assert.equal(L.exercisePattern('Light Face Pulls'), 'raise');
  assert.equal(L.exercisePattern('Morning Walk'), 'cardio');
  assert.equal(L.exercisePattern('Chin Tucks'), 'mobility');
  assert.equal(L.exercisePattern('Serratus Push-Ups'), 'pushup');
  assert.equal(L.exercisePattern('Hanging Knee Raises'), 'hang');
  assert.equal(L.exercisePattern('Something Unknown'), 'mobility');
  assert.deepEqual(L.exerciseHeightCues('Chin Tucks', tall), []);
});

test('picks exist for tall and short lifters, each with a reason, and name real exercises', () => {
  const names = new Set(L.EXERCISE_LIBRARY.map((e) => e.name));
  for (const band of ['tall', 'short']) for (const k of Object.keys(L.HEIGHT_PICKS[band])) { assert.ok(names.has(k), `${band}: ${k}`); assert.ok(L.HEIGHT_PICKS[band][k].length > 20); }
  const tall = L.exerciseRecommended(cm(6, 5));
  assert.ok(tall.length >= 18 && tall.every((e) => e.why));
  assert.ok(tall.some((e) => e.name === 'Trap Bar Deadlift') && !tall.some((e) => e.name === 'Back Squat'));
  assert.ok(L.exerciseRecommended(cm(5, 5)).some((e) => e.name === 'Back Squat'));
  assert.deepEqual(L.exerciseRecommended(cm(5, 10)), []);
  assert.deepEqual(L.exerciseRecommended(null), []);
});

test('favorites and least favorites: one list at a time, tap again to clear', () => {
  let p = L.exercisePrefsToggle({ fav: [], avoid: [] }, 'Deadlift', 'fav');
  assert.deepEqual(p, { fav: ['Deadlift'], avoid: [] });
  p = L.exercisePrefsToggle(p, 'Deadlift', 'avoid');
  assert.deepEqual(p, { fav: [], avoid: ['Deadlift'] });
  p = L.exercisePrefsToggle(p, 'Deadlift', 'avoid');
  assert.deepEqual(p, { fav: [], avoid: [] });
  assert.deepEqual(L.exercisePrefsToggle(undefined, 'Dips', 'fav'), { fav: ['Dips'], avoid: [] });
});

test('plan names join the list, and filters work', () => {
  const all = L.exerciseAll(['Chin Tucks', 'Deadlift', 'Chin Tucks', 'Morning Walk']);
  assert.equal(all.length, L.EXERCISE_LIBRARY.length + 2);
  assert.equal(all.find((e) => e.name === 'Chin Tucks').group, 'Mobility and warm-up');
  assert.equal(all.find((e) => e.name === 'Morning Walk').group, 'Cardio');
  const hm = L.exerciseFilter(all, { q: 'hamstrings machine' }).map((e) => e.name);
  assert.ok(hm.includes('Hamstring Curl') && hm.includes('Seated Leg Curl') && !hm.includes('Deadlift') && !hm.includes('Leg Extension'));
  assert.deepEqual(L.exerciseFilter(all, { q: 'nordic' }).map((e) => e.name), ['Nordic Curl']);
  assert.ok(L.exerciseFilter(all, { group: 'Chest' }).length >= 10);
  assert.deepEqual(L.exerciseFilter(all, { names: ['Dips', 'Nope'] }).map((e) => e.name), ['Dips']);
  assert.equal(L.exerciseFilter(all, {}).length, all.length);
});

test('adding to and removing from a day leaves the original plan alone', () => {
  const plan = { 1: { name: 'Legs', type: 'lift', blocks: [{ name: 'Warm-Up', exercises: [{ name: 'Leg Swings' }] }, { name: 'Main Lifts', exercises: [{ name: 'Deadlift' }] }, { name: 'Posture Reset', exercises: [] }] }, 2: { name: 'Rest', type: 'rest', blocks: [] } };
  const before = JSON.stringify(plan);
  const added = L.scheduleAddExercise(plan, 1, 'Leg Extension');
  assert.equal(JSON.stringify(plan), before);
  assert.deepEqual(added[1].blocks[1].exercises.map((e) => e.name), ['Deadlift', 'Leg Extension']); // the last block that is not warm-up or posture
  assert.equal(added[1].blocks[1].exercises[1].sets, 3); assert.equal(added[1].blocks[1].exercises[1].track, true);
  assert.deepEqual(L.scheduleDaysWith(added, 'Leg Extension'), [1]);
  assert.equal(JSON.stringify(L.scheduleAddExercise(added, 1, 'Leg Extension')), JSON.stringify(added)); // no doubles
  const rest = L.scheduleAddExercise(plan, 2, 'Stationary Bike');
  assert.deepEqual(rest[2].blocks, [{ name: 'Added', exercises: [{ name: 'Stationary Bike', sets: 1, reps: '20 min', track: false }] }]);
  assert.deepEqual(L.scheduleRemoveExercise(rest, 2, 'Stationary Bike')[2].blocks, []);
  assert.equal(JSON.stringify(L.scheduleRemoveExercise(added, 1, 'Leg Extension')), before);
  assert.equal(JSON.stringify(L.scheduleAddExercise(plan, 9, 'Dips')), before); // no such day
});

test('every library exercise has written cues', () => {
  const fa = src.indexOf('const FORM_GUIDES = {'), fb = src.indexOf('\n};', fa);
  const built = new Set([...src.slice(fa, fb).matchAll(/\n  (?:'([^']+)'|(\w+)): \{/g)].map((m) => m[1] || m[2]));
  for (const e of L.EXERCISE_LIBRARY) assert.ok(built.has(e.name) || L.LIBRARY_GUIDES[e.name], `${e.name} has no cues`);
  const names = new Set(L.EXERCISE_LIBRARY.map((e) => e.name));
  for (const [name, g] of Object.entries(L.LIBRARY_GUIDES)) {
    assert.ok(names.has(name), `${name} is not in the library`);
    assert.ok(g.cues.length >= 3 && g.cues.every((c) => c.length >= 10) && g.avoid.length > 10, name);
  }
});

test('live demos: ids or search terms, and a search result is used only on a name match', () => {
  for (const [name, d] of Object.entries(L.EXERCISE_DEMOS)) assert.ok((/^[A-Za-z0-9]{7}$/.test(d.id || '') ? 1 : 0) + (d.q ? 1 : 0) === 1, name);
  const url = (id) => `https://static.exercisedb.dev/media/${id}.gif`;
  const res = [{ name: 'cable deadlift', gifUrl: url('eGDudUV') }, { name: 'Trap Bar Deadlift', gifUrl: url('jQGwmxN') }];
  assert.equal(L.exerciseDemoPick('trap bar deadlift', res), url('jQGwmxN'));
  assert.equal(L.exerciseDemoPick('pull-up', [{ name: 'pull up (neutral grip)', gifUrl: url('abc1234') }]), url('abc1234')); // starts with the query
  assert.equal(L.exerciseDemoPick('leg swing', [{ name: 'kettlebell swing', gifUrl: url('UHJlbu3') }]), null); // not the same lift
  assert.equal(L.exerciseDemoPick('pull-up', [{ name: 'pull-up', gifUrl: 'https://evil.example/x.gif' }]), null); // only their media host
  assert.equal(L.exerciseDemoPick('pull-up', undefined), null);
});

console.log(`\n${n} exercise library tests passed`);
