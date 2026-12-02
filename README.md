# Supply Line

A roguelike tower defense game where the enemy adapts to how you fight and your towers need supply lines to keep firing. It runs entirely in the browser, as one static page that can be hosted on GitHub Pages.

- **Play offline / as a guest:** open `index.html`. Runs, replays and saved maps are kept in the browser.
- **Online (optional):** fill in `config.js` with a Supabase project to get sign-in (Discord, GitHub, Google), run history on your account, public replays, and leaderboards per map and for the daily challenge. **[SETUP.md](SETUP.md)** walks through it step by step.
- **Bots:** the simulation is deterministic and runs without a browser. See **[BOTS.md](BOTS.md)**.

## What's where

| Path | What it is |
|---|---|
| `index.html` | The game. **Built from `src/`**, so don't edit it by hand. |
| `config.js` | Online settings (Supabase URL and public key). Empty means guest-only mode. |
| `src/sim.js` | The rules: a deterministic simulation with integer maths, a seeded RNG and 30 ticks per second. |
| `src/ui.js` | Drawing, input, menus, local run history and the replay viewer. |
| `src/online.js` | Sign-in, uploads, account runs, public replays and leaderboards. Only active when `config.js` is filled in. |
| `src/page.html` | The page template: HTML and CSS. |
| `sim/sim-v<N>.js` | A frozen copy of the rules for each game version, used by the run checker and bots. |
| `v/<N>/index.html` | A frozen copy of the game for each version, so old replays stay watchable. |
| `supabase/schema.sql` | Database tables, security rules and the leaderboard view. Run it once in Supabase's SQL editor. |
| `tools/build.js` | Builds `index.html`, `sim/` and `v/` from `src/`. |
| `tools/verify-runs.js` | The run checker. It re-plays uploaded runs and marks them verified or rejected. |
| `.github/workflows/verify-runs.yml` | Runs the checker every 10 minutes on GitHub Actions. |
| `tools/setup-discord-login.js`, `.github/workflows/setup-discord-login.yml` | Sets up Discord sign-in so it shares only each player's account ID (no email, username or picture). Run once from the Actions tab. |
| `tools/sim-cli.js`, `tools/bot_example.py` | The bot interface and an example bot. |

## Making changes

1. Edit files in `src/`.
2. Run `node tools/build.js` (Node 18 or newer).
3. Commit and push. GitHub Pages updates within a minute or two.

**Bump `SIM_VERSION` at the top of `src/sim.js` whenever a change alters how a run plays out.** That covers any change to numbers, enemies, towers, perks, waves or randomness. Pure UI changes don't need a bump. Replays store only the seed and the player's actions, so they only replay correctly on the rules they were recorded with. Bumping the version keeps the old rules in `sim/` and `v/` so old replays and leaderboard runs keep working, and starts fresh leaderboards for the new version. If you change the rules *without* bumping, uploaded runs from before the change will fail the check, and old replays will play out differently.

## How the leaderboards stay honest

Players upload a run's replay (the seed, the settings and every action with its tick), not their score. The checker re-plays each pending run with the rules of the version it was recorded on, and only then does the run count. So a run on the board is a real result on that map. Runs are checked in GitHub Actions rather than in the database, because a long run takes longer to re-play than Supabase's function limits allow.
