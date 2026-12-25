// The rules for every notification: what each type says, when it may be sent, and which ones win
// on a busy day. Shared by the app (which plans the next few days) and send.mjs (which decides what
// goes out right now), so this folder has to stay free of anything that only works in one of them.

export const NOTIFY_TYPES = [
  { id: 'next', name: 'Up next', about: 'Before items marked Notify me', go: 'day', lead: 15 },
  { id: 'morning', name: 'Morning', about: 'What kind of day it is, and what comes first', go: 'day', at: '', window: 120 },
  { id: 'food', name: 'Protein left', about: 'Only when 30 g or more is left', go: 'food', at: '18:00', window: 180 },
  { id: 'anytime', name: 'Anytime nudges', about: 'At the time you set on the item', go: 'day', window: 120 },
  { id: 'due', name: 'To-dos due', about: 'On the day something is due', go: 'todo', at: '09:00', window: 360 },
  { id: 'kitchen', name: 'Use it soon', about: 'Food close to its date, one a day', go: 'pantry', at: '16:00', window: 240 },
  { id: 'review', name: 'Weekly review', about: 'Sundays, until the review is done', go: 'review', at: '18:00', window: 240 },
  { id: 'note', name: 'Notes to self', about: 'At the time set on the note', go: 'day', window: 30 },
];
// Over the daily cap, the first ones here are kept. Notes don't count towards the cap.
export const NOTIFY_KEEP = ['due', 'next', 'food', 'anytime', 'kitchen', 'morning', 'review'];
export const NOTIFY = { merge: 10, proteinMin: 30, kitchenDays: 2, cap: 6, quiet: { on: true, from: '22:00', to: '06:00' } };
const MIN = 60000;
const typeOf = (id) => NOTIFY_TYPES.find((t) => t.id === id);
const mins = (v) => { const m = /^(\d\d?):(\d\d)$/.exec(String(v ?? '')); return m && +m[1] < 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : null; };
const hhmm = (v, d) => (mins(v) != null ? v : d);
// 1035 → "5:15 PM"; short: "7:00" in the morning.
export function notifyClock(min, short) { const m = ((Math.round(min) % 1440) + 1440) % 1440, h = Math.floor(m / 60); return `${h % 12 || 12}:${String(m % 60).padStart(2, '0')}${h < 12 ? (short ? '' : ' AM') : ' PM'}`; }
// Local date and minute → a moment.
export function notifyMs(date, min) { const [y, m, d] = date.split('-').map(Number); return new Date(y, m - 1, d, 0, min).getTime(); }

export function notifyClean(raw) {
  const types = {};
  for (const t of NOTIFY_TYPES) {
    const r = raw?.types?.[t.id] || {}; const o = { on: r.on !== false };
    if (t.lead) o.lead = [5, 10, 15, 30, 60].includes(Number(r.lead)) ? Number(r.lead) : t.lead;
    if (t.at !== undefined) o.at = hhmm(r.at, t.at);
    types[t.id] = o;
  }
  const cap = Math.round(Number(raw?.cap));
  return { types, quiet: { on: raw?.quiet?.on !== false, from: hhmm(raw?.quiet?.from, NOTIFY.quiet.from), to: hhmm(raw?.quiet?.to, NOTIFY.quiet.to) }, cap: cap >= 1 && cap <= 20 ? cap : NOTIFY.cap, hideFood: !!raw?.hideFood };
}
// Is a time of day (minutes) inside quiet hours? They may run over midnight.
export function notifyInQuiet(q, min) { if (!q?.on) return false; const a = mins(q.from), b = mins(q.to); return a === b ? false : a < b ? min >= a && min < b : min >= a || min < b; }
// Quiet hours as moments, from the night before the first date to the night of the last.
export function notifyQuiet(q, dates) {
  if (!q?.on || !dates.length) return [];
  const a = mins(q.from), b = mins(q.to); if (a === b) return [];
  const end = a < b ? b : b + 1440;
  return [[notifyMs(dates[0], a - 1440), notifyMs(dates[0], end - 1440)], ...dates.map((d) => [notifyMs(d, a), notifyMs(d, end)])];
}

