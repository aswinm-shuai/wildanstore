# POS Warung Jajan Wildan v2

## Menjalankan
1. Pasang **Node.js 22.13 atau lebih baru**. Tidak perlu `npm install`.
2. Di folder ini jalankan `npm start`.
3. Buka `http://localhost:3000`, masukkan **kode setup** yang tampil di jendela server, lalu buat akun owner.

Data tersimpan di `data/pos.db`. Memperbarui file aplikasi tidak menghapus folder `data`.

## Online: GitHub + Cloudflare (+ PWA)
1. Simpan folder ini ke repositori GitHub **private** (folder `data`, `.wrangler`, `.dev.vars` sudah diabaikan).
2. Cloudflare Dashboard → Workers & Pages → Create → Import a repository → pilih repositori.
   Nama proyek harus `wildanstore` (sama dengan `wrangler.jsonc`). Deploy command: `npx wrangler deploy`.
3. Di proyek tersebut: Settings → Variables and Secrets → tambah **Secret** `SETUP_CODE` (kode panjang buatan sendiri), lalu Deploy.
4. Buka alamat `https://wildanstore.<akun>.workers.dev`, masukkan kode setup, buat akun owner.
5. Pasang sebagai aplikasi: menu browser → Instal / Tambahkan ke layar utama.

Setiap push ke GitHub otomatis di-deploy. Data toko tersimpan di Durable Object (SQLite) milik akun Cloudflare,
terpisah dari data di komputer (`data/pos.db`). Untuk memindahkan: unduh backup lalu pulihkan di versi online.

Batasan:
- PWA hanya menyimpan tampilan. **Transaksi membutuhkan internet.**
- Paket gratis punya kuota harian, dan dokumentasi Cloudflare tidak konsisten soal batas CPU paket gratis (10 ms vs 30 detik).
  Pengecekan password memakai sekitar 40 ms CPU. Jika login gagal dengan error "exceeded CPU", pakai Workers Paid.
- Lupa password owner: tombol di layar masuk, memakai `SETUP_CODE` (simpan rahasia). Password kasir/gudang direset owner dari Pengaturan.

Uji lokal versi Cloudflare: isi file `.dev.vars` dengan `SETUP_CODE=TESTCODE`, jalankan `npm run dev:cf`.

## Memindahkan data lama
Di aplikasi lama: Pengaturan → Backup → salin semua teks. Di layar pengaturan awal aplikasi baru, buka
"Pindahkan data dari aplikasi lama", tempel, dan isi kode setup. Simpan juga salinan teks itu sebagai cadangan.

## Dipakai dari HP
Kamera browser hanya bekerja di **HTTPS** atau `localhost`. Membuka `http://192.168.x.x:3000` dari HP
bisa untuk semua fitur kecuali kamera (dan koneksinya tidak terenkripsi). Untuk kamera, jalankan dengan sertifikat:

    TLS_CERT=cert.pem TLS_KEY=key.pem npm start

(misalnya sertifikat lokal dari `mkcert`), atau pasang di hosting yang menyediakan HTTPS.
Variabel lain: `PORT`, `HOST` (isi `127.0.0.1` agar hanya bisa diakses komputer ini), `DB_FILE`.

## Backup
Pengaturan → Unduh backup (data toko, tanpa akun/password). Untuk cadangan lengkap, hentikan server lalu salin folder `data`.

## Data demo
100 produk, harga, dan stok hanyalah contoh. Barcode `DEMO…` / `WJW…` adalah barcode internal, bukan barcode resmi produsen.
Ganti dengan barcode kemasan lewat Barang → Edit → Scan.

## Pengujian
- `npm test` : 15 uji server
- `python3 test/e2e.py` : uji browser (butuh Python `playwright`, Chromium, `ffmpeg`)
- `node test/load.js` : uji data besar

## Struktur
    server/   index.js (server lokal), api.js (API & keamanan), actions.js (aturan bisnis), db.js (SQLite), seed.js (produk demo), worker.mjs (Cloudflare)
    public/   index.html, styles.css, app.js (tampilan), sw.js + manifest.webmanifest (PWA), vendor/ (JsBarcode, ZXing)
    test/
