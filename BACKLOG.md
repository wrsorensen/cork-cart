# Cork & Cart backlog (not in the current build)

Current version: v1.1.0. Items are in rough priority order; Will decides what is built next.

## Decided direction, waiting its turn
1. ~~Colour cartoon-style shopping icons~~ — DONE in v0.1.8 (Google Noto Emoji, 121 icons). Windows set has no extra emoji, so no gap-filling needed. Closest-match stand-ins: toothpaste (toothbrush), spray cleaner (sponge), tissue/paper towel (roll), chips (popcorn), jar (honey pot).
2. ~~Shopping add-from-photo~~ — DONE in v0.1.10: one product per photo, short name, photo kept on the item (photo icon on the row). Handwritten-list reading was REMOVED on purpose (the app replaces handwritten lists).
3. **Calendar** (at the bottom of the list on purpose).
   - Shared calendar inside the app that both people can add to.
   - Google link is one-way only: a separate Google calendar just for "us" (e.g. "Us") is read into the app. Will's personal Google calendar is NOT synced.
   - Alysha mostly uses the app (iCloud); reminders need push notifications (separate item).
4. **Memories tab** (at the bottom of the list on purpose).
   - Photos with date and location read from the photo's metadata.
   - Place names via a free map lookup; only coordinates are sent, never the photo. Will approved this.
   - Risk: phones often strip location from photos chosen in a web page; fallback is typing/picking a place. Needs live testing.
   - Photos stored in R2 (free tier 10 GB); shrink before saving.

## Recipes (v0.1.13 shipped: screenshots/links, ingredients -> shopping list tagged by recipe, Android share)
- Rate recipes Great/Good/Okay/No like wine (Will asked to backlog it).
- H-E-B recipe search from their recipeSitemap (today you just paste an H-E-B recipe link).
- Video recipes: not supported on purpose.

## Requested by Will (recipes follow-ups), not built yet
- ~~No list~~ DONE in v0.1.15 (profile -> My no list; recipe warning; unticked + swap suggestions in the ingredient picker). Original note: per person, edited from the profile sheet (tap your name). When ingredients are added from a recipe, a flagged item starts unticked with a warning naming who dislikes it; optional "suggest a swap" via Claude. Simple word matching, so it will miss hidden or alternate names (e.g. "crema").
- ~~Find a similar recipe online~~ DONE in v0.1.16 (recipe -> Find a similar recipe online; Claude web search finds links using all clues, our reader verifies/imports; labeled similar, never replaces without approval). Web search confirmed working on Will's account. Still to measure: real cost per search.
- **iPhone share to Cork & Cart**: iOS has no share target; workaround is a one-time Shortcut that opens the app with ?url=<shared link> (the app already reads that). Unverified on iOS.
- **Larger text** setting in the profile sheet (Will: hard to see small text).
- H-E-B link inside recipes (clarify what is wanted: browse H-E-B recipes link, or a Find-at-H-E-B link per ingredient).

- **Profile: make the No list its own separate, openable section** (collapsed/expandable) so it is easier to see. Will asked to note this for later.

## Notes from Will (not built yet)
- **Add to calendar** for recipes (pick a day to cook it) once the Calendar feature exists. Related: the star ("try soon") on recipes is built in v1.1.0.
- **Own address:** Will's site is **purosvagos.com** (with an "s"). Plan: `cork-cart.purosvagos.com` on the one Worker (Workers -> Settings -> Domains & Routes -> Add custom domain); both phones re-install after. Not started. Dev/final split is parked.

## Smaller ideas
- Copy/share the shopping list as text (Alysha has the app, so low priority).
- H-E-B product index from H-E-B's public sitemaps (siteindex.xml -> productSitemap 1-3): search by name, save the exact product page link on the item. Idea came from a handoff Will pasted (another AI wrote it); UNVERIFIED: sitemap contents/terms of use, index size vs Cloudflare free-tier limits, and whether it beats the plain H-E-B search link. Revisit after testing v0.1.11's Find at H-E-B button. Needs Will's OK before any other AI also edits this repo.
- Pick your H-E-B store, then maybe show aisle/price later (searchable in the H-E-B app today).
- Full fridge/pantry photo audit (spot everything running low from one picture). Will asked for this to wait.
- Attach/replace a photo on an existing shopping item.
- Several products from one photo.
- Rate an existing bottle from a scan instead of creating a second entry (partly done via the verdict screen).
- Collapse Details on existing bottles too, for a consistent look.
- Lighter, less pill/border-heavy look across the rest of the app (chips, buttons, rating buttons). Not yet approved.
- Google Drive CSV backup of wine ratings (Will's Drive folder).
- Orphan-photo cleanup for abandoned scans.
- Push notifications, meal planner, restaurants list, taste profile.

## Still to verify with Alysha (two-phone tests)
- She sees items Will adds to the shopping list.
- She rates a bottle Will rated; both ratings show.
- Scan + crop works on her iPhone.
- Verdict screen on her scan.
- Keepers / Avoid filters (needs one bottle rated "No").

## Housekeeping for after v1.0.0
- Commit the local test suite (Playwright scripts + the fake Claude / recipe-site / Open Food Facts servers) into a `tests/` folder with run instructions. Today the tests live outside the repo.
- Scheduled backup/export (CSV or JSON) of records, plus a photo backup plan.
- Optionally turn off Cloudflare preview URLs (`preview_urls = false` in `wrangler.toml`).
