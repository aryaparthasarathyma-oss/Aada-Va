/* ==========================================================================
   Aada Va — Multi-App Booking Link Autofill Endpoint
   Supports Turf Town (full __NEXT_DATA__), Playo, PlaySpots, Hudle, and
   other public sports booking links via __NEXT_DATA__, JSON-LD SportsEvent,
   and Open Graph metadata. Zero API keys required.
   ========================================================================== */

const PROVIDER_HOSTS = [
  { name: "Turf Town", match: (h) => h === "open.turftown.in" || h === "turftown.in" || h === "www.turftown.in" },
  { name: "Playo", match: (h) => h === "playo.co" || h.endsWith(".playo.co") || h === "playo.club" || h.endsWith(".playo.club") },
  { name: "PlaySpots", match: (h) => h === "playspots.in" || h.endsWith(".playspots.in") },
  { name: "Hudle", match: (h) => h === "hudle.in" || h.endsWith(".hudle.in") },
  { name: "Sporthood", match: (h) => h === "sporthood.in" || h.endsWith(".sporthood.in") },
];

const SUPPORTED_HOSTS = PROVIDER_HOSTS;

function detectProvider(hostname) {
  const h = String(hostname || "").toLowerCase();
  const found = SUPPORTED_HOSTS.find((p) => p.match(h));
  return found ? found.name : "";
}

function isBlockedHostname(hostname) {
  const h = String(hostname || "").toLowerCase();
  if (!h || h === "localhost" || h.endsWith(".local") || h.endsWith(".internal")) return true;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h)) return true; // block raw IPv4
  if (h.includes(":")) return true; // block IPv6 literals
  return false;
}

function toIstParts(isoStr) {
  if (!isoStr) return null;
  const dt = new Date(isoStr);
  if (Number.isNaN(dt.getTime())) return null;
  const ist = new Date(dt.getTime() + 330 * 60 * 1000);
  return {
    date: `${ist.getUTCFullYear()}-${String(ist.getUTCMonth() + 1).padStart(2, "0")}-${String(ist.getUTCDate()).padStart(2, "0")}`,
    time: `${String(ist.getUTCHours()).padStart(2, "0")}:${String(ist.getUTCMinutes()).padStart(2, "0")}`,
    ms: dt.getTime(),
  };
}

function mapSport(raw) {
  const s = String(raw || "").toLowerCase();
  if (s.includes("badminton") || s.includes("shuttle")) return "badminton";
  if (s.includes("pickle")) return "pickleball";
  if (s.includes("cricket")) return "cricket";
  if (s.includes("football") || s.includes("soccer") || s.includes("futsal") || s.includes("turf")) return "football";
  return "";
}

function snapDuration(mins) {
  if (!mins || mins <= 0) return 90;
  if (mins <= 75) return 60;
  if (mins <= 105) return 90;
  return 120;
}

