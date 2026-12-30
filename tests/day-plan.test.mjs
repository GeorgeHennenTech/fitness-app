// Tests for swapping workout days (CYCLE block) and the Day screens' logic (DAY ROUTINE block):
// rearranging today, Fix my day, goal circles and the written weekly review. Run with: npm test
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const src = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
const cut = (name) => { const a = src.indexOf(`// >>> ${name}`), b = src.indexOf(`// <<< ${name}`); assert.ok(a >= 0 && b > a, name); return src.slice(a, b); };
const addDays = (d, n) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const getDayOfWeek = (d) => new Date(`${d}T12:00:00Z`).getUTCDay() || 7;
const C = new Function('addDays', 'getDayOfWeek', `${cut('CYCLE')}\nreturn { cyclePosFor, cycleDayFor, dateForScheduleDay, cycleStartFor, cycleReanchor, cycleSwapFrom, cycleSwap, cyclePlain };`)(addDays, getDayOfWeek);
const R = new Function(`${cut('DAY ROUTINE')}\nreturn { routineDayItems, routineFlow, routineTimes, routineConds, routineSlide, routineFixes, routineApplyStarts, routineWith, routineTplPlan, routineTplEdit, routineGoalCircle, routineReviewStory, routineLiftsUp };`)();
let n = 0;
const test = (name, fn) => { fn(); n++; console.log(`ok ${n} - ${name}`); };

// Mon 2027-01-04 is plan day 1
const A = { date: '2027-01-04', scheduleDay: 1 };
const week = (a, from = '2027-01-04') => Array.from({ length: 7 }, (_, i) => C.cycleDayFor(addDays(from, i), a));

