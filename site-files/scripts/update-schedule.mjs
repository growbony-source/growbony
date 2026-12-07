import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const siteDir = path.resolve(__dirname, "..");
const config = JSON.parse(await fs.readFile(path.join(siteDir, "broadcast-config.json"), "utf8"));
const apiKey = process.env.TVG_KEY;

if (!apiKey) {
  throw new Error("Missing TVG_KEY. Add a paid TV Guide API key as a server-side secret.");
}

const apiBase = "https://api.tvguideapi.com/v1";
const timeZone = config.timeZone || "Asia/Bangkok";
const daysToPublish = Math.max(1, Number(config.daysToPublish) || 7);
const allowedChannelIds = new Set(config.allowedChannelIds || []);
const appsByChannel = config.appsByChannel || {};
let nextApiRequestAt = 0;
let apiRequestQueue = Promise.resolve();

function localDateParts(date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(date);
  return Object.fromEntries(parts.filter(p => p.type !== "literal").map(p => [p.type, p.value]));
}

function dateAtOffset(offset) {
  const parts = localDateParts(new Date());
  const value = new Date(Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day) + offset));
  return value.toISOString().slice(0, 10);
}

function localStart(iso) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23"
  }).formatToParts(new Date(iso));
  return Object.fromEntries(parts.filter(p => p.type !== "literal").map(p => [p.type, p.value]));
}

