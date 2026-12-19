# Aplikasi Absensi Santri Madin Ta’limut Taqwa

Aplikasi web responsif/PWA dengan frontend GitHub Pages, backend Google Apps Script, dan database Google Spreadsheet.

## Fitur saat ini
- Login admin/guru.
- Pembatasan akses guru berdasarkan `kelas_ids`.
- Kelas 1, 2, dan 3 (kode internal ULA1, ULA2, ULA3).
- **Absensi beberapa kelas sekaligus**: centang satu atau lebih kelas, semua santri tampil dalam satu halaman dengan penanda kelas.
- **Bagikan Rekap WhatsApp**: setelah absensi disimpan, tombol hijau membuka WhatsApp dengan pesan rekap per kelas (Hadir/Sakit/Izin/Alpa) beserta tanggal; guru tinggal memilih grup.
- Absensi harian: H (Hadir), S (Sakit), I (Izin), A (Alpa).
- Tombol "Hadir semua" (untuk semua kelas yang dicentang), pencarian santri, ubah status, dan simpan.
- Mencegah catatan ganda per santri, kelas, dan tanggal (update jika sudah ada).
- **Rekap bulanan per hari** (tabel tanggal 1 sampai akhir bulan) dengan total H/S/I/A per santri.
- **Unduh PDF rekap kehadiran** (A4 landscape, satu halaman per kelas yang dicentang).
- **Hari libur oleh admin**: menu *Hari Libur* (tambah satu hari atau rentang tanggal, hapus). Hari Minggu otomatis libur. Kolom libur berwarna **merah** di rekap dan PDF, dan tidak dihitung sebagai hari efektif.
- Ganti password.
- Tampilan responsif dan dukungan instalasi PWA.
- **Popup ajakan pasang aplikasi**: saat dibuka di browser dan belum terpasang, muncul popup berisi instruksi dan tombol Pasang Sekarang (Android/Chrome) atau petunjuk Tambah ke Layar Utama (iPhone). Popup tidak muncul jika aplikasi dibuka dari ikon yang sudah terpasang.

## A. Siapkan Google Spreadsheet
1. Buat Spreadsheet baru, misalnya `Database Absensi Madin Ta’limut Taqwa`.
2. Buka **Extensions > Apps Script**.
3. Ganti isi `Code.gs` dengan file `backend/Code.gs` dari paket ini.
4. Simpan, pilih fungsi `setupAbsensi`, lalu klik **Run** dan setujui izin.
5. Kembali ke Spreadsheet. Sheet `KELAS`, `SANTRI`, `ABSENSI`, `PENGGUNA` dibuat otomatis.

### Isi data kelas dan santri
Sheet `KELAS` dibuat berisi ULA1, ULA2, ULA3 dengan `nama_kelas` "Kelas 1", "Kelas 2", "Kelas 3". Jika Spreadsheet Anda sudah dibuat sebelumnya dengan nama "Ula 1" dst., ubah kolom `nama_kelas` secara manual agar pesan WhatsApp menampilkan "KELAS 1". Jangan mengubah kode kelas kecuali juga menyesuaikan penugasan guru.

Isi sheet `SANTRI` mulai baris 2:
| santri_id | nis | nama_santri | kelas_id | aktif |
|---|---|---|---|---|
| S001 | 001 | Ahmad | ULA1 | TRUE |
| S002 | 002 | Fatimah | ULA1 | TRUE |
| S003 | 003 | Ali | ULA2 | TRUE |

`santri_id` harus unik. `aktif` isi TRUE/FALSE. `kelas_id` harus ULA1, ULA2, atau ULA3.

## B. Deploy backend Apps Script
1. Di Apps Script klik **Deploy > New deployment**.
2. Pilih tipe **Web app**.
3. **Execute as:** Me.
4. **Who has access:** Anyone (atau opsi yang sesuai kebijakan akun Google Anda).
5. Klik Deploy, selesaikan otorisasi, lalu salin URL yang berakhiran `/exec`.

> Backend ini menerima permintaan JSONP dari GitHub Pages. URL Web App adalah alamat API, bukan URL halaman aplikasi.

## C. Siapkan akun guru
Akun awal:
- Username: `admin`
- Password: `GantiSaya123!`

Segera login lalu gunakan menu **Ganti password**.

