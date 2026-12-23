import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWorld } from '../shared/world.js';
import { createGame, act, advanceTo, COLORS } from '../engine/game.js';
import { nextDueAt } from '../engine/time.js';
import { publicView, privateView } from '../engine/view.js';

const lords = (n, bot = false) => Array.from({ length: n }, (_, i) => ({ name: `P${i}`, house: `House${i}`, color: COLORS[i], emblem: i, bot }));

// Plays a whole game with every seat driven through the public actions.
export function play(seed, n, maxTurns = 160) {
  const S = createGame({ seed, players: lords(n, true) });
  let guard = 0;
  while (S.winner == null && S.turn < maxTurns && guard++ < 20000) {
    advanceTo(S, nextDueAt(S));
    check(S);
  }
  return S;
}

function check(S) {
  for (const p of S.players) for (const [k, v] of Object.entries(p.res)) assert.ok(Number.isFinite(v) && v >= 0, `${k} is ${v} on turn ${S.turn}`);
  for (const v of S.provinces) assert.ok(v.pop > 0 && v.garrison >= 0 && v.unrest >= 0 && v.unrest <= 100, JSON.stringify(v));
  for (const a of S.armies) assert.ok(a.men >= 0 && Number.isFinite(a.men), JSON.stringify(a));
}

test('the map is connected and fair for every table size', () => {
  for (let n = 2; n <= 5; n++) for (let seed = 1; seed < 25; seed++) {
    const w = makeWorld(seed, n);
    assert.equal(w.provinces.filter((p) => p.kind === 'home').length, n);
    const seen = new Set([0]), q = [0];
    while (q.length) for (const a of w.provinces[q.pop()].adj) if (!seen.has(a)) { seen.add(a); q.push(a); }
    assert.equal(seen.size, w.provinces.length, `n=${n} seed=${seed}`);
    const have = new Set(w.provinces.map((p) => p.resource));
    for (const r of ['iron', 'grain', 'salt', 'timber', 'horses']) assert.ok(have.has(r), `no ${r} n=${n} seed=${seed}`);
  }
});

test('whole games run to the end without breaking', () => {
  const ends = [];
  for (let n = 2; n <= 5; n++) for (let seed = 1; seed <= 12; seed++) {
    const S = play(seed * 77, n);
    ends.push({ n, turn: S.turn, won: S.winner != null });
  }
  const won = ends.filter((e) => e.won);
  assert.ok(won.length > ends.length * 0.5, `only ${won.length}/${ends.length} games finished`);
});

test('a game survives saving and loading', () => {
  const S = play(5, 3, 12);
  const T = JSON.parse(JSON.stringify(S));
  assert.deepEqual(T, S);
});

test('nobody receives secrets that are not theirs', () => {
  const S = play(9, 4, 20);
  const pub = JSON.stringify(publicView(S));
  for (const k of ['loyalty', 'agentOf', 'garrison', '"res"', 'inbox']) assert.ok(!pub.includes(k), k);
  for (const p of S.players) {
    const v = JSON.stringify(privateView(S, p.id));
    for (const k of ['loyalty', 'agentOf', '"points"', '"by":null', 'resolve']) assert.ok(!v.includes(k), k);
  }
});

test('bad input is refused', () => {
  const S = createGame({ seed: 3, players: lords(3) });
  const pid = 0;
  const bad = [
    { type: 'constructor' }, { type: '__proto__' }, { type: 'govern', tax: 99 }, { type: 'market', good: 'gold', qty: 1 },
    { type: 'market', good: 'grain', qty: -5, buy: true }, { type: 'offer', to: pid, give: { gold: 1 } },
    { type: 'offer', to: (pid + 1) % 3, give: { gold: -10 } }, { type: 'offer', to: (pid + 1) % 3, give: { gold: 1.5 } },
    { type: 'raise', prov: S.players[pid].home, men: 99999 }, { type: 'march', army: 99999, target: 0 },
    { type: 'build', prov: 0, what: 'walls' }, { type: 'plot', what: 'toString', target: (pid + 1) % 3 }, null,
  ];
  for (const a of bad) assert.throws(() => act(S, pid, a), Error, JSON.stringify(a));
  assert.throws(() => act(S, (pid + 1) % 3, { type: 'end' }), /Unknown action/);
});

test('one decree and one private word per recharge', () => {
  const S = createGame({ seed: 3, players: lords(2) });
  const pid = 0;
  act(S, pid, { type: 'feast' });
  assert.throws(() => act(S, pid, { type: 'feast' }), /decree is not ready/);
  act(S, pid, { type: 'investigate' });
  assert.throws(() => act(S, pid, { type: 'investigate' }), /word is not ready/);
});

test('the host picks how long a season lasts', () => {
  for (const minutes of [1, 2, 3]) {
    const S = createGame({ seed: 5, players: lords(2), minutes });
    act(S, 0, { type: 'feast' });
    advanceTo(S, minutes * 60_000 - 1);
    assert.equal(S.turn, 0);
    assert.throws(() => act(S, 0, { type: 'feast' }), /decree is not ready/);
    advanceTo(S, minutes * 60_000);
    assert.equal(S.turn, 1);
    assert.equal(privateView(S, 0).decree, false);
  }
  assert.equal(createGame({ seed: 5, players: lords(2) }).seasonMs, 120_000);
  for (const minutes of [0, 0.01, 4, '2', null, NaN]) assert.throws(() => createGame({ seed: 5, players: lords(2), minutes }), /how long a season/);
});

test('the forecast on the phone matches what happens', () => {
  let checked = 0;
  for (let seed = 1; seed < 9; seed++) {
    const S = createGame({ seed, players: lords(3) });
    S.throne.king = seed % 2 ? 1 : null; // half the time somebody collects tribute
    if (S.throne.king != null) S.throne.winAt = 1e12;
    S.provinces[0].owner = S.throne.king;
    act(S, 0, { type: 'govern', tax: 3 });
    advanceTo(S, 50_000);
    act(S, 0, { type: 'govern', tax: 1, rations: 2, pay: 2 });
    for (let i = 0; i < 3; i++) {
      S.prompts = [];
      const before = { ...S.players[0].res }, f = privateView(S, 0).forecast;
      const steward = Object.values(S.npcs).find((n) => n.court === 0 && n.role === 'steward');
      if (steward) steward.loyalty = 90;
      advanceTo(S, S.nextSeason);
      assert.equal(S.players[0].res.gold, Math.max(0, before.gold + f.gold));
      assert.equal(S.players[0].res.grain, Math.max(0, before.grain + f.grain));
      assert.equal(f.hungry === 0, before.grain + f.grain < 0);
      for (const g of ['iron', 'timber', 'salt', 'horses']) assert.equal(S.players[0].res[g], before[g] + f[g]);
      checked++;
    }
  }
  assert.equal(checked, 24);
});

test('unanswered prompts never stall the clock', () => {
  const S = createGame({ seed: 8, players: lords(3) });
  for (let i = 0; i < 400 && S.winner == null; i++) advanceTo(S, nextDueAt(S));
  assert.ok(S.turn > 20);
});
