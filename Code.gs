/**
 * ABSENSI SANTRI MADIN TA’LIMUT TAQWA
 * Backend Google Apps Script + Google Spreadsheet.
 *
 * SETUP:
 * 1. Buat Google Spreadsheet kosong.
 * 2. Extensions > Apps Script, tempel file ini ke Code.gs.
 * 3. Jalankan setupAbsensi() sekali, lalu izinkan akses.
 * 4. Deploy > New deployment > Web app.
 *    Execute as: Me | Who has access: Anyone (atau sesuai kebijakan akun).
 * 5. Salin URL /exec ke API_URL di app.js.
 *
 * Catatan: API menggunakan JSONP GET agar dapat dipanggil dari GitHub Pages
 * tanpa masalah CORS/preflight. Semua aksi tulis tetap memerlukan token sesi.
 */

const BACKEND_VERSION = '1.1.2';

const APP = {
  SHEETS: {
    KELAS: 'KELAS',
    SANTRI: 'SANTRI',
    ABSENSI: 'ABSENSI',
    PENGGUNA: 'PENGGUNA'
  },
  SESSION_SECONDS: 5184000, // 60 hari (minimal 30 hari; diperpanjang otomatis tiap aplikasi dibuka)
  DEFAULT_ADMIN: { username: 'admin', password: 'GantiSaya123!' }
};

function setupAbsensi() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('Buka Apps Script dari Google Spreadsheet terlebih dahulu.');

  ensureSheet_(ss, APP.SHEETS.KELAS, ['kelas_id', 'nama_kelas', 'aktif']);
  ensureSheet_(ss, APP.SHEETS.SANTRI, ['santri_id', 'nis', 'nama_santri', 'kelas_id', 'aktif']);
  ensureSheet_(ss, APP.SHEETS.ABSENSI, ['tanggal', 'santri_id', 'kelas_id', 'status', 'catatan', 'updated_at', 'updated_by']);
  const users = ensureSheet_(ss, APP.SHEETS.PENGGUNA,
    ['username', 'password_hash', 'salt', 'nama', 'role', 'kelas_ids', 'aktif']);

  const kelas = ss.getSheetByName(APP.SHEETS.KELAS);
  if (kelas.getLastRow() < 2) {
    kelas.getRange(2, 1, 3, 3).setValues([
      ['ULA1', 'Kelas 1', true],
      ['ULA2', 'Kelas 2', true],
      ['ULA3', 'Kelas 3', true]
    ]);
  }

  if (users.getLastRow() < 2) {
    const salt = Utilities.getUuid().replace(/-/g, '');
    users.appendRow([
      APP.DEFAULT_ADMIN.username,
      hashPassword_(APP.DEFAULT_ADMIN.password, salt),
      salt,
      'Administrator',
      'admin',
      'ULA1,ULA2,ULA3',
      true
    ]);
  }

  [APP.SHEETS.KELAS, APP.SHEETS.SANTRI, APP.SHEETS.ABSENSI, APP.SHEETS.PENGGUNA]
    .forEach(name => {
      const sh = ss.getSheetByName(name);
      sh.setFrozenRows(1);
      sh.getRange(1, 1, 1, sh.getLastColumn()).setFontWeight('bold').setBackground('#e8eefc');
      sh.autoResizeColumns(1, sh.getLastColumn());
    });

  PropertiesService.getScriptProperties().setProperty('SPREADSHEET_ID', ss.getId());
  return 'Setup selesai. Login awal: admin / GantiSaya123! (segera ubah hash/password melalui fungsi adminChangePassword atau buat pengguna baru).';
}

function doGet(e) {
  const p = (e && e.parameter) || {};
  const callback = (p.callback || '').replace(/[^\w.$]/g, '');
  let result;
  try {
    const payload = p.payload ? JSON.parse(p.payload) : {};
    result = route_(payload);
  } catch (err) {
    result = { ok: false, error: err.message || String(err) };
  }
  const body = callback
    ? callback + '(' + JSON.stringify(result) + ');'
    : JSON.stringify(result);
  return ContentService.createTextOutput(body)
    .setMimeType(callback ? ContentService.MimeType.JAVASCRIPT : ContentService.MimeType.JSON);
}

