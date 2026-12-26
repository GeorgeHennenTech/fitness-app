// Drop this at /api/estimate-meal.js in your Vercel project (replaces the
// existing file). Requires ANTHROPIC_API_KEY in environment variables.
//
// Accepts ONE of:
//   { text: "Cava bowl with white rice, double chicken, hummus, ..." }
//   { text, weighed: [{ name, grams }] }  — a weighed list; weights are kept as given
//   { base64, mimeType }  — a screenshot (restaurant app order, menu, a
//                           nutrition panel) or a photo of the meal
// Returns: { name, cal, protein, carbs, fat, note, confidence, items[], micros }
//
// SECOND MODE — micronutrient backfill (no new function; we're at Vercel's
// 12-function cap):
//   { mode: 'micros', foods: [{ id, name, serving?, servings?, cal?, protein?,
//                               carbs?, fat?, ingredients?: [{qty,unit,name}] }] }
//   → { results: { [id]: { fiber: 4.2, vitaminC: 31, ... } } }
//   Values are for ONE serving of each food (for a recipe: the whole ingredient
//   list divided by `servings`).
//
// THIRD MODE — restaurant lookup: { mode: 'restaurant', text } searches the web
// for the restaurant's published nutrition. See handleRestaurant below.
//
// items[] is the per-ingredient breakdown: each component with its estimated
// weight and its own macros. Totals are RECOMPUTED server-side as the sum of
// items, so the numbers the user sees always add up — that's the whole point
// of showing the breakdown.

export const config = {
  api: {
    bodyParser: { sizeLimit: '10mb' },
  },
};

// Micronutrients the AI is asked to estimate. Keys/units MUST match the app's
// MICRONUTRIENTS table. AI_MICROS is the core set returned with every meal
// estimate; the 'micros' fill mode also covers amino acids and carotenoids
// (AI_MICROS_ALL) so no nutrient is left untracked. The app marks every
// AI-supplied value as an estimate.
const AI_MICROS = [
  ['fiber','g'],['sugar','g'],['addedSugar','g'],['cholesterol','mg'],['caffeine','mg'],['choline','mg'],
  ['vitaminA','mcg RAE'],['vitaminC','mg'],['vitaminD','mcg'],['vitaminE','mg'],['vitaminK','mcg'],
  ['thiamin','mg'],['riboflavin','mg'],['niacin','mg'],['pantothenic','mg'],['vitaminB6','mg'],['folate','mcg DFE'],['vitaminB12','mcg'],
  ['calcium','mg'],['iron','mg'],['magnesium','mg'],['phosphorus','mg'],['potassium','mg'],['sodium','mg'],
  ['zinc','mg'],['copper','mg'],['manganese','mg'],['selenium','mcg'],
  ['satFat','g'],['monoFat','g'],['polyFat','g'],['transFat','g'],['omega3ALA','g'],['omega3EPA','g'],['omega3DHA','g'],
];
const MICRO_KEY_LIST = AI_MICROS.map(([k, u]) => `${k} (${u})`).join(', ');
const AI_MICROS_ALL = [
  ...AI_MICROS,
  ['histidine','g'],['isoleucine','g'],['leucine','g'],['lysine','g'],['methionine','g'],['phenylalanine','g'],
  ['threonine','g'],['tryptophan','g'],['valine','g'],['arginine','g'],['alanine','g'],['asparticAcid','g'],
  ['glutamicAcid','g'],['glycine','g'],['proline','g'],['serine','g'],['tyrosine','g'],['cystine','g'],
  ['betaCarotene','mcg'],['alphaCarotene','mcg'],['lycopene','mcg'],['luteinZea','mcg'],['betaCrypto','mcg'],
];
const MICRO_KEY_LIST_ALL = AI_MICROS_ALL.map(([k, u]) => `${k} (${u})`).join(', ');

function cleanMicros(obj, keys = AI_MICROS) {
  if (!obj || typeof obj !== 'object') return null;
  const out = {};
  for (const [k] of keys) {
    const v = parseFloat(obj[k]);
    if (isFinite(v) && v > 0) out[k] = +v.toFixed(3);
  }
  return Object.keys(out).length ? out : null;
}

