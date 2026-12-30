// Tests for the Day tab's routine rules. The pure code lives in src/App.jsx
// between the DAY ROUTINE markers. Run with: npm test
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const src = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
const a = src.indexOf('// >>> DAY ROUTINE'), b = src.indexOf('// <<< DAY ROUTINE');
assert.ok(a >= 0 && b > a, 'could not find the DAY ROUTINE block');
const R = new Function(`${src.slice(a, b)}\nreturn { routineSlide, routineFixes, routineApplyStarts, routineGoalCircle, routineReviewStory, routineLiftsUp, routineTodoLane, routineTodoWhy, routineBigTasks, routinePutOff, routineCalLayout, routineDayParts, routineSlipped, routineOpenTimes, routineHold, routineFreeAt, routineSay, dayBarBlocks, routineToAnytime, routineToTimed, routineAnyState, routineLine, routineAnys, routineRepeatClean, routineRepeatOn, routineRepeatDates, routineRepeatText, routineTodosDueOn, routineIconOk, routineIconsClean, routineIconFromReply, routineItemClean, routineBuild, routineBuildClean, routineTimes, routineClock, routineEditParts, routineDaysText, routineItemExtras, routineRuleGroups, routineRuleParts, routineRuleOn, routineRuleClean, ROUTINE_CONDS, ROUTINE_RULE_GROUPS, routineTodoMove, routineSuggest, routineTodosClean, routineDateAdd, routineTodoTick, routineTodoDue, routineEnergyFit, routineTodoSections, routineTodoSize, routineTodoWhen, routineTodoFocus, routineAreasClean, routineAreaNew, ROUTINE_AREAS_DEFAULT, routineGoalProgress, routineGoalNext, routineGoalTodo, routineGoalTodoDone, routineGoalTimeLog, routineReviewSave, routineReviewsClean, routineReviewLast, routineWeekTrends, routineWeekSummary, routineReviewWeek, routineMin, routineHHMM, routineClock, routineSpan, routineWeekday, routineItemClean, routineTplClean, routineRuleClean, routineStarter, routineStateClean, routineGoalsClean, routineTodosClean, routineTplFor, routineConds, routineDayItems, routineTimes, routineNow, routineMealSizes, routineRuleText, routineSuggest, routineStreak, routineReview, routineDailySync, routineAddParts, routinePairs, routinePlace, routineGuards, routineRuleOn, routineFlow, routineLook, routineStepsDone, routineTypeClean, routineLookClean, routineNotesClean, routineNotesFor, routineNoteReminders, routineNotesPrune, routineNoteOn, ROUTINE_MEAL_TIMES, routineMealOdd, routineGaps, routineAddAt, routineIndexFor, routinePlaceNew, routineMoveTo, routineQuickAdd, routineBedtime, routineShape, PLACE, placeHomeClean, placeDist, placeAt, placeFor };`)();

let n = 0;
const test = (name, fn) => { fn(); n++; console.log(`ok ${n} - ${name}`); };

const it = (id, title, mins, more = {}) => ({ id, kind: 'task', title, mins, ...more });
const tpl = {
  id: 't', name: 'Weekday', start: '06:00', items: [
    it('wake', 'Wake up', 15),
    it('bfast', 'Breakfast', 20, { kind: 'meal', slot: 'breakfast' }),
    it('pre', 'Pre-workout snack', 10, { stick: 'before' }),
    it('gym', 'Workout', 60, { kind: 'workout' }),
    it('shake', 'Protein shake', 5, { stick: 'after' }),
    it('work', 'Work', 120, { alts: [{ id: 'walk', title: 'Long walk', mins: 45 }] }),
    it('lunch', 'Lunch', 30, { kind: 'meal', slot: 'lunch' }),
    it('free', 'Free time', 60, { kind: 'free' }),
    it('bed', 'Wind down', 30, { lock: true, at: '22:00' }),
  ],
};
const names = (xs) => xs.map((x) => x.id);

test('clock helpers', () => {
  assert.equal(R.routineMin('6:30'), 390); assert.equal(R.routineMin('24:00'), null); assert.equal(R.routineMin(''), null);
  assert.equal(R.routineHHMM(390), '06:30'); assert.equal(R.routineHHMM(1500), '01:00');
  assert.equal(R.routineClock(390), '6:30am'); assert.equal(R.routineClock(720), '12:00pm'); assert.equal(R.routineClock(0), '12:00am'); assert.equal(R.routineClock(1335), '10:15pm');
  assert.equal(R.routineSpan(45), '45m'); assert.equal(R.routineSpan(90), '1h 30m'); assert.equal(R.routineSpan(120), '2h');
  assert.equal(R.routineWeekday('2026-12-07'), 1); assert.equal(R.routineWeekday('2026-12-06'), 7);
});

test('items, routines and rules are tidied', () => {
  assert.equal(R.routineItemClean({ title: '  ' }), null);
  assert.deepEqual(R.routineItemClean({ id: 'x', kind: 'free', title: '', mins: '45.4' }), { id: 'x', kind: 'free', title: 'Free time', mins: 45 });
  const m = R.routineItemClean({ id: 'm', kind: 'meal', title: 'Breakfast', mins: 20, slot: 'breakfast', stick: 'after', lock: true, at: '7:05', alts: [{ title: '' }, { id: 'a', title: 'Shake', mins: 5 }] });
  assert.deepEqual(m, { id: 'm', kind: 'meal', title: 'Breakfast', mins: 20, lock: true, at: '07:05', slot: 'breakfast', stick: 'after', alts: [{ id: 'a', title: 'Shake', mins: 5 }] });
  assert.equal(R.routineItemClean({ id: 'w', kind: 'workout', title: 'Gym', stick: 'before' }).stick, undefined, 'the workout cannot stick to itself');
  assert.equal(R.routineItemClean({ id: 'l', title: 'Lock', lock: true }).lock, undefined, 'a lock needs a time');
  assert.equal(R.routineRuleClean({ when: 'nope', do: 'show', target: 'x' }), null);
  assert.equal(R.routineRuleClean({ when: 'workout-moved', do: 'note', text: ' ' }), null);
  assert.equal(R.routineRuleClean({ when: 'workout-moved', do: 'bigger', target: 'Lunch' }), null, 'sizes are for meal slots');
  assert.deepEqual(R.routineRuleClean({ id: 'r', when: 'workout-moved', do: 'bigger', target: 'breakfast', pct: 300 }), { id: 'r', when: 'workout-moved', do: 'bigger', target: 'breakfast', pct: 60 });
  const st = R.routineStateClean(null);
  assert.equal(st.tpls.length, 1); assert.equal(st.tpls[0].name, 'Weekday'); assert.equal(st.week[3], 'weekday'); assert.deepEqual(st.rules, []);
  const st2 = R.routineStateClean({ wakeRow: true, stepsRow: true, tpls: [tpl, { id: 'w2', name: 'Weekend', items: [] }], week: { 6: 'w2', 7: 'w2', 1: 'gone' } });
  assert.equal(st2.week[6], 'w2'); assert.equal(st2.week[1], 't');
  assert.equal(R.routineTplFor(st2, '2026-12-05', null).id, 'w2', 'Saturday');
  assert.equal(R.routineTplFor(st2, '2026-12-05', { tpl: 't' }).id, 't', 'picked for that day');
  assert.deepEqual(R.routineGoalsClean([{ id: 'g', kind: 'win', title: 'Call bank', due: '2026-12-04' }, { title: '' }, { title: 'x', kind: 'odd', due: 'soon' }]).map((g) => [g.kind, g.due]), [['win', '2026-12-04'], ['short', undefined]]);
  assert.deepEqual(R.routineTodosClean([{ id: 't', text: ' milk ', mins: 0 }, { text: '' }]), [{ id: 't', text: 'milk' }]);
});

test('conditions follow the plan day and the workout', () => {
  assert.deepEqual([...R.routineConds('lift', 'on')].sort(), ['lift-day', 'workout-on']);
  assert.deepEqual([...R.routineConds('cardio', 'moved')].sort(), ['cardio-day', 'workout-moved']);
  assert.deepEqual([...R.routineConds('lift', 'off')].sort(), ['lift-day', 'workout-off']);
  assert.deepEqual([...R.routineConds('rest', 'moved')], ['rest-day']);
});

test('rules show and hide things; rest days drop the workout and what sticks to it', () => {
  const rules = [{ when: 'workout-moved', do: 'show', target: 'Pre-workout snack' }, { when: 'workout-off', do: 'hide', target: 'protein shake' }];
  const on = R.routineDayItems(tpl, {}, rules, R.routineConds('lift', 'on'), 'lift');
  assert.ok(!names(on).includes('pre'), 'a Show item only appears when its rule fires');
  const moved = R.routineDayItems(tpl, { workout: 'moved' }, rules, R.routineConds('lift', 'moved'), 'lift');
  assert.ok(names(moved).includes('pre'));
  const rest = R.routineDayItems(tpl, {}, rules, R.routineConds('rest'), 'rest');
  assert.deepEqual(names(rest), ['wake', 'bfast', 'work', 'lunch', 'free', 'bed']);
  const off = R.routineDayItems(tpl, { workout: 'off' }, rules, R.routineConds('lift', 'off'), 'lift');
  assert.ok(!names(off).includes('gym') && !names(off).includes('shake'));
});

test('moving the workout later takes what sticks to it along', () => {
  const rules = [{ when: 'workout-moved', do: 'show', target: 'Pre-workout snack' }];
  const x = R.routineDayItems(tpl, { workout: 'moved', after: 'lunch' }, rules, R.routineConds('lift', 'moved'), 'lift');
  assert.deepEqual(names(x), ['wake', 'bfast', 'work', 'lunch', 'pre', 'gym', 'shake', 'free', 'bed']);
  assert.equal(x.find((i) => i.id === 'gym').moved, true);
});

test('swaps, skips and your own order for the day', () => {
  const x = R.routineDayItems(tpl, { swap: { work: 'walk' }, skip: { lunch: true }, order: ['wake', 'work', 'bfast', 'gym', 'shake', 'lunch', 'free', 'bed'] }, [], R.routineConds('lift', 'on'), 'lift');
  assert.deepEqual(names(x), ['wake', 'work', 'bfast', 'pre', 'gym', 'shake', 'lunch', 'free', 'bed'], 'pre was not in the order: it goes before the workout it came before');
  const w = x.find((i) => i.id === 'work');
  assert.equal(w.title, 'Long walk'); assert.equal(w.mins, 45); assert.equal(w.swappedFrom, 'Work');
  assert.equal(x.find((i) => i.id === 'lunch').skipped, true);
});

test('times run back to back, locked items hold, running late pushes the rest', () => {
  const day = R.routineDayItems(tpl, {}, [], R.routineConds('lift', 'on'), 'lift');
  const t = R.routineTimes(day, tpl.start, []);
  const at = (id) => { const x = t.find((i) => i.id === id); return [R.routineClock(x.start), R.routineClock(x.end)]; };
  assert.deepEqual(at('wake'), ['6:00am', '6:15am']);
  assert.deepEqual(at('gym'), ['6:45am', '7:45am']);
  assert.deepEqual(at('free'), ['10:20am', '11:20am']);
  assert.deepEqual(at('bed'), ['10:00pm', '10:30pm']);
  assert.equal(t.find((i) => i.id === 'bed').gap, 640, 'open time before the locked item');
  const late = R.routineTimes(day, tpl.start, [{ from: 'bfast', mins: 20 }, { from: 'work', mins: 10 }]);
  assert.equal(R.routineClock(late.find((i) => i.id === 'bfast').start), '6:35am');
  assert.equal(R.routineClock(late.find((i) => i.id === 'lunch').start), '10:20am');
  assert.equal(R.routineClock(late.find((i) => i.id === 'bed').start), '10:00pm', 'locked items do not move');
  const long = R.routineTimes([it('a', 'A', 60), it('b', 'B', 30, { lock: true, at: '06:30' }), it('c', 'C', 10)], '06:00', []);
  assert.equal(long[1].clash, 30); assert.equal(R.routineClock(long[2].start), '7:00am');
  const skipped = R.routineTimes([it('a', 'A', 60, { skipped: true }), it('b', 'B', 30)], '06:00', []);
  assert.equal(R.routineClock(skipped[1].start), '6:00am', 'a skipped item frees its time');
});

