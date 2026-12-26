// Symptom log: ratings tapped on the Home Screen widget, read by the app and by other tools.
// Reached through /api/weekly-review (see that file), so it doesn't use one of the Hobby plan's 12
// functions. The underscore keeps Vercel from making this file a function. Whoever has the address
// can read and change the log, so the id is random and only the app can make one.
//
//   GET  ?symptoms=<id>&days=<n>                     → { days: [{ date, sleep, … }], labels, start }, oldest first
//   POST { symptom: { id, date, metric, value, label } } → saves one rating (value null clears it)
//   POST { symptomLog: { id, on: true, start } }     → the app makes the log
//   POST { symptomLog: { id, set: [{ date, metric, value }] } } → the app saves several
//   POST { symptomLog: { id, off: true } }           → deletes the log
//
// What is rated is not in this code: a metric is a short key and the widget sends its name as the
// label. Only "sleep" (hours) means something here: the app shares it with the morning check-in.
//
// Storage (Upstash Redis): symptoms:<id> → a hash: "_start", "_label|metric", and one field per
// rating ("date|metric"). One field each, so two ratings saved at once can't undo each other. Unlike the day widget it never
// expires: a baseline has to survive weeks without opening the app.
const DB_URL = () => process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const DB_TOKEN = () => process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const ID = /^[0-9a-f]{32}$/, DATE = /^\d{4}-\d\d-\d\d$/;
const METRIC = /^[a-z]{1,12}$/;
const MAX = { set: 100, fields: 10000, days: 400, label: 24 };
// Sleep is in hours, the rest are 0 to 10. All in halves.
const top = (metric) => (metric === 'sleep' ? 16 : 10);

async function redis(cmd) {
  const r = await fetch(DB_URL(), { method: 'POST', headers: { Authorization: `Bearer ${DB_TOKEN()}`, 'Content-Type': 'application/json' }, body: JSON.stringify(cmd) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(j.error || `Database error ${r.status}`);
  return j.result;
}
// A real day, no later than tomorrow: the phone can be a day ahead of the server's clock.
function dayOk(s) {
  if (typeof s !== 'string' || !DATE.test(s)) return false;
  const t = Date.parse(`${s}T00:00:00Z`);
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === s && t <= Date.now() + 86400000;
}
function valueOk(metric, v) {
  if (typeof metric !== 'string' || !METRIC.test(metric)) return false;
  return v === null || (typeof v === 'number' && v >= 0 && v <= top(metric) && Number.isInteger(v * 2));
}
const entryOk = (e) => !!e && dayOk(e.date) && valueOk(e.metric, e.value);
async function save(id, list) {
  const put = list.filter((e) => e.value !== null), del = list.filter((e) => e.value === null);
  if (put.length) await redis(['HSET', `symptoms:${id}`, ...put.flatMap((e) => [`${e.date}|${e.metric}`, String(e.value)])]);
  if (del.length) await redis(['HDEL', `symptoms:${id}`, ...del.map((e) => `${e.date}|${e.metric}`)]);
}
const startOf = async (id) => (ID.test(String(id || '')) ? redis(['HGET', `symptoms:${id}`, '_start']) : null);

export async function symptomsHandler(req, res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  if (!DB_URL() || !DB_TOKEN()) return res.status(503).json({ error: "The symptom log isn't set up on the server: the database isn't connected to this project." });
  try {
    if (req.method === 'GET') {
      const id = String(req.query?.symptoms || '');
      const start = await startOf(id);
      if (!start) return res.status(404).json({ error: 'Unknown symptom log address.' });
      const n = Math.min(MAX.days, Math.max(1, Math.round(Number(req.query?.days)) || 42));
      const from = new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
      const flat = (await redis(['HGETALL', `symptoms:${id}`])) || [];
      const byDay = {}, labels = {};
      for (let i = 0; i + 1 < flat.length; i += 2) {
        const [date, metric] = String(flat[i]).split('|');
        if (date === '_label') { labels[metric] = flat[i + 1]; continue; }
        if (!metric || date < from) continue;
        (byDay[date] ||= { date })[metric] = Number(flat[i + 1]);
      }
      return res.status(200).json({ days: Object.values(byDay).sort((a, b) => (a.date < b.date ? -1 : 1)), labels, start });
    }
    const s = req.body?.symptom;
    if (s) {
      if (!(await startOf(s.id))) return res.status(404).json({ error: 'Unknown symptom log address.' });
      if (!entryOk(s)) return res.status(400).json({ error: 'That rating looks wrong.' });
      if (Number(await redis(['HLEN', `symptoms:${s.id}`])) >= MAX.fields) return res.status(429).json({ error: 'The symptom log is full.' });
      const label = String(s.label || '').trim().slice(0, MAX.label);
      if (label) await redis(['HSET', `symptoms:${s.id}`, `_label|${s.metric}`, label]);
      await save(s.id, [s]);
      return res.status(200).json({ ok: true, date: s.date, metric: s.metric, value: s.value });
    }
    const f = req.body?.symptomLog || {};
    if (!ID.test(String(f.id || ''))) return res.status(400).json({ error: 'That symptom log id looks wrong.' });
    if (f.off) { await redis(['DEL', `symptoms:${f.id}`]); return res.status(200).json({ ok: true, off: true }); }
    if (f.on) {
      if (!dayOk(f.start)) return res.status(400).json({ error: 'That start day looks wrong.' });
      await redis(['HSETNX', `symptoms:${f.id}`, '_start', f.start]);
    } else if (!(await startOf(f.id))) return res.status(404).json({ error: 'Unknown symptom log address.' });
    const list = Array.isArray(f.set) ? f.set : [];
    if (list.length > MAX.set || !list.every(entryOk)) return res.status(400).json({ error: 'Those ratings look wrong.' });
    await save(f.id, list);
    return res.status(200).json({ ok: true, saved: list.length });
  } catch (e) {
    return res.status(502).json({ error: `Symptom log error: ${e.message}` });
  }
}
