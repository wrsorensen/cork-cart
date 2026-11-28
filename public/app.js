// Cork & Cart front-end (v0.1.0) - vanilla JS, no build step.
'use strict';

const S = {
  me: null, users: [], version: '', scanConfigured: false, setupOpen: false, setupConfigured: false,
  lists: { shop: [], todo: [] },
  cur: { shop: null, todo: null },
  tab: 'shop',
  items: [], todos: [], wines: [],
  todoFilter: 'all',
  wineSeg: 'tried', wineFilter: 'all', wineQ: '',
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
function closeSheet() { $('#sheetRoot').innerHTML = ''; }
const sheetOpen = () => !!$('#sheetRoot').firstChild;

// ---------- boot / auth ----------
async function boot() {
  const b = await api('/bootstrap');
  Object.assign(S, { users: b.users, version: b.version, scanConfigured: b.scanConfigured, setupOpen: b.setupOpen, setupConfigured: b.setupConfigured, me: b.me });
  if (!S.me) return showAuth();
  $('#top').hidden = false;
  $('#tabs').hidden = false;
  $('#who').textContent = S.me.name;
  await loadLists();
  S.tab = store.get('tab', 'shop');
  S.cur.shop = store.get('curShop', null);
  S.cur.todo = store.get('curTodo', null);
  showTab(S.tab);
}

function showAuth(mode) {
  $('#top').hidden = true;
  $('#tabs').hidden = true;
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

// ---------- tabs ----------
function showTab(t) {
  S.tab = t;
  store.set('tab', t);
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === t));
  ({ shop: showShop, todo: showTodo, wine: showWine })[t]();
  window.scrollTo(0, 0);
}
async function refresh() {
  ({ shop: refreshShop, todo: refreshTodo, wine: refreshWine })[S.tab]?.();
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

// ---------- shopping ----------
function showShop() {
  ensureCur('shop');
  view.innerHTML = `${chips('shop')}
    <form id="addForm" class="addbar" data-a="addShop"><input id="addName" type="text" placeholder="Add item…" autocomplete="off" enterkeyhint="done"><button class="btn primary">Add</button></form>
    <div id="items"></div><div id="itemsFoot"></div>`;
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
  const open = S.items.filter((i) => !i.checked);
  const done = S.items.filter((i) => i.checked);
  const row = (i) => `<div class="row ${i.checked ? 'done' : ''}">
      <button class="check" data-a="toggleShop" data-id="${i.id}" aria-label="Toggle ${esc(i.name)}">✓</button>
      <div class="grow" data-a="editShop" data-id="${i.id}"><div class="t">${esc(i.name)}${i.qty ? ` <span class="badge">${esc(i.qty)}</span>` : ''}${i.staple ? ' ★' : ''}</div>
      <div class="sub">${i.checked && i.checked_by ? `got it · ${esc(userName(i.checked_by))}` : `added by ${esc(userName(i.added_by))}`}</div></div></div>`;
  el.innerHTML = (open.length ? open.map(row).join('') : '<div class="empty">Nothing on the list 🎉</div>') +
    (done.length ? `<div class="section-h">In the cart (${done.length})</div>${done.map(row).join('')}` : '');
  $('#itemsFoot').innerHTML = done.length ? `<button class="btn block" data-a="clearChecked">Clear checked items</button>` : '';
}
function editShop(id) {
  const i = S.items.find((x) => x.id === id);
  if (!i) return;
  openSheet(`<h2>Edit item</h2>
    <label class="f">Item</label><input id="e_name" type="text" value="${esc(i.name)}" maxlength="120">
    <label class="f">Quantity / note</label><input id="e_qty" type="text" value="${esc(i.qty || '')}" maxlength="30" placeholder="e.g. 2, 1 lb">
    <label class="f"><input type="checkbox" id="e_staple" ${i.staple ? 'checked' : ''}> ★ Staple (comes back unchecked when you clear the cart)</label>
    <div class="actions"><button class="btn danger" data-a="delShop" data-id="${id}">Delete</button><button class="btn primary" data-a="saveShop" data-id="${id}">Save</button></div>`);
}

// ---------- to-dos ----------
function showTodo() {
  ensureCur('todo');
  view.innerHTML = `${chips('todo')}
    <form id="addForm" class="addbar" data-a="addTodo"><input id="addName" type="text" placeholder="Add a to-do…" autocomplete="off" enterkeyhint="done"><button class="btn primary">Add</button></form>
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

// ---------- wine ----------
const ICON = {
  check: '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7"/></svg>',
  trash: '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a1 1 0 001 1h8a1 1 0 001-1l1-12M9 7V4h6v3"/></svg>',
  close: '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  image: '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="4.5" width="17" height="15" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M4 17l5-4.5 4 3.5 3-2.5 4 3.5"/></svg>',
};
const RLABEL = { great: 'Great', good: 'Good', okay: 'Okay', no: 'No' };
const SCORE = { great: 3, good: 2, okay: 1, no: -3 };
const CAT_ICON = { wine: '🍷', spirit: '🥃', beer: '🍺', other: '🍾' };

function showWine() {
  view.innerHTML = `<div class="scanrow"><button class="btn primary scanbtn" data-a="scanCam">📷 Scan a label</button>
      <button class="ibtn" data-a="scanPick" aria-label="Choose a photo from your gallery">${ICON.image}</button></div>
    <input id="scanCam" type="file" accept="image/*" capture="environment" hidden>
    <input id="scanInput" type="file" accept="image/*" hidden>
    <div class="seg">${[['tried', 'Rated'], ['wishlist', 'Wishlist'], ['cellar', 'Cellar']].map(([k, l]) => `<button data-a="wineSeg" data-k="${k}" class="${S.wineSeg === k ? 'on' : ''}">${l}</button>`).join('')}</div>
    <input id="wineQ" type="text" placeholder="Search by name, producer, grape…" value="${esc(S.wineQ)}" autocomplete="off">
    <div class="chips" style="margin-top:8px">${[['all', 'All'], ['keep', '👍 Keepers'], ['avoid', '🚫 Avoid']].map(([k, l]) => `<button class="chip ${S.wineFilter === k ? 'on' : ''}" data-a="wineFilter" data-k="${k}">${l}</button>`).join('')}
      <button class="chip ghost" data-a="addWineManual">＋ Add by hand</button></div>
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
  let list = S.wines.filter((w) => w.status === S.wineSeg);
  if (q) list = list.filter((w) => [w.name, w.producer, w.varietal, w.region, w.country, w.style].join(' ').toLowerCase().includes(q));
  if (S.wineFilter === 'keep') list = list.filter((w) => w.ratings.some((r) => r.rating === 'great' || r.rating === 'good') && !w.ratings.some((r) => r.rating === 'no')).sort((a, b) => wineScore(b) - wineScore(a));
  if (S.wineFilter === 'avoid') list = list.filter((w) => w.ratings.some((r) => r.rating === 'no'));
  el.innerHTML = list.length ? list.map((w) => `<div class="wine" data-a="openWine" data-id="${w.id}">
      <div class="ph" style="${w.photo_key ? `background-image:url('/api/photo/${esc(w.photo_key)}')` : ''}">${w.photo_key ? '' : CAT_ICON[w.category] || '🍷'}</div>
      <div class="info"><div class="t">${esc(w.name)}</div>
      <div class="sub">${esc([w.producer, w.vintage, w.varietal].filter(Boolean).join(' · '))}</div>
      <div class="pills">${ratingPills(w)}</div></div></div>`).join('')
    : `<div class="empty">${q || S.wineFilter !== 'all' ? 'No matches.' : 'Nothing here yet. Scan a label to start.'}</div>`;
}

// resize + compress photo before upload
function resizeImage(file, max = 1600) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k);
      c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      c.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not process photo'))), 'image/jpeg', 0.82);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not read that photo')); };
    img.src = url;
  });
}
async function onScanFile(e) {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    busy('Reading label…');
    const blob = await resizeImage(file);
    const d = await api('/wines/scan', { method: 'POST', raw: blob, type: 'image/jpeg' });
    busy('');
    wineSheet({ ...d.draft, photo_key: d.photo_key, status: 'tried', ratings: [] }, { isNew: true, matches: d.matches, warning: d.warning });
  } catch (err) { busy(''); toast(err.message); }
}

