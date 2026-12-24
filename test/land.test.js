import test from 'node:test';
import assert from 'node:assert/strict';
import { growRealm, fairness, COUNT, SHAPES } from '../engine/realm.js';
import { createGame, advanceTo, COLORS } from '../engine/game.js';
import { nextDueAt } from '../engine/time.js';
import { publicView, privateView } from '../engine/view.js';
import { packLand, unpackLand, cellOf, GW, GH } from '../shared/land.js';
import { drawLand } from '../server/land.js';

// Lands are slow to draw, so a few are drawn side by side and every test looks at the same ones.
// Together these seeds show all six shapes.
const SEEDS = { 2: [3, 4, 6, 8], 3: [1, 3, 4, 6], 4: [3, 4, 6, 7], 5: [1, 2, 3] };
const jobs = Object.entries(SEEDS).flatMap(([n, seeds]) => seeds.map((seed) => ({ seed, n: Number(n) })));
const waiting = [...jobs];
await Promise.all(Array.from({ length: 4 }, async () => {
  for (let job; (job = waiting.pop());) job.land = await drawLand(job.seed, job.n);
}));
const each = (check) => { for (const { seed, n, land } of jobs) check(land, n, `seed ${seed}, ${n} lords, ${land.title}`); };

// Marches from one territory to all others.
function marches(P, from) {
  const d = { [from]: 0 }, queue = [from];
  for (const c of queue) for (const a of P[c].adj) if (!(a in d)) { d[a] = d[c] + 1; queue.push(a); }
  return d;
}
const lords = (n) => Array.from({ length: n }, (_, i) => ({ name: `P${i}`, house: `House${i}`, color: COLORS[i], emblem: i, bot: true }));

test('the same seed gives the same land, and other seeds give other lands', () => {
  for (const { seed, n, land } of [jobs[0], jobs[4], jobs.at(-1)]) assert.deepEqual(packLand(growRealm(land.seed, n)), land, `seed ${seed}`);
  assert.equal(new Set(jobs.map((j) => j.land.coast)).size, jobs.length);
  assert.deepEqual(new Set(jobs.map((j) => j.land.shape)), new Set(Object.keys(SHAPES)), 'every shape turns up');
});

test('every land has what the game needs', () => each((land, n, where) => {
  const P = land.provinces;
  assert.equal(land.n, n);
  assert.ok(P.length === COUNT[n] && P.length <= 20, where);
  P.forEach((p, id) => {
    assert.equal(p.id, id, where);
    assert.equal(p.kind, id === 0 ? 'capital' : id <= n ? 'home' : 'wild', where);
    assert.equal(p.homeOf, p.kind === 'home' ? id - 1 : null, where);
    for (const a of p.adj) assert.ok(a !== id && P[a].adj.includes(id), `${where}: ${p.name} has a one-way border`);
  });
  assert.equal(Object.keys(marches(P, 0)).length, P.length, `${where}: some land cannot be reached`);
  const goods = new Set(P.map((p) => p.resource));
  for (const g of ['iron', 'grain', 'salt', 'timber', 'horses']) assert.ok(goods.has(g), `${where}: no ${g}`);
  assert.equal(new Set(P.filter((p) => p.kind === 'home').map((p) => p.biome)).size, n, `${where}: two lords share a region`);
}));

test('no lord has a better place than the others', () => each((land, n, where) => {
  const away = marches(land.provinces, 0);
  for (let home = 1; home <= n; home++) assert.equal(away[home], 2, `${where}: home ${home}`);
  assert.deepEqual(fairness(land.provinces).why, [], where);
}));

test('names are given once, and never empty', () => each((land, n, where) => {
  const names = [...land.provinces, ...land.villages].map((p) => p.name);
  assert.ok(land.title && names.every((name) => typeof name === 'string' && name.trim()), where);
  assert.equal(new Set(names).size, names.length, where);
}));

test('towns and villages stand on dry land, in their own territory', () => each((land, n, where) => {
  const w = unpackLand(land);
  for (const p of w.provinces) {
    const c = cellOf(p.x, p.y);
    assert.ok(w.L[c] > 0 && w.main[c] && w.own[c] === p.id, `${where}: ${p.name}`);
  }
  for (const v of w.villages) {
    const c = cellOf(v.x, v.y);
    assert.ok(w.L[c] > 0 && w.main[c] && w.own[c] === v.province, `${where}: ${v.name}`);
  }
  for (const p of w.provinces) assert.ok(w.villages.some((v) => v.province === p.id), `${where}: nobody lives in ${p.name}`);
}));

