// Unit tests for the stretch library and the program suggestions. The pure
// code lives in src/App.jsx inside the EXERCISE LIBRARY markers. Run with: npm test
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const src = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
const a = src.indexOf('// >>> EXERCISE LIBRARY'), b = src.indexOf('// <<< EXERCISE LIBRARY');
assert.ok(a >= 0 && b > a, 'could not find the EXERCISE LIBRARY block');
const S = new Function(`${src.slice(a, b)}\nreturn { EXERCISE_GROUPS, EXERCISE_LIBRARY, EXERCISE_DEMOS, LIBRARY_GUIDES, exerciseAll, exercisePattern, scheduleAddExercise, STRETCH_AREAS, STRETCH_GOALS, STRETCH_LIFTS, STRETCH_WHEN, STRETCH_TAG_WHY, STRETCH_LIBRARY, stretchAnswersClean, stretchScore, stretchRanked, stretchItemSeconds, stretchMinutes, stretchPick, stretchSuggest, stretchRoutinesClean, stretchSummary, stretchProblems, stretchRoutinesForDay, stretchDose, stretchForDay, STRETCH_BLOCKS };`)();

let n = 0;
const test = (name, fn) => { fn(); n++; console.log(`ok ${n} - ${name}`); };
const kind = (name) => S.STRETCH_LIBRARY.find((s) => s.name === name).kind;

test('the stretch library is well formed and every area has stretches', () => {
  assert.ok(S.STRETCH_LIBRARY.length >= 40);
  assert.equal(new Set(S.STRETCH_LIBRARY.map((s) => s.name)).size, S.STRETCH_LIBRARY.length);
  const areas = S.STRETCH_AREAS.map(([id]) => id);
  for (const s of S.STRETCH_LIBRARY) {
    assert.ok(s.areas.length && s.areas.every((x) => areas.includes(x)), s.name);
    assert.ok(['static', 'dynamic'].includes(s.kind) && s.sets >= 1 && s.secs >= 15 && s.reps, s.name);
    for (const t of s.tags) assert.ok(S.STRETCH_TAG_WHY[t], `${s.name}: tag ${t}`);
    assert.equal(S.EXERCISE_LIBRARY.find((e) => e.name === s.name)?.group, 'Stretching', s.name);
    assert.equal(S.exercisePattern(s.name), 'mobility', s.name);
  }
  for (const id of areas) assert.ok(S.STRETCH_LIBRARY.some((s) => s.areas[0] === id), `no stretch leads with ${id}`);
  // Both kinds exist for the big areas, so before and after lists can each cover them.
  for (const id of ['hips', 'shoulders', 'upper back', 'hamstrings']) for (const k of ['static', 'dynamic']) assert.ok(S.STRETCH_LIBRARY.some((s) => s.areas.includes(id) && s.kind === k), `${id} ${k}`);
});

test('abs and core are separate groups, and both have exercises', () => {
  const abs = S.EXERCISE_LIBRARY.filter((e) => e.group === 'Abs').map((e) => e.name), core = S.EXERCISE_LIBRARY.filter((e) => e.group === 'Core').map((e) => e.name);
  assert.ok(S.EXERCISE_GROUPS.indexOf('Abs') >= 0 && S.EXERCISE_GROUPS.indexOf('Abs') < S.EXERCISE_GROUPS.indexOf('Core'));
  assert.ok(abs.length >= 14 && core.length >= 5);
  for (const x of ['Crunch', 'Cable Crunch', 'Hanging Leg Raises', 'Ab Wheel Rollout', 'Decline Sit-Up']) assert.ok(abs.includes(x), x);
  for (const x of ['Plank', 'Side Plank', 'Pallof Press', 'Dead Bugs', 'Bird Dog']) assert.ok(core.includes(x), x);
  const extra = S.exerciseAll(['Weighted Sit-Ups', 'Copenhagen Plank']);
  assert.equal(extra.find((e) => e.name === 'Weighted Sit-Ups').group, 'Abs');
  assert.equal(extra.find((e) => e.name === 'Copenhagen Plank').group, 'Core');
});

