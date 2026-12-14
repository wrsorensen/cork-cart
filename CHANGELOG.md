# Changelog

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
