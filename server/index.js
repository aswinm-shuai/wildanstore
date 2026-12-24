'use strict';
// Server Node.js untuk dijalankan di komputer sendiri.
const http = require('node:http');
const https = require('node:https');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const { createApi, HEADERS } = require('./api');
const { AppError } = require('./actions');

const PUBLIC = path.join(__dirname, '..', 'public');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };

function openDb(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;');
  return db;
}

function createServer({ dbFile = path.join(__dirname, '..', 'data', 'pos.db'), setupCode, tls } = {}) {
  const db = openDb(dbFile);
  const code = setupCode || crypto.randomBytes(4).toString('hex').toUpperCase();
  const api = createApi(db, { setupCode: code });

  function send(req, res, { status, body, type, headers = {}, cookies = [] }) {
    let buf = Buffer.isBuffer(body) ? body : Buffer.from(type === 'application/json' ? JSON.stringify(body) : body);
    const h = { ...HEADERS, 'Content-Type': type, 'Cache-Control': 'no-store', ...headers };
    if (cookies.length) h['Set-Cookie'] = cookies;
    if (buf.length > 1400 && /\bgzip\b/.test(req.headers['accept-encoding'] || '') && !type.startsWith('image/')) {
      buf = zlib.gzipSync(buf); h['Content-Encoding'] = 'gzip';
    }
    res.writeHead(status, h); res.end(buf);
  }
  function readBody(req, limit) {
    return new Promise((resolve, reject) => {
      const chunks = []; let n = 0;
      req.on('data', c => { n += c.length; if (n > limit) { reject(new AppError('Data terlalu besar', 413)); req.destroy(); } else chunks.push(c); });
      req.on('end', () => { try { const v = JSON.parse(Buffer.concat(chunks).toString() || '{}'); if (!v || typeof v !== 'object') throw 0; resolve(v); } catch { reject(new AppError('Permintaan tidak valid')); } });
      req.on('error', reject);
    });
  }

  function handler(req, res) {
    (async () => {
      const url = new URL(req.url, 'http://x');
      if (url.pathname.startsWith('/api/'))
        return send(req, res, await api.handle({ method: req.method, url, headers: req.headers, ip: req.socket.remoteAddress, secure: !!tls, json: limit => readBody(req, limit) }));
      const rel = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname.slice(1));
      const file = path.resolve(PUBLIC, rel);
      if (!file.startsWith(PUBLIC + path.sep) || !MIME[path.extname(file)] || !fs.existsSync(file)) return send(req, res, { status: 404, body: 'Tidak ditemukan', type: 'text/plain' });
      send(req, res, { status: 200, body: fs.readFileSync(file), type: MIME[path.extname(file)], headers: { 'Cache-Control': 'no-cache' } });
    })().catch(e => { if (!res.headersSent) send(req, res, api.failure(e)); });
  }
  const server = tls ? https.createServer(tls, handler) : http.createServer(handler);
  server.on('close', () => db.close());
  return { server, db, setupCode: code, needsSetup: api.needsSetup };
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
