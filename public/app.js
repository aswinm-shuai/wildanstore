'use strict';
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rp = n => 'Rp\u00a0' + Math.round(n || 0).toLocaleString('id-ID');
// Angka ketikan orang Indonesia: "0,5" = setengah; pada uang "14.000" = empat belas ribu.
const qn = v => String(v ?? '').trim().replace(',', '.');
const rpn = v => { const s = String(v ?? '').trim(); return /^\d{1,3}(\.\d{3})+$/.test(s) ? s.replace(/\./g, '') : s.replace(',', '.'); };
const WEIGHED = ['kg', 'liter', 'l'];
const UNITS = ['pcs', 'butir', 'kg', 'gram', 'ons', 'liter', 'ml', 'pack', 'bungkus', 'sachet', 'botol', 'pouch', 'kaleng', 'kotak', 'box', 'cup', 'renteng', 'lusin', 'dus', 'karung', 'bal'];
// Satuan ukur dengan konversi pasti (nilai dalam gram / ml).
const METRIC = { kg: ['berat', 1000], ons: ['berat', 100], gram: ['berat', 1], liter: ['isi', 1000], ml: ['isi', 1] };
/** 1 satuan `a` = berapa satuan `b`. 0 bila tidak bisa dihitung otomatis. */
const metric = (a, b) => METRIC[a] && METRIC[b] && METRIC[a][0] === METRIC[b][0] ? METRIC[a][1] / METRIC[b][1] : 0;
const qt = n => (Math.round((n || 0) * 1000) / 1000).toLocaleString('id-ID');
const rpx = n => 'Rp\u00a0' + (+n || 0).toLocaleString('id-ID', { maximumFractionDigits: 2 });
const qt6 = n => (+n).toLocaleString('id-ID', { maximumFractionDigits: 6 });
const dt = i => new Date(i).toLocaleDateString('id-ID', { day: '2-digit', month: '2-digit', year: 'numeric' });
const tm = i => new Date(i).toLocaleString('id-ID', { dateStyle: 'short', timeStyle: 'short' });
const sum = a => a.reduce((s, x) => s + x, 0);
const uid = () => crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2, 12);

let db = null;
const S = { user: null, view: 'dash', c: [], pc: [], q: '', cat: '', stat: '', busy: false, photo: '', opname: null, req: '', preq: '', sheet: false,
  pay: { cus: '', method: 'Tunai', paid: '', disc: '' }, pur: { sup: '', py: 'Tunai', due: '' },
  rep: { p: 'month', from: '', to: '', cat: '', pid: '', gran: 'day' } };
const ROLES = { owner: ['dash', 'pos', 'hist', 'prod', 'pur', 'stock', 'stocktake', 'debt', 'ppl', 'rep', 'set'], kasir: ['dash', 'pos', 'hist', 'debt', 'ppl', 'set'], gudang: ['dash', 'prod', 'pur', 'stock', 'stocktake', 'ppl', 'set'] };
const NAMES = { dash: 'Dashboard', pos: 'Kasir', hist: 'Riwayat', prod: 'Barang', pur: 'Pengadaan', stock: 'Stok', stocktake: 'Stock Opname', debt: 'Utang/Piutang', ppl: 'Supplier & Pelanggan', rep: 'Laporan', set: 'Pengaturan' };

/* ---------- ikon & bunga ---------- */
const ICONS = {
  dash: 'M3 11l9-8 9 8M5 10v10h14V10', pos: 'M3 4h2l2.4 11h10.8L21 7H6M9 20h.01M17 20h.01', hist: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6',
  prod: 'M12 3l8 4v10l-8 4-8-4V7zM4 7l8 4 8-4M12 11v10', pur: 'M3 6h11v10H3zM14 10h4l3 3v3h-7M7 19h.01M17 19h.01', stock: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  stocktake: 'M9 4h6v3H9zM9 5H5v16h14V5h-4M8 14l3 3 5-6', debt: 'M3 7h18v12H3zM3 11h18M7 15h4', ppl: 'M9 11a4 4 0 100-8 4 4 0 000 8zM2 21c0-4 3-6 7-6s7 2 7 6M17 4a4 4 0 010 7M22 21c0-3-2-5-4-6',
  rep: 'M4 4v16h16M7 15l4-5 3 3 5-7', set: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21c0-4 4-6 8-6s8 2 8 6', menu: 'M4 6h16M4 12h16M4 18h16', out: 'M10 4H4v16h6M15 8l5 4-5 4M20 12H9',
  cam: 'M4 7h4l2-3h4l2 3h4v13H4zM12 17a4 4 0 100-8 4 4 0 000 8z' };
const icon = n => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[n]}"/></svg>`;
const flower = cls => `<svg class="${cls}" viewBox="-20 -20 40 40" aria-hidden="true">${[0, 72, 144, 216, 288].map(a => `<path transform="rotate(${a})" d="M0 0C-9-6-9-17-3-18L0-14 3-18C9-17 9-6 0 0Z" fill="#F4C7D7"/>`).join('')}<circle r="3.5" fill="#C76F96"/></svg>`;
function petals() {
  $('#petals').innerHTML = [...Array(9)].map((_, i) => `<i style="left:${(i * 11 + 4) % 100}%;animation-delay:${-i * 2.7}s;animation-duration:${16 + (i % 4) * 4}s"></i>`).join('') + flower('bgf a') + flower('bgf b');
}

/* ---------- server ---------- */
async function api(method, url, body) {
  let res;
  try { res = await fetch(url, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined }); }
  catch { throw Error('Tidak bisa terhubung ke server. Periksa jaringan, lalu coba lagi.'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && S.user) { S.user = null; db = null; closeM(); authView(); }
    throw Error(data.error || 'Permintaan gagal');
  }
  return data;
}
async function refresh() { const r = await api('GET', '/api/state'); S.user = r.user; db = r.state; }
/** Jalankan aksi di server; data lokal diganti dengan data terbaru dari server. */
async function run(type, data) { const r = await api('POST', '/api/action', { type, data }); db = r.state; return r.result; }
const track = (type, detail) => { if (S.user) api('POST', '/api/log', { type, detail: String(detail || '').slice(0, 200) }).catch(() => {}); };
const attempt = async fn => { if (S.busy) return; S.busy = true; try { await fn(); } catch (e) { toast(e.message, 'danger'); } finally { S.busy = false; } };
addEventListener('error', e => track('client_error', e.message));
addEventListener('unhandledrejection', e => track('client_error', e.reason?.message));

function toast(m, t) { const d = document.createElement('div'); d.className = t || ''; d.textContent = m; $('#ts').append(d); while ($('#ts').children.length > 2) $('#ts').firstChild.remove(); setTimeout(() => d.remove(), 3500); }

const family = std => Object.fromEntries(Object.keys(METRIC).map(u => [u, metric(u, std)]).filter(x => x[1]));
const BIG = { gram: 'kg', ml: 'liter' }; // satuan kecil ditampilkan juga per kg / liter
const SMALL = ['gram', 'ml'];
/** Harga per satuan standar yang mudah dibaca, mis. "Rp12.400 / kg · Rp12,4 / gram". */
const perUnit = (p, v) => BIG[p.u] ? `${rpx(v * 1000)} / ${BIG[p.u]}<br><small class="m">${rpx(v)} / ${esc(p.u)}</small>` : `${rpx(v)} / ${esc(p.u)}`;
const packOf = p => p.pack || (BIG[p.u] ? { q: 1, u: BIG[p.u], price: Math.round(p.sell * 1000) } : { q: 1, u: p.u, price: p.sell });
const sellTag = p => { const k = packOf(p); return `${rpx(k.price)} / ${qt(k.q)} ${esc(k.u)}`; };
const P = id => db.products.find(p => p.id === id), U = p => ({ ...family(p.u), ...(p.alt || {}), [p.u]: 1 }), fac = (p, u) => U(p)[u] || 1;
const act = () => db.products.filter(p => !p.off);
const okS = () => db.sales.filter(s => s.st === 'ok');
const stat = p => p.stock <= 0 ? 'habis' : p.stock <= p.min ? 'menipis' : 'aman';
const badge = p => `<span class="bd ${stat(p)}">${stat(p)}</span>`;
const thumb = p => p.image ? `<img class="product-photo" src="${esc(p.image)}" alt="" loading="lazy">` : `<span class="product-photo ph">${esc((p.name || '?')[0])}</span>`;

/* ---------- modal ---------- */
function modal(title, fields, ok, btn) {
  $('#M').innerHTML = `<div class="mb"><div class="card sheet"><h3>${title}</h3><form id="mf" novalidate>${fields.map(f => `<${f.t === 'block' ? 'div' : 'label'}>${f.l}${f.t === 'select' ? `<select name="${f.n}">${f.o.map(o => `<option value="${esc(o[0])}" ${o[0] === f.v ? 'selected' : ''}>${esc(o[1])}</option>`).join('')}</select>` : f.t === 'area' ? `<textarea name="${f.n}" rows="6">${esc(f.v)}</textarea>` : f.t === 'file' ? `<input name="${f.n}" type="file" accept="${f.a || 'image/*'}">` : f.t === 'html' || f.t === 'block' ? f.v : `<input name="${f.n}" type="${f.t === 'rp' || f.t === 'dec' ? 'text' : f.t || 'text'}" ${f.t === 'rp' ? 'inputmode="numeric"' : f.t === 'dec' ? 'inputmode="decimal"' : ''} value="${esc(f.v ?? '')}" ${f.r ? 'required' : ''} step="any" ${f.t === 'number' ? 'min="0" inputmode="decimal"' : ''}>`}</${f.t === 'block' ? 'div' : 'label'}>`).join('')}<div class="row end"><button type="button" class="b2" onclick="closeM()">Tutup</button>${ok ? `<button class="b1" id="mok">${btn || 'Simpan'}</button>` : ''}</div></form></div></div>`;
  const photo = $('#mf [name=photo]');
  if (photo) photo.onchange = async () => { if (photo.files[0]) try { S.photo = await compressImage(photo.files[0]); $('#photoPreview').innerHTML = `<img class="product-photo" src="${S.photo}" alt="Pratinjau foto">`; } catch { toast('Foto gagal diproses', 'danger'); } };
  $('#mf').onsubmit = async e => {
    e.preventDefault(); if (!ok) return;
    const form = e.target;
    if (!form.reportValidity()) return;
    const btnEl = $('#mok'); btnEl.disabled = true;
    const data = Object.fromEntries(new FormData(form));
    for (const f of fields) if (data[f.n] !== undefined && (f.t === 'rp' || f.t === 'dec')) data[f.n] = (f.t === 'rp' ? rpn : qn)(data[f.n]);
    try { if (await ok(data, form) !== false) { closeM(); render(); } }
    catch (x) { toast(x.message, 'danger'); }
    finally { btnEl.disabled = false; }
  };
}
function info(h) { $('#M').innerHTML = `<div class="mb"><div class="card sheet">${h}<div class="row end"><button class="b2" onclick="closeM()">Tutup</button></div></div></div>`; }
function confirmBox(msg, fn) {
  window._cf = () => { closeM(); attempt(async () => { await fn(); render(); }); };
  info(`<p>${msg}</p><button class="b1 rd" onclick="_cf()">Ya, lanjutkan</button>`);
}
const tbl = (h, r) => r.length ? `<div class="tw"><table class="rt"><tr>${h.map(x => `<th>${x}</th>`).join('')}</tr>${r.map(x => `<tr>${x.map((c, i) => `<td data-l="${h[i]}">${c}</td>`).join('')}</tr>`).join('')}</table></div>` : `<div class="empty">${flower('mini')}<br>Belum ada data</div>`;
const opts = (list, v) => list.map(o => `<option value="${esc(o[0])}" ${o[0] === v ? 'selected' : ''}>${esc(o[1])}</option>`).join('');
const kpi = list => `<div class="g">${list.map(([a, b]) => `<div class="k"><small>${a}</small><b>${b}</b></div>`).join('')}</div>`;