const cap1 = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const cut = (s, n) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const money = (n) => `$${Number.isInteger(n) ? n : n.toFixed(2)}`;
// "Push" → "push day", "Legs" → "leg day"; longer names stay as you wrote them.
export function notifyDayName(name, dayType) {
  if (dayType === 'rest') return 'rest day';
  const n = String(name || '').trim(); if (!n) return `${dayType || 'rest'} day`;
  const m = /^(push|pull|legs?|upper|lower|cardio|chest|back|arms?|shoulders?)( day)?$/i.exec(n);
  return m ? `${m[1].toLowerCase().replace(/^(leg|arm|shoulder)s$/, '$1')} day` : n;
}

// Everything that could be sent on these days, from what the app knows now. Finished things aren't in it.
// day: { date, items (timed ones and Anytime), done, dayType, session, wake, up, food: { protein, kcal },
//        due: [{ text, amount, repeat }], kitchen: { name, days }, review, notes: [{ id, text, min }] }
export function notifyPlan(days, rawCfg, now) {
  const cfg = notifyClean(rawCfg), out = [];
  for (const d of days) {
    const add = (type, key, min, x, untilMin) => {
      const t = typeOf(type); if (!cfg.types[type].on || min == null) return;
      const at = notifyMs(d.date, min), until = notifyMs(d.date, untilMin ?? min + t.window);
      if (until > now) out.push({ k: `${type}:${d.date}:${key}`, type, day: d.date, at, until, url: `/?go=${t.go}`, ...x });
    };
    const open = (d.items || []).filter((x) => x.kind !== 'divider' && !x.skipped && !d.done?.[x.id]);
    const line = open.filter((x) => !x.anytime), anys = open.filter((x) => x.anytime);
    const dayName = notifyDayName(d.session, d.dayType);
    for (const x of line) {
      if (!x.notify) continue;
      const lift = x.kind === 'workout';
      const name = lift ? (d.dayType === 'cardio' ? 'Cardio' : 'Lift') : x.title;
      const steps = x.steps?.length ? ` ${x.steps.map((s) => s.text).join(', ')}` : '';
      add('next', `${x.id}:${x.start}`, x.start - cfg.types.next.lead, { name: cut(name, 50), start: notifyMs(d.date, x.start), title: name, body: cut(`${lift ? `${cap1(dayName)} at` : 'At'} ${notifyClock(x.start)}${steps && `.${steps}`}`, 200) }, x.start);
    }
    if (!d.up) {
      const f = line[0];
      add('morning', 'm', mins(cfg.types.morning.at) ?? d.wake, { title: cut(`Today: ${dayName}`, 60), body: f ? `First up: ${cut(f.title.toLowerCase(), 50)} at ${notifyClock(f.start, true)}` : 'Nothing on the clock.' });
    }
    if (d.food && Math.round(d.food.protein) >= NOTIFY.proteinMin) {
      const g = Math.round(d.food.protein), k = Math.round(d.food.kcal / 10) * 10;
      add('food', 'f', mins(cfg.types.food.at), cfg.hideFood ? { title: 'Still some protein to go', body: 'Tap for ideas that fit.' }
        : { title: `${g} g protein to go`, body: k >= 50 ? `About ${k.toLocaleString('en-US')} kcal left. Tap for ideas that fit.` : 'Calories are used up. Tap for lean ideas.' });
    }
    for (const at of [...new Set(anys.map((x) => x.nudge).filter(Boolean))]) {
      const mine = anys.find((x) => x.nudge === at), more = anys.length - 1;
      add('anytime', at, mins(at), { title: `Still open: ${cut(mine.title.toLowerCase(), 50)}`, body: more ? `And ${more} more. No set time.` : 'No set time.' });
    }
    if (d.due?.length) {
      const [t, ...rest] = d.due; const a = [t.amount ? money(t.amount) : '', t.repeat ? `repeats ${t.repeat}` : ''].filter(Boolean).join(', ');
      add('due', 'd', mins(cfg.types.due.at), { title: `Due today: ${cut(t.text.toLowerCase() === t.text ? t.text : t.text.charAt(0).toLowerCase() + t.text.slice(1), 60)}`, body: [a && cap1(a), rest.length && (a ? `And ${rest.length} more` : `${rest.length} more due today`)].filter(Boolean).join('. ') || 'Tap to tick it off.' });
    }
    if (d.kitchen) {
      const { name, days: n } = d.kitchen, by = n === 0 ? 'today' : n === 1 ? 'by tomorrow' : `by ${new Date(notifyMs(d.date, 720 + n * 1440)).toLocaleDateString('en-US', { weekday: 'long' })}`;
      add('kitchen', 'k', mins(cfg.types.kitchen.at), { title: `Use the ${cut(name.toLowerCase(), 40)} ${by}`, body: 'Tap for recipes, or freeze it.' });
    }
    if (d.review) add('review', 'r', mins(cfg.types.review.at), { title: 'Your week is ready to review', body: 'About 5 minutes' });
    for (const n of d.notes || []) add('note', `${n.id}:${n.min}`, n.min, { title: 'Note to self', body: cut(n.text, 200) });
  }
  return out.sort((a, b) => a.at - b.at);
}

