// Unit tests for lift scores. The pure code lives in src/App.jsx inside the
// EXERCISE LIBRARY markers. Run with: npm test
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const src = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
const a = src.indexOf('// >>> EXERCISE LIBRARY'), b = src.indexOf('// <<< EXERCISE LIBRARY');
const L = new Function(`${src.slice(a, b)}\nreturn { EXERCISE_LIBRARY, EXERCISE_DEMOS, HEIGHT_PICKS, LIFT_SCORE_PARTS, LIFT_SCORES, liftScore, liftScoreSort, LIFT_STUDIES, liftStudies };`)();

let n = 0;
const test = (name, fn) => { fn(); n++; console.log(`ok ${n} - ${name}`); };
const cm = (ft, inch) => (ft * 12 + inch) * 2.54;
const TALL = cm(6, 5), MID = cm(5, 10), SHORT = cm(5, 5);

test('every strength lift has a score, and nothing else does', () => {
  const names = new Set(L.EXERCISE_LIBRARY.map((e) => e.name));
  for (const e of L.EXERCISE_LIBRARY) {
    const scored = !['Cardio', 'Stretching'].includes(e.group);
    assert.equal(!!L.LIFT_SCORES[e.name], scored, `${e.name} (${e.group})`);
  }
  for (const [name, d] of Object.entries(L.LIFT_SCORES)) { assert.ok(names.has(name), `${name} is not in the library`); assert.ok(/^[1-5]{6}$/.test(d), `${name}: ${d}`); }
  assert.ok(Object.keys(L.LIFT_SCORES).length >= 165);
  assert.equal(Math.round(L.LIFT_SCORE_PARTS.reduce((t, p) => t + p[2], 0) * 100), 100);
});

test('the number is the weighted bars, out of 10', () => {
  const s = L.liftScore('Seated Leg Curl', MID); // 5 5 5 4
  assert.deepEqual(s.parts, { stretch: 5, stability: 5, load: 5, joints: 4 });
  assert.equal(s.overall, 9.7); assert.equal(s.fit, null); assert.equal(s.forYou, 9.7);
  assert.equal(L.liftScore('Tricep Kickback', null).overall, 3.9); // 1 2 2 4: (0.35 + 0.5 + 0.5 + 0.6) x 2
  assert.equal(L.liftScore('Running', TALL), null);
  assert.equal(L.liftScore('Butterfly Stretch', TALL), null);
  assert.equal(L.liftScore('Nope', TALL), null);
  for (const name of Object.keys(L.LIFT_SCORES)) { const x = L.liftScore(name, TALL); assert.ok(x.overall >= 2 && x.overall <= 10 && x.forYou >= 2 && x.forYou <= 10, name); }
});

test('height moves the score: the same lift rates differently tall and short', () => {
  const tall = L.liftScore('Back Squat', TALL), short = L.liftScore('Back Squat', SHORT), mid = L.liftScore('Back Squat', MID);
  assert.equal(tall.fit, 2); assert.equal(short.fit, 5); assert.equal(mid.fit, null);
  assert.equal(tall.overall, short.overall);
  assert.ok(tall.forYou < mid.forYou && mid.forYou < short.forYou);
  assert.equal(tall.forYou, Math.round((tall.overall * 0.75 + 2 * 2 * 0.25) * 10) / 10);
  // a tall lifter's squat ranking flips
  assert.ok(L.liftScore('Hack Squat', TALL).forYou > L.liftScore('Back Squat', TALL).forYou);
  assert.ok(L.liftScore('Trap Bar Deadlift', TALL).forYou > L.liftScore('Deadlift', TALL).forYou);
  assert.ok(L.liftScore('Deadlift', SHORT).forYou > L.liftScore('Deadlift', TALL).forYou);
});

test('every height pick is a top fit for that height', () => {
  for (const name of Object.keys(L.HEIGHT_PICKS.tall)) assert.equal(L.liftScore(name, TALL).fit, 5, name);
  for (const name of Object.keys(L.HEIGHT_PICKS.short)) assert.equal(L.liftScore(name, SHORT).fit, 5, name);
});

