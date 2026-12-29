// Spoken weights must become the right list, whatever way they are said.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { keepWeights } from '../api/estimate-meal.js';
const src = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
const block = src.split('// >>> VOICE FOOD')[1].split('// <<< VOICE FOOD')[0];
const { voiceApply, voiceJoin, voiceEstimateBody, VOICE_EMPTY, voiceHear, voiceTalk, voiceEnds, voiceRawAsk } = new Function('const capFirst = (s) => s.charAt(0).toUpperCase() + s.slice(1);' + block + '; return { voiceApply, voiceJoin, voiceEstimateBody, VOICE_EMPTY, voiceHear, voiceTalk, voiceEnds, voiceRawAsk };')();
const say = (...t) => t.reduce((s, x) => voiceApply(s, x), VOICE_EMPTY);
const list = (s) => s.items.map((i) => `${i.v ?? '?'}${i.unit} ${i.name}`);
const is = (t, want) => assert.deepEqual(list(say(...[].concat(t))), want, String(t));

is('267g of rice, 302g ground beef, 82g onion, etc.', ['267g rice', '302g ground beef', '82g onion']);
is('267 grams of rice 302 grams ground beef 82 grams onion', ['267g rice', '302g ground beef', '82g onion']);
is('okay so 267 grams of rice and then 302 grams of ground beef um 82 grams of onion', ['267g rice', '302g ground beef', '82g onion']);
is('two hundred sixty seven grams of rice, three oh two grams beef', ['267g rice', '302g beef']);
is('two sixty seven grams rice and eighty two grams onion', ['267g rice', '82g onion']);
is('a hundred and five grams of pickles', ['105g pickles']);
is('267 rice 302 ground beef', ['267g rice', '302g ground beef']);
is('302 grams of 93 percent lean ground beef', ['302g 93% lean ground beef']);
is('302 grams 80 20 ground beef 40 grams cheddar', ['302g 80/20 ground beef', '40g cheddar']);
is('302g 93/7 ground beef', ['302g 93/7 ground beef']);
is('200 grams mac and cheese and 2 eggs', ['200g mac and cheese', '2 eggs']);
is('one and a half cups of milk, half a cup of oats, 1/2 tbsp olive oil, 1.5 oz cheese', ['1.5cup milk', '0.5cup oats', '0.5tbsp olive oil', '1.5oz cheese']);
is('rice 267 grams, ground beef 302 grams', ['267g rice', '302g ground beef']);
is('rice 267 grams ground beef 302 grams', ['267g rice', '302g ground beef']);
is('1,200 g potatoes', ['1200g potatoes']);
// A pause between the weight and the food, across two listening sessions
is(['302 grams', 'of ground beef'], ['302g ground beef']);
is(['302 grams', '305 grams ground beef'], ['305g ground beef']);
assert.equal(say('267g rice 302 grams').tail, '302 g');
// Corrections
is('267g rice 302g ground beef scratch that 82g onion', ['267g rice', '82g onion']);
is(['302g ground beef', 'actually 290 grams'], ['290g ground beef']);
is('302g ground beef make that 290', ['290g ground beef']);
is('302g ground beef actually 290g ground beef 82g onion', ['290g ground beef', '82g onion']);
// The phone repeating a phrase must not double the food
const twice = say('267g rice 302g ground beef 267g rice 302g ground beef');
assert.deepEqual(list(twice), ['267g rice', '302g ground beef']); assert.equal(twice.dup, 2);
is('100g rice, 50g rice', ['100g rice', '50g rice']);
// Meal name, and foods said with no weight
const bowl = say("I'm making a big mac bowl, 267 grams of rice, some pickles, 40 grams of sauce");
assert.equal(bowl.name, 'big mac bowl'); assert.deepEqual(list(bowl), ['267g rice', '40g sauce']); assert.deepEqual(bowl.loose, ['pickles']);
const mix = say('40g ketchup some pickles 82g onion'); assert.deepEqual(list(mix), ['40g ketchup', '82g onion']); assert.deepEqual(mix.loose, ['pickles']);
assert.equal(say('making some chili, 500 grams of beans').name, 'chili');
assert.deepEqual(list(say('')), []);
// The same words always give the same list, and the starting state is untouched
assert.deepEqual(say('267g rice'), say('267g rice')); assert.deepEqual(VOICE_EMPTY.items, []);
// Cumulative results from the recogniser
const res = (...t) => t.map((x) => [{ transcript: x }]);
assert.equal(voiceJoin(res('267 grams', '267 grams rice', '302 grams beef')), '267 grams rice 302 grams beef');
// What is sent
const body = voiceEstimateBody([{ name: 'rice', v: 267, unit: 'g' }, { name: 'beef', v: 8, unit: 'oz' }, { name: 'eggs', v: 2, unit: '' }, { name: 'pickles', v: null, unit: '' }], 'big mac bowl');
assert.deepEqual(body.weighed.map((w) => w.grams), [267, 226.8, 0, 0]); assert.match(body.text, /^big mac bowl\nrice: 267 g\n/);
// The server keeps the stated weight and scales macros if the model used another
const kept = keepWeights([{ name: 'Rice', grams: 200, cal: 260, protein: 5, carbs: 56, fat: 1 }, { name: 'Eggs', grams: 100, cal: 143, protein: 13, carbs: 1, fat: 10 }], [{ name: 'Rice', grams: 267 }, { name: 'Eggs', grams: 0 }]);
assert.equal(kept[0].grams, 267); assert.equal(kept[0].cal, 347); assert.equal(kept[1].cal, 143);
const odd = [{ name: 'Rice', grams: 200, cal: 260 }]; assert.equal(keepWeights(odd, [{ grams: 1 }, { grams: 2 }]), odd);
// The chat: phrases, corrections by name, answers
const chatItems = (s) => s.items.map((i) => `${i.v}${i.unit} ${i.name}`).join('; ');
const talk = ["I'm making a big mac bowl", '267 grams of rice', '302 grams ground beef', '82 grams of onion'];
const heard = voiceHear(VOICE_EMPTY, talk);
assert.equal(heard.name, 'big mac bowl'); assert.equal(chatItems(heard), '267g rice; 302g ground beef; 82g onion');
assert.equal(chatItems(voiceHear(heard, ['make the rice 290'])), '290g rice; 302g ground beef; 82g onion');
assert.equal(chatItems(voiceHear(VOICE_EMPTY, [...talk, 'take off the onion', '40 grams pickles'])), '267g rice; 302g ground beef; 40g pickles');
assert.equal(chatItems(voiceHear(heard, ['the beef was raw'])), '267g rice; 302g raw ground beef; 82g onion');
assert.equal(chatItems(voiceHear(VOICE_EMPTY, ['267 grams', 'rice'])), '267g rice');
assert.equal(chatItems(voiceHear(heard, ['scratch that'])), '267g rice; 302g ground beef');
assert.equal(chatItems(voiceHear(heard, ['make that 90'])), '267g rice; 302g ground beef; 90g onion');
const log = voiceTalk(VOICE_EMPTY, [...talk, 'scratch that']);
assert.equal(log.filter((x) => x.me).length, 5); assert.deepEqual(log.filter((x) => x.ai).map((x) => x.ai), ['Got it. Say each weight as you go.', 'Took off onion.']);
assert.deepEqual(voiceTalk(heard, ['50 grams of'], false), [{ me: '50 grams of' }]);
assert.ok(voiceEnds("That's it.") && voiceEnds('that’s all') && voiceEnds("82 grams onion, I'm done")); assert.ok(!voiceEnds("that's it for the rice"));
assert.equal(voiceRawAsk(heard.items), 1); assert.equal(voiceRawAsk(heard.items, ['ground beef']), 0); assert.equal(voiceRawAsk(heard.items, ['ground beef', 'rice']), -1);
assert.equal(voiceRawAsk([{ name: 'raw ground beef', v: 100, unit: 'g' }, { name: 'rice cakes', v: 20, unit: 'g' }]), -1);
console.log('voice food ok');
