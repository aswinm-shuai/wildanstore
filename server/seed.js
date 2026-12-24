'use strict';
// DATA DEMO. Harga & stok hanya untuk simulasi, bukan harga pasar terkini.
// Barcode "DEMOxxxxxx" adalah barcode internal demo, BUKAN barcode resmi produsen.
const CATS = {
  BRS: 'Beras', MYK: 'Minyak Goreng', GUL: 'Gula & Pemanis', TPG: 'Tepung & Bahan Masak', MIE: 'Mi & Makanan Instan',
  MNM: 'Minuman', SSU: 'Produk Susu', RMT: 'Rumah Tangga', SNK: 'Makanan Ringan', TBH: 'Produk Tambahan',
};
// kategori|merek|nama|ukuran/varian|satuan|modal|jual|stok|minimum
const RAW = `
BRS|Cap Demo|Beras Ramos|5 kg|karung|68000|75000|24|5
BRS|Cap Demo|Beras Ramos|10 kg|karung|134000|146000|12|3
BRS|Cap Demo|Beras Pandan Wangi|5 kg|karung|78000|86000|18|4
BRS|Cap Demo|Beras Premium|5 kg|karung|74000|82000|20|5
BRS|Cap Demo|Beras Medium|5 kg|karung|62000|68000|25|5
BRS|Cap Demo|Beras Organik|2 kg|pack|46000|54000|10|3
MYK|Bimoli|Minyak Goreng Bimoli|1 liter|botol|18500|21000|36|8
MYK|Bimoli|Minyak Goreng Bimoli|2 liter|pouch|36000|40000|20|5
MYK|Filma|Minyak Goreng Filma|1 liter|pouch|18000|20500|30|8
MYK|Filma|Minyak Goreng Filma|2 liter|pouch|35500|39500|16|4
MYK|Tropical|Minyak Goreng Tropical|1 liter|pouch|18200|20500|24|6
MYK|Tropical|Minyak Goreng Tropical|2 liter|pouch|36000|40000|12|4
MYK|Sania|Minyak Goreng Sania|1 liter|pouch|17500|19500|30|8
MYK|Sania|Minyak Goreng Sania|2 liter|pouch|34000|38000|14|4
MYK|Fortune|Minyak Goreng Fortune|1 liter|pouch|17300|19500|28|8
MYK|Fortune|Minyak Goreng Fortune|2 liter|pouch|33800|37500|15|4
GUL|Gulaku|Gula Pasir|1 kg|pack|16500|18500|48|10
GUL|Curah|Gula Pasir Curah|500 gram|pack|8000|9500|40|10
GUL|Lokal|Gula Merah|500 gram|pack|9500|12000|20|5
GUL|Lokal|Gula Aren|250 gram|pack|9000|11500|18|5
GUL|Tropicana Slim|Gula Sachet Diabtx|50 sachet|box|42000|48000|8|2
GUL|Gulaku|Gula Sachet Stick|100 gram|pack|3500|4500|30|6
TPG|Segitiga Biru|Tepung Terigu|1 kg|pack|11500|13500|40|10
TPG|Cakra Kembar|Tepung Terigu Protein Tinggi|1 kg|pack|13000|15000|20|5
TPG|Rose Brand|Tepung Tapioka|500 gram|pack|6000|7500|30|6
TPG|Maizenaku|Tepung Maizena|150 gram|pack|4500|6000|24|6
TPG|Rose Brand|Tepung Beras|500 gram|pack|6500|8000|30|6
TPG|Cap Kapal|Garam Halus|250 gram|pack|2000|3000|60|12
TPG|Dolphin|Garam Beriodium|500 gram|pack|4000|5500|30|8
TPG|Royco|Penyedap Rasa Ayam|100 gram|pack|4200|5500|40|10
TPG|Ajinomoto|Penyedap Rasa MSG|100 gram|pack|4500|6000|35|8
TPG|Masako|Kaldu Bubuk Sapi|100 gram|pack|4200|5500|40|10
TPG|Masako|Kaldu Bubuk Ayam|250 gram|pack|10000|12500|18|5
TPG|Bango|Kecap Manis|220 ml|pouch|9500|11500|30|8
TPG|ABC|Kecap Manis|600 ml|botol|20000|23500|12|4
TPG|ABC|Saus Sambal|335 ml|botol|13500|16500|18|5
TPG|Indofood|Saus Sambal|135 ml|botol|6000|7500|24|6
MIE|Indomie|Indomie Goreng|85 gram|pcs|2700|3500|200|40
MIE|Indomie|Indomie Soto|70 gram|pcs|2600|3300|150|30
MIE|Indomie|Indomie Ayam Bawang|69 gram|pcs|2600|3300|150|30
MIE|Mie Sedaap|Mie Sedaap Goreng|90 gram|pcs|2650|3400|160|30
MIE|Mie Sedaap|Mie Sedaap Soto|75 gram|pcs|2500|3200|120|30
MIE|Pop Mie|Pop Mie Ayam|75 gram|cup|4800|6000|48|12
MIE|Pop Mie|Pop Mie Baso|75 gram|cup|4800|6000|36|12
MIE|Supermi|Supermi Ayam Bawang|70 gram|pcs|2400|3000|100|20
MIE|Supermi|Supermi Goreng|80 gram|pcs|2500|3200|80|20
MNM|Aqua|Air Mineral Aqua|600 ml|botol|2800|4000|96|24
MNM|Aqua|Air Mineral Aqua|1500 ml|botol|5200|7000|48|12
MNM|Le Minerale|Le Minerale|600 ml|botol|2600|3500|96|24
MNM|Le Minerale|Le Minerale|1500 ml|botol|4800|6500|36|12
MNM|Sosro|Teh Botol Sosro|450 ml|botol|4500|6000|48|12
MNM|Sosro|Teh Botol Sosro Kotak|250 ml|kotak|2800|4000|48|12
MNM|Mayora|Teh Pucuk Harum|350 ml|botol|2800|4000|72|18
MNM|Ultra Milk|Susu UHT Ultra Milk Cokelat|250 ml|kotak|5800|7500|48|12
MNM|Ultra Milk|Susu UHT Ultra Milk Full Cream|1 liter|kotak|17500|21000|18|5
MNM|Indomilk|Susu Indomilk Botol Cokelat|190 ml|botol|3800|5000|36|10
MNM|Kapal Api|Kopi Sachet Special Mix|23 gram|sachet|1300|2000|200|40
MNM|Good Day|Kopi Sachet Cappuccino|25 gram|sachet|1800|2500|150|30
MNM|Nutrisari|Minuman Serbuk Jeruk|11 gram|sachet|1200|2000|100|25
MNM|Marimas|Minuman Serbuk Aneka Rasa|8 gram|sachet|500|1000|120|30
SSU|Frisian Flag|Susu Kental Manis Putih|370 gram|kaleng|11500|13500|30|8
SSU|Indomilk|Susu Kental Manis Cokelat|370 gram|kaleng|11200|13500|24|6
SSU|Dancow|Susu Bubuk Fortigro|400 gram|box|44000|50000|10|3
SSU|Frisian Flag|Susu Bubuk Full Cream|400 gram|box|42000|48000|8|3
SSU|Indomilk|Susu UHT Stroberi|250 ml|kotak|5200|7000|36|10
SSU|Frisian Flag|Susu UHT Cokelat|225 ml|kotak|4800|6500|36|10
RMT|Sunlight|Sabun Cuci Piring|420 ml|pouch|9500|11500|30|8
RMT|Mama Lemon|Sabun Cuci Piring|680 ml|pouch|10500|13000|20|5
RMT|Rinso|Deterjen Bubuk|770 gram|pack|21000|24500|20|5
RMT|So Klin|Deterjen Cair|750 ml|pouch|15000|18000|16|4
RMT|Molto|Pewangi Pakaian|780 ml|pouch|17500|21000|14|4
RMT|Downy|Pewangi Pakaian|650 ml|pouch|22000|26000|10|3
RMT|Wipol|Pembersih Lantai|750 ml|pouch|16000|19500|12|4
RMT|So Klin|Pembersih Lantai|770 ml|pouch|10500|13000|14|4
RMT|Lifebuoy|Sabun Mandi Batang|100 gram|pcs|3800|5000|60|12
RMT|Lux|Sabun Mandi Batang|80 gram|pcs|3500|4500|48|12
RMT|Pepsodent|Pasta Gigi|190 gram|pcs|13500|16500|24|6
RMT|Ciptadent|Pasta Gigi|120 gram|pcs|7000|9000|18|5
RMT|Sunsilk|Sampo|160 ml|botol|21000|25000|12|3
RMT|Clear|Sampo Sachet|10 ml|sachet|800|1000|144|36
SNK|Chitato|Chitato Sapi Panggang|68 gram|pack|9800|12500|30|8
SNK|Qtela|Qtela Singkong Original|60 gram|pack|6500|8500|30|8
SNK|Chocolatos|Chocolatos Wafer Roll|16 gram|pcs|1600|2000|120|24
SNK|Beng-Beng|Beng-Beng|20 gram|pcs|2000|2500|120|24
SNK|Roma|Roma Kelapa|300 gram|pack|9500|12000|24|6
SNK|Roma|Biskuit Marie Susu|240 gram|pack|9000|11500|20|5
SNK|Tango|Wafer Cokelat|110 gram|pack|8000|10000|24|6
SNK|Nabati|Wafer Keju|50 gram|pack|2000|2500|80|20
SNK|Kopiko|Permen Kopi|150 gram|pack|8000|10000|20|5
SNK|Relaxa|Permen Mint|125 gram|pack|6500|8500|4|5
TBH|Lokal|Telur Ayam|1 kg|kg|27000|30000|25|5
TBH|Lokal|Telur Ayam Butir|1 butir|butir|1800|2200|120|30
TBH|ABC|Kecap Asin|133 ml|botol|5500|7000|18|5
TBH|ABC|Sarden Kaleng Saus Tomat|155 gram|kaleng|9500|12000|24|6
TBH|Maya|Sarden Kaleng|425 gram|kaleng|21000|25000|10|3
TBH|Pronas|Kornet Sapi|198 gram|kaleng|19500|23500|12|4
TBH|Racik|Bumbu Instan Nasi Goreng|20 gram|sachet|1700|2500|60|12
TBH|Bamboe|Bumbu Instan Rendang|35 gram|sachet|5500|7000|20|5
TBH|Blueband|Margarin Serbaguna|200 gram|sachet|8500|10500|30|8
TBH|Palmia|Margarin|200 gram|sachet|6500|8500|0|5
`.trim().split('\n');

const count = {};
const PRODUCTS = RAW.map((line, i) => {
  const [c, brand, name, variant, u, buy, sell, stock, min] = line.split('|');
  count[c] = (count[c] || 0) + 1;
  return { sku: `${c}-${String(count[c]).padStart(3, '0')}`, code: 'DEMO' + String(i + 1).padStart(6, '0'),
    cat: CATS[c], brand, name, variant, u, buy: +buy, sell: +sell, stock: +stock, min: +min };
});
module.exports = { PRODUCTS, CATS: Object.values(CATS) };