/* ---------- auth ---------- */
const deco = () => `${flower('corner tl')}${flower('corner tr')}${flower('corner bl')}${flower('corner br')}`;
function authView() {
  $('#root').innerHTML = `${deco()}<div class="auth"><div class="card"><div class="logo"><i>W</i>Warung Jajan Wildan</div>
  <form onsubmit="return doLogin(event)"><label>Email<input name="email" type="email" autocomplete="username" required></label><label>Password<input name="password" type="password" autocomplete="current-password" required></label><label class="row"><input type="checkbox" name="remember"> Ingat saya</label><button class="b1 wide">Masuk</button></form>
  <p class="m">Akun kasir dan admin gudang dibuat oleh owner di Pengaturan.</p><button type="button" class="b2 wide" onclick="resetView()">Lupa password owner?</button></div></div>`;
}
function resetView() {
  $('#root').innerHTML = `${deco()}<div class="auth"><div class="card"><div class="logo"><i>W</i>Reset password owner</div>
  <p class="m">Isi kode setup (SETUP_CODE) toko. Kasir dan admin gudang: minta owner mereset dari Pengaturan.</p>
  <form onsubmit="return doReset(event)"><label>Kode setup<input name="code" type="password" required autocomplete="off"></label><label>Email owner<input name="email" type="email" autocomplete="username" required></label><label>Password baru (min 6)<input name="password" type="password" minlength="6" autocomplete="new-password" required></label><button class="b1 wide">Simpan password baru</button></form>
  <button type="button" class="b2 wide" onclick="authView()">Kembali</button></div></div>`;
}
function doReset(e) {
  e.preventDefault(); const f = Object.fromEntries(new FormData(e.target));
  attempt(async () => { await api('POST', '/api/reset', f); authView(); toast('Password diganti. Silakan masuk.'); });
  return false;
}
function setupView() {
  $('#root').innerHTML = `${deco()}<div class="auth"><div class="card"><div class="logo"><i>W</i>Pengaturan awal toko</div>
  <p class="m">Masukkan kode setup (SETUP_CODE di hosting, atau yang tampil di jendela server).</p>
  <form onsubmit="return doSetup(event)"><label>Kode setup<input name="code" required autocomplete="off"></label><label>Nama owner<input name="name" required></label><label>Email<input name="email" type="email" required></label><label>Password (min 6)<input name="password" type="password" minlength="6" required></label><label class="row"><input type="checkbox" name="demo"> Isi 100 produk demo (harga & barcode contoh)</label><button class="b1 wide">Buat akun owner</button></form>
  <details><summary>Pindahkan data dari aplikasi lama</summary><p class="m">Di aplikasi lama buka Pengaturan → Backup, salin semua teksnya, lalu tempel di sini. Isi juga kode setup di atas. Akun lama ikut dipindahkan.</p><textarea id="legacy" rows="4" aria-label="Data JSON aplikasi lama"></textarea><button class="b2 wide" onclick="doImport()">Pindahkan data</button></details></div></div>`;
}
function doSetup(e) {
  e.preventDefault(); const f = Object.fromEntries(new FormData(e.target));
  attempt(async () => { await api('POST', '/api/setup', { ...f, demo: !!f.demo }); await start(); });
  return false;
}
function doImport() {
  attempt(async () => {
    let legacy; try { legacy = JSON.parse($('#legacy').value); } catch { throw Error('Teks backup bukan JSON yang valid'); }
    const r = await api('POST', '/api/setup', { code: $('[name=code]').value, legacy });
    authView(); toast('Data dipindahkan. Masuk dengan akun lama Anda.');
    if (r.notes?.length) info(`<h3>Catatan pemindahan</h3><ul>${r.notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul>`);
  });
}
function doLogin(e) {
  e.preventDefault(); const f = Object.fromEntries(new FormData(e.target));
  attempt(async () => { await api('POST', '/api/login', { ...f, remember: !!f.remember }); S.view = 'dash'; await start(); });
  return false;
}
function logout() {
  attempt(async () => { await api('POST', '/api/logout', {}); S.user = null; db = null; S.c = []; S.pc = []; S.opname = null; S.sheet = false; closeM(); authView(); });
}

/* ---------- shell ---------- */
function shell() {
  const views = ROLES[S.user.role];
  const bottom = (S.user.role === 'owner' ? ['dash', 'pos', 'prod', 'rep', 'set'] : S.user.role === 'kasir' ? ['dash', 'pos', 'hist', 'debt', 'set'] : ['dash', 'prod', 'stock', 'pur', 'set']);
  const short = { dash: 'Home', set: 'Profil', debt: 'Utang' };
  $('#root').innerHTML = `<div id="app"><header class="top"><button class="b2" onclick="drawer()" aria-label="Buka menu">${icon('menu')}</button><b>${esc(db.shop.name)}</b>${flower('mini spin')}</header>
  <div id="shade" onclick="drawer(false)"></div><nav id="side"><div class="logo"><i>W</i>Wildan Store</div>${views.map(v => `<a href="#" class="n_${v}" onclick="go('${v}');return false">${icon(v)}${NAMES[v]}</a>`).join('')}<a href="#" onclick="logout();return false">${icon('out')}Keluar</a></nav><main id="main"></main>
  <div class="bnav">${bottom.map(v => `<a href="#" class="n_${v}" onclick="go('${v}');return false">${icon(v)}<span>${short[v] || NAMES[v]}</span></a>`).join('')}</div></div>`;
  render();
}
const drawer = (on = !$('#side').classList.contains('open')) => { $('#side').classList.toggle('open', on); $('#shade').classList.toggle('open', on); };
function go(v) {
  if (!ROLES[S.user.role].includes(v)) return;
  S.view = v; S.q = ''; S.cat = ''; S.stat = ''; S.sheet = false; drawer(false);
  if (v === 'pos') track('pos_open');
  attempt(async () => { await refresh(); render(); scrollTo(0, 0); });
}
function render() {
  const m = $('#main'); if (!m || !db) return;
  $$('nav a, .bnav a').forEach(a => a.classList.toggle('on', a.classList.contains('n_' + S.view)));
  m.className = 'v-' + S.view;
  m.innerHTML = `<div class="head"><h2>${NAMES[S.view]}</h2>${S.view === 'dash' ? flower('mini') + flower('mini small') : ''}</div>` + V[S.view]();
  if (S.view === 'stocktake' && S.opname) renderOpnameRows();
  if (S.view === 'pos' && matchMedia('(pointer:fine)').matches) $('#posScan').focus();
}

/* ---------- grafik ---------- */
function bars(data, money = true) {
  if (!data.length || !data.some(d => d[1])) return '<div class="empty">Belum ada penjualan pada periode ini</div>';
  const mx = Math.max(...data.map(d => d[1])), w = Math.max(320, data.length * 42);
  return `<div class="tw"><svg class="chart" viewBox="0 0 ${w} 150" style="min-width:${Math.min(w, 900)}px" role="img" aria-label="Grafik batang">${data.map(([l, v], i) => { const x = i * (w / data.length) + 6, bw = w / data.length - 12, h = v / mx * 105; return `<rect x="${x}" y="${125 - h}" width="${bw}" height="${h}" rx="4"><title>${esc(l)}: ${money ? rp(v) : v}</title></rect>${v ? `<text x="${x + bw / 2}" y="${120 - h}">${money ? (v >= 1e6 ? (v / 1e6).toFixed(1) + 'jt' : v >= 1e3 ? Math.round(v / 1e3) + 'rb' : v) : v}</text>` : ''}<text x="${x + bw / 2}" y="140">${esc(l)}</text>`; }).join('')}</svg></div>`;
}
const hbars = data => data.length ? data.map(([n, v, label]) => `<div class="hb"><span>${esc(n)}</span><span>${label}</span><i style="width:${Math.max(2, v / data[0][1] * 100)}%"></i></div>`).join('') : '<div class="empty">Belum ada penjualan</div>';

/* ---------- periode ---------- */
const day0 = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
function range() {
  const n = new Date(), t = day0(n), end = new Date(t.getFullYear(), t.getMonth(), t.getDate() + 1), r = S.rep;
  if (r.p === 'day') return [t, end];
  if (r.p === 'week') return [new Date(t.getFullYear(), t.getMonth(), t.getDate() - 6), end];
  if (r.p === 'month') return [new Date(n.getFullYear(), n.getMonth(), 1), end];
  if (r.p === 'year') return [new Date(n.getFullYear(), 0, 1), end];
  if (r.p === 'range') { const a = r.from ? new Date(r.from + 'T00:00') : new Date(0), b = r.to ? new Date(r.to + 'T00:00') : t; return [a, new Date(b.getFullYear(), b.getMonth(), b.getDate() + 1)]; }
  return [new Date(0), end];
}
const inR = (d, [a, b]) => { const x = new Date(d); return x >= a && x < b; };
function bucket(d, g) {
  const x = new Date(d);
  if (g === 'month') return [new Date(x.getFullYear(), x.getMonth(), 1), x.toLocaleDateString('id-ID', { month: 'short', year: '2-digit' })];
  const s = g === 'week' ? new Date(x.getFullYear(), x.getMonth(), x.getDate() - (x.getDay() + 6) % 7) : day0(x);
  return [s, `${s.getDate()}/${s.getMonth() + 1}`];
}
function series(rows, g, val) {
  const m = new Map();
  rows.forEach(r => { const [s, l] = bucket(r.date, g); const k = s.getTime(); const e = m.get(k) || [l, 0]; e[1] += val(r); m.set(k, e); });
  return [...m].sort((a, b) => a[0] - b[0]).slice(-31).map(x => x[1]);
}
/** Baris penjualan setelah filter; diskon transaksi dibagi proporsional ke tiap barang. */
function report() {
  const rg = range(), f = S.rep, filtered = f.cat || f.pid;
  const sales = okS().filter(s => inR(s.date, rg)).map(s => {
    const k = s.subtotal ? s.total / s.subtotal : 1;
    const lines = s.items.filter(i => (!f.pid || i.pid === f.pid) && (!f.cat || (i.cat || P(i.pid)?.cat) === f.cat))
      .map(i => ({ ...i, cat: i.cat || P(i.pid)?.cat || 'Lainnya', net: lt(i) * k, hp: i.bq * (i.cost || 0) }));
    return { ...s, lines, rev: filtered ? sum(lines.map(l => l.net)) : s.total, cost: filtered ? sum(lines.map(l => l.hp)) : s.hpp };
  }).filter(s => s.lines.length);
  const prod = {}, cat = {};
  sales.forEach(s => s.lines.forEach(l => {
    const p = prod[l.pid] ||= { name: P(l.pid)?.name || l.name, size: P(l.pid)?.variant || '', u: P(l.pid)?.u || '', q: 0, o: 0 };
    p.q += l.bq; p.o += l.net; cat[l.cat] = (cat[l.cat] || 0) + l.net;
  }));
  return { rg, sales, prod, cat };
}
const purDetail = x => x.items.map(i => `${esc(i.name || P(i.pid)?.name)} ${qt(i.q)} ${esc(i.u)} · ${rp(i.total ?? i.q * i.pr)}`).join('<br>') + (sum(x.items.map(i => i.extra || 0)) ? `<br><small class="m">Biaya tambahan ${rp(sum(x.items.map(i => i.extra || 0)))}</small>` : '');
const pname = p => p.name + (p.variant ? ` ${p.variant}` : '');
const prodRank = prod => Object.values(prod).sort((a, b) => b.o - a.o).slice(0, 10).map(p => [`${p.name} ${p.size}`, p.o, `${qt(p.q)} ${p.u} · ${rp(p.o)}`]);

