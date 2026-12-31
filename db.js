/* ==========================================================================
   Aada Va — WoWSQL Client (calls secure same-origin /api/db proxy)
   Zero API keys live in browser code or GitHub.
   ========================================================================== */

(function () {
  "use strict";

  async function request(table, queryString, options) {
    const sep = queryString ? "&" + queryString : "";
    const url = "/api/db?table=" + encodeURIComponent(table) + sep;
    const res = await fetch(url, options);
    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch (err) {
      json = null;
    }
    if (!res.ok) {
      const code = (json && json.code) || "HTTP_" + res.status;
      const msg = (json && (json.message || json.hint || json.error)) || res.statusText || "Request failed";
      const error = new Error(msg);
      error.code = code;
      error.status = res.status;
      throw error;
    }
    return json;
  }

  function getHeaders(extra) {
    return Object.assign({ "Content-Type": "application/json" }, extra || {});
  }

  /* Row mappers: Postgres snake_case <-> App camelCase */
  function mapParticipantRow(row) {
    return {
      id: row.id,
      sessionId: row.session_id,
      userId: row.user_id || "",
      name: row.name,
      mobile: row.mobile || "",
      paymentStatus: row.payment_status || "pending",
      method: row.method || "upi",
      isHost: Boolean(row.is_host),
    };
  }

  function mapSessionRow(row, participants) {
    return {
      id: row.id,
      sport: row.sport,
      title: row.title,
      venueName: row.venue_name,
      venueLocation: row.venue_location,
      mapX: Number(row.map_x) || 210,
      mapY: Number(row.map_y) || 110,
      date: row.date,
      startTime: row.start_time,
      endTime: row.end_time,
      totalCost: Number(row.total_cost) || 0,
      capacity: Number(row.capacity) || 10,
      allowCash: Boolean(row.allow_cash),
      upiId: row.upi_id || "",
      upiMobile: row.upi_mobile || "",
      qrDataUrl: row.qr_data_url || "",
      hostId: row.host_id,
      hostName: row.host_name,
      status: row.status || "active",
      participants: participants || [],
    };
  }

  function toSessionDbPayload(s) {
    return {
      id: s.id,
      sport: s.sport,
      title: s.title,
      venue_name: s.venueName,
      venue_location: s.venueLocation,
      map_x: Math.round(Number(s.mapX) || 210),
      map_y: Math.round(Number(s.mapY) || 110),
      date: s.date,
      start_time: s.startTime,
      end_time: s.endTime,
      total_cost: Math.round(Number(s.totalCost) || 0),
      capacity: Math.round(Number(s.capacity) || 10),
      allow_cash: Boolean(s.allowCash),
      upi_id: s.upiId || "",
      upi_mobile: s.upiMobile || "",
      qr_data_url: s.qrDataUrl || "",
      host_id: s.hostId,
      host_name: s.hostName,
      status: s.status || "active",
      updated_at: new Date().toISOString(),
    };
  }

  function toParticipantDbPayload(sessionId, p) {
    return {
      id: p.id,
      session_id: sessionId,
      user_id: p.userId || null,
      name: p.name,
      mobile: p.mobile || "",
      payment_status: p.paymentStatus || "pending",
      method: p.method || "upi",
      is_host: Boolean(p.isHost),
    };
  }

  function toProfileDbPayload(p) {
    return {
      id: p.id,
      name: p.name,
      mobile: p.mobile,
      neighborhood: p.neighborhood || "Triplicane, Chennai",
      member_since: p.memberSince || "Member",
      upi_id: p.upiId || "",
      upi_mobile: p.upiMobile || "",
      reminders: Boolean(p.reminders),
      default_cash_allowed: Boolean(p.defaultCashAllowed),
      updated_at: new Date().toISOString(),
    };
  }

  function mapProfileRow(row) {
    return {
      id: row.id,
      name: row.name,
      mobile: row.mobile,
      neighborhood: row.neighborhood || "Triplicane, Chennai",
      memberSince: row.member_since || "Member",
      upiId: row.upi_id || "",
      upiMobile: row.upi_mobile || "",
      reminders: row.reminders !== false,
      defaultCashAllowed: row.default_cash_allowed !== false,
      rememberMe: true,
      signedOut: false,
    };
  }

  /* Public API */
  async function fetchSessions() {
    const [sessionRows, participantRows] = await Promise.all([
      request("sessions", "select=*&order=date.asc,start_time.asc", {
        method: "GET",
        headers: getHeaders(),
      }),
      request("participants", "select=*&order=joined_at.asc", {
        method: "GET",
        headers: getHeaders(),
      }),
    ]);

    const bySession = {};
    (Array.isArray(participantRows) ? participantRows : []).forEach((row) => {
      const mapped = mapParticipantRow(row);
      if (!bySession[mapped.sessionId]) bySession[mapped.sessionId] = [];
      bySession[mapped.sessionId].push(mapped);
    });

    return (Array.isArray(sessionRows) ? sessionRows : []).map((row) =>
      mapSessionRow(row, bySession[row.id] || [])
    );
  }

  async function createSession(session) {
    await request("sessions", "", {
      method: "POST",
      headers: getHeaders({ Prefer: "return=representation" }),
      body: JSON.stringify(toSessionDbPayload(session)),
    });
    if (session.participants && session.participants.length > 0) {
      await request("participants", "", {
        method: "POST",
        headers: getHeaders({ Prefer: "return=representation" }),
        body: JSON.stringify(
          session.participants.map((p) => toParticipantDbPayload(session.id, p))
        ),
      });
    }
    return session;
  }

  async function updateSession(session) {
    await request("sessions", "id=eq." + encodeURIComponent(session.id), {
      method: "PATCH",
      headers: getHeaders({ Prefer: "return=representation" }),
      body: JSON.stringify(toSessionDbPayload(session)),
    });
    return session;
  }

  async function updateSessionStatus(sessionId, status) {
    await request("sessions", "id=eq." + encodeURIComponent(sessionId), {
      method: "PATCH",
      headers: getHeaders({ Prefer: "return=representation" }),
      body: JSON.stringify({ status, updated_at: new Date().toISOString() }),
    });
  }

  async function addParticipant(sessionId, participant) {
    await request("participants", "", {
      method: "POST",
      headers: getHeaders({ Prefer: "return=representation" }),
      body: JSON.stringify(toParticipantDbPayload(sessionId, participant)),
    });
    return participant;
  }

  async function updateParticipant(participantId, patch) {
    const dbPatch = {};
    if (patch.name !== undefined) dbPatch.name = patch.name;
    if (patch.mobile !== undefined) dbPatch.mobile = patch.mobile;
    if (patch.paymentStatus !== undefined) dbPatch.payment_status = patch.paymentStatus;
    if (patch.method !== undefined) dbPatch.method = patch.method;
    await request("participants", "id=eq." + encodeURIComponent(participantId), {
      method: "PATCH",
      headers: getHeaders({ Prefer: "return=representation" }),
      body: JSON.stringify(dbPatch),
    });
  }

  async function deleteParticipant(participantId) {
    await request("participants", "id=eq." + encodeURIComponent(participantId), {
      method: "DELETE",
      headers: getHeaders(),
    });
  }

  async function fetchProfileByMobile(mobile) {
    const rows = await request(
      "profiles",
      "mobile=eq." + encodeURIComponent(mobile) + "&select=*&limit=1",
      {
        method: "GET",
        headers: getHeaders(),
      }
    );
    if (Array.isArray(rows) && rows[0]) return mapProfileRow(rows[0]);
    return null;
  }

  async function upsertProfile(profile) {
    if (!profile || !profile.id || !profile.mobile) return profile;
    await request("profiles", "on_conflict=id", {
      method: "POST",
      headers: getHeaders({ Prefer: "resolution=merge-duplicates,return=representation" }),
      body: JSON.stringify(toProfileDbPayload(profile)),
    });
    return profile;
  }

  window.AADA_DB = {
    fetchSessions,
    createSession,
    updateSession,
    updateSessionStatus,
    addParticipant,
    updateParticipant,
    deleteParticipant,
    fetchProfileByMobile,
    upsertProfile,
  };
})();