test('now, next and how far through the day', () => {
  const t = R.routineTimes(R.routineDayItems(tpl, {}, [], R.routineConds('lift', 'on'), 'lift'), tpl.start, []);
  const now = R.routineNow(t, R.routineMin('07:00'), { wake: 1, bfast: 1, pre: 1 });
  assert.equal(now.cur.id, 'gym'); assert.equal(now.next.id, 'shake'); assert.equal(now.first.id, 'gym');
  assert.deepEqual(now.behind.map((x) => x.id), []);
  assert.equal(now.done, 3); assert.equal(now.total, 9);
  const later = R.routineNow(t, R.routineMin('08:00'), { wake: 1 });
  assert.deepEqual(later.behind.map((x) => x.id), ['bfast', 'pre', 'gym', 'shake']);
});

test('meal sizes and reminders from rules', () => {
  const rules = [{ when: 'workout-moved', do: 'bigger', target: 'breakfast', pct: 30 }, { when: 'workout-moved', do: 'smaller', target: 'lunch', pct: 20 }, { when: 'rest-day', do: 'smaller', target: 'breakfast', pct: 10 }];
  assert.deepEqual(R.routineMealSizes(rules, R.routineConds('lift', 'moved')), { breakfast: 1.3, lunch: 0.8 });
  assert.deepEqual(R.routineMealSizes(rules, R.routineConds('lift', 'on')), {});
  assert.equal(R.routineRuleText(rules[0]), 'If the workout is moved later, make Breakfast 30% bigger');
  assert.equal(R.routineRuleText({ when: 'workout-off', do: 'note', text: 'Walk 30 min' }), "If I can't work out today, remind me: Walk 30 min");
  assert.equal(R.routineRuleText({ when: 'workout-on', do: 'show', target: 'Shake' }), 'If the workout is at its usual time, show Shake');
});

test('free time suggestions fit the block, favour due dates and fill it', () => {
  const goals = [
    { id: 'g1', kind: 'long', title: 'Learn Spanish', mins: 45 },
    { id: 'g2', kind: 'win', title: 'Book dentist', mins: 10, due: '2026-12-03' },
    { id: 'g3', kind: 'short', title: 'Finish resume', mins: 90 },
    { id: 'g4', kind: 'win', title: 'Return package', mins: 60 },
    { id: 'g5', kind: 'win', title: 'Done thing', done: '2026-12-01' },
  ];
  const todos = [{ id: 't1', text: 'Laundry', mins: 20 }, { id: 't2', text: 'Done', done: 'x' }];
  const s = R.routineSuggest(30, goals, todos, '2026-12-02', []);
  assert.equal(s.picks[0].id, 'g2'); assert.match(s.picks[0].why, /due tomorrow/);
  assert.ok(!s.picks.some((p) => p.id === 'g4'), 'a win that does not fit is left out');
  const resume = s.picks.find((p) => p.id === 'g3'); assert.equal(resume.use, 30); assert.match(resume.why, /30m of it fits/);
  assert.deepEqual(s.plan.map((p) => p.id), ['g2', 't1']); assert.equal(s.left, 0);
  const again = R.routineSuggest(30, goals, todos, '2026-12-02', ['g2']);
  assert.notEqual(again.picks[0].id, 'g2', 'something you already did today drops down');
  assert.deepEqual(R.routineSuggest(3, goals, todos, '2026-12-02', []).picks, [], 'too short for anything');
});

test('streaks count days in a row by name', () => {
  const logs = { '2026-12-01': { done: { a: { title: 'Supplements' } } }, '2026-11-30': { done: { b: { title: 'supplements' } } }, '2026-11-28': { done: { c: { title: 'Supplements' } } } };
  assert.equal(R.routineStreak('Supplements', logs, '2026-12-02'), 2, 'not done yet today: runs to yesterday');
  assert.equal(R.routineStreak('Supplements', { ...logs, '2026-12-02': { done: { d: { title: 'Supplements' } } } }, '2026-12-02'), 3);
  assert.equal(R.routineStreak('Stretch', logs, '2026-12-02'), 0);
});

test('the end-of-day review', () => {
  const t = R.routineTimes(R.routineDayItems(tpl, { skip: { lunch: true } }, [], R.routineConds('lift', 'on'), 'lift'), tpl.start, []);
  const r = R.routineReview(t, { wake: 1, bfast: 1, gym: 1 }, [{ id: 'x', text: 'a' }, { id: 'y', text: 'b', done: 'd' }]);
  assert.equal(r.did, 3); assert.equal(r.total, 8, 'the skipped lunch is not counted'); assert.equal(r.pct, 38); assert.equal(r.mins, 95);
  assert.deepEqual(r.missed, ['Pre-workout snack', 'Protein shake', 'Work', 'Free time', 'Wind down']); assert.equal(r.todosLeft, 1);
});


test('every-day items: supplements start as one, and sit in every routine', () => {
  const st = R.routineStateClean({ wakeRow: true, stepsRow: true, tpls: [
    { id: 'a', name: 'Weekday', start: '06:00', items: [it('w', 'Wake', 15), { id: 's', kind: 'supps', title: 'Supplements', mins: 5 }, it('b', 'Breakfast', 20)] },
    { id: 'b', name: 'Weekend', start: '08:00', items: [it('w2', 'Sleep in', 60), it('b2', 'Brunch', 45)] },
  ] });
  assert.equal(st.tpls[0].items[1].daily, true);
  // Weekend gets it at the time it has on Weekday (6:15), which is the start of that day.
  assert.deepEqual(names(st.tpls[1].items), ['s', 'w2', 'b2']);
  assert.equal(R.routineStarter().items.find((x) => x.kind === 'supps').daily, true);
});

test('every-day items: locked time places it, edits follow, turning it off takes it out', () => {
  const base = { wakeRow: true, stepsRow: true, week: {}, rules: [], tpls: [
    { id: 'a', name: 'A', start: '06:00', items: [it('w', 'Wake', 60), it('x', 'Vitamins', 5, { daily: true, lock: true, at: '09:00' }), it('b', 'Work', 120)] },
    { id: 'b', name: 'B', start: '07:00', items: [it('p', 'Coffee', 60), it('q', 'Read', 60), it('r', 'Walk', 60)] },
  ] };
  const s1 = R.routineDailySync(null, base, 'a');
  assert.deepEqual(names(s1.tpls[1].items), ['p', 'q', 'x', 'r'], 'goes in where 9:00 falls');
  const edited = { ...s1, tpls: s1.tpls.map((t) => (t.id === 'a' ? { ...t, items: t.items.map((y) => (y.id === 'x' ? { ...y, title: 'Vitamins + fish oil', mins: 10 } : y)) } : t)) };
  const s2 = R.routineDailySync(s1, edited, 'a');
  const xb = s2.tpls[1].items.find((y) => y.id === 'x');
  assert.equal(xb.title, 'Vitamins + fish oil'); assert.equal(xb.mins, 10);
  assert.deepEqual(names(s2.tpls[1].items), ['p', 'q', 'x', 'r'], 'an edit keeps its place');
  const off = { ...s2, tpls: s2.tpls.map((t) => (t.id === 'a' ? { ...t, items: t.items.map((y) => (y.id === 'x' ? { ...y, daily: undefined } : y)) } : t)) };
  const s3 = R.routineDailySync(s2, off, 'a');
  assert.deepEqual(names(s3.tpls[1].items), ['p', 'q', 'r']);
  assert.deepEqual(names(s3.tpls[0].items), ['w', 'x', 'b'], 'stays in the routine it was turned off in');
});


test('dividers: no time, not counted, Morning/Afternoon/Evening placed by time', () => {
  const d = R.routineItemClean({ kind: 'divider', title: 'Morning', mins: 30, lock: true, at: '07:00' });
  assert.deepEqual({ kind: d.kind, title: d.title, mins: d.mins, lock: d.lock }, { kind: 'divider', title: 'Morning', mins: 0, lock: undefined });
  assert.equal(R.routineItemClean({ kind: 'divider' }).title, 'Section');
  const items = [it('a', 'Wake', 60), it('b', 'Work', 240), it('c', 'Lunch', 60), it('d', 'Work 2', 240), it('e', 'Dinner', 60)];
  const parted = R.routineAddParts(items, '07:00');
  assert.deepEqual(parted.map((x) => (x.kind === 'divider' ? x.title : x.id)), ['Morning', 'a', 'b', 'Afternoon', 'c', 'd', 'Evening', 'e']);
  assert.equal(R.routineAddParts(parted, '07:00').length, parted.length, 'adding again changes nothing');
  const timed = R.routineTimes(parted, '07:00', []);
  assert.equal(timed.find((x) => x.id === 'c').start, 12 * 60, 'dividers take no time');
  const late = R.routineTimes([it('a', 'Wake', 60), { id: 'ev', kind: 'divider', title: 'Evening', mins: 0 }, it('z', 'Bed', 30, { lock: true, at: '22:00' })], '07:00', []);
  assert.equal(late[1].start, 22 * 60, 'a divider shows the time of what follows it');
  const nw = R.routineNow(timed, 6 * 60, { a: true });
  assert.equal(nw.total, 5); assert.equal(nw.done, 1); assert.equal(nw.first.id, 'b');
  const rv = R.routineReview(timed, { a: true }, []);
  assert.equal(rv.total, 5); assert.ok(!rv.missed.includes('Morning'));
});

test('your morning: snack 1 before the workout, breakfast after; moved later, breakfast first and snack 1 right after the workout', () => {
  const tpl = R.routineTplClean({ id: 't', start: '06:30', items: [
    { id: 'wake', kind: 'task', title: 'Wake up', mins: 10 },
    { id: 'snack', kind: 'meal', title: 'Snack 1', mins: 10, slot: 'snack_1', pair: { id: 'gym', side: 'before' } },
    { id: 'gym', kind: 'workout', title: 'Workout', mins: 60 },
    { id: 'bfast', kind: 'meal', title: 'Breakfast', mins: 20, slot: 'breakfast' },
    { id: 'work', kind: 'task', title: 'Work', mins: 120 },
    { id: 'lunch', kind: 'meal', title: 'Lunch', mins: 30, slot: 'lunch' },
  ] });
  assert.deepEqual(tpl.items[1].pair, { id: 'gym', side: 'before' });
  const rules = [
    { id: 'a', when: 'workout-moved', do: 'first', target: 'Breakfast' },
    { id: 'b', when: 'workout-moved', do: 'after', target: 'Snack 1', anchor: 'Workout' },
  ].map(R.routineRuleClean);
  const ids = (x) => x.map((it) => it.id);
  assert.deepEqual(ids(R.routineDayItems(tpl, {}, rules, R.routineConds('lift', 'on'), 'lift')), ['wake', 'snack', 'gym', 'bfast', 'work', 'lunch']);
  // you ticked Breakfast first: the workout goes after it, breakfast leads the meals, snack 1 follows the workout
  const moved = R.routineDayItems(tpl, { workout: 'moved', after: 'bfast' }, rules, R.routineConds('lift', 'moved'), 'lift');
  assert.deepEqual(ids(moved), ['wake', 'bfast', 'gym', 'snack', 'work', 'lunch']);
  assert.equal(R.routineRuleText(rules[1]), 'If the workout is moved later, put Snack 1 right after Workout');
  assert.equal(R.routineRuleText(rules[0]), 'If the workout is moved later, put Breakfast first, ahead of the others like it');
});

test('pairs follow their item anywhere, keep their order, and loops are left alone', () => {
  const it = (id, pair) => ({ id, kind: 'task', title: id, mins: 10, ...(pair ? { pair } : {}) });
  const x = R.routinePairs([it('a'), it('s1', { id: 'w', side: 'before' }), it('b'), it('w'), it('c'), it('p1', { id: 'w', side: 'after' }), it('p2', { id: 'w', side: 'after' }), it('q', { id: 'p1', side: 'after' })]);
  assert.deepEqual(x.map((y) => y.id), ['a', 'b', 's1', 'w', 'p1', 'q', 'p2', 'c']);
  const loop = R.routinePairs([it('a', { id: 'b', side: 'after' }), it('b', { id: 'a', side: 'after' }), it('c')]);
  assert.deepEqual(loop.map((y) => y.id), ['a', 'b', 'c']);
  // the item it's paired to isn't on today's list: it stays where it is
  assert.deepEqual(R.routinePairs([it('x', { id: 'gone', side: 'after' }), it('y')]).map((y) => y.id), ['x', 'y']);
});

