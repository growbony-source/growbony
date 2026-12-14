import http from "node:http";
import path from "node:path";
import fs from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { randomBytes, randomUUID, scrypt as scryptCb, timingSafeEqual, createHmac } from "node:crypto";
import { promisify } from "node:util";
import { execFile } from "node:child_process";
import { Pool } from "pg";

const scrypt = promisify(scryptCb);
const execFileAsync = promisify(execFile);
const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const port = Number(process.env.PORT || 10000);
const apiKey = process.env.TVG_KEY || "";
const allowedOrigins = new Set(["https://kingsportsbar.com", "https://www.kingsportsbar.com", "https://kingsportsbar-admin-api.onrender.com", "https://adm.kingsportsbar.com"]);
const sessionSecret = process.env.SESSION_SECRET || "";
const apiBase = "https://api.tvguideapi.com/v1";
const menuSeeds = [
  ["Food Menu","food.jpg","Steak"],["Premium Beef","premium-beef.jpg","Steak"],["Cube Steak","cube-steak.jpg","Steak"],
  ["Snacks","snacks.jpg","Food"],["Sandwich Menu","sandwich-menu.jpg","Food"],["Burger Menu","burger-menu.jpg","Food"],
  ["Soup","soups.jpg","Food"],["Spaghetti, Salads & Breakfast","spaghetti-salad-breakfast.jpg","Food"],["Steamed Rice","steamed-rice.jpg","Food"],
  ["Gambas (Garlic Shrimp)","gambas.jpg","Food"],["Coconut Shrimp","coconut-shrimp.jpg","Food"],["Blooming Onion","blooming-onion.jpg","Food"],
  ["Thai Set Menu","thai-set-menu.jpg","Thai Food"],["Thai Curry Menu","thai-curry-menu.jpg","Thai Food"],["Thai Food Menu","thai-food-menu.jpg","Thai Food"],
  ["Thai Single-Dish Meals","thai-single-dish-meals.jpg","Thai Food"],["Salmon Zab","salmon-zab.jpg","Thai Food"],
  ["Cocktails","cocktails.jpg","Beer & Wine"],["Fruit Smoothies","smoothies.jpg","Drinks"],["Soft Drinks","soft-drinks.jpg","Drinks"],
  ["Coolers","coolers.jpg","Drinks"],["Mixers","mixers.jpg","Drinks"],["Singha Soda Water","soda-water.jpg","Drinks"],
  ["Coffee","coffee.jpg","Coffee"],["Beer","beer.jpg","Beer & Wine"],["Draft Beer","draft-beer.jpg","Beer & Wine"],
  ["Wine","wine.jpg","Beer & Wine"],["Corkage Fee","corkage.jpg","Beer & Wine"],["Whisky","whisky.jpg","Beer & Wine"],["Tequila Rose","tequila-rose.jpg","Beer & Wine"]
];

let pool = null;
let refreshPromise = null;
const loginAttempts = new Map();

