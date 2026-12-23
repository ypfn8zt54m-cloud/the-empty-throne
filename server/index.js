// Runs the game on this computer. The big screen opens /, phones open /play.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import QRCode from 'qrcode';
import { createGame, act, force, kick, COLORS } from '../engine/game.js';
import { publicView, privateView } from '../engine/view.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SAVES = process.env.SAVES || path.join(ROOT, 'saves');
fs.mkdirSync(SAVES, { recursive: true });
const PORT = Number(process.env.PORT) || 4600;

// ------------------------------------------------------------ files
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json' };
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
let room = freshRoom();
function freshRoom() { return { id: null, state: null, seats: [], startedAt: null }; }
// seat: { token, name, house, color, emblem, bot, open }

const sockets = new Set();
const isLocal = (req) => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress);

function lanAddress() {
  const all = Object.entries(os.networkInterfaces()).flatMap(([name, list]) => list.filter((a) => a.family === 'IPv4' && !a.internal).map((a) => ({ name, ip: a.address })));
  const score = (a) => (/vethernet|virtual|vmware|wsl|vpn|tailscale|docker|hamachi/i.test(a.name) ? 10 : 0) + (/wi-?fi|wlan/i.test(a.name) ? 0 : 1) + (a.ip.startsWith('192.168.') ? 0 : a.ip.startsWith('169.254.') ? 20 : 1);
  return all.sort((a, b) => score(a) - score(b))[0]?.ip ?? 'localhost';
}
const joinUrl = () => `http://${lanAddress()}:${PORT}/play`;

function listSaves() {
  return fs.readdirSync(SAVES).filter((f) => /^[a-z0-9-]+\.json$/.test(f)).map((f) => {
    try {
      const s = JSON.parse(fs.readFileSync(path.join(SAVES, f), 'utf8'));
      return { id: s.id, savedAt: s.savedAt, year: s.state.year, season: s.state.season, over: s.state.winner != null, houses: s.seats.map((x) => x.house) };
    } catch { return null; }
  }).filter(Boolean).sort((a, b) => b.savedAt - a.savedAt).slice(0, 12);
}
function save() {
  if (!room.state) return;
  const file = path.join(SAVES, room.id + '.json');
  // Write to the side first, so a crash can never leave half a save.
  fs.writeFileSync(file + '.tmp', JSON.stringify({ id: room.id, savedAt: Date.now(), seats: room.seats, state: room.state }));
  fs.renameSync(file + '.tmp', file);
}

const send = (ws, msg) => { if (ws.readyState === 1) ws.send(JSON.stringify(msg)); };
const seatInfo = () => room.seats.map((s, i) => ({ i, name: s.name, house: s.house, color: s.color, emblem: s.emblem, bot: s.bot, open: !!s.open, online: s.bot || [...sockets].some((w) => w.seat === i) }));

function push(ws) {
  const base = { t: 'state', seats: seatInfo(), started: !!room.state, pub: room.state && publicView(room.state) };
  if (ws.role === 'table') send(ws, { ...base, saves: room.state ? undefined : listSaves(), host: ws.local });
  else send(ws, { ...base, seat: ws.seat ?? null, me: room.state && ws.seat != null ? privateView(room.state, ws.seat) : null });
}
const broadcast = () => { for (const w of sockets) push(w); };

const clean = (s, max) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, max);

const HANDLERS = {
  async hello(ws, m) {
    if (m.role === 'table') {
      ws.role = 'table';
      send(ws, { t: 'join', url: joinUrl(), qr: await QRCode.toString(joinUrl(), { type: 'svg', margin: 0, color: { dark: '#2a1a0e', light: '#0000' } }) });
    } else {
      ws.role = 'phone';
      const i = typeof m.token === 'string' ? room.seats.findIndex((s) => s.token === m.token) : -1;
      if (i >= 0) ws.seat = i;
    }
    broadcast();
  },
  // Phone picks a name and house, or takes a seat the host has opened.
  join(ws, m) {
    if (ws.seat != null) throw new Error('You already have a seat.');
    const token = crypto.randomUUID();
    if (room.state) {
      const s = room.seats[m.seat];
      if (!s?.open) throw new Error('Ask the host to open that seat first.');
      s.token = token; s.open = false; ws.seat = m.seat;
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
    if (room.state || ws.seat == null) return;
    const gone = ws.seat;
    room.seats.splice(gone, 1);
    for (const w of sockets) if (w.seat === gone) w.seat = null; else if (w.seat > gone) w.seat--;
    broadcast();
  },
  act(ws, m) {
    if (!room.state || ws.seat == null) throw new Error('You are not at the table.');
    const before = room.state.turn;
    act(room.state, ws.seat, m.a);
    send(ws, { t: 'ok', n: m.n });
    if (m.a?.type === 'end' || m.a?.type === 'answer' || room.state.turn !== before) save(); else saveSoon();
    broadcast();
  },
  host(ws, m) {
    if (ws.role !== 'table' || !ws.local) throw new Error('Only the main computer can do that.');
    const f = Object.hasOwn(HOST, m.what) ? HOST[m.what] : null;
    if (!f) throw new Error('Unknown command.');
    f(m);
    broadcast();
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
  start() {
    if (room.state) return;
    if (room.seats.length < 2) throw new Error('You need at least two lords. Add a computer lord to play alone.');
    if (room.seats.every((s) => s.bot)) throw new Error('At least one person has to join.');
    room.state = createGame({ seed: crypto.randomInt(1, 2 ** 31 - 1), players: room.seats });
    room.id = new Date().toISOString().slice(0, 10) + '-' + crypto.randomBytes(3).toString('hex');
    kick(room.state);
    save();
  },
  load({ id }) {
    if (!/^[a-z0-9-]+$/.test(String(id))) throw new Error('No such save.');
    save();
    const s = JSON.parse(fs.readFileSync(path.join(SAVES, id + '.json'), 'utf8'));
    room = { id: s.id, state: s.state, seats: s.seats };
    for (const w of sockets) { w.seat = null; send(w, { t: 'rejoin' }); }
  },
  openSeat({ seat }) {
    const s = room.seats[seat];
    if (!s || s.bot) return;
    s.open = true; s.token = null;
    for (const w of sockets) if (w.seat === seat) w.seat = null;
    save();
  },
  force() { if (room.state) { force(room.state); save(); } },
  save() { save(); },
  quit() { save(); room = freshRoom(); for (const w of sockets) w.seat = null; },
};

let pending = null;
function saveSoon() { pending ??= setTimeout(() => { pending = null; save(); }, 1500); }

const wss = new WebSocketServer({
  server, maxPayload: 16 * 1024,
  // Other websites open in a browser must not be able to talk to the game.
  verifyClient: ({ origin, req }) => { try { return !origin || new URL(origin).host === req.headers.host; } catch { return false; } },
});
wss.on('connection', (ws, req) => {
  ws.local = isLocal(req); ws.seat = null; ws.alive = true;
  sockets.add(ws);
  ws.on('pong', () => { ws.alive = true; });
  ws.on('close', () => { sockets.delete(ws); broadcast(); });
  ws.on('error', () => {});
  ws.on('message', async (raw) => {
    let m;
    try {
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
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { save(); process.exit(0); });

server.on('error', (e) => {
  console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} is already in use. The game may already be running: http://localhost:${PORT}` : e);
  process.exit(1);
});
server.listen(PORT, () => {
  console.log(`\n  The Empty Throne\n\n  Big screen:  http://localhost:${PORT}\n  Phones:      ${joinUrl()}   (same Wi-Fi)\n`);
});