function route_(p) {
  const action = String(p.action || '');
  if (action === 'login') return login_(p);
  if (action === 'health') return { ok: true, backend: BACKEND_VERSION, app: 'Absensi Santri Madin Ta’limut Taqwa', time: new Date().toISOString() };

  const user = authorize_(p.token);
  if (!user) return { ok: false, error: 'Sesi berakhir. Silakan login kembali.' };

  switch (action) {
    case 'me': return { ok: true, user: publicUser_(user), token: makeToken_(user) }; // perpanjang sesi (sliding)
    case 'classes': return { ok: true, classes: getClassesFor_(user) };
    case 'students': return students_(user, p);
    case 'attendance': return attendance_(user, p);
    case 'saveAttendance': return saveAttendance_(user, p);
    case 'report': return report_(user, p);
    case 'changePassword': return changePassword_(user, p);
    default: return { ok: false, error: 'Aksi tidak dikenal.' };
  }
}

function login_(p) {
  const username = String(p.username || '').trim().toLowerCase();
  const password = String(p.password || '');
  if (!username || !password) return { ok: false, error: 'Username dan password wajib diisi.' };

  const rows = readObjects_(APP.SHEETS.PENGGUNA);
  const found = rows.find(r => String(r.username).toLowerCase() === username && truthy_(r.aktif));
  if (!found || hashPassword_(password, String(found.salt)) !== String(found.password_hash)) {
    return { ok: false, error: 'Username atau password salah.' };
  }

  return { ok: true, token: makeToken_(found), user: publicUser_(found) };
}

// Token sesi bertanda tangan (HMAC), tidak disimpan di cache, sehingga bisa berlaku 30 hari.
// Token otomatis tidak berlaku jika akun dinonaktifkan atau password diganti.
function tokenSecret_() {
  const props = PropertiesService.getScriptProperties();
  let s = props.getProperty('TOKEN_SECRET');
  if (!s) {
    s = Utilities.getUuid() + Utilities.getUuid() + Utilities.getUuid();
    props.setProperty('TOKEN_SECRET', s);
  }
  return s;
}
function sign_(data) {
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(String(data), tokenSecret_()));
}
function makeToken_(row) {
  const exp = Math.floor(Date.now() / 1000) + APP.SESSION_SECONDS;
  const pwTag = sign_('pw|' + String(row.password_hash)).slice(0, 16);
  const data = [String(row.username).toLowerCase(), exp, pwTag].join('|');
  const body = Utilities.base64EncodeWebSafe(Utilities.newBlob(data).getBytes());
  return body + '.' + sign_(body);
}

function authorize_(token) {
  if (!token) return null;
  const parts = String(token).split('.');
  if (parts.length !== 2 || sign_(parts[0]) !== parts[1]) return null;
  let data;
  try {
    data = Utilities.newBlob(Utilities.base64DecodeWebSafe(parts[0])).getDataAsString();
  } catch (_) { return null; }
  const f = data.split('|');
  if (f.length !== 3 || !(Number(f[1]) > Date.now() / 1000)) return null;
  const found = readObjects_(APP.SHEETS.PENGGUNA)
    .find(r => String(r.username).toLowerCase() === f[0] && truthy_(r.aktif));
  if (!found) return null;
  if (sign_('pw|' + String(found.password_hash)).slice(0, 16) !== f[2]) return null;
  return {
    username: found.username,
    password_hash: found.password_hash,
    nama: found.nama,
    role: found.role,
    kelas_ids: String(found.kelas_ids || '')
  };
}

