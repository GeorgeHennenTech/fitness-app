// Unit tests for the plan builder. The pure block lives in src/App.jsx between
// the PLAN BUILDER markers. Run with: npm test
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const src = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
const a = src.indexOf('// >>> PLAN BUILDER'), b = src.indexOf('// <<< PLAN BUILDER');
assert.ok(a >= 0 && b > a, 'could not find the PLAN BUILDER block');
const P = new Function(`${src.slice(a, b)}\nreturn { rpeToRir, rirToRpe, setSplitText, planBlank, planBlankDay, planReps, planExercise, planClean, planSummary, planProblems, planFolders, planEdit, planMove, planMoveExercise, planCopyDay, planVolumeRows, pickerList, planRampClean, planRampWeek, planRampSetsAt, planRampSteps, planRampText, planRampApply, planRampBase, planExerciseLine, planRampStatus, planSupersetGroups, planSupersetLabels, planTargetsClean, planTargetsMerge, VOLUME_STUDIES, planWeekApply, planWeekNumber, planWeekDate, planWeeksClean, planWeeksAt, planDeloadClean, planPasteParse, planPasteSlots, planPasteApply };`)();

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
  assert.deepEqual(rows[0], { muscle: 'calves', sets: 0, direct: 0, indirect: 0, min: 6, max: 16, status: 'under' });
  assert.deepEqual(P.planVolumeRows({}, {}), []);
  const split = P.planVolumeRows({ chest: 8 }, { chest: { min: 10, max: 20 } }, { direct: { chest: 6 }, indirect: { chest: 4 } });
  assert.equal(split[0].direct, 6); assert.equal(split[0].indirect, 4);
});