const MICROS_PROMPT = `You estimate micronutrients for foods, meals and recipes, using standard food-composition data (USDA FoodData Central-style values) for each ingredient and summing them.

For EACH food you're given, return the amount in ONE serving:
- If it has an ingredient list, sum the micronutrients of every ingredient at the stated quantities, then divide by "servings" (default 1).
- Otherwise use the name, serving size and macros to identify the food and estimate a typical serving.

Keys and units (use exactly these keys; amounts in these units):
${MICRO_KEY_LIST_ALL}

Some foods come with "known": values already measured for that serving (from a database or label). Treat those as fact, use them to pin down what the food is and how big the serving is, and do NOT return those keys. Return every OTHER key.

Rules:
- Cover every key that isn't known. Amino acids: use the typical amino-acid profile of each protein source, scaled to the food's protein; all 18 amino acids together must not exceed the food's protein in grams. Carotenoids: typical values for the plant (or egg/dairy) ingredients; zero for foods with none.
- Numbers only. Omit a key (or use 0) when the food genuinely has none of it — e.g. no vitamin B12 in plant foods, no cholesterol in oils, caffeine only in coffee/tea/energy drinks/chocolate.
- Be realistic: sodium includes salt added in the recipe; account for cooking oils and sauces.
- Keep satFat + monoFat + polyFat + transFat at or below the food's total fat if fat is given.

Return STRICT JSON only, no markdown:
{ "results": { "<id>": { "<key>": number, ... }, ... } }
Include every id you were given.`;

