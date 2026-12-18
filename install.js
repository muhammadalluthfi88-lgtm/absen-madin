// Popup ajakan memasang aplikasi (PWA) saat aplikasi dibuka di browser.
(function () {
  const $ = id => document.getElementById(id);
  const modal = $("installModal");
  if (!modal) return;

  const ua = navigator.userAgent || "";
  const isIOS = /iphone|ipad|ipod/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const isAndroid = /android/i.test(ua);
  const isIOSChrome = isIOS && /crios|fxios|edgios/i.test(ua);
  let deferredPrompt = null;
  // true = terpasang, false = belum terpasang, null = browser tidak bisa mengecek
  let installedState = null;

  async function detectInstalled() {
    try {
      if (!navigator.getInstalledRelatedApps) return null;
      const apps = await navigator.getInstalledRelatedApps();
      return apps.some(a => a.platform === "webapp");
    } catch (_) { return null; }
  }

  function isStandalone() {
    return window.matchMedia("(display-mode: standalone)").matches ||
           window.matchMedia("(display-mode: minimal-ui)").matches ||
           window.navigator.standalone === true;
  }
  const snoozed = () => sessionStorage.getItem("install_snooze") === "1";
  const markInstalled = () => { try { localStorage.setItem("pwa_installed", "1"); } catch (_) {} };
  const wasInstalled = () => { try { return localStorage.getItem("pwa_installed") === "1"; } catch (_) { return false; } };

  // Sudah dibuka sebagai aplikasi terpasang -> tidak perlu popup.
  if (isStandalone()) { markInstalled(); return; }

  function show(mode) {
    if (isStandalone() || snoozed() || installedState === true) return;
    let steps = "";
    if (mode === "native") {
      steps = '<li>Tekan tombol <b>Pasang Sekarang</b> di bawah.</li><li>Pilih <b>Pasang</b> / <b>Install</b> pada jendela yang muncul.</li><li>Buka aplikasi dari ikon di layar utama HP.</li>';
    } else if (mode === "ios") {
      steps = '<li>Ketuk tombol <b>Bagikan</b> (ikon kotak dengan panah ke atas) di bagian bawah atau atas layar.</li><li>Gulir lalu pilih <b>Tambah ke Layar Utama</b>.</li><li>Ketuk <b>Tambah</b>, lalu buka aplikasi dari ikon di layar utama.</li>' +
        (isIOSChrome ? '<li class="note">Jika menu tidak ditemukan, buka alamat ini di <b>Safari</b>.</li>' : "");
    } else {
      steps = '<li>Ketuk menu <b>⋮</b> (titik tiga) di pojok kanan atas browser.</li><li>Pilih <b>Pasang aplikasi</b> atau <b>Tambahkan ke layar utama</b>.</li><li>Ketuk <b>Pasang</b>, lalu buka aplikasi dari ikon di layar utama.</li>';
    }
    $("installSteps").innerHTML = steps;
    $("installNow").classList.toggle("hidden", mode !== "native");
    $("installLater").textContent = mode === "native" ? "Nanti saja" : "Mengerti";
    modal.classList.remove("hidden");
  }
  function hide(snooze) {
    modal.classList.add("hidden");
    if (snooze) sessionStorage.setItem("install_snooze", "1");
  }

  // Chrome/Edge/Android: event ini hanya muncul jika aplikasi BELUM terpasang.
  window.addEventListener("beforeinstallprompt", e => {
    e.preventDefault();
    deferredPrompt = e;
    try { localStorage.removeItem("pwa_installed"); } catch (_) {}
    show("native");
  });
  window.addEventListener("appinstalled", () => { deferredPrompt = null; markInstalled(); hide(false); });

  $("installNow").addEventListener("click", async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice.catch(() => ({}));
    deferredPrompt = null;
    if (choice.outcome === "accepted") markInstalled();
    hide(choice.outcome !== "accepted");
  });
  $("installLater").addEventListener("click", () => hide(true));
  modal.addEventListener("click", e => { if (e.target === modal) hide(true); });
  document.addEventListener("keydown", e => { if (e.key === "Escape") hide(true); });

  // Cek langsung ke browser (Chrome Android 84+, Chrome/Edge desktop 140+).
  // iPhone dan Firefox tidak mendukung, jadi tetap memakai petunjuk manual.
  detectInstalled().then(state => {
    installedState = state;
    if (state === true) { markInstalled(); hide(false); }
    else if (state === false) { try { localStorage.removeItem("pwa_installed"); } catch (_) {} }
    // Beri waktu sejenak agar event beforeinstallprompt sempat muncul.
    setTimeout(() => {
      if (deferredPrompt || isStandalone() || snoozed() || installedState === true) return;
      if (isIOS) show("ios");
      else if (isAndroid && (installedState === false || !wasInstalled())) show("manual");
    }, 2500);
  });
})();