const wf = (id, label, val, attrs = '') => `<div><label class="f">${label}</label><input id="${id}" type="text" value="${esc(val ?? '')}" ${attrs}></div>`;
function wineSheet(w, { isNew = false, matches = [], warning = null } = {}) {
  const mine = w.ratings?.find((r) => r.user_id === S.me.id)?.rating;
  const others = (w.ratings || []).filter((r) => r.user_id !== S.me.id);
  const dupe = matches.length ? `<div class="warnbox ${matches.some((m) => m.ratings.some((r) => r.rating === 'no')) ? 'bad' : ''}">
      <b>You've seen this before:</b>${matches.map((m) => `<div style="margin-top:6px"><span data-a="openWine" data-id="${m.id}" style="text-decoration:underline;cursor:pointer">${esc(m.name)}${m.vintage ? ' ' + m.vintage : ''}</span>${m.sameVintage ? '' : ' <i>(different year)</i>'}<div class="pills">${ratingPills(m)}</div></div>`).join('')}</div>` : '';
  const rateBtn = (k) => `<button class="${k} ${mine === k ? 'on' : ''}" data-a="${isNew ? 'saveNewRated' : 'rate'}" data-r="${k}" ${isNew ? '' : `data-id="${w.id}"`}>${RLABEL[k]}</button>`;
  const bar = isNew
    ? `<div class="sheetbar"><button class="ibtn" data-a="closeSheet" aria-label="Cancel">${ICON.close}</button></div>`
    : `<div class="sheetbar"><button class="ibtn" data-a="closeSheet" aria-label="Close">${ICON.close}</button><span class="grow"></span>
        <button class="ibtn danger" data-a="delWine" data-id="${w.id}" aria-label="Delete">${ICON.trash}</button>
        <button class="ibtn ok" data-a="saveWine" data-id="${w.id}" aria-label="Save">${ICON.check}</button></div>`;
  const sh = openSheet(`${bar}<h2>${isNew ? 'New bottle' : esc(w.name)}</h2>
    ${w.photo_key ? `<img class="photo" src="/api/photo/${esc(w.photo_key)}" alt="Label photo">` : ''}
    ${isNew && !warning ? '<p class="drafts">Draft from the photo. Check it before saving.</p>' : ''}
    ${warning ? `<div class="warnbox">${esc(warning)}</div>` : ''}
    ${dupe}
    <div class="section-h">${isNew ? 'How was it? (saves it)' : 'Your rating'}</div>
    <div class="ratebar">${['great', 'good', 'okay', 'no'].map(rateBtn).join('')}</div>
    ${others.length ? `<div class="pills" style="margin-bottom:4px">${others.map((r) => `<span class="pill ${r.rating}">${esc(userName(r.user_id))}: ${RLABEL[r.rating]}</span>`).join('')}</div>` : ''}
    <div class="section-h">Details</div>
    ${wf('w_name', 'Name', w.name, 'maxlength="120"')}
    <div class="grid2">${wf('w_producer', 'Producer', w.producer)}${wf('w_varietal', 'Grape / type', w.varietal)}</div>
    <div class="grid2">${wf('w_vintage', 'Year', w.vintage, 'inputmode="numeric"')}${wf('w_abv', 'ABV %', w.abv, 'inputmode="decimal"')}</div>
    <div class="grid2">${wf('w_region', 'Region', w.region)}${wf('w_country', 'Country', w.country)}</div>
    <div class="grid2">${wf('w_price', 'Price paid', w.price, 'inputmode="decimal"')}${wf('w_store', 'Bought at', w.store)}</div>
    <div class="grid2"><div><label class="f">Kind</label><select id="w_category">${['wine', 'spirit', 'beer', 'other'].map((c) => `<option value="${c}" ${w.category === c ? 'selected' : ''}>${c[0].toUpperCase() + c.slice(1)}</option>`).join('')}</select></div>
      ${wf('w_style', 'Style', w.style)}</div>
    <label class="f">Notes</label><textarea id="w_notes" maxlength="1000">${esc(w.notes || '')}</textarea>
    ${isNew ? `<div class="actions"><button class="btn" data-a="saveNewStatus" data-s="wishlist">＋ Wishlist</button><button class="btn" data-a="saveNewStatus" data-s="cellar">＋ Cellar</button></div>`
      : `<label class="f">Where is it?</label><select id="w_status">${[['tried', 'Rated / tried'], ['wishlist', 'Wishlist'], ['cellar', 'Cellar']].map(([k, l]) => `<option value="${k}" ${w.status === k ? 'selected' : ''}>${l}</option>`).join('')}</select>`}`);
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
  closeSheet,
  authLogin: () => showAuth('login'),
  authSetup: () => showAuth('setup'),
  pickUser, doLogin, doSetup,
  settings: () => openSheet(`<h2>${esc(S.me.name)}</h2><p class="drafts">Cork &amp; Cart v${esc(S.version)}${S.scanConfigured ? '' : ' · label scanning not configured'}</p>
    <div class="actions"><button class="btn" data-a="closeSheet">Close</button><button class="btn danger" data-a="logout">Sign out</button></div>`),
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
  editShop: (el) => editShop(Number(el.dataset.id)),
  saveShop: (el) => run(async () => {
    await api(`/shop/${el.dataset.id}`, { method: 'PATCH', body: { name: $('#e_name').value, qty: $('#e_qty').value, staple: $('#e_staple').checked } });
    closeSheet(); await refreshShop();
  }),
  delShop: (el) => run(async () => { await api(`/shop/${el.dataset.id}`, { method: 'DELETE' }); closeSheet(); await refreshShop(); }),
  clearChecked: () => run(async () => { await api(`/lists/${S.cur.shop}/clear-checked`, { method: 'POST', body: {} }); await refreshShop(); toast('Cart cleared'); }),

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
  openWine: (el) => { const w = S.wines.find((x) => x.id === Number(el.dataset.id)); if (w) wineSheet(w); },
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
  if (document.hidden || !S.me || sheetOpen()) return;
  const t = document.activeElement?.tagName;
  if (t === 'INPUT' || t === 'TEXTAREA' || t === 'SELECT') return;
  refresh();
}, 6000);
document.addEventListener('visibilitychange', () => { if (!document.hidden && S.me && !sheetOpen()) refresh(); });

if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
boot().catch((e) => { view.innerHTML = `<div class="empty">Couldn't load the app. ${esc(e.message)}</div>`; });
