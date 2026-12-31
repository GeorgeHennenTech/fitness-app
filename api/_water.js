// The water log and its Lock Screen widget. Reached through /api/weekly-review (see that file), so it
// doesn't use one of the Hobby plan's 12 functions. The underscore keeps Vercel from making this file a function.
//
// Linking: the widget asks for an id and gets a short code with it. You type the code into the app once,
// and the app then knows the id. Nobody has to copy or paste a private address.
//
//   POST { water: { pair: true } }                → the widget: { id, code }, the code works for 15 minutes, once
//   GET  ?water=<id>&date=<day>                   → the widget: { linked, total, need, oz }
//   GET  ?water=none                              → a widget with no id yet: { linked: false }
//   POST { water: { id, add: { k, date, oz } } }  → the widget logs a drink. The same k twice is one drink.
//   POST { water: { id, undo: { k, date } } }     → the widget takes a drink back
//   POST { water: { claim: code } }               → the app: { id }
//   POST { water: { id, pull: true } }            → the app reads the changes it hasn't applied
//   POST { water: { id, days, oz, applied } }     → the app saves its days and clears only the changes it applied
//   POST { water: { id, off: true } }             → deletes everything under the id
//
// Storage (Upstash Redis):
//   waterpair:<code> → id, for 15 minutes
//   water:<id>       → { linked, oz, days: { date: { need, list: [[k, oz]] } } }, gone after 60 days without use
//   waternew:<id>    → a hash, one field per change ("k|date|time" → ounces, or "gone"), so a save from the
//                      app can't drop a drink that arrived after it last looked
import { randomBytes, randomInt } from 'node:crypto';
const DB_URL = () => process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const DB_TOKEN = () => process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const TTL = String(60 * 86400), PAIR = '900';
const MAX = { days: 8, drinks: 60, changes: 500 };
const ID = /^[0-9a-f]{32}$/, DATE = /^\d{4}-\d\d-\d\d$/, KEY = /^[\w-]{1,60}$/, LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', CODE = /^[A-HJKMNP-Z2-9]{8}$/;
const ozOk = (v) => typeof v === 'number' && v > 0 && v <= 200;

async function redis(cmd) {
  const r = await fetch(DB_URL(), { method: 'POST', headers: { Authorization: `Bearer ${DB_TOKEN()}`, 'Content-Type': 'application/json' }, body: JSON.stringify(cmd) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(j.error || `Database error ${r.status}`);
  return j.result;
}
const read = async (id) => { const v = ID.test(String(id || '')) ? await redis(['GET', `water:${id}`]) : null; return v ? JSON.parse(v) : null; };
const save = (id, v) => redis(['SET', `water:${id}`, JSON.stringify(v), 'EX', TTL]);
async function changes(id) {
  const flat = (await redis(['HGETALL', `waternew:${id}`])) || [], out = [];
  for (let i = 0; i + 1 < flat.length; i += 2) {
    const [k, date, at] = String(flat[i]).split('|');
    out.push({ f: flat[i], k, date, at: Number(at), ...(String(flat[i + 1]) === 'gone' ? { gone: true } : { oz: Number(flat[i + 1]) }) });
  }
  return out.sort((a, b) => a.at - b.at);
}
async function view(id, v, date) {
  const day = v.days?.[date], list = new Map(day?.list || []);
  for (const c of (await changes(id)).filter((x) => x.date === date)) { if (c.gone) list.delete(c.k); else if (!list.has(c.k)) list.set(c.k, c.oz); }
  return { linked: !!v.linked, date, total: Math.round([...list.values()].reduce((n, x) => n + x, 0) * 10) / 10, need: day?.need || null, oz: v.oz || 16 };
}

export async function waterHandler(req, res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  if (req.method === 'GET' && req.query?.water === 'none') return res.status(200).json({ linked: false });
  if (!DB_URL() || !DB_TOKEN()) return res.status(503).json({ error: "Water syncing isn't set up on the server: the database isn't connected to this project." });
  const bad = (code, error) => res.status(code).json({ error });
  try {
    if (req.method === 'GET') {
      const id = String(req.query?.water || ''), date = String(req.query?.date || ''), v = await read(id);
      if (!v) return bad(404, 'Unknown water log.');
      if (!DATE.test(date)) return bad(400, 'That day looks wrong.');
      return res.status(200).json(await view(id, v, date));
    }
    const w = req.body?.water || {};
    if (w.pair) {
      const id = randomBytes(16).toString('hex'), code = Array.from({ length: 8 }, () => LETTERS[randomInt(LETTERS.length)]).join('');
      await redis(['SET', `water:${id}`, JSON.stringify({ linked: false, days: {} }), 'EX', PAIR]);
      await redis(['SET', `waterpair:${code}`, id, 'EX', PAIR]);
      return res.status(200).json({ id, code });
    }
    if (w.claim) {
      const code = String(w.claim).toUpperCase().replace(/[^A-Z0-9]/g, '');
      const id = CODE.test(code) ? await redis(['GET', `waterpair:${code}`]) : null, v = await read(id);
      if (!v) return bad(404, "That code isn't right, or it has run out. Get a new one on the widget.");
      await redis(['DEL', `waterpair:${code}`]);
      await save(id, { ...v, linked: true });
      return res.status(200).json({ ok: true, id });
    }
    const id = String(w.id || ''), v = await read(id);
    if (w.off) { if (ID.test(id)) await redis(['DEL', `water:${id}`, `waternew:${id}`]); return res.status(200).json({ ok: true, off: true }); }
    if (!v || !v.linked) return bad(404, 'Unknown water log.');
    const c = w.add || w.undo;
    if (c) {
      if (!KEY.test(String(c.k || '')) || !DATE.test(String(c.date || '')) || (w.add && !ozOk(c.oz))) return bad(400, 'That drink looks wrong.');
      const have = await changes(id);
      if (have.length >= MAX.changes) return bad(429, 'Too many drinks waiting. Open the app once.');
      if (!have.some((x) => x.k === c.k && !!x.gone === !!w.undo)) { await redis(['HSET', `waternew:${id}`, `${c.k}|${c.date}|${Date.now()}`, w.undo ? 'gone' : String(c.oz)]); await redis(['EXPIRE', `waternew:${id}`, TTL]); }
      return res.status(200).json(await view(id, v, c.date));
    }
    if (w.pull) return res.status(200).json({ ok: true, changes: await changes(id) });
    const days = {};
    for (const [date, d] of Object.entries(w.days || {}).filter(([k]) => DATE.test(k)).slice(0, MAX.days)) {
      days[date] = { need: Number(d?.need) > 0 ? Math.round(d.need) : null, list: (Array.isArray(d?.list) ? d.list : []).filter((x) => Array.isArray(x) && KEY.test(String(x[0])) && ozOk(x[1])).slice(0, MAX.drinks).map((x) => [String(x[0]), x[1]]) };
    }
    await save(id, { linked: true, oz: ozOk(w.oz) ? w.oz : 16, days });
    const applied = (Array.isArray(w.applied) ? w.applied : []).filter((f) => typeof f === 'string').slice(0, MAX.changes);
    if (applied.length) await redis(['HDEL', `waternew:${id}`, ...applied]);
    return res.status(200).json({ ok: true });
  } catch (e) {
    return bad(502, `Water error: ${e.message}`);
  }
}
