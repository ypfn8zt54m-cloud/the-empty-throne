import { unpackLand } from '/shared/land.js';

async function fetchWorld({ generation, pub }) {
  const response = await fetch('/land.json?generation=' + encodeURIComponent(generation), { cache: 'no-store' });
  if (!response.ok) throw new Error('Map unavailable');
  const land = await response.json();
  if (land.seed !== pub.seed || land.n !== pub.n || land.provinces.length !== pub.provinces.length) {
    throw new Error('Wrong map for this game');
  }
  return unpackLand(land);
}

// A phone returning from sleep can have an OPEN socket whose peer is gone.
// Only trust the new connection after its first full state, never replay orders.
export function connectGame(hello, onMessage, onDisconnect) {
  let socket, retry, lastSeen, ready = false;
  let mapGeneration, world;
  const status = document.getElementById('connection');
  const send = message => {
    if (!ready || socket?.readyState !== WebSocket.OPEN) return false;
    socket.send(JSON.stringify(message));
    return true;
  };

  function reconnect() {
    clearTimeout(retry);
    const old = socket;
    socket = null;
    old?.close();
    ready = false;
    status.hidden = false;
    status.textContent = 'Connection lost. Reconnecting to the game…';
    retry = setTimeout(open, 1000);
    onDisconnect();
  }

  function open() {
    clearTimeout(retry);
    const scheme = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = socket = new WebSocket(scheme + '//' + location.host);
    lastSeen = Date.now();
    ws.onopen = () => {
      if (ws === socket) ws.send(JSON.stringify(hello()));
    };
    ws.onclose = () => { if (ws === socket) reconnect(); };
    let latest;
    ws.onmessage = async e => {
      if (ws !== socket) return;
      lastSeen = Date.now();
      const m = JSON.parse(e.data);
      if (m.t === 'pong') return;
      if (m.t === 'state') {
        // Reuse one request across updates and reconnects. Only deliver the
        // newest state if several arrive before the map finishes downloading.
        latest = m;
        if (m.generation !== mapGeneration) {
          mapGeneration = m.generation;
          world = null;
        }
        if (m.started) {
          if (!world) { status.hidden = false; status.textContent = 'Loading the map…'; }
          world ??= fetchWorld(m);
          try { m.world = await world; }
          catch {
            if (ws !== socket || latest !== m) return;
            world = null;
            return reconnect();
          }
          if (ws !== socket || latest !== m) return;
        }
        ready = true;
        status.hidden = true;
      }
      onMessage(m);
    };
  }

  function check(sync) {
    if (!socket) return;
    if (Date.now() - lastSeen > 12000) return reconnect();
    send({ t: sync ? 'sync' : 'ping' });
  }
  setInterval(() => check(false), 4000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) check(true); });
  window.addEventListener('online', () => check(true));
  window.addEventListener('pageshow', () => check(true));
  open();
  return send;
}