test('answers are cleaned', () => {
  assert.deepEqual(S.stretchAnswersClean(null), { goals: [], areas: [], lifts: [], desk: false, minutes: 10, when: ['post', 'off'] });
  assert.deepEqual(S.stretchAnswersClean({ goals: ['posture', 'nope', 'posture'], areas: ['hips', 'elbow'], lifts: ['squat'], desk: true, minutes: 7, when: ['pre'] }),
    { goals: ['posture'], areas: ['hips'], lifts: ['squat'], desk: true, minutes: 10, when: ['pre'] });
});

test('a stretch scores for the areas and problems you named, with the reason', () => {
  const hip = S.STRETCH_LIBRARY.find((s) => s.name === 'Hip Flexor Stretch');
  const r = S.stretchScore(hip, { areas: ['hips'], desk: true });
  assert.equal(r.score, 6);
  assert.equal(r.why, 'You picked hips. Counters long hours of sitting');
  assert.equal(S.stretchScore(hip, { areas: ['quads'] }).score, 2); // second-listed area counts less
  assert.equal(S.stretchScore(hip, { areas: ['wrists'] }).score, 0);
  // "Move better in my lifts" with no lift named counts all three.
  assert.ok(S.stretchScore(hip, { goals: ['lifts'] }).score > 0);
  const ranked = S.stretchRanked({ areas: ['hips'], lifts: ['squat'] });
  assert.ok(ranked.length > 5 && ranked.every((x) => x.score > 0 && x.why));
  for (let i = 1; i < ranked.length; i++) assert.ok(ranked[i - 1].score >= ranked[i].score);
  assert.ok(['Hip Flexor Stretch', 'Hip 90/90 Stretch', "World's Greatest Stretch", 'Lunge with Twist', 'Leg Swings', 'Squat to Overhead Reach with Twist'].includes(ranked[0].name));
  assert.deepEqual(S.stretchRanked({}), []);
});

test('time: holds count both sides, plus time to set up', () => {
  assert.equal(S.stretchItemSeconds({ name: 'Hip Flexor Stretch', sets: 2, reps: '30 sec each side' }), 2 * 60 + 15);
  assert.equal(S.stretchItemSeconds({ name: 'Dead Hang', sets: 2, reps: '30 sec' }), 2 * 30 + 15);
  assert.equal(S.stretchItemSeconds({ name: 'Leg Swings', sets: 1, reps: '10 each leg' }), 50 + 15);
  assert.equal(S.stretchItemSeconds({ name: 'My own', sets: 3, reps: '45 sec' }), 3 * 45 + 15);
  assert.equal(S.stretchItemSeconds({ name: 'My own', sets: 1, reps: '2 min' }), 135);
  assert.equal(S.stretchMinutes([{ name: 'Hip Flexor Stretch', sets: 2, reps: '30 sec each side' }, { name: 'Dead Hang', sets: 2, reps: '30 sec' }]), 4);
  assert.equal(S.stretchMinutes([]), 0);
});

