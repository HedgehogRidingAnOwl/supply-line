# Putting Supply Line online

This takes about 30–45 minutes. The steps below use `YOUR-NAME` for your GitHub username and `supply-line` for the repository name. Swap in your own.

When you're done:

- the game is at `https://YOUR-NAME.github.io/supply-line/`;
- players can sign in with Discord or play as guests. Discord only shares each player's account ID with the game: no email, username or picture;
- signed-in players' runs are saved to their account, and their replays can be made public and shared by link;
- leaderboards for each map and for the daily map fill up as runs pass the check.

**Cost:** nothing on free plans. GitHub Pages and GitHub Actions are free for public repositories, and Supabase has a free plan. The catch is that free Supabase projects pause after a week with little activity. See [Keeping it running](#keeping-it-running).

You'll use three websites. Keep a text file open to paste values into as you go:

```
Pages URL:            https://YOUR-NAME.github.io/supply-line/
Supabase project URL: https://xxxxxxxx.supabase.co
Publishable key:      sb_publishable_...     (public, goes in config.js)
Secret key:           sb_secret_...          (private, GitHub secrets only)
Supabase callback:    https://xxxxxxxx.supabase.co/auth/v1/callback
Discord client ID:    1234567890...           (GitHub secrets)
Discord client secret: ...                    (private, GitHub secrets only)
```

---

## 1. Put the site on GitHub Pages

1. On GitHub, click **+ > New repository**. Name it `supply-line` and set it to **Public**. Don't add a README, .gitignore or license, because the folder already has what it needs. Click **Create repository**.
2. Push the folder. From a terminal inside `supplyline-site`:
   ```
   git init -b main
   git add .
   git commit -m "Supply Line site"
   git remote add origin https://github.com/YOUR-NAME/supply-line.git
   git push -u origin main
   ```
   The folder contains two hidden items that must come along: `.github/` (the run checker) and `.nojekyll`. Git includes them automatically. If you upload through the GitHub website instead, make sure your file browser shows hidden files first (Cmd+Shift+. on a Mac).
3. In the repository, go to **Settings > Pages**. Under **Build and deployment**, set **Source** to **Deploy from a branch**, then set the branch to **main** and the folder to **/ (root)**. Click **Save**.
4. Wait a minute or two and refresh the page. The site's address appears at the top. Open it: the game should work. It runs in guest mode for now, with no Sign in button.

## 2. Create the Supabase project

1. Go to [supabase.com](https://supabase.com) and sign in (signing in with GitHub is easiest).
2. Click **New project**. Pick your organization (the free plan is fine), name the project `supply-line`, and generate a database password. Save the password in your password manager. You won't need it for this setup, but you can't see it again later. Pick the region closest to most of your players. Leave the security options at their defaults: the Data API stays on and uses the public schema. Click **Create new project** and wait a couple of minutes while it sets up.
3. **Create the tables.** In the left sidebar, open **SQL Editor** and start a new query. Open `supabase/schema.sql` from the folder, copy **all** of it, paste it in and click **Run**. Supabase may warn that the query contains destructive operations: these are `drop ... if exists` lines that make the script safe to re-run, so confirm. You should see "Success. No rows returned." Running it again later is safe and won't delete any data.
4. **Copy the URL and the public key.** Click **Connect** at the top of the project page. It shows the **Project URL** (`https://xxxxxxxx.supabase.co`) and the **publishable key** (`sb_publishable_...`). Copy both into your notes. Every key is also listed under **Project Settings > API Keys**. If your project shows the older **anon** key (a long `eyJ...` string) instead, that works too.

## 3. Create the Discord app

Supply Line signs players in through Discord but only asks Discord for an account ID. Supabase's built-in Discord option always asks for the player's email (and gets their username and picture too), so the game uses its own Discord setup instead, which a workflow creates in step 6. **Leave Discord switched off in Supabase's provider list.**

1. Your Supabase callback URL is your project URL followed by `/auth/v1/callback`, like `https://xxxxxxxx.supabase.co/auth/v1/callback`. You can also copy it from **Authentication > Sign In / Providers** in Supabase, under any provider. Note it down.
2. Go to the [Discord Developer Portal](https://discord.com/developers/applications) and click **New Application**. Name it `Supply Line`; players see this name on Discord's "Authorize" screen. Accept the terms and click **Create**. Optionally, add an app icon under **General Information**.
3. In the left panel, click **OAuth2**.
   - Under **Redirects**, click **Add Redirect**, paste the Supabase callback URL and click **Save Changes**.
   - Copy the **Client ID** into your notes.
   - Click **Reset Secret** to get the **Client Secret** and copy it right away, because Discord only shows it once. If you lose it, just reset it again.

Nothing else changes in the Discord portal. You don't need a bot, and you don't pick scopes there: the sign-in request asks only for `openid`, which gives the account ID.

### Optional: GitHub sign-in

GitHub sign-in is free to add, but Supabase's GitHub option always reads the player's email address, so Supply Line would then store emails for those players. Skip it if you want to keep that out. To add it anyway:

1. On GitHub, go to **Settings > Developer settings > OAuth Apps > New OAuth App**. Set **Application name** to `Supply Line`, **Homepage URL** to your Pages URL, and **Authorization callback URL** to the Supabase callback URL. Click **Register application**.
2. Copy the **Client ID**, click **Generate a new client secret** and copy that too.
3. In Supabase, go to **Authentication > Sign In / Providers**, enable **GitHub**, paste both values and click **Save**.
4. In step 5 below, use `providers: ["custom:discord", "github"]`.

Google works the same way on the game's side (`"google"`), and also shares the player's email. Setting it up takes longer, because it needs a Google Cloud project and an OAuth consent screen; Supabase's Google guide covers it.

## 4. Tell Supabase where the game lives

In Supabase, go to **Authentication > URL Configuration**:

- **Site URL:** `https://YOUR-NAME.github.io/supply-line/`
- **Redirect URLs:** click **Add URL** and add `https://YOUR-NAME.github.io/supply-line/**`. The `**` also covers the older game versions under `/v/`.

Click **Save**. Without this, sign-in sends players back to the wrong page.

## 5. Fill in config.js

Edit `config.js`, either on GitHub (open the file and click the pencil icon) or locally and push:

```js
window.SL_CONFIG = {
  supabaseUrl: "https://xxxxxxxx.supabase.co",
  supabaseAnonKey: "sb_publishable_...",
  providers: ["custom:discord"],
  publicByDefault: true
};
```

The publishable key is made to be public. All it can do is what the database's security rules allow: players can only change their own runs, and nobody can mark a run as checked. **Never put the secret key in this file.**

`publicByDefault: true` means new runs start out with public replays. Players can untick that per run in **My runs**, and can change their own default there.

Commit the change. Pages updates within a couple of minutes. Do a hard refresh (Ctrl+Shift+R, or Cmd+Shift+R on a Mac). The start screen should now show **Sign in** in its bottom row and a **Today's leaderboard** button. Once you're playing, both are in the header too (under Menu on a phone).

## 6. Add the GitHub secrets and run the setup workflows

Two workflows in the repository need private values: **Set up Discord sign-in** (run once) and **Verify runs** (the run checker, which runs every 10 minutes and re-plays uploaded runs so they can appear on the leaderboards).

1. In Supabase, open **Project Settings > API Keys** and copy a **secret key** (`sb_secret_...`). If none is listed, create one. If your project has the older keys, the **service_role** key works too.
2. In your GitHub repository, go to **Settings > Secrets and variables > Actions**. Stay on the **Secrets** tab and use **New repository secret** to add four secrets, with exactly these names:
   - `SUPABASE_URL`: your project URL.
   - `SUPABASE_SERVICE_KEY`: the secret key.
   - `DISCORD_CLIENT_ID`: the Discord client ID.
   - `DISCORD_CLIENT_SECRET`: the Discord client secret.

   The secret key bypasses all the security rules, which is why it lives only here. GitHub keeps secrets hidden, even from logs.
3. Open the **Actions** tab. If GitHub asks whether to enable workflows, say yes. Click **Set up Discord sign-in** in the list on the left, then **Run workflow > Run workflow**. After about 30 seconds you should get a green tick. Open the run and the **Create or update the Discord provider** step: it should say `scopes: openid` and `sign in without an email allowed: yes`. If you get a red cross, the **Annotations** box says what to fix. Running it again later is safe; it updates the settings, for example after you reset the Discord secret.
4. Click **Verify runs**, then **Run workflow > Run workflow**. You should get a green tick, and the run should say "Checked 0 runs, 0 verified." A red cross comes with an explanation under **Annotations**.

From now on the checker runs by itself. GitHub's scheduled runs are best effort, so a check can occasionally take 15–20 minutes instead of 10.

## 7. Test the whole thing

1. Open the site. The start screen offers today's daily challenge or a new run; click **Sign in** in its bottom row, then **Discord**. Discord's authorize screen should not mention your email. Authorize the app. You should land back in the game, signed in as **Player-** and four characters. Click that name in the header to pick the name shown on the leaderboards.
2. Start a run and play until it ends (losing quickly is fine). Open **My runs**: the run is on your account, marked **waiting for check**.
3. Go to **Actions > Verify runs > Run workflow** (or wait up to 10 minutes). Close and reopen **My runs**: the run now says **checked**, and it shows up under **Leaderboards > This map**.
4. Reload the page, click **Play today's map** on the start screen, play it, and check that it appears under **Leaderboards > Today's map** after the next check.
5. In **My runs**, click **Copy link** on a public run and open the link in a private window. The replay should play without signing in.
6. Still in the private window, play a short run as a guest, then sign in. **My runs** should offer **Upload 1 run from this device**.

If anything misbehaves, see [Troubleshooting](#troubleshooting) below.

---

## Keeping it running

- **Supabase pausing.** Free projects pause after about a week of low activity. Supabase emails you about a week before, and again when it happens. While players are playing, this won't happen. To bring a paused project back, open it in the Supabase dashboard and click **Resume project**. All the data and settings come back, and you can do this for up to a year after it paused. While it's paused, the game itself still works, because it's hosted on GitHub. Sign-in, uploads and the leaderboards stop until you resume it, and runs played meanwhile stay in each player's browser, ready to upload later from **My runs**. Upgrading the project to Supabase's paid plan stops pausing altogether.
- **GitHub turns off the checker after 60 quiet days.** In public repositories, GitHub disables scheduled workflows when the repository has had no activity for 60 days. Any push counts as activity. If runs stay at "waiting for check", go to **Actions > Verify runs** and click **Enable workflow**.
- **Updating the game.** Edit `src/`, run `node tools/build.js` and push. **Bump `SIM_VERSION` in `src/sim.js` whenever you change how a run plays out**: any numbers, enemies, towers, perks or waves. The README explains why. Each bump starts fresh leaderboards and keeps the old version playable at `/v/<old version>/` so old replays still work.
- **Moderation.** In Supabase's **Table Editor**, you can rename a player in `profiles` or delete a run in `runs`. Each player can upload at most 60 runs an hour.
- **What the game stores about players.** For each signed-in player: the name they chose, their runs (settings, replay, result) and their saved maps. Sign-in itself stores their Discord account ID and nothing else from Discord. Supabase's sign-in system also keeps its own records, such as the IP address and browser of each sign-in session; the game never reads or shows them. To remove a player completely, delete them under **Authentication > Users**: their profile, runs and saved maps go with them.
- **Custom domain (optional, costs a domain).** In GitHub, use **Settings > Pages > Custom domain**, then update **Site URL** and **Redirect URLs** in Supabase to the new address. The Discord settings don't change, because Discord only talks to Supabase.

## Troubleshooting

| What you see | Fix |
|---|---|
| No **Sign in** button | `config.js` isn't filled in, or the old copy is cached. Check the file on GitHub, then hard refresh. Pages can take a few minutes to update. |
| Discord says the redirect URI is invalid | The redirect in the Discord portal must exactly match Supabase's callback URL, ending in `/auth/v1/callback`. |
| "Unsupported provider" or "Provider is not enabled" for Discord | Run **Actions > Set up Discord sign-in** (step 6), and check that `config.js` says `providers: ["custom:discord"]`. For GitHub or Google, turn the provider on under **Authentication > Sign In / Providers**. |
| **Set up Discord sign-in** fails | Open the run: the **Annotations** box says what's wrong, such as a missing secret, the client ID and secret swapped, or the publishable key used instead of the secret key. |
| Discord asks for your email | `config.js` still says `"discord"`, which is Supabase's built-in Discord option. Change it to `"custom:discord"`, and switch Discord off under **Authentication > Sign In / Providers**. |
| Sign-in works but lands on the wrong page, or not signed in | Check **Site URL** and **Redirect URLs** in step 4, including the trailing `/**`. |
| Runs stay at **waiting for check**, or **Verify runs** fails | Open the latest **Verify runs** run in the Actions tab. Its **Annotations** box says what's wrong in plain words: a missing or wrong secret, the publishable key used instead of the secret key, a wrong URL, a paused project, or a database that needs `schema.sql` run again. If there are no recent runs, the workflow may be disabled (see above). |
| A run says **failed check** | **My runs** shows the reason under the status. The usual one after an update is a rule change without a `SIM_VERSION` bump. |
| "relation does not exist" or "permission denied" errors in the browser console | `schema.sql` didn't run completely. Run the whole file again in the SQL Editor. |

## Trying online features on your own computer (optional)

Sign-in needs the page to be served over http, not opened as a file. From the folder, run `python3 -m http.server 8000`. Add `http://localhost:8000/**` to **Redirect URLs** in Supabase, then open `http://localhost:8000/`.