Untuk membuat akun guru, dari editor Apps Script jalankan fungsi `buatAkunGuru` dengan parameter. Cara termudah, tambahkan fungsi sementara berikut di bawah Code.gs, sesuaikan datanya, lalu jalankan:
```javascript
function buatGuruContoh() {
  buatAkunGuru('guru1', 'PasswordGuru123', 'Nama Guru', 'ULA1');
}
```
Untuk guru yang mengajar lebih dari satu kelas, isi misalnya `'ULA1,ULA2'`.
Hapus fungsi sementara setelah akun dibuat. Akun dapat dinonaktifkan dengan mengubah kolom `aktif` menjadi FALSE pada sheet `PENGGUNA`.

Kolom `role`:
- `admin`: akses semua kelas.
- `guru`: hanya kelas yang tercantum pada `kelas_ids`.

## D. Deploy frontend ke GitHub Pages
1. Buat repository GitHub, misalnya `absensi-santri-madin`.
2. Upload `index.html`, `styles.css`, `app.js`, `pdf-rekap.js`, `install.js`, `manifest.webmanifest`, `sw.js`, `version.json`, `icon-192.png`, `icon-512.png`, dan **folder `vendor/`** (berisi library PDF) ke repository.
3. Buka `app.js`, ganti:
```javascript
const API_URL = "PASTE_URL_WEB_APP_APPS_SCRIPT_DI_SINI";
```
dengan URL `/exec` dari deployment Apps Script.
4. Commit perubahan.
5. Repository > **Settings > Pages**.
6. Pilih **Deploy from a branch**, branch `main`, folder `/ (root)`, lalu Save.
7. Buka URL GitHub Pages yang diberikan.

## E. Catatan keamanan dan operasional
- Spreadsheet jangan dibagikan publik. Hanya pemilik/admin yang perlu akses ke database.
- URL Apps Script memang ada di frontend; keamanan data bergantung pada autentikasi token dan pemeriksaan hak akses di backend.
- Sesi login berlaku 60 hari dan diperpanjang otomatis setiap aplikasi dibuka (minimal 30 hari tanpa login ulang).
- Jangan menghapus atau mengganti header kolom.
- Backup Spreadsheet secara berkala.
- Untuk penggunaan produksi, batasi akses Web App sesuai kebijakan organisasi dan uji dengan akun guru sebelum digunakan seluruhnya.
- PWA membutuhkan HTTPS; GitHub Pages sudah menggunakan HTTPS.

## Struktur file
- `backend/Code.gs` — backend dan fungsi setup (bisa di-deploy otomatis, lihat `PANDUAN-DEPLOY-GITHUB.md`).
- `backend/appsscript.json` — manifest Apps Script.
- `.github/workflows/deploy-apps-script.yml` — deploy otomatis Code.gs ke Apps Script.
- `index.html` — antarmuka.
- `styles.css` — desain responsif.
- `app.js` — logika frontend/API.
- `pdf-rekap.js` — pembuat PDF rekap kehadiran.
- `vendor/` — library jsPDF dan jsPDF-AutoTable (lisensi MIT), dimuat hanya saat tombol PDF ditekan.
- `manifest.webmanifest` — metadata PWA.
- `install.js` — popup ajakan memasang aplikasi.
- `sw.js` — cache aset frontend.
- `icon-192.png`, `icon-512.png` — ikon instalasi PWA.

## Catatan pembaruan
- Backend (`Code.gs`) hanya berubah pada nama dan nama kelas default; ikon PWA (`icon-192.png`, `icon-512.png`) sudah diganti dengan ikon masjid dan Al-Qur’an bernuansa biru dan emas.
- Jika sebelumnya sudah dipasang, deploy ulang frontend. Versi cache service worker sudah dinaikkan agar pembaruan termuat.

## Alur absensi
1. Pilih kelas (bisa lebih dari satu) dengan centang.
2. Centang santri yang **hadir**. Santri yang tidak dicentang otomatis tercatat **Alpa** (bisa diubah ke Sakit/Izin lewat tombol S/I/A yang muncul di baris santri).
3. Simpan absensi.
4. Bagikan Rekap WhatsApp. Hanya kelas yang dicentang yang masuk ke pesan.

