// Cork & Cart front-end (v0.1.0) - vanilla JS, no build step.
'use strict';

const S = {
  me: null, users: [], version: '', scanConfigured: false, setupOpen: false, setupConfigured: false,
  lists: { shop: [], todo: [] },
  cur: { shop: null, todo: null },
  tab: 'shop',
  items: [], laterOpen: false, todos: [], wines: [],
  todoFilter: 'all',
  calY: null, calM: null, calSel: null, events: [],
  water: null, todoOpen: null,
  wineSeg: 'tried', wineFilter: 'all', wineQ: '',
  recipes: [], recKind: 'kitchen', recQ: '', recStar: false, recTags: [], tagTried: false, pendingShare: null, dislikes: [], found: [],
};

const $ = (s) => document.querySelector(s);
const view = $('#view');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = {
  get(k, d) { try { const v = localStorage.getItem('cc_' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('cc_' + k, JSON.stringify(v)); } catch {} },
};
const userName = (id) => S.users.find((u) => u.id === id)?.name || '';
const initial = (id) => (userName(id)[0] || '?').toUpperCase();
const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

let toastT;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastT);
  toastT = setTimeout(() => t.classList.remove('show'), 2600);
}
function busy(text) {
  $('#busyText').textContent = text || 'Working…';
  $('#busy').hidden = !text;
}

async function api(path, { method = 'GET', body, raw, type } = {}) {
  const opts = { method, headers: {} };
  if (raw !== undefined) { opts.body = raw; opts.headers['content-type'] = type; }
  else if (body !== undefined) { opts.body = JSON.stringify(body); opts.headers['content-type'] = 'application/json'; }
  const r = await fetch('/api' + path, opts);
  const data = await r.json().catch(() => ({}));
  if (r.status === 401 && path !== '/bootstrap') { S.me = null; boot(); throw new Error('Signed out'); }
  if (!r.ok) throw new Error(data.error || 'Something went wrong');
  return data;
}
const run = async (fn) => { try { return await fn(); } catch (e) { if (e.message !== 'Signed out') toast(e.message); } };

// ---------- sheets ----------
function openSheet(html) {
  closeSheet();
  const root = $('#sheetRoot');
  root.innerHTML = `<div class="backdrop" data-a="closeBackdrop"><div class="sheet" role="dialog">${html}</div></div>`;
  return root.querySelector('.sheet');
}
function closeSheet() {
  S.chatOpen = false;
  const sh = document.querySelector('#sheetRoot .sheet');
  if (sh) {
    const keys = [];
    if (sh.dataset.orphan) keys.push(sh.dataset.orphan);
    try { keys.push(...JSON.parse(sh.dataset.orphans || '[]')); } catch {}
    // photos that never got attached to an item / recipe
    for (const k of keys) fetch('/api/photo/' + encodeURIComponent(k), { method: 'DELETE' }).catch(() => {});
  }
  closeOverlay();
  $('#sheetRoot').innerHTML = '';
}
// a second layer on top of a sheet (photo viewer, ingredient picker) so the sheet underneath keeps its edits
function openOverlay(html, cls = '') {
  closeOverlay();
  const d = document.createElement('div');
  d.id = 'overlay';
  d.className = 'backdrop over';
  d.dataset.a = 'closeOverlayBackdrop';
  d.innerHTML = `<div class="sheet ${cls}" role="dialog">${html}</div>`;
  document.body.appendChild(d);
  return d.querySelector('.sheet');
}
function closeOverlay() { document.getElementById('overlay')?.remove(); }
const sheetOpen = () => !!$('#sheetRoot').firstChild || !!document.getElementById('overlay');

// ---------- boot / auth ----------
async function boot() {
  const b = await api('/bootstrap');
  Object.assign(S, { users: b.users, version: b.version, scanConfigured: b.scanConfigured, setupOpen: b.setupOpen, setupConfigured: b.setupConfigured, me: b.me });
  if (!S.me) return showAuth();
  $('#top').hidden = false;
  $('#tabs').hidden = false;
  $('#who').textContent = S.me.name;
  await loadLists();
  await loadDislikes();
  S.tab = 'home'; // always open on Home (the last-used tab is no longer restored)
  S.cur.shop = store.get('curShop', null);
  S.cur.todo = store.get('curTodo', null);
  S.recKind = store.get('recKind', 'kitchen') === 'bbq' ? 'bbq' : 'kitchen';
  showTab(S.tab);
  if (location.hash === '#calendar') { history.replaceState(null, '', '/'); showTab('calendar'); } // opened from an event reminder
  if (S.pendingShare) { // opened from the phone's Share menu
    const sp = S.pendingShare;
    S.pendingShare = null;
    showTab('recipes');
    recipeAddSheet({ url: sp.url });
    history.replaceState(null, '', '/');
  }
}

function showAuth(mode) {
  $('#top').hidden = true;
  $('#tabs').hidden = true;
  $('#fabs').hidden = true;
  closeSheet();
  mode ||= S.users.length === 0 ? 'setup' : 'login';
  if (mode === 'setup') {
    const second = S.users.length > 0;
    view.innerHTML = `<div class="auth"><h1>Cork &amp; Cart</h1>
      <p>${second ? 'Set up the second person' : 'First-time setup'}</p>
      ${S.setupConfigured ? '' : '<div class="warnbox">The server has no SETUP_CODE secret yet. Add it in Cloudflare, then reload.</div>'}
      <input id="a_code" type="password" placeholder="Setup code" autocomplete="off">
      <input id="a_name" type="text" placeholder="Your name" maxlength="20" autocomplete="off">
      <input id="a_pin" type="password" inputmode="numeric" pattern="[0-9]*" placeholder="Choose a PIN (4-8 digits)" autocomplete="new-password">
      <input id="a_pin2" type="password" inputmode="numeric" pattern="[0-9]*" placeholder="Repeat PIN" autocomplete="new-password">
      <div class="err" id="a_err"></div>
      <button class="btn primary block" data-a="doSetup">Create my account</button>
      ${second ? '<button class="link" data-a="authLogin">Back to sign in</button>' : ''}</div>`;
  } else {
    view.innerHTML = `<div class="auth"><h1>Cork &amp; Cart</h1><p>Who's this?</p>
      <div class="names">${S.users.map((u) => `<button class="btn" data-a="pickUser" data-id="${u.id}">${esc(u.name)}</button>`).join('')}</div>
      <input id="a_pin" type="password" inputmode="numeric" pattern="[0-9]*" placeholder="PIN" autocomplete="current-password">
      <div class="err" id="a_err"></div>
      <button class="btn primary block" data-a="doLogin">Sign in</button>
      ${S.setupOpen ? '<button class="link" data-a="authSetup">Set up another person</button>' : ''}</div>`;
    const first = view.querySelector('[data-a=pickUser]');
    if (first) pickUser(first);
  }
}
let loginId = null;
function pickUser(el) {
  loginId = Number(el.dataset.id);
  view.querySelectorAll('[data-a=pickUser]').forEach((b) => b.classList.toggle('on', b === el));
  $('#a_pin')?.focus();
}

async function doLogin() {
  const err = $('#a_err');
  err.textContent = '';
  try {
    await api('/login', { method: 'POST', body: { userId: loginId, pin: $('#a_pin').value } });
    await boot();
  } catch (e) { err.textContent = e.message; }
}
async function doSetup() {
  const err = $('#a_err');
  err.textContent = '';
  if ($('#a_pin').value !== $('#a_pin2').value) { err.textContent = "PINs don't match."; return; }
  try {
    await api('/setup', { method: 'POST', body: { code: $('#a_code').value, name: $('#a_name').value, pin: $('#a_pin').value } });
    await boot();
  } catch (e) { err.textContent = e.message; }
}

async function loadLists() { S.lists = await api('/lists'); }
async function loadDislikes() { S.dislikes = (await api('/dislikes').catch(() => ({ dislikes: [] }))).dislikes; }

// ---------- no list: who in the household does not want this? ----------
const nlWords = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
// words match when one starts with the other and they differ by at most 3 letters (tomato / tomatoes, but not ham / hamburger)
const nlSame = (a, b) => a.length >= 3 && b.length >= 3 && (a.startsWith(b) || b.startsWith(a)) && Math.abs(a.length - b.length) <= 3;
function nlMatches(text, item) {
  const t = nlWords(text), w = nlWords(item);
  if (!w.length) return false;
  for (let i = 0; i + w.length <= t.length; i++) if (w.every((x, j) => nlSame(t[i + j], x))) return true;
  return false;
}
// -> [{ who: 'Will', item: 'sour cream' }, ...] (one entry per person + item that matched)
function dislikedBy(text) {
  return S.dislikes.filter((d) => nlMatches(text, d.item)).map((d) => ({ who: userName(d.user_id), item: d.item, mine: d.user_id === S.me.id }));
}

// ---------- tabs ----------
function showTab(t) {
  S.tab = t;
  document.body.dataset.tab = t;
  renderFabs(); // lets the stylesheet treat Home (vivid photo, glass cards) differently from list screens
  store.set('tab', t);
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === (t === 'todo' ? 'home' : t))); // To-Do opens from Home
  ({ home: showHome, shop: showShop, recipes: showRecipes, todo: showTodo, wine: showWine, calendar: showCalendar })[t]();
  window.scrollTo(0, 0);
}
async function refresh() {
  ({ home: refreshHome, shop: refreshShop, recipes: refreshRecipes, todo: refreshTodo, wine: refreshWine, calendar: refreshCalendar })[S.tab]?.();
}


// ---------- profile (menu / settings) ----------
async function profileSheet() {
  await loadDislikes();
  const calUrl = (await api('/calendar/link').catch(() => ({ url: '' }))).url;
  const waterGoal = (await api(`/water?day=${todayStr()}`).catch(() => null))?.goals?.[S.me.id] || 96;
  const mine = S.dislikes.filter((d) => d.user_id === S.me.id);
  const others = S.users.filter((u) => u.id !== S.me.id).map((u) => ({ name: u.name, items: S.dislikes.filter((d) => d.user_id === u.id).map((d) => d.item) }));
  const open = S.profOpen || null;
  const sec = (id, icon, title, summary, body) => `<button class="prow ${open === id ? 'open' : ''}" data-a="profSec" data-s="${id}" aria-expanded="${open === id}"><span class="pi">${icon}</span><span class="pt"><b>${title}</b><span class="ps" id="ps_${id}">${summary}</span></span><span class="chev">›</span></button><div class="pbody" id="pb_${id}" ${open === id ? '' : 'hidden'}>${body}</div>`;
  openSheet(`<div class="sheetbar"><button class="ibtn" data-a="closeSheet" aria-label="Close">${ICON.close}</button></div>
    <h2>${esc(S.me.name)}</h2>
    <p class="drafts">Cork &amp; Cart v${esc(S.version)}${S.scanConfigured ? '' : ' · photo reading not configured'}</p>
    <div class="psecs">
    ${sec('notif', '🔔', 'Notifications', 'Checking…', '<div id="np">Loading…</div>')}
    ${sec('water', '💧', 'Water goal', `${waterGoal} oz a day`, `<p class="drafts">Your daily goal in ounces. The bars split it into thirds, and the other person can see it.</p>
      <div class="addbar"><input id="w_goal" type="number" inputmode="numeric" min="16" max="300" step="8" value="${waterGoal}" aria-label="Daily water goal in ounces"><button class="tbtn" data-a="saveWaterGoal">Save</button></div>`)}
    ${sec('nolist', '🚫', 'My no list', mine.length ? `${mine.length} item${mine.length === 1 ? '' : 's'}` : 'Nothing yet', `<p class="drafts">Things you don't want in meals. Recipes will warn you, and you can ask for a swap.</p>
      <form class="addbar" data-a="addNo"><input id="nl_new" type="text" placeholder="e.g. sour cream" maxlength="40" autocomplete="off"><button class="ibtn ok" aria-label="Add to my no list">${ICON.plus}</button></form>
      <div id="nl_list">${mine.length ? mine.map((d) => `<div class="nlrow"><span>${esc(d.item)}</span><button class="ibtn" data-a="delNo" data-id="${d.id}" aria-label="Remove ${esc(d.item)}">${ICON.close}</button></div>`).join('') : '<p class="drafts">Nothing yet.</p>'}</div>
      ${others.map((o) => `<div class="section-h">${esc(o.name)}'s no list</div><p class="drafts">${o.items.length ? esc(o.items.join(', ')) : 'Nothing yet.'}</p>`).join('')}`)}
    ${sec('cal', '📅', 'Calendar link', 'Show events in Google or iPhone Calendar', `<p class="drafts">Shows your Cork &amp; Cart events in Google or iPhone Calendar (view only; edit them here). Keep this link private.</p>
      <input id="cal_url" type="text" readonly value="${esc(calUrl)}" aria-label="Calendar link">
      <button class="tbtn" data-a="copyCalLink">Copy link</button>
      <a class="tbtn" id="cal_web" href="${esc(calUrl.replace(/^https?:/, 'webcal:'))}">iPhone: tap to subscribe</a>
      <p class="drafts"><b>Google:</b> on a computer, calendar.google.com → Other calendars (+) → From URL → paste. It then appears on your phone too. It can take hours to refresh.</p>
      <button class="tbtn" data-a="resetCalLink">Make a new link</button>`)}
    ${sec('tools', '🛠', 'Tools', 'Check web search', `<button class="tbtn" data-a="checkSearch">Check web search</button><div id="ws_result" class="drafts"></div>
      <p class="drafts" style="margin-top:14px">Icons: Google Noto Emoji. Borrowed product pictures: Open Food Facts (CC BY-SA).</p>`)}
    </div>
    <div class="actions"><button class="btn danger" data-a="logout">Sign out</button></div>`);
  renderNotifPanel();
}

// ---------- notifications ----------
const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandalone = () => window.navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
const tzName = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return ''; } };
const b64uToBytes = (b) => Uint8Array.from(atob(b.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (b.length % 4)) % 4)), (c) => c.charCodeAt(0));
async function currentPushSub() {
  if (!pushSupported()) return null;
  const reg = await navigator.serviceWorker.ready;
  return await reg.pushManager.getSubscription();
}
async function sendSubToServer(sub) {
  await api('/push/subscribe', { method: 'POST', body: { subscription: sub.toJSON(), tz: tzName() } });
}
async function renderNotifPanel() {
  const el = $('#np');
  if (!el) return;
  const { prefs } = await api('/push/prefs').catch(() => ({ prefs: null }));
  if (!prefs || !$('#np')) return;
  let top, sum = 'Off on this phone';
  if (!pushSupported()) {
    top = isIOS() && !isStandalone()
      ? `<p class="drafts">On iPhone, notifications only work from the Home Screen app. Open the Share menu in Safari, tap <b>Add to Home Screen</b>, then open Cork &amp; Cart from that icon and come back here.</p>`
      : `<p class="drafts">This browser can't do notifications.</p>`;
    sum = isIOS() && !isStandalone() ? 'Add to Home Screen first' : 'Not supported here';
  } else if (Notification.permission === 'denied') {
    sum = 'Blocked in phone settings';
    top = `<p class="drafts">Notifications are blocked for this app. Turn them on in your phone's settings for Cork &amp; Cart, then come back.</p>`;
  } else {
    const sub = await currentPushSub().catch(() => null);
    if (sub && Notification.permission === 'granted') {
      sendSubToServer(sub).catch(() => {}); // keeps this phone's time zone and owner current
      sum = 'On for this phone';
      top = `<p class="drafts">✓ Notifications are on for this phone.</p>
        <div class="addbar"><button class="tbtn" data-a="pushTest">Send me a test</button><button class="tbtn" data-a="pushOff">Turn off on this phone</button></div>`;
    } else {
      top = `<p class="drafts">Get event reminders and nudges on this phone.</p><button class="btn primary" data-a="pushOn">Turn on notifications</button>`;
    }
  }
  const chk = (k, label) => `<label class="nrow"><input type="checkbox" data-a="prefToggle" data-k="${k}" ${prefs[k] ? 'checked' : ''}><span>${label}</span></label>`;
  const ps = $('#ps_notif'); if (ps) ps.textContent = sum;
  el.innerHTML = `${top}
    ${chk('events', 'Event reminders <span class="drafts">(1 hour before; 8 AM for all-day)</span>')}
    ${chk('nudges', 'Nudges from ' + esc(S.users.filter((u) => u.id !== S.me.id).map((u) => u.name).join(', ') || 'the other person'))}
    ${chk('messages', 'Chat messages')}
    ${chk('quiet', 'Quiet hours')}
    <div class="addbar nq" ${prefs.quiet ? '' : 'hidden'}><input id="q_s" type="time" value="${prefs.qs}" aria-label="Quiet hours start"><span>to</span><input id="q_e" type="time" value="${prefs.qe}" aria-label="Quiet hours end"><button class="tbtn" data-a="saveQuiet">Save</button></div>`;
}

