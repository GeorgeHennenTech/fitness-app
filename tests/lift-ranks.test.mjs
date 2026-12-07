// Tests for lift ranks. The pure code lives in src/App.jsx between the
// LIFT RANKS markers. Run with: npm test
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const src = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
const a = src.indexOf('// >>> LIFT RANKS'), b = src.indexOf('// <<< LIFT RANKS');
assert.ok(a >= 0 && b > a, 'could not find the LIFT RANKS block');
const R = new Function(`${src.slice(a, b)}\nreturn { RANK_TIERS, RANK_BASE, RANK_LIFTS, RANK_REPS, RANK_ALIASES, rankKey, rankCanon, rankProfile, rankHeightFactor, rankLines, rankPlace, rankRepsEquivalent, rankGather, rankPersonalLines, rankAll, rankCounts };`)();
const la = src.indexOf('// >>> EXERCISE LIBRARY'), lb = src.indexOf('// <<< EXERCISE LIBRARY');
const { EXERCISE_LIBRARY } = new Function(`${src.slice(la, lb)}\nreturn { EXERCISE_LIBRARY };`)();

let n = 0;
const test = (name, fn) => { fn(); n++; console.log(`ok ${n} - ${name}`); };
const man = R.rankProfile({ sex: 'male', lb: 180, cm: 177.8 });
const woman = R.rankProfile({ sex: 'female', lb: 140, cm: 163.8 });
const w = (date, sets) => ({ date, entry: { sets } });

test('every ranked lift is a real library exercise, and each base lift is ranked at full share', () => {
  const names = new Set(EXERCISE_LIBRARY.map((e) => e.name));
  for (const x of [...Object.keys(R.RANK_LIFTS), ...Object.keys(R.RANK_REPS)]) assert.ok(names.has(x), x);
  for (const k of Object.keys(R.RANK_BASE)) assert.deepEqual(R.RANK_LIFTS[R.RANK_BASE[k].lift].slice(0, 2), [k, 1]);
  assert.equal(Object.keys(R.RANK_LIFTS).length + Object.keys(R.RANK_REPS).length, 65);
});

test('a profile needs sex and a believable bodyweight; height is optional', () => {
  assert.equal(R.rankProfile({ sex: '', lb: 180 }), null);
  assert.equal(R.rankProfile({ sex: 'male', lb: 0 }), null);
  assert.deepEqual(R.rankProfile({ sex: 'male', lb: 200 }), { sex: 'male', lb: 200, cm: null });
});

test('at the reference size the lines are the table multiples', () => {
  assert.deepEqual(R.rankLines('Flat Barbell Bench Press', man), { kind: 'benchmark', unit: 'lb', lines: [90, 135, 200, 250, 315], base: 'bench', share: 1, perHand: false });
  assert.deepEqual(R.rankLines('Deadlift', woman).lines, [85, 140, 195, 250, 315]);
});

test('heavier lifters need more weight but a lower ratio; men and women differ', () => {
  const heavy = R.rankLines('Back Squat', R.rankProfile({ sex: 'male', lb: 240, cm: 177.8 })).lines;
  const ref = R.rankLines('Back Squat', man).lines;
  assert.ok(heavy[2] > ref[2]);
  assert.ok(heavy[2] / 240 < ref[2] / 180);
  assert.ok(R.rankLines('Back Squat', R.rankProfile({ sex: 'female', lb: 180, cm: 177.8 })).lines[2] < ref[2]);
});

test('taller lifters get a small allowance, capped at 8%', () => {
  const tall = R.rankProfile({ sex: 'male', lb: 180, cm: 196 }), short = R.rankProfile({ sex: 'male', lb: 180, cm: 165 });
  assert.ok(R.rankHeightFactor(tall) < 1 && R.rankHeightFactor(tall) >= 0.92);
  assert.ok(R.rankHeightFactor(short) > 1 && R.rankHeightFactor(short) <= 1.08);
  assert.equal(R.rankHeightFactor(R.rankProfile({ sex: 'male', lb: 180, cm: 130 })), 1.08);
  assert.ok(R.rankHeightFactor(R.rankProfile({ sex: 'male', lb: 180, cm: 230 })) >= 0.92);
  assert.equal(R.rankHeightFactor({ sex: 'male', lb: 180, cm: null }), 1);
});

