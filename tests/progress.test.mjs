// Tests for the Progress tab's Overview. The pure code lives in src/App.jsx
// between the PROGRESS OVERVIEW markers. Run with: npm test
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const src = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
const a = src.indexOf('// >>> PROGRESS OVERVIEW'), b = src.indexOf('// <<< PROGRESS OVERVIEW');
assert.ok(a >= 0 && b > a, 'could not find the PROGRESS OVERVIEW block');
const P = new Function(`${src.slice(a, b)}\nreturn { PROG, progDays, progSeries, progChange, progTrend, progGoal, progAgo, progChart, progPhotoPick, PHOTO_FOLDERS_DEFAULT, photoFoldersClean, photoAnglesClean, photoFolderOf, photoFolderId, photoKey, photoFolderStats };`)();

let n = 0;
const test = (name, fn) => { fn(); n++; console.log(`ok ${n} - ${name}`); };
const add = (iso, d) => new Date(Date.parse(`${iso}T12:00:00Z`) + d * 86400000).toISOString().slice(0, 10);
const goals = { baseline: 227.4, target: 200, weeklyLossMin: 1.0, weeklyLossMax: 1.5 };
const line = (start, perWeek, days, from = '2026-11-10') => days.map((d) => ({ date: add(from, d), value: start + (perWeek / 7) * d }));

test('readings: one a day, weigh-in over scan, text numbers read, junk dropped', () => {
  const s = P.progSeries(
    [{ date: '2026-12-01', weight: '224.5' }, { date: '2026-12-03', weight: 224 }, { date: 'soon', weight: 220 }, { date: '2026-12-04', weight: '' }, null],
    [{ date: '2026-11-20', weight: 227.4 }, { date: '2026-12-01', weight: 225 }], 'weight');
  assert.deepEqual(s.map((x) => [x.date, x.value, x.from]), [['2026-11-20', 227.4, 'scan'], ['2026-12-01', 224.5, 'log'], ['2026-12-03', 224, 'log']]);
  assert.deepEqual(P.progSeries(null, undefined, 'weight'), []);
  assert.equal(P.progChange([]), null);
  assert.deepEqual(P.progChange(s), { first: 227.4, last: 224, delta: -3.4, since: '2026-11-20', at: '2026-12-03', n: 3 });
});

test('trend: needs 3 readings over a week inside 4 weeks, then gives lb a week', () => {
  const t = '2026-12-08';
  assert.equal(P.progTrend([], t).ready, false);
  assert.equal(P.progTrend(line(225, -1, [20, 24]), t).ready, false, 'two readings');
  assert.equal(P.progTrend(line(225, -1, [24, 26, 28]), t).ready, false, 'three readings inside four days');
  const ok = P.progTrend(line(225, -1.2, [-6, 2, 9, 16, 28]), t);
  assert.ok(ok.ready); assert.equal(ok.perWeek, -1.2); assert.equal(ok.n, 4, 'the reading 26 days old counts, 34 days old does not');
  assert.equal(P.progTrend(line(225, -1, [0, 3, 6]), t).ready, false, 'old readings only');
});

