// Cork & Cart - Cloudflare Worker API (v0.1.0)
// Static frontend is served from /public by the assets binding; this Worker only handles /api/*.

import { buildPushPayload } from '@block65/webcrypto-web-push';

const VERSION = '1.9.0';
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

async function callAnthropicImages(env, images, withEffort, system, userText, maxTokens = 2048) {
  const body = {
    model: env.ANTHROPIC_MODEL || 'claude-haiku-5-5',
    max_tokens: maxTokens,
    system,
    messages: [
      {
        role: 'user',
        content: [
          ...images.map((im) => ({ type: 'image', source: { type: 'base64', media_type: im.type, data: toBase64(im.bytes) } })),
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

async function askJsonImages(env, images, system, userText, maxTokens) {
  let res = await callAnthropicImages(env, images, true, system, userText, maxTokens);
  if (res.status === 400) res = await callAnthropicImages(env, images, false, system, userText, maxTokens); // retry without optional effort param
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
const askJson = (env, bytes, mediaType, system, userText) => askJsonImages(env, [{ bytes, type: mediaType }], system, userText);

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
      return { name: str(j.product.product_name || j.product.generic_name, 40), image }; // real product name first; the generic category word (e.g. "Pickles") only as a last resort
    } catch (e) {
      console.error('barcode lookup failed', e.message);
    }
  }
  return null;
}

const PHOTO_RE = /^[a-f0-9-]{36}\.(jpg|png|webp)$/;
// delete a stored photo only if no shopping item, wine or recipe still points at it
async function photoInUse(env, key) {
  const n =
    (await env.DB.prepare('SELECT COUNT(*) c FROM shop_items WHERE photo_key=?').bind(key).first()).c +
    (await env.DB.prepare('SELECT COUNT(*) c FROM wines WHERE photo_key=?').bind(key).first()).c +
    (await env.DB.prepare("SELECT COUNT(*) c FROM recipes WHERE photos LIKE ?").bind('%' + key + '%').first()).c;
  return n > 0;
}
async function deleteIfUnused(env, key) {
  if (!PHOTO_RE.test(key) || (await photoInUse(env, key))) return false;
  await env.PHOTOS.delete('labels/' + key);
  return true;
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
    if (f.checked) f.later = 0; // in the cart, so no longer saved for later
  }
  if ('later' in body) {
    f.later = bool01(body.later);
    if (f.later) { f.checked = 0; f.checked_by = null; }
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
route('POST', '/api/lists/:id/bring-back', async ({ env, params }) => {
  const r = await env.DB.prepare('UPDATE shop_items SET later=0, updated_at=? WHERE list_id=? AND later=1').bind(now(), params.id).run();
  return { moved: r.meta.changes || 0 };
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
    if (!name && found?.image && env.ANTHROPIC_API_KEY) {
      try { // the borrowed picture is a clear front-of-pack shot, so let Claude read the name off it
        name = cleanShopScan(await askJson(env, found.image.bytes, found.image.type, SHOP_SYSTEM, 'What is this product? Give the short shopping-list name.')).name || null;
      } catch (e) {
        console.error('naming from borrowed picture failed', e.message);
      }
    }
    if (found?.name && !name) name = found.name;
    if (!photo_key) warning = (warning ? warning + ' ' : '') + "Couldn't find a picture for that barcode. Added the name only.";
    if (!name && !warning) warning = "Couldn't tell what that is. Type the name.";
  } else {
    photo_key = await save(bytes, mediaType); // you photographed the product itself: keep your photo
  }
  return { name, note, photo_key, borrowed, warning };
});


// ---------- recipes ----------
const RECIPE_SYSTEM = `You turn screenshots and/or pasted text (for example a social media caption or comment) of ONE recipe into structured data. Screenshots are consecutive parts of the same recipe, in order.
Reply with ONLY one JSON object, no prose, no code fences:
{"title":string|null,"description":string|null,"ingredients":[string],"steps":[string],"servings":string|null,"note":string|null}
Rules:
- ingredients: copy each ingredient exactly as written (quantity and item), one per array entry. Combine all the sources without repeats.
- steps: the method in order, one step per entry, without step numbers. Keep each step faithful to the text.
- Ignore everything that is not part of the recipe: hashtags, emojis, @mentions, "follow me", "link in bio", ads, sponsor text, comments about the video. Remove emoji and bullet symbols from the lines you keep.
- Never invent ingredients or steps. If the recipe looks cut off or incomplete, return what is available and say so in note.
- title: the recipe's name (short). description: one short sentence at most, or null.
- If there is no recipe in the input, return empty arrays, a null title, and a short note.
- At most 80 ingredients and 60 steps.`;

function decodeEntities(s) {
  return String(s).replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (m, e) => {
    const k = e.toLowerCase();
    if (k === 'amp') return '&';
    if (k === 'lt') return '<';
    if (k === 'gt') return '>';
    if (k === 'quot') return '"';
    if (k === 'apos') return "'";
    if (k === 'nbsp') return ' ';
    const n = k[1] === 'x' ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10);
    return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m;
  });
}
const cleanText = (s) => decodeEntities(String(s ?? '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

function metaContent(html, prop) {
  const a = html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]*?content=["']([^"']*)["']`, 'i'));
  if (a) return decodeEntities(a[1]);
  const b = html.match(new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*?(?:property|name)=["']${prop}["']`, 'i'));
  return b ? decodeEntities(b[1]) : null;
}
function findRecipeNode(node) {
  if (!node || typeof node !== 'object') return null;
  if (Array.isArray(node)) {
    for (const n of node) {
      const r = findRecipeNode(n);
      if (r) return r;
    }
    return null;
  }
  const t = node['@type'];
  if ((Array.isArray(t) ? t : [t]).includes('Recipe')) return node;
  return node['@graph'] ? findRecipeNode(node['@graph']) : null;
}
function flatInstructions(x) {
  if (!x) return [];
  if (typeof x === 'string') return x.split(/\n+/).map(cleanText).filter(Boolean);
  if (Array.isArray(x)) return x.flatMap(flatInstructions);
  if (typeof x === 'object') {
    if (x.itemListElement) return flatInstructions(x.itemListElement);
    if (x.text) return flatInstructions(x.text);
    if (x.name) return [cleanText(x.name)];
  }
  return [];
}
function imageUrlOf(img) {
  if (!img) return null;
  if (typeof img === 'string') return img;
  if (Array.isArray(img)) return imageUrlOf(img[0]);
  return typeof img === 'object' ? img.url || null : null;
}
function parsePage(html, pageUrl) {
  let node = null;
  for (const m of html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      node = findRecipeNode(JSON.parse(m[1].trim()));
      if (node) break;
    } catch {}
  }
  const host = new URL(pageUrl).hostname.replace(/^www\./, '');
  const out = {
    title: str(cleanText(node?.name || metaContent(html, 'og:title') || (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || ''), 120),
    description: str(cleanText(node?.description || metaContent(html, 'og:description') || ''), 300),
    ingredients: (node?.recipeIngredient || []).map(cleanText).filter(Boolean).slice(0, 80),
    steps: flatInstructions(node?.recipeInstructions).slice(0, 60),
    servings: str(cleanText(Array.isArray(node?.recipeYield) ? node.recipeYield[0] : node?.recipeYield || ''), 40),
    image: null,
    site: str(cleanText(metaContent(html, 'og:site_name') || host), 60),
    isRecipe: !!node,
  };
  const img = imageUrlOf(node?.image) || metaContent(html, 'og:image');
  if (img) {
    try {
      out.image = new URL(img, pageUrl).toString();
    } catch {}
  }
  return out;
}
function normalizeUrl(u) {
  const s = str(u, 500);
  if (!s) return null;
  try {
    const x = new URL(/^https?:\/\//i.test(s) ? s : 'https://' + s);
    return x.protocol === 'http:' || x.protocol === 'https:' ? x.toString() : null;
  } catch {
    return null;
  }
}
const FETCH_UA = 'Mozilla/5.0 (compatible; CorkCart/0.1; private household app)';
async function fetchPage(url) {
  const r = await fetch(url, { headers: { 'user-agent': FETCH_UA, accept: 'text/html,application/xhtml+xml' }, redirect: 'follow', signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`site answered ${r.status}`);
  const buf = new Uint8Array(await r.arrayBuffer());
  return { html: new TextDecoder().decode(buf.subarray(0, 2_500_000)), url: r.url || url };
}
async function storeRemoteImage(env, url) {
  try {
    const r = await fetch(url, { headers: { 'user-agent': FETCH_UA }, signal: AbortSignal.timeout(8000) });
    const type = (r.headers.get('content-type') || '').split(';')[0];
    if (!r.ok || !['image/jpeg', 'image/png', 'image/webp'].includes(type)) return null;
    const bytes = new Uint8Array(await r.arrayBuffer());
    if (!bytes.length || bytes.length > 4 * 1024 * 1024) return null;
    const key = `${crypto.randomUUID()}.${{ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[type]}`;
    await env.PHOTOS.put('labels/' + key, bytes, { httpMetadata: { contentType: type } });
    return key;
  } catch (e) {
    console.error('remote image failed', e.message);
    return null;
  }
}
const strList = (v, maxItems, maxLen) => (Array.isArray(v) ? v : []).map((x) => str(x, maxLen)).filter(Boolean).slice(0, maxItems);
const photoList = (v) => (Array.isArray(v) ? v : []).filter((k) => typeof k === 'string' && PHOTO_RE.test(k)).slice(0, 12);
const jparse = (s) => {
  try {
    const v = JSON.parse(s);
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
};


// ---------- recipe tags (search words) ----------
const TAG_SYSTEM = `You label recipes with short tags for searching a household recipe collection.
Reply with ONLY one JSON object, no prose, no code fences: {"tags":[string]}
Rules: 3 to 8 tags, each 1 or 2 lowercase words. Cover the main ingredient(s) (for example steak, shrimp, chicken, pasta, rice), ALSO the broader category when it applies (salmon or tuna: also fish and seafood; shrimp or crab: also shellfish and seafood; beef, pork or lamb: also meat; chicken or turkey: also poultry), the cuisine if clear (for example italian, mexican, tex-mex), the meal type (for example dinner, breakfast, dessert, soup, snack, side) and a method if it matters (for example one-pan, grill, slow cooker). Use plain common words.`;
const cleanTags = (v) => [...new Set((Array.isArray(v) ? v : typeof v === 'string' ? v.split(',') : []).map((x) => String(x || '').toLowerCase().replace(/[^a-z0-9 -]+/g, ' ').replace(/\s+/g, ' ').trim()).filter((x) => x && x.length <= 24))].slice(0, 10);
async function makeTags(env, title, ingredients, notes) {
  if (!env.ANTHROPIC_API_KEY) return [];
  try {
    const j = await askJsonImages(env, [], TAG_SYSTEM, `Recipe: ${title}\nIngredients:\n${ingredients.slice(0, 25).join('\n')}\nNotes: ${notes || ''}`.slice(0, 3000), 400);
    return cleanTags(j.tags);
  } catch (e) {
    console.error('tagging failed', e.message);
    return [];
  }
}

route('POST', '/api/recipes/photo', async ({ env, request }) => {
  const mediaType = (request.headers.get('content-type') || '').split(';')[0];
  const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[mediaType];
  if (!ext) throw new HttpError(400, 'Send a JPEG, PNG or WebP image.');
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (!bytes.length) throw new HttpError(400, 'Empty image.');
  if (bytes.length > 6 * 1024 * 1024) throw new HttpError(413, 'Image too large.');
  const key = `${crypto.randomUUID()}.${ext}`;
  await env.PHOTOS.put('labels/' + key, bytes, { httpMetadata: { contentType: mediaType } });
  return { key };
});

route('POST', '/api/recipes/read', async ({ env, body }) => {
  const url = normalizeUrl(body.url);
  const keys = photoList(body.photos).slice(0, 8);
  const pasted = str(body.text, 8000);
  if (!url && !keys.length && !pasted) throw new HttpError(400, 'Add a link, a screenshot, or paste the caption.');
  let draft = { title: null, description: null, ingredients: [], steps: [], servings: null };
  let source = url ? { url, name: new URL(url).hostname.replace(/^www\./, '') } : null;
  let linkPhoto = null;
  const warnings = [];
  if (url) {
    try {
      const page = await fetchPage(url);
      const p = parsePage(page.html, page.url);
      source = { url, name: p.site };
      if (p.title || p.ingredients.length) draft = { title: p.title, description: p.description, ingredients: p.ingredients, steps: p.steps, servings: p.servings };
      if (p.image) linkPhoto = await storeRemoteImage(env, p.image);
      if (!p.isRecipe) warnings.push("That page didn't have a readable recipe" + (keys.length ? '.' : ', so only the title and picture came through. Add screenshots or type it in.'));
    } catch (e) {
      console.error('recipe link failed', e.message);
      warnings.push("Couldn't read that link (sites like Facebook and Instagram usually block this)." + (keys.length ? '' : ' Add screenshots or type it in.'));
    }
  }
  if (keys.length || pasted) {
    if (!env.ANTHROPIC_API_KEY) {
      warnings.push('Reading screenshots and pasted text is not set up yet (no Anthropic key on the server).');
    } else {
      try {
        const images = [];
        for (const k of keys) {
          const obj = await env.PHOTOS.get('labels/' + k);
          if (!obj) continue;
          images.push({ bytes: new Uint8Array(await obj.arrayBuffer()), type: obj.httpMetadata?.contentType || 'image/jpeg' });
        }
        const intro = images.length ? `Read this recipe. There ${images.length === 1 ? 'is 1 image' : `are ${images.length} images`}.` : 'Read this recipe from the pasted text.';
        const j = await askJsonImages(env, images, RECIPE_SYSTEM, pasted ? `${intro}\n\nPasted text:\n${pasted}` : intro, 4096);
        const ing = strList(j.ingredients, 80, 200);
        const steps = strList(j.steps, 60, 1000);
        if (ing.length || steps.length) {
          draft = { title: draft.title || str(j.title, 120), description: draft.description || str(j.description, 300), ingredients: ing.length ? ing : draft.ingredients, steps: steps.length ? steps : draft.steps, servings: draft.servings || str(j.servings, 40) };
        } else {
          draft.title = draft.title || str(j.title, 120);
        }
        if (j.note) warnings.push(String(j.note).slice(0, 200));
      } catch (e) {
        console.error('recipe read failed', e.message);
        warnings.push(`Couldn't read that (${e.message}). You can type the recipe in.`);
      }
    }
  }
  return { draft, source, link_photo: linkPhoto, warning: warnings.join(' ') || null };
});

const recipeKind = (v) => (v === 'bbq' ? 'bbq' : 'kitchen'); // the two Recipes sections
route('GET', '/api/recipes', async ({ env }) => ({
  recipes: (await env.DB.prepare('SELECT id, title, source_url, source_name, ingredients, notes, tags, photos, added_by, updated_at, starred, kind FROM recipes ORDER BY starred DESC, updated_at DESC').all()).results.map((r) => {
    const ing = jparse(r.ingredients);
    const tags = jparse(r.tags);
    return {
      id: r.id, title: r.title, source_url: r.source_url, source_name: r.source_name, added_by: r.added_by, updated_at: r.updated_at,
      cover: jparse(r.photos)[0] || null, ing_count: ing.length, tags, starred: r.starred ? 1 : 0, kind: r.kind,
      text: `${r.title} ${tags.join(' ')} ${ing.join(' ')} ${r.notes || ''} ${r.source_name || ''}`.toLowerCase().slice(0, 4000), // for the broad search
    };
  }),
}));
route('POST', '/api/recipes/tag-missing', async ({ env }) => {
  // old recipes saved before tags existed: tag a few at a time
  const rows = (await env.DB.prepare("SELECT id, title, ingredients, notes FROM recipes WHERE tags='[]' ORDER BY updated_at DESC LIMIT 5").all()).results;
  let done = 0;
  for (const r of rows) {
    const tags = await makeTags(env, r.title, jparse(r.ingredients), r.notes);
    if (tags.length) {
      await env.DB.prepare('UPDATE recipes SET tags=? WHERE id=?').bind(JSON.stringify(tags), r.id).run(); // keeps the recipe's place in the list
      done++;
    }
  }
  return { tagged: done, remaining: Math.max(0, rows.length - done) };
});
route('GET', '/api/recipes/:id', async ({ env, params }) => {
  const r = await env.DB.prepare('SELECT * FROM recipes WHERE id=?').bind(params.id).first();
  if (!r) throw new HttpError(404, 'Not found');
  return { recipe: { ...r, ingredients: jparse(r.ingredients), steps: jparse(r.steps), photos: jparse(r.photos), tags: jparse(r.tags), suggestions: jobj(r.suggestions) } };
});
route('POST', '/api/recipes', async ({ env, user, body }) => {
  const title = str(body.title, 120);
  if (!title) throw new HttpError(400, 'Give the recipe a name.');
  const t = now();
  const ingList = strList(body.ingredients, 80, 200);
  let tags = cleanTags(body.tags);
  if (!tags.length) tags = await makeTags(env, title, ingList, str(body.notes, 600));
  const r = await env.DB.prepare(
    'INSERT INTO recipes (title, source_url, source_name, description, ingredients, steps, notes, photos, suggestions, added_by, created_at, updated_at, tags, kind) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)'
  )
    .bind(title, normalizeUrl(body.source_url), str(body.source_name, 60), str(body.description, 300), JSON.stringify(strList(body.ingredients, 80, 200)), JSON.stringify(strList(body.steps, 60, 1000)), str(body.notes, 4000), JSON.stringify(photoList(body.photos)), (() => { const s = cleanSuggestions(body.suggestions); return s ? JSON.stringify(s) : null; })(), user.id, t, t, JSON.stringify(tags), recipeKind(body.kind))
    .run();
  return { id: r.meta.last_row_id };
});
route('PATCH', '/api/recipes/:id', async ({ env, params, body }) => {
  const cur = await env.DB.prepare('SELECT photos FROM recipes WHERE id=?').bind(params.id).first();
  if (!cur) throw new HttpError(404, 'Not found');
  const onlyStar = Object.keys(body).length === 1 && 'starred' in body;
  const f = onlyStar ? {} : { updated_at: now() }; // starring should not change the recipe's edited time
  if ('starred' in body) f.starred = bool01(body.starred);
  if ('title' in body) {
    f.title = str(body.title, 120);
    if (!f.title) throw new HttpError(400, 'Give the recipe a name.');
  }
  if ('source_url' in body) f.source_url = normalizeUrl(body.source_url);
  if ('description' in body) f.description = str(body.description, 300);
  if ('notes' in body) f.notes = str(body.notes, 4000);
  if ('kind' in body) f.kind = recipeKind(body.kind);
  if ('tags' in body) {
    let tags = cleanTags(body.tags);
    if (!tags.length) { // empty means "suggest some"
      const row = await env.DB.prepare('SELECT title, ingredients, notes FROM recipes WHERE id=?').bind(params.id).first();
      const ing = 'ingredients' in body ? strList(body.ingredients, 80, 200) : jparse(row.ingredients);
      tags = await makeTags(env, f.title || row.title, ing, 'notes' in body ? str(body.notes, 600) : row.notes);
    }
    f.tags = JSON.stringify(tags);
  }
  if ('suggestions' in body) {
    const s = cleanSuggestions(body.suggestions);
    f.suggestions = s ? JSON.stringify(s) : null; // null clears the saved results
  }
  if ('ingredients' in body) f.ingredients = JSON.stringify(strList(body.ingredients, 80, 200));
  if ('steps' in body) f.steps = JSON.stringify(strList(body.steps, 60, 1000));
  let removed = [];
  if ('photos' in body) {
    const next = photoList(body.photos);
    f.photos = JSON.stringify(next);
    removed = jparse(cur.photos).filter((k) => !next.includes(k));
  }
  const u = buildUpdate('recipes', params.id, f);
  await env.DB.prepare(u.sql).bind(...u.args).run();
  for (const k of removed) await deleteIfUnused(env, k);
  return { ok: true };
});
route('DELETE', '/api/recipes/:id', async ({ env, params }) => {
  const r = await env.DB.prepare('SELECT photos FROM recipes WHERE id=?').bind(params.id).first();
  await env.DB.prepare('DELETE FROM recipes WHERE id=?').bind(params.id).run();
  for (const k of jparse(r?.photos)) await deleteIfUnused(env, k);
  return { ok: true };
});
route('POST', '/api/shop/bulk', async ({ env, user, body }) => {
  const listId = intOrNull(body.list_id);
  const items = (Array.isArray(body.items) ? body.items : []).map((i) => ({ name: str(i?.name, 120), qty: str(i?.qty, 30), notes: str(i?.notes, 500) })).filter((i) => i.name).slice(0, 80);
  if (!listId || !items.length) throw new HttpError(400, 'Nothing to add');
  const t = now();
  const recipe = str(body.recipe_title, 120);
  await env.DB.batch(
    items.map((i) =>
      env.DB.prepare('INSERT INTO shop_items (list_id, name, qty, notes, recipe_title, staple, added_by, created_at, updated_at) VALUES (?,?,?,?,?,0,?,?,?)').bind(listId, i.name, i.qty, i.notes, recipe, user.id, t, t)
    )
  );
  return { added: items.length };
});
// changed your mind about a meal: remove its items that are not in the cart yet
route('POST', '/api/shop/remove-recipe', async ({ env, body }) => {
  const listId = intOrNull(body.list_id);
  const title = str(body.recipe_title, 120);
  if (!listId || !title) throw new HttpError(400, 'Missing recipe');
  const r = await env.DB.prepare('DELETE FROM shop_items WHERE list_id=? AND recipe_title=? AND checked=0').bind(listId, title).run();
  return { removed: r.meta.changes || 0 };
});


// ---------- no list (dislikes) ----------
route('GET', '/api/dislikes', async ({ env }) => ({
  dislikes: (await env.DB.prepare('SELECT id, user_id, item FROM dislikes ORDER BY item COLLATE NOCASE').all()).results,
}));
route('POST', '/api/dislikes', async ({ env, user, body }) => {
  const item = str(body.item, 40);
  if (!item) throw new HttpError(400, 'Type something first.');
  const n = (await env.DB.prepare('SELECT COUNT(*) c FROM dislikes WHERE user_id=?').bind(user.id).first()).c;
  if (n >= 100) throw new HttpError(400, 'That is a long list. Remove a few first.');
  await env.DB.prepare('INSERT OR IGNORE INTO dislikes (user_id, item, created_at) VALUES (?,?,?)').bind(user.id, item, now()).run();
  return { ok: true };
});
route('DELETE', '/api/dislikes/:id', async ({ env, user, params }) => {
  await env.DB.prepare('DELETE FROM dislikes WHERE id=? AND user_id=?').bind(params.id, user.id).run(); // only your own
  return { ok: true };
});

const SWAP_SYSTEM = `You suggest practical ingredient substitutes for a home cook.
Reply with ONLY one JSON object, no prose, no code fences:
{"swaps":[{"name":string,"note":string}]}
Rules:
- Give 3 substitutes for the ingredient that will not be used, best first. They must work in the same dish and be easy to find at a regular grocery store.
- name: a short shopping-list name in Title Case (for example "Greek Yogurt").
- note: at most 12 words on how to use it (amount or technique).
- Never suggest the avoided item itself or a close variant of it.`;
route('POST', '/api/swap', async ({ env, body }) => {
  if (!env.ANTHROPIC_API_KEY) throw new HttpError(503, 'Swap suggestions are not set up yet (no Anthropic key on the server).');
  const line = str(body.item, 200);
  if (!line) throw new HttpError(400, 'Missing ingredient');
  const avoid = strList(body.avoid, 5, 40);
  const recipe = str(body.recipe_title, 120);
  try {
    const j = await askJsonImages(
      env, [], SWAP_SYSTEM,
      `Recipe: ${recipe || 'unknown'}\nIngredient to replace: ${line}\nSomeone in this household does not want: ${avoid.join(', ') || 'this ingredient'}.\nSuggest substitutes.`,
      1024
    );
    const swaps = (Array.isArray(j.swaps) ? j.swaps : []).map((s) => ({ name: str(s?.name, 40), note: str(s?.note, 100) })).filter((s) => s.name).slice(0, 3);
    return { swaps };
  } catch (e) {
    console.error('swap failed', e.message);
    throw new HttpError(502, `Couldn't get suggestions (${e.message}).`);
  }
});


// Is Claude web search switched on for this Anthropic account? (needed for the "find a similar recipe" idea)
route('POST', '/api/diagnose/web-search', async ({ env }) => {
  if (!env.ANTHROPIC_API_KEY) throw new HttpError(503, 'No Anthropic key on the server.');
  const model = env.ANTHROPIC_SEARCH_MODEL || 'claude-sonnet-5-5';
  const attempt = async (type) => {
    const res = await fetch((env.ANTHROPIC_API_URL || 'https://api.anthropic.com') + '/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({
        model,
        max_tokens: 1500,
        tools: [{ type, name: 'web_search', max_uses: 1 }],
        messages: [{ role: 'user', content: 'Use web search once to look up "tomato sauce chicken skillet recipe", then reply with the single word OK.' }],
      }),
    });
    return { status: res.status, j: await res.json().catch(() => ({})) };
  };
  let tool = 'web_search_20260209';
  let r = await attempt(tool);
  if (r.status === 400) {
    tool = 'web_search_20250305'; // older tool version
    r = await attempt(tool);
  }
  const blocks = Array.isArray(r.j.content) ? r.j.content : [];
  const searched = blocks.some((b) => b.type === 'server_tool_use');
  const bad = blocks.find((b) => b.type === 'web_search_tool_result' && b.content && !Array.isArray(b.content) && b.content.error_code);
  let message;
  if (r.status !== 200) message = `Anthropic said ${r.status}: ${String(r.j.error?.message || 'request failed').slice(0, 220)}`;
  else if (bad) message = `Search was blocked (${bad.content.error_code}). Web search is probably not enabled for your account.`;
  else if (!searched) message = 'The request worked, but Claude did not run a search. Try again.';
  else message = 'Web search works.';
  return { ok: r.status === 200 && searched && !bad, model, tool, message };
});


