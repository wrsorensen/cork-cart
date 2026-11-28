# Cork & Cart backlog (not in the current build)

Current version: v0.1.8. Items are in rough priority order; Will decides what is built next.

## Decided direction, waiting its turn
1. ~~Colour cartoon-style shopping icons~~ — DONE in v0.1.8 (Google Noto Emoji, 121 icons). Windows set has no extra emoji, so no gap-filling needed. Closest-match stand-ins: toothpaste (toothbrush), spray cleaner (sponge), tissue/paper towel (roll), chips (popcorn), jar (honey pot).
2. **Shopping scan-to-add** — ON HOLD until Will finishes testing v0.1.7/0.1.8. Plan: one camera button; any photo (handwritten list, product/box, fridge) -> suggested items -> tick which to add. Fridge = rough suggestions only. Read product names, not barcode stripes (works on iPhone too).
3. **Calendar** (at the bottom of the list on purpose).
   - Shared calendar inside the app that both people can add to.
   - Google link is one-way only: a separate Google calendar just for "us" (e.g. "Us") is read into the app. Will's personal Google calendar is NOT synced.
   - Alysha mostly uses the app (iCloud); reminders need push notifications (separate item).
4. **Memories tab** (at the bottom of the list on purpose).
   - Photos with date and location read from the photo's metadata.
   - Place names via a free map lookup; only coordinates are sent, never the photo. Will approved this.
   - Risk: phones often strip location from photos chosen in a web page; fallback is typing/picking a place. Needs live testing.
   - Photos stored in R2 (free tier 10 GB); shrink before saving.

## Smaller ideas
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