// ---------- list chips (shared by shop + todo) ----------
function chips(kind) {
  const lists = S.lists[kind];
  return `<div class="chips">${lists.map((l) => `<button class="chip ${l.id === S.cur[kind] ? 'on' : ''}" data-a="pickList" data-kind="${kind}" data-id="${l.id}">${esc(l.name)}</button>`).join('')}
    <button class="chip ghost" data-a="listSheet" data-kind="${kind}" aria-label="Manage lists">＋ / ⋯</button></div>`;
}
function ensureCur(kind) {
  const lists = S.lists[kind];
  if (!lists.find((l) => l.id === S.cur[kind])) S.cur[kind] = lists[0]?.id ?? null;
}
function listSheet(kind) {
  const cur = S.lists[kind].find((l) => l.id === S.cur[kind]);
  const label = kind === 'shop' ? 'store' : 'location';
  const sh = openSheet(`<h2>Manage ${label}s</h2>
    ${cur ? `<label class="f">Rename "${esc(cur.name)}"</label>
      <div class="addbar"><input id="l_rename" type="text" value="${esc(cur.name)}" maxlength="40"><button class="btn" data-a="renameList" data-kind="${kind}">Save</button></div>` : ''}
    <label class="f">New ${label}</label>
    <div class="addbar"><input id="l_new" type="text" placeholder="e.g. ${kind === 'shop' ? 'Costco' : 'Lake house'}" maxlength="40"><button class="btn primary" data-a="addList" data-kind="${kind}">Add</button></div>
    <div class="actions">${cur ? `<button class="btn danger" data-a="deleteList" data-kind="${kind}">Delete "${esc(cur.name)}"</button>` : ''}<button class="btn" data-a="closeSheet">Done</button></div>`);
  return sh;
}


// ---------- shopping icons ----------
// First matching rule wins, so specific phrases come before general ones. Any item can be overridden by tapping it.
const ICON_RULES = [
  ['toiletpaper', /toilet paper|\btp\b|bath(room)? tissue/], ['papertowel', /paper towel/], ['tissue', /tissue|kleenex/],
  ['jar', /peanut butter|almond butter|jam\b|jelly|\bjar\b|salsa|sauce|honey|nutella|spread/],
  ['pineapple', /pineapple/], ['icecream', /ice cream|gelato|popsicle|sorbet/], ['sausage', /sausage|hot dog|bratwurst|\bbrats?\b|salami|pepperoni/],
  ['birthday', /birthday cake/], ['orange', /orange|clementine|tangerine|mandarin/], ['juice', /juice|lemonade|smoothie/],
  ['apple', /apple/], ['banana', /banana/], ['lemon', /lemon|\blimes?\b/], ['grape', /grape/], ['strawberry', /strawberr/], ['cherry', /cherr/],
  ['blueberry', /berry|berries/], ['watermelon', /watermelon/], ['melon', /melon|cantaloupe|honeydew/], ['pear', /\bpears?\b/],
  ['peach', /peach|nectarine|apricot|\bplums?\b/], ['mango', /mango|papaya/], ['kiwi', /kiwi/], ['coconut', /coconut/], ['olive', /olive/],
  ['avocado', /avocado|guac/], ['tomato', /tomato/], ['potato', /potato|\bfries\b|tater/], ['garlic', /garlic/], ['onion', /onion|shallot|scallion/],
  ['ginger', /ginger/], ['carrot', /carrot/], ['corn', /\bcorn\b|\bcob\b/], ['bellpepper', /bell pepper|capsicum/],
  ['pepper', /pepper|jalape|chili|chile/], ['mushroom', /mushroom/], ['cucumber', /cucumber|pickle/], ['broccoli', /broccoli|cauliflower/],
  ['eggplant', /eggplant|aubergine/], ['leafy', /lettuce|spinach|kale|arugula|greens|cabbage|chard/], ['salad', /salad/],
  ['plant', /celery|herb|basil|cilantro|parsley|asparagus|zucchini|squash|veggie|vegetable/],
  ['egg', /\beggs?\b/], ['cheese', /cheese|parmesan|mozzarella|feta/], ['milk', /milk|cream|half.?and.?half|creamer/],
  ['butter', /butter|margarine/], ['yogurt', /yogurt|yoghurt|kefir/],
  ['turkey', /turkey/], ['chicken', /chicken|wings?\b|drumstick|poultry/], ['bacon', /bacon/],
  ['meat', /beef|steak|pork|\bham\b|ground|meat|lamb|\bribs?\b|brisket/],
  ['shrimp', /shrimp|prawn/], ['crab', /\bcrab/], ['lobster', /lobster/], ['oyster', /oyster|clam|mussel/],
  ['fish', /fish|salmon|tuna|\bcod\b|tilapia|seafood/],
  ['bagel', /bagel/], ['croissant', /croissant/], ['pretzel', /pretzel/], ['pancakes', /pancake/], ['waffle', /waffle/],
  ['burrito', /burrito|\bwraps?\b/], ['taco', /\btacos?\b/], ['flatbread', /pita|naan|flatbread|tortilla/], ['sandwich', /sandwich|\bsubs?\b/],
  ['dumpling', /dumpling|pierogi|gyoza|potsticker/],
  ['bread', /bread|\bbuns?\b|toast|\brolls?\b|baguette|sourdough|loaf|ciabatta|brioche/],
  ['doughnut', /donut|doughnut/], ['cake', /cake|brownie|muffin|pastry/], ['cookie', /cookie|cracker|biscuit/],
  ['chocolate', /chocolate|cocoa/], ['lollipop', /lollipop/], ['candy', /candy|\bgum\b|\bmints?\b/],
  ['pasta', /pasta|spaghetti|noodle|macaroni|ramen/], ['rice', /\brice\b|quinoa|beans?\b|lentil/],
  ['grain', /cereal|\boats?\b|granola|flour|sugar|grain/], ['soup', /soup|broth|stock/], ['salt', /\bsalt\b|seasoning|spice/],
  ['peanut', /peanut|\bnuts?\b|almond|cashew|walnut|pecan|pistachio/],
  ['chips', /chips|crisps|popcorn|snack/],
  ['can', /\bcans?\b|canned|soda|seltzer|sparkling water|\bcola\b|coke|pepsi|tonic/],
  ['pizza', /pizza/], ['burger', /burger/],
  ['tea', /\btea\b|matcha/], ['coffee', /coffee|espresso|latte/], ['beer', /beer|\bale\b|\bipa\b|lager|stout|cider/],
  ['champagne', /champagne|prosecco|\bcava\b|sparkling wine/], ['cocktail', /cocktail|margarita|mixer|vermouth/],
  ['wine', /wine|ros[eé]|merlot|cabernet|pinot|chardonnay|malbec|sauvignon|riesling/],
  ['bottle', /vodka|whiskey|whisky|bourbon|\bgin\b|\brum\b|tequila|liquor|scotch|brandy/], ['water', /\bwater\b|bottle/], ['ice', /\bice\b/],
  ['broom', /broom|dustpan|\bmop\b/], ['bucket', /bucket/],
  ['spray', /cleaner|spray|windex|disinfect|lysol|bleach|sponge|scrub/],
  ['toothpaste', /toothpaste|mouthwash|floss|toothbrush/], ['razor', /razor|shaving/],
  ['lotion', /lotion|shampoo|conditioner|body wash|sunscreen|moisturizer/], ['soap', /soap|detergent|laundry|dish|sanitizer/],
  ['trash', /trash bag|garbage|bin liner/], ['bag', /\bbags?\b|\bfoil\b|parchment|ziploc|plastic wrap/],
  ['candle', /candle/], ['bulb', /bulb|light/], ['battery', /batter(y|ies)/], ['plug', /charger|cable|extension cord|\bplug\b/],
  ['pill', /vitamin|advil|tylenol|ibuprofen|medicine|\bmeds\b|allergy/], ['bandage', /band.?aid|bandage/], ['thermometer', /thermometer/],
  ['dog', /\bdog\b|puppy/], ['cat', /\bcat\b|kitten|litter/], ['bone', /\bbones?\b|kibble/], ['paw', /\bpet\b|treats/],
  ['rose', /\broses?\b/], ['sunflower', /sunflower/], ['pottedplant', /potted|houseplant|succulent/], ['flower', /flower|bouquet/],
  ['baby', /diaper|\bbaby\b|formula|wipes/], ['snowflake', /frozen/], ['gift', /\bgifts?\b|wrapping paper|greeting card/], ['balloon', /balloon|party/],
];
function shopIconKey(item) {
  if (item.icon && ICON_SET[item.icon]) return item.icon;
  const n = String(item.name || '').toLowerCase();
  for (const [k, re] of ICON_RULES) if (re.test(n)) return k;
  return null;
}
const iconSvg = (key, size = 22) => `<img src="/emoji/${key}.svg" width="${size}" height="${size}" alt="" loading="lazy" decoding="async">`;

// ---------- shopping ----------
function showShop() {
  ensureCur('shop');
  view.innerHTML = `${chips('shop')}
    <form id="addForm" class="addbar" data-a="addShop"><input id="addName" type="text" placeholder="Add item…" autocomplete="off" enterkeyhint="done">
      <button type="button" class="ibtn cam" data-a="shopCam" aria-label="Add an item from a product photo">${ICON.camera}</button>
      <button type="button" class="ibtn" data-a="shopPick" aria-label="Add from a photo in your gallery">${ICON.image}</button>
      <button class="ibtn ok" aria-label="Add">${ICON.plus}</button></form>
    <input id="shopCam" type="file" accept="image/*" capture="environment" hidden>
    <input id="shopPick" type="file" accept="image/*" hidden>
    <div id="items"></div><div id="itemsFoot"></div>`;
  $('#shopCam').addEventListener('change', onShopPhoto);
  $('#shopPick').addEventListener('change', onShopPhoto);
  refreshShop();
}
async function refreshShop() {
  if (!S.cur.shop) { $('#items').innerHTML = '<div class="empty">Add a store list first.</div>'; return; }
  const id = S.cur.shop;
  const d = await api(`/shop/${id}`).catch(() => null);
  if (!d || id !== S.cur.shop || S.tab !== 'shop') return;
  S.items = d.items;
  renderShop();
}
function renderShop() {
  const el = $('#items');
  if (!el) return;
  const open = S.items.filter((i) => !i.checked && !i.later);
  const later = S.items.filter((i) => !i.checked && i.later);
  const done = S.items.filter((i) => i.checked);
  const row = (i) => `<div class="srow ${i.checked ? 'done' : i.later ? 'later' : ''}" data-a="editShop" data-id="${i.id}">
      ${i.later ? '' : `<button class="check" data-a="toggleShop" data-id="${i.id}" aria-label="Toggle ${esc(i.name)}"></button>`}
      <span class="sico ${shopIconKey(i) ? '' : 'none'}">${iconSvg(shopIconKey(i) || 'cart')}</span>
      <div class="smain"><div class="sname">${esc(i.name)}${i.qty ? ` <span class="badge">${esc(i.qty)}</span>` : ''}${i.staple ? ' <span class="star">★</span>' : ''}</div>${i.recipe_title ? `<div class="rtag">for ${esc(i.recipe_title)}</div>` : ''}</div>
      <span class="swho" title="${i.checked && i.checked_by ? 'got it' : 'added'} by ${esc(userName(i.checked && i.checked_by ? i.checked_by : i.added_by))}">${esc(initial(i.checked && i.checked_by ? i.checked_by : i.added_by))}</span>
      ${i.checked ? '' : `<button class="ibtn lbtn" data-a="laterShop" data-id="${i.id}" aria-label="${i.later ? 'Put back on the list' : 'Save for later'}: ${esc(i.name)}">${i.later ? ICON.putBack : ICON.clock}</button>`}</div>`;
  el.innerHTML = (open.length ? open.map(row).join('') : '<div class="empty">Nothing on the list 🎉</div>') +
    (later.length ? `<button class="laterh ${S.laterOpen ? 'open' : ''}" data-a="laterToggle" aria-expanded="${S.laterOpen}">${ICON.clock}<span>Saved for later (${later.length})</span><span class="chev">›</span></button>${S.laterOpen ? `${later.map(row).join('')}<button class="tbtn" data-a="laterAllBack">Put all back on the list</button>` : ''}` : '') +
    (done.length ? `<div class="section-h">In the cart (${done.length})</div>${done.map(row).join('')}` : '');
  $('#itemsFoot').innerHTML = done.length ? `<button class="tbtn" data-a="clearChecked">Clear checked items</button>` : '';
}

// ---------- shopping: add an item from a product photo ----------
async function onShopPhoto(e) {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  let loaded;
  try {
    loaded = await loadImage(file);
    busy('Reading photo…');
    const blob = await renderBlob(loaded.img, null, 1400);
    const d = await api('/shop/scan', { method: 'POST', raw: blob, type: 'image/jpeg' });
    busy('');
    photoItemSheet(d);
  } catch (err) {
    busy('');
    toast(err.message);
  } finally {
    if (loaded) URL.revokeObjectURL(loaded.url);
  }
}
function photoItemSheet(d) {
  const list = S.lists.shop.find((l) => l.id === S.cur.shop);
  const same = d.name ? S.items.filter((i) => i.name.trim().toLowerCase() === d.name.trim().toLowerCase()) : [];
  const onList = same.some((i) => !i.later);
  const isLater = !onList && same.length > 0;
  const sh = openSheet(`<div class="sheetbar"><button class="ibtn" data-a="closeSheet" aria-label="Close">${ICON.close}</button></div>
    ${d.photo_key ? `<div id="p_photo"><img class="photo" src="/api/photo/${esc(d.photo_key)}" alt="Product photo"><button class="tbtn" data-a="removePhoto">Remove photo</button></div>` : ''}
    ${d.borrowed ? '<p class="drafts">Picture borrowed from Open Food Facts.</p>' : ''}
    ${d.warning ? `<div class="warnbox">${esc(d.warning)}</div>` : ''}
    ${onList ? '<p class="drafts">Already on your list. Add it again if you want a second one.</p>' : ''}
    ${isLater ? '<p class="drafts">You have this in Saved for later. You can put it back from there instead.</p>' : ''}
    <label class="f">Item</label><input id="p_name" type="text" value="${esc(d.name || '')}" maxlength="120" placeholder="What is it?" autocomplete="off">
    <label class="f">Quantity / note</label><input id="p_qty" type="text" maxlength="30" placeholder="optional, e.g. 2">
    <div class="actions"><button class="btn primary" data-a="addPhotoItem">Add to ${esc(list ? list.name : 'list')}</button></div>`);
  sh.dataset.photo = d.photo_key || '';
  sh.dataset.orphan = d.photo_key || ''; // deleted again if you close this sheet without adding
  if (!d.name) $('#p_name').focus();
}

// H-E-B product search (one place to change if their address ever differs)
const HEB_SEARCH = 'https://www.heb.com/search?q=';
function editShop(id) {
  const i = S.items.find((x) => x.id === id);
  if (!i) return;
  const sh = openSheet(`<div class="sheetbar"><button class="ibtn" data-a="closeSheet" aria-label="Close">${ICON.close}</button><span class="grow"></span>
      <button class="ibtn danger" data-a="delShop" data-id="${id}" aria-label="Delete">${ICON.trash}</button>
      <button class="ibtn ok" data-a="saveShop" data-id="${id}" aria-label="Save">${ICON.check}</button></div>
    ${i.photo_key ? `<img class="photo" src="/api/photo/${esc(i.photo_key)}" alt="Photo of ${esc(i.name)}">` : ''}
    <a class="tbtn hebl" href="${HEB_SEARCH}${encodeURIComponent(i.name)}" target="_blank" rel="noopener">Find at H-E-B ↗</a>
    <label class="f">Item</label><input id="e_name" type="text" value="${esc(i.name)}" maxlength="120">
    <label class="f">Quantity</label><input id="e_qty" type="text" value="${esc(i.qty || '')}" maxlength="30" placeholder="e.g. 2, 1 lb">
    ${i.recipe_title ? `<p class="drafts">On your list for <b>${esc(i.recipe_title)}</b>.</p><button class="tbtn danger" data-a="removeRecipeItems" data-title="${esc(i.recipe_title)}">Changed your mind? Remove everything for this recipe</button>` : ''}
    <label class="f">Notes</label><textarea id="e_notes" maxlength="500" placeholder="e.g. the green bottle, not the blue one">${esc(i.notes || '')}</textarea>
    <label class="f"><input type="checkbox" id="e_staple" ${i.staple ? 'checked' : ''}> ★ Staple (comes back unchecked when you clear the cart)</label>
    <details class="fold"><summary>Icon</summary>
      <div class="igrid" id="e_icons"><button type="button" class="iopt ${i.icon ? '' : 'on'}" data-a="pickIcon" data-k="auto"><small>Auto</small></button>${Object.keys(ICON_SET).filter((k) => !['tissue', 'papertowel'].includes(k)).sort().map((k) => `<button type="button" class="iopt ${i.icon === k ? 'on' : ''}" data-a="pickIcon" data-k="${k}" aria-label="${k}">${iconSvg(k, 24)}</button>`).join('')}</div>
    </details>`);
  sh.dataset.icon = i.icon || 'auto';
}