function students_(user, p) {
  const kelasId = String(p.kelas_id || '');
  if (!canAccessClass_(user, kelasId)) return { ok: false, error: 'Tidak memiliki akses ke kelas ini.' };
  const students = readObjects_(APP.SHEETS.SANTRI)
    .filter(r => truthy_(r.aktif) && String(r.kelas_id).trim() === kelasId)
    .map(r => ({
      santri_id: String(r.santri_id),
      nis: String(r.nis || ''),
      nama_santri: String(r.nama_santri || '').trim(),
      kelas_id: String(r.kelas_id).trim()
    }))
    .sort((a, b) => a.nama_santri.localeCompare(b.nama_santri, 'id'));
  return { ok: true, students: students };
}

function attendance_(user, p) {
  const kelasId = String(p.kelas_id || '');
  const tanggal = validDate_(p.tanggal);
  if (!canAccessClass_(user, kelasId)) return { ok: false, error: 'Tidak memiliki akses ke kelas ini.' };
  const records = readObjects_(APP.SHEETS.ABSENSI)
    .filter(r => dateCell_(r.tanggal) === tanggal && String(r.kelas_id).trim() === kelasId)
    .map(r => ({
      santri_id: String(r.santri_id),
      status: String(r.status),
      catatan: String(r.catatan || '')
    }));
  // Info diagnosa: berapa baris absensi kelas ini & contoh tanggal yang terbaca di sheet.
  const all = readObjects_(APP.SHEETS.ABSENSI).filter(r => String(r.kelas_id).trim() === kelasId);
  const contoh = [];
  all.slice(-3).forEach(r => contoh.push(dateCell_(r.tanggal)));
  return { ok: true, records: records, backend: BACKEND_VERSION, dbg: { baris_kelas: all.length, contoh_tanggal: contoh } };
}

function saveAttendance_(user, p) {
  const kelasId = String(p.kelas_id || '');
  const tanggal = validDate_(p.tanggal);
  if (!canAccessClass_(user, kelasId)) return { ok: false, error: 'Tidak memiliki akses ke kelas ini.' };
  if (!Array.isArray(p.records)) return { ok: false, error: 'Data absensi tidak valid.' };

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const sh = sheet_(APP.SHEETS.ABSENSI);
    const values = sh.getDataRange().getValues();
    const header = values[0].map(String);
    const ix = {};
    header.forEach((h, i) => ix[h] = i);
    // Simpan kolom tanggal sebagai teks biasa agar Sheets tidak mengubahnya menjadi Date.
    sh.getRange(2, ix.tanggal + 1, Math.max(sh.getMaxRows() - 1, 1), 1).setNumberFormat('@');
    const rowByKey = {};
    for (let i = 1; i < values.length; i++) {
      const row = values[i];
      if (dateCell_(row[ix.tanggal]) === tanggal && String(row[ix.kelas_id]).trim() === kelasId) {
        rowByKey[String(row[ix.santri_id])] = i + 1;
      }
    }

    const validIds = new Set(readObjects_(APP.SHEETS.SANTRI)
      .filter(r => truthy_(r.aktif) && String(r.kelas_id).trim() === kelasId)
      .map(r => String(r.santri_id)));

    let saved = 0;
    p.records.forEach(rec => {
      const id = String(rec.santri_id || '');
      const status = String(rec.status || '');
      if (!validIds.has(id) || !['H', 'S', 'I', 'A'].includes(status)) return;
      const row = [
        tanggal, id, kelasId, status,
        String(rec.catatan || '').slice(0, 250),
        new Date(), user.username
      ];
      const existing = rowByKey[id];
      if (existing) sh.getRange(existing, 1, 1, row.length).setValues([row]);
      else sh.appendRow(row);
      saved++;
    });
    return { ok: true, saved: saved, message: saved + ' data absensi berhasil disimpan.' };
  } finally {
    lock.releaseLock();
  }
}

