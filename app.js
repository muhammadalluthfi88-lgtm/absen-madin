// Versi aplikasi (naikkan setiap update; samakan dengan version.json dan sw.js).
const APP_VERSION = "1.2.0";
const APP_VERSION_DATE = "19 Des 2026";
// Versi Code.gs yang diharapkan aplikasi ini. Jika backend di Apps Script lebih lama, muncul peringatan.
const EXPECTED_BACKEND = "1.2.0";

// Ganti dengan URL Web App Google Apps Script yang berakhiran /exec.
const API_URL = "https://script.google.com/macros/s/AKfycbwDlzT7qSrlfi27m18e445D1G-fslbOBZc79xfJvOieb_qPwnoUIE2zcB_XD2beazw/exec";

// Token login disimpan di perangkat (berlaku 60 hari & diperpanjang otomatis tiap dibuka, diatur di Code.gs).
const store = {
  get() { try { return localStorage.getItem("absensi_token"); } catch (_) { return ""; } },
  set(v) { try { localStorage.setItem("absensi_token", v); } catch (_) {} },
  clear() { try { localStorage.removeItem("absensi_token"); sessionStorage.removeItem("absensi_token"); } catch (_) {} }
};
try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (_) {}
const state = { token: store.get() || "", user: null, classes: [], selected: new Set(), students: [], records: {}, date: localDate(), saved: false };
const CLASS_ICONS = ["📘","📗","📙","📕","📒"];
const CHUNK_SIZE = 25;
const $ = id => document.getElementById(id);
const statuses = ["H", "S", "I", "A"];