test('new conditions: workout done, rough morning, woke after a time, weekdays', () => {
  const c = R.routineConds('lift', 'on', { done: true, rough: true, wake: 8 * 60 + 30, weekday: 3 });
  assert.ok(c.has('workout-done') && c.has('rough-morning'));
  const late = R.routineRuleClean({ when: 'woke-after', at: '8:00', do: 'note', text: 'Lift after lunch' });
  assert.equal(late.at, '08:00');
  assert.equal(R.routineRuleOn(late, c), true);
  assert.equal(R.routineRuleOn(late, R.routineConds('lift', 'on', { wake: 7 * 60 })), false);
  assert.equal(R.routineRuleOn(late, R.routineConds('lift', 'on')), false); // no check-in, no wake time
  const wed = R.routineRuleClean({ when: 'weekday', days: [5, 3, 3, 9], do: 'hide', target: 'Work' });
  assert.deepEqual(wed.days, [3, 5]);
  assert.equal(R.routineRuleOn(wed, c), true);
  assert.equal(R.routineRuleText(wed), "If it's Wed, Fri, hide Work");
  assert.equal(R.routineRuleText(late), 'If I woke up after 8:00am, remind me: Lift after lunch');
  assert.equal(R.routineRuleClean({ when: 'weekday', days: [], do: 'hide', target: 'x' }), null);
  assert.equal(R.routineRuleClean({ when: 'workout-on', do: 'after', target: 'Snack', anchor: 'snack' }), null); // next to itself
  assert.deepEqual([...R.routineConds('rest', 'on', { done: true })], ['rest-day']);
});

test('the late time only sticks to the workout', () => {
  assert.equal(R.routineItemClean({ kind: 'workout', title: 'Gym', mins: 60, lateAt: '9:30' }).lateAt, '09:30');
  assert.equal(R.routineItemClean({ kind: 'task', title: 'x', mins: 5, lateAt: '9:30' }).lateAt, undefined);
  assert.equal(R.routineItemClean({ id: 'z', kind: 'task', title: 'x', mins: 5, pair: { id: 'z', side: 'after' } }).pair, undefined);
});

test('guardrails: workout after the morning, meals too close (unless the workout sits between)', () => {
  const t = (id, kind, start, mins) => ({ id, kind, title: id, start, end: start + mins });
  const day = [t('Breakfast', 'meal', 420, 20), t('Snack 1', 'meal', 470, 10), t('Workout', 'workout', 750, 60), t('Lunch', 'meal', 820, 30), t('Shake', 'meal', 870, 5)];
  assert.deepEqual(R.routineGuards(day).map((g) => g.text), ['Your workout now starts at 12:30pm, after the morning.', 'Breakfast and Snack 1 are only 50m apart.', 'Lunch and Shake are only 50m apart.']);
  assert.equal(R.routineGuards(day, { workoutOk: true }).filter((g) => g.kind === 'workout').length, 0);
  const around = [t('Snack 1', 'meal', 400, 10), t('Workout', 'workout', 410, 60), t('Breakfast', 'meal', 470, 20)];
  assert.deepEqual(R.routineGuards(around), []);
});

test('item looks: own icon, else its type, else its kind', () => {
  const types = [R.routineTypeClean({ id: 'mob', name: 'Mobility', icon: 'stretch', color: 'green' })];
  assert.deepEqual(R.routineLook({ kind: 'task', type: 'mob' }, types), { icon: 'stretch', color: '48 209 88', type: 'Mobility' });
  assert.deepEqual(R.routineLook({ kind: 'task', type: 'mob', icon: 'walk' }, types).icon, 'walk');
  assert.deepEqual(R.routineLook({ kind: 'meal' }, types), { icon: 'meal', color: '20 184 166', type: null });
  assert.equal(R.routineLook({ kind: 'task', type: 'gone' }, types).icon, 'task'); // a deleted type falls back
  assert.equal(R.routineTypeClean({ name: '  ' }), null);
  assert.deepEqual(R.routineTypeClean({ id: 'x', name: 'Commute', icon: 'nope', color: 'yellow' }), { id: 'x', name: 'Commute', icon: 'task', color: 'gray' });
  assert.equal(R.routineItemClean({ kind: 'task', title: 'x', mins: 5, icon: 'rocket' }).icon, undefined);
  assert.deepEqual(R.routineLookClean({ rows: 'cards', kcal: false }), { rows: 'cards', times: true, kcal: false });
  assert.deepEqual(R.routineLookClean(null), { rows: 'comfy', times: true, kcal: true });
  const st = R.routineStateClean({ types: [{ name: 'Commute' }, { name: '' }], look: { rows: 'compact' } });
  assert.equal(st.types.length, 1); assert.equal(st.look.rows, 'compact');
});

test('steps: a checklist inside an item', () => {
  const x = R.routineItemClean({ kind: 'task', title: 'Morning', mins: 10, steps: [{ id: 'a', text: 'Water' }, { id: 'b', text: ' ' }, { id: 'c', text: 'Sunlight' }] });
  assert.deepEqual(x.steps, [{ id: 'a', text: 'Water' }, { id: 'c', text: 'Sunlight' }]);
  assert.deepEqual(R.routineStepsDone(x, ['a']), { n: 1, total: 2, all: false });
  assert.deepEqual(R.routineStepsDone(x, ['a', 'c', 'old']), { n: 2, total: 2, all: true });
  assert.deepEqual(R.routineStepsDone({ title: 'none' }, ['a']), { n: 0, total: 0, all: false });
});

test('items on chosen weekdays only', () => {
  const x = R.routineItemClean({ kind: 'task', title: 'Laundry', mins: 30, days: [5, 1, 1, 9] });
  assert.deepEqual(x.days, [1, 5]);
  assert.equal(R.routineItemClean({ kind: 'task', title: 'x', mins: 5, days: [1, 2, 3, 4, 5, 6, 7] }).days, undefined); // every day: nothing to store
  const t2 = { id: 't2', start: '07:00', items: [{ id: 'a', kind: 'task', title: 'A', mins: 10 }, { id: 'l', kind: 'task', title: 'Laundry', mins: 30, days: [1, 5] }] };
  const ids = (wd) => R.routineDayItems(t2, {}, [], R.routineConds('rest', 'on', { weekday: wd }), 'rest').map((y) => y.id);
  assert.deepEqual(ids(1), ['a', 'l']);
  assert.deepEqual(ids(2), ['a']);
  assert.deepEqual(R.routineDayItems(t2, {}, [], R.routineConds('rest', 'on'), 'rest').map((y) => y.id), ['a', 'l']); // no date known: show it
});

test('fixed blocks: the day flows around them', () => {
  const x = (id, mins, more = {}) => ({ id, kind: 'task', title: id, mins, ...more });
  const work = x('work', 480, { lock: true, at: '09:00', block: true });
  // 7:00 start: gym 60 → 8:00, breakfast 30 → 8:30, reading 45 would run to 9:15 → goes after work
  const list = [x('gym', 60), x('bfast', 30), x('read', 45), work, x('dinner', 40)];
  const flowed = R.routineFlow(list, '07:00', []);
  assert.deepEqual(flowed.map((y) => y.id), ['gym', 'bfast', 'work', 'read', 'dinner']);
  const tm = R.routineTimes(flowed, '07:00', []);
  assert.deepEqual(tm.map((y) => [y.id, R.routineClock(y.start)]), [['gym', '7:00am'], ['bfast', '8:00am'], ['work', '9:00am'], ['read', '5:00pm'], ['dinner', '5:45pm']]);
  assert.equal(tm.find((y) => y.id === 'work').gap, 30); // 8:30–9:00 left open
  assert.ok(!tm.some((y) => y.clash));
  // the block was dragged to the top: it still holds 9:00
  assert.deepEqual(R.routineFlow([work, x('gym', 60), x('bfast', 30)], '07:00', []).map((y) => y.id), ['gym', 'bfast', 'work']);
  // running late pushes breakfast into it, so breakfast goes after
  assert.deepEqual(R.routineFlow(list, '07:00', [{ from: 'bfast', mins: 45 }]).map((y) => y.id), ['gym', 'work', 'bfast', 'read', 'dinner']);
  // a plain locked item (no block) keeps the old behaviour
  const plain = [x('gym', 60), x('bfast', 30), x('read', 45), { ...work, block: undefined }];
  assert.deepEqual(R.routineFlow(plain, '07:00', []).map((y) => y.id), ['gym', 'bfast', 'read', 'work']);
  assert.equal(R.routineItemClean({ kind: 'task', title: 'w', mins: 60, block: true }).block, undefined); // needs a set time
});

test('notify me: on once for the workout and set times, then left alone', () => {
  const raw = { tpls: [{ id: 't', name: 'W', start: '07:00', items: [it('g', 'Gym', 60, { kind: 'workout' }), it('w', 'Work', 60, { lock: true, at: '09:00' }), it('r', 'Read', 10)] }] };
  const s1 = R.routineStateClean(raw), by = (s) => s.tpls[0].items.filter((x) => x.notify).map((x) => x.id);
  assert.deepEqual(by(s1), ['g', 'w']); assert.ok(s1.notifyNews);
  delete s1.tpls[0].items.find((x) => x.id === 'g').notify; const { notifyNews, ...seen } = s1;
  const s2 = R.routineStateClean(seen); assert.deepEqual(by(s2), ['w']); assert.ok(!s2.notifyNews);
  assert.ok(!R.routineStateClean(null).notifyNews);
});

test('notes: clean, which show on a day, daily turn, timed, prune', () => {
  const N = R.routineNotesClean([
    { id: 'k1', kind: 'keep', text: ' Nobody regrets the workout ' },
    { id: 'k2', kind: 'keep', text: 'Sleep is training', at: '7:05' },
    { id: 'k3', kind: 'keep', text: 'Eat the protein' },
    { id: 'd', kind: 'today', text: 'Call pharmacy', from: '2026-12-03', at: '09:00' },
    { id: 'u', kind: 'until', text: 'Deload week', from: '2026-12-01', until: '2026-12-05' },
    { id: 't', kind: 'tick', text: 'Buy creatine', from: '2026-12-02' },
    { id: 'x', kind: 'odd', text: '' },
  ]);
  assert.equal(N.length, 6);
  assert.equal(N[0].text, 'Nobody regrets the workout');
  assert.equal(N[1].at, '07:05');
  const on = (d) => R.routineNotesFor(N, d).temp.map((n) => n.id);
  assert.deepEqual(on('2026-12-03'), ['d', 'u', 't']);
  assert.deepEqual(on('2026-12-04'), ['u', 't']);
  assert.deepEqual(on('2026-12-06'), ['t']);
  assert.deepEqual(on('2026-12-01'), ['u']);
  // One permanent note a day, a different one each day; turn steps through them.
  const picks = ['2026-12-03', '2026-12-04', '2026-12-05'].map((d) => R.routineNotesFor(N, d).pick.id);
  assert.equal(new Set(picks).size, 3);
  assert.equal(R.routineNotesFor(N, '2026-12-03', 1).pick.id, picks[1]);
  assert.equal(R.routineNotesFor(N, '2026-12-03').keepN, 3);
  // Ticked off: gone from that day on.
  const T = N.map((n) => (n.id === 't' ? { ...n, done: '2026-12-04' } : n));
  assert.deepEqual(R.routineNotesFor(T, '2026-12-04').temp.map((n) => n.id), ['u']);
  // Timed: at its own time, permanent ones every day, temporary ones only while they show.
  const r3 = R.routineNoteReminders(N, '2026-12-03');
  assert.deepEqual(r3.map((r) => [r.k, r.min, r.start]), [['note:2026-12-03:k2:07:05', 425, 455], ['note:2026-12-03:d:09:00', 540, 570]]);
  assert.equal(R.routineNoteReminders(N, '2026-12-04').length, 1);
  // Ended over 30 days ago: dropped. Permanent notes stay.
  assert.deepEqual(R.routineNotesPrune(N, '2027-01-02').map((n) => n.id), ['k1', 'k2', 'k3', 'd', 'u', 't']);
  assert.deepEqual(R.routineNotesPrune(N, '2027-01-03').map((n) => n.id), ['k1', 'k2', 'k3', 'u', 't']);
});