test('the suggestion: moving drills before, holds after, inside the time you gave', () => {
  const ans = { goals: ['lifts', 'posture'], areas: ['hips', 'hamstrings'], lifts: ['squat'], desk: true, minutes: 10, when: ['pre', 'post', 'off'] };
  const p = S.stretchSuggest(ans);
  assert.ok(p.pre.length >= 3 && p.post.length >= 3 && p.off.length >= 3);
  assert.ok(p.pre.every((x) => kind(x.name) === 'dynamic'), 'before lifting is all moving drills');
  assert.ok(p.post.every((x) => kind(x.name) === 'static'), 'after lifting is all held stretches');
  assert.ok(p.off.some((x) => kind(x.name) === 'dynamic') && p.off.some((x) => kind(x.name) === 'static'));
  // moving drills come first on the mixed day
  const kinds = p.off.map((x) => kind(x.name)); assert.ok(kinds.lastIndexOf('dynamic') < kinds.indexOf('static'));
  for (const id of ['pre', 'post', 'off']) {
    assert.ok(p[id].reduce((t, x) => t + S.stretchItemSeconds(x), 0) <= (id === 'pre' ? 8 : 10) * 60, `${id} fits the time`);
    assert.equal(new Set(p[id].map((x) => x.name)).size, p[id].length);
    assert.ok(p[id].every((x) => x.why && x.sets >= 1 && x.reps));
  }
  // the areas you named lead each list
  const lead = (list) => S.STRETCH_LIBRARY.find((s) => s.name === list[0].name).areas;
  assert.ok(lead(p.post).some((x) => ['hips', 'hamstrings'].includes(x)));
  assert.ok(p.post.some((x) => x.name === 'Hip Flexor Stretch'));
  // every area you named is in every list, even when time is short
  for (const id of ['pre', 'post', 'off']) for (const area of ['hips', 'hamstrings']) assert.ok(p[id].some((x) => S.STRETCH_LIBRARY.find((s) => s.name === x.name).areas.includes(area)), `${id} has ${area}`);
  assert.ok(p.post.some((x) => x.name === 'Lying Hamstring Stretch'));
  assert.equal(S.stretchScore(S.STRETCH_LIBRARY.find((s) => s.name === 'Leg Swings'), ans).why.split('. ')[0], 'You picked hips and hamstrings');
  // a longer session gives a longer list; routines you did not ask for stay empty
  assert.ok(S.stretchSuggest({ ...ans, minutes: 20 }).post.length > p.post.length);
  const only = S.stretchSuggest({ ...ans, when: ['post'] });
  assert.deepEqual(only.pre, []); assert.deepEqual(only.off, []); assert.ok(only.post.length);
});

test('with no answers the program still covers the body', () => {
  const p = S.stretchSuggest({ minutes: 15, when: ['off'] });
  assert.ok(p.off.length >= 6 && p.off.every((x) => x.why === 'Rounds out the routine'));
  const leads = new Set(p.off.map((x) => S.STRETCH_LIBRARY.find((s) => s.name === x.name).areas[0]));
  assert.equal(leads.size, p.off.length); // one per area
  // one narrow answer leads the list, then the rest is filled in
  const w = S.stretchSuggest({ areas: ['wrists'], minutes: 10, when: ['post'] }).post;
  assert.equal(w[0].name, 'Wrist Pull Stretch'); assert.ok(w.length >= 4);
});

test('saved routines are tidied, summarized and checked', () => {
  const r = S.stretchRoutinesClean({ pre: [{ name: ' Leg Swings ', sets: '0', reps: '' }, { name: '' }], post: 'x', off: [{ name: 'Butterfly Stretch', sets: 99, reps: '30 sec', why: 'You picked inner thighs' }] });
  assert.deepEqual(r, { pre: [{ name: 'Leg Swings', sets: 1, reps: '30 sec' }], post: [], off: [{ name: 'Butterfly Stretch', sets: 10, reps: '30 sec', why: 'You picked inner thighs' }] });
  assert.equal(S.stretchSummary({ pre: [{ name: 'Leg Swings', sets: 1, reps: '10 each leg' }], post: [{ name: 'Dead Hang', sets: 2, reps: '30 sec' }] }), 'Before 1 (1 min) · After 1 (1 min)');
  assert.equal(S.stretchSummary({}), 'Empty');
  assert.deepEqual(S.stretchProblems('', {}), ['Give the program a name.', 'Add at least one stretch.']);
  assert.deepEqual(S.stretchProblems('Mine', { off: [{ name: 'Dead Hang' }] }), []);
});