// ---------- find a similar recipe online (Claude web search finds the links; our own reader imports the page) ----------
const FIND_SYSTEM = `You help find a REAL recipe online that is as close as possible to a recipe someone saw in a social post or screenshot, when the full recipe is missing.
Use ALL the clues you are given: the title, caption text, any ingredients or steps already known, notes, the words in the original link, and the screenshots (read any text and look at the dish).
Do NOT search only the dish name. Build specific search queries from the distinctive clues (ingredients mentioned, technique, cuisine or style, unusual touches). Run several different searches if needed.
Choose up to 3 specific recipe pages (not roundup articles, not video-only pages) that show a full ingredient list. Judge honestly how close each one is to the clues: "very close", "close" or "similar". Say which clues matched and what differs. If nothing is close, return fewer candidates and say so in note.
Only return URLs you actually found by searching. Never invent a URL.
Reply with ONLY one JSON object, no prose, no code fences:
{"queries":[string],"candidates":[{"url":string,"title":string,"how_close":"very close|close|similar","matches":[string],"differences":[string]}],"note":string|null}`;

async function askWithSearch(env, images, system, userText) {
  const model = env.ANTHROPIC_SEARCH_MODEL || 'claude-sonnet-5-5';
  let tool = 'web_search_20260209';
  const call = (messages) =>
    fetch((env.ANTHROPIC_API_URL || 'https://api.anthropic.com') + '/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({ model, max_tokens: 6000, system, tools: [{ type: tool, name: 'web_search', max_uses: 5 }], messages }),
    });
  let messages = [{
    role: 'user',
    content: [...images.map((im) => ({ type: 'image', source: { type: 'base64', media_type: im.type, data: toBase64(im.bytes) } })), { type: 'text', text: userText }],
  }];
  for (let turn = 0; turn < 4; turn++) {
    let res = await call(messages);
    if (res.status === 400 && tool === 'web_search_20260209') {
      tool = 'web_search_20250305'; // older tool version
      res = await call(messages);
    }
    if (!res.ok) {
      let detail = '';
      try {
        detail = (await res.json())?.error?.message || '';
      } catch {}
      throw new Error(`Anthropic API ${res.status}${detail ? ': ' + detail.slice(0, 160) : ''}`);
    }
    const data = await res.json();
    if (data.stop_reason === 'pause_turn') { // long search: let it continue
      messages = [...messages, { role: 'assistant', content: data.content }];
      continue;
    }
    return extractJson((data.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('\n'));
  }
  throw new Error('the search took too long');
}