test('wake up is its own row: an old wake-up item becomes Water and Daylight, once', () => {
  const old = { stepsRow: true, tpls: [{ id: 'a', name: 'A', start: '06:30', items: [it('start1', 'Wake up, water, daylight', 15), it('wk', 'Wake up', 5), it('b', 'Breakfast', 20)] }] };
  const st = R.routineStateClean(old);
  assert.equal(st.wakeRow, true);
  assert.deepEqual(st.tpls[0].items.map((x) => [x.id, x.title, x.mins, x.icon]), [['start1w', 'Water', 2, 'water'], ['start1d', 'Daylight', 10, 'sun'], ['b', 'Breakfast', 20, undefined]]);
  // Already converted: a task you add later with "wake" in it stays.
  const again = R.routineStateClean({ ...st, tpls: [{ ...st.tpls[0], items: [...st.tpls[0].items, it('z', 'Wake Sam up', 5)] }] });
  assert.ok(again.tpls[0].items.some((x) => x.id === 'z'));
  assert.deepEqual(R.routineStarter().items.slice(0, 2).map((x) => x.title), ['Water', 'Daylight']);
});


// ---- building a routine ----
const bt = (items, start = '06:30') => R.routineTimes(items, start, []);
test('builder: meals outside their usual window are flagged with a time to fix them to', () => {
  const items = [it('b', 'Breakfast', 20, { kind: 'meal', slot: 'breakfast' }), it('l', 'Lunch', 30, { kind: 'meal', slot: 'lunch' }), it('s', 'Snack', 10, { kind: 'meal', slot: 'snack_1' })];
  const odd = R.routineMealOdd(bt(items));
  assert.deepEqual(odd.map((o) => [o.id, o.early, o.fix]), [['l', true, '12:30']]);
  assert.deepEqual(R.routineMealOdd(bt([it('d', 'Dinner', 40, { kind: 'meal', slot: 'dinner', lock: true, at: '23:00' })])).map((o) => o.early), [false]);
  assert.deepEqual(R.routineMealOdd(bt([it('l', 'Lunch', 30, { kind: 'meal', slot: 'lunch', lock: true, at: '12:00' })])), []);
});
test('builder: the starter routine has every main meal at a normal time', () => {
  const st = R.routineStarter();
  assert.deepEqual(R.routineMealOdd(bt(st.items, st.start)), []);
});
test('builder: open time shows before fixed-time items', () => {
  const items = [it('a', 'A', 60), it('w', 'Wind down', 30, { lock: true, at: '22:00' })];
  assert.deepEqual(R.routineGaps(bt(items)), [{ before: 1, id: 'w', from: 450, to: 1320, mins: 870 }]);
  assert.deepEqual(R.routineGaps(bt([it('a', 'A', 60), it('b', 'B', 10, { lock: true, at: '07:33' })])), []);
});
test('builder: new items go before the fixed items that end the day, or by their own time', () => {
  const items = [it('a', 'A', 60), it('d', 'Dinner', 40, { lock: true, at: '18:30' }), it('w', 'Wind down', 30, { lock: true, at: '22:00' })];
  assert.equal(R.routineAddAt(items), 1);
  assert.equal(R.routineAddAt([it('a', 'A', 60)]), 1);
  assert.equal(R.routineAddAt([it('w', 'W', 30, { lock: true, at: '22:00' })]), 1);
  const placed = R.routinePlaceNew(items, '06:30', it('l', 'Lunch', 30, { lock: true, at: '12:30' }));
  assert.deepEqual(placed.map((x) => x.id), ['a', 'l', 'd', 'w']);
  assert.deepEqual(R.routinePlaceNew(items, '06:30', it('n', 'New', 30)).map((x) => x.id), ['a', 'n', 'd', 'w']);
});
test('builder: fixing an odd meal moves it to where its time falls', () => {
  const items = [it('l', 'Lunch', 30, { kind: 'meal', slot: 'lunch' }), it('f', 'Focused work', 120), it('w', 'Wind down', 30, { lock: true, at: '22:00' })];
  const moved = R.routineMoveTo(items, '06:30', 'l', '12:30');
  assert.deepEqual(moved.map((x) => x.id), ['f', 'l', 'w']);
  assert.deepEqual([moved[1].lock, moved[1].at], [true, '12:30']);
  assert.equal(R.routineMoveTo(items, '06:30', 'nope', '12:30'), items);
});
test('builder: quick-add offers your other routines first, then common items, nothing already here', () => {
  const tpls = [
    { id: 'a', items: [it('w', 'Water', 2), it('x', 'Stretch', 15), it('s', 'Supplements', 5, { kind: 'supps', daily: true }), it('dv', '', 0, { kind: 'divider' })] },
    { id: 'b', items: [it('w2', 'Water', 2), it('s', 'Supplements', 5, { kind: 'supps', daily: true })] },
  ];
  const q = R.routineQuickAdd(tpls, 'b');
  assert.equal(q[0].title, 'Stretch'); assert.equal(q[0].id, undefined);
  assert.ok(!q.some((x) => ['water', 'supplements'].includes(x.title.toLowerCase())));
  assert.ok(q.some((x) => x.title === 'Lunch' && x.at === '12:30'));
  assert.ok(q.length <= 8);
});
test('builder: bedtime and the day strip', () => {
  assert.equal(R.routineBedtime('06:30', 7), 1410);
  assert.equal(R.routineBedtime('09:00', 7), 1560);
  assert.equal(R.routineBedtime('06:30', 0), 1410);
  const tm = bt([it('a', 'A', 60), it('b', 'B', 30, { lock: true, at: '08:00' }), it('w', 'W', 60, { lock: true, at: '23:00' })]);
  const sh = R.routineShape(tm, '06:30', 1410);
  assert.equal(sh.busy, 60 + 30 + 30);
  assert.equal(sh.open, 1410 - 390 - 120);
  assert.equal(sh.over, 30);
  assert.equal(sh.segs.length, 3);
  assert.ok(Math.abs(sh.segs[0].left) < 1e-9);
});

test('to-dos reorder among the open ones; done ones stay where they are', () => {
  const L = [{ id: 'a', text: 'A' }, { id: 'x', text: 'X', done: '2026-12-01' }, { id: 'b', text: 'B' }, { id: 'c', text: 'C' }];
  const ids = (l) => l.map((t) => t.id).join('');
  assert.equal(ids(R.routineTodoMove(L, 'b', -1)), 'bxac');
  assert.equal(ids(R.routineTodoMove(L, 'a', 1)), 'bxac');
  assert.equal(ids(R.routineTodoMove(L, 'c', 'top')), 'cxab');
  assert.equal(ids(R.routineTodoMove(L, 'a', -1)), 'axbc'); // already first
  assert.equal(ids(R.routineTodoMove(L, 'c', 1)), 'axbc');
  assert.equal(ids(R.routineTodoMove(L, 'x', -1)), 'axbc'); // a done one does not move
  assert.equal(ids(L), 'axbc'); // the original is untouched
});

test('free-time suggestions: starred first, Today next, Someday last, energy matched to the check-in', () => {
  const todos = [{ id: 'c', text: 'Sort photos', mins: 15, when: 'someday' }, { id: 's', text: 'Email', mins: 15 }, { id: 't', text: 'Call', mins: 15, when: 'today' }, { id: 'm', text: 'Taxes', mins: 15, star: true }];
  const s = R.routineSuggest(15, [], todos, '2026-12-07', []);
  assert.deepEqual(s.picks.map((p) => p.id), ['m', 't', 's', 'c']);
  assert.ok(s.picks[0].why.includes('starred'));
  assert.ok(s.picks[1].why.includes('for today'));
  const tired = [{ id: 'h', text: 'Deep clean', mins: 15, energy: 'high' }, { id: 'l', text: 'Pay bill', mins: 15, energy: 'low' }];
  const low = R.routineSuggest(15, [], tired, '2026-12-07', [], 2);
  assert.deepEqual(low.picks.map((p) => p.id), ['l', 'h']);
  assert.ok(low.picks[1].why.includes('hard on a low-energy day'));
  const fresh = R.routineSuggest(15, [], [tired[1], tired[0]], '2026-12-07', [], 5);
  assert.equal(fresh.picks[0].id, 'h');
  const due = R.routineSuggest(15, [], [{ id: 'a', text: 'A', mins: 15 }, { id: 'b', text: 'B', mins: 15, due: '2026-12-08' }], '2026-12-07', []);
  assert.equal(due.picks[0].id, 'b');
});

test('to-dos: clean keeps star, area, where, when, energy, due, repeat, amount; old must-dos become stars', () => {
  const [t] = R.routineTodosClean([{ id: 'r', text: ' Rent ', group: 'must', area: 'money', where: 'computer', when: 'today', energy: 'low', due: '2026-12-01', repeat: { n: 1, unit: 'month' }, amount: '1450.505', added: '2026-11-20', goal: 'g1' }]);
  assert.deepEqual(t, { id: 'r', text: 'Rent', star: true, area: 'money', where: 'computer', when: 'today', goal: 'g1', energy: 'low', due: '2026-12-01', repeat: { n: 1, unit: 'month' }, amount: 1450.51, added: '2026-11-20' });
  const [u] = R.routineTodosClean([{ text: 'x', group: 'could', area: 'Bad Area!', where: 'moon', when: 'never', energy: 'mid', due: '12/1', repeat: { n: 0, unit: 'month' }, amount: -5 }]);
  assert.deepEqual(Object.keys(u).sort(), ['id', 'text']);
});

test('to-dos: size comes from length, when from the due date or your pick', () => {
  assert.equal(R.routineTodoSize({}), ''); assert.equal(R.routineTodoSize({ mins: 5 }), 'quick'); assert.equal(R.routineTodoSize({ mins: 60 }), 'medium'); assert.equal(R.routineTodoSize({ mins: 90 }), 'project');
  assert.equal(R.routineTodoWhen({}, '2026-12-07'), 'week');
  assert.equal(R.routineTodoWhen({ when: 'someday' }, '2026-12-07'), 'someday');
  assert.equal(R.routineTodoWhen({ when: 'someday', due: '2026-12-07' }, '2026-12-07'), 'today');
  assert.equal(R.routineTodoWhen({ due: '2026-12-01' }, '2026-12-07'), 'today'); // overdue
  assert.equal(R.routineTodoWhen({ due: '2026-12-13' }, '2026-12-07'), 'week');
  assert.equal(R.routineTodoWhen({ due: '2026-12-14' }, '2026-12-07'), 'someday');
});

test('to-dos: sections for each view, in your area order; focus puts stars and due dates first', () => {
  const areas = R.ROUTINE_AREAS_DEFAULT;
  const L = [{ id: 'a', text: 'A', area: 'home', where: 'phone', mins: 5 }, { id: 'b', text: 'B', area: 'money', mins: 90 }, { id: 'c', text: 'C', area: 'gone' }, { id: 'd', text: 'D', done: '2026-12-01', area: 'money' }];
  const sec = (by) => R.routineTodoSections(L, by, areas, '2026-12-07').map((x) => `${x.k}:${x.items.map((t) => t.id).join('')}`);
  assert.deepEqual(sec('area'), ['money:b', 'home:a', ':c']); // an area that was deleted counts as none
  assert.deepEqual(sec('where'), ['phone:a', ':bc']);
  assert.deepEqual(sec('size'), ['quick:a', 'project:b', ':c']);
  assert.deepEqual(sec('when'), ['week:abc']);
  const F = [{ id: 'p', text: 'P' }, { id: 's', text: 'S', when: 'someday' }, { id: 't', text: 'T', when: 'today' }, { id: 'd', text: 'D', due: '2026-12-09' }, { id: 'x', text: 'X', star: true }];
  assert.deepEqual(R.routineTodoFocus(F, '2026-12-07').map((t) => t.id), ['x', 'd', 't', 'p', 's']);
});

