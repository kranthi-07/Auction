import express from 'express';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { IPL_PLAYERS, createRoomLots, getMinIncrement } from './src/iplPlayers.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = path.join(__dirname, 'data');
const ROOMS_FILE = path.join(DATA_DIR, 'rooms.json');
const PHOTO_CACHE_FILE = path.join(DATA_DIR, 'photo-cache.json');
const FRANCHISE_COLORS = [
  { id: 'blue', name: 'Royal Blue', hex: '#1d4ed8' },
  { id: 'gold', name: 'Amber Gold', hex: '#d97706' },
  { id: 'crimson', name: 'Crimson Red', hex: '#dc2626' },
  { id: 'emerald', name: 'Emerald Green', hex: '#059669' },
  { id: 'purple', name: 'Royal Purple', hex: '#7c3aed' },
  { id: 'orange', name: 'Sunriser Orange', hex: '#ea580c' },
  { id: 'teal', name: 'Ocean Teal', hex: '#0891b2' },
  { id: 'pink', name: 'Pink Royals', hex: '#db2777' }
];

const ANTI_SNIPE_WINDOW_MS = 60 * 1000;
const ANTI_SNIPE_EXTENSION_MS = 60 * 1000;

const app = express();
app.use(express.json({ limit: '1mb' }));
app.use(express.static(path.join(__dirname, 'public')));

const rooms = loadOrInitRooms();
const photoCache = loadPhotoCache();

function loadPhotoCache() {
  try {
    if (fs.existsSync(PHOTO_CACHE_FILE)) {
      return JSON.parse(fs.readFileSync(PHOTO_CACHE_FILE, 'utf8')) || {};
    }
  } catch {
    // ignore
  }
  return {};
}

function savePhotoCache() {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(PHOTO_CACHE_FILE, JSON.stringify(photoCache, null, 2), 'utf8');
  } catch {
    // ignore
  }
}

function formatInrLakhs(lakhs) {
  if (lakhs >= 100) return `₹${(lakhs / 100).toFixed(2)} Cr`;
  return `₹${lakhs} L`;
}

function getTeamCommittedSpend(room, teamName, bidderId, excludeLotId = null) {
  const cleanTarget = String(teamName || '').replace(/\s*\([^)]*\)$/, '').trim().toLowerCase();
  let spent = 0;
  for (const l of room.lots || []) {
    if (excludeLotId && l.id === excludeLotId) continue;
    if (l.status === 'sold' && l.soldTo) {
      const cleanSold = l.soldTo.replace(/\s*\([^)]*\)$/, '').trim().toLowerCase();
      if (cleanSold === cleanTarget) spent += Number(l.soldAmount || l.currentBid) || 0;
    } else if (l.bidCount > 0) {
      const cleanLeader = (l.highestBidderName || '').replace(/\s*\([^)]*\)$/, '').trim().toLowerCase();
      if ((bidderId && l.highestBidderId === bidderId) || (cleanTarget && cleanLeader === cleanTarget)) {
        spent += Number(l.currentBid) || 0;
      }
    }
  }
  return spent;
}

function getPurseWarning(teamLabel, remainingAfter) {
  if (remainingAfter <= 0) {
    return { level: 'exhausted', message: `🛑 Purse Exhausted: ${teamLabel} has ₹0 L remaining!` };
  }
  if (remainingAfter <= 200) {
    return { level: 'critical', message: `🚨 Critical Purse: ${teamLabel} has only ${formatInrLakhs(remainingAfter)} left!` };
  }
  if (remainingAfter <= 1000) {
    return { level: 'low', message: `⚠️ Low Purse Alert: ${teamLabel} is down to ${formatInrLakhs(remainingAfter)}.` };
  }
  return null;
}

function createMainRoom() {
  return {
    code: 'APL-MAIN',
    name: 'APL 2026 Mega Auction Hall',
    hostUsername: 'Auctioneer',
    hostTeam: 'League Official',
    purseLakhs: 10000,
    startingBidLakhs: 0,
    durationMinutes: 15,
    createdAt: Date.now(),
    participants: [],
    lots: createRoomLots(Date.now(), { durationMinutes: 15 })
  };
}

function loadOrInitRooms() {
  const map = new Map();
  try {
    if (fs.existsSync(ROOMS_FILE)) {
      const raw = JSON.parse(fs.readFileSync(ROOMS_FILE, 'utf8'));
      if (Array.isArray(raw)) {
        for (const r of raw) {
          if (r && r.code) map.set(r.code.toUpperCase(), r);
        }
      }
    }
  } catch (err) {
    console.warn('Could not load saved rooms, initializing fresh main hall:', err.message);
  }
  if (!map.has('APL-MAIN')) {
    map.set('APL-MAIN', createMainRoom());
  }
  saveRooms(map);
  return map;
}