/* ---------- views ---------- */
const V = {
  dash() {
    const role = S.user.role, low = act().filter(p => p.stock <= p.min);
    const quick = [['pos', 'Transaksi baru'], ['prod', 'Kelola barang'], ['pur', 'Pengadaan'], ['rep', 'Laporan'], ['stocktake', 'Stock opname']].filter(q => ROLES[role].includes(q[0]));
    const lowCard = `<div class="card"><b>Stok menipis / habis (${low.length})</b>${low.length ? `<div class="chips wrap">${low.slice(0, 20).map(p => `<span class="bd ${stat(p)}">${esc(pname(p))}: ${qt(p.stock)} ${esc(p.u)}</span>`).join('')}</div>` : '<p class="m">Semua stok aman.</p>'}</div>`;
    const actions = `<div class="row quick">${quick.map(([v, l]) => `<button class="b2" onclick="go('${v}')">${icon(v)}${l}</button>`).join('')}</div>`;
    if (role === 'gudang') return actions + kpi([['Total produk', act().length], ['Stok menipis', low.length], ['Nilai persediaan', rp(sum(db.products.map(p => p.stock * p.buy)))]]) + lowCard;
    const s = okS(), today = day0(new Date()), tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
    const td = s.filter(x => inR(x.date, [today, tomorrow])), mo = s.filter(x => inR(x.date, [new Date(today.getFullYear(), today.getMonth(), 1), tomorrow]));
    const week = [...Array(7)].map((_, i) => { const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 6 + i); return [`${d.getDate()}/${d.getMonth() + 1}`, sum(s.filter(x => new Date(x.date).toDateString() === d.toDateString()).map(x => x.total))]; });
    const dp = t => sum(db.debts.filter(d => d.type === t && d.st !== 'void').map(d => d.total - d.paid));
    const cards = [['Pendapatan hari ini', rp(sum(td.map(x => x.total)))], ['Transaksi hari ini', td.length], ['Total produk', act().length], ['Stok menipis', low.length], ['Omzet 7 hari', rp(sum(week.map(w => w[1])))], ['Omzet bulan ini', rp(sum(mo.map(x => x.total)))], ['Rata-rata transaksi', rp(mo.length ? sum(mo.map(x => x.total)) / mo.length : 0)], ['Piutang pelanggan', rp(dp('piutang'))]];
    if (role === 'owner') cards.push(['Laba kotor bulan ini', rp(sum(mo.map(x => x.total - x.hpp)))], ['Nilai persediaan', rp(sum(db.products.map(p => p.stock * p.buy)))], ['Utang supplier', rp(dp('utang'))]);
    const top = {}; mo.forEach(x => x.items.forEach(i => { const p = P(i.pid), t = top[i.pid] ||= [p ? pname(p) : i.name, 0]; t[1] += lt(i); }));
    const tl = Object.values(top).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([n, v]) => [n, v, rp(v)]);
    return actions + kpi(cards) + `<div class="two"><div class="card"><b>Penjualan 7 hari</b>${bars(week)}</div><div class="card"><b>Produk terlaris bulan ini</b>${hbars(tl)}</div></div>` + lowCard;
  },
  pos() {
    return `<div class="pos"><div><div class="card scanbar"><div class="row"><input id="posScan" placeholder="Scan / ketik barcode, lalu Enter" autocomplete="off" enterkeyhint="done" onkeydown="handleScanKey(event,'pos')" class="grow" aria-label="Barcode"><button class="b1" onclick="startCamera('pos')">${icon('cam')}Scan kamera</button></div></div>${catalog('s')}</div>
    <div id="cart" class="card cartbox ${S.sheet ? 'open' : ''}">${cartHTML('s')}</div></div><button id="cartbar" class="b1 cartbar" onclick="sheet(true)">${cartBar()}</button>`;
  },
  pur() {
    return `<div class="pos"><div>${catalog('p')}</div><div id="cart" class="card cartbox static">${cartHTML('p')}</div></div><h3>Riwayat Pengadaan</h3><div class="card">${tbl(['No', 'Tanggal', 'Supplier', 'Rincian', 'Total', 'Bayar', 'Status', 'Aksi'], db.pur.slice().reverse().slice(0, 50).map(x => [esc(x.no), dt(x.date), esc(x.sup), purDetail(x), rp(x.total), x.pay, x.st, x.st === 'ok' ? `<button class="b2 bs" onclick="voidP('${x.id}')">Batalkan</button>` : '-']))}</div>`;
  },
  hist() {
    return `<input placeholder="Cari nomor atau pelanggan" value="${esc(S.q)}" oninput="S.q=this.value;$('#tb').innerHTML=histTbl()" aria-label="Cari transaksi"><div class="card" id="tb">${histTbl()}</div>`;
  },
  prod() {
    return `<div class="row"><button class="b1" onclick="prodForm()">+ Barang</button><button class="b2" onclick="catForm()">+ Kategori</button></div>${filters('prodTbl')}<div class="card" id="tb">${prodTbl()}</div>`;
  },
  stock() { return filters('stockTbl') + `<div class="card" id="tb">${stockTbl()}</div>`; },
  stocktake() { return stocktakeView(); },
  debt() {
    const r = t => tbl(['Pihak', 'Ref', 'Total', 'Terbayar', 'Sisa', 'Jatuh tempo', 'Status', 'Aksi'], db.debts.filter(d => d.type === t).map(d => [esc(d.party), esc(d.ref), rp(d.total), rp(d.paid), rp(d.total - d.paid), d.due ? dt(d.due) : '-', d.st === 'void' ? 'batal' : d.paid >= d.total ? 'Lunas' : 'Belum lunas', d.st === 'open' && d.paid < d.total ? `<button class="b1 bs" onclick="payForm('${d.id}')">Bayar</button>` : '-']));
    return `<h3>Piutang Pelanggan</h3><div class="card">${r('piutang')}</div>` + (S.user.role === 'owner' ? `<h3>Utang Supplier</h3><div class="card">${r('utang')}</div>` : '');
  },
  ppl() {
    const role = S.user.role;
    const b = (k, t) => `<div class="card"><div class="row sp"><b>${t}</b><button class="b1 bs" onclick="perForm('${k}')">+ Tambah</button></div>${tbl(['Nama', 'Kontak', 'Transaksi', 'Aksi'], db[k].map(x => [esc(x.name), esc(x.phone) || '-', (k === 'cus' ? (role === 'gudang' ? '-' : db.sales.filter(s => s.cus === x.name).length) : (role === 'kasir' ? '-' : db.pur.filter(s => s.sup === x.name).length)), `<button class="b2 bs" onclick="perForm('${k}','${x.id}')">Edit</button>`]))}</div>`;
    return b('sup', 'Supplier') + b('cus', 'Pelanggan');
  },
  rep() {
    const f = S.rep, { rg, sales, prod, cat } = report(), rev = sum(sales.map(s => s.rev)), cost = sum(sales.map(s => s.cost));
    const set = (k) => `onchange="S.rep.${k}=this.value;render()"`;
    const payIds = new Set(okS().map(s => s.id));
    const debtOf = Object.fromEntries(db.debts.map(d => [d.id, d]));
    const paidLater = {}; db.pays.forEach(p => { const d = debtOf[p.did]; if (d?.type === 'piutang') paidLater[d.rid] = (paidLater[d.rid] || 0) + p.a; });
    const cashIn = sum(okS().filter(s => inR(s.date, rg)).map(s => s.paid - (paidLater[s.id] || 0))) + sum(db.pays.filter(p => inR(p.date, rg) && debtOf[p.did]?.type === 'piutang' && payIds.has(debtOf[p.did].rid)).map(p => p.a));
    const pu = db.pur.filter(x => x.st === 'ok' && inR(x.date, rg));
    const cashOut = sum(pu.filter(x => x.pay === 'Tunai').map(x => x.total)) + sum(db.pays.filter(p => inR(p.date, rg) && debtOf[p.did]?.type === 'utang').map(p => p.a));
    const cards = [['Total pendapatan', rp(rev)], ['Jumlah transaksi', sales.length], ['Rata-rata per transaksi', rp(sales.length ? rev / sales.length : 0)], ['HPP', rp(cost)], ['Laba kotor', rp(rev - cost)], ['Total produk', act().length]];
    if (!f.cat && !f.pid) cards.push(['Pembelian', rp(sum(pu.map(x => x.total)))], ['Arus kas masuk', rp(cashIn)], ['Arus kas keluar', rp(cashOut)]);
    const least = act().filter(p => (!f.cat || p.cat === f.cat) && (!f.pid || p.id === f.pid)).map(p => [pname(p), prod[p.id]?.q || 0, p.u, p.stock]).sort((a, b) => a[1] - b[1] || b[3] - a[3]).slice(0, 10);
    const low = act().filter(p => p.stock <= p.min);
    const G = { day: 'harian', week: 'mingguan', month: 'bulanan' };
    return `<div class="card filters"><select aria-label="Periode" ${set('p')}>${opts([['day', 'Hari ini'], ['week', '7 hari'], ['month', 'Bulan ini'], ['year', 'Tahun ini'], ['all', 'Semua'], ['range', 'Rentang tanggal']], f.p)}</select>
    ${f.p === 'range' ? `<input type="date" aria-label="Dari" value="${f.from}" ${set('from')}><input type="date" aria-label="Sampai" value="${f.to}" ${set('to')}>` : ''}
    <select aria-label="Kategori" ${set('cat')}>${opts([['', 'Semua kategori'], ...db.cats.map(c => [c, c])], f.cat)}</select>
    <select aria-label="Produk" ${set('pid')}>${opts([['', 'Semua produk'], ...db.products.map(p => [p.id, pname(p)])], f.pid)}</select>
    <button class="b2" onclick="exportCsv()">Unduh CSV (Excel)</button></div>` + kpi(cards) +
      `<div class="card"><div class="row sp"><b>Penjualan ${G[f.gran]}</b><select class="auto" aria-label="Skala grafik" ${set('gran')}>${opts([['day', 'Harian'], ['week', 'Mingguan'], ['month', 'Bulanan']], f.gran)}</select></div>${bars(series(sales, f.gran, s => s.rev))}<b>Tren jumlah transaksi</b>${bars(series(sales, f.gran, () => 1), false)}</div>
    <div class="two"><div class="card"><b>Penjualan per kategori</b>${hbars(Object.entries(cat).sort((a, b) => b[1] - a[1]).map(([n, v]) => [n, v, rp(v)]))}</div><div class="card"><b>Produk paling laris</b>${hbars(prodRank(prod))}</div></div>
    <div class="two"><div class="card"><b>Produk paling tidak laku</b>${tbl(['Produk', 'Terjual', 'Stok'], least.map(x => [esc(x[0]), `${qt(x[1])} ${esc(x[2])}`, qt(x[3])]))}</div><div class="card"><b>Stok menipis</b>${tbl(['Produk', 'Stok', 'Minimum'], low.map(p => [esc(pname(p)), `${qt(p.stock)} ${esc(p.u)}`, qt(p.min)]))}</div></div>` +
      `<div class="card"><b>Riwayat pengadaan</b>${tbl(['No', 'Tanggal', 'Supplier', 'Rincian', 'Total', 'Status'], db.pur.filter(x => inR(x.date, rg) && x.items.some(i => (!f.pid || i.pid === f.pid) && (!f.cat || P(i.pid)?.cat === f.cat))).reverse().slice(0, 100).map(x => [esc(x.no), dt(x.date), esc(x.sup), purDetail(x), rp(x.total), x.st]))}</div>` +
      `<div class="card"><b>Riwayat perubahan harga modal</b>${tbl(['Tanggal', 'Barang', 'Sebelum', 'Sesudah', 'Keterangan', 'Oleh'], db.costs.filter(c => P(c.pid) && inR(c.date, rg) && (!f.pid || c.pid === f.pid) && (!f.cat || P(c.pid).cat === f.cat)).slice(0, 100).map(c => [tm(c.date), esc(pname(P(c.pid))), perUnit(P(c.pid), c.old), perUnit(P(c.pid), c.new), esc([c.ref, c.note].filter(Boolean).join(' · ')), esc(c.by)]))}</div>` + activityHTML();
  },
  set() {
    const u = S.user, o = u.role === 'owner';
    return `<div class="two"><div class="card"><h3>Profil</h3><p>${esc(u.name)} · ${esc(u.email)} · <span class="bd">${u.role}</span></p><button class="b2" onclick="profForm()">Edit profil</button></div>${o ? `<div class="card"><h3>Identitas Warung</h3><p>${esc(db.shop.name)}<br><span class="m">${esc(db.shop.addr)} ${esc(db.shop.phone)}</span></p><button class="b2" onclick="shopForm()">Edit</button></div>` : ''}</div>${o ? `<div class="card"><div class="row sp"><h3>Akun Pengguna</h3><button class="b1 bs" onclick="userForm()">+ Kasir/Admin</button></div>${tbl(['Nama', 'Email', 'Peran', 'Status'], db.users.map(x => [esc(x.name), esc(x.email), x.role, x.role === 'owner' ? 'aktif' : `<button class="b2 bs" onclick="toggleUser('${x.id}')">${x.active ? 'Nonaktifkan' : 'Aktifkan'}</button> <button class="b2 bs" onclick="resetUser('${x.id}')">Reset password</button>`]))}</div><div class="card"><h3>Data</h3><div class="row"><button class="b2" onclick="backup()">Unduh backup</button><button class="b2" onclick="restore()">Pulihkan / impor</button><button class="b2" onclick="seedDemo()">Tambah produk demo</button></div></div>` : ''}<div class="row"><button class="b2" onclick="installApp()">Pasang aplikasi</button><button class="b2" onclick="logout()">Keluar</button></div>`;
  },
};
const ACT = { sale_ok: 'Transaksi berhasil', sale_fail: 'Transaksi gagal', sale_void: 'Transaksi dibatalkan', product_add: 'Produk ditambahkan', product_edit: 'Produk diubah', product_toggle: 'Produk aktif/nonaktif', scan_ok: 'Scan dikenali', scan_not_found: 'Barcode tidak ditemukan', login: 'Login', login_fail: 'Login gagal', pw_reset: 'Password direset', logout: 'Logout', stock: 'Kelola stok', purchase: 'Pengadaan', purchase_void: 'Pengadaan dibatalkan', pos_open: 'Membuka kasir', camera_open: 'Kamera dibuka', camera_fail: 'Kamera gagal', client_error: 'Error di perangkat', server_error: 'Error server', price_override: 'Harga diubah kasir', debt_pay: 'Pembayaran utang', user_add: 'Akun dibuat', user_toggle: 'Akun aktif/nonaktif', restore: 'Pemulihan data' };
function activityHTML() {
  if (S.user.role !== 'owner') return '';
  const tot = (db.activityTotals || []).slice().sort((a, b) => b.n - a.n);
  return `<div class="card"><b>Aktivitas penggunaan (sejak awal)</b>${kpi(tot.map(t => [ACT[t.type] || t.type, t.n]))}<details><summary>100 aktivitas terakhir</summary>${tbl(['Waktu', 'Aktivitas', 'Pengguna', 'Rincian'], db.activity.slice(0, 100).map(a => [tm(a.date), ACT[a.type] || esc(a.type), esc(a.user), esc(a.detail) || '-']))}</details></div>`;
}
const histTbl = () => { const q = S.q.toLowerCase(); return tbl(['No', 'Tanggal', 'Pelanggan', 'Total', 'Dibayar', 'Status', 'Aksi'], db.sales.slice().reverse().filter(x => (x.no + (x.cus || 'umum')).toLowerCase().includes(q)).slice(0, 100).map(x => [esc(x.no), tm(x.date), esc(x.cus || 'Umum'), rp(x.total), rp(x.paid), x.st, `<button class="b2 bs" onclick="receipt('${x.id}')">Struk</button> ${x.st === 'ok' ? `<button class="b2 bs" onclick="voidS('${x.id}')">Batal</button>` : ''}`])); };

