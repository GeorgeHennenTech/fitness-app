// Unit tests for the plan builder. The pure block lives in src/App.jsx between
// the PLAN BUILDER markers. Run with: npm test
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const src = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
const a = src.indexOf('// >>> PLAN BUILDER'), b = src.indexOf('// <<< PLAN BUILDER');
assert.ok(a >= 0 && b > a, 'could not find the PLAN BUILDER block');
const P = new Function(`${src.slice(a, b)}\nreturn { planBlank, planBlankDay, planReps, planExercise, planClean, planSummary, planProblems, planFolders, planEdit, planMove, planCopyDay, planVolumeRows, pickerList };`)();

let n = 0;
const test = (name, fn) => { fn(); n++; console.log(`ok ${n} - ${name}`); };
const soft = (name) => /walk|stretch/i.test(name);

test('a blank plan is seven rest days', () => {
  const d = P.planBlank();
  assert.deepEqual(Object.keys(d), ['1', '2', '3', '4', '5', '6', '7']);
  for (const k of Object.keys(d)) assert.deepEqual(d[k], { name: 'Rest', type: 'rest', focus: '', duration: 30, blocks: [] });
  assert.equal(P.planBlankDay('lift').blocks[0].name, 'Main Lifts');
  assert.equal(P.planSummary(d), '0 lift · 0 cardio · 7 rest · 0 exercises');
});

test('rep text becomes a rep range only when it is one', () => {
  assert.deepEqual(P.planReps('8-10'), { repMin: 8, repMax: 10 });
  assert.deepEqual(P.planReps('10 to 12'), { repMin: 10, repMax: 12 });
  assert.deepEqual(P.planReps('15'), { repMin: 15, repMax: 15 });
  assert.deepEqual(P.planReps('10-12 each'), { repMin: 10, repMax: 12 });
  assert.deepEqual(P.planReps('30 sec'), {}); assert.deepEqual(P.planReps('AMRAP'), {}); assert.deepEqual(P.planReps('40-45 min'), { repMin: 40, repMax: 45 });
  assert.deepEqual(P.planReps(''), {});
});

test('saving tidies a draft: lifts are tracked, timed work and warm-ups are not, empties go', () => {
  const draft = P.planBlank();
  draft[1] = { name: '  Push  ', type: 'lift', focus: ' chest ', duration: '70', blocks: [
    { name: 'Warm-Up', exercises: [{ name: 'Arm Circles', sets: '1', reps: '10' }] },
    { name: 'Main Lifts', exercises: [{ name: ' Flat Barbell Bench Press ', sets: '4', reps: '6-8' }, { name: '', sets: 3, reps: '10' }, { name: 'RKC Plank', sets: 3, reps: '30 sec' }] },
    { name: '', exercises: [] },
  ] };
  draft[2] = { name: '', type: 'cardio', duration: 'abc', blocks: [{ name: 'Cardio', exercises: [{ name: 'Incline Treadmill Walk', sets: 0, reps: '40 min' }] }] };
  draft[3] = { name: 'Odd', type: 'yoga', blocks: null };
  const c = P.planClean(draft, soft);
  assert.equal(c[1].name, 'Push'); assert.equal(c[1].focus, 'chest'); assert.equal(c[1].duration, 70);
  assert.deepEqual(c[1].blocks.map((x) => x.name), ['Warm-Up', 'Main Lifts']);
  assert.deepEqual(c[1].blocks[0].exercises[0], { name: 'Arm Circles', sets: 1, reps: '10', track: false });
  assert.deepEqual(c[1].blocks[1].exercises[0], { name: 'Flat Barbell Bench Press', sets: 4, reps: '6-8', track: true, repMin: 6, repMax: 8, rpe: '8', progression: 5 });
  assert.deepEqual(c[1].blocks[1].exercises[1], { name: 'RKC Plank', sets: 3, reps: '30 sec', track: false });
  assert.equal(c[1].blocks[1].exercises.length, 2);
  assert.equal(c[2].name, 'Cardio'); assert.equal(c[2].duration, 60);
  assert.deepEqual(c[2].blocks[0].exercises[0], { name: 'Incline Treadmill Walk', sets: 1, reps: '40 min', track: false });
  assert.equal(c[3].type, 'rest'); assert.deepEqual(c[3].blocks, []);
  assert.equal(P.planSummary(c), '1 lift · 1 cardio · 5 rest · 4 exercises');
  assert.equal(draft[1].name, '  Push  '); // the draft itself is untouched
  // Editing an existing plan keeps settings the builder does not show.
  const kept = P.planClean({ 1: { name: 'A', type: 'lift', blocks: [{ name: 'Main', exercises: [{ name: 'Deadlift', sets: 4, reps: '5-6', track: true, rpe: '9', progression: 10, note: 'belt' }] }] } }, soft);
  assert.deepEqual(kept[1].blocks[0].exercises[0], { name: 'Deadlift', sets: 4, reps: '5-6', track: true, rpe: '9', progression: 10, note: 'belt', repMin: 5, repMax: 6 });
});

