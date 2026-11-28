# Cork & Cart backlog (not in the current build)

Current version: v0.1.6. Items are in rough priority order; Will decides what is built next.

## Decided direction, waiting its turn
1. **Colour cartoon-style shopping icons.** Will prefers full-colour cartoon icons over the thin-line drawn set. Needs a source that doesn't require uploading dozens of files by hand (to be researched). Weakest current icons: toothpaste, bread, sausage.
2. **Shopping scan-to-add.** Type not yet chosen: barcode, fridge/pantry photo, or handwritten list.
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
