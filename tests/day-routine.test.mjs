// Tests for the Day tab's routine rules. The pure code lives in src/App.jsx
// between the DAY ROUTINE markers. Run with: npm test
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const src = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
const a = src.indexOf('// >>> DAY ROUTINE'), b = src.indexOf('// <<< DAY ROUTINE');
assert.ok(a >= 0 && b > a, 'could not find the DAY ROUTINE block');
const R = new Function(`${src.slice(a, b)}\nreturn { routineMin, routineHHMM, routineClock, routineSpan, routineWeekday, routineItemClean, routineTplClean, routineRuleClean, routineStarter, routineStateClean, routineGoalsClean, routineTodosClean, routineTplFor, routineConds, routineDayItems, routineTimes, routineNow, routineMealSizes, routineRuleText, routineSuggest, routineStreak, routineReview, routineDailySync, routineAddParts };`)();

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
  const st2 = R.routineStateClean({ tpls: [tpl, { id: 'w2', name: 'Weekend', items: [] }], week: { 6: 'w2', 7: 'w2', 1: 'gone' } });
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
  const st = R.routineStateClean({ tpls: [
    { id: 'a', name: 'Weekday', start: '06:00', items: [it('w', 'Wake', 15), { id: 's', kind: 'supps', title: 'Supplements', mins: 5 }, it('b', 'Breakfast', 20)] },
    { id: 'b', name: 'Weekend', start: '08:00', items: [it('w2', 'Sleep in', 60), it('b2', 'Brunch', 45)] },
  ] });
  assert.equal(st.tpls[0].items[1].daily, true);
  // Weekend gets it at the time it has on Weekday (6:15), which is the start of that day.
  assert.deepEqual(names(st.tpls[1].items), ['s', 'w2', 'b2']);
  assert.equal(R.routineStarter().items.find((x) => x.kind === 'supps').daily, true);
});

test('every-day items: locked time places it, edits follow, turning it off takes it out', () => {
  const base = { week: {}, rules: [], tpls: [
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

console.log(`\n${n} day routine tests passed`);
