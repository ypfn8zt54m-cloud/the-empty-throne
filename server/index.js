// Runs the game on this computer. The big screen opens /, phones open /play.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { lanAddress } from './lan.js';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import QRCode from 'qrcode';
import { createGame, act, advanceTo, COLORS } from '../engine/game.js';
import { nextDueAt } from '../engine/time.js';
import { settleVillages } from '../engine/raid.js';
import { SEASON_MINUTES } from '../content/rules.js';
import { drawLand, landHash, restoreLand } from './land.js';
import { publicView, privateView } from '../engine/view.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SAVES = process.env.SAVES || path.join(ROOT, 'saves');
fs.mkdirSync(SAVES, { recursive: true });
const PORT = Number(process.env.PORT) || 4600;

// ------------------------------------------------------------ files
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.json': 'application/json' };
// Only these folders are reachable. Saves hold everyone's secrets and are never served.
const MOUNTS = [
  ['/shared/', path.join(ROOT, 'shared')],
  ['/content/', path.join(ROOT, 'content')],
  ['/three/', path.join(ROOT, 'node_modules/three')],
  ['/fonts/', path.join(ROOT, 'node_modules/@fontsource')],
  ['/', path.join(ROOT, 'public')],
];
const server = http.createServer((req, res) => {
  let url;
  try { url = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400).end(); return; }
  if (url === '/health') {
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end('The Empty Throne is reachable. Open /play to join.');
    return;
  }
  // Only the current public geography is served. The save directory stays private.
  if (url === '/land.json') {
    const requested = new URL(req.url, 'http://x').searchParams.get('generation');
    if (!room.land || (requested && requested !== generation)) { res.writeHead(404).end('Not found'); return; }
    res.writeHead(200, { 'Content-Type': TYPES['.json'], 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    res.end(room.land.text);
    return;
  }
  if (url === '/play' || url === '/play/') console.log('Player page requested.');
  if (url === '/') url = '/table/index.html';
  if (url === '/play' || url === '/play/') url = '/phone/index.html';
  const [prefix, dir] = MOUNTS.find(([p]) => url.startsWith(p));
  const file = path.join(dir, url.slice(prefix.length));
  if (!file.startsWith(dir + path.sep) || !TYPES[path.extname(file)]) { res.writeHead(404).end('Not found'); return; }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404).end('Not found'); return; }
    const lib = prefix === '/three/' || prefix === '/fonts/';
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)], 'Cache-Control': lib ? 'max-age=604800' : 'no-cache', 'X-Content-Type-Options': 'nosniff' }).end(data);
  });
});

// ------------------------------------------------------------ room
let room = freshRoom(), drawing = false;
function freshRoom() { return { id: null, state: null, seats: [], land: null }; }
function settled() { if (drawing) throw new Error('The map is being prepared. Please wait.'); }
const landFile = (id) => path.join(SAVES, id + '.land.json');
// Save format is separate from the engine's real-time rules version.
const FORMAT = 3;
function supported(s, id) {
  return s?.format === FORMAT && s.id === id && s.state?.v === 2 && Number.isInteger(s.state.landSeed)
    && s.state.n >= 2 && s.state.n <= 5 && Array.isArray(s.seats) && s.seats.length === s.state.n
    && Array.isArray(s.state.players) && s.state.players.length === s.state.n
    && Array.isArray(s.state.provinces) && Array.isArray(s.state.commands)
    && /^[a-f0-9]{64}$/.test(s.landHash);
}
// seat: { token, name, house, color, emblem, bot, open }

const sockets = new Set();
const isLocal = (req) => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress);

const joinUrl = () => `http://${lanAddress()}:${PORT}/play`;