const SYSTEM_PROMPT = `You estimate the nutrition of ONE meal/serving so it can be logged in a fitness tracker. Input is either a text description, a screenshot of a restaurant order / menu / nutrition panel, or a photo of food.

Your job is to show your work. Break the meal into its visible/stated components, estimate each one's weight, and give each one its own macros. The user will check your arithmetic — so the components must sum to the total.

Return STRICT JSON only — no markdown, no commentary — in this exact shape:
{
  "name": "short meal name",
  "items": [
    {
      "name": "component name",
      "grams": number,
      "portion": "human-readable portion, e.g. '~6 oz' or '1 cup cooked'",
      "cal": number,
      "protein": number,
      "carbs": number,
      "fat": number,
      "basis": "how you identified/sized it, under 8 words",
      "brand": "brand name if this is a packaged product whose brand you can see or that was named, else empty string",
      "product": "product name without the brand, e.g. 'Vanilla Greek Yogurt', else empty string",
      "servings": number
    }
  ],
  "cal": number,
  "protein": number,
  "carbs": number,
  "fat": number,
  "confidence": "high" | "medium" | "low",
  "note": "one short sentence on assumptions, or empty string",
  "micros": { "<key>": number },
  "label": null
}

Rules for items:
- Break the meal into the components a person would actually name: proteins, starches, vegetables, sauces/dressings, oils, cheese, toppings. Aim for 2-8 items. Don't split into spices or trivia.
- ALWAYS include cooking fats, oils, sauces and dressings as their own line if they're plausibly present. These are where hidden calories live and where a black-box estimate loses credibility.
- "grams" is your estimated cooked/as-served weight of that component. Be realistic about portion sizes — use visual cues in a photo (plate size, utensil scale, thickness) and stated sizes in text.
- Each item's macros are for the weight you stated, NOT per 100g.
- The top-level cal/protein/carbs/fat MUST equal the sum of the items. Add them up and check before answering.
- Calories for each item should roughly reconcile with its own macros (4/4/9 per g of protein/carb/fat).
- "brand"/"product": only for packaged, branded foods (visible packaging or logo, or the brand named in the text). Never guess a brand for home-cooked or loose food. "servings" is how many of the package's labelled servings this item is (e.g. 1 container, 2 bars); 0 when there is no brand.

Other rules:
- Estimate for the SINGLE serving/meal described (e.g. one Cava bowl as ordered), not the whole menu. Account for words like "double" or "extra".
- If a published nutrition panel is visible in an image, read the ACTUAL numbers rather than estimating. In that case return ONE item representing the product, with the panel's serving size and numbers, and set confidence to "high". Also set "label" to {"serving": "the panel's serving size as printed", "cal": number, "protein": number, "carbs": number, "fat": number} for ONE labelled serving; otherwise "label" is null.
- "name": concise, e.g. "Cava chicken bowl" — don't dump the whole description.
- Round all macros to whole numbers.
- "confidence": "high" only for nutrition panels or precisely stated portions. "medium" for a clear photo of a recognizable dish. "low" when portions are ambiguous, food is obscured, or a sauce/oil quantity is a guess.
- If the person supplied context with specific amounts, base those items on it and let confidence reflect it.
- "note": briefly flag the biggest assumption ("assumed 1 tbsp oil in the pan"). Keep under 12 words. Empty string if genuinely confident.
- "micros": your estimate for the WHOLE meal (all items summed), using standard food-composition values per component. Keys and units: ${MICRO_KEY_LIST}. Omit keys that are essentially zero. If a nutrition panel is visible, use its stated values (sodium, fiber, sugar, etc.) where given.
- If the input clearly isn't food, return {"name":"","items":[],"cal":0,"protein":0,"carbs":0,"fat":0,"confidence":"low","note":"not a meal"}.`;

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  if (req.body?.mode === 'micros') return handleMicros(req, res);
  if (req.body?.mode === 'restaurant') return handleRestaurant(req, res);

  const { text, base64, mimeType, afterBase64 } = req.body || {};
  // Weighed list (spoken in the app): the amounts are facts, not guesses.
  const weighed = !base64 && Array.isArray(req.body?.weighed) ? req.body.weighed.slice(0, 30) : null;
  // Before/after mode: a second photo of the plate once the person has finished.
  const beforeAfter = !!(base64 && afterBase64);
  if (!text && !base64) {
    return res.status(400).json({ error: 'text or image required' });
  }
  if (!process.env.ANTHROPIC_API_KEY) {
    return res.status(500).json({ error: 'ANTHROPIC_API_KEY not configured' });
  }

  // Build the user message content — text, image, or both
  const content = [];
  if (beforeAfter) content.push({ type: 'text', text: 'Photo 1: the meal BEFORE eating.' });
  if (base64) {
    content.push({
      type: 'image',
      source: {
        type: 'base64',
        media_type: mimeType === 'image/png' ? 'image/png' : 'image/jpeg',
        data: base64,
      },
    });
  }
  if (beforeAfter) {
    content.push({ type: 'text', text: 'Photo 2: the same plate AFTER eating, showing what was left.' });
    content.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: afterBase64 } });
  }
  const ctx = text ? String(text).slice(0, 4000) : '';
  content.push({
    type: 'text',
    text: beforeAfter
      ? `Estimate the macros for what the person ACTUALLY ATE: the food in photo 1 minus whatever remains in photo 2. For each component, estimate how much was served, subtract what is left, and report only the eaten amount as that item's grams and macros. Leave out components that were not touched. Totals and micros must cover only what was eaten. In "note", say roughly how much was eaten (for example "ate about 70% of the rice, all the chicken"). If the two photos do not look like the same meal, estimate the full meal from photo 1 and say so in "note".${ctx ? `\n\nThe person added this context — treat it as authoritative where it states portions, ingredients or cooking fats:\n\n${ctx}` : ''}`
      : base64 && ctx
      ? `Estimate the macros for the meal shown in this image, broken down by component. The person added this context about it — treat it as authoritative where it states portions, ingredients, cooking fats, or how much was eaten, and use the image for everything it doesn't cover:\n\n${ctx}`
      : ctx && weighed
        ? `The person weighed each food on a kitchen scale. Give the macros for exactly this list, overriding the item-count and hidden-fat rules above: return ONE item per line, in the SAME ORDER, with "grams" equal to the stated weight. Do not merge, split, skip or add foods, not even cooking oil. Treat meat, rice, pasta and grains as cooked unless the line says raw or dry; treat vegetables as raw unless it says cooked. For lines given by count, volume or without an amount, estimate the grams. These are spoken words turned into text, so read an obvious mishearing as the food that was meant, and say so in "note". If a first line without an amount names the dish, use it as "name".\n\n${ctx}`
      : ctx
        ? `Estimate the macros for this meal, broken down by component:\n\n${ctx}`
        : 'Estimate the macros for the meal shown in this image, broken down by component. Identify each food you can see, estimate its weight, and give its macros.',
  });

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
        max_tokens: weighed ? 6000 : 3500,
        system: SYSTEM_PROMPT,
        messages: [{ role: 'user', content }],
      }),
    });

    if (!aiRes.ok) {
      const errText = await aiRes.text();
      return res.status(aiRes.status).json({ error: `Anthropic API: ${errText.slice(0, 400)}` });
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

    const n = (v) => Math.max(0, Math.round(parseFloat(v) || 0));

    const read = Array.isArray(parsed.items)
      ? parsed.items
          .map((i) => ({
            name: String(i.name || '').trim(),
            grams: n(i.grams),
            portion: String(i.portion || '').trim(),
            cal: n(i.cal),
            protein: n(i.protein),
            carbs: n(i.carbs),
            fat: n(i.fat),
            basis: String(i.basis || '').trim(),
            ...(String(i.brand || '').trim() ? { brand: String(i.brand).trim().slice(0, 60), product: String(i.product || '').trim().slice(0, 80), servings: Math.max(0, Math.round((parseFloat(i.servings) || 0) * 100) / 100) } : {}),
          }))
          .filter((i) => i.name)
          .slice(0, weighed ? 30 : 12)
      : [];
    const items = weighed ? keepWeights(read, weighed) : read;

    // Totals are the sum of the breakdown so the displayed math always
    // reconciles. Fall back to the model's stated totals only if no items.
    const totals = items.length
      ? items.reduce(
          (acc, i) => ({
            cal: acc.cal + i.cal,
            protein: acc.protein + i.protein,
            carbs: acc.carbs + i.carbs,
            fat: acc.fat + i.fat,
          }),
          { cal: 0, protein: 0, carbs: 0, fat: 0 }
        )
      : { cal: n(parsed.cal), protein: n(parsed.protein), carbs: n(parsed.carbs), fat: n(parsed.fat) };

    const conf = ['high', 'medium', 'low'].includes(parsed.confidence) ? parsed.confidence : 'medium';

    // Range reflects how much the point estimate could plausibly be off, keyed
    // to confidence. High = no range (the number is trustworthy, e.g. a read
    // nutrition panel). Medium/low widen it. The app logs the midpoint (these
    // totals) and shows the range only at review so a guess doesn't read as fact.
    const SPREAD = { high: 0, medium: 0.12, low: 0.25 };
    const spread = SPREAD[conf];
    const range = spread > 0
      ? {
          cal:     [Math.round(totals.cal * (1 - spread)),     Math.round(totals.cal * (1 + spread))],
          protein: [Math.round(totals.protein * (1 - spread)), Math.round(totals.protein * (1 + spread))],
          carbs:   [Math.round(totals.carbs * (1 - spread)),   Math.round(totals.carbs * (1 + spread))],
          fat:     [Math.round(totals.fat * (1 - spread)),     Math.round(totals.fat * (1 + spread))],
        }
      : null;

    return res.status(200).json({
      name: String(parsed.name || '').trim(),
      cal: totals.cal,
      protein: totals.protein,
      carbs: totals.carbs,
      fat: totals.fat,
      confidence: conf,
      range, // null when high-confidence; otherwise [low, high] per macro
      note: String(parsed.note || '').trim(),
      items,
      micros: cleanMicros(parsed.micros), // whole-meal estimate, or null
      label: parsed.label && typeof parsed.label === 'object' && conf === 'high'
        ? { serving: String(parsed.label.serving || '').trim().slice(0, 80), cal: n(parsed.label.cal), protein: Math.max(0, Math.round((parseFloat(parsed.label.protein) || 0) * 10) / 10), carbs: Math.max(0, Math.round((parseFloat(parsed.label.carbs) || 0) * 10) / 10), fat: Math.max(0, Math.round((parseFloat(parsed.label.fat) || 0) * 10) / 10) }
        : null, // one labelled serving when a nutrition panel was read
    });
  } catch (e) {
    return res.status(502).json({ error: e?.message || 'Estimate failed' });
  }
}

