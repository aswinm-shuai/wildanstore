# POS Warung Jajan Wildan v2

## Menjalankan
1. Pasang **Node.js 22.13 atau lebih baru**. Tidak perlu `npm install`.
2. Di folder ini jalankan `npm start`.
3. Buka `http://localhost:3000`, masukkan **kode setup** yang tampil di jendela server, lalu buat akun owner.

Data tersimpan di `data/pos.db`. Memperbarui file aplikasi tidak menghapus folder `data`.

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
- `npm test` : 14 uji server
- `python3 test/e2e.py` : uji browser (butuh Python `playwright`, Chromium, `ffmpeg`)
- `node test/load.js` : uji data besar

## Struktur
    server/   index.js (HTTP & keamanan), actions.js (aturan bisnis), db.js (SQLite), seed.js (produk demo)
    public/   index.html, styles.css, app.js (tampilan), vendor/ (JsBarcode, ZXing)
    test/