test('areas: defaults, cleaning and adding a new one with a free colour', () => {
  assert.equal(R.routineAreasClean(null).length, 7);
  assert.deepEqual(R.routineAreasClean([{ id: 'x', name: ' Side gig ', color: 'puce' }, { id: 'x', name: 'Dup' }, { id: 'Bad!', name: 'n' }, { id: 'y', name: '' }]), [{ id: 'x', name: 'Side gig', color: 'gray' }]);
  assert.deepEqual(R.routineAreasClean([]), []);
  const n = R.routineAreaNew(R.ROUTINE_AREAS_DEFAULT, 'Side Gig!');
  assert.equal(n.id, 'side-gig'); assert.equal(n.name, 'Side Gig!'); assert.equal(n.color, 'red');
  assert.equal(R.routineAreaNew([{ id: 'money', color: 'gray' }], 'Money').id, 'money-2');
  assert.equal(R.routineAreaNew([], '  '), null);
});

test('repeating to-dos: ticking one off queues the next, months clamp to the last day', () => {
  assert.equal(R.routineDateAdd('2026-01-31', 1, 'month'), '2026-02-28');
  assert.equal(R.routineDateAdd('2026-12-15', 1, 'month'), '2027-01-15');
  assert.equal(R.routineDateAdd('2026-12-07', 2, 'week'), '2026-12-21');
  assert.equal(R.routineDateAdd('2028-02-29', 1, 'year'), '2029-02-28');
  const list = [{ id: 'r', text: 'Rent', group: 'must', due: '2026-12-01', repeat: { n: 1, unit: 'month' }, amount: 1450 }];
  const after = R.routineTodoTick(list, 'r', '2026-12-02');
  assert.equal(after.length, 2); assert.equal(after[0].done, '2026-12-02');
  assert.equal(after[1].due, '2027-01-01'); assert.equal(after[1].done, undefined); assert.equal(after[1].amount, 1450); assert.notEqual(after[1].id, 'r');
  // months behind: the next one lands after today, not in the past
  const late = R.routineTodoTick([{ id: 'w', text: 'Water plants', due: '2026-10-01', repeat: { n: 1, unit: 'week' } }], 'w', '2026-12-07');
  assert.ok(late[1].due > '2026-12-07');
  // a plain one just ticks, and ticking again un-ticks
  const plain = R.routineTodoTick([{ id: 'p', text: 'Call' }], 'p', '2026-12-07');
  assert.equal(plain.length, 1); assert.equal(R.routineTodoTick(plain, 'p', '2026-12-07')[0].done, undefined);
});

test('to-dos: due labels, energy fit, and moves stay inside a section', () => {
  assert.deepEqual(R.routineTodoDue({ due: '2026-12-05' }, '2026-12-07'), { days: -2, text: '2d overdue', tone: 'over' });
  assert.equal(R.routineTodoDue({ due: '2026-12-08' }, '2026-12-07').text, 'due tomorrow');
  assert.equal(R.routineTodoDue({ due: '2026-12-25' }, '2026-12-07').text, 'due 12/25');
  assert.equal(R.routineEnergyFit({ energy: 'low' }, 2), 'fits'); assert.equal(R.routineEnergyFit({ energy: 'high' }, 1), 'heavy');
  assert.equal(R.routineEnergyFit({ energy: 'high' }, 5), 'fits'); assert.equal(R.routineEnergyFit({ energy: 'low' }, 3), null); assert.equal(R.routineEnergyFit({}, 1), null);
  const L = [{ id: 'a', text: 'A', area: 'home' }, { id: 'b', text: 'B', area: 'money' }, { id: 'c', text: 'C', area: 'home' }];
  const key = (t) => t.area || '';
  assert.deepEqual(R.routineTodoMove(L, 'c', -1, key).map((t) => t.id), ['c', 'b', 'a']);
  assert.deepEqual(R.routineTodoMove(L, 'b', 1, key).map((t) => t.id), ['a', 'b', 'c']); // alone in its section
});

test('weekly review: what got done, what is stale, what is coming due', () => {
  const todos = [
    { id: 'd', text: 'Done thing', done: '2026-12-03' }, { id: 'old', text: 'Old done', done: '2026-11-20' },
    { id: 's', text: 'Stale', added: '2026-11-25' }, { id: 'n', text: 'New', added: '2026-12-05' },
    { id: 'r', text: 'Rent', due: '2026-12-10', amount: 1450 }, { id: 'p', text: 'Phone', due: '2026-12-12', amount: 60.5 }, { id: 'f', text: 'Far', due: '2027-01-30', amount: 99 },
  ];
  const w = R.routineWeekSummary({ todos, checkins: { '2026-12-06': { sleep: 7, energy: 4 }, '2026-12-04': { sleep: 6, energy: 2 }, '2026-11-01': { sleep: 3 } }, workoutDates: ['2026-12-01', '2026-12-03', '2026-12-03', '2026-11-28'], todayStr: '2026-12-07' });
  assert.deepEqual(w.done.map((t) => t.id), ['d']);
  assert.deepEqual(w.stale.map((t) => t.id), ['s']);
  assert.equal(w.workouts, 2); assert.equal(w.sleep, 6.5); assert.equal(w.energy, 3);
  assert.deepEqual(w.upcoming.map((t) => t.id), ['r', 'p']); assert.equal(w.billTotal, 1510.5);
  assert.equal(R.routineReviewWeek('2026-12-07'), '2026-12-06');
  const areas = [{ id: 'money', name: 'Money', color: 'green' }, { id: 'career', name: 'Career', color: 'blue' }, { id: 'home', name: 'Home', color: 'teal' }, { id: 'people', name: 'People', color: 'pink' }];
  const a = R.routineWeekSummary({ todos: [{ id: 'm', text: 'Pay', area: 'money', done: '2026-12-05' }, { id: 'c', text: 'Resume', area: 'career' }],
    goals: [{ id: 'g', title: 'Run', area: 'home', habit: { perWeek: 3, log: ['2026-12-02'] } }, { id: 'p', title: 'Call mom', area: 'people', steps: [{ id: 's', text: 'x', done: '2026-11-01' }] }],
    areas, checkins: {}, workoutDates: [], todayStr: '2026-12-07' });
  assert.deepEqual(a.byArea.map((x) => `${x.id}:${x.done}/${x.open}/${x.goals}`), ['money:1/0/0', 'career:0/1/0', 'home:1/0/1', 'people:0/0/1']);
  assert.deepEqual(a.quiet.map((x) => x.id), ['career', 'people']); assert.equal(R.routineReviewWeek('2026-12-13'), '2026-12-13'); assert.equal(R.routineReviewWeek('2026-12-12'), '2026-12-06');
});

test('goals: each kind of tracking shows its own progress', () => {
  const T = '2026-12-07';
  const money = R.routineGoalProgress({ track: 'money', money: { target: 5000, saved: 1200 }, due: '2027-02-28' }, T);
  assert.equal(money.text, '$1,200 of $5,000 · $3,800 to go'); assert.equal(money.pct, 0.24); assert.match(money.pace, /^\$\d+ a week to make 02\/28$/);
  assert.equal(R.routineGoalProgress({ track: 'money', money: { target: 0, saved: 0 } }, T).pct, null);
  const wt = R.routineGoalProgress({ track: 'number', number: { start: 227, target: 200, current: 220, unit: 'lb', useWeight: true }, due: '2027-06-06' }, T, 213.5);
  assert.equal(wt.text, '213.5 lb now · target 200 lb (started 227)'); assert.equal(Math.round(wt.pct * 100), 50); assert.match(wt.pace, /^−0\.5 lb a week/);
  assert.equal(R.routineGoalProgress({ track: 'number', number: { start: 0, target: 12, current: 3, unit: 'books' } }, T).text, '3 books now · target 12 books (started 0)');
  const h = R.routineGoalProgress({ track: 'habit', habit: { perWeek: 2, log: ['2026-11-23', '2026-11-25', '2026-11-30', '2026-12-02', '2026-12-07'] } }, T);
  assert.equal(h.text, '1 of 2 this week · 2 weeks in a row'); assert.equal(h.doneToday, true);
  const st = R.routineGoalProgress({ track: 'steps', steps: [{ id: 'a', text: 'Update resume', done: T }, { id: 'b', text: 'Apply to 5' }] }, T);
  assert.equal(st.text, '1 of 2 milestones'); assert.equal(st.pct, 0.5);
  assert.equal(R.routineGoalProgress({ title: 'Be kinder' }, T), null);
});

test('goals: cleaning keeps area, tracking details and next step; junk drops', () => {
  const [g] = R.routineGoalsClean([{ id: 'g', title: ' Fund ', kind: 'long', area: 'money', track: 'money', money: { target: '5000', saved: 'x' }, next: ' Open a savings account ', why: 'Peace of mind' }]);
  assert.deepEqual(g, { id: 'g', kind: 'long', title: 'Fund', mins: 0, area: 'money', why: 'Peace of mind', next: 'Open a savings account', track: 'money', money: { target: 5000, saved: 0 } });
  const [h] = R.routineGoalsClean([{ title: 'Run', track: 'habit', habit: { perWeek: 40, log: ['2026-12-01', 'nope', '2026-12-01'] } }]);
  assert.deepEqual(h.habit, { perWeek: 3, log: ['2026-12-01'] });
  const [s] = R.routineGoalsClean([{ title: 'Job', track: 'steps', steps: [{ text: 'A' }, { text: '' }] }]);
  assert.equal(s.steps.length, 1); assert.ok(s.steps[0].id);
  const [p] = R.routineGoalsClean([{ title: 'Plain', track: 'weird', money: { target: 5 } }]);
  assert.equal(p.track, undefined); assert.equal(p.money, undefined);
});

test('goals: the next step becomes a linked to-do; ticking it moves the goal on', () => {
  const g = { id: 'g', title: 'New job', area: 'career', next: 'Update resume' };
  const t = R.routineGoalTodo(g, '2026-12-07');
  assert.deepEqual({ text: t.text, area: t.area, goal: t.goal, when: t.when }, { text: 'Update resume', area: 'career', goal: 'g', when: 'week' });
  const after = R.routineGoalTodoDone([{ ...g, nextTodo: t.id }, { id: 'o', title: 'Other' }], t, '2026-12-08');
  assert.equal(after[0].next, undefined); assert.equal(after[0].nextDone, '2026-12-08'); assert.equal(after[0].nextTodo, undefined);
  assert.deepEqual(after[1], { id: 'o', title: 'Other' });
  const m = { id: 'm', title: 'Ship it', area: 'career', track: 'steps', steps: [{ id: 's1', text: 'Draft', done: '2026-12-01' }, { id: 's2', text: 'Review' }] };
  assert.deepEqual(R.routineGoalNext(m), { text: 'Review', step: 's2' });
  const mt = R.routineGoalTodo(m, '2026-12-07');
  assert.equal(mt.step, 's2');
  const m2 = R.routineGoalTodoDone([m], mt, '2026-12-09')[0];
  assert.equal(m2.steps[1].done, '2026-12-09'); assert.equal(R.routineGoalNext(m2), null);
  assert.equal(R.routineGoalTodo({ id: 'x', title: 'X' }, '2026-12-07'), null);
  assert.deepEqual(R.routineGoalTodoDone([g], { id: 'z', text: 'z' }, '2026-12-08'), [g]); // not linked
});

