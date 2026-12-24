'use strict';
const http = require('node:http');
const https = require('node:https');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const crypto = require('node:crypto');
const { open, tx, getMeta, snapshot, DEFAULT_SHOP } = require('./db');
const X = require('./actions');

const PUBLIC = path.join(__dirname, '..', 'public');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8' };
const CLIENT_EVENTS = new Set(['scan_ok', 'scan_not_found', 'pos_open', 'camera_open', 'camera_fail', 'client_error', 'sale_fail']);
const sha = s => crypto.createHash('sha256').update(s).digest('hex');

function createServer({ dbFile = path.join(__dirname, '..', 'data', 'pos.db'), setupCode, tls } = {}) {
  const db = open(dbFile);
  const code = setupCode || crypto.randomBytes(4).toString('hex').toUpperCase();
  const tries = new Map();
  const hasUsers = () => !!db.prepare('SELECT 1 FROM users LIMIT 1').get();

  const headers = {
    'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer',
    'Permissions-Policy': 'camera=(self), microphone=()',
    'Content-Security-Policy': "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data: blob: https://images.openfoodfacts.org; connect-src 'self' https://world.openfoodfacts.org https://images.openfoodfacts.org; media-src 'self' blob:; frame-ancestors 'none'",
  };
  function send(req, res, status, body, type = 'application/json', extra = {}) {
    let buf = Buffer.isBuffer(body) ? body : Buffer.from(type === 'application/json' ? JSON.stringify(body) : body);
    const h = { ...headers, 'Content-Type': type, 'Cache-Control': 'no-store', ...extra };
    if (buf.length > 1400 && /\bgzip\b/.test(req.headers['accept-encoding'] || '') && !type.startsWith('image/')) {
      buf = zlib.gzipSync(buf); h['Content-Encoding'] = 'gzip';
    }
    res.writeHead(status, h); res.end(buf);
  }
  function readBody(req, limit) {
    return new Promise((resolve, reject) => {
      const chunks = []; let n = 0;
      req.on('data', c => { n += c.length; if (n > limit) { reject(new X.AppError('Data terlalu besar', 413)); req.destroy(); } else chunks.push(c); });
      req.on('end', () => { try { const v = JSON.parse(Buffer.concat(chunks).toString() || '{}'); if (!v || typeof v !== 'object') throw 0; resolve(v); } catch { reject(new X.AppError('Permintaan tidak valid')); } });
      req.on('error', reject);
    });
  }
  const cookie = req => (req.headers.cookie || '').match(/(?:^|;\s*)wjw=([a-f0-9]{64})/)?.[1];
  function currentUser(req) {
    const t = cookie(req); if (!t) return null;
    const r = db.prepare('SELECT u.id,u.name,u.email,u.role FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=? AND s.expires>? AND u.active=1').get(sha(t), Date.now());
    return r ? { ...r, token: sha(t) } : null;
  }
  function startSession(res, userId, remember) {
    const token = crypto.randomBytes(32).toString('hex');
    const ttl = remember ? 30 * 864e5 : 12 * 36e5;
    db.prepare('DELETE FROM sessions WHERE expires<?').run(Date.now());
    db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(sha(token), userId, Date.now() + ttl);
    res.setHeader('Set-Cookie', `wjw=${token}; HttpOnly; SameSite=Strict; Path=/${tls ? '; Secure' : ''}${remember ? `; Max-Age=${ttl / 1000}` : ''}`);
  }
  const pub = u => u && { id: u.id, name: u.name, email: u.email, role: u.role };

  async function api(req, res, url) {
    const route = `${req.method} ${url.pathname}`;
    if (req.method !== 'GET') { // tolak permintaan lintas situs
      if (!/^application\/json/.test(req.headers['content-type'] || '')) throw new X.AppError('Content-Type harus JSON', 415);
      const origin = req.headers.origin;
      if (origin && new URL(origin).host !== req.headers.host) throw new X.AppError('Origin ditolak', 403);
    }
    if (route === 'GET /api/session')
      return send(req, res, 200, { user: pub(currentUser(req)), needsSetup: !hasUsers(), shop: { name: getMeta(db, 'shop', DEFAULT_SHOP).name } });

    if (route === 'POST /api/setup') {
      const b = await readBody(req, 25e6);
      if (hasUsers()) throw new X.AppError('Akun owner sudah ada', 409);
      if (String(b.code || '').trim().toUpperCase() !== code) throw new X.AppError('Kode setup salah. Lihat jendela server.', 403);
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
        startSession(res, id, false);
        return { notes: [] };
      });
      return send(req, res, 200, result);
    }
    if (route === 'POST /api/login') {
      const b = await readBody(req, 1e4);
      const email = String(b.email || '').trim().toLowerCase();
      const key = `${req.socket.remoteAddress}|${email}`;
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
      startSession(res, u.id, !!b.remember);
      X.log(db, 'login', u.name);
      return send(req, res, 200, { user: pub(u) });
    }

    const user = currentUser(req);
    if (!user) throw new X.AppError('Silakan masuk terlebih dahulu', 401);

    if (route === 'POST /api/logout') {
      db.prepare('DELETE FROM sessions WHERE token=?').run(user.token);
      X.log(db, 'logout', user.name);
      res.setHeader('Set-Cookie', 'wjw=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');
      return send(req, res, 200, {});
    }
    if (route === 'GET /api/state') return send(req, res, 200, { user: pub(user), state: snapshot(db, user) });
    if (route === 'GET /api/movements') {
      if (user.role === 'kasir') throw new X.AppError('Tidak diizinkan', 403);
      return send(req, res, 200, db.prepare('SELECT * FROM movements WHERE pid=? ORDER BY seq DESC LIMIT 100').all(url.searchParams.get('pid') || ''));
    }
    if (req.method === 'GET' && url.pathname.startsWith('/api/img/')) {
      const p = db.prepare('SELECT image FROM products WHERE id=?').get(url.pathname.slice(9));
      const m = p?.image?.match(/^data:(image\/\w+);base64,(.+)$/);
      if (!m) throw new X.AppError('Tidak ada foto', 404);
      return send(req, res, 200, Buffer.from(m[2], 'base64'), m[1], { 'Cache-Control': 'private, max-age=86400' });
    }
    if (route === 'POST /api/log') {
      const b = await readBody(req, 1e4);
      if (CLIENT_EVENTS.has(b.type)) X.log(db, b.type, user.name, b.detail);
      return send(req, res, 200, {});
    }
    if (route === 'GET /api/backup') {
      if (user.role !== 'owner') throw new X.AppError('Tidak diizinkan', 403);
      return send(req, res, 200, X.backup(db));
    }
    if (route === 'POST /api/restore') {
      if (user.role !== 'owner') throw new X.AppError('Tidak diizinkan', 403);
      const b = await readBody(req, 50e6);
      const result = tx(db, () => X.restore(db, b.data, user.name));
      return send(req, res, 200, { result, state: snapshot(db, user) });
    }
    if (route === 'POST /api/action') {
      const b = await readBody(req, 1e6);
      const a = Object.hasOwn(X.A, b.type) ? X.A[b.type] : null;
      if (!a) throw new X.AppError('Aksi tidak dikenal', 404);
      if (!a.roles.includes(user.role)) throw new X.AppError('Peran Anda tidak diizinkan melakukan aksi ini', 403);
      let result;
      try { result = tx(db, () => a.fn(db, b.data || {}, user)); }
      catch (e) {
        if (b.type === 'sale.checkout') X.log(db, 'sale_fail', user.name, e instanceof X.AppError ? e.message : 'kesalahan sistem');
        throw e;
      }
      return send(req, res, 200, { result: result || {}, state: snapshot(db, user) });
    }
    throw new X.AppError('Tidak ditemukan', 404);
  }

  function handler(req, res) {
    (async () => {
      const url = new URL(req.url, 'http://x');
      if (url.pathname.startsWith('/api/')) return api(req, res, url);
      const rel = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname.slice(1));
      const file = path.resolve(PUBLIC, rel);
      if (!file.startsWith(PUBLIC + path.sep) || !MIME[path.extname(file)] || !fs.existsSync(file)) return send(req, res, 404, 'Tidak ditemukan', 'text/plain');
      send(req, res, 200, fs.readFileSync(file), MIME[path.extname(file)], { 'Cache-Control': 'no-cache' });
    })().catch(e => {
      const known = e instanceof X.AppError;
      if (!known) { console.error(e); try { X.log(db, 'server_error', '-', e.message); } catch {} }
      if (!res.headersSent) send(req, res, known ? e.status : 500, { error: known ? e.message : 'Terjadi kesalahan pada server' });
    });
  }
  const server = tls ? https.createServer(tls, handler) : http.createServer(handler);
  server.on('close', () => db.close());
  return { server, db, setupCode: code, needsSetup: () => !hasUsers() };
}
module.exports = { createServer };

if (require.main === module) {
  const { TLS_CERT, TLS_KEY, PORT = 3000, HOST = '0.0.0.0', DB_FILE } = process.env;
  const tls = TLS_CERT && TLS_KEY ? { cert: fs.readFileSync(TLS_CERT), key: fs.readFileSync(TLS_KEY) } : undefined;
  const app = createServer({ dbFile: DB_FILE, tls });
  app.server.listen(+PORT, HOST, () => {
    console.log(`POS berjalan di ${tls ? 'https' : 'http'}://localhost:${PORT}`);
    if (app.needsSetup()) console.log(`KODE SETUP (untuk membuat akun owner): ${app.setupCode}`);
  });
  process.on('SIGINT', () => app.server.close(() => process.exit(0)) && app.server.closeAllConnections());
}
