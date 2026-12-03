// Sends due reminders. Run every 5 minutes by .github/workflows/reminders.yml.
// A reminder is due from its send time (15 minutes before the item) until the item starts,
// so a timer run that comes late still gets it to you in time. Each one is sent once.
// Needs: KV_REST_API_URL, KV_REST_API_TOKEN, VAPID_PRIVATE_KEY (GitHub secrets).
import webpush from 'web-push';

const VAPID_PUBLIC = 'BCNLKxQoF4h7l4GwDrNY3bgROkrn1zDfw9-gQtydh-ChVCiBzY_xmBgPnqxi22JWNG-6g2B3pQeXo91BUWYJMM4';
const DB_URL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const DB_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const PRIVATE = process.env.VAPID_PRIVATE_KEY;
const SUBJECT = process.env.VAPID_SUBJECT || 'https://github.com/GeorgeHennenTech/fitness-app';

// Warn instead of failing: a failing scheduled run emails you every 5 minutes.
const warn = (m) => console.log(`::warning::${m}`);
if (!DB_URL || !DB_TOKEN || !PRIVATE) { warn('Reminders are not set up: add KV_REST_API_URL, KV_REST_API_TOKEN and VAPID_PRIVATE_KEY as repository secrets.'); process.exit(0); }
webpush.setVapidDetails(SUBJECT, VAPID_PUBLIC, PRIVATE);

async function redis(cmd) {
  const r = await fetch(DB_URL, { method: 'POST', headers: { Authorization: `Bearer ${DB_TOKEN}`, 'Content-Type': 'application/json' }, body: JSON.stringify(cmd) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(j.error || `Database error ${r.status}`);
  return j.result;
}

async function main() {
  const now = Date.now();
  const keys = [];
  let cursor = '0';
  do { const [c, ks] = await redis(['SCAN', cursor, 'MATCH', 'remind:*', 'COUNT', '100']); cursor = String(c); keys.push(...ks); } while (cursor !== '0');
  let sentN = 0;
  for (const key of keys) {
    const hash = key.slice('remind:'.length);
    const rec = JSON.parse((await redis(['GET', key])) || 'null');
    if (!rec?.sub) continue;
    const sent = new Set((await redis(['SMEMBERS', `remsent:${hash}`])) || []);
    const due = (rec.items || []).filter((i) => !sent.has(i.k) && i.at <= now && now < i.start).sort((a, b) => a.at - b.at);
    for (const i of due) {
      try {
        await webpush.sendNotification(rec.sub, JSON.stringify({ title: i.title, body: i.body, tag: i.k }), { TTL: Math.max(60, Math.round((i.start - now) / 1000)), urgency: 'high' });
        sentN++;
      } catch (e) {
        if (e.statusCode === 404 || e.statusCode === 410) { await redis(['DEL', key, `remsent:${hash}`]); console.log('A subscription has expired; removed it.'); break; }
        warn(`Couldn't send "${i.title}": ${e.statusCode || ''} ${e.body || e.message}`);
        continue;
      }
      await redis(['SADD', `remsent:${hash}`, i.k]);
      await redis(['EXPIRE', `remsent:${hash}`, String(4 * 86400)]);
    }
  }
  console.log(`Checked ${keys.length} device(s), sent ${sentN} reminder(s).`);
}

main().catch((e) => { warn(`Reminder run failed: ${e.message}`); process.exit(0); });
