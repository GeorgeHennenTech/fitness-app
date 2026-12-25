// Notifications: the shared rules (scripts/reminders/rules.mjs), what the server keeps, and what the
// service worker does with a tap. Run with: npm test
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { NOTIFY_TYPES, notifyClean, notifyPlan, notifyDue, notifyQuiet, notifyText, notifyMs, notifyDayName, notifyInQuiet } from '../scripts/reminders/rules.mjs';
import { cleanItems } from '../api/_reminders.js';
let n = 0; const test = async (name, fn) => { await fn(); n++; console.log(`ok ${n} - ${name}`); };
const D = '2026-12-27', T = (h, m = 0, d = D) => notifyMs(d, h * 60 + m); // a Sunday
const item = (id, title, start, more = {}) => ({ id, kind: 'task', title, start, end: start + 30, ...more });
const day = (more = {}) => ({ date: D, dayType: 'lift', session: 'Push', wake: 390, up: false, done: {}, items: [item('b', 'Breakfast', 420, { kind: 'meal' }), item('w', 'Workout', 1035, { kind: 'workout', notify: true }), { id: 's', kind: 'task', title: 'Stretch', anytime: true, nudge: '20:00', start: null }, { id: 'c', kind: 'task', title: 'Call mum', anytime: true, start: null }],
  food: { protein: 58, kcal: 640 }, due: [{ text: 'Car insurance', amount: 142, repeat: 'monthly' }], kitchen: { name: 'Chicken', days: 1 }, review: true, notes: [{ id: 'n1', text: 'Bring the belt', min: 750 }], ...more });
const text = (items, now = 0) => Object.fromEntries(items.map((i) => { const t = notifyText(i, now || i.at); return [i.type, `${t.title} / ${t.body}`]; }));
const get = (items, type) => items.find((i) => i.type === type);
const send = (items, now, o = {}) => notifyDue({ items, sent: new Set(), now, ...o });
const mk = (type, h, m, len = 60, more = {}) => ({ k: `${type}:${h}:${m}`, type, day: D, at: T(h, m), until: T(h, m) + len * 60000, title: `${type} title`, body: `${type} body`, url: '/?go=day', ...more });

