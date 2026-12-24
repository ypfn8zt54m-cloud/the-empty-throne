// Local display only. Deadlines, pause and eligibility come from the server.
let anchor = 0, received = 0, running = false;

export function syncClock(pub, now = pub?.now) {
  anchor = now ?? 0;
  received = performance.now();
  running = pub?.phase === 'live' && !pub.paused;
  refreshTimers();
}

export function freezeClock() {
  if (running) anchor += performance.now() - received;
  running = false;
  refreshTimers();
}

// Played time right now, in milliseconds.
export const gameTime = () => anchor + (running ? performance.now() - received : 0);

function remaining(at) {
  const ms = at - gameTime();
  const s = Math.max(0, Math.ceil(ms / 1000));
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}

export const timer = at => Number.isFinite(at)
  ? `<time style="font-variant-numeric:tabular-nums" data-until="${at}">${remaining(at)}</time>`
  : '';

function refreshTimers() {
  for (const el of document.querySelectorAll('time[data-until]')) {
    const value = remaining(Number(el.dataset.until));
    if (el.textContent !== value) el.textContent = value;
  }
}

setInterval(refreshTimers, 250);
