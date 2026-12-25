// Tests for the weight box wording and the "logged both dumbbells" finder.
// The pure code lives in src/App.jsx between the WEIGHT WORDS markers. Run with: npm test
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const src = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
const cut = (a, b) => { const i = src.indexOf(a), j = src.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return src.slice(i, j); };
const W = new Function(`${cut('// >>> OVERLOAD', '// <<< OVERLOAD')}\n${cut('// >>> WEIGHT WORDS', '// <<< WEIGHT WORDS')}\n${cut('const EXERCISE_ROWS = [', '\n];')}\n];
const words = (ex) => { const e = typeof ex === 'string' ? { name: ex } : ex; return weightWords(e, EXERCISE_ROWS.find((r) => r[0] === e.name)?.[2], overloadOneSide(e)); };
return { words, weightDoubleScan, weightSwap, EXERCISE_ROWS };`)();
const head = (ex) => W.words(ex).head;
let n = 0;
const test = (name, fn) => { fn(); n++; console.log(`ok ${n} - ${name}`); };
const log = (...rows) => rows.map(([date, weights, name = 'DB Lateral Raises']) => ({ date, entry: { sets: { [name]: weights.map((w) => ({ weight: String(w), reps: '12' })) }, completed: {} } }));
const scan = (l) => W.weightDoubleScan(l, (x) => W.words(x).kind === 'db');

test('the header says what to enter for each kind of equipment', () => {
  assert.equal(head('DB Lateral Raises'), 'lb per dumbbell');
  assert.equal(head('One-Arm DB Row'), 'lb (the one dumbbell)');
  assert.equal(head('Goblet Squat'), 'lb per dumbbell');
  assert.equal(head('Back Squat'), 'lb total (bar + plates)');
  assert.equal(head('Cable Lateral Raises'), 'lb on the stack');
  assert.equal(head('Cable Fly'), 'lb per stack');
  assert.equal(head('Leg Press'), 'lb of plates, total');
  assert.equal(head('Pull-Ups'), 'added lb (0 = bodyweight)');
  assert.equal(head('Assisted Pull-Ups'), 'lb of help');
  for (const b of ['EZ-Bar Curl', 'Trap Bar Deadlift', 'Safety Bar Squat']) assert.equal(head(b), 'lb total (bar + plates)');
  assert.equal(head('Kettlebell Swing'), 'lb per bell');
});
test('one leg at a time with two dumbbells is still per dumbbell', () => {
  assert.equal(head({ name: 'Reverse Lunges', reps: '10 each' }), 'lb per dumbbell');
  assert.equal(head({ name: 'Bulgarian Split Squat', reps: '8 per leg', oneArm: true }), 'lb per dumbbell');
});
test('names outside the library are guessed, and your own choice wins', () => {
  assert.equal(head('DB Shoulder Press (seated)'), 'lb per dumbbell');
  assert.equal(head('Paused Barbell Bench'), 'lb total (bar + plates)');
  assert.equal(head('Plate-Loaded Row'), 'lb of plates, total');
  assert.equal(head('Something Odd'), 'lb');
  assert.equal(head({ name: 'Leg Press', equip: 'stack' }), 'lb on the stack');
  assert.equal(head({ name: 'Leg Press', equip: 'nonsense' }), 'lb of plates, total');
});
test('the sled is asked about once and then counted', () => {
  assert.equal(W.words('Leg Press').sledAsk, true);
  assert.equal(W.words({ name: 'Leg Press', sled: false }).sledAsk, false);
  assert.equal(head({ name: 'Leg Press', sled: true }), 'lb total (plates + sled)');
  assert.equal(W.words('Back Squat').sledAsk, false);
});
test('every lift with weight in the library gets a header', () => {
  for (const r of W.EXERCISE_ROWS) assert.ok(head(r[0]).length <= 26, r[0]);
});
test('sessions at twice the usual weight are found, only those sets', () => {
  const f = scan(log(['2026-11-01', [20, 20, 20]], ['2026-11-05', [40, 40, 40]], ['2026-11-09', [20, 20, 25]]));
  assert.equal(f.length, 1); assert.equal(f[0].name, 'DB Lateral Raises'); assert.equal(f[0].count, 3);
  assert.deepEqual(f[0].sessions.map((s) => s.date), ['2026-11-05']);
  assert.deepEqual(f[0].sessions[0].sets[0], { i: 0, from: 40, to: 20, reps: '12' });
});
test('a run logged as both dumbbells is found whole, not just the last one', () => {
  const f = scan(log(['2026-09-01', [40]], ['2026-09-20', [40]], ['2026-10-10', [40]], ['2026-10-20', [20]], ['2026-10-27', [20]]));
  assert.deepEqual(f[0].sessions.map((s) => s.date), ['2026-09-01', '2026-09-20', '2026-10-10']);
});
test('real progress is not flagged', () => {
  assert.deepEqual(scan(log(['2026-11-01', [20]], ['2026-11-05', [25]], ['2026-11-09', [25]], ['2026-11-13', [30]])), []);
  assert.deepEqual(scan(log(['2026-11-01', [20]], ['2026-11-05', [25]], ['2026-11-09', [30]], ['2026-11-13', [35]], ['2026-11-17', [40]])), []);
  assert.deepEqual(scan(log(['2026-05-01', [20]], ['2026-11-13', [40]])), []); // months apart
});
test('only lifts with two dumbbells are looked at', () => {
  assert.deepEqual(scan(log(['2026-11-01', [100], 'Back Squat'], ['2026-11-05', [200], 'Back Squat'])), []);
  assert.deepEqual(scan(log(['2026-11-01', [40], 'Goblet Squat'], ['2026-11-05', [80], 'Goblet Squat'])), []);
});
test('halving and undo touch only the listed sets, and never an edit made since', () => {
  const entry = { sets: { 'DB Lateral Raises': [{ weight: '40', reps: '12' }, { weight: '45', reps: '10' }], Dips: [{ weight: '40', reps: '8' }] }, completed: { Dips: true } };
  const ch = [{ name: 'DB Lateral Raises', i: 0, from: 40, to: 20 }, { name: 'DB Lateral Raises', i: 1, from: 45, to: 22.5 }];
  const a = W.weightSwap(entry, ch); assert.equal(a.n, 2);
  assert.deepEqual(a.entry.sets['DB Lateral Raises'].map((x) => x.weight), ['20', '22.5']); assert.equal(a.entry.sets.Dips[0].weight, '40');
  assert.deepEqual(W.weightSwap(a.entry, ch, true).entry, entry);
  a.entry.sets['DB Lateral Raises'][0].weight = '25';
  const u = W.weightSwap(a.entry, ch, true); assert.equal(u.n, 1); assert.equal(u.entry.sets['DB Lateral Raises'][0].weight, '25');
  assert.equal(W.weightSwap({ 'DB Lateral Raises': [{ weight: '40' }] }, ch.slice(0, 1)).entry['DB Lateral Raises'][0].weight, '20'); // older flat logs
});
console.log(`\n${n} weight-words tests passed`);