async function apiGet(endpoint, query = {}) {
  // Live plan permits 120 calls per minute. Space starts slightly over
  // half a second apart so importing global event broadcasts stays in bounds.
  let release;
  const previousRequest = apiRequestQueue;
  apiRequestQueue = new Promise(resolve => { release = resolve; });
  await previousRequest;
  const delay = Math.max(0, nextApiRequestAt - Date.now());
  if (delay) await new Promise(resolve => setTimeout(resolve, delay));
  nextApiRequestAt = Date.now() + 550;
  release();

  const url = new URL(`${apiBase}${endpoint}`);
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null && value !== "") url.searchParams.set(key, String(value));
  }
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${apiKey}`, Accept: "application/json" }
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const apiError = body.error;
    const detail = apiError && typeof apiError === "object"
      ? apiError.message || JSON.stringify(apiError)
      : apiError || body.message || "request failed";
    const code = apiError && typeof apiError === "object" ? apiError.code : "";
    const plan = apiError && typeof apiError === "object" ? apiError.plan : "";
    const reason = [code, plan ? `requires ${plan} plan` : ""].filter(Boolean).join(", ");
    throw new Error(`TV Guide API ${response.status}${reason ? ` (${reason})` : ""} for ${endpoint}: ${detail}`);
  }
  return body;
}

async function allUpcomingEvents() {
  const events = [];
  let cursor;
  do {
    const page = await apiGet("/events/upcoming", {
      hours: Math.min(168, daysToPublish * 24),
      cursor
    });
    events.push(...(Array.isArray(page.data) ? page.data : []));
    cursor = page.meta?.next || undefined;
  } while (cursor);
  return events;
}

async function allFootballEvents() {
  const events = [];
  // Events are grouped by UTC date. Start one day earlier so matches after
  // midnight UTC that fall on today's Pattaya calendar date are included.
  for (let offset = -1; offset < daysToPublish; offset++) {
    const date = dateAtOffset(offset);
    let cursor;
    do {
      const page = await apiGet("/events", { sport: "football", date, cursor });
      events.push(...(Array.isArray(page.data) ? page.data : []));
      cursor = page.meta?.next || undefined;
    } while (cursor);
  }
  return events;
}

async function allLiveEvents() {
  const events = [];
  let cursor;
  do {
    const page = await apiGet("/events/live", { cursor });
    events.push(...(Array.isArray(page.data) ? page.data : []));
    cursor = page.meta?.next || undefined;
  } while (cursor);
  return events;
}

async function mapLimit(values, limit, fn) {
  const output = new Array(values.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, values.length) }, async () => {
    while (next < values.length) {
      const index = next++;
      output[index] = await fn(values[index]);
    }
  }));
  return output;
}

function displaySport(event) {
  const league = event.league?.name || event.competition?.name || "";
  const eventText = [event.sport, league, event.event, event.name].filter(Boolean).join(" ");
  if (/\b(ufc|mma|mixed martial arts)\b/i.test(eventText)) return "UFC";
  if (/\b(f1|formula[ -]?(?:1|one))\b/i.test(eventText)) return "F1";
  if (/\b(nba|basketball)\b/i.test(eventText)) return "NBA";
  return String(event.sport || "SPORT").toUpperCase();
}

// Pull both already-live fixtures and upcoming fixtures with broadcasts worldwide.
const today = dateAtOffset(0);
const finalDate = dateAtOffset(daysToPublish - 1);
const uniqueEvents = new Map();
for (const event of [...await allLiveEvents(), ...await allUpcomingEvents(), ...await allFootballEvents()]) {
  if (event?.id) uniqueEvents.set(event.id, event);
}

const eventRows = await mapLimit([...uniqueEvents.values()], 4, async (event) => {
  const eventDetail = await apiGet(`/events/${encodeURIComponent(event.id)}/broadcasts`);
  const startIso = event.start;
  if (!startIso) return null;
  const local = localStart(startIso);
  const eventDate = `${local.year}-${local.month}-${local.day}`;
  if (eventDate < today || eventDate > finalDate) return null;

  const broadcasts = (Array.isArray(eventDetail.data) ? eventDetail.data : [])
    .filter(item => item.kind === "live")
    .filter(item => typeof item.country === "string" && item.country.length > 0)
    .filter(item => typeof item.channel === "string" && item.channel.length > 0)
    .filter(item => !allowedChannelIds.size || allowedChannelIds.has(item.channel));
  if (!broadcasts.length) return null;

  return {
    event,
    date: eventDate,
    time: `${local.hour}:${local.minute}`,
    broadcasts
  };
});

const rows = eventRows.filter(Boolean);
const channelIds = [...new Set(rows.flatMap(row => row.broadcasts.map(item => item.channel)).filter(Boolean))];
const channelDetails = new Map();
const unavailableChannels = new Set();
await mapLimit(channelIds, 4, async (id) => {
  try {
    const response = await apiGet(`/channels/${encodeURIComponent(id)}`);
    const channel = response.data || {};
    channelDetails.set(id, channel);
  } catch (error) {
    if (error.message.includes("404 (not_found)")) {
      unavailableChannels.add(id);
      console.warn(`Skipping retired channel ${id}.`);
      return;
    }
    throw error;
  }
});

const schedule = rows.flatMap(({ event, date, time, broadcasts }) => {
  const eventChannels = broadcasts.filter(broadcast => !unavailableChannels.has(broadcast.channel)).map(broadcast => {
    const details = channelDetails.get(broadcast.channel) || {};
    const channelName = details.name || broadcast.channel;
    const mappedApps = appsByChannel[broadcast.channel] ?? appsByChannel[channelName] ?? [];
    return {
      channel: channelName,
      country: broadcast.country,
      app: Array.isArray(mappedApps) ? mappedApps.join(" / ") : String(mappedApps || ""),
      kind: broadcast.kind
    };
  });
  const league = event.league?.name || event.competition?.name || "Live Sport";
  const teams = [event.home, event.away].filter(Boolean);
  const match = event.event || (teams.length ? teams.join(" vs ") : event.name) || league;
  return [{
    id: event.id,
    date,
    time,
    sport: displaySport(event),
    league,
    match,
    status: "UPCOMING",
    broadcasts: eventChannels
  }];
}).sort((a, b) => `${a.date}T${a.time}`.localeCompare(`${b.date}T${b.time}`));

const startLabel = new Date(`${today}T00:00:00Z`).toLocaleDateString("en-US", {
  timeZone: "UTC", weekday: "short", month: "short", day: "numeric"
}).toUpperCase();
const endLabel = new Date(`${finalDate}T00:00:00Z`).toLocaleDateString("en-US", {
  timeZone: "UTC", weekday: "short", month: "short", day: "numeric", year: "numeric"
}).toUpperCase();

const scheduleConfig = {
  dateText: `${startLabel} – ${endLabel} (ICT)`,
  promoText: config.promoText || "WORLDWIDE LIVE SPORTS — CHANNELS & APPS BY COUNTRY",
  siteUrl: "https://kingsportsbar.com",
  qrImagePath: "qr-code.jpg?v=2",
  locationUrl: "https://maps.app.goo.gl/BbZW4JZdYkgLx1k67",
  generatedAt: new Date().toISOString(),
  source: "TV Guide API · Worldwide live broadcasts"
};

const output = `// Generated automatically from worldwide live-broadcast listings. Do not edit by hand.\nconst SCHEDULE_CONFIG = ${JSON.stringify(scheduleConfig, null, 2)};\n\nconst SCHEDULE_DATA = ${JSON.stringify(schedule, null, 2)};\n`;
await fs.writeFile(path.join(siteDir, "schedule-data.js"), output, "utf8");
console.log(`Wrote ${schedule.length} live-broadcast events for ${today} through ${finalDate}.`);