/* ---------- filter & tabel barang ---------- */
function filters(fn) {
  const upd = k => `S.${k}=this.value;$('#tb').innerHTML=${fn}()`;
  return `<div class="filters"><input placeholder="Cari nama / SKU / barcode" value="${esc(S.q)}" oninput="${upd('q')}" aria-label="Cari barang"><select aria-label="Kategori" onchange="${upd('cat')}">${opts([['', 'Semua kategori'], ...db.cats.map(c => [c, c])], S.cat)}</select><select aria-label="Status stok" onchange="${upd('stat')}">${opts([['', 'Semua status aktif'], ['aman', 'Stok aman'], ['menipis', 'Stok menipis'], ['habis', 'Stok habis'], ['off', 'Nonaktif']], S.stat)}</select></div>`;
}
const match = (p, q) => [p.name, p.variant, p.brand, p.code, p.sku].join(' ').toLowerCase().includes(q.toLowerCase().trim());
const filtered = () => db.products.filter(p => (S.stat === 'off' ? p.off : !p.off && (!S.stat || stat(p) === S.stat)) && (!S.cat || p.cat === S.cat) && match(p, S.q));
function prodTbl() {
  return `<p class="m">${filtered().length} barang</p>` + tbl(['Nama', 'SKU / Barcode', 'Kategori', 'Satuan', 'Modal', 'Jual', 'Stok', 'Aksi'], filtered().map(p => [`${thumb(p)} <b>${esc(pname(p))}</b> <small class="m">${esc(p.brand)}</small>${p.demo ? ' <span class="bd">demo</span>' : ''}`, `${esc(p.sku)}<br><small>${esc(p.code)}${p.code.startsWith('DEMO') || p.code.startsWith('WJW') ? ' (internal)' : ''}</small>`, esc(p.cat), `<b>${esc(p.u)}</b>${Object.entries(p.alt || {}).map(([k, v]) => `<br><small class="m">1 ${esc(k)} = ${qt6(v)} ${esc(p.u)}${p.altp?.[k] ? ` · ${rp(p.altp[k])}` : ''}</small>`).join('')}`, perUnit(p, p.buy), `${sellTag(p)}<br><small class="m">${rpx(p.sell)} / ${esc(p.u)}</small>`, `${qt(p.stock)} ${esc(p.u)} ${badge(p)}`, `<button class="b2 bs" onclick="prodForm('${p.id}')">Edit</button> <button class="b2 bs" onclick="showBarcode('${p.id}')">Label</button> <button class="b2 bs" onclick="kartu('${p.id}')">Kartu</button> <button class="b2 bs" onclick="toggleP('${p.id}')">${p.off ? 'Aktifkan' : 'Nonaktifkan'}</button>`]));
}
function pecah(id) {
  const p = P(id), list = act().filter(x => x.id !== id).sort((a, b) => WEIGHED.includes(b.u.toLowerCase()) - WEIGHED.includes(a.u.toLowerCase()));
  if (!list.length) return toast('Daftarkan dulu barang ecerannya, mis. Beras Curah (kg)', 'danger');
  const size = (/(\d+(?:[.,]\d+)?)\s*(kg|l|liter)\b/i.exec(`${p.variant} ${p.name}`) || [])[1] || '';
  modal(`Pecah: ${esc(pname(p))}`, [
    { n: 'to', l: 'Jadi barang eceran', t: 'select', o: list.map(x => [x.id, `${pname(x)} (${x.u})`]) },
    { n: 'qtyFrom', l: `Jumlah dibuka (${esc(p.u)}), stok ${qt(p.stock)}`, t: 'dec', v: 1, r: 1 },
    { n: 'qtyTo', l: 'Total hasil eceran (isi sesuai timbangan, mis. 5)', t: 'dec', v: size, r: 1 }],
  async d => { await run('stock.convert', { ...d, from: id }); toast('Stok eceran bertambah'); }, 'Pecah');
}
function stockTbl() {
  return tbl(['Barang', 'Varian', 'Stok', 'Satuan', 'Modal rata-rata', 'Harga jual', 'Status', 'Minimum', 'Nilai', 'Aksi'], filtered().map(p => [esc(p.name), esc(p.variant) || '-', `${qt(p.stock)}${BIG[p.u] ? `<br><small class="m">${qt(p.stock / 1000)} ${BIG[p.u]}</small>` : ''}`, esc(p.u), perUnit(p, p.buy), sellTag(p), badge(p), qt(p.min), rp(p.stock * p.buy), `<button class="b1 bs" onclick="adj('${p.id}','add')">+ Tambah</button> <button class="b2 bs" onclick="adj('${p.id}','sub')">− Kurangi</button> <button class="b2 bs" onclick="adj('${p.id}','set')">Sesuaikan</button> <button class="b2 bs" onclick="kartu('${p.id}')">Kartu</button>${S.user.role === 'owner' && p.stock > 0 ? ` <button class="b2 bs" onclick="fixCost('${p.id}')">Koreksi modal</button>` : ''}${p.stock > 0 && !WEIGHED.includes(p.u.toLowerCase()) ? ` <button class="b2 bs" onclick="pecah('${p.id}')">Pecah ke eceran</button>` : ''}`]));
}

function fixCost(id) {
  const p = P(id);
  modal(`Koreksi modal: ${esc(pname(p))}`, [{ n: 'total', l: `Total modal untuk stok sekarang (${qt(p.stock)} ${esc(p.u)}), dalam Rp`, t: 'rp', v: Math.round(p.stock * p.buy), r: 1 }, { n: 'why', l: 'Alasan', r: 1 }],
  async d => { await run('cost.fix', { ...d, id }); toast('Harga modal diperbarui'); });
}

