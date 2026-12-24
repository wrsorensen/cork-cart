# Cork & Cart — v1.9.0

A private shared app for two people (Will and Alysha): shopping lists, recipes, wine/liquor ratings, and to-dos. Installs on both Android and iPhone as a home-screen app.

## What it does
- **Shop** — lists per store, tap to check off, slim rows with colour icons, add items by typing or from a **product photo or barcode** (reads the name, borrows a product picture), tap a row for the item card (photo, notes, **Find at H-E-B** link). Items added from a recipe say **"for [recipe]"** and can be removed together. The clock on a row sets it aside under **Saved for later** for another trip.
- **Recipes** — two sections, **Kitchen** and **BBQ & Smoker** (outdoor recipes plus smoking notes); save from **screenshots** (several per recipe), a **link**, or a **pasted caption**; Android **Share to Cork & Cart**; ingredients to the shopping list with a **no list** warning and swap suggestions; **find a similar recipe online** (results saved with the recipe); broad **search with category words and quick-filter chips**.
- **Wine** — scan a label (crop, then it reads the details), rate Great / Good / Okay / No separately, **Rated / To Try** lists, a verdict screen when you scan something you have already rated.
- **Calendar** — shared events (month view, add/edit/delete, all-day or timed), **Add to calendar** from a recipe, and a private **subscribe link** (Profile) for Google / iPhone Calendar (view only).
- **Home** — water tracker (tap +8 oz; morning 7–12, afternoon 12–5, evening 5–10; each person has their own daily goal, both can see both) and a To-Do card that opens the full To-Do list.
- **To-Do** (opened from Home) — lists per location, assign to either person, due dates, repeating tasks.
- **Profile** (tap your name) — your **no list**, Alysha's no list, web-search check, sign out.

## How it is built
- **Frontend:** `public/` — vanilla JS PWA, no build step.
- **Backend:** `src/worker.js` — one Cloudflare Worker serving `/api/*`.
- **Data:** Cloudflare **D1** (`cork-cart-db`) for records, **R2** (`cork-cart-photos`) for photos.
- **AI:** Anthropic API — `claude-haiku-5-5` for reading labels, photos, screenshots, captions, tags and swaps (`ANTHROPIC_MODEL` in `wrangler.toml`); `claude-sonnet-5-5` with web search for the similar-recipe finder (`ANTHROPIC_SEARCH_MODEL`).
- **Login:** a PIN per person (4–8 digits, hashed), session cookie, lock-out after repeated wrong PINs. Setup needs the `SETUP_CODE` secret, and only two accounts can ever be created.
- **Third-party:** Google Noto Emoji icons; Open Food Facts product pictures (see `THIRD_PARTY.md`).

## Deploy (dashboard, no command line)
1. Cloudflare → **R2** → enable it, create bucket `cork-cart-photos`.
2. **Workers & Pages → Create → Import a repository** → `wrsorensen/cork-cart` → Worker name `cork-cart`, build command empty.
3. Worker → **Settings → Variables and Secrets** → add **Secrets** `SETUP_CODE` (long random code) and `ANTHROPIC_API_KEY`.
4. Open the `*.workers.dev` address; each person creates a name + PIN.
5. Android: Chrome menu → **Install app** (needed for the Share menu). iPhone: Safari → Share → **Add to Home Screen**.

**Every update:** a push to `main` deploys by itself (Cloudflare Workers Builds, about a minute); there is no Build click. After a push, fully close and reopen the app and tap your name to confirm the version.

## Database changes
`migrations/0001`–`0017` are applied to the live D1 database; `0018` must be applied before v1.9.0 is deployed. Add future changes as `0019_*.sql` and so on. Apply them with `npm run db:remote` (command line) or run the SQL in the Cloudflare D1 console and add a row to `d1_migrations`.

## Local development
`npm install`, create `.dev.vars` (`SETUP_CODE`, `ANTHROPIC_API_KEY`), `npm run db:local`, `npm run dev`. `.dev.vars` is git-ignored. **Never commit keys.**

## Costs to expect
Cloudflare free tier covers this app. Anthropic usage is per request: photo, label, screenshot and caption reads are small (about a cent or less); the similar-recipe finder is the expensive one (web search plus a stronger model, roughly 5–20 cents per search, not yet measured) and its results are saved so it only runs once per recipe.

## Not backed up (know this)
Records live in D1 and photos in R2. There is no scheduled export yet (see `BACKLOG.md`). Cloudflare's D1 keeps point-in-time history, but check the dashboard for the exact retention before relying on it.

## More
`CHANGELOG.md` — what changed and when. `BACKLOG.md` — ideas not built yet.
