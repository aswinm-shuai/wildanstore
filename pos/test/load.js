'use strict';
// Uji beban: 600 produk dan 5.000 transaksi di database sementara.
const { createServer } = require('../server/index.js');
const { A } = require('../server/actions.js');
const { tx, snapshot } = require('../server/db.js');
const zlib = require('node:zlib');
const { db } = createServer({ dbFile: require('node:os').tmpdir() + `/load-${process.pid}.db` });
const u = { id: 'x', name: 'Uji', role: 'owner' };
tx(db, () => { A['demo.seed'].fn(db, {}, u); for (let i = 0; i < 500; i++) A['product.save'].fn(db, { code: 'L' + i, name: 'Produk beban ' + i, u: 'pcs', buy: 1, sell: 2, min: 0, stock: 100000 }, u); });
const ids = db.prepare("SELECT id FROM products WHERE code LIKE 'L%'").all().map(r => r.id);
const time = f => { const t = performance.now(); const r = f(); return [r, performance.now() - t]; };
let done = 0;
for (const target of [1000, 5000]) {
  for (; done < target; done++) tx(db, () => A['sale.checkout'].fn(db, { req: 'r' + done, items: [0, 1, 2].map(k => ({ pid: ids[(done + k) % 500], u: 'pcs', q: 1, pr: 2 })), paid: 6, method: 'Tunai' }, u));
  const [snap, ms] = time(() => JSON.stringify(snapshot(db, u)));
  const [, one] = time(() => tx(db, () => A['sale.checkout'].fn(db, { req: 'x' + target, items: [{ pid: ids[0], u: 'pcs', q: 1, pr: 2 }], paid: 2, method: 'Tunai' }, u)));
  console.log(`${target} transaksi: simpan 1 transaksi ${one.toFixed(1)} ms, muat data ${ms.toFixed(0)} ms, ${(snap.length / 1e6).toFixed(1)} MB (${(zlib.gzipSync(snap).length / 1e3).toFixed(0)} KB terkompresi)`);
}
db.close();