test('time goals: free-time picks count once per block, by-hand adds, week total, pace and streak', () => {
  const T = '2026-12-09'; // a Wednesday; the week began Sunday 12/06
  const [g0] = R.routineGoalsClean([{ id: 't', title: 'Side project', track: 'time', time: { perWeek: 5, log: [{ date: '2026-12-01', mins: 300 }, { date: 'bad', mins: 5 }, { date: '2026-12-07', mins: -3 }] } }]);
  assert.deepEqual(g0.time, { perWeek: 5, log: [{ date: '2026-12-01', mins: 300 }] });
  let gs = R.routineGoalTimeLog([g0, { id: 'o', title: 'Other' }], 't', T, 45, 'b1');
  gs = R.routineGoalTimeLog(gs, 't', T, 30, 'b1'); // same block again replaces
  gs = R.routineGoalTimeLog(gs, 't', T, 60); // by hand
  assert.deepEqual(gs[0].time.log.slice(1), [{ date: T, mins: 30, block: 'b1' }, { date: T, mins: 60 }]);
  assert.deepEqual(gs[1], { id: 'o', title: 'Other' });
  const p = R.routineGoalProgress(gs[0], T);
  assert.equal(p.text, '1h 30m of 5h this week · 1 week in a row'); assert.equal(p.pct, 0.3); assert.equal(p.pace, '55m a day for the 4 days left gets you there');
  gs = R.routineGoalTimeLog(gs, 't', T, 0, 'b1'); // un-picked
  assert.equal(R.routineGoalProgress(gs[0], T).mins, 60);
  const full = R.routineGoalTimeLog(gs, 't', T, 240);
  assert.equal(R.routineGoalProgress(full[0], T).text, '5h of 5h this week · 2 weeks in a row'); assert.equal(R.routineGoalProgress(full[0], T).pace, null);
  assert.equal(R.routineGoalsClean([{ title: 'x', track: 'time', time: { perWeek: 900 } }])[0].time.perWeek, 5);
});

test('saved reviews: one per week, newest first, and last week\'s change', () => {
  const a = { week: '2026-11-29', stats: { done: 4, workouts: 3, sleep: 7.1 }, doneList: ['A'], change: ' Phone out of the bedroom ', areas: [{ name: 'Money', color: 'green', done: 2 }, { name: '' }] };
  let rs = R.routineReviewSave([], a);
  rs = R.routineReviewSave(rs, { week: '2026-12-06', stats: { done: 2 }, well: 'Lifted 4x', kept: 'partly', cal: { action: 'accepted', delta: -150 } });
  rs = R.routineReviewSave(rs, { week: '2026-12-06', stats: { done: 3 }, kept: 'maybe' }); // same week replaces
  assert.deepEqual(rs.map((r) => `${r.week}:${r.stats.done}`), ['2026-12-06:3', '2026-11-29:4']);
  assert.equal(rs[0].kept, undefined); assert.equal(rs[1].change, 'Phone out of the bedroom'); assert.equal(rs[1].areas.length, 1); assert.equal(rs[1].stats.energy, null);
  assert.equal(R.routineReviewLast(rs, '2026-12-06').week, '2026-11-29');
  assert.equal(R.routineReviewLast(rs, '2026-11-29'), null);
  assert.deepEqual(R.routineReviewsClean([{ week: 'x' }, null]), []);
});

test('weekly trends: 7-day windows ending today, oldest first', () => {
  const t = R.routineWeekTrends({ todayStr: '2026-12-07', weeks: 3,
    todos: [{ id: 'a', text: 'A', done: '2026-12-07' }, { id: 'b', text: 'B', done: '2026-11-30' }, { id: 'c', text: 'C', done: '2026-11-24' }, { id: 'd', text: 'D' }],
    checkins: { '2026-12-05': { sleep: 7, energy: 4 }, '2026-12-02': { sleep: 6 } }, workoutDates: ['2026-12-01', '2026-12-01', '2026-11-25'],
    weights: [{ date: '2026-12-03', weight: 225 }, { date: '2026-12-06', weight: 224 }] });
  assert.deepEqual(t.map((w) => `${w.from}>${w.to}`), ['2026-11-17>2026-11-23', '2026-11-24>2026-11-30', '2026-12-01>2026-12-07']);
  assert.deepEqual(t.map((w) => w.done), [0, 2, 1]); assert.deepEqual(t.map((w) => w.workouts), [0, 1, 1]);
  assert.equal(t[2].sleep, 6.5); assert.equal(t[2].energy, 4); assert.equal(t[2].weight, 224.5); assert.equal(t[0].weight, null);
});

test('routines page: parts, day words, item extras, rule groups and the off switch', () => {
  const timed = R.routineTimes(tpl.items, tpl.start, []);
  const auto = R.routineEditParts(tpl.items, timed);
  assert.deepEqual(auto.map((q) => [q.key, q.count]), [['auto:Morning', 8], ['auto:Evening', 1]]);
  assert.equal(auto[0].from, 360); assert.equal(auto[1].from, 1320); assert.ok(auto.every((q) => q.auto && q.divider == null));
  const div = [it('a', 'Water', 5), { id: 'd1', kind: 'divider', title: 'Work', mins: 0 }, it('b', 'Email', 30), it('c', 'Calls', 30), { id: 'd2', kind: 'divider', title: 'Night', mins: 0 }];
  const parts = R.routineEditParts(div, R.routineTimes(div, '06:00', []));
  assert.deepEqual(parts.map((q) => [q.key, q.title, q.divider, q.idx]), [['top', 'Start of the day', null, [0]], ['d1', 'Work', 1, [2, 3]], ['d2', 'Night', 4, []]]);
  assert.equal(parts[1].from, 365); assert.equal(parts[1].to, 425); assert.equal(parts[2].from, null);
  assert.deepEqual(R.routineEditParts([], []), []);
  assert.equal(R.routineDaysText([1, 2, 3, 4, 5]), 'Mon–Fri'); assert.equal(R.routineDaysText([6, 7]), 'Sat, Sun'); assert.equal(R.routineDaysText([1, 3, 5, 6, 7]), 'Mon, Wed, Fri–Sun');
  assert.equal(R.routineDaysText([1, 2, 3, 4, 5, 6, 7]), 'Every day'); assert.equal(R.routineDaysText([]), 'No days');
  assert.deepEqual(R.routineItemExtras(it('x', 'X', 10)), []);
  assert.deepEqual(R.routineItemExtras(it('x', 'X', 10, { steps: [{ id: 's', text: 'a' }], days: [6, 7], daily: true, note: 'n', lateAt: '18:00' })), ['1 step', 'Sat, Sun only', 'in every routine', 'moves itself after 6:00pm', 'note']);
  // every trigger belongs to exactly one group
  for (const [c] of R.ROUTINE_CONDS) assert.equal(R.ROUTINE_RULE_GROUPS.filter(([, , w]) => w.includes(c)).length, 1, c);
  const rules = [{ id: '1', when: 'rest-day', do: 'hide', target: 'Work' }, { id: '2', when: 'workout-moved', do: 'show', target: 'Snack' }, { id: '3', when: 'workout-off', do: 'note', text: 'Walk' }];
  assert.deepEqual(R.routineRuleGroups(rules).map((g) => [g.key, g.rules.map((r) => r.id)]), [['workout', ['2', '3']], ['daytype', ['1']]]);
  assert.deepEqual(R.routineRuleParts(rules[1]), ['the workout is moved later', 'show Snack']);
  const conds = R.routineConds('lift', 'moved');
  assert.equal(R.routineRuleOn(rules[1], conds), true); assert.equal(R.routineRuleOn({ ...rules[1], off: true }, conds), false);
  assert.equal(R.routineRuleClean({ ...rules[1], off: true }).off, true); assert.equal('off' in R.routineRuleClean(rules[1]), false);
  assert.equal(R.routineRuleClean({ ...rules[2], off: true }).off, true);
  // a switched-off Show rule keeps its item hidden; a switched-off Hide rule leaves its item in
  const offShow = R.routineDayItems(tpl, { workout: 'moved' }, [{ when: 'workout-moved', do: 'show', target: 'Pre-workout snack', off: true }], conds, 'lift');
  assert.ok(!names(offShow).includes('pre'));
  const offHide = R.routineDayItems(tpl, { workout: 'off' }, [{ when: 'workout-off', do: 'hide', target: 'Lunch', off: true }], R.routineConds('lift', 'off'), 'lift');
  assert.ok(names(offHide).includes('lunch'));
});

test('every routine ends with Log your steps, once', () => {
  const st = R.routineStateClean({ wakeRow: true, tpls: [{ id: 'a', name: 'A', items: [{ id: 'x', kind: 'task', title: 'Work', mins: 30 }] }, { id: 'b', name: 'B', items: [] }] });
  assert.equal(st.stepsRow, true);
  for (const tp of st.tpls) { const last = tp.items[tp.items.length - 1]; assert.equal(last.kind, 'stepslog'); assert.equal(last.daily, true); }
  const removed = { ...st, tpls: st.tpls.map((tp) => ({ ...tp, items: tp.items.filter((it) => it.kind !== 'stepslog') })) };
  assert.ok(R.routineStateClean(removed).tpls.every((tp) => !tp.items.some((it) => it.kind === 'stepslog')), 'deleting it keeps it gone');
});

test('Build my day: real times, nothing inside work, every-day items kept', () => {
  const daily = [{ id: 'supp1', kind: 'supps', title: 'Supplements', mins: 5, daily: true }, { id: 'stepslog', kind: 'stepslog', title: 'Log your steps', mins: 2, daily: true }];
  const tp = R.routineBuild({ name: 'Weekday', wake: '06:30', bed: '23:00', fixed: [{ title: 'Work', from: '09:00', to: '17:00' }], workout: 'morning', workoutMins: 75, snacks: 2 }, daily);
  const tm = R.routineTimes(tp.items, tp.start, []);
  const at = (title) => tm.find((x) => x.title === title);
  assert.equal(tp.start, '06:30');
  assert.deepEqual(tm.slice(0, 3).map((x) => x.title), ['Water', 'Daylight', 'Supplements']);
  assert.equal(at('Supplements').id, 'supp1');
  assert.equal(R.routineClock(at('Breakfast').start), '7:00am');
  assert.equal(R.routineClock(at('Workout').start), '7:30am');
  // work gets a lunch break at 12:30; snacks that would land in work go just before it
  assert.equal(R.routineClock(at('Lunch').start), '12:30pm');
  assert.deepEqual(tm.filter((x) => x.title === 'Work').map((x) => [R.routineClock(x.start), R.routineClock(x.end)]), [['9:00am', '12:30pm'], ['1:00pm', '5:00pm']]);
  assert.deepEqual(tm.filter((x) => x.title === 'Snack').map((x) => R.routineClock(x.start)), ['8:50am', '5:00pm']);
  const work = tm.filter((x) => x.title === 'Work');
  for (const x of tm) if (x.title !== 'Work' && x.end > x.start) assert.ok(!work.some((w) => x.start < w.end && x.end > w.start), `${x.title} inside work`);
  const ends = tm.filter((x) => x.end > x.start);
  for (let i = 1; i < ends.length; i++) assert.ok(ends[i].start >= ends[i - 1].end, `${ends[i].title} overlaps ${ends[i - 1].title}`);
  assert.equal(tm[tm.length - 1].id, 'stepslog');
  assert.equal(R.routineClock(at('Wind down, screens off').start), '10:00pm');
  assert.ok(at('Work').block && at('Work').lock);
});

test('Build my day: workout times and no workout', () => {
  const mid = R.routineBuild({ wake: '07:00', workout: 'midday', workoutMins: 60 });
  const tm = R.routineTimes(mid.items, mid.start, []);
  const w = tm.find((x) => x.kind === 'workout'), l = tm.find((x) => x.slot === 'lunch');
  assert.equal(R.routineClock(w.start), '12:00pm'); assert.ok(l.start >= w.end);
  const eve = R.routineBuild({ wake: '07:00', workout: 'evening', workoutMins: 90 });
  const te = R.routineTimes(eve.items, eve.start, []);
  assert.ok(te.find((x) => x.slot === 'dinner').start >= te.find((x) => x.kind === 'workout').end);
  const none = R.routineBuild({ wake: '07:00', workout: 'none', snacks: 0 });
  assert.ok(!none.items.some((x) => x.kind === 'workout' || /^snack/.test(x.slot || '')));
  // bad input is cleaned: a fixed block that ends before it starts is dropped
  assert.equal(R.routineBuildClean({ fixed: [{ title: 'X', from: '10:00', to: '09:00' }] }).fixed.length, 0);
});

