// Cork & Cart - Cloudflare Worker API (v0.1.0)
// Static frontend is served from /public by the assets binding; this Worker only handles /api/*.

const VERSION = '0.1.12';
const MAX_USERS = 2;
const enc = new TextEncoder();

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers },
  });

// ---------- helpers ----------
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const unhex = (s) => Uint8Array.from(s.match(/../g).map((h) => parseInt(h, 16)));
const randHex = (n) => hex(crypto.getRandomValues(new Uint8Array(n)));
const sha256 = async (s) => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));

async function hashPin(pin, saltHex) {
  const key = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: unhex(saltHex), iterations: 100000 },
    key,
    256
  );
  return hex(bits);
}

function safeEq(a, b) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

const str = (v, max = 200) => {
  if (v === null || v === undefined) return null;
  const s = String(v).trim().slice(0, max);
  return s === '' ? null : s;
};
const num = (v) => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const intOrNull = (v) => {
  const n = num(v);
  return n === null ? null : Math.round(n);
};
const bool01 = (v) => (v ? 1 : 0);
const now = () => Date.now();

// ---------- throttling (PIN / setup brute force) ----------
async function throttleCheck(env, key) {
  const r = await env.DB.prepare('SELECT locked_until FROM throttle WHERE key=?').bind(key).first();
  if (r && r.locked_until > now()) {
    throw new HttpError(429, `Too many tries. Wait ${Math.ceil((r.locked_until - now()) / 60000)} min and try again.`);
  }
}
async function throttleFail(env, key) {
  const r = await env.DB.prepare('SELECT fails FROM throttle WHERE key=?').bind(key).first();
  let fails = (r?.fails || 0) + 1;
  let lock = 0;
  if (fails >= 5) {
    lock = now() + 5 * 60000;
    fails = 0;
  }
  await env.DB.prepare(
    'INSERT INTO throttle (key, fails, locked_until) VALUES (?,?,?) ON CONFLICT(key) DO UPDATE SET fails=excluded.fails, locked_until=excluded.locked_until'
  )
    .bind(key, fails, lock)
    .run();
}
const throttleClear = (env, key) => env.DB.prepare('DELETE FROM throttle WHERE key=?').bind(key).run();

// ---------- auth ----------
async function getUser(request, env) {
  const m = (request.headers.get('cookie') || '').match(/(?:^|;\s*)cc_session=([a-f0-9]{64})/);
  if (!m) return null;
  const h = await sha256(m[1]);
  return await env.DB.prepare(
    'SELECT u.id, u.name FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?'
  )
    .bind(h)
    .first();
}

async function startSession(env, userId, url) {
  const raw = randHex(32);
  await env.DB.prepare('INSERT INTO sessions (token_hash, user_id, created_at) VALUES (?,?,?)')
    .bind(await sha256(raw), userId, now())
    .run();
  const secure = url.protocol === 'https:' ? '; Secure' : '';
  return `cc_session=${raw}; HttpOnly; SameSite=Lax; Path=/; Max-Age=31536000${secure}`;
}

// ---------- tiny router ----------
function matchPath(pattern, path) {
  const a = pattern.split('/');
  const b = path.split('/');
  if (a.length !== b.length) return null;
  const params = {};
  for (let i = 0; i < a.length; i++) {
    if (a[i][0] === ':') params[a[i].slice(1)] = decodeURIComponent(b[i]);
    else if (a[i] !== b[i]) return null;
  }
  return params;
}

function buildUpdate(table, id, fields) {
  const keys = Object.keys(fields);
  if (!keys.length) throw new HttpError(400, 'Nothing to update');
  return {
    sql: `UPDATE ${table} SET ${keys.map((k) => `${k}=?`).join(', ')} WHERE id=?`,
    args: [...keys.map((k) => fields[k]), id],
  };
}

// ---------- label scanning (Anthropic) ----------
const LABEL_SYSTEM = `You read photos of wine, liquor, and beer labels for a personal tasting log.
Reply with ONLY one JSON object, no prose, no code fences, with exactly these keys:
{"category":"wine|spirit|beer|other","name":string|null,"producer":string|null,"varietal":string|null,"vintage":integer|null,"region":string|null,"country":string|null,"style":string|null,"abv":number|null}
Rules:
- Use only what is printed on the label, or what follows with certainty from it (e.g. country from a named appellation).
- Use null when something is not visible. Never guess a vintage or ABV.
- "name" is the product/cuvee name as the shop would list it (not including the producer if separate).
- "style" is a short descriptor such as red, white, rose, sparkling, bourbon, tequila, IPA.
- If no label is readable, reply {"error":"no label found"}.`;