test('estimated lifts are a share of their base lift, dumbbells per dumbbell', () => {
  const inc = R.rankLines('Incline Barbell Bench Press', man);
  assert.equal(inc.kind, 'estimated');
  assert.equal(inc.lines[2], 160); // 82% of 1.1 × 180 = 162.4, rounded to 5
  const db = R.rankLines('Flat DB Bench Press', man);
  assert.equal(db.perHand, true);
  assert.ok(db.lines[2] < 100);
  assert.equal(R.rankLines('Leg Press', man), null);
});

test('placing a value: medal, next line, distance and progress', () => {
  assert.deepEqual(R.rankPlace(80, [90, 135, 200, 250, 315]), { tier: -1, next: 90, toNext: 10, pct: 80 / 90 });
  assert.deepEqual(R.rankPlace(225, [90, 135, 200, 250, 315]), { tier: 2, next: 250, toNext: 25, pct: 0.5 });
  assert.deepEqual(R.rankPlace(400, [90, 135, 200, 250, 315]), { tier: 4, next: null, toNext: 0, pct: 1 });
});

test('a weighted bodyweight set counts as the reps it equals at bodyweight', () => {
  assert.equal(R.rankRepsEquivalent(8, 0, 180), 8);
  assert.equal(R.rankRepsEquivalent(5, 25, 180), 9);
  assert.equal(R.rankRepsEquivalent(15, 25, 180), 15); // too many reps to convert
  assert.equal(R.rankRepsEquivalent(0, 25, 180), 0);
});

test('gathering logs: best estimate and reps, and the first day for personal ranks', () => {
  const g = R.rankGather([
    w('2026-11-10', { 'Leg Press': [{ reps: 10, weight: 300 }], 'Pull-Ups': [{ reps: 6, weight: '' }] }),
    w('2026-11-01', { 'Leg Press': [{ reps: 10, weight: 270 }, { reps: 20, weight: 400 }] }),
  ], 180);
  assert.equal(g['Leg Press'].firstEst, 270 * (1 + 10 / 30));
  assert.equal(g['Leg Press'].est, 300 * (1 + 10 / 30));
  assert.equal(g['Leg Press'].firstDate, '2026-11-01');
  assert.equal(g['Leg Press'].days, 2);
  assert.equal(g['Pull-Ups'].reps, 6);
});

test('rankAll: benchmark, estimated, reps and personal rows, best first', () => {
  const gathered = R.rankGather([
    w('2026-10-01', { 'Flat Barbell Bench Press': [{ reps: 5, weight: 185 }], 'Leg Press': [{ reps: 10, weight: 200 }], 'Plank': [{ reps: 45, weight: '' }], 'Crunch': [{ reps: 20, weight: '' }] }),
    w('2026-11-01', { 'Leg Press': [{ reps: 10, weight: 250 }], 'Pull-Ups': [{ reps: 11, weight: '' }], 'Hip Stretch': [{ reps: 3, weight: '' }] }),
  ], 180);
  const rows = R.rankAll({ profile: man, gathered, tested: { 'Overhead Press': { lb: 120 } }, isStrength: (x) => x !== 'Hip Stretch' });
  const by = Object.fromEntries(rows.map((r) => [r.name, r]));
  assert.equal(by['Flat Barbell Bench Press'].tier, 2); // 216 lb
  assert.equal(by['Overhead Press'].tested, true);
  assert.equal(by['Pull-Ups'].kind, 'reps'); assert.equal(by['Pull-Ups'].tier, 2);
  assert.equal(by['Leg Press'].kind, 'personal'); assert.equal(by['Leg Press'].gain, 25); assert.equal(by['Leg Press'].tier, 1); // +15% step
  assert.ok(!by['Plank']); // timed holds are not ranked
  assert.ok(!by['Hip Stretch']);
  assert.equal(by['Overhead Press'].tier, 1);
  const medals = rows.filter((r) => r.kind !== 'personal');
  for (let i = 1; i < medals.length; i++) assert.ok(medals[i - 1].tier >= medals[i].tier);
  const firstPersonal = rows.findIndex((r) => r.kind === 'personal');
  assert.ok(rows.slice(firstPersonal).every((r) => r.kind === 'personal')); // progress rows come after every medal row
  assert.equal(by['Crunch'].kind, 'personal'); assert.equal(by['Crunch'].tier, 0);
  assert.deepEqual(R.rankCounts(rows), [0, 1, 2, 0, 0]); // personal progress is not counted as medals
});