const CLOSE_LABELS = ['very close', 'close', 'similar'];
function cleanSuggestions(x) {
  if (!x || typeof x !== 'object') return null;
  const seen = new Set();
  const candidates = (Array.isArray(x.candidates) ? x.candidates : [])
    .map((c) => ({
      url: normalizeUrl(c?.url), title: str(c?.title, 120), site: str(c?.site, 60), how_close: CLOSE_LABELS.includes(c?.how_close) ? c.how_close : 'similar',
      matches: strList(c?.matches, 5, 120), differences: strList(c?.differences, 5, 120), ingredient_count: intOrNull(c?.ingredient_count) || 0, step_count: intOrNull(c?.step_count) || 0, preview: strList(c?.preview, 5, 120),
    }))
    .filter((c) => c.url && !seen.has(c.url) && seen.add(c.url))
    .slice(0, 100);
  const skipped = (Array.isArray(x.skipped) ? x.skipped : []).map((c) => ({ url: normalizeUrl(c?.url), title: str(c?.title, 120) })).filter((c) => c.url && !seen.has(c.url) && seen.add(c.url)).slice(0, 100);
  if (!candidates.length && !skipped.length) return null;
  return { queries: strList(x.queries, 40, 160), candidates, skipped, note: str(x.note, 300), found_at: num(x.found_at) || now() };
}
const mergeSuggestions = (fresh, old) => cleanSuggestions({
  queries: [...(fresh.queries || []), ...(old?.queries || [])].filter((q, i, a) => a.indexOf(q) === i),
  candidates: [...fresh.candidates, ...(old?.candidates || [])],
  skipped: [...fresh.skipped, ...(old?.skipped || [])],
  note: fresh.note,
  found_at: now(),
});
const jobj = (s) => {
  try {
    const v = JSON.parse(s);
    return v && typeof v === 'object' ? v : null;
  } catch {
    return null;
  }
};