test('no swap: the same math as before, with and without an anchor', () => {
  assert.deepEqual(week(A), [1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(week(null), [1, 2, 3, 4, 5, 6, 7]);
  assert.equal(C.dateForScheduleDay(3, '2027-01-08', A), '2027-01-06');
  assert.equal(C.cycleStartFor('2027-01-08', A), '2027-01-04');
});
test('only this week: two dates trade, every other date is the same', () => {
  const s = C.cycleSwap(A, '2027-01-05', '2027-01-08', false, '2027-01-04');
  assert.deepEqual(week(s), [1, 5, 3, 4, 2, 6, 7]);
  assert.deepEqual(week(s, '2027-01-11'), [1, 2, 3, 4, 5, 6, 7]);
  assert.equal(C.dateForScheduleDay(5, '2027-01-04', s), '2027-01-05');
  assert.deepEqual(week(C.cycleSwap(s, '2027-01-05', '2027-01-08', false, '2027-01-04')), [1, 2, 3, 4, 5, 6, 7]);
});
test('every week: from now on, never before', () => {
  const s = C.cycleSwap(A, '2027-01-12', '2027-01-15', true, '2027-01-11');
  assert.deepEqual(week(s), [1, 2, 3, 4, 5, 6, 7]); // last week keeps what you did
  assert.deepEqual(week(s, '2027-01-11'), [1, 5, 3, 4, 2, 6, 7]);
  assert.deepEqual(week(s, '2027-02-01'), [1, 5, 3, 4, 2, 6, 7]);
});
test('every week across two weeks starts next Monday, so nothing is done twice', () => {
  // Thursday: swapping Friday with next Tuesday
  assert.equal(C.cycleSwapFrom('2027-01-12', '2027-01-08'), '2027-01-11');
  const s = C.cycleSwap(A, '2027-01-08', '2027-01-12', true, '2027-01-07');
  assert.deepEqual(week(s), [1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(week(s, '2027-01-11'), [1, 5, 3, 4, 2, 6, 7]);
});
test('two weekly swaps add up, and a skip keeps your order', () => {
  let s = C.cycleSwap(A, '2027-01-05', '2027-01-08', true, '2027-01-04');
  s = C.cycleSwap(s, '2027-01-13', '2027-01-14', true, '2027-01-11');
  assert.deepEqual(week(s, '2027-01-11'), [1, 5, 4, 3, 2, 6, 7]);
  // skipping Wednesday's session (plan day 4) moves it to Thursday
  const k = C.cycleReanchor(s, '2027-01-14', C.cycleDayFor('2027-01-13', s));
  assert.deepEqual(week(k, '2027-01-14'), [4, 3, 2, 6, 7, 1, 5]);
});
test('swapping with no anchor sets one; a new plan drops the order', () => {
  const s = C.cycleSwap(null, '2027-01-05', '2027-01-06', true, '2027-01-04');
  assert.deepEqual(week(s), [1, 3, 2, 4, 5, 6, 7]);
  assert.deepEqual(C.cyclePlain(s), { date: '2027-01-04', scheduleDay: 1 });
});

const it = (id, title, mins, more = {}) => ({ id, kind: 'task', title, mins, ...more });
const tpl = { id: 't', name: 'Weekday', start: '07:00', items: [
  it('b', 'Breakfast', 30, { kind: 'meal', slot: 'breakfast' }), it('w', 'Work', 240, { lock: true, block: true, at: '09:00' }),
  it('l', 'Lunch', 30, { kind: 'meal', slot: 'lunch', lock: true, at: '13:00' }), it('g', 'Workout', 60, { kind: 'workout' }), it('sh', 'Shake', 5, { stick: 'after' }),
  it('f', 'Free time', 90, { kind: 'free' }), it('r', 'Read', 30), it('d', 'Dinner', 40, { kind: 'meal', slot: 'dinner', lock: true, at: '18:30' })] };
const conds = R.routineConds('lift', 'on', {});
const day = (log) => R.routineTimes(R.routineFlow(R.routineDayItems(tpl, log, [], conds, 'lift'), tpl.start, log.delays || []), tpl.start, log.delays || []);
const at = (rows) => Object.fromEntries(rows.filter((x) => !x.skipped).map((x) => [x.id, x.start]));
// b 7:00, w 9-13, l 13:00, g 13:30, sh 14:30, f 14:35-16:05, r 16:05, d 18:30

test('dropping something on another slides it later, and work never moves', () => {
  const t = day({}); assert.equal(at(t).g, 810); assert.equal(at(t).r, 965);
  const s = R.routineSlide(t, ['r'], 780); // Read onto Lunch
  assert.equal(s.at, 780); assert.deepEqual(s.starts, { r: 780, l: 810, g: 840, sh: 900 });
  assert.equal(R.routineSlide(t, ['r'], 600).at, 780); // into work: goes right after it
  assert.equal(R.routineSlide(t, ['r'], 1125).at, 1150); // inside dinner: right after it
});
test('applying a move holds everything else still, and undoes nothing else', () => {
  const t = day({}), s = R.routineSlide(t, ['g', 'sh'], 960);
  const log = R.routineApplyStarts({}, t, s.starts, [], day), a = at(day(log));
  assert.equal(a.g, 960); assert.equal(a.sh, 1020); assert.equal(a.l, 780); assert.equal(a.w, 540); assert.equal(a.d, 1110); assert.equal(a.b, 420);
  assert.equal(a.r, 1025);
});
test('Fix my day: nothing when on time, choices when behind, none inside work', () => {
  const t = day({});
  assert.deepEqual(R.routineFixes({ timed: t, now: 785, done: { b: 1, w: 1 } }), []);
  const f = R.routineFixes({ timed: t, now: 850, done: { b: 1, w: 1 }, bed: 1380 });
  assert.deepEqual(f.map((x) => x.id), ['slide', 'swap', 'keep']);
  assert.equal(f[0].starts.l, 850); assert.equal(f[0].starts.g, 880);
  assert.equal(f[1].title, 'Work out first, eat after'); assert.ok(f[1].starts.g < f[1].starts.l);
  assert.deepEqual(f[2].skip, ['r']);
  for (const x of f) { const log = R.routineApplyStarts({}, t, x.starts, x.skip, day), a = at(day(log)); for (const [id, m] of Object.entries(x.starts)) assert.equal(a[id], m, `${x.id} ${id}`); }
});
test('eat first leaves an hour before training, or half an hour after a snack', () => {
  const mk = (slot) => [{ id: 'g', kind: 'workout', title: 'Workout', mins: 60, start: 600, end: 660 }, { id: 'm', kind: 'meal', slot, title: 'M', mins: 30, start: 660, end: 690 }];
  const s = (slot) => R.routineFixes({ timed: mk(slot), now: 630, done: {} }).find((x) => x.id === 'swap').starts;
  assert.deepEqual(s('lunch'), { g: 720, m: 630 }); assert.equal(s('snack_1').g, 690);
});
test('goal circles', () => {
  const c = (g) => R.routineGoalCircle(g, '2027-01-06', 215);
  assert.deepEqual(c({ track: 'money', money: { target: 1000, saved: 250 } }), { pct: 0.25, big: '25%', sub: '$250 of $1,000' });
  assert.deepEqual(c({ track: 'number', number: { start: 227, target: 200, useWeight: true, unit: 'lb' } }), { pct: 12 / 27, big: '44%', sub: '12 of 27 lb' });
  assert.equal(c({ track: 'steps', steps: [{ done: 'x' }, {}] }).sub, '1 of 2 steps');
  assert.deepEqual(c({ text: 'Plain' }), { pct: null, big: '', sub: 'No numbers' });
});
test('the written review: honest with no data, names the weak spot, and only claims a pattern seen twice', () => {
  const none = R.routineReviewStory({ workouts: 0, planned: 0, foodDays: 0, days: [], nights: {} });
  assert.equal(none.head, 'Not much logged this week.'); assert.equal(none.ideas.length, 1);
  const w = { workouts: 4, planned: 5, sleep: 5.5, goal: 7.5, proteinDays: 6, foodDays: 7, todos: 3, lifts: [{ name: 'Leg Press', up: 10 }], days: [{ date: 'a', pct: 40 }, { date: 'b', pct: 50 }, { date: 'c', pct: 90 }], nights: { a: 5, b: 6, c: 8 } };
  const s = R.routineReviewStory(w);
  assert.ok(s.head.includes('was the hard part') || s.head.includes('Sleep was the weak spot'));
  assert.ok(s.lines.some((l) => l.text === 'Both of your hardest days came after a short night'));
  assert.equal(s.ideas[0].text, 'Get 7.5 hours of sleep on 5 nights');
  const one = R.routineReviewStory({ ...w, nights: { a: 5, b: 8, c: 8 } });
  assert.ok(!one.lines.some((l) => l.tone === 'sleep'));
});
test('lifts that went up need an earlier best to beat', () => {
  const x = (date, name, weight, reps = '8') => ({ date, sets: { [name]: [{ weight: String(weight), reps }] } });
  assert.deepEqual(R.routineLiftsUp([x('2027-01-01', 'Row', 100), x('2027-01-09', 'Row', 110), x('2027-01-09', 'Curl', 30), x('2027-01-09', 'Press', 90), x('2027-01-02', 'Press', 95), x('2027-01-09', 'Fly', 50, '')], '2027-01-10'), [{ name: 'Row', up: 10 }]);
});
// ---- Dragging and stretching blocks in a routine ----
const tit = (id, mins, x = {}) => ({ id, kind: 'task', title: id, mins, ...x });
const TPL = [tit('water', 15), tit('breakfast', 30, { kind: 'meal' }), tit('work', 240, { lock: true, at: '09:00', block: true }), tit('lunch', 30, { kind: 'meal' }), tit('shake', 5, { stick: 'before' }), tit('gym', 60, { kind: 'workout' }), tit('shower', 15, { stick: 'after' }), tit('read', 30), tit('stretch', 0, { anytime: true })];
const startsOf = (items, start = '07:00') => Object.fromEntries(R.routineTimes(items.filter((x) => !x.anytime), start, []).map((x) => [x.id, x.start]));
test('dragging a block later leaves everything else where it was', () => {
  const was = startsOf(TPL), now = startsOf(R.routineTplEdit(TPL, '07:00', 'breakfast', { at: 480 }));
  assert.deepEqual(now, { ...was, breakfast: 480 });
});
test('dragging the workout takes its shake and shower along', () => {
  const now = startsOf(R.routineTplEdit(TPL, '07:00', 'gym', { at: 1080 }));
  assert.deepEqual([now.shake, now.gym, now.shower], [1075, 1080, 1140]);
  assert.equal(now.lunch, startsOf(TPL).lunch);
});
test('stretching pushes only what it runs into, and never work', () => {
  const now = startsOf(R.routineTplEdit(TPL, '07:00', 'water', { mins: 30 })), was = startsOf(TPL);
  assert.equal(now.breakfast, 450); assert.equal(now.work, 540); assert.equal(now.lunch, was.lunch);
});
test('dropped on work, it goes right after it', () => assert.equal(startsOf(R.routineTplEdit(TPL, '07:00', 'read', { at: 600 })).read, 780));
test('300 random routines: what you see while dragging is what is saved, and nothing is lost', () => {
  let seed = 7; const rnd = (k) => { seed = (seed * 48271) % 2147483647; return seed % k; };
  for (let r = 0; r < 300; r++) {
    let items = Array.from({ length: 4 + rnd(8) }, (_, i) => tit(`i${i}`, 5 * (1 + rnd(18)), rnd(4) === 0 ? { lock: true, at: `${String(7 + i).padStart(2, '0')}:${rnd(2) ? '00' : '30'}` } : rnd(9) === 0 ? { kind: 'free' } : {}));
    if (r % 3 === 0) items[1] = { ...items[1], kind: 'workout' };
    if (r % 6 === 0) items[2] = { id: 'i2', kind: 'task', title: 'i2', mins: 10, stick: 'after' };
    if (r % 5 === 0) items[3] = { id: 'i3', kind: 'task', title: 'i3', mins: 10, pair: { id: 'i0', side: 'after' } };
    if (r % 7 === 0) items[0] = { ...items[0], lock: true, at: '09:00', block: true, mins: 120 };
    for (let k = 0; k < 4; k++) {
      const x = items[rnd(items.length)], c = rnd(3) ? { at: 5 * (72 + rnd(200)) } : { mins: 5 * (1 + rnd(20)) };
      const plan = R.routineTplPlan(items, '07:00', x.id, c), next = R.routineTplEdit(items, '07:00', x.id, c), got = startsOf(next);
      assert.deepEqual(next.map((y) => y.id).sort(), items.map((y) => y.id).sort());
      for (const [id, w] of Object.entries(plan)) assert.equal(got[id], w.start, `round ${r}.${k} ${x.id} ${JSON.stringify(c)}: ${id}\n${JSON.stringify(items)}`);
      items = next;
    }
  }
});
console.log(`\n${n} day plan tests passed`);