test('goal: percent, pace words and a date', () => {
  const t = '2026-12-08', addFn = add;
  const mk = (perWeek) => ({ ready: true, perWeek });
  const g = P.progGoal(goals, 220.4, mk(-1.2), t, addFn);
  assert.equal(g.pct, 26); assert.equal(g.toGo, 20.4); assert.equal(g.pace, 'on'); assert.equal(g.toward, 1.2);
  assert.equal(g.eta, add(t, Math.round((20.4 / 1.2) * 7)));
  assert.equal(P.progGoal(goals, 220, mk(-0.5), t, addFn).pace, 'slow');
  assert.equal(P.progGoal(goals, 220, mk(-2.2), t, addFn).pace, 'fast');
  const flat = P.progGoal(goals, 220, mk(-0.05), t, addFn); assert.equal(flat.pace, 'flat'); assert.equal(flat.eta, null);
  const away = P.progGoal(goals, 220, mk(0.6), t, addFn); assert.equal(away.pace, 'away'); assert.equal(away.eta, null);
  const wait = P.progGoal(goals, 220, { ready: false, n: 1 }, t, addFn); assert.equal(wait.pace, null); assert.equal(wait.pct, 27);
  const done = P.progGoal(goals, 199, mk(-1), t, addFn); assert.ok(done.reached); assert.equal(done.toGo, 0); assert.equal(done.pct, 100); assert.equal(done.pace, null);
  assert.equal(P.progGoal(goals, 0, null, t, addFn).pct, 0, 'no weigh-in yet starts at the baseline');
  assert.equal(P.progGoal(goals, 230, null, t, addFn).pct, 0, 'above the baseline is not negative');
  assert.equal(P.progGoal({ baseline: 200, target: 200 }, 200, null, t), null);
  assert.equal(P.progGoal({}, 200, null, t), null);
  // gaining toward a higher target: the goal pace range does not apply
  const up = P.progGoal({ baseline: 180, target: 190, weeklyLossMin: 1, weeklyLossMax: 1.5 }, 184, mk(0.4), t, addFn);
  assert.equal(up.losing, false); assert.equal(up.pct, 40); assert.equal(up.pace, 'on'); assert.equal(up.lo, 0);
  assert.equal(P.progGoal({ baseline: 180, target: 190 }, 184, mk(-0.4), t, addFn).pace, 'away');
});

test('how long ago, in words', () => {
  const t = '2026-12-08';
  assert.equal(P.progAgo('2026-12-08', t), 'today'); assert.equal(P.progAgo('2026-12-07', t), 'yesterday');
  assert.equal(P.progAgo('2026-12-05', t), '3 days ago'); assert.equal(P.progAgo('2026-11-17', t), '3 weeks ago');
  assert.equal(P.progAgo('2026-08-08', t), '4 months ago'); assert.equal(P.progAgo('', t), ''); assert.equal(P.progAgo('2026-12-20', t), 'today');
});

test('chart: placed by date, padded, with a fitted line', () => {
  const t = '2026-12-08';
  assert.equal(P.progChart([], t), null);
  const one = P.progChart([{ date: '2026-12-01', value: 224 }], t); assert.equal(one.pts[0].x, 0.5); assert.equal(one.fit, null);
  const c = P.progChart([{ date: '2026-11-08', value: 228 }, { date: '2026-11-10', value: 227 }, { date: '2026-12-08', value: 222 }], t);
  assert.equal(c.pts[0].x, 0); assert.equal(c.pts[2].x, 1); assert.ok(Math.abs(c.pts[1].x - 2 / 30) < 1e-9, 'two days into a thirty day span');
  assert.ok(c.pts.every((q) => q.y > 0 && q.y < 1)); assert.ok(c.pts[0].y > c.pts[2].y, 'a lower weight sits lower');
  assert.ok(c.fit && c.fit[0] > c.fit[1], 'the line slopes down');
  assert.equal(c.lo, 222); assert.equal(c.hi, 228); assert.equal(c.from, '2026-11-08'); assert.equal(c.to, '2026-12-08');
  const recent = P.progChart([{ date: '2026-09-01', value: 235 }, { date: '2026-11-20', value: 227 }, { date: '2026-12-08', value: 222 }], t, 30);
  assert.equal(recent.pts.length, 2); assert.equal(recent.hi, 227);
  const flat = P.progChart([{ date: '2026-12-01', value: 224 }, { date: '2026-12-05', value: 224 }, { date: '2026-12-08', value: 224 }], t);
  assert.ok(flat.pts.every((q) => q.y === 0.5), 'the same weight every time sits in the middle');
});

