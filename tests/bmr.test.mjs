// Unit tests for the Settings → BMR Calculator maths. The pure block lives in
// src/App.jsx between the BMR CALCULATOR markers. Run with: npm test
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const src = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
const a = src.indexOf('// >>> BMR CALCULATOR'), b = src.indexOf('// <<< BMR CALCULATOR');
assert.ok(a >= 0 && b > a, 'could not find the BMR CALCULATOR block');
const { bmrCalc, bmrNormalize } = new Function(`${src.slice(a, b)}\nreturn { bmrCalc, bmrNormalize };`)();

let n = 0;
const test = (name, fn) => { fn(); n++; console.log(`ok ${n} - ${name}`); };
const kcal = (r, id) => r.results.find((x) => x.id === id).kcal;

test('metric inputs match the published formulas', () => {
  const r = bmrCalc({ units: 'metric', sex: 'male', age: '30', weight: '80', heightCm: '180', bf: '15' });
  assert.equal(kcal(r, 'mifflin'), 1780);    // 800 + 1125 - 150 + 5
  assert.equal(kcal(r, 'harris'), 1854);     // 88.362 + 1071.76 + 863.82 - 170.31
  assert.equal(kcal(r, 'katch'), 1839);      // 370 + 21.6 * 68
  assert.equal(kcal(r, 'cunningham'), 1996); // 500 + 22 * 68
});

test('female constants are used', () => {
  const r = bmrCalc({ units: 'metric', sex: 'female', age: '30', weight: '60', heightCm: '165' });
  assert.equal(kcal(r, 'mifflin'), 1320);    // 600 + 1031.25 - 150 - 161
  assert.equal(kcal(r, 'harris'), 1384);     // 447.593 + 554.82 + 511.17 - 129.9
});

test('pounds, feet and inches convert before the maths', () => {
  const v = bmrNormalize({ units: 'us', weight: '220.462', heightFt: '5', heightIn: '11' });
  assert.ok(Math.abs(v.weight - 100) < 0.001);
  assert.ok(Math.abs(v.height - 180.34) < 0.001);
  const us = bmrCalc({ units: 'us', sex: 'male', age: '30', weight: '176.37', heightFt: '5', heightIn: '10.866', bf: '15' });
  assert.equal(kcal(us, 'mifflin'), 1780);
  assert.equal(kcal(us, 'katch'), 1839);
});

test('each formula says what it still needs', () => {
  const r = bmrCalc({ units: 'us', weight: '200', bf: '20' });
  assert.ok(kcal(r, 'katch') > 0 && kcal(r, 'cunningham') > 0);
  assert.equal(kcal(r, 'mifflin'), null);
  assert.deepEqual(r.results.find((x) => x.id === 'mifflin').missing, ['sex', 'age', 'height']);
  assert.equal(r.best.id, 'katch');
});

test('best fit falls back to Mifflin-St Jeor without body fat', () => {
  const r = bmrCalc({ units: 'us', sex: 'male', age: '25', weight: '200', heightFt: '6', heightIn: '0' });
  assert.equal(r.best.id, 'mifflin');
  assert.deepEqual(r.results.find((x) => x.id === 'katch').missing, ['body fat %']);
});

test('empty or out-of-range entries are ignored, not calculated', () => {
  assert.equal(bmrCalc({}).best, null);
  const r = bmrCalc({ units: 'us', sex: 'male', age: '300', weight: '5', heightFt: '0', heightIn: '3', bf: '90' });
  assert.deepEqual(r.values, { sex: 'male', age: null, weight: null, height: null, bf: null });
  assert.equal(r.best, null);
});

console.log(`\n${n} BMR tests passed`);