function saveRooms(map = rooms) {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmpFile = `${ROOMS_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify([...map.values()], null, 2), 'utf8');
    fs.renameSync(tmpFile, ROOMS_FILE);
  } catch (err) {
    console.error('Failed to persist rooms:', err.message);
  }
}

let saveTimer = null;
function scheduleSaveRooms() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    saveRooms();
  }, 150);
}

// Periodic background persistence so room state is continuously saved
setInterval(() => saveRooms(), 10000);

function generateRoomCode() {
  let code = '';
  do {
    const num = Math.floor(1000 + Math.random() * 8999);
    code = `APL-${num}`;
  } while (rooms.has(code));
  return code;
}

function getNetworkUrls(port) {
  const urls = [`http://localhost:${port}`];
  const interfaces = os.networkInterfaces();
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name] || []) {
      if (iface.family === 'IPv4' && !iface.internal) {
        urls.push(`http://${iface.address}:${port}`);
      }
    }
  }
  return [...new Set(urls)];
}

const server = http.createServer(app);
server.on('connection', (socket) => socket.setNoDelay(true));
const wss = new WebSocketServer({ server, perMessageDeflate: false });

// Keep WebSocket connections alive on mobile/tablet devices
setInterval(() => {
  for (const client of wss.clients) {
    if (client.readyState === 1) client.ping();
  }
}, 15000);

function getRoomConnectionCount(roomCode) {
  let count = 0;
  for (const client of wss.clients) {
    if (client.readyState === 1 && client.roomCode === roomCode) {
      count += 1;
    }
  }
  return count;
}

function broadcastToRoom(roomCode, type, payload) {
  const message = JSON.stringify({ type, payload, serverNow: Date.now() });
  for (const client of wss.clients) {
    if (client.readyState === 1 && client.roomCode === roomCode) {
      client.send(message);
    }
  }
}

wss.on('connection', (ws, req) => {
  const url = new URL(req.url || '/', `http://localhost:${PORT}`);
  const requestedCode = (url.searchParams.get('room') || 'APL-MAIN').trim().toUpperCase();
  const room = rooms.get(requestedCode) || rooms.get('APL-MAIN');
  ws.roomCode = room.code;

  ws.send(
    JSON.stringify({
      type: 'init',
      payload: {
        room,
        activeConnections: getRoomConnectionCount(room.code),
        networkUrls: getNetworkUrls(PORT)
      },
      serverNow: Date.now()
    })
  );

  broadcastToRoom(room.code, 'presence:update', {
    activeConnections: getRoomConnectionCount(room.code)
  });

  ws.on('close', () => {
    broadcastToRoom(room.code, 'presence:update', {
      activeConnections: getRoomConnectionCount(room.code)
    });
  });
});

// 220+ IPL Players List API
app.get('/api/players', (_req, res) => {
  res.json({
    total: IPL_PLAYERS.length,
    cappedCount: IPL_PLAYERS.filter((p) => p.capped).length,
    uncappedCount: IPL_PLAYERS.filter((p) => !p.capped).length,
    players: IPL_PLAYERS
  });
});

const DIRECT_PLAYER_PHOTOS = {
  'Abhishek Sharma': 'https://www.bcci.tv/_next/image?url=%2Fapi%2Fteam-assets%3Fpathname%3Dsquad%252F65346.png%26brand%3Dbcci%26fallback%3Dfallback-player-men&w=640&q=75',
  'Ravi Bishnoi': 'https://www.bcci.tv/_next/image?url=%2Fapi%2Fteam-assets%3Fpathname%3Dsquad%252F70430.png%26brand%3Dbcci%26fallback%3Dfallback-player-men&w=640&q=75',
  'Varun Chakaravarthy': 'https://www.bcci.tv/_next/image?url=%2Fapi%2Fteam-assets%3Fpathname%3Dsquad%252F68649.png%26brand%3Dbcci%26fallback%3Dfallback-player-men&w=640&q=75',
  'Harshal Patel': 'https://www.bcci.tv/_next/image?url=%2Fapi%2Fteam-assets%3Fpathname%3Dsquad%252F16096.png%26brand%3Dbcci&w=640&q=75',
  'Shardul Thakur': 'https://www.bcci.tv/_next/image?url=%2Fapi%2Fteam-assets%3Fpathname%3Dsquad%252F65345.png%26brand%3Dbcci&w=640&q=75',
  'Mukesh Kumar': 'https://www.bcci.tv/_next/image?url=%2Fapi%2Fteam-assets%3Fpathname%3Dsquad%252F11326.png%26brand%3Dbcci&w=640&q=75',
  'Shashank Singh': 'https://www.bcci.tv/_next/image?url=%2Fapi%2Fteam-assets%3Fpathname%3Dsquad%252F63520.png%26brand%3Dbcci&w=640&q=75'
};

