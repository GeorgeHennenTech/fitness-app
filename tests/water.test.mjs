// Water: the rules (the WATER block in src/App.jsx) and the server (api/_water.js through
// api/weekly-review.js) against a small in-memory Redis. Run with: npm test
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
process.env.KV_REST_API_URL = 'http://db.test'; process.env.KV_REST_API_TOKEN = 't';
const db = new Map(); let clock = Date.parse('2026-12-30T20:00:00Z'); Date.now = () => clock;
const cmds = {
  GET: (k) => db.get(k) ?? null, SET: (k, v, ex) => { assert.equal(ex, 'EX'); db.set(k, v); return 'OK'; }, DEL: (...ks) => ks.filter((k) => db.delete(k)).length,
  HSET: (k, f, v) => { if (!db.has(k)) db.set(k, new Map()); db.get(k).set(f, v); return 1; }, HGETALL: (k) => [...(db.get(k) || [])].flat(), HDEL: (k, ...fs) => fs.filter((f) => db.get(k)?.delete(f)).length, EXPIRE: () => 1,
};
globalThis.fetch = async (u, o) => { const [c, ...a] = JSON.parse(o.body); return { ok: true, status: 200, json: async () => ({ result: cmds[c](...a) }) }; };
const { default: handler } = await import('../api/weekly-review.js');
const call = async (req) => { const r = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } }; await handler(req, r); return r; };
const post = (water) => call({ method: 'POST', body: { water } }), get = (id, date) => call({ method: 'GET', query: { water: id, date } });
const src = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
const W = new Function(`${src.slice(src.indexOf('// >>> WATER'), src.indexOf('// <<< WATER'))}\nreturn { waterSettingsClean, waterDayClean, waterTotal, waterTrainMins, waterNeed, waterPct, waterLearn, waterIsItem, waterFromTicks, waterTicks, waterSay, waterApply, waterMain };`)();
let n = 0; const test = async (name, fn) => { db.clear(); await fn(); n++; console.log(`ok ${n} - ${name}`); };
const cfg = W.waterSettingsClean({ base: 90 }), D = '2026-12-30', MID = Date.parse('2026-12-30T00:00:00Z'), H = 3600e3;
const day = (...drinks) => W.waterDayClean({ drinks: drinks.map(([k, oz, h, x]) => ({ k, oz, at: MID + h * H, src: 'app', ...x })) });

