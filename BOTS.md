# Writing a Supply Line bot

The game runs on a deterministic simulation (`sim/sim-v1.js`). Everything happens in fixed ticks (30 per second), and the only randomness comes from the map seed. Give the same seed and the same actions at the same ticks, and you get exactly the same run. Because of that, a bot doesn't need a browser: it talks to the simulation directly, and the run it plays is saved as a replay you can watch in the game.

There are two ways in:

- **Any language:** start `tools/sim-cli.js` as a child process and send it JSON, one command per line. `tools/bot_example.py` does this from Python.
- **JavaScript:** `require('./sim/sim-v1.js')` and use the `Sim` class directly.

You need Node 18 or newer. The Python example needs Python 3.8 or newer and nothing else.

## Quick start

```
python3 tools/bot_example.py --seed 123
python3 tools/bot_example.py --daily 2026-11-30 --fac storm
```

The bot plays one run and writes `supplyline-bot-replay.json`. To watch it, open the game, go to **My runs > Open a replay file** and pick the file. The example strategy is deliberately simple: it places attack towers near the path until it runs out of cash. It doesn't upgrade, it doesn't build relays, and it ignores enemy resistances after the first build. Beating it is the first exercise.

## The protocol

Start the process with `node tools/sim-cli.js`. It loads the newest `sim/sim-v*.js`; add `--sim sim/sim-v1.js` to pin a version. Write one JSON object per line to its stdin. Each line gets exactly one JSON line back on stdout, `{"ok": true, ...}` or `{"ok": false, "error": "..."}`.

| Command | What it does |
|---|---|
| `{"cmd":"new","seed":42,"fac":"storm","w":20,"h":12,"diff":"m","draft":true,"dir":false}` | Starts a run. All fields except `cmd` are optional. Defaults are seed 0, the Standard faction (no bonuses), a 20×12 map, medium difficulty, draft on, director off. Replies with `version`, the map `code` and the full `state`. |
| `{"cmd":"daily","day":"2026-11-30","fac":"pyre"}` | Starts that day's daily map, the same map the website uses. |
| `{"cmd":"step","actions":[...],"ticks":1}` | Applies the actions, then advances `ticks` ticks (default 1). Replies with a short state. |
| `{"cmd":"act","actions":[...]}` | Applies the actions without advancing time, like a player acting while the game is paused. |
| `{"cmd":"until","phase":"build","actions":[...]}` | Applies the actions, then steps until the phase is `phase` (default `build`) or the run is over. Use it to play a whole wave in one call. The reply includes `ticks`, the number of ticks it stepped. |
| `{"cmd":"observe"}` | Returns the full state. |
| `{"cmd":"replay"}` | Returns the replay record of the run so far. Save it as a `.json` file to watch it in the game. |
| `{"cmd":"check","replay":{...}}` | Re-plays a replay record and reports the wave, phase, hp, kills and bosses it really reaches. The leaderboards use the same check. |
| `{"cmd":"tables"}` | Returns the game data: towers, upgrades, relay upgrades, enemies, factions, perks, projects, bosses, boss affixes, weather, events and director counters. |
| `{"cmd":"quit"}` | Exits. |

Add `"full": true` to `step`, `act` or `until` to get the full state back instead of the short one.

The short state is:

```
{tick, phase, wave, cash, hp, offer, rr, event, avail, res, next, weather, bossNext, director,
 towers, relays, enemies,   <- counts
 rejects}                   <- actions the game refused since the last reply, with the reason
```

A refused action, such as one that costs more than you have or targets a taken tile, does nothing. It does not stop the run. Its reason shows up in `rejects`, the same text a player would see.

## How a run flows

1. **Before wave 1** (draft on), `offer` holds three starting blueprints like `"bp:flame"`. Pick one with `{"t":"perk","k":"bp:flame"}`. You can't start until you do.
2. **Build phase** (`phase: "build"`). The world is frozen: enemies don't move and towers don't fire, but ticks still count. Place, upgrade and sell, then start the wave with `{"t":"startWave"}`.
3. **Wave** (`phase: "wave"`). Enemies walk the path. You can still act during a wave, the same as a player can.
4. **After each wave** there may be an `offer` of perks or blueprints. Take one, or skip it with `{"t":"perk","k":"skip"}`. There may also be an `event`; answer it with `{"t":"event","c":"yes"}` or `"no"`. Both must be settled before the next `startWave`.
5. **`phase: "over"`** when hp reaches 0. `wave` is how far you got.

Every 10th wave is a boss. `bossNext` warns you a wave or two ahead with the boss (`k`), its affixes (`af`) and, for the resist affix, the damage type it resists (`rt`). With the director on (`dir: true`), `director` names the counter the enemy is preparing against your build and the waves it covers.

## Actions

