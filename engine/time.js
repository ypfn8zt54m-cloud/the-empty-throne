// All instants are integer milliseconds of played time. No wall clock in the engine.
import { ri } from './core.js';
import { THRONE_SEASONS, SEASON_MINUTES } from '../content/rules.js';

export const DECISION = 20_000;
export const reaction = S => S.now + ri(S, 1500, 4500);

export function startClock(S, paused = false, minutes = SEASON_MINUTES.usual) {
  const season = minutes * 60_000;
  const now = S.turn * season;
  Object.assign(S, { v: 2, now, seasonMs: season, nextSeason: now + season,
    phase: S.winner == null ? 'live' : 'over', paused, commands: [] });
  delete S.queue;
  delete S.at;
  delete S.order;
  for (const p of S.players) {
    delete p.word;
    delete p.decree;
    p.wordAt = p.decreeAt = now;
    if (p.bot) p.thinkAt = reaction(S);
  }
  for (const a of S.armies) if (travelling(a)) a.due = S.nextSeason;
  for (const v of S.provinces) if (v.siege) v.siege.due = S.nextSeason;
  for (const x of S.plots) { x.due = now + x.left * season; delete x.left; }
  for (const t of S.truths) t.expires = (t.turn + 8) * season;
  for (const f of S.offers) {
    f.expires = (f.turn + 3) * season;
    if (S.players[f.to].bot) f.replyAt = reaction(S);
  }
  const T = S.throne;
  if (T.king != null) {
    T.reign = ++S.ids;
    T.winAt = now + (THRONE_SEASONS - T.held) * season;
  }
  for (const q of S.prompts) {
    delete q.blocking;
    q.due = S.nextSeason;
    if (S.players[q.pid].bot) q.replyAt = reaction(S);
  }
}

export const travelling = a => a.status === 'march' || a.status === 'muster';

export function nextDueAt(S) {
  if (S.phase !== 'live' || S.paused) return Infinity;
  let next = S.nextSeason;
  const consider = time => { if (time < next) next = time; };
  if (S.season === 3 && !S.bill) consider(S.nextSeason - DECISION);
  consider(S.throne.winAt);
  for (const a of S.armies) if (travelling(a) && !a.lock) consider(a.due);
  for (const b of S.battles) consider(b.due);
  for (const v of S.provinces) if (v.siege && !v.lock) consider(v.siege.due);
  for (const x of S.plots) consider(x.due);
  for (const q of S.prompts) { consider(q.due); consider(q.replyAt); }
  for (const f of S.offers) { consider(f.expires); consider(f.replyAt); }
  for (const p of S.players) if (p.bot) consider(p.thinkAt);
  return next;
}