/* ---------- katalog & keranjang ---------- */
function catalog(m) {
  const cats = db.cats.filter(c => act().some(p => p.cat === c));
  return `<div class="card"><input type="search" placeholder="Cari nama / SKU / barcode…" value="${esc(S.q)}" oninput="S.q=this.value;$('#cl').innerHTML=cl('${m}')" aria-label="Cari produk"><div class="chips">${['', ...cats].map(c => `<button class="chip ${S.cat === c ? 'on' : ''}" data-c="${esc(c)}" onclick="pickCat('${m}',this)">${c ? esc(c) : 'Semua'}</button>`).join('')}</div><div id="cl" class="pgrid">${cl(m)}</div></div>`;
}
function pickCat(m, el) { S.cat = el.dataset.c; $$('.chip').forEach(c => c.classList.toggle('on', c === el)); $('#cl').innerHTML = cl(m); }
function cl(m) {
  const r = act().filter(p => (!S.cat || p.cat === S.cat) && match(p, S.q));
  if (!r.length) return '<div class="empty">Barang tidak ditemukan</div>';
  return r.slice(0, 60).map(p => `<button class="prod ${m === 's' && p.stock <= 0 ? 'out' : ''}" onclick="addC('${m}','${p.id}')">${thumb(p)}<span class="nm">${esc(pname(p))}</span><b>${m === 's' ? sellTag(p) : `Modal ${rpx(p.buy * (BIG[p.u] ? 1000 : 1))} / ${esc(BIG[p.u] || p.u)}`}</b><small class="m">${p.stock <= 0 ? 'Stok habis' : `Stok ${qt(p.stock)} ${esc(p.u)}`}</small></button>`).join('') + (r.length > 60 ? `<p class="m">Menampilkan 60 dari ${r.length}. Ketik untuk mempersempit.</p>` : '');
}
const C = m => m === 's' ? S.c : S.pc, defPr = (m, p, u) => (m === 's' && !metric(u, p.u) && p.altp?.[u]) || Math.round((m === 's' ? p.sell : p.buy) * fac(p, u) * 1e6) / 1e6;
const lt = i => i.total !== undefined ? +i.total || 0 : i.amt || Math.round(i.q * i.pr); // total satu baris
const subtotal = m => sum(C(m).map(lt));
const total = () => Math.max(0, subtotal('s') - (+S.pay.disc || 0));
function drawCart(m) {
  const el = $('#cart'); if (el) el.innerHTML = cartHTML(m);
  const bar = $('#cartbar'); if (bar) bar.innerHTML = cartBar();
  if (m === 's') try { sessionStorage.setItem('wjw_cart', JSON.stringify(S.c)); } catch { /* opsional */ }
}
const cartBar = () => `${icon('pos')}<span>${S.c.length} barang</span><b>${rp(total())}</b><span>Lihat keranjang</span>`;
function sheet(on) { S.sheet = on; $('#cart').classList.toggle('open', on); }
/** Menambah 1 barang. Mengembalikan false bila ditolak (stok tidak cukup). */
function addC(m, pid) {
  const p = P(pid), c = C(m);
  if (m === 'p') { // pengadaan: admin mengisi jumlah dan total harga
    if (!c.some(i => i.pid === pid)) c.push({ pid, u: BIG[p.u] || p.u, q: 1, total: '' });
    drawCart(m); toast(`${pname(p)} ditambahkan`); return true;
  }
  const x = c.find(i => i.pid === pid && i.u === p.u);
  // sisa stok di bawah 1 (mis. beras 0,5 kg) tetap bisa dijual
  const left = m === 's' ? Math.round((p.stock - sum(c.filter(i => i.pid === pid).map(i => i.q * fac(p, i.u)))) * 1000) / 1000 : 1;
  const k = packOf(p), pack = Math.round(k.q * fac(p, k.u) * 1000) / 1000; // gram/ml: sekali tekan = satu kemasan jual
  const add = SMALL.includes(p.u) ? Math.min(pack, left) : WEIGHED.includes(p.u.toLowerCase()) ? Math.min(1, left) : 1;
  if (m === 's' && (add <= 0 || add > left + 1e-9)) { toast(p.stock <= 0 ? `${pname(p)}: stok habis` : `${pname(p)}: stok hanya ${qt(p.stock)} ${p.u}`, 'danger'); return false; }
  if (x) { x.q = Math.round((x.q + add) * 1000) / 1000; delete x.amt; } else c.push({ pid, u: p.u, q: add, pr: defPr(m, p, p.u) });
  drawCart(m); toast(`${pname(p)} ditambahkan`); return true;
}
function upd(m, i, f, v) {
  const it = C(m)[i], p = P(it.pid);
  delete it.amt;
  if (f === 'u') {
    it.u = v; if (m === 's') it.pr = defPr(m, p, v);
  }
  else if (f === 'total') it.total = String(v).trim() === '' ? '' : Math.max(0, Math.round(+rpn(v) || 0));
  else it[f] = Math.max(0, +qn(v) || 0);
  drawCart(m);
}
const step = (m, i, d) => { const it = C(m)[i]; const n = it.q + d * (SMALL.includes(it.u) ? 50 : 1); if (n <= 0) return rem(m, i); upd(m, i, 'q', Math.round(n * 1000) / 1000); };
/** "Beras Rp10.000": hitung beratnya, totalnya tetap sesuai uang pembeli. */
function byMoney(m, i, v) {
  const it = C(m)[i], amt = Math.round(+rpn(v) || 0);
  if (amt > 0 && it.pr > 0) {
    const q = Math.round(amt / it.pr * 1000) / 1000;
    if (q > 0) { it.q = q; it.amt = amt; } else toast('Nominal terlalu kecil', 'danger');
  } else delete it.amt;
  drawCart(m);
}
const rem = (m, i) => { C(m).splice(i, 1); drawCart(m); };
function change() {
  const t = total(), paid = S.pay.paid === '' ? t : +S.pay.paid;
  const el = $('#kb'); if (!el) return;
  el.textContent = paid >= t ? rp(paid - t) : `Kurang ${rp(t - paid)}`;
  el.className = paid >= t ? '' : 'short';
}
function payInput(k, v) {
  if (k === 'disc' || k === 'paid') v = rpn(v);
  S.pay[k] = v;
  if (k === 'disc') { $('#tot').textContent = rp(total()); $('#pd').placeholder = total(); $('#cartbar').innerHTML = cartBar(); }
  change();
}
/** Harga keranjang selalu mengikuti data produk, termasuk keranjang yang tersimpan sebelum harga diubah. */
function reprice() {
  S.c = S.c.filter(i => P(i.pid) && U(P(i.pid))[i.u]);
  const seen = {}; // barang + satuan sama = satu baris
  S.c = S.c.filter(i => {
    const x = seen[`${i.pid}|${i.u}`];
    if (!x) return seen[`${i.pid}|${i.u}`] = i;
    x.q = Math.round((x.q + i.q) * 1000) / 1000; delete x.amt; return false;
  });
  for (const i of S.c) { const pr = defPr('s', P(i.pid), i.u); if (pr !== i.pr) { i.pr = pr; delete i.amt; } }
}
function cartHTML(m) {
  if (m === 's') reprice();
  const c = C(m), sale = m === 's';
  const head = `<div class="row sp"><b>${sale ? 'Keranjang' : 'Daftar Pengadaan'}</b>${sale ? '<button class="b2 closesheet" onclick="sheet(false)">Tutup</button>' : ''}</div>`;
  if (!c.length) return head + '<div class="empty">Belum ada item. Pilih atau scan barang.</div>';
  const lines = c.map((i, k) => { const p = P(i.pid); if (!p) return ''; return `<div class="line"><div class="row sp"><b>${esc(pname(p))}</b><button class="b2 bs" onclick="rem('${m}',${k})" aria-label="Hapus ${esc(p.name)}">✕</button></div>
    <div class="row"><div class="qty"><button class="b2" onclick="step('${m}',${k},-1)" aria-label="Kurangi">−</button><input type="text" inputmode="decimal" value="${i.q}" onchange="upd('${m}',${k},'q',this.value)" aria-label="Jumlah"><button class="b2" onclick="step('${m}',${k},1)" aria-label="Tambah">+</button></div>
    <select onchange="upd('${m}',${k},'u',this.value)" aria-label="Satuan">${Object.keys(U(p)).map(u => `<option ${u === i.u ? 'selected' : ''}>${esc(u)}</option>`).join('')}</select>
    ${sale ? `<span class="price">${rpx(i.pr)} / ${esc(i.u)}</span><span class="sub">${rp(lt(i))}</span></div>`
      : `</div><label>Total harga pembelian (Rp)<input class="buytotal" type="text" inputmode="numeric" value="${i.total}" onchange="upd('${m}',${k},'total',this.value)"></label>${i.total !== '' && i.q > 0 ? `<small class="m">= ${rpx(i.total / i.q)} per ${esc(i.u)}</small>` : ''}`}${sale && SMALL.includes(i.u) ? `<div class="row weigh">${[250, 500, 1000].map(v => `<button type="button" class="b2 bs" onclick="upd('${m}',${k},'q',${v})">${v === 1000 ? '1 ' + BIG[i.u] : v + ' ' + i.u}</button>`).join('')}<input class="byrp" type="text" inputmode="numeric" placeholder="Beli senilai Rp…" value="${i.amt || ''}" onchange="byMoney('${m}',${k},this.value)" aria-label="Beli senilai rupiah"></div>` : ''}${WEIGHED.includes(i.u.toLowerCase()) ? `<div class="row weigh">${[['¼', .25], ['½', .5], ['1', 1], ['2', 2]].map(([t, v]) => `<button type="button" class="b2 bs" onclick="upd('${m}',${k},'q',${v})">${t} ${esc(i.u)}</button>`).join('')}${sale ? `<input class="byrp" type="text" inputmode="numeric" placeholder="Beli senilai Rp…" value="${i.amt || ''}" onchange="byMoney('${m}',${k},this.value)" aria-label="Beli senilai rupiah">` : ''}</div>` : ''}</div>`; }).join('');
  if (!sale) return head + lines + `<label>Biaya tambahan, mis. ongkir (opsional)<input type="text" inputmode="numeric" value="${S.pur.extra || ''}" onchange="S.pur.extra=Math.max(0,Math.round(+rpn(this.value)||0));drawCart('p')"></label><h3>Total: ${rp(subtotal(m) + (S.pur.extra || 0))}</h3><label>Supplier<select id="su" onchange="S.pur.sup=this.value">${opts([['', 'Pilih supplier'], ...db.sup.map(x => [x.name, x.name])], S.pur.sup)}</select></label><label>Pembayaran<select onchange="S.pur.py=this.value">${opts([['Tunai', 'Tunai'], ['Utang', 'Utang']], S.pur.py)}</select></label><label>Jatuh tempo (utang)<input type="date" value="${S.pur.due}" onchange="S.pur.due=this.value"></label><button class="b1 wide" onclick="buy()">Konfirmasi Pengadaan</button>`;
  const t = total(), paid = S.pay.paid === '' ? t : +S.pay.paid;
  return head + lines + `<div class="pay"><div class="row sp"><span>Subtotal</span><span>${rp(subtotal(m))}</span></div>
  <label>Diskon (Rp)<input type="text" inputmode="numeric" value="${S.pay.disc}" oninput="payInput('disc',this.value)"></label>
  <div class="row sp total"><span>Total</span><b id="tot">${rp(t)}</b></div>
  <label>Pelanggan (wajib bila utang)<select onchange="S.pay.cus=this.value">${opts([['', 'Umum'], ...db.cus.map(x => [x.name, x.name])], S.pay.cus)}</select></label>
  <label>Metode<select onchange="S.pay.method=this.value">${opts([['Tunai', 'Tunai'], ['QRIS', 'QRIS'], ['Transfer', 'Transfer']], S.pay.method)}</select></label>
  <label>Dibayar (kosong = uang pas)<input id="pd" type="text" inputmode="numeric" value="${S.pay.paid}" placeholder="${t}" oninput="payInput('paid',this.value)"></label>
  <div class="row">${[20000, 50000, 100000].map(n => `<button class="chip" onclick="payInput('paid','${n}');$('#pd').value=${n}">${rp(n)}</button>`).join('')}</div>
  <div class="row sp"><span>Kembalian</span><b id="kb" class="${paid >= t ? '' : 'short'}">${paid >= t ? rp(paid - t) : 'Kurang ' + rp(t - paid)}</b></div>
  <button class="b1 wide" onclick="checkout()">Bayar</button></div>`;
}
function checkout() {
  attempt(async () => {
    if (!S.c.length) return;
    const paid = S.pay.paid === '' ? total() : +S.pay.paid;
    if (S.c.some(i => !(i.q > 0))) throw Error('Jumlah harus > 0');
    if (paid < total() && !S.pay.cus) { track('sale_fail', 'pembayaran kurang'); throw Error('Pembayaran kurang. Pilih pelanggan bila dicatat sebagai utang.'); }
    // ID permintaan tetap sama saat dicoba ulang, sehingga transaksi tidak tercatat dua kali.
    S.req ||= uid();
    let r;
    try { r = await run('sale.checkout', { req: S.req, items: S.c, paid, discount: +S.pay.disc || 0, method: S.pay.method, cus: S.pay.cus }); }
    catch (e) { await refresh(); render(); throw e; } // ambil harga & stok terbaru
    S.req = ''; S.c = []; S.pay = { cus: '', method: 'Tunai', paid: '', disc: '' }; S.sheet = false;
    try { sessionStorage.removeItem('wjw_cart'); } catch { /* opsional */ }
    render(); receipt(r.id); success(`${r.no} berhasil`);
  });
}
function success(msg) {
  const d = document.createElement('div'); d.className = 'success'; d.innerHTML = `${flower('big')}<b>${esc(msg)}</b>`;
  document.body.append(d); setTimeout(() => d.remove(), 1600);
}
function buy() {
  attempt(async () => {
    if (!S.pc.length) return;
    if (!db.sup.length) throw Error('Tambahkan supplier dulu di menu Supplier & Pelanggan');
    if (!S.pur.sup) throw Error('Pilih supplier');
    if (S.pc.some(i => !(i.q > 0))) throw Error('Jumlah harus > 0');
    if (S.pc.some(i => i.total === '')) throw Error('Isi total harga pembelian setiap barang');
    S.preq ||= uid();
    await run('purchase.create', { req: S.preq, items: S.pc, extra: S.pur.extra || 0, sup: S.pur.sup, pay: S.pur.py, due: S.pur.due });
    S.preq = ''; S.pc = []; S.pur.extra = 0; toast('Pengadaan tersimpan, stok bertambah'); render();
  });
}
const voidS = id => confirmBox('Batalkan transaksi? Stok akan dikembalikan.', async () => { await run('sale.void', { id }); toast('Transaksi dibatalkan'); });
const voidP = id => confirmBox('Batalkan pengadaan? Stok akan dikurangi.', async () => { await run('purchase.void', { id }); toast('Pengadaan dibatalkan'); });