test('a road without gaps joins every pair of neighbours', () => each((land, n, where) => {
  const L = unpackLand(land).L, next = new Map();
  const link = (a, b) => { if (!next.has(a)) next.set(a, new Set()); next.get(a).add(b); };
  for (const road of land.roads) {
    assert.ok(road.length > 1, where);
    for (let i = 1; i < road.length; i++) {
      const a = cellOf(...road[i - 1]), b = cellOf(...road[i]);
      assert.ok(Math.max(Math.abs(a % GW - b % GW), Math.abs(Math.floor(a / GW) - Math.floor(b / GW))) === 1, `${where}: a road jumps`);
      assert.ok(L[a] > 0 && L[b] > 0, `${where}: a road in the water`);
      assert.ok(!next.get(a)?.has(b), `${where}: two roads on the same ground`);
      link(a, b); link(b, a);
    }
  }
  for (const p of land.provinces) {
    const start = cellOf(p.x, p.y), steps = new Map([[start, 0]]), queue = [start];
    for (const c of queue) for (const d of next.get(c) ?? []) if (!steps.has(d)) { steps.set(d, steps.get(c) + 1); queue.push(d); }
    for (const a of p.adj) {
      const q = land.provinces[a], long = steps.get(cellOf(q.x, q.y));
      assert.ok(long, `${where}: no road from ${p.name} to ${q.name}`);
      assert.ok(long * 4 < 6 * Math.hypot(p.x - q.x, p.y - q.y), `${where}: a long way round from ${p.name} to ${q.name}`);
    }
  }
  // Every track ends on a road or on another track.
  const paths = new Set([...next.keys(), ...land.tracks.flatMap((t) => t.slice(0, -1).map((p) => cellOf(...p)))]);
  for (const t of land.tracks) assert.ok(t.length > 1 && paths.has(cellOf(...t.at(-1))), `${where}: a track leads nowhere`);
}));

test('packing a land keeps what matters', () => {
  const w = growRealm(5, 3), sent = JSON.parse(JSON.stringify(packLand(w))), back = unpackLand(sent);
  for (let c = 0; c < GW * GH; c++) {
    assert.equal(back.L[c] > 0, w.L[c] > 0);
    assert.ok(Math.abs(back.L[c] - Math.max(-127, Math.min(127, w.L[c]))) <= 1);
    assert.ok(Math.abs(back.E[c] - Math.max(0, w.E[c])) < 0.003);
    assert.equal(back.main[c], w.main[c]);
    assert.equal(back.lake[c], w.lake[c]);
    if (w.main[c]) assert.equal(back.own[c], w.own[c]);
  }
  assert.deepEqual([back.seed, back.n, back.title], [5, 3, w.title]);
  assert.deepEqual(back.provinces.map((p) => [p.name, p.adj]), w.provinces.map((p) => [p.name, p.adj]));
  assert.deepEqual(back.roads, w.roads);
  assert.ok(back.rivers.length === w.rivers.length && back.rivers.every((r, i) => r.length === w.rivers[i].length));
});

test('whole games finish on every land, and go on the same after saving', () => each((land, n, where) => {
  const S = createGame({ seed: 77, players: lords(n), land });
  assert.ok(!Object.hasOwn(S, 'roads') && S.land.seed === land.seed && S.land.title === land.title);
  while (S.turn < 10 && S.winner == null) advanceTo(S, nextDueAt(S));
  const T = JSON.parse(JSON.stringify(S));
  assert.deepEqual(T, S, where);
  for (const G of [S, T]) while (G.winner == null && G.turn < 160) advanceTo(G, nextDueAt(G));
  assert.ok(S.winner != null, `${where}: nobody won in ${S.turn} seasons`);
  assert.deepEqual(T, S, where);
}));

test('a land is only for the number of lords it was drawn for', () => {
  assert.throws(() => createGame({ seed: 1, players: lords(3), land: jobs[0].land }), /another number of lords/);
});

test('a game on a new land does not give its seed away', () => {
  // Anybody who knew it could play the game ahead at home, and read every secret.
  const S = createGame({ seed: 987654321, players: lords(2), land: jobs[0].land });
  assert.equal(publicView(S).land.seed, jobs[0].land.seed);
  for (const v of [publicView(S), privateView(S, 0)]) assert.ok(!JSON.stringify(v).includes('987654321'));
  assert.equal(publicView(createGame({ seed: 987654321, players: lords(2) })).seed, 987654321, 'the round island is drawn from it');
});
