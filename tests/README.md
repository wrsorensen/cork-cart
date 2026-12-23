# Test scripts (local only)

Ad-hoc Playwright + node `fetch` scripts used while building Cork & Cart (written against v1.7.0). Not a polished suite.

- Run the app locally: `npm run db:local`, then `npx wrangler dev --port 8787 --test-scheduled` (use a local `.dev.vars`; never commit it).
- Local test users are created by `seed.js` (fake names/PINs: Will 1234, Alysha 5678, setup code `test-setup-code-123`).
- Run one: `NODE_PATH=./node_modules node tests/t42.js <output-dir>` (needs `playwright`). `<output-dir>` is where screenshots go and where fixture images are read from.
- Fake servers: `mock-site.js`, `mock-off.js` (fake recipe site / product lookup; need `<dir>/borrowed.jpg`), `mock-anthropic.js` (fake AI API), `sink.js` (fake push endpoint on 8796; set `PUSH_TEST_SINK=http://localhost:8796` in `.dev.vars`).
- Fixture images (`label.jpg`, `borrowed.jpg`, barcodes) are NOT included; supply your own. Some tests expect specific local DB state, so they may fail on a fresh DB or on newer versions.
- Most useful: `t41.js` (chat/nudge API), `t42.js` (v1.7.0 Home/Water/Chat UI), `t31.js` (push + reminders).