/* ---------- scanner ---------- */
function handleScanKey(e, mode) {
  if (e.key !== 'Enter' || e.repeat) return;
  e.preventDefault();
  const code = e.target.value.trim(); e.target.value = '';
  if (code) scanned(mode, code);
}
const productByCode = code => act().find(p => p.code.toLowerCase() === String(code).trim().toLowerCase());
function scanned(mode, code) {
  if (mode === 'product') { const input = $('#mf [name=code]'); if (input) { input.value = code; catalogLookup(code); } return; }
  const p = productByCode(code);
  if (!p) { track('scan_not_found', code); beep(false); notFound(code, mode); return; }
  track('scan_ok', code);
  if (mode === 'pos') { if (addC('s', p.id)) beep(true); const el = $('#posScan'); if (el && !cameraStream && matchMedia('(pointer:fine)').matches) el.focus(); }
  else if (mode === 'opname') scanToOpname(p);
}
function notFound(code, mode) {
  toast(`Barcode ${code} tidak terdaftar. Tidak ada barang yang ditambahkan.`, 'danger');
  if (mode !== 'pos' || S.user.role !== 'owner' || cameraStream) return;
  modal('Barcode tidak terdaftar', [{ n: 'x', l: `Daftarkan <b>${esc(code)}</b> ke barang`, t: 'select', o: [['', 'Barang baru…'], ...act().map(p => [p.id, pname(p)])] }], async d => {
    if (!d.x) { setTimeout(() => { prodForm(); $('#mf [name=code]').value = code; catalogLookup(code); }, 0); return true; }
    await run('product.save', { ...P(d.x), code }); toast('Barcode terdaftar; silakan scan ulang');
  }, 'Daftarkan');
}
let audio;
function beep(ok) {
  try {
    audio ||= new AudioContext();
    const o = audio.createOscillator(), g = audio.createGain(); o.connect(g); g.connect(audio.destination);
    o.frequency.value = ok ? 1100 : 220; g.gain.value = .05; o.start(); o.stop(audio.currentTime + (ok ? .09 : .25));
  } catch { /* suara opsional */ }
}
// Scanner USB/Bluetooth bertindak seperti keyboard: tangkap walau kursor tidak di kolom barcode.
let buf = '', last = 0;
addEventListener('keydown', e => {
  if (!S.user || S.view !== 'pos' || $('#M').innerHTML || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName) || e.ctrlKey || e.metaKey || e.altKey) return;
  const now = Date.now(); if (now - last > 100) buf = ''; last = now;
  if (e.key === 'Enter') { if (buf.length >= 4) { e.preventDefault(); scanned('pos', buf); } buf = ''; }
  else if (e.key.length === 1) buf += e.key;
});

let cameraStream = null, cameraTimer = null;
const FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128'];
function stopStream() {
  clearTimeout(cameraTimer);
  if (cameraStream) { cameraStream.getTracks().forEach(t => t.stop()); cameraStream = null; }
}
function closeCamera() { stopStream(); $('#cameraOverlay')?.remove(); }
/** Pemindai: pakai bawaan HP (BarcodeDetector) bila ada, lalu ZXing sebagai cadangan. */
async function makeDecoder() {
  let native = null;
  try {
    if ('BarcodeDetector' in window) {
      const ok = (await BarcodeDetector.getSupportedFormats()).filter(f => FORMATS.includes(f));
      if (ok.length) native = new BarcodeDetector({ formats: ok });
    }
  } catch { /* pakai ZXing */ }
  const F = ZXing.BarcodeFormat, reader = new ZXing.MultiFormatReader();
  reader.setHints(new Map([[ZXing.DecodeHintType.POSSIBLE_FORMATS, [F.EAN_13, F.EAN_8, F.UPC_A, F.UPC_E, F.CODE_128]], [ZXing.DecodeHintType.TRY_HARDER, true]]));
  const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d', { willReadFrequently: true });
  // part = bagian tengah gambar yang dibaca (1 = seluruhnya); max = lebar maksimum yang diproses
  return async (source, w, h, part = 1, max = 1600) => {
    const sw = w * part, sh = h * part, scale = Math.min(1, max / sw);
    canvas.width = Math.round(sw * scale); canvas.height = Math.round(sh * scale);
    ctx.drawImage(source, (w - sw) / 2, (h - sh) / 2, sw, sh, 0, 0, canvas.width, canvas.height);
    if (native) { try { const r = await native.detect(canvas); if (r.length) return r[0].rawValue; } catch { native = null; } }
    try { return reader.decodeWithState(new ZXing.BinaryBitmap(new ZXing.HybridBinarizer(new ZXing.HTMLCanvasElementLuminanceSource(canvas)))).getText(); }
    catch { return ''; }
  };
}
/** Foto dari kamera bawaan HP: fokusnya jauh lebih baik daripada video di browser. */
async function scanPhoto(input, mode) {
  const file = input.files[0]; if (!file) return;
  const msg = $('#scanMsg'); if (msg) msg.textContent = 'Membaca foto…';
  try {
    const decode = await makeDecoder(), bmp = await createImageBitmap(file);
    let code = '';
    for (const [part, max] of [[1, 1600], [.6, 1600], [1, 900], [.4, 1200], [1, 2600]]) {
      code = await decode(bmp, bmp.width, bmp.height, part, max); if (code) break;
    }
    bmp.close();
    if (code) { closeCamera(); scanned(mode, code); return; }
    track('camera_fail', 'foto tidak terbaca');
    if (msg) msg.textContent = 'Barcode pada foto belum terbaca. Foto lebih dekat, lurus, dan tanpa pantulan cahaya, atau ketik angkanya.';
  } catch (e) { toast('Foto tidak bisa dibaca: ' + e.message, 'danger'); }
  input.value = '';
}
async function startCamera(mode) {
  const problem = m => { track('camera_fail', m); toast(m, 'danger'); };
  if (!window.ZXing) return problem('Pustaka pemindai belum termuat. Muat ulang halaman.');
  closeCamera();
  const overlay = document.createElement('div'); overlay.id = 'cameraOverlay'; overlay.className = 'mb';
  overlay.innerHTML = `<div class="card sheet"><h3>Scan Barcode</h3><video id="scanVideo" class="scanvideo" autoplay muted playsinline></video><p class="m" id="scanMsg">Jarak 15–25 cm, hindari pantulan cahaya. Buram? Ketuk gambar, atau pakai Foto barcode.${mode === 'pos' ? ' Kamera tetap terbuka; jauhkan barang lalu dekatkan lagi untuk menambah jumlah.' : ''}</p>
    <div class="row"><button type="button" class="b2" id="torchBtn" hidden>Senter</button><button type="button" class="b2" id="zoomBtn" hidden>Zoom</button><label class="b2 photobtn">Foto barcode<input type="file" id="scanFile" accept="image/*" capture="environment" hidden></label></div>
    <button class="b1 wide" onclick="closeCamera()">Selesai / Tutup Kamera</button></div>`;
  document.body.append(overlay);
  $('#scanFile').onclick = stopStream; // lepaskan kamera supaya aplikasi kamera HP bisa memakainya
  $('#scanFile').onchange = e => scanPhoto(e.target, mode);
  if (!navigator.mediaDevices?.getUserMedia) return problem('Kamera langsung membutuhkan HTTPS. Gunakan Foto barcode, scanner USB, atau ketik barcode.');
  try {
    cameraStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
    if (!overlay.isConnected) return closeCamera();
    track('camera_open', mode);
    const stream = cameraStream, cam = stream.getVideoTracks()[0];
    const caps = cam.getCapabilities?.() || {};
    const set = c => cam.applyConstraints({ advanced: [c] }).catch(() => {});
    const autofocus = () => caps.focusMode?.includes('continuous') && set({ focusMode: 'continuous' });
    autofocus();
    if (caps.torch) { let on = false; const t = $('#torchBtn'); t.hidden = false; t.onclick = () => { on = !on; set({ torch: on }); t.textContent = on ? 'Senter mati' : 'Senter'; }; }
    if (caps.zoom?.max >= 1.5) {
      let z = 0; const levels = [...new Set([1, 2, 3].map(x => Math.min(caps.zoom.max, Math.max(caps.zoom.min, x))))], zb = $('#zoomBtn');
      zb.hidden = false; zb.onclick = () => { z = (z + 1) % levels.length; set({ zoom: levels[z] }); zb.textContent = `Zoom ${levels[z]}×`; };
    }
    const video = $('#scanVideo'); video.srcObject = stream; await video.play();
    video.onclick = async () => { // ketuk untuk fokus ulang
      if (caps.focusMode?.includes('single-shot')) await set({ focusMode: 'single-shot' });
      setTimeout(autofocus, 1200);
    };
    const decode = await makeDecoder();
    let prev = '', seen = 0, turn = 0;
    const found = code => {
      const now = Date.now(), same = code === prev && now - seen < 1500;
      prev = code; seen = now;
      if (same) return;
      if (mode !== 'pos') { closeCamera(); scanned(mode, code); return; }
      scanned(mode, code);
      const p = productByCode(code); $('#scanMsg').textContent = p ? `Terbaca: ${pname(p)}` : `Tidak terdaftar: ${code}`;
    };
    const detect = async () => {
      if (cameraStream !== stream) return;
      if (video.videoWidth) {
        // bergantian: seluruh bingkai, lalu bagian tengah (barcode kecil)
        const code = await decode(video, video.videoWidth, video.videoHeight, turn++ % 2 ? .6 : 1);
        if (code && cameraStream === stream) found(code);
      }
      if (cameraStream === stream) cameraTimer = setTimeout(detect, 140);
    };
    detect();
  } catch (e) { stopStream(); problem('Tidak dapat membuka kamera: ' + (e.name === 'NotAllowedError' ? 'izin ditolak' : e.message) + '. Coba Foto barcode.'); }
}
function closeM() { closeCamera(); $('#M').innerHTML = ''; }

async function compressImage(file) {
  if (!file.type.startsWith('image/')) throw Error('File bukan gambar');
  const bmp = await createImageBitmap(file), scale = Math.min(1, 640 / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas');
  c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height); bmp.close();
  return c.toDataURL('image/jpeg', .78);
}
async function catalogLookup(code) {
  code = String(code || '').trim();
  if (!/^\d{8,14}$/.test(code)) return; // barcode internal tidak ada di katalog luar
  try {
    const res = await fetch('https://world.openfoodfacts.org/api/v2/product/' + encodeURIComponent(code) + '.json');
    const data = await res.json(), p = data.product;
    if (data.status !== 1 || !p) return toast('Produk tidak ada di katalog eksternal. Silakan isi manual.');
    const name = $('#mf [name=name]'); if (name && !name.value) name.value = p.product_name_id || p.product_name || p.generic_name || '';
    const brand = $('#mf [name=brand]'); if (brand && !brand.value) brand.value = p.brands || '';
    if (p.image_front_url && !S.photo) try { const r = await fetch(p.image_front_url); if (r.ok) S.photo = await compressImage(await r.blob()); } catch { /* foto opsional */ }
    const prev = $('#photoPreview'); if (prev && S.photo) prev.innerHTML = `<img class="product-photo" src="${esc(S.photo)}" alt="Pratinjau foto">`;
    S.productSource = 'Open Food Facts'; toast('Data katalog ditemukan; periksa dan lengkapi harga serta stok');
  } catch { toast('Katalog eksternal tidak tersedia. Isi data secara manual.', 'danger'); }
}

