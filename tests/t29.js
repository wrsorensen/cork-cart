const { chromium } = require('playwright');
const B = 'http://localhost:8787';
let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS' : 'FAIL'), m); if (!c) fails++; };
async function call(path, method = 'GET', body, cookie) {
  const r = await fetch(B + path, { method, headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const sc = r.headers.get('set-cookie');
  const t = await r.text();
  let j; try { j = JSON.parse(t); } catch {}
  return { status: r.status, j, cookie: sc ? sc.split(';')[0] : null };
}
(async () => {
  const w = (await call('/api/login', 'POST', { userId: 1, pin: '1234' })).cookie;
  const a = (await call('/api/login', 'POST', { userId: 2, pin: '5678' })).cookie;
  const Y = 2100 + Math.floor(Math.random() * 800);
  const d = (n) => `${Y}-06-${String(n).padStart(2, '0')}`;
  ok((await call('/api/water?day=' + d(10))).status === 401, 'water needs login');
  ok((await call('/api/water', 'POST', { oz: 8, day: d(10), period: 'morning' })).status === 401, 'cannot log logged out');
  ok((await call('/api/water', 'POST', { oz: 0, day: d(10), period: 'morning' }, w)).status === 400, 'zero oz rejected');
  ok((await call('/api/water', 'POST', { oz: 8, day: 'x', period: 'morning' }, w)).status === 400, 'bad day rejected');
  ok((await call('/api/water', 'POST', { oz: 8, day: d(10), period: 'night' }, w)).status === 400, 'bad period rejected');
  ok((await call('/api/water', 'POST', { oz: 500, day: d(10), period: 'morning' }, w)).status === 400, 'huge amount rejected');
  const fresh = (await call('/api/water?day=' + d(1), 'GET', null, w)).j;
  ok(fresh.goals[1] === 96 && fresh.goals[2] === 96, 'default goals 96');
  ok(fresh.totals[1].morning === 0 && fresh.streaks[1] === 0, 'empty day is zero');
  // Will: 12 taps/day on days 10 and 11 (96 oz = streak), 4 taps on day 12 (not yet)
  const log = async (ck, day, n, period) => { for (let i = 0; i < n; i++) await call('/api/water', 'POST', { oz: 8, day, period }, ck); };
  await log(w, d(10), 4, 'morning'); await log(w, d(10), 4, 'afternoon'); await log(w, d(10), 4, 'evening');
  await log(w, d(11), 12, 'morning');
  await log(w, d(12), 4, 'morning');
  let s = (await call('/api/water?day=' + d(12), 'GET', null, w)).j;
  ok(s.totals[1].morning === 32 && s.streaks[1] === 2, 'streak 2 counts back from yesterday when today not yet hit (got ' + s.streaks[1] + ')');
  await log(w, d(12), 8, 'afternoon');
  s = (await call('/api/water?day=' + d(12), 'GET', null, w)).j;
  ok(s.streaks[1] === 3, 'today counts once 96 is hit (got ' + s.streaks[1] + ')');
  await log(a, d(12), 2, 'morning');
  s = (await call('/api/water?day=' + d(12), 'GET', null, w)).j;
  ok(s.totals[2].morning === 16 && s.streaks[2] === 0, 'Alysha totals separate, no streak');
  ok(s.totals[1].morning === 32, "Alysha's taps do not change Will's");
  const seenByA = (await call('/api/water?day=' + d(12), 'GET', null, a)).j;
  ok(seenByA.totals[1].afternoon === 64, 'Alysha can see Will totals');
  // undo only removes my latest entry
  let u = await call('/api/water/last?day=' + d(12), 'DELETE', null, w);
  ok(u.j.removed === 1, 'undo removes one');
  s = (await call('/api/water?day=' + d(12), 'GET', null, w)).j;
  ok(s.totals[1].afternoon === 56 && s.totals[2].morning === 16 && s.streaks[1] === 2, 'undo took 8 off Will only; streak drops when 96 is lost');
  u = await call('/api/water/last?day=' + d(30), 'DELETE', null, w);
  ok(u.j.removed === 0, 'undo with nothing logged removes nothing');
  ok((await call('/api/water/last?day=' + d(12), 'DELETE')).status === 401, 'undo needs login');
  // goals
  ok((await call('/api/water/goal', 'PUT', { goal_oz: 5 }, a)).status === 400, 'goal too low rejected');
  ok((await call('/api/water/goal', 'PUT', { goal_oz: 64 }, a)).status === 200, 'Alysha sets 64');
  s = (await call('/api/water?day=' + d(12), 'GET', null, w)).j;
  ok(s.goals[2] === 64 && s.goals[1] === 96, 'own goals, visible to both');
  ok((await call('/api/water/goal', 'PUT', { goal_oz: 96 }, a)).status === 200, 'goal reset to 96 for later runs');

  // UI
  const br = await chromium.launch();
  const ctx = await br.newContext({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(B + '/'); await p.waitForSelector('[data-a=pickUser]');
  await p.click('[data-a=pickUser]:has-text("Will")'); await p.fill('#a_pin', '1234'); await p.click('[data-a=doLogin]');
  await p.waitForSelector('#tabs:not([hidden])');
  const tabs = await p.$$eval('#tabs button', (bs) => bs.map((x) => x.dataset.tab).join(','));
  ok(tabs === 'home,shop,recipes,wine,calendar', 'footer: ' + tabs);
  await p.click('[data-tab=home]'); await p.waitForSelector('.wcard');
  await p.waitForSelector('.wline');
  ok((await p.$$('.wline')).length === 2, 'both people shown');
  ok((await p.textContent('.wline.me .wn')).includes('Will'), 'my row first');
  const before = await p.textContent('.wline.me .wtot');
  await p.click('[data-a=drink]'); await p.waitForTimeout(900);
  const after = await p.textContent('.wline.me .wtot');
  const n = (t) => parseInt(t.split('/')[0], 10);
  ok(n(after) === n(before) + 8, `+8 oz tap: ${before.trim()} -> ${after.trim()}`);
  ok((await p.$('.wbar.now')) !== null, 'current period highlighted');
  await p.click('[data-a=undrink]'); await p.waitForTimeout(900);
  ok((await p.textContent('.wline.me .wtot')) === before, 'undo restores total');
  ok((await p.textContent('#homeTodo')).includes('To-Do'), 'to-do card on Home');
  await p.click('[data-a=openTodo]'); await p.waitForSelector('#addForm');
  ok(await p.$eval('[data-tab=home]', (b) => b.classList.contains('on')), 'Home stays highlighted while in To-Do');
  ok((await p.$('#addName')) !== null, 'full To-Do list opens');
  await p.click('#who'); await p.waitForSelector('#w_goal');
  await p.fill('#w_goal', '80'); await p.click('[data-a=saveWaterGoal]'); await p.waitForTimeout(700);
  ok((await call('/api/water?day=' + d(12), 'GET', null, w)).j.goals[1] === 80, 'goal saved from Profile');
  await call('/api/water/goal', 'PUT', { goal_oz: 96 }, w);
  ok(errs.length === 0, 'no page errors ' + JSON.stringify(errs));
  await br.close();
  console.log(fails ? 'FAILED ' + fails : 'ALL PASS');
})();
