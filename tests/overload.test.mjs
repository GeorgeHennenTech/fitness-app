// Tests for progressive overload tracking. The pure code lives in src/App.jsx
// between the OVERLOAD markers. Run with: npm test
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const src = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
const a = src.indexOf('// >>> OVERLOAD'), b = src.indexOf('// <<< OVERLOAD');
assert.ok(a >= 0 && b > a, 'could not find the OVERLOAD block');
const O = new Function(`${src.slice(a, b)}\nreturn { OVERLOAD, overloadSession, overloadSeries, overloadCheck, overloadFlags };`)();

let n = 0;
const test = (name, fn) => { fn(); n++; console.log(`ok ${n} - ${name}`); };
// sessions oldest first: [date, [[weight, reps], ...]] → history newest first, as Today keeps it
const hist = (...rows) => rows.map(([date, sets]) => ({ date, sets: sets.map(([weight, reps]) => ({ weight: String(weight), reps: String(reps) })) })).reverse();

test('one session: estimated 1RM, top set and total work', () => {
  const s = O.overloadSession({ date: '2026-11-01', sets: [{ weight: '225', reps: '5' }, { weight: '225', reps: '4' }, { weight: '195', reps: '8' }, { weight: '', reps: '' }] });
  assert.deepEqual(s, { date: '2026-11-01', e1rm: 262.5, top: 225, repsAtTop: 5, work: 3585, sets: 3 });
  assert.equal(O.overloadSession({ date: 'x', sets: [{ weight: '100', reps: '20' }] }).e1rm, 140); // reps capped at 12
  assert.equal(O.overloadSession({ date: 'x', sets: [] }), null); assert.equal(O.overloadSession(null), null);
  assert.deepEqual(O.overloadSeries(hist(['2026-11-08', [[230, 5]]], ['2026-11-01', [[225, 5]]])).map((x) => x.date), ['2026-11-01', '2026-11-08']); // oldest first
});

test('a lift that keeps getting better is fine, whichever way it improves', () => {
  const weight = O.overloadCheck(hist(['2026-11-01', [[225, 5]]], ['2026-11-08', [[230, 5]]], ['2026-11-15', [[235, 5]]], ['2026-11-22', [[240, 4]]]));
  assert.equal(weight.status, 'ok'); assert.equal(weight.streak, 0);
  const reps = O.overloadCheck(hist(['2026-11-01', [[225, 5]]], ['2026-11-08', [[225, 5]]], ['2026-11-15', [[225, 5]]], ['2026-11-22', [[225, 6]]]));
  assert.equal(reps.status, 'ok'); assert.equal(reps.since, '2026-11-22');
  // not enough history to judge
  assert.equal(O.overloadCheck(hist(['2026-11-01', [[225, 5]]], ['2026-11-08', [[225, 5]]])).status, 'new');
  assert.equal(O.overloadCheck(undefined).status, 'new');
});

test('three sessions over two weeks without a new best is flagged, with a next step', () => {
  const stuck = O.overloadCheck(hist(['2026-11-01', [[225, 6]]], ['2026-11-08', [[225, 5]]], ['2026-11-15', [[225, 6]]], ['2026-11-22', [[225, 5], [225, 5]]]), { repMax: 8, step: 5 });
  assert.equal(stuck.status, 'stalled'); assert.equal(stuck.streak, 3); assert.equal(stuck.since, '2026-11-01');
  assert.deepEqual([stuck.best.top, stuck.best.repsAtTop, stuck.last.top, stuck.last.repsAtTop], [225, 6, 225, 5]);
  assert.equal(stuck.suggestion, 'Aim for 6 reps at 225 lb next time.');
  // more sets alone (more total work) is not progress
  const moreSets = O.overloadCheck(hist(['2026-11-01', [[225, 6]]], ['2026-11-08', [[225, 6], [225, 6]]], ['2026-11-15', [[225, 6], [225, 6], [225, 6]]], ['2026-11-22', [[225, 6], [225, 6], [225, 6], [225, 6]]]), { repMax: 6, step: 10 });
  assert.equal(moreSets.status, 'stalled'); assert.equal(moreSets.suggestion, 'You are at the top of the rep range: try 235 lb next time.');
  assert.ok(moreSets.series[3].work > moreSets.series[0].work);
  // the same three sessions inside 10 days is too soon to call
  assert.equal(O.overloadCheck(hist(['2026-11-01', [[225, 6]]], ['2026-11-04', [[225, 6]]], ['2026-11-07', [[225, 6]]], ['2026-11-10', [[225, 6]]])).status, 'ok');
  // five or more in a row: suggest a lighter week or a swap
  const long = O.overloadCheck(hist(...['01', '05', '09', '13', '17', '21'].map((d) => [`2026-11-${d}`, [[225, 6]]])));
  assert.equal(long.streak, 5); assert.ok(/lighter week, or swap/.test(long.suggestion));
});

test('a real drop is flagged, and on a cut only a drop is flagged', () => {
  const rows = [['2026-11-01', [[225, 6]]], ['2026-11-08', [[225, 6]]], ['2026-11-15', [[215, 5]]], ['2026-11-22', [[205, 5]]]];
  const drop = O.overloadCheck(hist(...rows));
  assert.equal(drop.status, 'dropping'); assert.ok(/lighter week/.test(drop.suggestion));
  assert.equal(O.overloadCheck(hist(...rows), { phase: 'cut' }).status, 'dropping');
  const holding = [['2026-11-01', [[225, 6]]], ['2026-11-08', [[225, 6]]], ['2026-11-15', [[225, 5]]], ['2026-11-22', [[225, 6]]]];
  assert.equal(O.overloadCheck(hist(...holding)).status, 'stalled');
  assert.equal(O.overloadCheck(hist(...holding), { phase: 'cut' }).status, 'ok'); // holding strength on a cut is the goal
});

test('the list for Today: only stuck lifts, drops first, then the longest stall', () => {
  const h = {
    Bench: hist(['2026-11-01', [[225, 6]]], ['2026-11-08', [[225, 6]]], ['2026-11-15', [[225, 6]]], ['2026-11-22', [[225, 6]]]),
    Squat: hist(['2026-11-01', [[315, 5]]], ['2026-11-08', [[320, 5]]], ['2026-11-15', [[325, 5]]]),
    Row: hist(['2026-11-01', [[185, 10]]], ['2026-11-08', [[185, 10]]], ['2026-11-15', [[165, 8]]], ['2026-11-22', [[160, 8]]]),
  };
  const flags = O.overloadFlags([{ name: 'Bench' }, { name: 'Squat' }, { name: 'Row' }, { name: 'Never Logged' }], h, 'recomp');
  assert.deepEqual(flags.map((f) => [f.name, f.status]), [['Row', 'dropping'], ['Bench', 'stalled']]);
  assert.deepEqual(O.overloadFlags([], h, 'recomp'), []); assert.deepEqual(O.overloadFlags(null, null, 'recomp'), []);
});

console.log(`\n${n} overload tests passed`);