function cors(req, res) {
  const origin = req.headers.origin || "";
  if (allowedOrigins.has(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Credentials", "true");
    res.setHeader("Vary", "Origin");
  }
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
}
function send(res, status, value, headers = {}) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", ...headers });
  res.end(JSON.stringify(value));
}
function assertOrigin(req) {
  if (!allowedOrigins.has(req.headers.origin || "")) {
    const error = new Error("Origin not allowed");
    error.status = 403;
    throw error;
  }
}
async function bodyJson(req, maxBytes = 14 * 1024 * 1024) {
  const parts = [];
  let size = 0;
  for await (const part of req) {
    size += part.length;
    if (size > maxBytes) {
      const error = new Error("Request is too large");
      error.status = 413;
      throw error;
    }
    parts.push(part);
  }
  try { return JSON.parse(Buffer.concat(parts).toString("utf8")); }
  catch { const error = new Error("Invalid JSON body"); error.status = 400; throw error; }
}
function cookieValue(req, name) {
  const match = String(req.headers.cookie || "").match(new RegExp("(?:^|; )" + name + "=([^;]*)"));
  return match ? decodeURIComponent(match[1]) : "";
}
function sign(payload) {
  const value = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = createHmac("sha256", sessionSecret).update(value).digest("base64url");
  return value + "." + sig;
}
function verifySignature(token) {
  const [payload, signature] = String(token || "").split(".");
  if (!payload || !signature) return null;
  const expected = createHmac("sha256", sessionSecret).update(payload).digest();
  let actual;
  try { actual = Buffer.from(signature, "base64url"); } catch { return null; }
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
  try { return JSON.parse(Buffer.from(payload, "base64url").toString("utf8")); } catch { return null; }
}
async function adminState() {
  const result = await pool.query("SELECT value FROM app_state WHERE key='admin'");
  return result.rows[0]?.value || null;
}
async function requireAdmin(req) {
  if (!pool || !sessionSecret) {
    const error = new Error("Admin storage is not configured");
    error.status = 503;
    throw error;
  }
  const payload = verifySignature(cookieValue(req, "ksb_admin"));
  if (!payload || payload.exp < Date.now()) {
    const error = new Error("Please sign in");
    error.status = 401;
    throw error;
  }
  const admin = await adminState();
  if (!admin || payload.version !== admin.sessionVersion) {
    const error = new Error("Please sign in again");
    error.status = 401;
    throw error;
  }
  return admin;
}
async function saveState(key, value) {
  await pool.query("INSERT INTO app_state(key,value) VALUES($1,$2::jsonb) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value", [key, JSON.stringify(value)]);
}
async function getState(key, fallback = null) {
  const result = await pool.query("SELECT value FROM app_state WHERE key=$1", [key]);
  return result.rows[0]?.value ?? fallback;
}
async function getDatabase() {
  if (!process.env.DATABASE_URL) return null;
  if (!pool) pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false }, max: 5 });
  return pool;
}
function parseScheduleJs(source) {
  const sandbox = {};
  const executable = source
    .replace("const SCHEDULE_CONFIG =", "globalThis.SCHEDULE_CONFIG =")
    .replace("const SCHEDULE_DATA =", "globalThis.SCHEDULE_DATA =");
  (awaitImportVm()).runInNewContext(executable, sandbox, { timeout: 3000 });
  return { config: sandbox.SCHEDULE_CONFIG || {}, data: sandbox.SCHEDULE_DATA || [] };
}
function awaitImportVm() {
  return vmModule;
}
import vmModule from "node:vm";

