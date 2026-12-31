// Tests for guides (hair and skin routines) and the waits between things (DAY ROUTINE block). Run with: npm test
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const src = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
const a = src.indexOf('// >>> DAY ROUTINE'), b = src.indexOf('// <<< DAY ROUTINE');
assert.ok(a >= 0 && b > a);
const R = new Function(`${src.slice(a, b)}\nreturn { routineStateClean, routineTplFor, routineDayItems, routineFlow, routineTimes, routineConds, routineGuideSteps, routineWaitClean, routineWaitEarly, routineWaitMove, routineWaitApply, routineWaitTpl, routineWaitNotes, routineTplEdit, routineRefText };`)();
let n = 0;
const test = (name, fn) => { fn(); n++; console.log(`ok ${n} - ${name}`); };

const date = '2027-01-04', mid = Date.parse(`${date}T00:00:00`), ms = (m) => mid + m * 60000;
const hair = { id: 'hair', name: 'Hair', steps: [{ id: 'wash', text: 'Wash' }, { id: 'mx', text: 'Minoxidil', note: '1 ml' }] };
const skin = { id: 'skin', name: 'Skin', steps: [{ id: 'cl', text: 'Cleanse' }, { id: 'mo', text: 'Moisturize' }] };
const W = { id: 'w1', after: 's:hair:mx', then: 's:skin:mo', mins: 240 };
const mk = (over = {}, waits = [W]) => R.routineStateClean({ wakeRow: true, stepsRow: true, notifySet: true, guides: [hair, skin], waits, tpls: [{ id: 't1', name: 'Day', start: '07:00', items: [
  { id: 'h', kind: 'task', title: 'Hair', mins: 15, guide: 'hair' }, { id: 's', kind: 'task', title: 'Skin', mins: 10, guide: 'skin' }, { id: 'b', kind: 'meal', title: 'Breakfast', mins: 30 },
  { id: 'wk', kind: 'task', title: 'Work', mins: 240, lock: true, at: '09:00', block: true }, { id: 'l', kind: 'meal', title: 'Lunch', mins: 30, lock: true, at: '13:00' }], ...over }] });
const dayOf = (state) => { const retime = (log) => { const t = R.routineTplFor(state, date, log); return R.routineTimes(R.routineFlow(R.routineDayItems(t, log, [], R.routineConds('lift', 'on', { weekday: 1, date }), 'lift'), t.start, log.delays), t.start, log.delays); }; return retime; };
const early = (state, log, before = {}) => { const timed = dayOf(state)(log); return [timed, R.routineWaitEarly({ timed, waits: state.waits, days: [{ items: timed, log }, { items: state.tpls.flatMap((t) => t.items), log: before }], mid, done: Object.fromEntries(Object.keys(log.done || {}).map((k) => [k, true])) })]; };
const run = (state, log, before) => { const [timed, e] = early(state, log, before), mv = R.routineWaitMove(e, timed, log); return mv ? R.routineWaitApply(log, timed, mv, dayOf(state)) : null; };
const starts = (state, log) => Object.fromEntries(dayOf(state)(log).map((x) => [x.id, x.start]));

