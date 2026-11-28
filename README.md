# Cork & Cart — v0.1.18

Shared app for two: shopping lists (per store), recipes (screenshots or links), to-dos (per location), wine/liquor log (Rated + To Try) with label scanning and Great / Good / Okay / No ratings.

- **Frontend:** `public/` (vanilla JS PWA, no build step)
- **Backend:** `src/worker.js` (Cloudflare Worker, `/api/*`)
- **Data:** Cloudflare D1 (`cork-cart-db`) + R2 (`cork-cart-photos`)
- **Label reading:** Anthropic API (`claude-haiku-5-5`, set via `ANTHROPIC_MODEL` in `wrangler.toml`)

## Deploy (dashboard, no command line)
1. Cloudflare → **R2 Object Storage** → enable R2 (free tier is plenty). Create bucket `cork-cart-photos`.
2. Cloudflare → **Workers & Pages → Create → Import a repository** → pick `wrsorensen/cork-cart`. Worker name `cork-cart`. Leave build command empty. Deploy.
3. Worker → **Settings → Variables and Secrets** → add two **Secrets**:
   - `SETUP_CODE`: any long random code (12+ characters). Needed once per person to create a PIN account.
   - `ANTHROPIC_API_KEY`: your Anthropic key.
4. Open the Worker's `*.workers.dev` URL. First screen asks for the setup code, a name, and a PIN. Alysha does the same on her phone.
5. Android: Chrome menu → *Install app*. iPhone: Safari → Share → *Add to Home Screen*.

## Database changes
Migrations 0001–0006 are already applied to the live D1 database. Add future changes as `0002_*.sql`, `0003_*.sql`, and apply with `npm run db:remote`.

## Local dev
`npm install`, create `.dev.vars` (SETUP_CODE, ANTHROPIC_API_KEY), `npm run db:local`, `npm run dev`.
`.dev.vars` is git-ignored. Never commit keys.

## Backlog (not in v1)
Google Drive CSV backup of ratings, orphan-photo cleanup, restaurants, meal planner, push notifications, taste profile.