// ---------- recipes ----------
const REC_KINDS = [['kitchen', 'Kitchen'], ['bbq', 'BBQ & Smoker']];
function showRecipes() {
  const bbq = S.recKind === 'bbq';
  view.innerHTML = `<div class="seg">${REC_KINDS.map(([k, l]) => `<button data-a="recKind" data-k="${k}" class="${S.recKind === k ? 'on' : ''}">${esc(l)}</button>`).join('')}</div>
    <div class="searchrow"><span class="sicon">${ICON.search}</span>
      <input id="recQ" type="text" placeholder="${bbq ? 'Search brisket, ribs, hickory…' : 'Search pasta, steak, shrimp…'}" value="${esc(S.recQ)}" autocomplete="off">
      <button class="ibtn ok" data-a="addRecipe" aria-label="Add a recipe">${ICON.plus}</button></div>
    <div id="recChips"></div><div id="recipes"></div>`;
  $('#recQ').addEventListener('input', (e) => { S.recQ = e.target.value; renderRecipes(); });
  renderRecipes();
  refreshRecipes();
}
async function refreshRecipes() {
  const d = await api('/recipes').catch(() => null);
  if (!d || S.tab !== 'recipes') return;
  S.recipes = d.recipes;
  renderRecipes();
  if (!S.tagTried && d.recipes.some((r) => !r.tags.length)) { // older recipes get search tags, a few at a time
    S.tagTried = true;
    api('/recipes/tag-missing', { method: 'POST', body: {} }).then(() => refreshRecipes()).catch(() => {});
  }
}
// a word and its possible singulars (noodles -> noodle, tomatoes -> tomato, olives -> olive)
const stems = (w) => [w, ...(w.length > 3 && w.endsWith('es') ? [w.slice(0, -2)] : []), ...(w.length > 3 && w.endsWith('s') ? [w.slice(0, -1)] : [])];
// "pasta, steak" shows recipes with pasta OR steak; words inside one part must all appear ("italian shrimp")
// broad words also find their members: "fish" finds salmon, "pasta" finds linguine, "meat" finds steak...
const EXPAND = {
  fish: ['salmon', 'tuna', 'cod', 'tilapia', 'halibut', 'trout', 'mahi', 'catfish', 'snapper', 'bass', 'haddock', 'swordfish', 'sardine', 'anchovy', 'mackerel', 'flounder', 'seafood'],
  seafood: ['fish', 'salmon', 'tuna', 'cod', 'tilapia', 'halibut', 'trout', 'shrimp', 'prawn', 'crab', 'lobster', 'scallop', 'clam', 'mussel', 'oyster', 'calamari', 'squid', 'crawfish', 'shellfish'],
  shellfish: ['shrimp', 'prawn', 'crab', 'lobster', 'scallop', 'clam', 'mussel', 'oyster', 'crawfish'],
  meat: ['beef', 'steak', 'pork', 'lamb', 'bacon', 'sausage', 'ham', 'rib', 'brisket', 'chicken', 'turkey', 'ribeye', 'sirloin', 'meatball', 'burger'],
  beef: ['steak', 'ribeye', 'sirloin', 'brisket', 'hamburger', 'burger', 'roast', 'meatball', 'cheesesteak', 'filet'],
  steak: ['ribeye', 'sirloin', 'filet', 'strip', 'cheesesteak', 'flank', 'skirt'],
  pork: ['bacon', 'ham', 'sausage', 'chop', 'rib', 'carnitas', 'tenderloin'],
  poultry: ['chicken', 'turkey', 'duck', 'hen'],
  pasta: ['spaghetti', 'linguine', 'fettuccine', 'penne', 'macaroni', 'rigatoni', 'ravioli', 'lasagna', 'noodle', 'orzo', 'tortellini', 'ziti', 'rotini', 'alfredo', 'carbonara'],
  noodle: ['pasta', 'ramen', 'udon', 'spaghetti', 'linguine', 'fettuccine', 'lo mein'],
  italian: ['pasta', 'parmesan', 'marinara', 'lasagna', 'risotto', 'alfredo', 'pesto', 'mozzarella'],
  mexican: ['taco', 'burrito', 'enchilada', 'fajita', 'salsa', 'quesadilla', 'tex-mex', 'guacamole'],
  dessert: ['cake', 'cookie', 'pie', 'brownie', 'ice cream', 'pudding', 'cobbler', 'cupcake'],
  breakfast: ['egg', 'pancake', 'waffle', 'omelet', 'oatmeal', 'french toast'],
  soup: ['stew', 'chili', 'broth', 'chowder', 'bisque'],
};
function recipeMatches(r, q, tags) {
  if (tags.length && !tags.some((t) => r.tags.includes(t))) return false;
  const parts = q.split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
  if (!parts.length) return true;
  const hit = (w) => { const st = stems(w); return [...st, ...st.flatMap((x) => EXPAND[x] || [])].some((o) => r.text.includes(o)); };
  return parts.some((part) => part.split(/\s+/).every(hit));
}
function renderRecipes() {
  const el = $('#recipes');
  if (!el) return;
  const recipes = S.recipes.filter((r) => r.kind === S.recKind);
  // quick-filter chips from the tags your recipes actually have
  const counts = new Map();
  for (const r of recipes) for (const t of r.tags) counts.set(t, (counts.get(t) || 0) + 1);
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 18).map((x) => x[0]);
  S.recTags = S.recTags.filter((t) => counts.has(t));
  const anyStar = recipes.some((r) => r.starred);
  if (!anyStar) S.recStar = false;
  $('#recChips').innerHTML = top.length || anyStar ? `<div class="chips">${anyStar ? `<button class="chip ${S.recStar ? 'on' : ''}" data-a="recStarFilter">★ Starred</button>` : ''}${top.map((t) => `<button class="chip ${S.recTags.includes(t) ? 'on' : ''}" data-a="recTag" data-t="${esc(t)}">${esc(t)}</button>`).join('')}</div>` : '';
  const list = recipes.filter((r) => (!S.recStar || r.starred) && recipeMatches(r, S.recQ, S.recTags)).sort((a, b) => (b.starred - a.starred) || (b.updated_at - a.updated_at));
  el.innerHTML = list.length ? list.map((r) => `<div class="rrow" data-a="openRecipe" data-id="${r.id}">
      <div class="rth" style="${r.cover ? `background-image:url('/api/photo/${esc(r.cover)}')` : ''}">${r.cover ? '' : r.kind === 'bbq' ? '🔥' : '🧑‍🍳'}</div>
      <div class="rinfo"><div class="t">${esc(r.title)}</div>
      <div class="sub">${esc([r.tags.slice(0, 3).join(', '), r.ing_count ? `${r.ing_count} ingredients` : '', r.added_by ? `saved by ${userName(r.added_by)}` : ''].filter(Boolean).join(' · '))}</div></div>
      <button class="ibtn starbtn ${r.starred ? 'on' : ''}" data-a="starRecipe" data-id="${r.id}" aria-label="${r.starred ? 'Remove star (try soon)' : 'Star it (try soon)'}">${r.starred ? ICON.star : ICON.starOff}</button></div>`).join('')
    : `<div class="empty">${S.recQ || S.recTags.length || S.recStar ? 'No matches. Tip: separate words with commas to see several kinds at once.' : S.recKind === 'bbq' ? 'Nothing here yet. Tap ＋ to add a recipe or your own smoking notes. To move one over from Kitchen, open it and change its Section.' : 'No recipes yet. Tap ＋ to add one from screenshots or a link.'}</div>`;
}

// photo bookkeeping shared by the add sheet and the editor (state lives on the sheet element)
const sheetPhotos = (sh) => { try { return JSON.parse(sh.dataset.photos || '[]'); } catch { return []; } };
const setSheetPhotos = (sh, arr) => { sh.dataset.photos = JSON.stringify(arr); };
const sheetOrphans = (sh) => { try { return JSON.parse(sh.dataset.orphans || '[]'); } catch { return []; } };
const setSheetOrphans = (sh, arr) => { sh.dataset.orphans = JSON.stringify(arr); };
function renderThumbs(sh) {
  const box = sh.querySelector('#r_thumbs');
  if (!box) return;
  box.innerHTML = sheetPhotos(sh).map((k, i) => `<div class="th"><img src="/api/photo/${esc(k)}" alt="Screenshot ${i + 1}" data-a="bigPhoto" data-k="${esc(k)}"><button class="x" data-a="recipeDropPhoto" data-k="${esc(k)}" aria-label="Remove photo ${i + 1}">✕</button></div>`).join('');
}
async function onRecipeFiles(e) {
  const files = [...e.target.files];
  e.target.value = '';
  const sh = document.querySelector('#sheetRoot .sheet');
  if (!files.length || !sh) return;
  try {
    busy('Adding screenshots…');
    for (const f of files) {
      const { img, url } = await loadImage(f);
      const blob = await renderBlob(img, null, 1600);
      URL.revokeObjectURL(url);
      const { key } = await api('/recipes/photo', { method: 'POST', raw: blob, type: 'image/jpeg' });
      setSheetPhotos(sh, [...sheetPhotos(sh), key]);
      setSheetOrphans(sh, [...sheetOrphans(sh), key]);
    }
    renderThumbs(sh);
  } catch (err) { toast(err.message); }
  busy('');
}

function recipeAddSheet(pre = {}) {
  const sh = openSheet(`<div class="sheetbar"><button class="ibtn" data-a="closeSheet" aria-label="Close">${ICON.close}</button><span class="grow"></span>
      <button class="ibtn ok" data-a="recipeRead" aria-label="Read and save the recipe">${ICON.check}</button></div>
    <h2>${S.recKind === 'bbq' ? 'Add to BBQ &amp; Smoker' : 'Add a recipe'}</h2>
    <label class="f">Link (optional)</label><input id="r_url" type="text" inputmode="url" placeholder="Paste a link" value="${esc(pre.url || '')}" autocomplete="off">
    <label class="f">Screenshots: add as many as the recipe needs, in order</label>
    <div id="r_thumbs" class="thumbs"></div>
    <button class="tbtn" data-a="recipePick">＋ Add screenshots</button>
    <input id="r_files" type="file" accept="image/*" multiple hidden>
    <label class="f">Caption or recipe text (optional)</label>
    <textarea id="r_text" rows="3" maxlength="8000" placeholder="If the ingredients are written under the video, copy that text and paste it here"></textarea>
    <button class="tbtn" data-a="recipeManual">${S.recKind === 'bbq' ? 'Type in a recipe or smoking notes' : 'Type it in myself'}</button>`);
  setSheetPhotos(sh, []);
  setSheetOrphans(sh, []);
  $('#r_files').addEventListener('change', onRecipeFiles);
}