const inFlightPhotoLookups = new Map();
let activeWikiRequests = 0;
const wikiWaitQueue = [];

function acquireWikiSlot() {
  if (activeWikiRequests < 2) {
    activeWikiRequests += 1;
    return Promise.resolve();
  }
  return new Promise((resolve) => wikiWaitQueue.push(resolve));
}

function releaseWikiSlot() {
  activeWikiRequests = Math.max(0, activeWikiRequests - 1);
  const next = wikiWaitQueue.shift();
  if (next) {
    activeWikiRequests += 1;
    next();
  }
}

async function fetchWikiThumb(url) {
  await acquireWikiSlot();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 3500);
  try {
    const resp = await fetch(url, {
      signal: ctrl.signal,
      headers: { 'User-Agent': 'APLAuctionStudio/1.0 (local-dev)' }
    });
    if (!resp.ok) return null;
    return await resp.json();
  } finally {
    clearTimeout(timer);
    releaseWikiSlot();
  }
}

function titleMatchesPlayer(pageTitle, playerName) {
  const normPage = String(pageTitle || '').toLowerCase();
  const parts = playerName.toLowerCase().split(/\s+/).filter((p) => p.length > 1);
  if (parts.length === 0) return false;
  return parts.every((part) => normPage.includes(part));
}

async function resolvePlayerPhotoUrl(player, num) {
  const key = player.title.replace(/\([^)]*\)/g, '').replace(/"[^"]*"/g, '').replace(/\s+/g, ' ').trim();
  if (DIRECT_PLAYER_PHOTOS[key]) {
    return DIRECT_PLAYER_PHOTOS[key];
  }
  if (photoCache[key] && photoCache[key] !== 'fallback') {
    return photoCache[key];
  }
  if (inFlightPhotoLookups.has(key)) {
    return inFlightPhotoLookups.get(key);
  }

  const promise = (async () => {
    try {
      // 1. Direct Wikipedia summary lookup
      const directUrl = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(key.replace(/ /g, '_'))}`;
      const direct = await fetchWikiThumb(directUrl);
      const isDisambig = direct?.type === 'disambiguation';
      if (!isDisambig && (direct?.thumbnail?.source || direct?.originalimage?.source)) {
        const thumb = direct.thumbnail?.source || direct.originalimage?.source;
        photoCache[key] = thumb;
        savePhotoCache();
        return thumb;
      }

      // 2. Wikipedia search for "<Name> cricketer" — strictly verify title matches player name
      const searchUrl = `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(key + ' cricketer')}&gsrlimit=3&prop=pageimages&pithumbsize=400&format=json`;
      const searchData = await fetchWikiThumb(searchUrl);
      const pages = Object.values(searchData?.query?.pages || {}).sort((a, b) => (a.index || 99) - (b.index || 99));
      for (const page of pages) {
        if (page?.thumbnail?.source && titleMatchesPlayer(page.title, key)) {
          photoCache[key] = page.thumbnail.source;
          savePhotoCache();
          return page.thumbnail.source;
        }
      }
    } catch {
      // fall through to cricketer image thumbnail
    }

    // 3. Reliable 400x400 cricketer portrait thumbnail (or local SVG avatar if offline)
    const bingThumb = `https://tse1.mm.bing.net/th?q=${encodeURIComponent(key + ' IPL cricketer')}&w=400&h=400&c=7&rs=1&p=0`;
    try {
      const probeCtrl = new AbortController();
      const probeTimer = setTimeout(() => probeCtrl.abort(), 1200);
      const probe = await fetch(bingThumb, { method: 'HEAD', signal: probeCtrl.signal });
      clearTimeout(probeTimer);
      if (probe.ok) {
        photoCache[key] = bingThumb;
        savePhotoCache();
        return bingThumb;
      }
    } catch {
      // offline — return local SVG avatar
    }
    return `/api/avatar/${num}.svg`;
  })();

  inFlightPhotoLookups.set(key, promise);
  try {
    return await promise;
  } finally {
    inFlightPhotoLookups.delete(key);
  }
}