function listSaves() {
  return fs.readdirSync(SAVES).filter((f) => /^[a-z0-9-]+\.json$/.test(f)).map((f) => {
    try {
      const s = JSON.parse(fs.readFileSync(path.join(SAVES, f), 'utf8'));
      if (!supported(s, f.slice(0, -5))) return null;
      return { id: s.id, savedAt: s.savedAt, year: s.state.year, season: s.state.season, over: s.state.winner != null, houses: s.seats.map((x) => x.house) };
    } catch { return null; }
  }).filter(Boolean).sort((a, b) => b.savedAt - a.savedAt).slice(0, 12);
}
// OneDrive and backup tools can briefly lock the destination on Windows.
let retrySave, saveFailed = false;
function writeAtomic(file, text) {
  fs.writeFileSync(file + '.tmp', text);
  fs.renameSync(file + '.tmp', file);
}
function save() {
  clearTimeout(retrySave);
  if (!room.state) return true;
  const file = path.join(SAVES, room.id + '.json');
  const previous = saveFailed;
  try {
    // Publish the immutable map first. A failed write retries through the same
    // warning and leave guard as a failed state checkpoint.
    if (!room.land.stored) {
      writeAtomic(landFile(room.id), room.land.text);
      room.land.stored = true;
    }
    writeAtomic(file, JSON.stringify({ format: FORMAT, id: room.id, savedAt: Date.now(),
      landHash: room.land.hash, seats: room.seats, state: room.state }));
    saveFailed = false;
  } catch (err) {
    if (!saveFailed) console.error('Autosave unavailable, retrying:', err.code ?? err.name);
    saveFailed = true;
    retrySave = setTimeout(save, 2000);
  }
  if (previous !== saveFailed) broadcast();
  return !saveFailed;
}

function saveBeforeLeaving() {
  if (!save()) throw new Error('Save failed. Keep this game open while the server retries.');
}

const send = (ws, msg) => { if (ws.readyState === 1) ws.send(JSON.stringify(msg)); };
// Keep attendance through a page reload. Only a valid token restores seat access.
const refreshing = new Map();
function clearRefresh(i) {
  clearTimeout(refreshing.get(i));
  refreshing.delete(i);
}
function phoneReturned(i) {
  clearRefresh(i);
  if (room.state?.pauseReason === 'All players away') HOST.resume();
}
function disconnected(ws) {
  tick();
  sockets.delete(ws);
  const i = ws.seat;
  if (i != null && room.state && ![...sockets].some(w => w.seat === i)) {
    clearRefresh(i);
    const campaign = room;
    refreshing.set(i, setTimeout(() => {
      refreshing.delete(i);
      if (campaign !== room) return;
      tick();
      if (!attended() && !refreshing.size) pause('All players away');
      broadcast();
    }, 5000));
  }
  broadcast();
}
const seatInfo = () => room.seats.map((s, i) => ({ i, name: s.name, house: s.house, color: s.color, emblem: s.emblem, bot: s.bot, open: !!s.open, online: s.bot || refreshing.has(i) || [...sockets].some((w) => w.seat === i) }));

let generation = crypto.randomUUID();
let wake, lastTick = 0, lastWall = 0, checkpoint = 0;
const monotonic = () => Math.floor(performance.now());
const running = () => room.state?.phase === 'live' && !room.state.paused;
const attended = () => [...sockets].some(w => w.seat != null && !room.seats[w.seat]?.bot);

function nextWake(S) {
  let next = nextDueAt(S);
  for (const p of S.players) {
    if (p.decreeAt > S.now) next = Math.min(next, p.decreeAt);
    if (p.wordAt > S.now) next = Math.min(next, p.wordAt);
  }
  return next;
}

function schedule() {
  clearTimeout(wake);
  if (!running()) return;
  const delay = Math.min(5000, nextWake(room.state) - room.state.now);
  wake = setTimeout(tick, Math.max(1, lastTick + delay - monotonic()));
}

function resetClock() {
  lastTick = checkpoint = monotonic();
  lastWall = Date.now();
  schedule();
}

function pause(reason) {
  if (!running()) return;
  room.state.paused = true;
  room.state.pauseReason = reason;
  clearTimeout(wake);
  save();
}