await test('the amount a day calls for follows training time', () => {
  assert.equal(W.waterNeed(W.waterSettingsClean({}), 60), null);
  assert.equal(W.waterNeed(cfg, 0), 90); assert.equal(W.waterNeed(cfg, 60), 106); assert.equal(W.waterNeed(cfg, 90), 114);
  assert.equal(W.waterTrainMins({ type: 'lift', duration: 65 }, 0), 65); assert.equal(W.waterTrainMins({ type: 'lift' }, 0), 60);
  assert.equal(W.waterTrainMins({ type: 'rest', duration: 30 }, 0), 0); assert.equal(W.waterTrainMins({ type: 'rest' }, 40), 40);
  assert.equal(W.waterTrainMins({ type: 'cardio', duration: 45 }, 42.5), 45); assert.equal(W.waterTrainMins({ type: 'lift', duration: 65 }, 0, true), 0);
});
await test('unequal days compare by share of need', () => {
  assert.equal(W.waterPct(90, 90), W.waterPct(106, 106)); assert.ok(W.waterPct(90, 106) < W.waterPct(80, 80)); assert.equal(W.waterPct(50, null), null);
});
await test('your own average needs 7 counted days and takes training out', () => {
  const d = (oz, mins, x) => W.waterDayClean({ drinks: [{ k: 'a', oz, at: 1 }], mins, ...x });
  assert.equal(W.waterLearn(Array(6).fill(d(100, 0)), cfg).oz, null);
  assert.equal(W.waterLearn([...Array(6).fill(d(100, 0)), d(5, 0, { skip: true }), W.waterDayClean({})], cfg).oz, null);
  assert.equal(W.waterLearn([...Array(4).fill(d(100, 0)), ...Array(4).fill(d(116, 60))], cfg).oz, 100);
});
await test('a widget with no id yet is told it is not linked', async () => {
  const r = await get('none', D); assert.equal(r.code, 200); assert.deepEqual(r.body, { linked: false });
});
await test('which blocks are water', () => {
  for (const t of ['Water', 'Drink water', 'Hydrate', '24 oz water']) assert.ok(W.waterIsItem({ kind: 'task', title: t }), t);
  for (const t of ['Water the plants', 'Water bill', 'Watering my garden', 'Read']) assert.ok(!W.waterIsItem({ kind: 'task', title: t }), t);
  assert.ok(!W.waterIsItem({ kind: 'task', title: 'Water', oz: 0 })); assert.ok(!W.waterIsItem({ kind: 'meal', title: 'Water' }));
});
const items = [{ id: 'w1', kind: 'task', title: 'Water' }, { id: 'w2', kind: 'task', title: 'Water', oz: 24 }];
await test('ticking a block logs its size once, unticking takes it back', () => {
  let d = W.waterFromTicks(day(), { done: { w1: { at: MID + 7 * H }, w2: { at: MID + 12 * H }, x: { at: 1 } } }, items, cfg);
  assert.equal(W.waterTotal(d), 40); assert.equal(W.waterFromTicks(d, { done: { w1: { at: MID + 7 * H }, w2: { at: MID + 12 * H } } }, items, cfg), d);
  d = W.waterFromTicks(d, { done: { w2: { at: MID + 12 * H } } }, items, cfg); assert.equal(W.waterTotal(d), 24);
});
await test('a drink logged just before the tick is not counted twice', () => {
  let d = W.waterFromTicks(day(['a', 24, 7.5]), { done: { w1: { at: MID + 8 * H } } }, items, cfg);
  assert.equal(W.waterTotal(d), 24); assert.equal(d.drinks[0].item, 'w1');
  d = W.waterFromTicks(d, { done: {} }, items, cfg); assert.equal(W.waterTotal(d), 24); assert.equal(d.drinks[0].item, undefined);
  assert.equal(W.waterTotal(W.waterFromTicks(day(['a', 24, 5]), { done: { w1: { at: MID + 8 * H } } }, items, cfg)), 40);
});
await test('a drink near a block ticks it: one drink, one block, never one you unticked', () => {
  const timed = [{ ...items[0], start: 420 }, { ...items[1], start: 450 }];
  const one = W.waterTicks(day(['a', 16, 7.2]), timed, {}, MID); assert.deepEqual(one.map((x) => [x.id, x.water]), [['w1', 'a']]);
  assert.deepEqual(W.waterTicks(day(['a', 16, 7.2]), timed, { undone: { w1: 1, w2: 1 } }, MID), []); assert.deepEqual(W.waterTicks(day(['a', 16, 10]), timed, {}, MID), []);
  const log = { done: { w1: { at: one[0].at, water: 'a' } } }, d = W.waterFromTicks(day(['a', 16, 7.2]), log, items, cfg);
  assert.equal(W.waterTotal(d), 16); assert.equal(d.drinks[0].item, 'w1'); assert.deepEqual(W.waterTicks(d, timed, log, MID), []);
  assert.equal(W.waterTotal(W.waterFromTicks(day(), log, items, cfg)), 0); // the drink was deleted: the tick does not bring it back
});
await test('what you say', () => {
  const oz = (t, loose) => W.waterSay(t, cfg, loose)?.oz ?? null;
  assert.equal(oz('I drank 20 ounces of water'), 20); assert.equal(oz('I just had two glasses of water.'), 16); assert.equal(oz('drank my bottle'), 24); assert.equal(oz('finished a small bottle'), 16);
  assert.equal(oz('drank 500 ml of water'), 16.9); assert.equal(oz('drank a liter of water'), 33.8); assert.equal(oz('had half a bottle of water'), 12); assert.equal(oz('I drank twenty-four ounces of water'), 24); assert.equal(oz('drank 16.9 oz of water'), 16.9);
  for (const t of ['200g water', '20 oz of water', 'I had 8 oz of chicken', 'had a glass of milk', 'I had a bottle of wine', '267g of rice', 'canned tuna in water']) assert.equal(oz(t), null, t);
  assert.equal(oz('20 oz of water', true), 20); for (const t of ['drink 20 oz of water at 8', 'remind me to drink water', 'water the plants', 'drink more water', 'buy 24 oz water bottle']) assert.equal(oz(t, true), null, t);
});
await test('linking: a code works once and an unlinked id can log nothing', async () => {
  const { id, code } = (await post({ pair: true })).body; assert.match(id, /^[0-9a-f]{32}$/); assert.match(code, /^[A-Z2-9]{8}$/);
  assert.equal((await get(id, D)).body.linked, false); assert.equal((await post({ id, add: { k: 'a', date: D, oz: 16 } })).code, 404);
  assert.equal((await post({ claim: 'AAAAAAAA' })).code, 404); assert.equal((await post({ claim: `${code.slice(0, 4)}-${code.slice(4).toLowerCase()}` })).body.id, id);
  assert.equal((await post({ claim: code })).code, 404); const r = await get(id, D); assert.equal(r.body.linked, true); assert.match(r.headers['Cache-Control'], /no-store/);
});
const linked = async () => { const { id, code } = (await post({ pair: true })).body; await post({ claim: code }); return id; };
await test('a widget drink reaches the app once, and a save cannot lose a later one', async () => {
  const id = await linked(); let d = day(['x', 8, 9]);
  const push = (applied = []) => post({ id, oz: 24, days: { [D]: { need: 106, list: d.drinks.map((q) => [q.k, q.oz]) } }, applied });
  await push(); assert.deepEqual((await get(id, D)).body, { linked: true, date: D, total: 8, need: 106, oz: 24 });
  assert.equal((await post({ id, add: { k: 'w-1', date: D, oz: 24 } })).body.total, 32); assert.equal((await post({ id, add: { k: 'w-1', date: D, oz: 24 } })).body.total, 32);
  const { changes } = (await post({ id, pull: true })).body; clock += 1000; await post({ id, add: { k: 'w-2', date: D, oz: 8 } });
  d = W.waterApply(d, changes); assert.equal(W.waterTotal(d), 32); assert.equal(W.waterApply(d, changes), d); await push(changes.map((c) => c.f));
  assert.equal((await get(id, D)).body.total, 40); assert.equal((await get(id, '2026-12-31')).body.total, 0);
});
await test('undo on the widget works before and after the app has seen the drink', async () => {
  const id = await linked(); await post({ id, add: { k: 'w-1', date: D, oz: 24 } }); clock += 1000;
  assert.equal((await post({ id, undo: { k: 'w-1', date: D } })).body.total, 0);
  let d = W.waterApply(day(), (await post({ id, pull: true })).body.changes); assert.equal(W.waterTotal(d), 0);
  d = day(['w-1', 24, 9]); assert.equal(W.waterTotal(W.waterApply(d, [{ k: 'w-1', gone: true }])), 0);
});
await test('bad input is refused and off deletes everything', async () => {
  const id = await linked();
  for (const add of [{ k: 'a|b', date: D, oz: 8 }, { k: 'a', date: 'x', oz: 8 }, { k: 'a', date: D, oz: 900 }, { k: 'a', date: D, oz: '8' }]) assert.equal((await post({ id, add })).code, 400);
  assert.equal((await get('f'.repeat(32), D)).code, 404); await post({ id, off: true }); assert.equal((await get(id, D)).code, 404); assert.equal(db.has(`waternew:${id}`), false);
});