// Real player photo resolver (Wikipedia/Wikimedia Commons with cached fallback to SVG portrait)
app.get('/api/player-photo/:num', async (req, res) => {
  const num = Math.max(1, Number(req.params.num) || 1);
  const player = IPL_PLAYERS[(num - 1) % IPL_PLAYERS.length];
  const target = await resolvePlayerPhotoUrl(player, num);
  return res.redirect(302, target);
});

// Unique broadcast-style SVG portrait for every player
app.get('/api/avatar/:num.svg', (req, res) => {
  const idx = Math.max(0, (Number(req.params.num) || 1) - 1);
  const player = IPL_PLAYERS[idx % IPL_PLAYERS.length];
  const initials = player.title
    .replaceAll('"', '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('');

  const countryColors = {
    India: ['#1d4ed8', '#0f172a', '#f59e0b'],
    Australia: ['#ca8a04', '#14532d', '#fde047'],
    England: ['#1e3a8a', '#991b1b', '#f8fafc'],
    'South Africa': ['#15803d', '#064e3b', '#facc15'],
    'New Zealand': ['#18181b', '#09090b', '#e4e4e7'],
    'West Indies': ['#7f1d1d', '#450a0a', '#fbbf24'],
    Afghanistan: ['#1e40af', '#7f1d1d', '#93c5fd'],
    'Sri Lanka': ['#1e3a8a', '#0f172a', '#eab308'],
    Bangladesh: ['#166534', '#7f1d1d', '#fca5a5'],
    Pakistan: ['#14532d', '#052e16', '#86efac'],
    Zimbabwe: ['#b91c1c', '#18181b', '#fde047']
  };
  const [c1, c2, accent] = countryColors[player.country] || ['#1e293b', '#0f172a', '#eab308'];
  const roleIcon =
    player.category === 'Fast Bowlers' ? '⚡' :
    player.category === 'Spinners' ? '🌀' :
    player.category === 'Wicketkeepers' ? '🧤' :
    player.category === 'All-Rounders' ? '⭐' : '🏏';

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300" role="img" aria-label="${player.title}">
    <defs>
      <radialGradient id="g" cx="50%" cy="28%" r="75%">
        <stop offset="0%" stop-color="${c1}"/>
        <stop offset="100%" stop-color="${c2}"/>
      </radialGradient>
    </defs>
    <rect width="400" height="300" fill="url(#g)"/>
    <circle cx="200" cy="40" r="140" fill="${accent}" opacity="0.08"/>
    <text x="24" y="42" font-family="system-ui, sans-serif" font-size="16" font-weight="800" fill="${accent}" opacity="0.9">#${player.lotNumber}</text>
    <text x="376" y="42" text-anchor="end" font-family="system-ui, sans-serif" font-size="18">${roleIcon}</text>
    <!-- Head & Shoulders Silhouette -->
    <circle cx="200" cy="112" r="46" fill="#0f172a" stroke="${accent}" stroke-width="3"/>
    <path d="M108 275 C115 202, 152 174, 200 174 C248 174, 285 202, 292 275 Z" fill="#0f172a" stroke="${accent}" stroke-width="3"/>
    <path d="M168 178 L200 212 L232 178" fill="none" stroke="${accent}" stroke-width="4"/>
    <text x="200" y="124" text-anchor="middle" font-family="system-ui, sans-serif" font-size="32" font-weight="800" fill="#f8fafc">${initials}</text>
    <rect x="115" y="254" width="170" height="28" rx="14" fill="${c2}" stroke="${accent}" stroke-width="1.5"/>
    <text x="200" y="273" text-anchor="middle" font-family="system-ui, sans-serif" font-size="12" font-weight="700" letter-spacing="1" fill="#f8fafc">${player.country.toUpperCase()} • ${player.cappedLabel.toUpperCase()}</text>
  </svg>`;

  res.setHeader('Content-Type', 'image/svg+xml');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.send(svg);
});

// Create a new Auction Room (Start Auction / Start Your Own Auction)
app.post('/api/rooms', (req, res) => {
  const roomName = String(req.body?.roomName || 'IPL Franchise Auction Room').trim().slice(0, 80);
  const hostUsername = String(req.body?.username || 'Host').trim().slice(0, 40);
  const hostTeam = String(req.body?.teamName || 'Mumbai Titans').trim().slice(0, 50);
  const participantId = String(req.body?.participantId || `host-${Date.now().toString(36)}`).trim();
  const purseLakhs = Math.min(Math.max(Number(req.body?.purseLakhs) || 10000, 1000), 50000);
  const startingBidLakhs = Number(req.body?.startingBidLakhs) || 0;
  const durationMinutes = Math.min(Math.max(Number(req.body?.durationMinutes) || 5, 1), 180);

  const code = generateRoomCode();
  const now = Date.now();
  const newRoom = {
    code,
    name: roomName,
    hostUsername,
    hostTeam,
    purseLakhs,
    startingBidLakhs,
    durationMinutes,
    featuredLotId: null,
    createdAt: now,
    participants: [
      {
        id: participantId,
        username: hostUsername,
        teamName: hostTeam,
        role: 'Host',
        joinedAt: now
      }
    ],
    lots: createRoomLots(now, { startingBidLakhs, durationMinutes })
  };

  rooms.set(code, newRoom);
  saveRooms();

  return res.status(201).json({
    room: newRoom,
    networkUrls: getNetworkUrls(PORT),
    serverNow: now
  });
});

// Get room state + available team colors
app.get('/api/rooms/:code', (req, res) => {
  const code = String(req.params.code || '').trim().toUpperCase();
  const room = rooms.get(code);
  if (!room) {
    return res.status(404).json({ error: `Auction room "${code}" was not found. Check the code and try again.` });
  }
  const takenColors = new Set(
    (room.participants || []).map((p) => p.teamColor).filter(Boolean)
  );
  const availableColors = FRANCHISE_COLORS.filter((c) => !takenColors.has(c.hex));
  return res.json({
    room,
    availableColors,
    activeConnections: getRoomConnectionCount(code),
    networkUrls: getNetworkUrls(PORT),
    serverNow: Date.now()
  });
});

// Join an existing room with Code, Team Name, Username, and unique Team Color
app.post('/api/rooms/:code/join', (req, res) => {
  const code = String(req.params.code || '').trim().toUpperCase();
  const room = rooms.get(code);
  if (!room) {
    return res.status(404).json({ error: `No auction room found with code "${code}".` });
  }

  const username = String(req.body?.username || '').trim().slice(0, 40);
  const teamName = String(req.body?.teamName || '').trim().slice(0, 50);
  const participantId = String(req.body?.participantId || `user-${Date.now().toString(36)}`).trim();
  const requestedColor = String(req.body?.teamColor || '').trim();

  if (!username || !teamName) {
    return res.status(400).json({ error: 'Both Team Name and Username are required to join.' });
  }

  const takenByOthers = new Set(
    room.participants
      .filter((p) => p.id !== participantId && p.teamColor)
      .map((p) => p.teamColor)
  );

  let teamColor = requestedColor;
  if (!teamColor || takenByOthers.has(teamColor)) {
    const firstFree = FRANCHISE_COLORS.find((c) => !takenByOthers.has(c.hex));
    if (requestedColor && takenByOthers.has(requestedColor)) {
      return res.status(409).json({ error: 'That team color was just chosen by another team. Please pick another color.' });
    }
    teamColor = firstFree ? firstFree.hex : '#1d4ed8';
  }

  const existing = room.participants.find(
    (p) => p.teamName && p.teamName.toLowerCase() === teamName.toLowerCase()
  );
  if (existing) {
    existing.id = participantId;
    existing.username = username;
    existing.teamName = teamName;
    existing.teamColor = teamColor;
  } else {
    room.participants.push({
      id: participantId,
      username,
      teamName,
      teamColor,
      role: 'Franchise',
      joinedAt: Date.now()
    });
  }

  saveRooms();
  broadcastToRoom(code, 'room:participants', { participants: room.participants });

  return res.json({ room, teamColor, serverNow: Date.now() });
});

// Place bid inside a room
app.post('/api/rooms/:code/bid', (req, res) => {
  const code = String(req.params.code || '').trim().toUpperCase();
  const room = rooms.get(code);
  if (!room) {
    return res.status(404).json({ error: 'Auction room not found.' });
  }

  const { lotId } = req.body || {};
  const amount = Number(req.body?.amount);
  const bidderId = String(req.body?.bidderId || '').trim();
  const bidderName = String(req.body?.bidderName || '').trim().slice(0, 60);
  const participant = room.participants.find((p) => p.id === bidderId);
  const teamColor = String(req.body?.teamColor || participant?.teamColor || '#1d4ed8').trim();

  if (!bidderId || !bidderName) {
    return res.status(400).json({ error: 'Team Name & Username are required before bidding.' });
  }
  if (!Number.isFinite(amount) || amount <= 0) {
    return res.status(400).json({ error: 'Enter a valid bid amount in ₹ Lakhs.' });
  }

  const lot = room.lots.find((item) => item.id === lotId);
  if (!lot) {
    return res.status(404).json({ error: 'Player lot not found in this room.' });
  }

  const now = Date.now();
  if (lot.status === 'sold') {
    return res.status(409).json({ error: 'This player has already been sold.' });
  }

  const minRequired = lot.bidCount === 0
    ? lot.startingBid
    : lot.currentBid + getMinIncrement(lot.currentBid);

  if (amount < minRequired) {
    return res.status(400).json({
      error: `Bid must be at least ${formatInrLakhs(minRequired)}.`,
      minRequired
    });
  }

  if (lot.highestBidderId === bidderId) {
    return res.status(409).json({ error: 'Your team already holds the highest bid.' });
  }

  const purseCap = room.purseLakhs || 10000;
  if (amount > purseCap) {
    return res.status(400).json({
      error: `Purse Cap Reached: Maximum bid cannot exceed ${formatInrLakhs(purseCap)}.`,
      purseReason: 'cap-exceeded'
    });
  }

  const committed = getTeamCommittedSpend(room, bidderName, bidderId, lot.id);
  const remainingPurse = Math.max(0, purseCap - committed);
  if (amount > remainingPurse) {
    return res.status(400).json({
      error: `Insufficient Purse: ${bidderName.replace(/\s*\([^)]*\)$/, '')} only has ${formatInrLakhs(remainingPurse)} remaining.`,
      purseReason: 'insufficient-purse',
      remainingPurse
    });
  }

  const previousHighestBidderId = lot.highestBidderId;

  const bidRecord = {
    id: `b-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    amount,
    bidderId,
    bidderName,
    teamColor,
    timestamp: now
  };

  lot.currentBid = amount;
  lot.bidCount += 1;
  lot.highestBidderId = bidderId;
  lot.highestBidderName = bidderName;
  lot.highestBidderColor = teamColor;
  lot.reserveMet = lot.reservePrice ? amount >= lot.reservePrice : true;
  lot.bids.unshift(bidRecord);
  lot.bids = lot.bids.slice(0, 50);

  const remainingAfter = Math.max(0, purseCap - (committed + amount));
  const cleanTeam = bidderName.replace(/\s*\([^)]*\)$/, '');
  const purseWarning = getPurseWarning(cleanTeam, remainingAfter);

  // Broadcast immediately (0ms) before async disk persistence
  broadcastToRoom(code, 'lot:updated', {
    lot,
    latestBid: bidRecord,
    previousHighestBidderId,
    purseWarning,
    extended: false
  });
  scheduleSaveRooms();

  return res.status(201).json({ lot, purseWarning, extended: false, serverNow: now });
});

