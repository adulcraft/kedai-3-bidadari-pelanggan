(function () {
  "use strict";

  const TENANT_KEY = "k3b_tenant_license_v1";
  const ANON_AUTH_KEY = "k3b_anon_auth_v1";
  const PROVIDER_WA = "6281298352951";
  const PROVIDER_LABEL = "081298352951";
  const PROVIDER_HANDLE = "@doelcraft";

  const cfg = window.K3B_FIREBASE_CONFIG || {};
  const RTDB_URL = String(cfg.databaseURL || "").replace(/\/+$/, "");
  const API_KEY = String(cfg.apiKey || "").trim();

  function todayLocal() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function normalizeKode(k) {
    return String(k || "").trim().toUpperCase().replace(/\s+/g, "");
  }

  function getSavedTenant() {
    try {
      const raw = localStorage.getItem(TENANT_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function saveTenant(data) {
    try {
      localStorage.setItem(TENANT_KEY, JSON.stringify(data));
      window.K3B_ACTIVE_TENANT = data;
    } catch {}
  }

  function clearTenant() {
    try {
      localStorage.removeItem(TENANT_KEY);
      window.K3B_ACTIVE_TENANT = null;
    } catch {}
  }

  function getCachedToken() {
    try {
      const raw = localStorage.getItem(ANON_AUTH_KEY);
      if (!raw) return null;
      const obj = JSON.parse(raw);
      if (obj && obj.idToken && obj.expiresAt && Date.now() < obj.expiresAt - 60000) {
        return obj.idToken;
      }
      return null;
    } catch {
      return null;
    }
  }

  async function ensureAnonToken(forceRefresh) {
    if (!API_KEY) {
      throw new Error("apiKey Firebase belum diisi di firebase-config.js.");
    }
    if (!forceRefresh) {
      const cached = getCachedToken();
      if (cached) return cached;
    }
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${encodeURIComponent(API_KEY)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ returnSecureToken: true })
      }
    );
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.idToken) {
      const msg = (data.error && data.error.message) || "";
      if (msg.includes("ADMIN_ONLY_OPERATION") || msg.includes("OPERATION_NOT_ALLOWED")) {
        throw new Error(
          "Login Anonymous belum aktif di Firebase Console. Buka Authentication → Sign-in method → aktifkan Anonymous."
        );
      }
      throw new Error(msg || "Gagal menghubungkan otentikasi Firebase.");
    }
    const expiresInMs = (parseInt(data.expiresIn, 10) || 3600) * 1000;
    try {
      localStorage.setItem(
        ANON_AUTH_KEY,
        JSON.stringify({ idToken: data.idToken, expiresAt: Date.now() + expiresInMs })
      );
    } catch {}
    return data.idToken;
  }

  async function rtdbAuthGet(path, token) {
    const url = `${RTDB_URL}/${path}.json?auth=${encodeURIComponent(token)}`;
    const res = await fetch(url);
    if (res.status === 401) {
      const err = new Error("UNAUTHORIZED");
      err.code = 401;
      throw err;
    }
    if (!res.ok) {
      throw new Error(`Gagal membaca server (${res.status}).`);
    }
    return res.json();
  }

  async function validateKodeOnServer(rawKode) {
    const kode = normalizeKode(rawKode);
    if (!kode) {
      return { ok: false, reason: "empty", message: "Masukkan Kode Kedai terlebih dahulu." };
    }
    if (!RTDB_URL) {
      return { ok: false, reason: "config", message: "databaseURL Firebase belum diatur." };
    }

    let token = await ensureAnonToken(false);
    let kedaiId;
    try {
      kedaiId = await rtdbAuthGet(`kode_kedai_map/${encodeURIComponent(kode)}`, token);
    } catch (e) {
      if (e.code === 401) {
        token = await ensureAnonToken(true);
        kedaiId = await rtdbAuthGet(`kode_kedai_map/${encodeURIComponent(kode)}`, token);
      } else {
        throw e;
      }
    }

    if (!kedaiId || typeof kedaiId !== "string") {
      return {
        ok: false,
        reason: "not_found",
        message: `Kode Kedai "${kode}" tidak ditemukan. Pastikan penulisan sesuai dari penyedia layanan.`
      };
    }

    const info = await rtdbAuthGet(`kedai_info/${encodeURIComponent(kedaiId)}`, token);
    if (!info || typeof info !== "object") {
      return {
        ok: false,
        reason: "no_info",
        message: `Data langganan untuk kode "${kode}" belum tersedia.`
      };
    }

    const today = todayLocal();
    const nama = info.nama_kedai || kode;
    const paket = info.paket || "Langganan";
    const exp = info.masa_berlaku || "";
    const aktif = info.status_aktif !== false;

    if (!aktif) {
      return {
        ok: false,
        reason: "inactive",
        tenant: { kode_kedai: kode, kedai_id: kedaiId, nama_kedai: nama, paket, masa_berlaku: exp, status_aktif: false },
        message: `Langganan "${nama}" sedang dinonaktifkan.`
      };
    }

    if (exp && exp < today) {
      return {
        ok: false,
        reason: "expired",
        tenant: { kode_kedai: kode, kedai_id: kedaiId, nama_kedai: nama, paket, masa_berlaku: exp, status_aktif: true },
        message: `Masa aktif langganan "${nama}" berakhir pada ${exp}.`
      };
    }

    return {
      ok: true,
      tenant: {
        kode_kedai: kode,
        kedai_id: kedaiId,
        nama_kedai: nama,
        paket,
        masa_berlaku: exp,
        status_aktif: true,
        checked_at: Date.now()
      }
    };
  }

  function ensureStyles() {
    if (document.getElementById("k3bGateStyles")) return;
    const style = document.createElement("style");
    style.id = "k3bGateStyles";
    style.textContent = `
      #k3bLicenseOverlay {
        position: fixed;
        inset: 0;
        z-index: 9999;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 16px;
        background: radial-gradient(circle at top, rgba(240,184,90,0.18), transparent 55%), #100C09;
        font-family: Inter, system-ui, -apple-system, sans-serif;
        color: #F7EFE5;
      }
      #k3bLicenseOverlay.k3b-hidden { display: none !important; }
      .k3b-gate-card {
        width: 100%;
        max-width: 380px;
        background: #1C140F;
        border: 1px solid rgba(240,184,90,0.35);
        border-radius: 22px;
        padding: 26px 22px;
        box-shadow: 0 24px 60px rgba(0,0,0,0.6);
        text-align: center;
      }
      .k3b-gate-logo {
        width: 68px;
        height: 68px;
        border-radius: 18px;
        object-fit: cover;
        margin: 0 auto 12px;
        display: block;
        border: 2px solid rgba(240,184,90,0.55);
        background: #100C09;
      }
      .k3b-gate-badge {
        display: inline-block;
        font-size: 10px;
        font-weight: 700;
        letter-spacing: 0.12em;
        text-transform: uppercase;
        color: #F0B85A;
        background: rgba(240,184,90,0.14);
        border: 1px solid rgba(240,184,90,0.3);
        border-radius: 999px;
        padding: 4px 10px;
      }
      .k3b-gate-title {
        font-size: 20px;
        font-weight: 800;
        margin: 10px 0 4px;
        color: #FFF8EE;
      }
      .k3b-gate-sub {
        font-size: 12px;
        line-height: 1.5;
        color: rgba(247,239,229,0.72);
        margin: 0 0 18px;
      }
      .k3b-gate-input {
        width: 100%;
        box-sizing: border-box;
        background: #100C09;
        border: 1px solid rgba(240,184,90,0.35);
        border-radius: 12px;
        padding: 12px 14px;
        font-size: 15px;
        font-weight: 700;
        letter-spacing: 0.08em;
        text-transform: uppercase;
        text-align: center;
        color: #FFF8EE;
        outline: none;
      }
      .k3b-gate-input:focus {
        border-color: #F0B85A;
        box-shadow: 0 0 0 3px rgba(240,184,90,0.16);
      }
      .k3b-gate-btn {
        width: 100%;
        margin-top: 12px;
        padding: 12px 16px;
        border: none;
        border-radius: 12px;
        background: #E09F3E;
        color: #100C09;
        font-size: 14px;
        font-weight: 800;
        cursor: pointer;
        transition: opacity 0.15s ease, transform 0.1s ease;
      }
      .k3b-gate-btn:hover { background: #F0B85A; }
      .k3b-gate-btn:disabled { opacity: 0.6; cursor: wait; }
      .k3b-gate-err {
        margin-top: 12px;
        padding: 10px 12px;
        border-radius: 10px;
        background: rgba(220,38,38,0.14);
        border: 1px solid rgba(248,113,113,0.4);
        color: #FCA5A5;
        font-size: 12px;
        line-height: 1.45;
        text-align: left;
      }
      .k3b-gate-err.k3b-hidden { display: none; }
      .k3b-gate-wa {
        display: inline-block;
        margin-top: 12px;
        padding: 8px 14px;
        border-radius: 10px;
        border: 1px solid rgba(52,211,153,0.45);
        background: rgba(16,185,129,0.12);
        color: #6EE7B7;
        font-size: 12px;
        font-weight: 700;
        text-decoration: none;
      }
      .k3b-gate-wa.k3b-hidden { display: none; }
      .k3b-gate-footer {
        margin-top: 18px;
        padding-top: 12px;
        border-top: 1px solid rgba(240,184,90,0.15);
        font-size: 11px;
        color: rgba(247,239,229,0.68);
      }
      .k3b-gate-footer a {
        color: #F0B85A;
        font-weight: 700;
        text-decoration: none;
      }
    `;
    document.head.appendChild(style);
  }

  function buildOverlay() {
    ensureStyles();
    let el = document.getElementById("k3bLicenseOverlay");
    if (el) return el;

    el = document.createElement("div");
    el.id = "k3bLicenseOverlay";
    el.className = "k3b-hidden";
    el.innerHTML = `
      <div class="k3b-gate-card">
        <img src="./icons/icon-192.png" alt="K3B" class="k3b-gate-logo" onerror="this.style.display='none'" />
        <span class="k3b-gate-badge">Sistem Langganan</span>
        <h2 class="k3b-gate-title">Aktivasi Kode Kedai</h2>
        <p class="k3b-gate-sub">Masukkan Kode Kedai yang diberikan penyedia layanan untuk membuka aplikasi.</p>
        <form id="k3bGateForm" autocomplete="off">
          <input id="k3bGateInput" class="k3b-gate-input" type="text" placeholder="CONTOH: K3B-BAROKAH" required />
          <button id="k3bGateSubmit" class="k3b-gate-btn" type="submit">Aktifkan &amp; Masuk</button>
        </form>
        <div id="k3bGateError" class="k3b-gate-err k3b-hidden"></div>
        <a id="k3bGateWaBtn" class="k3b-gate-wa k3b-hidden" target="_blank" rel="noopener">Hubungi Penyedia Layanan (WA)</a>
        <div class="k3b-gate-footer">
          Penyedia Layanan : <a href="https://wa.me/${PROVIDER_WA}" target="_blank" rel="noopener">${PROVIDER_LABEL}</a> | ${PROVIDER_HANDLE}
        </div>
      </div>
    `;
    document.body.appendChild(el);

    const form = el.querySelector("#k3bGateForm");
    const input = el.querySelector("#k3bGateInput");
    const btn = el.querySelector("#k3bGateSubmit");

    input.addEventListener("input", () => {
      const start = input.selectionStart;
      input.value = input.value.toUpperCase();
      try { input.setSelectionRange(start, start); } catch {}
    });

    form.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      hideError();
      const raw = input.value.trim();
      if (!raw) {
        showError("Masukkan Kode Kedai terlebih dahulu.");
        return;
      }
      btn.disabled = true;
      btn.textContent = "Memeriksa Kode...";
      try {
        const res = await validateKodeOnServer(raw);
        if (res.ok) {
          saveTenant(res.tenant);
          hideOverlay();
          updateActiveBadge(res.tenant);
        } else {
          const showWa = res.reason === "inactive" || res.reason === "expired";
          const waText = res.tenant
            ? `Halo @doelcraft, saya ingin mengaktifkan/memperpanjang langganan kedai ${res.tenant.nama_kedai} (Kode: ${res.tenant.kode_kedai}).`
            : `Halo @doelcraft, saya butuh bantuan aktivasi Kode Kedai.`;
          showError(res.message, showWa, waText);
        }
      } catch (err) {
        showError(err && err.message ? err.message : "Koneksi ke server gagal. Periksa internet Anda.");
      } finally {
        btn.disabled = false;
        btn.textContent = "Aktifkan & Masuk";
      }
    });

    return el;
  }

  function showError(msg, withWa, waText) {
    const errEl = document.getElementById("k3bGateError");
    const waEl = document.getElementById("k3bGateWaBtn");
    if (errEl) {
      errEl.textContent = msg;
      errEl.classList.remove("k3b-hidden");
    }
    if (waEl) {
      if (withWa) {
        waEl.href = `https://wa.me/${PROVIDER_WA}?text=${encodeURIComponent(waText || "")}`;
        waEl.classList.remove("k3b-hidden");
      } else {
        waEl.classList.add("k3b-hidden");
      }
    }
  }

  function hideError() {
    const errEl = document.getElementById("k3bGateError");
    const waEl = document.getElementById("k3bGateWaBtn");
    if (errEl) errEl.classList.add("k3b-hidden");
    if (waEl) waEl.classList.add("k3b-hidden");
  }

  function showOverlay(prefillKode) {
    const el = buildOverlay();
    el.classList.remove("k3b-hidden");
    const input = el.querySelector("#k3bGateInput");
    if (input) {
      if (prefillKode) input.value = normalizeKode(prefillKode);
      setTimeout(() => input.focus(), 80);
    }
  }

  function hideOverlay() {
    const el = document.getElementById("k3bLicenseOverlay");
    if (el) el.classList.add("k3b-hidden");
  }

  function updateActiveBadge(tenant) {
    const badge = document.getElementById("k3bTenantBadge");
    if (badge && tenant && tenant.kode_kedai) {
      badge.textContent = `Kode Kedai: ${tenant.kode_kedai}`;
    }
  }

  async function init() {
    if (!RTDB_URL || !API_KEY) return;
    buildOverlay();
    const saved = getSavedTenant();
    if (!saved || !saved.kode_kedai) {
      showOverlay("");
      return;
    }

    window.K3B_ACTIVE_TENANT = saved;
    updateActiveBadge(saved);

    // Silent background re-check so deactivating/expiring in Super Admin takes effect automatically
    try {
      const res = await validateKodeOnServer(saved.kode_kedai);
      if (res.ok) {
        saveTenant(res.tenant);
        updateActiveBadge(res.tenant);
      } else if (res.reason === "inactive" || res.reason === "expired" || res.reason === "not_found") {
        clearTenant();
        showOverlay(saved.kode_kedai);
        const waText = res.tenant
          ? `Halo @doelcraft, saya ingin mengaktifkan/memperpanjang langganan kedai ${res.tenant.nama_kedai} (Kode: ${res.tenant.kode_kedai}).`
          : `Halo @doelcraft, Kode Kedai ${saved.kode_kedai} tidak ditemukan.`;
        showError(res.message, res.reason === "inactive" || res.reason === "expired", waText);
      }
    } catch {
      // Offline / transient network error: keep previously validated tenant active
    }
  }

  window.K3B_TENANT_GATE = {
    getActiveTenant: getSavedTenant,
    openChangeCode: function () {
      const saved = getSavedTenant();
      hideError();
      showOverlay(saved ? saved.kode_kedai : "");
    },
    logoutTenant: function () {
      clearTenant();
      hideError();
      showOverlay("");
    },
    revalidate: function () {
      const saved = getSavedTenant();
      return saved ? validateKodeOnServer(saved.kode_kedai) : Promise.resolve({ ok: false, reason: "empty" });
    }
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