test('made icons: only plain path data is kept, and items can point at them', () => {
  const reply = 'Here you go: {"paths": ["M4 20 L20 4", "M6 6 h4 v4 z", "<script>x</script>", "M2 2 L3 3 onload x"]}';
  assert.deepEqual(R.routineIconFromReply(reply), ['M4 20 L20 4', 'M6 6 h4 v4 z']);
  assert.deepEqual(R.routineIconFromReply('no json'), []);
  assert.deepEqual(R.routineIconFromReply('{"paths": ["L4 4"]}'), []); // must start with a move
  const icons = R.routineIconsClean([{ id: 'abcd1234', name: 'Guitar', paths: ['M4 4 L8 8'] }, { id: 'BAD id', paths: ['M1 1'] }, { id: 'abcd1234', paths: ['M1 1'] }, { id: 'zzzz9999', paths: [] }]);
  assert.deepEqual(icons.map((x) => x.id), ['abcd1234']);
  assert.ok(R.routineIconOk('g:abcd1234')); assert.ok(R.routineIconOk('coffee')); assert.ok(!R.routineIconOk('g:<x>')); assert.ok(!R.routineIconOk('nope'));
  assert.equal(R.routineItemClean({ title: 'Guitar', icon: 'g:abcd1234' }).icon, 'g:abcd1234');
  assert.equal(R.routineItemClean({ title: 'Guitar', icon: 'javascript:x' }).icon, undefined);
});


test('home location: at home, out, and too rough to tell', () => {
  const home = { lat: 40, lng: -75, at: 1 };
  assert.equal(R.placeHomeClean({ lat: 'x', lng: 2 }), null);
  assert.equal(R.placeHomeClean({ lat: 95, lng: 2 }), null);
  assert.equal(R.placeHomeClean(null), null);
  assert.equal(R.placeDist(home, home), 0);
  const d = R.placeDist(home, { lat: 40.001, lng: -75 });
  assert.ok(d > 105 && d < 117, `about 111 m, got ${d}`);
  assert.equal(R.placeAt(home, { lat: 40.001, lng: -75, acc: 20 }), 'home');
  assert.equal(R.placeAt(home, { lat: 40.002, lng: -75, acc: 20 }), 'away', '222 m with a sharp reading is out');
  assert.equal(R.placeAt(home, { lat: 40.002, lng: -75, acc: 120 }), 'home', 'a rough reading widens the circle');
  assert.equal(R.placeAt(home, { lat: 40.02, lng: -75, acc: 400 }), 'away');
  assert.equal(R.placeAt(home, { lat: 40, lng: -75, acc: 5000 }), null, 'too rough to trust');
  assert.equal(R.placeAt(null, { lat: 40, lng: -75, acc: 5 }), null);
  assert.equal(R.placeAt(home, null), null);
  // Only a block that is on now or starts soon is told where you are.
  assert.equal(R.placeFor('home', 600, 660, 630), 'home');
  assert.equal(R.placeFor('home', 600, 660, 600 - R.PLACE.soon), 'home');
  assert.equal(R.placeFor('home', 600, 660, 600 - R.PLACE.soon - 1), null, 'too far ahead to know');
  assert.equal(R.placeFor('home', 600, 660, 660), null, 'already over');
  assert.equal(R.placeFor(null, 600, 660, 630), null);
});

test('free-time suggestions: where you are decides which to-dos show', () => {
  const todos = [{ id: 'e', text: 'Post office', mins: 15, where: 'errand', star: true }, { id: 'h', text: 'Laundry', mins: 15, where: 'home' }, { id: 'p', text: 'Call bank', mins: 15, where: 'phone' }, { id: 'n', text: 'Plan week', mins: 15 }];
  const goals = [{ id: 'g', kind: 'long', title: 'Guitar', mins: 15 }];
  const any = R.routineSuggest(60, goals, todos, '2026-12-09', []);
  assert.equal(any.picks.length, 5); assert.equal(any.hidden, 0); assert.equal(any.picks[0].id, 'e');
  const home = R.routineSuggest(60, goals, todos, '2026-12-09', [], undefined, 'home');
  assert.ok(!home.picks.some((p) => p.id === 'e'), 'no errands at home, even starred');
  assert.ok(!home.plan.some((p) => p.id === 'e'), 'and not in the fill either');
  assert.equal(home.hidden, 1);
  assert.equal(home.picks[0].id, 'h');
  assert.ok(home.picks[0].why.includes('you are at home'));
  assert.ok(['p', 'n', 'g'].every((id) => home.picks.some((p) => p.id === id)), 'untagged, phone and goals still show');
  const out = R.routineSuggest(60, goals, todos, '2026-12-09', [], undefined, 'away');
  assert.ok(!out.picks.some((p) => p.id === 'h'));
  assert.equal(out.picks[0].id, 'e');
  assert.ok(out.picks[0].why.includes('you are out'));
  assert.equal(out.hidden, 1);
});

test('repeats: every 2 weeks, on the anchor weekday or the picked days, across a year end', () => {
  const r = { n: 2, unit: 'week', anchor: '2026-12-16' }; // a Wednesday
  assert.deepEqual(R.routineRepeatDates({ repeat: r }, '2026-12-01', 3), ['2026-12-16', '2026-12-30', '2027-01-13']);
  assert.ok(!R.routineRepeatOn(r, '2026-12-23') && !R.routineRepeatOn(r, '2026-12-17') && !R.routineRepeatOn(r, '2026-12-02'), 'not the off week, another day, or before the start');
  assert.deepEqual(R.routineRepeatDates({ repeat: r, days: [1, 5] }, '2026-12-16', 4), ['2026-12-18', '2026-12-28', '2027-01-01', '2027-01-11']);
});
test('repeats: monthly on the 31st uses the last day of short months', () => {
  const r = { n: 1, unit: 'month', anchor: '2026-12-31' };
  assert.deepEqual(R.routineRepeatDates({ repeat: r }, '2026-12-31', 5), ['2026-12-31', '2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30']);
  assert.deepEqual(R.routineRepeatDates({ repeat: { ...r, n: 3 } }, '2027-01-01', 2), ['2027-03-31', '2027-06-30']);
});
test('repeats: first Monday of the month, across a year end', () => {
  const r = { n: 1, unit: 'month', anchor: '2026-11-02', first: true };
  assert.deepEqual(R.routineRepeatDates({ repeat: r }, '2026-11-03', 3), ['2026-12-07', '2027-01-04', '2027-02-01']);
  assert.deepEqual(R.routineRepeatDates({ repeat: r, days: [2] }, '2026-11-03', 3), [], 'a day filter that never matches gives no dates');
});
test('repeats: words, cleaning, and the day only shows matching items', () => {
  assert.equal(R.routineRepeatText({ n: 2, unit: 'week', anchor: '2026-12-16' }), 'every 2 weeks');
  assert.equal(R.routineRepeatText({ n: 1, unit: 'month', anchor: '2026-12-01' }), 'monthly on the 1st');
  assert.equal(R.routineRepeatText({ n: 1, unit: 'month', anchor: '2026-12-12' }), 'monthly on the 12th');
  assert.equal(R.routineRepeatText({ n: 1, unit: 'month', anchor: '2026-11-02', first: true }), 'monthly on the first Monday');
  assert.equal(R.routineRepeatClean({ n: 1, unit: 'month', anchor: '2026-02-31' }), null);
  assert.equal(R.routineRepeatClean({ n: 0, unit: 'week', anchor: '2026-12-01' }), null);
  const item = R.routineItemClean({ id: 'x', title: 'Bins', mins: 5, repeat: { n: 2, unit: 'week', anchor: '2026-12-16' } });
  const t = { items: [item, { id: 'y', kind: 'task', title: 'Read', mins: 5 }] };
  const on = (date, weekday) => R.routineDayItems(t, {}, [], R.routineConds('rest', 'on', { date, weekday }), 'rest').map((i) => i.id);
  assert.deepEqual(on('2026-12-30', 3), ['x', 'y']);
  assert.deepEqual(on('2026-12-23', 3), ['y']);
});
test('due today strip: only open repeating to-dos due that day', () => {
  const rep = { n: 1, unit: 'month' };
  const list = [{ id: 'a', due: '2026-12-24', repeat: rep }, { id: 'b', due: '2026-12-24' }, { id: 'c', due: '2026-12-25', repeat: rep }, { id: 'd', due: '2026-12-24', repeat: rep, done: '2026-12-24' }];
  assert.deepEqual(R.routineTodosDueOn(list, '2026-12-24').map((t) => t.id), ['a']);
});

// Anytime items
const anyIt = (id, title, more = {}) => ({ id, kind: 'task', title, anytime: true, ...more });
const planOf = (t, log = {}, rules = [], conds = { weekday: 1, date: '2026-12-28' }) => { const l = R.routineFlow(R.routineDayItems(t, log, rules, conds, 'lift'), t.start, log.delays); return R.routineTimes(l, t.start, log.delays); };
test('anytime: the timeline is identical with and without them', () => {
  const anys = [anyIt('x1', 'Stretch', { mins: 10 }), anyIt('x2', 'Call mum'), anyIt('x3', 'Vitamins', { kind: 'supps' })];
  const rules = [{ id: 'r', when: 'weekday', days: [1], do: 'first', target: 'Work' }];
  const work = it('job', 'Job', 120, { lock: true, at: '09:00', block: true });
  for (const log of [{}, { delays: [{ from: 'work', mins: 20 }] }, { workout: 'moved', after: 'lunch' }, { order: ['work', 'wake', 'bfast', 'x1', 'lunch'] }]) for (const rl of [[], rules]) {
    const items = [...tpl.items, work];
    const plain = planOf({ ...tpl, items }, log, rl);
    const mixed = planOf({ ...tpl, items: [anys[0], ...items.slice(0, 4), anys[1], ...items.slice(4), anys[2]] }, log, rl);
    assert.deepEqual(R.routineLine(mixed), plain); assert.equal(R.routineAnys(mixed).length, 3);
    assert.deepEqual(R.routineNow(mixed, 700, {}), R.routineNow(plain, 700, {}));
    assert.deepEqual(R.routineGuards(mixed), R.routineGuards(plain));
  }
});
test('anytime: ticks belong to one day, so they reset and never carry over', () => {
  const t = { ...tpl, items: [...tpl.items, anyIt('x1', 'Stretch'), anyIt('x2', 'Read')] };
  const mon = { done: { x1: { title: 'Stretch' } } }, tue = {};
  assert.deepEqual(R.routineAnyState(R.routineAnys(planOf(t, mon)), mon.done), { n: 1, total: 2, all: false });
  assert.deepEqual(R.routineAnyState(R.routineAnys(planOf(t, tue)), tue.done), { n: 0, total: 2, all: false });
  assert.equal(R.routineReview(planOf(t, mon), mon.done, []).did, 1);
});
test('anytime: weekday-only, hidden by a rule, and skipped', () => {
  const t = { ...tpl, items: [...tpl.items, anyIt('x1', 'Bins', { days: [2] }), anyIt('x2', 'Read')] };
  assert.deepEqual(R.routineAnys(planOf(t)).map((x) => x.id), ['x2']);
  assert.deepEqual(R.routineAnys(planOf(t, {}, [], { weekday: 2, date: '2026-12-29' })).map((x) => x.id), ['x1', 'x2']);
  assert.equal(R.routineAnys(planOf(t, {}, [{ id: 'r', when: 'weekday', days: [1], do: 'hide', target: 'Read' }])).length, 0);
  assert.deepEqual(R.routineAnyState(R.routineAnys(planOf(t, { skip: { x2: true } })), {}), { n: 0, total: 0, all: false });
});
test('anytime: switching an item both ways', () => {
  const src = [it('a', 'A', 10), it('b', 'B', 20, { lock: true, at: '09:00', block: true, note: 'n', days: [1], steps: [{ id: 's', text: 'S' }] }), it('c', 'C', 5, { pair: { id: 'b', side: 'after' } }), it('m', 'Lunch', 30, { kind: 'meal' })];
  const off = R.routineToAnytime(src, 'b'), b = off.find((x) => x.id === 'b');
  assert.deepEqual(names(off), ['a', 'c', 'm', 'b']); assert.ok(!('lock' in b) && !('at' in b) && !('block' in b)); assert.equal(b.note, 'n'); assert.equal(b.steps.length, 1);
  assert.ok(!off.find((x) => x.id === 'c').pair); assert.equal(R.routineToAnytime(src, 'm'), src);
  const on = R.routineToTimed([...off.slice(0, 3), { ...b, nudge: '20:00' }], '06:00', 'b', 45, 1);
  assert.deepEqual(names(on), ['a', 'b', 'c', 'm']); assert.equal(on[1].mins, 45); assert.ok(!on[1].anytime && !on[1].nudge);
});
test('anytime: cleaned, minutes optional, only tasks and supplements', () => {
  const c = R.routineItemClean({ kind: 'task', title: 'X', anytime: true, lock: true, at: '09:00', pair: { id: 'z', side: 'after' }, nudge: '20:00' });
  assert.ok(c.anytime && !c.lock && !c.pair); assert.equal(c.nudge, '20:00'); assert.ok(!c.mins);
  assert.ok(!R.routineItemClean({ kind: 'meal', title: 'X', anytime: true }).anytime);
});
test('anytime: free time offers the ones that fit', () => {
  const s = R.routineSuggest(20, [], [], '2026-12-28', [], null, null, [anyIt('x1', 'Stretch', { mins: 10 }), anyIt('x2', 'Clean garage', { mins: 90 })]);
  assert.deepEqual(s.picks.map((p) => p.id), ['x1']);
});
test('day bar: blocks sit where their time is, and skipped, divider and untimed rows stay out', () => {
  const rows = [{ id: 'a', kind: 'meal', start: 480, end: 540 }, { id: 'h', kind: 'divider', start: 540, end: 540 }, { id: 's', kind: 'task', start: 540, end: 600, skipped: true }, { id: 'n', kind: 'task', start: null }, { id: 'b', kind: 'workout', start: 1020, end: 1080 }];
  const bar = R.dayBarBlocks(rows, 420);
  assert.equal(bar.from, 420); assert.equal(bar.to, 1080); assert.deepEqual(bar.blocks.map((x) => x.id), ['a', 'b']);
  assert.ok(Math.abs(bar.blocks[0].left - 60 / 660 * 100) < 1e-9); assert.ok(Math.abs(bar.blocks[1].left + bar.blocks[1].width - 100) < 1e-9);
  assert.equal(R.dayBarBlocks(rows, 500).from, 480); // up late: the bar still starts at the first item
  assert.equal(R.dayBarBlocks([], 420), null);
});