// Nominate / add a player to a room
app.post('/api/rooms/:code/lots', (req, res) => {
  const code = String(req.params.code || '').trim().toUpperCase();
  const room = rooms.get(code);
  if (!room) {
    return res.status(404).json({ error: 'Auction room not found.' });
  }

  const title = String(req.body?.title || '').trim().slice(0, 120);
  const country = String(req.body?.country || 'India').trim().slice(0, 40);
  const category = String(req.body?.category || 'Batsmen').trim().slice(0, 40);
  const stats = String(req.body?.stats || 'IPL Auction Pool').trim().slice(0, 160);
  const capped = req.body?.capped !== false;
  const startingBid = Number(req.body?.startingBid);
  const durationMinutes = Math.min(Math.max(Number(req.body?.durationMinutes) || 15, 2), 180);

  if (!title || !Number.isFinite(startingBid) || startingBid < 20) {
    return res.status(400).json({ error: 'Player name and a base price of at least ₹20 Lakhs are required.' });
  }

  const roleImages = {
    Marquee: '/assets/player-batter.svg',
    Batsmen: '/assets/player-batter.svg',
    'Fast Bowlers': '/assets/player-pacer.svg',
    Spinners: '/assets/player-spinner.svg',
    'All-Rounders': '/assets/player-allrounder.svg',
    Wicketkeepers: '/assets/player-keeper.svg'
  };

  const now = Date.now();
  const nextNum = String(room.lots.length + 1).padStart(3, '0');
  const newLot = {
    id: `lot-custom-${now.toString(36)}`,
    lotNumber: nextNum,
    title,
    subtitle: `${country} • ${capped ? 'Capped' : 'Uncapped'} • ${category}`,
    category,
    country,
    capped,
    cappedLabel: capped ? 'Capped' : 'Uncapped',
    stats,
    estimateLow: Math.round(startingBid * 2),
    estimateHigh: Math.round(startingBid * 4),
    startingBid,
    reservePrice: startingBid,
    currentBid: startingBid,
    bidCount: 0,
    highestBidderId: null,
    highestBidderName: 'Awaiting Paddle',
    reserveMet: true,
    endsAt: now + durationMinutes * 60 * 1000,
    extendedCount: 0,
    condition: `${capped ? 'Capped' : 'Uncapped'} Player • Nominated to Room ${code}`,
    provenance: `Live Nomination • Room ${code}`,
    image: `https://tse1.mm.bing.net/th?q=${encodeURIComponent(title + ' IPL cricketer')}&w=400&h=400&c=7&rs=1&p=0`,
    bids: []
  };

  room.lots.unshift(newLot);
  if (req.body?.putOnStage) {
    room.featuredLotId = newLot.id;
  }
  saveRooms();

  broadcastToRoom(code, 'lot:created', { lot: newLot });
  if (req.body?.putOnStage) {
    broadcastToRoom(code, 'stage:update', { featuredLotId: newLot.id, lot: newLot });
  }
  return res.status(201).json({ lot: newLot, serverNow: now });
});