/* ---------- struk ---------- */
function receipt(id) {
  const s = db.sales.find(x => x.id === id), w = window._w || '58';
  const debt = s.total - s.paid;
  const t = [db.shop.name, db.shop.addr, `${s.no} ${tm(s.date)}`, `Kasir: ${s.by}`, '--------------------',
    ...s.items.map(i => `${i.name} ${P(i.pid)?.variant || ''}\n ${qt(i.q)} ${i.u} x ${rpx(i.pr)} = ${rp(lt(i))}`), '--------------------',
    s.discount ? `Diskon : ${rp(s.discount)}` : null, `Total  : ${rp(s.total)}`, `Bayar  : ${rp(s.pay)} (${s.method})`, `Kembali: ${rp(Math.max(0, s.pay - s.total))}`,
    debt > 0 ? `Sisa utang: ${rp(debt)} (${s.cus})` : null, s.st !== 'ok' ? '*** DIBATALKAN ***' : null, 'Terima kasih!'].filter(x => x !== null && x !== '').join('\n');
  window._rt = t; window._rn = s.no;
  info(`<h3>Struk</h3><label>Lebar kertas (mm)<select onchange="window._w=this.value;receipt('${id}')">${opts([['58', '58'], ['80', '80']], w)}</select></label><pre id="receipt" class="w${w}">${esc(t)}</pre><div class="row"><button class="b1" onclick="print()">Cetak / PDF</button><button class="b2" onclick="download(window._rn+'.txt',window._rt)">Unduh</button><button class="b2" onclick="shareR()">Bagikan / Salin</button></div>`);
}
async function shareR() {
  try { if (navigator.share) await navigator.share({ text: window._rt }); else { await navigator.clipboard.writeText(window._rt); toast('Struk disalin'); } }
  catch (e) { if (e.name !== 'AbortError') toast('Gagal membagikan', 'danger'); }
}
function download(name, text, type = 'text/plain') {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: type + ';charset=utf-8' })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/* ---------- barang ---------- */
function nextInternalBarcode() {
  const used = new Set(db.products.map(p => p.code.toUpperCase()));
  let code; do code = 'WJW' + Math.random().toString(36).slice(2, 9).toUpperCase().padStart(7, '0'); while (used.has(code));
  return code;
}
/* ---------- satuan jual di form barang ---------- */
const stdUnit = () => $('#mf [name=u]').value;
const unitOpts = (v, extra = []) => opts([...new Set([...UNITS, ...extra])].map(u => [u, u]), v);
function unitRow(name, f, price) {
  return `<div class="row urow"><label class="grow">Satuan jual<select class="un" onchange="syncUnits()">${unitOpts(name, [name])}</select></label>
  <label class="grow"><span class="uf-l"></span><input class="uf" type="text" inputmode="decimal" value="${esc(f)}" oninput="syncUnits()"></label>
  <label class="grow">Harga jual (opsional)<input class="up" type="text" inputmode="numeric" value="${esc(price)}"></label>
  <button type="button" class="b2 bs" onclick="this.parentNode.remove();syncUnits()" aria-label="Hapus satuan jual">✕</button></div>`;
}
const rowFactor = u => { const row = $$('#urows .urow').find(r => r.querySelector('.un').value === u); return row ? +qn(row.querySelector('.uf').value) : 0; };
/** Harga per satuan standar dari harga kemasan; 0 bila belum lengkap. */
function packSell() {
  const std = stdUnit(), u = $('#mf [name=pu]').value, f = u === std ? 1 : metric(u, std) || rowFactor(u);
  const q = +qn($('#mf [name=pq]').value), price = +rpn($('#mf [name=pp]').value);
  return q > 0 && f > 0 && price > 0 ? price / (q * f) : 0;
}
function packPreview() {
  const std = stdUnit(), sel = $('#mf [name=pu]'), cur = sel.value;
  const list = [...new Set([std, ...Object.keys(family(std)), ...$$('#urows .un').map(e => e.value)])];
  sel.innerHTML = opts(list.map(u => [u, u]), list.includes(cur) ? cur : BIG[std] || std);
  const sell = packSell(), el = $('#packInfo');
  if (!sell) { el.textContent = 'Isi harga jual kemasan; harga per satuan dihitung otomatis.'; return; }
  const sizes = SMALL.includes(std) ? [1, 250, 500, 1000] : [1];
  el.textContent = 'Otomatis: ' + sizes.map(n => `${rpx(sell * n)} / ${n === 1000 ? '1 ' + BIG[std] : (n === 1 ? '' : n + ' ') + std}`).join(' · ');
}
function addUnitRow() {
  const used = [stdUnit(), ...$$('#urows .un').map(e => e.value)];
  $('#urows').insertAdjacentHTML('beforeend', unitRow(UNITS.find(u => !used.includes(u)), '', ''));
  syncUnits();
}
/** Perbarui label & konversi otomatis mengikuti satuan standar. */
function syncUnits() {
  const std = stdUnit();
  $$('#mf .stdu').forEach(e => { e.textContent = std; });
  packPreview();
  $$('#urows .urow').forEach(row => {
    const name = row.querySelector('.un').value, inp = row.querySelector('.uf'), auto = metric(name, std);
    row.querySelector('.uf-l').textContent = `1 ${name} = … ${std}`;
    if (auto) inp.value = auto; else if (inp.readOnly) inp.value = '';
    inp.readOnly = !!auto;
    const own = row.querySelector('.up'); own.parentNode.hidden = !!auto; if (auto) own.value = '';
    const f = +qn(inp.value), sell = packSell();
    row.querySelector('.up').placeholder = f > 0 && sell > 0 ? `otomatis ${qt6(Math.round(sell * f * 100) / 100)}` : 'otomatis';
  });
}
/** Saat satuan standar diganti, jumlah yang bisa dihitung pasti (gram -> kg) ikut dikonversi. */
function changeStdUnit(el) {
  const k = metric(el.dataset.prev, el.value), min = $('#mf [name=min]'), round = v => Math.round(v * 1e6) / 1e6;
  if (k) {
    min.value = round(+qn(min.value) * k);
    $$('#urows .urow').forEach(row => { const i = row.querySelector('.uf'); if (!i.readOnly && i.value) i.value = round(+qn(i.value) * k); });
  }
  el.dataset.prev = el.value;
  if (el.dataset.saved && el.value !== el.dataset.saved) toast(`Periksa isi tiap satuan jual dan harga modal: sekarang dihitung per ${el.value}`);
  syncUnits();
}
function readUnits() {
  const alt = {}, altp = {};
  for (const row of $$('#urows .urow')) {
    const name = row.querySelector('.un').value, f = +qn(row.querySelector('.uf').value), price = row.querySelector('.up').value.trim();
    if (name === stdUnit() || name in alt) throw Error(`Satuan jual "${name}" sudah ada`);
    if (!(f > 0)) throw Error(`Isi dulu: 1 ${name} = berapa ${stdUnit()}`);
    alt[name] = f; if (price) altp[name] = +rpn(price);
  }
  return { alt, altp };
}
function prodForm(id) {
  const p = id ? P(id) : {}, std = p.u || 'pcs';
  const rows = Object.entries(p.alt || {}).map(([k, v]) => unitRow(k, v, p.altp?.[k] ?? '')).join('');
  S.photo = p.image || ''; S.productSource = p.source || 'Input manual';
  const k = id ? packOf(p) : { q: 1, u: BIG[std] || std, price: '' };
  modal(`${id ? 'Edit Barang' : 'Tambah Barang'} <button type="button" class="b2 bs" onclick="startCamera('product')">${icon('cam')}Scan</button> <button type="button" class="b2 bs" onclick="setInternalCode()">Buat barcode internal</button>`, [
    { n: 'code', l: 'Barcode (boleh dikosongkan, mis. beras/telur)', v: p.code }, { n: 'sku', l: 'SKU (kosong = otomatis)', v: p.sku }, { n: 'name', l: 'Nama', v: p.name, r: 1 }, { n: 'brand', l: 'Merek', v: p.brand }, { n: 'variant', l: 'Ukuran / varian', v: p.variant },
    { n: 'photo', l: 'Foto (kamera HP atau galeri)', t: 'file' }, { n: 'preview', l: 'Pratinjau', t: 'html', v: `<div id="photoPreview">${S.photo ? `<img class="product-photo" src="${esc(S.photo)}" alt="Pratinjau foto">` : 'Belum ada foto'}</div>` },
    { n: 'cat', l: 'Kategori', t: 'select', o: db.cats.map(c => [c, c]), v: p.cat }, { n: 'u', l: 'Satuan standar (dipakai untuk stok)', t: 'select', o: [...new Set([...UNITS, std])].map(u => [u, u]), v: std },
    { n: 'units', l: '<b>Satuan jual lain</b>', t: 'block', v: `<div id="urows">${rows}</div><button type="button" class="b2 bs" onclick="addUnitRow()">+ Satuan jual</button>` },
    { n: 'pp', l: 'Harga jual kemasan (Rp)', t: 'rp', v: k.price === '' ? '' : String(k.price).replace('.', ','), r: 1 }, { n: 'pq', l: 'untuk isi', t: 'dec', v: String(k.q).replace('.', ','), r: 1 },
    { n: 'pu', l: 'satuan kemasan', t: 'select', o: [[k.u, k.u]], v: k.u },
    { n: 'info', l: '', t: 'block', v: `<p class="m" id="packInfo"></p><p class="m">${id ? `Modal rata-rata saat ini: ${perUnit(p, p.buy)}. Berubah otomatis lewat Pengadaan.` : 'Harga modal dihitung otomatis dari total pembelian.'}</p>` }, { n: 'min', l: 'Stok minimum (<span class="stdu"></span>)', t: 'dec', v: p.min ?? 0 },
    ...(id ? [] : [{ n: 'stock', l: 'Stok awal (<span class="stdu"></span>, boleh desimal)', t: 'dec', v: 0 }, { n: 'stockCost', l: 'Total modal stok awal (Rp), isi bila ada stok awal', t: 'rp', v: '' }])], async d => {
    delete d.photo;
    if (+d.stock > 0 && d.stockCost === '') throw Error('Isi total modal untuk stok awal');
    d.pack = { q: d.pq, u: d.pu, price: d.pp }; delete d.pq; delete d.pu; delete d.pp;
    await run('product.save', { ...d, ...readUnits(), id, image: S.photo, source: S.productSource }); toast('Barang tersimpan');
  });
  const unit = $('#mf [name=u]'); unit.dataset.prev = std; unit.dataset.saved = id ? std : '';
  unit.onchange = () => changeStdUnit(unit);
  for (const n of ['pp', 'pq', 'pu']) $(`#mf [name=${n}]`).addEventListener(n === 'pu' ? 'change' : 'input', syncUnits);
  syncUnits();
  const code = $('#mf [name=code]'); code.onchange = () => catalogLookup(code.value);
  code.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); $('#mf [name=name]').focus(); catalogLookup(code.value); } };
}
function setInternalCode() { const i = $('#mf [name=code]'); if (!i) return; i.value = nextInternalBarcode(); S.productSource = 'Barcode internal'; toast('Barcode internal dibuat; simpan produk untuk menetapkannya'); }
function barcodeSvg(code) {
  if (!window.JsBarcode) throw Error('Generator barcode belum termuat.');
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  JsBarcode(svg, code, { format: 'CODE128', displayValue: false, margin: 10, height: 56 });
  return svg.outerHTML;
}
function showBarcode(id) {
  const p = P(id);
  try {
    info(`<div class="barcode-label" id="label"><b>${esc(pname(p))}</b>${barcodeSvg(p.code)}<span>${esc(p.code)}</span></div>${/^(DEMO|WJW)/.test(p.code) ? '<p class="m">Barcode internal toko, bukan barcode resmi produsen.</p>' : ''}<p><button class="b1" onclick="print()">Cetak Label</button></p>`);
  } catch (e) { toast(e.message, 'danger'); }
}
const toggleP = id => { const p = P(id); confirmBox(`${p.off ? 'Aktifkan' : 'Nonaktifkan'} ${esc(pname(p))}? Riwayat tetap tersimpan.`, () => run('product.toggle', { id })); };
function catForm() { modal('Kategori Baru', [{ n: 'name', l: 'Nama kategori', r: 1 }], async d => { await run('category.add', d); }); }
function kartu(id) {
  attempt(async () => {
    const p = P(id), mv = S.user.role === 'kasir' ? [] : await api('GET', '/api/movements?pid=' + encodeURIComponent(id));
    info(`<h3>Kartu Stok: ${esc(pname(p))}</h3>${tbl(['Tanggal', 'Jenis', 'Ref / Alasan', 'Masuk/Keluar', 'Saldo', 'Oleh'], mv.map(m => [tm(m.date), esc(m.type), esc(m.ref || m.note || '-'), (m.q > 0 ? '+' : '') + qt(m.q), qt(m.bal), esc(m.by)]))}${p.ph?.length ? `<p class="m">Riwayat harga: ${p.ph.map(h => `${dt(h.d)} modal ${rp(h.b)} / jual ${rp(h.s)}`).join('; ')}</p>` : ''}`);
  });
}
function adj(id, mode) {
  const p = P(id), label = { add: 'Jumlah ditambah', sub: 'Jumlah dikurangi', set: 'Stok sebenarnya' }[mode];
  modal(`Stok: ${esc(pname(p))}`, [{ n: 'q', l: `${label} (${esc(p.u)}), saat ini ${qt(p.stock)}`, t: 'dec', v: mode === 'set' ? p.stock : '', r: 1 }, { n: 'why', l: 'Alasan', r: 1 }], async d => { await run('stock.adjust', { ...d, id, mode }); toast('Stok diperbarui'); });
}