function recipeEditor(r, { isNew = false, warning = null, orphans = [] } = {}) {
  const sh = openSheet(`<div class="sheetbar"><button class="ibtn" data-a="closeSheet" aria-label="Close">${ICON.close}</button><span class="grow"></span>
      <button class="ibtn" data-a="recipeCal" aria-label="Add to calendar">${ICON.calendar}</button>
      ${isNew ? '' : `<button class="ibtn starbtn ${r.starred ? 'on' : ''}" id="r_star" data-a="starInEditor" data-id="${r.id}" aria-label="Try soon">${r.starred ? ICON.star : ICON.starOff}</button>
      <button class="ibtn danger" data-a="recipeDelete" data-id="${r.id}" aria-label="Delete recipe">${ICON.trash}</button>`}
      <button class="ibtn ok" data-a="recipeSave" data-id="${r.id || ''}" aria-label="Save recipe">${ICON.check}</button></div>
    ${warning ? `<div class="warnbox">${esc(warning)}</div>` : ''}
    ${warning && !(r.ingredients || []).length ? '<p class="drafts">Tip: if the ingredients are written under the video, copy that text and tap <b>Paste a caption</b> below.</p>' : ''}
    <div id="r_cover"></div>
    <label class="f">Name</label><input id="r_title" type="text" value="${esc(r.title || '')}" maxlength="120" placeholder="What are we cooking?" autocomplete="off">
    <label class="f">Section</label><select id="r_kind">${REC_KINDS.map(([k, l]) => `<option value="${k}" ${(r.kind || S.recKind) === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>
    <label class="f">Tags (for searching, separated by commas)</label><input id="r_tags" type="text" value="${esc((r.tags || []).join(', '))}" placeholder="leave empty and we'll suggest some" autocomplete="off">
    <label class="f">Link</label><input id="r_src" type="text" inputmode="url" value="${esc(r.source_url || '')}" placeholder="optional" autocomplete="off">
    <a class="tbtn" id="r_open" href="${esc(r.source_url || '#')}" target="_blank" rel="noopener" ${r.source_url ? '' : 'hidden'}>Open original ↗</a>
    <button class="btn primary block" data-a="recipeShop" style="margin-top:10px">Add ingredients to shopping list</button>
    <button class="tbtn" data-a="recipePaste">📋 Paste a caption or ingredient list</button>
    <button class="tbtn" id="r_findbtn" data-a="recipeFind">🔎 Find a similar recipe online</button>
    <label class="f" id="r_inglabel">Ingredients (one per line)</label><div id="r_nowarn"></div><textarea id="r_ing" rows="8">${esc((r.ingredients || []).join('\n'))}</textarea>
    <label class="f">Steps (one per line)</label><textarea id="r_steps" rows="8">${esc((r.steps || []).join('\n'))}</textarea>
    <div id="r_notesbox"><label class="f">Notes</label><textarea id="r_notes" maxlength="4000">${esc(r.notes || '')}</textarea></div>
    <div class="section-h">Screenshots</div>
    <div id="r_thumbs" class="thumbs"></div>
    <button class="tbtn" data-a="recipePick">＋ Add screenshots</button>
    <input id="r_files" type="file" accept="image/*" multiple hidden>`);
  sh.dataset.source = r.source_name || '';
  sh.dataset.description = r.description || '';
  sh.dataset.recipeId = r.id || '';
  sh.dataset.suggest = JSON.stringify(r.suggestions || null);
  setSheetPhotos(sh, r.photos || []);
  setSheetOrphans(sh, orphans);
  $('#r_files').addEventListener('change', async (e) => { await onRecipeFiles(e); drawCover(sh); });
  $('#r_kind').addEventListener('change', () => placeNotes(sh));
  placeNotes(sh);
  drawCover(sh);
  renderThumbs(sh);
  refreshNoWarn(sh);
  refreshFindBtn(sh);
  sh.querySelector('#r_ing').addEventListener('input', () => refreshNoWarn(sh));
}
// BBQ & Smoker: the notes are the main thing, so they sit above the ingredients; Kitchen keeps them below the steps
function placeNotes(sh) {
  const bbq = $('#r_kind').value === 'bbq';
  const box = $('#r_notesbox');
  if (bbq) sh.insertBefore(box, $('#r_inglabel'));
  else $('#r_steps').after(box);
  box.querySelector('label').textContent = bbq ? 'Smoking notes' : 'Notes';
  $('#r_notes').rows = bbq ? 8 : 2;
  $('#r_notes').placeholder = bbq ? 'Wood, smoker temp, time, pull temp, rest, what to change next time' : 'e.g. use less salt next time';
}
// heads-up if any ingredient is on someone's no list
function refreshNoWarn(sh) {
  const box = sh.querySelector('#r_nowarn');
  if (!box) return;
  const hits = new Map();
  for (const line of sh.querySelector('#r_ing').value.split('\n')) for (const d of dislikedBy(line)) hits.set(`${d.who}|${d.item.toLowerCase()}`, d);
  box.innerHTML = hits.size ? `<div class="nowarn-box">⚠ ${[...hits.values()].map((d) => `${esc(d.item)} (${esc(d.who)})`).join(', ')} ${hits.size === 1 ? 'is' : 'are'} on a no list.</div>` : '';
}
function drawCover(sh) {
  const first = sheetPhotos(sh)[0];
  const box = sh.querySelector('#r_cover');
  if (box) box.innerHTML = first ? `<img class="photo" src="/api/photo/${esc(first)}" alt="Recipe picture" data-a="bigPhoto" data-k="${esc(first)}">` : '';
}


// ---------- find a similar recipe online ----------
const getSuggest = (sh) => { try { return JSON.parse(sh.dataset.suggest || 'null'); } catch { return null; } };
function refreshFindBtn(sh) {
  const btn = sh.querySelector('#r_findbtn');
  if (!btn) return;
  const n = (getSuggest(sh)?.candidates || []).length;
  btn.textContent = n ? `🔎 Similar recipes (${n} saved)` : '🔎 Find a similar recipe online';
}
// "find more" opens a ready-made Google search (free) instead of another paid Claude search
const googleUrl = (q) => 'https://www.google.com/search?q=' + encodeURIComponent(/recipe/i.test(q) ? q : q + ' recipe');
function fallbackQuery() {
  const title = document.querySelector('#r_title')?.value.trim() || '';
  const notes = (document.querySelector('#r_notes')?.value || '').split('\n')[0].slice(0, 80);
  return `${title} ${notes}`.trim() || 'dinner';
}
function finderOverlay(d) {
  S.found = d.candidates;
  const label = { 'very close': '● Very close', close: '● Close', similar: '● Similar' };
  const cards = d.candidates.map((c, i) => `<div class="fcard">
      <div class="t">${esc(c.title)}</div>
      <div class="sub">${esc(c.site || '')} · ${c.ingredient_count} ingredients${c.step_count ? `, ${c.step_count} steps` : ''}</div>
      <div class="how how-${c.how_close.replace(' ', '-')}">${label[c.how_close]}</div>
      ${c.matches.length ? `<p class="fl"><b>Matches:</b> ${esc(c.matches.join('; '))}</p>` : ''}
      ${c.differences.length ? `<p class="fl"><b>Differs:</b> ${esc(c.differences.join('; '))}</p>` : ''}
      <p class="fl muted">${esc(c.preview.join(' · '))}…</p>
      <div class="actions"><button class="btn primary" data-a="useFound" data-i="${i}">Use this recipe</button><a class="tbtn" href="${esc(c.url)}" target="_blank" rel="noopener">Open page ↗</a></div></div>`).join('');
  const skipped = d.skipped.length ? `<p class="drafts">Also found, but couldn't import automatically: ${d.skipped.map((x) => `<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.title || x.url)}</a>`).join(', ')}</p>` : '';
  const when = d.found_at ? new Date(d.found_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '';
  openOverlay(`<div class="sheetbar"><button class="ibtn" data-a="closeOverlay" aria-label="Close">${ICON.close}</button></div>
    <h2>Similar recipes</h2>
    <p class="drafts">These are <b>similar</b> recipes found online, not the exact one from your post. Nothing changes until you pick one.${when ? ` Last search: ${esc(when)}.` : ''}</p>
    ${d.queries.length ? `<p class="drafts">Searched for: ${esc(d.queries.slice(0, 6).join(' · '))}</p>` : ''}
    ${d.note ? `<div class="warnbox">${esc(d.note)}</div>` : ''}
    ${cards || '<div class="empty">Nothing close enough that we could import.</div>'}
    ${skipped}
    <div class="section-h">Want more?</div>
    <a class="btn primary glink" href="${esc(googleUrl(d.queries[0] || fallbackQuery()))}" target="_blank" rel="noopener">Search Google for more ↗</a>
    ${d.queries.length > 1 ? `<p class="drafts">Other searches to try: ${d.queries.slice(1, 6).map((q) => `<a href="${esc(googleUrl(q))}" target="_blank" rel="noopener">${esc(q)}</a>`).join(' · ')}</p>` : ''}
    <button class="tbtn danger" data-a="clearFound">Clear these results</button>
    ${d.saved === false ? '<p class="drafts">Tap ✓ to save the recipe and these results will be kept with it.</p>' : ''}`);
}
async function runFind(exclude = []) {
  const sh = document.querySelector('#sheetRoot .sheet');
  const lines = (id) => $(id).value.split('\n').map((x) => x.trim()).filter(Boolean);
  const body = { title: $('#r_title').value.trim(), notes: $('#r_notes').value, source_url: $('#r_src').value.trim(), ingredients: lines('#r_ing'), steps: lines('#r_steps'), description: sh.dataset.description || '', photos: sheetPhotos(sh), recipe_id: sh.dataset.recipeId || null, exclude };
  if (!body.title && !body.notes && !body.photos.length) { toast('Add a name, a note or a screenshot first'); return; }
  busy('Searching the web… this can take up to a minute');
  let d;
  try { d = await api('/recipes/find', { method: 'POST', body }); } finally { busy(''); }
  if (!sh.dataset.recipeId) { // unsaved recipe: merge in the browser and save the results with the recipe on ✓
    const old = getSuggest(sh);
    if (old) {
      const seen = new Set(d.candidates.map((c) => c.url));
      d.candidates = [...d.candidates, ...old.candidates.filter((c) => !seen.has(c.url))];
      d.queries = [...d.queries, ...old.queries.filter((q) => !d.queries.includes(q))];
      d.skipped = [...d.skipped, ...(old.skipped || [])];
    }
  }
  sh.dataset.suggest = JSON.stringify({ queries: d.queries, candidates: d.candidates, skipped: d.skipped, note: d.note, found_at: d.found_at });
  refreshFindBtn(sh);
  finderOverlay(d);
}

// "2 cups flour" -> { qty: "2 cups", name: "Flour" }
const ING_UNITS = 'cups?|c|tbsp|tbs|tablespoons?|tsp|teaspoons?|oz|ounces?|lbs?|pounds?|g|grams?|kg|ml|l|liters?|cloves?|cans?|pinch|dash|slices?|sticks?|packages?|pkgs?|bunch|bunches|heads?';
const ING_RE = new RegExp('^\\s*((?:\\d+\\s+)?\\d+\\s*/\\s*\\d+|\\d+(?:[.,]\\d+)?|[¼½¾⅓⅔⅛])\\s*(?:-\\s*\\d+(?:\\s*/\\s*\\d+)?)?\\s*(' + ING_UNITS + ')?\\b\\.?\\s*(?:of\\s+)?(.*)$', 'i');
function parseIngredient(line) {
  const m = line.match(ING_RE);
  let qty = '', rest = line.trim();
  if (m) { qty = (m[1] + (m[2] ? ' ' + m[2] : '')).trim(); rest = m[3].trim(); }
  const paren = rest.match(/^(\([^)]*\))\s*(.*)$/);
  if (paren) { qty = (qty + ' ' + paren[1]).trim(); rest = paren[2]; }
  const pack = rest.match(/^(cans?|jars?|packages?|pkgs?|bottles?|bags?|boxes|box|containers?)\s+(?:of\s+)?(.+)$/i); // "1 (14 oz) can diced tomatoes"
  if (pack && qty) { qty = (qty + ' ' + pack[1]).trim(); rest = pack[2]; }
  rest = rest.split(/,|;/)[0].trim() || rest;
  const name = rest ? rest[0].toUpperCase() + rest.slice(1) : line.trim();
  return { name: name.slice(0, 100), qty: qty.slice(0, 30), line: line.trim() };
}
const recipeLines = () => $('#r_ing').value.split('\n').map((x) => x.trim()).filter(Boolean);
// asked first, because the picker marks what is already on the chosen list
function listChooser() {
  openOverlay(`<div class="sheetbar"><button class="ibtn" data-a="closeOverlay" aria-label="Close">${ICON.close}</button></div>
    <h2>Add to which list?</h2>
    <div class="listpick">${S.lists.shop.map((l) => `<button class="btn" data-a="pickIngredientList" data-id="${l.id}">${esc(l.name)}</button>`).join('')}</div>`);
}
async function ingredientPicker(title, lines, listId) {
  const list = S.lists.shop.find((l) => l.id === listId);
  if (!list) { toast('Add a shopping list first'); return; }
  const onIt = (await api(`/shop/${list.id}`).catch(() => ({ items: [] }))).items;
  const names = (arr) => new Set(arr.map((i) => i.name.trim().toLowerCase()));
  const have = names(onIt.filter((i) => !i.later)), saved = names(onIt.filter((i) => i.later)); // saved for later does not count as already on the list
  const rows = lines.map(parseIngredient).map((i) => {
    const dupe = have.has(i.name.toLowerCase());
    const no = dislikedBy(i.line);
    const whoList = [...new Set(no.map((n) => (n.mine ? 'You' : n.who)))];
    const noText = no.length ? `${whoList.join(' and ')} ${whoList.length === 1 && whoList[0] !== 'You' ? "doesn't" : "don't"} like this` : '';
    return `<div class="pickrow" data-avoid="${esc(no.map((n) => n.item).join('|'))}"><div class="srow scanrow" data-line="${esc(i.line)}"><input type="checkbox" ${dupe || no.length ? '' : 'checked'} aria-label="Add ${esc(i.name)}">
      <input type="text" class="sn" value="${esc(i.name)}" maxlength="100"><input type="text" class="sq" value="${esc(i.qty)}" maxlength="30" placeholder="qty">
      ${dupe ? '<span class="swho wide">on list</span>' : saved.has(i.name.toLowerCase()) ? '<span class="swho wide">in later</span>' : ''}</div>
      ${no.length ? `<div class="nowarn">⚠ ${esc(noText)} (${esc([...new Set(no.map((n) => n.item))].join(', '))}). <button class="tbtn" data-a="swapIngredient">Suggest a swap</button></div>` : ''}</div>`;
  }).join('');
  const sh = openOverlay(`<div class="sheetbar"><button class="ibtn" data-a="closeOverlay" aria-label="Close">${ICON.close}</button></div>
    <h2>Add to ${esc(list.name)}</h2><p class="drafts">Untick what you already have. Names and amounts are editable.</p>
    ${rows || '<div class="empty">No ingredients to add yet.</div>'}
    ${rows ? '<div class="actions"><button class="btn primary" data-a="addIngredients">Add checked items</button></div>' : ''}`);
  sh.dataset.title = title;
  sh.dataset.list = list.id;
}

// ---------- to-dos ----------
function showTodo() {
  ensureCur('todo');
  view.innerHTML = `${chips('todo')}
    <form id="addForm" class="addbar" data-a="addTodo"><input id="addName" type="text" placeholder="Add a to-do…" autocomplete="off" enterkeyhint="done"><button class="ibtn ok" aria-label="Add">${ICON.plus}</button></form>
    <div class="seg" id="todoSeg">
      <button data-a="todoFilter" data-f="all" class="${S.todoFilter === 'all' ? 'on' : ''}">Everyone</button>
      ${S.users.map((u) => `<button data-a="todoFilter" data-f="${u.id}" class="${S.todoFilter == u.id ? 'on' : ''}">${esc(u.name)}</button>`).join('')}
    </div>
    <div id="items"></div><div id="itemsFoot"></div>`;
  refreshTodo();
}
async function refreshTodo() {
  if (!S.cur.todo) { $('#items').innerHTML = '<div class="empty">Add a location first.</div>'; return; }
  const id = S.cur.todo;
  const d = await api(`/todos/${id}`).catch(() => null);
  if (!d || id !== S.cur.todo || S.tab !== 'todo') return;
  S.todos = d.items;
  renderTodo();
}
const fmtDue = (d) => new Date(d + 'T00:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
function renderTodo() {
  const el = $('#items');
  if (!el) return;
  const f = S.todoFilter;
  const list = S.todos.filter((t) => f === 'all' || t.assigned_to == f || t.assigned_to == null);
  const open = list.filter((t) => !t.done);
  const done = list.filter((t) => t.done);
  const today = todayStr();
  const row = (t) => `<div class="row ${t.done ? 'done' : ''}">
      <button class="check" data-a="toggleTodo" data-id="${t.id}" aria-label="Toggle ${esc(t.title)}">✓</button>
      <div class="grow" data-a="editTodo" data-id="${t.id}"><div class="t">${esc(t.title)}</div>
      <div class="sub">${t.assigned_to ? `<span class="badge">${esc(userName(t.assigned_to))}</span>` : '<span class="badge">Anyone</span>'}${t.due ? `<span class="badge ${!t.done && t.due < today ? 'over' : ''}">${t.due < today && !t.done ? 'Overdue · ' : ''}${fmtDue(t.due)}</span>` : ''}${t.repeat_days ? `<span class="badge">↻ ${t.repeat_days}d</span>` : ''}${t.done && t.done_by ? `done · ${esc(userName(t.done_by))}` : ''}</div></div></div>`;
  el.innerHTML = (open.length ? open.map(row).join('') : '<div class="empty">All clear ✨</div>') +
    (done.length ? `<div class="section-h">Done (${done.length})</div>${done.map(row).join('')}` : '');
  $('#itemsFoot').innerHTML = done.length ? `<button class="btn block" data-a="clearDone">Clear done items</button>` : '';
}
function editTodo(id) {
  const t = S.todos.find((x) => x.id === id);
  if (!t) return;
  openSheet(`<h2>Edit to-do</h2>
    <label class="f">To-do</label><input id="e_title" type="text" value="${esc(t.title)}" maxlength="160">
    <label class="f">Notes</label><textarea id="e_notes" maxlength="1000">${esc(t.notes || '')}</textarea>
    <div class="grid2"><div><label class="f">Assigned to</label>
      <select id="e_assign"><option value="">Anyone</option>${S.users.map((u) => `<option value="${u.id}" ${t.assigned_to === u.id ? 'selected' : ''}>${esc(u.name)}</option>`).join('')}</select></div>
      <div><label class="f">Due</label><input id="e_due" type="date" value="${esc(t.due || '')}"></div></div>
    <label class="f">Repeat</label>
    <select id="e_repeat">${[['', 'Never'], [1, 'Daily'], [7, 'Weekly'], [14, 'Every 2 weeks'], [30, 'Monthly']].map(([v, l]) => `<option value="${v}" ${String(t.repeat_days || '') === String(v) ? 'selected' : ''}>${l}</option>`).join('')}</select>
    <div class="actions"><button class="btn danger" data-a="delTodo" data-id="${id}">Delete</button><button class="btn primary" data-a="saveTodo" data-id="${id}">Save</button></div>`);
}

// ---------- home (water + to-do card) ----------
const WATER_PERIODS = [['morning', 'Morning'], ['afternoon', 'Afternoon'], ['evening', 'Evening']];
// Where you "should be" right now as a fraction of the day's goal: 0 at 7 AM, 1/3 at noon, 2/3 at 5 PM, all of it by 10 PM.
function paceFraction() {
  const h = new Date().getHours() + new Date().getMinutes() / 60;
  if (h <= 7) return 0;
  if (h >= 22) return 1;
  const stops = [[7, 0], [12, 1 / 3], [17, 2 / 3], [22, 1]];
  for (let i = 1; i < stops.length; i++) if (h <= stops[i][0]) return stops[i - 1][1] + ((h - stops[i - 1][0]) / (stops[i][0] - stops[i - 1][0])) * (stops[i][1] - stops[i - 1][1]);
  return 1;
}
const periodNow = () => { const h = new Date().getHours(); return h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening'; };
function showHome() {
  view.innerHTML = '<div id="homeCal"></div><div id="homeTodo"></div><div id="homeWater"></div>';
  renderHome();
  refreshHome();
}
const CHAT_EMOJI = ['😀','😂','😍','😘','👍','🙏','🎉','🍷','🍕','🏠','🛒','❤️'];
const chatTime = (ms) => new Date(ms).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
const chatDay = (ms) => { const d = new Date(ms); const t = todayStr(); const k = ymd(d); return k === t ? 'Today' : k === shiftDay(t, -1) ? 'Yesterday' : d.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' }); };
function chatRow(m, del) {
  const mine = m.user_id === S.me.id;
  const who = esc(userName(m.user_id));
  const del_ = del && mine ? `<button class="ibtn cdel" data-a="chatDel" data-id="${m.id}" aria-label="Delete">${ICON.close}</button>` : '';
  if (m.kind === 'nudge') return `<div class="cmsg nudge"><div class="cb"><span class="cn">${who}</span> ${esc(m.body)}</div><span class="ct">${chatTime(m.created_at)}</span>${del_}</div>`;
  return `<div class="cmsg ${mine ? 'me' : ''}"><div class="cb"><span class="cn">${who}:</span> ${esc(m.body)}</div><span class="ct">${chatTime(m.created_at)}</span>${del_}</div>`;
}
const chatLastId = () => (S.chat && S.chat.length ? S.chat[S.chat.length - 1].id : 0);
function chatFeedHtml() {
  const m = S.chat;
  if (!m) return '<p class="drafts">Loading…</p>';
  if (!m.length) return '<p class="drafts">No messages yet. Say hi 👋</p>';
  const rows = []; let last = '';
  for (const x of m) { const d = chatDay(x.created_at); if (d !== last) { rows.push(`<div class="section-h">${esc(d)}</div>`); last = d; } rows.push(chatRow(x, true)); }
  return rows.join('');
}
// Mark everything up to the newest message as read (the unread bubble then goes away).
async function markChatRead() {
  const id = chatLastId();
  if (!id) return;
  S.chatUnread = 0;
  await api('/chat/read', { method: 'POST', body: { id } }).catch(() => {});
  renderFabs();
}
async function refreshChat() {
  const d = await api('/chat').catch(() => null);
  if (!d) return;
  S.chat = d.messages; S.chatUnread = d.unread; S.chatLastRead = d.last_read;
  if (S.chatOpen && $('#chatFeed')) {
    const sh = document.querySelector('#sheetRoot .sheet');
    const atBottom = !sh || sh.scrollHeight - sh.scrollTop - sh.clientHeight < 80;
    $('#chatFeed').innerHTML = chatFeedHtml();
    if (atBottom && sh) sh.scrollTop = sh.scrollHeight;
    await markChatRead();
  } else renderFabs();
}
// Floating buttons on Home: chat (with unread bubble) and water (halo = today's progress)
let fabKey = '';
function renderFabs() {
  const el = $('#fabs');
  if (!el) return;
  const on = !!S.me && S.tab === 'home';
  el.hidden = !on;
  if (!on) { fabKey = ''; return; }
  const goal = S.water?.goals?.[S.me.id] || 96;
  const tot = myWaterTotal();
  const pct = Math.min(100, Math.round((tot / goal) * 100));
  const unread = S.chatUnread || 0;
  const latest = unread ? [...(S.chat || [])].reverse().find((m) => m.user_id !== S.me.id && m.id > (S.chatLastRead || 0)) : null;
  const bubble = latest ? `<button class="fabbub" data-a="openChat" aria-label="Open chat"><b>${esc(userName(latest.user_id))}</b> ${latest.kind === 'nudge' ? esc(latest.body) : esc(latest.body)}${unread > 1 ? ` <span class="more">+${unread - 1}</span>` : ''}</button>` : '';
  const html = `<div class="fabrow">${bubble}<button class="fab fchat ${unread ? 'unread' : ''}" data-a="openChat" aria-label="Chat${unread ? `, ${unread} unread` : ''}"><span class="fi">💬</span>${unread ? `<i class="fbadge">${unread}</i>` : ''}</button></div>
    <div class="fabrow"><button class="fab fwater ${tot >= goal ? 'done' : ''}" style="--p:${pct}" data-a="openWater" aria-label="Water, ${tot} of ${goal} ounces"><span class="fi">💧</span></button></div>`;
  if (html !== fabKey) { el.innerHTML = html; fabKey = html; }
}
const myWaterTotal = () => Object.values(S.water?.totals?.[S.me.id] || {}).reduce((a, b) => a + b, 0);
async function refreshHome() {
  if (S.tab !== 'home') return;
  const today = todayStr();
  const [w, counts, ev, chat] = await Promise.all([
    api(`/water?day=${today}`).catch(() => null),
    Promise.all(S.lists.todo.map((l) => api(`/todos/${l.id}`).then((d) => d.items).catch(() => []))),
    api(`/events?from=${today}&to=${shiftDay(today, 14)}`).catch(() => null),
    api('/chat').catch(() => null),
  ]);
  if (S.tab !== 'home') return;
  if (chat && !S.chatOpen) { S.chat = chat.messages; S.chatUnread = chat.unread; S.chatLastRead = chat.last_read; }
  if (w) S.water = w;
  if (ev) S.homeEvents = ev.events;
  const open = counts.flat().filter((t) => !t.done);
  S.todoOpen = { open: open.length, overdue: open.filter((t) => t.due && t.due < todayStr()).length };
  renderHome();
}
async function wAdjSave(total) {
  await api('/water/total', { method: 'PUT', body: { day: todayStr(), total, period: periodNow() } });
  S.water = await api(`/water?day=${todayStr()}`);
  const el = $('#wScreen'); if (el) el.innerHTML = waterScreenHtml();
  renderHome();
}
function waterRow(u) {
  const w = S.water;
  const goal = w.goals[u.id] || 96;
  const per = goal / 3;
  const t = w.totals[u.id] || {};
  const total = WATER_PERIODS.reduce((a, [p]) => a + (t[p] || 0), 0);
  const streak = w.streaks[u.id] || 0;
  // one running total fills the three segments in order; extra after a full segment rolls into the next
  const pace = paceFraction();
  const segs = WATER_PERIODS.map(([p, label], i) => {
    const oz = Math.max(0, Math.min(per, total - i * per));
    const pct = Math.min(100, Math.round((oz / per) * 100));
    const inSeg = pace > i / 3 && pace <= (i + 1) / 3 ? Math.round(((pace * 3 - i) * 100)) : null;
    return `<div class="wbar" title="${label}"><i style="width:${pct}%"></i>${inSeg !== null ? `<b class="wtick" style="left:${inSeg}%"></b>` : ''}</div>`;
  }).join('');
  return `<div class="wline ${u.id === S.me.id ? 'me' : ''}"><b class="wn">${esc(u.name)}</b><div class="wsegs">${segs}</div>
    <span class="wtot ${total >= goal ? 'hit' : ''}">${total}/${goal}${total >= goal ? ' ✓' : ''}</span>${streak ? `<span class="wstreak" title="${streak} day streak">🔥${streak}</span>` : ''}</div>`;
}
function ringSvg(total, goal) {
  const r = 54, c = 2 * Math.PI * r, p = Math.min(1, total / goal);
  return `<svg viewBox="0 0 140 140" class="wring" aria-hidden="true"><circle cx="70" cy="70" r="${r}" class="wr-bg"/><circle cx="70" cy="70" r="${r}" class="wr-fg ${total >= goal ? 'done' : ''}" stroke-dasharray="${(c * p).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 70 70)"/></svg>`;
}
function waterScreenHtml() {
  const goal = S.water.goals[S.me.id] || 96;
  const tot = myWaterTotal();
  const people = [...S.users].sort((a, b) => (b.id === S.me.id) - (a.id === S.me.id));
  return `<div class="wring-wrap">${ringSvg(tot, goal)}<div class="wring-c"><b>${tot}</b><span>of ${goal} oz${tot >= goal ? ' ✓' : ''}</span></div></div>
    <div class="wadj"><button class="btn" data-a="wAdjStep" data-d="-8" aria-label="Minus 8 ounces">− 8</button><button class="btn primary" data-a="wAdjStep" data-d="8" aria-label="Plus 8 ounces">+ 8 oz</button></div>
    <label class="f">Or type the exact total</label>
    <div class="addbar"><input id="wAdjIn" type="number" inputmode="numeric" min="0" max="500" value="${tot}"><button class="tbtn" data-a="wAdjSet">Set</button></div>
    <div class="section-h">Today</div>${people.map(waterRow).join('')}
    <div class="wnudges">${people.filter((u) => u.id !== S.me.id).map((o) => `<button class="btn" data-a="nudge" data-id="${o.id}">👋 Nudge ${esc(o.name)}</button>`).join('')}</div>
    <button class="tbtn" data-a="waterGoal">Change my daily goal</button>`;
}
function homeCalCard() {
  const ev = S.homeEvents;
  const today = todayStr();
  const tomorrow = shiftDay(today, 1);
  const dayLabel = (d) => d <= today ? 'Today' : d === tomorrow ? 'Tomorrow' : parseYmd(d).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  const body = !ev ? '<div class="sub">Loading…</div>'
    : !ev.length ? '<div class="sub">Nothing in the next 2 weeks</div>'
    : ev.slice(0, 5).map((e) => `<div class="hev"><span class="hd">${esc(dayLabel(e.date))}</span><span class="ht">${esc(e.title)}</span><span class="hm">${e.start_time ? esc(fmtTime(e.start_time)) : ''}</span></div>`).join('') + (ev.length > 5 ? `<div class="sub">+${ev.length - 5} more</div>` : '');
  return `<button class="wcard homecard" data-a="openCal"><div class="hcard-h"><b>📅 Coming up</b><span class="chev">›</span></div>${body}</button>`;
}
function renderHome() {
  const wEl = $('#homeWater');
  if (!wEl) return;
  $('#homeCal').innerHTML = homeCalCard();
  const t = S.todoOpen;
  $('#homeTodo').innerHTML = `<button class="wcard homecard" data-a="openTodo"><div class="hcard-h"><div><b>✅ To-Do</b> <span class="sub">${t ? (t.open ? `${t.open} open${t.overdue ? ` · ${t.overdue} overdue` : ''}` : 'All clear ✨') : 'Loading…'}</span></div><span class="chev">›</span></div></button>`;
  if (!S.water) wEl.innerHTML = '<div class="wcard"><div class="sub">Loading water…</div></div>';
  else {
    const people = [...S.users].sort((a, b) => (b.id === S.me.id) - (a.id === S.me.id));
    const bit = (u) => { const g = S.water.goals[u.id] || 96; const tt = Object.values(S.water.totals[u.id] || {}).reduce((a, b) => a + b, 0); return `<span class="wsb ${tt >= g ? 'hit' : ''}"><b>${esc(u.name)}</b> ${tt}/${g}${tt >= g ? ' ✓' : ''}</span>`; };
    wEl.innerHTML = `<button class="wcard homecard wslim" data-a="openWater" aria-label="Open water"><span class="wsi">💧</span>${people.map(bit).join('<span class="dot">·</span>')}<span class="chev">›</span></button>`;
  }
  renderFabs();
}

// ---------- calendar ----------
const pad2 = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const parseYmd = (s) => new Date(s + 'T00:00:00');
const shiftDay = (s, n) => { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); };
const fmtTime = (t) => { const [h, m] = t.split(':').map(Number); return new Date(2000, 0, 1, h, m).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }); };
const fmtLong = (s) => parseYmd(s).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
function calGrid() {
  const first = new Date(S.calY, S.calM, 1);
  const start = new Date(S.calY, S.calM, 1 - first.getDay());
  return Array.from({ length: 42 }, (_, i) => ymd(new Date(start.getFullYear(), start.getMonth(), start.getDate() + i)));
}
function showCalendar() {
  if (S.calSel == null) { S.calSel = todayStr(); }
  if (S.calY == null) { const d = parseYmd(S.calSel); S.calY = d.getFullYear(); S.calM = d.getMonth(); }
  view.innerHTML = `<div class="calhead"><button class="ibtn" data-a="calPrev" aria-label="Previous month">‹</button>
      <div class="calttl" id="calTtl"></div>
      <button class="ibtn" data-a="calNext" aria-label="Next month">›</button>
      <button class="tbtn caltoday" data-a="calToday" aria-label="Go to today">Today</button>
      <button class="ibtn ok" data-a="calAdd" aria-label="Add event">${ICON.plus}</button></div>
    <div id="calGrid"></div><div id="calDay"></div>`;
  renderCalendar();
  refreshCalendar();
}
async function refreshCalendar() {
  if (S.tab !== 'calendar') return;
  const g = calGrid();
  const d = await api(`/events?from=${g[0]}&to=${shiftDay(g[41], 31)}`).catch(() => null);
  if (!d || S.tab !== 'calendar') return;
  S.events = d.events;
  renderCalendar();
}
function eventsOn(day) { return S.events.filter((e) => e.date <= day && (e.end_date || e.date) >= day); }
function evSub(e) {
  const t = e.start_time ? fmtTime(e.start_time) + (e.end_time ? '–' + fmtTime(e.end_time) : '') : 'All day';
  const span = e.end_date && e.end_date !== e.date ? ` · to ${parseYmd(e.end_date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}` : '';
  return t + span;
}
function renderCalendar() {
  const grid = $('#calGrid');
  if (!grid) return;
  $('#calTtl').textContent = new Date(S.calY, S.calM, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  const today = todayStr();
  const all = calGrid();
  const days = all.slice(0, parseYmd(all[35]).getMonth() === S.calM ? 42 : 35); // skip a 6th week that is all next month
  grid.innerHTML = `<div class="calgrid calwk">${['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d) => `<span>${d}</span>`).join('')}</div>
    <div class="calgrid">${days.map((d) => {
      const n = eventsOn(d).length;
      const inMonth = parseYmd(d).getMonth() === S.calM;
      return `<button class="calday ${inMonth ? '' : 'out'} ${d === today ? 'today' : ''} ${d === S.calSel ? 'sel' : ''}" data-a="calDay" data-d="${d}" aria-label="${esc(fmtLong(d))}${n ? `, ${n} event${n > 1 ? 's' : ''}` : ''}"><b>${parseYmd(d).getDate()}</b><i class="${n ? 'on' : ''}"></i></button>`;
    }).join('')}</div>`;
  const row = (e, showDate) => `<div class="row"><div class="grow" data-a="editEvent" data-id="${e.id}"><div class="t">${esc(e.title)}</div>
      <div class="sub">${showDate ? `<span class="badge">${esc(parseYmd(e.date).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }))}</span>` : ''}${esc(evSub(e))}${e.added_by ? ` · ${esc(userName(e.added_by))}` : ''}</div></div></div>`;
  const dayEv = eventsOn(S.calSel);
  const upcoming = S.events.filter((e) => e.date > S.calSel).slice(0, 5);
  $('#calDay').innerHTML = `<div class="section-h">${esc(fmtLong(S.calSel))}${S.calSel === today ? ' · today' : ''}</div>` +
    (dayEv.length ? dayEv.map((e) => row(e, false)).join('') : '<div class="empty small">Nothing planned</div>') +
    (upcoming.length ? `<div class="section-h">Coming up</div>${upcoming.map((e) => row(e, true)).join('')}` : '');
}
function eventSheet(ev, { overlay = false } = {}) {
  const e = ev;
  const allDay = !e.start_time;
  const html = `<div class="sheetbar"><button class="ibtn" data-a="${overlay ? 'closeOverlay' : 'closeSheet'}" aria-label="Close">${ICON.close}</button><span class="grow"></span>
      ${e.id ? `<button class="ibtn danger" data-a="evDelete" data-id="${e.id}" aria-label="Delete event">${ICON.trash}</button>` : ''}
      <button class="ibtn ok" data-a="evSave" data-id="${e.id || ''}" aria-label="Save event">${ICON.check}</button></div>
    <h2>${e.id ? 'Edit event' : 'New event'}</h2>
    <label class="f">What</label><input id="ev_title" type="text" value="${esc(e.title || '')}" maxlength="160" autocomplete="off" placeholder="e.g. Dinner with friends">
    <div class="grid2"><div><label class="f">Date</label><input id="ev_date" type="date" value="${esc(e.date)}"></div>
      <div><label class="f">Ends (optional)</label><input id="ev_end" type="date" value="${esc(e.end_date || '')}"></div></div>
    <label class="chk"><input id="ev_all" type="checkbox" data-a="evAll" ${allDay ? 'checked' : ''}> All day</label>
    <div id="ev_times" class="grid2" ${allDay ? 'hidden' : ''}><div><label class="f">Starts</label><input id="ev_st" type="time" value="${esc(e.start_time || '18:00')}"></div>
      <div><label class="f">Ends</label><input id="ev_et" type="time" value="${esc(e.end_time || '')}"></div></div>
    <label class="f">Notes</label><textarea id="ev_notes" maxlength="1000">${esc(e.notes || '')}</textarea>`;
  return overlay ? openOverlay(html) : openSheet(html);
}

// ---------- wine ----------
const ICON = {
  clock: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>',
  putBack: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6L4.5 10.5 9 15M4.5 10.5H15a4.5 4.5 0 010 9h-3"/></svg>',
  star: '<svg viewBox="0 0 24 24" width="26" height="26" fill="currentColor" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M12 3.2l2.6 5.5 6 .8-4.4 4.2 1.1 6-5.3-2.9-5.3 2.9 1.1-6L3.4 9.5l6-.8z"/></svg>',
  starOff: '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M12 3.2l2.6 5.5 6 .8-4.4 4.2 1.1 6-5.3-2.9-5.3 2.9 1.1-6L3.4 9.5l6-.8z"/></svg>',
  search: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>',
  plus: '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  check: '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7"/></svg>',
  trash: '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a1 1 0 001 1h8a1 1 0 001-1l1-12M9 7V4h6v3"/></svg>',
  calendar: '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/><circle cx="12" cy="15" r="1.3" fill="currentColor"/></svg>',
  close: '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  camera: '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h3l1.5-2h7L17 8h3a1 1 0 011 1v9a1 1 0 01-1 1H4a1 1 0 01-1-1V9a1 1 0 011-1z"/><circle cx="12" cy="13" r="3.6"/></svg>',
  image: '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="4.5" width="17" height="15" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M4 17l5-4.5 4 3.5 3-2.5 4 3.5"/></svg>',
};
const RLABEL = { great: 'Great', good: 'Good', okay: 'Okay', no: 'No' };
const SCORE = { great: 3, good: 2, okay: 1, no: -3 };
const CAT_ICON = { wine: '🍷', spirit: '🥃', beer: '🍺', other: '🍾' };

function showWine() {
  view.innerHTML = `<div class="searchrow"><input id="wineQ" type="text" placeholder="Search or scan a bottle…" value="${esc(S.wineQ)}" autocomplete="off">
      <button class="ibtn cam" data-a="scanCam" aria-label="Scan a label with the camera">${ICON.camera}</button>
      <button class="ibtn" data-a="scanPick" aria-label="Choose a photo from your gallery">${ICON.image}</button></div>
    <input id="scanCam" type="file" accept="image/*" capture="environment" hidden>
    <input id="scanInput" type="file" accept="image/*" hidden>
    <div class="seg" style="margin-top:6px">${[['tried', 'Rated'], ['wishlist', 'To Try']].map(([k, l]) => `<button data-a="wineSeg" data-k="${k}" class="${S.wineSeg === k ? 'on' : ''}">${l}</button>`).join('')}</div>
    <div class="chips">${[['all', 'All'], ['keep', '👍 Keepers'], ['avoid', '🚫 Avoid']].map(([k, l]) => `<button class="chip ${S.wineFilter === k ? 'on' : ''}" data-a="wineFilter" data-k="${k}">${l}</button>`).join('')}
      <button class="chip ghost" data-a="addWineManual">＋ Manual</button></div>
    <div id="wines"></div>`;
  $('#scanInput').addEventListener('change', onScanFile);
  $('#scanCam').addEventListener('change', onScanFile);
  $('#wineQ').addEventListener('input', (e) => { S.wineQ = e.target.value; renderWines(); });
  renderWines(); // show cached list instantly, then refresh
  refreshWine();
}
async function refreshWine() {
  const d = await api('/wines').catch(() => null);
  if (!d || S.tab !== 'wine') return;
  S.wines = d.wines;
  renderWines();
}
function ratingPills(w) {
  if (!w.ratings.length) return '<span class="pill none">Not rated yet</span>';
  return w.ratings.map((r) => `<span class="pill ${r.rating}">${esc(userName(r.user_id))}: ${RLABEL[r.rating]}</span>`).join('');
}
function wineScore(w) { return w.ratings.reduce((a, r) => a + SCORE[r.rating], 0); }
function renderWines() {
  const el = $('#wines');
  if (!el) return;
  const q = S.wineQ.trim().toLowerCase();
  let list = q ? S.wines.slice() : S.wines.filter((w) => w.status === S.wineSeg); // typing searches everything
  if (q) list = list.filter((w) => [w.name, w.producer, w.varietal, w.region, w.country, w.style].join(' ').toLowerCase().includes(q));
  if (S.wineFilter === 'keep') list = list.filter((w) => w.ratings.some((r) => r.rating === 'great' || r.rating === 'good') && !w.ratings.some((r) => r.rating === 'no')).sort((a, b) => wineScore(b) - wineScore(a));
  if (S.wineFilter === 'avoid') list = list.filter((w) => w.ratings.some((r) => r.rating === 'no'));
  el.innerHTML = list.length ? list.map((w) => `<div class="wine" data-a="openWine" data-id="${w.id}">
      <div class="ph" style="${w.photo_key ? `background-image:url('/api/photo/${esc(w.photo_key)}')` : ''}">${w.photo_key ? '' : CAT_ICON[w.category] || '🍷'}</div>
      <div class="info"><div class="t">${esc(w.name)}</div>
      <div class="sub">${esc([w.producer, w.vintage, w.varietal].filter(Boolean).join(' · '))}${q && w.status === 'wishlist' ? ' · <b>To Try</b>' : ''}</div>
      <div class="pills">${ratingPills(w)}</div></div></div>`).join('')
    : `<div class="empty">${q || S.wineFilter !== 'all' ? 'No matches.' : 'Nothing here yet. Scan a label to start.'}</div>`;
}

// ---- photo -> crop -> resize -> scan ----
function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve({ img, url });
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not read that photo')); };
    img.src = url;
  });
}
// resolves {sx,sy,sw,sh} in natural-image pixels, or null for "use full photo"; rejects with 'cancel'
function cropPhoto(img, url) {
  return new Promise((resolve, reject) => {
    const root = document.createElement('div');
    root.className = 'cropper';
    root.innerHTML = `<div class="cstage"><img src="${url}" alt=""><div class="cbox"><i data-h="nw"></i><i data-h="ne"></i><i data-h="sw"></i><i data-h="se"></i></div></div>
      <div class="cbar"><button class="ibtn" data-c="cancel" aria-label="Cancel">${ICON.close}</button><button class="ctxt" data-c="full">Use full photo</button><button class="ibtn ok" data-c="ok" aria-label="Scan this crop">${ICON.check}</button></div>`;
    document.body.appendChild(root);
    const im = root.querySelector('img');
    const box = root.querySelector('.cbox');
    const MIN = 60;
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    let W = 0, H = 0, b = { x: 0, y: 0, w: 0, h: 0 }, st = null;
    const draw = () => { box.style.cssText = `left:${b.x}px;top:${b.y}px;width:${b.w}px;height:${b.h}px`; };
    const done = (fn) => { root.remove(); fn(); };
    im.decode().catch(() => {}).then(() => {
      W = im.clientWidth; H = im.clientHeight;
      b = { x: W * 0.08, y: H * 0.08, w: W * 0.84, h: H * 0.84 };
      draw();
    });
    root.addEventListener('pointerdown', (e) => {
      if (!e.target.closest('.cbox')) return;
      st = { mode: e.target.dataset.h || 'move', sx: e.clientX, sy: e.clientY, b: { ...b } };
      root.setPointerCapture(e.pointerId);
      e.preventDefault();
    });
    root.addEventListener('pointermove', (e) => {
      if (!st) return;
      const dx = e.clientX - st.sx, dy = e.clientY - st.sy;
      let { x, y, w, h } = st.b;
      if (st.mode === 'move') { x = clamp(x + dx, 0, W - w); y = clamp(y + dy, 0, H - h); }
      else {
        let x2 = x + w, y2 = y + h;
        if (st.mode.includes('w')) x = clamp(x + dx, 0, x2 - MIN);
        if (st.mode.includes('e')) x2 = clamp(x2 + dx, x + MIN, W);
        if (st.mode.includes('n')) y = clamp(y + dy, 0, y2 - MIN);
        if (st.mode.includes('s')) y2 = clamp(y2 + dy, y + MIN, H);
        w = x2 - x; h = y2 - y;
      }
      b = { x, y, w, h };
      draw();
    });
    root.addEventListener('pointerup', () => { st = null; });
    root.addEventListener('pointercancel', () => { st = null; });
    root.addEventListener('click', (e) => {
      const c = e.target.closest('[data-c]')?.dataset.c;
      if (c === 'cancel') done(() => reject(new Error('cancel')));
      if (c === 'full') done(() => resolve(null));
      if (c === 'ok') {
        const k = img.naturalWidth / im.clientWidth;
        done(() => resolve({ sx: b.x * k, sy: b.y * k, sw: b.w * k, sh: b.h * k }));
      }
    });
  });
}
function renderBlob(img, crop, max = 1600) {
  const sx = crop ? crop.sx : 0, sy = crop ? crop.sy : 0;
  const sw = crop ? crop.sw : img.naturalWidth, sh = crop ? crop.sh : img.naturalHeight;
  const k = Math.min(1, max / Math.max(sw, sh));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(sw * k));
  c.height = Math.max(1, Math.round(sh * k));
  c.getContext('2d').drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height);
  return new Promise((resolve, reject) => c.toBlob((bl) => (bl ? resolve(bl) : reject(new Error('Could not process photo'))), 'image/jpeg', 0.82));
}
async function onScanFile(e) {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  let loaded;
  try {
    loaded = await loadImage(file);
    const crop = await cropPhoto(loaded.img, loaded.url);
    busy('Reading label…');
    const blob = await renderBlob(loaded.img, crop);
    const d = await api('/wines/scan', { method: 'POST', raw: blob, type: 'image/jpeg' });
    busy('');
    const draft = { ...d.draft, photo_key: d.photo_key, status: 'tried', ratings: [] };
    S.scanDraft = draft;
    const read = !!(d.draft.name && !d.warning);
    if (read && d.matches.length) matchSheet(draft, d.matches);
    else wineSheet(draft, { isNew: true, warning: d.warning, fresh: read });
  } catch (err) {
    busy('');
    if (err.message !== 'cancel') toast(err.message);
  } finally {
    if (loaded) URL.revokeObjectURL(loaded.url);
  }
}