test('problems are spelled out before a plan can be saved', () => {
  const d = P.planBlank();
  assert.deepEqual(P.planProblems('', d), ['Give the plan a name.', 'Add at least one exercise.']);
  d[2] = P.planBlankDay('lift');
  assert.deepEqual(P.planProblems('Bulk', d), ['Day 2 is a lift day with no exercises. Add some, or make it a rest day.', 'Add at least one exercise.']);
  d[2].blocks[0].exercises.push({ name: 'Back Squat', sets: 3, reps: '5' });
  assert.deepEqual(P.planProblems('Bulk', d), []);
});

test('folders: names in use plus empty ones, and the small edit helpers', () => {
  assert.deepEqual(P.planFolders([{ folder: 'Cut' }, { folder: '' }, { folder: 'Bulk ' }, {}], ['Old plans', 'Cut']), ['Bulk', 'Cut', 'Old plans']);
  assert.deepEqual(P.planFolders([], undefined), []);
  const d = P.planBlank(); const e = P.planEdit(d, 3, (x) => { x.name = 'Legs'; });
  assert.equal(e[3].name, 'Legs'); assert.equal(d[3].name, 'Rest');
  assert.deepEqual(P.planMove(['a', 'b', 'c'], 2, 0), ['c', 'a', 'b']);
  assert.deepEqual(P.planMove(['a', 'b'], 0, -1), ['a', 'b']);
});

test('copying a day replaces the other day and leaves the two independent', () => {
  const d = P.planBlank();
  d[1] = { name: 'Push', type: 'lift', focus: '', duration: 60, blocks: [{ name: 'Main', exercises: [{ name: 'Dips', sets: 3, reps: '8-10' }] }] };
  const c = P.planCopyDay(d, 1, 4);
  assert.deepEqual(c[4], d[1]); assert.equal(d[4].type, 'rest');
  c[4].blocks[0].exercises[0].sets = 5;
  assert.equal(c[1].blocks[0].exercises[0].sets, 3);
  assert.deepEqual(P.planCopyDay(d, 1, 1), d); assert.deepEqual(P.planCopyDay(d, 1, 9), d);
});

test('the weekly volume preview flags muscles under and over their range, under first', () => {
  const rows = P.planVolumeRows({ chest: 6, lats: 14, quads: 24, calves: 0 }, { chest: { min: 10, max: 20 }, lats: { min: 10, max: 20 }, quads: { min: 8, max: 20 }, calves: { min: 6, max: 16 } });
  assert.deepEqual(rows.map((r) => `${r.muscle}:${r.status}`), ['calves:under', 'chest:under', 'quads:over', 'lats:ok']);
  assert.deepEqual(rows[0], { muscle: 'calves', sets: 0, min: 6, max: 16, status: 'under' });
  assert.deepEqual(P.planVolumeRows({}, {}), []);
});

test('the picker searches and filters, with favorites first and least favorites last', () => {
  const all = [
    { name: 'Back Squat', group: 'Legs', equipment: 'Barbell', muscles: ['quads', 'glutes'] },
    { name: 'Leg Press', group: 'Legs', equipment: 'Machine', muscles: ['quads', 'glutes'] },
    { name: 'Leg Extension', group: 'Legs', equipment: 'Machine', muscles: ['quads'] },
    { name: 'Dips', group: 'Chest', equipment: 'Bodyweight', muscles: ['chest', 'triceps'] },
  ];
  const prefs = { fav: ['Leg Extension'], avoid: ['Back Squat'] };
  assert.deepEqual(P.pickerList(all, { prefs }).map((e) => e.name), ['Leg Extension', 'Leg Press', 'Dips', 'Back Squat']);
  assert.deepEqual(P.pickerList(all, { q: 'quads machine', prefs }).map((e) => e.name), ['Leg Extension', 'Leg Press']);
  assert.deepEqual(P.pickerList(all, { group: 'Chest' }).map((e) => e.name), ['Dips']);
  assert.deepEqual(P.pickerList(all, { only: ['Dips', 'Back Squat'] }).map((e) => e.name), ['Back Squat', 'Dips']);
  assert.deepEqual(P.pickerList(all, { q: 'zzz' }), []); assert.deepEqual(P.pickerList(undefined), []);
});

console.log(`\n${n} plan builder tests passed`);