/* ---------- stock opname ---------- */
function stocktakeView() {
  if (!S.opname) return `<div class="card"><p>Scan barcode barang, masukkan jumlah fisik, lalu simpan opname untuk mencatat selisih dan audit stok.</p><button class="b1" onclick="beginStocktake()">Mulai Stock Opname</button></div><h3>Riwayat Opname</h3><div class="card">${tbl(['Tanggal', 'Ref', 'Barang dihitung', 'Petugas'], db.opname.slice().reverse().slice(0, 30).map(o => [dt(o.date), esc(o.ref), o.items.length, esc(o.by)]))}</div>`;
  return `<div class="card"><div class="row"><input id="opScan" class="grow" placeholder="Scan barcode lalu tekan Enter" autocomplete="off" onkeydown="handleScanKey(event,'opname')" aria-label="Barcode"><button class="b2" onclick="startCamera('opname')">${icon('cam')}Scan kamera</button></div><div class="row"><select id="opProduct" class="grow" aria-label="Produk">${opts([['', 'Pilih produk untuk input manual'], ...act().map(p => [p.id, `${p.sku} · ${pname(p)}`])], '')}</select><button class="b2" onclick="addOpnameProduct()">Tambah produk</button></div></div><div class="card"><div id="opRows"></div><div class="row"><button class="b1" onclick="finishStocktake()">Simpan Opname</button><button class="b2" onclick="S.opname=null;render()">Batalkan sesi</button></div></div>`;
}
function beginStocktake() { S.opname = { id: uid(), items: [] }; render(); $('#opScan').focus(); }
function scanToOpname(p) { const row = S.opname?.items.find(i => i.pid === p.id); if (row) row.count = (+row.count || 0) + 1; else S.opname.items.push({ pid: p.id, expected: p.stock, count: 1 }); renderOpnameRows(); beep(true); }
function renderOpnameRows() {
  const el = $('#opRows'); if (!el || !S.opname) return;
  el.innerHTML = tbl(['Barang', 'Sistem', 'Fisik', 'Selisih', 'Aksi'], S.opname.items.map((i, n) => { const p = P(i.pid), d = Math.round((Number(i.count) - i.expected) * 1000) / 1000; return [esc(pname(p)), `${qt(i.expected)} ${esc(p.u)}`, `<input type="text" inputmode="decimal" value="${esc(i.count)}" oninput="opCount(${n},this)" aria-label="Jumlah fisik">`, `<span id="d${n}">${d > 0 ? '+' : ''}${qt(d)}</span>`, `<button class="b2 bs" onclick="S.opname.items.splice(${n},1);renderOpnameRows()">Hapus</button>`]; }));
}
function opCount(n, el) { const i = S.opname.items[n]; i.count = qn(el.value); const d = Math.round((Number(i.count) - i.expected) * 1000) / 1000; $('#d' + n).textContent = (d > 0 ? '+' : '') + qt(d); }
function addOpnameProduct() {
  const p = P($('#opProduct').value);
  if (!p) return toast('Pilih produk terlebih dahulu', 'danger');
  if (S.opname.items.some(i => i.pid === p.id)) return toast('Produk sudah ada di daftar opname');
  S.opname.items.push({ pid: p.id, expected: p.stock, count: 0 }); renderOpnameRows();
}
function finishStocktake() {
  const o = S.opname;
  if (!o?.items.length) return toast('Tambahkan produk sebelum menyimpan', 'danger');
  if (o.items.some(i => i.count === '' || !(Number(i.count) >= 0))) return toast('Ada jumlah fisik yang kosong atau tidak valid', 'danger');
  confirmBox(`Simpan hasil opname untuk ${o.items.length} produk? Perubahan stok akan dicatat.`, async () => { await run('opname.save', o); S.opname = null; toast('Stock opname tersimpan'); });
}

/* ---------- orang, utang, pengaturan ---------- */
function perForm(k, id) { const x = id ? db[k].find(y => y.id === id) : {}; modal('Data ' + (k === 'sup' ? 'Supplier' : 'Pelanggan'), [{ n: 'name', l: 'Nama', v: x.name, r: 1 }, { n: 'phone', l: 'Kontak', v: x.phone, t: 'tel' }], async d => { await run('person.save', { ...d, kind: k, id }); }); }
function payForm(id) { const d = db.debts.find(x => x.id === id), r = d.total - d.paid; modal('Pembayaran ' + esc(d.party), [{ n: 'a', l: `Nominal (sisa ${rp(r)})`, t: 'rp', v: r, r: 1 }], async f => { await run('debt.pay', { id, a: f.a }); toast('Pembayaran dicatat'); }); }
function profForm() { modal('Edit Profil', [{ n: 'name', l: 'Nama', v: S.user.name, r: 1 }, { n: 'password', l: 'Password baru (kosongkan jika tidak diganti)', t: 'password' }, { n: 'current', l: 'Password lama (wajib bila ganti password)', t: 'password' }], async d => { await run('profile.save', d); await refresh(); toast('Profil disimpan'); }); }
function shopForm() { modal('Identitas Warung', [{ n: 'name', l: 'Nama', v: db.shop.name, r: 1 }, { n: 'addr', l: 'Alamat', v: db.shop.addr }, { n: 'phone', l: 'Telepon', v: db.shop.phone, t: 'tel' }], async d => { await run('shop.save', d); }); }
function userForm() { modal('Akun Baru', [{ n: 'name', l: 'Nama', r: 1 }, { n: 'email', l: 'Email', t: 'email', r: 1 }, { n: 'password', l: 'Password (min 6)', t: 'password', r: 1 }, { n: 'role', l: 'Peran', t: 'select', o: [['kasir', 'Kasir'], ['gudang', 'Admin Gudang']] }], async d => { await run('user.add', d); toast('Akun dibuat'); }); }
function resetUser(id) { modal('Reset password akun', [{ n: 'password', l: 'Password baru (min 6)', t: 'password', r: 1 }], async d => { await run('user.reset', { id, password: d.password }); toast('Password akun diganti'); }); }
const toggleUser = id => confirmBox('Ubah status akun ini?', () => run('user.toggle', { id }));
const seedDemo = () => confirmBox('Tambahkan produk demo yang belum ada? Harga, stok, dan barcodenya hanya contoh.', async () => { const r = await run('demo.seed'); toast(`${r.added} produk demo ditambahkan`); });
function backup() { attempt(async () => { download(`backup-pos-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(await api('GET', '/api/backup')), 'application/json'); toast('Backup diunduh'); }); }
function restore() {
  modal('Pulihkan data', [{ n: 'f', l: 'File backup (.json)', t: 'file', a: '.json,application/json' }, { n: 'x', l: 'Atau tempel JSON (termasuk backup aplikasi lama)', t: 'area' }, { n: 'ok', l: 'Ketik TIMPA untuk mengganti semua data toko saat ini' }], async (d, form) => {
    if (d.ok !== 'TIMPA') throw Error('Ketik TIMPA untuk melanjutkan');
    const file = form.f.files[0];
    let data; try { data = JSON.parse(file ? await file.text() : d.x); } catch { throw Error('File bukan JSON yang valid'); }
    const r = await api('POST', '/api/restore', { data }); db = r.state; toast(`Data dipulihkan (${r.result.products} produk)`);
    if (r.result.notes.length) { setTimeout(() => info(`<h3>Catatan pemulihan</h3><ul>${r.result.notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul>`), 0); }
  }, 'Pulihkan');
}
function csvCell(c) { let s = String(c ?? ''); if (/^[=+\-@\t\r]/.test(s) && typeof c !== 'number') s = "'" + s; return `"${s.replace(/"/g, '""')}"`; }
function exportCsv() {
  const { rg, sales } = report();
  const rows = [['Jenis', 'No', 'Tanggal', 'Pihak', 'Barang', 'Kategori', 'Jumlah', 'Satuan', 'Nilai', 'HPP', 'Status']];
  sales.forEach(s => s.lines.forEach(l => rows.push(['Penjualan', s.no, tm(s.date), s.cus || 'Umum', l.name, l.cat, l.q, l.u, Math.round(l.net), Math.round(l.hp), s.st])));
  if (!S.rep.cat && !S.rep.pid) db.pur.filter(x => inR(x.date, rg)).forEach(x => rows.push(['Pembelian', x.no, tm(x.date), x.sup, '', '', '', '', x.total, '', x.st]));
  download(`laporan-${new Date().toISOString().slice(0, 10)}.csv`, '\ufeff' + rows.map(r => r.map(csvCell).join(',')).join('\r\n'), 'text/csv');
}

/* ---------- PWA ---------- */
let installPrompt = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installPrompt = e; });
addEventListener('appinstalled', () => { installPrompt = null; toast('Aplikasi terpasang'); });
addEventListener('offline', () => toast('Internet terputus. Transaksi tidak bisa disimpan sampai tersambung lagi.', 'danger'));
addEventListener('online', () => toast('Internet tersambung kembali'));
function installApp() {
  if (installPrompt) { installPrompt.prompt(); installPrompt = null; return; }
  info('<h3>Pasang aplikasi</h3><p><b>Android / Chrome:</b> menu ⋮ → Instal aplikasi (atau Tambahkan ke layar utama).</p><p><b>iPhone / Safari:</b> tombol Bagikan → Tambahkan ke Layar Utama.</p><p class="m">Jika sudah terpasang, pilihan ini tidak muncul lagi di menu browser.</p>');
}
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

/* ---------- boot ---------- */
async function start() {
  await refresh();
  try { S.c = JSON.parse(sessionStorage.getItem('wjw_cart') || '[]').filter(i => P(i.pid)); } catch { S.c = []; }
  S.view = 'dash'; shell();
}
(async function boot() {
  petals();
  try {
    const s = await api('GET', '/api/session');
    if (s.needsSetup) setupView(); else if (s.user) await start(); else authView();
  } catch (e) { $('#root').innerHTML = `<div class="auth"><div class="card"><p>${esc(e.message)}</p><button class="b1" onclick="location.reload()">Coba lagi</button></div></div>`; }
})();
