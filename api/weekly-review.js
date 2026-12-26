// Drop this at /api/weekly-review.js in your Vercel project.
// Add ANTHROPIC_API_KEY to your Vercel environment variables.

import { remindersHandler } from './_reminders.js';
import { widgetHandler } from './_widget.js';
import { symptomsHandler } from './_symptoms.js';

export default async function handler(req, res) {
  // The Home Screen widget reads its feed with GET: see _widget.js.
  if (req.method === 'GET' && req.query?.widget) return widgetHandler(req, res);
  if (req.method === 'GET' && req.query?.symptoms) return symptomsHandler(req, res); // see _symptoms.js
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  // Day-tab reminders ride on this function (the Hobby plan allows 12): see _reminders.js.
  if (req.body?.reminders) return remindersHandler(req, res);
  if (req.body?.widgetTick || req.body?.widgetFeed) return widgetHandler(req, res);
  if (req.body?.symptom || req.body?.symptomLog) return symptomsHandler(req, res);

  const { weekStart, goals, workouts, nutrition, weights } = req.body || {};

  if (!process.env.ANTHROPIC_API_KEY) {
    return res.status(500).json({ error: 'ANTHROPIC_API_KEY not configured' });
  }

  // Compress the data into a compact text summary for the model
  const lines = [];
  lines.push(`Week of ${weekStart}.`);
  if (goals) {
    lines.push(`Goals: target ${goals.target} lb at ${goals.bfTarget}% BF; weekly loss ${goals.weeklyLossMin}-${goals.weeklyLossMax} lb.`);
    if (goals.macros) {
      const m = goals.macros;
      lines.push(`Macros (lift/cardio/rest): cal ${m.lift?.cal}/${m.cardio?.cal}/${m.rest?.cal}; protein ${m.lift?.protein}/${m.cardio?.protein}/${m.rest?.protein}g.`);
    }
  }

  if (workouts?.length) {
    lines.push('\nWORKOUTS:');
    for (const w of workouts) {
      const completedCount = Object.values(w.completed || {}).filter(Boolean).length;
      const setsSummary = [];
      for (const ex in (w.sets || {})) {
        if (['scheduleDay', 'notes', 'completed'].includes(ex)) continue;
        const arr = w.sets[ex];
        if (!Array.isArray(arr)) continue;
        const logged = arr.filter(s => s.weight || s.reps);
        if (logged.length) {
          setsSummary.push(`${ex}: ${logged.map(s => `${s.weight || '?'}×${s.reps || '?'}`).join('/')}`);
        }
      }
      lines.push(`  ${w.date} (D${w.scheduleDay}, ${completedCount} done): ${setsSummary.join(' | ') || '(no sets logged)'}`);
    }
  } else {
    lines.push('\nWORKOUTS: none logged this week.');
  }

  if (nutrition?.length) {
    lines.push('\nNUTRITION (daily totals):');
    for (const n of nutrition) {
      lines.push(`  ${n.date}: ${Math.round(n.totals.cal)} cal, ${Math.round(n.totals.protein)}g protein, ${Math.round(n.totals.carbs)}g carbs, ${Math.round(n.totals.fat)}g fat`);
    }
  } else {
    lines.push('\nNUTRITION: nothing logged this week.');
  }

  if (weights?.length) {
    lines.push('\nWEIGHT:');
    for (const w of weights) {
      lines.push(`  ${w.date}: ${w.weight} lb${w.bf ? ` (${w.bf}% BF)` : ''}`);
    }
  }

  const dataDump = lines.join('\n');

  const systemPrompt = `You are a knowledgeable, honest fitness coach reviewing a lifter's week. The user is on a body recomposition cut targeting lean athletic 200lb @ 10-11% BF. Be direct, specific, and concise.

Write a 4-6 sentence weekly review. Cover:
1. What went well (1 sentence)
2. What's off-track or concerning (1-2 sentences, be honest)
3. The single most important adjustment for next week (1-2 sentences)
4. End with one short motivating line that's earned, not generic

Use plain text, no markdown. No greetings, no "Here's your review:" preamble. Use specific numbers from the data. If something is missing (e.g. no nutrition logged), call it out — don't pretend.`;

  try {
    const aiRes = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': process.env.ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: 'claude-opus-4-8',
        max_tokens: 600,
        system: systemPrompt,
        messages: [{ role: 'user', content: dataDump }],
      }),
    });

    if (!aiRes.ok) {
      const errText = await aiRes.text();
      return res.status(aiRes.status).json({ error: `Anthropic API: ${errText}` });
    }

    const aiData = await aiRes.json();
    const text = replyText(aiData);
    if (!text) {
      return res.status(500).json({ error: 'Empty response from Claude' });
    }

    return res.status(200).json({ review: text });
  } catch (e) {
    return res.status(500).json({ error: e.message || 'Unknown error' });
  }
}

// The reply's text, skipping any non-text blocks (models that think first put
// a thinking block ahead of the answer, so content[0] is not always the text).
function replyText(aiData) {
  return (aiData?.content || [])
    .filter((b) => b && b.type === 'text' && typeof b.text === 'string')
    .map((b) => b.text)
    .join('')
    .trim();
}

// JSON.parse that tolerates a sentence or code fence around the JSON.
function parseLoose(text) {
  try {
    return JSON.parse(text);
  } catch (e) {
    const s = text.indexOf('{');
    const end = text.lastIndexOf('}');
    if (s === -1 || end <= s) throw e;
    return JSON.parse(text.slice(s, end + 1));
  }
}