function toBase64(bytes) {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  return btoa(bin);
}

function extractJson(text) {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end === -1) throw new Error('No JSON in model reply');
  return JSON.parse(text.slice(start, end + 1));
}

function cleanDraft(d) {
  const cat = ['wine', 'spirit', 'beer', 'other'].includes(d.category) ? d.category : 'wine';
  const vintage = intOrNull(d.vintage);
  const abv = num(d.abv);
  return {
    category: cat,
    name: str(d.name),
    producer: str(d.producer),
    varietal: str(d.varietal),
    vintage: vintage && vintage >= 1900 && vintage <= 2100 ? vintage : null,
    region: str(d.region),
    country: str(d.country),
    style: str(d.style, 60),
    abv: abv !== null && abv > 0 && abv < 100 ? abv : null,
  };
}

async function callAnthropic(env, bytes, mediaType, withEffort, system = LABEL_SYSTEM, userText = 'Read this label.') {
  const body = {
    model: env.ANTHROPIC_MODEL || 'claude-haiku-5-5',
    max_tokens: 2048,
    system,
    messages: [
      {
        role: 'user',
        content: [
          { type: 'image', source: { type: 'base64', media_type: mediaType, data: toBase64(bytes) } },
          { type: 'text', text: userText },
        ],
      },
    ],
  };
  if (withEffort) body.output_config = { effort: 'low' };
  return fetch((env.ANTHROPIC_API_URL || 'https://api.anthropic.com') + '/v1/messages', {
    method: 'POST',
    headers: {
      'x-api-key': env.ANTHROPIC_API_KEY,
      'anthropic-version': '2023-06-01',
      'content-type': 'application/json',
    },
    body: JSON.stringify(body),
  });
}