test('which lists a day shows, and stretches added to a workout are not weight-tracked', () => {
  assert.deepEqual(S.stretchRoutinesForDay('lift'), ['pre', 'post']);
  assert.deepEqual(S.stretchRoutinesForDay('rest'), ['off']); assert.deepEqual(S.stretchRoutinesForDay('cardio'), ['off']);
  assert.deepEqual(S.stretchDose('Hip 90/90 Stretch'), { sets: 2, reps: '45 sec each side' });
  assert.equal(S.stretchDose('Deadlift'), null);
  const plan = { 1: { name: 'Legs', type: 'lift', blocks: [{ name: 'Main Lifts', exercises: [] }] } };
  assert.deepEqual(S.scheduleAddExercise(plan, 1, 'Butterfly Stretch')[1].blocks[0].exercises, [{ name: 'Butterfly Stretch', sets: 2, reps: '30 sec', track: false }]);
});

test('every stretch has cues, and a picture or animation to show', () => {
  const fa = src.indexOf('const FORM_GUIDES = {'), fb = src.indexOf('\n};', fa);
  const builtIn = src.slice(fa, fb);
  for (const s of S.STRETCH_LIBRARY) {
    const q = s.name.includes("'") ? `"${s.name}"` : `'${s.name}'`;
    const at = builtIn.indexOf(`\n  ${q}: {`);
    assert.ok(at >= 0 || S.LIBRARY_GUIDES[s.name], `${s.name} has no cues`);
  }
  const linked = S.STRETCH_LIBRARY.filter((s) => S.EXERCISE_DEMOS[s.name]).length;
  assert.ok(linked >= 29, `${linked} linked demos`);
});

test('stretches for a workout day follow the muscles it trains', () => {
  const areasOf = (list) => list.map((x) => S.STRETCH_LIBRARY.find((s) => s.name === x.name).areas);
  const legs = ['Back Squat', 'Romanian Deadlift', 'Leg Extension', 'Calf Raises'];
  const pre = S.stretchForDay(legs, 'pre'), post = S.stretchForDay(legs, 'post');
  assert.equal(pre.length, 4); assert.equal(post.length, 5);
  assert.ok(pre.every((x) => kind(x.name) === 'dynamic')); assert.ok(post.every((x) => kind(x.name) === 'static'));
  // every stretch touches something the day trains: hips, quads, glutes, hamstrings or calves
  for (const a of [...areasOf(pre), ...areasOf(post)]) assert.ok(a.some((x) => ['hips', 'quads', 'glutes', 'hamstrings', 'calves'].includes(x)), a.join());
  assert.ok(!areasOf(post).some((a) => a[0] === 'chest' || a[0] === 'wrists'));
  // no two of the first picks lead with the same body area
  assert.equal(new Set(areasOf(post).map((a) => a[0])).size, post.length);
  // an upper-body day gets different stretches
  const push = S.stretchForDay(['Flat Barbell Bench Press', 'Overhead Press', 'Tricep Pushdown'], 'post');
  assert.ok(areasOf(push).some((a) => a[0] === 'chest')); assert.ok(!areasOf(push).some((a) => a[0] === 'hamstrings' || a[0] === 'calves'));
  assert.notDeepEqual(push.map((x) => x.name), post.map((x) => x.name));
  // each comes with its sets and hold, and stretches or cardio already on the day are not counted as lifts
  for (const x of [...pre, ...post, ...push]) { assert.ok(x.sets >= 1 && x.reps); assert.deepEqual(S.stretchDose(x.name), { sets: x.sets, reps: x.reps }); }
  assert.deepEqual(S.stretchForDay(['Back Squat', 'Butterfly Stretch', 'Running'], 'post'), S.stretchForDay(['Back Squat'], 'post'));
  // an empty or unknown day still gets a sensible general set, and the count can be asked for
  const general = S.stretchForDay([], 'pre');
  assert.equal(general.length, 4); assert.ok(areasOf(general).some((a) => a.includes('hips')));
  assert.deepEqual(S.stretchForDay(['Some Made-Up Lift'], 'pre'), general);
  assert.equal(S.stretchForDay(legs, 'post', 2).length, 2);
  assert.deepEqual(S.STRETCH_BLOCKS, { pre: 'Warm-Up Stretches', post: 'Cool-Down Stretches' });
});

console.log(`\n${n} stretch tests passed`);
