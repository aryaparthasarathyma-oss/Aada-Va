/* ==========================================================================
   Aada Va — Live Client Application backed by WoWSQL (PostgreSQL REST API)
   Zero fake sample data. Only login/theme preferences stored in localStorage.
   ========================================================================== */

(function () {
  "use strict";

  const {
    SPORTS,
    SPORT_ORDER,
    TRIPLICANE_VENUES,
    toIsoDate,
    addDays,
    getEmptyProfile,
  } = window.TFC_DATA;

  const DB = window.AADA_DB;

  const {
    escapeHtml,
    getInitials,
    formatCurrency,
    getCostPerPlayer,
    formatDateLabel,
    formatTime12,
    getSessionLifecycle,
    isSessionPrevious,
    buildMapsUrl,
    crestSvg,
    icon,
    muiIconSlot,
    triplicaneMapSvg,
    generateQrSvg,
  } = window.TFC_UI;

  const STORAGE_KEY = "aada_va_state_v1";
  const LOGIN_MEMORY_KEY = "aada_va_login_v1";
  const THEME_KEY = "aada_va_theme_v1";

  function normalizeDigits(raw) {
    const d = String(raw || "").replace(/\D/g, "");
    return d.length > 10 && d.startsWith("91") ? d.slice(-10) : d;
  }

  function formatPhone(raw) {
    const d = normalizeDigits(raw);
    if (d.length === 10) return `${d.slice(0, 5)} ${d.slice(5)}`;
    return String(raw || "").trim();
  }

  function loadRememberedLogin() {
    try {
      const raw = localStorage.getItem(LOGIN_MEMORY_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") return parsed;
      }
    } catch (err) {}
    return { name: "", mobile: "", rememberMe: true };
  }

  function saveRememberedLogin(name, mobile, rememberMe) {
    try {
      if (rememberMe) {
        localStorage.setItem(
          LOGIN_MEMORY_KEY,
          JSON.stringify({ name: name.trim(), mobile: formatPhone(mobile), rememberMe: true })
        );
      } else {
        localStorage.removeItem(LOGIN_MEMORY_KEY);
      }
    } catch (err) {}
  }

  function getUserIdForMobile(mobile) {
    const d = normalizeDigits(mobile);
    return d ? "player-" + d : "";
  }

  function loadTheme() {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      if (saved === "dark" || saved === "light") return saved;
    } catch (err) {}
    return "light";
  }

  function applyTheme(theme) {
    const next = theme === "dark" ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", next);
    document.documentElement.classList.toggle("dark", next === "dark");
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", next === "dark" ? "#09090b" : "#f9fafb");
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch (err) {}
    return next;
  }

  let currentTheme = applyTheme(loadTheme());

  /* ========================================================================
     State Persistence (profile/login memory only; sessions live in WoWSQL)
     ======================================================================== */
  const LEGACY_DEMO_UPI_IDS = new Set(["karthik.triplicane@okaxis"]);
  const LEGACY_DEMO_MOBILES = new Set(["9840144512"]);

  function sanitizeLegacyProfileDefaults(profile) {
    if (!profile) return profile;
    if (LEGACY_DEMO_UPI_IDS.has(String(profile.upiId || "").trim().toLowerCase())) {
      profile.upiId = "";
    }
    if (LEGACY_DEMO_MOBILES.has(normalizeDigits(profile.upiMobile))) {
      profile.upiMobile = "";
    }
    return profile;
  }

  function loadState() {
    let profile = getEmptyProfile();
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.profile) {
          profile = sanitizeLegacyProfileDefaults({ ...getEmptyProfile(), ...parsed.profile });
        }
      }
    } catch (err) {}
    return {
      profile,
      sessions: [], // ALWAYS loaded live from WoWSQL (zero fake data)
    };
  }

  function saveState(nextState) {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ profile: nextState.profile })
      );
    } catch (err) {}
  }

  let state = loadState();
  let loadError = false;
  let loadErrorMessage = "";
  let isLoading = true;
  let isOffline = typeof navigator !== "undefined" ? !navigator.onLine : false;
  let pendingSharedSessionId = (() => {
    try {
      return new URLSearchParams(window.location.search).get("session") || "";
    } catch (err) {
      return "";
    }
  })();

  function getSessionShareUrl(sessionId) {
    try {
      const url = new URL(window.location.href);
      url.search = "";
      url.searchParams.set("session", sessionId);
      return url.toString();
    } catch (err) {
      return `${window.location.origin}${window.location.pathname}?session=${encodeURIComponent(sessionId)}`;
    }
  }

  function updateUrlForView(view, sessionId) {
    try {
      const url = new URL(window.location.href);
      if (view === "detail" && sessionId) {
        url.searchParams.set("session", sessionId);
      } else {
        url.searchParams.delete("session");
      }
      window.history.replaceState({}, "", url.toString());
    } catch (err) {}
  }

  function shareSessionLink(sessionId) {
    const session = getSessionById(sessionId);
    const url = getSessionShareUrl(sessionId);
    const shareTitle = session ? `${session.venueName} · Aada Va` : "Aada Va Game Slot";
    const shareText = session
      ? `Join our ${((SPORTS[session.sport] || SPORTS.football).label)} game at ${session.venueName} on ${formatDateLabel(session.date)} at ${formatTime12(session.startTime)}.`
      : "Check out this game slot on Aada Va.";
    if (navigator.share) {
      navigator
        .share({ title: shareTitle, text: shareText, url })
        .catch((err) => {
          if (err && err.name === "AbortError") return;
          copyText(url, "Slot link");
        });
    } else {
      copyText(url, "Slot link");
    }
  }

  function syncProfileUpiFromHostDraft(d) {
    if (!d) return false;
    let changed = false;
    const nextUpiId = String(d.upiId || "").trim();
    const nextUpiMobile = String(d.upiMobile || "").trim();
    const nextQr = d.qrDataUrl || "";
    if (nextUpiId && nextUpiId !== (state.profile.upiId || "")) {
      state.profile.upiId = nextUpiId;
      changed = true;
    }
    if (nextUpiMobile && nextUpiMobile !== (state.profile.upiMobile || "")) {
      state.profile.upiMobile = nextUpiMobile;
      changed = true;
    }
    if (nextQr && nextQr !== (state.profile.qrDataUrl || "")) {
      state.profile.qrDataUrl = nextQr;
      changed = true;
    }
    if (changed) saveState(state);
    return changed;
  }

  function autofillHostDraftFromProfile(d) {
    if (!d || ui.editingSessionId) return;
    if (!d.upiId && state.profile.upiId) d.upiId = state.profile.upiId;
    if (!d.upiMobile && state.profile.upiMobile) d.upiMobile = state.profile.upiMobile;
    if (!d.qrDataUrl && state.profile.qrDataUrl) d.qrDataUrl = state.profile.qrDataUrl;
  }

  async function syncFromDatabase(showFeedback = false) {
    isOffline = typeof navigator !== "undefined" ? !navigator.onLine : false;
    isLoading = true;
    loadError = false;
    loadErrorMessage = "";
    render();
    try {
      const rows = await DB.fetchSessions();
      state.sessions = rows;
      loadError = false;
      loadErrorMessage = "";
      if (state.profile.mobile && !state.profile.signedOut) {
        try {
          const remoteProf = await DB.fetchProfileByMobile(state.profile.mobile);
          if (remoteProf) {
            const rawRemoteUpi = remoteProf.upiId;
            const rawRemoteMob = remoteProf.upiMobile;
            sanitizeLegacyProfileDefaults(remoteProf);
            const hadLegacyDemo = Boolean(
              (rawRemoteUpi && !remoteProf.upiId) ||
              (rawRemoteMob && !remoteProf.upiMobile)
            );
            const mergedUpiId = remoteProf.upiId || state.profile.upiId || "";
            const mergedUpiMobile = remoteProf.upiMobile || state.profile.upiMobile || "";
            state.profile = sanitizeLegacyProfileDefaults({
              ...state.profile,
              ...remoteProf,
              name: state.profile.name || remoteProf.name,
              upiId: mergedUpiId,
              upiMobile: mergedUpiMobile,
              qrDataUrl: state.profile.qrDataUrl || "",
              signedOut: false,
            });
            if (hadLegacyDemo || (mergedUpiId && !remoteProf.upiId) || (mergedUpiMobile && !remoteProf.upiMobile)) {
              DB.upsertProfile(state.profile).catch(() => {});
            }
          } else {
            await DB.upsertProfile(state.profile);
          }

          // Restore saved QR code from the player's latest hosted session if missing locally
          if (!state.profile.qrDataUrl) {
            const hostedWithQr = rows
              .slice()
              .reverse()
              .find((s) => s.hostId === state.profile.id && s.qrDataUrl);
            if (hostedWithQr) {
              state.profile.qrDataUrl = hostedWithQr.qrDataUrl;
            }
          }

          saveState(state);
          if (ui.hostForm && !ui.editingSessionId) {
            autofillHostDraftFromProfile(ui.hostForm);
          }
        } catch (err) {}
      }
      if (showFeedback) showToast("Synced with WoWSQL database", "success");
      if (pendingSharedSessionId) {
        const targetId = pendingSharedSessionId;
        pendingSharedSessionId = "";
        ui.activeSessionId = targetId;
        ui.backTarget = "explore";
        ui.view = "detail";
        updateUrlForView("detail", targetId);
      }
    } catch (err) {
      loadError = true;
      if (err && err.code === "DATA_API_DISABLED") {
        loadErrorMessage = "WoWSQL Data API is disabled. Open WoWSQL Studio → Project Settings → API → Enable Data API for profiles, sessions, and participants.";
      } else {
        loadErrorMessage = (err && err.message) || "Couldn't reach the database. Check your connection and retry.";
      }
      if (showFeedback) showToast(loadErrorMessage, "error");
    } finally {
      isLoading = false;
      render();
    }
  }

  function renderEmptyState({ iconName = "search", tone = "", title, desc, actionsHtml = "", compact = false }) {
    const iconToneCls = tone ? `empty-state-icon--${tone}` : "";
    return `
      <div class="empty-state ${compact ? "empty-state--compact" : ""}">
        <div class="empty-state-icon ${iconToneCls}">${icon(iconName)}</div>
        <h3>${escapeHtml(title)}</h3>
        <p>${escapeHtml(desc)}</p>
        ${actionsHtml ? `<div class="empty-state-actions">${actionsHtml}</div>` : ""}
      </div>
    `;
  }

  function renderOfflineBanner() {
    if (!isOffline) return "";
    return `
      <div class="notice-banner" role="status">
        <div class="notice-banner-left">
          ${icon("alert")}
          <span>You're offline — showing saved games on this device.</span>
        </div>
        <button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeSmall MuiButton-outlined MuiButton-outlinedSecondary btn btn-secondary btn-sm" data-action="retry-load">${muiIconSlot("reset", "start")}<span class="MuiButton-label">Retry</span></button>
      </div>
    `;
  }

  /* Ephemeral UI State */
  const ui = {
    view: "explore", // explore | detail | host | leaderboard | my-sessions | manage | profile
    selectedSport: "all",
    leaderboardSport: "all",
    leaderboardSort: { col: "rank", dir: "asc" },
    searchOpen: false,
    searchQuery: "",
    activeSessionId: null,
    backTarget: "explore",
    editingSessionId: null,
    prevExpanded: false, // ALWAYS collapsed by default
    manageFilter: "all",
    profileTab: "hosted",
    venueDropdownOpen: false,
    datePickerOpen: false,
    dpYear: new Date().getFullYear(),
    dpMonth: new Date().getMonth(),
    timePickerOpen: false,
    hostForm: null,
    hostFormSnapshot: "",
  };

  /* DOM References */
  const sidebarNavEl = document.getElementById("sidebar-nav");
  const bottomNavEl = document.getElementById("bottom-nav");
  const sidebarProfileEl = document.getElementById("sidebar-profile-card");
  const appViewEl = document.getElementById("app-view");
  const mainContentEl = document.getElementById("main-content");
  const modalRootEl = document.getElementById("modal-root");
  const toastContainerEl = document.getElementById("toast-container");

  /* Initialize static crest in sidebar */
  document.querySelectorAll("[data-crest]").forEach((el) => {
    el.innerHTML = crestSvg();
  });

  /* ========================================================================
     Helpers
     ======================================================================== */
  function getSessionById(id) {
    return state.sessions.find((s) => s.id === id) || null;
  }

  function isHost(session) {
    return session && session.hostId === state.profile.id;
  }

  function getMyParticipant(session) {
    if (!session || !state.profile.id) return null;
    return session.participants.find((p) => p.userId === state.profile.id) || null;
  }

  function isJoined(session) {
    if (!session || isHost(session)) return false;
    return Boolean(getMyParticipant(session));
  }

  function getHostStats(session) {
    const cpp = getCostPerPlayer(session);
    let paidCount = 0;
    let pendingCount = 0;
    let cashCount = 0;
    session.participants.forEach((p) => {
      if (p.paymentStatus === "paid") paidCount++;
      else if (p.paymentStatus === "cash") cashCount++;
      else pendingCount++;
    });
    const totalCost = Math.max(0, Number(session.totalCost) || 0);
    const collected = paidCount * cpp;
    const outstanding = (pendingCount + cashCount) * cpp;
    const slotRemaining = Math.max(0, totalCost - collected);
    const openSpots = Math.max(0, (Number(session.capacity) || 0) - session.participants.length);
    const slotPct = totalCost > 0 ? Math.min(100, Math.round((collected / totalCost) * 100)) : 0;
    return {
      cpp,
      paidCount,
      pendingCount,
      cashCount,
      totalPlayers: session.participants.length,
      totalCost,
      collected,
      outstanding,
      slotRemaining,
      openSpots,
      slotPct,
      expectedTotal: session.participants.length * cpp,
    };
  }

  function getLifecycleBadgeHtml(lifecycle) {
    switch (lifecycle) {
      case "live":
        return `<span class="badge badge-green">Live</span>`;
      case "completed":
        return `<span class="badge badge-amber">Completed</span>`;
      case "archived":
        return `<span class="badge badge-muted">Archived</span>`;
      case "cancelled":
        return `<span class="badge badge-red">Cancelled</span>`;
      default:
        return `<span class="badge badge-orange">Upcoming</span>`;
    }
  }

  function getPaymentStatusBadgeHtml(status) {
    if (status === "paid") return `<span class="badge badge-green">Paid</span>`;
    if (status === "cash") return `<span class="badge badge-sky">Cash</span>`;
    return `<span class="badge badge-amber">Pending</span>`;
  }

  function parseTime24ToParts(time24) {
    const [hRaw, mRaw] = String(time24 || "19:30").split(":").map(Number);
    const h24 = Number.isFinite(hRaw) ? Math.max(0, Math.min(23, hRaw)) : 19;
    const rawMin = Number.isFinite(mRaw) ? Math.max(0, Math.min(59, mRaw)) : 30;
    const minute = rawMin >= 15 && rawMin < 45 ? 30 : 0;
    const meridiem = h24 >= 12 ? "PM" : "AM";
    const hour12 = h24 % 12 || 12;
    return { hour12, minute, meridiem };
  }

  function partsToTime24(hour12, minute, meridiem) {
    let h24 = Number(hour12) % 12;
    if (meridiem === "PM") h24 += 12;
    return `${String(h24).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
  }

  function addMinutesToTime24(time24, durationMins) {
    const [hRaw, mRaw] = String(time24 || "19:30").split(":").map(Number);
    const startTotal = ((Number.isFinite(hRaw) ? hRaw : 19) * 60) + (Number.isFinite(mRaw) ? mRaw : 30);
    const endTotal = startTotal + Number(durationMins || 90);
    const wrapped = ((endTotal % 1440) + 1440) % 1440;
    return {
      endTime: `${String(Math.floor(wrapped / 60)).padStart(2, "0")}:${String(wrapped % 60).padStart(2, "0")}`,
      nextDay: endTotal >= 1440,
    };
  }

  function computeDurationMins(start24, end24) {
    const [sh, sm] = String(start24 || "19:30").split(":").map(Number);
    const [eh, em] = String(end24 || "21:00").split(":").map(Number);
    let diff = (eh * 60 + em) - (sh * 60 + sm);
    if (diff <= 0) diff += 1440;
    if (diff <= 75) return 60;
    if (diff <= 105) return 90;
    return 120;
  }

  function createEmptyHostDraft(existingSession) {
    if (existingSession) {
      const durationMins = computeDurationMins(existingSession.startTime, existingSession.endTime);
      const computed = addMinutesToTime24(existingSession.startTime, durationMins);
      return {
        sport: existingSession.sport,
        preserveTitle: existingSession.title,
        venueName: existingSession.venueName,
        venueLocation: existingSession.venueLocation,
        mapX: existingSession.mapX,
        mapY: existingSession.mapY,
        date: existingSession.date,
        startTime: existingSession.startTime,
        durationMins,
        endTime: existingSession.endTime || computed.endTime,
        totalCost: String(existingSession.totalCost),
        capacity: Number(existingSession.capacity),
        allowCash: Boolean(existingSession.allowCash),
        upiId: existingSession.upiId || "",
        upiMobile: existingSession.upiMobile || "",
        qrDataUrl: existingSession.qrDataUrl || "",
        errors: {},
      };
    }
    return {
      sport: "football",
      preserveTitle: "",
      venueName: "",
      venueLocation: "",
      mapX: 256,
      mapY: 54,
      date: addDays(new Date(), 1),
      startTime: "19:30",
      durationMins: 90,
      endTime: "21:00",
      totalCost: "1800",
      capacity: 10,
      allowCash: Boolean(state.profile.defaultCashAllowed),
      upiId: state.profile.upiId || "",
      upiMobile: state.profile.upiMobile || "",
      qrDataUrl: state.profile.qrDataUrl || "",
      errors: {},
    };
  }

  function getAutoTitle(draft) {
    const sportMeta = SPORTS[draft.sport] || SPORTS.football;
    if (ui.editingSessionId && draft.preserveTitle) {
      const orig = getSessionById(ui.editingSessionId);
      if (orig && orig.sport === draft.sport) return draft.preserveTitle;
    }
    return sportMeta.autoTitle;
  }

  /* ========================================================================
     Toasts (Top-Center)
     ======================================================================== */
  function showToast(message, type = "info") {
    const el = document.createElement("div");
    el.className = `toast toast--${type}`;
    el.innerHTML = `<span class="toast-dot"></span><span>${escapeHtml(message)}</span>`;
    toastContainerEl.appendChild(el);
    window.setTimeout(() => {
      el.classList.add("is-leaving");
      window.setTimeout(() => el.remove(), 220);
    }, 2800);
  }

  /* ========================================================================
     Clipboard Helper
     ======================================================================== */
  function copyText(text, label) {
    if (!text) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard
        .writeText(text)
        .then(() => showToast(`${label} copied`, "success"))
        .catch(() => fallbackCopy(text, label));
    } else {
      fallbackCopy(text, label);
    }
  }

  function fallbackCopy(text, label) {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand("copy");
      showToast(`${label} copied`, "success");
    } catch (err) {
      showToast(`Copy failed — ${text}`, "warning");
    }
    ta.remove();
  }

  /* ========================================================================
     Navigation Chrome Rendering
     ======================================================================== */
  const NAV_ITEMS = [
    { id: "explore", label: "Explore", iconName: "explore" },
    { id: "host", label: "Host", iconName: "host" },
    { id: "leaderboard", label: "Leaderboard", iconName: "trophy" },
    { id: "my-sessions", label: "My Sessions", iconName: "sessions" },
    { id: "profile", label: "Profile", iconName: "profile" },
  ];

  function getActiveNavId() {
    if (ui.view === "detail") return ui.backTarget === "my-sessions" ? "my-sessions" : ui.backTarget === "profile" ? "profile" : "explore";
    if (ui.view === "manage") return "my-sessions";
    return ui.view;
  }

  function renderNav() {
    const activeId = getActiveNavId();
    if (sidebarNavEl) {
      sidebarNavEl.innerHTML = NAV_ITEMS.map(
        (item) => `
        <button type="button" class="sidebar-nav-btn ${activeId === item.id ? "is-active" : ""}" data-nav="${item.id}" aria-current="${activeId === item.id ? "page" : "false"}">
          ${icon(item.iconName)}
          <span>${item.label}</span>
        </button>
      `
      ).join("");
    }

    bottomNavEl.innerHTML = NAV_ITEMS.map(
      (item) => `
      <button type="button" class="bottom-nav-btn ${activeId === item.id ? "is-active" : ""}" data-nav="${item.id}" aria-current="${activeId === item.id ? "page" : "false"}">
        ${icon(item.iconName)}
        <span>${item.label}</span>
      </button>
    `
    ).join("");

    if (!sidebarProfileEl) return;
    sidebarProfileEl.innerHTML = `
      <span class="avatar avatar--accent">${escapeHtml(getInitials(state.profile.name))}</span>
      <span class="sidebar-profile-info">
        <span class="sidebar-profile-name">${escapeHtml(state.profile.signedOut ? "Guest Player" : state.profile.name)}</span>
        <span class="sidebar-profile-sub">${escapeHtml(state.profile.neighborhood)}</span>
      </span>
    `;

    // Sync desktop sidebar theme switch right above the profile card
    const footerEl = sidebarProfileEl.parentElement;
    if (footerEl) {
      let themeBtn = document.getElementById("sidebar-theme-btn");
      if (!themeBtn) {
        themeBtn = document.createElement("button");
        themeBtn.type = "button";
        themeBtn.id = "sidebar-theme-btn";
        themeBtn.className = "sidebar-theme-btn";
        themeBtn.setAttribute("data-action", "toggle-theme");
        footerEl.insertBefore(themeBtn, sidebarProfileEl);
      }
      const isDark = currentTheme === "dark";
      themeBtn.setAttribute("aria-label", isDark ? "Switch to light theme" : "Switch to dark theme");
      themeBtn.innerHTML = `
        <span class="sidebar-theme-left">
          ${icon(isDark ? "moon" : "sun")}
          <span>${isDark ? "Dark Theme" : "Light Theme"}</span>
        </span>
        <span class="theme-pill-tag">${isDark ? "Gold" : "Minimal"}</span>
      `;
    }
  }

  function getHostFormComparableSnapshot(d) {
    if (!d) return "";
    return JSON.stringify({
      sport: d.sport || "",
      turfTownUrl: String(d.turfTownUrl || "").trim(),
      venueName: String(d.venueName || "").trim(),
      venueLocation: String(d.venueLocation || "").trim(),
      date: d.date || "",
      startTime: d.startTime || "",
      durationMins: Number(d.durationMins) || 90,
      totalCost: String(d.totalCost || "").trim(),
      capacity: Number(d.capacity) || 10,
      allowCash: Boolean(d.allowCash),
      upiId: String(d.upiId || "").trim(),
      upiMobile: String(d.upiMobile || "").trim(),
      qrDataUrl: d.qrDataUrl || "",
    });
  }

  function isHostFormDirty() {
    if (ui.view !== "host" || !ui.hostForm || !ui.hostFormSnapshot) return false;
    return getHostFormComparableSnapshot(ui.hostForm) !== ui.hostFormSnapshot;
  }

  function navigateTo(view, opts = {}) {
    // Warn before discarding unsaved Host/Edit form changes
    if (
      ui.view === "host" &&
      !opts.force &&
      isHostFormDirty() &&
      (view !== "host" || (opts.editSessionId && opts.editSessionId !== ui.editingSessionId))
    ) {
      const isEditing = Boolean(ui.editingSessionId);
      openConfirmDialog({
        tone: "warning",
        title: "Discard unsaved changes?",
        body: isEditing
          ? "You have unsaved edits to this session. Leaving now will lose your changes."
          : "You've started filling out a game slot. Switching tabs now will discard your entered details.",
        confirmLabel: "Discard & Leave",
        onConfirm: () => {
          ui.hostForm = null;
          ui.hostFormSnapshot = "";
          ui.editingSessionId = null;
          lastFetchedTurfTownUrl = "";
          navigateTo(view, { ...opts, force: true });
        },
      });
      return;
    }

    // Clicking Host tab while already hosting keeps the current draft intact
    if (view === "host" && ui.view === "host" && !opts.editSessionId && !opts.force) {
      return;
    }

    ui.venueDropdownOpen = false;
    ui.datePickerOpen = false;
    ui.timePickerOpen = false;
    if (view === "host" && !opts.editSessionId) {
      ui.editingSessionId = null;
      ui.hostForm = createEmptyHostDraft(null);
      autofillHostDraftFromProfile(ui.hostForm);
      ui.hostFormSnapshot = getHostFormComparableSnapshot(ui.hostForm);
      lastFetchedTurfTownUrl = "";
    }
    if (opts.editSessionId) {
      const target = getSessionById(opts.editSessionId);
      if (target) {
        ui.editingSessionId = target.id;
        ui.hostForm = createEmptyHostDraft(target);
        ui.hostFormSnapshot = getHostFormComparableSnapshot(ui.hostForm);
      }
    }
    if (opts.sessionId) {
      ui.activeSessionId = opts.sessionId;
    }
    if (opts.backTarget) {
      ui.backTarget = opts.backTarget;
    }
    updateUrlForView(view, opts.sessionId || ui.activeSessionId);
    if (view === "manage") {
      ui.manageFilter = "all";
    }
    ui.view = view;
    render();
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  /* ========================================================================
     View 1: Explore Screen
     ======================================================================== */
  function getExploreSessions() {
    const todayIso = toIsoDate(new Date());
    return state.sessions
      .filter((s) => {
        if (s.status === "cancelled") return false;
        if (!isSessionPrevious(s)) return true;
        // Keep today's completed (non-archived, non-cancelled) sessions visible until midnight
        return s.status !== "archived" && s.date === todayIso;
      })
      .sort((a, b) => {
        const aDone = isSessionPrevious(a) ? 1 : 0;
        const bDone = isSessionPrevious(b) ? 1 : 0;
        if (aDone !== bDone) return aDone - bDone;
        return (a.date + a.startTime).localeCompare(b.date + b.startTime);
      });
  }

  function renderSessionCard(session) {
    const sport = SPORTS[session.sport] || SPORTS.football;
    const cpp = getCostPerPlayer(session);
    const count = session.participants.length;
    const cap = session.capacity;
    const spotsLeft = Math.max(0, cap - count);
    const pct = Math.min(100, Math.round((count / Math.max(1, cap)) * 100));
    const hosting = isHost(session);
    const joined = isJoined(session);
    const me = joined ? getMyParticipant(session) : null;
    const needsPayment = Boolean(joined && me && me.paymentStatus !== "paid");
    const isTodayDone = session.date === toIsoDate(new Date()) && getSessionLifecycle(session) === "completed";
    const statusBadge = hosting
      ? `<span class="badge badge-orange-solid">Hosting</span>`
      : joined
      ? needsPayment
        ? `<span class="badge badge-green-solid">Joined</span>`
        : `<span class="badge badge-green-solid">Joined · Paid</span>`
      : "";
    const endedTodayBadge = isTodayDone ? `<span class="badge badge-muted">Ended Today</span>` : "";

    let actionBtn = "";
    let footerClass = "session-card-footer";
    if (hosting) {
      actionBtn = `<button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeSmall MuiButton-soft MuiButton-softPrimary btn btn-accent-soft btn-sm" data-action="open-manage" data-id="${session.id}">${muiIconSlot("settings", "start")}<span class="MuiButton-label">Manage</span></button>`;
    } else if (joined) {
      footerClass = "session-card-footer session-card-footer--joined";
      actionBtn = `
        <div class="session-card-actions">
          ${
            needsPayment
              ? `<button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeSmall MuiButton-contained MuiButton-containedPrimary btn btn-primary btn-sm" data-action="open-pay" data-id="${session.id}">${muiIconSlot("upi", "start")}<span class="MuiButton-label">Pay Now</span></button>`
              : `<button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeSmall MuiButton-soft MuiButton-softSuccess btn btn-green-soft btn-sm" data-action="open-pass" data-id="${session.id}">${muiIconSlot("check", "start")}<span class="MuiButton-label">View Pass</span></button>`
          }
          <button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeSmall MuiButton-outlined MuiButton-outlinedSecondary btn btn-secondary btn-sm" data-action="open-detail" data-id="${session.id}">${muiIconSlot("eye", "start")}<span class="MuiButton-label">View Details</span></button>
        </div>
      `;
    } else if (isTodayDone) {
      actionBtn = `<button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeSmall MuiButton-contained MuiButton-containedPrimary btn btn-primary btn-sm" data-action="quick-join" data-id="${session.id}">${muiIconSlot("upi", "start")}<span class="MuiButton-label">Join & Pay</span></button>`;
    } else if (spotsLeft === 0) {
      actionBtn = `<button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeSmall MuiButton-outlined MuiButton-outlinedSecondary btn btn-secondary btn-sm" disabled>Full</button>`;
    } else {
      actionBtn = `<button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeSmall MuiButton-contained MuiButton-containedPrimary btn btn-primary btn-sm" data-action="quick-join" data-id="${session.id}">${muiIconSlot("join", "start")}<span class="MuiButton-label">Join Session</span></button>`;
    }

    const spotsText = isTodayDone
      ? `<span class="capacity-spots">Finished · open to pay</span>`
      : spotsLeft === 0
      ? `<span class="capacity-spots is-full">Session full</span>`
      : spotsLeft <= 2
      ? `<span class="capacity-spots is-urgent">${spotsLeft} spot${spotsLeft === 1 ? "" : "s"} left</span>`
      : `<span class="capacity-spots">${spotsLeft} spots left</span>`;

    return `
      <article class="session-card session-card--clickable${isTodayDone ? " session-card--today-done" : ""}" data-action="open-detail" data-id="${session.id}">
        <div class="session-card-media">
          <img src="${sport.image}" alt="${escapeHtml(sport.label)} session at ${escapeHtml(session.venueName)}" />
          <div class="session-card-scrim"></div>
          <div class="card-media-top">
            <div class="card-media-left">
              <span class="badge badge-dark">${icon(sport.id)}<span>${escapeHtml(sport.label)}</span></span>
              ${statusBadge}
              ${endedTodayBadge}
            </div>
            <div class="card-media-right">
              <span class="price-badge">${formatCurrency(cpp)}<span>/player</span></span>
              <button type="button" class="MuiButtonBase-root MuiIconButton-root card-share-btn" data-action="share-session" data-id="${session.id}" aria-label="Share slot link" title="Share slot link">
                ${icon("share")}
              </button>
            </div>
          </div>
        </div>
        <div class="session-card-body">
          <h2 class="session-card-title">${escapeHtml(session.venueName)}</h2>
          <div class="session-meta-list">
            <div class="session-meta-row tabular">
              ${icon("calendar")}
              <span>${escapeHtml(formatDateLabel(session.date))} · ${escapeHtml(formatTime12(session.startTime))} – ${escapeHtml(formatTime12(session.endTime))}</span>
            </div>
            <div class="session-meta-row">
              ${icon("pin")}
              <span>${escapeHtml((session.venueLocation || "").split(",")[0].trim() || "Venue location")}</span>
            </div>
          </div>

          <div class="capacity-block">
            <div class="capacity-header">
              <span class="capacity-count">${count} / ${cap} players</span>
              ${spotsText}
            </div>
            <div class="progress-track">
              <div class="progress-fill" style="width:${pct}%"></div>
            </div>
          </div>

          <div class="${footerClass}">
            <div class="host-mini">
              <span class="avatar ${hosting ? "avatar--accent" : ""}">${escapeHtml(getInitials(session.hostName))}</span>
              <div class="host-mini-info">
                <span class="host-mini-name">${escapeHtml(session.hostName)}</span>
                <span class="host-mini-pay">${session.allowCash ? "UPI / Cash" : "UPI Only"}</span>
              </div>
            </div>
            ${actionBtn}
          </div>
        </div>
      </article>
    `;
  }

  function renderExplore() {
    const upcoming = getExploreSessions();
    const counts = { all: upcoming.length, football: 0, badminton: 0, pickleball: 0, cricket: 0 };
    upcoming.forEach((s) => {
      if (counts[s.sport] != null) counts[s.sport]++;
    });

    const q = ui.searchQuery.trim().toLowerCase();
    const filtered = upcoming.filter((s) => {
      const sportMatch = ui.selectedSport === "all" || s.sport === ui.selectedSport;
      if (!sportMatch) return false;
      if (!q) return true;
      const sportLabel = (SPORTS[s.sport] && SPORTS[s.sport].label) || "";
      return (
        s.venueName.toLowerCase().includes(q) ||
        s.venueLocation.toLowerCase().includes(q) ||
        s.title.toLowerCase().includes(q) ||
        s.hostName.toLowerCase().includes(q) ||
        sportLabel.toLowerCase().includes(q)
      );
    });

    const chipDefs = [
      { id: "all", label: "All Sports", iconName: "all" },
      ...SPORT_ORDER.map((id) => ({ id, label: SPORTS[id].label, iconName: id })),
    ];

    const chipsHtml = chipDefs
      .map(
        (chip) => `
      <button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeSmall filter-chip ${ui.selectedSport === chip.id ? "is-active" : ""}" data-action="filter-sport" data-sport="${chip.id}">
        ${muiIconSlot(chip.iconName, "start")}
        <span class="MuiButton-label">${chip.label}</span>
        <span class="chip-count">${counts[chip.id] || 0}</span>
      </button>
    `
      )
      .join("");

    const allFull = upcoming.length > 0 && upcoming.every((s) => s.participants.length >= s.capacity);
    const fullBanner = allFull
      ? `
        <div class="notice-banner" role="status">
          <div class="notice-banner-left">
            ${icon("alert")}
            <span>No slots available right now — all upcoming games are full.</span>
          </div>
          <button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeSmall MuiButton-contained MuiButton-containedPrimary btn btn-primary btn-sm" data-nav="host">Host One</button>
        </div>
      `
      : "";

    const gridHtml = isLoading
      ? renderEmptyState({
          iconName: "clock",
          tone: "muted",
          title: "Loading games…",
          desc: "Fetching live sessions from WoWSQL.",
        })
      : loadError
      ? renderEmptyState({
          iconName: "alert",
          tone: "danger",
          title: "Couldn't load games",
          desc: loadErrorMessage || "Unable to reach the WoWSQL database. Check your connection and retry.",
          actionsHtml: `
            <button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeMedium MuiButton-contained MuiButton-containedPrimary btn btn-primary" data-action="retry-load">${muiIconSlot("reset", "start")}<span class="MuiButton-label">Retry</span></button>
          `,
        })
      : upcoming.length === 0
      ? renderEmptyState({
          iconName: "calendar",
          tone: "muted",
          title: "No games scheduled",
          desc: "Be the first to host a live game.",
          actionsHtml: `
            <button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeMedium MuiButton-contained MuiButton-containedPrimary btn btn-primary" data-nav="host">Host a Session</button>
          `,
        })
      : filtered.length > 0
      ? `<div class="session-grid">${filtered.map(renderSessionCard).join("")}</div>`
      : renderEmptyState({
          iconName: "search",
          title: "No matching games",
          desc: q
            ? `No games match "${ui.searchQuery.trim()}". Try another venue, sport, or host.`
            : "No games found for this sport yet. Browse all sports or start your own game.",
          actionsHtml: `
            <button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeMedium MuiButton-outlined MuiButton-outlinedSecondary btn btn-secondary" data-action="reset-filters">Show All Sports</button>
            <button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeMedium MuiButton-contained MuiButton-containedPrimary btn btn-primary" data-nav="host">Host a Session</button>
          `,
        });

    return `
      <div class="page-pad">
        ${renderOfflineBanner()}
        <header class="explore-topbar">
          <button type="button" class="brand-lockup" data-action="reset-filters" aria-label="Aada Va home">
            <span class="brand-crest">${crestSvg()}</span>
            <span class="brand-text">
              <span class="brand-wordmark">AADA <span class="brand-accent">VA</span></span>
            </span>
          </button>
          <div class="topbar-actions">
            <button type="button" class="MuiButtonBase-root MuiIconButton-root icon-btn" data-action="toggle-theme" aria-label="${currentTheme === "dark" ? "Switch to light theme" : "Switch to dark theme"}" title="${currentTheme === "dark" ? "Switch to light theme" : "Switch to dark theme"}">
              ${icon(currentTheme === "dark" ? "sun" : "moon")}
            </button>
            <button type="button" class="MuiButtonBase-root MuiIconButton-root icon-btn ${ui.searchOpen || q ? "is-active" : ""}" data-action="toggle-search" aria-label="Toggle search" aria-expanded="${ui.searchOpen ? "true" : "false"}">
              ${icon(ui.searchOpen ? "close" : "search")}
            </button>
          </div>
        </header>

        <section class="explore-hero">
          <h1 class="page-title">Find Your Next Game</h1>
          <p class="page-subtitle">Join turf football, box cricket, indoor shuttles, and dusk pickleball hosted by players.</p>
        </section>

        <div class="search-drawer ${ui.searchOpen ? "is-open" : ""}" id="search-drawer">
          <div class="search-drawer-inner">
            <div class="search-input-wrap">
              <span class="search-icon">${icon("search")}</span>
              <input
                type="search"
                id="explore-search-input"
                class="search-input"
                placeholder="Search by venue, sport, or host..."
                value="${escapeHtml(ui.searchQuery)}"
                autocomplete="off"
              />
              ${
                ui.searchQuery
                  ? `<button type="button" class="MuiButtonBase-root MuiIconButton-root search-clear-btn" data-action="clear-search" aria-label="Clear search">${icon("close")}</button>`
                  : ""
              }
            </div>
          </div>
        </div>

        <div class="chip-strip" role="tablist" aria-label="Filter by sport">
          ${chipsHtml}
        </div>

        <section aria-label="Upcoming sessions">
          ${fullBanner}
          ${gridHtml}
        </section>
      </div>
    `;
  }

  /* ========================================================================
     View 2: Session Details Screen
     ======================================================================== */
  function renderDetailActionButton(session, fullWidth = false) {
    const lifecycle = getSessionLifecycle(session);
    const hosting = isHost(session);
    const joined = isJoined(session);
    const me = joined ? getMyParticipant(session) : null;
    const needsPayment = Boolean(joined && me && me.paymentStatus !== "paid");
    const isPastAdhoc = lifecycle === "completed" || lifecycle === "archived";
    const spotsLeft = Math.max(0, session.capacity - session.participants.length);
    const cls = fullWidth ? "MuiButtonBase-root MuiButton-root MuiButton-sizeLarge MuiButton-fullWidth btn btn-lg btn-block" : "MuiButtonBase-root MuiButton-root MuiButton-sizeLarge btn btn-lg";

    if (hosting) {
      return `<button type="button" class="${cls} btn-accent-soft" data-action="open-manage" data-id="${session.id}">${muiIconSlot("settings", "start")}<span class="MuiButton-label">Manage Session</span></button>`;
    }
    if (lifecycle === "cancelled") {
      return `<button type="button" class="${cls} btn-secondary" disabled>Session Cancelled</button>`;
    }
    if (joined) {
      if (needsPayment) {
        return `
          <div class="detail-cta-row">
            <button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeLarge MuiButton-contained MuiButton-containedPrimary btn btn-primary btn-lg" data-action="open-pay" data-id="${session.id}">${muiIconSlot("upi", "start")}<span class="MuiButton-label">Pay Now</span></button>
            <button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeLarge MuiButton-outlined MuiButton-outlinedSecondary btn btn-secondary btn-lg" data-action="open-pass" data-id="${session.id}">${muiIconSlot("check", "start")}<span class="MuiButton-label">Pass</span></button>
          </div>
        `;
      }
      return `<button type="button" class="${cls} btn-green-soft" data-action="open-pass" data-id="${session.id}">${muiIconSlot("check", "start")}<span class="MuiButton-label">You're In — View Pass</span></button>`;
    }
    if (isPastAdhoc) {
      return `<button type="button" class="${cls} btn-primary" data-action="open-join" data-id="${session.id}">${muiIconSlot("upi", "start")}<span class="MuiButton-label">Join & Pay</span></button>`;
    }
    if (spotsLeft === 0) {
      return `<button type="button" class="${cls} btn-secondary" disabled>Session Full</button>`;
    }
    return `<button type="button" class="${cls} btn-primary" data-action="open-join" data-id="${session.id}">${muiIconSlot("join", "start")}<span class="MuiButton-label">Join Session</span></button>`;
  }

  function renderDetail() {
    const session = getSessionById(ui.activeSessionId);
    if (!session) {
      return `
        <div class="page-pad">
          ${renderOfflineBanner()}
          ${renderEmptyState({
            iconName: "alert",
            tone: "warning",
            title: "Session unavailable",
            desc: "This game couldn't be loaded — it may have been removed or isn't available anymore.",
            actionsHtml: `
              <button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeMedium MuiButton-outlined MuiButton-outlinedSecondary btn btn-secondary" data-nav="explore">Back to Explore</button>
              <button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeMedium MuiButton-contained MuiButton-containedPrimary btn btn-primary" data-nav="host">Host a Session</button>
            `,
          })}
        </div>
      `;
    }
    const sport = SPORTS[session.sport] || SPORTS.football;
    const cpp = getCostPerPlayer(session);
    const count = session.participants.length;
    const spotsLeft = Math.max(0, session.capacity - count);
    const pct = Math.min(100, Math.round((count / Math.max(1, session.capacity)) * 100));
    const lifecycle = getSessionLifecycle(session);
    const hosting = isHost(session);
    const joined = isJoined(session);

    const statusBadge = hosting
      ? `<span class="badge badge-orange-solid">Hosting</span>`
      : joined
      ? `<span class="badge badge-green-solid">Joined</span>`
      : getLifecycleBadgeHtml(lifecycle);

    const rosterHtml = session.participants
      .map(
        (p) => `
      <div class="roster-row">
        <div class="roster-row-left">
          <span class="avatar ${p.isHost || p.userId === state.profile.id ? "avatar--accent" : ""}">${escapeHtml(getInitials(p.name))}</span>
          <div style="min-width:0">
            <div class="roster-name">${escapeHtml(p.name)}${p.isHost ? " · Host" : p.userId && p.userId.startsWith("guest-") ? " · Guest" : ""}${p.userId === state.profile.id ? " (You)" : ""}</div>
            <div class="roster-sub">${p.method === "cash" ? "Cash on venue" : p.method === "later" ? "Pay later" : "UPI transfer"}${p.mobile ? ` · <span class="tabular">${escapeHtml(formatPhone(p.mobile))}</span>` : ""}</div>
          </div>
        </div>
        ${getPaymentStatusBadgeHtml(p.paymentStatus)}
      </div>
    `
      )
      .join("");

    return `
      <div class="detail-hero">
        <img src="${sport.image}" alt="${escapeHtml(sport.label)}" />
        <div class="detail-hero-scrim"></div>
        <button type="button" class="MuiButtonBase-root MuiIconButton-root icon-btn detail-hero-back" data-action="go-back" aria-label="Go back">
          ${icon("back")}
        </button>
        <button type="button" class="MuiButtonBase-root MuiIconButton-root icon-btn detail-hero-share" data-action="share-session" data-id="${session.id}" aria-label="Share slot link" title="Share slot link">
          ${icon("share")}
        </button>
        <div class="detail-hero-content">
          <div class="detail-hero-badges">
            <span class="badge badge-dark">${icon(sport.id)}<span>${escapeHtml(sport.label)}</span></span>
            ${statusBadge}
          </div>
          <h1 class="detail-title">${escapeHtml(session.venueName)}</h1>
          <div class="detail-datetime">
            ${icon("calendar")}
            <span>${escapeHtml(formatDateLabel(session.date))} · ${escapeHtml(formatTime12(session.startTime))} – ${escapeHtml(formatTime12(session.endTime))}</span>
          </div>
        </div>
      </div>

      <div class="detail-layout">
        <div class="detail-main">
          <section class="surface-card detail-card">
            <div class="cost-grid">
              <div class="stat-tile">
                <div class="stat-tile-label">Cost per player</div>
                <div class="stat-tile-value stat-tile-value--accent">${formatCurrency(cpp)}</div>
                <div class="stat-tile-sub">${formatCurrency(session.totalCost)} ÷ ${session.capacity}</div>
              </div>
              <div class="stat-tile">
                <div class="stat-tile-label">Total session cost</div>
                <div class="stat-tile-value">${formatCurrency(session.totalCost)}</div>
                <div class="stat-tile-sub">${spotsLeft} spot${spotsLeft === 1 ? "" : "s"} left</div>
              </div>
            </div>
            <div class="capacity-block">
              <div class="capacity-header">
                <span class="capacity-count">${count} / ${session.capacity} players confirmed</span>
                <span class="capacity-spots">${pct}% full</span>
              </div>
              <div class="progress-track">
                <div class="progress-fill" style="width:${pct}%"></div>
              </div>
            </div>
          </section>

          <section class="surface-card detail-card">
            <div class="map-card-header">
              <h2 class="section-heading">${icon("pin")} Venue & Map</h2>
              <div class="map-venue-name">${escapeHtml(session.venueName)}</div>
              <div class="map-venue-address">${escapeHtml(session.venueLocation)}</div>
            </div>
            <div class="triplicane-map-wrap">
              ${triplicaneMapSvg(session.venueName, session.mapX, session.mapY)}
            </div>
            <a class="MuiButtonBase-root MuiButton-root MuiButton-sizeMedium MuiButton-fullWidth MuiButton-outlined MuiButton-outlinedSecondary btn btn-secondary btn-block" href="${buildMapsUrl(session.venueName + " " + session.venueLocation)}" target="_blank" rel="noopener noreferrer">
              ${muiIconSlot("external", "start")}<span class="MuiButton-label">Open in OpenStreetMap</span>
            </a>
          </section>

          <section class="surface-card detail-card">
            <h2 class="section-heading" style="margin-bottom:12px;">Host & Payments</h2>
            <div class="host-card-row">
              <span class="avatar avatar--md avatar--accent">${escapeHtml(getInitials(session.hostName))}</span>
              <div class="host-card-meta">
                <div class="host-card-name">${escapeHtml(session.hostName)}</div>
                <div class="host-card-sub">Aada Va Community Host</div>
              </div>
            </div>
            <div class="payment-mode-pills">
              <span class="badge badge-orange">${icon("upi")}<span>Pay via UPI</span></span>
              ${
                session.allowCash
                  ? `<span class="badge badge-sky">${icon("cash")}<span>Cash Allowed</span></span>`
                  : `<span class="badge badge-muted">UPI Only · No Cash</span>`
              }
            </div>
          </section>

          <section class="surface-card detail-card">
            <h2 class="section-heading">Players Roster <span class="count-pill">${count}</span></h2>
            ${
              (lifecycle === "completed" || lifecycle === "archived") && !hosting && !joined
                ? `<div class="notice-banner" style="margin-top:12px;margin-bottom:4px;"><div class="notice-banner-left">${icon("clock")}<span>Played this game without joining here? Tap <strong>Join & Pay</strong> to record your attendance and pay the host.</span></div></div>`
                : spotsLeft === 0 && !hosting && !joined && lifecycle !== "cancelled"
                ? `<div class="notice-banner" style="margin-top:12px;margin-bottom:4px;"><div class="notice-banner-left">${icon("alert")}<span>No slots available — this session is full.</span></div><button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeSmall MuiButton-outlined MuiButton-outlinedSecondary btn btn-secondary btn-sm" data-nav="explore">Browse</button></div>`
                : ""
            }
            ${
              rosterHtml
                ? `<div class="roster-list">${rosterHtml}</div>`
                : renderEmptyState({
                    iconName: "users",
                    tone: "muted",
                    compact: true,
                    title: "No players yet",
                    desc: "Be the first player to claim a spot for this session.",
                  })
            }
            ${
              joined && !hosting && (lifecycle === "upcoming" || lifecycle === "live")
                ? `<button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeMedium MuiButton-fullWidth MuiButton-soft MuiButton-softError btn btn-danger-soft btn-block detail-leave-btn" data-action="confirm-leave" data-id="${session.id}">${muiIconSlot("logout", "start")}<span class="MuiButton-label">Leave Slot</span></button>`
                : ""
            }
          </section>
        </div>

        <aside class="detail-side">
          <div class="surface-card desktop-action-card">
            <div class="stat-tile-label">Your share</div>
            <div class="stat-tile-value stat-tile-value--accent tabular" style="font-size:30px;">${formatCurrency(cpp)} <span style="font-size:13px;font-weight: 400;color:var(--text-secondary);">/ player</span></div>
            <div class="form-hint tabular">${spotsLeft} of ${session.capacity} spots available · ${session.allowCash ? "UPI or Cash" : "UPI Only"}</div>
            ${renderDetailActionButton(session, true)}
            ${
              joined && !hosting && (lifecycle === "upcoming" || lifecycle === "live")
                ? `<button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeMedium MuiButton-fullWidth MuiButton-soft MuiButton-softError btn btn-danger-soft btn-block" data-action="confirm-leave" data-id="${session.id}">${muiIconSlot("logout", "start")}<span class="MuiButton-label">Leave Slot</span></button>`
                : ""
            }
          </div>
        </aside>
      </div>

      <div class="detail-sticky-bar">
        <div class="sticky-bar-price">
          <span class="sticky-bar-amount">${formatCurrency(cpp)}</span>
          <span class="sticky-bar-label">per player</span>
        </div>
        ${renderDetailActionButton(session, false)}
      </div>
    `;
  }

  /* ========================================================================
     View 3: Host Form — Create & Edit Session
     ======================================================================== */
  /* OpenStreetMap Nominatim live location search (zero API key, no Google API) */
  let osmTimer = null;
  let osmAbort = null;
  let osmResults = [];
  let osmStatus = "idle"; // idle | loading | ready | empty | error

  function latLonToMapCoords(lat, lon) {
    // Softly project Chennai / Triplicane bounding box onto SVG viewBox (420x220)
    const minLon = 80.268, maxLon = 80.285;
    const minLat = 13.050, maxLat = 13.068;
    const nx = (Number(lon) - minLon) / (maxLon - minLon);
    const ny = 1 - (Number(lat) - minLat) / (maxLat - minLat);
    if (!Number.isFinite(nx) || !Number.isFinite(ny)) return { x: 210, y: 110 };
    return {
      x: Math.round(Math.min(300, Math.max(46, 46 + nx * 254))),
      y: Math.round(Math.min(190, Math.max(36, 36 + ny * 154))),
    };
  }

  function renderVenueDropdownList(query) {
    const q = (query || "").trim();
    if (q.length < 2) {
      return `
        <div style="padding:14px 12px;text-align:center;">
          <div style="font-size:13px;font-weight:600;color:var(--text-primary);margin-bottom:3px;">Search with OpenStreetMap</div>
          <div class="form-hint">Type at least 2 characters (e.g., Marina Beach, Chepauk, Mylapore).</div>
        </div>
      `;
    }
    if (osmStatus === "loading") {
      return `
        <div style="padding:16px 12px;text-align:center;">
          <div class="form-hint">Searching OpenStreetMap…</div>
        </div>
      `;
    }
    if (osmStatus === "error") {
      return `
        <div style="padding:14px 12px;text-align:center;">
          <div style="font-size:13px;font-weight:600;color:var(--text-primary);margin-bottom:3px;">Couldn't reach OpenStreetMap</div>
          <div class="form-hint" style="margin-bottom:8px;">Check your connection or keep the address typed above.</div>
          <button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeSmall MuiButton-outlined MuiButton-outlinedSecondary btn btn-secondary btn-sm" data-action="close-venue-dropdown">Use typed address</button>
        </div>
      `;
    }
    if (osmResults.length === 0) {
      return `
        <div style="padding:14px 12px;text-align:center;">
          <div style="font-size:13px;font-weight:600;color:var(--text-primary);margin-bottom:3px;">No locations found</div>
          <div class="form-hint" style="margin-bottom:8px;">Try a broader street or area name, or keep your custom address.</div>
          <button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeSmall MuiButton-outlined MuiButton-outlinedSecondary btn btn-secondary btn-sm" data-action="close-venue-dropdown">Use custom address</button>
        </div>
      `;
    }
    return osmResults
      .map((item, idx) => {
        const shortName = item.name || (item.display_name || "").split(",")[0].trim() || "Location";
        const addr = item.display_name || "";
        return `
      <button type="button" class="venue-option" data-action="select-osm-venue" data-osm-idx="${idx}">
        ${icon("pin")}
        <span>
          <div class="venue-option-name">${escapeHtml(shortName)}</div>
          <div class="venue-option-addr">${escapeHtml(addr)}</div>
        </span>
      </button>
    `;
      })
      .join("");
  }

  function triggerOsmSearch(query) {
    const q = (query || "").trim();
    const listEl = document.getElementById("venue-dropdown-list");
    if (osmTimer) window.clearTimeout(osmTimer);
    if (osmAbort) {
      try { osmAbort.abort(); } catch (err) {}
      osmAbort = null;
    }
    if (q.length < 2) {
      osmStatus = "idle";
      osmResults = [];
      if (listEl) listEl.innerHTML = renderVenueDropdownList(q);
      return;
    }
    osmStatus = "loading";
    if (listEl) listEl.innerHTML = renderVenueDropdownList(q);

    osmTimer = window.setTimeout(async () => {
      osmAbort = new AbortController();
      const params = new URLSearchParams({
        format: "jsonv2",
        limit: "6",
        addressdetails: "1",
        countrycodes: "in",
        viewbox: "80.18,13.15,80.32,12.96",
        q,
      });
      try {
        const res = await fetch("https://nominatim.openstreetmap.org/search?" + params.toString(), {
          signal: osmAbort.signal,
          headers: { Accept: "application/json" },
        });
        if (!res.ok) throw new Error("OSM HTTP " + res.status);
        const data = await res.json();
        osmResults = Array.isArray(data) ? data : [];
        osmStatus = osmResults.length > 0 ? "ready" : "empty";
      } catch (err) {
        if (err && err.name === "AbortError") return;
        osmResults = [];
        osmStatus = "error";
      }
      const targetList = document.getElementById("venue-dropdown-list");
      if (targetList) targetList.innerHTML = renderVenueDropdownList(q);
    }, 320);
  }

  function formatLongDate(isoDate) {
    if (!isoDate) return "";
    const parts = isoDate.split("-").map(Number);
    if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return isoDate;
    const d = new Date(parts[0], parts[1] - 1, parts[2]);
    return d.toLocaleDateString("en-US", {
      month: "long",
      day: "numeric",
      year: "numeric",
    });
  }

  function renderCalendarPopoverHtml(selectedIso) {
    const year = ui.dpYear;
    const month = ui.dpMonth;
    const monthLabel = new Date(year, month, 1).toLocaleDateString("en-US", {
      month: "long",
      year: "numeric",
    });
    const firstDow = new Date(year, month, 1).getDay();
    const todayIso = toIsoDate(new Date());
    const weekdays = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

    const cells = [];
    for (let i = 0; i < 42; i++) {
      const cellDate = new Date(year, month, 1 - firstDow + i);
      const iso = toIsoDate(cellDate);
      const isOutside = cellDate.getMonth() !== month;
      const isToday = iso === todayIso;
      const isSelected = iso === selectedIso;
      const cls = [
        "cal-day",
        isOutside ? "is-outside" : "",
        isToday ? "is-today" : "",
        isSelected ? "is-selected" : "",
      ]
        .filter(Boolean)
        .join(" ");
      cells.push(
        `<button type="button" class="${cls}" data-action="dp-select" data-date="${iso}" aria-label="${escapeHtml(formatLongDate(iso))}" aria-pressed="${isSelected}">${cellDate.getDate()}</button>`
      );
    }

    return `
      <div class="cal-header">
        <button type="button" class="MuiButtonBase-root MuiIconButton-root cal-nav-btn" data-action="dp-prev" aria-label="Previous month">${icon("back")}</button>
        <span class="cal-caption">${escapeHtml(monthLabel)}</span>
        <button type="button" class="MuiButtonBase-root MuiIconButton-root cal-nav-btn" data-action="dp-next" aria-label="Next month">${icon("chevronRight")}</button>
      </div>
      <div class="cal-grid">
        ${weekdays.map((w) => `<span class="cal-weekday">${w}</span>`).join("")}
        ${cells.join("")}
      </div>
      <div class="cal-footer">
        <button type="button" class="cal-foot-btn" data-action="dp-today">Today</button>
        <button type="button" class="cal-foot-btn cal-foot-close" data-action="dp-close">Close</button>
      </div>
    `;
  }

  function refreshDatePopover() {
    const pop = document.getElementById("date-popover");
    const trig = document.getElementById("date-picker-trigger");
    if (!pop || !trig) return;
    const selectedIso = (ui.hostForm && ui.hostForm.date) || "";
    pop.classList.toggle("is-open", ui.datePickerOpen);
    trig.classList.toggle("is-open", ui.datePickerOpen);
    trig.setAttribute("aria-expanded", ui.datePickerOpen ? "true" : "false");
    if (ui.datePickerOpen) {
      pop.innerHTML = renderCalendarPopoverHtml(selectedIso);
    }
  }

  function renderTimeWheelHtml(time24) {
    const { hour12, minute, meridiem } = parseTime24ToParts(time24);
    const hours = Array.from({ length: 12 }, (_, i) => i + 1);
    const mins = [0, 30];
    const mers = ["AM", "PM"];

    return `
      <div class="wheel-labels">
        <span>Hour</span>
        <span>Min</span>
        <span>Period</span>
      </div>
      <div class="wheel-wrapper">
        <div class="wheel-highlight"></div>
        <div class="wheel-col" id="wheel-hour" data-wheel="hour">
          ${hours
            .map(
              (h) =>
                `<button type="button" class="wheel-item ${h === hour12 ? "is-selected" : ""}" data-action="wheel-pick" data-wheel="hour" data-val="${h}">${String(h).padStart(2, "0")}</button>`
            )
            .join("")}
        </div>
        <div class="wheel-col" id="wheel-min" data-wheel="min">
          ${mins
            .map(
              (m) =>
                `<button type="button" class="wheel-item ${m === minute ? "is-selected" : ""}" data-action="wheel-pick" data-wheel="min" data-val="${m}">${String(m).padStart(2, "0")}</button>`
            )
            .join("")}
        </div>
        <div class="wheel-col" id="wheel-mer" data-wheel="mer">
          ${mers
            .map(
              (p) =>
                `<button type="button" class="wheel-item ${p === meridiem ? "is-selected" : ""}" data-action="wheel-pick" data-wheel="mer" data-val="${p}">${p}</button>`
            )
            .join("")}
        </div>
      </div>
      <div class="wheel-footer">
        <span class="wheel-preview" id="wheel-preview">${escapeHtml(formatTime12(time24))}</span>
        <button type="button" class="cal-foot-btn" data-action="tp-close">Done</button>
      </div>
    `;
  }

  function scrollWheelToSelected(colId, smooth = false) {
    const col = document.getElementById(colId);
    if (!col) return;
    const sel = col.querySelector(".wheel-item.is-selected");
    if (!sel) return;
    const targetTop = sel.offsetTop - 72; // 72px top padding centers 36px row in 180px col
    col.scrollTo({ top: Math.max(0, targetTop), behavior: smooth ? "smooth" : "instant" });
  }

  function updateSlotSummaryUi() {
    const d = ui.hostForm;
    if (!d) return;
    const calc = addMinutesToTime24(d.startTime, d.durationMins || 90);
    d.endTime = calc.endTime;
    const endHidden = document.getElementById("host-end-time");
    if (endHidden) endHidden.value = calc.endTime;
    const startHidden = document.getElementById("host-start-time");
    if (startHidden) startHidden.value = d.startTime;
    const trigTxt = document.getElementById("time-trigger-text");
    if (trigTxt) trigTxt.textContent = formatTime12(d.startTime);
    const previewEl = document.getElementById("wheel-preview");
    if (previewEl) previewEl.textContent = formatTime12(d.startTime);
    const summaryEl = document.getElementById("slot-summary");
    if (summaryEl) {
      summaryEl.innerHTML = `${icon("clock")} <span>Slot: <strong>${escapeHtml(formatTime12(d.startTime))} – ${escapeHtml(formatTime12(calc.endTime))}</strong>${calc.nextDay ? " (+1 day)" : ""}</span>`;
    }
  }

  function refreshTimePopover() {
    const pop = document.getElementById("time-popover");
    const trig = document.getElementById("time-picker-trigger");
    if (!pop || !trig) return;
    pop.classList.toggle("is-open", ui.timePickerOpen);
    trig.classList.toggle("is-open", ui.timePickerOpen);
    trig.setAttribute("aria-expanded", ui.timePickerOpen ? "true" : "false");
    if (ui.timePickerOpen) {
      const curTime = (ui.hostForm && ui.hostForm.startTime) || "19:30";
      pop.innerHTML = renderTimeWheelHtml(curTime);
      bindWheelScrollListeners();
      window.requestAnimationFrame(() => {
        scrollWheelToSelected("wheel-hour", false);
        scrollWheelToSelected("wheel-min", false);
        scrollWheelToSelected("wheel-mer", false);
      });
    }
  }

  function bindWheelScrollListeners() {
    ["wheel-hour", "wheel-min", "wheel-mer"].forEach((colId) => {
      const col = document.getElementById(colId);
      if (!col || col.dataset.bound === "1") return;
      col.dataset.bound = "1";
      let timer = null;
      col.addEventListener("scroll", () => {
        window.clearTimeout(timer);
        timer = window.setTimeout(() => {
          if (!ui.hostForm) return;
          const idx = Math.round(col.scrollTop / 36);
          const items = col.querySelectorAll(".wheel-item");
          const clamped = Math.max(0, Math.min(items.length - 1, idx));
          const picked = items[clamped];
          if (!picked) return;
          items.forEach((it, i) => it.classList.toggle("is-selected", i === clamped));
          const parts = parseTime24ToParts(ui.hostForm.startTime);
          const wType = col.getAttribute("data-wheel");
          const val = picked.getAttribute("data-val");
          if (wType === "hour") parts.hour12 = Number(val);
          else if (wType === "min") parts.minute = Number(val);
          else if (wType === "mer") parts.meridiem = val;
          ui.hostForm.startTime = partsToTime24(parts.hour12, parts.minute, parts.meridiem);
          updateSlotSummaryUi();
        }, 70);
      });
    });
  }

  function renderHostForm() {
    if (ui.editingSessionId && !getSessionById(ui.editingSessionId)) {
      return `
        <div class="page-pad">
          ${renderEmptyState({
            iconName: "alert",
            tone: "warning",
            title: "Session not found",
            desc: "The game you tried to edit couldn't be loaded or was removed.",
            actionsHtml: `
              <button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeMedium MuiButton-outlined MuiButton-outlinedSecondary btn btn-secondary" data-nav="my-sessions">My Sessions</button>
              <button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeMedium MuiButton-contained MuiButton-containedPrimary btn btn-primary" data-nav="host">Create New Session</button>
            `,
          })}
        </div>
      `;
    }
    if (!ui.hostForm) ui.hostForm = createEmptyHostDraft(null);
    const d = ui.hostForm;
    const isEditing = Boolean(ui.editingSessionId);
    if (!isEditing) autofillHostDraftFromProfile(d);
    if (!ui.hostFormSnapshot) ui.hostFormSnapshot = getHostFormComparableSnapshot(d);
    const errs = d.errors || {};
    const costNum = Math.max(0, Number(d.totalCost) || 0);
    const rawCap = Number(d.capacity);
    const calcCap = Number.isFinite(rawCap) && rawCap >= 2 ? Math.min(40, rawCap) : 2;
    const displayCap = d.capacity === "" || Number.isNaN(rawCap) ? "" : rawCap;
    const perPerson = costNum > 0 ? Math.round(costNum / calcCap) : 0;

    const qrBlock = d.qrDataUrl
      ? `
      <div class="qr-preview-row">
        <img src="${d.qrDataUrl}" alt="Uploaded UPI QR code preview" class="qr-thumb" />
        <div style="flex:1;min-width:0">
          <div style="font-size:13px;font-weight:600;margin-bottom:6px;">Custom QR Ready</div>
          <div class="qr-upload-actions">
            <label class="MuiButtonBase-root MuiButton-root MuiButton-sizeSmall MuiButton-outlined MuiButton-outlinedSecondary btn btn-secondary btn-sm" style="cursor:pointer">
              ${muiIconSlot("upload", "start")}<span class="MuiButton-label">Replace</span>
              <input type="file" accept="image/*" id="qr-file-input" class="sr-only" />
            </label>
            <button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeSmall MuiButton-soft MuiButton-softError btn btn-danger-soft btn-sm" data-action="confirm-remove-qr">
              ${muiIconSlot("trash", "start")}<span class="MuiButton-label">Remove</span>
            </button>
          </div>
        </div>
      </div>
    `
      : `
      <div class="qr-upload-actions" style="align-items:center;justify-content:space-between;">
        <div class="form-hint">Optional — upload your UPI QR image, or we'll generate a crisp Aada Va QR automatically.</div>
        <label class="MuiButtonBase-root MuiButton-root MuiButton-sizeSmall MuiButton-outlined MuiButton-outlinedSecondary btn btn-secondary btn-sm" style="cursor:pointer">
          ${muiIconSlot("upload", "start")}<span class="MuiButton-label">Upload QR</span>
          <input type="file" accept="image/*" id="qr-file-input" class="sr-only" />
        </label>
      </div>
    `;

    return `
      <div class="page-pad">
        ${
          isEditing
            ? `
          <div class="page-header-with-back">
            <button type="button" class="MuiButtonBase-root MuiIconButton-root icon-btn" data-action="cancel-edit" aria-label="Back">${icon("back")}</button>
            <div>
              <h1 class="page-title" style="font-size:24px;">Edit Session</h1>
              <p class="form-hint">Existing players and payment statuses are preserved.</p>
            </div>
          </div>
        `
            : `
          <div class="page-header">
            <div>
              <h1 class="page-title">Host a Game</h1>
              <p class="page-subtitle">Set the turf, time, and cost split. Players can join right away.</p>
            </div>
          </div>
        `
        }

        <form id="host-session-form" class="host-form" novalidate>
          ${
            !isEditing
              ? `
          <!-- Multi-App Booking Link Import -->
          <section class="surface-card form-section turftown-card">
            <div class="turftown-head">
              <label for="host-turftown-url" class="form-label">Import from Booking Link</label>
              <span class="help-tip-wrap" id="import-help-wrap">
                <button type="button" class="help-tip-btn" data-action="toggle-import-help" aria-label="How link import works" aria-expanded="false">
                  ${icon("help")}
                </button>
                <div class="help-tip-popover" role="tooltip">
                  Paste a public game link from <strong>Turf Town</strong>, <strong>Playo</strong>, <strong>PlaySpots</strong>, or other booking apps. We automatically fill in the sport, venue, date, time, cost, and spots — just review anything left blank before posting.
                </div>
              </span>
            </div>
            <div class="import-input-wrap">
              <span class="import-input-icon">${icon("link")}</span>
              <input
                type="url"
                id="host-turftown-url"
                class="form-input"
                placeholder="Paste link from Turf Town, Playo, PlaySpots..."
                value="${escapeHtml(d.turfTownUrl || "")}"
                autocomplete="off"
              />
            </div>
            <div class="form-hint turftown-hint ${d.turfTownStatus === "success" ? "is-success" : d.turfTownStatus === "warning" ? "is-warning" : d.turfTownStatus === "loading" ? "is-loading" : d.turfTownStatus === "error" ? "is-error" : ""}" id="turftown-hint" style="margin-top:8px;">${escapeHtml(d.turfTownMessage || "Paste any booking link and the form fills in automatically.")}</div>
            <div class="import-apps-row" aria-label="Supported apps">
              <span class="import-app-pill">Turf Town</span>
              <span class="import-app-pill">Playo</span>
              <span class="import-app-pill">PlaySpots</span>
              <span class="import-app-pill">Hudle & more</span>
            </div>
          </section>

          <div class="form-or-divider">or enter manually</div>
          `
              : ""
          }

          <!-- Sport Selection -->
          <section class="surface-card form-section">
            <div class="form-label" style="margin-bottom:10px;">Select Sport<span class="required-star">*</span></div>
            <div class="sport-picker-grid">
              ${SPORT_ORDER.map(
                (id) => `
                <button type="button" class="sport-option ${d.sport === id ? "is-selected" : ""}" data-action="pick-sport" data-sport="${id}">
                  ${icon(id)}
                  <span>${SPORTS[id].label}</span>
                </button>
              `
              ).join("")}
            </div>
          </section>

          <!-- Venue Details -->
          <section class="surface-card form-section">
            <h2 class="form-section-title">${icon("pin")} Venue Details</h2>

            <div class="form-group">
              <label for="host-venue-name" class="form-label">Venue Name<span class="required-star">*</span></label>
              <input type="text" id="host-venue-name" class="form-input ${errs.venueName ? "is-invalid" : ""}" placeholder="Please enter venue name here" value="${escapeHtml(d.venueName)}" />
              <div class="form-error ${errs.venueName ? "is-visible" : ""}" id="err-venueName">${escapeHtml(errs.venueName || "")}</div>
            </div>

            <div class="form-group">
              <label for="host-venue-location" class="form-label">Venue Location<span class="required-star">*</span></label>
              <div class="venue-combo" id="venue-combo">
                <input
                  type="text"
                  id="host-venue-location"
                  class="form-input ${errs.venueLocation ? "is-invalid" : ""}"
                  placeholder="Search place, street, or turf..."
                  value="${escapeHtml(d.venueLocation)}"
                  autocomplete="off"
                />
                <div class="venue-dropdown ${ui.venueDropdownOpen ? "is-open" : ""}" id="venue-dropdown" role="listbox">
                  <div class="venue-dropdown-header">
                    <span class="venue-dropdown-title">OpenStreetMap Results</span>
                    <button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeSmall dropdown-close-pill" data-action="close-venue-dropdown" aria-label="Close venue suggestions">
                      <span class="MuiButton-label">Close</span>
                      ${muiIconSlot("close", "end")}
                    </button>
                  </div>
                  <div class="venue-dropdown-list" id="venue-dropdown-list">
                    ${renderVenueDropdownList(d.venueLocation)}
                  </div>
                </div>
              </div>
              <a
                id="verify-maps-link"
                class="MuiButtonBase-root MuiButton-root MuiButton-text verify-maps-link"
                href="${d.lat && d.lon ? `https://www.openstreetmap.org/?mlat=${encodeURIComponent(d.lat)}&mlon=${encodeURIComponent(d.lon)}#map=17/${encodeURIComponent(d.lat)}/${encodeURIComponent(d.lon)}` : buildMapsUrl((d.venueName ? d.venueName + " " : "") + (d.venueLocation || "Triplicane Chennai"))}"
                target="_blank"
                rel="noopener noreferrer"
              >
                ${muiIconSlot("external", "start")}<span class="MuiButton-label">View on OpenStreetMap</span>
              </a>
              <div class="form-error ${errs.venueLocation ? "is-visible" : ""}" id="err-venueLocation">${escapeHtml(errs.venueLocation || "")}</div>
            </div>
          </section>

          <!-- Schedule -->
          <section class="surface-card form-section">
            <h2 class="form-section-title">${icon("calendar")} Date & Time</h2>

            <div class="form-group">
              <label for="date-picker-trigger" class="form-label">Date<span class="required-star">*</span></label>
              <div class="date-picker-wrap" id="date-picker-wrap">
                <input type="hidden" id="host-date" value="${escapeHtml(d.date)}" />
                <button
                  type="button"
                  id="date-picker-trigger"
                  class="date-trigger ${errs.date ? "is-invalid" : ""} ${ui.datePickerOpen ? "is-open" : ""}"
                  data-action="toggle-date-picker"
                  aria-haspopup="dialog"
                  aria-expanded="${ui.datePickerOpen ? "true" : "false"}"
                >
                  <span class="date-trigger-text ${d.date ? "" : "is-placeholder"}" id="date-trigger-text">${escapeHtml(d.date ? formatLongDate(d.date) : "Pick a date")}</span>
                  ${icon("calendar")}
                </button>
                <div class="date-popover ${ui.datePickerOpen ? "is-open" : ""}" id="date-popover" role="dialog" aria-label="Choose session date">
                  ${ui.datePickerOpen ? renderCalendarPopoverHtml(d.date) : ""}
                </div>
              </div>
              <div class="form-error ${errs.date ? "is-visible" : ""}" id="err-date">${escapeHtml(errs.date || "")}</div>
            </div>

            <div class="form-group">
              <label for="time-picker-trigger" class="form-label">Start Time<span class="required-star">*</span></label>
              <div class="time-picker-wrap" id="time-picker-wrap">
                <input type="hidden" id="host-start-time" value="${escapeHtml(d.startTime)}" />
                <input type="hidden" id="host-end-time" value="${escapeHtml(d.endTime)}" />
                <button
                  type="button"
                  id="time-picker-trigger"
                  class="date-trigger ${errs.startTime ? "is-invalid" : ""} ${ui.timePickerOpen ? "is-open" : ""}"
                  data-action="toggle-time-picker"
                  aria-haspopup="dialog"
                  aria-expanded="${ui.timePickerOpen ? "true" : "false"}"
                >
                  <span class="date-trigger-text" id="time-trigger-text">${escapeHtml(formatTime12(d.startTime))}</span>
                  ${icon("clock")}
                </button>
                <div class="time-popover ${ui.timePickerOpen ? "is-open" : ""}" id="time-popover" role="dialog" aria-label="Choose start time">
                  ${ui.timePickerOpen ? renderTimeWheelHtml(d.startTime) : ""}
                </div>
              </div>
              <div class="form-error ${errs.startTime ? "is-visible" : ""}" id="err-startTime">${escapeHtml(errs.startTime || "")}</div>
            </div>

            <div class="form-group" style="margin-bottom:0">
              <span class="form-label">Duration<span class="required-star">*</span></span>
              <div class="duration-grid" role="group" aria-label="Session duration">
                ${[
                  { mins: 60, label: "1 hr" },
                  { mins: 90, label: "1.5 hrs" },
                  { mins: 120, label: "2 hrs" },
                ]
                  .map(
                    (opt) =>
                      `<button type="button" class="duration-pill ${(Number(d.durationMins) || 90) === opt.mins ? "is-selected" : ""}" data-action="pick-duration" data-mins="${opt.mins}">${opt.label}</button>`
                  )
                  .join("")}
              </div>
              ${(() => {
                const slot = addMinutesToTime24(d.startTime, d.durationMins || 90);
                return `<div class="slot-summary" id="slot-summary">${icon("clock")} <span>Slot: <strong>${escapeHtml(formatTime12(d.startTime))} – ${escapeHtml(formatTime12(slot.endTime))}</strong>${slot.nextDay ? " (+1 day)" : ""}</span></div>`;
              })()}
            </div>
          </section>

          <!-- Cost & Capacity -->
          <section class="surface-card form-section">
            <h2 class="form-section-title">Cost & Capacity</h2>
            <div class="form-row-2" style="margin-bottom:12px;">
              <div class="form-group" style="margin-bottom:0">
                <label for="host-total-cost" class="form-label">Total Session Cost (₹)<span class="required-star">*</span></label>
                <input type="number" id="host-total-cost" class="form-input tabular ${errs.totalCost ? "is-invalid" : ""}" min="1" step="10" inputmode="numeric" placeholder="Enter total cost" value="${escapeHtml(d.totalCost)}" />
                <div class="form-error ${errs.totalCost ? "is-visible" : ""}" id="err-totalCost">${escapeHtml(errs.totalCost || "")}</div>
              </div>
              <div class="form-group" style="margin-bottom:0">
                <label for="host-capacity" class="form-label">Max Participants<span class="required-star">*</span></label>
                <div class="stepper">
                  <button type="button" class="stepper-btn" data-action="cap-dec" aria-label="Decrease participants">−</button>
                  <input type="number" id="host-capacity" class="stepper-value" min="2" max="40" inputmode="numeric" value="${escapeHtml(displayCap)}" />
                  <button type="button" class="stepper-btn" data-action="cap-inc" aria-label="Increase participants">+</button>
                </div>
                <div class="form-error ${errs.capacity ? "is-visible" : ""}" id="err-capacity">${escapeHtml(errs.capacity || "")}</div>
              </div>
            </div>

            <div class="calc-banner">
              <div>
                <div class="calc-label">Cost per person</div>
                <div class="calc-formula" id="calc-formula">${formatCurrency(costNum)} ÷ ${calcCap} players</div>
              </div>
              <div class="calc-amount" id="calc-amount">${formatCurrency(perPerson)}</div>
            </div>
          </section>

          <!-- Payment Configuration -->
          <section class="surface-card form-section">
            <h2 class="form-section-title">${icon("upi")} Payment Configuration</h2>

            <div class="toggle-row" style="margin-bottom:14px;padding-bottom:12px;border-bottom:1px solid var(--border);">
              <div class="toggle-info">
                <span class="toggle-title">Allow Cash Payment</span>
                <span class="toggle-desc">Let players opt to pay cash at the venue</span>
              </div>
              <label class="switch">
                <input type="checkbox" id="host-allow-cash" ${d.allowCash ? "checked" : ""} />
                <span class="switch-slider"></span>
              </label>
            </div>

            <div class="form-hint" style="margin-bottom:12px;">
              Provide at least one UPI option so players can pay<span class="required-star">*</span>
            </div>

            <div class="form-group">
              <label for="host-upi-id" class="form-label">UPI ID</label>
              <input type="text" id="host-upi-id" class="form-input ${errs.payment ? "is-invalid" : ""}" placeholder="Please enter UPI ID here" value="${escapeHtml(d.upiId)}" />
            </div>

            <div class="form-group">
              <label for="host-upi-mobile" class="form-label">UPI-linked Mobile Number</label>
              <input type="tel" id="host-upi-mobile" class="form-input tabular ${errs.payment ? "is-invalid" : ""}" placeholder="Please enter UPI-linked mobile number" value="${escapeHtml(d.upiMobile)}" />
            </div>

            <div class="form-group">
              <div class="form-label">UPI QR Code</div>
              <div class="qr-upload-box" style="${errs.payment ? "border-color:var(--red);" : ""}">${qrBlock}</div>
            </div>

            <div class="form-error ${errs.payment ? "is-visible" : ""}" id="err-payment">${escapeHtml(errs.payment || "")}</div>
          </section>

          <button type="submit" class="MuiButtonBase-root MuiButton-root MuiButton-sizeLarge MuiButton-fullWidth MuiButton-contained MuiButton-containedPrimary btn btn-primary btn-lg btn-block">
            ${isEditing ? "Save Changes" : "Create Session"}
          </button>
        </form>
      </div>
    `;
  }

  function updateCalcBannerLive() {
    const d = ui.hostForm;
    if (!d) return;
    const costNum = Math.max(0, Number(d.totalCost) || 0);
    const capNum = Math.max(2, Math.min(40, Number(d.capacity) || 2));
    const formulaEl = document.getElementById("calc-formula");
    const amountEl = document.getElementById("calc-amount");
    if (formulaEl) formulaEl.textContent = `${formatCurrency(costNum)} ÷ ${capNum} players`;
    if (amountEl) amountEl.textContent = formatCurrency(costNum > 0 ? Math.round(costNum / capNum) : 0);
  }

  function updateVerifyMapsLink() {
    const d = ui.hostForm;
    const link = document.getElementById("verify-maps-link");
    if (!d || !link) return;
    if (d.lat && d.lon) {
      link.href = `https://www.openstreetmap.org/?mlat=${encodeURIComponent(d.lat)}&mlon=${encodeURIComponent(d.lon)}#map=17/${encodeURIComponent(d.lat)}/${encodeURIComponent(d.lon)}`;
    } else {
      link.href = buildMapsUrl((d.venueName ? d.venueName + " " : "") + (d.venueLocation || "Triplicane Chennai"));
    }
  }

  function validateHostForm(d) {
    const errors = {};
    if (!d.sport || !SPORTS[d.sport]) errors.sport = "Select a sport.";
    if (!d.venueName.trim()) errors.venueName = "Venue name is required.";
    if (!d.venueLocation.trim()) errors.venueLocation = "Venue location is required.";
    if (!d.date) errors.date = "Date is required.";
    if (!d.startTime) errors.startTime = "Start time is required.";
    if (!d.durationMins || Number(d.durationMins) <= 0) {
      d.durationMins = 90;
    }
    d.endTime = addMinutesToTime24(d.startTime, d.durationMins).endTime;
    const cost = Number(d.totalCost);
    if (!Number.isFinite(cost) || cost <= 0) {
      errors.totalCost = "Enter a valid cost greater than ₹0.";
    }
    const cap = Number(d.capacity);
    if (!Number.isInteger(cap) || cap < 2 || cap > 40) {
      errors.capacity = "Capacity must be between 2 and 40.";
    }
    const hasUpi = Boolean(d.upiId.trim() || d.upiMobile.trim() || d.qrDataUrl);
    if (!hasUpi) {
      errors.payment = "Please add at least one UPI option (UPI ID, UPI-linked mobile number, or QR code) so players can pay.";
    }
    return errors;
  }

  /* ========================================================================
     View 4: My Sessions Screen
     ======================================================================== */
  function renderMySessionCard(session, isPreviousSection) {
    const sport = SPORTS[session.sport] || SPORTS.football;
    const hosting = isHost(session);
    const cpp = getCostPerPlayer(session);
    const lifecycle = getSessionLifecycle(session);
    const count = session.participants.length;

    let actionRowHtml = "";
    if (hosting) {
      if (lifecycle === "upcoming" || lifecycle === "live") {
        // STRICT 3 buttons on exact same horizontal line: Manage | Edit | Cancel
        actionRowHtml = `
          <div class="action-row-3">
            <button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeMedium MuiButton-soft MuiButton-softPrimary btn btn-accent-soft" data-action="open-manage" data-id="${session.id}">${muiIconSlot("settings", "start")}<span class="MuiButton-label">Manage</span></button>
            <button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeMedium MuiButton-outlined MuiButton-outlinedSecondary btn btn-secondary" data-action="edit-session" data-id="${session.id}">${muiIconSlot("edit", "start")}<span class="MuiButton-label">Edit</span></button>
            <button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeMedium MuiButton-soft MuiButton-softError btn btn-danger-soft" data-action="confirm-cancel" data-id="${session.id}">${muiIconSlot("close", "start")}<span class="MuiButton-label">Cancel</span></button>
          </div>
        `;
      } else if (lifecycle === "completed") {
        // STRICT 2 buttons on exact same horizontal line: Edit | Close
        actionRowHtml = `
          <div class="action-row-2">
            <button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeMedium MuiButton-outlined MuiButton-outlinedSecondary btn btn-secondary" data-action="edit-session" data-id="${session.id}">${muiIconSlot("edit", "start")}<span class="MuiButton-label">Edit</span></button>
            <button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeMedium MuiButton-soft MuiButton-softPrimary btn btn-accent-soft" data-action="confirm-close" data-id="${session.id}">${muiIconSlot("check", "start")}<span class="MuiButton-label">Close</span></button>
          </div>
        `;
      } else {
        // Archived or Cancelled: Review Payments | Details
        actionRowHtml = `
          <div class="action-row-2">
            <button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeMedium MuiButton-soft MuiButton-softPrimary btn btn-accent-soft" data-action="open-manage" data-id="${session.id}">${muiIconSlot("upi", "start")}<span class="MuiButton-label">Review Payments</span></button>
            <button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeMedium MuiButton-outlined MuiButton-outlinedSecondary btn btn-secondary" data-action="open-detail" data-id="${session.id}" data-back="my-sessions">${muiIconSlot("eye", "start")}<span class="MuiButton-label">Details</span></button>
          </div>
        `;
      }
    } else {
      const me = getMyParticipant(session);
      const needsPayment = Boolean(me && me.paymentStatus !== "paid");
      const canLeave = lifecycle === "upcoming" || lifecycle === "live";
      if (canLeave) {
        actionRowHtml = `
          <div class="action-row-3">
            ${
              needsPayment
                ? `<button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeMedium MuiButton-contained MuiButton-containedPrimary btn btn-primary" data-action="open-pay" data-id="${session.id}">${muiIconSlot("upi", "start")}<span class="MuiButton-label">Pay Now</span></button>`
                : `<button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeMedium MuiButton-soft MuiButton-softSuccess btn btn-green-soft" data-action="open-pass" data-id="${session.id}">${muiIconSlot("check", "start")}<span class="MuiButton-label">Pass</span></button>`
            }
            <button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeMedium MuiButton-outlined MuiButton-outlinedSecondary btn btn-secondary" data-action="open-detail" data-id="${session.id}" data-back="my-sessions">${muiIconSlot("eye", "start")}<span class="MuiButton-label">Details</span></button>
            <button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeMedium MuiButton-soft MuiButton-softError btn btn-danger-soft" data-action="confirm-leave" data-id="${session.id}">${muiIconSlot("logout", "start")}<span class="MuiButton-label">Leave</span></button>
          </div>
        `;
      } else {
        actionRowHtml = `
          <div class="action-row-2">
            ${
              needsPayment
                ? `<button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeMedium MuiButton-contained MuiButton-containedPrimary btn btn-primary" data-action="open-pay" data-id="${session.id}">${muiIconSlot("upi", "start")}<span class="MuiButton-label">Pay Now</span></button>`
                : `<button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeMedium MuiButton-soft MuiButton-softSuccess btn btn-green-soft" data-action="open-pass" data-id="${session.id}">${muiIconSlot("check", "start")}<span class="MuiButton-label">View Pass</span></button>`
            }
            <button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeMedium MuiButton-outlined MuiButton-outlinedSecondary btn btn-secondary" data-action="open-detail" data-id="${session.id}" data-back="my-sessions">${muiIconSlot("eye", "start")}<span class="MuiButton-label">View Details</span></button>
          </div>
        `;
      }
    }

    const roleBadge = hosting
      ? `<span class="badge badge-orange">Hosting</span>`
      : `<span class="badge badge-green">Joined</span>`;

    const stateBadge = isPreviousSection ? getLifecycleBadgeHtml(lifecycle) : lifecycle === "live" ? getLifecycleBadgeHtml("live") : "";

    return `
      <article class="surface-card my-session-card my-session-card--clickable" data-action="open-detail" data-id="${session.id}" data-back="my-sessions">
        <div class="my-session-top">
          <div class="my-session-thumb">
            <img src="${sport.image}" alt="${escapeHtml(sport.label)}" />
          </div>
          <div class="my-session-info">
            <div class="my-session-badges">
              ${roleBadge}
              <span class="badge badge-muted">${escapeHtml(sport.label)}</span>
              ${stateBadge}
            </div>
            <div class="my-session-title">${escapeHtml(session.venueName)}</div>
            <div class="my-session-meta">
              <div class="my-session-meta-row">
                ${icon("calendar")}
                <span>${escapeHtml(formatDateLabel(session.date))} · ${escapeHtml(formatTime12(session.startTime))} · ${escapeHtml((session.venueLocation || "").split(",")[0].trim() || "Triplicane")}</span>
              </div>
              <div class="my-session-meta-row">
                ${icon("users")}
                <span>${count}/${session.capacity} players · ${formatCurrency(cpp)}/ea</span>
              </div>
            </div>
          </div>
        </div>
        ${actionRowHtml}
      </article>
    `;
  }

  function renderMySessions() {
    const mine = state.sessions.filter((s) => isHost(s) || isJoined(s));
    const upcoming = mine
      .filter((s) => !isSessionPrevious(s))
      .sort((a, b) => (a.date + a.startTime).localeCompare(b.date + b.startTime));
    const previous = mine
      .filter((s) => isSessionPrevious(s))
      .sort((a, b) => (b.date + b.startTime).localeCompare(a.date + a.startTime));

    const upcomingHtml =
      upcoming.length > 0
        ? `<div class="session-grid">${upcoming.map((s) => renderMySessionCard(s, false)).join("")}</div>`
        : `
      <div class="empty-state">
        <div class="empty-state-icon">${icon("sessions")}</div>
        <h3>No upcoming sessions</h3>
        <p>Join a local game on Explore or host your own match.</p>
        <div class="empty-state-actions">
          <button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeMedium MuiButton-outlined MuiButton-outlinedSecondary btn btn-secondary" data-nav="explore">Explore Games</button>
          <button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeMedium MuiButton-contained MuiButton-containedPrimary btn btn-primary" data-nav="host">Host a Session</button>
        </div>
      </div>
    `;

    const previousInner =
      previous.length > 0
        ? previous.map((s) => renderMySessionCard(s, true)).join("")
        : renderEmptyState({
            iconName: "calendar",
            tone: "muted",
            compact: true,
            title: "No previous sessions",
            desc: "Completed, archived, or cancelled games will appear here automatically.",
          });

    return `
      <div class="page-pad">
        ${renderOfflineBanner()}
        <div class="page-header">
          <div>
            <h1 class="page-title">My Sessions</h1>
            <p class="page-subtitle">Manage the games you host and keep track of spots you've joined.</p>
          </div>
        </div>

        <section class="my-sessions-section">
          <h2 class="section-heading" style="margin-bottom:12px;">
            Upcoming Sessions <span class="count-pill">${upcoming.length}</span>
          </h2>
          ${upcomingHtml}
        </section>

        <section class="surface-card accordion-card">
          <button
            type="button"
            class="accordion-trigger"
            data-action="toggle-prev-accordion"
            aria-expanded="${ui.prevExpanded ? "true" : "false"}"
            aria-controls="prev-sessions-panel"
          >
            <span class="accordion-trigger-left">
              <span>Previous Sessions</span>
              <span class="count-pill">${previous.length}</span>
            </span>
            <span class="accordion-chevron">${icon("chevronDown")}</span>
          </button>
          <div class="accordion-panel ${ui.prevExpanded ? "is-open" : ""}" id="prev-sessions-panel">
            <div class="accordion-panel-inner">
              <div class="accordion-list">
                ${previousInner}
              </div>
            </div>
          </div>
        </section>
      </div>
    `;
  }

  /* ========================================================================
     View 5: Host Session Management View
     ======================================================================== */
  function renderManage() {
    const session = getSessionById(ui.activeSessionId);
    if (!session) {
      return `
        <div class="page-pad">
          ${renderOfflineBanner()}
          ${renderEmptyState({
            iconName: "alert",
            tone: "warning",
            title: "Couldn't load management view",
            desc: "This hosted session may have been removed or failed to load from storage.",
            actionsHtml: `
              <button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeMedium MuiButton-outlined MuiButton-outlinedSecondary btn btn-secondary" data-nav="my-sessions">Back to My Sessions</button>
              <button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeMedium MuiButton-contained MuiButton-containedPrimary btn btn-primary" data-nav="host">Host New Game</button>
            `,
          })}
        </div>
      `;
    }
    const lifecycle = getSessionLifecycle(session);
    const stats = getHostStats(session);
    const denom = Math.max(1, stats.totalPlayers);
    const paidPct = (stats.paidCount / denom) * 100;
    const cashPct = (stats.cashCount / denom) * 100;
    const pendingPct = (stats.pendingCount / denom) * 100;

    let overviewActions = "";
    if (lifecycle === "upcoming" || lifecycle === "live") {
      overviewActions = `
        <div class="action-row-2">
          <button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeMedium MuiButton-outlined MuiButton-outlinedSecondary btn btn-secondary" data-action="edit-session" data-id="${session.id}">${muiIconSlot("edit", "start")}<span class="MuiButton-label">Edit</span></button>
          <button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeMedium MuiButton-soft MuiButton-softError btn btn-danger-soft" data-action="confirm-cancel" data-id="${session.id}">${muiIconSlot("close", "start")}<span class="MuiButton-label">Cancel</span></button>
        </div>
      `;
    } else if (lifecycle === "completed") {
      overviewActions = `
        <div class="action-row-2">
          <button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeMedium MuiButton-outlined MuiButton-outlinedSecondary btn btn-secondary" data-action="edit-session" data-id="${session.id}">${muiIconSlot("edit", "start")}<span class="MuiButton-label">Edit</span></button>
          <button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeMedium MuiButton-soft MuiButton-softPrimary btn btn-accent-soft" data-action="confirm-close" data-id="${session.id}">${muiIconSlot("check", "start")}<span class="MuiButton-label">Close</span></button>
        </div>
      `;
    } else {
      overviewActions = `
        <button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeMedium MuiButton-fullWidth MuiButton-outlined MuiButton-outlinedSecondary btn btn-secondary btn-block" data-action="open-detail" data-id="${session.id}" data-back="manage">${muiIconSlot("eye", "start")}<span class="MuiButton-label">View Public Details</span></button>
      `;
    }

    const filteredRoster = session.participants.filter(
      (p) => ui.manageFilter === "all" || p.paymentStatus === ui.manageFilter
    );

    const filterChips = [
      { id: "all", label: "All", count: stats.totalPlayers },
      { id: "paid", label: "Paid", count: stats.paidCount },
      { id: "pending", label: "Pending", count: stats.pendingCount },
      { id: "cash", label: "Cash", count: stats.cashCount },
    ]
      .map(
        (c) => `
      <button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeSmall filter-chip ${ui.manageFilter === c.id ? "is-active" : ""}" data-action="manage-filter" data-filter="${c.id}">
        <span>${c.label}</span>
        <span class="chip-count">${c.count}</span>
      </button>
    `
      )
      .join("");

    const rosterRows =
      filteredRoster.length > 0
        ? filteredRoster
            .map(
              (p) => `
        <div class="manage-roster-row">
          <div class="manage-roster-head">
            <div class="roster-row-left">
              <span class="avatar ${p.isHost ? "avatar--accent" : ""}">${escapeHtml(getInitials(p.name))}</span>
              <div style="min-width:0">
                <div class="roster-name">${escapeHtml(p.name)}${p.isHost ? " · Host" : p.userId && p.userId.startsWith("guest-") ? " · Guest" : ""}</div>
                <div class="roster-sub tabular">${formatCurrency(stats.cpp)} · ${p.method === "cash" ? "Selected Cash" : p.method === "later" ? "Pay Later" : "Selected UPI"}</div>
                ${p.mobile ? `<a class="roster-phone" href="tel:${escapeHtml(normalizeDigits(p.mobile))}">${escapeHtml(formatPhone(p.mobile))}</a>` : ""}
              </div>
            </div>
            ${
              !p.isHost
                ? `<button type="button" class="MuiButtonBase-root MuiIconButton-root roster-remove-btn" data-action="confirm-remove-participant" data-id="${session.id}" data-pid="${p.id}" aria-label="Remove ${escapeHtml(p.name)}" title="Remove player">${icon("trash")}</button>`
                : ""
            }
          </div>
          <div class="status-seg" role="group" aria-label="Payment status for ${escapeHtml(p.name)}">
            <button type="button" class="seg-btn ${p.paymentStatus === "paid" ? "is-active--paid" : ""}" data-action="set-pay-status" data-id="${session.id}" data-pid="${p.id}" data-status="paid">Paid</button>
            <button type="button" class="seg-btn ${p.paymentStatus === "pending" ? "is-active--pending" : ""}" data-action="set-pay-status" data-id="${session.id}" data-pid="${p.id}" data-status="pending">Pending</button>
            <button type="button" class="seg-btn ${p.paymentStatus === "cash" ? "is-active--cash" : ""}" data-action="set-pay-status" data-id="${session.id}" data-pid="${p.id}" data-status="cash">Cash</button>
          </div>
        </div>
      `
            )
            .join("")
        : session.participants.length === 0
        ? renderEmptyState({
            iconName: "users",
            tone: "muted",
            compact: true,
            title: "No players joined yet",
            desc: "Share your game link or venue details so players can claim a spot.",
            actionsHtml: `<button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeSmall MuiButton-outlined MuiButton-outlinedSecondary btn btn-secondary btn-sm" data-action="open-detail" data-id="${session.id}" data-back="manage">${muiIconSlot("eye", "start")}<span class="MuiButton-label">View Public Details</span></button>`,
          })
        : renderEmptyState({
            iconName: "search",
            tone: "muted",
            compact: true,
            title: `No ${ui.manageFilter} players`,
            desc: "Try switching the status filter to see everyone on the roster.",
            actionsHtml: `<button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeSmall MuiButton-outlined MuiButton-outlinedSecondary btn btn-secondary btn-sm" data-action="manage-filter" data-filter="all">Show All Players</button>`,
          });

    return `
      <div class="page-pad">
        <div class="page-header-with-back">
          <button type="button" class="MuiButtonBase-root MuiIconButton-root icon-btn" data-action="go-manage-back" aria-label="Back to My Sessions">${icon("back")}</button>
          <div style="flex:1;min-width:0">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:4px;">
              ${getLifecycleBadgeHtml(lifecycle)}
              <span class="badge badge-muted">${escapeHtml((SPORTS[session.sport] || SPORTS.football).label)}</span>
            </div>
            <h1 class="page-title" style="font-size:22px;">${escapeHtml(session.venueName)}</h1>
            <div class="form-hint tabular" style="margin-top:2px;">${escapeHtml(formatDateLabel(session.date))} · ${escapeHtml(formatTime12(session.startTime))} – ${escapeHtml(formatTime12(session.endTime))}</div>
          </div>
        </div>

        <div class="manage-layout">
          <section class="surface-card manage-overview">
            <div class="cost-grid" style="margin-bottom:0">
              <div class="stat-tile">
                <div class="stat-tile-label">Total Collected</div>
                <div class="stat-tile-value stat-tile-value--green">${formatCurrency(stats.collected)}</div>
                <div class="stat-tile-sub">${stats.paidCount} paid player${stats.paidCount === 1 ? "" : "s"}</div>
              </div>
              <div class="stat-tile">
                <div class="stat-tile-label">Outstanding</div>
                <div class="stat-tile-value stat-tile-value--amber">${formatCurrency(stats.outstanding)}</div>
                <div class="stat-tile-sub">${stats.pendingCount + stats.cashCount} awaiting</div>
              </div>
            </div>

            <div class="stat-tile" style="display:flex;align-items:center;justify-content:space-between;gap:12px;">
              <div style="min-width:0;">
                <div class="stat-tile-label" style="margin-bottom:2px;">Left for Slot Total</div>
                <div class="stat-tile-sub">${
                  stats.slotRemaining === 0
                    ? `Slot total of ${formatCurrency(stats.totalCost)} reached`
                    : `of ${formatCurrency(stats.totalCost)} total · ${stats.openSpots} open spot${stats.openSpots === 1 ? "" : "s"} · ${stats.slotPct}% collected`
                }</div>
              </div>
              <div class="stat-tile-value ${stats.slotRemaining === 0 ? "stat-tile-value--green" : "stat-tile-value--accent"}" style="flex-shrink:0;">${formatCurrency(stats.slotRemaining)}</div>
            </div>

            <div>
              <div class="progress-track" style="height:10px;margin-bottom:8px;">
                <div class="progress-fill--green" style="width:${paidPct}%"></div>
                <div class="progress-fill--sky" style="width:${cashPct}%"></div>
                <div class="progress-fill--amber" style="width:${pendingPct}%"></div>
              </div>
              <div class="legend-row">
                <span class="legend-item"><span class="legend-dot legend-dot--green"></span>Paid (${stats.paidCount})</span>
                <span class="legend-item"><span class="legend-dot legend-dot--sky"></span>Cash (${stats.cashCount})</span>
                <span class="legend-item"><span class="legend-dot legend-dot--amber"></span>Pending (${stats.pendingCount})</span>
              </div>
            </div>

            <div class="manage-meta-grid">
              <div>Schedule<strong>${escapeHtml(formatDateLabel(session.date))} · ${escapeHtml(formatTime12(session.startTime))}</strong></div>
              <div>Per Player<strong>${formatCurrency(stats.cpp)}</strong></div>
              <div>Venue<strong>${escapeHtml(session.venueName)}</strong></div>
              <div>Spots Filled<strong>${stats.totalPlayers} / ${session.capacity}</strong></div>
            </div>

            ${overviewActions}
          </section>

          <section class="surface-card manage-roster-card">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
              <h2 class="section-heading" style="margin:0;">Participants & Payments <span class="count-pill">${stats.totalPlayers}</span></h2>
              <button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeSmall MuiButton-soft MuiButton-softPrimary btn btn-accent-soft btn-sm" data-action="open-add-guest" data-id="${session.id}">${muiIconSlot("host", "start")}<span class="MuiButton-label">Add Guest</span></button>
            </div>
            <div class="chip-strip" style="margin:0;padding:2px 0 4px;">
              ${filterChips}
            </div>
            <div style="display:flex;flex-direction:column;gap:10px;">
              ${rosterRows}
            </div>
          </section>
        </div>
      </div>
    `;
  }

  /* ========================================================================
     View 5.5: Leaderboard (Attendance-Only — No Fake Data, No Score Points)
     ======================================================================== */
  function computeLongestDayStreak(isoDates) {
    if (!isoDates || isoDates.length === 0) return 0;
    const nums = Array.from(
      new Set(
        isoDates
          .map((d) => {
            const parts = String(d || "").split("-").map(Number);
            if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return null;
            return Math.floor(Date.UTC(parts[0], parts[1] - 1, parts[2]) / 86400000);
          })
          .filter((v) => v != null)
      )
    ).sort((a, b) => a - b);
    if (nums.length === 0) return 0;
    let best = 1;
    let run = 1;
    for (let i = 1; i < nums.length; i++) {
      if (nums[i] === nums[i - 1] + 1) {
        run++;
        if (run > best) best = run;
      } else {
        run = 1;
      }
    }
    return best;
  }

  function computeLeaderboard(sportFilter) {
    const myId = state.profile.signedOut ? "" : state.profile.id;
    const myMobile = state.profile.signedOut ? "" : normalizeDigits(state.profile.mobile);
    const playerMap = new Map();

    const ensureEntry = (key, name, userId, mobile) => {
      if (!playerMap.has(key)) {
        playerMap.set(key, {
          key,
          name: String(name || "Player").trim() || "Player",
          userId: userId || "",
          mobile: mobile || "",
          sessionIds: new Set(),
          dates: new Set(),
          hostedSessionIds: new Set(),
          paidCount: 0,
          isCurrentUser: false,
        });
      }
      const entry = playerMap.get(key);
      if (name && entry.name === "Player") entry.name = String(name).trim();
      if (userId && !entry.userId) entry.userId = userId;
      if (mobile && !entry.mobile) entry.mobile = mobile;
      if (
        (myId && userId && userId === myId) ||
        (myMobile && mobile && mobile === myMobile)
      ) {
        entry.isCurrentUser = true;
      }
      return entry;
    };

    state.sessions.forEach((s) => {
      if (!s || s.status === "cancelled") return;
      if (sportFilter && sportFilter !== "all" && s.sport !== sportFilter) return;

      const seenInSession = new Set();
      (s.participants || []).forEach((p) => {
        const cleanName = String(p.name || "").trim();
        const mob = normalizeDigits(p.mobile);
        const uid = String(p.userId || "").trim();
        const key = mob || (uid && !uid.startsWith("guest-") ? uid : "") || cleanName.toLowerCase();
        if (!key) return;
        const entry = ensureEntry(key, cleanName || "Player", uid, mob);
        if (!seenInSession.has(key)) {
          seenInSession.add(key);
          entry.sessionIds.add(s.id);
          if (s.date) entry.dates.add(s.date);
          if (p.paymentStatus === "paid") entry.paidCount++;
        }
        if (p.isHost || (s.hostId && uid && uid === s.hostId)) {
          entry.hostedSessionIds.add(s.id);
        }
      });

      // Fallback safeguard if a session host isn't listed inside participants
      if (s.hostId && s.hostName) {
        const hostMatch = Array.from(playerMap.values()).find(
          (e) => e.userId === s.hostId && seenInSession.has(e.key)
        );
        if (!hostMatch) {
          const entry = ensureEntry(s.hostId, s.hostName, s.hostId, "");
          entry.sessionIds.add(s.id);
          if (s.date) entry.dates.add(s.date);
          entry.hostedSessionIds.add(s.id);
        }
      }
    });

    const rows = Array.from(playerMap.values()).map((e) => {
      const dateArr = Array.from(e.dates);
      return {
        key: e.key,
        name: e.name,
        isCurrentUser: e.isCurrentUser,
        days: dateArr.length,
        games: e.sessionIds.size,
        hosted: e.hostedSessionIds.size,
        paid: e.paidCount,
        streak: computeLongestDayStreak(dateArr),
        rank: 0,
      };
    });

    rows.sort((a, b) => {
      if (b.days !== a.days) return b.days - a.days;
      if (b.games !== a.games) return b.games - a.games;
      if (b.hosted !== a.hosted) return b.hosted - a.hosted;
      if (b.paid !== a.paid) return b.paid - a.paid;
      return a.name.localeCompare(b.name);
    });

    rows.forEach((r, idx) => {
      r.rank = idx + 1;
    });

    return rows;
  }

  function renderLeaderboardPodium(topRows, sportLabel) {
    if (!topRows || topRows.length === 0) return "";
    // Display order matches 21st.dev LeaderboardPodium: 2nd, 1st, 3rd
    const ordered = [
      topRows.find((r) => r.rank === 2),
      topRows.find((r) => r.rank === 1),
      topRows.find((r) => r.rank === 3),
    ].filter(Boolean);

    const slotsHtml = ordered
      .map((r) => {
        const dayText = `${r.days} ${r.days === 1 ? "day" : "days"}`;
        const firstPart = r.name.split(/\s+/)[0] || r.name;
        const shortName = r.name.length > 14 ? firstPart : r.name;
        return `
          <div class="lb-podium-slot lb-podium-slot--${r.rank}" role="listitem" aria-label="Rank ${r.rank}: ${escapeHtml(r.name)}, ${dayText}">
            <div class="lb-podium-avatar-wrap" aria-hidden="true">
              <div class="lb-podium-avatar">${escapeHtml(getInitials(r.name))}</div>
              <div class="lb-podium-crown">${icon("crown")}</div>
            </div>
            <span class="lb-podium-name" title="${escapeHtml(r.name)}">${escapeHtml(shortName)}</span>
            <span class="lb-podium-value">${dayText}</span>
            <div class="lb-podium-bar lb-podium-bar--${r.rank}" aria-hidden="true">
              <span class="lb-podium-rank">${r.rank}</span>
            </div>
          </div>
        `;
      })
      .join("");

    return `
      <section class="lb-podium-card" aria-label="Top 3 players">
        <div class="lb-podium-meta">
          <span class="lb-podium-eyebrow">${icon("crown")}<span>Top Attendance</span></span>
          <span class="lb-podium-note">${escapeHtml(sportLabel)}</span>
        </div>
        <div class="lb-podium" role="list">
          ${slotsHtml}
        </div>
      </section>
    `;
  }

  function renderLeaderboardTable(rows, sportLabel) {
    const sort = ui.leaderboardSort || { col: "rank", dir: "asc" };
    const sorted = rows.slice().sort((a, b) => {
      const mult = sort.dir === "desc" ? -1 : 1;
      switch (sort.col) {
        case "name":
          return a.name.localeCompare(b.name) * mult;
        case "days":
          return ((a.days - b.days) || (a.games - b.games) || a.name.localeCompare(b.name)) * mult;
        case "games":
          return ((a.games - b.games) || (a.days - b.days) || a.name.localeCompare(b.name)) * mult;
        case "streak":
          return ((a.streak - b.streak) || (a.days - b.days) || a.name.localeCompare(b.name)) * mult;
        case "hosted":
          return ((a.hosted - b.hosted) || (a.days - b.days) || a.name.localeCompare(b.name)) * mult;
        case "rank":
        default:
          return (a.rank - b.rank) * mult;
      }
    });

    const sortTh = (col, label, alignClass = "", colClass = "") => {
      const active = sort.col === col;
      const ariaSort = active ? (sort.dir === "asc" ? "ascending" : "descending") : "none";
      const btnCls = `lb-sort-btn${active ? " is-active" : ""}${active && sort.dir === "desc" ? " is-desc" : ""}`;
      return `
        <th class="${alignClass} ${colClass}" aria-sort="${ariaSort}">
          <button type="button" class="${btnCls}" data-action="lb-sort" data-col="${col}">
            <span>${label}</span>
            <span class="lb-sort-icon">${icon("chevronUp")}</span>
          </button>
        </th>
      `;
    };

    const bodyRows = sorted
      .map((r) => {
        const rankCls = r.rank <= 3 ? `lb-rank-medal lb-rank-medal--${r.rank}` : "lb-rank-medal";
        const subMeta = `${r.games} ${r.games === 1 ? "game" : "games"}${r.hosted > 0 ? ` · ${r.hosted} hosted` : ""}`;
        return `
          <tr class="${r.isCurrentUser ? "is-you" : ""}">
            <td class="is-center"><span class="${rankCls}">${r.rank}</span></td>
            <td>
              <div class="lb-player-cell">
                <span class="avatar ${r.isCurrentUser ? "avatar--accent" : ""}">${escapeHtml(getInitials(r.name))}</span>
                <div class="lb-player-info">
                  <div class="lb-player-name-row">
                    <span class="lb-player-name">${escapeHtml(r.name)}</span>
                    ${r.isCurrentUser ? `<span class="lb-you-chip">You</span>` : ""}
                  </div>
                  <span class="lb-player-sub">${escapeHtml(subMeta)}</span>
                </div>
              </div>
            </td>
            <td class="is-center"><span class="lb-days-val">${r.days}</span></td>
            <td class="is-center lb-col-games"><span class="lb-muted-val">${r.games}</span></td>
            <td class="is-center"><span class="lb-streak-pill">${icon("star")}<span>${r.streak}</span></span></td>
            <td class="is-center lb-col-hosted"><span class="lb-muted-val">${r.hosted}</span></td>
          </tr>
        `;
      })
      .join("");

    return `
      <section class="lb-table-card" aria-label="Full standings">
        <div class="lb-table-head">
          <span class="lb-table-title">Standings · ${escapeHtml(sportLabel)}</span>
          <span class="lb-table-count">${rows.length} ${rows.length === 1 ? "player" : "players"}</span>
        </div>
        <div class="lb-table-wrap">
          <table class="lb-table">
            <thead>
              <tr>
                ${sortTh("rank", "#", "is-center")}
                ${sortTh("name", "Player")}
                ${sortTh("days", "Days", "is-center")}
                ${sortTh("games", "Games", "is-center", "lb-col-games")}
                ${sortTh("streak", "Streak", "is-center")}
                ${sortTh("hosted", "Hosted", "is-center", "lb-col-hosted")}
              </tr>
            </thead>
            <tbody>
              ${bodyRows}
            </tbody>
          </table>
        </div>
      </section>
    `;
  }

  function renderLeaderboard() {
    const activeSport = ui.leaderboardSport || "all";
    const sportLabel = activeSport === "all" ? "All Sports" : ((SPORTS[activeSport] && SPORTS[activeSport].label) || "Sport");
    const chipDefs = [
      { id: "all", label: "All Sports", iconName: "all" },
      ...SPORT_ORDER.map((id) => ({ id, label: SPORTS[id].label, iconName: id })),
    ];

    const chipsHtml = chipDefs
      .map(
        (chip) => `
        <button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeSmall filter-chip ${activeSport === chip.id ? "is-active" : ""}" data-action="lb-filter-sport" data-sport="${chip.id}">
          ${muiIconSlot(chip.iconName, "start")}
          <span class="MuiButton-label">${chip.label}</span>
        </button>
      `
      )
      .join("");

    let contentHtml = "";
    if (isLoading && state.sessions.length === 0) {
      contentHtml = `<div class="lb-table-card" style="padding:28px;text-align:center;color:var(--text-secondary);">Loading standings...</div>`;
    } else if (loadError && state.sessions.length === 0) {
      contentHtml = renderEmptyState({
        iconName: "alert",
        tone: "danger",
        title: "Couldn't load leaderboard",
        desc: loadErrorMessage || "Check your connection and retry.",
        actionsHtml: `<button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeMedium MuiButton-contained MuiButton-containedPrimary btn btn-primary" data-action="retry-load">${muiIconSlot("reset", "start")}<span class="MuiButton-label">Retry</span></button>`,
      });
    } else {
      const rows = computeLeaderboard(activeSport);
      if (rows.length === 0) {
        contentHtml = renderEmptyState({
          iconName: "trophy",
          title: activeSport === "all" ? "No players ranked yet" : `No ${sportLabel} games yet`,
          desc:
            activeSport === "all"
              ? "Once players host or join game days, attendance rankings will appear here automatically."
              : `No non-cancelled ${sportLabel.toLowerCase()} game days found yet. Try another sport or host one!`,
          actionsHtml:
            activeSport !== "all"
              ? `<button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeMedium MuiButton-outlined MuiButton-outlinedSecondary btn btn-secondary" data-action="lb-filter-sport" data-sport="all">Show All Sports</button><button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeMedium MuiButton-contained MuiButton-containedPrimary btn btn-primary" data-nav="host">Host a Session</button>`
              : `<button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeMedium MuiButton-outlined MuiButton-outlinedSecondary btn btn-secondary" data-nav="explore">Explore Games</button><button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeMedium MuiButton-contained MuiButton-containedPrimary btn btn-primary" data-nav="host">Host a Session</button>`,
        });
      } else {
        contentHtml = `
          <div class="lb-stack">
            ${renderLeaderboardPodium(rows.slice(0, 3), sportLabel)}
            ${renderLeaderboardTable(rows, sportLabel)}
          </div>
        `;
      }
    }

    return `
      <div class="view-root">
        <div class="page-pad">
          <div class="page-header">
            <div>
              <h1 class="page-title">Leaderboard</h1>
              <p class="page-subtitle">Ranked by game days shown up to. No points, just consistency.</p>
            </div>
          </div>
          <div class="chip-strip" role="tablist" aria-label="Filter leaderboard by sport">
            ${chipsHtml}
          </div>
          ${contentHtml}
        </div>
      </div>
    `;
  }

  /* ========================================================================
     View 6: Profile Screen
     ======================================================================== */
  function renderProfile() {
    const p = state.profile;
    const todayIso = toIsoDate(new Date());
    const keepInProfile = (s) => !(s.status === "cancelled" && s.date && s.date < todayIso);
    const hosted = state.sessions.filter((s) => isHost(s) && keepInProfile(s));
    const joined = state.sessions.filter((s) => isJoined(s) && keepInProfile(s));
    const totalGames = hosted.length + joined.length;
    const activeList = ui.profileTab === "hosted" ? hosted : joined;

    const listHtml =
      activeList.length > 0
        ? activeList
            .map((s) => {
              const lifecycle = getSessionLifecycle(s);
              return `
          <button
            type="button"
            class="surface-card profile-session-item"
            data-action="${ui.profileTab === "hosted" ? "open-manage" : "open-detail"}"
            data-id="${s.id}"
            data-back="profile"
          >
            <div style="min-width:0">
              <div style="font-family:var(--font-display);font-size:15px;font-weight: 600;color:var(--text-primary);margin-bottom:3px;">${escapeHtml(s.venueName)}</div>
              <div style="font-size:12px;color:var(--text-secondary);" class="tabular">${escapeHtml(formatDateLabel(s.date))} · ${escapeHtml(formatTime12(s.startTime))} · ${escapeHtml((SPORTS[s.sport] || SPORTS.football).label)}</div>
            </div>
            <div style="display:flex;align-items:center;gap:8px;flex-shrink:0;">
              ${getLifecycleBadgeHtml(lifecycle)}
              <span style="color:var(--text-muted);width:16px;height:16px;display:inline-flex;">${icon("chevronRight")}</span>
            </div>
          </button>
        `;
            })
            .join("")
        : renderEmptyState({
            iconName: ui.profileTab === "hosted" ? "host" : "explore",
            tone: "muted",
            compact: true,
            title: ui.profileTab === "hosted" ? "No hosted games yet" : "No joined games yet",
            desc:
              ui.profileTab === "hosted"
                ? "Start your first turf, shuttle, pickleball, or box cricket session."
                : "Browse upcoming games nearby and claim your spot.",
            actionsHtml:
              ui.profileTab === "hosted"
                ? `<button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeSmall MuiButton-contained MuiButton-containedPrimary btn btn-primary btn-sm" data-nav="host">Host a Session</button>`
                : `<button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeSmall MuiButton-contained MuiButton-containedPrimary btn btn-primary btn-sm" data-nav="explore">Explore Games</button>`,
          });

    const signedOutBanner = p.signedOut
      ? `
      <div class="surface-card signed-out-banner">
        <div>
          <div style="font-size:14px;font-weight: 600;color:var(--amber);">Signed out locally</div>
          <div class="form-hint">Log in with your name & mobile number anytime.</div>
        </div>
        <button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeSmall MuiButton-contained MuiButton-containedPrimary btn btn-primary btn-sm" data-action="open-login">Log In</button>
      </div>
    `
      : "";

    return `
      <div class="page-pad">
        ${renderOfflineBanner()}
        ${signedOutBanner}

        <section class="surface-card profile-header-card">
          <span class="avatar avatar--lg avatar--accent">${escapeHtml(getInitials(p.name))}</span>
          <div class="profile-header-info">
            <h1 class="profile-name">${escapeHtml(p.name)}</h1>
            <div class="profile-loc">${escapeHtml(p.mobile ? formatPhone(p.mobile) : p.neighborhood)}</div>
            <div class="profile-since">${escapeHtml(p.neighborhood)} · ${escapeHtml(p.memberSince)}</div>
          </div>
          <button type="button" class="MuiButtonBase-root MuiIconButton-root icon-btn" data-action="open-edit-profile" aria-label="Edit profile">
            ${icon("edit")}
          </button>
        </section>

        <section class="profile-stats">
          <div class="surface-card profile-stat-card">
            <div class="profile-stat-num">${hosted.length}</div>
            <div class="profile-stat-label">Hosted</div>
          </div>
          <div class="surface-card profile-stat-card">
            <div class="profile-stat-num">${joined.length}</div>
            <div class="profile-stat-label">Joined</div>
          </div>
          <div class="surface-card profile-stat-card">
            <div class="profile-stat-num">${totalGames}</div>
            <div class="profile-stat-label">Total Games</div>
          </div>
        </section>

        <div class="tabs-bar" role="tablist">
          <button type="button" class="tab-btn ${ui.profileTab === "hosted" ? "is-active" : ""}" data-action="profile-tab" data-tab="hosted" role="tab" aria-selected="${ui.profileTab === "hosted"}">Hosted (${hosted.length})</button>
          <button type="button" class="tab-btn ${ui.profileTab === "joined" ? "is-active" : ""}" data-action="profile-tab" data-tab="joined" role="tab" aria-selected="${ui.profileTab === "joined"}">Joined (${joined.length})</button>
        </div>

        <section class="profile-session-list">
          ${listHtml}
        </section>

        <h2 class="section-heading" style="margin-bottom:10px;">Settings</h2>
        <section class="surface-card settings-card">
          <button type="button" class="settings-row" data-action="open-edit-profile">
            <div class="settings-row-left">
              <span class="settings-icon">${icon("upi")}</span>
              <div>
                <div class="settings-title">Edit Profile & Default UPI</div>
                <div class="settings-desc">${escapeHtml(p.upiId || p.upiMobile || (p.qrDataUrl ? "Default QR saved" : "Add default UPI ID, mobile, or QR"))}</div>
              </div>
            </div>
            <span style="color:var(--text-muted);width:18px;height:18px;display:inline-flex;">${icon("chevronRight")}</span>
          </button>

          <div class="settings-row">
            <div class="settings-row-left">
              <span class="settings-icon">${icon(currentTheme === "dark" ? "moon" : "sun")}</span>
              <div>
                <div class="settings-title">Dark Theme</div>
                <div class="settings-desc">${currentTheme === "dark" ? "Baroworks obsidian & gold" : "Modern Minimal blue"}</div>
              </div>
            </div>
            <label class="switch">
              <input type="checkbox" id="pref-dark-theme" ${currentTheme === "dark" ? "checked" : ""} />
              <span class="switch-slider"></span>
            </label>
          </div>

          <div class="settings-row">
            <div class="settings-row-left">
              <span class="settings-icon">${icon("bell")}</span>
              <div>
                <div class="settings-title">Session Reminders</div>
                <div class="settings-desc">Get pinged before kickoff</div>
              </div>
            </div>
            <label class="switch">
              <input type="checkbox" id="pref-reminders" ${p.reminders ? "checked" : ""} />
              <span class="switch-slider"></span>
            </label>
          </div>

          <div class="settings-row">
            <div class="settings-row-left">
              <span class="settings-icon">${icon("cash")}</span>
              <div>
                <div class="settings-title">Default Cash Allowed</div>
                <div class="settings-desc">Pre-enable cash when hosting</div>
              </div>
            </div>
            <label class="switch">
              <input type="checkbox" id="pref-default-cash" ${p.defaultCashAllowed ? "checked" : ""} />
              <span class="switch-slider"></span>
            </label>
          </div>

          <button type="button" class="settings-row" data-action="retry-load">
            <div class="settings-row-left">
              <span class="settings-icon">${icon("reset")}</span>
              <div>
                <div class="settings-title">Refresh Database</div>
                <div class="settings-desc">Sync latest games from WoWSQL</div>
              </div>
            </div>
            <span style="color:var(--text-muted);width:18px;height:18px;display:inline-flex;">${icon("chevronRight")}</span>
          </button>

          <button type="button" class="settings-row" data-action="open-login">
            <div class="settings-row-left">
              <span class="settings-icon">${icon("users")}</span>
              <div>
                <div class="settings-title">Switch Player / Log In</div>
                <div class="settings-desc">Log in with a different name & mobile</div>
              </div>
            </div>
            <span style="color:var(--text-muted);width:18px;height:18px;display:inline-flex;">${icon("chevronRight")}</span>
          </button>

          <button type="button" class="settings-row" data-action="confirm-sign-out">
            <div class="settings-row-left">
              <span class="settings-icon settings-icon--danger">${icon("logout")}</span>
              <div>
                <div class="settings-title settings-title--danger">Sign Out</div>
                <div class="settings-desc">Clear active local session state</div>
              </div>
            </div>
            <span style="color:var(--text-muted);width:18px;height:18px;display:inline-flex;">${icon("chevronRight")}</span>
          </button>
        </section>
      </div>
    `;
  }

  /* ========================================================================
     Master Render
     ======================================================================== */
  function renderLoginView() {
    const mem = loadRememberedLogin();
    const defaultName = mem.name || "";
    const defaultMobile = mem.mobile || "";
    const checked = mem.rememberMe !== false;

    return `
      <div class="login-screen">
        <div class="surface-card login-card">
          <div class="login-brand">
            <div class="brand-lockup">
              <span class="brand-crest">${crestSvg()}</span>
              <span class="brand-text">
                <span class="brand-wordmark">AADA <span class="brand-accent">VA</span></span>
              </span>
            </div>
            <button type="button" class="MuiButtonBase-root MuiIconButton-root icon-btn" data-action="toggle-theme" aria-label="Switch theme">
              ${icon(currentTheme === "dark" ? "sun" : "moon")}
            </button>
          </div>

          <div>
            <h1 class="login-title">Player Sign In</h1>
            <p class="form-hint" style="margin-top:4px;">Enter your name and mobile number. We remember you on this device and record both when you join a game.</p>
          </div>

          <form id="login-form" novalidate style="display:flex;flex-direction:column;gap:12px;">
            <div class="form-group" style="margin-bottom:0">
              <label for="login-name" class="form-label">Full Name<span class="required-star">*</span></label>
              <input type="text" id="login-name" class="form-input" placeholder="Please enter your full name" value="${escapeHtml(defaultName)}" autocomplete="name" />
              <div class="form-error" id="err-login-name">Please enter your name.</div>
            </div>

            <div class="form-group" style="margin-bottom:0">
              <label for="login-mobile" class="form-label">Mobile Number<span class="required-star">*</span></label>
              <input type="tel" id="login-mobile" class="form-input tabular" inputmode="numeric" maxlength="14" placeholder="Please enter 10-digit mobile number" value="${escapeHtml(defaultMobile)}" autocomplete="tel" />
              <div class="form-error" id="err-login-mobile">Enter a valid 10-digit mobile number.</div>
            </div>

            <div class="toggle-row" style="min-height:38px;">
              <div class="toggle-info">
                <span class="toggle-title" style="font-size:13px;">Remember me</span>
                <span class="toggle-desc">Save login on this device</span>
              </div>
              <label class="switch">
                <input type="checkbox" id="login-remember" ${checked ? "checked" : ""} />
                <span class="switch-slider"></span>
              </label>
            </div>

            <button type="submit" class="MuiButtonBase-root MuiButton-root MuiButton-sizeLarge MuiButton-fullWidth MuiButton-contained MuiButton-containedPrimary btn btn-primary btn-lg btn-block">${muiIconSlot("join", "start")}<span class="MuiButton-label">Continue to Aada Va</span></button>
          </form>
        </div>
      </div>
    `;
  }

  function render() {
    renderNav();
    bottomNavEl.style.display = ui.view === "login" ? "none" : "";
    if (ui.view === "login") {
      appViewEl.innerHTML = renderLoginView();
      mainContentEl.classList.remove("has-sticky-bar");
      return;
    }
    let html = "";
    switch (ui.view) {
      case "explore":
        html = renderExplore();
        break;
      case "detail":
        html = renderDetail();
        break;
      case "host":
        html = renderHostForm();
        break;
      case "leaderboard":
        html = renderLeaderboard();
        break;
      case "my-sessions":
        html = renderMySessions();
        break;
      case "manage":
        html = renderManage();
        break;
      case "profile":
        html = renderProfile();
        break;
      default:
        html = renderExplore();
    }
    appViewEl.innerHTML = html;
    mainContentEl.classList.toggle("has-sticky-bar", ui.view === "detail");
    if (ui.view === "host" && ui.timePickerOpen) {
      bindWheelScrollListeners();
      window.requestAnimationFrame(() => {
        scrollWheelToSelected("wheel-hour", false);
        scrollWheelToSelected("wheel-min", false);
        scrollWheelToSelected("wheel-mer", false);
      });
    }
  }

  /* ========================================================================
     Modal / Bottom Sheet Helpers
     ======================================================================== */
  function closeModal() {
    modalRootEl.classList.remove("is-open");
    modalRootEl.setAttribute("aria-hidden", "true");
    modalRootEl.innerHTML = "";
  }

  function openModal(innerHtml) {
    modalRootEl.innerHTML = `<div class="modal-backdrop" data-action="close-modal"></div>${innerHtml}`;
    modalRootEl.classList.add("is-open");
    modalRootEl.setAttribute("aria-hidden", "false");
  }

  function openConfirmDialog({ tone = "danger", title, body, confirmLabel, onConfirm }) {
    const iconHtml = tone === "warning" ? icon("alert") : tone === "success" ? icon("check") : icon("alert");
    openModal(`
      <div class="center-dialog" role="alertdialog" aria-modal="true" aria-labelledby="confirm-dialog-title">
        <div class="dialog-icon dialog-icon--${tone}">${iconHtml}</div>
        <h3 class="dialog-title" id="confirm-dialog-title">${escapeHtml(title)}</h3>
        <p class="dialog-body">${body}</p>
        <div class="dialog-actions-row">
          <button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeMedium MuiButton-outlined MuiButton-outlinedSecondary btn btn-secondary" data-action="close-modal">Cancel</button>
          <button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeMedium btn ${tone === "danger" ? "btn-danger" : "btn-primary"}" id="confirm-ok-btn">${escapeHtml(confirmLabel)}</button>
        </div>
      </div>
    `);
    document.getElementById("confirm-ok-btn").addEventListener("click", () => {
      closeModal();
      onConfirm();
    });
  }

  function openHostSuccessModal(session, isEditing) {
    openModal(`
      <div class="center-dialog" role="dialog" aria-modal="true">
        <div class="dialog-icon dialog-icon--success">${icon("check")}</div>
        <h3 class="dialog-title">${isEditing ? "Changes Saved!" : "Session Published!"}</h3>
        <p class="dialog-body"><strong>${escapeHtml(session.venueName)}</strong> on ${escapeHtml(formatDateLabel(session.date))} at ${escapeHtml(formatTime12(session.startTime))} is ready for players.</p>
        <div class="dialog-actions">
          <button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeMedium MuiButton-fullWidth MuiButton-contained MuiButton-containedPrimary btn btn-primary btn-block" id="suc-view-btn">View Session</button>
          <button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeMedium MuiButton-fullWidth MuiButton-soft MuiButton-softPrimary btn btn-accent-soft btn-block" id="suc-manage-btn">Manage</button>
          <button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeMedium MuiButton-fullWidth MuiButton-outlined MuiButton-outlinedSecondary btn btn-secondary btn-block" id="suc-another-btn">Create Another</button>
        </div>
      </div>
    `);
    document.getElementById("suc-view-btn").addEventListener("click", () => {
      closeModal();
      navigateTo("detail", { sessionId: session.id, backTarget: "explore" });
    });
    document.getElementById("suc-manage-btn").addEventListener("click", () => {
      closeModal();
      navigateTo("manage", { sessionId: session.id });
    });
    document.getElementById("suc-another-btn").addEventListener("click", () => {
      closeModal();
      navigateTo("host");
    });
  }

  /* ========================================================================
     Join Session Bottom Sheet (STRICT Cash/UPI Isolation Rules)
     ======================================================================== */
  function openJoinSheet(sessionId, mode = "join") {
    const session = getSessionById(sessionId);
    if (!session) {
      openModal(`
        <div class="bottom-sheet" role="dialog" aria-modal="true">
          <div class="sheet-handle"></div>
          ${renderEmptyState({
            iconName: "alert",
            tone: "warning",
            compact: true,
            title: "Session unavailable",
            desc: "This game couldn't be loaded or was removed.",
            actionsHtml: `<button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeMedium MuiButton-contained MuiButton-containedPrimary btn btn-primary" data-action="close-modal">Close</button>`,
          })}
        </div>
      `);
      return;
    }
    const lifecycle = getSessionLifecycle(session);
    const isPastAdhoc = lifecycle === "completed" || lifecycle === "archived";
    const sport = SPORTS[session.sport] || SPORTS.football;
    const shortAddr = (session.venueLocation || "").split(",").slice(0, 2).join(",").trim();
    const cpp = getCostPerPlayer(session);
    const hasUpi = Boolean(session.upiId || session.upiMobile || session.qrDataUrl);

    const slotSummaryHtml = `
      <div class="join-slot-summary">
        <div class="join-slot-summary-top">
          <div style="display:flex;align-items:center;gap:6px;min-width:0;flex:1;">
            <span class="badge badge-muted">${escapeHtml(sport.label)}</span>
            ${isPastAdhoc ? `<span class="badge badge-amber">Past Game</span>` : ""}
            <span class="join-slot-venue">${escapeHtml(session.venueName)}</span>
          </div>
          <span class="tabular" style="font-size:13px;font-weight:600;color:var(--accent);flex-shrink:0;">${formatCurrency(cpp)}</span>
        </div>
        <div class="join-slot-meta">
          ${icon("calendar")}
          <span>${escapeHtml(formatDateLabel(session.date))} · ${escapeHtml(formatTime12(session.startTime))} – ${escapeHtml(formatTime12(session.endTime))}</span>
        </div>
        ${
          shortAddr
            ? `<div class="join-slot-meta">
          ${icon("pin")}
          <span>${escapeHtml(shortAddr)}</span>
        </div>`
            : ""
        }
      </div>
    `;

    if (mode === "join" && !isPastAdhoc && session.participants.length >= session.capacity && !isJoined(session) && !isHost(session)) {
      openModal(`
        <div class="bottom-sheet" role="dialog" aria-modal="true">
          <div class="sheet-handle"></div>
          ${renderEmptyState({
            iconName: "alert",
            tone: "warning",
            compact: true,
            title: "No slots available",
            desc: "All spots for this session are filled. Explore other upcoming games nearby.",
            actionsHtml: `
              <button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeMedium MuiButton-outlined MuiButton-outlinedSecondary btn btn-secondary" data-action="close-modal">Close</button>
              <button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeMedium MuiButton-contained MuiButton-containedPrimary btn btn-primary" data-nav="explore">Explore Games</button>
            `,
          })}
        </div>
      `);
      return;
    }

    if (mode === "pay") {
      const me = getMyParticipant(session);
      if (!me) {
        openJoinSheet(sessionId, "join");
        return;
      }
      let payMethod = hasUpi ? "upi" : "cash";

      function renderPayNowPanel() {
        if (payMethod === "cash") {
          return `
            <div class="cash-box" id="paynow-cash-panel">
              ${icon("cash")}
              <div>
                <div class="cash-box-title">Pay ${formatCurrency(cpp)} in Cash</div>
                <div class="cash-box-desc">Hand cash directly to the host (${escapeHtml(session.hostName)}) at ${escapeHtml(session.venueName)}.</div>
              </div>
            </div>
          `;
        }
        const qrHtml = session.qrDataUrl
          ? `<img src="${session.qrDataUrl}" alt="Host UPI QR code" />`
          : generateQrSvg(`${session.id}-${session.upiId || session.hostName}`);
        return `
          <div class="upi-box" id="paynow-upi-panel">
            <div class="upi-qr-center">
              <div class="upi-qr-frame">${qrHtml}</div>
            </div>
            ${
              session.upiId
                ? `
              <div class="copy-row">
                <div class="copy-row-meta">
                  <div class="copy-row-label">UPI ID</div>
                  <div class="copy-row-val">${escapeHtml(session.upiId)}</div>
                </div>
                <button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeSmall copy-btn" data-copy-val="${escapeHtml(session.upiId)}" data-copy-label="UPI ID">${muiIconSlot("copy", "start")}<span class="MuiButton-label">Copy</span></button>
              </div>
            `
                : ""
            }
            ${
              session.upiMobile
                ? `
              <div class="copy-row">
                <div class="copy-row-meta">
                  <div class="copy-row-label">UPI-linked Mobile</div>
                  <div class="copy-row-val">${escapeHtml(session.upiMobile)}</div>
                </div>
                <button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeSmall copy-btn" data-copy-val="${escapeHtml(session.upiMobile)}" data-copy-label="Mobile number">${muiIconSlot("copy", "start")}<span class="MuiButton-label">Copy</span></button>
              </div>
            `
                : ""
            }
          </div>
        `;
      }

      const payMethodsHtml = session.allowCash
        ? `
          <div class="pay-method-grid">
            <button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeMedium pay-method-btn ${payMethod === "upi" ? "is-selected" : ""}" data-paynow-method="upi">
              ${muiIconSlot("upi", "start")}<span class="MuiButton-label">Pay via UPI</span>
            </button>
            <button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeMedium pay-method-btn ${payMethod === "cash" ? "is-selected" : ""}" data-paynow-method="cash">
              ${muiIconSlot("cash", "start")}<span class="MuiButton-label">Pay in Cash</span>
            </button>
          </div>
        `
        : "";

      openModal(`
        <div class="bottom-sheet" role="dialog" aria-modal="true" aria-labelledby="paynow-sheet-title">
          <div class="sheet-handle"></div>
          <div class="sheet-header">
            <div>
              <h2 class="sheet-title" id="paynow-sheet-title">Complete Payment</h2>
              <div class="sheet-subtitle tabular">Status: ${me.paymentStatus === "cash" ? "Cash" : me.method === "later" ? "Pending (Pay Later)" : "Pending"}</div>
            </div>
            <button type="button" class="MuiButtonBase-root MuiIconButton-root icon-btn" data-action="close-modal" aria-label="Close" style="width:40px;height:40px;">${icon("close")}</button>
          </div>
          ${slotSummaryHtml}
          ${payMethodsHtml}
          <div id="paynow-panel">${renderPayNowPanel()}</div>
          <button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeLarge MuiButton-fullWidth MuiButton-contained MuiButton-containedPrimary btn btn-primary btn-lg btn-block" id="confirm-paynow-btn">${muiIconSlot("check", "start")}<span class="MuiButton-label">${payMethod === "upi" ? `I've Paid · ${formatCurrency(cpp)}` : `Confirm Cash · ${formatCurrency(cpp)}`}</span></button>
        </div>
      `);

      function bindPayNowCopy() {
        modalRootEl.querySelectorAll("[data-copy-val]").forEach((cbtn) => {
          cbtn.addEventListener("click", () => {
            copyText(cbtn.getAttribute("data-copy-val"), cbtn.getAttribute("data-copy-label"));
          });
        });
      }
      bindPayNowCopy();

      modalRootEl.querySelectorAll("[data-paynow-method]").forEach((btn) => {
        btn.addEventListener("click", () => {
          payMethod = btn.getAttribute("data-paynow-method");
          modalRootEl.querySelectorAll("[data-paynow-method]").forEach((b) => {
            b.classList.toggle("is-selected", b.getAttribute("data-paynow-method") === payMethod);
          });
          document.getElementById("paynow-panel").innerHTML = renderPayNowPanel();
          const cBtnLabel = document.querySelector("#confirm-paynow-btn .MuiButton-label");
          if (cBtnLabel) {
            cBtnLabel.textContent = payMethod === "upi" ? `I've Paid · ${formatCurrency(cpp)}` : `Confirm Cash · ${formatCurrency(cpp)}`;
          }
          bindPayNowCopy();
        });
      });

      document.getElementById("confirm-paynow-btn").addEventListener("click", () => {
        const nextStatus = payMethod === "cash" ? "cash" : "paid";
        const confirmBtn = document.getElementById("confirm-paynow-btn");
        if (confirmBtn) confirmBtn.disabled = true;
        DB.updateParticipant(me.id, { method: payMethod, paymentStatus: nextStatus })
          .then(() => {
            me.method = payMethod;
            me.paymentStatus = nextStatus;
            closeModal();
            render();
            showToast(
              nextStatus === "paid"
                ? "Marked as Paid — host can verify in Manage"
                : "Updated to Pay in Cash at venue",
              "success"
            );
          })
          .catch((err) => {
            if (confirmBtn) confirmBtn.disabled = false;
            showToast((err && err.message) || "Failed to update payment", "error");
          });
      });
      return;
    }

    if (mode === "pass") {
      const me = session.participants.find((p) => p.userId === state.profile.id);
      const isCashPass = me && me.method === "cash";
      const isLaterPass = me && me.method === "later";
      const passLifecycle = getSessionLifecycle(session);
      const canLeavePass = !isHost(session) && Boolean(me) && (passLifecycle === "upcoming" || passLifecycle === "live");
      openModal(`
        <div class="bottom-sheet" role="dialog" aria-modal="true" aria-label="Session pass">
          <div class="sheet-handle"></div>
          <div class="sheet-header">
            <div>
              <div class="sheet-title">You're on the roster</div>
              <div class="sheet-subtitle tabular">${escapeHtml(session.venueName)} · ${escapeHtml(formatDateLabel(session.date))}</div>
            </div>
            <button type="button" class="MuiButtonBase-root MuiIconButton-root icon-btn" data-action="close-modal" aria-label="Close" style="width:40px;height:40px;">${icon("close")}</button>
          </div>
          <div class="surface-card" style="padding:14px;margin-bottom:14px;display:flex;flex-direction:column;gap:8px;">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <span class="form-hint">Player</span>
              <strong>${escapeHtml((me && me.name) || state.profile.name)}</strong>
            </div>
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <span class="form-hint">When</span>
              <strong class="tabular">${escapeHtml(formatDateLabel(session.date))} · ${escapeHtml(formatTime12(session.startTime))}</strong>
            </div>
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <span class="form-hint">Share</span>
              <strong class="tabular" style="color:var(--accent);">${formatCurrency(cpp)}</strong>
            </div>
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <span class="form-hint">Status</span>
              ${getPaymentStatusBadgeHtml((me && me.paymentStatus) || (isCashPass ? "cash" : "pending"))}
            </div>
            ${
              isLaterPass
                ? `<div style="display:flex;justify-content:space-between;align-items:center;">
              <span class="form-hint">Payment Option</span>
              <span style="font-size:12px;font-weight:600;color:var(--amber);">Pay Later</span>
            </div>`
                : ""
            }
          </div>
          <div style="display:flex;flex-direction:column;gap:8px;">
            ${
              canLeavePass
                ? `<button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeMedium MuiButton-fullWidth MuiButton-soft MuiButton-softError btn btn-danger-soft btn-block" data-action="confirm-leave" data-id="${session.id}">${muiIconSlot("logout", "start")}<span class="MuiButton-label">Leave Slot</span></button>`
                : ""
            }
            <button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeMedium MuiButton-fullWidth MuiButton-contained MuiButton-containedPrimary btn btn-primary btn-block" data-action="close-modal">Done</button>
          </div>
        </div>
      `);
      return;
    }

    let selectedMethod = hasUpi ? "upi" : session.allowCash ? "cash" : "later";
    const mem = loadRememberedLogin();
    let playerName = state.profile.signedOut ? (mem.name || "") : (state.profile.name || mem.name || "");
    let playerMobile = state.profile.signedOut ? (mem.mobile || "") : (state.profile.mobile || mem.mobile || "");

    function renderPaymentPanel() {
      // STRICT RULE: If Cash or Pay Later is selected, NEVER render any UPI ID, UPI mobile, or QR code.
      if (selectedMethod === "cash") {
        return `
          <div class="cash-box" id="join-cash-panel">
            ${icon("cash")}
            <div>
              <div class="cash-box-title">Pay ${formatCurrency(cpp)} in Cash</div>
              <div class="cash-box-desc">Bring exact cash and pay the host (${escapeHtml(session.hostName)}) directly at ${escapeHtml(session.venueName)} before kickoff.</div>
            </div>
          </div>
        `;
      }

      if (selectedMethod === "later") {
        return `
          <div class="later-box" id="join-later-panel">
            ${icon("clock")}
            <div>
              <div class="cash-box-title">Join now, pay ${formatCurrency(cpp)} later</div>
              <div class="later-box-desc">Paying via UPI upfront is recommended. Your spot will be saved as Pending — please settle your share with ${escapeHtml(session.hostName)} before the game.</div>
            </div>
          </div>
        `;
      }

      const hasAnyUpi = Boolean(session.upiId || session.upiMobile || session.qrDataUrl);
      if (!hasAnyUpi) {
        return `
          <div class="notice-banner" style="margin-bottom:12px;">
            <div class="notice-banner-left">
              ${icon("alert")}
              <span>Host hasn't added UPI details yet — confirm to join and settle directly with ${escapeHtml(session.hostName)}.</span>
            </div>
          </div>
        `;
      }

      const qrHtml = session.qrDataUrl
        ? `<img src="${session.qrDataUrl}" alt="Host UPI QR code" />`
        : generateQrSvg(`${session.id}-${session.upiId || session.hostName}`);

      return `
        <div class="upi-box" id="join-upi-panel">
          <div class="upi-qr-center">
            <div class="upi-qr-frame">${qrHtml}</div>
          </div>
          ${
            session.upiId
              ? `
            <div class="copy-row">
              <div class="copy-row-meta">
                <div class="copy-row-label">UPI ID</div>
                <div class="copy-row-val">${escapeHtml(session.upiId)}</div>
              </div>
              <button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeSmall copy-btn" data-copy-val="${escapeHtml(session.upiId)}" data-copy-label="UPI ID">${muiIconSlot("copy", "start")}<span class="MuiButton-label">Copy</span></button>
            </div>
          `
              : ""
          }
          ${
            session.upiMobile
              ? `
            <div class="copy-row">
              <div class="copy-row-meta">
                <div class="copy-row-label">UPI-linked Mobile</div>
                <div class="copy-row-val">${escapeHtml(session.upiMobile)}</div>
              </div>
              <button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeSmall copy-btn" data-copy-val="${escapeHtml(session.upiMobile)}" data-copy-label="Mobile number">${muiIconSlot("copy", "start")}<span class="MuiButton-label">Copy</span></button>
            </div>
          `
              : ""
          }
        </div>
      `;
    }

    function renderSheetContent() {
      const methodsHtml = `
        ${
          session.allowCash
            ? `
          <div class="pay-method-grid">
            <button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeMedium pay-method-btn ${selectedMethod === "upi" ? "is-selected" : ""}" data-pay-method="upi">
              ${muiIconSlot("upi", "start")}<span class="MuiButton-label">Pay via UPI</span>
            </button>
            <button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeMedium pay-method-btn ${selectedMethod === "cash" ? "is-selected" : ""}" data-pay-method="cash">
              ${muiIconSlot("cash", "start")}<span class="MuiButton-label">Pay in Cash</span>
            </button>
          </div>
        `
            : `
          <div class="pay-method-grid pay-method-grid--single">
            <button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeMedium pay-method-btn ${selectedMethod === "upi" ? "is-selected" : ""}" data-pay-method="upi">
              ${muiIconSlot("upi", "start")}<span class="MuiButton-label">Pay via UPI (Recommended)</span>
            </button>
          </div>
        `
        }
        <div class="pay-method-later-wrap">
          <button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeSmall pay-method-btn pay-method-btn--later ${selectedMethod === "later" ? "is-selected" : ""}" data-pay-method="later">
            ${muiIconSlot("clock", "start")}<span class="MuiButton-label">Pay Later</span><span class="later-hint">· Less recommended</span>
          </button>
        </div>
      `;

      openModal(`
        <div class="bottom-sheet" role="dialog" aria-modal="true" aria-labelledby="join-sheet-title">
          <div class="sheet-handle"></div>
          <div class="sheet-header">
            <div>
              <h2 class="sheet-title" id="join-sheet-title">${isPastAdhoc ? "Join & Pay (Past Game)" : "Join Game"}</h2>
              <div class="sheet-subtitle tabular">${isPastAdhoc ? "Record your attendance & settle with the host" : `${escapeHtml(formatDateLabel(session.date))} · ${formatCurrency(cpp)} per player`}</div>
            </div>
            <button type="button" class="MuiButtonBase-root MuiIconButton-root icon-btn" data-action="close-modal" aria-label="Close" style="width:40px;height:40px;">${icon("close")}</button>
          </div>

          ${slotSummaryHtml}

          <!-- Name & Mobile (auto-filled from login memory & recorded in roster) -->
          <div class="join-fields-row">
            <div class="form-group" style="margin-bottom:0">
              <label for="join-player-name" class="form-label">Name<span class="required-star">*</span></label>
              <input type="text" id="join-player-name" class="form-input" placeholder="Please enter your name" value="${escapeHtml(playerName)}" autocomplete="name" />
              <div class="form-error" id="join-name-err">Enter your name.</div>
            </div>
            <div class="form-group" style="margin-bottom:0">
              <label for="join-player-mobile" class="form-label">Mobile<span class="required-star">*</span></label>
              <input type="tel" id="join-player-mobile" class="form-input tabular" inputmode="numeric" maxlength="14" placeholder="Please enter 10-digit mobile number" value="${escapeHtml(playerMobile)}" autocomplete="tel" />
              <div class="form-error" id="join-mobile-err">10 digits required.</div>
            </div>
          </div>

          ${methodsHtml}
          <div id="join-payment-panel">${renderPaymentPanel()}</div>

          <button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeLarge MuiButton-fullWidth MuiButton-contained MuiButton-containedPrimary btn btn-primary btn-lg btn-block" id="confirm-join-btn">${muiIconSlot("check", "start")}<span class="MuiButton-label">Confirm & Join · ${formatCurrency(cpp)}</span></button>
        </div>
      `);

      const nameInput = document.getElementById("join-player-name");
      const mobileInput = document.getElementById("join-player-mobile");
      nameInput.addEventListener("input", (e) => {
        playerName = e.target.value;
        document.getElementById("join-name-err").classList.remove("is-visible");
        nameInput.classList.remove("is-invalid");
      });
      mobileInput.addEventListener("input", (e) => {
        playerMobile = e.target.value;
        document.getElementById("join-mobile-err").classList.remove("is-visible");
        mobileInput.classList.remove("is-invalid");
      });

      modalRootEl.querySelectorAll("[data-pay-method]").forEach((btn) => {
        btn.addEventListener("click", () => {
          selectedMethod = btn.getAttribute("data-pay-method");
          modalRootEl.querySelectorAll("[data-pay-method]").forEach((b) => {
            b.classList.toggle("is-selected", b.getAttribute("data-pay-method") === selectedMethod);
          });
          document.getElementById("join-payment-panel").innerHTML = renderPaymentPanel();
          bindCopyButtons();
        });
      });

      function bindCopyButtons() {
        modalRootEl.querySelectorAll("[data-copy-val]").forEach((cbtn) => {
          cbtn.addEventListener("click", () => {
            copyText(cbtn.getAttribute("data-copy-val"), cbtn.getAttribute("data-copy-label"));
          });
        });
      }
      bindCopyButtons();

      document.getElementById("confirm-join-btn").addEventListener("click", () => {
        const cleanName = playerName.trim();
        const digits = normalizeDigits(playerMobile);
        let invalid = false;
        if (!cleanName) {
          nameInput.classList.add("is-invalid");
          document.getElementById("join-name-err").classList.add("is-visible");
          invalid = true;
        }
        if (digits.length !== 10) {
          mobileInput.classList.add("is-invalid");
          document.getElementById("join-mobile-err").classList.add("is-visible");
          invalid = true;
        }
        if (invalid) {
          (!cleanName ? nameInput : mobileInput).focus();
          return;
        }
        const formattedMobile = formatPhone(digits);
        const liveSession = getSessionById(session.id);
        if (!liveSession) return;
        const liveLifecycle = getSessionLifecycle(liveSession);
        const liveIsPastAdhoc = liveLifecycle === "completed" || liveLifecycle === "archived";
        if (!liveIsPastAdhoc && liveSession.participants.length >= liveSession.capacity) {
          showToast("Sorry, this session just filled up.", "error");
          closeModal();
          render();
          return;
        }

        const joinUserId = getUserIdForMobile(digits);
        state.profile.id = joinUserId;
        state.profile.name = cleanName;
        state.profile.mobile = formattedMobile;
        state.profile.signedOut = false;
        saveRememberedLogin(cleanName, formattedMobile, state.profile.rememberMe !== false);
        saveState(state);

        const already = liveSession.participants.find(
          (p) => p.userId === joinUserId || (p.mobile && normalizeDigits(p.mobile) === digits)
        );
        const confirmBtn = document.getElementById("confirm-join-btn");
        if (confirmBtn) confirmBtn.disabled = true;

        (async () => {
          try {
            await DB.upsertProfile(state.profile);
            if (!already) {
              const newParticipant = {
                id: "p-" + Date.now(),
                name: cleanName,
                mobile: formattedMobile,
                userId: joinUserId,
                paymentStatus: selectedMethod === "cash" ? "cash" : "pending",
                method: selectedMethod,
                isHost: false,
              };
              await DB.addParticipant(liveSession.id, newParticipant);
              liveSession.participants.push(newParticipant);
            } else {
              await DB.updateParticipant(already.id, {
                name: cleanName,
                mobile: formattedMobile,
              });
              already.name = cleanName;
              already.mobile = formattedMobile;
            }
            render();
            showToast("You're on the roster!", "success");

            openModal(`
              <div class="bottom-sheet" role="dialog" aria-modal="true">
                <div class="sheet-handle"></div>
                <div class="join-success-view">
                  <div class="dialog-icon dialog-icon--success">${icon("check")}</div>
                  <h2 class="dialog-title">You're on the roster!</h2>
                  <p class="dialog-body">See you at <strong>${escapeHtml(liveSession.venueName)}</strong> on ${escapeHtml(formatDateLabel(liveSession.date))} at ${escapeHtml(formatTime12(liveSession.startTime))}. Payment status: <strong>${selectedMethod === "cash" ? "Cash" : selectedMethod === "later" ? "Pending (Pay Later)" : "Pending"}</strong>.</p>
                  <div class="dialog-actions-row">
                    <button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeMedium MuiButton-outlined MuiButton-outlinedSecondary btn btn-secondary" id="joined-mysess-btn">My Sessions</button>
                    <button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeMedium MuiButton-contained MuiButton-containedPrimary btn btn-primary" data-action="close-modal">Done</button>
                  </div>
                </div>
              </div>
            `);
            const mySessBtn = document.getElementById("joined-mysess-btn");
            if (mySessBtn) {
              mySessBtn.addEventListener("click", () => {
                closeModal();
                navigateTo("my-sessions");
              });
            }
          } catch (err) {
            if (confirmBtn) confirmBtn.disabled = false;
            showToast((err && err.code === "DATA_API_DISABLED") ? "Enable Data API in WoWSQL settings" : ((err && err.message) || "Failed to join game"), "error");
          }
        })();
        return;
      });
    }

    renderSheetContent();
  }

  /* ========================================================================
     Edit Profile & Default UPI Modal
     ======================================================================== */
  function readQrImageOptimized(file, callback) {
    if (!file || !file.type.startsWith("image/")) {
      showToast("Please upload a valid image file", "error");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const rawUrl = String(reader.result || "");
      const img = new Image();
      img.onload = () => {
        const maxSide = 512;
        let w = img.width;
        let h = img.height;
        if (w > maxSide || h > maxSide) {
          if (w >= h) {
            h = Math.round((h * maxSide) / w);
            w = maxSide;
          } else {
            w = Math.round((w * maxSide) / h);
            h = maxSide;
          }
        }
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        callback(canvas.toDataURL("image/jpeg", 0.85));
      };
      img.onerror = () => callback(rawUrl);
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
  }

  function openEditProfileModal() {
    const p = state.profile;
    let draftQr = p.qrDataUrl || "";

    function renderProfileQrBox() {
      if (draftQr) {
        return `
          <div class="qr-preview-row">
            <img src="${draftQr}" alt="Default UPI QR code preview" class="qr-thumb" />
            <div style="flex:1;min-width:0">
              <div style="font-size:13px;font-weight:600;margin-bottom:6px;">Default QR Saved</div>
              <div class="qr-upload-actions">
                <label class="MuiButtonBase-root MuiButton-root MuiButton-sizeSmall MuiButton-outlined MuiButton-outlinedSecondary btn btn-secondary btn-sm" style="cursor:pointer">
                  ${muiIconSlot("upload", "start")}<span class="MuiButton-label">Replace</span>
                  <input type="file" accept="image/*" id="prof-qr-input" class="sr-only" />
                </label>
                <button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-sizeSmall MuiButton-soft MuiButton-softError btn btn-danger-soft btn-sm" id="prof-qr-remove-btn">
                  ${muiIconSlot("trash", "start")}<span class="MuiButton-label">Remove</span>
                </button>
              </div>
            </div>
          </div>
        `;
      }
      return `
        <div class="qr-upload-actions" style="align-items:center;justify-content:space-between;">
          <div class="form-hint">Auto-fills when you host a game.</div>
          <label class="MuiButtonBase-root MuiButton-root MuiButton-sizeSmall MuiButton-outlined MuiButton-outlinedSecondary btn btn-secondary btn-sm" style="cursor:pointer">
            ${muiIconSlot("upload", "start")}<span class="MuiButton-label">Upload QR</span>
            <input type="file" accept="image/*" id="prof-qr-input" class="sr-only" />
          </label>
        </div>
      `;
    }

    openModal(`
      <div class="bottom-sheet" role="dialog" aria-modal="true" aria-labelledby="edit-prof-title">
        <div class="sheet-handle"></div>
        <div class="sheet-header">
          <div>
            <h2 class="sheet-title" id="edit-prof-title">Edit Profile & Default UPI</h2>
            <div class="sheet-subtitle">Synced to WoWSQL · QR pre-fills when hosting</div>
          </div>
          <button type="button" class="MuiButtonBase-root MuiIconButton-root icon-btn" data-action="close-modal" aria-label="Close" style="width:40px;height:40px;">${icon("close")}</button>
        </div>
        <form id="edit-profile-form">
          <div class="form-group">
            <label for="prof-name" class="form-label">Name<span class="required-star">*</span></label>
            <input type="text" id="prof-name" class="form-input" placeholder="Please enter your name" value="${escapeHtml(p.name)}" required />
          </div>
          <div class="form-group">
            <label for="prof-mobile" class="form-label">Mobile Number<span class="required-star">*</span></label>
            <input type="tel" id="prof-mobile" class="form-input tabular" inputmode="numeric" maxlength="14" placeholder="Please enter 10-digit mobile number" value="${escapeHtml(p.mobile || "")}" required />
          </div>
          <div class="form-group">
            <label for="prof-neighborhood" class="form-label">Neighborhood</label>
            <input type="text" id="prof-neighborhood" class="form-input" placeholder="Please enter your neighborhood" value="${escapeHtml(p.neighborhood)}" />
          </div>
          <div class="form-group">
            <label for="prof-upi" class="form-label">Default UPI ID</label>
            <input type="text" id="prof-upi" class="form-input" placeholder="Please enter UPI ID here" value="${escapeHtml(p.upiId)}" />
          </div>
          <div class="form-group">
            <label for="prof-upi-mobile" class="form-label">Default UPI-linked Mobile</label>
            <input type="tel" id="prof-upi-mobile" class="form-input tabular" placeholder="Please enter UPI-linked mobile number" value="${escapeHtml(p.upiMobile)}" />
          </div>
          <div class="form-group">
            <div class="form-label">Default UPI QR Code</div>
            <div class="qr-upload-box" id="prof-qr-box">${renderProfileQrBox()}</div>
          </div>
          <button type="submit" class="MuiButtonBase-root MuiButton-root MuiButton-sizeLarge MuiButton-fullWidth MuiButton-contained MuiButton-containedPrimary btn btn-primary btn-lg btn-block">Save Profile</button>
        </form>
      </div>
    `);

    function bindProfileQrControls() {
      const fileInp = document.getElementById("prof-qr-input");
      if (fileInp) {
        fileInp.addEventListener("change", () => {
          if (fileInp.files && fileInp.files[0]) {
            readQrImageOptimized(fileInp.files[0], (dataUrl) => {
              draftQr = dataUrl;
              const box = document.getElementById("prof-qr-box");
              if (box) {
                box.innerHTML = renderProfileQrBox();
                bindProfileQrControls();
              }
              showToast("QR code ready — click Save Profile", "success");
            });
          }
        });
      }
      const remBtn = document.getElementById("prof-qr-remove-btn");
      if (remBtn) {
        remBtn.addEventListener("click", () => {
          draftQr = "";
          const box = document.getElementById("prof-qr-box");
          if (box) {
            box.innerHTML = renderProfileQrBox();
            bindProfileQrControls();
          }
          showToast("QR removed — click Save Profile", "info");
        });
      }
    }
    bindProfileQrControls();

    document.getElementById("edit-profile-form").addEventListener("submit", (e) => {
      e.preventDefault();
      const nameVal = document.getElementById("prof-name").value.trim();
      const mobDigits = normalizeDigits(document.getElementById("prof-mobile").value);
      if (!nameVal) {
        showToast("Name cannot be empty", "error");
        return;
      }
      if (mobDigits.length !== 10) {
        showToast("Enter a valid 10-digit mobile number", "error");
        return;
      }
      const mobFormatted = formatPhone(mobDigits);
      state.profile.name = nameVal;
      state.profile.mobile = mobFormatted;
      state.profile.id = getUserIdForMobile(mobDigits);
      state.profile.neighborhood = document.getElementById("prof-neighborhood").value.trim() || "Triplicane, Chennai";
      state.profile.upiId = document.getElementById("prof-upi").value.trim();
      state.profile.upiMobile = document.getElementById("prof-upi-mobile").value.trim();
      state.profile.qrDataUrl = draftQr;
      if (ui.hostForm && !ui.editingSessionId) {
        ui.hostForm.upiId = state.profile.upiId;
        ui.hostForm.upiMobile = state.profile.upiMobile;
        ui.hostForm.qrDataUrl = state.profile.qrDataUrl;
      }
      saveRememberedLogin(nameVal, mobFormatted, state.profile.rememberMe !== false);
      state.sessions.forEach((s) => {
        if (s.hostId === state.profile.id) {
          s.hostName = nameVal;
          const hostParticipant = s.participants.find((pt) => pt.isHost);
          if (hostParticipant) hostParticipant.name = nameVal;
        }
      });
      saveState(state);
      DB.upsertProfile(state.profile).catch((err) => {
        showToast((err && err.message) || "Could not sync profile to WoWSQL", "error");
      });
      closeModal();
      render();
      showToast("Profile updated", "success");
    });
  }

  /* ========================================================================
     Destructive Action Confirmations
     ======================================================================== */
  function openAddGuestSheet(sessionId) {
    const session = getSessionById(sessionId);
    if (!session || !isHost(session)) return;
    let guestStatus = "pending";

    openModal(`
      <div class="bottom-sheet" role="dialog" aria-modal="true" aria-labelledby="add-guest-title">
        <div class="sheet-handle"></div>
        <div class="sheet-header">
          <div>
            <h2 class="sheet-title" id="add-guest-title">Add Guest Player</h2>
            <div class="sheet-subtitle">${escapeHtml(session.venueName)} · ${formatCurrency(getCostPerPlayer(session))} share</div>
          </div>
          <button type="button" class="MuiButtonBase-root MuiIconButton-root icon-btn" data-action="close-modal" aria-label="Close" style="width:40px;height:40px;">${icon("close")}</button>
        </div>
        <form id="add-guest-form">
          <div class="form-group">
            <label for="guest-name" class="form-label">Guest Name<span class="required-star">*</span></label>
            <input type="text" id="guest-name" class="form-input" placeholder="Please enter guest name" autocomplete="off" required />
            <div class="form-error" id="err-guest-name">Please enter a guest name.</div>
          </div>
          <div class="form-group">
            <label for="guest-mobile" class="form-label">Mobile Number (Optional)</label>
            <input type="tel" id="guest-mobile" class="form-input tabular" inputmode="numeric" maxlength="14" placeholder="Please enter 10-digit mobile number" />
          </div>
          <div class="form-group">
            <div class="form-label">Payment Status</div>
            <div class="status-seg" role="group" aria-label="Guest payment status">
              <button type="button" class="seg-btn is-active--pending" data-guest-status="pending">Pending</button>
              <button type="button" class="seg-btn" data-guest-status="paid">Paid</button>
              <button type="button" class="seg-btn" data-guest-status="cash">Cash</button>
            </div>
          </div>
          <button type="submit" class="MuiButtonBase-root MuiButton-root MuiButton-sizeLarge MuiButton-fullWidth MuiButton-contained MuiButton-containedPrimary btn btn-primary btn-lg btn-block" id="save-guest-btn">${muiIconSlot("check", "start")}<span class="MuiButton-label">Add Guest to Roster</span></button>
        </form>
      </div>
    `);

    modalRootEl.querySelectorAll("[data-guest-status]").forEach((btn) => {
      btn.addEventListener("click", () => {
        guestStatus = btn.getAttribute("data-guest-status");
        modalRootEl.querySelectorAll("[data-guest-status]").forEach((b) => {
          const st = b.getAttribute("data-guest-status");
          b.className = "seg-btn" + (st === guestStatus ? ` is-active--${st}` : "");
        });
      });
    });

    const formEl = document.getElementById("add-guest-form");
    const nameEl = document.getElementById("guest-name");
    const mobEl = document.getElementById("guest-mobile");
    const errEl = document.getElementById("err-guest-name");
    nameEl.addEventListener("input", () => {
      nameEl.classList.remove("is-invalid");
      errEl.classList.remove("is-visible");
    });

    formEl.addEventListener("submit", (e) => {
      e.preventDefault();
      const cleanName = nameEl.value.trim();
      if (!cleanName) {
        nameEl.classList.add("is-invalid");
        errEl.classList.add("is-visible");
        nameEl.focus();
        return;
      }
      const digits = normalizeDigits(mobEl.value);
      const guest = {
        id: "p-" + Date.now(),
        userId: "guest-" + Date.now(),
        name: cleanName,
        mobile: digits.length === 10 ? formatPhone(digits) : mobEl.value.trim(),
        paymentStatus: guestStatus,
        method: guestStatus === "cash" ? "cash" : guestStatus === "pending" ? "later" : "upi",
        isHost: false,
      };
      const saveBtn = document.getElementById("save-guest-btn");
      if (saveBtn) saveBtn.disabled = true;
      DB.addParticipant(session.id, guest)
        .then(() => {
          session.participants.push(guest);
          closeModal();
          render();
          showToast(`${cleanName} added as guest`, "success");
        })
        .catch((err) => {
          if (saveBtn) saveBtn.disabled = false;
          showToast((err && err.message) || "Failed to add guest", "error");
        });
    });
  }

  let turfTownTimer = null;
  let lastFetchedTurfTownUrl = "";

  function isValidTurfTownUrl(raw) {
    const s = String(raw || "").trim();
    if (!s) return false;
    try {
      const u = new URL(/^https?:\/\//i.test(s) ? s : "https://" + s);
      return u.protocol === "https:" && u.hostname.includes(".") && u.pathname.length > 3;
    } catch (err) {
      return false;
    }
  }

  async function autofillFromTurfTown(overrideUrl) {
    if (!ui.hostForm) return;
    const inputEl = document.getElementById("host-turftown-url");
    const hintEl = document.getElementById("turftown-hint");
    const rawUrl = String(overrideUrl != null ? overrideUrl : (inputEl && inputEl.value) || ui.hostForm.turfTownUrl || "").trim();
    ui.hostForm.turfTownUrl = rawUrl;
    if (!isValidTurfTownUrl(rawUrl)) return;
    if (rawUrl === lastFetchedTurfTownUrl && (ui.hostForm.turfTownStatus === "success" || ui.hostForm.turfTownStatus === "warning")) return;

    ui.hostForm.turfTownStatus = "loading";
    ui.hostForm.turfTownMessage = "Reading booking link…";
    if (hintEl) {
      hintEl.className = "form-hint turftown-hint is-loading";
      hintEl.textContent = ui.hostForm.turfTownMessage;
    }

    try {
      const res = await fetch("/api/slot-import?url=" + encodeURIComponent(rawUrl));
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.message || "Couldn't read details from that link.");

      const d = ui.hostForm;
      const appName = json.provider || "Booking link";
      if (json.sport && SPORTS[json.sport]) d.sport = json.sport;
      if (json.venueName) d.venueName = json.venueName;
      if (json.venueLocation) d.venueLocation = json.venueLocation;
      if (json.lat && json.lon) {
        d.lat = json.lat;
        d.lon = json.lon;
        const coords = latLonToMapCoords(json.lat, json.lon);
        d.mapX = coords.x;
        d.mapY = coords.y;
      }
      if (json.date) d.date = json.date;
      if (json.startTime) d.startTime = json.startTime;
      if (json.durationMins) d.durationMins = Number(json.durationMins);
      if (json.endTime) d.endTime = json.endTime;
      else if (d.startTime) d.endTime = addMinutesToTime24(d.startTime, d.durationMins || 90).endTime;
      if (Number(json.totalCost) > 0) d.totalCost = String(json.totalCost);
      if (Number(json.capacity) >= 2) d.capacity = Math.min(40, Number(json.capacity));
      d.errors = {};
      lastFetchedTurfTownUrl = rawUrl;
      autofillHostDraftFromProfile(d);

      if (json.partial) {
        d.turfTownStatus = "warning";
        d.turfTownMessage = `Found partial details from ${appName} — please check any missing fields below.`;
        render();
        showToast(`Partial details loaded from ${appName}`, "info");
      } else {
        d.turfTownStatus = "success";
        d.turfTownMessage = `Autofilled from ${appName}: ${d.venueName || "Venue"} · ${formatDateLabel(d.date)} · ${formatTime12(d.startTime)}${Number(json.totalCost) > 0 ? " · " + formatCurrency(d.totalCost) : ""}`;
        render();
        showToast(`Autofilled from ${appName} — review & publish!`, "success");
      }
    } catch (err) {
      const msg = (err && err.message) || "Couldn't autofill from that link.";
      if (ui.hostForm) {
        ui.hostForm.turfTownStatus = "error";
        ui.hostForm.turfTownMessage = msg;
      }
      if (hintEl) {
        hintEl.className = "form-hint turftown-hint is-error";
        hintEl.textContent = msg;
      }
      showToast(msg, "error");
    }
  }

  function confirmLeaveSlot(sessionId) {
    const session = getSessionById(sessionId);
    if (!session || isHost(session)) return;
    const idx = session.participants.findIndex((p) => p.userId === state.profile.id);
    if (idx === -1) return;
    const me = session.participants[idx];
    const lifecycle = getSessionLifecycle(session);
    if (lifecycle !== "upcoming" && lifecycle !== "live") {
      showToast("You can only leave an upcoming or live slot.", "info");
      return;
    }
    const paidNote =
      me.paymentStatus === "paid"
        ? ` You're currently marked as <strong>Paid</strong> — contact <strong>${escapeHtml(session.hostName)}</strong> directly for any refund.`
        : me.paymentStatus === "cash"
        ? ` Remember to let <strong>${escapeHtml(session.hostName)}</strong> know so they don't expect cash.`
        : "";
    openConfirmDialog({
      tone: "danger",
      title: "Leave this slot?",
      body: `Give up your spot at <strong>${escapeHtml(session.venueName)}</strong> (${escapeHtml(formatDateLabel(session.date))} · ${escapeHtml(formatTime12(session.startTime))})?${paidNote}`,
      confirmLabel: "Leave Slot",
      onConfirm: () => {
        const snapshot = session.participants.slice();
        session.participants.splice(idx, 1);
        render();
        DB.deleteParticipant(me.id)
          .then(() => {
            showToast(`You left ${session.venueName}`, "info");
          })
          .catch((err) => {
            session.participants = snapshot;
            render();
            showToast((err && err.message) || "Couldn't leave slot. Please try again.", "error");
          });
      },
    });
  }

  function confirmRemoveParticipant(sessionId, participantId) {
    const session = getSessionById(sessionId);
    if (!session || !isHost(session)) return;
    const idx = session.participants.findIndex((p) => p.id === participantId);
    if (idx === -1) return;
    const player = session.participants[idx];
    if (player.isHost) {
      showToast("Host cannot be removed from their own session", "warning");
      return;
    }
    const statusLabel = player.paymentStatus === "paid" ? "Paid" : player.paymentStatus === "cash" ? "Cash" : "Pending";
    openConfirmDialog({
      tone: "danger",
      title: "Remove player?",
      body: `Remove <strong>${escapeHtml(player.name)}</strong> from <strong>${escapeHtml(session.venueName)}</strong>? Their payment record (${statusLabel}) will also be deleted.`,
      confirmLabel: "Remove Player",
      onConfirm: () => {
        const snapshot = session.participants.slice();
        session.participants.splice(idx, 1);
        render();
        DB.deleteParticipant(participantId)
          .then(() => showToast(`${player.name} removed from roster`, "info"))
          .catch((err) => {
            session.participants = snapshot;
            render();
            showToast((err && err.message) || "Failed to remove player", "error");
          });
      },
    });
  }

  function confirmCancelSession(id) {
    const session = getSessionById(id);
    if (!session) return;
    openConfirmDialog({
      tone: "danger",
      title: "Cancel this session?",
      body: `<strong>${escapeHtml(session.venueName)}</strong> (${escapeHtml(formatDateLabel(session.date))}) will be marked as Cancelled and moved to Previous Sessions.`,
      confirmLabel: "Cancel Session",
      onConfirm: () => {
        const prev = session.status;
        session.status = "cancelled";
        render();
        DB.updateSessionStatus(session.id, "cancelled")
          .then(() => showToast("Session cancelled", "info"))
          .catch((err) => {
            session.status = prev;
            render();
            showToast((err && err.message) || "Failed to cancel session", "error");
          });
      },
    });
  }

  function confirmCloseSession(id) {
    const session = getSessionById(id);
    if (!session) return;
    // STRICT RULE: Must clearly explain it does NOT auto-mark Pending/Cash as Paid
    openConfirmDialog({
      tone: "warning",
      title: "Close & archive session?",
      body: `Closing archives <strong>${escapeHtml(session.venueName)}</strong> (${escapeHtml(formatDateLabel(session.date))}) in Previous Sessions. <strong>Outstanding Pending or Cash payments will NOT be automatically marked as Paid</strong> — you can still update player payment statuses manually after archiving.`,
      confirmLabel: "Close & Archive",
      onConfirm: () => {
        const prev = session.status;
        session.status = "archived";
        render();
        DB.updateSessionStatus(session.id, "archived")
          .then(() => showToast("Session archived — payment statuses unchanged", "success"))
          .catch((err) => {
            session.status = prev;
            render();
            showToast((err && err.message) || "Failed to archive session", "error");
          });
      },
    });
  }

  /* ========================================================================
     Global Delegated Event Listeners
     ======================================================================== */
  document.addEventListener("click", (e) => {
    // 1. Outside click closes venue dropdown and date picker popover automatically
    if (ui.venueDropdownOpen && !e.target.closest("#venue-combo")) {
      ui.venueDropdownOpen = false;
      const dd = document.getElementById("venue-dropdown");
      if (dd) dd.classList.remove("is-open");
    }
    if (ui.datePickerOpen && !e.target.closest("#date-picker-wrap")) {
      ui.datePickerOpen = false;
      refreshDatePopover();
    }
    if (ui.timePickerOpen && !e.target.closest("#time-picker-wrap")) {
      ui.timePickerOpen = false;
      refreshTimePopover();
    }
    const helpWrap = document.getElementById("import-help-wrap");
    if (helpWrap && helpWrap.classList.contains("is-open") && !e.target.closest("#import-help-wrap")) {
      helpWrap.classList.remove("is-open");
      const hBtn = helpWrap.querySelector(".help-tip-btn");
      if (hBtn) hBtn.setAttribute("aria-expanded", "false");
    }

    // 2. Nav button
    const navBtn = e.target.closest("[data-nav]");
    if (navBtn) {
      e.preventDefault();
      if (modalRootEl.classList.contains("is-open")) closeModal();
      navigateTo(navBtn.getAttribute("data-nav"));
      return;
    }

    // 3. Action dispatcher — ignore clicks on disabled buttons inside clickable cards
    if (e.target.closest("button:disabled")) return;
    const actEl = e.target.closest("[data-action]");
    if (!actEl) return;
    const action = actEl.getAttribute("data-action");
    const id = actEl.getAttribute("data-id");

    switch (action) {
      case "retry-load":
        syncFromDatabase(true);
        break;

      case "close-modal":
        closeModal();
        break;

      case "toggle-theme":
        currentTheme = applyTheme(currentTheme === "dark" ? "light" : "dark");
        render();
        showToast(currentTheme === "dark" ? "Baroworks dark theme enabled" : "Modern Minimal light theme enabled", "info");
        break;

      case "toggle-search":
        ui.searchOpen = !ui.searchOpen;
        render();
        if (ui.searchOpen) {
          window.setTimeout(() => {
            const inp = document.getElementById("explore-search-input");
            if (inp) inp.focus();
          }, 40);
        }
        break;

      case "clear-search":
        ui.searchQuery = "";
        render();
        break;

      case "filter-sport":
        ui.selectedSport = actEl.getAttribute("data-sport") || "all";
        render();
        break;

      case "lb-filter-sport":
        ui.leaderboardSport = actEl.getAttribute("data-sport") || "all";
        render();
        break;

      case "lb-sort": {
        const col = actEl.getAttribute("data-col") || "rank";
        const cur = ui.leaderboardSort || { col: "rank", dir: "asc" };
        if (cur.col === col) {
          ui.leaderboardSort = { col, dir: cur.dir === "asc" ? "desc" : "asc" };
        } else {
          const defaultDir = col === "rank" || col === "name" ? "asc" : "desc";
          ui.leaderboardSort = { col, dir: defaultDir };
        }
        render();
        break;
      }

      case "reset-filters":
        ui.selectedSport = "all";
        ui.searchQuery = "";
        ui.searchOpen = false;
        render();
        break;

      case "open-detail":
        navigateTo("detail", {
          sessionId: id,
          backTarget: actEl.getAttribute("data-back") || (ui.view === "my-sessions" ? "my-sessions" : ui.view === "profile" ? "profile" : "explore"),
        });
        break;

      case "go-back":
        navigateTo(ui.backTarget || "explore");
        break;

      case "go-manage-back":
        navigateTo("my-sessions");
        break;

      case "open-manage":
        navigateTo("manage", { sessionId: id });
        break;

      case "edit-session":
        navigateTo("host", { editSessionId: id });
        break;

      case "cancel-edit":
        navigateTo(ui.activeSessionId ? "manage" : "my-sessions", { sessionId: ui.activeSessionId });
        break;

      case "quick-join":
      case "open-join":
        openJoinSheet(id, "join");
        break;

      case "open-pass":
        openJoinSheet(id, "pass");
        break;

      case "open-pay":
        openJoinSheet(id, "pay");
        break;

      case "share-session":
        e.stopPropagation();
        shareSessionLink(id);
        break;

      case "open-add-guest":
        openAddGuestSheet(id);
        break;

      case "confirm-leave":
        e.stopPropagation();
        confirmLeaveSlot(id);
        break;

      case "confirm-remove-participant":
        confirmRemoveParticipant(id, actEl.getAttribute("data-pid"));
        break;

      case "toggle-import-help": {
        e.stopPropagation();
        const wrap = document.getElementById("import-help-wrap");
        if (wrap) {
          const open = wrap.classList.toggle("is-open");
          actEl.setAttribute("aria-expanded", open ? "true" : "false");
        }
        break;
      }

      case "pick-sport":
        if (ui.hostForm) {
          ui.hostForm.sport = actEl.getAttribute("data-sport");
          appViewEl.querySelectorAll(".sport-option").forEach((b) => {
            b.classList.toggle("is-selected", b.getAttribute("data-sport") === ui.hostForm.sport);
          });
        }
        break;

      case "toggle-date-picker":
        if (ui.timePickerOpen) {
          ui.timePickerOpen = false;
          refreshTimePopover();
        }
        if (!ui.datePickerOpen) {
          const curIso = (ui.hostForm && ui.hostForm.date) || "";
          const pts = curIso.split("-").map(Number);
          const base = pts.length === 3 && pts[0] ? new Date(pts[0], pts[1] - 1, pts[2]) : new Date();
          ui.dpYear = base.getFullYear();
          ui.dpMonth = base.getMonth();
        }
        ui.datePickerOpen = !ui.datePickerOpen;
        refreshDatePopover();
        break;

      case "dp-prev":
        if (ui.dpMonth === 0) {
          ui.dpMonth = 11;
          ui.dpYear -= 1;
        } else {
          ui.dpMonth -= 1;
        }
        refreshDatePopover();
        break;

      case "dp-next":
        if (ui.dpMonth === 11) {
          ui.dpMonth = 0;
          ui.dpYear += 1;
        } else {
          ui.dpMonth += 1;
        }
        refreshDatePopover();
        break;

      case "dp-today": {
        const todayIso = toIsoDate(new Date());
        if (ui.hostForm) ui.hostForm.date = todayIso;
        const hiddenEl = document.getElementById("host-date");
        if (hiddenEl) hiddenEl.value = todayIso;
        const txtEl = document.getElementById("date-trigger-text");
        if (txtEl) {
          txtEl.textContent = formatLongDate(todayIso);
          txtEl.classList.remove("is-placeholder");
        }
        const errEl = document.getElementById("err-date");
        if (errEl) errEl.classList.remove("is-visible");
        const trigEl = document.getElementById("date-picker-trigger");
        if (trigEl) trigEl.classList.remove("is-invalid");
        ui.datePickerOpen = false;
        refreshDatePopover();
        break;
      }

      case "dp-select": {
        const pickedIso = actEl.getAttribute("data-date");
        if (pickedIso && ui.hostForm) {
          ui.hostForm.date = pickedIso;
          const hiddenEl = document.getElementById("host-date");
          if (hiddenEl) hiddenEl.value = pickedIso;
          const txtEl = document.getElementById("date-trigger-text");
          if (txtEl) {
            txtEl.textContent = formatLongDate(pickedIso);
            txtEl.classList.remove("is-placeholder");
          }
          const errEl = document.getElementById("err-date");
          if (errEl) errEl.classList.remove("is-visible");
          const trigEl = document.getElementById("date-picker-trigger");
          if (trigEl) trigEl.classList.remove("is-invalid");
        }
        ui.datePickerOpen = false;
        refreshDatePopover();
        break;
      }

      case "toggle-time-picker":
        if (ui.datePickerOpen) {
          ui.datePickerOpen = false;
          refreshDatePopover();
        }
        ui.timePickerOpen = !ui.timePickerOpen;
        refreshTimePopover();
        break;

      case "tp-close":
        ui.timePickerOpen = false;
        refreshTimePopover();
        break;

      case "wheel-pick": {
        if (!ui.hostForm) break;
        const wType = actEl.getAttribute("data-wheel");
        const val = actEl.getAttribute("data-val");
        const parts = parseTime24ToParts(ui.hostForm.startTime);
        if (wType === "hour") parts.hour12 = Number(val);
        else if (wType === "min") parts.minute = Number(val);
        else if (wType === "mer") parts.meridiem = val;
        ui.hostForm.startTime = partsToTime24(parts.hour12, parts.minute, parts.meridiem);
        const colId = wType === "hour" ? "wheel-hour" : wType === "min" ? "wheel-min" : "wheel-mer";
        const col = document.getElementById(colId);
        if (col) {
          col.querySelectorAll(".wheel-item").forEach((it) => {
            it.classList.toggle("is-selected", it.getAttribute("data-val") === val);
          });
          scrollWheelToSelected(colId, true);
        }
        updateSlotSummaryUi();
        break;
      }

      case "pick-duration": {
        const mins = Number(actEl.getAttribute("data-mins")) || 90;
        if (ui.hostForm) {
          ui.hostForm.durationMins = mins;
          appViewEl.querySelectorAll(".duration-pill").forEach((b) => {
            b.classList.toggle("is-selected", Number(b.getAttribute("data-mins")) === mins);
          });
          updateSlotSummaryUi();
        }
        break;
      }

      case "dp-close":
        ui.datePickerOpen = false;
        refreshDatePopover();
        break;

      case "close-venue-dropdown":
        ui.venueDropdownOpen = false;
        const dd = document.getElementById("venue-dropdown");
        if (dd) dd.classList.remove("is-open");
        break;

      case "select-osm-venue": {
        const idx = Number(actEl.getAttribute("data-osm-idx"));
        const item = osmResults[idx];
        if (item && ui.hostForm) {
          const shortName = item.name || (item.display_name || "").split(",")[0].trim() || "Venue";
          const addr = item.display_name || shortName;
          const coords = latLonToMapCoords(item.lat, item.lon);
          ui.hostForm.venueLocation = addr;
          ui.hostForm.lat = item.lat;
          ui.hostForm.lon = item.lon;
          ui.hostForm.mapX = coords.x;
          ui.hostForm.mapY = coords.y;
          if (!ui.hostForm.venueName.trim()) {
            ui.hostForm.venueName = shortName;
            const vnEl = document.getElementById("host-venue-name");
            if (vnEl) vnEl.value = shortName;
          }
          const locEl = document.getElementById("host-venue-location");
          if (locEl) {
            locEl.value = addr;
            locEl.classList.remove("is-invalid");
          }
          const errEl = document.getElementById("err-venueLocation");
          if (errEl) errEl.classList.remove("is-visible");
          ui.venueDropdownOpen = false;
          const ddEl = document.getElementById("venue-dropdown");
          if (ddEl) ddEl.classList.remove("is-open");
          updateVerifyMapsLink();
        }
        break;
      }

      case "cap-dec":
        if (ui.hostForm) {
          ui.hostForm.capacity = Math.max(2, (Number(ui.hostForm.capacity) || 2) - 1);
          const capEl = document.getElementById("host-capacity");
          if (capEl) capEl.value = ui.hostForm.capacity;
          updateCalcBannerLive();
        }
        break;

      case "cap-inc":
        if (ui.hostForm) {
          ui.hostForm.capacity = Math.min(40, (Number(ui.hostForm.capacity) || 2) + 1);
          const capEl = document.getElementById("host-capacity");
          if (capEl) capEl.value = ui.hostForm.capacity;
          updateCalcBannerLive();
        }
        break;

      case "confirm-remove-qr":
        openConfirmDialog({
          tone: "danger",
          title: "Remove QR code?",
          body: "Players paying via UPI will see a clean auto-generated Aada Va QR code instead.",
          confirmLabel: "Remove QR",
          onConfirm: () => {
            if (ui.hostForm) ui.hostForm.qrDataUrl = "";
            render();
            showToast("QR image removed", "info");
          },
        });
        break;

      case "toggle-prev-accordion":
        ui.prevExpanded = !ui.prevExpanded;
        render();
        break;

      case "confirm-cancel":
        confirmCancelSession(id);
        break;

      case "confirm-close":
        confirmCloseSession(id);
        break;

      case "manage-filter":
        ui.manageFilter = actEl.getAttribute("data-filter") || "all";
        render();
        break;

      case "set-pay-status": {
        const s = getSessionById(id);
        const pid = actEl.getAttribute("data-pid");
        const nextStatus = actEl.getAttribute("data-status");
        if (s && pid && nextStatus) {
          const player = s.participants.find((p) => p.id === pid);
          if (player) {
            const prevStatus = player.paymentStatus;
            player.paymentStatus = nextStatus;
            render();
            DB.updateParticipant(pid, { paymentStatus: nextStatus }).catch((err) => {
              player.paymentStatus = prevStatus;
              render();
              showToast((err && err.message) || "Failed to update payment status", "error");
            });
          }
        }
        break;
      }

      case "profile-tab":
        ui.profileTab = actEl.getAttribute("data-tab") || "hosted";
        render();
        break;

      case "open-edit-profile":
        openEditProfileModal();
        break;

      case "confirm-sign-out":
        openConfirmDialog({
          tone: "danger",
          title: "Sign out?",
          body: "Your data stays safely stored in WoWSQL. You can sign back in anytime with your name and mobile number.",
          confirmLabel: "Sign Out",
          onConfirm: () => {
            if (state.profile.rememberMe !== false) {
              saveRememberedLogin(state.profile.name, state.profile.mobile, true);
            }
            state.profile.signedOut = true;
            saveState(state);
            ui.view = "login";
            render();
            showToast("Signed out — login remembered", "info");
          },
        });
        break;

      case "open-login":
        ui.view = "login";
        render();
        window.scrollTo({ top: 0, behavior: "instant" });
        break;

      case "sign-back-in":
        if (!state.profile.mobile) {
          ui.view = "login";
          render();
          break;
        }
        state.profile.signedOut = false;
        saveState(state);
        render();
        showToast(`Welcome back, ${state.profile.name.split(" ")[0]}!`, "success");
        break;
    }
  });

  /* Click anywhere on date/time inputs opens native picker via showPicker() */
  document.addEventListener("click", (e) => {
    const inp = e.target.closest('input[data-native-picker="true"]');
    if (inp && typeof inp.showPicker === "function") {
      try {
        inp.showPicker();
      } catch (err) {
        // Safely ignore if browser restricts showPicker
      }
    }
  });

  /* Escape closes venue dropdown, date picker popover, or modal */
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (modalRootEl.classList.contains("is-open")) {
        closeModal();
      } else if (ui.timePickerOpen) {
        ui.timePickerOpen = false;
        refreshTimePopover();
      } else if (ui.datePickerOpen) {
        ui.datePickerOpen = false;
        refreshDatePopover();
      } else if (ui.venueDropdownOpen) {
        ui.venueDropdownOpen = false;
        const dd = document.getElementById("venue-dropdown");
        if (dd) dd.classList.remove("is-open");
      } else {
        const hw = document.getElementById("import-help-wrap");
        if (hw && hw.classList.contains("is-open")) {
          hw.classList.remove("is-open");
          const hb = hw.querySelector(".help-tip-btn");
          if (hb) hb.setAttribute("aria-expanded", "false");
        }
      }
    }
  });

  /* Focus opens venue dropdown and refreshes OpenStreetMap suggestions */
  document.addEventListener("focusin", (e) => {
    if (e.target.id === "host-venue-location") {
      ui.venueDropdownOpen = true;
      const dd = document.getElementById("venue-dropdown");
      if (dd) dd.classList.add("is-open");
      if (e.target.value.trim().length >= 2 && osmStatus === "idle") {
        triggerOsmSearch(e.target.value);
      }
    }
  });

  /* Input delegation for search + live host form syncing */
  document.addEventListener("input", (e) => {
    const target = e.target;

    if (target.id === "explore-search-input") {
      ui.searchQuery = target.value;
      // Preserve input focus while updating filtered grid & clear button
      const cursor = target.selectionStart;
      render();
      const refocused = document.getElementById("explore-search-input");
      if (refocused) {
        refocused.focus();
        try {
          refocused.setSelectionRange(cursor, cursor);
        } catch (err) {}
      }
      return;
    }

    if (!ui.hostForm) return;

    if (target.id === "host-turftown-url") {
      ui.hostForm.turfTownUrl = target.value;
      clearTimeout(turfTownTimer);
      const val = target.value.trim();
      if (!val) {
        ui.hostForm.turfTownStatus = "";
        ui.hostForm.turfTownMessage = "";
        lastFetchedTurfTownUrl = "";
        const hintEl = document.getElementById("turftown-hint");
        if (hintEl) {
          hintEl.className = "form-hint turftown-hint";
          hintEl.textContent = "Paste any booking link and the form fills in automatically.";
        }
      } else if (isValidTurfTownUrl(val) && val !== lastFetchedTurfTownUrl) {
        turfTownTimer = setTimeout(() => autofillFromTurfTown(val), 450);
      }
    } else if (target.id === "host-venue-name") {
      ui.hostForm.venueName = target.value;
      updateVerifyMapsLink();
    } else if (target.id === "host-venue-location") {
      ui.hostForm.venueLocation = target.value;
      ui.hostForm.lat = "";
      ui.hostForm.lon = "";
      ui.venueDropdownOpen = true;
      const dd = document.getElementById("venue-dropdown");
      if (dd) dd.classList.add("is-open");
      triggerOsmSearch(target.value);
      updateVerifyMapsLink();
    } else if (target.id === "host-date") {
      ui.hostForm.date = target.value;
    } else if (target.id === "host-start-time") {
      ui.hostForm.startTime = target.value;
    } else if (target.id === "host-end-time") {
      ui.hostForm.endTime = target.value;
    } else if (target.id === "host-total-cost") {
      ui.hostForm.totalCost = target.value;
      updateCalcBannerLive();
    } else if (target.id === "host-capacity") {
      ui.hostForm.capacity = parseInt(target.value, 10) || 2;
      updateCalcBannerLive();
    } else if (target.id === "host-upi-id") {
      ui.hostForm.upiId = target.value;
    } else if (target.id === "host-upi-mobile") {
      ui.hostForm.upiMobile = target.value;
    }
  });

  /* Change delegation for toggles & QR file upload */
  document.addEventListener("change", (e) => {
    const target = e.target;

    if (target.id === "host-allow-cash" && ui.hostForm) {
      ui.hostForm.allowCash = target.checked;
      return;
    }

    if (target.id === "pref-dark-theme") {
      currentTheme = applyTheme(target.checked ? "dark" : "light");
      render();
      showToast(currentTheme === "dark" ? "Baroworks dark theme enabled" : "Modern Minimal light theme enabled", "info");
      return;
    }

    if (target.id === "pref-reminders") {
      state.profile.reminders = target.checked;
      saveState(state);
      DB.upsertProfile(state.profile).catch(() => {});
      showToast(target.checked ? "Session reminders enabled" : "Session reminders muted", "info");
      return;
    }

    if (target.id === "pref-default-cash") {
      state.profile.defaultCashAllowed = target.checked;
      saveState(state);
      DB.upsertProfile(state.profile).catch(() => {});
      showToast(target.checked ? "Cash allowed by default" : "UPI-only by default", "info");
      return;
    }

    if (target.id === "qr-file-input" && target.files && target.files[0]) {
      readQrImageOptimized(target.files[0], (dataUrl) => {
        if (ui.hostForm) {
          ui.hostForm.qrDataUrl = dataUrl;
          render();
          showToast("QR code uploaded", "success");
        }
      });
    }
  });

  /* Login Form Submit (Name + Mobile Number with memory) */
  document.addEventListener("submit", (e) => {
    if (e.target.id !== "login-form") return;
    e.preventDefault();
    const nameEl = document.getElementById("login-name");
    const mobEl = document.getElementById("login-mobile");
    const remEl = document.getElementById("login-remember");
    const nameErr = document.getElementById("err-login-name");
    const mobErr = document.getElementById("err-login-mobile");

    const cleanName = (nameEl && nameEl.value.trim()) || "";
    const digits = normalizeDigits(mobEl && mobEl.value);
    let invalid = false;

    if (!cleanName) {
      if (nameEl) nameEl.classList.add("is-invalid");
      if (nameErr) nameErr.classList.add("is-visible");
      invalid = true;
    } else {
      if (nameEl) nameEl.classList.remove("is-invalid");
      if (nameErr) nameErr.classList.remove("is-visible");
    }

    if (digits.length !== 10) {
      if (mobEl) mobEl.classList.add("is-invalid");
      if (mobErr) mobErr.classList.add("is-visible");
      invalid = true;
    } else {
      if (mobEl) mobEl.classList.remove("is-invalid");
      if (mobErr) mobErr.classList.remove("is-visible");
    }

    if (invalid) return;

    const formatted = formatPhone(digits);
    const remember = remEl ? remEl.checked : true;
    const prevDigits = normalizeDigits(state.profile.mobile);
    if (prevDigits && prevDigits !== digits) {
      state.profile.upiId = "";
      state.profile.upiMobile = "";
      state.profile.qrDataUrl = "";
      ui.hostForm = null;
    }
    state.profile.id = getUserIdForMobile(digits);
    state.profile.name = cleanName;
    state.profile.mobile = formatted;
    state.profile.rememberMe = remember;
    state.profile.signedOut = false;
    saveRememberedLogin(cleanName, formatted, remember);
    saveState(state);
    ui.view = "explore";
    render();
    window.scrollTo({ top: 0, behavior: "instant" });
    showToast(`Welcome, ${cleanName.split(" ")[0]}!`, "success");
    syncFromDatabase(false);
  });

  /* Host Form Submit */
  document.addEventListener("submit", (e) => {
    if (e.target.id !== "host-session-form") return;
    e.preventDefault();
    if (!ui.hostForm) return;

    // Sync latest values from DOM just in case
    const getVal = (sel) => {
      const el = document.getElementById(sel);
      return el ? el.value : "";
    };
    ui.hostForm.venueName = getVal("host-venue-name");
    ui.hostForm.venueLocation = getVal("host-venue-location");
    ui.hostForm.date = getVal("host-date");
    ui.hostForm.startTime = getVal("host-start-time") || ui.hostForm.startTime;
    ui.hostForm.endTime = addMinutesToTime24(ui.hostForm.startTime, ui.hostForm.durationMins || 90).endTime;
    ui.hostForm.totalCost = getVal("host-total-cost");
    ui.hostForm.capacity = parseInt(getVal("host-capacity"), 10);
    ui.hostForm.upiId = getVal("host-upi-id");
    ui.hostForm.upiMobile = getVal("host-upi-mobile");
    const cashEl = document.getElementById("host-allow-cash");
    if (cashEl) ui.hostForm.allowCash = cashEl.checked;

    const errors = validateHostForm(ui.hostForm);
    ui.hostForm.errors = errors;
    if (Object.keys(errors).length > 0) {
      render();
      showToast("Please fix the highlighted fields", "error");
      return;
    }

    const d = ui.hostForm;
    const isEditing = Boolean(ui.editingSessionId);

    // Use OpenStreetMap selected pin coordinates directly (default center if custom address)
    const mapX = d.mapX || 210;
    const mapY = d.mapY || 110;

    let savedSession;
    if (isEditing) {
      savedSession = getSessionById(ui.editingSessionId);
      if (savedSession) {
        savedSession.sport = d.sport;
        savedSession.title = getAutoTitle(d);
        savedSession.venueName = d.venueName.trim();
        savedSession.venueLocation = d.venueLocation.trim();
        savedSession.mapX = mapX;
        savedSession.mapY = mapY;
        savedSession.date = d.date;
        savedSession.startTime = d.startTime;
        savedSession.endTime = d.endTime;
        savedSession.totalCost = Number(d.totalCost);
        savedSession.capacity = Number(d.capacity);
        savedSession.allowCash = Boolean(d.allowCash);
        savedSession.upiId = d.upiId.trim();
        savedSession.upiMobile = d.upiMobile.trim();
        savedSession.qrDataUrl = d.qrDataUrl || "";
        // Preserves participants & payment statuses strictly!
      }
    } else {
      savedSession = {
        id: "sess-" + Date.now(),
        sport: d.sport,
        title: SPORTS[d.sport].autoTitle,
        venueName: d.venueName.trim(),
        venueLocation: d.venueLocation.trim(),
        mapX,
        mapY,
        date: d.date,
        startTime: d.startTime,
        endTime: d.endTime,
        totalCost: Number(d.totalCost),
        capacity: Number(d.capacity),
        allowCash: Boolean(d.allowCash),
        upiId: d.upiId.trim(),
        upiMobile: d.upiMobile.trim(),
        qrDataUrl: d.qrDataUrl || "",
        hostId: state.profile.id,
        hostName: state.profile.name,
        status: "active",
        participants: [
          {
            id: "p-" + Date.now(),
            name: state.profile.name,
            mobile: state.profile.mobile || "",
            userId: state.profile.id,
            paymentStatus: "paid",
            method: "upi",
            isHost: true,
          },
        ],
      };
    }

    if (!state.profile.id || !state.profile.mobile) {
      ui.view = "login";
      render();
      showToast("Please sign in with your name and mobile first", "warning");
      return;
    }

    const upiSavedToProfile = syncProfileUpiFromHostDraft(d);
    const submitBtn = e.target.querySelector('button[type="submit"]');
    if (submitBtn) submitBtn.disabled = true;

    (async () => {
      try {
        await DB.upsertProfile(state.profile);
        if (isEditing && savedSession) {
          await DB.updateSession(savedSession);
        } else if (savedSession) {
          await DB.createSession(savedSession);
          state.sessions.unshift(savedSession);
        }
        ui.editingSessionId = null;
        ui.hostForm = null;
        ui.hostFormSnapshot = "";
        lastFetchedTurfTownUrl = "";
        render();
        if (upiSavedToProfile) {
          showToast("UPI details saved to your profile for future games", "info");
        }
        openHostSuccessModal(savedSession, isEditing);
      } catch (err) {
        if (submitBtn) submitBtn.disabled = false;
        showToast(
          err && err.code === "DATA_API_DISABLED"
            ? "Enable Data API in WoWSQL → Project Settings → API"
            : (err && err.message) || "Failed to save session to WoWSQL",
          "error"
        );
      }
    })();
  });

  /* Material UI TouchRipple effect for all .MuiButtonBase-root buttons */
  document.addEventListener("pointerdown", (e) => {
    const btn = e.target.closest(".MuiButtonBase-root, .btn, .icon-btn, .filter-chip, .pay-method-btn, .copy-btn, .dropdown-close-pill");
    if (!btn || btn.disabled || btn.getAttribute("aria-disabled") === "true") return;
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const rect = btn.getBoundingClientRect();
    const size = Math.max(rect.width, rect.height);
    const ripple = document.createElement("span");
    ripple.className = "MuiTouchRipple-ripple";
    ripple.style.width = `${size}px`;
    ripple.style.height = `${size}px`;
    ripple.style.left = `${e.clientX - rect.left - size / 2}px`;
    ripple.style.top = `${e.clientY - rect.top - size / 2}px`;
    btn.appendChild(ripple);
    ripple.addEventListener("animationend", () => ripple.remove(), { once: true });
    setTimeout(() => { if (ripple.parentNode) ripple.remove(); }, 650);
  });

  /* Auto-fetch when user pastes a Turf Town game link */
  document.addEventListener("paste", (e) => {
    const target = e.target;
    if (!target || target.id !== "host-turftown-url" || !ui.hostForm) return;
    setTimeout(() => {
      const val = (target.value || "").trim();
      if (isValidTurfTownUrl(val)) {
        clearTimeout(turfTownTimer);
        autofillFromTurfTown(val);
      }
    }, 60);
  });

  /* Warn before closing/refreshing browser tab with unsaved Host form changes */
  window.addEventListener("beforeunload", (e) => {
    if (isHostFormDirty()) {
      e.preventDefault();
      e.returnValue = "";
    }
  });

  /* Network offline/online awareness */
  window.addEventListener("offline", () => {
    isOffline = true;
    render();
    showToast("You're offline", "warning");
  });
  window.addEventListener("online", () => {
    isOffline = false;
    syncFromDatabase(true);
  });

  /* Initial Boot: allow direct view of shared slot link (?session=<id>) */
  if (pendingSharedSessionId) {
    render();
    syncFromDatabase(false);
  } else if (!state.profile.mobile || state.profile.signedOut) {
    ui.view = "login";
    isLoading = false;
    render();
  } else {
    render();
    syncFromDatabase(false);
  }
})();