function tick() {
  if (!running()) return;
  const now = monotonic(), wall = Date.now();
  if (now - lastTick > 15000 || wall - lastWall > 15000) {
    pause('Computer was asleep');
    broadcast();
    return;
  }
  const elapsed = now - lastTick;
  lastTick = now;
  lastWall = wall;
  const target = room.state.now + elapsed;
  const wakeDue = nextWake(room.state) <= target;
  // Keep a checkpoint only when resolving events. A failed deadline must not
  // kill the listener or repeatedly schedule itself at zero delay.
  const checkpointState = nextDueAt(room.state) <= target ? structuredClone(room.state) : null;
  let changed;
  try {
    changed = advanceTo(room.state, target);
  } catch (error) {
    if (checkpointState) room.state = checkpointState;
    console.error('Simulation paused at game time', room.state.now, error.stack);
    pause('Simulation error. Check the server window');
    broadcast();
    return;
  }
  if (changed || now - checkpoint >= 5000) save();
  if (changed || wakeDue) broadcast();
  if (now - checkpoint >= 5000) {
    checkpoint = now;
    for (const ws of sockets) send(ws, { t: 'clock', generation, now: room.state.now });
  }
  schedule();
}

function push(ws, forceUpdate = false) {
  const base = { t: 'state', generation, drawing, seats: seatInfo(), started: !!room.state, pub: room.state && publicView(room.state) };
  const msg = ws.role === 'table'
    ? { ...base, saves: room.state ? undefined : listSaves(), host: ws.local, saveFailed }
    : { ...base, seat: ws.seat ?? null, me: room.state && ws.seat != null ? privateView(room.state, ws.seat) : null };
  // Suppress unchanged projections, including when another house acts in secret.
  const key = JSON.stringify(msg, (k, v) => k === 'now' ? undefined : v);
  if (forceUpdate || ws.last !== key) send(ws, msg);
  ws.last = key;
}
const broadcast = () => { for (const w of sockets) push(w); };

const clean = (s, max) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, max);

