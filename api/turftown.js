/* ==========================================================================
   Aada Va — Secure Vercel Serverless Endpoint for Turf Town Game Autofill
   Fetches a public open.turftown.in/game/<id> page and extracts structured
   match details from its __NEXT_DATA__ JSON payload (no API key needed).
   ========================================================================== */

const ALLOWED_HOSTS = new Set(["open.turftown.in", "turftown.in", "www.turftown.in"]);
const GAME_ID_RE = /\/game\/([a-f0-9]{16,32})/i;

function toIstParts(isoStr) {
  if (!isoStr) return null;
  const dt = new Date(isoStr);
  if (Number.isNaN(dt.getTime())) return null;
  // Convert UTC timestamp to IST (UTC+05:30)
  const istMs = dt.getTime() + 330 * 60 * 1000;
  const ist = new Date(istMs);
  const y = ist.getUTCFullYear();
  const m = String(ist.getUTCMonth() + 1).padStart(2, "0");
  const d = String(ist.getUTCDate()).padStart(2, "0");
  const hh = String(ist.getUTCHours()).padStart(2, "0");
  const mm = String(ist.getUTCMinutes()).padStart(2, "0");
  return {
    date: `${y}-${m}-${d}`,
    time: `${hh}:${mm}`,
    ms: dt.getTime(),
  };
}

function mapSport(raw) {
  const s = String(raw || "").toLowerCase();
  if (s.includes("badminton") || s.includes("shuttle")) return "badminton";
  if (s.includes("pickle")) return "pickleball";
  if (s.includes("cricket")) return "cricket";
  return "football";
}

function snapDuration(mins) {
  if (mins <= 75) return 60;
  if (mins <= 105) return 90;
  return 120;
}

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    res.end();
    return;
  }

  if (req.method !== "GET") {
    res.statusCode = 405;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ message: "Method not allowed." }));
    return;
  }

  const rawUrl = String((req.query && req.query.url) || "").trim();
  if (!rawUrl) {
    res.statusCode = 400;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ message: "Please paste a Turf Town game link." }));
    return;
  }

  let parsed;
  try {
    parsed = new URL(rawUrl.startsWith("http") ? rawUrl : "https://" + rawUrl);
  } catch (err) {
    res.statusCode = 400;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ message: "Invalid link format." }));
    return;
  }

  if (!ALLOWED_HOSTS.has(parsed.hostname.toLowerCase())) {
    res.statusCode = 400;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ message: "Only open.turftown.in/game/... links are supported." }));
    return;
  }

  const match = parsed.pathname.match(GAME_ID_RE);
  if (!match) {
    res.statusCode = 400;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ message: "Could not find a Turf Town game ID in that link." }));
    return;
  }

  const gameId = match[1];
  const targetUrl = `https://open.turftown.in/game/${encodeURIComponent(gameId)}`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 9000);

  try {
    const upstream = await fetch(targetUrl, {
      method: "GET",
      headers: { "User-Agent": "Mozilla/5.0 (compatible; AadaVa/1.0)" },
      signal: controller.signal,
    });
    clearTimeout(timeout);

    if (!upstream.ok) {
      res.statusCode = 502;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ message: `Turf Town returned HTTP ${upstream.status}.` }));
      return;
    }

    const html = await upstream.text();
    const nextMatch = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
    if (!nextMatch) {
      res.statusCode = 422;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ message: "Could not read game details from that Turf Town page." }));
      return;
    }

    const data = JSON.parse(nextMatch[1]);
    const game = data && data.props && data.props.pageProps && data.props.pageProps.game;
    if (!game || !game._id) {
      res.statusCode = 404;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ message: "Turf Town game not found or expired." }));
      return;
    }

    const venueOuter = game.venue || {};
    const venueInner = venueOuter.venue || {};
    const cityName = (venueOuter.venue_city && venueOuter.venue_city.city) || "";
    const addressParts = [
      venueInner.address,
      venueInner.area,
      cityName,
      venueInner.pincode,
    ]
      .map((p) => String(p || "").trim())
      .filter(Boolean);

    const latLong = Array.isArray(venueInner.latLong) ? venueInner.latLong : [];
    const lat = latLong[0] ? String(latLong[0]) : "";
    const lon = latLong[1] ? String(latLong[1]) : "";

    const startIst = toIstParts(game.start_time) || toIstParts(game.booking_date);
    const endIst = toIstParts(game.end_time);
    let rawDurationMins = 60;
    if (startIst && endIst && endIst.ms > startIst.ms) {
      rawDurationMins = Math.round((endIst.ms - startIst.ms) / 60000);
    }

    const limit = Math.max(2, Math.min(40, Math.round(Number(game.limit) || 10)));
    const rawCost = Number(game.cost_per_head) || 0;
    const serviceFee = Number(game.service_fee) || 0;
    // Turf Town stores total booking price in cost_per_head for booked slots (>= 500)
    const totalCost =
      rawCost > 0
        ? rawCost >= 500
          ? Math.round(rawCost + serviceFee)
          : Math.round(rawCost * limit + serviceFee)
        : 0;

    res.statusCode = 200;
    res.setHeader("Content-Type", "application/json");
    res.end(
      JSON.stringify({
        gameId: game._id,
        sport: mapSport(game.sport_name),
        venueName: String(venueInner.name || "").trim(),
        venueLocation: addressParts.join(", "),
        lat,
        lon,
        date: startIst ? startIst.date : "",
        startTime: startIst ? startIst.time : "",
        endTime: endIst ? endIst.time : "",
        durationMins: snapDuration(rawDurationMins),
        totalCost,
        capacity: limit,
        hostName: (game.host && game.host[0] && game.host[0].name) || game.created_by || "",
      })
    );
  } catch (err) {
    clearTimeout(timeout);
    res.statusCode = 502;
    res.setHeader("Content-Type", "application/json");
    res.end(
      JSON.stringify({
        message:
          err && err.name === "AbortError"
            ? "Timed out fetching Turf Town link."
            : (err && err.message) || "Failed to fetch Turf Town link.",
      })
    );
  }
};