const wf = (id, label, val, attrs = '') => `<div><label class="f">${label}</label><input id="${id}" type="text" value="${esc(val ?? '')}" ${attrs}></div>`;
// default display name for a scanned bottle: Producer + Name + Year (no repeats)
function makeName(d) {
  const nm = (d.name || '').trim();
  const pr = (d.producer || '').trim();
  const parts = [];
  if (pr && !nm.toLowerCase().includes(pr.toLowerCase())) parts.push(pr);
  if (nm) parts.push(nm);
  if (d.vintage && !nm.includes(String(d.vintage))) parts.push(d.vintage);
  return parts.join(' ');
}
function verdict(w) {
  const rs = w.ratings.map((r) => r.rating);
  if (!rs.length) return { icon: '❓', text: w.status === 'wishlist' ? 'On your To Try list' : 'Not rated yet', cls: 'none' };
  if (rs.includes('no')) return { icon: '🚫', text: 'Avoid', cls: 'no' };
  if (rs.every((r) => r === 'great' || r === 'good')) return { icon: '👍', text: rs.length > 1 ? 'You both liked it' : `${userName(w.ratings[0].user_id)} liked it`, cls: 'great' };
  return { icon: '🤷', text: 'Mixed', cls: 'okay' };
}
// scan found bottle(s) we already have: lead with the answer
function matchSheet(draft, matches) {
  // most useful answer first: rated before unrated, worst news first
  matches = [...matches].sort((a, b) => (a.ratings.length ? 0 : 1) - (b.ratings.length ? 0 : 1) || wineScore(a) - wineScore(b));
  const summary = [draft.varietal, draft.region, draft.country].filter(Boolean).join(' · ');
  openSheet(`<div class="sheetbar"><button class="ibtn" data-a="closeSheet" aria-label="Close">${ICON.close}</button></div>
    ${matches.map((m) => { const v = verdict(m); return `<div class="verdict">
      <div class="vbig ${v.cls}">${v.icon} ${v.text}</div>
      <div class="vname">${esc(m.name)}${m.sameVintage ? '' : ' <i>(different year)</i>'}</div>
      <div class="pills">${ratingPills(m)}</div>
      ${m.notes ? `<p class="vnote">“${esc(m.notes)}”</p>` : ''}
      <div class="mrow"><button class="tbtn" data-a="openWine" data-id="${m.id}">${m.ratings.some((r) => r.user_id === S.me.id) ? 'Open it' : 'Rate it'}</button></div></div>`; }).join('')}
    ${draft.photo_key ? `<img class="photo small" src="/api/photo/${esc(draft.photo_key)}" alt="Label photo">` : ''}
    ${summary ? `<p class="drafts">${esc(summary)}</p>` : ''}
    <button class="tbtn" data-a="notSame">Not the same bottle? Add it as new</button>`);
}
const STATUS_TEXT = { wishlist: 'on your To Try list', tried: 'already in your rated list' };
const STATUS_TAB = { wishlist: 'To Try', tried: 'Rated' };
function wineSheet(w, { isNew = false, warning = null, fresh = false } = {}) {
  const mine = w.ratings?.find((r) => r.user_id === S.me.id)?.rating;
  const others = (w.ratings || []).filter((r) => r.user_id !== S.me.id);
  if (isNew && w.photo_key && w.name) w = { ...w, name: makeName(w) };
  const readOk = isNew && w.photo_key && w.name && !warning; // label was read: keep the form tucked away
  const rateBtn = (k) => `<button class="${k} ${mine === k ? 'on' : ''}" data-a="${isNew ? 'saveNewRated' : 'rate'}" data-r="${k}" ${isNew ? '' : `data-id="${w.id}"`}>${RLABEL[k]}</button>`;
  const bar = isNew
    ? `<div class="sheetbar"><button class="ibtn" data-a="closeSheet" aria-label="Cancel">${ICON.close}</button></div>`
    : `<div class="sheetbar"><button class="ibtn" data-a="closeSheet" aria-label="Close">${ICON.close}</button><span class="grow"></span>
        <button class="ibtn danger" data-a="delWine" data-id="${w.id}" aria-label="Delete">${ICON.trash}</button>
        <button class="ibtn ok" data-a="saveWine" data-id="${w.id}" aria-label="Save">${ICON.check}</button></div>`;
  const summary = [w.varietal, w.region, w.country].filter(Boolean).join(' · ');
  const sh = openSheet(`${bar}<h2>${esc(w.name || 'New bottle')}</h2>
    ${fresh ? '<div class="vbig none small">🆕 Haven\'t seen this one</div>' : ''}
    ${readOk && summary ? `<p class="drafts">${esc(summary)}</p>` : ''}
    ${w.photo_key ? `<img class="photo" src="/api/photo/${esc(w.photo_key)}" alt="Label photo">` : ''}
    ${warning ? `<div class="warnbox">${esc(warning)}</div>` : ''}
    <div class="section-h">${isNew ? 'How was it?' : 'Your rating'}</div>
    <div class="ratebar">${['great', 'good', 'okay', 'no'].map(rateBtn).join('')}</div>
    ${others.length ? `<div class="pills" style="margin-bottom:4px">${others.map((r) => `<span class="pill ${r.rating}">${esc(userName(r.user_id))}: ${RLABEL[r.rating]}</span>`).join('')}</div>` : ''}
    ${isNew ? `<div class="actions"><button class="btn" data-a="saveNewStatus" data-s="wishlist">＋ Add to To Try</button></div>
      ${readOk ? '<p class="drafts">Read from the photo. Open Details to fix anything.</p>' : ''}` : ''}
    <details class="fold" id="w_details" ${readOk ? '' : 'open'}><summary>Details</summary>
      ${wf('w_name', 'Name', w.name, 'maxlength="120"')}
      <div class="grid2">${wf('w_producer', 'Producer', w.producer)}${wf('w_varietal', 'Grape / type', w.varietal)}</div>
      <div class="grid2">${wf('w_vintage', 'Year', w.vintage, 'inputmode="numeric"')}${wf('w_abv', 'ABV %', w.abv, 'inputmode="decimal"')}</div>
      <div class="grid2">${wf('w_region', 'Region', w.region)}${wf('w_country', 'Country', w.country)}</div>
      <div class="grid2"><div><label class="f">Kind</label><select id="w_category">${['wine', 'spirit', 'beer', 'other'].map((c) => `<option value="${c}" ${w.category === c ? 'selected' : ''}>${c[0].toUpperCase() + c.slice(1)}</option>`).join('')}</select></div>
        ${wf('w_style', 'Style', w.style)}</div>
    </details>
    <details class="fold"><summary>Misc</summary>
      <div class="grid2">${wf('w_price', 'Price paid', w.price, 'inputmode="decimal"')}${wf('w_store', 'Bought at', w.store)}</div>
      <label class="f">Notes</label><textarea id="w_notes" maxlength="1000">${esc(w.notes || '')}</textarea>
    </details>
    ${isNew ? '' : `<label class="f">Where is it?</label><select id="w_status">${[['tried', 'Rated / tried'], ['wishlist', 'To Try']].map(([k, l]) => `<option value="${k}" ${w.status === k ? 'selected' : ''}>${l}</option>`).join('')}</select>`}`);
  sh.dataset.photo = w.photo_key || '';
  return sh;
}
function readWineForm() {
  const g = (id) => $('#' + id)?.value ?? '';
  return {
    name: g('w_name'), producer: g('w_producer'), varietal: g('w_varietal'), vintage: g('w_vintage'), abv: g('w_abv'),
    region: g('w_region'), country: g('w_country'), price: g('w_price'), store: g('w_store'), category: g('w_category'),
    style: g('w_style'), notes: g('w_notes'), status: $('#w_status')?.value,
  };
}
async function createWine(extra) {
  const f = readWineForm();
  if (!f.name.trim()) { toast('Add a name first'); return; }
  const photo_key = document.querySelector('.sheet')?.dataset.photo || null;
  await run(async () => {
    await api('/wines', { method: 'POST', body: { ...f, photo_key, ...extra } });
    closeSheet();
    toast('Saved');
    S.wineSeg = extra.status || 'tried';
    showWine();
  });
}

