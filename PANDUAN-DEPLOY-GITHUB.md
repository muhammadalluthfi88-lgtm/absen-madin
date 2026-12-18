# Edit & deploy Code.gs lewat GitHub

Setelah disiapkan sekali, alurnya: **edit `backend/Code.gs` di GitHub → commit → otomatis terkirim ke Apps Script dan di-deploy.**
URL `/exec` tidak berubah, jadi `API_URL` di `app.js` aman.

> Catatan: Code.gs tetap berjalan di server Google. GitHub hanya menyimpan dan mengirimkannya.

## Persiapan satu kali (butuh laptop/PC)

### 1. Aktifkan Apps Script API
Buka https://script.google.com/home/usersettings lalu aktifkan **Google Apps Script API**.

### 2. Ambil Script ID
Di editor Apps Script (dari Spreadsheet absensi): **Project Settings (ikon roda gigi) > IDs > Script ID**. Salin.

### 3. Ambil Deployment ID
Deployment ID adalah bagian URL `/exec` aplikasi kamu, yaitu teks panjang berawalan `AKfycb...` di antara `/s/` dan `/exec`.
Atau lihat di **Deploy > Manage deployments**.

### 4. Cek zona waktu dan manifest
File `backend/appsscript.json` memakai zona waktu `Asia/Jakarta` dan akses web app `Anyone`.
Samakan dengan proyek kamu: Project Settings > centang **Show "appsscript.json" manifest file in editor**, buka file itu, lalu bandingkan `timeZone`, `executeAs`, dan `access`. Kalau berbeda, ubah isi `backend/appsscript.json` agar sama.

### 5. Login clasp dan ambil token
Di komputer yang sudah ada Node.js:
```
npm install -g @google/clasp@2.4.2
clasp login
```
Login dengan akun Google pemilik Spreadsheet. Lalu tampilkan isi file token:
- Mac/Linux: `cat ~/.clasprc.json`
- Windows: `type %USERPROFILE%\.clasprc.json`

Salin seluruh isinya.

### 6. Simpan 3 secret di GitHub
Repository > **Settings > Secrets and variables > Actions > New repository secret**:

| Nama | Isi |
|---|---|
| `CLASPRC_JSON` | seluruh isi `.clasprc.json` |
| `SCRIPT_ID` | Script ID dari langkah 2 |
| `DEPLOYMENT_ID` | Deployment ID dari langkah 3 |

### 7. Upload struktur ini ke repository
```
index.html, app.js, styles.css, ...      (frontend, di root)
backend/Code.gs
backend/appsscript.json
.github/workflows/deploy-apps-script.yml
```
Folder `.github` harus ikut ter-upload. Kalau upload lewat web, pakai **Add file > Upload files** dan seret folder tersebut, atau buat file lewat **Create new file** dengan nama `.github/workflows/deploy-apps-script.yml`.

## Cara memakai sehari-hari
1. Buka `backend/Code.gs` di GitHub, klik ikon pensil, edit, lalu **Commit changes**.
2. Buka tab **Actions** untuk melihat proses. Centang hijau berarti sudah ter-deploy.
3. Bisa juga dijalankan manual: Actions > Deploy Apps Script > **Run workflow**.

## Jika gagal
- `Secret ... belum diisi`: nama secret salah atau belum dibuat.
- `User has not enabled the Apps Script API`: ulangi langkah 1.
- `invalid_grant` atau gagal login: ulangi langkah 5 dan perbarui secret `CLASPRC_JSON`.
- Izin baru diminta setelah menambah fitur Google (misalnya Gmail): buka Apps Script sekali, jalankan fungsi apa saja, dan setujui izinnya.

## Keamanan
- `Code.gs` berisi password awal admin (`GantiSaya123!`). Jika repository **publik**, siapa pun bisa membacanya. Pastikan password admin sudah diganti lewat menu **Ganti password**, atau jadikan repository privat.
- `CLASPRC_JSON` memberi akses ke akun Google kamu. Jangan pernah dimasukkan ke file di repository, hanya di GitHub Secrets.
