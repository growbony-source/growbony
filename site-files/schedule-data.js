// ============================================================================
// KING SPORTS BAR - BROADCAST DATA FILE (schedule-data.js)
// 파타야 현지 시간 ICT (UTC+7) 기준 7일치 편성 데이터 (2026-12-03 ~ 2026-12-09)
// ============================================================================

const SCHEDULE_CONFIG = {
  dateText: "THU, DEC 3 – WED, DEC 9, 2026 (ICT)",
  promoText: "PREMIER LEAGUE, BUNDESLIGA, LIGUE 1, UCL/UEL & F1 FINALE — COLD BEER & BAR BITES ALL NIGHT",
  siteUrl: "https://kingsportsbar.com",
  qrImagePath: "qr-code.jpg?v=2",
  locationUrl: "https://maps.app.goo.gl/BbZW4JZdYkgLx1k67"
};

const SCHEDULE_DATA = [
  // [2026-12-03 THU · ICT]
  {
    date: "2026-12-03",
    time: "09:00",
    sport: "NBA",
    league: "NBA Regular Season",
    match: "Denver Nuggets vs Los Angeles Lakers",
    channel: "TRUE SPORTS 1 / NBA LEAGUE PASS",
    status: "UPCOMING"
  },
  {
    date: "2026-12-03",
    time: "09:30",
    sport: "NBA",
    league: "NBA Regular Season",
    match: "Boston Celtics vs Miami Heat",
    channel: "NBA LEAGUE PASS",
    status: "UPCOMING"
  },
  {
    date: "2026-12-03",
    time: "10:00",
    sport: "NBA",
    league: "NBA Regular Season",
    match: "Golden State Warriors vs Phoenix Suns",
    channel: "TRUE SPORTS 1 / NBA LEAGUE PASS",
    status: "UPCOMING"
  },
  {
    date: "2026-12-03",
    time: "02:30",
    sport: "SOCCER",
    league: "Premier League · Midweek Round",
    match: "Arsenal vs Brentford",
    channel: "TRUE PREMIER FOOTBALL / AIS PLAY",
    status: "UPCOMING"
  },
  {
    date: "2026-12-03",
    time: "02:45",
    sport: "SOCCER",
    league: "Premier League · Midweek Round",
    match: "Manchester City vs Nottingham Forest",
    channel: "TRUE PREMIER FOOTBALL / AIS PLAY",
    status: "UPCOMING"
  },
  {
    date: "2026-12-03",
    time: "03:00",
    sport: "SOCCER",
    league: "Copa del Rey · Round 2",
    match: "Sestao River vs Villarreal CF",
    channel: "beIN SPORTS / AIS PLAY",
    status: "UPCOMING"
  },

  // [2026-12-04 FRI · ICT]
  {
    date: "2026-12-04",
    time: "02:30",
    sport: "SOCCER",
    league: "Premier League · Midweek Round",
    match: "Liverpool vs Newcastle United",
    channel: "TRUE PREMIER FOOTBALL / AIS PLAY",
    status: "UPCOMING"
  },
  {
    date: "2026-12-04",
    time: "02:45",
    sport: "SOCCER",
    league: "Premier League · Midweek Round",
    match: "Chelsea vs Tottenham Hotspur",
    channel: "TRUE PREMIER FOOTBALL / AIS PLAY",
    status: "UPCOMING"
  },
  {
    date: "2026-12-04",
    time: "03:00",
    sport: "SOCCER",
    league: "Copa del Rey · Round 2",
    match: "Real Jaen vs Valencia CF",
    channel: "beIN SPORTS / AIS PLAY",
    status: "UPCOMING"
  },
  {
    date: "2026-12-04",
    time: "19:30",
    sport: "F1",
    league: "Formula 1 · Abu Dhabi GP Finale",
    match: "2026 Abu Dhabi Grand Prix — Practice Sessions",
    channel: "beIN SPORTS 1 / F1 TV",
    status: "UPCOMING"
  },

  // [2026-12-05 SAT · ICT]
  {
    date: "2026-12-05",
    time: "02:30",
    sport: "SOCCER",
    league: "Bundesliga · Matchday 12",
    match: "FC Bayern Munich vs SC Paderborn 07",
    channel: "beIN SPORTS / PPTV",
    status: "UPCOMING"
  },
  {
    date: "2026-12-05",
    time: "02:30",
    sport: "SOCCER",
    league: "FA Cup · Round 2",
    match: "Ipswich Town vs Bradford City",
    channel: "beIN SPORTS / AIS PLAY",
    status: "UPCOMING"
  },
  {
    date: "2026-12-05",
    time: "02:45",
    sport: "SOCCER",
    league: "Ligue 1 · Matchday 13",
    match: "Toulouse FC vs Paris Saint-Germain",
    channel: "beIN SPORTS / AIS PLAY",
    status: "UPCOMING"
  },
  {
    date: "2026-12-05",
    time: "19:30",
    sport: "SOCCER",
    league: "Premier League",
    match: "Manchester United vs West Ham United",
    channel: "TRUE PREMIER FOOTBALL / AIS PLAY",
    status: "UPCOMING"
  },
  {
    date: "2026-12-05",
    time: "21:00",
    sport: "F1",
    league: "Formula 1 · Abu Dhabi GP Finale",
    match: "2026 Abu Dhabi Grand Prix — Qualifying",
    channel: "beIN SPORTS 1 / F1 TV",
    status: "UPCOMING"
  },
  {
    date: "2026-12-05",
    time: "21:30",
    sport: "SOCCER",
    league: "Bundesliga · Matchday 12",
    match: "Bayer 04 Leverkusen vs Borussia Monchengladbach",
    channel: "beIN SPORTS / PPTV",
    status: "UPCOMING"
  },

  // [2026-12-06 SUN · ICT]
  {
    date: "2026-12-06",
    time: "00:30",
    sport: "SOCCER",
    league: "Premier League",
    match: "Aston Villa vs Brighton & Hove Albion",
    channel: "TRUE PREMIER FOOTBALL / AIS PLAY",
    status: "UPCOMING"
  },
  {
    date: "2026-12-06",
    time: "03:00",
    sport: "SOCCER",
    league: "LaLiga",
    match: "Real Madrid vs Sevilla FC",
    channel: "beIN SPORTS 3 / AIS PLAY",
    status: "UPCOMING"
  },
  {
    date: "2026-12-06",
    time: "20:00",
    sport: "F1",
    league: "Formula 1 · 2026 Season Finale",
    match: "Abu Dhabi Grand Prix — Race",
    channel: "beIN SPORTS 1 / F1 TV",
    status: "UPCOMING"
  },
  {
    date: "2026-12-06",
    time: "21:30",
    sport: "SOCCER",
    league: "Bundesliga · Matchday 12",
    match: "FC Schalke 04 vs Borussia Dortmund",
    channel: "beIN SPORTS / PPTV",
    status: "UPCOMING"
  },

  // [2026-12-07 MON · ICT]
  {
    date: "2026-12-07",
    time: "00:30",
    sport: "SOCCER",
    league: "Serie A",
    match: "Inter Milan vs Lazio",
    channel: "beIN SPORTS 1 / AIS PLAY",
    status: "UPCOMING"
  },
  {
    date: "2026-12-07",
    time: "02:45",
    sport: "SOCCER",
    league: "Ligue 1 · Matchday 13",
    match: "Olympique de Marseille vs OGC Nice",
    channel: "beIN SPORTS / AIS PLAY",
    status: "UPCOMING"
  },
  {
    date: "2026-12-07",
    time: "08:00",
    sport: "NBA",
    league: "NBA Regular Season",
    match: "Milwaukee Bucks vs Dallas Mavericks",
    channel: "TRUE SPORTS 1 / NBA LEAGUE PASS",
    status: "UPCOMING"
  },
  {
    date: "2026-12-07",
    time: "10:00",
    sport: "UFC & BOXING",
    league: "Combat Sports · Main Card",
    match: "Weekend Main Card & Featured Bouts",
    channel: "TRUE SPORTS 3 / UFC FIGHT PASS",
    status: "UPCOMING"
  },

  // [2026-12-08 TUE · ICT]
  {
    date: "2026-12-08",
    time: "02:45",
    sport: "SOCCER",
    league: "Serie A",
    match: "Juventus vs Napoli",
    channel: "beIN SPORTS 1 / AIS PLAY",
    status: "UPCOMING"
  },
  {
    date: "2026-12-08",
    time: "03:00",
    sport: "SOCCER",
    league: "LaLiga",
    match: "Atletico Madrid vs Real Betis",
    channel: "beIN SPORTS 3 / AIS PLAY",
    status: "UPCOMING"
  },
  {
    date: "2026-12-08",
    time: "08:00",
    sport: "NBA",
    league: "NBA Regular Season",
    match: "Oklahoma City Thunder vs Houston Rockets",
    channel: "NBA LEAGUE PASS",
    status: "UPCOMING"
  },

  // [2026-12-09 WED · ICT]
  {
    date: "2026-12-09",
    time: "03:00",
    sport: "SOCCER",
    league: "UEFA Champions League · Matchday 6",
    match: "FC Barcelona vs Manchester City FC",
    channel: "beIN SPORTS / AIS PLAY",
    status: "UPCOMING"
  },
  {
    date: "2026-12-09",
    time: "03:00",
    sport: "SOCCER",
    league: "UEFA Champions League · Matchday 6",
    match: "FC Bayern Munich vs SK Slavia Prague",
    channel: "beIN SPORTS / AIS PLAY",
    status: "UPCOMING"
  },
  {
    date: "2026-12-09",
    time: "03:00",
    sport: "SOCCER",
    league: "UEFA Champions League · Matchday 6",
    match: "Aston Villa FC vs Paris Saint-Germain FC",
    channel: "beIN SPORTS / AIS PLAY",
    status: "UPCOMING"
  },
  {
    date: "2026-12-09",
    time: "03:00",
    sport: "SOCCER",
    league: "UEFA Champions League · Matchday 6",
    match: "Manchester United FC vs RB Leipzig",
    channel: "beIN SPORTS / AIS PLAY",
    status: "UPCOMING"
  },
  {
    date: "2026-12-09",
    time: "08:00",
    sport: "NBA",
    league: "NBA Regular Season",
    match: "Los Angeles Lakers vs San Antonio Spurs",
    channel: "TRUE SPORTS 1 / NBA LEAGUE PASS",
    status: "UPCOMING"
  }
];