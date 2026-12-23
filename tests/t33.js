const { chromium } = require('playwright');
const B = 'http://localhost:8787';
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true });
  await ctx.grantPermissions(['notifications'], { origin: B });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(B + '/'); await p.waitForSelector('[data-a=pickUser]');
  await p.click('[data-a=pickUser]:has-text("Will")'); await p.fill('#a_pin', '1234'); await p.click('[data-a=doLogin]');
  await p.waitForSelector('#tabs:not([hidden])'); await p.click('#who'); await p.waitForSelector('#np .nrow');
  console.log('panel text:', (await p.textContent('#np')).slice(0, 90));
  console.log('pushSupported:', await p.evaluate(() => pushSupported()), 'perm:', await p.evaluate(() => Notification.permission));
  const btn = await p.$('[data-a=pushOn]'); console.log('turn-on button present:', !!btn);
  if (btn) { await btn.click(); await p.waitForTimeout(3500); console.log('toast after tap:', await p.textContent('#toast')); console.log('page still usable:', !!(await p.$('#np'))); }
  console.log('errors:', errs);
  await b.close();
})();
