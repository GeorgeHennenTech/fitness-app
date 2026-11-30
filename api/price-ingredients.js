// Drop this at /api/price-ingredients.js in your Vercel project.
// Requires ANTHROPIC_API_KEY in environment variables.
//
// Accepts: { ingredients: ["chicken breast", "rolled oats", ...] }
// Returns: { prices: [{ name, perGram, perEach, refPrice, refQty, refUnit, note }] }
//
// Produces a REFERENCE price per ingredient — what a typical US grocery store
// charges — so a recipe can be fully costed even for items the user has never
// scanned a receipt for. These are estimates and the app labels them as such;
// a real receipt or a manually-entered price always takes precedence.

export const config = {
  api: {
    bodyParser: { sizeLimit: '1mb' },
  },
};

const SYSTEM_PROMPT = `You estimate typical US grocery prices for cooking ingredients, so a recipe app can approximate what a dish costs.

For each ingredient you receive, give the price of a normal package at a mainstream US supermarket (think Kroger/Safeway/Walmart store brand, national average, current year), then express it as a unit price.

Return STRICT JSON only — no markdown, no commentary:
{
  "prices": [
    {
      "name": "exactly the ingredient name you were given",
      "refPrice": number,        // price of one typical package, in dollars
      "refQty": number,          // size of that package
      "refUnit": "oz" | "lb" | "g" | "kg" | "ml" | "l" | "ea",
      "perGram": number,         // dollars per GRAM, or 0 if not weight-measurable
      "perEach": number,         // dollars per single item, or 0 if not sold by count
      "note": "short basis, under 8 words"
    }
  ]
}

Rules:
- Return one entry for EVERY ingredient given, in the same order, with the name copied exactly as provided.
- perGram must be dollars per gram — a small decimal. Example: chicken breast at $3.99/lb is 3.99/453.6 = 0.0088. Compute it carefully from refPrice and refQty; do not guess it independently.
- perEach applies to things bought as countable units (1 banana, 1 avocado, 1 egg). For a dozen eggs at $3.60, perEach is 0.30. Set perEach to 0 for things not sold by count (flour, oil, rice).
- Many ingredients support BOTH (a banana has a per-item price and a per-gram price). Fill both when both are sensible.
- For spices, extracts, and seasonings sold in small jars, price the jar realistically — these have a high per-gram cost and that is correct, not an error.
- For water, ice, or anything with no meaningful cost, set all prices to 0 and note "negligible".
- Be realistic and middle-of-the-road. Do not price premium organic unless the ingredient name says organic. Do not price bulk/wholesale.
- Round dollar values sensibly; perGram may need 4-5 decimal places.`;

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  // SECOND MODE (no new function; the project is at Vercel's cap):
  //   { mode: 'bls', codes: ['708111', 'FF1101', ...] }
  //   → { bls: { [code]: { value, year, period } } }
  // Latest US-city-average retail prices from the Bureau of Labor Statistics
  // public API (series APU0000 + item code). No key is needed. The app holds
  // the list of foods and turns each value into a price per gram.
  if (req.body?.mode === 'bls') {
    const codes = [...new Set((Array.isArray(req.body.codes) ? req.body.codes : []).map((c) => String(c)))].filter((c) => /^[A-Z0-9]{5,6}$/.test(c)).slice(0, 50);
    if (codes.length === 0) return res.status(400).json({ error: 'codes array required' });
    const bls = {};
    try {
      for (let i = 0; i < codes.length; i += 25) {
        const r = await fetch('https://api.bls.gov/publicAPI/v1/timeseries/data/', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ seriesid: codes.slice(i, i + 25).map((c) => `APU0000${c}`), latest: true }),
        });
        const j = await r.json();
        if (j.status !== 'REQUEST_SUCCEEDED') return res.status(502).json({ error: `BLS: ${(j.message || []).join(' ').slice(0, 200) || j.status || 'request failed'}` });
        for (const sr of j.Results?.series || []) {
          const d = (sr.data || [])[0];
          const v = parseFloat(d?.value);
          // Skip series that stopped being published: only this year or last year counts as current.
          if (d && v > 0 && Number(d.year) >= new Date().getFullYear() - 1) bls[String(sr.seriesID).slice(7)] = { value: v, year: d.year, period: d.period };
        }
      }
      return res.status(200).json({ bls });
    } catch (e) {
      return res.status(502).json({ error: `Could not reach the BLS price service: ${e?.message || e}` });
    }
  }

  const { ingredients } = req.body || {};
  if (!Array.isArray(ingredients) || ingredients.length === 0) {
    return res.status(400).json({ error: 'ingredients array required' });
  }
  if (!process.env.ANTHROPIC_API_KEY) {
    return res.status(500).json({ error: 'ANTHROPIC_API_KEY not configured' });
  }

  const list = ingredients
    .map((s) => String(s || '').trim())
    .filter(Boolean)
    .slice(0, 60);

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
        max_tokens: 4000,
        system: SYSTEM_PROMPT,
        messages: [
          { role: 'user', content: `Price these ingredients:\n${list.map((n) => `- ${n}`).join('\n')}\n\nReturn the JSON now.` },
        ],
      }),
    });

    if (!aiRes.ok) {
      const errText = await aiRes.text();
      return res.status(aiRes.status).json({ error: `Anthropic API: ${errText.slice(0, 300)}` });
    }

    const aiData = await aiRes.json();
    const out = replyText(aiData);
    if (!out) return res.status(500).json({ error: 'Empty response from model' });

    const cleaned = out
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/\s*```\s*$/i, '')
      .trim();

    let parsed;
    try {
      parsed = parseLoose(cleaned);
    } catch (e) {
      return res.status(500).json({ error: `Could not parse model response. First 200 chars: ${cleaned.slice(0, 200)}` });
    }

    const num = (v) => {
      const n = parseFloat(v);
      return Number.isFinite(n) && n >= 0 ? n : 0;
    };

    const prices = Array.isArray(parsed.prices)
      ? parsed.prices
          .map((p) => ({
            name: String(p.name || '').trim(),
            refPrice: num(p.refPrice),
            refQty: num(p.refQty),
            refUnit: String(p.refUnit || '').trim(),
            perGram: num(p.perGram),
            perEach: num(p.perEach),
            note: String(p.note || '').trim(),
          }))
          .filter((p) => p.name)
      : [];

    if (prices.length === 0) {
      return res.status(500).json({ error: 'No prices returned. Try again.' });
    }

    return res.status(200).json({ prices });
  } catch (e) {
    return res.status(502).json({ error: e?.message || 'Pricing failed' });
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
