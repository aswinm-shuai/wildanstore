'use strict';
// Logika API yang dipakai bersama oleh server Node (index.js) dan Cloudflare (worker.mjs).
const crypto = require('node:crypto');
const { Buffer } = require('node:buffer');
const { init, tx, getMeta, snapshot, DEFAULT_SHOP } = require('./db');
const X = require('./actions');

const CLIENT_EVENTS = new Set(['scan_ok', 'scan_not_found', 'pos_open', 'camera_open', 'camera_fail', 'client_error', 'sale_fail']);
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const HEADERS = {
  'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(self), microphone=()',
  'Content-Security-Policy': "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data: blob: https://images.openfoodfacts.org; connect-src 'self' https://world.openfoodfacts.org https://images.openfoodfacts.org; media-src 'self' blob:; frame-ancestors 'none'",
};

function createApi(db, { setupCode } = {}) {
  init(db);
  const code = setupCode ? String(setupCode).trim().toUpperCase() : '';
  const tries = new Map();
  const hasUsers = () => !!db.prepare('SELECT 1 AS x FROM users LIMIT 1').get();

  const cookie = req => (req.headers.cookie || '').match(/(?:^|;\s*)wjw=([a-f0-9]{64})/)?.[1];
  function currentUser(req) {
    const t = cookie(req); if (!t) return null;
    const r = db.prepare('SELECT u.id,u.name,u.email,u.role FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=? AND s.expires>? AND u.active=1').get(sha(t), Date.now());
    return r ? { ...r, token: sha(t) } : null;
  }
  function startSession(req, userId, remember) {
    const token = crypto.randomBytes(32).toString('hex');
    const ttl = remember ? 30 * 864e5 : 12 * 36e5;
    db.prepare('DELETE FROM sessions WHERE expires<?').run(Date.now());
    db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(sha(token), userId, Date.now() + ttl);
    return `wjw=${token}; HttpOnly; SameSite=Strict; Path=/${req.secure ? '; Secure' : ''}${remember ? `; Max-Age=${ttl / 1000}` : ''}`;
  }
  const pub = u => u && { id: u.id, name: u.name, email: u.email, role: u.role };

  async function handle(req) {
    const url = req.url, route = `${req.method} ${url.pathname}`;
    const cookies = [];
    const reply = (status, data, type = 'application/json', extra = {}) => ({ status, body: data, type, headers: extra, cookies });
    if (req.method !== 'GET') { // tolak permintaan lintas situs
      if (!/^application\/json/.test(req.headers['content-type'] || '')) throw new X.AppError('Content-Type harus JSON', 415);
      const origin = req.headers.origin;
      if (origin && new URL(origin).host !== req.headers.host) throw new X.AppError('Origin ditolak', 403);
    }
    if (route === 'GET /api/session')
      return reply(200, { user: pub(currentUser(req)), needsSetup: !hasUsers(), shop: { name: getMeta(db, 'shop', DEFAULT_SHOP).name } });

    if (route === 'POST /api/setup') {
      const b = await req.json(25e6);
      if (hasUsers()) throw new X.AppError('Akun owner sudah ada', 409);
      if (!code) throw new X.AppError('SETUP_CODE belum diatur di server', 503);
      if (String(b.code || '').trim().toUpperCase() !== code) throw new X.AppError('Kode setup salah', 403);
      const result = tx(db, () => {
        if (b.legacy) {
          const r = X.restore(db, b.legacy, 'setup');
          if (!db.prepare("SELECT 1 FROM users WHERE role='owner'").get()) throw new X.AppError('Data lama tidak memiliki akun owner');
          return r;
        }
        const id = crypto.randomUUID();
        db.prepare("INSERT INTO users(id,name,email,pw,role) VALUES(?,?,?,?,'owner')")
          .run(id, X.need(b.name, 'Nama'), X.validEmail(b.email), X.hashPassword(X.validPassword(b.password)));
        if (b.demo) X.seedDemo(db, X.str(b.name));
        cookies.push(startSession(req, id, false));
        return { notes: [] };
      });
      return reply(200, result);
    }
    // Lupa password owner: dibuktikan dengan SETUP_CODE, yang hanya diketahui pemegang server.
    if (route === 'POST /api/reset') {
      const b = await req.json(1e4);
      const key = `reset|${req.ip}`;
      const t = tries.get(key);
      if (t && t.n >= 5 && Date.now() < t.until) throw new X.AppError('Terlalu banyak percobaan. Coba lagi dalam 5 menit.', 429);
      if (!code) throw new X.AppError('SETUP_CODE belum diatur di server', 503);
      const u = db.prepare("SELECT * FROM users WHERE email=? AND role='owner'").get(String(b.email || '').trim().toLowerCase());
      if (String(b.code || '').trim().toUpperCase() !== code || !u) {
        tries.set(key, { n: t && Date.now() < t.until ? t.n + 1 : 1, until: Date.now() + 3e5 });
        X.log(db, 'login_fail', 'reset password');
        throw new X.AppError('Kode setup atau email owner salah', 403);
      }
      const pw = X.hashPassword(X.validPassword(b.password));
      tx(db, () => {
        db.prepare('UPDATE users SET pw=?, active=1 WHERE id=?').run(pw, u.id);
        db.prepare('DELETE FROM sessions WHERE user_id=?').run(u.id);
        X.log(db, 'pw_reset', u.name, u.email);
      });
      tries.delete(key);
      for (const k of tries.keys()) if (k.endsWith(`|${u.email}`)) tries.delete(k);
      return reply(200, {});
    }
    if (route === 'POST /api/login') {
      const b = await req.json(1e4);
      const email = String(b.email || '').trim().toLowerCase();
      const key = `${req.ip}|${email}`;
      const t = tries.get(key);
      if (t && t.n >= 5 && Date.now() < t.until) throw new X.AppError('Terlalu banyak percobaan. Coba lagi dalam 5 menit.', 429);
      const u = db.prepare('SELECT * FROM users WHERE email=? AND active=1').get(email);
      if (!u || !X.checkPassword(String(b.password || '').slice(0, 200), u.pw)) {
        tries.set(key, { n: t && Date.now() < t.until ? t.n + 1 : 1, until: Date.now() + 3e5 });
        X.log(db, 'login_fail', email.slice(0, 80));
        throw new X.AppError('Email atau password salah', 401);
      }
      tries.delete(key);
      if (u.pw.startsWith('legacy$')) db.prepare('UPDATE users SET pw=? WHERE id=?').run(X.hashPassword(String(b.password)), u.id);
      cookies.push(startSession(req, u.id, !!b.remember));
      X.log(db, 'login', u.name);
      return reply(200, { user: pub(u) });
    }

    const user = currentUser(req);
    if (!user) throw new X.AppError('Silakan masuk terlebih dahulu', 401);

    if (route === 'POST /api/logout') {
      db.prepare('DELETE FROM sessions WHERE token=?').run(user.token);
      X.log(db, 'logout', user.name);
      cookies.push('wjw=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');
      return reply(200, {});
    }
    if (route === 'GET /api/state') return reply(200, { user: pub(user), state: snapshot(db, user) });
    if (route === 'GET /api/movements') {
      if (user.role === 'kasir') throw new X.AppError('Tidak diizinkan', 403);
      return reply(200, db.prepare('SELECT * FROM movements WHERE pid=? ORDER BY seq DESC LIMIT 100').all(url.searchParams.get('pid') || ''));
    }
    if (req.method === 'GET' && url.pathname.startsWith('/api/img/')) {
      const p = db.prepare('SELECT image FROM products WHERE id=?').get(url.pathname.slice(9));
      const m = p?.image?.match(/^data:(image\/\w+);base64,(.+)$/);
      if (!m) throw new X.AppError('Tidak ada foto', 404);
      return reply(200, Buffer.from(m[2], 'base64'), m[1], { 'Cache-Control': 'private, max-age=86400' });
    }
    if (route === 'POST /api/log') {
      const b = await req.json(1e4);
      if (CLIENT_EVENTS.has(b.type)) X.log(db, b.type, user.name, b.detail);
      return reply(200, {});
    }
    if (route === 'GET /api/backup') {
      if (user.role !== 'owner') throw new X.AppError('Tidak diizinkan', 403);
      return reply(200, X.backup(db));
    }
    if (route === 'POST /api/restore') {
      if (user.role !== 'owner') throw new X.AppError('Tidak diizinkan', 403);
      const b = await req.json(50e6);
      const result = tx(db, () => X.restore(db, b.data, user.name));
      return reply(200, { result, state: snapshot(db, user) });
    }
    if (route === 'POST /api/action') {
      const b = await req.json(1e6);
      const a = Object.hasOwn(X.A, b.type) ? X.A[b.type] : null;
      if (!a) throw new X.AppError('Aksi tidak dikenal', 404);
      if (!a.roles.includes(user.role)) throw new X.AppError('Peran Anda tidak diizinkan melakukan aksi ini', 403);
      let result;
      try { result = tx(db, () => a.fn(db, b.data || {}, user)); }
      catch (e) {
        if (b.type === 'sale.checkout') X.log(db, 'sale_fail', user.name, e instanceof X.AppError ? e.message : 'kesalahan sistem');
        throw e;
      }
      return reply(200, { result: result || {}, state: snapshot(db, user) });
    }
    throw new X.AppError('Tidak ditemukan', 404);
  }

  const failure = e => {
    const known = e instanceof X.AppError;
    if (!known) { console.error(e); try { X.log(db, 'server_error', '-', e.message); } catch { /* abaikan */ } }
    return { status: known ? e.status : 500, body: { error: known ? e.message : 'Terjadi kesalahan pada server' }, type: 'application/json', headers: {}, cookies: [] };
  };
  return { handle: req => handle(req).catch(failure), failure, needsSetup: () => !hasUsers() };
}
module.exports = { createApi, HEADERS };