function decodeEntities(str) {
  return String(str || "")
    .replace(/&#x27;/gi, "'")
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .trim();
}

function getMeta(html, name) {
  const re1 = new RegExp(`<meta[^>]+(?:property|name)=["']${name}["'][^>]+content=["']([^"']*)["'][^>]*>`, "i");
  const re2 = new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]+(?:property|name)=["']${name}["'][^>]*>`, "i");
  const m = html.match(re1) || html.match(re2);
  return m ? decodeEntities(m[1]) : "";
}

function parseTurfTownNextData(game) {
  const venueOuter = game.venue || {};
  const venueInner = venueOuter.venue || {};
  const cityName = (venueOuter.venue_city && venueOuter.venue_city.city) || "";
  const addressParts = [venueInner.address, venueInner.area, cityName, venueInner.pincode]
    .map((p) => String(p || "").trim())
    .filter(Boolean);
  const latLong = Array.isArray(venueInner.latLong) ? venueInner.latLong : [];
  const startIst = toIstParts(game.start_time) || toIstParts(game.booking_date);
  const endIst = toIstParts(game.end_time);
  const rawDurationMins = startIst && endIst && endIst.ms > startIst.ms
    ? Math.round((endIst.ms - startIst.ms) / 60000)
    : 60;
  const limit = Math.max(2, Math.min(40, Math.round(Number(game.limit) || 10)));
  const rawCost = Number(game.cost_per_head) || 0;
  const serviceFee = Number(game.service_fee) || 0;
  const totalCost = rawCost > 0
    ? rawCost >= 500
      ? Math.round(rawCost + serviceFee)
      : Math.round(rawCost * limit + serviceFee)
    : 0;

  return {
    provider: "Turf Town",
    sport: mapSport(game.sport_name) || "football",
    venueName: String(venueInner.name || "").trim(),
    venueLocation: addressParts.join(", "),
    lat: latLong[0] ? String(latLong[0]) : "",
    lon: latLong[1] ? String(latLong[1]) : "",
    date: startIst ? startIst.date : "",
    startTime: startIst ? startIst.time : "",
    endTime: endIst ? endIst.time : "",
    durationMins: snapDuration(rawDurationMins),
    totalCost,
    capacity: limit,
    partial: false,
  };
}

function parseJsonLd(html, provider) {
  const blocks = html.match(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi) || [];
  for (const rawBlock of blocks) {
    const inner = rawBlock.replace(/^<script[^>]*>/i, "").replace(/<\/script>$/i, "").trim();
    try {
      const parsed = JSON.parse(inner);
      const list = Array.isArray(parsed) ? parsed : parsed["@graph"] ? parsed["@graph"] : [parsed];
      const evt = list.find((item) => {
        const t = String((item && item["@type"]) || "").toLowerCase();
        return t.includes("event") || t.includes("sports");
      });
      if (!evt) continue;

      const loc = evt.location || {};
      const addr = loc.address || {};
      const geo = loc.geo || {};
      const addressStr = typeof addr === "string"
        ? addr
        : [addr.streetAddress, addr.addressLocality, addr.addressRegion, addr.postalCode]
            .map((x) => String(x || "").trim())
            .filter(Boolean)
            .join(", ");

      const startIst = toIstParts(evt.startDate);
      const endIst = toIstParts(evt.endDate);
      const rawDur = startIst && endIst && endIst.ms > startIst.ms
        ? Math.round((endIst.ms - startIst.ms) / 60000)
        : 0;
      const offer = Array.isArray(evt.offers) ? evt.offers[0] : evt.offers;
      const price = offer ? Number(offer.price) || 0 : 0;
      const cap = Number(evt.maximumAttendeeCapacity) || 0;
      const sport = mapSport(`${evt.sport || ""} ${evt.name || ""} ${evt.description || ""}`);

      const result = {
        provider: provider || "Link",
        sport,
        venueName: String(loc.name || "").trim(),
        venueLocation: addressStr,
        lat: geo.latitude ? String(geo.latitude) : "",
        lon: geo.longitude ? String(geo.longitude) : "",
        date: startIst ? startIst.date : "",
        startTime: startIst ? startIst.time : "",
        endTime: endIst ? endIst.time : "",
        durationMins: rawDur ? snapDuration(rawDur) : 90,
        totalCost: price > 0 ? Math.round(cap > 0 && price < 500 ? price * cap : price) : 0,
        capacity: cap >= 2 && cap <= 40 ? cap : 0,
        partial: false,
      };
      result.partial = !(result.venueName && result.date && result.startTime);
      if (result.venueName || result.sport || result.date) return result;
    } catch (err) {}
  }
  return null;
}

function parseGenericNextData(data, provider) {
  const pageProps = data && data.props && data.props.pageProps;
  if (!pageProps) return null;
  const candidate = pageProps.game || pageProps.activity || pageProps.match || pageProps.event || pageProps.data || null;
  if (!candidate || typeof candidate !== "object") return null;

  if (candidate._id && candidate.venue && candidate.venue.venue) {
    return parseTurfTownNextData(candidate);
  }

  const venueName = String(
    candidate.venueName ||
      candidate.venue_name ||
      (candidate.venue && candidate.venue.name) ||
      (candidate.club && candidate.club.name) ||
      ""
  ).trim();
  const venueLocation = String(
    candidate.address ||
      (candidate.venue && (candidate.venue.address || candidate.venue.fullAddress || candidate.venue.area)) ||
      (candidate.club && candidate.club.address) ||
      ""
  ).trim();
  const startIst = toIstParts(candidate.start_time || candidate.startTime || candidate.startDate || candidate.date);
  const endIst = toIstParts(candidate.end_time || candidate.endTime || candidate.endDate);
  const rawDur = startIst && endIst && endIst.ms > startIst.ms
    ? Math.round((endIst.ms - startIst.ms) / 60000)
    : 0;
  const sport = mapSport(candidate.sport_name || candidate.sportName || candidate.sport || candidate.title || candidate.name);
  const cap = Number(candidate.limit || candidate.maxPlayers || candidate.capacity || candidate.slots || 0);
  const price = Number(candidate.totalCost || candidate.total_cost || candidate.price || candidate.cost_per_head || 0);

  if (!venueName && !sport && !startIst) return null;
  const resObj = {
    provider: provider || "Link",
    sport,
    venueName,
    venueLocation,
    lat: String((candidate.venue && candidate.venue.lat) || candidate.lat || ""),
    lon: String((candidate.venue && candidate.venue.lng) || candidate.lon || candidate.lng || ""),
    date: startIst ? startIst.date : "",
    startTime: startIst ? startIst.time : "",
    endTime: endIst ? endIst.time : "",
    durationMins: rawDur ? snapDuration(rawDur) : 90,
    totalCost: price > 0 ? Math.round(cap >= 2 && price < 500 ? price * cap : price) : 0,
    capacity: cap >= 2 && cap <= 40 ? Math.round(cap) : 0,
    partial: false,
  };
  resObj.partial = !(resObj.venueName && resObj.date && resObj.startTime);
  return resObj;
}

function parseOpenGraph(html, provider) {
  const ogTitle = getMeta(html, "og:title") || getMeta(html, "twitter:title");
  const ogDesc = getMeta(html, "og:description") || getMeta(html, "description") || getMeta(html, "twitter:description");
  const combined = `${ogTitle} ${ogDesc}`.trim();
  if (!combined) return null;

  const sport = mapSport(combined);
  let venueName = "";
  let venueLocation = "";

  const atMatch = combined.match(/\b(?:at|@)\s+([^|\-–\n]{2,60})/i);
  if (atMatch) {
    const cleaned = atMatch[1].replace(/\b(?:on|in)\s+(?:turf town|playo|playspots|hudle).*$/i, "").trim();
    const parts = cleaned.split(",").map((s) => s.trim()).filter(Boolean);
    venueName = parts[0] || "";
    venueLocation = cleaned;
  }

  let totalCost = 0;
  const priceMatch = combined.match(/(?:₹|Rs\.?\s*|INR\s*)(\d{2,5})/i);
  if (priceMatch) totalCost = Number(priceMatch[1]) || 0;

  if (!sport && !venueName && !totalCost) return null;
  return {
    provider: provider || "Link",
    sport,
    venueName,
    venueLocation,
    lat: "",
    lon: "",
    date: "",
    startTime: "",
    endTime: "",
    durationMins: 90,
    totalCost,
    capacity: 0,
    partial: true,
    note: "Found partial info from the link preview — please fill or verify any missing fields.",
  };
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
    res.end(JSON.stringify({ message: "Please paste a booking link." }));
    return;
  }

  let parsed;
  try {
    parsed = new URL(/^https?:\/\//i.test(rawUrl) ? rawUrl : "https://" + rawUrl);
  } catch (err) {
    res.statusCode = 400;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ message: "That doesn't look like a valid link." }));
    return;
  }

  if (parsed.protocol !== "https:" || isBlockedHostname(parsed.hostname)) {
    res.statusCode = 400;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ message: "Only public HTTPS booking links are supported." }));
    return;
  }

  const provider = detectProvider(parsed.hostname);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 9000);

  try {
    const upstream = await fetch(parsed.toString(), {
      method: "GET",
      redirect: "follow",
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; AadaVa/1.0)",
        Accept: "text/html,application/xhtml+xml",
      },
      signal: controller.signal,
    });
    clearTimeout(timeout);

    if (!upstream.ok) {
      res.statusCode = 502;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ message: `${provider || "Site"} returned HTTP ${upstream.status}. Try filling manually.` }));
      return;
    }

    const html = await upstream.text();
    let result = null;

    // 1. Try __NEXT_DATA__ (Turf Town, Next.js-based booking apps)
    const nextMatch = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
    if (nextMatch) {
      try {
        const nextJson = JSON.parse(nextMatch[1]);
        result = parseGenericNextData(nextJson, provider);
      } catch (err) {}
    }

    // 2. Try JSON-LD SportsEvent / Event (Playo, PlaySpots, Hudle, etc.)
    if (!result) {
      result = parseJsonLd(html, provider);
    }

    // 3. Fallback to Open Graph / meta preview tags
    if (!result) {
      result = parseOpenGraph(html, provider);
    }

    if (!result) {
      res.statusCode = 422;
      res.setHeader("Content-Type", "application/json");
      res.end(
        JSON.stringify({
          message: `Couldn't extract game details from that ${provider || "booking"} link. Please fill in the form below.`,
        })
      );
      return;
    }

    res.statusCode = 200;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(result));
  } catch (err) {
    clearTimeout(timeout);
    res.statusCode = 502;
    res.setHeader("Content-Type", "application/json");
    res.end(
      JSON.stringify({
        message:
          err && err.name === "AbortError"
            ? "Timed out reading that link. Please try again or fill manually."
            : (err && err.message) || "Couldn't reach that booking link.",
      })
    );
  }
};
