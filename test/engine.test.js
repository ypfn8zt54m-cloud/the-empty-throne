import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWorld } from '../shared/world.js';
import { createGame, act, advanceTo, COLORS } from '../engine/game.js';
import { nextDueAt } from '../engine/time.js';
import { publicView, privateView } from '../engine/view.js';
import { plan } from '../engine/ai.js';
import { COLD, NOTES } from '../content/letters.js';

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
  const view = publicView(S), pub = JSON.stringify({ ...view, log: view.log.map((l) => ({ ...l, text: '' })) }); // news may say "garrison"
  for (const k of ['loyalty', 'agentOf', 'garrison', '"res"', 'inbox', 'grudge', '"cold"', 'wrote']) assert.ok(!pub.includes(k), k);
  for (const p of S.players) {
    const v = JSON.stringify(privateView(S, p.id));
    for (const k of ['loyalty', 'agentOf', '"points"', '"by":null', 'resolve', 'grudge', '"cold"', 'wrote']) assert.ok(!v.includes(k), k);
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

test('computer lords warn a friend before they break an oath', () => {
  const cold = Object.values(COLD).flat().map((t) => t.split('{who}')[1]);
  let broken = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const S = createGame({ seed: seed * 613, players: lords(5, true) });
    let last = 0;
    while (S.winner == null && S.turn < 60) {
      advanceTo(S, nextDueAt(S));
      for (const l of S.log) if (l.id > last) {
        last = l.id;
        const [, by, victim] = l.text.match(/House (\w+) has broken its word and marched on House (\w+)\./) || l.text.match(/^House (\w+) betrayed House (\w+) in the middle/) || [];
        if (!by) continue;
        const v = S.players.find((p) => p.house === victim);
        const letter = v.inbox.find((i) => i.kind === 'rumour' && i.turn < l.turn && i.text.includes(by) && cold.some((c) => i.text.endsWith(c)));
        assert.ok(letter, `seed ${seed}: ${l.text}`);
        broken++;
      }
    }
  }
  assert.ok(broken > 3, `only ${broken} oaths were broken, so this proves little`);
});

test('an army turns back if a friend took the land first', () => {
  for (const chosen of [false, true]) {
    const S = createGame({ seed: 3, players: lords(3) });
    const a = S.armies.find((x) => x.owner === 0), v = S.provinces.find((x) => x.owner == null && x.kind === 'wild' && x.adj.includes(S.players[0].home));
    S.pacts.push({ a: 0, b: 1, type: 'peace', since: 0 });
    if (chosen) v.owner = 1; // attacking a friend on purpose still breaks the peace
    act(S, 0, { type: 'march', army: a.id, target: v.id, general: null });
    v.owner = 1;
    advanceTo(S, a.due);
    assert.equal(S.pacts.length, chosen ? 0 : 1);
    assert.equal(S.log.some((l) => l.type === 'betrayal'), chosen);
    if (!chosen) assert.ok(a.target === S.players[0].home);
  }
});

test('computer lords learn from the battles everyone has seen', () => {
  const S = createGame({ seed: 4, players: lords(2, true) });
  for (let i = 0; i < 8; i++) S.log.push({ id: ++S.ids, turn: 0, type: 'battle', text: '', att: 1, def: 0, tactics: ['charge', 'volley'] });
  const n = {};
  for (let i = 0; i < 400; i++) { const t = plan(S, 0, 1, 'coast', false); n[t] = (n[t] || 0) + 1; }
  assert.ok((n.shield || 0) + (n.feint || 0) > 260, JSON.stringify(n)); // both beat a charge
  assert.ok(Object.keys(n).length > 2, 'they must stay a little unpredictable');
});

test('computer lords believe the evidence, not the truth', () => {
  const S = createGame({ seed: 6, players: lords(3).map((p, i) => ({ ...p, bot: i === 0 })) });
  S.truths.push({ id: ++S.ids, turn: 0, type: 'burn', by: 1, victim: 0, text: 'The granaries were burned.', found: 3, closed: false, expires: 1e12, clues: [{ text: 'a', points: null }, { text: 'b', points: null }, { text: 'c', points: 2 }, { text: 'd', points: 2 }] });
  advanceTo(S, 10_000);
  assert.ok(S.log.some((l) => /accuses House House2/.test(l.text)));
  assert.ok((S.players[0].grudge[2] || 0) > 20 && !S.players[0].grudge[1]);
});

test('computer lords write to people, and answer them', () => {
  for (const t of Object.values(NOTES).flat()) assert.ok(t.replace('{who}', 'x'.repeat(24)).length <= 140, t);
  let got = 0;
  for (let seed = 1; seed <= 6; seed++) {
    const S = createGame({ seed, players: lords(4).map((p, i) => ({ ...p, bot: i > 0 })) });
    while (S.turn < 14 && S.winner == null) {
      advanceTo(S, nextDueAt(S));
      const mine = S.offers.filter((f) => f.to === 0);
      assert.ok(mine.length <= 3, 'too many letters at once');
      for (const f of mine) { got++; act(S, 0, { type: 'refuse', id: f.id, why: 'honour' }); }
    }
    assert.ok(!JSON.stringify(S.players.map((p) => p.inbox)).includes('House0 refused your offer. "'), 'only computer lords give a reason this way');
  }
  assert.ok(got > 6, `${got} letters in 6 games`);
  const S = createGame({ seed: 2, players: lords(2).map((p, i) => ({ ...p, bot: i === 1 })) });
  act(S, 0, { type: 'offer', to: 1, give: { gold: 1 }, want: { gold: 90 } });
  advanceTo(S, 6000);
  assert.ok(S.players[0].inbox.some((i) => i.text.includes('The price is an insult.')));
});

test('unanswered prompts never stall the clock', () => {
  const S = createGame({ seed: 8, players: lords(3) });
  for (let i = 0; i < 400 && S.winner == null; i++) advanceTo(S, nextDueAt(S));
  assert.ok(S.turn > 20);
});
