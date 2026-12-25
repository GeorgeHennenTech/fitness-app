// Sends due reminders. Run every 5 minutes by .github/workflows/reminders.yml.
// Every type has its own send window (rules.mjs). Past it, the notification is dropped, never sent late.
// Quiet hours, the daily cap and merging are decided here, at the moment of sending. Each one is sent once.
// Needs: KV_REST_API_URL, KV_REST_API_TOKEN, VAPID_PRIVATE_KEY (GitHub secrets).
import webpush from 'web-push';
import { notifyDue } from './rules.mjs';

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
    for (const n of notifyDue({ items: rec.items, sent, now, quiet: rec.quiet, cap: rec.cap })) {
      try {
        await webpush.sendNotification(rec.sub, JSON.stringify({ title: n.title, body: n.body, tag: n.tag, type: n.type, url: n.url }), { TTL: Math.max(60, Math.round((n.until - now) / 1000)), urgency: 'high' });
        sentN++;
      } catch (e) {
        if (e.statusCode === 404 || e.statusCode === 410) { await redis(['DEL', key, `remsent:${hash}`]); console.log('A subscription has expired; removed it.'); break; }
        // This log is public (so is the repo): the type only, never the text.
        warn(`Couldn't send a "${n.type}" notification: ${e.statusCode || e.message}`);
        continue;
      }
      await redis(['SADD', `remsent:${hash}`, ...n.ks, ...(n.mark ? [n.mark] : [])]);
      await redis(['EXPIRE', `remsent:${hash}`, String(4 * 86400)]);
    }
  }
  console.log(`Checked ${keys.length} device(s), sent ${sentN} reminder(s).`);
}

main().catch((e) => { warn(`Reminder run failed: ${e.message}`); process.exit(0); });
