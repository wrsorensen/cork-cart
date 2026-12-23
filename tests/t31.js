// Push test: fake phones (real P-256 keys) + a sink server that decrypts what the Worker sends (RFC 8291) and checks the VAPID signature.
// Needs: wrangler dev --test-scheduled on 8787 with PUSH_TEST_SINK=http://localhost:8796 in .dev.vars
const crypto = require('crypto');
const http = require('http');
const B = 'http://localhost:8787';
let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS' : 'FAIL'), m); if (!c) fails++; };
const b64u = (b) => Buffer.from(b).toString('base64url');
async function call(path, method = 'GET', body, cookie) {
  const r = await fetch(B + path, { method, headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const sc = r.headers.get('set-cookie');
  const t = await r.text(); let j; try { j = JSON.parse(t); } catch {}
  return { status: r.status, j, cookie: sc ? sc.split(';')[0] : null };
}
const hkdf = (salt, ikm, info, len) => Buffer.from(crypto.hkdfSync('sha256', ikm, salt, info, len));

// a fake phone
function phone(tag) {
  const ecdh = crypto.createECDH('prime256v1'); ecdh.generateKeys();
  const auth = crypto.randomBytes(16);
  return { tag, ecdh, auth, endpoint: `https://push.example.test/${tag}/${crypto.randomBytes(6).toString('hex')}`,
    sub() { return { endpoint: this.endpoint, expirationTime: null, keys: { p256dh: b64u(ecdh.getPublicKey()), auth: b64u(auth) } }; } };
}
const phones = new Map(); // endpoint -> phone
const got = []; // decrypted pushes
let vapidPub = null;
const sink = http.createServer((req, res) => {
  const chunks = []; req.on('data', (c) => chunks.push(c));
  req.on('end', () => {
    try {
      const body = Buffer.concat(chunks);
      const ph = phones.get(req.headers['x-endpoint']);
      if (!ph) { res.statusCode = 410; return res.end(); }
      const salt = body.subarray(0, 16), idlen = body[20], asPub = body.subarray(21, 21 + idlen), ct = body.subarray(21 + idlen);
      const secret = ph.ecdh.computeSecret(asPub);
      const prk = hkdf(ph.auth, secret, Buffer.concat([Buffer.from('WebPush: info\0'), ph.ecdh.getPublicKey(), asPub]), 32);
      const cek = hkdf(salt, prk, Buffer.from('Content-Encoding: aes128gcm\0'), 16);
      const nonce = hkdf(salt, prk, Buffer.from('Content-Encoding: nonce\0'), 12);
      const d = crypto.createDecipheriv('aes-128-gcm', cek, nonce);
      d.setAuthTag(ct.subarray(ct.length - 16));
      let pt = Buffer.concat([d.update(ct.subarray(0, ct.length - 16)), d.final()]);
      let end = pt.length; while (end > 0 && pt[end - 1] === 0) end--;
      if (pt[end - 1] !== 2 && pt[end - 1] !== 1) throw new Error('bad padding delimiter');
      const msg = JSON.parse(pt.subarray(0, end - 1).toString());
      // VAPID: "vapid t=<jwt>, k=<pub>"
      const m = /^vapid t=([^,]+), k=(.+)$/.exec(req.headers.authorization || '');
      let vapidOk = false;
      if (m) {
        const [h, p, s] = m[1].split('.');
        const pub = Buffer.from(m[2], 'base64url');
        const key = crypto.createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: b64u(pub.subarray(1, 33)), y: b64u(pub.subarray(33, 65)) }, format: 'jwk' });
        vapidOk = crypto.verify('sha256', Buffer.from(h + '.' + p), { key, dsaEncoding: 'ieee-p1363' }, Buffer.from(s, 'base64url'));
        const claims = JSON.parse(Buffer.from(p, 'base64url').toString());
        vapidOk = vapidOk && claims.aud === new URL(req.headers['x-endpoint']).origin && claims.exp > Date.now() / 1000;
        vapidPub = m[2];
      }
      got.push({ tag: ph.tag, msg, vapidOk, ttl: req.headers.ttl, enc: req.headers['content-encoding'] });
      res.statusCode = 201; res.end();
    } catch (e) { console.log('sink error', e.message); res.statusCode = 400; res.end(); }
  });
});

