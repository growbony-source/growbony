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
const country = config.country || "TH";
const daysToPublish = Math.max(1, Number(config.daysToPublish) || 7);
const allowedChannelIds = new Set(config.allowedChannelIds || []);
const appsByChannel = config.appsByChannel || {};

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
    // The country filter is the venue's viewing market, not the event's
    // home country. This includes worldwide fixtures aired live in Thailand.
    const page = await apiGet("/events/upcoming", {
      country,
      hours: Math.min(168, daysToPublish * 24),
      cursor
    });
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

// Pull every upcoming sports fixture with a Thai broadcast listing. The events
// themselves can be from any country; the country filter selects where they air.
const today = dateAtOffset(0);
const finalDate = dateAtOffset(daysToPublish - 1);
const uniqueEvents = new Map();
for (const event of await allUpcomingEvents()) {
  if (event?.id) uniqueEvents.set(event.id, event);
}

const eventRows = await mapLimit([...uniqueEvents.values()], 8, async (event) => {
  const eventDetail = await apiGet(`/events/${encodeURIComponent(event.id)}/broadcasts`, { country });
  const startIso = event.start;
  if (!startIso) return null;
  const local = localStart(startIso);
  const eventDate = `${local.year}-${local.month}-${local.day}`;
  if (eventDate < today || eventDate > finalDate) return null;

  const broadcasts = (Array.isArray(eventDetail.data) ? eventDetail.data : [])
    .filter(item => item.country === country && item.kind === "live")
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
await mapLimit(channelIds, 8, async (id) => {
  const response = await apiGet(`/channels/${encodeURIComponent(id)}`);
  const channel = response.data || {};
  channelDetails.set(id, channel);
});

const schedule = rows.flatMap(({ event, date, time, broadcasts }) => {
  const eventChannels = broadcasts.map(broadcast => {
    const details = channelDetails.get(broadcast.channel) || {};
    const channelName = details.name || broadcast.channel;
    const mappedApps = appsByChannel[broadcast.channel] ?? appsByChannel[channelName] ?? [];
    return {
      channel: channelName,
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
    sport: String(event.sport || "SPORT").toUpperCase(),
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
  promoText: config.promoText || "LIVE SPORTS IN THAILAND — CHECK THE LISTED CHANNELS & APPS",
  siteUrl: "https://kingsportsbar.com",
  qrImagePath: "qr-code.jpg?v=2",
  locationUrl: "https://maps.app.goo.gl/BbZW4JZdYkgLx1k67",
  generatedAt: new Date().toISOString(),
  source: "TV Guide API · Thailand live broadcasts"
};

const output = `// Generated automatically from worldwide fixtures with Thailand live-broadcast listings. Do not edit by hand.\nconst SCHEDULE_CONFIG = ${JSON.stringify(scheduleConfig, null, 2)};\n\nconst SCHEDULE_DATA = ${JSON.stringify(schedule, null, 2)};\n`;
await fs.writeFile(path.join(siteDir, "schedule-data.js"), output, "utf8");
console.log(`Wrote ${schedule.length} live-broadcast events for ${today} through ${finalDate}.`);