function localDate() {
  const d = new Date();
  return [d.getFullYear(), String(d.getMonth()+1).padStart(2,"0"), String(d.getDate()).padStart(2,"0")].join("-");
}
function localMonth() { return state.date.slice(0,7); }
function longDate(d) { return new Intl.DateTimeFormat("id-ID",{weekday:"long",day:"numeric",month:"long",year:"numeric"}).format(new Date(d+"T00:00:00")); }
function shortDate(d) { return new Intl.DateTimeFormat("id-ID",{weekday:"short",day:"numeric",month:"short",year:"numeric"}).format(new Date(d+"T00:00:00")); }
function selectedClasses() { return state.classes.filter(c => state.selected.has(c.kelas_id)); }
function classById(id) { return state.classes.find(c => c.kelas_id === id); }
function classIcon(id) { const i = state.classes.findIndex(c => c.kelas_id === id); return CLASS_ICONS[(i < 0 ? 0 : i) % CLASS_ICONS.length]; }
function escapeHtml(v) { return String(v ?? "").replace(/[&<>"']/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c])); }
function showLoading(on) { $("loading").classList.toggle("hidden", !on); }
function message(text, error=false) { $("appMessage").textContent = text; $("appMessage").classList.toggle("error", error); }
function api(payload) {
  return new Promise((resolve, reject) => {
    if (!API_URL || API_URL.includes("PASTE_URL")) return reject(new Error("URL Apps Script belum dipasang di app.js."));
    const callback = "absensiCb_" + Date.now() + "_" + Math.floor(Math.random()*100000);
    const script = document.createElement("script");
    const timer = setTimeout(() => finish(new Error("Koneksi timeout. Periksa sinyal/URL deployment Apps Script, lalu coba lagi.")), 45000);
    function finish(err, data) {
      clearTimeout(timer); delete window[callback]; script.remove();
      err ? reject(err) : resolve(data);
    }
    window[callback] = data => finish(null, data);
    const encoded = encodeURIComponent(JSON.stringify(payload));
    script.src = API_URL + "?callback=" + callback + "&payload=" + encoded;
    script.onerror = () => finish(new Error("Tidak dapat menghubungi server. Periksa URL deployment."));
    document.body.appendChild(script);
  });
}
async function call(payload) {
  const result = await api({...payload, token: state.token});
  if (!result.ok) {
    if ((result.error || "").toLowerCase().includes("sesi")) logout(true);
    throw new Error(result.error || "Terjadi kesalahan.");
  }
  return result;
}

$("loginForm").addEventListener("submit", async e => {
  e.preventDefault(); $("loginError").textContent = ""; showLoading(true);
  try {
    const result = await api({action:"login", username:$("username").value.trim(), password:$("password").value});
    if (!result.ok) throw new Error(result.error || "Login gagal.");
    state.token = result.token; state.user = result.user; store.set(state.token);
    await initializeApp();
  } catch(err) { $("loginError").textContent = err.message; }
  finally { showLoading(false); }
});
$("logoutBtn").addEventListener("click", () => logout(true));
function logout(clear=true) {
  if (clear) store.clear();
  state.token = ""; state.user = null;
  $("mainView").classList.add("hidden"); $("loginView").classList.remove("hidden"); $("logoutBtn").classList.add("hidden");
}
async function initializeApp() {
  const me = await call({action:"me"});
  state.user = me.user;
  if (me.token) { state.token = me.token; store.set(me.token); } // perpanjang sesi
  checkBackendVersion(); // tidak menunggu; hanya menampilkan peringatan bila backend belum diperbarui
  const cls = await call({action:"classes"});
  state.classes = cls.classes;
  if (!state.classes.length) throw new Error("Belum ada kelas yang ditugaskan untuk akun ini.");
  $("loginView").classList.add("hidden"); $("mainView").classList.remove("hidden"); $("logoutBtn").classList.remove("hidden");
  $("greeting").textContent = "Assalamu'alaikum, " + state.user.nama;
  $("userMeta").textContent = state.user.role === "admin" ? "Administrator • Semua kelas" : "Guru • " + state.classes.map(c=>c.nama_kelas).join(", ");
  const isAdmin = state.user.role === "admin";
  $("holidayPanel").classList.toggle("hidden", !isAdmin);
  if (isAdmin) { $("holYear").value = state.date.slice(0,4); loadHolidays().catch(err => setHolMsg(err.message, true)); }
  state.selected = new Set(); // default kosong: guru memilih kelas sendiri
  renderClassPicker();
  $("dateSelect").value = state.date; $("monthSelect").value = localMonth();
  $("todayLabel").textContent = shortDate(state.date);
  await loadClassDay();
}
async function checkBackendVersion() {
  const box = $("backendWarn");
  try {
    const h = await api({action:"health"});
    const v = h && h.backend;
    if (v === EXPECTED_BACKEND) { box.classList.add("hidden"); return; }
    box.textContent = "⚠ Backend (Apps Script) masih versi " + (v || "lama") + ", aplikasi butuh " + EXPECTED_BACKEND +
      ". Absensi bisa gagal tersimpan/terbaca. Tempel Code.gs terbaru ke Apps Script, lalu Deploy > Manage deployments > Edit > Version: New version > Deploy.";
    box.classList.remove("hidden");
  } catch (_) {}
}
function renderClassPicker() {
  $("classPicker").innerHTML = state.classes.map(c => {
    const on = state.selected.has(c.kelas_id);
    return `<label class="class-chip ${on ? "on" : ""}"><input type="checkbox" value="${escapeHtml(c.kelas_id)}" ${on ? "checked" : ""}>${classIcon(c.kelas_id)} ${escapeHtml(c.nama_kelas)}</label>`;
  }).join("");
  $("classPicker").querySelectorAll("input").forEach(cb => cb.addEventListener("change", async () => {
    cb.checked ? state.selected.add(cb.value) : state.selected.delete(cb.value);
    renderClassPicker();
    await loadClassDay();
  }));
}
$("dateSelect").addEventListener("change", async e => { state.date=e.target.value || localDate(); $("monthSelect").value=localMonth(); await loadClassDay(); });
$("studentSearch").addEventListener("input", renderStudents);
$("allPresentBtn").addEventListener("click", () => {
  state.students.forEach(s => state.records[s.santri_id] = {status:"H", catatan: state.records[s.santri_id]?.catatan || ""});
  markDirty(); renderStudents(); updateStats();
});
$("saveBtn").addEventListener("click", saveAttendance);
$("shareBtn").addEventListener("click", shareWhatsApp);
$("loadReportBtn").addEventListener("click", loadReport);
function markDirty() { state.saved = false; $("shareBtn").classList.add("hidden"); }

let loadSeq = 0;
async function loadClassDay() {
  const seq = ++loadSeq;
  message(""); markDirty();
  const classes = selectedClasses();
  if (!classes.length) {
    state.students = []; state.records = {};
    renderStudents(); updateStats();
    $("totalStudents").textContent = "0 santri"; $("saveHint").textContent = "Centang minimal satu kelas.";
    return;
  }
  showLoading(true);
  try {
    const results = await Promise.all(classes.map(c => Promise.all([
      call({action:"students", kelas_id:c.kelas_id}),
      call({action:"attendance", kelas_id:c.kelas_id, tanggal:state.date})
    ])));
    if (seq !== loadSeq) return; // ada pemuatan yang lebih baru (kelas/tanggal berubah), abaikan hasil ini
    state.students = []; state.records = {};
    let existing = 0;
    results.forEach(([st, att], i) => {
      st.students.forEach(s => { state.students.push({...s, kelas_id: classes[i].kelas_id}); state.records[s.santri_id] = {status:"A", catatan:""}; });
      att.records.forEach(r => { if (state.records[r.santri_id]) { state.records[r.santri_id] = {status:r.status, catatan:r.catatan||""}; existing++; } });
    });
    renderStudents(); updateStats();
    $("todayLabel").textContent = shortDate(state.date);
    $("totalStudents").textContent = state.students.length + " santri • " + classes.length + " kelas";
    $("saveHint").textContent = state.students.length ? "Centang santri yang hadir. Yang tidak dicentang otomatis Alpa." : "Belum ada data santri di kelas terpilih.";
    if (existing) { state.saved = true; $("shareBtn").classList.remove("hidden"); }
    else {
      const d = results.map(([, att]) => att.dbg).filter(Boolean);
      const rows = d.reduce((n, x) => n + x.baris_kelas, 0);
      if (rows) message("Belum ada absensi tersimpan untuk " + state.date + ". Tanggal yang ada di sheet: " + [...new Set(d.flatMap(x => x.contoh_tanggal))].join(", ") + " • backend " + (results[0][1].backend || "lama"));
    }
  } catch(err) { if (seq === loadSeq) message(err.message, true); }
  finally { if (seq === loadSeq) showLoading(false); }
}
function renderStudents() {
  const q = $("studentSearch").value.toLowerCase().trim();
  const classes = selectedClasses();
  if (!classes.length) { $("studentList").innerHTML = '<div class="empty">Centang minimal satu kelas untuk memuat santri.</div>'; return; }
  if (!state.students.length) { $("studentList").innerHTML = '<div class="empty">Belum ada data santri. Tambahkan melalui Spreadsheet.</div>'; return; }
  let html = "";
  classes.forEach(c => {
    const all = state.students.filter(s => s.kelas_id === c.kelas_id);
    const list = all.filter(s => s.nama_santri.toLowerCase().includes(q) || s.nis.toLowerCase().includes(q));
    if (!list.length) return;
    html += `<div class="class-head"><span>${classIcon(c.kelas_id)} ${escapeHtml(c.nama_kelas)}</span><small>${all.length} santri</small></div>`;
    html += list.map((s, index) => {
      const current = state.records[s.santri_id]?.status || "A";
      const hadir = current === "H";
      const alt = hadir ? "" : `<div class="status-group" aria-label="Alasan tidak hadir ${escapeHtml(s.nama_santri)}">${["S","I","A"].map(st=>`<button type="button" class="status-btn ${current===st?"selected":""}" data-id="${escapeHtml(s.santri_id)}" data-status="${st}" title="${statusName(st)}">${st}</button>`).join("")}</div>`;
      return `<div class="student-row ${hadir ? "is-hadir" : ""}"><label class="check-row"><input type="checkbox" class="hadir-check" data-id="${escapeHtml(s.santri_id)}" ${hadir ? "checked" : ""}><span><span class="student-name">${index+1}. ${escapeHtml(s.nama_santri)}</span><small class="student-nis"><span class="class-badge">${escapeHtml(c.nama_kelas)}</span>${s.nis ? "NIS: "+escapeHtml(s.nis) : ""}${hadir ? "" : " • "+statusName(current)}</small></span></label>${alt}</div>`;
    }).join("");
  });
  $("studentList").innerHTML = html || '<div class="empty">Santri tidak ditemukan.</div>';
  $("studentList").querySelectorAll(".hadir-check").forEach(cb => cb.addEventListener("change", () => {
    state.records[cb.dataset.id] = {...(state.records[cb.dataset.id]||{}), status: cb.checked ? "H" : "A"};
    markDirty(); renderStudents(); updateStats();
  }));
  $("studentList").querySelectorAll(".status-btn").forEach(btn => btn.addEventListener("click", () => {
    state.records[btn.dataset.id] = {...(state.records[btn.dataset.id]||{}), status: btn.dataset.status};
    markDirty(); renderStudents(); updateStats();
  }));
}
function statusName(s) { return ({H:"Hadir",S:"Sakit",I:"Izin",A:"Alpa"})[s] || ""; }
function updateStats() {
  const counts={H:0,S:0,I:0,A:0};
  Object.values(state.records).forEach(r=>{if(counts[r.status]!==undefined)counts[r.status]++;});
  $("countH").textContent=counts.H; $("countS").textContent=counts.S; $("countI").textContent=counts.I; $("countA").textContent=counts.A;
}
async function saveAttendance() {
  if (!state.students.length) { message("Pilih kelas yang memiliki santri terlebih dahulu.", true); return; }
  const filled = state.students;
  const notPresent = filled.filter(s => state.records[s.santri_id]?.status !== "H").length;
  if (!confirm(`${filled.length - notPresent} santri hadir. ${notPresent} santri tidak dicentang dan dicatat tidak hadir (Alpa/Sakit/Izin). Simpan?`)) return;
  showLoading(true); $("saveBtn").disabled=true; message("");
  let total = 0, current = "";
  const classes = selectedClasses();
  const date = state.date;
  const expected = {}; filled.forEach(s => expected[s.santri_id] = state.records[s.santri_id].status);
  try {
    for (const c of classes) {
      current = c.nama_kelas;
      const records = filled.filter(s => s.kelas_id === c.kelas_id).map(s => ({
        santri_id:s.santri_id, status:state.records[s.santri_id].status, catatan:state.records[s.santri_id].catatan||""
      }));
      for (let i = 0; i < records.length; i += CHUNK_SIZE) {
        const r = await call({action:"saveAttendance", kelas_id:c.kelas_id, tanggal:date, records:records.slice(i, i+CHUNK_SIZE)});
        total += r.saved || 0;
      }
    }
    // Verifikasi: baca ulang dari server, pastikan yang tersimpan sama dengan yang di layar.
    current = "";
    const check = await Promise.all(classes.map(c => call({action:"attendance", kelas_id:c.kelas_id, tanggal:date})));
    let match = 0;
    check.forEach(res => res.records.forEach(r => { if (expected[r.santri_id] === r.status) match++; }));
    const want = Object.keys(expected).length;
    if (match < want) {
      state.saved = false; $("shareBtn").classList.add("hidden");
      message(`Peringatan: hanya ${match} dari ${want} data terbaca kembali dari server setelah disimpan. Jangan tutup dulu, tekan Simpan lagi. Jika terulang, periksa versi backend (lihat peringatan kuning di atas) dan tanggal di sheet ABSENSI.`, true);
    } else {
      state.saved = true;
      $("shareBtn").classList.remove("hidden");
      message(`${total} data absensi dari ${classes.length} kelas berhasil disimpan dan terverifikasi (${match}/${want} terbaca ulang). Silakan bagikan rekap ke WhatsApp.`);
    }
  } catch(err) {
    state.saved = false; $("shareBtn").classList.add("hidden");
    message((current ? `Gagal menyimpan ${current}: ` : "Gagal memverifikasi: ") + err.message + " — data BELUM pasti tersimpan, tekan Simpan lagi.", true);
  }
  finally { showLoading(false); $("saveBtn").disabled=false; }
}

function buildWhatsAppText() {
  const names = (kelasId, status) => {
    const list = state.students.filter(s => s.kelas_id === kelasId && state.records[s.santri_id]?.status === status).map(s => s.nama_santri);
    return list.length ? list.join(", ") : "-";
  };
  const blocks = selectedClasses().map(c => {
    const lines = [
      `*${classIcon(c.kelas_id)} ${c.nama_kelas.toUpperCase()}*`,
      `✅ Hadir: ${names(c.kelas_id,"H")}`,
      `🤒 Sakit: ${names(c.kelas_id,"S")}`,
      `📝 Izin: ${names(c.kelas_id,"I")}`,
      `❌ Alpa: ${names(c.kelas_id,"A")}`
    ];
    return lines.join("\n");
  });
  return [
    "*REKAP ABSENSI MADIN TA'LIMUT TAQWA*",
    "📅 " + longDate(state.date),
    "",
    blocks.join("\n\n")
  ].join("\n");
}
function shareWhatsApp() {
  if (!state.saved) { message("Simpan absensi terlebih dahulu sebelum membagikan rekap.", true); return; }
  window.open("https://wa.me/?text=" + encodeURIComponent(buildWhatsAppText()), "_blank", "noopener");
}

function reportMsg(text, error=false) { $("reportMsg").textContent = text; $("reportMsg").classList.toggle("error", error); }
async function fetchReports() {
  const bulan = $("monthSelect").value;
  const classes = selectedClasses();
  if (!bulan) throw new Error("Pilih bulan terlebih dahulu.");
  if (!classes.length) throw new Error("Centang minimal satu kelas di bagian Absensi Harian.");
  const results = await Promise.all(classes.map(c => call({action:"report", kelas_id:c.kelas_id, bulan})));
  return classes.map((c, i) => ({ kelas: c, res: results[i] }));
}
// Tabel rekap per hari. Kolom Minggu dan hari libur berwarna merah.
function renderMatrix(c, res) {
  const title = `<p class="report-class">${classIcon(c.kelas_id)} ${escapeHtml(c.nama_kelas)} <small>• Hari efektif: ${res.efektif}</small></p>`;
  if (!res.report.length) return title + '<p class="muted">Belum ada data santri.</p>';
  const cls = x => "day" + (x.libur ? " hol" : "");
  const head = res.dates.map(x => `<th class="${cls(x)}" title="${escapeHtml(x.ket)}">${x.d}</th>`).join("");
  const rows = res.report.map((r, i) =>
    `<tr><td class="no">${i+1}</td><td class="nm">${escapeHtml(r.nama_santri)}</td>` +
    res.dates.map(x => `<td class="${cls(x)}">${r.days && r.days[x.d] ? r.days[x.d] : ""}</td>`).join("") +
    `<td class="tot">${r.H}</td><td class="tot">${r.S}</td><td class="tot">${r.I}</td><td class="tot">${r.A}</td></tr>`).join("");
  const libur = res.dates.filter(x => x.libur && !x.minggu).map(x => `${x.d} (${escapeHtml(x.ket)})`).join(", ");
  return title +
    `<div class="matrix-wrap"><table class="report-matrix"><thead><tr><th class="no">No</th><th class="nm">Nama</th>${head}<th class="tot">H</th><th class="tot">S</th><th class="tot">I</th><th class="tot">A</th></tr></thead><tbody>${rows}</tbody></table></div>` +
    `<p class="matrix-note">H Hadir • S Sakit • I Izin • A Alpa. Kolom merah = Minggu/libur (tidak dihitung di total).${libur ? "<br>Libur selain Minggu: " + libur : ""}</p>`;
}
async function loadReport() {
  reportMsg("");
  if (!$("monthSelect").value) return;
  showLoading(true);
  try {
    const items = await fetchReports();
    $("reportArea").innerHTML = items.map(x => renderMatrix(x.kelas, x.res)).join("");
  } catch(err) { reportMsg(err.message, true); }
  finally { showLoading(false); }
}

// ---- PDF rekap (jsPDF dimuat dari folder vendor/ hanya saat tombol ditekan) ----
function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = src; s.onload = resolve;
    s.onerror = () => reject(new Error("Gagal memuat " + src + ". Pastikan folder vendor/ ikut ter-upload ke GitHub."));
    document.head.appendChild(s);
  });
}
async function ensurePdfLibs() {
  if (!(window.jspdf && window.jspdf.jsPDF)) await loadScript("./vendor/jspdf.umd.min.js");
  if (!window.jspdf.jsPDF.API.autoTable) await loadScript("./vendor/jspdf.plugin.autotable.min.js");
  if (typeof window.buildRekapPdf !== "function") throw new Error("File pdf-rekap.js belum ter-upload ke GitHub.");
}
async function downloadPdf() {
  reportMsg("");
  showLoading(true);
  try {
    const items = await fetchReports();
    $("reportArea").innerHTML = items.map(x => renderMatrix(x.kelas, x.res)).join("");
    await ensurePdfLibs();
    const bulan = $("monthSelect").value;
    const doc = window.buildRekapPdf(window.jspdf.jsPDF,
      items.map(x => ({ kelas: x.kelas.nama_kelas, res: x.res })),
      { bulan, pencetak: state.user.nama, dicetak: shortDate(localDate()) });
    const slug = items.map(x => x.kelas.nama_kelas).join("-").replace(/[^\w]+/g, "-");
    doc.save("Rekap-Kehadiran-" + slug + "-" + bulan + ".pdf");
    reportMsg("PDF rekap " + items.length + " kelas dibuat. Cek folder Unduhan/Downloads.");
  } catch(err) { reportMsg(err.message, true); }
  finally { showLoading(false); }
}
$("pdfBtn").addEventListener("click", downloadPdf);

