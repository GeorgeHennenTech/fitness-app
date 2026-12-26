// The symptom log: the server (api/_symptoms.js through api/weekly-review.js) against a small in-memory
// Redis, and the app's side (the SYMPTOM LOG block in src/App.jsx). Run with: npm test
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
process.env.KV_REST_API_URL = 'http://db.test'; process.env.KV_REST_API_TOKEN = 't';
const db = new Map(); const clock = Date.parse('2027-03-02T03:00:00Z'); Date.now = () => clock;
const h = (k) => { if (!db.has(k)) db.set(k, new Map()); return db.get(k); };
// Only these commands: an EXPIRE would throw, so the log can't get a time limit by accident.
const cmds = {
  HGET: (k, f) => db.get(k)?.get(f) ?? null, HSETNX: (k, f, v) => { if (h(k).has(f)) return 0; h(k).set(f, v); return 1; },
  HSET: (k, ...fv) => { for (let i = 0; i < fv.length; i += 2) h(k).set(fv[i], fv[i + 1]); return fv.length / 2; },
  HDEL: (k, ...fs) => fs.filter((f) => db.get(k)?.delete(f)).length, HGETALL: (k) => [...(db.get(k) || [])].flat(), HLEN: (k) => db.get(k)?.size || 0, DEL: (k) => Number(db.delete(k)),
};
globalThis.fetch = async (u, o) => { const [c, ...a] = JSON.parse(o.body); return { ok: true, status: 200, json: async () => ({ result: cmds[c](...a) }) }; };
const { default: handler } = await import('../api/weekly-review.js');
const res = () => ({ headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } });
const post = async (body) => { const r = res(); await handler({ method: 'POST', query: {}, body }, r); return r; };
const get = async (id, days) => { const r = res(); await handler({ method: 'GET', query: { symptoms: id, ...(days ? { days } : {}) } }, r); return r; };
const src = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
const S = new Function(`${src.slice(src.indexOf('// >>> SYMPTOM LOG'), src.indexOf('// <<< SYMPTOM LOG'))}\nreturn { symptomsToCheckins, symptomsAverages };`)();
const ID = 'a'.repeat(32), ID2 = 'b'.repeat(32), D = '2027-03-01';
const start = (id = ID) => post({ symptomLog: { id, on: true, start: '2027-02-01' } });
const rate = (metric, value, x = {}) => post({ symptom: { id: ID, date: D, metric, value, ...x } });
let n = 0; const test = async (name, fn) => { db.clear(); await fn(); n++; console.log(`ok ${n} - ${name}`); };

await test('a rating is saved, changed and cleared, and never cached', async () => {
  await start(); assert.equal((await rate('one', 4, { label: 'First' })).code, 200); await rate('one', 0); await rate('sleep', 7.5);
  const r = await get(ID); assert.match(r.headers['Cache-Control'], /no-store/);
  assert.deepEqual(r.body, { days: [{ date: D, one: 0, sleep: 7.5 }], labels: { one: 'First' }, start: '2027-02-01' });
  await rate('one', null); assert.deepEqual((await get(ID)).body.days, [{ date: D, sleep: 7.5 }]);
});
await test('an address the app did not make is refused', async () => {
  await start(); assert.equal((await get(ID2)).code, 404); assert.equal((await get('nope')).code, 404);
  assert.equal((await rate('one', 3, { id: ID2 })).code, 404); assert.equal((await rate('one', 3, { id: 'x' })).code, 404);
  assert.equal((await post({ symptomLog: { id: ID2, set: [{ date: D, metric: 'sleep', value: 7 }] } })).code, 404); assert.equal(db.size, 1);
  assert.equal((await post({ symptomLog: { id: 'x', on: true, start: D } })).code, 400);
});
await test('wrong ratings are refused', async () => {
  await start();
  for (const [m, v] of [['one', 11], ['one', -1], ['one', '4'], ['one', 1.2], ['one', undefined], ['sleep', 16.5], ['_start', 1], ['a|b', 1], ['', 1]]) assert.equal((await rate(m, v)).code, 400, `${m} ${v}`);
  for (const date of ['2027-02-30', '2027-03-04', 'today', undefined]) assert.equal((await rate('one', 1, { date })).code, 400, String(date));
  assert.equal((await post({ symptomLog: { id: ID, set: [{ date: D, metric: 'sleep', value: 7 }, { date: D, metric: 'one', value: 99 }] } })).code, 400);
  assert.deepEqual((await get(ID)).body.days, []);
});
await test('days come oldest first, and only as many as asked for', async () => {
  await start(); for (const date of ['2027-03-01', '2027-02-10', '2027-02-27']) await rate('one', 5, { date });
  assert.deepEqual((await get(ID)).body.days.map((d) => d.date), ['2027-02-10', '2027-02-27', '2027-03-01']); assert.equal((await get(ID, 7)).body.days.length, 2);
});
await test('turning on twice keeps the log; off deletes it', async () => {
  await start(); await rate('one', 5); await post({ symptomLog: { id: ID, on: true, start: D } });
  assert.equal((await get(ID)).body.start, '2027-02-01'); assert.equal((await get(ID)).body.days.length, 1);
  await post({ symptomLog: { id: ID, off: true } }); assert.equal((await get(ID)).code, 404); assert.equal(db.size, 0);
});
await test('the log corrects a check-in, but never makes one or undoes unsent hours', () => {
  const ci = { at: 1, wake: '07:00', sleep: 7, energy: 3 };
  assert.deepEqual(S.symptomsToCheckins([{ date: D, sleep: 5.5 }], { [D]: ci }, {}), [[D, { ...ci, sleep: 5.5 }]]);
  assert.deepEqual(S.symptomsToCheckins([{ date: D, sleep: 5.5 }], {}, {}), []);
  assert.deepEqual(S.symptomsToCheckins([{ date: D, sleep: 5.5 }], { [D]: ci }, { [D]: 7 }), []);
  assert.deepEqual(S.symptomsToCheckins([{ date: D, sleep: 7 }, { date: '2027-02-28', one: 3 }], { [D]: ci, '2027-02-28': ci }, {}), []);
});
await test('averages: 7 days with today, zeros count, missing days do not', () => {
  const days = [{ date: '2027-02-22', one: 10 }, { date: '2027-02-23', one: 4, sleep: 6 }, { date: '2027-02-28', one: 0 }, { date: D, one: 3 }];
  assert.deepEqual(S.symptomsAverages(days, D), { one: { avg: 2.3, n: 3 }, sleep: { avg: 6, n: 1 } });
});
console.log(`\n${n} symptom log tests passed`);