test('without sex or bodyweight, benchmark lifts wait for a profile; personal ones still rank', () => {
  const gathered = R.rankGather([w('2026-11-01', { 'Back Squat': [{ reps: 5, weight: 225 }], 'Leg Press': [{ reps: 8, weight: 300 }] })], 180);
  const rows = R.rankAll({ profile: null, gathered, tested: {}, isStrength: () => true });
  const by = Object.fromEntries(rows.map((r) => [r.name, r]));
  assert.equal(by['Back Squat'].needsProfile, true); assert.equal(by['Back Squat'].tier, null);
  assert.equal(by['Leg Press'].tier, 0);
});

test('personal progress takes +50% for the fourth step and +75% for the top one', () => {
  assert.deepEqual(R.rankPersonalLines(180, 'lb'), [180, 207, 234, 270, 315]);
  const g = R.rankGather([w('2026-09-01', { 'Pendulum Squat': [{ reps: 1, weight: 180 }] }), w('2026-11-01', { 'Pendulum Squat': [{ reps: 1, weight: 270 }] })], 180);
  const row = R.rankAll({ profile: man, gathered: g, tested: {}, isStrength: () => true })[0];
  assert.equal(row.kind, 'personal'); assert.equal(row.tier, 3); assert.equal(R.rankCounts([row]).reduce((x, y) => x + y), 0);
});

test('common other names count as the standard lift', () => {
  for (const [alias, name] of [['Squat', 'Back Squat'], ['Barbell Back Squat', 'Back Squat'], ['squats', 'Back Squat'], ['Bench Press', 'Flat Barbell Bench Press'], ['OHP', 'Overhead Press'], ['Military Press', 'Overhead Press'], ['Bent-Over Row', 'Barbell Row'], ['RDL', 'Romanian Deadlift'], ['Pull Ups', 'Pull-Ups'], ['pullups', 'Pull-Ups'], ['Dumbbell Bench Press', 'Flat DB Bench Press'], ['Hip Thrust', 'Hip Thrusts'], ['back squat', 'Back Squat']]) assert.equal(R.rankCanon(alias), name, alias);
  assert.equal(R.rankCanon('Leg Press'), 'Leg Press');
  assert.equal(R.rankCanon('Smith Machine Squat'), 'Smith Machine Squat');
  for (const n of Object.keys(R.RANK_ALIASES)) assert.ok(R.RANK_LIFTS[n] || R.RANK_REPS[n], n);
  // no two ranked lifts share a key
  const keys = [...Object.keys(R.RANK_LIFTS), ...Object.keys(R.RANK_REPS)].map(R.rankKey);
  assert.equal(new Set(keys).size, keys.length);
});

test('a squat logged as "Squat" is ranked against the standard and merged with Back Squat', () => {
  const big = R.rankProfile({ sex: 'male', lb: 205, cm: 185.4 });
  const g = R.rankGather([w('2026-09-01', { 'Squat': [{ reps: 1, weight: 180 }] }), w('2026-11-01', { 'Squat': [{ reps: 1, weight: 270 }], 'Back Squat': [{ reps: 3, weight: 225 }] })], 205);
  assert.ok(!g['Squat']); assert.equal(g['Back Squat'].days, 2); assert.deepEqual(g['Back Squat'].as, ['Squat']);
  const rows = R.rankAll({ profile: big, gathered: g, tested: { 'Bench Press': { lb: 225 } }, isStrength: () => true });
  const by = Object.fromEntries(rows.map((r) => [r.name, r]));
  assert.equal(by['Back Squat'].kind, 'benchmark'); assert.equal(by['Back Squat'].value, 270); assert.equal(by['Back Squat'].tier, 1); // Silver, not Diamond
  assert.equal(by['Flat Barbell Bench Press'].tested, true);
});

console.log(`\n${n} lift rank tests passed`);