// ── Micronutrient backfill ──────────────────────────────────────────────────
async function handleMicros(req, res) {
  if (!process.env.ANTHROPIC_API_KEY) {
    return res.status(500).json({ error: 'ANTHROPIC_API_KEY not configured' });
  }
  const foods = Array.isArray(req.body.foods) ? req.body.foods.slice(0, 6) : [];
  if (!foods.length) return res.status(400).json({ error: 'foods[] required' });

  const payload = foods.map((f) => ({
    id: String(f.id),
    name: String(f.name || '').slice(0, 200),
    ...(f.serving ? { serving: String(f.serving).slice(0, 80) } : {}),
    ...(f.servings ? { servings: +f.servings || 1 } : {}),
    ...(f.cal != null ? { cal: +f.cal || 0, protein: +f.protein || 0, carbs: +f.carbs || 0, fat: +f.fat || 0 } : {}),
    ...(cleanMicros(f.known, AI_MICROS_ALL) ? { known: cleanMicros(f.known, AI_MICROS_ALL) } : {}),
    ...(Array.isArray(f.ingredients) && f.ingredients.length
      ? { ingredients: f.ingredients.slice(0, 60).map((i) => `${i.qty ?? ''} ${i.unit ?? ''} ${i.name ?? ''}`.replace(/\s+/g, ' ').trim()) }
      : {}),
  }));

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
        max_tokens: 1700 * payload.length + 500,
        system: MICROS_PROMPT,
        messages: [{ role: 'user', content: `Foods:\n${JSON.stringify(payload)}\n\nReturn the JSON.` }],
      }),
    });
    if (!aiRes.ok) {
      const errText = await aiRes.text();
      return res.status(aiRes.status).json({ error: `Anthropic API: ${errText.slice(0, 300)}` });
    }
    const aiData = await aiRes.json();
    const out = replyText(aiData) || '';
    const cleaned = out.replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/\s*```\s*$/i, '').trim();
    let parsed;
    try { parsed = parseLoose(cleaned); }
    catch { return res.status(500).json({ error: `Could not parse response. First 200 chars: ${cleaned.slice(0, 200)}` }); }
    const results = {};
    for (const f of payload) {
      const m = cleanMicros(parsed?.results?.[f.id], AI_MICROS_ALL);
      if (!m) continue;
      // Measured values always win: drop anything the model returned for a known key.
      for (const k of Object.keys(f.known || {})) delete m[k];
      // Amino acids can't add up to more than the food's protein.
      if (f.protein > 0) {
        const AA = AI_MICROS_ALL.slice(AI_MICROS.length, AI_MICROS.length + 18).map(([k]) => k);
        const sum = AA.reduce((t, k) => t + (m[k] || 0), 0);
        if (sum > f.protein) for (const k of AA) if (m[k]) m[k] = +(m[k] * (f.protein / sum)).toFixed(3);
      }
      results[f.id] = m;
    }
    return res.status(200).json({ results });
  } catch (e) {
    return res.status(502).json({ error: e?.message || 'Micronutrient estimate failed' });
  }
}

// ── Restaurant lookup ───────────────────────────────────────────────────────
// THIRD MODE (still one function): { mode: 'restaurant', text: "Chipotle
// chicken burrito bowl, white rice, black beans, cheese" }
//   → { name, restaurant, cal, protein, carbs, fat, items[], confidence, range,
//       note, sources: [{ url, host }], searched }
// The model searches the web for the restaurant's own published nutrition.
// An item only counts as "published" when the page it cites is one the search
// actually returned in this request; anything else is marked an estimate.
const RESTAURANT_PROMPT = `You find the nutrition for ONE restaurant or fast-food order so it can be logged in a fitness tracker.