function report_(user, p) {
  const kelasId = String(p.kelas_id || '');
  const month = String(p.bulan || '');
  if (!canAccessClass_(user, kelasId)) return { ok: false, error: 'Tidak memiliki akses ke kelas ini.' };
  if (!/^\d{4}-\d{2}$/.test(month)) return { ok: false, error: 'Bulan tidak valid.' };

  const students = readObjects_(APP.SHEETS.SANTRI)
    .filter(r => truthy_(r.aktif) && String(r.kelas_id) === kelasId);
  const records = readObjects_(APP.SHEETS.ABSENSI)
    .filter(r => String(r.kelas_id).trim() === kelasId && dateCell_(r.tanggal).slice(0, 7) === month);

  const summary = {};
  students.forEach(s => summary[String(s.santri_id)] = {
    santri_id: String(s.santri_id),
    nama_santri: String(s.nama_santri),
    H: 0, S: 0, I: 0, A: 0
  });
  records.forEach(r => {
    const item = summary[String(r.santri_id)];
    if (item && item[String(r.status)] !== undefined) item[String(r.status)]++;
  });
  return { ok: true, report: Object.values(summary).sort((a,b) => a.nama_santri.localeCompare(b.nama_santri, 'id')) };
}

function changePassword_(user, p) {
  const oldPassword = String(p.old_password || '');
  const newPassword = String(p.new_password || '');
  if (newPassword.length < 8) return { ok: false, error: 'Password baru minimal 8 karakter.' };
  const sh = sheet_(APP.SHEETS.PENGGUNA);
  const data = sh.getDataRange().getValues();
  const headers = data[0].map(String);
  const ix = {}; headers.forEach((h,i) => ix[h] = i);
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][ix.username]).toLowerCase() === String(user.username).toLowerCase()) {
      const salt = String(data[i][ix.salt]);
      if (hashPassword_(oldPassword, salt) !== String(data[i][ix.password_hash])) {
        return { ok: false, error: 'Password lama tidak sesuai.' };
      }
      const newSalt = Utilities.getUuid().replace(/-/g, '');
      const newHash = hashPassword_(newPassword, newSalt);
      sh.getRange(i + 1, ix.password_hash + 1).setValue(newHash);
      sh.getRange(i + 1, ix.salt + 1).setValue(newSalt);
      const newToken = makeToken_({ username: data[i][ix.username], password_hash: newHash });
      return { ok: true, message: 'Password berhasil diubah.', token: newToken };
    }
  }
  return { ok: false, error: 'Pengguna tidak ditemukan.' };
}

function getClassesFor_(user) {
  return readObjects_(APP.SHEETS.KELAS)
    .filter(r => truthy_(r.aktif) && canAccessClass_(user, String(r.kelas_id)))
    .map(r => ({ kelas_id: String(r.kelas_id), nama_kelas: String(r.nama_kelas) }));
}

function canAccessClass_(user, kelasId) {
  if (user.role === 'admin') return true;
  return String(user.kelas_ids || '').split(',').map(s => s.trim()).includes(kelasId);
}

function publicUser_(u) {
  return { username: String(u.username), nama: String(u.nama), role: String(u.role),
    kelas_ids: String(u.kelas_ids || '') };
}

