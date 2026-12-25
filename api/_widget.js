// Home Screen widget feed for the Day checklist. Reached through /api/weekly-review (see that file),
// so it doesn't use one of the Hobby plan's 12 functions. The underscore keeps Vercel from making
// this file a function. Whoever has the address can read and tick the list, so the id is random.
//
//   GET  ?widget=<id>                                → { days: [{ date, items }], savedAt }
//   POST { widgetTick: { id, date, item, done } }    → records a tick, stamped with the server's time
//   POST { widgetFeed: { id, pull: true } }          → the app reads the ticks it hasn't applied
//   POST { widgetFeed: { id, days, applied } }       → the app saves the feed and clears only the ticks it applied
//   POST { widgetFeed: { id, off: true } }           → deletes everything under the id
//
// Storage (Upstash Redis), both gone after 4 days without use:
//   widget:<id>      → { days, savedAt }
//   widgetticks:<id> → a hash, one field per tick ("date|item|time" → "1" or "0"). Ticks are never
//                      overwritten, so a save can't drop one that arrived after the app last read them.
const DB_URL = () => process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const DB_TOKEN = () => process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const TTL = String(4 * 86400);
const MAX = { days: 5, items: 80, ticks: 1000 };
const ID = /^[0-9a-f]{32}$/, DATE = /^\d{4}-\d\d-\d\d$/, TIME = /^\d\d:\d\d$/, ITEM = /^[^|]{1,80}$/;

async function redis(cmd) {
  const r = await fetch(DB_URL(), { method: 'POST', headers: { Authorization: `Bearer ${DB_TOKEN()}`, 'Content-Type': 'application/json' }, body: JSON.stringify(cmd) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(j.error || `Database error ${r.status}`);
  return j.result;
}

// Only these fields are ever stored: no notes, no steps.
function cleanDays(raw) {
  return (Array.isArray(raw) ? raw : []).filter((d) => DATE.test(d?.date)).slice(0, MAX.days).map((d) => ({
    date: d.date,
    items: (Array.isArray(d.items) ? d.items : []).filter((i) => typeof i?.id === 'string' && ITEM.test(i.id) && typeof i.title === 'string' && i.title).slice(0, MAX.items)
      .map((i) => ({ id: i.id, title: i.title.slice(0, 80), start: TIME.test(i.start) ? i.start : null, done: !!i.done, tickable: !!i.tickable, at: Number(i.at) || 0 })),
  }));
}
async function readTicks(id) {
  const flat = (await redis(['HGETALL', `widgetticks:${id}`])) || [];
  const out = [];
  for (let i = 0; i + 1 < flat.length; i += 2) { const [date, item, at] = String(flat[i]).split('|'); out.push({ k: flat[i], date, item, at: Number(at), done: String(flat[i + 1]) === '1' }); }
  return out.sort((a, b) => a.at - b.at);
}
const readFeed = async (id) => { const v = await redis(['GET', `widget:${id}`]); return v ? JSON.parse(v) : null; };

export async function widgetHandler(req, res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  if (!DB_URL() || !DB_TOKEN()) return res.status(503).json({ error: "The widget isn't set up on the server: the database isn't connected to this project." });
  try {
    if (req.method === 'GET') {
      const id = String(req.query?.widget || '');
      const feed = ID.test(id) ? await readFeed(id) : null;
      if (!feed) return res.status(404).json({ error: 'Unknown widget address, or the app has not been opened for 4 days.' });
      const last = new Map(); for (const t of await readTicks(id)) last.set(`${t.date}|${t.item}`, t);
      // A tick the app hasn't seen yet shows straight away, unless the app changed the item later.
      const days = feed.days.map((d) => ({ date: d.date, items: d.items.map(({ at, ...i }) => { const t = last.get(`${d.date}|${i.id}`); return t && i.tickable && t.at > at ? { ...i, done: t.done } : i; }) }));
      return res.status(200).json({ days, savedAt: feed.savedAt });
    }
    if (req.body?.widgetTick) {
      const { id, date, item, done } = req.body.widgetTick;
      const feed = ID.test(String(id || '')) ? await readFeed(id) : null;
      if (!feed) return res.status(404).json({ error: 'Unknown widget address.' });
      if (typeof done !== 'boolean') return res.status(400).json({ error: 'done must be true or false.' });
      const it = feed.days.find((d) => d.date === date)?.items.find((i) => i.id === item);
      if (!it) return res.status(404).json({ error: 'That item is not in the widget.' });
      if (!it.tickable) return res.status(400).json({ error: 'That item is ticked by logging it in the app.' });
      const key = `widgetticks:${id}`;
      if (Number(await redis(['HLEN', key])) >= MAX.ticks) return res.status(429).json({ error: 'Too many ticks waiting. Open the app once.' });
      const at = Date.now();
      await redis(['HSET', key, `${date}|${item}|${at}`, done ? '1' : '0']);
      await redis(['EXPIRE', key, TTL]);
      return res.status(200).json({ ok: true, date, item, done, at });
    }
    const f = req.body?.widgetFeed || {};
    if (!ID.test(String(f.id || ''))) return res.status(400).json({ error: 'That widget id looks wrong.' });
    if (f.off) { await redis(['DEL', `widget:${f.id}`, `widgetticks:${f.id}`]); return res.status(200).json({ ok: true, off: true }); }
    if (f.pull) return res.status(200).json({ ok: true, ticks: await readTicks(f.id) });
    const savedAt = new Date().toISOString();
    await redis(['SET', `widget:${f.id}`, JSON.stringify({ days: cleanDays(f.days), savedAt }), 'EX', TTL]);
    const applied = (Array.isArray(f.applied) ? f.applied : []).filter((k) => typeof k === 'string').slice(0, MAX.ticks);
    if (applied.length) await redis(['HDEL', `widgetticks:${f.id}`, ...applied]);
    return res.status(200).json({ ok: true, savedAt });
  } catch (e) {
    return res.status(502).json({ error: `Widget error: ${e.message}` });
  }
}