// ---------- actions ----------
const A = {
  tab: (el) => showTab(el.dataset.tab),
  closeBackdrop: (el, e) => { if (e.target === el) closeSheet(); },
  addRecipe: () => recipeAddSheet(),
  starInEditor: (el) => run(async () => {
    const on = !el.classList.contains('on');
    await api(`/recipes/${el.dataset.id}`, { method: 'PATCH', body: { starred: on } });
    el.classList.toggle('on', on); el.innerHTML = on ? ICON.star : ICON.starOff;
    const r = S.recipes.find((x) => x.id === Number(el.dataset.id)); if (r) r.starred = on ? 1 : 0;
    toast(on ? '★ Starred: try soon' : 'Star removed');
  }),
  recKind: (el) => { S.recKind = el.dataset.k; store.set('recKind', S.recKind); showRecipes(); },
  recStarFilter: () => { S.recStar = !S.recStar; renderRecipes(); },
  starRecipe: (el) => run(async () => {
    const r = S.recipes.find((x) => x.id === Number(el.dataset.id));
    if (!r) return;
    r.starred = r.starred ? 0 : 1; // instant: it jumps to the top right away
    renderRecipes();
    try { await api(`/recipes/${r.id}`, { method: 'PATCH', body: { starred: !!r.starred } }); }
    catch (e) { r.starred = r.starred ? 0 : 1; renderRecipes(); throw e; }
  }),
  recTag: (el) => { const t = el.dataset.t; S.recTags = S.recTags.includes(t) ? S.recTags.filter((x) => x !== t) : [...S.recTags, t]; renderRecipes(); },
  recipePick: () => $('#r_files').click(),
  recipeDropPhoto: (el) => run(async () => {
    const sh = document.querySelector('#sheetRoot .sheet');
    const k = el.dataset.k;
    setSheetPhotos(sh, sheetPhotos(sh).filter((x) => x !== k));
    renderThumbs(sh); drawCover(sh);
    if (sheetOrphans(sh).includes(k)) { // added in this sheet and never saved: delete it now
      setSheetOrphans(sh, sheetOrphans(sh).filter((x) => x !== k));
      await api(`/photo/${encodeURIComponent(k)}`, { method: 'DELETE' });
    } // a saved recipe's photo is removed from storage when you tap Save
  }),
  recipeManual: () => {
    const sh = document.querySelector('#sheetRoot .sheet');
    const url = $('#r_url').value.trim();
    const photos = sheetPhotos(sh);
    const orphans = sheetOrphans(sh);
    setSheetOrphans(sh, []); // hand the photos over to the editor
    const notes = $('#r_text').value.trim();
    recipeEditor({ title: '', source_url: url, photos, ingredients: [], steps: [], notes: notes.slice(0, 4000) }, { isNew: true, orphans });
  },
  recipeRead: () => run(async () => {
    const sh = document.querySelector('#sheetRoot .sheet');
    const url = $('#r_url').value.trim();
    const photos = sheetPhotos(sh);
    const text = $('#r_text').value.trim();
    if (!url && !photos.length && !text) { toast('Paste a link, add a screenshot, or paste the caption'); return; }
    busy('Reading recipe…');
    let d;
    try { d = await api('/recipes/read', { method: 'POST', body: { url, photos, text } }); } finally { busy(''); }
    const orphans = sheetOrphans(sh);
    if (d.link_photo) orphans.push(d.link_photo);
    setSheetOrphans(sh, []); // hand the photos over to the editor
    recipeEditor({
      title: d.draft.title || '', source_url: d.source?.url || url, source_name: d.source?.name || '', description: d.draft.description || '',
      ingredients: d.draft.ingredients || [], steps: d.draft.steps || [],
      photos: [...(d.link_photo ? [d.link_photo] : []), ...photos],
    }, { isNew: true, warning: d.warning, orphans });
    if (d.warning) return; // the editor shows what went wrong; nothing is saved
    const missing = [['name', d.draft.title], ['ingredients', d.draft.ingredients?.length], ['steps', d.draft.steps?.length]].filter((x) => !x[1]).map((x) => x[0]);
    if (missing.length) { toast(`Not saved yet: no ${missing.join(' or ')} found. Fix it, then tap ✓.`); return; }
    busy('Saving…');
    try { await A.recipeSave(document.querySelector('#sheetRoot [data-a="recipeSave"]')); } finally { busy(''); } // if saving fails, the editor stays open
  }),
  openRecipe: (el) => run(async () => {
    const { recipe } = await api(`/recipes/${el.dataset.id}`);
    recipeEditor(recipe);
  }),
  recipeSave: (el) => run(async () => {
    const sh = document.querySelector('#sheetRoot .sheet');
    const lines = (id) => $(id).value.split('\n').map((x) => x.trim()).filter(Boolean);
    const title = $('#r_title').value.trim();
    if (!title) { toast('Give the recipe a name first'); return; }
    const body = { title, source_url: $('#r_src').value.trim() || null, source_name: sh.dataset.source || null, ingredients: lines('#r_ing'), steps: lines('#r_steps'), notes: $('#r_notes').value, photos: sheetPhotos(sh), tags: $('#r_tags').value, kind: $('#r_kind').value };
    if (el.dataset.id) await api(`/recipes/${el.dataset.id}`, { method: 'PATCH', body });
    else await api('/recipes', { method: 'POST', body: { ...body, suggestions: getSuggest(sh) } });
    setSheetOrphans(sh, []); // now attached to the recipe
    const moved = body.kind !== S.recKind; // saved into the other section: go there so it doesn't seem to vanish
    if (moved) { S.recKind = body.kind; store.set('recKind', S.recKind); }
    closeSheet(); toast(moved ? `Saved in ${REC_KINDS.find((x) => x[0] === body.kind)[1]}` : 'Saved');
    if (moved && S.tab === 'recipes') showRecipes(); else await refreshRecipes();
  }),
  recipeDelete: (el) => run(async () => {
    if (!confirm('Delete this recipe and its screenshots?')) return;
    await api(`/recipes/${el.dataset.id}`, { method: 'DELETE' });
    closeSheet(); toast('Deleted'); await refreshRecipes();
  }),
  recipePaste: () => {
    openOverlay(`<div class="sheetbar"><button class="ibtn" data-a="closeOverlay" aria-label="Close">${ICON.close}</button></div>
      <h2>Paste a caption</h2>
      <p class="drafts">Copy everything (hashtags and emojis are fine) and paste it here. Claude will clean it up into ingredients and steps.</p>
      <textarea id="paste_text" rows="9" maxlength="8000" placeholder="Paste here"></textarea>
      <div id="paste_msg" class="drafts"></div>
      <div class="actions"><button class="btn primary" data-a="recipePasteGo">Clean it up</button></div>`);
    $('#paste_text').focus();
  },
  recipePasteGo: () => run(async () => {
    const text = $('#paste_text').value.trim();
    if (!text) { toast('Paste some text first'); return; }
    busy('Cleaning it up…');
    let r;
    try { r = await api('/recipes/read', { method: 'POST', body: { text } }); } finally { busy(''); }
    const ing = r.draft.ingredients || [], steps = r.draft.steps || [];
    if (!ing.length && !steps.length) { $('#paste_msg').textContent = r.warning || "Couldn't find a recipe in that text."; return; }
    if (($('#r_ing').value.trim() || $('#r_steps').value.trim()) && !confirm('Replace the current ingredients and steps with this?')) return;
    $('#r_ing').value = ing.join('\n');
    if (steps.length) $('#r_steps').value = steps.join('\n');
    if (!$('#r_title').value.trim() && r.draft.title) $('#r_title').value = r.draft.title;
    refreshNoWarn(document.querySelector('#sheetRoot .sheet'));
    closeOverlay();
    toast(`Cleaned up: ${ing.length} ingredients${steps.length ? `, ${steps.length} steps` : ''}. Review, then tap ✓.`);
  }),
  recipeFind: () => run(async () => {
    const sh = document.querySelector('#sheetRoot .sheet');
    const saved = getSuggest(sh);
    if (saved && ((saved.candidates || []).length || (saved.skipped || []).length)) { finderOverlay({ ...saved, saved: !!sh.dataset.recipeId }); return; } // show what we already found, no new search
    await runFind([]);
  }),
  clearFound: () => run(async () => {
    if (!confirm('Clear the saved similar-recipe results?')) return;
    const sh = document.querySelector('#sheetRoot .sheet');
    sh.dataset.suggest = 'null';
    if (sh.dataset.recipeId) await api(`/recipes/${sh.dataset.recipeId}`, { method: 'PATCH', body: { suggestions: null } });
    refreshFindBtn(sh); closeOverlay(); toast('Cleared');
  }),
  useFound: (el) => run(async () => {
    const c = S.found[Number(el.dataset.i)];
    if (!c) return;
    const sh = document.querySelector('#sheetRoot .sheet');
    busy('Importing…');
    let r;
    try { r = await api('/recipes/read', { method: 'POST', body: { url: c.url, photos: [] } }); } finally { busy(''); }
    if (($('#r_ing').value.trim() || $('#r_steps').value.trim()) && !confirm('Replace the ingredients and steps with this similar recipe?')) {
      if (r.link_photo) api(`/photo/${encodeURIComponent(r.link_photo)}`, { method: 'DELETE' }).catch(() => {});
      return;
    }
    const orig = $('#r_src').value.trim();
    $('#r_ing').value = (r.draft.ingredients || []).join('\n');
    $('#r_steps').value = (r.draft.steps || []).join('\n');
    $('#r_src').value = c.url;
    const open = $('#r_open'); open.href = c.url; open.hidden = false;
    sh.dataset.source = r.source?.name || c.site || '';
    const note = `Similar recipe from ${r.source?.name || c.site} (not the exact one from the original post${orig && orig !== c.url ? ': ' + orig : ''}).`;
    $('#r_notes').value = ($('#r_notes').value.trim() ? $('#r_notes').value.trim() + '\n\n' : '') + note;
    if (r.link_photo) {
      const ph = sheetPhotos(sh);
      setSheetPhotos(sh, [...ph, r.link_photo]);
      setSheetOrphans(sh, [...sheetOrphans(sh), r.link_photo]);
      drawCover(sh); renderThumbs(sh);
    }
    refreshNoWarn(sh);
    closeOverlay();
    toast('Filled in. Review it, then tap ✓ to save.');
  }),
  recipeShop: () => {
    const lines = recipeLines();
    if (!lines.length) { toast('Add some ingredients first'); return; }
    if (S.lists.shop.length > 1) { listChooser(); return; }
    run(() => ingredientPicker($('#r_title').value.trim() || 'recipe', lines, S.lists.shop[0]?.id)); // only one list: nothing to ask
  },
  pickIngredientList: (el) => run(() => ingredientPicker($('#r_title').value.trim() || 'recipe', recipeLines(), Number(el.dataset.id))),
  swapIngredient: (el) => run(async () => {
    const pick = el.closest('.pickrow');
    const box = pick.querySelector('.nowarn');
    const row = pick.querySelector('.scanrow');
    const title = document.querySelector('#overlay .sheet').dataset.title;
    box.innerHTML = 'Looking for swaps…';
    try {
      const { swaps } = await api('/swap', { method: 'POST', body: { item: row.dataset.line, avoid: pick.dataset.avoid.split('|').filter(Boolean), recipe_title: title } });
      box.innerHTML = swaps.length ? 'Swap for: ' + swaps.map((x) => `<button class="tbtn swap" data-a="useSwap" data-name="${esc(x.name)}" title="${esc(x.note || '')}">${esc(x.name)}</button>`).join('') + (swaps.some((x) => x.note) ? `<div class="drafts">${swaps.map((x) => esc(x.name + ': ' + (x.note || ''))).join(' · ')}</div>` : '') : 'No suggestions came back.';
    } catch (e) { box.innerHTML = `⚠ ${esc(e.message)}`; }
  }),
  useSwap: (el) => {
    const pick = el.closest('.pickrow');
    const row = pick.querySelector('.scanrow');
    const was = pick.dataset.avoid.split('|').filter(Boolean).join(', ');
    row.querySelector('.sn').value = el.dataset.name;
    row.querySelector('input[type=checkbox]').checked = true;
    row.dataset.line = `${row.dataset.line} (swapped to ${el.dataset.name})`.slice(0, 480);
    pick.querySelector('.nowarn').innerHTML = `Swapped${was ? ' from ' + esc(was) : ''}. Ticked and ready to add.`;
  },
  addIngredients: () => run(async () => {
    const ov = document.getElementById('overlay');
    const { title, list } = ov.querySelector('.sheet').dataset;
    const items = [...ov.querySelectorAll('.scanrow')].filter((r) => r.querySelector('input[type=checkbox]').checked)
      .map((r) => ({ name: r.querySelector('.sn').value, qty: r.querySelector('.sq').value, notes: r.dataset.line.slice(0, 500) })).filter((i) => i.name.trim());
    if (!items.length) { toast('Tick at least one item'); return; }
    await api('/shop/bulk', { method: 'POST', body: { list_id: Number(list), items, recipe_title: title } });
    closeOverlay(); toast(`Added ${items.length} to ${S.lists.shop.find((l) => l.id === Number(list))?.name || 'your shopping list'}`);
  }),
  bigPhoto: (el) => { openOverlay(`<div class="sheetbar"><button class="ibtn" data-a="closeOverlay" aria-label="Close">${ICON.close}</button></div><img class="photo big" src="/api/photo/${esc(el.dataset.k)}" alt="">`); },
  closeOverlay,
  closeOverlayBackdrop: (el, e) => { if (e.target === el) closeOverlay(); },

  closeSheet,
  authLogin: () => showAuth('login'),
  authSetup: () => showAuth('setup'),
  pickUser, doLogin, doSetup,
  settings: () => { S.profOpen = null; return run(profileSheet); },
  addNo: (el, e) => { e.preventDefault(); return run(async () => {
    const input = $('#nl_new'); const item = input.value.trim(); if (!item) return;
    await api('/dislikes', { method: 'POST', body: { item } });
    await loadDislikes(); profileSheet();
  }); },
  checkSearch: () => run(async () => {
    const box = $('#ws_result');
    box.textContent = 'Testing… this takes a few seconds.';
    try { const d = await api('/diagnose/web-search', { method: 'POST', body: {} }); box.innerHTML = `${d.ok ? '✅' : '⚠️'} ${esc(d.message)} <br><small>${esc(d.model)} · ${esc(d.tool)}</small>`; }
    catch (e) { box.textContent = '⚠️ ' + e.message; }
  }),
  delNo: (el) => run(async () => { await api(`/dislikes/${el.dataset.id}`, { method: 'DELETE' }); await loadDislikes(); profileSheet(); }),
  logout: () => run(async () => { await api('/logout', { method: 'POST', body: {} }); S.me = null; await boot(); }),

  pickList: (el) => { const k = el.dataset.kind; S.cur[k] = Number(el.dataset.id); store.set(k === 'shop' ? 'curShop' : 'curTodo', S.cur[k]); showTab(S.tab); },
  listSheet: (el) => listSheet(el.dataset.kind),
  addList: (el) => run(async () => {
    const name = $('#l_new').value.trim(); if (!name) return;
    const r = await api('/lists', { method: 'POST', body: { kind: el.dataset.kind, name } });
    await loadLists(); S.cur[el.dataset.kind] = r.id; closeSheet(); showTab(S.tab);
  }),
  renameList: (el) => run(async () => {
    const name = $('#l_rename').value.trim(); if (!name) return;
    await api(`/lists/${S.cur[el.dataset.kind]}`, { method: 'PATCH', body: { name } });
    await loadLists(); closeSheet(); showTab(S.tab);
  }),
  deleteList: (el) => run(async () => {
    const l = S.lists[el.dataset.kind].find((x) => x.id === S.cur[el.dataset.kind]);
    if (!confirm(`Delete "${l.name}" and everything on it?`)) return;
    await api(`/lists/${l.id}`, { method: 'DELETE' });
    await loadLists(); S.cur[el.dataset.kind] = null; closeSheet(); showTab(S.tab);
  }),

  addShop: (el, e) => { e.preventDefault(); return run(async () => {
    const input = $('#addName'); const name = input.value.trim(); if (!name) return;
    input.value = '';
    await api('/shop', { method: 'POST', body: { list_id: S.cur.shop, name } });
    await refreshShop();
  }); },
  toggleShop: (el) => {
    const i = S.items.find((x) => x.id === Number(el.dataset.id)); if (!i) return;
    i.checked = i.checked ? 0 : 1; i.checked_by = i.checked ? S.me.id : null;
    S.items.sort((a, b) => a.checked - b.checked || a.name.localeCompare(b.name));
    renderShop();
    run(() => api(`/shop/${i.id}`, { method: 'PATCH', body: { checked: !!i.checked } })).then(refreshShop);
  },
  laterShop: (el) => {
    const i = S.items.find((x) => x.id === Number(el.dataset.id)); if (!i) return;
    i.later = i.later ? 0 : 1;
    renderShop();
    toast(i.later ? 'Saved for later' : 'Back on the list');
    run(() => api(`/shop/${i.id}`, { method: 'PATCH', body: { later: !!i.later } })).then(refreshShop);
  },
  laterToggle: () => { S.laterOpen = !S.laterOpen; renderShop(); },
  laterAllBack: () => run(async () => { await api(`/lists/${S.cur.shop}/bring-back`, { method: 'POST', body: {} }); await refreshShop(); toast('All back on the list'); }),
  shopCam: () => $('#shopCam').click(),
  shopPick: () => $('#shopPick').click(),
  addPhotoItem: () => run(async () => {
    const name = $('#p_name').value.trim();
    if (!name) { toast('Give it a name first'); return; }
    const sh = document.querySelector('.sheet');
    await api('/shop', { method: 'POST', body: { list_id: S.cur.shop, name, qty: $('#p_qty').value, photo_key: sh.dataset.photo || null } });
    sh.dataset.orphan = ''; // now attached, so closing must not delete it
    closeSheet(); toast('Added'); await refreshShop();
  }),
  removePhoto: () => run(async () => {
    const sh = document.querySelector('.sheet');
    const k = sh.dataset.photo;
    sh.dataset.photo = ''; sh.dataset.orphan = '';
    $('#p_photo')?.remove();
    if (k) await api(`/photo/${encodeURIComponent(k)}`, { method: 'DELETE' });
  }),
  removeRecipeItems: (el) => run(async () => {
    const title = el.dataset.title;
    const gone = S.items.filter((i) => i.recipe_title === title && !i.checked), n = gone.length;
    if (!confirm(`Remove the ${n} item${n === 1 ? '' : 's'} not in your cart yet for "${title}"?${gone.some((i) => i.later) ? ' This includes items saved for later.' : ''}`)) return;
    await api('/shop/remove-recipe', { method: 'POST', body: { list_id: S.cur.shop, recipe_title: title } });
    closeSheet(); toast('Removed'); await refreshShop();
  }),
  editShop: (el) => editShop(Number(el.dataset.id)),
  pickIcon: (el) => {
    document.querySelector('.sheet').dataset.icon = el.dataset.k;
    document.querySelectorAll('#e_icons .iopt').forEach((b) => b.classList.toggle('on', b === el));
  },
  saveShop: (el) => run(async () => {
    const ic = document.querySelector('.sheet').dataset.icon;
    await api(`/shop/${el.dataset.id}`, { method: 'PATCH', body: { name: $('#e_name').value, qty: $('#e_qty').value, notes: $('#e_notes').value, staple: $('#e_staple').checked, icon: ic === 'auto' ? null : ic } });
    closeSheet(); await refreshShop();
  }),
  delShop: (el) => run(async () => { await api(`/shop/${el.dataset.id}`, { method: 'DELETE' }); closeSheet(); await refreshShop(); }),
  clearChecked: () => run(async () => { await api(`/lists/${S.cur.shop}/clear-checked`, { method: 'POST', body: {} }); await refreshShop(); toast('Cart cleared'); }),

  openWater: () => run(async () => {
    if (!S.water) S.water = await api(`/water?day=${todayStr()}`);
    openSheet(`<div class="sheetbar"><button class="ibtn" data-a="closeSheet" aria-label="Close">${ICON.close}</button></div>
      <h2>💧 Water</h2><div id="wScreen">${waterScreenHtml()}</div>
      <div class="actions"><button class="btn" data-a="closeSheet">Done</button></div>`);
  }),
  wAdjStep: (el) => run(async () => { await wAdjSave(Math.max(0, myWaterTotal() + Number(el.dataset.d))); }),
  wAdjSet: () => run(async () => {
    const v = parseInt($('#wAdjIn').value, 10);
    if (!(v >= 0 && v <= 500)) { toast('0 to 500 oz'); return; }
    await wAdjSave(v);
  }),
  waterGoal: () => { closeSheet(); S.profOpen = 'water'; run(profileSheet); },
  openTodo: () => showTab('todo'),
  openCal: () => showTab('calendar'),
  saveWaterGoal: () => run(async () => {
    const g = parseInt($('#w_goal').value, 10);
    if (!(g >= 16 && g <= 300)) { toast('Goal must be 16 to 300 oz'); return; }
    await api('/water/goal', { method: 'PUT', body: { goal_oz: g } });
    S.water = null; const pw = $('#ps_water'); if (pw) pw.textContent = `${g} oz a day`; toast('Water goal saved');
  }),
  calPrev: () => { const d = new Date(S.calY, S.calM - 1, 1); S.calY = d.getFullYear(); S.calM = d.getMonth(); renderCalendar(); refreshCalendar(); },
  calNext: () => { const d = new Date(S.calY, S.calM + 1, 1); S.calY = d.getFullYear(); S.calM = d.getMonth(); renderCalendar(); refreshCalendar(); },
  calToday: () => { S.calSel = todayStr(); const d = parseYmd(S.calSel); S.calY = d.getFullYear(); S.calM = d.getMonth(); renderCalendar(); refreshCalendar(); },
  calDay: (el) => {
    S.calSel = el.dataset.d;
    const d = parseYmd(S.calSel);
    if (d.getMonth() !== S.calM || d.getFullYear() !== S.calY) { S.calY = d.getFullYear(); S.calM = d.getMonth(); renderCalendar(); refreshCalendar(); } else renderCalendar();
  },
  calAdd: () => eventSheet({ date: S.calSel || todayStr() }),
  editEvent: (el) => { const e = S.events.find((x) => x.id === Number(el.dataset.id)); if (e) eventSheet(e); },
  evAll: (el) => { $('#ev_times').hidden = el.checked; },
  evSave: (el) => run(async () => {
    const allDay = $('#ev_all').checked;
    const body = { title: $('#ev_title').value, date: $('#ev_date').value, end_date: $('#ev_end').value || null, notes: $('#ev_notes').value,
      start_time: allDay ? null : ($('#ev_st').value || null), end_time: allDay ? null : ($('#ev_et').value || null) };
    if (!body.title.trim()) { toast('Give it a name first'); return; }
    if (!body.date) { toast('Pick a date'); return; }
    const id = el.dataset.id;
    await api(id ? `/events/${id}` : '/events', { method: id ? 'PATCH' : 'POST', body });
    const inOverlay = !!document.getElementById('overlay');
    if (inOverlay) closeOverlay(); else closeSheet();
    toast(id ? 'Saved' : 'Added to calendar');
    if (S.tab === 'calendar') { S.calSel = body.date; const d = parseYmd(body.date); S.calY = d.getFullYear(); S.calM = d.getMonth(); renderCalendar(); await refreshCalendar(); }
  }),
  evDelete: (el) => run(async () => {
    if (!confirm('Delete this event?')) return;
    await api(`/events/${el.dataset.id}`, { method: 'DELETE' });
    closeSheet(); await refreshCalendar();
  }),
  recipeCal: () => {
    const sh = document.querySelector('.sheet');
    const title = ($('#r_title')?.value || '').trim();
    const link = ($('#r_src')?.value || '').trim();
    eventSheet({ title: title ? `Cook: ${title}` : '', date: todayStr(), notes: link }, { overlay: true });
  },
  chatSend: (el, e) => { e.preventDefault(); return run(async () => {
    const input = $('#chatIn'); const text = input.value.trim(); if (!text) return;
    input.value = ''; $('#chatEmoji').hidden = true;
    try { await api('/chat', { method: 'POST', body: { body: text } }); }
    catch (err) { input.value = text; throw err; }
    await refreshChat();
    const sh = document.querySelector('#sheetRoot .sheet'); if (sh) sh.scrollTop = sh.scrollHeight;
  }); },
  chatEmojiToggle: () => { const r = $('#chatEmoji'); r.hidden = !r.hidden; },
  chatEmoji: (el) => { const i = $('#chatIn'); i.value += el.dataset.e; i.focus(); },
  openChat: () => run(async () => {
    const d = await api('/chat');
    S.chat = d.messages; S.chatUnread = d.unread; S.chatLastRead = d.last_read;
    const sh = openSheet(`<div class="sheetbar"><button class="ibtn" data-a="closeSheet" aria-label="Close">${ICON.close}</button></div>
      <h2>💬 Chat</h2><p class="drafts">Messages and nudges are kept for 7 days.</p>
      <div id="chatFeed">${chatFeedHtml()}</div>
      <div class="chatdock"><div id="chatEmoji" class="emrow" hidden>${CHAT_EMOJI.map((m) => `<button type="button" data-a="chatEmoji" data-e="${m}">${m}</button>`).join('')}</div>
      <form class="chatbar" data-a="chatSend"><button type="button" class="ibtn" data-a="chatEmojiToggle" aria-label="Emoji">😊</button>
        <input id="chatIn" type="text" maxlength="500" placeholder="Message…" autocomplete="off" enterkeyhint="send" aria-label="Message"><button class="btn primary chatsend">Send</button></form></div>`);
    S.chatOpen = true; // after openSheet (it resets this)
    sh.scrollTop = sh.scrollHeight;
    await markChatRead();
  }),
  chatDel: (el) => run(async () => {
    await api(`/chat/${el.dataset.id}`, { method: 'DELETE' });
    S.chat = S.chat.filter((m) => m.id !== Number(el.dataset.id));
    const f = $('#chatFeed'); if (f) f.innerHTML = chatFeedHtml();
  }),
  profSec: (el) => {
    const id = el.dataset.s;
    const wasOpen = S.profOpen === id;
    S.profOpen = wasOpen ? null : id;
    document.querySelectorAll('.prow').forEach((r) => { const o = r.dataset.s === S.profOpen; r.classList.toggle('open', o); r.setAttribute('aria-expanded', o); });
    document.querySelectorAll('.pbody').forEach((b) => { b.hidden = b.id !== 'pb_' + S.profOpen; });
  },
  nudge: (el) => run(async () => {
    const to = Number(el.dataset.id);
    const r = await api('/nudge', { method: 'POST', body: { to } });
    const n = userName(to);
    toast(r.sent ? `Nudged ${n} 💧`
      : r.reason === 'recent' ? `You just nudged ${n}`
      : r.reason === 'quiet' ? `${n} is in quiet hours. Left a nudge in chat`
      : r.reason === 'off' ? `${n} has nudges turned off`
      : r.reason === 'nodevice' ? `${n} hasn't turned on notifications. Left a nudge in chat`
      : 'Could not send');
    if (r.recorded) await refreshChat();
  }),
  pushOn: () => run(async () => {
    if (!pushSupported()) return toast('Not supported here');
    const perm = await Notification.requestPermission(); // must come straight from the tap
    if (perm !== 'granted') { await renderNotifPanel(); return toast('Notifications not allowed'); }
    const reg = await navigator.serviceWorker.ready;
    const key = (await api('/push/key')).publicKey;
    const sub = (await reg.pushManager.getSubscription()) || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64uToBytes(key) }));
    await sendSubToServer(sub);
    await renderNotifPanel();
    toast('Notifications on');
  }),
  pushOff: () => run(async () => {
    const sub = await currentPushSub();
    if (sub) { await api('/push/unsubscribe', { method: 'POST', body: { endpoint: sub.endpoint } }); await sub.unsubscribe(); }
    await renderNotifPanel();
    toast('Notifications off on this phone');
  }),
  pushTest: () => run(async () => {
    const r = await api('/push/test', { method: 'POST', body: {} });
    toast(r.sent ? 'Test sent' : 'Could not send. Try turning it off and on.');
  }),
  prefToggle: (el) => run(async () => {
    await api('/push/prefs', { method: 'PUT', body: { [el.dataset.k]: el.checked } });
    if (el.dataset.k === 'quiet') $('#np .nq').hidden = !el.checked;
  }),
  saveQuiet: () => run(async () => {
    await api('/push/prefs', { method: 'PUT', body: { qs: $('#q_s').value, qe: $('#q_e').value } });
    toast('Quiet hours saved');
  }),
  copyCalLink: () => run(async () => {
    const url = $('#cal_url').value;
    try { await navigator.clipboard.writeText(url); toast('Link copied'); } catch { $('#cal_url').select(); toast('Press and hold to copy'); }
  }),
  resetCalLink: () => run(async () => {
    if (!confirm('Make a new link? The old one stops working, and you will need to subscribe again on each phone.')) return;
    const d = await api('/calendar/link/reset', { method: 'POST', body: {} });
    $('#cal_url').value = d.url; $('#cal_web').href = d.url.replace(/^https?:/, 'webcal:'); toast('New link made');
  }),

  addTodo: (el, e) => { e.preventDefault(); return run(async () => {
    const input = $('#addName'); const title = input.value.trim(); if (!title) return;
    input.value = '';
    const assigned_to = S.todoFilter === 'all' ? null : Number(S.todoFilter);
    await api('/todos', { method: 'POST', body: { list_id: S.cur.todo, title, assigned_to } });
    await refreshTodo();
  }); },
  todoFilter: (el) => { S.todoFilter = el.dataset.f; showTodo(); },
  toggleTodo: (el) => {
    const t = S.todos.find((x) => x.id === Number(el.dataset.id)); if (!t) return;
    t.done = t.done ? 0 : 1; t.done_by = t.done ? S.me.id : null;
    renderTodo();
    run(() => api(`/todos/${t.id}`, { method: 'PATCH', body: { done: !!t.done, today: todayStr() } })).then(refreshTodo);
  },
  editTodo: (el) => editTodo(Number(el.dataset.id)),
  saveTodo: (el) => run(async () => {
    await api(`/todos/${el.dataset.id}`, { method: 'PATCH', body: { title: $('#e_title').value, notes: $('#e_notes').value, assigned_to: $('#e_assign').value || null, due: $('#e_due').value || null, repeat_days: $('#e_repeat').value || null } });
    closeSheet(); await refreshTodo();
  }),
  delTodo: (el) => run(async () => { await api(`/todos/${el.dataset.id}`, { method: 'DELETE' }); closeSheet(); await refreshTodo(); }),
  clearDone: () => run(async () => { await api(`/lists/${S.cur.todo}/clear-done`, { method: 'POST', body: {} }); await refreshTodo(); }),

  scanCam: () => $('#scanCam').click(),
  scanPick: () => $('#scanInput').click(),
  wineSeg: (el) => { S.wineSeg = el.dataset.k; showWine(); },
  wineFilter: (el) => { S.wineFilter = el.dataset.k; showWine(); },
  addWineManual: () => wineSheet({ category: 'wine', status: 'tried', ratings: [] }, { isNew: true }),
  seeIn: (el) => {
    const w = S.wines.find((x) => x.id === Number(el.dataset.id)); if (!w) return;
    S.wineSeg = w.status; S.wineFilter = 'all'; S.wineQ = w.name;
    closeSheet(); showTab('wine');
  },
  notSame: () => wineSheet(S.scanDraft, { isNew: true, fresh: false }),
  openWine: async (el) => {
    const id = Number(el.dataset.id);
    let w = S.wines.find((x) => x.id === id);
    if (!w) { await refreshWine(); w = S.wines.find((x) => x.id === id); }
    if (w) wineSheet(w);
  },
  saveNewRated: (el) => createWine({ rating: el.dataset.r, status: 'tried' }),
  saveNewStatus: (el) => createWine({ status: el.dataset.s }),
  rate: (el) => run(async () => {
    const w = S.wines.find((x) => x.id === Number(el.dataset.id));
    const mine = w.ratings.find((r) => r.user_id === S.me.id)?.rating;
    const rating = mine === el.dataset.r ? null : el.dataset.r; // tap again to clear
    await api(`/wines/${w.id}/rating`, { method: 'PUT', body: { rating } });
    await refreshWine();
    const w2 = S.wines.find((x) => x.id === w.id);
    if (w2) wineSheet(w2);
  }),
  saveWine: (el) => run(async () => {
    await api(`/wines/${el.dataset.id}`, { method: 'PATCH', body: readWineForm() });
    closeSheet(); toast('Saved'); await refreshWine();
  }),
  delWine: (el) => run(async () => {
    if (!confirm('Delete this bottle and its ratings?')) return;
    await api(`/wines/${el.dataset.id}`, { method: 'DELETE' });
    closeSheet(); await refreshWine();
  }),
};

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-a]');
  if (!el || el.tagName === 'FORM') return;
  const fn = A[el.dataset.a];
  if (fn) fn(el, e);
});
document.addEventListener('submit', (e) => {
  const el = e.target.closest('[data-a]');
  if (el && A[el.dataset.a]) A[el.dataset.a](el, e);
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && (e.target.id === 'a_pin' || e.target.id === 'a_pin2')) {
    (view.querySelector('[data-a=doLogin]') ? doLogin : doSetup)();
  }
});

// keep two phones in sync: refresh every few seconds when nothing is being edited
setInterval(() => {
  if (S.chatOpen && $('#chatFeed') && S.me && !document.hidden) { refreshChat(); return; } // live chat while it is open
  if (document.hidden || !S.me || sheetOpen()) return;
  const t = document.activeElement?.tagName;
  if (t === 'INPUT' || t === 'TEXTAREA' || t === 'SELECT') return;
  refresh();
}, 6000);
document.addEventListener('visibilitychange', () => { if (!document.hidden && S.me && !sheetOpen()) refresh(); });

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
  navigator.serviceWorker.addEventListener('message', (e) => { if (S.me && e.data?.openUrl?.includes('#calendar')) showTab('calendar'); });
}
(() => { // opened from the phone's Share menu (Android): /?title=&text=&url=
  const sp = new URLSearchParams(location.search);
  if (sp.has('url') || sp.has('text') || sp.has('title')) {
    const found = (sp.get('url') || sp.get('text') || sp.get('title') || '').match(/https?:\/\/[^\s]+/);
    S.pendingShare = { url: found ? found[0] : '' };
  }
})();
boot().catch((e) => { view.innerHTML = `<div class="empty">Couldn't load the app. ${esc(e.message)}</div>`; });