route('POST', '/api/recipes/find', async ({ env, body }) => {
  if (!env.ANTHROPIC_API_KEY) throw new HttpError(503, 'Recipe search is not set up yet (no Anthropic key on the server).');
  const title = str(body.title, 120);
  const clues = [];
  if (title) clues.push(`Title: ${title}`);
  if (str(body.description, 600)) clues.push(`Caption / description: ${str(body.description, 600)}`);
  const ing = strList(body.ingredients, 40, 200);
  const steps = strList(body.steps, 20, 400);
  if (ing.length) clues.push(`Ingredients we already know:\n- ${ing.join('\n- ')}`);
  if (steps.length) clues.push(`Steps we already know:\n- ${steps.join('\n- ')}`);
  if (str(body.notes, 600)) clues.push(`Notes: ${str(body.notes, 600)}`);
  const url = normalizeUrl(body.source_url);
  if (url) {
    const u = new URL(url);
    clues.push(`Original link (it could not be read, but its words may help): ${u.hostname}${decodeURIComponent(u.pathname).slice(0, 200)}`);
  }
  const exclude = [...new Set((Array.isArray(body.exclude) ? body.exclude : []).map(normalizeUrl).filter(Boolean))].slice(0, 20);
  if (exclude.length) clues.push(`Already offered (do NOT return these again; try different search angles and different sites):\n- ${exclude.join('\n- ')}`);
  const images = [];
  for (const k of photoList(body.photos).slice(0, 4)) {
    const obj = await env.PHOTOS.get('labels/' + k);
    if (obj) images.push({ bytes: new Uint8Array(await obj.arrayBuffer()), type: obj.httpMetadata?.contentType || 'image/jpeg' });
  }
  if (!clues.length && !images.length) throw new HttpError(400, 'Add a title, notes or a screenshot first, so there is something to search for.');
  let found;
  try {
    found = await askWithSearch(env, images, FIND_SYSTEM, `Find the closest real recipes online.\n\n${clues.join('\n\n') || '(no text clues; use the screenshots)'}`);
  } catch (e) {
    console.error('recipe find failed', e.message);
    throw new HttpError(502, `Couldn't search (${e.message}).`);
  }
  const seen = new Set();
  const picks = (Array.isArray(found.candidates) ? found.candidates : [])
    .map((c) => ({ url: normalizeUrl(c?.url), title: str(c?.title, 120), how_close: ['very close', 'close', 'similar'].includes(c?.how_close) ? c.how_close : 'similar', matches: strList(c?.matches, 5, 120), differences: strList(c?.differences, 5, 120) }))
    .filter((c) => c.url && !exclude.includes(c.url) && !seen.has(c.url) && seen.add(c.url))
    .slice(0, 3);
  // check each page with our own reader: only keep ones whose recipe we can really import
  const checked = await Promise.allSettled(
    picks.map(async (c) => {
      const page = await fetchPage(c.url);
      const p = parsePage(page.html, page.url);
      if (!p.isRecipe || p.ingredients.length < 3) throw new Error('not importable');
      return { ...c, title: p.title || c.title, site: p.site, ingredient_count: p.ingredients.length, step_count: p.steps.length, preview: p.ingredients.slice(0, 5) };
    })
  );
  const candidates = checked.filter((r) => r.status === 'fulfilled').map((r) => r.value);
  const skipped = picks.filter((c) => !candidates.some((x) => x.url === c.url)).map((c) => ({ url: c.url, title: c.title }));
  const fresh = { queries: strList(found.queries, 6, 160), candidates, skipped, note: str(found.note, 300), found_at: now() };
  // a saved recipe keeps its results (merged with earlier ones) so closing the screen never loses a search you paid for
  const rid = intOrNull(body.recipe_id);
  const row = rid ? await env.DB.prepare('SELECT suggestions FROM recipes WHERE id=?').bind(rid).first() : null;
  if (row) {
    const merged = mergeSuggestions(fresh, jobj(row.suggestions)) || { queries: fresh.queries, candidates: [], skipped: [], note: fresh.note, found_at: fresh.found_at };
    await env.DB.prepare('UPDATE recipes SET suggestions=?, updated_at=updated_at WHERE id=?').bind(JSON.stringify(merged), rid).run();
    return { ...merged, saved: true };
  }
  return { ...fresh, saved: false };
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

// --- calendar ---
const isTime = (s) => typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
function eventFields(body, partial = false) {
  const f = {};
  if (!partial || 'title' in body) {
    f.title = str(body.title, 160);
    if (!f.title) throw new HttpError(400, 'Title required');
  }
  if (!partial || 'date' in body) {
    if (!isDate(body.date)) throw new HttpError(400, 'Date required');
    f.date = body.date;
  }
  if ('end_date' in body) f.end_date = isDate(body.end_date) ? body.end_date : null;
  if ('start_time' in body) f.start_time = isTime(body.start_time) ? body.start_time : null;
  if ('end_time' in body) f.end_time = isTime(body.end_time) ? body.end_time : null;
  if ('notes' in body) f.notes = str(body.notes, 1000);
  return f;
}
route('GET', '/api/events', async ({ env, url }) => {
  const from = url.searchParams.get('from');
  const to = url.searchParams.get('to');
  if (!isDate(from) || !isDate(to)) throw new HttpError(400, 'from and to dates required');
  const rows = (
    await env.DB.prepare('SELECT * FROM events WHERE date <= ? AND COALESCE(end_date, date) >= ? ORDER BY date, start_time IS NULL DESC, start_time, id')
      .bind(to, from)
      .all()
  ).results;
  return { events: rows };
});
route('POST', '/api/events', async ({ env, user, body }) => {
  const f = eventFields(body);
  if (f.end_date && f.end_date < f.date) f.end_date = null;
  const t = now();
  const r = await env.DB.prepare(
    'INSERT INTO events (title, date, end_date, start_time, end_time, notes, added_by, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?)'
  )
    .bind(f.title, f.date, f.end_date ?? null, f.start_time ?? null, f.end_time ?? null, f.notes ?? null, user.id, t, t)
    .run();
  return { id: r.meta.last_row_id };
});
route('PATCH', '/api/events/:id', async ({ env, params, body }) => {
  const cur = await env.DB.prepare('SELECT * FROM events WHERE id=?').bind(params.id).first();
  if (!cur) throw new HttpError(404, 'Not found');
  const f = eventFields(body, true);
  const date = f.date ?? cur.date;
  const end = 'end_date' in f ? f.end_date : cur.end_date;
  if (end && end < date) f.end_date = null;
  f.updated_at = now();
  const u = buildUpdate('events', params.id, f);
  await env.DB.prepare(u.sql).bind(...u.args).run();
  return { ok: true };
});
route('DELETE', '/api/events/:id', async ({ env, params }) => {
  await env.DB.prepare('DELETE FROM events WHERE id=?').bind(params.id).run();
  return { ok: true };
});

// Private subscribe link: a long random token in the URL (no login possible from Google/iPhone Calendar).
async function calToken(env, reset = false) {
  if (!reset) {
    const row = await env.DB.prepare("SELECT value FROM settings WHERE key='cal_token'").first();
    if (row) return row.value;
  }
  const token = randHex(24);
  await env.DB.prepare("INSERT INTO settings (key, value) VALUES ('cal_token', ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value")
    .bind(token)
    .run();
  return token;
}
route('GET', '/api/calendar/link', async ({ env, url }) => ({ url: `${url.origin}/api/cal/${await calToken(env)}.ics` }));
route('POST', '/api/calendar/link/reset', async ({ env, url }) => ({ url: `${url.origin}/api/cal/${await calToken(env, true)}.ics` }));

const icsEsc = (v) => String(v ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
function icsFold(line) {
  const enc = new TextEncoder();
  const out = [];
  let cur = '';
  let bytes = 0;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    if (bytes + n > (out.length ? 74 : 75)) { out.push(cur); cur = ''; bytes = 0; }
    cur += ch;
    bytes += n;
  }
  out.push(cur);
  return out.join('\r\n ');
}
const icsDate = (d) => d.replace(/-/g, '');
const icsTime = (d, t) => `${d.replace(/-/g, '')}T${t.replace(':', '')}00`;
function buildIcs(events) {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Cork & Cart//Calendar//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:Cork & Cart', 'X-PUBLISHED-TTL:PT1H', 'REFRESH-INTERVAL;VALUE=DURATION:PT1H'];
  for (const e of events) {
    lines.push('BEGIN:VEVENT', `UID:ev${e.id}@cork-cart`, `DTSTAMP:${stamp}`);
    if (e.start_time) {
      const endDay = e.end_date || e.date;
      let endTime = e.end_time;
      if (!endTime || (endDay === e.date && endTime <= e.start_time)) {
        // default length 1 hour (capped at 23:59 on the same day)
        const [h, m] = e.start_time.split(':').map(Number);
        endTime = h >= 23 ? '23:59' : `${String(h + 1).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
      }
      lines.push(`DTSTART:${icsTime(e.date, e.start_time)}`, `DTEND:${icsTime(endDay, endTime)}`);
    } else {
      lines.push(`DTSTART;VALUE=DATE:${icsDate(e.date)}`, `DTEND;VALUE=DATE:${icsDate(addDays(e.end_date || e.date, 1))}`);
    }
    lines.push(`SUMMARY:${icsEsc(e.title)}`);
    if (e.notes) lines.push(`DESCRIPTION:${icsEsc(e.notes)}`);
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(icsFold).join('\r\n') + '\r\n';
}
route('GET', '/api/cal/:file', async ({ env, params }) => {
  const m = /^([a-f0-9]{48})\.ics$/.exec(params.file);
  const row = m && (await env.DB.prepare("SELECT value FROM settings WHERE key='cal_token'").first());
  if (!row || row.value !== m[1]) throw new HttpError(404, 'Not found');
  const from = addDays(new Date().toISOString().slice(0, 10), -120); // keep recent history, skip ancient events
  const events = (await env.DB.prepare('SELECT * FROM events WHERE COALESCE(end_date, date) >= ? ORDER BY date, start_time, id').bind(from).all()).results;
  return new Response(buildIcs(events), {
    headers: { 'content-type': 'text/calendar; charset=utf-8', 'cache-control': 'private, max-age=300' },
  });
}, { public: true });

// --- water ---
const WATER_PERIODS = ['morning', 'afternoon', 'evening'];
const WATER_DEFAULT_GOAL = 96;
async function waterGoals(env) {
  const rows = (await env.DB.prepare("SELECT key, value FROM settings WHERE key LIKE 'water_goal:%'").all()).results;
  const users = (await env.DB.prepare('SELECT id FROM users').all()).results;
  const goals = {};
  for (const u of users) goals[u.id] = WATER_DEFAULT_GOAL;
  for (const r of rows) {
    const id = Number(r.key.split(':')[1]);
    const g = parseInt(r.value, 10);
    if (id in goals && g >= 16 && g <= 300) goals[id] = g;
  }
  return goals;
}
route('GET', '/api/water', async ({ env, url }) => {
  const day = url.searchParams.get('day');
  if (!isDate(day)) throw new HttpError(400, 'day required');
  const goals = await waterGoals(env);
  const totals = {};
  for (const id of Object.keys(goals)) totals[id] = { morning: 0, afternoon: 0, evening: 0 };
  const rows = (await env.DB.prepare('SELECT user_id, period, SUM(oz) oz FROM water_log WHERE day=? GROUP BY user_id, period').bind(day).all()).results;
  for (const r of rows) if (totals[r.user_id] && WATER_PERIODS.includes(r.period)) totals[r.user_id][r.period] = r.oz;
  // streak = consecutive days at or above that person's goal (today counts once it is hit; otherwise count back from yesterday)
  const from = addDays(day, -90);
  const perDay = (await env.DB.prepare('SELECT user_id, day, SUM(oz) oz FROM water_log WHERE day>=? AND day<=? GROUP BY user_id, day').bind(from, day).all()).results;
  const streaks = {};
  for (const id of Object.keys(goals)) {
    const hit = new Set(perDay.filter((r) => r.user_id === Number(id) && r.oz >= goals[id]).map((r) => r.day));
    let cur = hit.has(day) ? day : addDays(day, -1);
    let n = 0;
    while (hit.has(cur) && n < 90) { n++; cur = addDays(cur, -1); }
    streaks[id] = n;
  }
  return { goals, totals, streaks };
});
route('POST', '/api/water', async ({ env, user, body }) => {
  const oz = Number(body.oz);
  if (!Number.isInteger(oz) || oz < 1 || oz > 64) throw new HttpError(400, 'Bad amount');
  if (!isDate(body.day) || !WATER_PERIODS.includes(body.period)) throw new HttpError(400, 'Bad day or period');
  await env.DB.prepare('INSERT INTO water_log (user_id, oz, day, period, logged_at) VALUES (?,?,?,?,?)').bind(user.id, oz, body.day, body.period, now()).run();
  return { ok: true };
});
route('DELETE', '/api/water/last', async ({ env, user, url }) => {
  const day = url.searchParams.get('day');
  if (!isDate(day)) throw new HttpError(400, 'day required');
  const r = await env.DB.prepare('DELETE FROM water_log WHERE id=(SELECT id FROM water_log WHERE user_id=? AND day=? ORDER BY id DESC LIMIT 1)').bind(user.id, day).run();
  return { ok: true, removed: r.meta.changes };
});
// Set my total for a day (fixes a count after the fact). The day is one running total, so this replaces my entries with a single one.
route('PUT', '/api/water/total', async ({ env, user, body }) => {
  const total = Number(body.total);
  if (!Number.isInteger(total) || total < 0 || total > 500) throw new HttpError(400, 'Total must be 0 to 500 oz');
  if (!isDate(body.day)) throw new HttpError(400, 'day required');
  const stmts = [env.DB.prepare('DELETE FROM water_log WHERE user_id=? AND day=?').bind(user.id, body.day)];
  if (total > 0) stmts.push(env.DB.prepare('INSERT INTO water_log (user_id, oz, day, period, logged_at) VALUES (?,?,?,?,?)').bind(user.id, total, body.day, WATER_PERIODS.includes(body.period) ? body.period : 'morning', now()));
  await env.DB.batch(stmts);
  return { ok: true, total };
});
route('PUT', '/api/water/goal', async ({ env, user, body }) => {
  const g = Number(body.goal_oz);
  if (!Number.isInteger(g) || g < 16 || g > 300) throw new HttpError(400, 'Goal must be 16 to 300 oz');
  await env.DB.prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").bind(`water_goal:${user.id}`, String(g)).run();
  return { ok: true, goal_oz: g };
});

// ---------- push notifications ----------
// VAPID keys are made once, on first use, and kept server-side in the settings table (only the public half ever goes to the browser).
const b64u = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
async function getSetting(env, key) {
  return (await env.DB.prepare('SELECT value FROM settings WHERE key=?').bind(key).first())?.value ?? null;
}
const setSetting = (env, key, value) =>
  env.DB.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').bind(key, value).run();
async function vapidKeys(env) {
  const have = await getSetting(env, 'vapid_keys');
  if (have) return JSON.parse(have);
  const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const keys = {
    publicKey: b64u(await crypto.subtle.exportKey('raw', kp.publicKey)),
    privateKey: (await crypto.subtle.exportKey('jwk', kp.privateKey)).d,
  };
  await env.DB.prepare("INSERT OR IGNORE INTO settings (key, value) VALUES ('vapid_keys', ?)").bind(JSON.stringify(keys)).run();
  return JSON.parse(await getSetting(env, 'vapid_keys')); // re-read so two simultaneous first calls agree
}

const DEFAULT_PREFS = { events: true, nudges: true, messages: true, quiet: true, qs: '22:00', qe: '07:00' };
async function getPrefs(env, userId) {
  try {
    const raw = await getSetting(env, `notif:${userId}`);
    return { ...DEFAULT_PREFS, ...(raw ? JSON.parse(raw) : {}) };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}
const isTz = (tz) => {
  try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return typeof tz === 'string' && tz.length < 60; } catch { return false; }
};
// Wall-clock date + minutes-since-midnight in a time zone.
function localParts(tz, ms) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
      .formatToParts(new Date(ms)).map((x) => [x.type, x.value])
  );
  return { date: `${p.year}-${p.month}-${p.day}`, min: Number(p.hour) * 60 + Number(p.minute) };
}
const toMin = (hhmm) => { const [h, m] = String(hhmm).split(':').map(Number); return h * 60 + m; };
function inQuiet(prefs, min) {
  if (!prefs.quiet) return false;
  const a = toMin(prefs.qs), b = toMin(prefs.qe);
  if (a === b) return false;
  return a > b ? min >= a || min < b : min >= a && min < b;
}
const fmt12 = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };

// Send one push to one device. Gone devices (404/410) are forgotten. The phone's service worker always shows a notification (iPhone requires that).
async function sendPush(env, sub, message) {
  const keys = await vapidKeys(env);
  const origin = (await getSetting(env, 'push_origin')) || 'https://localhost';
  const payload = await buildPushPayload(
    { data: JSON.stringify(message), options: { ttl: 3600, urgency: 'high' } },
    { endpoint: sub.endpoint, expirationTime: null, keys: { p256dh: sub.p256dh, auth: sub.auth } },
    { subject: origin, publicKey: keys.publicKey, privateKey: keys.privateKey }
  );
  // PUSH_TEST_SINK is only ever set on a developer machine (.dev.vars); it lets tests catch the encrypted push instead of a real phone.
  const res = env.PUSH_TEST_SINK
    ? await fetch(env.PUSH_TEST_SINK, { method: 'POST', headers: { ...payload.headers, 'x-endpoint': sub.endpoint }, body: payload.body })
    : await fetch(sub.endpoint, payload);
  if (res.status === 404 || res.status === 410) {
    await env.DB.prepare('DELETE FROM push_subs WHERE id=?').bind(sub.id).run();
    return false;
  }
  if (!res.ok) console.error('push failed', res.status, (await res.text().catch(() => '')).slice(0, 200));
  return res.ok;
}
async function pushToUser(env, userId, message) {
  const subs = (await env.DB.prepare('SELECT * FROM push_subs WHERE user_id=?').bind(userId).all()).results;
  let sent = 0;
  for (const s of subs) if (await sendPush(env, s, message).catch((e) => (console.error(e), false))) sent++;
  return sent;
}
async function userTz(env, userId) {
  return (await env.DB.prepare('SELECT tz FROM push_subs WHERE user_id=? ORDER BY updated_at DESC LIMIT 1').bind(userId).first())?.tz || 'America/Chicago';
}

route('GET', '/api/push/key', async ({ env }) => ({ publicKey: (await vapidKeys(env)).publicKey }));
route('GET', '/api/push/prefs', async ({ env, user }) => ({
  prefs: await getPrefs(env, user.id),
  devices: (await env.DB.prepare('SELECT COUNT(*) n FROM push_subs WHERE user_id=?').bind(user.id).first()).n,
}));
route('PUT', '/api/push/prefs', async ({ env, user, body }) => {
  const next = await getPrefs(env, user.id);
  for (const k of ['events', 'nudges', 'messages', 'quiet']) if (typeof body[k] === 'boolean') next[k] = body[k];
  for (const k of ['qs', 'qe']) if (isTime(body[k])) next[k] = body[k];
  await setSetting(env, `notif:${user.id}`, JSON.stringify(next));
  return { prefs: next };
});
route('POST', '/api/push/subscribe', async ({ env, url, user, body }) => {
  const s = body.subscription || {};
  const endpoint = typeof s.endpoint === 'string' ? s.endpoint : '';
  if (!/^https:\/\//.test(endpoint) || endpoint.length > 1000 || !s.keys?.p256dh || !s.keys?.auth) throw new HttpError(400, 'Bad subscription');
  const tz = isTz(body.tz) ? body.tz : 'America/Chicago';
  const t = now();
  await env.DB.prepare(
    `INSERT INTO push_subs (user_id, endpoint, p256dh, auth, tz, created_at, updated_at) VALUES (?,?,?,?,?,?,?)
     ON CONFLICT(endpoint) DO UPDATE SET user_id=excluded.user_id, p256dh=excluded.p256dh, auth=excluded.auth, tz=excluded.tz, updated_at=excluded.updated_at`
  ).bind(user.id, endpoint, str(s.keys.p256dh, 200), str(s.keys.auth, 100), tz, t, t).run();
  await setSetting(env, 'push_origin', url.origin);
  return { ok: true };
});
route('POST', '/api/push/unsubscribe', async ({ env, user, body }) => {
  await env.DB.prepare('DELETE FROM push_subs WHERE endpoint=? AND user_id=?').bind(String(body.endpoint || ''), user.id).run();
  return { ok: true };
});
route('POST', '/api/push/test', async ({ env, user }) => {
  const sent = await pushToUser(env, user.id, { title: 'Cork & Cart', body: 'Notifications are working 🍷', url: '/', tag: 'test' });
  return { sent };
});
// Manual nudge: ping the other person. Respects their nudge setting and quiet hours; at most one per 20 minutes per person.
route('POST', '/api/nudge', async ({ env, user, body }) => {
  const to = Number(body.to);
  if (!Number.isInteger(to) || to === user.id) throw new HttpError(400, 'Pick the other person');
  const target = await env.DB.prepare('SELECT id, name FROM users WHERE id=?').bind(to).first();
  if (!target) throw new HttpError(404, 'Not found');
  const key = `nudge:${user.id}:${to}`;
  const last = Number(await getSetting(env, key)) || 0;
  if (now() - last < 20 * 60 * 1000) return { sent: 0, reason: 'recent' };
  const prefs = await getPrefs(env, to);
  if (!prefs.nudges) return { sent: 0, reason: 'off' };
  const devices = (await env.DB.prepare('SELECT COUNT(*) n FROM push_subs WHERE user_id=?').bind(to).first()).n;
  const quiet = inQuiet(prefs, localParts(await userTz(env, to), now()).min);
  const sent = devices && !quiet ? await pushToUser(env, to, { title: `${user.name} nudged you`, body: 'Time for some water 💧', url: '/', tag: 'nudge-water' }) : 0;
  // The nudge is also left in the chat feed, so it is there when they next open the app (even if their phone was quiet or has no notifications).
  const record = sent > 0 || !devices || quiet;
  if (record) {
    await env.DB.prepare("INSERT INTO chat_messages (user_id, body, kind, created_at) VALUES (?,?,'nudge',?)").bind(user.id, `nudged ${target.name} 💧`, now()).run();
    await setSetting(env, key, String(now()));
  }
  return { sent, recorded: record, reason: sent ? null : !devices ? 'nodevice' : quiet ? 'quiet' : 'failed' };
});

// Runs every 5 minutes from the cron trigger. Timed events: 1 hour before. All-day events: 8 AM that day.
// Anything that falls in quiet hours waits until quiet hours end (a timed event is skipped if it has already started by then).
async function runReminders(env, atMs = now()) {
  const users = (await env.DB.prepare('SELECT DISTINCT user_id FROM push_subs').all()).results;
  await env.DB.prepare('DELETE FROM reminders_sent WHERE sent_at < ?').bind(atMs - 3 * 86400000).run();
  let sent = 0;
  for (const { user_id } of users) {
    const prefs = await getPrefs(env, user_id);
    if (!prefs.events) continue;
    const here = localParts(await userTz(env, user_id), atMs);
    if (inQuiet(prefs, here.min)) continue;
    const evs = (await env.DB.prepare('SELECT * FROM events WHERE date IN (?, ?)').bind(here.date, addDays(here.date, 1)).all()).results;
    for (const e of evs) {
      const dayOffset = e.date === here.date ? 0 : 1440;
      let due = false, body;
      if (e.start_time) {
        const start = dayOffset + toMin(e.start_time);
        due = here.min >= start - 60 && here.min < start;
        body = `Starts at ${fmt12(e.start_time)}`;
      } else {
        due = dayOffset === 0 && here.min >= 8 * 60;
        body = 'Today';
      }
      if (!due) continue;
      const rkey = `${e.id}|${e.date}|${e.start_time || 'allday'}`;
      const claim = await env.DB.prepare('INSERT OR IGNORE INTO reminders_sent (user_id, rkey, sent_at) VALUES (?,?,?)').bind(user_id, rkey, atMs).run();
      if (!claim.meta.changes) continue;
      sent += await pushToUser(env, user_id, { title: e.title, body, url: '/#calendar', tag: `ev-${e.id}` });
    }
  }
  return sent;
}

// --- chat (small shared feed, 7 days) ---
const CHAT_DAYS = 7;
route('GET', '/api/chat', async ({ env, user }) => {
  const since = now() - CHAT_DAYS * 86400000;
  const rows = (await env.DB.prepare('SELECT id, user_id, body, kind, created_at FROM chat_messages WHERE created_at >= ? ORDER BY id DESC LIMIT 300').bind(since).all()).results;
  const lastRead = Number(await getSetting(env, `chat_read:${user.id}`)) || 0;
  const unread = rows.filter((m) => m.id > lastRead && m.user_id !== user.id).length;
  return { messages: rows.reverse(), last_read: lastRead, unread };
});
// Mark the feed read up to a message id (never moves backwards).
route('POST', '/api/chat/read', async ({ env, user, body }) => {
  const id = Number(body.id);
  if (!Number.isInteger(id) || id < 0) throw new HttpError(400, 'Bad id');
  const cur = Number(await getSetting(env, `chat_read:${user.id}`)) || 0;
  if (id > cur) await setSetting(env, `chat_read:${user.id}`, String(id));
  return { ok: true };
});
route('POST', '/api/chat', async ({ env, user, body }) => {
  const text = str(body.body, 500);
  if (!text) throw new HttpError(400, 'Message is empty');
  const t = now();
  const r = await env.DB.prepare('INSERT INTO chat_messages (user_id, body, created_at) VALUES (?,?,?)').bind(user.id, text, t).run();
  // push to the other person (their Messages switch and quiet hours apply); never blocks or fails the send
  const others = (await env.DB.prepare('SELECT id FROM users WHERE id != ?').bind(user.id).all()).results;
  for (const o of others) {
    try {
      const prefs = await getPrefs(env, o.id);
      if (!prefs.messages || inQuiet(prefs, localParts(await userTz(env, o.id), t).min)) continue;
      await pushToUser(env, o.id, { title: user.name, body: text.length > 120 ? text.slice(0, 117) + '…' : text, url: '/', tag: 'chat' });
    } catch (e) { console.error(e); }
  }
  return { id: r.meta.last_row_id, created_at: t };
});
route('DELETE', '/api/chat/:id', async ({ env, user, params }) => {
  await env.DB.prepare('DELETE FROM chat_messages WHERE id=? AND user_id=?').bind(params.id, user.id).run();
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
  return { ok: true, deleted: await deleteIfUnused(env, params.id) };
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
  async scheduled(controller, env, ctx) {
    ctx.waitUntil(runReminders(env, controller.scheduledTime).catch((e) => console.error(e)));
    ctx.waitUntil(env.DB.prepare('DELETE FROM chat_messages WHERE created_at < ?').bind(controller.scheduledTime - CHAT_DAYS * 86400000).run().catch((e) => console.error(e)));
  },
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
      if (request.method !== 'GET' && request.method !== 'DELETE' && !path.endsWith('/scan') && path !== '/api/recipes/photo') {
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
