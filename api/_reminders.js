// Reminders: the phone saves its next few days of reminders here, and the GitHub Actions timer
// (.github/workflows/reminders.yml → scripts/reminders/send.mjs) sends whatever is due.
// Reached through POST /api/weekly-review with { reminders: {...} }, so it doesn't use one of the
// Hobby plan's 12 functions. The leading underscore keeps Vercel from making this file a function.
//
// Storage (Upstash Redis, connected to the Vercel project):
//   remind:<hash of the push endpoint>  → { sub, items: [{ k, type, day, at, until, title, body, url, name?, start? }], quiet, cap, at }, expires after 4 days
//   remsent:<same hash>                 → a set of the item keys already sent (written only by the timer)
import crypto from 'node:crypto';

const DB_URL = () => process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const DB_TOKEN = () => process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const TTL = 4 * 86400;
const MAX_ITEMS = 120;
// Only real browser push services, so this can't be used to make the server call anywhere else.
const PUSH_HOST = /^https:\/\/([a-z0-9-]+\.)*(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com|web\.push\.apple\.com)\//i;

async function redis(cmd) {
  const r = await fetch(DB_URL(), { method: 'POST', headers: { Authorization: `Bearer ${DB_TOKEN()}`, 'Content-Type': 'application/json' }, body: JSON.stringify(cmd) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(j.error || `Database error ${r.status}`);
  return j.result;
}

const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
const num = (v) => (Number.isFinite(Number(v)) && v != null ? Number(v) : null);
export function cleanItems(raw, now) {
  const out = [];
  for (const it of Array.isArray(raw) ? raw : []) {
    const k = str(it?.k, 120), title = str(it?.title, 80), body = str(it?.body, 240);
    // until: when it stops being worth sending. Older copies of the app only send the start.
    const at = num(it?.at), start = num(it?.start), until = num(it?.until) ?? start;
    if (!k || !title || at == null || until == null || until <= now || at > now + TTL * 1000) continue;
    const o = { k, type: /^[a-z]{1,12}$/.test(it?.type) ? it.type : 'next', day: /^\d{4}-\d\d-\d\d$/.test(it?.day) ? it.day : '', at, until, title, body, url: /^\/\?go=[a-z]{1,12}$/.test(it?.url) ? it.url : '/' };
    if (str(it?.name, 60) && start != null) { o.name = str(it.name, 60); o.start = start; }
    out.push(o);
  }
  return out.sort((a, b) => a.at - b.at).slice(0, MAX_ITEMS);
}

export async function remindersHandler(req, res) {
  if (!DB_URL() || !DB_TOKEN()) return res.status(503).json({ error: "Reminders aren't set up on the server: the database isn't connected to this project." });
  const b = req.body?.reminders || {};
  const endpoint = str(b.sub?.endpoint, 1000), p256dh = str(b.sub?.keys?.p256dh, 200), auth = str(b.sub?.keys?.auth, 100);
  if (!PUSH_HOST.test(endpoint) || !p256dh || !auth) return res.status(400).json({ error: 'That notification subscription looks wrong. Turn reminders off and on again.' });
  const hash = crypto.createHash('sha256').update(endpoint).digest('hex').slice(0, 32);
  const id = `remind:${hash}`;
  try {
    if (b.off) { await redis(['DEL', id, `remsent:${hash}`]); return res.status(200).json({ ok: true, off: true }); }
    const now = Date.now();
    const quiet = (Array.isArray(b.quiet) ? b.quiet : []).filter((q) => num(q?.[0]) != null && num(q?.[1]) != null).slice(0, 8).map((q) => [Number(q[0]), Number(q[1])]);
    const cap = Math.min(20, Math.max(1, Math.round(Number(b.cap)) || 6));
    const items = cleanItems(b.items, now);
    // A test that hasn't gone out yet survives the next save.
    const prev = JSON.parse((await redis(['GET', id])) || 'null');
    for (const t of prev?.items || []) if (t.k.startsWith('test:') && (t.until ?? t.start) > now && !items.some((i) => i.k === t.k)) items.push(t);
    await redis(['SET', id, JSON.stringify({ sub: { endpoint, keys: { p256dh, auth } }, items, quiet, cap, at: now }), 'EX', String(TTL)]);
    const sent = new Set((await redis(['SMEMBERS', `remsent:${hash}`])) || []);
    const next = items.filter((i) => !sent.has(i.k) && i.until > now).sort((x, y) => x.at - y.at)[0];
    return res.status(200).json({ ok: true, n: items.length, next: next ? { title: next.title, at: next.at } : null });
  } catch (e) {
    return res.status(502).json({ error: `Couldn't save reminders: ${e.message}` });
  }
}
