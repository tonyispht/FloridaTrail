// Trail names, the hikers you keep meeting, shelter logbooks, trail magic and trouble spots.
// Everyone here is invented.
const hash = (a, b = 0) => { let h = Math.imul((a * 977) ^ 0x5bd1e995, 2654435761) ^ Math.imul(b * 31 + 7, 40503); h ^= h >>> 15; h = Math.imul(h, 2246822519); return ((h ^ (h >>> 13)) >>> 0) / 4294967296; };
export { hash };

export const NAMES = ['Mudflap', 'Cypress Knee', 'Slowpoke', 'Lantern', 'Blister King', 'Kettle', 'Gopher', 'Sunny Side', 'Root Beer', 'Wet Socks', 'Acorn', 'Two Sticks', 'Palmetto', 'Night Heron', 'Gravy', 'Limpkin'];

export const HIKERS = [
  { id: 'moss', name: 'Moss', coat: 0x4f6b3a, pack: 0x6b4a2a, about: 'a retired science teacher who stops for every orchid and tree frog',
    lines: ['See that dome of cypress? Tallest trees stand in the deepest water. Every time.', 'I taught for thirty one years. Nobody warned me how much walking retirement had in it.', 'Slow is fine. The swamp isn\'t going anywhere.'] },
  { id: 'tinman', name: 'Tin Man', coat: 0x3d5470, pack: 0x2f3236, about: 'an engineer who weighs everything, twice',
    lines: ['I cut the handle off my toothbrush. Saved eleven grams. No regrets.', 'Your pack looks heavy. Want me to go through it tonight?', 'Water is two point two pounds a liter. Carry what you need to the next source, not to Pensacola.'] },
  { id: 'juniper', name: 'Juniper', coat: 0x7a4560, pack: 0x35596b, about: 'a fast hiker who sleeps in and passes everyone by noon',
    lines: ['I\'ll see you at camp. Or I\'ll see your tent in the morning.', 'Town has a diner. I can think of nothing else.', 'Orange blazes, friend. If it turns blue, turn around.'] },
  { id: 'biscuit', name: 'Biscuit', coat: 0x8a5a2c, pack: 0x55422f, about: 'a cook who carries real garlic',
    lines: ['Tortilla, peanut butter, honey, crushed chips. You\'re welcome.', 'Hang your food tonight. I\'ve seen what a bear does to a good dinner.', 'Trail magic up ahead, I heard. Or I dreamed it.'] }
];
export function hikerLine(h, ctx) {
  const n = ctx.met || 0, extra = [];
  if (ctx.rain > 0.3) extra.push('Everything I own is damp. Including my opinions.');
  if (ctx.blisters > 45) extra.push('You\'re limping. Tape that foot before it gets worse.');
  if (ctx.water < 0.6) extra.push('You\'re nearly dry. Fill up at the next source.');
  if (ctx.season === 'Spring') extra.push('Have you seen the new green on the cypress? I keep walking into trees.');
  if (ctx.done > 550 && n > 1) extra.push(`Past halfway, ${ctx.you}. Can you believe our legs?`);
  if (!n) return `Hey! I'm ${h.name}, ${h.about}. ` + (ctx.you === 'friend' ? 'No trail name yet? One will find you.' : `What's your trail name? ${ctx.you}? I like it.`);
  if (extra.length && hash(Math.round(ctx.done * 3), 5) < 0.6) return extra[Math.floor(hash(Math.round(ctx.done), 9) * extra.length)];
  return `${ctx.you}! ` + h.lines[(n - 1) % h.lines.length];
}

const NOTES = ['Mosquitoes 412, me 1.', 'Water is good here. Tastes like tea. Is not tea.', 'Socks: wet. Shoes: wet. Spirit: damp but strong.', 'Slept nine hours. Personal best.', 'If you find a green glove, it has a friend who misses it.',
  'Sunset through the palms is worth stopping early for.', 'Day hikers gave me strawberries. Plant City ones. I may cry.', 'Knees have filed no complaints. It is flat!', 'Two barred owls had an argument over my tent until 3 am.', 'Left half a fuel canister in the box. Take it.',
  'Zero day tomorrow. Do not try to stop me.', 'Raccoons know how zippers work. Hang your food.', 'Counted 31 gators today, then stopped counting.', 'Roadwalk: long. Gas station pizza: worth it. Net: good.', 'Armadillo sounded like a bear. All night. It was one armadillo.'];
const AUTHORS = ['Sassafras', 'Old Boots', 'Hummingbird', 'Dr. Socks', 'Meander', 'Pickles', 'Snail Mail', 'Copperhead', 'Sweet Tea', 'Swamp Goat'];
// the game developer signs every register with a spiral
const HYPNO = ['You are doing better than you think. Keep walking.', 'Look into the spiral... you feel an overwhelming urge to drink some water.', 'Whoever reads this: you have excellent socks.', 'Every mile is a free trance. Breathe out slowly.', 'Warning: this camp makes you sleep like a log. Logs with eyes are alligators.', 'Proud of you for being out here. Seriously.', 'When you read this, your pack gets 2 lb lighter. Results may vary.', 'The trail believes in you. So do I.', 'Coded half a game on a Steam Deck up here. Highly recommend.'];
export function logbook(mile) {
  const k = Math.round(mile * 10), out = [];
  for (let i = 0; i < 3; i++) out.push({ n: AUTHORS[Math.floor(hash(k, i + 1) * AUTHORS.length)], t: NOTES[Math.floor(hash(k, i + 11) * NOTES.length)] });
  if (hash(k, 40) < 0.4) { const h = HIKERS[Math.floor(hash(k, 41) * HIKERS.length)]; out.push({ n: h.name, t: h.lines[Math.floor(hash(k, 42) * h.lines.length)] }); }
  const res = out.filter((e, i) => out.findIndex((o) => o.t === e.t) === i);
  res.push({ n: 'Hypno 🌀', t: HYPNO[Math.floor(hash(k, 50) * HYPNO.length)] });
  return res;
}

// encounters are tied to places, so each stretch of trail holds the same surprises on every visit
const rate = { hiker: [7.5, 0.72], magic: [24, 0.7], fork: [20, 0.6], bear: [22, 0.6], gator: [9, 0.6] };
export const bearCountry = (m) => m < 61 || (m > 393 && m < 481) || (m > 585 && m < 614) || (m > 735 && m < 870) || (m > 945 && m < 1080);      // Big Cypress, Ocala, Osceola, Apalachicola and Eglin hold Florida's black bears
const gatorCountry = (m) => (m > 2 && m < 98) || (m > 146 && m < 300) || (m > 338 && m < 368) || (m > 737 && m < 803);
export function encounters(total) {
  const out = [];
  Object.entries(rate).forEach(([kind, [every, chance]], ki) => {
    for (let i = 0; i * every < total; i++) {
      if (hash(i, ki * 101 + 3) > chance) continue;
      const m = +(i * every + every * (0.15 + 0.7 * hash(i, ki * 101 + 4))).toFixed(2);
      if (m < 1 || m > total - 1 || (kind === 'gator' && !gatorCountry(m)) || (kind === 'bear' && !bearCountry(m))) continue;
      out.push({ kind, m, id: `${kind}${i}`, pick: hash(i, ki * 101 + 9) });
    }
  });
  return out.sort((a, b) => a.m - b.m);
}