function ensureSheet_(ss, name, headers) {
  let sh = ss.getSheetByName(name);
  if (!sh) sh = ss.insertSheet(name);
  if (sh.getLastRow() === 0) sh.appendRow(headers);
  return sh;
}
function sheet_(name) {
  const id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  if (!id) throw new Error('Jalankan setupAbsensi() terlebih dahulu.');
  const ss = SpreadsheetApp.openById(id);
  const sh = ss.getSheetByName(name);
  if (!sh) throw new Error('Sheet ' + name + ' tidak ditemukan.');
  return sh;
}
function readObjects_(name) {
  const values = sheet_(name).getDataRange().getValues();
  if (values.length < 2) return [];
  const headers = values[0].map(String);
  return values.slice(1).filter(row => row.some(v => v !== '')).map(row => {
    const obj = {};
    headers.forEach((h, i) => obj[h] = row[i]);
    return obj;
  });
}
function hashPassword_(password, salt) {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(salt) + '|' + String(password));
  return bytes.map(b => ('0' + ((b + 256) % 256).toString(16)).slice(-2)).join('');
}
function truthy_(v) {
  const s = String(v).trim().toLowerCase();
  return v === true || ['true', '1', 'ya', 'y', 'yes', 'aktif'].includes(s);
}
function validDate_(s) {
  const value = String(s || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error('Tanggal harus berformat YYYY-MM-DD.');
  const d = new Date(value + 'T00:00:00');
  if (isNaN(d.getTime()) || Utilities.formatDate(d, Session.getScriptTimeZone(), 'yyyy-MM-dd') !== value) {
    // Date parsing can be timezone-sensitive; strict calendar validation follows.
    const parts = value.split('-').map(Number);
    const check = new Date(Date.UTC(parts[0], parts[1]-1, parts[2]));
    if (check.getUTCFullYear() !== parts[0] || check.getUTCMonth() !== parts[1]-1 || check.getUTCDate() !== parts[2]) throw new Error('Tanggal tidak valid.');
  }
  return value;
}
// Sel tanggal yang dibaca dari Sheets bisa berupa objek Date (Sheets otomatis mengubah
// teks "2026-12-18" menjadi tanggal). Date itu berada di zona waktu SPREADSHEET, bukan zona
// waktu script, jadi harus diformat dengan zona waktu spreadsheet agar tanggalnya tidak bergeser
// satu hari (penyebab absensi tersimpan tapi tidak ditemukan saat dibuka lagi).
let SS_TZ_CACHE_ = null;
function spreadsheetTz_() {
  if (!SS_TZ_CACHE_) {
    try {
      const id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
      SS_TZ_CACHE_ = SpreadsheetApp.openById(id).getSpreadsheetTimeZone() || Session.getScriptTimeZone();
    } catch (_) { SS_TZ_CACHE_ = Session.getScriptTimeZone(); }
  }
  return SS_TZ_CACHE_;
}
function dateCell_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, spreadsheetTz_(), 'yyyy-MM-dd');
  // Sel berformat teks yang berisi tanggal lama bisa terbaca sebagai nomor seri Sheets.
  if (typeof v === 'number' && v > 20000 && v < 80000) {
    return Utilities.formatDate(new Date(Math.round((v - 25569) * 86400000)), 'UTC', 'yyyy-MM-dd');
  }
  const str = String(v).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) return str.slice(0, 10);
  if (/^\d{5}$/.test(str)) return dateCell_(Number(str));
  const d = new Date(str);
  return isNaN(d.getTime()) ? str : Utilities.formatDate(d, spreadsheetTz_(), 'yyyy-MM-dd');
}

/**
 * ADMIN: jalankan fungsi ini untuk membuat akun guru dari editor Apps Script.
 * Ubah nilai parameter sesuai kebutuhan, lalu Run.
 * kelasIds contoh: "ULA1" atau "ULA2,ULA3".
 */
function buatAkunGuru(username, password, nama, kelasIds) {
  if (!username || !password || String(password).length < 8) throw new Error('Username wajib dan password minimal 8 karakter.');
  const sh = sheet_(APP.SHEETS.PENGGUNA);
  const rows = readObjects_(APP.SHEETS.PENGGUNA);
  if (rows.some(r => String(r.username).toLowerCase() === String(username).toLowerCase())) throw new Error('Username sudah digunakan.');
  const salt = Utilities.getUuid().replace(/-/g, '');
  sh.appendRow([String(username).trim(), hashPassword_(password, salt), salt,
    String(nama || username), 'guru', String(kelasIds || ''), true]);
  return 'Akun guru berhasil dibuat.';
}

/** ADMIN: nonaktifkan akun dengan mengubah kolom aktif di sheet PENGGUNA. */
