'use strict';
const crypto = require('node:crypto');
const { getMeta, setMeta, DEFAULT_SHOP } = require('./db');
const seed = require('./seed');

class AppError extends Error { constructor(msg, status = 400) { super(msg); this.status = status; } }
const fail = (m, s) => { throw new AppError(m, s); };
const uid = () => crypto.randomUUID();
const now = () => new Date().toISOString();
const r3 = n => Math.round((n + Number.EPSILON) * 1000) / 1000;
const str = (v, max = 120) => String(v ?? '').replace(/[<>\u0000-\u0008\u000b-\u001f]/g, '').trim().slice(0, max);
const need = (v, label, max) => str(v, max) || fail(`${label} wajib diisi`);
const num = (v, label, min = 0) => {
  const n = typeof v === 'string' && v.trim() === '' ? NaN : Number(v);
  if (!Number.isFinite(n) || n < min || n > 1e12) fail(`${label} tidak valid`);
  return n;
};

/* ---------- satuan ---------- */
const UNITS = ['pcs', 'butir', 'kg', 'gram', 'ons', 'liter', 'ml', 'pack', 'bungkus', 'sachet', 'botol', 'pouch', 'kaleng', 'kotak', 'box', 'cup', 'renteng', 'lusin', 'dus', 'karung', 'bal'];
// Satuan ukur dengan konversi pasti (nilai dalam gram / ml).
const METRIC = { kg: ['berat', 1000], ons: ['berat', 100], gram: ['berat', 1], liter: ['isi', 1000], ml: ['isi', 1] };
/** 1 satuan `a` = berapa satuan `b`. 0 bila tidak bisa dihitung otomatis. */
const metric = (a, b) => METRIC[a] && METRIC[b] && METRIC[a][0] === METRIC[b][0] ? METRIC[a][1] / METRIC[b][1] : 0;

/* ---------- password ---------- */
function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  return `scrypt$${salt.toString('hex')}$${crypto.scryptSync(pw, salt, 32).toString('hex')}`;
}
function checkPassword(pw, stored) {
  const eq = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
  const [kind, a, b] = stored.split('$');
  if (kind === 'scrypt') return eq(crypto.scryptSync(pw, Buffer.from(a, 'hex'), 32).toString('hex'), b);
  if (kind === 'legacy') { // akun dari aplikasi lama (localStorage)
    return eq(crypto.createHash('sha256').update('wjw' + pw).digest('hex'), a)
      || eq(Buffer.from('wjw' + pw, 'latin1').toString('base64'), a);
  }
  return false;
}
const validEmail = e => { e = str(e).toLowerCase(); if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) fail('Email tidak valid'); return e; };
const validPassword = p => { p = String(p ?? ''); if (p.length < 6 || p.length > 200) fail('Password minimal 6 karakter'); return p; };

/* ---------- helper ---------- */
const log = (db, type, user, detail = '') => {
  db.prepare('INSERT INTO activity(date,type,user,detail) VALUES(?,?,?,?)').run(now(), type, user || '-', str(detail, 300));
  db.prepare('INSERT INTO activity_totals(type,n) VALUES(?,1) ON CONFLICT(type) DO UPDATE SET n=n+1').run(type);
};
const product = (db, id) => db.prepare('SELECT * FROM products WHERE id=?').get(String(id)) || fail('Barang tidak ditemukan', 404);
const family = std => Object.fromEntries(Object.keys(METRIC).map(u => [u, metric(u, std)]).filter(x => x[1]));
const factor = (p, u) => ({ ...family(p.u), ...JSON.parse(p.alt), [p.u]: 1 })[u] || fail(`Satuan ${str(u)} tidak dikenal untuk ${p.name}`);

/** Satu-satunya jalan mengubah stok: tercatat di riwayat dan tidak boleh minus. */
function move(db, pid, type, q, ref, note, by) {
  const p = product(db, pid);
  let bal = r3(p.stock + q);
  if (bal < 0) fail(`Stok ${p.name} tidak cukup (sisa ${p.stock} ${p.u})`, 409);
  db.prepare('UPDATE products SET stock=?, updated=? WHERE id=?').run(bal, now(), pid);
  db.prepare('INSERT INTO movements(date,pid,type,q,bal,ref,note,by) VALUES(?,?,?,?,?,?,?,?)')
    .run(now(), pid, type, r3(q), bal, ref || '', note || '', by);
}
/** Satu-satunya jalan mengubah harga modal: selalu tercatat di riwayat. */
function setCost(db, pid, value, ref, note, by) {
  const p = product(db, pid);
  if (Math.abs(p.buy - value) < 1e-9) return;
  db.prepare('UPDATE products SET buy=?, updated=? WHERE id=?').run(value, now(), pid);
  db.prepare('INSERT INTO costlog(date,pid,old,new,ref,note,by) VALUES(?,?,?,?,?,?,?)').run(now(), pid, p.buy, value, ref || '', note || '', by);
}
/** Harga jual per kemasan (mis. 1 kg = Rp20.000) -> harga per satuan standar. */
function parsePack(v, std, alt) {
  const q = num(v.q, 'Isi kemasan'), price = num(v.price, 'Harga jual'), u = str(v.u, 20);
  const f = u === std ? 1 : metric(u, std) || alt[u];
  if (!f) fail(`Satuan ${u} belum punya konversi ke ${std}. Tambahkan di Satuan jual lain.`);
  if (!(q > 0)) fail('Isi kemasan harus lebih dari 0');
  return { pack: { q, u, price }, sell: price / (q * f) };
}
/** Harga jual 1 satuan `u`. Satuan ukur (gram, kg, ml, ...) selalu diturunkan dari harga kemasan;
 *  harga khusus hanya berlaku untuk kemasan seperti karung atau dus. */