const MON = '2026-12-28'; // a Monday
const td = (id, more = {}) => ({ id, text: id, ...more });
test('Big 3: due today beats a star, a star beats the rest', () => {
  const T = [td('garage', { when: 'someday' }), td('star-someday', { star: true, when: 'someday' }), td('pack', { due: '2026-12-29' }), td('star', { star: true }), td('passport', { star: true, due: '2026-12-30' }), td('bill', { due: MON }), td('late', { due: '2026-12-20' }), td('gone', { done: MON })];
  assert.deepEqual(R.routineTodoFocus(T, MON).map((t) => t.id), ['late', 'bill', 'passport', 'star', 'star-someday', 'pack', 'garage']);
  assert.equal(R.routineTodoWhy(T[4], MON), 'Starred · due Wednesday'); assert.equal(R.routineTodoWhy(T[6], MON), 'Overdue by 8 days');
  assert.equal(R.routineTodoWhy(td('a'), MON), 'No date, no star'); assert.equal(R.routineTodoWhy(td('a', { due: '2027-01-15' }), MON), 'Due 1/15');
  assert.deepEqual(R.routineTodoFocus([td('hard', { star: true, energy: 'high' }), td('easy', { star: true, energy: 'low' })], MON, 1).map((t) => t.id), ['easy', 'hard']);
});
test('Big 3: the pick stays for the day, done or not, and refills if deleted', () => {
  const T = [td('a', { star: true }), td('bill', { due: MON })], big = [{ id: 'a', text: 'a' }];
  assert.deepEqual(R.routineBigTasks(T, big, 1, MON).map((t) => t.id), ['a']);
  assert.deepEqual(R.routineBigTasks(T, big, 2, MON).map((t) => t.id), ['a', 'bill']);
  assert.deepEqual(R.routineBigTasks([td('a', { done: MON }), T[1]], big, 1, MON).map((t) => t.id), ['a']);
  assert.deepEqual(R.routineBigTasks([td('a', { done: '2026-12-27' }), T[1]], big, 1, MON).map((t) => t.id), ['bill']);
  assert.deepEqual(R.routineBigTasks([T[1]], big, 1, MON).map((t) => t.id), ['bill']); assert.deepEqual(R.routineBigTasks([], big, 1, MON), []);
  const logs = { '2026-12-25': { big }, '2026-12-26': { big }, '2026-12-27': { big: [{ id: 'a', text: 'old name' }] }, [MON]: { big } };
  assert.equal(R.routinePutOff(T[0], logs, MON), 2);
});
test('calendar: real size, short things get room, the clock stays right', () => {
  const rows = [{ id: 'gym', start: 1020, end: 1080 }, { id: 'pill', start: 1080, end: 1085 }, { id: 'eat', start: 1110, end: 1170 }];
  const c = R.routineCalLayout(rows, 1020, 1200, { perHour: 60, minOf: () => 40 });
  assert.deepEqual(c.blocks, { gym: { top: 0, h: 60 }, pill: { top: 60, h: 40 }, eat: { top: 125, h: 60 } });
  assert.deepEqual(c.gaps.map((g) => [g.start, g.end, g.h]), [[1085, 1110, 25], [1170, 1200, 30]]);
  assert.equal(c.height, 215); assert.equal(c.y(1050), 30); assert.equal(c.y(1110), 125); assert.equal(c.y(1140), 155); assert.equal(c.y(5000), 215);
  // two that clash still sit one under the other
  const d = R.routineCalLayout([{ id: 'a', start: 60, end: 120 }, { id: 'b', start: 90, end: 100 }], 60, 120, { perHour: 60 });
  assert.equal(d.blocks.b.top, 60); assert.equal(d.blocks.b.h, 40);
  assert.equal(R.routineCalLayout([], 60, 120, { perHour: 60 }).height, 60);
});
test('parts, slipped and open times', () => {
  const tm = [{ id: 'm', kind: 'task', start: 480, end: 540 }, { id: 'f0', kind: 'free', start: 540, end: 600 }, { id: 'l', kind: 'meal', start: 720, end: 750 }, { id: 'gym', kind: 'workout', start: 1020, end: 1095 }, { id: 'free', kind: 'free', start: 1110, end: 1170 }, { id: 'bed', kind: 'task', start: 1320, end: 1350 }];
  assert.deepEqual(R.routineDayParts(tm).map((p) => p.rows.length), [2, 1, 3]);
  assert.deepEqual(R.routineSlipped(tm, 1030, { l: true }).map((x) => x.id), ['m']);
  assert.deepEqual(R.routineOpenTimes(tm, 1032, 15), [{ at: 1095, end: 1110 }, { at: 1110, end: 1170, in: 'free', off: 0 }, { at: 1170, end: 1320 }, { at: 1350, end: 1380 }]);
  assert.deepEqual(R.routineOpenTimes(tm, 1032, 90), [{ at: 1170, end: 1320 }]);
});
test('moving something missed keeps the rest of the day where it was', () => {
  const T = { ...tpl, items: [it('a', 'A', 60), it('snack', 'Snack', 15), it('b', 'B', 60), it('free', 'Free', 60, { kind: 'free' }), it('c', 'C', 30)] };
  const run = (log) => R.routineTimes(R.routineFlow(R.routineDayItems(T, log, [], R.routineConds('rest', 'on'), 'rest'), T.start, log.delays), T.start, log.delays);
  const at = (xs) => Object.fromEntries(xs.map((x) => [x.id, x.start]));
  const before = run({}); assert.deepEqual(at(before), { a: 360, snack: 420, b: 435, free: 495, c: 555 });
  const moved = { at: { snack: { at: '08:15', in: 'free' } } }, hold = R.routineHold(before, ['snack'], 440, run(moved)); assert.deepEqual(hold, { from: 'b', mins: 15, hold: 'snack' });
  const after = run({ at: { snack: { at: '08:15', in: 'free' } }, delays: [hold] });
  assert.deepEqual(at(after), { a: 360, b: 435, snack: 495, free: 510, c: 555 });
  assert.equal(after.find((x) => x.id === 'free').mins, 45);
  assert.deepEqual(at(run({ skip: { snack: true }, delays: [hold] })).c, 555);
  assert.equal(R.routineHold(before, ['b'], 430, run({ skip: { b: true } })), null); // still ahead: skipping it frees the time
  // skipping several, with a fixed time among them, lands the next one exactly where it was
  const T2 = { ...tpl, items: [it('a', 'A', 60), it('lunch', 'Lunch', 30, { kind: 'meal', lock: true, at: '12:30' }), it('free', 'Free', 90, { kind: 'free' }), it('c', 'C', 30)] };
  const run2 = (log) => R.routineTimes(R.routineFlow(R.routineDayItems(T2, log, [], R.routineConds('rest', 'on'), 'rest'), T2.start, log.delays), T2.start, log.delays);
  const b2 = run2({}), sk = { skip: { a: true, lunch: true } }; assert.equal(at(b2).free, 780);
  const h2 = R.routineHold(b2, ['a', 'lunch'], 800, run2(sk)); assert.equal(at(run2({ ...sk, delays: [h2] })).free, 780);
  // a to-do given a time sits in the free block and hands back what it doesn't use
  const p = run({ plan: [{ id: 'p1', todo: 't1', title: 'Call', mins: 20, at: '08:15', in: 'free' }] });
  assert.deepEqual(at(p), { a: 360, snack: 420, b: 435, p1: 495, free: 515, c: 555 }); assert.equal(p.find((x) => x.id === 'p1').kind, 'todo');
  // in the middle of it: the block splits, and what follows stays put
  const mid = R.routineFreeAt(before, 515, 20); assert.deepEqual(mid, { in: 'free', off: 20 });
  const q = run({ plan: [{ id: 'p1', todo: 't1', title: 'Call', mins: 20, at: '08:35', ...mid }] });
  assert.deepEqual(at(q), { a: 360, snack: 420, b: 435, free: 495, p1: 515, 'free~1': 535, c: 555 });
  assert.deepEqual(R.routineFreeAt(q, 540, 10), { in: 'free', off: 45 }); assert.deepEqual(R.routineFreeAt(q, 550, 30), {});
  assert.ok(!run({ plan: [{ id: 'p1', todo: 't1', title: 'Call', mins: 60, at: '08:15', in: 'free' }] }).some((x) => x.id === 'free'));
});
test('Add anything understands late, dates, times and lengths', () => {
  const say = (t) => R.routineSay(t, MON, 17 * 60);
  assert.deepEqual(say("I'm running 30 minutes late"), { late: 30 }); assert.deepEqual(say('running an hour behind'), { late: 60 }); assert.deepEqual(say("I'm running late"), { late: 0 }); assert.deepEqual(say("I'm fifteen minutes late"), { late: 15 });
  assert.deepEqual(say('Pay car insurance tomorrow'), { text: 'Pay car insurance', due: '2026-12-29' });
  assert.deepEqual(say('Call the dentist today at 6 for 10 minutes'), { text: 'Call the dentist', mins: 10, at: '18:00', due: MON });
  assert.deepEqual(say('Return package by Friday'), { text: 'Return package', due: '2027-01-01' }); assert.equal(say('Gym bag on monday').due, '2027-01-04');
  assert.deepEqual(say('Renew passport, important'), { text: 'Renew passport', star: true }); assert.equal(say('Meet Sam at 7:15 am').at, '07:15');
  assert.deepEqual(say('Pay the late fee'), { text: 'Pay the late fee' }); assert.deepEqual(say('today'), { text: 'today' }); assert.deepEqual(say('Meet at 24'), { text: 'Meet at 24' });
});
console.log(`\n${n} day routine tests passed`);
