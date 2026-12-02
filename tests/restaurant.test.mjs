// Tests for the restaurant lookup in api/estimate-meal.js. The Anthropic API is
// faked: these check what the endpoint does with a reply, not what the model says.
import assert from 'node:assert/strict';
import handler, { restaurantResult, searchedUrls } from '../api/estimate-meal.js';

let n = 0;
const test = async (name, fn) => { await fn(); n++; console.log(`ok ${n} - ${name}`); };
const item = (o) => ({ name: 'Big Mac', portion: '1 sandwich', cal: 590, protein: 25, carbs: 46, fat: 34, source: 'published', url: 'https://www.mcdonalds.com/us/en-us/product/big-mac.html', ...o });
const SEEN = ['https://www.mcdonalds.com/us/en-us/about-our-food/nutrition-calculator.html'];

await test('pages the search returned are collected, errors and other blocks ignored', () => {
  const content = [
    { type: 'server_tool_use', name: 'web_search', input: { query: 'big mac nutrition' } },
    { type: 'web_search_tool_result', content: [{ type: 'web_search_result', url: 'https://www.mcdonalds.com/a', title: 'A' }, { type: 'web_search_result', url: 'https://example.org/b' }] },
    { type: 'web_search_tool_result', content: { type: 'web_search_tool_result_error', error_code: 'max_uses_exceeded' } },
    { type: 'text', text: '{}', citations: [{ type: 'web_search_result_location', url: 'https://cited.example/c' }] },
  ];
  assert.deepEqual(searchedUrls(content), ['https://www.mcdonalds.com/a', 'https://example.org/b', 'https://cited.example/c']);
  assert.deepEqual(searchedUrls(null), []);
});

await test('published only counts when the cited site was really found', () => {
  const r = restaurantResult({ restaurant: "McDonald's", name: 'Big Mac meal', note: '', items: [item(), item({ name: 'Medium fries', cal: 320, protein: 5, carbs: 43, fat: 15, url: 'https://made-up-nutrition.example/fries' }), item({ name: 'Diet Coke', cal: 0, protein: 0, carbs: 0, fat: 0 })] }, SEEN);
  assert.equal(r.items.length, 2); // a zero-everything line is dropped
  assert.equal(r.items[0].source, 'published'); assert.equal(r.items[0].basis, 'published on mcdonalds.com');
  assert.equal(r.items[1].source, 'estimate'); assert.equal(r.items[1].url, ''); // a site the search never returned
  assert.deepEqual([r.cal, r.protein, r.carbs, r.fat], [910, 30, 89, 49]); // totals are the sum of the lines
  assert.equal(r.confidence, 'medium'); assert.deepEqual(r.range.cal, [819, 1001]);
  assert.deepEqual(r.sources, [{ url: item().url, host: 'mcdonalds.com' }]);
  assert.equal(r.note, '1 of 2 items are estimates.');
});

await test('all published is high confidence with no range; none found says so', () => {
  const all = restaurantResult({ restaurant: "McDonald's", name: 'Big Mac', items: [item()] }, SEEN);
  assert.equal(all.confidence, 'high'); assert.equal(all.range, null); assert.equal(all.note, '');
  const none = restaurantResult({ name: 'Burger', note: 'Assumed a regular size.', items: [item({ source: 'estimate', url: '' })] }, SEEN);
  assert.equal(none.confidence, 'low'); assert.equal(none.note, 'Assumed a regular size. No published page was found, so these are estimates.');
  // a "published" claim with no search behind it is never trusted
  const off = restaurantResult({ name: 'Big Mac', items: [item()] }, [], false);
  assert.equal(off.items[0].source, 'estimate'); assert.equal(off.searched, false); assert.ok(/Web search was not available/.test(off.note));
  assert.equal(restaurantResult({ items: [] }, SEEN).note, 'not a meal'); assert.equal(restaurantResult(null, SEEN).cal, 0);
});

// A stand-in for the Vercel request/response and for fetch.
const call = async (body, replies) => {
  const sent = [];
  const real = globalThis.fetch;
  globalThis.fetch = async (url, init) => { sent.push(JSON.parse(init.body)); const r = replies[Math.min(sent.length - 1, replies.length - 1)]; return { ok: r.ok !== false, status: r.status || 200, json: async () => r.body, text: async () => JSON.stringify(r.body || '') }; };
  process.env.ANTHROPIC_API_KEY = 'test';
  const res = { code: 0, data: null, status(c) { this.code = c; return this; }, json(d) { this.data = d; return this; } };
  try { await handler({ method: 'POST', body }, res); } finally { globalThis.fetch = real; }
  return { res, sent };
};
const found = { type: 'web_search_tool_result', content: [{ type: 'web_search_result', url: SEEN[0] }] };
const answer = { type: 'text', text: JSON.stringify({ restaurant: "McDonald's", name: 'Big Mac', note: '', items: [item()] }) };

await test('the endpoint: searches, carries on after a pause, and returns checked numbers', async () => {
  const { res, sent } = await call({ mode: 'restaurant', text: 'McDonalds Big Mac' }, [
    { body: { stop_reason: 'pause_turn', content: [{ type: 'server_tool_use', id: 's1', name: 'web_search', input: {} }, found] } },
    { body: { stop_reason: 'end_turn', content: [answer] } },
  ]);
  assert.equal(res.code, 200); assert.equal(res.data.cal, 590); assert.equal(res.data.confidence, 'high'); assert.equal(res.data.items[0].source, 'published');
  assert.equal(sent.length, 2); assert.equal(sent[0].tools[0].name, 'web_search'); assert.ok(/^web_search_/.test(sent[0].tools[0].type));
  assert.equal(sent[1].messages.length, 2); assert.equal(sent[1].messages[1].role, 'assistant'); // the paused reply is sent back unchanged
  assert.deepEqual(sent[1].messages[1].content[1], found);
});

await test('the endpoint: with web search switched off it answers from memory and says so', async () => {
  const { res, sent } = await call({ mode: 'restaurant', text: 'McDonalds Big Mac' }, [
    { ok: false, status: 400, body: { error: 'web search is not enabled' } },
    { body: { stop_reason: 'end_turn', content: [answer] } },
  ]);
  assert.equal(res.code, 200); assert.equal(sent.length, 2); assert.equal(sent[1].tools, undefined);
  assert.equal(res.data.items[0].source, 'estimate'); assert.equal(res.data.confidence, 'low'); assert.ok(/from memory/.test(res.data.note));
});

await test('the endpoint: bad input and bad replies come back as clear errors', async () => {
  assert.equal((await call({ mode: 'restaurant', text: '  ' }, [])).res.code, 400);
  assert.equal((await call({ mode: 'restaurant', text: 'x' }, [{ ok: false, status: 529, body: { error: 'overloaded' } }])).res.code, 529);
  const bad = await call({ mode: 'restaurant', text: 'x' }, [{ body: { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Sorry, no idea.' }] } }]);
  assert.equal(bad.res.code, 500); assert.ok(/Could not parse/.test(bad.res.data.error));
  assert.equal((await call({ mode: 'restaurant', text: 'x' }, [{ body: { stop_reason: 'refusal', content: [] } }])).res.code, 422);
});

console.log(`\n${n} restaurant lookup tests passed`);