const HANDLERS = {
  ping(ws) { send(ws, { t: 'pong' }); },
  sync(ws) { push(ws, true); },
  async hello(ws, m) {
    ws.last = null;
    if (m.role === 'table') {
      ws.role = 'table';
      const url = joinUrl();
      send(ws, { t: 'join', url, qr: await QRCode.toString(url, { type: 'svg', margin: 0, color: { dark: '#2a1a0e', light: '#0000' } }) });
    } else {
      ws.role = 'phone';
      console.log('Player connection established.');
      const i = typeof m.token === 'string' ? room.seats.findIndex((s) => s.token === m.token) : -1;
      if (i >= 0) { ws.seat = i; phoneReturned(i); }
    }
    broadcast();
  },
  // Phone picks a name and house, or takes a seat the host has opened.
  join(ws, m) {
    settled();
    if (ws.seat != null) throw new Error('You already have a seat.');
    const token = crypto.randomUUID();
    if (room.state) {
      const s = room.seats[m.seat];
      if (!Number.isInteger(m.seat) || !s?.open) throw new Error('Ask the host to open that seat first.');
      s.token = token; s.open = false; ws.seat = m.seat;
      phoneReturned(ws.seat);
      send(ws, { t: 'token', token });
      save(); broadcast();
      return;
    }
    if (room.seats.length >= 5) throw new Error('The table is full.');
    const house = clean(m.house, 16), name = clean(m.name, 16);
    if (!house || !name) throw new Error('Enter your name and your house.');
    if (room.seats.some((s) => s.house.toLowerCase() === house.toLowerCase())) throw new Error('That house is taken.');
    const color = COLORS.includes(m.color) && !room.seats.some((s) => s.color === m.color) ? m.color : COLORS.find((c) => !room.seats.some((s) => s.color === c));
    const emblem = Number.isInteger(m.emblem) && m.emblem >= 0 && m.emblem < 10 ? m.emblem : 0;
    room.seats.push({ token, name, house, color, emblem, bot: false });
    ws.seat = room.seats.length - 1;
    send(ws, { t: 'token', token });
    broadcast();
  },
  leave(ws) {
    settled();
    if (room.state || ws.seat == null) return;
    const gone = ws.seat;
    room.seats.splice(gone, 1);
    for (const w of sockets) if (w.seat === gone) w.seat = null; else if (w.seat > gone) w.seat--;
    broadcast();
  },
  act(ws, m) {
    if (!room.state || ws.seat == null) throw new Error('You are not at the table.');
    if (m.generation !== generation) throw new Error('Game changed. Refresh your phone.');
    if (typeof m.client !== 'string' || m.client.length > 64 || !Number.isSafeInteger(m.n) || m.n < 1) throw new Error('Refresh your phone.');
    const S = room.state, pid = ws.seat;
    const id = pid + '/' + m.client + '/' + m.n;
    if (room.seen.has(id)) return send(ws, { t: 'ok', n: m.n });
    const now = monotonic();
    if (!ws.window || now - ws.window >= 1000) { ws.window = now; ws.count = 0; }
    if (++ws.count > 16) throw new Error('Too many orders at once.');
    act(S, pid, m.a);
    room.seen.add(id);
    if (S.v === 2) S.commands.push({ id, seq: S.commands.length + 1, at: S.now, pid, a: m.a });
    save();
    send(ws, { t: 'ok', n: m.n });
    broadcast();
    schedule();
  },
  async host(ws, m) {
    if (ws.role !== 'table' || !ws.local) throw new Error('Only the main computer can do that.');
    const f = Object.hasOwn(HOST, m.what) ? HOST[m.what] : null;
    if (!f) throw new Error('Unknown command.');
    if ((room.state || m.generation != null) && m.generation !== generation) throw new Error('This game has changed.');
    settled();
    const preparing = m.what === 'start' || m.what === 'load';
    if (preparing) { drawing = true; broadcast(); }
    try { await f(m); }
    finally {
      if (preparing) drawing = false;
      broadcast();
    }
  },
};