test('a block with a guide shows the guide\'s steps; a deleted guide leaves the block', () => {
  const s = mk(); assert.deepEqual(R.routineTplFor(s, date, {}).items[0].steps.map((x) => x.text), ['Wash', 'Minoxidil']);
  assert.equal(s.tpls[0].items[0].steps, undefined);
  const gone = R.routineStateClean({ ...s, guides: [skin] });
  assert.equal(gone.tpls[0].items[0].guide, undefined); assert.equal(gone.tpls[0].items[0].title, 'Hair'); assert.equal(gone.waits.length, 0);
});
test('guides longer than 12 steps are kept whole', () => {
  const long = { id: 'x', name: 'Long', steps: Array.from({ length: 25 }, (_, i) => ({ id: `s${i}`, text: `Step ${i}` })) };
  assert.equal(R.routineStateClean({ guides: [long] }).guides[0].steps.length, 25);
});
test('old saved days without guides load the same', () => { const s = R.routineStateClean({ tpls: [{ id: 't', name: 'A', start: '07:00', items: [] }] }); assert.deepEqual([s.guides, s.waits], [[], []]); });
test('pasted steps: plain lines, bullets, and a numbered list with notes', () => {
  assert.deepEqual(R.routineGuideSteps('Wash\n\n- Dry\n• Oil').map((x) => x.text), ['Wash', 'Dry', 'Oil']);
  const l = R.routineGuideSteps('1. Wash\n  - cool water\n  leave 3 min\n2) Minoxidil\n10. 2 drops of oil');
  assert.deepEqual(l.map((x) => x.text), ['Wash', 'Minoxidil', '2 drops of oil']); assert.equal(l[0].note, 'cool water\nleave 3 min');
});
test('planned too close: it moves to the first open time after the wait, and the rest stays', () => {
  const s = mk(), was = starts(s, {}), log = run(s, {}), now = starts(s, log);
  assert.equal(was.s, 435); // 7:15, right after hair (7:00 to 7:15)
  assert.equal(now.s, 780 + 30); // 4 h after 7:15 is 11:15, work is until 1 pm, lunch until 1:30
  assert.deepEqual({ ...now, s: 0 }, { ...was, s: 0 });
  assert.equal(run(s, log), null); // settled
});
test('the wait counts from the real tick, and a later tick moves it again', () => {
  const s = mk({ items: [{ id: 'h', kind: 'task', title: 'Hair', mins: 15, guide: 'hair' }, { id: 's', kind: 'task', title: 'Skin', mins: 10, guide: 'skin' }] });
  const one = run(s, {}); assert.equal(starts(s, one).s, 675);
  const two = run(s, { ...one, steps: { h: ['mx'] }, stepAt: { h: { mx: ms(503) } } });
  assert.equal(starts(s, two).s, 745); // 8:23 + 4 h = 12:23, to the next 5 minutes
});
test('ticking only another step of that guide does not start the wait', () => {
  const s = mk(), [, e] = early(s, { steps: { h: ['wash'] }, stepAt: { h: { wash: ms(600) } } });
  assert.equal(e[0].ticked, false); assert.equal(e[0].ready, 675);
});
test('last night counts too', () => {
  const s = mk({ items: [{ id: 's', kind: 'task', title: 'Skin', mins: 10, guide: 'skin' }, { id: 'h', kind: 'task', title: 'Hair', mins: 15, guide: 'hair', lock: true, at: '22:00' }] }, [{ ...W, mins: 720 }]);
  assert.equal(run(s, {}), null); // tonight's comes after this morning's
  assert.equal(starts(s, run(s, {}, { done: { h: { at: ms(-90) } }, steps: { h: ['wash', 'mx'] } })).s, 630); // 10:30 pm + 12 h
});
test('left alone: done, skipped, started, moved by you, switched off, or undone for today', () => {
  const s = mk();
  for (const log of [{ done: { s: { at: ms(440) } } }, { skip: { s: true } }, { skip: { h: true } }, { steps: { s: ['mo'] }, stepAt: { s: { mo: ms(440) } } }, { waitOff: { w1: true } }]) assert.equal(early(s, log)[1].length, 0, JSON.stringify(log));
  assert.equal(run(s, { steps: { s: ['cl'] } }), null);
  const mine = { at: { s: { at: '08:00' } } }; assert.equal(early(s, mine)[1].length, 1); assert.equal(run(s, mine), null);
  assert.equal(early(mk({}, [{ ...W, off: true }]), {})[1].length, 0);
});
test('past midnight it does not move, only says so', () => {
  const s = mk({ items: [{ id: 'h', kind: 'task', title: 'Hair', mins: 15, guide: 'hair', lock: true, at: '21:00' }, { id: 's', kind: 'task', title: 'Skin', mins: 10, guide: 'skin' }] });
  assert.equal(early(s, {})[1][0].ready, 1515); assert.equal(run(s, {}), null);
});
test('both steps in one guide: nothing moves, the step says how long', () => {
  const g = { id: 'one', name: 'All', steps: [{ id: 'a', text: 'Minoxidil' }, { id: 'b', text: 'Moisturize' }] }, w = { id: 'w', after: 's:one:a', then: 's:one:b', mins: 240 };
  const s = R.routineStateClean({ stepsRow: true, wakeRow: true, guides: [g], waits: [w], tpls: [{ id: 't', name: 'A', start: '07:00', items: [{ id: 'x', kind: 'task', title: 'All', mins: 20, guide: 'one' }] }] });
  assert.equal(early(s, {})[1].length, 0);
  const o = { waits: s.waits, guides: s.guides, mid }, items = R.routineTplFor(s, date, {}).items;
  assert.equal(R.routineWaitNotes('s:one:b', o)[0].text, 'At least 4 hours after Minoxidil');
  const days = [{ items, log: { stepAt: { x: { a: ms(430) } } } }];
  assert.equal(R.routineWaitNotes('s:one:b', { ...o, days, now: 500 })[0].text, 'Wait until 11:10am, 4 hours after Minoxidil');
  assert.equal(R.routineWaitNotes('s:one:b', { ...o, days, now: 700 })[0].ok, true);
});
test('plain items work without a guide, and odd waits are dropped', () => {
  assert.equal(R.routineRefText('t:Shake: big', []), 'Shake: big');
  for (const w of [{ after: 't:A', then: 't:A', mins: 60 }, { after: 'g:no', then: 't:A', mins: 60 }, { after: 't:B', then: 't:A', mins: 0 }]) assert.equal(R.routineWaitClean(w, []), null);
  const s = mk({}, [{ id: 'w', after: 't:Breakfast', then: 't:Lunch', mins: 360 }]); assert.equal(starts(s, run(s, {})).l, 835);
});
test('the routine itself: finds the clash, and moving it there clears it', () => {
  const s = mk(), t = s.tpls[0], [c] = R.routineWaitTpl(t, s.waits);
  assert.equal(c.at, 810); const items = R.routineTplEdit(t.items, t.start, c.id, { at: c.at });
  assert.deepEqual(R.routineWaitTpl({ ...t, items }, s.waits), []);
  assert.deepEqual(R.routineWaitTpl({ ...t, items: t.items.map((x) => (x.id === 'h' ? { ...x, days: [1] } : x.id === 's' ? { ...x, days: [2] } : x)) }, s.waits), []);
});
console.log(`\n${n} guide tests passed`);