async function seedDatabase() {
  await pool.query("CREATE TABLE IF NOT EXISTS app_state(key TEXT PRIMARY KEY, value JSONB NOT NULL)");
  await pool.query("CREATE TABLE IF NOT EXISTS menu_images(id UUID PRIMARY KEY, title TEXT NOT NULL, category TEXT NOT NULL, mime_type TEXT NOT NULL, image BYTEA NOT NULL, sort_order INT NOT NULL DEFAULT 0, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())");
  const existingAdmin = await adminState();
  if (!existingAdmin) {
    const initial = process.env.ADMIN_INITIAL_PASSWORD || "";
    if (initial.length < 16) throw new Error("Set ADMIN_INITIAL_PASSWORD to a generated value of at least 16 characters.");
    const salt = randomBytes(16);
    const hash = await scrypt(initial, salt, 64);
    await saveState("admin", { passwordHash: salt.toString("hex") + ":" + Buffer.from(hash).toString("hex"), sessionVersion: randomUUID() });
  }
  const menuCount = await pool.query("SELECT COUNT(*)::int AS count FROM menu_images");
  if (menuCount.rows[0].count === 0) {
    let order = 0;
    for (const [title, file, category] of menuSeeds) {
      try {
        const image = await fs.readFile(path.join(rootDir, "site-files", "menu", file));
        const ext = path.extname(file).toLowerCase();
        const mime = ext === ".png" ? "image/png" : ext === ".webp" ? "image/webp" : "image/jpeg";
        await pool.query("INSERT INTO menu_images(id,title,category,mime_type,image,sort_order) VALUES($1,$2,$3,$4,$5,$6)", [randomUUID(), title, category, mime, image, order++]);
      } catch {}
    }
  }
  const schedule = await getState("schedule");
  if (!schedule) {
    try {
      const source = await fs.readFile(path.join(rootDir, "site-files", "schedule-data.js"), "utf8");
      await saveState("schedule", parseScheduleJs(source));
    } catch { await saveState("schedule", { config: {}, data: [] }); }
  }
  if (!await getState("leagueSettings")) await saveState("leagueSettings", { selectedIds: null });
  if (!await getState("refreshStatus")) await saveState("refreshStatus", { state: "idle", message: "No manual refresh has run yet." });
}
async function hashMatches(candidate, stored) {
  if (!stored || typeof stored !== "string") return false;
  const [saltHex, hashHex] = stored.split(":");
  if (!saltHex || !hashHex) return false;
  const hash = Buffer.from(await scrypt(candidate, Buffer.from(saltHex, "hex"), 64));
  const saved = Buffer.from(hashHex, "hex");
  return saved.length === hash.length && timingSafeEqual(saved, hash);
}
function loginAllowed(ip) {
  const now = Date.now();
  const row = loginAttempts.get(ip) || { count: 0, start: now };
  if (now - row.start > 15 * 60 * 1000) { row.count = 0; row.start = now; }
  row.count++;
  loginAttempts.set(ip, row);
  return row.count <= 8;
}
async function tvgGet(endpoint) {
  if (!apiKey) throw new Error("TVG_KEY is not configured on the admin API.");
  const response = await fetch(apiBase + endpoint, { headers: { Authorization: "Bearer " + apiKey, Accept: "application/json" } });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error("TV Guide API returned HTTP " + response.status);
  return payload;
}
async function listCountries() {
  const payload = await tvgGet("/countries");
  return Array.isArray(payload.data) ? payload.data : [];
}
async function listUpcomingEvents(country, hours) {
  const events = [];
  let cursor = "";
  do {
    const url = new URL(apiBase + "/events/upcoming");
    url.searchParams.set("hours", String(hours));
    if (country) url.searchParams.set("country", country);
    if (cursor) url.searchParams.set("cursor", cursor);
    const response = await fetch(url, { headers: { Authorization: "Bearer " + apiKey, Accept: "application/json" } });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error("TV Guide API returned HTTP " + response.status);
      error.status = response.status === 429 ? 429 : 502;
      throw error;
    }
    events.push(...(Array.isArray(payload.data) ? payload.data : []));
    cursor = payload.meta?.next || "";
  } while (cursor);
  return events;
}
async function listLeagues() {
  const headers = { Authorization: "Bearer " + apiKey, Accept: "application/json" };
  async function fetchAllPages(endpoint) {
    const items = [];
    let cursor = "";
    do {
      const url = new URL(apiBase + endpoint);
      if (cursor) url.searchParams.set("cursor", cursor);
      const response = await fetch(url, { headers });
      const page = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error("TV Guide API returned HTTP " + response.status);
      items.push(...(Array.isArray(page.data) ? page.data : []));
      cursor = page.meta?.next || "";
    } while (cursor);
    return items;
  }

  // The unfiltered league endpoint can omit sports. Read the API's current sport
  // catalog first, then fetch every sport separately so leagues such as baseball
  // are included in the refreshed admin catalog.
  const sports = await fetchAllPages("/sports");
  const sportNames = [...new Set(sports.map(item => String(item.sport || "").trim()).filter(Boolean))];
  const leaguesById = new Map();
  for (const sport of sportNames) {
    const leagues = await fetchAllPages("/leagues?sport=" + encodeURIComponent(sport));
    for (const league of leagues) {
      if (league?.id) leaguesById.set(String(league.id), league);
    }
  }
  let countries = [];
  try { countries = await listCountries(); } catch (error) { console.warn("Could not load country names:", String(error.message || error)); }
  const countryNames = new Map(countries.map(item => [String(item.code || "").toUpperCase(), item.name || ""]));
  return [...leaguesById.values()].map(league => ({
    ...league,
    countryName: countryNames.get(String(league.country || "").toUpperCase()) || league.countryName || ""
  }));
}
async function startRefresh(source) {
  if (refreshPromise) return false;
  if (!apiKey) throw new Error("TVG_KEY is not configured on the admin API.");
  refreshPromise = (async () => {
    const startedAt = new Date().toISOString();
    await saveState("refreshStatus", { state: "running", source, startedAt, message: "Fetching events from the selected leagues…" });
    try {
      const settings = await getState("leagueSettings", { selectedIds: null });
      const env = { ...process.env, SELECTED_LEAGUE_IDS_JSON: settings.selectedIds === null ? "" : JSON.stringify(settings.selectedIds) };
      const { stdout } = await execFileAsync(process.execPath, ["site-files/scripts/update-schedule.mjs"], { cwd: rootDir, env, timeout: 20 * 60 * 1000, maxBuffer: 8 * 1024 * 1024 });
      const parsed = JSON.parse(await fs.readFile(path.join(rootDir, "site-files", "schedule-data.json"), "utf8"));
      await saveState("schedule", parsed);
      await saveState("refreshStatus", { state: "complete", source, startedAt, finishedAt: new Date().toISOString(), message: "Published " + (parsed.data || []).length + " live listings." });
      console.log(stdout.trim());
    } catch (error) {
      await saveState("refreshStatus", { state: "failed", source, startedAt, finishedAt: new Date().toISOString(), message: String(error.message || "Refresh failed").slice(0, 400) });
    } finally { refreshPromise = null; }
  })();
  return true;
}
function scheduleDailyRefresh() {
  const now = new Date();
  const next = new Date(now);
  next.setUTCHours(23, 30, 0, 0);
  if (next <= now) next.setUTCDate(next.getUTCDate() + 1);
  setTimeout(async () => {
    try { if (apiKey) await startRefresh("daily 06:30 Pattaya"); }
    finally { scheduleDailyRefresh(); }
  }, next.getTime() - now.getTime());
  console.log("Next scheduled refresh: " + next.toISOString());
}
function imageFromBody(body) {
  const match = String(body.imageDataUrl || "").match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!match) { const error = new Error("Upload a JPEG, PNG, or WebP image."); error.status = 400; throw error; }
  const image = Buffer.from(match[2], "base64");
  if (!image.length || image.length > 10 * 1024 * 1024) { const error = new Error("Image must be 10 MB or smaller."); error.status = 413; throw error; }
  return { mime: match[1], image };
}
function menuDto(row) {
  return { id: row.id, title: row.title, category: row.category, sortOrder: row.sort_order, imageUrl: "/api/menus/" + row.id + "/image" };
}
async function routes(req, res) {
  cors(req, res);
  if (req.method === "OPTIONS") { res.writeHead(204); return res.end(); }
  const url = new URL(req.url, "http://localhost");
  const route = url.pathname;
  if (req.method === "GET" && (route === "/" || route === "/admin" || route === "/admin/")) {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
    return res.end(await fs.readFile(path.join(rootDir, "site-files", "admin", "index.html")));
  }
  if (req.method === "GET" && route === "/health") return send(res, 200, { ok: true, database: !!pool });
  if (route.startsWith("/api/") && !pool) return send(res, 503, { error: "Database connection is not ready." });
  try {
    if (req.method === "POST" && route === "/api/auth/login") {
      assertOrigin(req);
      const ip = req.socket.remoteAddress || "unknown";
      if (!loginAllowed(ip)) return send(res, 429, { error: "Too many login attempts. Try again in 15 minutes." });
      const body = await bodyJson(req, 4096);
      const admin = await adminState();
      if (!admin || !await hashMatches(String(body.password || ""), admin.passwordHash)) return send(res, 401, { error: "Incorrect password." });
      loginAttempts.delete(ip);
      const cookie = sign({ exp: Date.now() + 12 * 60 * 60 * 1000, version: admin.sessionVersion });
      return send(res, 200, { ok: true }, { "Set-Cookie": "ksb_admin=" + encodeURIComponent(cookie) + "; HttpOnly; Secure; SameSite=None; Path=/; Max-Age=43200" });
    }
    if (req.method === "POST" && route === "/api/auth/logout") {
      assertOrigin(req);
      return send(res, 200, { ok: true }, { "Set-Cookie": "ksb_admin=; HttpOnly; Secure; SameSite=None; Path=/; Max-Age=0" });
    }
    if (req.method === "GET" && route === "/api/auth/me") {
      await requireAdmin(req);
      return send(res, 200, { authenticated: true });
    }
    if (req.method === "POST" && route === "/api/auth/change-password") {
      assertOrigin(req);
      const admin = await requireAdmin(req);
      const body = await bodyJson(req, 8192);
      if (!await hashMatches(String(body.currentPassword || ""), admin.passwordHash)) return send(res, 400, { error: "Current password is incorrect." });
      const nextPassword = String(body.newPassword || "");
      if (nextPassword.length < 12 || nextPassword.length > 200) return send(res, 400, { error: "New password must be at least 12 characters." });
      const salt = randomBytes(16);
      const hash = Buffer.from(await scrypt(nextPassword, salt, 64)).toString("hex");
      const updated = { passwordHash: salt.toString("hex") + ":" + hash, sessionVersion: randomUUID() };
      await saveState("admin", updated);
      return send(res, 200, { ok: true }, { "Set-Cookie": "ksb_admin=; HttpOnly; Secure; SameSite=None; Path=/; Max-Age=0" });
    }
    if (req.method === "GET" && route === "/api/menus") {
      const result = await pool.query("SELECT id,title,category,sort_order FROM menu_images ORDER BY sort_order,title");
      return send(res, 200, result.rows.map(menuDto), { "Cache-Control": "public, max-age=60" });
    }
    const imageMatch = route.match(/^\/api\/menus\/([0-9a-f-]+)\/image$/i);
    if (req.method === "GET" && imageMatch) {
      const result = await pool.query("SELECT mime_type,image FROM menu_images WHERE id=$1", [imageMatch[1]]);
      if (!result.rowCount) return send(res, 404, { error: "Image not found." });
      res.writeHead(200, { "Content-Type": result.rows[0].mime_type, "Cache-Control": "public, max-age=300", "X-Content-Type-Options": "nosniff" });
      return res.end(result.rows[0].image);
    }
    if (req.method === "GET" && route === "/api/schedule") return send(res, 200, await getState("schedule", { config: {}, data: [] }), { "Cache-Control": "public, max-age=30" });
    if (req.method === "GET" && route === "/schedule-data.js") {
      const data = pool ? await getState("schedule", { config: {}, data: [] }) : parseScheduleJs(await fs.readFile(path.join(rootDir, "site-files", "schedule-data.js"), "utf8"));
      res.writeHead(200, { "Content-Type": "application/javascript; charset=utf-8", "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*" });
      return res.end("const SCHEDULE_CONFIG = " + JSON.stringify(data.config || {}) + ";\nconst SCHEDULE_DATA = " + JSON.stringify(data.data || []) + ";");
    }
    if (req.method === "GET" && route === "/api/admin/upcoming/countries") {
      await requireAdmin(req);
      const countries = await listCountries();
      return send(res, 200, countries.map(item => ({ code: item.code, name: item.name })));
    }
    if (req.method === "GET" && route === "/api/admin/upcoming") {
      await requireAdmin(req);
      const hours = Number(url.searchParams.get("hours") || 48);
      const country = String(url.searchParams.get("country") || "").trim().toUpperCase();
      if (!Number.isInteger(hours) || hours < 1 || hours > 168) return send(res, 400, { error: "Hours must be between 1 and 168." });
      if (country && !/^[A-Z]{2}$/.test(country)) return send(res, 400, { error: "Country must be a two-letter code." });
      const events = await listUpcomingEvents(country, hours);
      return send(res, 200, { country: country || null, hours, events, count: events.length });
    }
    if (req.method === "GET" && route === "/api/admin/leagues") {
      await requireAdmin(req);
      const [cached, settings] = await Promise.all([getState("leagueCatalog"), getState("leagueSettings", { selectedIds: null })]);
      let leagues = cached?.leagues || await listLeagues();
      if (cached && leagues.some(item => item.country && !item.countryName)) {
        try {
          const countries = await listCountries();
          const countryNames = new Map(countries.map(item => [String(item.code || "").toUpperCase(), item.name || ""]));
          leagues = leagues.map(item => ({ ...item, countryName: countryNames.get(String(item.country || "").toUpperCase()) || item.countryName || "" }));
          await saveState("leagueCatalog", { ...cached, leagues });
        } catch (error) { console.warn("Could not add country names to cached leagues:", String(error.message || error)); }
      }
      return send(res, 200, { leagues, selectedIds: settings.selectedIds, fetchedAt: cached?.fetchedAt || null });
    }
    if (req.method === "POST" && route === "/api/admin/leagues/refresh") {
      assertOrigin(req); await requireAdmin(req);
      const leagues = (await listLeagues()).map(item => ({ id: item.id, name: item.name, sport: item.sport, country: item.country, countryName: item.countryName || "" }));
      const oldCatalog = await getState("leagueCatalog", { leagues: [] });
      const oldIds = new Set((oldCatalog.leagues || []).map(item => String(item.id)));
      const newIds = new Set(leagues.map(item => String(item.id)));
      const settings = await getState("leagueSettings", { selectedIds: null });
      const removedIds = [...oldIds].filter(id => !newIds.has(id));
      const addedCount = [...newIds].filter(id => !oldIds.has(id)).length;
      const selectedIds = settings.selectedIds === null ? null : settings.selectedIds.filter(id => newIds.has(String(id)));
      const fetchedAt = new Date().toISOString();
      await saveState("leagueCatalog", { leagues, fetchedAt });
      await saveState("leagueSettings", { ...settings, selectedIds, updatedAt: fetchedAt });
      return send(res, 200, { ok: true, leagues, selectedIds, addedCount, removedCount: removedIds.length, fetchedAt });
    }
    if (req.method === "PUT" && route === "/api/admin/leagues") {
      assertOrigin(req); await requireAdmin(req);
      const body = await bodyJson(req, 1024 * 1024);
      if (body.selectedIds !== null && (!Array.isArray(body.selectedIds) || body.selectedIds.some(id => typeof id !== "string") || body.selectedIds.length > 5000)) return send(res, 400, { error: "Invalid league selection." });
      const selectedIds = body.selectedIds === null ? null : [...new Set(body.selectedIds)];
      await saveState("leagueSettings", { selectedIds, updatedAt: new Date().toISOString() });
      return send(res, 200, { ok: true, selectedCount: selectedIds === null ? "all" : selectedIds.length });
    }
    if (req.method === "GET" && route === "/api/admin/menus") {
      await requireAdmin(req);
      const result = await pool.query("SELECT id,title,category,sort_order FROM menu_images ORDER BY sort_order,title");
      return send(res, 200, result.rows.map(menuDto));
    }
    if (req.method === "POST" && route === "/api/admin/menus") {
      assertOrigin(req); await requireAdmin(req);
      const body = await bodyJson(req);
      const title = String(body.title || "").trim().slice(0, 100), category = String(body.category || "").trim().slice(0, 60);
      if (!title || !category) return send(res, 400, { error: "Title and category are required." });
      const { mime, image } = imageFromBody(body);
      const id = randomUUID();
      const maxOrder = await pool.query("SELECT COALESCE(MAX(sort_order),-1)+1 AS next FROM menu_images");
      await pool.query("INSERT INTO menu_images(id,title,category,mime_type,image,sort_order) VALUES($1,$2,$3,$4,$5,$6)", [id,title,category,mime,image,maxOrder.rows[0].next]);
      return send(res, 201, { ok: true, id });
    }
    const menuEdit = route.match(/^\/api\/admin\/menus\/([0-9a-f-]+)$/i);
    if (req.method === "PUT" && menuEdit) {
      assertOrigin(req); await requireAdmin(req);
      const body = await bodyJson(req);
      const title = String(body.title || "").trim().slice(0, 100), category = String(body.category || "").trim().slice(0, 60);
      if (!title || !category) return send(res, 400, { error: "Title and category are required." });
      let result;
      if (body.imageDataUrl) {
        const { mime, image } = imageFromBody(body);
        result = await pool.query("UPDATE menu_images SET title=$2,category=$3,mime_type=$4,image=$5 WHERE id=$1", [menuEdit[1],title,category,mime,image]);
      } else {
        result = await pool.query("UPDATE menu_images SET title=$2,category=$3 WHERE id=$1", [menuEdit[1],title,category]);
      }
      if (!result.rowCount) return send(res, 404, { error: "Menu item not found." });
      return send(res, 200, { ok: true });
    }
    if (req.method === "GET" && route === "/api/admin/settings") {
      await requireAdmin(req);
      return send(res, 200, { leagueSettings: await getState("leagueSettings", { selectedIds: null }), refreshStatus: await getState("refreshStatus", { state: "idle" }) });
    }
    if (req.method === "GET" && route === "/api/admin/refresh-status") {
      await requireAdmin(req);
      return send(res, 200, await getState("refreshStatus", { state: "idle" }));
    }
    if (req.method === "POST" && route === "/api/admin/refresh") {
      assertOrigin(req); await requireAdmin(req);
      const started = await startRefresh("manual");
      if (!started) return send(res, 409, { error: "A refresh is already running." });
      return send(res, 202, { ok: true, state: "running" });
    }
    return send(res, 404, { error: "Not found." });
  } catch (error) {
    console.error("Request failed:", String(error.message || error).slice(0, 300));
    return send(res, error.status || 500, { error: error.status ? error.message : "The request could not be completed." });
  }
}
const server = http.createServer((req, res) => { routes(req, res).catch(error => { console.error(error); if (!res.headersSent) send(res, 500, { error: "Internal error." }); }); });
server.listen(port, "0.0.0.0", async () => {
  console.log("Admin API listening on " + port);
  try {
    if (await getDatabase()) {
      await seedDatabase();
      scheduleDailyRefresh();
      console.log("Database initialized.");
    } else console.log("DATABASE_URL is not configured yet.");
  } catch (error) { console.error("Database initialization failed:", String(error.message || error)); }
});