const BOTS = [['Aldous', 'Morrow'], ['Ysolde', 'Vantry'], ['Radulf', 'Kerrane'], ['Sabine', 'Oxmoor'], ['Emeric', 'Dunleigh']];
const HOST = {
  addBot() {
    if (room.state || room.seats.length >= 5) throw new Error('The table is full.');
    const [name, house] = BOTS.find(([, h]) => !room.seats.some((s) => s.house === h));
    const color = COLORS.find((c) => !room.seats.some((s) => s.color === c));
    const free = [...Array(10).keys()].filter((e) => !room.seats.some((s) => s.emblem === e));
    room.seats.push({ token: null, name, house, color, emblem: free[Math.floor(Math.random() * free.length)], bot: true });
  },
  removeSeat({ seat }) {
    if (room.state || !room.seats[seat]) return;
    room.seats.splice(seat, 1);
    for (const w of sockets) if (w.seat === seat) w.seat = null; else if (w.seat > seat) w.seat--;
  },
  async start({ minutes = SEASON_MINUTES.usual }) {
    if (room.state) return;
    if (room.seats.length < 2) throw new Error('You need at least two lords. Add a computer lord to play alone.');
    if (room.seats.every((s) => s.bot)) throw new Error('At least one person has to join.');
    if (!SEASON_MINUTES.choices.includes(minutes)) throw new Error('Pick how long a season lasts.');
    const text = await drawLand(crypto.randomInt(1, 2 ** 31 - 1), room.seats.length);
    // The map is public. Give private game rolls their own independent seed.
    room.state = createGame({ seed: crypto.randomInt(1, 2 ** 31 - 1), players: room.seats, minutes, land: JSON.parse(text) });
    room.land = { text, hash: landHash(text), stored: false };
    room.id = new Date().toISOString().slice(0, 10) + '-' + crypto.randomBytes(3).toString('hex');
    generation = crypto.randomUUID();
    room.seen = new Set();
    if (!attended()) pause('Waiting for the players');
    resetClock();
    save();
  },
  async load({ id }) {
    if (!/^[a-z0-9-]+$/.test(String(id))) throw new Error('No such save.');
    saveBeforeLeaving();
    let s;
    try { s = JSON.parse(fs.readFileSync(path.join(SAVES, id + '.json'), 'utf8')); }
    catch { throw new Error('Could not read that save.'); }
    if (!supported(s, id)) throw new Error('Unsupported save format.');
    const land = await restoreLand(landFile(id), s);
    settleVillages(s.state, JSON.parse(land.text)); // a save from before villages could burn
    // Map recovery can take long enough for a live campaign to advance.
    if (room.state && room.id !== id) saveBeforeLeaving();
    s.state.paused = true; s.state.pauseReason = 'Save loaded';
    for (const i of refreshing.keys()) clearRefresh(i);
    room = { id, state: s.state, seats: s.seats, land, seen: new Set(s.state.commands.map(c => c.id)) };
    generation = crypto.randomUUID();
    resetClock();
    if (!land.stored) save();
    for (const w of sockets) { w.seat = null; send(w, { t: 'rejoin' }); }
  },
  openSeat({ seat }) {
    const s = room.seats[seat];
    if (!s || s.bot) return;
    clearRefresh(seat);
    s.open = true; s.token = null;
    for (const w of sockets) if (w.seat === seat) w.seat = null;
    if (!attended()) pause('All players away');
    save();
  },
  pause() { pause('Host paused'); },
  resume() {
    if (!room.state?.paused || room.state.phase !== 'live') return;
    if (!attended()) throw new Error('Reconnect a player first.');
    room.state.paused = false;
    delete room.state.pauseReason;
    resetClock();
    save();
  },
  save() { save(); },
  quit() { saveBeforeLeaving(); for (const i of refreshing.keys()) clearRefresh(i); room = freshRoom(); generation = crypto.randomUUID(); resetClock(); for (const w of sockets) w.seat = null; },
};

const wss = new WebSocketServer({
  server, maxPayload: 16 * 1024,
  // Other websites open in a browser must not be able to talk to the game.
  verifyClient: ({ origin, req }) => { try { return !origin || new URL(origin).host === req.headers.host; } catch { return false; } },
});
wss.on('connection', (ws, req) => {
  ws.local = isLocal(req); ws.seat = null; ws.alive = true;
  sockets.add(ws);
  ws.on('pong', () => { ws.alive = true; });
  ws.on('close', () => disconnected(ws));
  ws.on('error', () => {});
  ws.on('message', async (raw) => {
    let m;
    try {
      tick();
      m = JSON.parse(raw);
      if (!m || !Object.hasOwn(HANDLERS, m.t)) return;
      await HANDLERS[m.t](ws, m);
    } catch (e) {
      if (e.constructor !== Error) console.error(e);
      send(ws, { t: 'error', text: e.constructor === Error ? e.message : 'Something went wrong. Try again.', n: m?.n });
    }
  });
});
setInterval(() => { for (const w of sockets) { if (!w.alive) { w.terminate(); continue; } w.alive = false; w.ping(); } }, 15000);
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { tick(); save(); process.exit(0); });

// ws forwards the HTTP server's listen errors before later HTTP listeners run.
wss.on('error', e => {
  if (server.listening) console.error('WebSocket server error:', e);
});
server.on('error', (e) => {
  console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} is already in use. The game may already be running: http://localhost:${PORT}` : e);
  process.exit(1);
});
// Dual-stack wildcard accepts localhost (host controls) and LAN players.
server.listen({ port: PORT, ipv6Only: false }, () => {
  if (joinUrl().includes('://localhost:')) console.warn('No LAN address found. Connect to Wi-Fi and refresh the table.');
  console.log(`\n  The Empty Throne\n\n  Big screen:  http://localhost:${PORT}\n  Phones:      ${joinUrl()}   (same Wi-Fi)\n`);
});
