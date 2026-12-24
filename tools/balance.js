// npm run balance   Plays many computer games and prints how they went.
import { createGame, advanceTo, COLORS } from '../engine/game.js';
import { nextDueAt } from '../engine/time.js';

const rows = [];
const wins = {}, seats = {};
for (let n = 2; n <= 5; n++) {
  const r = { players: n, games: 0, finished: 0, seasons: 0, firstCrown: 0, crowned: 0, battles: 0, sieges: 0, captures: 0, revolts: 0, deaths: 0, betrayals: 0, plots: 0, hunger: 0 };
  for (let seed = 1; seed <= 40; seed++) {
    const S = createGame({ seed: seed * 131, players: Array.from({ length: n }, (_, i) => ({ name: 'P' + i, house: 'H' + i, color: COLORS[i], emblem: i, bot: true })) });
    let crown = null, last = 0;
    const tally = {};
    while (S.winner == null && S.turn < 160) {
      advanceTo(S, nextDueAt(S));
      for (const l of S.log) if (l.id > last) { tally[l.type] = (tally[l.type] || 0) + 1; last = l.id; if (l.text.includes('has been crowned')) crown ??= S.now / S.seasonMs; }
    }
    r.games++; r.seasons += S.now / S.seasonMs; if (S.winner != null) { r.finished++; const g = S.players[S.winner].region; wins[g] = (wins[g] || 0) + 1; }
    for (const p of S.players) { seats[p.region] = (seats[p.region] || 0) + 1; r.hunger += p.inbox.filter((m) => m.kind === 'hunger').length; }
    if (crown != null) { r.crowned++; r.firstCrown += crown; }
    r.battles += tally.battle || 0; r.sieges += tally.siege || 0; r.captures += tally.capture || 0; r.revolts += tally.revolt || 0;
    r.deaths += tally.death || 0; r.betrayals += tally.betrayal || 0; r.plots += tally.plot || 0;
  }
  for (const k of ['seasons', 'battles', 'sieges', 'captures', 'revolts', 'deaths', 'betrayals', 'plots', 'hunger']) r[k] = +(r[k] / r.games).toFixed(1);
  r.firstCrown = +(r.firstCrown / Math.max(1, r.crowned)).toFixed(1);
  rows.push(r);
}
console.table(rows);
console.table(Object.fromEntries(Object.keys(seats).map((k) => [k, { games: seats[k], wins: wins[k] || 0, rate: ((wins[k] || 0) / seats[k]).toFixed(2) }])));
