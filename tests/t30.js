const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true }); const p = await ctx.newPage();
  await p.goto('http://localhost:8787/'); await p.waitForSelector('[data-a=pickUser]');
  await p.click('[data-a=pickUser]:has-text("Will")'); await p.fill('#a_pin', '1234'); await p.click('[data-a=doLogin]');
  await p.waitForSelector('#tabs:not([hidden])');
  await p.click('[data-tab=wine]'); await p.waitForTimeout(500);
  await p.reload(); await p.waitForSelector('#tabs:not([hidden])'); await p.waitForTimeout(600);
  const on = await p.$eval('#tabs button.on', (x) => x.dataset.tab);
  console.log(on === 'home' ? 'PASS reopens on Home after leaving from Wine' : 'FAIL landed on ' + on);
  await b.close();
})();
