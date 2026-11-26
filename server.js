'use strict';
// KRCC dashboard server: plain Node.js (v18+), no npm packages. Database: Supabase (Postgres).
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');

// ---- tiny .env loader (so no extra package is needed) ----
try {
  for (const line of fs.readFileSync(path.join(__dirname, '.env'), 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Za-z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (m && !line.trim().startsWith('#') && process.env[m[1]] === undefined)
      process.env[m[1]] = m[2].replace(/^(["'])(.*)\1$/, '$2');
  }
} catch { /* no .env file: use real environment variables */ }

const E = process.env;
const PORT = +E.PORT || 3000;
const SECRET = E.SESSION_SECRET || '';
const AEMAIL = (E.ADMIN_EMAIL || '').trim().toLowerCase();
const APW = E.ADMIN_PASSWORD || '';
const SURL = (E.SUPABASE_URL || '').trim().replace(/\/+$/, '');
const SKEY = (E.SUPABASE_SERVICE_KEY || '').trim();
const ALLOWED = (E.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
const SECURE = E.COOKIE_SECURE === 'true';   // set true when the site runs on https
const TRUST = E.TRUST_PROXY === 'true';      // set true when behind a proxy/host that adds X-Forwarded-For
const TZH = E.TZ_OFFSET_HOURS && Number.isFinite(+E.TZ_OFFSET_HOURS) ? +E.TZ_OFFSET_HOURS : 3; // Saudi Arabia = +3
const PUB = path.join(__dirname, 'public');
const COLS = ['leads', 'services', 'projects', 'testimonials'], KV = ['company', 'settings', 'activity'];
const SITE_LISTS = ['divisions', 'services', 'materials', 'projects', 'vendors', 'slides', 'certificates'], SITE_KEYS = ['texts', 'media', 'contact', ...SITE_LISTS];
const BUCKET = 'site-media';

const missing = () => [
  !/^https?:\/\//.test(SURL) ? 'SUPABASE_URL' : '',
  !SKEY ? 'SUPABASE_SERVICE_KEY' : wrongKey(),
  SECRET.length < 32 ? 'SESSION_SECRET (32+ characters)' : '',
  !AEMAIL ? 'ADMIN_EMAIL' : '',
  APW.length < 10 ? 'ADMIN_PASSWORD (10+ characters)' : ''
].filter(Boolean);

// ---- Supabase (server-side only, uses the SECRET key: new "sb_secret_..." or legacy "service_role") ----
// New secret keys are not JWTs, so they go only in the apikey header; the legacy service_role JWT also goes in Authorization.
const sbHeaders = extra => ({ apikey: SKEY, ...(/^sb_secret_/.test(SKEY) ? {} : { Authorization: 'Bearer ' + SKEY }), ...extra });
const wrongKey = () => {
  if (/^sb_publishable_/.test(SKEY)) return 'SUPABASE_SERVICE_KEY (this is the publishable key; use the SECRET key)';
  try { if (SKEY.split('.').length === 3 && JSON.parse(Buffer.from(SKEY.split('.')[1], 'base64url').toString()).role === 'anon') return 'SUPABASE_SERVICE_KEY (this is the anon key; use the service_role key)'; } catch { /* not a JWT */ }
  return '';
};
async function rpc(fn, args) {
  const r = await fetch(SURL + '/rest/v1/rpc/' + fn, {
    method: 'POST',
    headers: sbHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(args || {})
  });
  const t = await r.text();
  if (!r.ok) { console.error('Supabase error in', fn, r.status, t.slice(0, 400)); throw new Error('Database error ' + r.status); }
  return t ? JSON.parse(t) : null;
}

// Image/PDF upload to the public Supabase Storage bucket. Type is decided by the file's real bytes, not by what the browser says.
function sniff(b) {
  if (b.length > 12 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return ['image/jpeg', 'jpg'];
  if (b.length > 12 && b.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return ['image/png', 'png'];
  if (b.length > 12 && b.slice(0, 4).toString('latin1') === 'RIFF' && b.slice(8, 12).toString('latin1') === 'WEBP') return ['image/webp', 'webp'];
  if (b.length > 12 && b.slice(0, 3).toString('latin1') === 'GIF') return ['image/gif', 'gif'];
  if (b.length > 12 && b.slice(0, 5).toString('latin1') === '%PDF-') return ['application/pdf', 'pdf'];
  return null;
}
async function storeFile(buf, type, ext) {
  const name = Date.now().toString(36) + '-' + crypto.randomBytes(5).toString('hex') + '.' + ext;
  const r = await fetch(SURL + '/storage/v1/object/' + BUCKET + '/' + name, {
    method: 'POST',
    headers: sbHeaders({ 'Content-Type': type, 'Cache-Control': 'max-age=31536000' }),
    body: buf
  });
  if (!r.ok) { console.error('Storage error', r.status, (await r.text()).slice(0, 300)); throw bad('Upload failed (' + r.status + '). Did you run the new SQL from schema.sql (it creates the site-media bucket)?', 502); }
  return SURL + '/storage/v1/object/public/' + BUCKET + '/' + name;
}

// ---- security helpers ----
const scr = s => crypto.scryptSync(s, 'krcc:' + SECRET, 32);
const checkPw = pw => crypto.timingSafeEqual(scr(pw), scr(APW));
const sign = s => crypto.createHmac('sha256', SECRET).update(s).digest('base64url');
const mkTok = em => { const p = Buffer.from(JSON.stringify({ e: em, x: Date.now() + 12 * 36e5 })).toString('base64url'); return p + '.' + sign(p); };
const readTok = t => {
  if (!t) return null; const [p, s] = t.split('.'); if (!p || !s) return null;
  const g = Buffer.from(sign(p));
  if (Buffer.byteLength(s) !== g.length || !crypto.timingSafeEqual(Buffer.from(s), g)) return null;
  try { const o = JSON.parse(Buffer.from(p, 'base64url').toString()); return o.x > Date.now() && o.e === AEMAIL ? o : null; } catch { return null; }
};
const cookie = (req, n) => ((req.headers.cookie || '').split(/;\s*/).map(c => c.split('=')).find(c => c[0] === n) || [])[1];
const hits = new Map();
const siteCache = { v: null, t: 0 };
const limited = (k, max, sec) => { const n = Date.now(), e = hits.get(k); if (!e || e.x < n) { hits.set(k, { c: 1, x: n + sec * 1000 }); return false; } return ++e.c > max; };
setInterval(() => { const n = Date.now(); for (const [k, e] of hits) if (e.x < n) hits.delete(k); }, 60000).unref();

const send = (res, code, obj, h = {}) => { res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...h }); res.end(JSON.stringify(obj)); };
const str = (v, n) => typeof v === 'string' ? v.trim().slice(0, n) : '';
const bad = (m, c = 400) => Object.assign(new Error(m), { code: c });
const readBody = (req, max) => new Promise((ok, no) => {
  let n = 0, over = false; const c = [];
  req.on('data', d => { if (over) return; n += d.length; if (n > max) { over = true; no(bad('Request too large', 413)); } else c.push(d); });
  req.on('end', () => { if (over) return; try { const b = JSON.parse(Buffer.concat(c).toString() || '{}'); if (!b || typeof b !== 'object' || Array.isArray(b)) throw 0; ok(b); } catch { no(bad('Invalid JSON')); } });
  req.on('error', no);
});

// ---- static files (the dashboard) ----
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.json': 'application/json' };
function serveStatic(req, res, p) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { error: 'Method not allowed' });
  let f; try { f = decodeURIComponent(p); } catch { return send(res, 400, { error: 'Bad request' }); }
  if (f === '/') f = '/index.html';
  if (f.includes('\0') || f.split('/').some(s => s.startsWith('.'))) return send(res, 404, { error: 'Not found' });
  const full = path.join(PUB, path.normalize(f));
  if (!full.startsWith(PUB + path.sep)) return send(res, 404, { error: 'Not found' });
  fs.readFile(full, (e, d) => {
    if (e) return send(res, 404, { error: 'Not found' });
    res.writeHead(200, { 'Content-Type': MIME[path.extname(full).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(req.method === 'HEAD' ? undefined : d);
  });
}

// ---- API ----
async function api(req, res, p) {
  const m = missing();
  if (m.length) return send(res, 500, { error: 'Server is not set up yet. Missing: ' + m.join(', ') + '. See README.' });
  const ip = (TRUST && String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()) || req.socket.remoteAddress || '?';

  if (p === '/api/public/leads') { // website form: can only ADD a lead
    const o = req.headers.origin;
    const cors = o && ALLOWED.includes(o) ? { 'Access-Control-Allow-Origin': o, Vary: 'Origin', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Allow-Methods': 'POST,OPTIONS' } : {};
    if (o && !ALLOWED.includes(o)) return send(res, 403, { error: 'Origin not allowed' });
    if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
    if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' }, cors);
    if (limited('pub:' + ip, 5, 600)) return send(res, 429, { error: 'Too many requests. Please try again later.' }, cors);
    const b = await readBody(req, 20000);
    if (b.website) return send(res, 201, { ok: true }, cors); // honeypot
    const name = str(b.name, 120), subject = str(b.subject, 200), message = str(b.message, 4000), phone = str(b.phone, 30), email = str(b.email, 160);
    if (!name || !subject || !message || (!phone && !email) || (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)))
      return send(res, 422, { error: 'Please check the form fields.' }, cors);
    const date = new Date(Date.now() + TZH * 36e5).toISOString().slice(0, 10);
    await rpc('krcc_add_web_lead', { p: { name, phone, email, subject, message, source: 'Website form', status: 'New', date, notes: '', followup: '', value: 0 } });
    return send(res, 201, { ok: true }, cors);
  }

  if (p === '/api/site' && (req.method === 'GET' || req.method === 'OPTIONS')) { // website reads its edited content here (public, read-only)
    const o = req.headers.origin;
    const cors = o && ALLOWED.includes(o) ? { 'Access-Control-Allow-Origin': o, Vary: 'Origin', 'Access-Control-Allow-Methods': 'GET,OPTIONS' } : {};
    if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
    if (limited('site:' + ip, 120, 60)) return send(res, 429, { error: 'Too many requests.' }, cors);
    const now = Date.now();
    if (!siteCache.v || now - siteCache.t > 10000) { siteCache.v = (await rpc('krcc_site_get')) || {}; siteCache.t = now; }
    return send(res, 200, siteCache.v, { ...cors, 'Cache-Control': 'public, max-age=20' });
  }

  if (req.method !== 'GET' && req.headers['x-requested-with'] !== 'krcc') return send(res, 403, { error: 'Forbidden' }); // CSRF guard
  const ck = (v, age) => `krcc_sid=${v}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${age}${SECURE ? '; Secure' : ''}`;

  if (p === '/api/login' && req.method === 'POST') {
    if (limited('login:' + ip, 10, 900)) return send(res, 429, { error: 'Too many attempts. Try again later.' });
    const b = await readBody(req, 5000);
    const okE = typeof b.email === 'string' && b.email.trim().toLowerCase() === AEMAIL;
    const okP = checkPw(typeof b.password === 'string' ? b.password.slice(0, 200) : '');
    if (!(okE && okP)) return send(res, 401, { error: 'Incorrect email or password.' });
    return send(res, 200, { ok: true, email: AEMAIL }, { 'Set-Cookie': ck(mkTok(AEMAIL), 43200) });
  }
  if (p === '/api/logout') return send(res, 200, { ok: true }, { 'Set-Cookie': ck('', 0) });

  const sess = readTok(cookie(req, 'krcc_sid'));
  if (!sess) return send(res, 401, { error: 'Not signed in' });
  if (p === '/api/me') return send(res, 200, { email: sess.e });

  if (p === '/api/status' && req.method === 'GET') { // real check of what is set up, shown in Settings > Integration readiness
    const out = { db: true, site: false, storage: false };
    try { await rpc('krcc_site_get'); out.site = true; } catch { /* run the latest schema.sql */ }
    try { out.storage = (await fetch(SURL + '/storage/v1/bucket/' + BUCKET, { headers: sbHeaders() })).ok; } catch { /* storage not reachable */ }
    return send(res, 200, out);
  }

  if (p === '/api/data' && req.method === 'GET') {
    const a = (await rpc('krcc_get_all')) || {};
    const out = {}; COLS.forEach(c => out[c] = a[c] || []); KV.forEach(k => out[k] = a[k] || null); out.empty = !out.company;
    return send(res, 200, out);
  }

  if (p === '/api/sync' && req.method === 'POST') {
    const b = await readBody(req, 2e6);
    const ups = Array.isArray(b.upserts) ? b.upserts : [], dels = Array.isArray(b.deletes) ? b.deletes : [], kvs = b.kv && typeof b.kv === 'object' ? Object.keys(b.kv) : [];
    if (ups.some(u => !u || !COLS.includes(u.col) || !u.rec || typeof u.rec !== 'object' || typeof u.rec.id !== 'string' || !/^[\w.-]{1,64}$/.test(u.rec.id))
      || dels.some(d => !d || !COLS.includes(d.col) || typeof d.id !== 'string')
      || kvs.some(k => !KV.includes(k))) return send(res, 422, { error: 'Invalid data' });
    const last = new Map(); ups.forEach(u => last.set(u.col + '/' + u.rec.id, u)); // same record twice: last one wins
    const kv = {}; kvs.forEach(k => kv[k] = b.kv[k]);
    await rpc('krcc_sync', { p: { upserts: [...last.values()].map(u => ({ col: u.col, rec: u.rec })), deletes: dels.map(d => ({ col: d.col, id: d.id })), kv } });
    return send(res, 200, { ok: true });
  }
  if (p === '/api/site' && req.method === 'POST') { // admin saves one section; value null = back to built-in
    const b = await readBody(req, 3e6);
    if (!SITE_KEYS.includes(b.key)) return send(res, 422, { error: 'Unknown section' });
    const v = b.value;
    if (v !== null) {
      if (SITE_LISTS.includes(b.key)) {
        if (!Array.isArray(v) || v.length > 500 || v.some(x => !x || typeof x !== 'object' || Array.isArray(x) || typeof x.id !== 'string' || !/^[\w.-]{1,64}$/.test(x.id)))
          return send(res, 422, { error: 'Invalid list: every item needs an id' });
        if (new Set(v.map(x => x.id)).size !== v.length) return send(res, 422, { error: 'Two items have the same id' });
      } else if (b.key === 'texts') {
        const okMap = m => m === undefined || (m && typeof m === 'object' && !Array.isArray(m) && Object.entries(m).every(([k, x]) => k.length < 200 && typeof x === 'string' && x.length < 5000));
        if (!v || typeof v !== 'object' || Array.isArray(v) || !okMap(v.en) || !okMap(v.ar)) return send(res, 422, { error: 'Invalid texts' });
      } else if (!v || typeof v !== 'object' || Array.isArray(v) || Object.values(v).some(x => typeof x !== 'string' || x.length > 600)) {
        return send(res, 422, { error: 'Invalid settings' });
      }
    }
    await rpc('krcc_site_set', { p_key: b.key, p_value: v });
    siteCache.v = null;
    return send(res, 200, { ok: true });
  }

  if (p === '/api/upload' && req.method === 'POST') { // admin uploads an image or PDF (base64 in JSON, max 5 MB)
    if (limited('up:' + ip, 60, 600)) return send(res, 429, { error: 'Too many uploads. Try again later.' });
    const b = await readBody(req, 7.5e6);
    if (typeof b.data !== 'string' || !b.data) return send(res, 422, { error: 'No file received' });
    const buf = Buffer.from(b.data, 'base64');
    if (buf.length > 5 * 1024 * 1024) return send(res, 413, { error: 'File is bigger than 5 MB' });
    const kind = sniff(buf);
    if (!kind) return send(res, 422, { error: 'Only JPG, PNG, WEBP, GIF or PDF files are allowed' });
    return send(res, 200, { url: await storeFile(buf, kind[0], kind[1]), type: kind[0] });
  }
  return send(res, 404, { error: 'Not found' });
}

const server = http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('X-Frame-Options', 'DENY'); res.setHeader('Referrer-Policy', 'same-origin');
  try {
    const p = new URL(req.url, 'http://x').pathname;
    if (p.startsWith('/api/')) return await api(req, res, p);
    serveStatic(req, res, p);
  } catch (e) {
    const c = e.code === 413 || e.code === 400 || e.code === 502 ? e.code : 500;
    if (c === 500) console.error(e);
    if (!res.headersSent) send(res, c, { error: c === 500 ? 'Server error. Please try again.' : e.message });
  }
});

if (require.main === module) {
  server.listen(PORT, () => {
    const m = missing();
    console.log(`KRCC dashboard running at http://localhost:${PORT}`);
    if (m.length) console.log('WARNING: not set up yet. Missing in .env: ' + m.join(', '));
  });
}
module.exports = server;
