'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('../server/index.js');

let app, base;
const client = () => {
  let jar = '';
  const call = async (method, url, body, headers = {}) => {
    const r = await fetch(base + url, { method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), Cookie: jar, ...headers }, body: body ? JSON.stringify(body) : undefined });
    const set = r.headers.get('set-cookie'); if (set) jar = set.split(';')[0];
    return { status: r.status, body: await r.json().catch(() => ({})), headers: r.headers };
  };
  call.act = (type, data) => call('POST', '/api/action', { type, data });
  call.state = async () => (await call('GET', '/api/state')).body.state;
  return call;
};
const owner = client(), kasir = client(), gudang = client(), anon = client();
const bySku = async sku => (await owner.state()).products.find(p => p.sku === sku);
let n = 0; const req = () => 'req-' + (++n);
const sale = (c, items, extra = {}) => c.act('sale.checkout', { req: req(), items, paid: 1e7, method: 'Tunai', discount: 0, cus: '', ...extra });
const line = (p, q, u = p.u, pr = p.sell) => ({ pid: p.id, u, q, pr });

// BASE_URL=http://127.0.0.1:8787 menguji server yang sudah berjalan (mis. simulasi Cloudflare, SETUP_CODE=TESTCODE, database kosong).
test.before(async () => {
  if (process.env.BASE_URL) { base = process.env.BASE_URL; return; }
  app = createServer({ dbFile: ':memory:', setupCode: 'TESTCODE' });
  await new Promise(r => app.server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${app.server.address().port}`;
});
test.after(() => { app?.server.closeAllConnections(); app?.server.close(); });

test('setup: butuh kode, hanya sekali, mengisi 100 produk demo', async () => {
  const b = { code: 'SALAH', name: 'Owner', email: 'owner@toko.test', password: 'rahasia1', demo: true };
  assert.equal((await owner('POST', '/api/setup', b)).status, 403);
  assert.equal((await owner('POST', '/api/setup', { ...b, code: 'TESTCODE' })).status, 200);
  assert.equal((await anon('POST', '/api/setup', { ...b, code: 'TESTCODE' })).status, 409);
  const s = await owner.state();
  assert.equal(s.products.length, 100);
  assert.equal(new Set(s.products.map(p => p.code)).size, 100);
  assert.equal(new Set(s.products.map(p => p.sku)).size, 100);
  assert.ok(s.products.every(p => p.created && p.updated && p.code.startsWith('DEMO')));
});

test('auth: proteksi, validasi, login, batas percobaan, logout', async () => {
  assert.equal((await anon('GET', '/api/state')).status, 401);
  assert.equal((await anon.act('sale.checkout', {})).status, 401);
  assert.equal((await anon('POST', '/api/login', { email: 'owner@toko.test', password: 'x' })).status, 401);
  const x = client();
  assert.equal((await x('POST', '/api/login', { email: 'owner@toko.test', password: 'rahasia1' })).status, 200);
  assert.equal((await x('GET', '/api/state')).status, 200);
  await x('POST', '/api/logout', {});
  assert.equal((await x('GET', '/api/state')).status, 401);
  for (let i = 0; i < 5; i++) await x('POST', '/api/login', { email: 'brute@toko.test', password: 'salah' });
  assert.equal((await x('POST', '/api/login', { email: 'brute@toko.test', password: 'salah' })).status, 429);
});

test('akun & peran: validasi tampil, hak akses dibatasi di server', async () => {
  const add = (email, role, password = 'rahasia1') => owner.act('user.add', { name: role, email, password, role });
  assert.match((await add('k@toko.test', 'kasir', '123')).body.error, /minimal 6/);
  assert.equal((await add('k@toko.test', 'kasir')).status, 200);
  assert.equal((await add('k@toko.test', 'kasir')).status, 409);
  assert.equal((await add('g@toko.test', 'gudang')).status, 200);
  await kasir('POST', '/api/login', { email: 'k@toko.test', password: 'rahasia1' });
  await gudang('POST', '/api/login', { email: 'g@toko.test', password: 'rahasia1' });
  const k = await kasir.state(), g = await gudang.state();
  assert.ok(k.products.every(p => p.buy === undefined));
  assert.equal(k.costs.length, 0);
  assert.equal(g.sales.length + g.debts.length + g.users.length, 0);
  assert.equal((await kasir.act('product.save', {})).status, 403);
  assert.equal((await gudang.act('sale.checkout', {})).status, 403);
  assert.equal((await kasir.act('user.add', {})).status, 403);
  assert.equal((await kasir('GET', '/api/backup')).status, 403);
  const all = JSON.stringify(await owner.state());
  assert.ok(!all.includes('scrypt$'), 'hash password tidak boleh terkirim');
});

test('lintas situs ditolak', async () => {
  assert.equal((await owner('POST', '/api/action', { type: 'shop.save', data: { name: 'x' } }, { Origin: 'http://jahat.example' })).status, 403);
  assert.equal((await fetch(base + '/api/logout', { method: 'POST' })).status, 415);
  assert.equal((await fetch(base + '/..%2fserver%2findex.js')).status, 404);
});

test('skenario 1: transaksi normal, total, kembalian, stok', async () => {
  const [mi, oil, sugar] = [await bySku('MIE-001'), await bySku('MYK-001'), await bySku('GUL-001')];
  const r = await sale(kasir, [line(mi, 2), line(oil, 1), line(sugar, 1)], { paid: 50000 });
  assert.equal(r.status, 200, r.body.error);
  const s = (await owner.state()).sales.find(x => x.id === r.body.result.id);
  assert.equal(s.total, 2 * 3500 + 21000 + 18500);
  assert.equal(s.pay - s.total, 3500);
  assert.equal(s.hpp, 2 * 2700 + 18500 + 16500);
  assert.equal((await bySku('MIE-001')).stock, mi.stock - 2);
});

test('skenario 3 & 4: stok habis / tidak cukup / kurang bayar tidak mengubah apa pun', async () => {
  const before = await owner.state();
  const habis = before.products.find(p => p.stock === 0), mi = await bySku('MIE-001');
  assert.equal((await sale(kasir, [line(habis, 1)])).status, 409);
  assert.equal((await sale(kasir, [line(mi, 1), line(habis, 1)])).status, 409);
  assert.equal((await sale(kasir, [line(mi, mi.stock), line(mi, 1)])).status, 409);
  assert.match((await sale(kasir, [line(mi, 2)], { paid: 1000 })).body.error, /kurang/i);
  assert.equal((await sale(kasir, [])).status, 400);
  assert.equal((await sale(kasir, [line(mi, -1)])).status, 400);
  assert.equal((await sale(kasir, [line(mi, 1)], { discount: 999999 })).status, 400);
  const after = await owner.state();
  assert.equal(after.sales.length, before.sales.length);
  assert.equal(after.debts.length, before.debts.length);
  assert.deepEqual(after.products.map(p => p.stock), before.products.map(p => p.stock));
});

test('kirim ganda tidak membuat transaksi ganda; nomor unik', async () => {
  const mi = await bySku('MIE-002');
  const data = { req: 'sama', items: [line(mi, 1)], paid: 10000, method: 'Tunai' };
  const [a, b] = await Promise.all([kasir.act('sale.checkout', data), kasir.act('sale.checkout', data)]);
  assert.equal(a.body.result.no, b.body.result.no);
  assert.equal((await bySku('MIE-002')).stock, mi.stock - 1);
  const nos = (await owner.state()).sales.map(s => s.no);
  assert.equal(new Set(nos).size, nos.length);
});

test('dua kasir berebut stok terakhir: stok tidak minus', async () => {
  const mi = await bySku('BRS-006');
  const r = await Promise.all([sale(kasir, [line(mi, mi.stock)]), sale(owner, [line(mi, mi.stock)])]);
  assert.deepEqual(r.map(x => x.status).sort(), [200, 409]);
  assert.equal((await bySku('BRS-006')).stock, 0);
});

test('diskon, utang, pelunasan, pembatalan', async () => {
  await kasir.act('person.save', { kind: 'cus', name: 'Bu Sari' });
  const oil = await bySku('MYK-003');
  const r = await sale(kasir, [line(oil, 2)], { discount: 1000, paid: 10000, cus: 'Bu Sari' });
  assert.equal(r.status, 200, r.body.error);
  let st = await owner.state();
  const debt = st.debts.find(d => d.rid === r.body.result.id);
  assert.equal(debt.total, 2 * 20500 - 1000 - 10000);
  assert.equal((await kasir.act('debt.pay', { id: debt.id, a: debt.total + 1 })).status, 400);
  assert.equal((await kasir.act('debt.pay', { id: debt.id, a: debt.total })).status, 200);
  assert.equal((await kasir.act('sale.void', { id: r.body.result.id })).status, 200);
  assert.equal((await kasir.act('sale.void', { id: r.body.result.id })).status, 409);
  assert.equal((await bySku('MYK-003')).stock, oil.stock);
});

test('pengadaan: stok, harga rata-rata, pembatalan tidak bisa membuat minus', async () => {
  await gudang.act('person.save', { kind: 'sup', name: 'CV Sumber' });
  await gudang.act('product.save', { code: 'UJI-1', name: 'Uji Dus', u: 'pcs', alt: 'dus=12', buy: 1000, sell: 1500, min: 0, stock: 0 });
  let p = (await owner.state()).products.find(x => x.code === 'UJI-1');
  const r = await gudang.act('purchase.create', { req: req(), sup: 'CV Sumber', pay: 'Utang', items: [{ pid: p.id, u: 'dus', q: 1, pr: 12000 }, { pid: p.id, u: 'pcs', q: 12, pr: 2000 }] });
  assert.equal(r.status, 200, r.body.error);
  p = (await owner.state()).products.find(x => x.code === 'UJI-1');
  assert.equal(p.stock, 24); assert.equal(p.buy, 1500);
  await sale(kasir, [line(p, 6)]);
  assert.equal((await gudang.act('purchase.void', { id: r.body.result.id })).status, 409);
  assert.equal((await owner.state()).products.find(x => x.code === 'UJI-1').stock, 18, 'rollback penuh');
});

test('produk: barcode unik, ubah, daftarkan barcode baru, nonaktif, penyesuaian, opname', async () => {
  const p = await bySku('SNK-001');
  assert.equal((await owner.act('product.save', { ...p, code: 'demo000001' })).status, 409);
  assert.equal((await owner.act('product.save', { ...p, code: '8999999000000' })).status, 200);
  const q = await bySku('SNK-001');
  assert.equal(q.code, '8999999000000');
  assert.equal((await sale(kasir, [line(q, 1)])).status, 200);
  assert.equal((await gudang.act('stock.adjust', { id: q.id, mode: 'sub', q: 9999, why: 'uji' })).status, 409);
  await gudang.act('stock.adjust', { id: q.id, mode: 'add', q: 5, why: 'uji' });
  let cur = await bySku('SNK-001');
  assert.equal(cur.stock, q.stock - 1 + 5);
  assert.equal((await gudang.act('opname.save', { id: 'op1', items: [{ pid: q.id, expected: 999, count: 1 }] })).status, 409);
  assert.equal((await gudang.act('opname.save', { id: 'op2', items: [{ pid: q.id, expected: cur.stock, count: 7 }] })).status, 200);
  assert.equal((await bySku('SNK-001')).stock, 7);
  await owner.act('product.toggle', { id: q.id });
  assert.equal((await sale(kasir, [line(q, 1)])).status, 400);
  const mv = (await owner('GET', `/api/movements?pid=${q.id}`)).body;
  assert.equal(mv[0].bal, 7);
});

test('aktivitas tercatat tanpa password', async () => {
  await kasir('POST', '/api/log', { type: 'scan_not_found', detail: '123' });
  const s = await owner.state();
  const types = new Set(s.activityTotals.map(t => t.type));
  for (const t of ['sale_ok', 'sale_fail', 'login', 'logout', 'login_fail', 'scan_not_found', 'stock', 'product_add']) assert.ok(types.has(t), t);
  assert.ok(!JSON.stringify(s.activity).includes('rahasia1'));
});

test('backup dan restore mengembalikan data yang sama', async () => {
  const backup = (await owner('GET', '/api/backup')).body;
  const before = await owner.state();
  await sale(kasir, [line(await bySku('MNM-001'), 1)]);
  const r = await owner('POST', '/api/restore', { data: backup });
  assert.equal(r.status, 200, r.body.error);
  const after = await owner.state();
  assert.equal(after.sales.length, before.sales.length);
  assert.deepEqual(after.products.map(p => [p.code, p.stock]), before.products.map(p => [p.code, p.stock]));
  assert.equal((await owner('POST', '/api/restore', { data: { products: 1 } })).status, 400);
  assert.equal((await owner.state()).products.length, before.products.length, 'restore gagal tidak menghapus data');
});

test('impor backup aplikasi lama, akun lama tetap bisa login', async () => {
  const crypto = require('node:crypto');
  const legacy = { users: [{ id: 'u1', name: 'Wildan', email: 'lama@toko.test', pw: crypto.createHash('sha256').update('wjwpasslama').digest('hex'), role: 'owner' }],
    products: [{ id: 'p1', code: 'A', name: 'Lama A', u: 'pcs', buy: 100, sell: 200, stock: 3, min: 1 }, { id: 'p2', code: 'A', name: 'Lama B', u: 'pcs', buy: 1, sell: 2, stock: 1, min: 0 }],
    cats: ['Sembako'], sup: [], cus: [], pur: [], mv: [{ id: 'm', date: '2026-01-01T00:00:00Z', pid: 'p1', type: 'Stok awal', q: 3, bal: 3 }], debts: [], pays: [],
    sales: [{ id: 's1', no: 'INV-00007', date: '2026-01-02T00:00:00Z', items: [{ pid: 'p1', name: 'Lama A', u: 'pcs', q: 1, pr: 200, bq: 1, cost: 100 }], total: 200, hpp: 100, paid: 200, pay: 200, method: 'Tunai', cus: '', st: 'ok', by: 'Wildan' }], shop: { name: 'Toko Lama' }, n: { s: 7, p: 0 } };
  const other = createServer({ dbFile: ':memory:', setupCode: 'C' });
  await new Promise(r => other.server.listen(0, '127.0.0.1', r));
  const keep = base; base = `http://127.0.0.1:${other.server.address().port}`;
  try {
    const c = client();
    const r = await c('POST', '/api/setup', { code: 'C', legacy });
    assert.equal(r.status, 200, r.body.error);
    assert.match(r.body.notes.join(), /Barcode ganda/);
    assert.equal((await c('POST', '/api/login', { email: 'lama@toko.test', password: 'passlama' })).status, 200);
    const s = await c.state();
    assert.equal(s.products.length, 2); assert.equal(s.sales[0].no, 'INV-00007'); assert.equal(s.shop.name, 'Toko Lama');
    const p = s.products.find(x => x.code === 'A');
    const t = await c.act('sale.checkout', { req: 'z', items: [{ pid: p.id, u: 'pcs', q: 1, pr: 200 }], paid: 200, method: 'Tunai' });
    assert.equal(t.body.result.no, 'INV-00008');
  } finally { base = keep; other.server.closeAllConnections(); other.server.close(); }
});

test('reset password: owner pakai kode setup, kasir direset oleh owner', async () => {
  const x = client();
  const body = { email: 'owner@toko.test', password: 'barusekali1' };
  assert.equal((await x('POST', '/api/reset', { ...body, code: 'SALAH' })).status, 403);
  assert.equal((await x('POST', '/api/reset', { ...body, code: 'TESTCODE', email: 'k@toko.test' })).status, 403);
  assert.equal((await x('POST', '/api/reset', { ...body, code: 'testcode', password: '1' })).status, 400);
  assert.equal((await x('POST', '/api/reset', { ...body, code: 'testcode' })).status, 200);
  assert.equal((await x('POST', '/api/login', { email: body.email, password: 'rahasia1' })).status, 401);
  assert.equal((await x('POST', '/api/login', body)).status, 200);
  const users = (await x.state()).users;
  const k = users.find(u => u.role === 'kasir' && u.active), o = users.find(u => u.role === 'owner');
  assert.equal((await x.act('user.reset', { id: o.id, password: 'rahasia2' })).status, 400);
  assert.equal((await x.act('user.reset', { id: k.id, password: 'kasirbaru1' })).status, 200);
  const y = client();
  assert.equal((await y('POST', '/api/login', { email: k.email, password: 'kasirbaru1' })).status, 200);
  assert.equal((await y.act('user.reset', { id: k.id, password: 'kasirbaru2' })).status, 403);
  for (let i = 0; i < 5; i++) await y('POST', '/api/reset', { ...body, code: 'SALAH' });
  assert.equal((await y('POST', '/api/reset', { ...body, code: 'TESTCODE' })).status, 429);
});

test('barang curah: barcode boleh kosong, jumlah desimal', async () => {
  await owner('POST', '/api/login', { email: 'owner@toko.test', password: 'barusekali1' });
  const d = { code: '', name: 'Beras Curah', u: 'kg', alt: '', cat: 'Sembako', buy: 12000, sell: 14000, min: 5, stock: 0.5 };
  assert.equal((await owner.act('product.save', d)).status, 200);
  assert.equal((await owner.act('product.save', { ...d, name: 'Telur', u: 'butir', stock: 30 })).status, 200);
  const all = (await owner.state()).products, p = all.find(x => x.name === 'Beras Curah'), t = all.find(x => x.name === 'Telur');
  assert.match(p.code, /^WJW/); assert.notEqual(p.code, t.code);
  assert.equal((await owner.act('product.save', { ...d, id: p.id, sell: 15000 })).status, 200);
  assert.equal((await owner.state()).products.find(x => x.id === p.id).code, p.code);
  assert.equal((await sale(owner, [line(p, 0.25, 'kg', 15000)])).status, 200);
  assert.equal((await owner.state()).products.find(x => x.id === p.id).stock, 0.25);
});

test('beli senilai uang dan pecah karung ke eceran', async () => {
  const find = async n => (await owner.state()).products.find(x => x.name === n);
  const base = { code: '', alt: '', cat: 'Sembako', min: 0 };
  await owner.act('product.save', { ...base, name: 'Karung 5kg', u: 'karung', buy: 60000, sell: 75000, stock: 2 });
  await owner.act('product.save', { ...base, name: 'Curah Uji', u: 'kg', buy: 0, sell: 14000, stock: 0 });
  const k = await find('Karung 5kg'); let c = await find('Curah Uji');
  assert.equal((await owner.act('stock.convert', { from: k.id, to: c.id, qtyFrom: 3, qtyTo: 15 })).status, 409);
  assert.equal((await owner.act('stock.convert', { from: k.id, to: k.id, qtyFrom: 1, qtyTo: 5 })).status, 400);
  assert.equal((await owner.act('stock.convert', { from: k.id, to: c.id, qtyFrom: 1, qtyTo: 5 })).status, 200);
  c = await find('Curah Uji');
  assert.equal(c.stock, 5); assert.equal(c.buy, 12000); assert.equal((await find('Karung 5kg')).stock, 1);
  assert.equal((await sale(owner, [{ ...line(c, 0.714, 'kg', 14000), amt: 5000 }])).status, 400);
  assert.equal((await sale(owner, [{ ...line(c, 0.714, 'kg', 14000), amt: 10000 }])).status, 200);
  const s = (await owner.state()).sales.at(-1);
  assert.equal(s.total, 10000); assert.equal((await find('Curah Uji')).stock, 4.286);
});

test('satuan: pilihan tetap, konversi otomatis, harga per satuan jual, gram -> kg', async () => {
  const find = async () => (await owner.state()).products.find(x => x.name === 'Beras Satuan');
  const d = { code: '', name: 'Beras Satuan', u: 'gram', alt: { karung: 60 }, cat: 'Sembako', buy: 13000, sell: 16000, min: 1000, stock: 10000 };
  assert.equal((await owner.act('product.save', { ...d, u: 'sembarang' })).status, 400);
  assert.equal((await owner.act('product.save', { ...d, alt: { ngawur: 2 } })).status, 400);
  assert.equal((await owner.act('product.save', d)).status, 200);
  let p = await find();
  const early = await sale(owner, [line(p, 500, 'gram', 16000)]);
  assert.equal(early.status, 200, early.body.error);
  const r = await owner.act('product.save', { ...d, id: p.id, u: 'kg', alt: { gram: 999, karung: 25 }, altp: { karung: 380000 }, min: 1 });
  assert.equal(r.status, 200, r.body.error);
  p = await find();
  assert.equal(p.stock, 9.5); assert.equal(p.alt.gram, 0.001); assert.equal(p.altp.karung, 380000);
  assert.equal((await owner.act('sale.void', { id: early.body.result.id })).status, 200);
  assert.equal((await find()).stock, 10, 'batal transaksi lama mengembalikan 0,5 kg, bukan 500 kg');
  assert.equal((await owner.act('product.save', { ...d, id: p.id, u: 'pcs', alt: {} })).status, 400);
  p = await find();
  await owner.act('stock.adjust', { id: p.id, mode: 'set', q: 30, why: 'uji' });
  assert.equal((await sale(owner, [line(p, 1, 'karung', 380000), line(p, 500, 'gram', 16)])).status, 200);
  assert.equal((await find()).stock, 4.5);
});

test('skenario beras: modal rata-rata, harga kemasan, ongkir, batal, riwayat', async () => {
  const get = async name => (await owner.state()).products.find(x => x.name === name);
  const base = { code: '', u: 'gram', alt: { karung: 60000 }, cat: 'Sembako', min: 0, stock: 0, pack: { q: 1, u: 'kg', price: 20000 } };
  assert.equal((await owner.act('product.save', { ...base, name: 'Beras Naga' })).status, 200);
  let p = await get('Beras Naga');
  assert.equal(p.sell, 20); assert.equal(p.buy, 0);
  await owner.act('person.save', { kind: 'sup', name: 'Sup Beras' });
  const buy = (items, extra = 0, id = req()) => owner.act('purchase.create', { req: id, sup: 'Sup Beras', pay: 'Tunai', extra, items });
  assert.equal((await buy([{ pid: p.id, u: 'karung', q: 1, total: 720000 }])).status, 200);
  p = await get('Beras Naga'); assert.equal(p.stock, 60000); assert.equal(p.buy, 12);
  const same = req();
  const second = await buy([{ pid: p.id, u: 'kg', q: 40, total: 520000 }], 0, same);
  assert.equal((await buy([{ pid: p.id, u: 'kg', q: 40, total: 520000 }], 0, same)).body.result.repeated, true);
  p = await get('Beras Naga'); assert.equal(p.stock, 100000); assert.equal(p.buy, 12.4);
  // batal pengadaan kedua: modal dan stok kembali persis
  assert.equal((await owner.act('purchase.void', { id: second.body.result.id })).status, 200);
  p = await get('Beras Naga'); assert.equal(p.stock, 60000); assert.equal(p.buy, 12);
  await buy([{ pid: p.id, u: 'kg', q: 40, total: 520000 }]);
  const r = await sale(owner, [line(p, 250, 'gram', 20)], { paid: 5000 });
  assert.equal(r.status, 200, r.body.error);
  let st = await owner.state(); const s = st.sales.find(x => x.id === r.body.result.id);
  assert.equal(s.total, 5000); assert.equal(s.hpp, 3100); assert.equal((await get('Beras Naga')).stock, 99750);
  // harga jual berubah: modal tetap; transaksi lama tetap
  assert.equal((await owner.act('product.save', { ...base, id: p.id, name: 'Beras Naga', buy: 999, pack: { q: 1, u: 'kg', price: 22000 } })).status, 200);
  p = await get('Beras Naga'); assert.equal(p.sell, 22); assert.equal(p.buy, 12.4);
  assert.equal((await buy([{ pid: p.id, u: 'kg', q: -1, total: 1 }])).status, 400);
  assert.equal((await buy([{ pid: p.id, u: 'kg', q: 1, total: -1 }])).status, 400);
  // ongkir dibagi sesuai nilai barang; stok habis -> modal mengikuti pembelian terbaru
  await owner.act('stock.adjust', { id: p.id, mode: 'set', q: 0, why: 'uji' });
  await owner.act('product.save', { ...base, name: 'Gula Uji', alt: {}, stock: 1000, stockCost: 15000 });
  const g = await get('Gula Uji'); assert.equal(g.buy, 15);
  assert.equal((await buy([{ pid: p.id, u: 'kg', q: 10, total: 130000 }, { pid: g.id, u: 'kg', q: 1, total: 13000 }], 11000)).status, 200);
  assert.equal((await get('Beras Naga')).buy, 14); assert.equal((await get('Gula Uji')).buy, (15000 + 14000) / 2000);
  st = await owner.state();
  assert.equal(st.sales.find(x => x.id === r.body.result.id).hpp, 3100);
  assert.ok(st.costs.some(c => c.pid === p.id && c.new === 12.4));
  assert.equal((await gudang.act('cost.fix', { id: p.id, total: 1, why: 'x' })).status, 403);
  assert.equal((await owner.act('cost.fix', { id: p.id, total: 120000, why: 'salah ketik' })).status, 200);
  assert.equal((await get('Beras Naga')).buy, 12);
  const bk = (await owner('GET', '/api/backup')).body; delete bk.costlog;
  assert.equal((await owner('POST', '/api/restore', { data: bk })).status, 200, 'backup lama tanpa riwayat modal');
});

test('kasir: harga diambil dari produk, bukan dari kiriman atau harga khusus gram', async () => {
  const d = { code: '', name: 'Beras Kasir', variant: '1 kg', u: 'gram', alt: { kg: 1000 }, altp: { kg: 25000 }, cat: 'Sembako', min: 0, stock: 100000, stockCost: 1200000, pack: { q: 1, u: 'kg', price: 13000 } };
  assert.equal((await owner.act('product.save', d)).status, 200);
  const p = (await owner.state()).products.find(x => x.name === 'Beras Kasir');
  assert.equal(p.sell, 13); assert.deepEqual(p.altp, {}, 'satuan ukur tidak menyimpan harga sendiri');
  assert.equal((await sale(owner, [line(p, 250, 'gram', 25000)])).status, 409);
  for (const [q, u, total] of [[100, 'gram', 1300], [250, 'gram', 3250], [500, 'gram', 6500], [750, 'gram', 9750], [1000, 'gram', 13000], [1, 'kg', 13000], [2, 'kg', 26000]]) {
    const r = await sale(owner, [{ pid: p.id, u, q }]);
    assert.equal(r.status, 200, r.body.error);
    const s = (await owner.state()).sales.find(x => x.id === r.body.result.id);
    assert.equal(s.total, total, `${q} ${u}`);
  }
});
