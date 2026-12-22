// Set-piece stops: the famous hard places on the Florida Trail, each with a real decision.
// `X` comes from trailui.js: { S, calm, ask, done, note, G, season, MI }. In a Peaceful Walk nothing costs energy or food.
import * as U from './supplies.js';
import { flood } from './world.js';

export const PIECES = [
  { kind: 'piece', id: 'lagoon', m: 22.8, name: 'The Black Lagoon' },
  { kind: 'piece', id: 'marks', m: 776.44, way: 1, name: 'The St. Marks River' }, { kind: 'piece', id: 'marks', m: 776.505, way: -1, name: 'The St. Marks River' },
  { kind: 'piece', id: 'bradwell', m: 822.0, name: 'Bradwell Bay' },
  { kind: 'piece', id: 'roads', m: 687.6, name: 'The long roadwalk' }
];

export function atPiece(e, X) {
  const { S, calm, ask, done, note, G } = X, st = S(), hard = !calm();
  const cost = (energy, feet = 0) => { if (!hard) return; st.energy = Math.max(0, st.energy - energy); st.blisters = Math.min(100, st.blisters + feet); };
  const pet = st.dog && !st.dogOut ? ' Your companion rides on top of your pack for this one.' : '';
  const doneB = done, over = (m) => { X.jumpTo(m); };
  if (e.id === 'lagoon') {
    const deep = flood.k > 1.05 ? 'chest' : flood.k > 0.7 ? 'waist' : flood.k > 0.45 ? 'thigh' : 'knee';
    ask('🌑 The Black Lagoon', `<p>The cypress closes overhead and the water goes black and still. This is the deepest wade in Big Cypress: today it is about ${deep} deep.${pet} Every hiker who has done it remembers it.</p>`, [
      ['🎒 Pack high, hip belt undone, poles first', () => { G.passTime(0.6); cost(10, 2); st.wet = Math.max(st.wet || 0, 0.7); note(`Waded the Black Lagoon, ${deep} deep. Something bumped my leg. It was a log.`); done(['Across', 'something bumped your leg. It was a log. Probably']); }],
      ['📷 Stop in the middle and take it in', () => { G.passTime(0.8); cost(12, 2); st.wet = Math.max(st.wet || 0, 0.7); note('Stood in the middle of the Black Lagoon and did not make a sound. Best minute of the trail so far.'); done(['Absolute silence', 'then an owl, in the middle of the day']); }],
      ['🏃 Get it over with', () => { if (hard && e.pick < 0.55) { cost(24, 6); st.wet = 1; st.food = Math.max(0, st.food - 0.6); note('Tripped on a cypress knee in the Black Lagoon and went under, pack and all.'); done(['A cypress knee', 'you go under, pack and all. Some of the food is soup now']); } else { G.passTime(0.35); cost(14, 3); done(['Out the other side', 'breathing hard']); } }]
    ]);
  } else if (e.id === 'marks') {
    const far = X.dir() > 0 ? 776.515 : 776.43, done = (t) => { over(far); doneB(t); };
    const day = st.hour >= 7.5 && st.hour < 17.5, wait = (8 - st.hour + 24) % 24;
    ask('🚤 The St. Marks River', `<p>The trail walks down to the water and stops. There is no bridge. On the far side, a hundred yards off, is the fishing village of St. Marks. Hikers wave down a passing boat, or phone one of the marinas for a ride.${day ? '' : ' Nobody is out there at this hour.'}</p>`, [
      ...(day ? [['👋 Hail a passing boat', () => { const w = 0.2 + Math.random() * 1.1; G.passTime(w); note(`Waved for ${Math.round(w * 60)} minutes at St. Marks and a fisherman took me across.`); done(['“Hop in!”', `${Math.round(w * 60)} minutes of waving, a red cooler for a seat, and a lot of questions`]); }], [`📞 Phone the marina for a ride${hard ? ' ($10)' : ''}`, () => { if (hard) { if ((st.cash || 0) < 10) return done(['No cash left', 'the captain comes anyway and says pay it forward']); st.cash -= 10; } G.passTime(0.4); note('Crossed the St. Marks River by marina boat.'); done(['Across in three minutes', 'and pointed at the grouper sandwiches']); }]] : [[`⏳ Wait for morning (${wait.toFixed(0)} h)`, () => { if (st.hour > 12) st.day++; st.hour = 8; st.energy = Math.min(100, st.energy + 40); note('Waited at the St. Marks River for the first boat of the morning.'); done(['First boat of the day', 'mist on the river, coffee offered']); }]]),
      ['🏊 Swim it (please do not)', () => { if (hard && e.pick < 0.7) { cost(40); st.wet = 1; st.food = Math.max(0, st.food - 2); G.passTime(0.6); note('Tried to swim the St. Marks River. The tide had other ideas. A boat picked me up and the captain was not impressed.'); done(['The tide takes you', 'a boat fishes you out. You lost 2 lb of food and some dignity']); } else { cost(hard ? 22 : 0); st.wet = 1; G.passTime(0.4); note('Swam the St. Marks River. Tide, boats, alligators. Never again.'); done(['You made it', 'tide, boats and alligators. Never again']); } }]
    ]);
  } else if (e.id === 'bradwell') {
    const deep = flood.k > 0.9 ? 'waist deep in the middle' : flood.k > 0.6 ? 'over the knee in the middle' : 'mostly mud and puddles today';
    ask('🌫️ Bradwell Bay', `<p>A titi swamp the size of a town, named for a hunter who got lost in it for days. The blazes go straight through: about five miles are normally wet and the heart of it is true swamp, ${deep}. There is an island of old pines halfway where you can camp dry.${pet}</p>`, [
      ['🥢 Straight through, blaze to blaze', () => { G.passTime(0.3); cost(12, 4); note(`Went into Bradwell Bay. ${deep[0].toUpperCase() + deep.slice(1)}.`); done(['Into the titi', 'you can see one blaze. Then you can see the next']); }],
      ['⏳ Wait for better light', () => { st.hour = st.hour > 9 ? (st.day++, 7.5) : 7.5; st.energy = Math.min(100, st.energy + 30); note('Camped at the edge of Bradwell Bay to cross it in full daylight.'); done(['First light', 'the right way to start this']); }],
      ['🚶 Walk the forest roads around (3 h)', () => { G.passTime(3); cost(16, 3); note('Took one look at Bradwell Bay, then a walk round some of it.'); done(['Dry, dusty and safe', 'the swamp will still be there']); }]
    ]);
  } else {
    ask('🛣️ The long roadwalk', '<p>From here to the Aucilla the trail is almost fifty miles of road. There is no protected land to put it on yet. Walk facing the traffic, wear something bright, and take the shade when it comes.</p>', [
      ['🦺 Orange vest on, face the traffic', () => { note('Started the Madison County roadwalk. Vest on, sun on my neck.'); done(['Dogs, tractors, pecans', 'and one wave from every pickup']); }],
      ['🎧 One headphone, one ear open', () => { st.energy = Math.min(100, st.energy + 6); done(['The miles go faster', 'singing helps. The cows do not mind']); }]
    ]);
  }
  void U;
}