## Deteksi aplikasi sudah terpasang
- Chrome Android (84+) dan Chrome/Edge desktop (140+) dicek langsung lewat `navigator.getInstalledRelatedApps()`, memakai `related_applications` di `manifest.webmanifest`. Jika sudah terpasang, popup tidak muncul walau dibuka dari tab browser.
- iPhone (Safari) dan Firefox tidak mendukung pengecekan ini, jadi popup petunjuk tetap muncul di tab browser dan tidak muncul saat dibuka dari ikon layar utama.
- Untuk Chrome/Edge desktop, `related_applications` perlu `id` berisi alamat lengkap aplikasi, misalnya `"id": "https://namaanda.github.io/"`. Android tidak memerlukannya.

## Sesi login
- Login berlaku **60 hari** dan diperpanjang otomatis tiap aplikasi dibuka (`SESSION_SECONDS` di `Code.gs`) dan tersimpan di perangkat, jadi guru tidak perlu login ulang setiap membuka aplikasi.
- Sesi otomatis tidak berlaku jika akun dinonaktifkan (kolom `aktif`) atau password diganti. Tombol Keluar menghapus sesi di perangkat tersebut.
- Setelah `Code.gs` ini dipasang, semua guru perlu login sekali lagi.

## Versi aplikasi
- Versi tampil di bagian bawah halaman (contoh: `Versi 1.2.0 • 19 Des 2026 ✓ terbaru`).
- Saat update, naikkan nomor versi di **tiga tempat**: `APP_VERSION` di `app.js`, `version.json`, dan `CACHE` di `sw.js`.
- Jika tulisan versi di HP masih lama setelah upload ke GitHub, tunggu 1-2 menit (GitHub Pages) lalu buka ulang aplikasi. Tanda `✓ terbaru` berarti sudah sama dengan GitHub.
- Perubahan `Code.gs` harus di-deploy ulang di Apps Script (**Deploy > Manage deployments > Edit > New version**).

## Catatan versi
- 1.1.0: sesi login 60 hari + perpanjang otomatis, keterangan versi, service worker network-first, default kelas/santri tidak tercentang.
- 1.1.1: perbaikan bug — absensi yang sudah disimpan kini dimuat kembali untuk diedit (sebelumnya kosong), rekap bulanan ikut diperbaiki. Perlu deploy ulang Code.gs.
- 1.1.2: perbaikan pembacaan tanggal dari Spreadsheet (zona waktu spreadsheet, bukan zona waktu script). Perlu deploy ulang Code.gs.
- 1.1.3: perbaikan absensi tersimpan tetapi terbuka kosong lagi.
  - Setelah menekan Simpan, aplikasi membaca ulang dari server dan hanya menampilkan "berhasil" bila data benar-benar terbaca (contoh: `34 data ... terverifikasi (34/34 terbaca ulang)`). Jika tidak cocok, muncul peringatan merah dan tombol WhatsApp disembunyikan.
  - Peringatan kuning di atas halaman bila versi backend (Apps Script) tidak sama dengan versi aplikasi, artinya Code.gs belum di-deploy ulang.
  - Backend lebih cepat: spreadsheet dibuka sekali per permintaan, baris baru ditulis sekaligus (bukan satu per satu), sehingga tidak mudah kena timeout. Timeout aplikasi dinaikkan 20 detik → 45 detik.
  - Jika ada baris ganda (santri + tanggal sama), yang paling bawah dipakai, dan rekap bulanan tidak lagi menghitung ganda.
  - Mencegah hasil pemuatan lama menimpa hasil baru saat kelas/tanggal diganti cepat-cepat.
  - **Wajib deploy ulang Code.gs** (Deploy > Manage deployments > Edit > Version: New version > Deploy), lalu upload file frontend ke GitHub.
- 1.2.0: fitur baru.
  - **Unduh PDF Rekap**: tombol di bagian Rekap Bulanan. Isi tabel per hari (tanggal 1 sampai akhir bulan) + total H/S/I/A, nama pencetak, dan daftar hari libur.
  - **Hari Libur (khusus admin)**: tambah satu tanggal atau rentang (maks. 62 hari), hapus per tanggal. Disimpan di sheet `LIBUR` yang dibuat otomatis (tidak perlu menjalankan setup lagi). Guru tidak dapat mengubahnya.
  - **Kolom merah**: hari Minggu dan hari libur diwarnai merah di tabel rekap dan PDF. Catatan absensi pada hari libur tetap tampil, tetapi tidak dihitung ke total dan hari efektif.
  - **Wajib deploy ulang Code.gs** (Edit > New version), lalu upload frontend termasuk `pdf-rekap.js` dan folder `vendor/`.