test('top rated: best for you first, unscored last', () => {
  const list = [{ name: 'Running' }, { name: 'Tricep Kickback' }, { name: 'Seated Leg Curl' }, { name: 'Back Squat' }];
  assert.deepEqual(L.liftScoreSort(list, TALL).map((e) => e.name), ['Seated Leg Curl', 'Back Squat', 'Tricep Kickback', 'Running']);
  const legs = L.liftScoreSort(L.EXERCISE_LIBRARY.filter((e) => e.group === 'Legs'), TALL);
  for (let i = 1; i < legs.length; i++) assert.ok((L.liftScore(legs[i - 1].name, TALL)?.forYou ?? -1) >= (L.liftScore(legs[i].name, TALL)?.forYou ?? -1));
  assert.deepEqual(L.liftScoreSort(null, TALL), []);
});

test('the new lifts are in, and most have a demo', () => {
  const names = new Set(L.EXERCISE_LIBRARY.map((e) => e.name));
  for (const x of ['Smith Machine Squat', 'Hip Adduction Machine', 'Pendulum Squat', 'Belt Squat', 'Sumo Deadlift', 'Machine Pullover', 'Wide-Grip Lat Pulldown', 'Spider Curl', 'Glute-Ham Raise', 'Reverse Hyper', 'Turkish Get-Up', 'Power Clean', 'Box Jump', 'Assault Bike', 'SkiErg', 'Toes-to-Bar', 'Copenhagen Plank']) assert.ok(names.has(x), x);
  assert.ok(L.EXERCISE_LIBRARY.filter((e) => e.group === 'Power and Olympic').length >= 8);
  const strength = L.EXERCISE_LIBRARY.filter((e) => !['Cardio', 'Stretching'].includes(e.group));
  assert.ok(strength.length >= 165);
});

test('studies: each has a DOI link, a finding, and names real lifts', () => {
  const names = new Set(L.EXERCISE_LIBRARY.map((e) => e.name));
  assert.ok(L.LIFT_STUDIES.length >= 20);
  assert.equal(new Set(L.LIFT_STUDIES.map((s) => s.doi)).size, L.LIFT_STUDIES.length);
  for (const s of L.LIFT_STUDIES) {
    assert.ok(/^10\.\d{4,9}\/\S+$/.test(s.doi), s.doi);
    assert.ok(/\d{4}$/.test(s.who) && s.where.length > 5 && s.how.length > 5 && s.found.length > 40 && s.found.length < 240, s.who);
    assert.ok(s.machines || s.lifts.length > 0, s.who);
    for (const l of s.lifts) { assert.ok(names.has(l), `${s.who}: ${l}`); assert.ok(L.LIFT_SCORES[l], `${l} has no score to sit under`); }
  }
});

test('studies: a lift gets its own, machines also get the general review, most lifts get none', () => {
  assert.deepEqual(L.liftStudies('Seated Leg Curl').map((s) => s.who), ['Maeo et al., 2021', 'Haugen et al., 2023']);
  assert.deepEqual(L.liftStudies('Nordic Curl').map((s) => s.who), ['van Dyk et al., 2019']);
  assert.equal(L.liftStudies('Back Squat').length, 3);
  assert.deepEqual(L.liftStudies('Smith Machine Squat').map((s) => s.who), ['Haugen et al., 2023']);
  assert.deepEqual(L.liftStudies('Barbell Row'), []);
  assert.deepEqual(L.liftStudies('Stationary Bike'), []); // a machine, but not a scored lift
  assert.deepEqual(L.liftStudies('Nope'), []);
  assert.ok(L.liftStudies('Cable Lateral Raises')[0].against);
  const direct = L.EXERCISE_LIBRARY.filter((e) => L.LIFT_STUDIES.some((s) => s.lifts.includes(e.name))).length;
  assert.ok(direct >= 25 && direct <= 40, `${direct} lifts with a direct study`);
});

console.log(`\n${n} lift score tests passed`);