app.post('/api/rooms/:code/stage', (req, res) => {
  const code = String(req.params.code || '').trim().toUpperCase();
  const room = rooms.get(code);
  if (!room) {
    return res.status(404).json({ error: 'Auction room not found.' });
  }

  const joinedTeams = (room.participants || []).filter((p) => p.teamName && p.teamName !== 'Auctioneer');
  if (!req.body?.force && joinedTeams.length < 2) {
    return res.status(400).json({
      error: `At least 2 teams must join before adding a player to the stage (${joinedTeams.length}/2 joined).`
    });
  }

  let lotId = String(req.body?.lotId || '').trim();
  if (req.body?.random) {
    const now = Date.now();
    const candidates = room.lots.filter(
      (l) => l.status !== 'sold' && l.endsAt > now && l.id !== room.featuredLotId
    );
    const pool = candidates.length > 0 ? candidates : room.lots.filter((l) => l.status !== 'sold');
    if (pool.length > 0) {
      lotId = pool[Math.floor(Math.random() * pool.length)].id;
    }
  }

  const lot = room.lots.find((l) => l.id === lotId);
  if (!lot) {
    return res.status(404).json({ error: 'Player not found in room.' });
  }
  room.featuredLotId = lotId;
  broadcastToRoom(code, 'stage:update', { featuredLotId: lotId, lot });
  scheduleSaveRooms();
  return res.json({ featuredLotId: lotId, lot });
});