| Action | Fields |
|---|---|
| Place a tower | `{"t":"place","x":5,"y":3,"tower":"autogun"}`. The tower must be in `avail`. |
| Place a relay | `{"t":"relay","x":6,"y":3}` |
| Upgrade | `{"t":"upgrade","x":5,"y":3,"b":"A"}`. `b` is `"A"` or `"B"`. A tower commits to one branch, up to tier 4. Each tier 4 upgrade is unique: only one tower can have it (selling that tower frees it). Relays take one upgrade: `A` Refinery (its own supply source, at most 2 per depot) or `B` Conduit (carries more and links a little further, about 4.1 tiles, but towers can't draw from it). |
| Sell | `{"t":"sell","x":5,"y":3}` |
| Set the damage type a decoy fakes | `{"t":"decoy","x":5,"y":3,"k":"fire"}`. `k` is `kinetic`, `fire`, `shock` or `acid`. |
| Buy a project level | `{"t":"project","k":"kinetic"}`. Run-wide upgrades; each level costs more (`tables` has the list; at most 10 levels). |
| Block or unblock a supply link | `{"t":"block","x":5,"y":3,"tx":7,"ty":2}` between two depots/relays in link range. Blocking it again reopens it. |
| Take or skip an offer | `{"t":"perk","k":"bounty"}`, `{"t":"perk","k":"skip"}` |
| Reroll the offer | `{"t":"reroll"}` swaps the offer (or the starting pick) for different choices. `rr` in the state is how many rerolls you have: 1 per run, plus 1 per level of the `intel` project. |
| Answer an event | `{"t":"event","c":"yes"}` |
| Start the next wave | `{"t":"startWave"}` |

Coordinates are whole tiles, with `0,0` at the top left. Towers can't go on the path or on a taken tile.

## Things worth knowing

- **Supply.** Towers only fire while they have ammo. Every depot (`state.depots`, stock in `state.dst`) and every relay upgraded to a Refinery (stock in the relay's `st`) keeps its own supply. Nodes link when they are within about 3.6 tiles (squared distance ≤ 13; 17 for a Conduit; high ground extends both), unless the link is in `state.blk`. Towers draw from depots, plain relays and Refineries in range, never from a Conduit. Each tick a tower draws from the nearest source that has supply, along the shortest route whose relays still have room (a relay passes 2 ammo per tick, a Conduit 5, more with Logistics), so full links and empty sources are routed around. `observe` shows each tower's `on` (linked), `ammo` and `lim` (1 = every route is full, 2 = every reachable source is empty).
- **Adaptation.** `res` is how much the enemy currently resists each damage type (kinetic, fire, shock, acid). It grows with the damage you deal, so mixing damage types pays off.
- **Waves.** `next` lists the enemies queued for the coming wave. Up to wave 4 they enter one at a time. From wave 5 they come in packs a tenth of a second apart (2 at wave 5, 3 at 10, 5 at 20, up to 8 from wave 35), and after wave 10 the pause after each pack gets shorter, down to 60% by wave 50. Bosses always enter alone. Bombardiers (every run, from wave 9) shell the farthest tower within 3 tiles, so back rows take damage too.
- **Offers and weather are fixed by the map.** The run's weather, perk and blueprint offers (rerolls included), the between-wave events and the black market's pick come from their own random stream, keyed to the map and the wave. The weather lasts the whole run. On the same map, the same picks always bring the same offers, whatever you build and whether the director is on. So you can plan a seed's unlock path and test builds against it. Wave makeup, the director's counters and the raid's coin flip still depend on how the run goes.
- **Prices** depend on your faction and perks. `tables` gives base costs. If a placement comes back in `rejects` as "Not enough cash.", the real price was higher.
- **Full state** (`observe`) is the simulation's own state object. Fields can change between game versions. `sim_version` changes whenever the rules change, and old versions stay in `sim/` so old replays keep working.

## Using the sim from JavaScript

```js
const S = require('./sim/sim-v1.js');
const game = new S.Sim(42, {w: 20, h: 12, fac: 'storm', diff: 'm', draft: true, dir: false});
game.step([{t: 'perk', k: game.s.offer[0]}]);           // apply actions, then advance one tick
game.act([{t: 'place', x: 5, y: 3, tower: game.s.avail[0]}]); // apply without advancing
game.step([{t: 'startWave'}]);
while (game.s.phase === 'wave') game.step();             // game.s is the live state
const replay = S.recordOf(game);                         // same format as the website's replay files
console.log(game.s.phase, S.checkReplay(replay).wave);
```

## Bots and the leaderboards

The leaderboards check every uploaded run by re-playing it, so a listed score is a real result on that seed. That check proves a run is legitimate, not that a person played it. For now, bot runs are for your own testing and for watching in the game. They aren't uploaded anywhere. A separate bot leaderboard would be a small addition when you want one.
