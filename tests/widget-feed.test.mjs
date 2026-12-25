// The Home Screen widget: the server (api/_widget.js through api/weekly-review.js) against a small
// in-memory Redis, and the app's side (the WIDGET FEED block in src/App.jsx). Run with: npm test
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
process.env.KV_REST_API_URL = 'http://db.test'; process.env.KV_REST_API_TOKEN = 't';
const db = new Map(); let clock = Date.parse('2026-12-28T20:00:00Z'); Date.now = () => clock;
const cmds = {
  GET: (k) => db.get(k) ?? null, SET: (k, v, ex, ttl) => { assert.equal(ex, 'EX'); assert.equal(ttl, String(4 * 86400)); db.set(k, v); return 'OK'; },
  DEL: (...ks) => ks.filter((k) => db.delete(k)).length, HSET: (k, f, v) => { if (!db.has(k)) db.set(k, new Map()); db.get(k).set(f, v); return 1; },
  HGETALL: (k) => [...(db.get(k) || [])].flat(), HDEL: (k, ...fs) => fs.filter((f) => db.get(k)?.delete(f)).length, HLEN: (k) => db.get(k)?.size || 0, EXPIRE: () => 1,
};
globalThis.fetch = async (u, o) => { const [c, ...a] = JSON.parse(o.body); return { ok: true, status: 200, json: async () => ({ result: cmds[c](...a) }) }; };
const { default: handler } = await import('../api/weekly-review.js');
const call = async (method, x) => { const r = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } }; await handler(method === 'GET' ? { method, query: { widget: x } } : { method, query: {}, body: x }, r); return r; };
const post = (b) => call('POST', b);
const src = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
const W = new Function(`${src.slice(src.indexOf('// >>> WIDGET FEED'), src.indexOf('// <<< WIDGET FEED'))}\nreturn { widgetDay, widgetApply };`)();
let n = 0; const test = async (name, fn) => { db.clear(); await fn(); n++; console.log(`ok ${n} - ${name}`); };

const ID = 'a'.repeat(32), ID2 = 'b'.repeat(32), D1 = '2026-12-28', D2 = '2026-12-29';
const items = [{ id: 'read', kind: 'task', title: 'Read', start: 450, note: 'secret', steps: [{ id: 's1', text: 'x' }] }, { id: 'lunch', kind: 'meal', title: 'Lunch', start: 750 }, { id: 'gym', kind: 'workout', title: 'Workout', start: 600 }, { id: 'str', kind: 'task', title: 'Stretch', anytime: true, start: null }, { id: 'skip', kind: 'task', title: 'Skipped', start: 1, skipped: true }, { id: 'hid', kind: 'task', title: 'Hidden', start: 2 }];
// A phone: its day logs, and one sync the way the app does it (pull, apply, then save).
const phone = () => ({ logs: {}, id: ID });
const save = (p, dates, applied = []) => post({ widgetFeed: { id: p.id, applied, days: dates.map((d) => W.widgetDay(d, items, p.logs[d]?.done, p.logs[d], ['hid'])) } });
const pull = async (p) => { const { ticks } = (await post({ widgetFeed: { id: p.id, pull: true } })).body; for (const d of new Set(ticks.map((t) => t.date))) p.logs[d] = W.widgetApply(p.logs[d], items, ticks.filter((t) => t.date === d)); return ticks.map((t) => t.k); };
const sync = async (p, dates = [D1, D2]) => save(p, dates, await pull(p));
const tick = (item, done, date = D1, id = ID) => { clock += 1000; return post({ widgetTick: { id, date, item, done } }); };
const shown = async (item, date = D1, id = ID) => (await call('GET', id)).body.days.find((d) => d.date === date).items.find((i) => i.id === item).done;