// Auctioneer Undo: reverts a sale or pops the last bid on a player
app.post('/api/rooms/:code/undo', (req, res) => {
  const code = String(req.params.code || '').trim().toUpperCase();
  const room = rooms.get(code);
  if (!room) {
    return res.status(404).json({ error: 'Auction room not found.' });
  }

  const lotId = String(req.body?.lotId || room.featuredLotId || '').trim();
  const lot = room.lots.find((l) => l.id === lotId);
  if (!lot) {
    return res.status(404).json({ error: 'Player not found.' });
  }

  if (lot.status === 'sold') {
    lot.status = 'live';
    delete lot.soldTo;
    delete lot.soldAmount;
    delete lot.soldColor;
    const topBid = lot.bids?.[0];
    if (topBid) {
      lot.currentBid = topBid.amount;
      lot.highestBidderId = topBid.bidderId;
      lot.highestBidderName = topBid.bidderName;
      lot.highestBidderColor = topBid.teamColor || null;
    } else {
      lot.currentBid = lot.startingBid;
      lot.highestBidderId = null;
      lot.highestBidderName = 'Awaiting Paddle';
      lot.highestBidderColor = null;
    }
    room.featuredLotId = lot.id;
    saveRooms();
    broadcastToRoom(code, 'lot:undone', { lot, featuredLotId: lot.id, action: 'sale-reverted' });
    return res.json({ lot, action: 'sale-reverted' });
  }

  if (!lot.bids || lot.bids.length === 0) {
    return res.status(400).json({ error: 'Nothing to undo for this player.' });
  }

  lot.bids.shift();
  lot.bidCount = lot.bids.length;
  const prevBid = lot.bids[0];
  if (prevBid) {
    lot.currentBid = prevBid.amount;
    lot.highestBidderId = prevBid.bidderId;
    lot.highestBidderName = prevBid.bidderName;
    lot.highestBidderColor = prevBid.teamColor || null;
  } else {
    lot.currentBid = lot.startingBid;
    lot.highestBidderId = null;
    lot.highestBidderName = 'Awaiting Paddle';
    lot.highestBidderColor = null;
  }

  saveRooms();
  broadcastToRoom(code, 'lot:undone', { lot, featuredLotId: room.featuredLotId, action: 'bid-reverted' });
  return res.json({ lot, action: 'bid-reverted' });
});