const unitPrice = (p, u) => Math.round(((!metric(u, p.u) && JSON.parse(p.altp)[u]) || p.sell * factor(p, u)) * 1e6) / 1e6;
function nextNo(db, key, prefix) {
  const n = getMeta(db, key, 0) + 1;
  setMeta(db, key, n);
  return prefix + String(n).padStart(5, '0');
}
function parseAlt(v, base, known) {
  const out = {};
  const pairs = typeof v === 'string' ? v.split(',').filter(x => x.trim()).map(x => x.split('=')) : Object.entries(v || {});
  for (const [n, f] of pairs) {
    const name = str(n, 20);
    if (!name || !(Number(f) > 0) || name === base) fail('Format satuan lain salah. Contoh: dus=12');
    if (!known.includes(name)) fail(`Satuan ${name} tidak ada di pilihan`);
    out[name] = metric(name, base) || Number(f);
  }
  return out;
}
/** Harga jual khusus per satuan. Kosong = dihitung dari harga satuan standar. */
function parsePrices(v, alt, base) {
  const out = {};
  for (const [n, pr] of Object.entries(v || {}))
    if (Object.hasOwn(alt, n) && !metric(n, base) && pr !== '' && Number(pr) !== 0) out[n] = num(pr, `Harga ${n}`);
  return out;
}
/** Ganti satuan standar (mis. gram -> kg): stok dan seluruh riwayat jumlah ikut dikonversi. */
function rebase(db, p, k) {
  db.prepare('UPDATE products SET stock=?, buy=buy/?, ph=? WHERE id=?').run(r3(p.stock * k), k,
    JSON.stringify(JSON.parse(p.ph).map(h => ({ ...h, b: h.b / k, s: h.s / k }))), p.id);
  db.prepare('UPDATE costlog SET old=old/?, new=new/? WHERE pid=?').run(k, k, p.id);
  db.prepare('UPDATE movements SET q=ROUND(q*?,3), bal=ROUND(bal*?,3) WHERE pid=?').run(k, k, p.id);
  for (const table of ['sales', 'purchases', 'opnames'])
    for (const row of db.prepare(`SELECT id,items FROM ${table}`).all()) {
      const items = JSON.parse(row.items), mine = items.filter(i => i.pid === p.id);
      if (!mine.length) continue;
      for (const i of mine) {
        for (const f of ['bq', 'expected', 'count', 'delta']) if (i[f] !== undefined) i[f] = r3(i[f] * k);
        for (const f of ['cost', 'prevBuy', 'newBuy']) if (i[f] !== undefined) i[f] /= k;
      }
      db.prepare(`UPDATE ${table} SET items=? WHERE id=?`).run(JSON.stringify(items), row.id);
    }
}
function image(v) {
  v = String(v || '');
  if (!v) return '';
  if (v.length > 600000 || !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(v)) fail('Foto tidak valid atau terlalu besar');
  return v;
}
function insertProduct(db, o, stock, by) {
  const id = uid();
  db.prepare(`INSERT INTO products(id,sku,code,name,brand,variant,cat,u,alt,altp,buy,sell,min,demo,image,source,created,updated,pack)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(id, o.sku, o.code, o.name, o.brand, o.variant, o.cat, o.u,
    JSON.stringify(o.alt || {}), JSON.stringify(o.altp || {}), o.buy, o.sell, o.min, o.demo ? 1 : 0, o.image || '', o.source || 'Input manual', now(), now(), o.pack ? JSON.stringify(o.pack) : '');
  if (stock > 0) move(db, id, 'Stok awal', stock, '', o.demo ? 'Data demo' : '', by);
  return id;
}
function seedDemo(db, by) {
  seed.CATS.forEach(c => db.prepare('INSERT OR IGNORE INTO categories(name) VALUES(?)').run(c));
  const exists = db.prepare('SELECT 1 FROM products WHERE sku=? OR code=?');
  let added = 0;
  for (const p of seed.PRODUCTS) {
    if (exists.get(p.sku, p.code)) continue;
    insertProduct(db, { ...p, demo: true, source: 'Data demo' }, p.stock, by);
    added++;
  }
  return added;
}

/* ---------- aksi ---------- */
const A = {};
const def = (name, roles, fn) => { A[name] = { roles: ['owner', ...roles], fn }; };

def('product.save', ['gudang'], (db, d, u) => {
  const old = d.id ? product(db, d.id) : null;
  const unit = need(d.u, 'Satuan', 20);
  // satuan lama di luar daftar tetap diterima untuk barang yang sudah memakainya
  const known = [...UNITS, ...(old ? [old.u, ...Object.keys(JSON.parse(old.alt))] : [])];
  if (!known.includes(unit)) fail(`Satuan ${unit} tidak ada di pilihan`);
  const alt = parseAlt(d.alt, unit, known);
  const o = {
    code: str(d.code, 64) || (old ? old.code : 'WJW' + crypto.randomBytes(4).toString('hex').toUpperCase()), name: need(d.name, 'Nama'), brand: str(d.brand, 60), variant: str(d.variant, 60),
    cat: str(d.cat, 60), u: unit, alt, altp: parsePrices(d.altp ?? (old ? JSON.parse(old.altp) : {}), alt, unit), buy: 0, sell: 0, pack: null,
    min: num(d.min, 'Stok minimum'), sku: str(d.sku, 40) || (old ? old.sku : 'SKU-' + crypto.randomBytes(4).toString('hex').toUpperCase()),
  };
  if (d.pack) Object.assign(o, parsePack(d.pack, unit, alt));
  else o.sell = num(d.sell, 'Harga jual');
  const dupCode = db.prepare('SELECT name FROM products WHERE code=? AND id<>?').get(o.code, d.id || '');
  if (dupCode) fail(`Barcode sudah dipakai oleh "${dupCode.name}"`, 409);
  const dupSku = db.prepare('SELECT name FROM products WHERE sku=? AND id<>?').get(o.sku, d.id || '');
  if (dupSku) fail(`SKU sudah dipakai oleh "${dupSku.name}"`, 409);
  const keep = typeof d.image === 'string' && d.image.startsWith('/api/img/');
  if (old) {
    if (old.u !== o.u && db.prepare('SELECT 1 FROM movements WHERE pid=?').get(old.id)) {
      const k = metric(old.u, o.u);
      if (!k) fail(`Satuan standar tidak bisa diubah dari ${old.u} ke ${o.u} karena barang sudah punya riwayat stok`);
      rebase(db, old, k);
    }
    const cur = product(db, old.id); // modal tidak berubah lewat form barang
    o.buy = cur.buy;
    const ph = JSON.parse(cur.ph);
    if (Math.abs(cur.sell - o.sell * (old.u === o.u ? 1 : metric(old.u, o.u) || 1)) > 1e-9 && old.u === o.u) ph.push({ d: now(), b: cur.buy, s: cur.sell });
    db.prepare(`UPDATE products SET sku=?,code=?,name=?,brand=?,variant=?,cat=?,u=?,alt=?,altp=?,pack=?,buy=?,sell=?,min=?,image=?,source=?,ph=?,updated=? WHERE id=?`)
      .run(o.sku, o.code, o.name, o.brand, o.variant, o.cat, o.u, JSON.stringify(o.alt), JSON.stringify(o.altp), o.pack ? JSON.stringify(o.pack) : '', o.buy, o.sell, o.min,
        keep ? old.image : image(d.image), str(d.source) || old.source, JSON.stringify(ph.slice(-50)), now(), old.id);
    log(db, 'product_edit', u.name, o.name);
    return { id: old.id };
  }
  const stock = num(d.stock || 0, 'Stok awal');
  // modal stok awal dihitung dari total uang yang dibayar, bukan diketik per satuan
  o.buy = d.stockCost !== undefined && d.stockCost !== '' && stock > 0 ? num(d.stockCost, 'Total modal stok awal') / stock : num(d.buy || 0, 'Harga modal');
  const id = insertProduct(db, { ...o, image: keep ? '' : image(d.image), source: str(d.source) || 'Input manual' }, stock, u.name);
  if (o.buy > 0) db.prepare('INSERT INTO costlog(date,pid,old,new,ref,note,by) VALUES(?,?,0,?,?,?,?)').run(now(), id, o.buy, '', 'Modal stok awal', u.name);
  log(db, 'product_add', u.name, o.name);
  return { id };
});
def('product.toggle', ['gudang'], (db, d, u) => {
  const p = product(db, d.id);
  db.prepare('UPDATE products SET off=?, updated=? WHERE id=?').run(p.off ? 0 : 1, now(), p.id);
  log(db, 'product_toggle', u.name, `${p.name}: ${p.off ? 'aktif' : 'nonaktif'}`);
});
def('category.add', ['gudang'], (db, d) => {
  const c = need(d.name, 'Nama kategori', 60);
  if (!db.prepare('INSERT OR IGNORE INTO categories(name) VALUES(?)').run(c).changes) fail('Kategori sudah ada', 409);
});
def('stock.adjust', ['gudang'], (db, d, u) => {
  const p = product(db, d.id), why = need(d.why, 'Alasan');
  const mode = ['set', 'add', 'sub'].includes(d.mode) ? d.mode : 'set';
  const q = num(d.q, 'Jumlah');
  const delta = mode === 'add' ? q : mode === 'sub' ? -q : q - p.stock;
  move(db, p.id, { set: 'Penyesuaian', add: 'Tambah stok', sub: 'Pengurangan' }[mode], delta, '', why, u.name);
  log(db, 'stock', u.name, `${p.name}: ${delta > 0 ? '+' : ''}${r3(delta)} (${why})`);
});

def('cost.fix', [], (db, d, u) => {
  const p = product(db, d.id), why = need(d.why, 'Alasan'), total = num(d.total, 'Total nilai modal');
  if (!(p.stock > 0)) fail('Stok kosong. Modal akan dihitung dari pengadaan berikutnya.');
  setCost(db, p.id, total / p.stock, '', `Koreksi: ${why}`, u.name);
  log(db, 'stock', u.name, `${p.name}: koreksi modal (${why})`);
});

/** Buka kemasan besar menjadi stok eceran, mis. 1 karung Beras 5 kg -> 5 kg beras curah. Modal ikut pindah. */
def('stock.convert', ['gudang'], (db, d, u) => {
  const from = product(db, d.from), to = product(db, d.to);
  if (from.id === to.id) fail('Barang asal dan tujuan harus berbeda');
  if (to.off) fail(`${to.name} sudah nonaktif`);
  const a = r3(num(d.qtyFrom, 'Jumlah yang dibuka')), b = r3(num(d.qtyTo, 'Hasil eceran'));
  if (!(a > 0 && b > 0)) fail('Jumlah harus lebih dari 0');
  const note = `${a} ${from.u} ${from.name} → ${b} ${to.u} ${to.name}`;
  move(db, from.id, 'Pecah (keluar)', -a, '', note, u.name);
  setCost(db, to.id, (to.stock * to.buy + a * from.buy) / (to.stock + b), '', note, u.name);
  move(db, to.id, 'Pecah (masuk)', b, '', note, u.name);
  log(db, 'stock', u.name, note);
});

def('sale.checkout', ['kasir'], (db, d, u) => {
  const req = need(d.req, 'ID permintaan', 64);
  const done = db.prepare('SELECT id,no FROM sales WHERE req=?').get(req);
  if (done) return { id: done.id, no: done.no, repeated: true }; // klik ganda / kirim ulang
  if (!Array.isArray(d.items) || !d.items.length) fail('Keranjang kosong');
  if (d.items.length > 200) fail('Terlalu banyak item');
  const need_ = {};
  const items = d.items.map(c => {
    const p = product(db, c.pid);
    if (p.off) fail(`${p.name} sudah nonaktif`);
    const q = num(c.q, `Jumlah ${p.name}`);
    if (!(q > 0)) fail('Jumlah harus lebih dari 0');
    const f = factor(p, c.u), pr = unitPrice(p, c.u), bq = r3(q * f);
    if (!(bq > 0)) fail('Jumlah terlalu kecil');
    need_[p.id] = r3((need_[p.id] || 0) + bq);
    // harga yang tampil di keranjang harus sama dengan harga produk saat ini
    if (c.pr !== undefined && Math.abs(num(c.pr, `Harga ${p.name}`) - pr) * q > 1) fail(`Harga ${p.name} sudah berubah. Periksa keranjang lalu bayar lagi.`, 409);
    const line = { pid: p.id, name: p.name, cat: p.cat, u: c.u, q, pr, bq, cost: p.buy };
    if (c.amt) { // penjualan senilai uang: selisih dengan berat x harga paling banyak 1/1000 satuan
      const amt = Math.round(num(c.amt, `Nominal ${p.name}`, 1));
      if (Math.abs(amt - q * pr) > pr / 1000 + 1) fail(`Nominal ${p.name} tidak sesuai berat dan harga`);
      line.amt = amt;
    }
    return line;
  });
  for (const [pid, q] of Object.entries(need_)) {
    const p = product(db, pid);
    if (q > p.stock + 1e-9) fail(`Stok ${p.name} tidak cukup (sisa ${p.stock} ${p.u})`, 409);
  }
  const subtotal = items.reduce((s, i) => s + (i.amt || Math.round(i.q * i.pr)), 0);
  const discount = Math.round(num(d.discount || 0, 'Diskon'));
  if (discount > subtotal) fail('Diskon melebihi subtotal');
  const total = subtotal - discount;
  const pay = Math.round(num(d.paid, 'Nominal pembayaran'));
  const method = ['Tunai', 'QRIS', 'Transfer'].includes(d.method) ? d.method : fail('Metode pembayaran tidak valid');
  if (method !== 'Tunai' && pay > total) fail('Pembayaran non-tunai tidak boleh melebihi total');
  const cus = str(d.cus);
  if (cus && !db.prepare('SELECT 1 FROM customers WHERE name=?').get(cus)) fail('Pelanggan tidak terdaftar');
  if (pay < total && !cus) fail('Pembayaran kurang. Pilih pelanggan bila dicatat sebagai utang.');
  const id = uid(), no = nextNo(db, 'n_sale', 'INV-'), paid = Math.min(pay, total);
  const hpp = Math.round(items.reduce((s, i) => s + i.bq * i.cost, 0));
  db.prepare('INSERT INTO sales VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(id, no, req, now(), JSON.stringify(items), subtotal, discount, total, hpp, paid, pay, method, cus, 'ok', u.name);
  items.forEach(i => move(db, i.pid, 'Penjualan', -i.bq, no, '', u.name));
  if (paid < total) db.prepare("INSERT INTO debts VALUES(?,'piutang',?,?,?,?,0,'','open')").run(uid(), cus, no, id, total - paid);
  log(db, 'sale_ok', u.name, `${no} total ${total}`);
  return { id, no };
});
def('sale.void', ['kasir'], (db, d, u) => {
  const s = db.prepare('SELECT * FROM sales WHERE id=?').get(String(d.id)) || fail('Transaksi tidak ditemukan', 404);
  if (s.st !== 'ok') fail('Transaksi sudah dibatalkan', 409);
  db.prepare("UPDATE sales SET st='batal' WHERE id=?").run(s.id);
  JSON.parse(s.items).forEach(i => move(db, i.pid, 'Retur/Batal', i.bq, s.no, 'pembatalan', u.name));
  db.prepare("UPDATE debts SET st='void' WHERE rid=?").run(s.id);
  log(db, 'sale_void', u.name, s.no);
});

def('purchase.create', ['gudang'], (db, d, u) => {
  const req = need(d.req, 'ID permintaan', 64);
  const done = db.prepare('SELECT id,no FROM purchases WHERE req=?').get(req);
  if (done) return { ...done, repeated: true };
  if (!Array.isArray(d.items) || !d.items.length) fail('Daftar pengadaan kosong');
  const sup = need(d.sup, 'Supplier');
  if (!db.prepare('SELECT 1 FROM suppliers WHERE name=?').get(sup)) fail('Supplier tidak terdaftar');
  const pay = ['Tunai', 'Utang'].includes(d.pay) ? d.pay : fail('Pembayaran tidak valid');
  const id = uid(), no = nextNo(db, 'n_pur', 'PO-');
  const extra = Math.round(num(d.extra || 0, 'Biaya tambahan'));
  const items = d.items.map(c => {
    const p = product(db, c.pid), q = num(c.q, `Jumlah ${p.name}`), f = factor(p, c.u);
    if (!(r3(q * f) > 0)) fail('Jumlah harus lebih dari 0');
    // yang diisi admin adalah total harga; `pr` (harga per satuan) tetap diterima untuk kiriman lama
    const sum = Math.round(c.total !== undefined ? num(c.total, `Total harga ${p.name}`) : q * num(c.pr, `Harga ${p.name}`));
    return { pid: p.id, name: p.name, u: c.u, q, pr: sum / q, total: sum, bq: r3(q * f) };
  });
  const goods = items.reduce((s, i) => s + i.total, 0);
  let left = extra;
  items.forEach((i, n) => { // ongkos dibagi sesuai nilai barang; sisa pembulatan ke baris terakhir
    i.extra = n === items.length - 1 ? left : Math.round(extra * (goods ? i.total / goods : 1 / items.length));
    left -= i.extra;
    i.cost = (i.total + i.extra) / i.bq;
  });
  for (const i of items) {
    const p = product(db, i.pid);
    i.prevBuy = p.buy;
    // rata-rata tertimbang atas stok yang masih ada saat ini
    i.newBuy = (p.stock * p.buy + i.total + i.extra) / (p.stock + i.bq);
    setCost(db, p.id, i.newBuy, no, `Pengadaan dari ${sup}`, u.name);
    move(db, p.id, 'Pembelian', i.bq, no, sup, u.name);
    i.mv = db.prepare('SELECT MAX(seq) AS n FROM movements WHERE pid=?').get(p.id).n;
  }
  const total = goods + extra;
  db.prepare("INSERT INTO purchases VALUES(?,?,?,?,?,?,?,?,'ok')").run(id, no, req, now(), sup, JSON.stringify(items), total, pay);
  if (pay === 'Utang') db.prepare("INSERT INTO debts VALUES(?,'utang',?,?,?,?,0,?,'open')")
    .run(uid(), sup, no, id, total, /^\d{4}-\d\d-\d\d$/.test(d.due) ? d.due : '');
  log(db, 'purchase', u.name, `${no} total ${total}`);
  return { id, no };
});
def('purchase.void', ['gudang'], (db, d, u) => {
  const x = db.prepare('SELECT * FROM purchases WHERE id=?').get(String(d.id)) || fail('Pengadaan tidak ditemukan', 404);
  if (x.st !== 'ok') fail('Pengadaan sudah dibatalkan', 409);
  for (const i of JSON.parse(x.items).reverse()) { // dari baris terakhir, stok dicek ulang setiap kali
    const p = product(db, i.pid);
    if (p.stock + 1e-9 < i.bq) fail(`Stok ${p.name} sudah terpakai, pengadaan tidak bisa dibatalkan`, 409);
    const rest = r3(p.stock - i.bq), value = p.stock * p.buy - i.bq * i.cost;
    // belum ada pergerakan stok sesudahnya: modal dikembalikan persis; selain itu nilai pembelian dikeluarkan dari rata-rata
    const later = i.mv && db.prepare('SELECT COUNT(*) AS n FROM movements WHERE pid=? AND seq>? AND NOT (type=? AND ref=?)').get(p.id, i.mv, 'Batal Pembelian', x.no).n;
    const untouched = i.mv && later === 0 && Math.abs(p.buy - i.newBuy) < 1e-9;
    const back = untouched || (rest === 0 && i.prevBuy !== undefined) ? i.prevBuy : rest > 0 && value >= 0 ? value / rest : p.buy;
    setCost(db, p.id, back, x.no, 'Pengadaan dibatalkan', u.name);
    move(db, p.id, 'Batal Pembelian', -i.bq, x.no, '', u.name);
  }
  db.prepare("UPDATE purchases SET st='batal' WHERE id=?").run(x.id);
  db.prepare("UPDATE debts SET st='void' WHERE rid=?").run(x.id);
  log(db, 'purchase_void', u.name, x.no);
});

def('opname.save', ['gudang'], (db, d, u) => {
  const id = need(d.id, 'ID opname', 64);
  if (db.prepare('SELECT 1 FROM opnames WHERE id=?').get(id)) fail('Opname sudah disimpan', 409);
  if (!Array.isArray(d.items) || !d.items.length) fail('Tambahkan produk sebelum menyimpan');
  const ref = 'OP-' + now().replace(/\D/g, '').slice(0, 14) + '-' + id.slice(0, 4);
  const seen = new Set();
  const items = d.items.map(i => {
    const p = product(db, i.pid), count = num(i.count, `Jumlah fisik ${p.name}`);
    if (seen.has(p.id)) fail('Produk ganda dalam opname'); seen.add(p.id);
    if (Math.abs(p.stock - Number(i.expected)) > 1e-9) fail(`${p.name}: stok sistem berubah selama opname. Hitung ulang produk ini.`, 409);
    const delta = r3(count - p.stock);
    if (delta) move(db, p.id, 'Stock Opname', delta, ref, 'Penyesuaian hasil hitung fisik', u.name);
    return { pid: p.id, expected: Number(i.expected), count, delta };
  });
  db.prepare('INSERT INTO opnames VALUES(?,?,?,?,?)').run(id, ref, now(), u.name, JSON.stringify(items));
  log(db, 'stock', u.name, `${ref}: ${items.length} produk`);
});

def('person.save', ['kasir', 'gudang'], (db, d) => {
  const table = d.kind === 'sup' ? 'suppliers' : d.kind === 'cus' ? 'customers' : fail('Jenis tidak valid');
  const name = need(d.name, 'Nama'), phone = str(d.phone, 40);
  if (db.prepare(`SELECT 1 FROM ${table} WHERE name=? AND id<>?`).get(name, d.id || '')) fail('Nama sudah terdaftar', 409);
  if (d.id) {
    const old = db.prepare(`SELECT name FROM ${table} WHERE id=?`).get(d.id) || fail('Data tidak ditemukan', 404);
    db.prepare(`UPDATE ${table} SET name=?, phone=? WHERE id=?`).run(name, phone, d.id);
    if (table === 'customers') {
      db.prepare('UPDATE sales SET cus=? WHERE cus=?').run(name, old.name);
      db.prepare("UPDATE debts SET party=? WHERE party=? AND type='piutang'").run(name, old.name);
    } else {
      db.prepare('UPDATE purchases SET sup=? WHERE sup=?').run(name, old.name);
      db.prepare("UPDATE debts SET party=? WHERE party=? AND type='utang'").run(name, old.name);
    }
  } else db.prepare(`INSERT INTO ${table} VALUES(?,?,?)`).run(uid(), name, phone);
});
def('debt.pay', ['kasir'], (db, d, u) => {
  const x = db.prepare('SELECT * FROM debts WHERE id=?').get(String(d.id)) || fail('Data tidak ditemukan', 404);
  if (u.role === 'kasir' && x.type !== 'piutang') fail('Hanya owner yang boleh membayar utang supplier', 403);
  const a = Math.round(num(d.a, 'Nominal'));
  if (x.st !== 'open' || !(a > 0) || a > x.total - x.paid) fail('Nominal tidak valid');
  db.prepare('UPDATE debts SET paid=paid+? WHERE id=?').run(a, x.id);
  db.prepare('INSERT INTO payments VALUES(?,?,?,?)').run(uid(), x.id, now(), a);
  if (x.type === 'piutang') db.prepare('UPDATE sales SET paid=paid+? WHERE id=?').run(a, x.rid);
  log(db, 'debt_pay', u.name, `${x.ref} ${a}`);
});

def('profile.save', ['kasir', 'gudang'], (db, d, u) => {
  db.prepare('UPDATE users SET name=? WHERE id=?').run(need(d.name, 'Nama'), u.id);
  if (d.password) {
    const me = db.prepare('SELECT pw FROM users WHERE id=?').get(u.id);
    if (!checkPassword(String(d.current || ''), me.pw)) fail('Password lama salah');
    db.prepare('UPDATE users SET pw=? WHERE id=?').run(hashPassword(validPassword(d.password)), u.id);
    db.prepare('DELETE FROM sessions WHERE user_id=? AND token<>?').run(u.id, u.token);
  }
});
def('shop.save', [], (db, d) => setMeta(db, 'shop', { name: need(d.name, 'Nama'), addr: str(d.addr, 200), phone: str(d.phone, 40) }));
def('user.add', [], (db, d, u) => {
  const email = validEmail(d.email);
  if (db.prepare('SELECT 1 FROM users WHERE email=?').get(email)) fail('Email sudah terdaftar', 409);
  if (!['kasir', 'gudang'].includes(d.role)) fail('Peran tidak valid');
  db.prepare('INSERT INTO users(id,name,email,pw,role) VALUES(?,?,?,?,?)')
    .run(uid(), need(d.name, 'Nama'), email, hashPassword(validPassword(d.password)), d.role);
  log(db, 'user_add', u.name, `${email} (${d.role})`);
});
def('user.toggle', [], (db, d, u) => {
  const x = db.prepare('SELECT * FROM users WHERE id=?').get(String(d.id)) || fail('Akun tidak ditemukan', 404);
  if (x.role === 'owner') fail('Akun owner tidak bisa dinonaktifkan');
  db.prepare('UPDATE users SET active=? WHERE id=?').run(x.active ? 0 : 1, x.id);
  db.prepare('DELETE FROM sessions WHERE user_id=?').run(x.id);
  log(db, 'user_toggle', u.name, x.email);
});
def('user.reset', [], (db, d, u) => {
  const x = db.prepare('SELECT * FROM users WHERE id=?').get(String(d.id)) || fail('Akun tidak ditemukan', 404);
  if (x.role === 'owner') fail('Password owner diganti lewat Edit Profil');
  db.prepare('UPDATE users SET pw=? WHERE id=?').run(hashPassword(validPassword(d.password)), x.id);
  db.prepare('DELETE FROM sessions WHERE user_id=?').run(x.id);
  log(db, 'pw_reset', u.name, x.email);
});
def('demo.seed', [], (db, d, u) => ({ added: seedDemo(db, u.name) }));

/* ---------- backup / restore ---------- */
const TABLES = ['categories', 'products', 'suppliers', 'customers', 'sales', 'purchases', 'movements', 'debts', 'payments', 'opnames', 'costlog'];
function backup(db) {
  const out = { format: 'wjw-pos-2', date: now(), shop: getMeta(db, 'shop', DEFAULT_SHOP), n_sale: getMeta(db, 'n_sale', 0), n_pur: getMeta(db, 'n_pur', 0) };
  TABLES.forEach(t => { out[t] = db.prepare(`SELECT * FROM ${t}`).all(); });
  return out; // akun & password sengaja tidak diikutkan
}

/** Menerima backup versi server maupun JSON "Backup" dari aplikasi lama. Harus dipanggil di dalam transaksi. */
function restore(db, data, by) {
  const notes = [];
  if (!data || typeof data !== 'object') fail('Format backup tidak valid');
  const isNew = data.format === 'wjw-pos-2';
  if (!isNew && (!Array.isArray(data.users) || !Array.isArray(data.products))) fail('Format backup tidak valid');
  if (isNew && !TABLES.every(t => t === 'costlog' || Array.isArray(data[t]))) fail('Backup tidak lengkap');
  TABLES.forEach(t => db.prepare(`DELETE FROM ${t}`).run());
  const sid = v => /^[A-Za-z0-9_-]{1,64}$/.test(String(v)) ? String(v) : fail('ID pada backup tidak valid');
  const clean = v => typeof v === 'string' ? v.replace(/[<>]/g, '') : v;
  const deep = v => Array.isArray(v) ? v.map(deep) : v && typeof v === 'object'
    ? Object.fromEntries(Object.entries(v).map(([k, x]) => [clean(k), deep(x)])) : clean(v);
  const insert = (table, row) => {
    const cols = db.prepare(`PRAGMA table_info(${table})`).all().map(c => c.name).filter(c => row[c] !== undefined);
    db.prepare(`INSERT INTO ${table}(${cols.join(',')}) VALUES(${cols.map(() => '?').join(',')})`).run(...cols.map(c => row[c]));
  };
  if (isNew) {
    for (const t of TABLES) for (const raw of data[t] || []) {
      const row = {};
      for (const [k, v] of Object.entries(raw)) {
        if (['items', 'alt', 'altp', 'ph'].includes(k)) row[k] = JSON.stringify(deep(JSON.parse(v)));
        else if (k === 'image') row[k] = image(v);
        else row[k] = clean(v);
      }
      for (const k of ['id', 'pid', 'did', 'rid']) if (row[k]) sid(row[k]);
      insert(t, row);
    }
    setMeta(db, 'shop', deep(data.shop || DEFAULT_SHOP));
    setMeta(db, 'n_sale', Number(data.n_sale) || 0);
    setMeta(db, 'n_pur', Number(data.n_pur) || 0);
  } else {
    const o = deep(data), arr = k => Array.isArray(o[k]) ? o[k] : [];
    [...new Set([...arr('cats'), ...arr('products').map(p => p.cat)])].filter(Boolean)
      .forEach(c => db.prepare('INSERT OR IGNORE INTO categories VALUES(?)').run(c));
    const codes = new Set();
    arr('products').forEach((p, n) => {
      let code = String(p.code || 'LAMA' + n).trim();
      if (codes.has(code.toLowerCase())) {
        let i = 2; while (codes.has(`${code}-${i}`.toLowerCase())) i++;
        notes.push(`Barcode ganda "${code}" pada ${p.name} diganti menjadi "${code}-${i}"`);
        code = `${code}-${i}`;
      }
      codes.add(code.toLowerCase());
      let img = ''; try { img = image(p.image); } catch { notes.push(`Foto ${p.name} tidak dipindahkan`); }
      insert('products', { id: sid(p.id), sku: 'LAMA-' + String(n + 1).padStart(4, '0'), code, name: p.name || 'Tanpa nama', brand: p.brand || '',
        variant: p.variant || '', cat: p.cat || '', u: p.u || 'pcs', alt: JSON.stringify(p.alt || {}), buy: Math.max(0, +p.buy || 0),
        sell: Math.max(0, +p.sell || 0), min: +p.min || 0, stock: Math.max(0, r3(+p.stock || 0)), off: p.off ? 1 : 0, image: img,
        source: p.source || 'Aplikasi lama', ph: JSON.stringify(p.ph || []), created: now(), updated: now() });
      if (+p.stock < 0) notes.push(`Stok minus ${p.name} (${p.stock}) dijadikan 0`);
    });
    for (const [t, k] of [['suppliers', 'sup'], ['customers', 'cus']]) arr(k).forEach(x => insert(t, { id: sid(x.id), name: x.name, phone: x.phone || '' }));
    const pname = id => arr('products').find(p => p.id === id)?.name || '';
    arr('sales').forEach(s => insert('sales', { id: sid(s.id), no: s.no, date: s.date, items: JSON.stringify(s.items),
      subtotal: s.total, discount: 0, total: s.total, hpp: s.hpp || 0, paid: s.paid ?? s.total, pay: s.pay ?? s.total,
      method: s.method || 'Tunai', cus: s.cus || '', st: s.st, by: s.by || '-' }));
    arr('pur').forEach(x => insert('purchases', { id: sid(x.id), no: x.no, date: x.date, sup: x.sup || '-',
      items: JSON.stringify(x.items.map(i => ({ name: pname(i.pid), ...i }))), total: x.total, pay: x.pay, st: x.st }));
    arr('mv').forEach(m => insert('movements', { date: m.date, pid: sid(m.pid), type: m.type, q: m.q, bal: m.bal, ref: m.ref || '', note: m.note || '', by: m.by || '' }));
    arr('debts').forEach(x => insert('debts', { id: sid(x.id), type: x.type, party: x.party || '-', ref: x.ref, rid: x.rid, total: x.total, paid: x.paid || 0, due: x.due || '', st: x.st }));
    arr('pays').forEach(x => insert('payments', { id: sid(x.id), did: sid(x.did), date: x.date, a: x.a }));
    arr('opname').forEach(x => insert('opnames', { id: sid(x.id), ref: x.ref, date: x.date, by: x.by, items: JSON.stringify(x.items) }));
    if (o.shop) setMeta(db, 'shop', { name: o.shop.name || DEFAULT_SHOP.name, addr: o.shop.addr || '', phone: o.shop.phone || '' });
    setMeta(db, 'n_sale', Number(o.n?.s) || 0);
    setMeta(db, 'n_pur', Number(o.n?.p) || 0);
    // akun lama dipertahankan (email yang sudah ada tidak ditimpa)
    for (const x of arr('users')) {
      const email = String(x.email || '').toLowerCase();
      if (!email || !x.pw || db.prepare('SELECT 1 FROM users WHERE email=?').get(email)) continue;
      const hasOwner = db.prepare("SELECT 1 FROM users WHERE role='owner'").get();
      const role = x.role === 'owner' ? (hasOwner ? null : 'owner') : ['kasir', 'gudang'].includes(x.role) ? x.role : null;
      if (!role) { notes.push(`Akun ${email} tidak dipindahkan (owner sudah ada)`); continue; }
      insert('users', { id: uid(), name: x.name || email, email, pw: 'legacy$' + x.pw, role });
    }
  }
  log(db, 'restore', by, isNew ? 'backup server' : 'data aplikasi lama');
  return { notes, products: db.prepare('SELECT COUNT(*) n FROM products').get().n };
}

module.exports = { A, AppError, log, hashPassword, checkPassword, validEmail, validPassword, need, str, seedDemo, backup, restore };
