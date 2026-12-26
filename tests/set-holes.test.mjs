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
