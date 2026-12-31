# Cork & Cart backlog (not in the current build)

Current version: v1.7.0. Items are in rough priority order; Will decides what is built next.

## Decided direction, waiting its turn
0. **Profile/settings cleanup (Will, Dec 15):** "it all kinda runs together." Group into clear collapsible sections (also covers the No-list-as-its-own-section item). Proposal below in chat; not built.
0. **Dashboard cleanup, planned v1.7.0 (Will: "Backlog" Dec 16, build later).** Front-end only, no migration.
   - A water droplet 💧 icon on the Home water card opens a Water screen: my total as a big ring with −8 / +8 / exact number, both people's three bars + totals + streaks, a "Nudge Alysha" button, link to the daily goal. (The earlier note "wasterling" was meant to say "water droplet".)
   - Nudge becomes tap-her-row: tapping her row on Home opens a small sheet (her total, streak, Nudge button); the 👋 icon goes away. Tapping my own total still fixes my count.
   - Slimmer Home water card (one quiet row per person; +8 oz and undo in the header). Chat card shows the last 2 messages instead of 3 so more of the dog shows.
   - Maybe lighter Home cards (Will, Dec 16; may not matter if the dashboard is redesigned). Idea: about 55% solid + 5px blur (down from 10px) + slightly darker small grey text, re-measure contrast (65% today: lowest about 5:1; 50% dips just under 4.5:1). The dog's head is tucked under the To-Do card on his phone.
   - Still undecided: to-do nudge scope (only items assigned to Alysha, or any open item; also from the Home To-Do card?). Not in this release until decided.
1. ~~Colour cartoon-style shopping icons~~ — DONE in v0.1.8 (Google Noto Emoji, 121 icons). Windows set has no extra emoji, so no gap-filling needed. Closest-match stand-ins: toothpaste (toothbrush), spray cleaner (sponge), tissue/paper towel (roll), chips (popcorn), jar (honey pot).
2. ~~Shopping add-from-photo~~ — DONE in v0.1.10: one product per photo, short name, photo kept on the item (photo icon on the row). Handwritten-list reading was REMOVED on purpose (the app replaces handwritten lists).
3. **Calendar + Home screen (next, planned as v1.3.0)**
   - Standalone shared calendar inside the app (events live in our own D1 table; both people add/edit).
   - Google/iPhone link is a one-way **private subscribe feed (.ics)**; set up from a "Subscribe to calendar" section in Profile. Google can be slow to refresh subscribed calendars (unverified).
   - **Home screen** as the first footer tab (cards: today's events, to-dos due, shopping count, starred recipes). Calendar opens from Home. Rule: footer stays at 5 tabs or fewer; new features become Home cards.
   - "Add to calendar" button on recipes.
   - Reminders (Phase 2): push notifications. Compare OneSignal vs web push straight from the Worker; iPhone needs the app installed on the Home Screen (iOS 16.4+). Unverified.
   - Backlog behind it: repeating events; two-way Google Calendar sync (way back, only if the feed works well).
4. **Memories** — HARD BACKLOG: saved idea, may never be built. Not a footer tab; if built, it would be a Home card.
   - Photos with date and location read from the photo's metadata.
   - Place names via a free map lookup; only coordinates are sent, never the photo. Will approved this.
   - Risk: phones often strip location from photos chosen in a web page; fallback is typing/picking a place. Needs live testing.
   - Photos stored in R2 (free tier 10 GB); shrink before saving.
5. **Recipe sheet top bar (decide next session):** replace the "Add to calendar" text line with a calendar icon next to the star. Open question: keep the ✓ save button (safe; edits only save with it) or autosave existing recipes on close and show ✓ only for new ones (one less icon, but a stray edit can't be backed out). Recommendation: keep ✓ now, autosave later. Also still untested by Will: the Profile "Subscribe to calendar" link (Google From URL, iPhone webcal).
6. **Header + footer bar redesign (Will, tomorrow):** the cork icon in the header "looks like shit" in v1.3.2 (30px cork next to the title on the solid burgundy bar). Rethink header and footer/tab bar together (icon treatment, nav icon set, label contrast, how the bottom fade sits behind the bar). Item 4 of the v1.3.2 check (bottom fade behind the tab bar) was unclear to Will; re-explain with before/after screenshots.
7. **Lists chip row ("+ / ···" is loud):** Will's idea: show only a small + to add a list, and put Delete (and Rename) list inside each list. Not built yet.
8. **Water: nudges** (push when behind) once reminders exist; weekly summary; bottle-size buttons (+16, +32) if 8 oz taps feel slow.
9. Background photo: optional Auto / Sunset / Dusk picker in Profile (today it follows the phone's light/dark setting). Optional new image pair with the dog sitting and looking out at the horizon (Will said leave it for now).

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

## Friends version (backlog, Will, Dec 22) - do not build yet
- A second, separate live app for invited friends: Cloudflare sign-in, several people per family, invites, each family's data kept in its own database.
- This app and its link stay exactly as they are. The friends app gets its own repository, databases and photos.
- Will has the full handoff document (design, sign-in, first version, build order, open decisions).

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

## Deep backlog (only if asked)
- **Lunch reminder:** Alysha grabs Will's lunch each morning. Will (Dec 15): not now; revisit only if Alysha brings it up. Needs time, days, and who gets it; likely needs repeating events or a daily push.
