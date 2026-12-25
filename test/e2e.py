"""Uji browser (Chromium). Jalankan: python3 test/e2e.py  (butuh: pip install playwright; ffmpeg)."""
import base64, json, os, re, subprocess, sys, tempfile, time
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TMP = tempfile.mkdtemp(); SHOTS = os.environ.get('SHOTS', os.path.join(TMP, 'shots')); os.makedirs(SHOTS, exist_ok=True)
# BASE_URL + SETUP_CODE menguji server yang sudah berjalan (database kosong).
srv = None; URL = os.environ.get('BASE_URL'); code = os.environ.get('SETUP_CODE')
if not URL:
    srv = subprocess.Popen(['node', 'server/index.js'], cwd=ROOT, env={**os.environ, 'PORT': '3188', 'HOST': '127.0.0.1', 'DB_FILE': f'{TMP}/pos.db'}, stdout=subprocess.PIPE, text=True)
    code = None
    while not code:
        m = re.search(r'KODE SETUP.*: (\w+)', srv.stdout.readline()); code = m and m.group(1)
    URL = 'http://localhost:3188'
results, errors = [], []

def check(name, cond, detail=''):
    results.append((name, bool(cond), detail)); print('PASS' if cond else 'FAIL', name, detail, flush=True)

def watch(page):
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: m.type == 'error' and 'Failed to load resource' not in m.text and errors.append(m.text))
    page.route(re.compile(r'https://fonts\.'), lambda r: r.abort())

def state(page): return page.evaluate("fetch('/api/state').then(r=>r.json()).then(j=>j.state)")
def prod(page, sku): return next(p for p in state(page)['products'] if p['sku'] == sku)
def nav(page, view):
    page.evaluate(f"go('{view}')"); page.wait_for_function(f"document.querySelector('#main').className==='v-{view}'"); page.wait_for_timeout(150)
def toast_has(page, text):
    try: page.wait_for_selector(f'#ts div:has-text("{text}")', timeout=3000); return True
    except Exception: return False
def scan(page, code_):
    page.fill('#posScan', code_); page.press('#posScan', 'Enter'); page.wait_for_timeout(80)