test('photos: the first and latest front photo, picked from their keys', () => {
  assert.equal(P.progPhotoPick([]), null); assert.equal(P.progPhotoPick(['photo:odd']), null);
  const k = ['photo:2026-11-01-front-5', 'photo:2026-11-01-side-6', 'photo:2026-11-20-front-7', 'photo:2026-12-05-back-9', 'photo:2026-12-04-front-8'];
  const pk = P.progPhotoPick(k);
  assert.equal(pk.first.key, 'photo:2026-11-01-front-5'); assert.equal(pk.last.key, 'photo:2026-12-04-front-8'); assert.equal(pk.total, 5);
  const one = P.progPhotoPick(['photo:2026-11-01-front-5', 'photo:2026-11-01-front-9']); assert.equal(one.last, null, 'two photos on one day are not a before and after');
  const side = P.progPhotoPick(['photo:2026-11-01-side-5', 'photo:2026-11-09-back-6', 'photo:2026-11-20-side-7']);
  assert.equal(side.first.angle, 'side'); assert.equal(side.last.key, 'photo:2026-11-20-side-7', 'with no front photos it compares like with like');
});


test('photo folders: defaults, cleaning, physique always first and kept', () => {
  const d = P.photoFoldersClean(null);
  assert.deepEqual(d.map((f) => f.id), ['physique', 'hairline', 'beard', 'posture']);
  d[0].angles.push('x');
  assert.deepEqual(P.PHOTO_FOLDERS_DEFAULT[0].angles, ['front', 'side', 'back'], 'defaults are copied, not shared');
  const c = P.photoFoldersClean([{ id: 'beard', name: ' Beard ', angles: ['Front', 'front', ' LEFT ', ''] }, { id: 'beard', name: 'Again' }, { id: 'Bad Id', name: 'x' }, { id: 'skin', name: '' }, { id: 'arms', name: 'Arms', angles: [] }]);
  assert.deepEqual(c, [{ id: 'physique', name: 'Physique', angles: ['front', 'side', 'back'] }, { id: 'beard', name: 'Beard', angles: ['front', 'left'] }, { id: 'arms', name: 'Arms', angles: ['front'] }]);
  const moved = P.photoFoldersClean([{ id: 'beard', name: 'Beard', angles: ['front'] }, { id: 'physique', name: 'Body', angles: ['front'] }]);
  assert.deepEqual(moved.map((f) => f.id), ['physique', 'beard']);
  assert.equal(moved[0].name, 'Body', 'a renamed physique keeps its name');
  assert.equal(P.photoAnglesClean(['a', 'b', 'c', 'd', 'e', 'f', 'g']).length, 6);
  assert.deepEqual(P.photoFoldersClean([]).map((f) => f.id), ['physique'], 'an empty saved list keeps physique only');
});

test('photo folders: ids, keys and which folder a photo is in', () => {
  assert.equal(P.photoFolderId('My Skin!', [{ id: 'myskin' }, { id: 'myskin2' }]), 'myskin3');
  assert.equal(P.photoFolderId('!!!', []), 'folder');
  assert.equal(P.photoFolderOf({ date: '2026-12-01' }), 'physique', 'old photos are physique');
  assert.equal(P.photoFolderOf({ folder: 'beard' }), 'beard');
  assert.equal(P.photoKey('physique', '2026-12-10', 'side', 5), 'photo:2026-12-10-side-5');
  const k = P.photoKey('hairline', '2026-12-10', 'top', 5);
  assert.equal(k, 'photo:f-hairline-2026-12-10-5');
  const pick = P.progPhotoPick(['photo:2026-11-01-front-1', k, P.photoKey('beard', '2026-12-11', 'front', 6), 'photo:2026-12-05-front-2']);
  assert.equal(pick.total, 2, 'Overview only counts physique photos');
  assert.equal(pick.last.date, '2026-12-05');
  const st = P.photoFolderStats([{ date: '2026-12-03' }, { date: '2026-11-01', folder: 'beard' }, { date: '2026-12-09', folder: 'beard' }]);
  assert.deepEqual(st, { physique: { n: 1, first: '2026-12-03', last: '2026-12-03' }, beard: { n: 2, first: '2026-11-01', last: '2026-12-09' } });
});

console.log(`\n${n} progress tests passed`);