await test('the eight types say what was designed', () => {
  const p = notifyPlan([day()], {}, 0);
  assert.deepEqual(text(p), {
    next: 'Lift in 15 min / Push day at 5:15 PM', morning: 'Today: push day / First up: breakfast at 7:00', food: '58 g protein to go / About 640 kcal left. Tap for ideas that fit.', anytime: 'Still open: stretch / And 1 more. No set time.',
    due: 'Due today: car insurance / $142, repeats monthly', kitchen: 'Use the chicken by tomorrow / Tap for recipes, or freeze it.', review: 'Your week is ready to review / About 5 minutes', note: 'Note to self / Bring the belt' });
  assert.deepEqual(Object.fromEntries(p.map((i) => [i.type, i.url.slice(5)])), { morning: 'day', due: 'todo', note: 'day', kitchen: 'pantry', next: 'day', food: 'food', review: 'review', anytime: 'day' });
  assert.deepEqual([get(p, 'next').at, get(p, 'morning').at, get(p, 'food').at, get(p, 'due').at, get(p, 'kitchen').at, get(p, 'review').at, get(p, 'anytime').at], [T(17), T(6, 30), T(18), T(9), T(16), T(18), T(20)]);
  assert.equal(notifyDayName('Legs', 'lift'), 'leg day'); assert.equal(notifyDayName('Upper A', 'lift'), 'Upper A'); assert.equal(notifyDayName('x', 'rest'), 'rest day');
});
await test('finished, skipped and unmarked things are not planned', () => {
  const p = notifyPlan([day({ up: true, done: { w: true, s: true }, food: { protein: 29, kcal: 900 }, due: [], kitchen: null, review: false, notes: [] })], {}, 0);
  assert.deepEqual(p, []);
  assert.equal(notifyPlan([day({ items: [item('w', 'Workout', 1035, { kind: 'workout', notify: true, skipped: true })] })], {}, 0).filter((i) => i.type === 'next').length, 0);
});
await test('settings: off, times, lead, and hidden food numbers', () => {
  const p = notifyPlan([day()], { types: { due: { on: false }, food: { at: '19:30' }, next: { lead: 30 } }, hideFood: true }, 0);
  assert.ok(!get(p, 'due')); assert.equal(get(p, 'food').at, T(19, 30)); assert.equal(get(p, 'next').at, T(16, 45)); assert.ok(!/\d/.test(get(p, 'food').title + get(p, 'food').body));
  const c = notifyClean(null); assert.equal(c.cap, 6); assert.deepEqual(c.quiet, { on: true, from: '22:00', to: '06:00' }); assert.ok(NOTIFY_TYPES.every((t) => c.types[t.id].on)); assert.equal(c.hideFood, false);
});
await test('over the cap: due, next, food, anytime, kitchen, morning, review; notes ride free', () => {
  const all = ['review', 'morning', 'kitchen', 'anytime', 'food', 'next', 'due'].map((t, i) => mk(t, 8 + i, 0, 720)); const now = T(15);
  for (const [cap, want] of [[1, ['due']], [2, ['due', 'next']], [3, ['due', 'next', 'food']], [4, ['due', 'next', 'food', 'anytime']], [5, ['due', 'next', 'food', 'anytime', 'kitchen']], [6, ['due', 'next', 'food', 'anytime', 'kitchen', 'morning']]]) assert.deepEqual(send(all, now, { cap }).map((x) => x.type).sort(), [...want].sort());
  // A place is held for what matters more later in the day.
  assert.deepEqual(send(all, T(9, 30), { cap: 1 }), []);
  // Already sent ones use up places; notes never do.
  const sent = new Set(['#2026-12-27:a', '#2026-12-27:b']); assert.deepEqual(send([mk('due', 8, 0, 720), mk('note', 10, 0, 720)], now, { cap: 2, sent }).map((x) => x.type), ['note']);
  assert.equal(send([mk('note', 10, 0, 720)], now)[0].mark, null);
});
await test('quiet hours run over midnight', () => {
  const quiet = notifyQuiet({ on: true, from: '22:00', to: '06:00' }, [D, '2026-12-28']);
  assert.deepEqual(send([mk('next', 23, 0)], T(23, 5), { quiet }), []); assert.deepEqual(send([mk('note', 1, 0)], T(1, 5), { quiet }), []);
  // Opens at 5:50 inside quiet hours: goes at 6:00 if there is still time, with the right number.
  const x = [mk('next', 5, 50, 15, { name: 'Run', start: T(6, 5) })]; assert.deepEqual(send(x, T(5, 55), { quiet }), []); assert.equal(send(x, T(6, 0), { quiet })[0].title, 'Run in 5 min');
  assert.equal(send([mk('next', 21, 59)], T(21, 59), { quiet }).length, 1); assert.deepEqual(notifyQuiet({ on: false }, [D]), []);
  assert.ok(notifyInQuiet({ on: true, from: '22:00', to: '06:00' }, 30) && !notifyInQuiet({ on: true, from: '22:00', to: '06:00' }, 360) && notifyInQuiet({ on: true, from: '13:00', to: '14:00' }, 800));
});
await test('within 10 minutes: one notification, counted once', () => {
  const r = send([mk('food', 18, 0, 180), mk('review', 18, 0, 240), mk('note', 18, 10, 30), mk('kitchen', 18, 11, 60)], T(18, 0));
  assert.equal(r.length, 1); assert.equal(r[0].title, 'food title'); assert.equal(r[0].body, 'food body. Also: review title. note body'); assert.equal(r[0].ks.length, 3); assert.equal(r[0].mark, '#2026-12-27:food:18:0'); assert.equal(r[0].until, T(18, 40));
  assert.deepEqual(send([mk('food', 18, 0, 180), mk('review', 18, 0, 240)], T(18, 0), { cap: 1 }).length, 1);
});
await test('late: the number is right, and past its window it is dropped', () => {
  const p = notifyPlan([day()], {}, 0).filter((i) => i.type === 'next');
  assert.equal(send(p, T(17, 0))[0].title, 'Lift in 15 min'); assert.equal(send(p, T(17, 9))[0].title, 'Lift in 6 min'); assert.deepEqual(send(p, T(17, 15)), []); assert.deepEqual(send(p, T(16, 59)), []);
  const all = notifyPlan([day()], { quiet: { on: false } }, 0); for (const i of all) assert.deepEqual(send([i], i.until), [], i.type);
  assert.deepEqual(send(p, T(17, 5), { sent: new Set([p[0].k]) }), []);
});
await test('the server keeps the new fields and nothing odd', () => {
  const now = T(12), keep = cleanItems([{ ...mk('food', 18, 0), extra: 'x' }, mk('due', 9, 0, 60), { ...mk('next', 17, 0), name: 'Lift', start: T(17, 15), url: 'https://evil.test/' }, { k: 'old', at: T(13), start: T(13, 15), title: 'Old app' }], now);
  assert.deepEqual(keep.map((i) => i.k), ['old', 'next:17:0', 'food:18:0']); assert.ok(!('extra' in keep[2])); assert.equal(keep[1].url, '/'); assert.equal(keep[2].url, '/?go=day'); assert.equal(keep[0].until, T(13, 15)); assert.equal(keep[1].name, 'Lift');
});
await test('tapping one: app open, app closed', async () => {
  const on = {}, shown = [], opened = []; let wins = [];
  const self = { addEventListener: (k, f) => { on[k] = f; }, registration: { showNotification: async (t, o) => shown.push({ t, ...o }) }, clients: { matchAll: async () => wins, openWindow: async (u) => opened.push(u) } };
  new Function('self', readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8'))(self);
  const fire = async (k, e) => { let p; on[k]({ ...e, waitUntil: (x) => { p = x; } }); await p; };
  await fire('push', { data: { json: () => ({ title: 'A', body: 'B', tag: 't', type: 'food', url: '/?go=food' }) } });
  assert.deepEqual(shown[0].data, { type: 'food', url: '/?go=food' });
  const tap = (data) => fire('notificationclick', { notification: { data, close() {} } });
  await tap(shown[0].data); assert.deepEqual(opened, ['/?go=food']);
  const w = { got: [], focused: 0, postMessage(m) { this.got.push(m); }, async focus() { this.focused++; } }; wins = [w];
  await tap(shown[0].data); assert.deepEqual(w.got, [{ go: '/?go=food' }]); assert.equal(w.focused, 1); assert.equal(opened.length, 1);
  await fire('push', { data: { json: () => ({ title: 'A', url: 'https://evil.test' }) } }); assert.equal(shown[1].data.url, '/');
});
console.log(`\n${n} notification tests passed`);
