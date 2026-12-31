# Changelog

## v1.9.1 — Calendar Today button
- Calendar has a **Today** button at the top. It jumps back to the current month and selects today.
- Start and end times on an event are readable in dark mode (they were near-white text on a white box). They now look like the date fields. Quiet hours times get the same fix.
- The small calendar and clock icons in those fields now show up in dark mode.
- No migration.

## v1.9.0 — Save for later
- Every item still to buy has a small clock on its row. Tap it and the item moves to **Saved for later**, a folded section under the list, so only this trip's items show. Tap the arrow there to put one back, or "Put all back on the list".
- Saved items are shared like the rest of the list, and clearing the cart never touches them.
- Adding a recipe's ingredients no longer treats a saved item as already on the list; it is marked "in later" and stays ticked.
- Needs migration 0018 (adds `later` to shop_items).

## v1.8.3 — Pick the list for recipe ingredients
- Adding a recipe's ingredients now asks which shopping list first (Grocery, Liquor, BBQ, or whatever lists you have). Before, they went to whichever list was last open in Shop.
- With only one shopping list there is nothing to ask, so it goes straight to the ingredients.
- No migration.

## v1.8.2 — One ✓ to add a recipe
- On Add a recipe, one tap on ✓ now reads the recipe and saves it. No second ✓.
- If the read failed, looks cut off, or is missing a name, ingredients or steps, it is not saved: the recipe opens so you can fix it, then ✓ saves.
- No migration.

## v1.8.1 — Green check on Add a recipe
- The "Read it" button is gone. A green ✓ at the top right does the same job: paste a link (or add screenshots or a caption), tap ✓, and the recipe is filled in.
- It is not saved yet at that point. Review it, then tap ✓ again to save; a short message says so.
- No migration.

## v1.8.0 — BBQ & Smoker
- Recipes has two sections at the top: Kitchen and BBQ & Smoker. Search, stars and tag chips work inside the section you are in, and the app remembers which one you used last.
- In BBQ & Smoker the notes box is called Smoking notes and sits above the ingredients. An entry can be only a name and notes.
- Every recipe has a Section picker, so existing recipes can be moved. All existing recipes start in Kitchen.
- Recipe notes can now be 4,000 characters (was 1,000).
- Needs migration 0017 (adds `kind` to recipes).

## v1.7.0 — Dashboard redesign
- Home order: Coming up, To-Do, then one slim water line ("💧 Will 40/96 · Alysha 64/96") that opens the Water screen.
- Two floating buttons on Home (bottom right, above the tab bar): 💬 Chat and 💧 Water. Water's halo is your day's progress ring (green at goal). Chat shows an unread count and a preview bubble of the newest message; both clear once you open chat.
- Water screen: big ring, −8 / +8 oz, exact total, both people's bars with pace tick, Nudge button, "Change my daily goal".
- Chat is now a screen opened from 💬 (history, emoji, live updates while open). Chat card removed from Home; the old 👋 icon is gone.
- Nudges are recorded in the chat feed ("Will nudged Alysha 💧"). Recorded when sent, or when the other person is in quiet hours / has no device; not recorded on cooldown or when they have nudges off.
- Needs migration 0016 (adds `kind` to chat_messages). Unread tracking is new (read marker per person).
- Fixed along the way: Home's background refresh could overwrite chat state while the chat screen was open.


## v1.6.3 — Vivid Home background
- Home only: cards are frosted glass (about 65% opaque, with a soft blur) and the photo veil is much lighter, so the vineyard shows through. The photo is nudged so the sleeping dog sits above the tab bar. Other tabs keep the stronger veil.
- Muted text on Home cards is a bit darker in light mode to keep contrast. Measured: median about 11:1 light / 10:1 dark; lowest about 5:1 in both.
- No functional changes, no migration.