with sync_playwright() as p:
    br = p.chromium.launch()
    ctx = br.new_context(bypass_csp=True, viewport={'width': 1366, 'height': 850}, accept_downloads=True); page = ctx.new_page(); watch(page)
    page.goto(URL); page.wait_for_selector('[name=code]'); page.screenshot(path=f'{SHOTS}/setup.png')
    for k, v in dict(code=code, name='Wildan', email='owner@toko.test', password='rahasia1').items(): page.fill(f'[name={k}]', v)
    check('Produk demo tidak dicentang otomatis', not page.is_checked('[name=demo]')); page.check('[name=demo]')
    page.click('text=Buat akun owner'); page.wait_for_selector('#main')
    check('Setup owner + 100 produk demo', len(state(page)['products']) == 100)
    page.click('nav >> text=Keluar'); page.wait_for_selector('text=Masuk')
    check('Logout', page.evaluate("fetch('/api/state').then(r=>r.status)") == 401)
    page.screenshot(path=f'{SHOTS}/login.png')
    page.fill('[name=email]', 'owner@toko.test'); page.fill('[name=password]', 'salahsalah'); page.click('button:has-text("Masuk")')
    check('Login salah ditolak dengan pesan', toast_has(page, 'salah'))
    page.fill('[name=password]', 'rahasia1'); page.click('button:has-text("Masuk")'); page.wait_for_selector('#main')
    page.reload(); page.wait_for_selector('#main'); check('Sesi bertahan setelah muat ulang', True)
    page.click('nav >> text=Keluar'); page.click('text=Lupa password owner?')
    for k, v in dict(code=code, email='owner@toko.test', password='rahasia1').items(): page.fill(f'[name={k}]', v)
    page.click('text=Simpan password baru'); check('Lupa password: tersimpan', toast_has(page, 'Password diganti'))
    page.fill('[name=email]', 'owner@toko.test'); page.fill('[name=password]', 'rahasia1'); page.click('button.b1:has-text("Masuk")'); page.wait_for_selector('#main')

    # PWA
    page.evaluate('navigator.serviceWorker.ready.then(()=>1)'); page.wait_for_timeout(300)
    man = page.evaluate("fetch(document.querySelector('link[rel=manifest]').href).then(r=>r.json())")
    icons = page.evaluate("Promise.all(%s.map(u=>fetch('/'+u).then(r=>r.status)))" % json.dumps([i['src'] for i in man['icons']]))
    check('PWA manifest dan ikon', man['display'] == 'standalone' and icons == [200, 200, 200])
    cdp = ctx.new_cdp_session(page)
    errs = cdp.send('Page.getInstallabilityErrors')['installabilityErrors']
    check('PWA memenuhi syarat instal (Chromium)', not [e for e in errs if e['errorId'] != 'in-incognito'], str(errs))
    keys = page.evaluate("caches.keys().then(k=>Promise.all(k.map(n=>caches.open(n).then(c=>c.keys())))).then(a=>a.flat().map(r=>new URL(r.url).pathname))")
    check('PWA tidak menyimpan data /api di cache', '/app.js' in keys and not [k for k in keys if k.startswith('/api')], str(keys))
    ctx.set_offline(True); page.reload(); page.wait_for_timeout(800)
    check('PWA offline: tampilan terbuka dan memberi tahu gagal tersambung', page.evaluate("!!document.querySelector('#root').innerText.trim()"), page.inner_text('#root')[:80])
    ctx.set_offline(False); page.reload(); page.wait_for_selector('#main')

    # Skenario 1
    nav(page, 'pos')
    mi, oil, sugar = prod(page, 'MIE-001'), prod(page, 'MYK-001'), prod(page, 'GUL-001')
    for c in [mi['code'], mi['code'], oil['code'], sugar['code']]: scan(page, c)
    total = 2 * mi['sell'] + oil['sell'] + sugar['sell']
    check('S1 scan menambah barang; scan ulang menambah jumlah', page.evaluate('S.c.map(i=>i.q)') == [2, 1, 1])
    check('S1 total benar', page.evaluate('total()') == total, f'Rp{total}')
    # Skenario 2
    scan(page, '0000000000000')
    check('S2 barcode tak dikenal: notifikasi', toast_has(page, 'tidak terdaftar'))
    check('S2 tidak ada barang salah ditambahkan', page.evaluate('S.c.length') == 3)
    page.click('.mb button:has-text("Tutup")')
    # scanner USB: ketik cepat tanpa fokus input
    page.evaluate('document.activeElement.blur()'); page.keyboard.type(mi['code']); page.keyboard.press('Enter'); page.wait_for_timeout(100)
    check('Scanner keyboard tanpa fokus di kolom', page.evaluate('S.c[0].q') == 3)
    page.click('.line >> nth=0 >> [aria-label=Kurangi]'); check('Kurangi jumlah', page.evaluate('S.c[0].q') == 2)
    # Barang curah tanpa barcode, angka gaya Indonesia
    saved = page.evaluate('JSON.stringify(S.c)')
    nav(page, 'prod'); page.evaluate('prodForm()')
    page.select_option('#mf [name=u]', 'kg')
    for k, v in {'name': 'Beras Curah', 'pp': '14.000', 'stock': '0,75', 'stockCost': '9.000'}.items(): page.fill(f'#mf [name={k}]', v)
    page.click('#mok'); page.wait_for_timeout(600)
    r_ = next((x for x in state(page)['products'] if x['name'] == 'Beras Curah'), None)
    check('Curah: simpan tanpa barcode; "14.000" dan "0,75" terbaca benar', r_ and r_['sell'] == 14000 and r_['buy'] == 12000 and r_['stock'] == 0.75 and r_['code'].startswith('WJW'))
    nav(page, 'pos'); page.evaluate('S.c=[]'); page.evaluate(f"addC('s','{r_['id']}')")
    check('Curah: sisa di bawah 1 kg tetap bisa dijual', page.evaluate('S.c[0].q') == 0.75)
    page.click('.weigh button:has-text("¼")'); check('Curah: tombol ¼ kg', page.evaluate('S.c[0].q') == 0.25 and page.evaluate('total()') == 3500)
    page.fill('[aria-label=Jumlah]', '0,5'); page.press('[aria-label=Jumlah]', 'Tab'); check('Curah: ketik "0,5"', page.evaluate('total()') == 7000)
    page.fill('.byrp', '5.000'); page.press('.byrp', 'Tab')
    check('Curah: beli senilai Rp5.000', page.evaluate('total()') == 5000 and page.evaluate('S.c[0].q') == 0.357)
    page.click('.weigh button:has-text("½")'); check('Curah: ganti berat menghapus nominal', page.evaluate('total()') == 7000)
    page.fill('#pd', '10.000'); check('Dibayar "10.000" = sepuluh ribu', page.inner_text('#kb').replace('\xa0', '').replace('.', '') == 'Rp3000')
    page.evaluate(f"S.pay.paid=''; S.c={saved}; drawCart('s')")

    # Pecah kemasan lewat menu Stok
    saved = page.evaluate('JSON.stringify(S.c)')
    src_ = prod(page, 'BRS-001'); nav(page, 'stock'); page.evaluate(f"pecah('{src_['id']}')")
    page.select_option('#mf [name=to]', r_['id']); page.click('#mok'); page.wait_for_timeout(600)
    check('Pecah karung 5 kg ke curah', prod(page, 'BRS-001')['stock'] == src_['stock'] - 1 and next(x for x in state(page)['products'] if x['id'] == r_['id'])['stock'] == r_['stock'] + 5)
    nav(page, 'pos'); page.evaluate(f"S.c={saved}; drawCart('s')")

    # Skenario 4
    page.fill('#pd', '1000'); page.click('button:has-text("Bayar")'); 
    check('S4 kurang bayar ditolak', toast_has(page, 'kurang') and len(state(page)['sales']) == 0)
    page.screenshot(path=f'{SHOTS}/kasir-desktop.png')
    page.fill('#pd', '100000'); check('Kembalian tampil', str(100000 - total // 1) and page.inner_text('#kb').replace('\xa0', '').replace('.', '') == f'Rp{int(100000-total)}')
    page.dblclick('.pay button:has-text("Bayar")'); page.wait_for_selector('#receipt')
    st = state(page)
    check('S1 transaksi tersimpan sekali (klik ganda)', len(st['sales']) == 1 and st['sales'][0]['total'] == total)
    check('S1 stok berkurang', prod(page, 'MIE-001')['stock'] == mi['stock'] - 2)
    check('S1 struk sesuai', 'INV-00001' in page.inner_text('#receipt') and 'Kembali' in page.inner_text('#receipt'))
    page.screenshot(path=f'{SHOTS}/struk.png')
    with page.expect_download() as d: page.click('.mb button:has-text("Unduh")')
    check('Unduh struk', d.value.suggested_filename == 'INV-00001.txt')
    page.emulate_media(media='print'); vis = page.evaluate("[getComputedStyle(document.querySelector('#receipt')).visibility, getComputedStyle(document.querySelector('#app')).display]"); page.emulate_media(media='screen')
    check('Tata letak cetak hanya struk', vis == ['visible', 'none'])
    page.click('.mb button:has-text("Tutup")')
    # Skenario 3
    habis = next(x for x in state(page)['products'] if x['stock'] == 0)
    scan(page, habis['code']); check('S3 stok 0 dicegah', toast_has(page, 'stok habis') and page.evaluate('S.c.length') == 0)

    # Skenario 6
    nav(page, 'hist'); check('S6 riwayat memuat transaksi', 'INV-00001' in page.inner_text('#main'))
    nav(page, 'dash'); txt = page.inner_text('#main').replace('\xa0', ' ')
    fmt = f'Rp {int(total):,}'.replace(',', '.')
    check('S6 dashboard sesuai transaksi', fmt in txt and page.locator('.chart rect').count() == 7); page.screenshot(path=f'{SHOTS}/dashboard.png', full_page=True)
    nav(page, 'rep'); txt = page.inner_text('#main').replace('\xa0', ' ')
    check('S6 laporan sesuai transaksi', fmt in txt and 'Aktivitas penggunaan' in txt); page.screenshot(path=f'{SHOTS}/laporan.png', full_page=True)
    page.select_option('[aria-label=Kategori]', 'Minyak Goreng'); check('Filter kategori', f"Rp {int(oil['sell']):,}".replace(',', '.') in page.inner_text('#main').replace('\xa0', ' '))
    page.select_option('[aria-label=Kategori]', ''); page.select_option('[aria-label=Produk]', mi['id']); check('Filter produk', f"Rp {int(2*mi['sell']):,}".replace(',', '.') in page.inner_text('#main').replace('\xa0', ' '))
    page.select_option('[aria-label=Produk]', ''); page.select_option('[aria-label=Periode]', 'range'); page.fill('[aria-label=Dari]', '2000-01-01'); page.fill('[aria-label=Sampai]', '2000-01-31')
    check('Filter rentang tanggal (kosong)', page.evaluate('report().sales.length') == 0)
    page.select_option('[aria-label=Periode]', 'month')
    with page.expect_download() as d: page.click('text=Unduh CSV')
    csv = open(d.value.path(), encoding='utf-8-sig').read()
    check('Ekspor CSV', 'INV-00001' in csv and 'Indomie Goreng' in csv)

    # Produk
    nav(page, 'prod'); page.click('text=+ Barang')
    for k, v in dict(code='UJI-777', name='Produk Uji', pp='1000', stock='5', stockCost='2500').items(): page.fill(f'#mf [name={k}]', v)
    page.click('#mok'); page.wait_for_selector('#mf', state='detached'); check('Tambah produk', any(x['code'] == 'UJI-777' and x['stock'] == 5 for x in state(page)['products']))
    page.click('text=+ Barang')
    for k, v in dict(code='UJI-777', name='Duplikat', pp='100').items(): page.fill(f'#mf [name={k}]', v)
    page.click('#mok'); check('Barcode ganda ditolak, form tetap terbuka', toast_has(page, 'sudah dipakai') and page.locator('#mf').count() == 1); page.click('.mb button:has-text("Tutup")')
    page.fill('[aria-label="Cari barang"]', 'Produk Uji'); check('Pencarian produk', page.locator('#tb tr').count() == 2)
    page.click('#tb button:has-text("Edit")'); page.fill('#mf [name=pp]', '1200'); page.click('#mok'); page.wait_for_selector('#mf', state='detached')
    check('Edit produk', any(x['code'] == 'UJI-777' and x['sell'] == 1200 for x in state(page)['products']))
    page.fill('[aria-label="Cari barang"]', 'Produk Uji'); page.click('#tb button:has-text("Label")'); check('Label barcode', page.locator('#label svg rect').count() > 10); page.click('.mb button:has-text("Tutup")')
    page.fill('[aria-label="Cari barang"]', ''); page.select_option('[aria-label="Status stok"]', 'habis'); check('Filter status stok', page.locator('#tb tr').count() == 1 + sum(1 for x in state(page)['products'] if x['stock'] == 0 and not x['off']))
    nav(page, 'stock'); page.click('#tb button:has-text("+ Tambah") >> nth=0'); page.fill('#mf [name=q]', '3'); page.fill('#mf [name=why]', 'uji'); page.click('#mok')
    check('Tambah stok dari menu Stok', toast_has(page, 'Stok diperbarui'))
    page.click('#tb button:has-text("Kartu") >> nth=0'); page.wait_for_selector('.mb table'); check('Kartu stok', 'Tambah stok' in page.inner_text('.mb')); page.click('.mb button:has-text("Tutup")')
    # Supplier, pengadaan, opname, pelanggan, utang
    nav(page, 'ppl'); page.click('text=+ Tambah >> nth=0'); page.fill('#mf [name=name]', 'CV Sumber'); page.click('#mok'); page.wait_for_selector('#mf', state='detached')
    page.click('text=+ Tambah >> nth=1'); page.fill('#mf [name=name]', 'Bu Sari'); page.click('#mok'); page.wait_for_selector('#mf', state='detached')
    nav(page, 'pur'); before = prod(page, 'MIE-001')['stock']; page.fill('[aria-label="Cari produk"]', 'MIE-001'); page.click('.prod >> nth=0'); page.select_option('#su', 'CV Sumber'); page.fill('.buytotal', '2.700'); page.press('.buytotal', 'Tab'); page.click('text=Konfirmasi Pengadaan')
    check('Pengadaan menambah stok', toast_has(page, 'Pengadaan tersimpan') and prod(page, 'MIE-001')['stock'] == before + 1)
    nav(page, 'stocktake'); page.click('text=Mulai Stock Opname'); page.fill('#opScan', mi['code']); page.press('#opScan', 'Enter'); page.fill('[aria-label="Jumlah fisik"]', '10'); page.click('text=Simpan Opname'); page.click('text=Ya, lanjutkan')
    check('Stock opname', toast_has(page, 'opname tersimpan') and prod(page, 'MIE-001')['stock'] == 10)
    nav(page, 'pos'); scan(page, mi['code']); page.select_option('.pay select >> nth=0', 'Bu Sari'); page.fill('#pd', '1000'); page.click('.pay button:has-text("Bayar")'); page.wait_for_selector('#receipt'); page.click('.mb button:has-text("Tutup")')
    nav(page, 'debt'); page.click('#main button:has-text("Bayar")'); page.click('#mok'); check('Utang tercatat dan dilunasi', toast_has(page, 'Pembayaran dicatat') and 'Lunas' in page.inner_text('#main'))
    nav(page, 'hist'); page.click('#tb button:has-text("Batal") >> nth=0'); page.click('text=Ya, lanjutkan'); check('Batalkan transaksi mengembalikan stok', toast_has(page, 'dibatalkan') and prod(page, 'MIE-001')['stock'] == 10)
    # Pengaturan
    nav(page, 'set'); page.click('text=+ Kasir/Admin')
    for k, v in dict(name='Kasir 1', email='kasir@toko.test', password='123').items(): page.fill(f'#mf [name={k}]', v)
    page.click('#mok'); check('Password pendek: pesan tampil, form tetap', toast_has(page, 'minimal 6') and page.locator('#mf').count() == 1)
    page.fill('#mf [name=password]', 'rahasia2'); page.click('#mok'); page.wait_for_selector('#mf', state='detached')
    with page.expect_download() as d: page.click('text=Unduh backup')
    bpath = d.value.path(); n_sales = len(state(page)['sales'])
    page.click('text=Pulihkan / impor'); page.set_input_files('#mf [name=f]', bpath); page.fill('#mf [name=ok]', 'TIMPA'); page.click('#mok')
    check('Backup lalu restore lewat UI', toast_has(page, 'dipulihkan') and len(state(page)['sales']) == n_sales)

    # Overflow & ukuran sentuh di semua lebar
    bad, small = [], []
    for w, h in [(360, 740), (390, 844), (430, 932), (768, 1024), (1024, 768), (1280, 800), (1920, 992)]:
        page.set_viewport_size({'width': w, 'height': h})
        for v in ['dash', 'pos', 'hist', 'prod', 'pur', 'stock', 'stocktake', 'debt', 'ppl', 'rep', 'set']:
            nav(page, v)
            over = page.evaluate("Math.max(0, ...[...document.querySelectorAll('#main .card, #main .k, #main input, #main select, #main button.b1, .bnav, .top')].filter(e=>e.offsetParent && !e.closest('.tw,.chips,.cartbox')).map(e=>e.getBoundingClientRect().right - innerWidth))")
            sw = page.evaluate('document.documentElement.scrollWidth - innerWidth')
            if over > 1 or sw > 1: bad.append((w, v, over, sw))
            if w <= 430:
                small += page.evaluate(f"[...document.querySelectorAll('button,select,input:not([type=checkbox]),.bnav a')].filter(e=>{{const r=e.getBoundingClientRect();return r.width&&getComputedStyle(e).visibility!=='hidden'&&(r.height<43.5||r.width<35.5)}}).map(e=>'{v}:'+e.outerHTML.slice(0,70))")
            if w in (360, 768) and v in ('dash', 'pos', 'prod', 'rep'): page.screenshot(path=f'{SHOTS}/{v}-{w}.png')
    check('Tanpa horizontal overflow (7 lebar x 11 halaman)', not bad, str(bad[:5]))
    check('Target sentuh HP >= 44px tinggi', not small, str(small[:5]))

    # Skenario 5: HP
    m = br.new_context(bypass_csp=True, viewport={'width': 390, 'height': 780}, has_touch=True, is_mobile=True); mp = m.new_page(); watch(mp)
    mp.goto(URL); mp.fill('[name=email]', 'kasir@toko.test'); mp.fill('[name=password]', 'rahasia2'); mp.tap('button:has-text("Masuk")'); mp.wait_for_selector('#main')
    check('Peran kasir: menu terbatas', mp.locator('nav .n_prod').count() == 0 and 'Laba' not in mp.inner_text('#main'))
    mp.tap('.top button'); mp.wait_for_timeout(300); check('Drawer terbuka', mp.locator('nav#side.open').is_visible()); mp.tap('nav .n_pos'); mp.wait_for_selector('.pgrid')
    cols = mp.evaluate("getComputedStyle(document.querySelector('.pgrid')).gridTemplateColumns.split(' ').length"); check('Grid produk 2 kolom di HP', cols == 2)
    mp.fill('[aria-label="Cari produk"]', 'teh pucuk'); mp.tap('.prod >> nth=0'); check('HP: cari dan tambah produk', mp.evaluate('S.c.length') == 1)
    check('HP: total selalu terlihat', mp.locator('#cartbar').is_visible() and 'Rp' in mp.inner_text('#cartbar'))
    mp.screenshot(path=f'{SHOTS}/hp-kasir.png'); mp.tap('#cartbar'); mp.wait_for_timeout(350); mp.screenshot(path=f'{SHOTS}/hp-keranjang.png')
    n0 = len(state(mp)['sales']); mp.locator('.pay button:has-text("Bayar")').tap(); mp.wait_for_selector('#receipt'); check('HP: checkout', len(state(mp)['sales']) == n0 + 1)
    mp.screenshot(path=f'{SHOTS}/hp-sukses.png')

    # Animasi & reduced motion
    r = br.new_context(bypass_csp=True, reduced_motion='reduce'); rp_ = r.new_page(); watch(rp_); rp_.goto(URL); rp_.wait_for_selector('[name=email]')
    check('prefers-reduced-motion mematikan animasi', rp_.evaluate("getComputedStyle(document.querySelector('.corner')).animationName") == 'none')
    br.close()

    # Kamera: video palsu berisi barcode (Code128 internal, lalu EAN-13 yang didaftarkan lewat aksi aplikasi)
    for fmt, value in [('CODE128', 'DEMO000040'), ('EAN13', '2000000000015')]:
        b0 = p.chromium.launch(); g = b0.new_page(); g.goto(URL); g.wait_for_selector('[name=email]')
        png = g.evaluate(f"(()=>{{const c=document.createElement('canvas');JsBarcode(c,'{value}',{{format:'{fmt}',width:4,height:200,margin:40,displayValue:false}});return c.toDataURL()}})()"); b0.close()
        open(f'{TMP}/{fmt}.png', 'wb').write(base64.b64decode(png.split(',')[1]))
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-loop', '1', '-i', f'{TMP}/{fmt}.png', '-vf', 'scale=600:-2,pad=640:480:(ow-iw)/2:(oh-ih)/2:white,format=yuv420p', '-t', '2', '-r', '10', f'{TMP}/{fmt}.y4m'], check=True)
        cb = p.chromium.launch(args=['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', f'--use-file-for-fake-video-capture={TMP}/{fmt}.y4m'])
        cc = cb.new_context(bypass_csp=True, viewport={'width': 390, 'height': 780}, permissions=['camera']); cp = cc.new_page(); watch(cp); cp.goto(URL)
        cp.fill('[name=email]', 'owner@toko.test'); cp.fill('[name=password]', 'rahasia1'); cp.click('button:has-text("Masuk")'); cp.wait_for_selector('#main')
        if fmt == 'EAN13':
            x = prod(cp, 'MIE-002'); cp.evaluate("([p,c])=>run('product.save',{...p,code:c})", [x, value])
        nav(cp, 'pos'); cp.evaluate('S.c=[]'); want = next(x for x in state(cp)['products'] if x['code'] == value)
        cp.click('button:has-text("Scan kamera")')
        try: cp.wait_for_function('S.c.length===1', timeout=15000); ok = cp.evaluate('S.c[0].pid') == want['id']
        except Exception: ok = False
        cp.wait_for_timeout(2500)
        check(f'Kamera membaca {fmt} dan menambah ke keranjang', ok, want['name'])
        check(f'{fmt}: barcode yang diam tidak dihitung berulang', ok and cp.evaluate('S.c[0].q') == 1)
        cp.screenshot(path=f'{SHOTS}/kamera.png'); cp.click('text=Selesai / Tutup Kamera')
        check(f'{fmt}: kamera berhenti saat ditutup', cp.evaluate('cameraStream===null'))
        cb.close()


    # Foto barcode (tanpa kamera langsung), dengan foto miring dan terbalik
    pb = p.chromium.launch(); pg = pb.new_context(bypass_csp=True, viewport={'width': 390, 'height': 780}).new_page(); watch(pg); pg.goto(URL)
    pg.fill('[name=email]', 'owner@toko.test'); pg.fill('[name=password]', 'rahasia1'); pg.click('button:has-text("Masuk")'); pg.wait_for_selector('#main')
    nav(pg, 'pos'); pg.evaluate('S.c=[]')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', f'{TMP}/EAN13.png', '-vf', 'scale=500:-2,pad=2000:1500:700:600:white,rotate=PI+0.08:fillcolor=white', '-frames:v', '1', f'{TMP}/foto.jpg'], check=True)
    pg.evaluate("startCamera('pos')"); pg.wait_for_selector('#scanFile', state='attached'); pg.set_input_files('#scanFile', f'{TMP}/foto.jpg'); pg.wait_for_timeout(2500)
    check('Foto barcode (kecil, terbalik, miring) terbaca', pg.evaluate('S.c.length') == 1)
    pb.close()
check('Tidak ada error JavaScript di konsol', not errors, str(errors[:4]))
srv and srv.terminate()
print(f'\n{sum(r[1] for r in results)}/{len(results)} PASS; screenshot di {SHOTS}')
sys.exit(0 if all(r[1] for r in results) else 1)