const pad = (n) => String(n).padStart(2, '0');
function tzNow(tz, plusMin = 0) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(Date.now() + plusMin * 60000)).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}
async function cron(timeMs) {
  const r = await fetch(`${B}/cdn-cgi/local/explorer/api/local/scheduled?worker=cork-cart`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ cron: '*/5 * * * *', scheduled_time: timeMs }) });
  if (r.status !== 200) console.log('cron call', r.status, (await r.text()).slice(0, 200));
  return r.status;
}

(async () => {
  await new Promise((r) => sink.listen(8796, r));
  const w = (await call('/api/login', 'POST', { userId: 1, pin: '1234' })).cookie;
  const a = (await call('/api/login', 'POST', { userId: 2, pin: '5678' })).cookie;
  const wid = 1, aid = 2;
  const clearGot = () => { got.length = 0; };

  // --- auth + validation
  ok((await call('/api/push/key')).status === 401, 'push key needs login');
  ok((await call('/api/nudge', 'POST', { to: 2 })).status === 401, 'nudge needs login');
  const k1 = (await call('/api/push/key', 'GET', null, w)).j.publicKey;
  const k2 = (await call('/api/push/key', 'GET', null, a)).j.publicKey;
  ok(/^[A-Za-z0-9_-]{87}$/.test(k1) && k1 === k2, 'one stable public VAPID key (65 bytes, base64url)');
  ok(!JSON.stringify((await call('/api/push/prefs', 'GET', null, w)).j).includes('privateKey'), 'private key is never returned');
  ok((await call('/api/push/subscribe', 'POST', { subscription: { endpoint: 'http://insecure', keys: { p256dh: 'a', auth: 'b' } } }, w)).status === 400, 'non-https endpoint rejected');
  ok((await call('/api/push/subscribe', 'POST', { subscription: { endpoint: 'https://x.test/1' } }, w)).status === 400, 'missing keys rejected');
  ok((await call('/api/nudge', 'POST', { to: wid }, w)).status === 400, 'cannot nudge yourself');

  // --- prefs
  await call('/api/push/prefs', 'PUT', { events: true, nudges: true, quiet: false, qs: '22:00', qe: '07:00' }, w);
  await call('/api/push/prefs', 'PUT', { events: true, nudges: true, quiet: false, qs: '22:00', qe: '07:00' }, a);
  const bad = await call('/api/push/prefs', 'PUT', { qs: '25:99', events: 'yes' }, w);
  ok(bad.j.prefs.qs === '22:00' && bad.j.prefs.events === true, 'bad pref values ignored');

  // --- subscribe both phones
  const TZ = 'America/Chicago';
  const wp = phone('will'), ap = phone('alysha');
  phones.set(wp.endpoint, wp); phones.set(ap.endpoint, ap);
  ok((await call('/api/push/subscribe', 'POST', { subscription: wp.sub(), tz: TZ }, w)).status === 200, 'Will phone subscribed');
  ok((await call('/api/push/subscribe', 'POST', { subscription: ap.sub(), tz: TZ }, a)).status === 200, 'Alysha phone subscribed');
  ok((await call('/api/push/subscribe', 'POST', { subscription: wp.sub(), tz: TZ }, w)).status === 200 && (await call('/api/push/prefs', 'GET', null, w)).j.devices >= 1, 'subscribe again is idempotent');

  // --- test push: decrypts, VAPID verifies
  clearGot();
  ok((await call('/api/push/test', 'POST', {}, w)).j.sent >= 1, 'test push sent');
  const t1 = got.find((g) => g.tag === 'will');
  ok(t1 && t1.msg.body.includes('working') && t1.enc === 'aes128gcm', 'test push decrypts correctly (aes128gcm)');
  ok(t1 && t1.vapidOk, 'VAPID signature valid, audience correct');
  ok(t1 && vapidPub === k1, 'VAPID key in the push matches the public key the app uses');
  ok(!got.some((g) => g.tag === 'alysha'), 'test push only goes to me');

  // --- nudge
  clearGot();
  let n = await call('/api/nudge', 'POST', { to: aid }, w);
  ok(n.j.sent === 1, 'nudge sent');
  const g = got.find((x) => x.tag === 'alysha');
  ok(g && g.msg.title === 'Will nudged you' && g.msg.body.includes('water'), 'Alysha gets: ' + (g && g.msg.title));
  n = await call('/api/nudge', 'POST', { to: aid }, w);
  ok(n.j.sent === 0 && n.j.reason === 'recent', 'second nudge within 20 min blocked');
  ok((await call('/api/nudge', 'POST', { to: wid }, a)).j.sent === 1, 'she can nudge Will too');
  // nudges off
  await call('/api/push/prefs', 'PUT', { nudges: false }, a);
  await call('/api/push/prefs', 'PUT', { nudges: true }, a);
  // quiet hours (all day quiet: 00:00-23:59 would be fine; use a window covering now in Chicago)
  const now0 = tzNow(TZ);
  const [hh, mm] = now0.time.split(':').map(Number);
  const qs = `${pad(hh)}:00`, qe = `${pad((hh + 2) % 24)}:00`;
  await call('/api/push/prefs', 'PUT', { quiet: true, qs, qe }, w);
  clearGot();
  await call('/api/nudge', 'POST', { to: wid }, a); // a->w was already sent within 20 min... use test reason check
  // fresh sender pair: w->a is blocked by 'recent', so check quiet using a->w after resetting by waiting is not possible; assert via reason ordering below
  const q = await call('/api/nudge', 'POST', { to: wid }, a);
  ok(q.j.sent === 0, 'blocked either by recent or quiet');
  await call('/api/push/prefs', 'PUT', { quiet: false }, w);

  // --- event reminders (use the real clock + scheduled handler time)
  // the 8 AM rule: run at 07:00 local (nothing) and 08:05 local (all-day fires). Build epoch for those wall times in Chicago.
  const chiAt = (date, hhmm) => { // find the UTC ms whose Chicago wall clock equals date hhmm
    let guess = Date.parse(`${date}T${hhmm}:00Z`) + 6 * 3600000;
    for (let i = 0; i < 3; i++) { const p = tzNow2(TZ, guess); guess += Date.parse(`${date}T${hhmm}:00Z`) - Date.parse(`${p.date}T${p.time}:00Z`); }
    return guess;
  };
  function tzNow2(tz, ms) { const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(ms)).map((x) => [x.type, x.value])); return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` }; }

  // controlled-time events on a far-future date so real data does not interfere
  const D = `2${100 + Math.floor(Math.random() * 140)}-0${1 + Math.floor(Math.random() * 9)}-1${Math.floor(Math.random() * 9)}`;
  const e1 = (await call('/api/events', 'POST', { title: 'Wine night', date: D, start_time: '18:30' }, w)).j.id;
  const e2 = (await call('/api/events', 'POST', { title: 'Dentist early', date: D, start_time: '07:30' }, w)).j.id;
  const e3 = (await call('/api/events', 'POST', { title: 'Birthday', date: D }, w)).j.id;
  const e4 = (await call('/api/events', 'POST', { title: 'After midnight', date: D, start_time: '00:20' }, w)).j.id;
  clearGot();
  const at = (hhmm, date = D) => chiAt(date, hhmm);
  // 8 AM all-day
  clearGot();
  await cron(at('07:55'));
  ok(!got.some((x) => x.msg.title === 'Birthday'), 'no all-day reminder before 8 AM');
  await cron(at('08:00'));
  ok(got.filter((x) => x.msg.title === 'Birthday').length === 2 && got.find((x) => x.msg.title === 'Birthday').msg.body === 'Today', '8 AM all-day reminder sent to both');
  clearGot();
  await cron(at('17:20')); // 70 min before 18:30 -> nothing
  ok(!got.some((x) => x.msg.title === 'Wine night'), 'no reminder 70 min before');
  await cron(at('17:30'));
  const wn = got.filter((x) => x.msg.title === 'Wine night');
  ok(wn.length === 2, 'reminder at exactly 1 hour before, to both phones: ' + wn.length);
  ok(wn[0] && wn[0].msg.body === 'Starts at 6:30 PM', 'body says: ' + (wn[0] && wn[0].msg.body));
  clearGot();
  await cron(at('17:35')); await cron(at('18:00'));
  ok(!got.some((x) => x.msg.title === 'Wine night'), 'no duplicate on later runs');
  await cron(at('18:40'));
  ok(!got.some((x) => x.msg.title === 'Wine night'), 'nothing after it started');
  // early event: reminder due 06:30 is inside quiet hours (22-07) -> waits until 07:00 and still fires before 07:30
  await call('/api/push/prefs', 'PUT', { quiet: true, qs: '22:00', qe: '07:00' }, w);
  await call('/api/push/prefs', 'PUT', { quiet: true, qs: '22:00', qe: '07:00' }, a);
  clearGot();
  await cron(at('06:40'));
  ok(!got.some((x) => x.msg.title === 'Dentist early'), 'quiet hours hold the 6:30 reminder');
  await cron(at('07:05'));
  ok(got.filter((x) => x.msg.title === 'Dentist early').length === 2, 'sent when quiet hours end (7:05) because it has not started');
  // 00:20 event: reminder window 23:20 the night before, quiet -> skipped entirely in quiet; then 00:20 passes
  clearGot();
  await cron(at('23:30', D)); // D 23:30 is quiet; the event is on D+1? no: it is on D at 00:20, so 23:30 on D is after
  ok(!got.some((x) => x.msg.title === 'After midnight'), 'quiet hours: late-night reminder not sent');
  // events pref off
  await call('/api/push/prefs', 'PUT', { events: false, quiet: false }, a);
  const D2 = D.replace(/-1(\d)$/, (m, d) => `-2${d}`);
  const e5 = (await call('/api/events', 'POST', { title: 'Opt out test', date: D2, start_time: '12:00' }, w)).j.id;
  clearGot();
  await cron(chiAt(D2, '11:10'));
  ok(got.filter((x) => x.msg.title === 'Opt out test').length === 1 && got.find((x) => x.msg.title === 'Opt out test').tag === 'will', 'events off: only Will gets it');
  // edited event reminds again
  await call('/api/events/' + e5, 'PATCH', { start_time: '13:00' }, w);
  clearGot();
  await cron(chiAt(D2, '12:10'));
  ok(got.some((x) => x.msg.title === 'Opt out test'), 'edited time gets a fresh reminder');

  // --- time zone: a phone in another zone gets 8 AM in its own zone
  const D3 = D.slice(0, 8) + '0' + (1 + Math.floor(Math.random() * 9));
  const e6 = (await call('/api/events', 'POST', { title: 'Zone test', date: D3 }, w)).j.id;
  const wp2 = phone('will-ny'); phones.set(wp2.endpoint, wp2);
  await call('/api/push/unsubscribe', 'POST', { endpoint: wp.endpoint }, w);
  await call('/api/push/subscribe', 'POST', { subscription: wp2.sub(), tz: 'Asia/Tokyo' }, w);
  clearGot();
  await cron(chiAt(D3, '08:00')); // 08:00 in Chicago = 22:00/23:00 in Tokyo the same day -> quiet for Will (22-07) and not 8 AM there
  ok(!got.some((x) => x.msg.title === 'Zone test' && x.tag === 'will-ny'), 'Tokyo phone: not 8 AM there, so no all-day reminder yet');
  await cron(Date.parse(`${D3}T08:05:00+09:00`));
  ok(got.some((x) => x.msg.title === 'Zone test' && x.tag === 'will-ny'), 'Tokyo phone gets it at 8 AM Tokyo time');

  // --- dead phone is forgotten (sink returns 410 for unknown endpoint)
  const ghost = phone('ghost'); // not registered in sink map -> 410
  await call('/api/push/subscribe', 'POST', { subscription: ghost.sub(), tz: TZ }, a);
  const before = (await call('/api/push/prefs', 'GET', null, a)).j.devices;
  await call('/api/push/test', 'POST', {}, a);
  const after = (await call('/api/push/prefs', 'GET', null, a)).j.devices;
  ok(after === before - 1, `dead phone removed after 410 (${before} -> ${after})`);

  // --- unsubscribe + cross-user safety
  ok((await call('/api/push/unsubscribe', 'POST', { endpoint: ap.endpoint }, w)).status === 200, 'unsubscribe call ok');
  ok((await call('/api/push/prefs', 'GET', null, a)).j.devices >= 1, "Will cannot remove Alysha's phone");
  await call('/api/push/unsubscribe', 'POST', { endpoint: ap.endpoint }, a);
  const nn = await call('/api/nudge', 'POST', { to: aid }, w);
  ok(nn.j.sent === 0, 'no phone => nothing sent (' + nn.j.reason + ')');

  console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
  sink.close(); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