// ---- Hari libur (khusus admin) ----
function setHolMsg(text, error=false) { $("holMsg").textContent = text; $("holMsg").classList.toggle("error", error); }
async function loadHolidays() {
  const y = $("holYear").value || state.date.slice(0,4);
  const r = await call({action:"holidays", prefix:y});
  $("holidayList").innerHTML = r.holidays.length
    ? r.holidays.map(h => `<div class="holiday-item"><div><b>${escapeHtml(shortDate(h.tanggal))}</b><small>${escapeHtml(h.keterangan)}</small></div><button type="button" class="soft-button danger" data-date="${escapeHtml(h.tanggal)}">Hapus</button></div>`).join("")
    : '<p class="muted">Belum ada hari libur tambahan untuk tahun ini. Hari Minggu otomatis libur.</p>';
  $("holidayList").querySelectorAll("button[data-date]").forEach(btn => btn.addEventListener("click", async () => {
    const d = btn.dataset.date;
    if (!confirm("Hapus hari libur " + shortDate(d) + "?")) return;
    showLoading(true);
    try { const res = await call({action:"deleteHoliday", tanggal:d}); setHolMsg(res.message); await loadHolidays(); }
    catch(err) { setHolMsg(err.message, true); }
    finally { showLoading(false); }
  }));
}
$("holYear").addEventListener("change", () => loadHolidays().catch(err => setHolMsg(err.message, true)));
$("holidayForm").addEventListener("submit", async e => {
  e.preventDefault(); setHolMsg(""); showLoading(true);
  try {
    const dari = $("holFrom").value;
    const r = await call({action:"addHoliday", dari, sampai:$("holTo").value, keterangan:$("holNote").value});
    $("holYear").value = dari.slice(0,4); // tampilkan tahun dari tanggal yang baru ditambah
    $("holidayForm").reset();
    setHolMsg(r.message);
    await loadHolidays();
  } catch(err) { setHolMsg(err.message, true); }
  finally { showLoading(false); }
});
$("passwordForm").addEventListener("submit", async e=>{
  e.preventDefault(); showLoading(true);
  try {
    const result=await call({action:"changePassword",old_password:$("oldPassword").value,new_password:$("newPassword").value});
    if (result.token) { state.token = result.token; store.set(result.token); }
    alert(result.message); $("passwordForm").reset();
  } catch(err) { alert(err.message); }
  finally { showLoading(false); }
});

if ("serviceWorker" in navigator) {
  let reloaded = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => { if (reloaded) return; reloaded = true; location.reload(); });
  window.addEventListener("load",()=>navigator.serviceWorker.register("./sw.js").then(r => r.update()).catch(()=>{}));
}
if (state.token) {
  showLoading(true);
  initializeApp().catch(err=>{logout(false); $("loginError").textContent=err.message;}).finally(()=>showLoading(false));
}

// ---- Info versi ----
(function () {
  const el = document.getElementById("appVersion");
  if (!el) return;
  el.textContent = "Versi " + APP_VERSION + " • " + APP_VERSION_DATE;
  fetch("./version.json?t=" + Date.now(), { cache: "no-store" })
    .then(r => r.json())
    .then(v => {
      if (v.version === APP_VERSION) el.textContent += " ✓ terbaru";
      else {
        el.textContent += " • ada versi baru " + v.version + " (memuat ulang...)";
        if ("serviceWorker" in navigator) navigator.serviceWorker.getRegistrations().then(rs => rs.forEach(r => r.update()));
      }
    })
    .catch(() => {});
})();
