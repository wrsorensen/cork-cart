# Changelog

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