await test('GET: the exact shape, nothing private, never cached', async () => {
  const p = phone(); await sync(p); const r = await call('GET', ID);
  assert.equal(r.code, 200); assert.match(r.headers['Cache-Control'], /no-store/); assert.deepEqual(Object.keys(r.body), ['days', 'savedAt']);
  assert.deepEqual(r.body.days[0], { date: D1, items: [{ id: 'read', title: 'Read', start: '07:30', done: false, tickable: true }, { id: 'lunch', title: 'Lunch', start: '12:30', done: false, tickable: false }, { id: 'gym', title: 'Workout', start: '10:00', done: false, tickable: false }, { id: 'str', title: 'Stretch', start: null, done: false, tickable: true }] });
  assert.ok(!JSON.stringify([...db.values()]).includes('secret'));
});
await test('unknown ids and items that are not tickable are refused', async () => {
  await sync(phone());
  assert.equal((await call('GET', ID2)).code, 404); assert.equal((await call('GET', 'nope')).code, 404);
  assert.equal((await tick('read', true, D1, ID2)).code, 404); assert.equal((await tick('lunch', true)).code, 400); assert.equal((await tick('gym', true)).code, 400);
  assert.equal((await tick('hid', true)).code, 404); assert.equal((await tick('read', true, '2027-01-09')).code, 404); assert.equal((await tick('read', 'yes')).code, 400);
  assert.equal((await call('GET')).code, 405);
});
await test('a tick made while the app is closed shows at once, then lands on the day', async () => {
  const p = phone(); await sync(p); const r = await tick('read', true); assert.equal(r.body.at, clock); assert.equal(await shown('read'), true);
  clock += 5000; await sync(p); assert.equal(p.logs[D1].done.read.title, 'Read'); assert.deepEqual(p.logs[D1].steps.read, ['s1']); assert.equal(await shown('read'), true); assert.equal(cmds.HLEN(`widgetticks:${ID}`), 0);
});
await test('un-ticking on the widget', async () => {
  const p = phone(); p.logs[D1] = { done: { read: { at: clock, title: 'Read' } } }; await sync(p); assert.equal(await shown('read'), true);
  await tick('read', false); assert.equal(await shown('read'), false); await sync(p); assert.ok(!p.logs[D1].done.read); assert.equal(await shown('read'), false);
  await tick('read', true); await tick('read', false); await tick('read', true); await sync(p); assert.ok(p.logs[D1].done.read);
});
await test('the newest change wins, in the app or on the widget', async () => {
  const p = phone(); await sync(p); await tick('read', true); clock += 1000;
  p.logs[D1] = { done: {}, undone: { read: clock } }; await sync(p); assert.ok(!p.logs[D1].done.read); assert.equal(await shown('read'), false);
  await tick('read', true); await sync(p); assert.ok(p.logs[D1].done.read);
});
await test('a save does not erase a tick that arrived after the app read them', async () => {
  const p = phone(); await sync(p); await tick('read', true); const applied = await pull(p);
  await tick('read', false); await tick('str', true); await save(p, [D1, D2], applied);
  assert.equal(await shown('read'), false); assert.equal(await shown('str'), true);
  await sync(p); assert.ok(!p.logs[D1].done.read); assert.ok(p.logs[D1].done.str);
});
await test('midnight: a late tick lands on the day it was made for, and the new day starts clean', async () => {
  const p = phone(); await sync(p, [D1, D2]); await tick('read', true, D1); assert.equal(await shown('read', D2), false);
  clock += 5 * 3600e3; await sync(p, [D2, '2026-12-30']); assert.ok(p.logs[D1].done.read); assert.ok(!p.logs[D2]); assert.equal(await shown('read', D2), false);
});
await test('reset and off delete the old address and its ticks', async () => {
  const p = phone(); await sync(p); await tick('read', true); await post({ widgetFeed: { id: ID, off: true } }); p.id = ID2; await sync(p);
  assert.equal((await call('GET', ID)).code, 404); assert.equal((await tick('read', true)).code, 404); assert.equal((await call('GET', ID2)).code, 200);
  assert.ok(![...db.keys()].some((k) => k.includes(ID)));
});
console.log(`\n${n} widget feed tests passed`);
