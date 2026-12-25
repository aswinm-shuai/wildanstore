'use strict';

const DEFAULT_SHOP = { name: 'Warung Jajan Wildan', addr: '', phone: '' };

function init(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY, v TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE,
      pw TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN('owner','kasir','gudang')), active INTEGER NOT NULL DEFAULT 1);
    CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS categories(name TEXT PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS products(id TEXT PRIMARY KEY, sku TEXT NOT NULL UNIQUE, code TEXT NOT NULL UNIQUE COLLATE NOCASE,
      name TEXT NOT NULL, brand TEXT, variant TEXT, cat TEXT, u TEXT NOT NULL, alt TEXT NOT NULL DEFAULT '{}',
      buy REAL NOT NULL CHECK(buy>=0), sell REAL NOT NULL CHECK(sell>=0), min REAL NOT NULL DEFAULT 0,
      stock REAL NOT NULL DEFAULT 0 CHECK(stock>=0), off INTEGER NOT NULL DEFAULT 0, demo INTEGER NOT NULL DEFAULT 0,
      image TEXT, source TEXT, ph TEXT NOT NULL DEFAULT '[]', created TEXT NOT NULL, updated TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS suppliers(id TEXT PRIMARY KEY, name TEXT NOT NULL, phone TEXT);
    CREATE TABLE IF NOT EXISTS customers(id TEXT PRIMARY KEY, name TEXT NOT NULL, phone TEXT);
    CREATE TABLE IF NOT EXISTS sales(id TEXT PRIMARY KEY, no TEXT NOT NULL UNIQUE, req TEXT UNIQUE, date TEXT NOT NULL,
      items TEXT NOT NULL, subtotal REAL NOT NULL, discount REAL NOT NULL DEFAULT 0, total REAL NOT NULL, hpp REAL NOT NULL,
      paid REAL NOT NULL, pay REAL NOT NULL, method TEXT NOT NULL, cus TEXT, st TEXT NOT NULL, by TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS purchases(id TEXT PRIMARY KEY, no TEXT NOT NULL UNIQUE, req TEXT UNIQUE, date TEXT NOT NULL, sup TEXT NOT NULL,
      items TEXT NOT NULL, total REAL NOT NULL, pay TEXT NOT NULL, st TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS movements(seq INTEGER PRIMARY KEY AUTOINCREMENT, date TEXT NOT NULL, pid TEXT NOT NULL,
      type TEXT NOT NULL, q REAL NOT NULL, bal REAL NOT NULL, ref TEXT, note TEXT, by TEXT);
    CREATE INDEX IF NOT EXISTS mv_pid ON movements(pid, seq);
    CREATE TABLE IF NOT EXISTS debts(id TEXT PRIMARY KEY, type TEXT NOT NULL, party TEXT NOT NULL, ref TEXT, rid TEXT,
      total REAL NOT NULL, paid REAL NOT NULL DEFAULT 0, due TEXT, st TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS payments(id TEXT PRIMARY KEY, did TEXT NOT NULL, date TEXT NOT NULL, a REAL NOT NULL);
    CREATE TABLE IF NOT EXISTS opnames(id TEXT PRIMARY KEY, ref TEXT NOT NULL, date TEXT NOT NULL, by TEXT, items TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS activity(seq INTEGER PRIMARY KEY AUTOINCREMENT, date TEXT NOT NULL, type TEXT NOT NULL, user TEXT, detail TEXT);
    CREATE TABLE IF NOT EXISTS activity_totals(type TEXT PRIMARY KEY, n INTEGER NOT NULL);
  `);
  // harga khusus per satuan jual (database lama ditambah kolomnya, data tidak berubah)
  if (!db.prepare('PRAGMA table_info(products)').all().some(c => c.name === 'altp'))
    db.exec("ALTER TABLE products ADD COLUMN altp TEXT NOT NULL DEFAULT '{}'");
  // harga jual per kemasan yang diketik admin, dan riwayat perubahan harga modal
  if (!db.prepare('PRAGMA table_info(products)').all().some(c => c.name === 'pack'))
    db.exec("ALTER TABLE products ADD COLUMN pack TEXT NOT NULL DEFAULT ''");
  db.exec(`CREATE TABLE IF NOT EXISTS costlog(seq INTEGER PRIMARY KEY AUTOINCREMENT, date TEXT NOT NULL, pid TEXT NOT NULL,
    old REAL NOT NULL, new REAL NOT NULL, ref TEXT, note TEXT, by TEXT)`);
  if (!db.prepare('SELECT 1 AS x FROM activity_totals LIMIT 1').get())
    db.exec('INSERT OR IGNORE INTO activity_totals(type,n) SELECT type, COUNT(*) FROM activity GROUP BY type');
  const cats = db.prepare('INSERT OR IGNORE INTO categories(name) VALUES(?)');
  if (!db.prepare('SELECT 1 FROM categories LIMIT 1').get()) ['Sembako', 'Minuman', 'Snack'].forEach(c => cats.run(c));
  return db;
}

const tx = (db, fn) => {
  if (db.transaction) return db.transaction(fn); // Cloudflare
  db.exec('BEGIN IMMEDIATE');
  try { const r = fn(); db.exec('COMMIT'); return r; }
  catch (e) { db.exec('ROLLBACK'); throw e; }
};
const getMeta = (db, k, d) => { const r = db.prepare('SELECT v FROM meta WHERE k=?').get(k); return r ? JSON.parse(r.v) : d; };
const setMeta = (db, k, v) => db.prepare('INSERT INTO meta(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').run(k, JSON.stringify(v));

const productOut = p => ({ ...p, alt: JSON.parse(p.alt), altp: JSON.parse(p.altp), pack: p.pack ? JSON.parse(p.pack) : null, ph: JSON.parse(p.ph),
  image: p.image ? `/api/img/${p.id}?v=${Date.parse(p.updated) || 0}` : '' });

/** Snapshot data yang boleh dilihat peran tertentu. */
function snapshot(db, user) {
  const all = sql => db.prepare(sql).all().map(r => ({ ...r }));
  const role = user.role, owner = role === 'owner';
  const s = {
    shop: getMeta(db, 'shop', DEFAULT_SHOP),
    cats: all('SELECT name FROM categories ORDER BY rowid').map(r => r.name),
    products: all('SELECT * FROM products ORDER BY name COLLATE NOCASE').map(productOut),
    sup: all('SELECT * FROM suppliers ORDER BY name'), cus: all('SELECT * FROM customers ORDER BY name'),
    sales: [], pur: [], debts: [], pays: [], opname: [], users: [], activity: [], costs: [],
  };
  if (role !== 'gudang') {
    s.sales = all('SELECT * FROM sales ORDER BY date, no').map(x => ({ ...x, items: JSON.parse(x.items) }));
    s.debts = all('SELECT * FROM debts').filter(d => owner || d.type === 'piutang');
    s.pays = all('SELECT * FROM payments').filter(p => s.debts.some(d => d.id === p.did));
  }
  if (role !== 'kasir') {
    s.costs = all('SELECT * FROM costlog ORDER BY seq DESC LIMIT 1000');
    s.pur = all('SELECT * FROM purchases ORDER BY date, no').map(x => ({ ...x, items: JSON.parse(x.items) }));
    s.opname = all('SELECT * FROM opnames ORDER BY date').map(x => ({ ...x, items: JSON.parse(x.items) }));
  }
  if (role === 'kasir') { // harga modal & laba tidak dikirim ke kasir
    s.products.forEach(p => { delete p.buy; delete p.ph; });
    s.sales.forEach(x => { delete x.hpp; x.items.forEach(i => delete i.cost); });
  }
  if (owner) {
    s.users = all('SELECT id,name,email,role,active FROM users');
    s.activity = all('SELECT * FROM activity ORDER BY seq DESC LIMIT 2000');
    s.activityTotals = all('SELECT type, n FROM activity_totals');
  }
  return s;
}

module.exports = { init, tx, getMeta, setMeta, snapshot, DEFAULT_SHOP };