// Auctioneer assigns/sells a player to a specific team
app.post('/api/rooms/:code/assign', (req, res) => {
  const code = String(req.params.code || '').trim().toUpperCase();
  const room = rooms.get(code);
  if (!room) {
    return res.status(404).json({ error: 'Auction room not found.' });
  }

  const lotId = String(req.body?.lotId || '').trim();
  const teamName = String(req.body?.teamName || '').trim().slice(0, 50);
  const amount = Number(req.body?.amount);

  const lot = room.lots.find((l) => l.id === lotId);
  if (!lot) {
    return res.status(404).json({ error: 'Player not found.' });
  }
  if (!teamName) {
    return res.status(400).json({ error: 'Please select a team to assign this player.' });
  }

  const finalAmount = Number.isFinite(amount) && amount >= lot.startingBid ? amount : lot.currentBid;
  const purseCap = room.purseLakhs || 10000;
  const committed = getTeamCommittedSpend(room, teamName, null, lot.id);
  const remainingPurse = Math.max(0, purseCap - committed);

  if (finalAmount > purseCap) {
    return res.status(400).json({ error: `Cannot assign: Amount exceeds room purse cap (${formatInrLakhs(purseCap)}).` });
  }
  if (finalAmount > remainingPurse) {
    return res.status(400).json({ error: `Insufficient Purse: ${teamName} only has ${formatInrLakhs(remainingPurse)} left.` });
  }

  const now = Date.now();

  const participant = room.participants.find((p) => p.teamName === teamName);
  const soldColor = participant?.teamColor || lot.highestBidderColor || '#059669';

  lot.status = 'sold';
  lot.soldTo = teamName;
  lot.soldAmount = finalAmount;
  lot.soldColor = soldColor;
  lot.currentBid = finalAmount;
  lot.highestBidderName = teamName;
  lot.highestBidderColor = soldColor;
  lot.endsAt = now;

  // Ensure team is registered in participants if not already
  if (!room.participants.some((p) => p.teamName === teamName)) {
    room.participants.push({
      id: `team-${Date.now().toString(36)}`,
      username: 'Manager',
      teamName,
      role: 'Franchise',
      joinedAt: now
    });
  }

  // Advance featuredLotId to next active unsold player automatically
  const nextUnsold = room.lots.find((l) => l.status !== 'sold' && l.id !== lot.id);
  if (room.featuredLotId === lot.id && nextUnsold) {
    room.featuredLotId = nextUnsold.id;
  }

  const purseWarning = getPurseWarning(teamName, Math.max(0, purseCap - (committed + finalAmount)));
  broadcastToRoom(code, 'lot:sold', {
    lot,
    featuredLotId: room.featuredLotId,
    participants: room.participants,
    purseWarning
  });
  scheduleSaveRooms();

  return res.json({ lot, featuredLotId: room.featuredLotId, participants: room.participants, purseWarning });
});

app.post('/api/rooms/:code/reset', (req, res) => {
  const code = String(req.params.code || '').trim().toUpperCase();
  const room = rooms.get(code);
  if (!room) {
    return res.status(404).json({ error: 'Auction room not found.' });
  }
  room.lots = createRoomLots(Date.now(), {
    startingBidLakhs: room.startingBidLakhs,
    durationMinutes: room.durationMinutes
  });
  saveRooms();
  broadcastToRoom(code, 'lots:reset', { lots: room.lots });
  return res.json({ room, serverNow: Date.now() });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log('\nAPL 2026 — Live Multi-Room Cricket Player Auction Server');
  for (const url of getNetworkUrls(PORT)) {
    console.log(`  • ${url}`);
  }
  console.log('');
});