Use web search to find the restaurant's own published nutrition (its website, nutrition PDF or nutrition calculator) for each item ordered. If the restaurant's own page cannot be found, use a well-known nutrition database page for that exact menu item. Only when neither turns up, estimate from similar items.

Rules:
- One line per thing ordered (sandwich, side, drink, sauce). 1 to 8 items.
- Match the size and variant the person stated. If they did not state a size, use the standard or regular size and say so in "portion".
- Apply customisations ("no cheese", "extra chicken", "double meat") by adding or removing the published numbers for that component when the restaurant publishes them; otherwise adjust by estimate and mark the item an estimate.
- "source" is "published" ONLY when the numbers came from a page you read in this conversation's search results; put that page's exact URL in "url". Otherwise "source" is "estimate" and "url" is "". Never invent a URL.
- Round calories, protein, carbs and fat to whole numbers. Use US menu values unless the person names another country.
- "note": one short sentence on the biggest assumption (size assumed, item not found, regional menu). Empty string if none.
- If the text is not a restaurant order, return {"restaurant":"","name":"","items":[],"note":"not a meal"}.

When you have what you need, reply with STRICT JSON only, no markdown and no commentary:
{
  "restaurant": "chain name",
  "name": "short name for the whole order",
  "items": [
    { "name": "menu item", "portion": "size or serving, e.g. 'medium' or '1 sandwich'", "cal": number, "protein": number, "carbs": number, "fat": number, "source": "published" | "estimate", "url": "https://..." }
  ],
  "note": "..."
}`;

function hostOf(url) {
  try { return new URL(String(url)).hostname.replace(/^www\./, '').toLowerCase(); } catch { return ''; }
}
// Every page the search tool returned, from all the content blocks of a reply.
export function searchedUrls(content) {
  const out = [];
  for (const b of content || []) {
    // Pages the answer cites count too.
    if (b?.type === 'text') for (const c of b.citations || []) if (c?.url) out.push(String(c.url));
    if (b?.type !== 'web_search_tool_result' || !Array.isArray(b.content)) continue; // an error result is an object, not a list
    for (const r of b.content) if (r?.type === 'web_search_result' && r.url) out.push(String(r.url));
  }
  return out;
}
// The model's JSON made safe to show. seen = pages the search really returned.
// An item that cites a page from a site the search never returned is downgraded
// to an estimate, so "published" always has a real page behind it.
export function restaurantResult(parsed, seen, searched = true) {
  const n = (v) => Math.max(0, Math.round(parseFloat(v) || 0));
  const hosts = new Set((seen || []).map(hostOf).filter(Boolean));
  const items = (Array.isArray(parsed?.items) ? parsed.items : []).map((i) => {
    const url = /^https?:\/\//i.test(String(i?.url || '')) ? String(i.url) : '';
    const published = i?.source === 'published' && !!url && hosts.has(hostOf(url));
    return {
      name: String(i?.name || '').trim(), grams: 0, portion: String(i?.portion || '').trim(),
      cal: n(i?.cal), protein: n(i?.protein), carbs: n(i?.carbs), fat: n(i?.fat),
      source: published ? 'published' : 'estimate', url: published ? url : '',
      basis: published ? `published on ${hostOf(url)}` : 'estimated, no published page found',
    };
  }).filter((i) => i.name && (i.cal || i.protein || i.carbs || i.fat)).slice(0, 8);
  const totals = items.reduce((a, i) => ({ cal: a.cal + i.cal, protein: a.protein + i.protein, carbs: a.carbs + i.carbs, fat: a.fat + i.fat }), { cal: 0, protein: 0, carbs: 0, fat: 0 });
  const pub = items.filter((i) => i.source === 'published').length;
  const confidence = items.length && pub === items.length ? 'high' : pub > 0 ? 'medium' : 'low';
  const spread = { high: 0, medium: 0.1, low: 0.25 }[confidence];
  const range = spread > 0 && items.length ? Object.fromEntries(Object.entries(totals).map(([k, v]) => [k, [Math.round(v * (1 - spread)), Math.round(v * (1 + spread))]])) : null;
  const sources = [...new Map(items.filter((i) => i.url).map((i) => [i.url, { url: i.url, host: hostOf(i.url) }])).values()];
  const base = String(parsed?.note || '').trim();
  const note = !items.length ? (base || 'not a meal')
    : [base, !searched ? 'Web search was not available, so these are from memory.' : pub === 0 ? 'No published page was found, so these are estimates.' : pub < items.length ? `${items.length - pub} of ${items.length} items are estimates.` : ''].filter(Boolean).join(' ');
  return { name: String(parsed?.name || '').trim(), restaurant: String(parsed?.restaurant || '').trim(), ...totals, confidence, range, note, items, micros: null, sources, searched: !!searched };
}

async function handleRestaurant(req, res) {
  if (!process.env.ANTHROPIC_API_KEY) return res.status(500).json({ error: 'ANTHROPIC_API_KEY not configured' });
  const text = String(req.body?.text || '').trim().slice(0, 1000);
  if (!text) return res.status(400).json({ error: 'text required' });

  const ask = async (messages, withSearch, signal) => fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST', signal,
    headers: { 'Content-Type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({
      model: 'claude-opus-4-8',
      max_tokens: 4000,
      system: RESTAURANT_PROMPT,
      messages,
      // Server-side web search: runs on Anthropic's side, results come back in the same reply.
      // The basic variant is used on purpose: it returns every result page as its own block,
      // which is what lets restaurantResult check that a cited page was really found.
      ...(withSearch ? { tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 4 }] } : {}),
    }),
  });

  // The function is allowed 60 s; stop at 50 so the person gets an answer either way.
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 50000);
  try {
    let messages = [{ role: 'user', content: `The order:\n${text}\n\nFind the published nutrition and return the JSON.` }];
    let searched = true; const seen = []; let data = null;
    for (let turn = 0; turn < 4; turn++) {
      let aiRes = await ask(messages, searched, ctrl.signal);
      if (!aiRes.ok && searched && turn === 0) {
        // Web search can be switched off for an API key. Fall back to the model's memory, and say so.
        const errText = await aiRes.text();
        if (aiRes.status !== 400 && aiRes.status !== 403) return res.status(aiRes.status).json({ error: `Anthropic API: ${errText.slice(0, 300)}` });
        searched = false;
        aiRes = await ask(messages, false, ctrl.signal);
      }
      if (!aiRes.ok) return res.status(aiRes.status).json({ error: `Anthropic API: ${(await aiRes.text()).slice(0, 300)}` });
      data = await aiRes.json();
      seen.push(...searchedUrls(data.content));
      // A long search turn can pause; send the reply back unchanged and the model carries on.
      if (data.stop_reason !== 'pause_turn') break;
      messages = [...messages, { role: 'assistant', content: data.content }];
    }
    if (data?.stop_reason === 'refusal') return res.status(422).json({ error: 'The model declined this request.' });
    const out = replyText(data);
    if (!out) return res.status(500).json({ error: 'Empty response from model' });
    let parsed;
    try { parsed = parseLoose(out.replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/\s*```\s*$/i, '').trim()); }
    catch { return res.status(500).json({ error: `Could not parse model response. First 200 chars: ${out.slice(0, 200)}` }); }
    return res.status(200).json(restaurantResult(parsed, seen, searched));
  } catch (e) {
    if (e?.name === 'AbortError') return res.status(504).json({ error: 'The restaurant lookup took too long. Try again, or name fewer items.' });
    return res.status(502).json({ error: e?.message || 'Restaurant lookup failed' });
  } finally {
    clearTimeout(timer);
  }
}

// A weighed food keeps the weight the person gave. If the model answered for a
// different weight, its macros are scaled to the real one. Only when the reply
// lines up one to one with the list; otherwise it is left as it came.
export function keepWeights(items, weighed) {
  if (!Array.isArray(weighed) || items.length !== weighed.length) return items;
  return items.map((it, i) => {
    const g = parseFloat(weighed[i]?.grams) || 0;
    const name = String(weighed[i]?.name || '').trim().slice(0, 80);
    if (!(g > 0)) return it;
    const k = it.grams > 0 ? g / it.grams : 1;
    const m = (v) => Math.round(v * (Math.abs(k - 1) > 0.02 ? k : 1));
    return { ...it, name: it.name || name, grams: Math.round(g), portion: 'weighed', cal: m(it.cal), protein: m(it.protein), carbs: m(it.carbs), fat: m(it.fat) };
  });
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
