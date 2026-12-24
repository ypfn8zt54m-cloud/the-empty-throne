// npm run balance   Plays many computer games on new lands and prints how they went.
// Add `-- --island` for the round island of older saves, `--lands=20` or `--games=50` (on each land) for more.
import os from 'node:os';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { createGame, advanceTo, COLORS } from '../engine/game.js';
import { nextDueAt } from '../engine/time.js';
import { fairness } from '../engine/realm.js';
import { fairLand } from '../server/land.js';

const COUNTED = ['battle', 'siege', 'capture', 'revolt', 'death', 'betrayal', 'plot', 'raid'];

// Plays one game to the end and gives what happened. `home` is the winner's territory.
function play(seed, n, land) {
  const S = createGame({ seed, land, players: Array.from({ length: n }, (_, i) => ({ name: 'P' + i, house: 'H' + i, color: COLORS[i], emblem: i, bot: true })) });
  const got = Object.fromEntries(COUNTED.map((k) => [k, 0]));
  let crown = null, last = 0;
  while (S.winner == null && S.turn < 160) {
    advanceTo(S, nextDueAt(S));
    for (const l of S.log) if (l.id > last) {
      last = l.id;
      if (l.type in got) got[l.type]++;
      if (l.text.includes('has been crowned')) crown ??= S.now / S.seasonMs;
    }
  }
  const hunger = S.players.reduce((s, p) => s + p.inbox.filter((m) => m.kind === 'hunger').length, 0);
  return { ...got, hunger, crown, seasons: S.now / S.seasonMs, home: S.players[S.winner]?.home ?? null, regions: S.players.map((p) => ({ home: p.home, region: p.region })) };
}

// All games on one land. The island is another one for every game, so its seats cannot be compared.
function job({ n, seed, games, island }) {
  const start = performance.now(), land = island ? null : fairLand(seed, n), took = performance.now() - start;
  const played = Array.from({ length: games }, (_, i) => play(seed + i * 131, n, land));
  return { n, island, shape: land?.title ?? 'The Round Island', took, played, fair: land && fairness(land.provinces) };
}

if (!isMainThread) parentPort.on('message', (j) => parentPort.postMessage(job(j)));
else report(await runAll());

async function runAll() {
  const flag = (name, usual) => Number(process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ?? usual);
  const island = process.argv.includes('--island'), lands = flag('lands', 12), games = flag('games', 25);
  const jobs = [2, 3, 4, 5].flatMap((n) => Array.from({ length: lands }, (_, i) => ({ n, seed: (i + 1) * 7919 + n, games, island }))).reverse();
  const done = [];
  // Two processor cores stay free for whoever is using the computer.
  const workers = Math.min(jobs.length, Math.max(1, os.availableParallelism() - 2));
  await Promise.all(Array.from({ length: workers }, () => new Promise((resolve, reject) => {
    const w = new Worker(new URL(import.meta.url));
    const next = () => { if (jobs.length) w.postMessage(jobs.pop()); else { w.terminate(); resolve(); } };
    w.on('message', (result) => { done.push(result); next(); });
    w.on('error', reject);
    next();
  })));
  return done;
}

// ---------------------------------------------------------------- tables

function report(done) {
  const sum = (list, f) => list.reduce((s, x) => s + f(x), 0);
  const mean = (list, f) => sum(list, f) / Math.max(1, list.length);
  const round = (x, digits = 1) => Number(x.toFixed(digits));
  const table = (title, list, key, row) => {
    const groups = {};
    for (const x of list) (groups[key(x)] ??= []).push(x);
    console.log(`\n${title}`);
    console.table(Object.fromEntries(Object.keys(groups).sort().map((k) => [k, row(groups[k])])));
  };

  const pace = (jobs) => {
    const games = jobs.flatMap((j) => j.played), crowned = games.filter((g) => g.crown != null);
    return {
      lands: jobs.length, games: games.length, unfinished: games.filter((g) => g.home == null).length,
      seasons: round(mean(games, (g) => g.seasons)), crown: round(mean(crowned, (g) => g.crown)),
      ...Object.fromEntries([...COUNTED, 'hunger'].map((k) => [k, round(mean(games, (g) => g[k]))])),
    };
  };
  table('Pace, by number of lords', done, (j) => j.n, pace);

  // One row for each lord in each game. `fair` is the share of games that lord should win.
  const lords = done.flatMap((j) => j.played.flatMap((g) => g.regions.map((p) => ({ ...p, fair: 1 / j.n, won: Number(g.home === p.home) }))));
  const wins = (list) => ({ games: list.length, wins: sum(list, (p) => p.won), 'times a fair share': round(sum(list, (p) => p.won) / sum(list, (p) => p.fair), 2) });
  table('Wins, by region', lords, (p) => p.region, wins);
  if (done[0].island) return;

  // The same homes return in every game on a land, so a good place shows.
  const seats = done.flatMap((j) => j.fair.reach.map((reach, i) => {
    const won = j.played.filter((g) => g.home === i + 1).length, games = j.played.length;
    return { n: j.n, shape: j.shape, fair: 1 / j.n, won, games, more: reach - mean(j.fair.reach, (x) => x), free: j.fair.free[i] };
  }));
  const share = (list) => ({ homes: list.length, 'times a fair share': round(sum(list, (s) => s.won) / sum(list, (s) => s.games * s.fair), 2) });
  table('Wins, by land within reach of the home, against the others there', seats, (s) => (s.more < -0.4 ? '1 less' : s.more > 0.4 ? '3 more' : '2 the same'), share);
  table('Wins, by free neighbours of the home', seats, (s) => s.free, share);

  // How far homes stray from a fair share, in parts of that share, once pure luck is taken off. 0 is perfect.
  const luck = (list) => Math.sqrt(Math.max(0, mean(list, (s) => ((s.won / s.games - s.fair) ** 2 - (s.fair * (1 - s.fair)) / s.games) / s.fair ** 2)));
  table('By shape', done, (j) => j.shape, (jobs) => {
    const { lands, games, unfinished, seasons, crown } = pace(jobs);
    return { lands, games, unfinished, seasons, crown, unfair: round(luck(seats.filter((s) => s.shape === jobs[0].shape)), 2) };
  });
  table('By number of lords', seats, (s) => s.n, (list) => ({ homes: list.length, unfair: round(luck(list), 2) }));
  const times = done.map((j) => j.took / 1000).sort((a, b) => a - b);
  console.log(`\nDrawing a land took ${round(times[times.length >> 1])} s, the slowest ${round(times.at(-1))} s. Unfair lands: ${done.filter((j) => j.fair.why.length).length}.`);
}