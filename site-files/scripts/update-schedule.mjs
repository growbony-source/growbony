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
  const url = new URL(`${apiBase}${endpoint}`);
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null && value !== "") url.searchParams.set(key, String(value));
  }
  for (let attempt = 0; attempt < 4; attempt++) {
    // Stay below the Live plan's 120 calls per minute and retry a 429 using
    // the wait suggested by the API (or a conservative fallback).
    let release;
    const previousRequest = apiRequestQueue;
    apiRequestQueue = new Promise(resolve => { release = resolve; });
    await previousRequest;
    const delay = Math.max(0, nextApiRequestAt - Date.now());
    if (delay) await new Promise(resolve => setTimeout(resolve, delay));
    nextApiRequestAt = Date.now() + 700;
    release();

    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${apiKey}`, Accept: "application/json" }
    });
    const body = await response.json().catch(() => ({}));
    if (response.status === 429 && attempt < 3) {
      const errorText = typeof body.error === "string" ? body.error : body.error?.message || body.message || "";
      const retrySeconds = Number(errorText.match(/in (\d+) seconds?/i)?.[1]) || 30;
      console.warn(`TV Guide API rate limit reached; retrying in ${retrySeconds + 1} seconds.`);
      await new Promise(resolve => setTimeout(resolve, (retrySeconds + 1) * 1000));
      continue;
    }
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
}

async function allEvents(endpoint, query = {}) {
  const events = [];
  let cursor = undefined;
  do {
    const page = await apiGet(endpoint, {
      ...query,
      cursor
    });
    events.push(...(Array.isArray(page.data) ? page.data : []));
    cursor = page.meta?.next || undefined;
  } while (cursor);
  return events;
}

async function leagueEventsInWindow(leagues, from, to) {
  const eventsByLeague = await mapLimit(leagues, 4, async league => {
    if (!league?.id) return [];
    const events = await allEvents(
      `/leagues/${encodeURIComponent(league.id)}/events`,
      { from, to }
    );
    return events
      .filter(event => event.live_on === undefined || Number(event.live_on) > 0)
      .map(event => ({
        ...event,
        league: event.league || {
          id: league.id,
          name: league.name,
          sport: league.sport
        }
      }));
  });
  const uniqueEvents = new Map();
  for (const event of eventsByLeague.flat()) {
    if (event?.id) uniqueEvents.set(event.id, event);
  }
  return [...uniqueEvents.values()];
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
  const sport = String(event.sport || "").toLowerCase();
  const eventText = [sport, league, event.event, event.name].filter(Boolean).join(" ");
  if (/\b(nfl|american football|college football|ncaa football|cfl|ufl)\b/i.test(eventText)) return "AMERICAN FOOTBALL";
  if (/\b(ufc|mma|mixed martial arts)\b/i.test(eventText)) return "UFC";
  if (/\b(aquabike|jet[ -]?ski|jetski|personal watercraft|pwc racing|hydroplane|power[ -]?boat|motor[ -]?boat|motorboating|offshore powerboat|f1h2o|uim e1|raceboat|water motorsport)\b/i.test(eventText)) return "WATER MOTORSPORTS";
  if (/\b(f1|formula[ -]?(?:1|one))\b/i.test(eventText)) return "F1";
  if (/\b(equestrian|show ?jumping|dressage|eventing|horse riding|horse racing)\b/i.test(eventText)) return "EQUESTRIAN";
  if (/\b(ice hockey|hockey|nhl|ahl|shl|liiga|penny ?del|national league|champions hockey league)\b/i.test(eventText)) return "ICE HOCKEY";
  if (/\b(golf|pga|lpga|dp world tour|liv golf|the open|masters tournament)\b/i.test(eventText)) return "GOLF";
  if (/\b(volleyball|volley ball)\b/i.test(eventText)) return "VOLLEYBALL";
  if (/\b(baseball|mlb|kbo|npb)\b/i.test(eventText)) return "BASEBALL";
  if (/\bfloorball\b/i.test(eventText)) return "FLOORBALL";
  if (/\b(motorsports?|motor sports?|motor racing|motogp|moto[23]|worldsbk|superbike|nascar|indycar|indy car|rally(?:cross)?|wrc|formula e|dtm|le mans|lemans|endurance racing|motocross|supercross|speedway|karting|drag racing|touring car|gt racing)\b/i.test(eventText)) return "MOTORSPORTS";
  if (/\bnba\b/i.test(eventText)) return "NBA";
  if (sport === "football" || sport === "soccer" || /\b(soccer|football|ucl|uefa champions league|premier league|laliga|la liga|bundesliga|serie a|ligue 1|champions league|uefa youth league|europa league|conference league|fa cup|copa del rey|eredivisie|primeira liga)\b/i.test(eventText)) return "SOCCER";
  return String(event.sport || "SPORT").toUpperCase();
}

function subscribedService(event, broadcast, channelName) {
  const channel = String(channelName || "").toLowerCase();
  if (broadcast.country === "TH") {
    if (/true\s*(?:visions?|sports?|sport|id)?|truevisions|trueid/.test(channel)) return "True";
    if (/\bais\b|ais\s*(?:play|sports?|sport)/.test(channel)) return "AIS";
    if (/mono\s*max|monomax/.test(channel)) return "Mono Max";
  }
  if (/\bbein\b|be\s*in\s*sports?/.test(channel)) return "beIN SPORTS";
  if (/\bespn(?:\s*\d+|\s*\+|\s+deportes)?(?:\b|$)/.test(channel)) return "ESPN";
  if (displaySport(event) === "UFC" && /ufc.{0,20}(?:fight\s*)?pass|(?:fight\s*)?pass.{0,20}ufc/.test(channel)) return "UFC Fight Pass";
  return "";
}

// Collect every league in the API, then request its events only in the
// run-time-to-next-day-06:00 ICT window. The API expects UTC timestamps.
const today = dateAtOffset(0);
const finalDate = dateAtOffset(1);
const windowStart = new Date();
const windowEnd = new Date(`${finalDate}T06:00:00+07:00`);
if (windowStart >= windowEnd) {
  throw new Error("The scheduled run must occur before 06:00 Pattaya time.");
}
const allLeaguesFromApi = await allEvents("/leagues");
const selectedIdsJson = process.env.SELECTED_LEAGUE_IDS_JSON;
let allLeagues = allLeaguesFromApi;
if (selectedIdsJson) {
  const selectedIds = new Set(JSON.parse(selectedIdsJson).map(String));
  allLeagues = allLeaguesFromApi.filter(league => selectedIds.has(String(league.id)));
}
console.log(`Loaded ${allLeagues.length} of ${allLeaguesFromApi.length} leagues from TV Guide API.`);
const leagueEvents = await leagueEventsInWindow(
  allLeagues,
  windowStart.toISOString().replace(/\.\d{3}Z$/, "Z"),
  windowEnd.toISOString().replace(/\.\d{3}Z$/, "Z")
);
console.log(`Found ${leagueEvents.length} league events with live listings in the requested window.`);

const eventRows = await mapLimit(leagueEvents, 4, async (event) => {
  const sport = displaySport(event);
  const programLabel = [event.league?.name, event.event, event.name].filter(Boolean).join(" ");
  if (/\\b(kick[ -]?off|pre[ -]?match|press conference)\\b/i.test(programLabel)) return null;
  const startIso = event.start;
  if (!startIso) return null;
  const startTime = new Date(startIso);
  if (Number.isNaN(startTime.getTime()) || startTime < windowStart || startTime > windowEnd) return null;
  const local = localStart(startIso);
  const eventDate = `${local.year}-${local.month}-${local.day}`;
  const eventDetail = await apiGet(`/events/${encodeURIComponent(event.id)}/broadcasts`);
  const broadcasts = (Array.isArray(eventDetail.data) ? eventDetail.data : [])
    .filter(item => item.kind === "live")
    .filter(item => typeof item.channel === "string" && item.channel.length > 0);
  if (!broadcasts.length) return null;
  return {
    event,
    sport,
    date: eventDate,
    time: `${local.hour}:${local.minute}`,
    broadcasts
  };
});
const rows = eventRows.filter(Boolean);

const channelIds = [...new Set(rows.flatMap(row => row.broadcasts.map(item => item.channel).filter(channel => typeof channel === "string" && channel.startsWith("ch_"))))];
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

const schedule = rows.flatMap(({ event, sport, date, time, broadcasts }) => {
  const eventChannels = broadcasts.filter(broadcast => !unavailableChannels.has(broadcast.channel)).map(broadcast => {
    const details = channelDetails.get(broadcast.channel) || {};
    const channelName = details.name || broadcast.channel;
    const isEspnChannel = /\bespn(?:\s*\d+|\s*\+|\s+deportes)?(?:\b|$)/i.test(channelName);
    const service = subscribedService(event, broadcast, channelName);
    const mappedApps = /mono\s*max|monomax/i.test(channelName)
      ? []
      : appsByChannel[broadcast.channel] ?? appsByChannel[channelName] ?? [];
    return {
      channel: channelName,
      country: broadcast.country || "",
      app: isEspnChannel ? "" : Array.isArray(mappedApps) && mappedApps.length ? mappedApps.join(" / ") : service,
      kind: broadcast.kind
    };
  }).filter(Boolean);
  const uniqueEventChannels = [...new Map(eventChannels.map(item => [`${item.channel.toLowerCase()}|${String(item.country || "").toLowerCase()}|${item.app.toLowerCase()}|${item.kind}`, item])).values()];
  if (sport === "NBA" && broadcasts.some(broadcast => broadcast.kind === "live")) {
    uniqueEventChannels.unshift({ channel: "NBA League Pass", app: "", kind: "live" });
  }
  if (!uniqueEventChannels.length) return [];
  const league = event.league?.name || event.competition?.name || "Live Sport";
  const teams = [event.home, event.away].filter(Boolean);
  const match = event.event || (teams.length ? teams.join(" vs ") : event.name) || league;
  return [{
    id: event.id,
    date,
    time,
    sport,
    league,
    match,
    status: "UPCOMING",
    broadcasts: uniqueEventChannels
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
  locationUrl: "https://maps.app.goo.gl/WhDa6zkZXgHGypkR6",
  generatedAt: new Date().toISOString(),
  source: "TV Guide API · all leagues · live broadcasts through 06:00 ICT"
};

const output = `// Generated automatically from worldwide live-broadcast listings. Do not edit by hand.\nconst SCHEDULE_CONFIG = ${JSON.stringify(scheduleConfig, null, 2)};\n\nconst SCHEDULE_DATA = ${JSON.stringify(schedule, null, 2)};\n`;
await fs.writeFile(path.join(siteDir, "schedule-data.js"), output, "utf8");
await fs.writeFile(path.join(siteDir, "schedule-data.json"), JSON.stringify({ config: scheduleConfig, data: schedule }, null, 2), "utf8");
console.log(`Wrote ${schedule.length} live-broadcast events for ${today} through ${finalDate}.`);
