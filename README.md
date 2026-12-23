# Florida Trail

A hiking game, seen from behind your hiker or through their eyes. Start at the Oasis Visitor Center in the Big Cypress swamp and
walk all 1,111.9 miles to Fort Pickens, on the white sand of the Gulf. It is the sister of
[Appalachian Trail](https://github.com/tonyispht/AppalachianTrail) and shares its hikers, camps, weather and thru-hiker life.

**Play:** https://tonyispht.github.io/FloridaTrail/ (GitHub Pages must be on: Settings, Pages, branch `main`, folder `/ (root)`).

**Choose your trail:** a button on the title screen (and in the ☰ menu) switches between the [Appalachian Trail](https://tonyispht.github.io/AppalachianTrail/), [Pacific Crest Trail](https://tonyispht.github.io/PCT/), [Continental Divide Trail](https://tonyispht.github.io/CDT/) and [Florida Trail](https://tonyispht.github.io/FloridaTrail/). Each trail keeps its own hike.

## What is real

- **The route:** the Florida Trail Association's own mapped line, on the shortest official corridors: Big Cypress, the west side of
  Lake Okeechobee, the Kissimmee, the east side of Orlando, Ocala, Osceola, the Suwannee, the Big Bend, the Apalachicola, Econfina,
  Eglin and Santa Rosa Island. Its length matches the FTA Data Book's shortest thru-hike, 1,111.9 miles.
- **The ground:** elevation from public USGS-based tiles, at true height. Florida is flat, so a 20-foot bluff matters.
- **The habitat around you:** the state's Cooperative Land Cover map (FWC and FNAI) decides, every 33 metres, whether you stand in cypress strand,
  sawgrass marsh, wet prairie, flatwoods, sandhill, scrub, hammock, pasture, planted pine, salt marsh or dune. Lakes and rivers are where they are.
- **What is underfoot:** footpath, sand road, paved road, bike path, rail trail, levee or beach, from the trail's official attribute table.
  Yes, about 250 miles are road. That is the real trail.
- **135 camps, 97 bridges and boardwalks, 428 water points, 28 towns and stores, 280 road and railway crossings**, at their real miles.
- **More than 50 famous places**, each with something to see: the Black Lagoon, the Okeechobee dike, Kissimmee Prairie, KICCO, the
  I-4 bridge, Alexander and Juniper Springs, the first orange blaze (1966), Hoffman's Crossing, Etoniah, Gold Head, Olustee, Big Shoals, Stephen Foster's river, the
  Big Oak, the Aucilla Sinks, St. Marks, Bradwell Bay, Two Penny Bridge, Devil's Hole Spring, Eglin, the beach walk and Fort Pickens.

## What is a likeness or made up

- Buildings, signs and landmarks are recognisable likenesses built from descriptions, not surveys.
- Water depth in the swamps follows the season and the weather in the game, not a gauge. Prices are typical, not current.
- The hikers, their jokes, and the logbooks are fiction.
- This is a game, not a guide. For a real hike use the FTA's maps, permits and current detours: https://floridatrail.org

## Swamp life

Alligators, cottonmouths, diamondbacks, pygmy rattlesnakes, black racers, gopher tortoises, armadillos, manatees, black bears, hogs, a very rare
panther, cracker cattle, sandhill cranes, herons, egrets, ibis, wood storks, spoonbills, limpkins, ospreys and vultures, each in its own habitat. Wading slows you, wets
your feet and brings blisters. Cold fronts come through in winter, heat and storms from May, and the clock changes to Central Time at the Apalachicola River.

## Playing

- **Peaceful Walk** (just walk) or **Real Hike** (food, water, feet, money, weather, wildlife).
- Northbound from Oasis (best start: early January) or southbound from Fort Pickens. FKT mode races the real records.
- Make your own hiker, pack your own gear, bring a dog (not on the National Seashore beaches), cook, camp, resupply, hitch, paddle the Suwannee.
- `?trailer` on the end of the link plays the game by itself through its best places, for screen recording.

## Playing with others

A leaderboard, other hikers on the trail (wave 👋, talk 💬, filtered and reportable), camp registers and following a real hiker's shared Garmin or SPOT page run on this
game's own Cloudflare Worker, `florida-trail` (`worker/`), with its own database. Nothing is shared with the Appalachian Trail game. Visitor counts keep only salted hashes of a
random browser ID. `BACKEND = false` in `src/util.js` turns it all off.

## Build

`npm install`, then `npm run build`. Commit the new `index.html`, `sw.js`, `offline.json` and `manifest.webmanifest`: Pages serves them as they are.

Trail data: `tools/ft/` in this order: `fetch.py`, `chain.py`, `databook.py`, `build_data.py`, `crossings.py`, `build_logistics.py`, `outline.py`.

## Sources and credits

Florida Trail Association and USDA Forest Service (route, campsites, gateway communities, Data Book mile points) · Florida Cooperative Land Cover, FWC/FNAI ·
USGS elevation through the public terrain tiles · US Census TIGER (roads, rails, streams) and boundaries (us-atlas) · National Park Service (termini) ·
fastestknowntime.com (records) · [MakeHuman](http://www.makehumancommunity.org/) bodies (CC0) · ambientCG and Poly Haven surfaces (CC0) · freesound.org nature recordings
(CC0, listed in `assets/snd/credits.json`; the alligator bellow is synthesised) · OpenStreetMap contributors (roads and buildings near crossings, loaded live).

## Hair, clothes and skins
Made by members of the [MakeHuman community](http://www.makehumancommunity.org/) and shared under CC0 or CC-BY. Who made what: [CREDITS-PEOPLE.md](CREDITS-PEOPLE.md), and in the character creator.
