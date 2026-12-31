/* ==========================================================================
   Aada Va — Secure Vercel Serverless Proxy for WoWSQL
   Reads WOWSQL_URL and WOWSQL_SERVICE_KEY strictly from server env vars.
   No API keys are ever exposed to the browser or committed to GitHub.
   ========================================================================== */

const ALLOWED_TABLES = new Set(["profiles", "sessions", "participants"]);
const ALLOWED_METHODS = new Set(["GET", "POST", "PATCH", "DELETE"]);

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, PATCH, DELETE, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Prefer");

  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    res.end();
    return;
  }

  if (!ALLOWED_METHODS.has(req.method)) {
    res.statusCode = 405;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ code: "METHOD_NOT_ALLOWED", message: "Method not allowed." }));
    return;
  }

  const baseUrl = (process.env.WOWSQL_URL || "").replace(/\/+$/, "");
  const serviceKey = process.env.WOWSQL_SERVICE_KEY || "";

  if (!baseUrl || !serviceKey) {
    res.statusCode = 500;
    res.setHeader("Content-Type", "application/json");
    res.end(
      JSON.stringify({
        code: "SERVER_NOT_CONFIGURED",
        message: "Missing WOWSQL_URL or WOWSQL_SERVICE_KEY environment variables on Vercel.",
      })
    );
    return;
  }

  const table = String((req.query && req.query.table) || "");
  if (!ALLOWED_TABLES.has(table)) {
    res.statusCode = 400;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ code: "INVALID_TABLE", message: "Table is not allowed." }));
    return;
  }

  if (req.method === "DELETE" && table !== "participants") {
    res.statusCode = 405;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ code: "DELETE_NOT_ALLOWED", message: "DELETE is only allowed on participants." }));
    return;
  }

  // Forward all PostgREST query parameters except internal ones ("table", "_vercel_*", etc.)
  const qs = new URLSearchParams();
  Object.keys(req.query || {}).forEach((key) => {
    if (key === "table" || key.startsWith("_vercel") || key.startsWith("x-vercel")) return;
    const val = req.query[key];
    if (Array.isArray(val)) {
      val.forEach((v) => qs.append(key, String(v)));
    } else if (val !== undefined && val !== null) {
      qs.append(key, String(val));
    }
  });

  const targetUrl = `${baseUrl}/rest/v1/${table}${qs.toString() ? "?" + qs.toString() : ""}`;

  const upstreamHeaders = {
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
    "Content-Type": "application/json",
  };
  if (req.headers.prefer) {
    upstreamHeaders.Prefer = req.headers.prefer;
  }

  const fetchOptions = {
    method: req.method,
    headers: upstreamHeaders,
  };

  if (req.method === "POST" || req.method === "PATCH") {
    if (typeof req.body === "string") {
      fetchOptions.body = req.body;
    } else if (req.body !== undefined && req.body !== null) {
      fetchOptions.body = JSON.stringify(req.body);
    } else {
      fetchOptions.body = "{}";
    }
  }

  try {
    const upstream = await fetch(targetUrl, fetchOptions);
    const bodyText = await upstream.text();
    res.statusCode = upstream.status;
    res.setHeader("Content-Type", upstream.headers.get("content-type") || "application/json");
    res.end(bodyText);
  } catch (err) {
    res.statusCode = 502;
    res.setHeader("Content-Type", "application/json");
    res.end(
      JSON.stringify({
        code: "UPSTREAM_ERROR",
        message: (err && err.message) || "Failed to reach WoWSQL.",
      })
    );
  }
};