// The words at the moment of sending: "in 15 min" is worked out then, so a late one is still right.
export function notifyText(i, now) {
  if (i.type !== 'next' || !i.name || !(i.start > 0)) return { title: i.title, body: i.body || '' };
  const n = Math.round((i.start - now) / MIN);
  return { title: n < 1 ? `${i.name} now` : `${i.name} in ${n} min`, body: i.body || '' };
}
const until = (i) => i.until ?? i.start;
// When it can really go out: its time, or the end of quiet hours if that comes later.
function openAt(i, quiet, now) { let t = Math.max(i.at, 0); for (const [a, b] of quiet) if (t >= a && t < b) t = b; const n = Math.max(t, now); for (const [a, b] of quiet) if (n >= a && n < b) return Math.max(t, b); return t; }
function group(list) {
  const out = [];
  for (const i of [...list].sort((a, b) => a.t - b.t)) { const g = out[out.length - 1]; if (g && i.t - g[0].t <= NOTIFY.merge * MIN) g.push(i); else out.push([i]); }
  return out;
}
const rank = (i) => { const r = NOTIFY_KEEP.indexOf(i.type); return r < 0 ? NOTIFY_KEEP.length : r; };
// What to send right now. sent: the keys already sent, plus one "#day:…" mark per counted notification.
export function notifyDue({ items, sent, now, quiet = [], cap = NOTIFY.cap }) {
  const left = (items || []).filter((i) => !sent.has(i.k)).map((i) => ({ type: 'next', ...i, t: i.type === 'test' ? i.at : openAt(i, quiet, now) })).filter((i) => i.t < until(i) && now < until(i));
  const make = (g, mark) => {
    const byRank = [...g].sort((a, b) => rank(a) - rank(b) || a.t - b.t), first = byRank[0], rest = byRank.slice(1), text = notifyText(first, now);
    const also = rest.map((i) => (i.type === 'note' ? i.body : notifyText(i, now).title)).join('. ');
    return { ...text, body: also ? `${text.body}${/[.!?]$/.test(text.body) || !text.body ? '' : '.'} Also: ${also}`.trim() : text.body, type: first.type, url: first.url || '/', tag: first.k, ks: g.map((i) => i.k), mark, until: Math.min(...g.map(until)) };
  };
  const out = left.filter((i) => i.type === 'test' && i.t <= now).map((i) => make([i], null));
  const notes = left.filter((i) => i.type === 'note'), rest = left.filter((i) => i.type !== 'note' && i.type !== 'test');
  const groups = [];
  for (const day of new Set(rest.map((i) => i.day))) {
    const used = [...sent].filter((k) => k.startsWith(`#${day}:`)).length;
    // The day's places go to the most important ones still to come, so an early one can't use up a later one's.
    const gs = group(rest.filter((i) => i.day === day)).map((g) => ({ g, r: Math.min(...g.map(rank)) })).sort((a, b) => a.r - b.r || a.g[0].t - b.g[0].t);
    groups.push(...gs.slice(0, Math.max(0, cap - used)).map(({ g }) => ({ g, day })));
  }
  const loose = [];
  for (const n of notes) { const x = groups.find(({ g }) => Math.abs(g[0].t - n.t) <= NOTIFY.merge * MIN); if (x) x.g.push(n); else loose.push(n); }
  for (const { g, day } of groups) if (Math.min(...g.map((i) => i.t)) <= now) out.push(make(g, `#${day}:${g[0].k}`));
  for (const g of group(loose)) if (g[0].t <= now) out.push(make(g, null));
  return out;
}
