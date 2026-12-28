// A skipped set must never be saved or read back as null.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const src = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
const block = src.split('// >>> SET HOLES')[1].split('// <<< SET HOLES')[0];
const { fillSetHoles, healWorkout } = new Function(block + '; return { fillSetHoles, healWorkout };')();

const sparse = []; sparse[2] = { weight: '40', reps: '8' };
const full = fillSetHoles(sparse);
assert.equal(full.length, 3);
assert.deepEqual(full[0], { weight: '', reps: '' });
assert.deepEqual(full[2], { weight: '40', reps: '8' });
assert.ok(!JSON.stringify(full).includes('null'));

const saved = { sets: { Curl: [null, { weight: '20', reps: '10' }], Row: [{ weight: '90', reps: '8' }] }, completed: { Curl: true } };
const healed = healWorkout(saved);
assert.deepEqual(healed.sets.Curl[0], { weight: '', reps: '' });
assert.deepEqual(healed.sets.Curl[1], { weight: '20', reps: '10' });
assert.deepEqual(healed.sets.Row, saved.sets.Row);
assert.deepEqual(healed.completed, saved.completed);

const fine = { sets: { Row: [{ weight: '90', reps: '8' }] } };
assert.equal(healWorkout(fine), fine);
assert.equal(healWorkout(null), null);
assert.deepEqual(healWorkout({ completed: {} }), { completed: {} });
console.log('set holes ok');

// ---- Left and right logged apart ----
{
  const part = (n) => src.split('// >>> ' + n)[1].split('\n').slice(1).join('\n').split('// <<< ' + n)[0];
  const { setSide, setWrite, setLogged, setText, overloadSession } = new Function(part('OVERLOAD') + part('SET SIDES') + '; return { setSide, setWrite, setLogged, setText, overloadSession };')();
  const run = (set, ...w) => w.reduce((s, [f, v]) => setWrite(s, f, v), set);
  // The right side picks up the left's weight; reps are never copied.
  let s = run(undefined, ['l.weight', '2'], ['l.weight', '20'], ['l.reps', '12']);
  assert.deepEqual(setSide(s, 'r'), { weight: '20', reps: '' });
  assert.equal(setLogged(s), false); // no rest timer after the first arm
  assert.equal(s.reps, '12');
  s = run(s, ['r.reps', '10']);
  assert.equal(setLogged(s), true);
  assert.deepEqual([s.weight, s.reps], ['20', '10']); // the weaker arm is the set
  assert.equal(setText(s), '20×12 L / 10 R');
  // Right arm first works the same way.
  assert.deepEqual(setSide(run(undefined, ['r.weight', '15']), 'l'), { weight: '15', reps: '' });
  // Different weights: the lighter arm is the set, and a finished arm keeps its weight.
  const d = run(s, ['r.weight', '15']);
  assert.deepEqual([d.weight, d.reps, d.l.weight], ['15', '10', '20']);
  assert.equal(setText(d), '20×12 L / 15×10 R');
  // Older sets have no sides: both arms show the same numbers and nothing is lost on edit.
  const old = { weight: '20', reps: '12' };
  assert.deepEqual(setSide(old, 'l'), old); assert.deepEqual(setSide(old, 'r'), old);
  assert.equal(setText(old), '20×12');
  assert.deepEqual(setWrite(old, 'r.reps', '11'), { weight: '20', reps: '11', l: { weight: '20', reps: '12' }, r: { weight: '20', reps: '11' } });
  // Typing one number for both clears the sides.
  assert.deepEqual(setWrite(s, 'reps', '9'), { weight: '20', reps: '9' });
  // Total work adds up what each arm did; an older set still counts twice.
  assert.equal(overloadSession({ date: '2026-12-01', sets: [s] }, { oneSide: true }).work, 440);
  assert.equal(overloadSession({ date: '2026-12-01', sets: [old] }, { oneSide: true }).work, 480);
  assert.equal(overloadSession({ date: '2026-12-01', sets: [s] }, { oneSide: true }).repsAtTop, 10);
}