test('the direct / indirect label', () => {
  assert.equal(P.setSplitText(4, 8), '4 direct + 8 indirect');
  assert.equal(P.setSplitText(0, 6), '0 direct + 6 indirect');
  assert.equal(P.setSplitText(5, 0), '5 direct');
  assert.equal(P.setSplitText(0, 0), '');
  assert.equal(P.setSplitText(undefined, null), '');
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

test('volume ramp: sets climb evenly from the start to the goal', () => {
  const r = P.planRampClean({ to: 6, weeks: 8 }, 3, '2026-12-01');
  assert.deepEqual(r, { from: 3, to: 6, weeks: 8, start: '2026-12-01' });
  assert.deepEqual([0, 1, 2, 3, 5, 6, 7, 8, 30].map((w) => P.planRampSetsAt(r, w)), [3, 3, 3, 4, 4, 5, 5, 6, 6]);
  assert.deepEqual(P.planRampSteps(r), [{ week: 1, sets: 3 }, { week: 4, sets: 4 }, { week: 7, sets: 5 }, { week: 9, sets: 6 }]);
  assert.equal(P.planRampText(r), '3 → 6 sets over 8 weeks');
  // one week: straight to the goal after week 1
  assert.deepEqual(P.planRampSteps(P.planRampClean({ to: 5, weeks: 1 }, 3, '2026-12-01')), [{ week: 1, sets: 3 }, { week: 2, sets: 5 }]);
  // not a ramp: no goal above the start, or no weeks
  assert.equal(P.planRampClean({ to: 3, weeks: 6 }, 3, '2026-12-01'), null);
  assert.equal(P.planRampClean({ to: 5, weeks: 0 }, 3, '2026-12-01'), null);
  assert.equal(P.planRampClean(null, 3, '2026-12-01'), null);
  assert.equal(P.planRampClean({ to: 99, weeks: 99, start: 'x' }, 3, '2026-12-01').to, 20);
  assert.equal(P.planRampClean({ to: 5, weeks: 4, start: '2026-11-01' }, 3, '2026-12-01').start, '2026-11-01');
  assert.equal(P.planRampSetsAt(null, 2), null); assert.deepEqual(P.planRampSteps(null), []);
});

test('volume ramp: weeks are counted from the start date', () => {
  assert.equal(P.planRampWeek('2026-12-01', '2026-12-01'), 0); assert.equal(P.planRampWeek('2026-12-01', '2026-12-07'), 0);
  assert.equal(P.planRampWeek('2026-12-01', '2026-12-08'), 1); assert.equal(P.planRampWeek('2026-12-01', '2027-01-26'), 8);
  assert.equal(P.planRampWeek('2026-12-01', '2026-11-01'), 0); // not started yet
  assert.equal(P.planRampWeek('bad', '2026-12-01'), 0);
});

test('volume ramp: the running plan gets this week\'s sets, and saving keeps the ramp', () => {
  const soft = () => false;
  const draft = { 1: { name: 'Legs', type: 'lift', blocks: [{ name: 'Main', exercises: [{ name: 'Leg Press', sets: 3, reps: '10-12', ramp: { to: 6, weeks: 8, start: '2026-12-01' } }, { name: 'Leg Extension', sets: 3, reps: '12-15' }, { name: 'Calf Raises', sets: 4, reps: '10', ramp: { to: 4, weeks: 4 } }] }] } };
  const plan = P.planClean(draft, soft, '2026-12-01');
  const ex = plan[1].blocks[0].exercises;
  assert.deepEqual(ex[0].ramp, { from: 3, to: 6, weeks: 8, start: '2026-12-01' });
  assert.equal(ex[1].ramp, undefined); assert.equal(ex[2].ramp, undefined); // a goal equal to the start is dropped
  const before = JSON.stringify(plan);
  const wk1 = P.planRampApply(plan, '2026-12-03'), wk4 = P.planRampApply(plan, '2026-12-23'), done = P.planRampApply(plan, '2027-03-01');
  assert.equal(JSON.stringify(plan), before);
  assert.equal(wk1[1].blocks[0].exercises[0].sets, 3); assert.equal(wk4[1].blocks[0].exercises[0].sets, 4); assert.equal(done[1].blocks[0].exercises[0].sets, 6);
  assert.equal(wk4[1].blocks[0].exercises[0].rampNote, 'Volume ramp, week 4 of 8: 4 sets now, building to 6.');
  assert.equal(done[1].blocks[0].exercises[0].rampNote, 'Volume ramp finished: holding at 6 sets.');
  assert.equal(wk4[1].blocks[0].exercises[1].sets, 3); assert.equal(wk4[1].blocks[0].exercises[1].rampNote, undefined);
  // running it twice changes nothing, and a plan with no ramps is handed back untouched
  assert.equal(JSON.stringify(P.planRampApply(wk4, '2026-12-23')), JSON.stringify(wk4));
  const plain = P.planClean({ 1: { name: 'A', type: 'lift', blocks: [{ name: 'Main', exercises: [{ name: 'Dips', sets: 3, reps: '8' }] }] } }, soft, '2026-12-01');
  assert.equal(P.planRampApply(plain, '2026-12-23'), plain);
  assert.equal(P.planRampApply(null, '2026-12-23'), null);
  // opening the ramped plan in the builder puts sets back to the start, and saving does not move the goalposts
  const base = P.planRampBase(done);
  assert.equal(base[1].blocks[0].exercises[0].sets, 3); assert.equal(base[1].blocks[0].exercises[0].rampNote, undefined);
  assert.deepEqual(P.planClean(base, soft, '2027-03-01')[1].blocks[0].exercises[0].ramp, { from: 3, to: 6, weeks: 8, start: '2026-12-01' });
  assert.equal(P.planClean(done, soft, '2027-03-01')[1].blocks[0].exercises[0].rampNote, undefined);
});

test('volume ramp: the week shown on Today', () => {
  const plan = (list) => ({ 1: { name: 'A', type: 'lift', blocks: [{ name: 'Main', exercises: list.map((ramp, i) => ({ name: `L${i}`, sets: 3, reps: '10', ...(ramp ? { ramp } : {}) })) }] } });
  const r = (start, weeks = 8) => ({ from: 3, to: 6, weeks, start });
  assert.equal(P.planRampStatus(plan([null]), '2026-12-23'), null); assert.equal(P.planRampStatus(null, '2026-12-23'), null);
  const one = P.planRampStatus(plan([r('2026-12-01'), r('2026-12-01'), null]), '2026-12-23');
  assert.equal(one.text, 'Week 4 of 8'); assert.equal(one.week, 4); assert.equal(one.weeks, 8); assert.equal(one.mixed, false); assert.equal(one.detail, '2 lifts adding sets.');
  assert.equal(P.planRampStatus(plan([r('2026-12-01')]), '2026-12-01').text, 'Week 1 of 8');
  assert.equal(P.planRampStatus(plan([r('2026-12-01')]), '2027-01-25').text, 'Week 8 of 8');
  const fin = P.planRampStatus(plan([r('2026-12-01')]), '2027-01-26');
  assert.equal(fin.text, 'Volume ramp finished'); assert.equal(fin.done, true); assert.equal(fin.detail, '1 lift is holding at its goal sets.');
  // different starts: the one furthest along leads, and the banner says so
  const mix = P.planRampStatus(plan([r('2026-12-01'), r('2026-12-15', 6)]), '2026-12-23');
  assert.equal(mix.text, 'Week 4 of 8'); assert.equal(mix.mixed, true); assert.ok(/furthest along/.test(mix.detail));
  // a finished ramp does not hide one still going
  assert.equal(P.planRampStatus(plan([r('2026-06-01'), r('2026-12-15', 6)]), '2026-12-23').text, 'Week 2 of 6');
  const wait = P.planRampStatus(plan([r('2027-01-05')]), '2026-12-23');
  assert.equal(wait.text, 'Volume ramp not started'); assert.equal(wait.detail, 'Starts 2027-01-05.');
});

test('last set to failure: kept on lifts you log, dropped elsewhere', () => {
  const plan = P.planClean({ 1: { name: 'A', type: 'lift', blocks: [
    { name: 'Main', exercises: [{ name: 'Leg Press', sets: 3, reps: '10-12', toFailure: true }, { name: 'Leg Extension', sets: 3, reps: '12', toFailure: 'yes' }, { name: 'Hack Squat', sets: 3, reps: '8' }] },
    { name: 'Warm-Up', exercises: [{ name: 'Leg Swings', sets: 1, reps: '10 each leg', toFailure: true }] },
  ] } }, () => false, '2026-12-01');
  const [a, b, c] = plan[1].blocks[0].exercises;
  assert.equal(a.toFailure, true); assert.equal(b.toFailure, undefined); assert.equal(c.toFailure, undefined);
  assert.equal(plan[1].blocks[1].exercises[0].toFailure, undefined); // a warm-up is not logged, so there is no last set to push
  assert.equal(P.planExerciseLine(a), '3 × 10-12 · RIR 2 · last set to failure');
  assert.equal(P.planExerciseLine(c), '3 × 8 · RIR 2');
  // it survives a save and the ramp, and rides along with a written set scheme
  assert.equal(P.planClean(plan, () => false, '2026-12-01')[1].blocks[0].exercises[0].toFailure, true);
  const sch = P.planClean({ 1: { name: 'A', type: 'lift', blocks: [{ name: 'Main', exercises: [{ name: 'Flat Barbell Bench Press', toFailure: true, scheme: { groups: [{ name: 'Heavy', sets: 2, reps: '3-5' }, { name: 'Lighter', sets: 2, reps: '6-8', basis: 'pcttop', pct: 87.5 }] } }] }] } }, () => false, '2026-12-01')[1].blocks[0].exercises[0];
  assert.equal(sch.toFailure, true); assert.equal(P.planExerciseLine(sch), '2 × 3-5 · 2 × 6-8 at 87.5% · last set to failure');
});

test('supersets: linked exercises form groups, lettered in order', () => {
  const ex = (name, ssNext) => ({ name, sets: 3, reps: '10', ...(ssNext ? { ssNext: true } : {}) });
  const list = [ex('Bench', true), ex('Row'), ex('Squat'), ex('Curl', true), ex('Pushdown', true), ex('Raise')];
  assert.deepEqual(P.planSupersetGroups(list), [[0, 1], [2], [3, 4, 5]]); // a pair, a single, a three-way
  assert.deepEqual(P.planSupersetLabels(list), ['A1', 'A2', '', 'B1', 'B2', 'B3']);
  assert.deepEqual(P.planSupersetGroups([ex('Solo')]), [[0]]); assert.deepEqual(P.planSupersetLabels([ex('Solo')]), ['']);
  assert.deepEqual(P.planSupersetGroups([ex('Last', true)]), [[0]]); // nothing after it to pair with
  assert.deepEqual(P.planSupersetGroups([]), []); assert.deepEqual(P.planSupersetGroups(null), []);
  // saving keeps real links, drops one left on the last exercise or set by anything but true
  const plan = P.planClean({ 1: { name: 'A', type: 'lift', blocks: [{ name: 'Main', exercises: [ex('Bench', true), { ...ex('Row'), ssNext: 'yes' }, ex('Curl', true)] }] } }, () => false, '2026-12-01');
  assert.deepEqual(plan[1].blocks[0].exercises.map((e) => e.ssNext), [true, undefined, undefined]);
  assert.deepEqual(P.planSupersetLabels(plan[1].blocks[0].exercises), ['A1', 'A2', '']);
  // removing the middle of a block can leave a link pointing at an empty row; cleaning mends it
  const gap = P.planClean({ 1: { name: 'A', type: 'lift', blocks: [{ name: 'Main', exercises: [ex('Bench', true), { name: '', sets: 3, reps: '10' }] }] } }, () => false, '2026-12-01');
  assert.equal(gap[1].blocks[0].exercises[0].ssNext, undefined);
});

test('your own weekly targets: cleaned, laid over the recommended, saved with the plan', () => {
  const rec = { chest: { min: 10, max: 20 }, 'side delts': { min: 8, max: 22 }, core: { min: 0, max: 12 } };
  assert.deepEqual(P.planTargetsClean({ chest: { min: '12', max: 30 }, 'side delts': { min: 14, max: 8 }, core: { min: -3, max: 99 }, quads: { min: '', max: 20 }, 'Bad!': { min: 1, max: 2 }, lats: 5 }),
    { chest: { min: 12, max: 30 }, 'side delts': { min: 14, max: 14 }, core: { min: 0, max: 60 } }); // max never below min, 0–60 only, blanks dropped
  assert.equal(P.planTargetsClean({}), null); assert.equal(P.planTargetsClean(null), null);
  assert.deepEqual(P.planTargetsMerge({ chest: { min: 12, max: 30 } }, rec), { chest: { min: 12, max: 30 }, 'side delts': { min: 8, max: 22 }, core: { min: 0, max: 12 } });
  assert.deepEqual(P.planTargetsMerge(null, rec), rec);
  // a custom max above the recommended one turns "over" into "ok"
  assert.equal(P.planVolumeRows({ chest: 26 }, rec).find((r) => r.muscle === 'chest').status, 'over');
  assert.equal(P.planVolumeRows({ chest: 26 }, P.planTargetsMerge({ chest: { min: 12, max: 30 } }, rec)).find((r) => r.muscle === 'chest').status, 'ok');
  // saved on the plan next to the days, survives a save, and ignored when empty
  const plan = P.planClean({ ...P.planBlank(), targets: { chest: { min: 12, max: 30 } } }, () => false, '2026-12-01');
  assert.deepEqual(plan.targets, { chest: { min: 12, max: 30 } }); assert.equal(Object.keys(plan).length, 8);
  assert.deepEqual(P.planClean(plan, () => false, '2026-12-01').targets, plan.targets);
  assert.equal(P.planClean({ ...P.planBlank(), targets: {} }, () => false, '2026-12-01').targets, undefined);
  assert.equal(P.planSummary(plan), '0 lift · 0 cardio · 7 rest · 0 exercises');
  assert.deepEqual(P.planRampBase(plan).targets, plan.targets); assert.deepEqual(P.planRampApply(plan, '2026-12-23').targets, plan.targets);
  for (const st of P.VOLUME_STUDIES) assert.ok(/^10\.\d{4,9}\//.test(st.doi) && st.found.length > 40, st.who);
});

test('exercises that join later: hidden until their week, then shown', () => {
  const soft = () => false;
  const draft = { start: '2026-12-01', 3: { name: 'Legs', type: 'lift', blocks: [
    { name: 'Main', exercises: [{ name: 'Back Squat', sets: 4, reps: '6-8' }, { name: 'Cable Lateral Raises', sets: 2, reps: '12-15', startWeek: 3, ramp: { to: 4, weeks: 4, start: '2026-12-01' } }] },
    { name: 'Delts', exercises: [{ name: 'Machine Lateral Raise', sets: 2, reps: '15', startWeek: '3' }] },
  ] } };
  const plan = P.planClean(draft, soft, '2026-12-01');
  assert.equal(plan.start, '2026-12-01');
  assert.deepEqual(plan[3].blocks[0].exercises.map((e) => e.startWeek), [undefined, 3]); assert.equal(plan[3].blocks[1].exercises[0].startWeek, 3);
  assert.equal(P.planExerciseLine(plan[3].blocks[0].exercises[1]), '2 × 12-15 · RIR 2 · ramps to 4 · from week 3');
  assert.equal(P.planWeekNumber('2026-12-01', '2026-12-01'), 1); assert.equal(P.planWeekNumber('2026-12-01', '2026-12-15'), 3); assert.equal(P.planWeekNumber(null, '2026-12-15'), 1);
  assert.equal(P.planWeekDate('2026-12-01', 3), '2026-12-15'); assert.equal(P.planWeekDate('2026-12-01', 1), '2026-12-01');
  // weeks 1 and 2: the later lifts are left out, a block left empty goes, and the day lists what is coming
  const wk2 = P.planWeekApply(plan, '2026-12-14');
  assert.deepEqual(wk2[3].blocks.map((b) => [b.name, b.exercises.map((e) => e.name)]), [['Main', ['Back Squat']]]);
  assert.deepEqual(wk2[3].upcoming, [{ name: 'Cable Lateral Raises', week: 3, date: '2026-12-15' }, { name: 'Machine Lateral Raise', week: 3, date: '2026-12-15' }]);
  // week 3: both show, and the ramp counts from the week the lift joins, not from when it was written
  const wk3 = P.planWeekApply(plan, '2026-12-15');
  assert.deepEqual(wk3[3].blocks.map((b) => b.exercises.length), [2, 1]); assert.equal(wk3[3].upcoming, undefined);
  const lat = wk3[3].blocks[0].exercises[1];
  assert.equal(lat.ramp.start, '2026-12-15');
  assert.equal(P.planRampApply(wk3, '2026-12-15')[3].blocks[0].exercises[1].sets, 2); // first week of its ramp
  // the saved plan is never changed, a plan with nothing delayed is handed back as is, and weird values are dropped
  assert.equal(plan[3].blocks[0].exercises[1].ramp.start, '2026-12-01');
  const plain = P.planClean({ 1: { name: 'A', type: 'lift', blocks: [{ name: 'Main', exercises: [{ name: 'Dips', sets: 3, reps: '8', startWeek: 1 }, { name: 'Curl', sets: 3, reps: '10', startWeek: 99 }] }] } }, soft, '2026-12-01');
  assert.deepEqual(plain[1].blocks[0].exercises.map((e) => e.startWeek), [undefined, undefined]); assert.equal(plain.start, undefined);
  assert.equal(P.planWeekApply(plain, '2026-12-15'), plain); assert.equal(P.planWeekApply(null, '2026-12-15'), null);
  // a plan with later lifts but no start date starts the day it is saved
  const noStart = P.planClean({ 1: { name: 'A', type: 'lift', blocks: [{ name: 'Main', exercises: [{ name: 'Dips', sets: 3, reps: '8', startWeek: 2 }] }] } }, soft, '2026-12-03');
  assert.equal(noStart.start, '2026-12-03');
});

test('the one-line summary of an exercise row', () => {
  assert.equal(P.planExerciseLine({ sets: 3, reps: '10-12', rpe: '8', ramp: { to: 6 } }), '3 × 10-12 · RIR 2 · ramps to 6');
  assert.equal(P.planExerciseLine({ sets: 1, reps: '20 min', track: false, rpe: '8' }), '1 × 20 min');
  // Effort is stored as RPE and shown as RIR (10 - RPE).
  assert.equal(P.rpeToRir('8'), '2'); assert.equal(P.rpeToRir('10'), '0'); assert.equal(P.rpeToRir('9.5'), '0.5');
  assert.equal(P.rpeToRir('8-9'), '1-2'); assert.equal(P.rpeToRir(''), ''); assert.equal(P.rpeToRir('12'), ''); assert.equal(P.rpeToRir('abc'), '');
  assert.equal(P.rirToRpe('2'), '8'); assert.equal(P.rirToRpe('1-2'), '8-9'); assert.equal(P.rirToRpe('0'), '10'); assert.equal(P.rirToRpe('1-'), '');
  assert.equal(P.planExerciseLine({}), '1 × 10');
});


test('dragging an exercise moves it within a block and between blocks', () => {
  const ex = (name, more = {}) => ({ name, sets: 3, reps: '8-10', ...more });
  const blocks = [{ name: 'A', exercises: [ex('a'), ex('b'), ex('c')] }, { name: 'B', exercises: [ex('x')] }, { name: 'Empty', exercises: [] }];
  const names = (bs) => bs.map((b) => b.exercises.map((e) => e.name).join(''));
  assert.deepEqual(names(P.planMoveExercise(blocks, 0, 0, 0, 3)), ['bca', 'x', '']);
  assert.deepEqual(names(P.planMoveExercise(blocks, 0, 2, 0, 0)), ['cab', 'x', '']);
  assert.deepEqual(names(P.planMoveExercise(blocks, 0, 0, 0, 2)), ['bac', 'x', '']);
  assert.equal(P.planMoveExercise(blocks, 0, 1, 0, 1), blocks, 'dropping in place changes nothing');
  assert.equal(P.planMoveExercise(blocks, 0, 1, 0, 2), blocks);
  assert.deepEqual(names(P.planMoveExercise(blocks, 0, 1, 1, 0)), ['ac', 'bx', '']);
  assert.deepEqual(names(P.planMoveExercise(blocks, 1, 0, 2, 0)), ['abc', '', 'x']);
  assert.deepEqual(names(blocks), ['abc', 'x', ''], 'the original is untouched');
  assert.equal(P.planMoveExercise(blocks, 0, 9, 1, 0), blocks);
});

test('dragging keeps supersets sensible', () => {
  const ex = (name, ss) => (ss ? { name, ssNext: true } : { name });
  const links = (b) => b.exercises.map((e) => e.name + (e.ssNext ? '+' : '')).join(' ');
  let bs = P.planMoveExercise([{ exercises: [ex('a', 1), ex('b'), ex('c')] }], 0, 1, 0, 3);
  assert.equal(links(bs[0]), 'a c b', 'pulling b out of a+b leaves a on its own');
  bs = P.planMoveExercise([{ exercises: [ex('a', 1), ex('b', 1), ex('c'), ex('d')] }], 0, 1, 0, 4);
  assert.equal(links(bs[0]), 'a+ c d b', 'pulling b out of a+b+c keeps a linked to c');
  bs = P.planMoveExercise([{ exercises: [ex('a', 1), ex('b')] }, { exercises: [ex('x', 1), ex('y')] }], 1, 0, 0, 1);
  assert.equal(links(bs[0]), 'a+ x+ b', 'dropping between a+b joins the superset'); assert.equal(links(bs[1]), 'y');
  bs = P.planMoveExercise([{ exercises: [ex('a', 1), ex('b'), ex('c')] }], 0, 2, 0, 2);
  assert.equal(links(bs[0]), 'a+ b c');
  bs = P.planMoveExercise([{ exercises: [ex('a', 1), ex('b'), ex('c', 1), ex('d')] }], 0, 3, 0, 0);
  assert.equal(links(bs[0]), 'd a+ b c', 'the last exercise never keeps a link');
});

const PUSH_A = `## Monday: Push A

| # | Exercise | Status | Reps | Rest | Wk 1-2 | Wk 3-4 | Wk 5 | Wk 6 (deload) | Wk 7-8 | Wk 9-10 |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Flat barbell bench press | locked | 4-8 | 3 min | 4 | 4 | 5 | 3 | 5 | 5 |
| 2 | Upper-chest press (your pick) | open | 8-12 | 2 min | 2 | 3 | 3 | 1 | 3 | 3 |
| 3 | Chest isolation (your pick) | open | 12-15 | 90 s | 0 | 0 | 0 | 0 | 1 | 2 |
| 4 | Overhead press (your pick) | open | 6-10 | 2-3 min | 3 | 3 | 3 | 2 | 3 | 3 |
| 5 | Side delt raise (your pick) | open | 12-20 | 60 s | 3 | 3 | 4 | 2 | 4 | 5 |
| 6 | Overhead rope extension | your lean | 10-15 | 90 s | 5 | 5 | 5 | 3 | 5 | 5 |
| 7 | Straight-arm pulldown | suggested | 12-15 | 90 s | 0 | 0 | 0 | 0 | 3 | 3 |
| | **Total sets** | | | | **17** | **18** | **20** | **11** | **24** | **26** |

Run them in this order. Exercise 7 only appears in weeks 7-10 and sits last.

### Progression for each exercise

**1. Bench press**
- Do straight sets at one weight, with the last set ending 1-2 reps from failure.
- When every set hits 8 reps at that effort, add 5 lb (2.5 per side).
- After a jump, reps drop toward 4-5. Rebuild from there.

**2. Upper-chest press**
- Every set ends 1-2 reps from failure.
- When every set hits 12 reps, add the smallest step (one pin or the smallest plate).

**4. Overhead press**
- Last set ends 1-2 reps from failure.
- When every set hits 10 reps, add 2.5-5 lb.

**6. Overhead rope extension**
- Reps first, from 10 up to 15.
- When every set hits 15, add one pin (about 2.5-5 lb).

### Rules for the whole day

- **Set counts follow the table.** In the first session at a new set count, keep last week's weight.
- **Week 6 deload:** same exercises and weights as week 5, with the set counts shown.

### Unconfirmed

- The delt ramp (exercise 5) and lat ramp (exercise 7) are proposals you haven't confirmed.

Want Tuesday next, in the same format?`;

test('a pasted day reads the table, week columns, progression and rules', () => {
  const r = P.planPasteParse(PUSH_A);
  assert.deepEqual(r.problems, []);
  assert.equal(r.days.length, 1);
  const d = r.days[0];
  assert.equal(d.name, 'Push A'); assert.equal(d.slot, 1); assert.equal(d.weeks, 10); assert.equal(d.check, true);
  assert.deepEqual(r.deload, [6]);
  assert.deepEqual(r.ignored, ['Unconfirmed']);
  assert.equal(d.exercises.length, 7);
  const [bench, upper, iso, ohp, , rope, lat] = d.exercises;
  assert.equal(bench.name, 'Flat barbell bench press'); assert.equal(bench.reps, '4-8');
  assert.deepEqual(bench.weeks, [4, 4, 4, 4, 5, 3, 5, 5, 5, 5]); assert.equal(bench.sets, 4);
  assert.equal(bench.note, 'Rest 3 min'); assert.equal(bench.progression, 5);
  assert.match(bench.progressNote, /^Do straight sets.*\nWhen every set hits 8 reps.*\nAfter a jump/s);
  assert.equal(upper.progression, undefined, 'one pin has no pound figure');
  assert.deepEqual(iso.weeks, [0, 0, 0, 0, 0, 0, 1, 1, 2, 2]); assert.equal(iso.sets, 1); assert.equal(iso.progressNote, undefined);
  assert.equal(ohp.progression, 2.5); assert.equal(ohp.note, 'Rest 2-3 min');
  assert.equal(rope.progression, undefined);
  assert.deepEqual(lat.weeks, [0, 0, 0, 0, 0, 0, 3, 3, 3, 3]);
  assert.equal(d.rules, "Set counts follow the table. In the first session at a new set count, keep last week's weight.\nWeek 6 deload: same exercises and weights as week 5, with the set counts shown.");
  assert.equal(d.progressed, 4);
});

test('a total that does not add up is flagged', () => {
  const r = P.planPasteParse(PUSH_A.replace('**20**', '**21**'));
  assert.equal(r.days[0].check, false);
  assert.equal(r.problems.length, 1); assert.match(r.problems[0], /Wk 5 is 21, but the rows add up to 20/);
  assert.match(P.planPasteParse('just some words').problems[0], /No table found/);
  assert.match(P.planPasteParse('## Monday: Push\nnothing here').problems[0], /Push: no exercise table found/);
  assert.match(P.planPasteParse('').problems[0], /No table found/);
});

test('a plain table with a Sets column, and several days at once', () => {
  const two = `## Tuesday: Pull A\n| Exercise | Sets | Reps |\n|---|---|---|\n| Row | 4 | 6-8 |\n| Curl | 3 | 10-12 |\n\n## Thursday - Legs\n| Exercise | Sets | Reps |\n|--|--|--|\n| Squat | 5 | 5 |`;
  const r = P.planPasteParse(two);
  assert.deepEqual(r.days.map((d) => [d.name, d.slot, d.exercises.length]), [['Pull A', 2, 2], ['Legs', 4, 1]]);
  assert.deepEqual(r.days[0].exercises[0], { name: 'Row', reps: '6-8', sets: 4 });
  assert.deepEqual(P.planPasteSlots(r, 1), [2, 4], 'weekdays decide where they go');
  const noNames = P.planPasteParse(two.replace('Tuesday: ', '').replace('Thursday - ', ''));
  assert.deepEqual(P.planPasteSlots(noNames, 6), [6, 7], 'otherwise the days after the open one');
  assert.deepEqual(P.planPasteSlots(P.planPasteParse(PUSH_A), 3), [3], 'one day goes on the open day');
});

test('pasting replaces the lifting blocks and keeps the stretches', () => {
  const data = P.planBlank();
  data[3] = { name: 'Old', type: 'lift', focus: '', duration: 75, blocks: [{ name: 'Warm-Up Stretches', exercises: [{ name: 'Arm circles' }] }, { name: 'Main Lifts', exercises: [{ name: 'Dip' }] }, { name: 'Accessories', exercises: [{ name: 'Fly' }] }, { name: 'Cool-Down Stretches', exercises: [{ name: 'Pec stretch' }] }] };
  const next = P.planPasteApply(data, P.planPasteParse(PUSH_A), 3);
  assert.deepEqual(next[3].blocks.map((b) => b.name), ['Warm-Up Stretches', 'Main Lifts', 'Cool-Down Stretches']);
  assert.equal(next[3].blocks[1].exercises.length, 7); assert.equal(next[3].name, 'Push A'); assert.equal(next[3].duration, 75);
  assert.match(next[3].rules, /^Set counts/); assert.deepEqual(next.deload, [6]);
  assert.equal(data[3].name, 'Old', 'the original is untouched');
  const named = P.planPasteApply(P.planBlank(), P.planPasteParse(PUSH_A), 1, ['Flat Barbell Bench Press']);
  assert.equal(named[1].blocks[0].exercises[0].name, 'Flat Barbell Bench Press', 'matched to the app spelling');
  assert.equal(named[1].blocks[0].exercises[1].name, 'Upper-chest press (your pick)');
  const rest = P.planPasteApply(P.planBlank(), P.planPasteParse(PUSH_A), 1);
  assert.equal(rest[1].type, 'lift'); assert.equal(rest[1].duration, 60); assert.deepEqual(rest[1].blocks.map((b) => b.name), ['Main Lifts']);
});

test('sets by week survive saving and set what Today shows each week', () => {
  const soft = () => false;
  const data = P.planPasteApply(P.planBlank(), P.planPasteParse(PUSH_A), 1);
  data.start = '2026-12-07';
  const clean = P.planClean(data, soft, '2026-12-02');
  const ex = clean[1].blocks[0].exercises;
  assert.deepEqual(ex[0].weeks, [4, 4, 4, 4, 5, 3, 5, 5, 5, 5]); assert.equal(ex[0].sets, 4); assert.equal(ex[0].repMax, 8);
  assert.deepEqual(clean.deload, [6]); assert.equal(clean.start, '2026-12-07'); assert.match(clean[1].rules, /deload/);
  const names = (d) => d[1].blocks.flatMap((b) => b.exercises.map((e) => `${e.name.split(' ')[0]}:${e.sets}`));
  const wk1 = P.planWeekApply(clean, '2026-12-08');
  assert.deepEqual(names(wk1), ['Flat:4', 'Upper-chest:2', 'Overhead:3', 'Side:3', 'Overhead:5']);
  assert.deepEqual(wk1[1].upcoming.map((u) => [u.name.split(' ')[0], u.week, u.date]), [['Chest', 7, '2027-01-18'], ['Straight-arm', 7, '2027-01-18']]);
  assert.equal(wk1[1].deload, undefined);
  const wk6 = P.planWeekApply(clean, P.planWeekDate('2026-12-07', 6));
  assert.equal(wk6[1].deload, true); assert.equal(wk6[1].week, 6);
  assert.deepEqual(names(wk6), ['Flat:3', 'Upper-chest:1', 'Overhead:2', 'Side:2', 'Overhead:3']);
  assert.equal(wk6[2].deload, undefined, 'rest days are not flagged');
  const wk10 = P.planWeekApply(clean, P.planWeekDate('2026-12-07', 10));
  assert.deepEqual(names(wk10), ['Flat:5', 'Upper-chest:3', 'Chest:2', 'Overhead:3', 'Side:5', 'Overhead:5', 'Straight-arm:3']);
  assert.equal(wk10[1].upcoming, undefined);
  const after = P.planWeekApply(clean, P.planWeekDate('2026-12-07', 14));
  assert.equal(names(after).length, 7, 'past the end the last week repeats');
  // saving an applied week does not keep the flags
  const resaved = P.planClean(wk6, soft, '2026-12-02');
  assert.equal(resaved[1].deload, undefined); assert.equal(resaved[1].week, undefined);
});

test('week lists are tidied, and replace ramps and start weeks', () => {
  assert.deepEqual(P.planWeeksClean([4, '5', -2, 99, 2.6]), [4, 5, 0, 20, 3]);
  assert.equal(P.planWeeksClean([0, 0]), null); assert.equal(P.planWeeksClean('4'), null);
  assert.equal(P.planWeeksAt([4, 5, 3], 2), 5); assert.equal(P.planWeeksAt([4, 5, 3], 9), 3); assert.equal(P.planWeeksAt([4, 5, 3], 0), 4);
  assert.deepEqual(P.planDeloadClean([6, '4', 6, 0, 99]), [4, 6]); assert.equal(P.planDeloadClean([]), null);
  const e = P.planExercise({ name: 'Row', sets: 3, reps: '8-10', weeks: [0, 3, 4], startWeek: 3, ramp: { from: 2, to: 4, weeks: 3 }, progressNote: '  add 5 lb  ' }, false, false, '2026-12-02');
  assert.deepEqual(e.weeks, [0, 3, 4]); assert.equal(e.sets, 3); assert.equal(e.ramp, undefined); assert.equal(e.startWeek, undefined); assert.equal(e.progressNote, 'add 5 lb');
  assert.equal(P.planExerciseLine(e), '3–4 sets × 8-10 · RIR 2 · sets by week · from week 2');
  assert.equal(P.planExerciseLine({ sets: 4, reps: '8', rpe: '8', weeks: [4, 4, 4, 4, 5, 3, 5, 5, 5, 5] }), '3–5 sets × 8 · RIR 2 · sets by week');
  assert.equal(P.planExerciseLine({ sets: 4, reps: '8', weeks: [0, 4, 4] }), '4 sets × 8 · from week 2');
  assert.equal(P.planExercise({ name: 'Row', weeks: [], progressNote: ' ' }).weeks, undefined);
});
test('one side at a time and progression style stay only on logged lifts, and only when set', () => {
  const a = P.planExercise({ name: 'Cable Lateral Raises', sets: 5, reps: '15-25', oneArm: true, style: 'reps' });
  assert.equal(a.oneArm, true); assert.equal(a.style, 'reps');
  const b = P.planExercise({ name: 'Cable Lateral Raises', sets: 5, reps: '15-25', oneArm: 'yes', style: 'fast' });
  assert.equal('oneArm' in b, false); assert.equal('style' in b, false);
  const c = P.planExercise({ name: 'Plank', sets: 3, reps: '30 sec', oneArm: true, style: 'reps' });
  assert.equal(c.track, false); assert.equal('oneArm' in c, false); assert.equal('style' in c, false);
});

console.log(`\n${n} plan builder tests passed`);