## v1.6.2 — Profile cleanup
- Profile is now five tappable rows (Notifications, Water goal, My no list, Calendar link, Tools), each with an icon and a one-line summary. One opens at a time; it always starts collapsed. Sign out stays at the bottom.
- No functional changes, no migration.

## v1.6.1 — Water is one running total
- The day is one total (goal 96). The three bars fill in order from that total, so extra after a full section rolls into the next one. Going past the goal keeps counting.
- Tap your own total (e.g. 40/96) to fix it any time of day: −8, +8, or type the exact number.
- A thin tick on each bar shows where you "should be" by now (0 at 7 AM, a third by noon, two thirds by 5 PM, all by 10 PM).
- No migration. Old entries keep their period internally; it is just no longer shown.

## v1.6.0 — Chat
- New Chat card on Home: last 3 messages, a text box, Send, and an emoji row (😊). Tap the header for the full history sheet (delete your own messages there).
- Push notification to the other person on every message (new "Chat messages" switch in Profile → Notifications; quiet hours respected).
- Text only, 500 characters per message. Messages older than 7 days are removed automatically by the 5-minute cron job.
- Migration 0015 (chat_messages).

## v1.5.0 — Notifications
- Push notifications sent straight from our own Worker (no third-party service). Needs the Worker's cron trigger (every 5 minutes, set in `wrangler.toml`).
- Event reminders: 1 hour before a timed event, 8 AM that day for all-day events. A reminder that lands in quiet hours waits until quiet hours end (skipped if the event has already started). Editing an event's time sends a fresh reminder.
- Manual nudge: a 👋 button on the other person's row in the Home water card. One nudge per person per 20 minutes; respects their switch and quiet hours.
- Profile → Notifications: "Turn on notifications" for this phone (must be tapped), switches for event reminders / nudges / quiet hours (default 10 PM–7 AM), "Send me a test".
- iPhone: only works from the Home Screen app (iOS 16.4+).
- Migration 0014 (push_subs, reminders_sent). VAPID keys are created on first use and stored in the settings table. New dependency: `@block65/webcrypto-web-push` (MIT).

## v1.4.1 — Cleaner Home
- Water card is compact: one slim row per person (three slim bars, total, streak) with +8 oz and Undo in the card header.
- New "Coming up" card: events in the next 14 days (up to 5, tap to open Calendar).
- To-Do card unchanged.
- The app always opens on Home (it no longer reopens the last-used tab).

## v1.4.0 — Home + water tracker
- New Home tab (first in the footer) replaces To-Do in the footer; To-Do is now a card on Home that opens the full list.
- Water tracker: +8 oz tap, Undo, three periods (7–12, 12–5, 5–10), each person has their own daily goal (default 96 oz, edit in Profile), both people see both, streak of days at goal.
- Migration 0013 (water_log table; goals live in the settings table).

## v1.3.2 — Polish
- Recipe sheet: calendar icon in the top bar (next to the star) replaces the "Add to calendar" text line.
- Header: small cork icon next to "Cork & Cart".
- Background: reading veil is heavier toward the bottom, behind the tab bar.

## v1.3.1 — New app icon
- Cork with "C&C" on walnut planks: app icon (192, 512), Apple touch icon, editable SVG source in public/icons. Icons are opaque (iOS fills transparent corners black).
- Not maskable (cork sits near the edges, may crop on some Android shapes).

## v1.3.0 — Calendar
- New Calendar tab (between Wine and To-Do): month view, day agenda, coming up; add/edit/delete shared events (all day or timed, optional end date, notes).
- Profile: Subscribe to calendar — private link (.ics) for Google / iPhone Calendar, copy button, iPhone tap-to-subscribe, reset link.
- Recipes: Add to calendar button.
- Migration 0012 (events + settings tables).

## v1.2.0 — Background photo
- Faded vineyard-balcony photo behind every tab; dusk version in dark mode.
- Text veil + soft halo so lists stay readable; header stays solid, tab bar slightly translucent.
- Photos cached for offline (service worker).
