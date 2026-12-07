// Tests for lift notes. The pure code lives in src/App.jsx between the
// LIFT NOTES markers. Run with: npm test
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const src = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
const a = src.indexOf('// >>> LIFT NOTES'), b = src.indexOf('// <<< LIFT NOTES');
assert.ok(a >= 0 && b > a, 'could not find the LIFT NOTES block');
const N = new Function(`${src.slice(a, b)}\nreturn { LIFT_NOTE_MAX, liftNoteClean, liftNotesClean, liftNotesAdd, liftNotesRemove, liftNotesFor };`)();

let n = 0;
const test = (name, fn) => { fn(); n++; console.log(`ok ${n} - ${name}`); };

test('a note needs text; kind defaults to tip; bad links and dates are dropped', () => {
  assert.equal(N.liftNoteClean({ text: '   ' }), null);
  const x = N.liftNoteClean({ id: 'a', text: ' Pause at the bottom ', kind: 'weird', added: 'nope', src: 'javascript:alert(1)' });
  assert.deepEqual(x, { id: 'a', kind: 'tip', text: 'Pause at the bottom', added: '' });
  assert.equal(N.liftNoteClean({ text: 'x'.repeat(900) }).text.length, N.LIFT_NOTE_MAX);
  assert.equal(N.liftNoteClean({ text: 'Go up to 185', kind: 'next', added: '2026-12-06' }).kind, 'next');
});

test('cleaning stored notes drops empty lifts and junk', () => {
  assert.deepEqual(N.liftNotesClean(null), {});
  assert.deepEqual(N.liftNotesClean([1, 2]), {});
  assert.deepEqual(N.liftNotesClean({ 'Back Squat': [{ id: 'a', text: 'Brace' }, { text: '' }], 'Dips': [] }), { 'Back Squat': [{ id: 'a', kind: 'tip', text: 'Brace', added: '' }] });
});

test('adding and removing; removing the last note drops the lift', () => {
  let all = {};
  all = N.liftNotesAdd(all, 'Calf Raises', { id: 'a', kind: 'next', text: 'Try 5 more lb' });
  all = N.liftNotesAdd(all, 'Calf Raises', { id: 'b', kind: 'tip', text: 'Bottom half only' });
  assert.equal(all['Calf Raises'].length, 2);
  assert.equal(N.liftNotesAdd(all, 'Calf Raises', { text: '' }), all);
  assert.equal(N.liftNotesAdd(all, '', { text: 'x' }), all);
  all = N.liftNotesRemove(all, 'Calf Raises', 'a');
  assert.deepEqual(all['Calf Raises'].map((x) => x.id), ['b']);
  all = N.liftNotesRemove(all, 'Calf Raises', 'b');
  assert.ok(!('Calf Raises' in all));
});

test('a study is added once per lift', () => {
  const study = { kind: 'tip', text: 'Bottom-half calf raises grew the calf more.', src: 'https://doi.org/10.1519/JSC.0000000000004460', who: 'Kassiano et al., 2023' };
  let all = N.liftNotesAdd({}, 'Calf Raises', study);
  assert.equal(all['Calf Raises'][0].who, 'Kassiano et al., 2023');
  assert.equal(N.liftNotesAdd(all, 'Calf Raises', study), all);
  all = N.liftNotesAdd(all, 'Seated Calf Raise', study);
  assert.equal(all['Seated Calf Raise'].length, 1);
});

test('next-time notes come first, newest first; then tips in order', () => {
  let all = {};
  for (const [id, kind] of [['t1', 'tip'], ['n1', 'next'], ['t2', 'tip'], ['n2', 'next']]) all = N.liftNotesAdd(all, 'Deadlift', { id, kind, text: id });
  assert.deepEqual(N.liftNotesFor(all, 'Deadlift').map((x) => x.id), ['n2', 'n1', 't1', 't2']);
  assert.deepEqual(N.liftNotesFor(all, 'Nothing'), []);
});

console.log(`\n${n} lift note tests passed`);
