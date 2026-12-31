/* ==========================================================================
   Aada Va — Reusable Inline SVG Icons, Map, QR Generator & Formatters
   ========================================================================== */

(function () {
  "use strict";

  function escapeHtml(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function getInitials(name) {
    const parts = String(name || "TF")
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    if (parts.length === 0) return "TF";
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  function formatCurrency(amount) {
    const n = Math.round(Number(amount) || 0);
    return "₹" + n.toLocaleString("en-IN");
  }

  function getCostPerPlayer(session) {
    const total = Math.max(0, Number(session.totalCost) || 0);
    const cap = Math.max(1, Number(session.capacity) || 1);
    return Math.round(total / cap);
  }

  function formatDateLabel(isoDate) {
    if (!isoDate) return "";
    const parts = isoDate.split("-").map(Number);
    if (parts.length !== 3) return isoDate;
    const target = new Date(parts[0], parts[1] - 1, parts[2]);
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const diffDays = Math.round((target.getTime() - today.getTime()) / 86400000);

    const dayMonth = target.toLocaleDateString("en-IN", {
      weekday: "short",
      day: "numeric",
      month: "short",
    });

    if (diffDays === 0) return `Today · ${target.toLocaleDateString("en-IN", { day: "numeric", month: "short" })}`;
    if (diffDays === 1) return `Tomorrow · ${target.toLocaleDateString("en-IN", { day: "numeric", month: "short" })}`;
    if (diffDays === -1) return `Yesterday · ${target.toLocaleDateString("en-IN", { day: "numeric", month: "short" })}`;
    return dayMonth;
  }

  function formatTime12(time24) {
    if (!time24 || !time24.includes(":")) return time24 || "";
    const [hStr, mStr] = time24.split(":");
    let h = parseInt(hStr, 10);
    const m = String(parseInt(mStr, 10)).padStart(2, "0");
    if (Number.isNaN(h)) return time24;
    const period = h >= 12 ? "PM" : "AM";
    h = h % 12 || 12;
    return `${h}:${m} ${period}`;
  }

  function getSessionEndDate(session) {
    const [y, mo, d] = (session.date || "").split("-").map(Number);
    const [eh, em] = (session.endTime || "23:59").split(":").map(Number);
    if (!y || !mo || !d) return new Date(0);
    return new Date(y, mo - 1, d, eh || 0, em || 0, 0, 0);
  }

  function getSessionStartDate(session) {
    const [y, mo, d] = (session.date || "").split("-").map(Number);
    const [sh, sm] = (session.startTime || "00:00").split(":").map(Number);
    if (!y || !mo || !d) return new Date(0);
    return new Date(y, mo - 1, d, sh || 0, sm || 0, 0, 0);
  }

  /**
   * Returns derived lifecycle state for a session:
   * 'cancelled' | 'archived' | 'completed' | 'live' | 'upcoming'
   */
  function getSessionLifecycle(session) {
    if (session.status === "cancelled") return "cancelled";
    if (session.status === "archived") return "archived";
    const now = Date.now();
    const start = getSessionStartDate(session).getTime();
    const end = getSessionEndDate(session).getTime();
    if (end <= now) return "completed";
    if (start <= now && now < end) return "live";
    return "upcoming";
  }

  function isSessionPrevious(session) {
    const state = getSessionLifecycle(session);
    return state === "completed" || state === "archived" || state === "cancelled";
  }

  function buildMapsUrl(query) {
    return "https://www.openstreetmap.org/search?query=" + encodeURIComponent(query || "Triplicane Chennai");
  }

  /* ========================================================================
     Inline SVG Brand Crest & Crisp UI Icons
     ======================================================================== */
  function crestSvg() {
    return `
      <svg viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <path d="M18 9H46C49.5 9 51 11.4 50 14.8L43.2 41.2C42.4 44.3 39.8 46.5 36.6 46.5H9.2C5.7 46.5 4.2 44.1 5.2 40.7L12 14.3C12.8 11.2 15.4 9 18 9Z" fill="#FFD60A" stroke="#08203A" stroke-width="4.2" stroke-linejoin="round"/>
        <circle cx="28" cy="27.8" r="14.5" fill="#FF7A1A" stroke="#08203A" stroke-width="3.6"/>
        <path d="M19.5 18.8C23.5 15.8 29.2 15.5 33.8 18" stroke="#FFA95C" stroke-width="2.4" stroke-linecap="round"/>
        <circle cx="24" cy="22.5" r="2.1" fill="#08203A"/>
        <circle cx="32.5" cy="22.8" r="2.1" fill="#08203A"/>
        <circle cx="21" cy="29.5" r="2.1" fill="#08203A"/>
        <circle cx="28.5" cy="28.8" r="2.1" fill="#08203A"/>
        <circle cx="35.8" cy="29.8" r="2.1" fill="#08203A"/>
        <circle cx="27.2" cy="35.8" r="2.1" fill="#08203A"/>
        <path d="M61 9H89C92.5 9 94 11.4 93 14.8L86.2 41.2C85.4 44.3 82.8 46.5 79.6 46.5H52.2C48.7 46.5 47.2 44.1 48.2 40.7L55 14.3C55.8 11.2 58.4 9 61 9Z" fill="#0AA2C0" stroke="#08203A" stroke-width="4.2" stroke-linejoin="round"/>
        <g transform="translate(70 28) rotate(-38) translate(-70 -28)">
          <path d="M56.5 13L83.5 13L76.2 31.5H63.8L56.5 13Z" fill="#FFFFFF" stroke="#08203A" stroke-width="3.2" stroke-linejoin="round"/>
          <path d="M62.5 13L66.8 31.5M70 13V31.5M77.5 13L73.2 31.5M59.8 22H80.2" stroke="#08203A" stroke-width="2" stroke-linecap="round"/>
          <rect x="63.4" y="31" width="13.2" height="4.4" rx="1.2" fill="#DC2626" stroke="#08203A" stroke-width="2.6"/>
          <path d="M63.8 35.4H76.2C76.2 40.6 73.6 43.2 70 43.2C66.4 43.2 63.8 40.6 63.8 35.4Z" fill="#FFFFFF" stroke="#08203A" stroke-width="3" stroke-linejoin="round"/>
        </g>
        <path d="M18 53.5H46C49.5 53.5 51 55.9 50 59.3L43.2 85.7C42.4 88.8 39.8 91 36.6 91H9.2C5.7 91 4.2 88.6 5.2 85.2L12 58.8C12.8 55.7 15.4 53.5 18 53.5Z" fill="#0AA2C0" stroke="#08203A" stroke-width="4.2" stroke-linejoin="round"/>
        <circle cx="28" cy="72.2" r="14.5" fill="#C9332B" stroke="#08203A" stroke-width="3.6"/>
        <path d="M18.8 63.5C22.2 60.6 26.8 59.6 31.2 60.6" stroke="#F07B73" stroke-width="2.4" stroke-linecap="round"/>
        <g transform="rotate(-38 28 72.2)">
          <path d="M13.8 70.6H42.2M13.8 73.8H42.2" stroke="#FFFFFF" stroke-width="2.2" stroke-dasharray="3.2 2.4" stroke-linecap="round"/>
          <line x1="13.8" y1="72.2" x2="42.2" y2="72.2" stroke="#8C1D18" stroke-width="1.3"/>
        </g>
        <path d="M61 53.5H89C92.5 53.5 94 55.9 93 59.3L86.2 85.7C85.4 88.8 82.8 91 79.6 91H52.2C48.7 91 47.2 88.6 48.2 85.2L55 58.8C55.8 55.7 58.4 53.5 61 53.5Z" fill="#FFD60A" stroke="#08203A" stroke-width="4.2" stroke-linejoin="round"/>
        <circle cx="71" cy="72.2" r="14.5" fill="#FFFFFF" stroke="#08203A" stroke-width="3.6"/>
        <polygon points="71,66.2 76.7,70.3 74.5,77 67.5,77 65.3,70.3" fill="#08203A"/>
        <path d="M71 66.2V58M76.7 70.3L84.4 67.8M74.5 77L79.3 83.6M67.5 77L62.7 83.6M65.3 70.3L57.6 67.8" stroke="#08203A" stroke-width="2.3" stroke-linecap="round"/>
        <path d="M66.2 58.8L71 61L75.8 58.8M84.6 72.5L82 68.5M57.4 72.5L60 68.5M66.2 85.2L63 82M75.8 85.2L79 82" stroke="#08203A" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>
    `;
  }

  const ICONS = {
    explore: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/></svg>`,
    host: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/></svg>`,
    sessions: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="17" rx="3"/><path d="M16 2v4M8 2v4M3 10h18M9 15l2 2 4-4"/></svg>`,
    profile: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5"/></svg>`,
    search: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.35-4.35"/></svg>`,
    close: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg>`,
    back: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>`,
    calendar: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="17" rx="2.5"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>`,
    clock: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>`,
    pin: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0z"/><circle cx="12" cy="10" r="3"/></svg>`,
    external: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4h6v6M20 4L10 14"/><path d="M18 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h5"/></svg>`,
    copy: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>`,
    check: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5"/></svg>`,
    chevronDown: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>`,
    chevronRight: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18l6-6-6-6"/></svg>`,
    cash: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 12h.01M18 12h.01"/></svg>`,
    upi: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3zM20 14v3M14 20h6"/></svg>`,
    edit: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4 12.5-12.5z"/></svg>`,
    upload: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>`,
    trash: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M10 11v6M14 11v6M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>`,
    bell: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>`,
    reset: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>`,
    logout: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>`,
    alert: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`,
    all: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>`,
    football: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><polygon points="12 7.5 15.5 10 14 14.5 10 14.5 8.5 10"/><path d="M12 7.5V3M15.5 10l4-1.5M14 14.5l2.5 3.5M10 14.5L7.5 18M8.5 10l-4-1.5"/></svg>`,
    badminton: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="7" cy="17" r="2.5"/><path d="M9 15l10-10M11 17l9-4M7 13l4-9M13.5 7.5l3 3"/></svg>`,
    pickleball: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="3" width="12" height="12" rx="4"/><path d="M12 15v6M9.5 21h5"/><circle cx="10" cy="8" r="0.8" fill="currentColor"/><circle cx="14" cy="8" r="0.8" fill="currentColor"/><circle cx="12" cy="11" r="0.8" fill="currentColor"/></svg>`,
    cricket: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 20V5M12 20V5M17 20V5M6 4.5h12"/></svg>`,
    users: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg>`,
    eye: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>`,
    share: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4.5H5.5a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V15.5"/><path d="M14.5 4.2v3.3C10.3 7.6 8 9.9 7.8 14c1.3-2.1 3.3-3.1 6.7-3.1v3.2l6-4.9-6-5z"/></svg>`,
    link: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>`,
    help: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`,
    join: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><polyline points="10 17 15 12 10 7"/><line x1="15" y1="12" x2="3" y2="12"/></svg>`,
    sun: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>`,
    moon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>`,
    trophy: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/></svg>`,
    crown: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11.562 3.266a.5.5 0 0 1 .876 0L15.39 8.87a1 1 0 0 0 1.516.294L21.183 5.5a.5.5 0 0 1 .798.519l-2.834 10.246a1 1 0 0 1-.956.734H5.81a1 1 0 0 1-.957-.734L2.02 6.02a.5.5 0 0 1 .798-.519l4.276 3.664a1 1 0 0 0 1.516-.294z"/><path d="M5 21h14"/></svg>`,
    star: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2.75l2.86 5.79 6.39.93-4.62 4.5 1.09 6.36L12 17.32l-5.72 3.01 1.09-6.36-4.62-4.5 6.39-.93L12 2.75z"/></svg>`,
    chevronUp: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 15l-6-6-6 6"/></svg>`,
    settings: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>`,
  };

  function icon(name) {
    const svg = ICONS[name] || "";
    if (!svg) return "";
    return svg.replace(
      "<svg ",
      '<svg class="MuiSvgIcon-root" focusable="false" width="18" height="18" aria-hidden="true" '
    );
  }

  /**
   * MUI Button icon slot wrapper (<span class="MuiButton-icon MuiButton-startIcon">).
   */
  function muiIconSlot(name, position = "start") {
    const posCls = position === "end" ? "MuiButton-endIcon" : "MuiButton-startIcon";
    return `<span class="MuiButton-icon ${posCls}">${icon(name)}</span>`;
  }

  /* ========================================================================
     Dark-Mode Inline SVG Street Map of Triplicane, Chennai
     Shows: Bay of Bengal, Wallajah Rd, Pycrofts Rd, Bharathi Salai,
     Chepauk, Temple Tank, and a pulsing electric orange pin per venue.
     ======================================================================== */
  function triplicaneMapSvg(venueName, x, y) {
    const px = Number.isFinite(x) ? Math.min(300, Math.max(46, x)) : 200;
    const py = Number.isFinite(y) ? Math.min(190, Math.max(36, y)) : 112;
    const isDark = document.documentElement.getAttribute("data-theme") === "dark";

    const t = isDark
      ? {
          land: "#101013",
          blockFill: "#17171b",
          blockStroke: "rgba(255,255,255,0.06)",
          sand: "#1c1a15",
          bay0: "#141923",
          bay1: "#0d1118",
          wave: "rgba(161,161,170,0.18)",
          bayText: "#71717a",
          parkFill: "#141f18",
          parkStroke: "#2f6b47",
          parkText: "#6ee7b7",
          tankFill: "#131c29",
          tankStroke: "#3b6c94",
          tankText: "#7dd3fc",
          roadEdge: "#09090b",
          roadCore: "#222228",
          dash: "#52525b",
          roadText: "#a1a1aa",
          pin: "#e3af35",
          pinGlow: "rgba(227,175,53,0.34)",
          pinSoft: "rgba(227,175,53,0.20)",
          labelFill: "#fafafa",
          labelStroke: "#09090b",
        }
      : {
          land: "#eef2f6",
          blockFill: "#e2e8f0",
          blockStroke: "#cbd5e1",
          sand: "#f5e6be",
          bay0: "#7dd3fc",
          bay1: "#38bdf8",
          wave: "#e0f2fe",
          bayText: "#0369a1",
          parkFill: "#bbf7d0",
          parkStroke: "#10b981",
          parkText: "#065f46",
          tankFill: "#bae6fd",
          tankStroke: "#0284c7",
          tankText: "#075985",
          roadEdge: "#cbd5e1",
          roadCore: "#ffffff",
          dash: "#94a3b8",
          roadText: "#334155",
          pin: "#3b82f6",
          pinGlow: "rgba(59,130,246,0.36)",
          pinSoft: "rgba(59,130,246,0.22)",
          labelFill: "#0f172a",
          labelStroke: "#ffffff",
        };

    return `
      <svg class="triplicane-map-svg" viewBox="0 0 420 220" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Map of Triplicane, Chennai showing ${escapeHtml(venueName)}">
        <defs>
          <linearGradient id="bayGrad" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stop-color="${t.bay0}"/>
            <stop offset="100%" stop-color="${t.bay1}"/>
          </linearGradient>
        </defs>
        <rect width="420" height="220" fill="${t.land}"/>
        <g fill="${t.blockFill}" stroke="${t.blockStroke}" stroke-width="0.8">
          <rect x="18" y="18" width="68" height="36" rx="4"/>
          <rect x="96" y="18" width="76" height="32" rx="4"/>
          <rect x="184" y="18" width="84" height="30" rx="4"/>
          <rect x="18" y="64" width="64" height="44" rx="4"/>
          <rect x="92" y="60" width="82" height="48" rx="4"/>
          <rect x="186" y="58" width="72" height="42" rx="4"/>
          <rect x="268" y="54" width="44" height="46" rx="4"/>
          <rect x="18" y="118" width="70" height="48" rx="4"/>
          <rect x="184" y="110" width="84" height="44" rx="4"/>
          <rect x="20" y="176" width="88" height="30" rx="4"/>
          <rect x="120" y="172" width="144" height="34" rx="4"/>
        </g>
        <path d="M 326 0 L 348 0 C 340 70 336 140 340 220 L 316 220 C 314 140 318 70 326 0 Z" fill="${t.sand}"/>
        <path d="M 346 0 L 420 0 L 420 220 L 338 220 C 334 140 338 70 346 0 Z" fill="url(#bayGrad)"/>
        <g stroke="${t.wave}" stroke-width="1.2" fill="none" opacity="0.85">
          <path d="M 358 24 C 354 68 356 128 352 192"/>
          <path d="M 378 16 C 374 72 376 138 372 204"/>
          <path d="M 398 30 C 394 84 396 140 392 200"/>
        </g>
        <text x="382" y="110" fill="${t.bayText}" font-size="12" font-weight="600" text-anchor="middle" letter-spacing="1" transform="rotate(-90 382 110)">BAY OF BENGAL</text>
        <ellipse cx="226" cy="78" rx="38" ry="20" fill="${t.parkFill}" stroke="${t.parkStroke}" stroke-width="1.2"/>
        <text x="226" y="82" fill="${t.parkText}" font-size="12" font-weight="600" text-anchor="middle">Chepauk</text>
        <rect x="92" y="116" width="66" height="36" rx="4" fill="${t.tankFill}" stroke="${t.tankStroke}" stroke-opacity="0.55" stroke-width="1.2"/>
        <text x="125" y="138" fill="${t.tankText}" font-size="12" font-weight="600" text-anchor="middle">Tank</text>
        <g stroke="${t.roadEdge}" stroke-width="7.5" stroke-linecap="round" fill="none">
          <path d="M 314 0 C 306 70 302 140 308 220"/>
          <path d="M 10 46 Q 160 46 310 48"/>
          <path d="M 180 48 L 178 164"/>
          <path d="M 10 166 Q 162 162 308 162"/>
          <path d="M 94 46 L 94 210"/>
          <path d="M 52 10 L 52 214"/>
        </g>
        <g stroke="${t.roadCore}" stroke-width="5.2" stroke-linecap="round" fill="none">
          <path d="M 314 0 C 306 70 302 140 308 220"/>
          <path d="M 10 46 Q 160 46 310 48"/>
          <path d="M 180 48 L 178 164"/>
          <path d="M 10 166 Q 162 162 308 162"/>
          <path d="M 94 46 L 94 210"/>
          <path d="M 52 10 L 52 214"/>
        </g>
        <g stroke="${t.dash}" stroke-width="1" stroke-dasharray="4 5" fill="none" opacity="0.65">
          <path d="M 314 0 C 306 70 302 140 308 220"/>
          <path d="M 10 46 Q 160 46 310 48"/>
          <path d="M 10 166 Q 162 162 308 162"/>
        </g>
        <text x="148" y="34" fill="${t.roadText}" font-size="12" font-weight="600" text-anchor="middle">Wallajah Rd</text>
        <text x="150" y="188" fill="${t.roadText}" font-size="12" font-weight="600" text-anchor="middle">Pycrofts Rd · Bharathi Salai</text>
        <text x="168" y="120" fill="${t.roadText}" font-size="12" font-weight="600" text-anchor="middle" transform="rotate(-90 168 120)">Bells Rd</text>
        <g transform="translate(${px}, ${py})">
          <circle class="map-pin-pulse" cx="0" cy="0" r="14" fill="${t.pinGlow}"/>
          <circle cx="0" cy="0" r="9" fill="${t.pinSoft}"/>
          <circle cx="0" cy="0" r="5.5" fill="${t.pin}" stroke="#ffffff" stroke-width="2.2"/>
        </g>
        <g transform="translate(${px > 180 ? px - 12 : px + 12}, ${py - 16})">
          <text
            x="0"
            y="0"
            fill="${t.labelFill}"
            font-size="12"
            font-weight="600"
            text-anchor="${px > 180 ? "end" : "start"}"
            paint-order="stroke"
            stroke="${t.labelStroke}"
            stroke-width="4"
            stroke-linejoin="round"
          >${escapeHtml(venueName)}</text>
        </g>
      </svg>
    `;
  }

  /* ========================================================================
     Deterministic Inline SVG QR Code Generator with centered orange AV mark
     ======================================================================== */
  function hashSeed(str) {
    let h = 2166136261 >>> 0;
    const s = String(str || "aada-va");
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h;
  }

  function generateQrSvg(seedText) {
    const N = 21; // classic QR v1 grid
    const matrix = Array.from({ length: N }, () => Array(N).fill(false));
    const reserved = Array.from({ length: N }, () => Array(N).fill(false));

    function drawFinder(r0, c0) {
      for (let r = -1; r <= 7; r++) {
        for (let c = -1; c <= 7; c++) {
          const rr = r0 + r;
          const cc = c0 + c;
          if (rr < 0 || rr >= N || cc < 0 || cc >= N) continue;
          reserved[rr][cc] = true;
          const inOuter = r >= 0 && r <= 6 && c >= 0 && c <= 6;
          if (!inOuter) {
            matrix[rr][cc] = false;
            continue;
          }
          const border = r === 0 || r === 6 || c === 0 || c === 6;
          const inner = r >= 2 && r <= 4 && c >= 2 && c <= 4;
          matrix[rr][cc] = border || inner;
        }
      }
    }

    drawFinder(0, 0);
    drawFinder(0, N - 7);
    drawFinder(N - 7, 0);

    // Timing patterns
    for (let i = 8; i < N - 8; i++) {
      reserved[6][i] = true;
      reserved[i][6] = true;
      matrix[6][i] = i % 2 === 0;
      matrix[i][6] = i % 2 === 0;
    }

    // Reserve clean center badge area for Aada Va emblem
    for (let r = 8; r <= 12; r++) {
      for (let c = 8; c <= 12; c++) {
        reserved[r][c] = true;
        matrix[r][c] = false;
      }
    }

    // Deterministic LCG fill
    let seed = hashSeed(seedText);
    function nextBit() {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return (seed >>> 24) & 1;
    }

    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        if (!reserved[r][c]) {
          matrix[r][c] = nextBit() === 1;
        }
      }
    }

    let rects = "";
    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        if (matrix[r][c]) {
          rects += `<rect x="${c + 1}" y="${r + 1}" width="1" height="1" rx="0.16" fill="#0b1120"/>`;
        }
      }
    }

    return `
      <svg viewBox="0 0 ${N + 2} ${N + 2}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="UPI Payment QR Code">
        <rect width="${N + 2}" height="${N + 2}" fill="#ffffff"/>
        ${rects}
        <rect x="8.3" y="8.3" width="6.4" height="6.4" rx="1.4" fill="#ffffff" stroke="#ff6200" stroke-width="0.6"/>
        <rect x="8.9" y="8.9" width="5.2" height="5.2" rx="1" fill="#ff6200"/>
        <text x="11.5" y="12.35" text-anchor="middle" fill="#ffffff" font-family="Nunito Sans, system-ui, sans-serif" font-size="2.35" font-weight="600" letter-spacing="0.08">AV</text>
      </svg>
    `;
  }

  window.TFC_UI = {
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
  };
})();
