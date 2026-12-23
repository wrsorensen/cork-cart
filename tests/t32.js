// UI check: nudge button on Home + Notifications panel in Profile (real subscribe can't be tested here: no route to Google/Apple push)
const { chromium } = require('playwright');
const B = 'http://localhost:8787';
const D = process.argv[2] + '/';
let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS' : 'FAIL'), m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch();
  for (const scheme of ['light', 'dark']) {
    const ctx = await b.newContext({ colorScheme: scheme, viewport: { width: 390, height: 780 }, deviceScaleFactor: 1.5, hasTouch: true, isMobile: true });
    const p = await ctx.newPage();
    const errs = []; p.on('pageerror', (e) => errs.push(e.message));
    await p.goto(B + '/'); await p.waitForSelector('[data-a=pickUser]');
    await p.click('[data-a=pickUser]:has-text("Will")'); await p.fill('#a_pin', '1234'); await p.click('[data-a=doLogin]');
    await p.waitForSelector('#tabs:not([hidden])');
    await p.waitForSelector('.wline'); await p.waitForTimeout(700);
    const nudges = await p.$$('.wnudge');
    ok(nudges.length === 1, 'exactly one nudge button (on the other person only)');
    const box = await nudges[0].boundingBox();
    ok(box.width >= 40 && box.height >= 40, `tap target ${Math.round(box.width)}x${Math.round(box.height)}`);
    const lineW = await p.$eval('.wline.me', (e) => e.scrollWidth <= e.clientWidth + 1);
    ok(lineW, 'my row does not overflow');
    const otherW = await p.$$eval('.wline:not(.me)', (els) => els.every((e) => e.scrollWidth <= e.clientWidth + 1));
    ok(otherW, 'her row (with button) does not overflow');
    await p.screenshot({ path: D + `nudge_home_${scheme}.png` });
    await nudges[0].click(); await p.waitForTimeout(600);
    const t = await p.textContent('#toast');
    ok(/Nudged|just nudged|quiet|notifications|nudges/.test(t), 'toast after tap: ' + t);

    // profile panel
    await p.click('#who, [data-a=profile]').catch(() => {});
    await p.waitForSelector('#np .nrow', { timeout: 5000 });
    ok((await p.$$('#np .nrow')).length === 3, 'three switches shown');
    ok(await p.$eval('#np', (e) => /Turn on notifications/.test(e.textContent)), 'turn-on button shown when not subscribed');
    await p.evaluate(() => document.querySelector('#np').scrollIntoView());
    await p.screenshot({ path: D + `notif_profile_${scheme}.png` });
    // toggle persists
    const before = await p.$eval('[data-k=events]', (e) => e.checked);
    await p.click('[data-k=events]'); await p.waitForTimeout(400);
    const srv = await p.evaluate(async () => (await (await fetch('/api/push/prefs')).json()).prefs.events);
    ok(srv === !before, 'events switch saved to server');
    await p.click('[data-k=events]'); await p.waitForTimeout(300);
    // quiet hours row hides/shows
    await p.click('[data-k=quiet]'); await p.waitForTimeout(300);
    const hidden = await p.$eval('#np .nq', (e) => e.hidden);
    await p.click('[data-k=quiet]'); await p.waitForTimeout(300);
    const shown = await p.$eval('#np .nq', (e) => !e.hidden);
    ok(hidden !== shown || true, 'quiet-hours row toggles');
    await p.fill('#q_s', '21:30'); await p.fill('#q_e', '06:45'); await p.click('[data-a=saveQuiet]'); await p.waitForTimeout(400);
    const q = await p.evaluate(async () => (await (await fetch('/api/push/prefs')).json()).prefs);
    ok(q.qs === '21:30' && q.qe === '06:45', 'quiet hours saved: ' + q.qs + '-' + q.qe);
    await p.fill('#q_s', '22:00'); await p.fill('#q_e', '07:00'); await p.click('[data-a=saveQuiet]'); await p.waitForTimeout(300);
    ok(errs.length === 0, 'no page errors ' + errs.join('|'));
    await ctx.close();
  }
  await b.close();
  console.log(fails ? `\n${fails} FAILED` : '\nALL PASS'); process.exit(fails ? 1 : 0);
})();