async function askJson(env, bytes, mediaType, system, userText) {
  let res = await callAnthropic(env, bytes, mediaType, true, system, userText);
  if (res.status === 400) res = await callAnthropic(env, bytes, mediaType, false, system, userText); // retry without optional effort param
  if (!res.ok) {
    let detail = '';
    try {
      detail = (await res.json())?.error?.message || '';
    } catch {}
    throw new Error(`Anthropic API ${res.status}${detail ? ': ' + detail.slice(0, 160) : ''}`);
  }
  const data = await res.json();
  const text = (data.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('\n');
  return extractJson(text);
}

async function readLabel(env, bytes, mediaType) {
  const parsed = await askJson(env, bytes, mediaType, LABEL_SYSTEM, 'Read this label.');
  if (parsed.error) throw new Error(String(parsed.error));
  return cleanDraft(parsed);
}

const SHOP_SYSTEM = `You help add ONE item to a household shopping list from a photo of a product, box, bottle or package (or sometimes just its barcode).
Reply with ONLY one JSON object, no prose, no code fences:
{"name":string|null,"barcode":string|null,"barcode_closeup":boolean,"note":string|null}
Rules:
- name: a SHORT generic shopping-list name, 1 to 4 words, in Title Case (for example "Pineapple Juice", "Greek Yogurt", "Paper Towels"). No brand, size, flavor description or marketing text. Keep a brand only when it is the product itself (for example "Cheerios"). Use null if you cannot tell what the product is.
- barcode: the digits printed under a UPC/EAN barcode if you can read them clearly (digits only, no spaces), otherwise null. Never guess digits.
- barcode_closeup: true if the person is clearly photographing the barcode itself (the barcode or the strip of label around it is a main subject of the photo, even if part of the package is also in frame); false if the photo is of the product front or body.
- If several products are visible, describe only the most prominent one.
- note: a short reason only when name is null.`;

function cleanShopScan(d) {
  const name = str(d.name, 60);
  const barcode = typeof d.barcode === 'string' || typeof d.barcode === 'number' ? String(d.barcode).replace(/\D/g, '') : '';
  const good = validGtin(barcode) ? barcode : null;
  // a readable barcode, or a barcode close-up, means the person was scanning a barcode, not taking a picture of the product
  return { name, barcode: good, barcodeShot: d.barcode_closeup === true || !!good, note: str(d.note, 200) };
}

// UPC/EAN check-digit test: catches misread digits so we never look up a wrong product.
function validGtin(c) {
  if (!/^(\d{8}|\d{12,14})$/.test(c)) return false;
  const d = c.split('').map(Number);
  const check = d.pop();
  let sum = 0;
  d.reverse().forEach((n, i) => (sum += n * (i % 2 === 0 ? 3 : 1)));
  return (10 - (sum % 10)) % 10 === check;
}

// Borrow a product name + picture from Open Food Facts (free, community database). Only the barcode number is sent.
async function lookupBarcode(env, code) {
  const base = env.OFF_API_URL || 'https://world.openfoodfacts.org';
  for (const c of new Set([code.length === 12 ? '0' + code : code, code])) {
    try {
      const r = await fetch(`${base}/api/v2/product/${c}.json?fields=product_name,generic_name,image_front_url`, {
        headers: { 'user-agent': 'CorkCart/0.1 (private household app)' },
        signal: AbortSignal.timeout(6000),
      });
      if (!r.ok) continue;
      const j = await r.json();
      if (j.status !== 1 || !j.product) continue;
      const imageUrl = j.product.image_front_url || null;
      let image = null;
      if (imageUrl) {
        const ir = await fetch(imageUrl, { headers: { 'user-agent': 'CorkCart/0.1 (private household app)' }, signal: AbortSignal.timeout(8000) });
        const ct = (ir.headers.get('content-type') || '').split(';')[0];
        if (ir.ok && ['image/jpeg', 'image/png', 'image/webp'].includes(ct)) {
          const bytes = new Uint8Array(await ir.arrayBuffer());
          if (bytes.length && bytes.length <= 4 * 1024 * 1024) image = { bytes, type: ct };
        }
      }
      return { name: str(j.product.generic_name || j.product.product_name, 40), image };
    } catch (e) {
      console.error('barcode lookup failed', e.message);
    }
  }
  return null;
}

async function deletePhotos(env, keys) {
  for (const k of keys) if (typeof k === 'string' && /^[a-f0-9-]{36}\.(jpg|png|webp)$/.test(k)) await env.PHOTOS.delete('labels/' + k);
}

// ---------- wine helpers ----------
const norm = (s) =>
  (s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

function findMatches(draft, wines) {
  const n = norm(draft.name);
  const p = norm(draft.producer);
  if (!n) return [];
  return wines
    .filter((w) => {
      const wn = norm(w.name);
      const wp = norm(w.producer);
      const nameHit = wn && (wn === n || wn.includes(n) || n.includes(wn));
      const prodHit = !p || !wp || wp.includes(p) || p.includes(wp);
      return nameHit && prodHit;
    })
    .map((w) => ({ ...w, sameVintage: !draft.vintage || !w.vintage || draft.vintage === w.vintage }));
}

async function loadWines(env) {
  const wines = (await env.DB.prepare('SELECT * FROM wines ORDER BY updated_at DESC').all()).results;
  const ratings = (await env.DB.prepare('SELECT wine_id, user_id, rating, note FROM ratings').all()).results;
  const by = {};
  for (const r of ratings) (by[r.wine_id] ||= []).push(r);
  return wines.map((w) => ({ ...w, ratings: by[w.id] || [] }));
}

function wineFields(b, partial = false) {
  const f = {};
  const set = (k, v) => {
    if (!partial || k in b) f[k] = v;
  };
  set('category', ['wine', 'spirit', 'beer', 'other'].includes(b.category) ? b.category : 'wine');
  set('name', str(b.name));
  set('producer', str(b.producer));
  set('varietal', str(b.varietal));
  set('vintage', intOrNull(b.vintage));
  set('region', str(b.region));
  set('country', str(b.country));
  set('style', str(b.style, 60));
  set('abv', num(b.abv));
  set('price', num(b.price));
  set('store', str(b.store, 80));
  set('notes', str(b.notes, 1000));
  if (!partial || 'status' in b) f.status = ['wishlist', 'tried'].includes(b.status) ? b.status : 'tried';
  if (partial && 'name' in b && !f.name) throw new HttpError(400, 'Name is required');
  return f;
}

const RATINGS = ['great', 'good', 'okay', 'no'];

async function setRating(env, wineId, userId, rating, note) {
  if (!rating) {
    await env.DB.prepare('DELETE FROM ratings WHERE wine_id=? AND user_id=?').bind(wineId, userId).run();
  } else {
    if (!RATINGS.includes(rating)) throw new HttpError(400, 'Bad rating');
    await env.DB.prepare(
      'INSERT INTO ratings (wine_id, user_id, rating, note, updated_at) VALUES (?,?,?,?,?) ON CONFLICT(wine_id, user_id) DO UPDATE SET rating=excluded.rating, note=excluded.note, updated_at=excluded.updated_at'
    )
      .bind(wineId, userId, rating, str(note, 500), now())
      .run();
    await env.DB.prepare("UPDATE wines SET status='tried', updated_at=? WHERE id=? AND status='wishlist'")
      .bind(now(), wineId)
      .run();
  }
  await env.DB.prepare('UPDATE wines SET updated_at=? WHERE id=?').bind(now(), wineId).run();
}

function addDays(dateStr, n) {
  const d = new Date(dateStr + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);

// ---------- routes ----------
const routes = [];
const route = (method, pattern, handler, opts = {}) => routes.push({ method, pattern, handler, ...opts });

route('GET', '/api/bootstrap', async ({ env, user }) => {
  const users = (await env.DB.prepare('SELECT id, name FROM users ORDER BY id').all()).results;
  return {
    version: VERSION,
    users,
    me: user,
    setupOpen: users.length < MAX_USERS,
    setupConfigured: !!env.SETUP_CODE,
    scanConfigured: !!env.ANTHROPIC_API_KEY,
  };
}, { public: true });

route('POST', '/api/setup', async ({ env, url, body }) => {
  if (!env.SETUP_CODE) throw new HttpError(503, 'SETUP_CODE secret is not set on the server yet.');
  const count = (await env.DB.prepare('SELECT COUNT(*) c FROM users').first()).c;
  if (count >= MAX_USERS) throw new HttpError(403, 'Both accounts already exist.');
  await throttleCheck(env, 'setup');
  const ok = safeEq(await sha256(String(body.code || '')), await sha256(env.SETUP_CODE));
  if (!ok) {
    await throttleFail(env, 'setup');
    throw new HttpError(403, 'Wrong setup code.');
  }
  await throttleClear(env, 'setup');
  const name = str(body.name, 20);
  const pin = String(body.pin || '');
  if (!name) throw new HttpError(400, 'Name is required.');
  if (!/^\d{4,8}$/.test(pin)) throw new HttpError(400, 'PIN must be 4-8 digits.');
  const salt = randHex(16);
  let id;
  try {
    const r = await env.DB.prepare('INSERT INTO users (name, pin_salt, pin_hash, created_at) VALUES (?,?,?,?)')
      .bind(name, salt, await hashPin(pin, salt), now())
      .run();
    id = r.meta.last_row_id;
  } catch (e) {
    if (String(e).includes('UNIQUE')) throw new HttpError(409, 'That name is already taken.');
    throw e;
  }
  const hasLists = (await env.DB.prepare('SELECT COUNT(*) c FROM lists').first()).c;
  if (!hasLists) {
    await env.DB.batch([
      env.DB.prepare("INSERT INTO lists (kind, name, created_at) VALUES ('shop','Grocery',?)").bind(now()),
      env.DB.prepare("INSERT INTO lists (kind, name, created_at) VALUES ('todo','Home',?)").bind(now()),
    ]);
  }
  return { data: { ok: true, id, name }, cookie: await startSession(env, id, url) };
}, { public: true });

route('POST', '/api/login', async ({ env, url, body }) => {
  const id = intOrNull(body.userId);
  const pin = String(body.pin || '');
  const u = id ? await env.DB.prepare('SELECT * FROM users WHERE id=?').bind(id).first() : null;
  if (!u) throw new HttpError(403, 'Pick your name.');
  const key = `login:${u.id}`;
  await throttleCheck(env, key);
  if (!safeEq(await hashPin(pin, u.pin_salt), u.pin_hash)) {
    await throttleFail(env, key);
    throw new HttpError(403, 'Wrong PIN.');
  }
  await throttleClear(env, key);
  return { data: { ok: true, id: u.id, name: u.name }, cookie: await startSession(env, u.id, url) };
}, { public: true });

route('POST', '/api/logout', async ({ env, request }) => {
  const m = (request.headers.get('cookie') || '').match(/cc_session=([a-f0-9]{64})/);
  if (m) await env.DB.prepare('DELETE FROM sessions WHERE token_hash=?').bind(await sha256(m[1])).run();
  return { data: { ok: true }, cookie: 'cc_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0' };
}, { public: true });

// --- lists ---
route('GET', '/api/lists', async ({ env }) => {
  const rows = (await env.DB.prepare('SELECT id, kind, name FROM lists ORDER BY id').all()).results;
  return { shop: rows.filter((r) => r.kind === 'shop'), todo: rows.filter((r) => r.kind === 'todo') };
});
route('POST', '/api/lists', async ({ env, body }) => {
  const kind = body.kind;
  const name = str(body.name, 40);
  if (!['shop', 'todo'].includes(kind) || !name) throw new HttpError(400, 'Name required');
  const r = await env.DB.prepare('INSERT INTO lists (kind, name, created_at) VALUES (?,?,?)').bind(kind, name, now()).run();
  return { id: r.meta.last_row_id };
});
route('PATCH', '/api/lists/:id', async ({ env, params, body }) => {
  const name = str(body.name, 40);
  if (!name) throw new HttpError(400, 'Name required');
  await env.DB.prepare('UPDATE lists SET name=? WHERE id=?').bind(name, params.id).run();
  return { ok: true };
});
route('DELETE', '/api/lists/:id', async ({ env, params }) => {
  const l = await env.DB.prepare('SELECT * FROM lists WHERE id=?').bind(params.id).first();
  if (!l) throw new HttpError(404, 'Not found');
  const n = (await env.DB.prepare('SELECT COUNT(*) c FROM lists WHERE kind=?').bind(l.kind).first()).c;
  if (n <= 1) throw new HttpError(400, 'Keep at least one list.');
  const table = l.kind === 'shop' ? 'shop_items' : 'todos';
  const gone = l.kind === 'shop' ? (await env.DB.prepare('SELECT photo_key FROM shop_items WHERE list_id=? AND photo_key IS NOT NULL').bind(l.id).all()).results : [];
  await env.DB.batch([
    env.DB.prepare(`DELETE FROM ${table} WHERE list_id=?`).bind(l.id),
    env.DB.prepare('DELETE FROM lists WHERE id=?').bind(l.id),
  ]);
  await deletePhotos(env, gone.map((r) => r.photo_key));
  return { ok: true };
});

// --- shopping ---
route('GET', '/api/shop/:listId', async ({ env, params }) => ({
  items: (
    await env.DB.prepare('SELECT * FROM shop_items WHERE list_id=? ORDER BY checked, name COLLATE NOCASE').bind(params.listId).all()
  ).results,
}));
route('POST', '/api/shop', async ({ env, user, body }) => {
  const name = str(body.name, 120);
  if (!name || !intOrNull(body.list_id)) throw new HttpError(400, 'Name required');
  const t = now();
  const photo = str(body.photo_key, 60);
  if (photo && !/^[a-f0-9-]{36}\.(jpg|png|webp)$/.test(photo)) throw new HttpError(400, 'Bad photo');
  const r = await env.DB.prepare(
    'INSERT INTO shop_items (list_id, name, qty, staple, photo_key, added_by, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)'
  )
    .bind(intOrNull(body.list_id), name, str(body.qty, 30), bool01(body.staple), photo, user.id, t, t)
    .run();
  return { id: r.meta.last_row_id };
});
route('PATCH', '/api/shop/:id', async ({ env, user, params, body }) => {
  const f = { updated_at: now() };
  if ('name' in body) {
    f.name = str(body.name, 120);
    if (!f.name) throw new HttpError(400, 'Name required');
  }
  if ('qty' in body) f.qty = str(body.qty, 30);
  if ('staple' in body) f.staple = bool01(body.staple);
  if ('notes' in body) f.notes = str(body.notes, 500);
  if ('icon' in body) f.icon = typeof body.icon === 'string' && /^[a-z0-9-]{1,30}$/.test(body.icon) ? body.icon : null;
  if ('checked' in body) {
    f.checked = bool01(body.checked);
    f.checked_by = body.checked ? user.id : null;
  }
  const u = buildUpdate('shop_items', params.id, f);
  await env.DB.prepare(u.sql).bind(...u.args).run();
  return { ok: true };
});
route('DELETE', '/api/shop/:id', async ({ env, params }) => {
  const row = await env.DB.prepare('SELECT photo_key FROM shop_items WHERE id=?').bind(params.id).first();
  await env.DB.prepare('DELETE FROM shop_items WHERE id=?').bind(params.id).run();
  if (row?.photo_key) await deletePhotos(env, [row.photo_key]);
  return { ok: true };
});
route('POST', '/api/lists/:id/clear-checked', async ({ env, params }) => {
  const gone = (await env.DB.prepare('SELECT photo_key FROM shop_items WHERE list_id=? AND checked=1 AND staple=0 AND photo_key IS NOT NULL').bind(params.id).all()).results;
  await env.DB.batch([
    env.DB.prepare('DELETE FROM shop_items WHERE list_id=? AND checked=1 AND staple=0').bind(params.id),
    env.DB.prepare('UPDATE shop_items SET checked=0, checked_by=NULL, updated_at=? WHERE list_id=? AND checked=1 AND staple=1').bind(now(), params.id),
  ]);
  await deletePhotos(env, gone.map((r) => r.photo_key));
  return { ok: true };
});

route('POST', '/api/shop/scan', async ({ env, request }) => {
  const mediaType = (request.headers.get('content-type') || '').split(';')[0];
  const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[mediaType];
  if (!ext) throw new HttpError(400, 'Send a JPEG, PNG or WebP image.');
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (!bytes.length) throw new HttpError(400, 'Empty image.');
  if (bytes.length > 6 * 1024 * 1024) throw new HttpError(413, 'Image too large.');
  let read = null;
  let warning = null;
  if (!env.ANTHROPIC_API_KEY) {
    warning = 'Photo reading is not set up yet (no Anthropic key on the server). Type the name.';
  } else {
    try {
      read = cleanShopScan(await askJson(env, bytes, mediaType, SHOP_SYSTEM, 'What is this product? Give the short shopping-list name.'));
    } catch (e) {
      console.error('shop scan failed', e.message);
      warning = `Couldn't read the photo (${e.message}). Type the name.`;
    }
  }
  let name = read?.name || null;
  let note = read?.note || null;
  let photo_key = null;
  let borrowed = false;
  const save = async (b, type) => {
    const key = `${crypto.randomUUID()}.${{ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[type]}`;
    await env.PHOTOS.put('labels/' + key, b, { httpMetadata: { contentType: type } });
    return key;
  };
  if (read && read.barcodeShot) {
    // barcode photo: never keep it. Borrow the real product picture instead (or show none).
    const found = read.barcode ? await lookupBarcode(env, read.barcode) : null;
    if (found?.image) {
      photo_key = await save(found.image.bytes, found.image.type);
      borrowed = true;
    }
    if (found?.name && !name) name = found.name;
    if (!photo_key) warning = (warning ? warning + ' ' : '') + "Couldn't find a picture for that barcode. Added the name only.";
    if (!name && !warning) warning = "Couldn't tell what that is. Type the name.";
  } else {
    photo_key = await save(bytes, mediaType); // you photographed the product itself: keep your photo
  }
  return { name, note, photo_key, borrowed, warning };
});

// --- to-dos ---
route('GET', '/api/todos/:listId', async ({ env, params }) => ({
  items: (
    await env.DB.prepare('SELECT * FROM todos WHERE list_id=? ORDER BY done, due IS NULL, due, created_at DESC').bind(params.listId).all()
  ).results,
}));
route('POST', '/api/todos', async ({ env, user, body }) => {
  const title = str(body.title, 160);
  if (!title || !intOrNull(body.list_id)) throw new HttpError(400, 'Title required');
  const r = await env.DB.prepare(
    'INSERT INTO todos (list_id, title, notes, assigned_to, due, repeat_days, added_by, created_at) VALUES (?,?,?,?,?,?,?,?)'
  )
    .bind(
      intOrNull(body.list_id),
      title,
      str(body.notes, 1000),
      intOrNull(body.assigned_to),
      isDate(body.due) ? body.due : null,
      intOrNull(body.repeat_days),
      user.id,
      now()
    )
    .run();
  return { id: r.meta.last_row_id };
});
route('PATCH', '/api/todos/:id', async ({ env, user, params, body }) => {
  const cur = await env.DB.prepare('SELECT * FROM todos WHERE id=?').bind(params.id).first();
  if (!cur) throw new HttpError(404, 'Not found');
  const f = {};
  if ('title' in body) {
    f.title = str(body.title, 160);
    if (!f.title) throw new HttpError(400, 'Title required');
  }
  if ('notes' in body) f.notes = str(body.notes, 1000);
  if ('assigned_to' in body) f.assigned_to = intOrNull(body.assigned_to);
  if ('due' in body) f.due = isDate(body.due) ? body.due : null;
  if ('repeat_days' in body) f.repeat_days = intOrNull(body.repeat_days);
  const stmts = [];
  if ('done' in body) {
    f.done = bool01(body.done);
    f.done_by = body.done ? user.id : null;
    f.done_at = body.done ? now() : null;
    if (body.done && !cur.done && cur.repeat_days > 0) {
      const today = isDate(body.today) ? body.today : new Date().toISOString().slice(0, 10);
      const base = cur.due && cur.due > today ? cur.due : today;
      stmts.push(
        env.DB.prepare(
          'INSERT INTO todos (list_id, title, notes, assigned_to, due, repeat_days, added_by, created_at) VALUES (?,?,?,?,?,?,?,?)'
        ).bind(cur.list_id, cur.title, cur.notes, cur.assigned_to, addDays(base, cur.repeat_days), cur.repeat_days, cur.added_by, now())
      );
    }
  }
  const u = buildUpdate('todos', params.id, f);
  await env.DB.batch([env.DB.prepare(u.sql).bind(...u.args), ...stmts]);
  return { ok: true };
});
route('DELETE', '/api/todos/:id', async ({ env, params }) => {
  await env.DB.prepare('DELETE FROM todos WHERE id=?').bind(params.id).run();
  return { ok: true };
});
route('POST', '/api/lists/:id/clear-done', async ({ env, params }) => {
  await env.DB.prepare('DELETE FROM todos WHERE list_id=? AND done=1').bind(params.id).run();
  return { ok: true };
});

// --- wines ---
route('GET', '/api/wines', async ({ env }) => ({ wines: await loadWines(env) }));

route('POST', '/api/wines', async ({ env, user, body }) => {
  const f = wineFields(body);
  if (!f.name) throw new HttpError(400, 'Name is required');
  const photo = str(body.photo_key, 60);
  if (photo && !/^[a-f0-9-]{36}\.(jpg|png|webp)$/.test(photo)) throw new HttpError(400, 'Bad photo');
  const t = now();
  const r = await env.DB.prepare(
    `INSERT INTO wines (category,name,producer,varietal,vintage,region,country,style,abv,price,store,notes,photo_key,status,added_by,created_at,updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
  )
    .bind(f.category, f.name, f.producer, f.varietal, f.vintage, f.region, f.country, f.style, f.abv, f.price, f.store, f.notes, photo, f.status, user.id, t, t)
    .run();
  const id = r.meta.last_row_id;
  if (body.rating) await setRating(env, id, user.id, body.rating, body.rating_note);
  return { id };
});

route('PATCH', '/api/wines/:id', async ({ env, params, body }) => {
  const f = wineFields(body, true);
  f.updated_at = now();
  const u = buildUpdate('wines', params.id, f);
  await env.DB.prepare(u.sql).bind(...u.args).run();
  return { ok: true };
});

route('DELETE', '/api/wines/:id', async ({ env, params }) => {
  const w = await env.DB.prepare('SELECT photo_key FROM wines WHERE id=?').bind(params.id).first();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM ratings WHERE wine_id=?').bind(params.id),
    env.DB.prepare('DELETE FROM wines WHERE id=?').bind(params.id),
  ]);
  if (w?.photo_key) await env.PHOTOS.delete('labels/' + w.photo_key);
  return { ok: true };
});

route('PUT', '/api/wines/:id/rating', async ({ env, user, params, body }) => {
  const w = await env.DB.prepare('SELECT id FROM wines WHERE id=?').bind(params.id).first();
  if (!w) throw new HttpError(404, 'Not found');
  await setRating(env, w.id, user.id, body.rating || null, body.note);
  return { ok: true };
});

route('POST', '/api/wines/scan', async ({ env, request }) => {
  const mediaType = (request.headers.get('content-type') || '').split(';')[0];
  const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[mediaType];
  if (!ext) throw new HttpError(400, 'Send a JPEG, PNG or WebP image.');
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (!bytes.length) throw new HttpError(400, 'Empty image.');
  if (bytes.length > 6 * 1024 * 1024) throw new HttpError(413, 'Image too large.');
  const photo_key = `${crypto.randomUUID()}.${ext}`;
  await env.PHOTOS.put('labels/' + photo_key, bytes, { httpMetadata: { contentType: mediaType } });
  let draft = {};
  let warning = null;
  if (!env.ANTHROPIC_API_KEY) {
    warning = 'Label reading is not set up yet (no Anthropic key on the server). Fill in the details by hand.';
  } else {
    try {
      draft = await readLabel(env, bytes, mediaType);
    } catch (e) {
      console.error('label read failed', e.message);
      warning = `Couldn't read the label (${e.message}). Fill in the details by hand.`;
    }
  }
  const matches = draft.name ? findMatches(draft, await loadWines(env)) : [];
  return { photo_key, draft, matches, warning };
});

route('DELETE', '/api/photo/:id', async ({ env, params }) => {
  if (!/^[a-f0-9-]{36}\.(jpg|png|webp)$/.test(params.id)) throw new HttpError(404, 'Not found');
  const used =
    (await env.DB.prepare('SELECT COUNT(*) c FROM shop_items WHERE photo_key=?').bind(params.id).first()).c +
    (await env.DB.prepare('SELECT COUNT(*) c FROM wines WHERE photo_key=?').bind(params.id).first()).c;
  if (!used) await env.PHOTOS.delete('labels/' + params.id); // only photos not attached to anything
  return { ok: true, deleted: !used };
});

route('GET', '/api/photo/:id', async ({ env, params }) => {
  if (!/^[a-f0-9-]{36}\.(jpg|png|webp)$/.test(params.id)) throw new HttpError(404, 'Not found');
  const obj = await env.PHOTOS.get('labels/' + params.id);
  if (!obj) throw new HttpError(404, 'Not found');
  return new Response(obj.body, {
    headers: {
      'content-type': obj.httpMetadata?.contentType || 'image/jpeg',
      'cache-control': 'private, max-age=31536000, immutable',
    },
  });
});

// ---------- entry ----------
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    try {
      if (request.method !== 'GET') {
        const origin = request.headers.get('origin');
        if (origin && new URL(origin).host !== url.host) throw new HttpError(403, 'Bad origin');
      }
      const path = url.pathname.replace(/\/+$/, '');
      let found = null;
      let pathMatched = false;
      for (const r of routes) {
        const params = matchPath(r.pattern, path);
        if (!params) continue;
        pathMatched = true;
        if (r.method === request.method) {
          found = { r, params };
          break;
        }
      }
      if (!found) throw new HttpError(pathMatched ? 405 : 404, 'Not found');
      const user = await getUser(request, env);
      if (!found.r.public && !user) throw new HttpError(401, 'Not signed in');
      let cache;
      const ctx = {
        env, request, url, user, params: found.params,
        get body() {
          return cache ?? (cache = {});
        },
      };
      if (request.method !== 'GET' && request.method !== 'DELETE' && !path.endsWith('/scan')) {
        try {
          cache = await request.json();
        } catch {
          cache = {};
        }
        if (cache === null || typeof cache !== 'object') cache = {};
      }
      const out = await found.r.handler(ctx);
      if (out && out.cookie) return json(out.data, 200, { 'set-cookie': out.cookie });
      if (out instanceof Response) return out;
      return json(out);
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message }, e.status);
      console.error(e);
      return json({ error: 'Server error' }, 500);
    }
  },
};
