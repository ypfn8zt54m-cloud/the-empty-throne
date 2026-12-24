import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, act, advanceTo, forecast, COLORS } from '../engine/game.js';
import { publicView, privateView } from '../engine/view.js';
import { standing, waste, settleVillages } from '../engine/raid.js';
import { addPact, pactsBetween, grudge } from '../engine/core.js';
import { makeWorld } from '../shared/world.js';
import { packLand } from '../shared/land.js';

const land = JSON.parse(JSON.stringify(packLand(makeWorld(4242, 3))));
const people = Array.from({ length: 3 }, (_, i) => ({ name: `P${i}`, house: `House${i}`, color: COLORS[i], emblem: i, bot: false }));

// A game in which lord 0 has an army camped next to the home of lord 1, whose own soldiers are away.
function game(seed = 7, men = 400) {
  const S = createGame({ seed, players: people, land });
  const a = S.armies.find((x) => x.owner === 0), v = S.provinces[S.players[1].home];
  const next = v.adj.find((id) => S.provinces[id].kind === 'wild');
  S.provinces[next].owner = 0;
  Object.assign(a, { loc: next, men });
  S.armies = S.armies.filter((x) => x.owner !== 1);
  for (const p of S.players) p.res.gold = 200;
  return { S, a, v, go: (more = {}) => act(S, 0, { type: 'march', army: a.id, target: v.id, raid: v.villages[0].id, ...more }) };
}
const season = (S, n = 1) => { for (let i = 0; i < n; i++) advanceTo(S, S.now + S.seasonMs); };

test('raiders burn the village they were sent to, and ride home with what was in it', () => {
  const { S, a, v, go } = game(), pop = v.pop, walls = v.b.walls, honour = S.players[0].honour;
  const gold = S.players[0].res.gold;
  go();
  assert.equal(privateView(S, 0).armies[0].raid, v.villages[0].id);
  advanceTo(S, a.due);
  assert.equal(v.villages[0].burnt.by, 0);
  assert.equal(standing(v).length, v.villages.length - 1, 'one village for up to 500 men');
  assert.ok(waste(v) > 0 && waste(v) < 0.5 && v.pop < pop);
  assert.ok(!v.siege && v.owner === 1 && v.b.walls === walls, 'the castle is left alone');
  const poorer = forecast(S, S.players[1]).harvest, { burnt } = v.villages[0];
  v.villages[0].burnt = null;
  assert.ok(poorer < forecast(S, S.players[1]).harvest, 'the phone expects a smaller harvest');
  v.villages[0].burnt = burnt;
  assert.ok(S.players[0].res.gold > gold && S.players[0].honour < honour);
  assert.ok(grudge(S.players[1], 0) > 20);
  assert.ok(a.status === 'march' && a.target === S.players[0].home && a.raid === undefined, 'they go home');
  const said = S.log.findLast((l) => l.type === 'raid');
  assert.deepEqual([said.villages, said.pid, said.prov], [[v.villages[0].id], 0, v.id]);
  assert.deepEqual(publicView(S).provinces[v.id].burnt, [{ id: v.villages[0].id, at: v.villages[0].burnt.at, by: 0 }]);
  assert.deepEqual(privateView(S, 1).lands.find((l) => l.id === v.id).burnt, [v.villages[0].name]);
});

test('a larger army burns more villages, three at most', () => {
  for (const [men, most] of [[900, 2], [4000, 3]]) {
    const { S, a, v, go } = game(7, men);
    go(); advanceTo(S, a.due);
    assert.equal(v.villages.length - standing(v).length, Math.min(most, v.villages.length));
  }
});

test('people come back after six quiet seasons', () => {
  const { S, a, v, go } = game();
  go(); advanceTo(S, a.due);
  for (let i = 0; i < 5; i++) { v.unrest = 20; season(S); }
  assert.ok(v.villages[0].burnt);
  v.unrest = 90; season(S);
  assert.ok(v.villages[0].burnt, 'not while the land is in uproar');
  v.unrest = 20; season(S, 2);
  assert.equal(v.villages[0].burnt, null);
  assert.equal(waste(v), 0);
});

test('an impossible raid is refused, and changes nothing', () => {
  const { S, a, v, go } = game(), other = S.provinces.find((q) => q.id !== v.id && q.owner !== 0);
  const no = (more, why) => { const was = JSON.stringify(S); assert.throws(() => go(more), why); assert.equal(JSON.stringify(S), was); };
  no({ raid: other.villages[0].id }, /no such village/);
  for (const raid of ['0', -1, 9999, {}, true]) no({ raid }, /no such village/);
  no({ feint: 1 }, /their own villages/);
  const own = S.provinces[S.players[0].home];
  no({ target: own.id, raid: own.villages[0].id }, /your own people/);
  v.villages[0].burnt = { at: 0, by: 2 };
  no({}, /ash already/);
  v.villages[0].burnt = null; a.men = 80;
  no({}, /at least 100 men/);
});

test('guards who outnumber the raiders ride out and drive them off', () => {
  const { S, a, v, go } = game();
  v.garrison = 900;
  go(); advanceTo(S, a.due);
  assert.equal(standing(v).length, v.villages.length);
  assert.equal(a.men, 300);
  assert.match(S.log.at(-1).text, /drove them off/);
});

test('an army in the field has to be beaten before anything burns', () => {
  for (const [strong, burned] of [[4000, true], [150, false]]) {
    const { S, a, v, go } = game(7, strong);
    S.armies.push({ ...structuredClone(a), id: ++S.ids, owner: 1, men: 700, loc: v.id, status: 'camp' });
    go(); advanceTo(S, a.due);
    assert.equal(S.battles.length, 1);
    assert.equal(standing(v).length, v.villages.length, 'nothing burns while they fight');
    advanceTo(S, S.battles[0].due);
    assert.equal(standing(v).length < v.villages.length, burned);
    assert.ok(!v.siege && v.owner === 1);
  }
});

test('borrowed banners send the blame elsewhere, until somebody looks closer', () => {
  let fooled = 0, seen = 0;
  for (let seed = 1; seed <= 25; seed++) {
    const { S, a, v, go } = game(seed);
    addPact(S, 0, 1, 'peace');
    const honour = S.players[0].honour;
    go({ feint: 2 }); advanceTo(S, a.due);
    const truth = S.truths.find((t) => t.type === 'raid');
    if (!truth) { seen++; assert.equal(v.villages[0].burnt.by, 0); assert.equal(pactsBetween(S, 0, 1).length, 0); continue; }
    fooled++;
    assert.equal(truth.by, 0);
    assert.equal(S.players[0].honour, honour);
    assert.equal(pactsBetween(S, 0, 1).length, 1, 'the victim does not know that the peace is broken');
    assert.ok(grudge(S.players[1], 2) > 20 && !grudge(S.players[1], 0));
    // Nothing that reaches another screen may name the raider.
    const news = S.log.filter((l) => l.type === 'raid');
    assert.ok(news.length === 1 && !news[0].text.includes('House0') && news[0].pid === 2);
    assert.equal(publicView(S).provinces[v.id].burnt[0].by, 2);
    for (const pid of [1, 2]) assert.ok(privateView(S, pid).inbox.every((i) => !i.text.includes('House0')));
    assert.ok(!JSON.stringify(privateView(S, 1).mysteries).includes('House0'));
    // The brand on the horse is the last thing to be found.
    truth.found = 3;
    act(S, 1, { type: 'accuse', truth: truth.id, pid: 0 });
    assert.ok(S.players[0].honour < honour && grudge(S.players[1], 0) > 20);
  }
  assert.ok(fooled > 15 && seen > 0, `${fooled} fooled, ${seen} seen through`);
});

test('nobody raids a friend who took the land on the way', () => {
  const { S, a, v, go } = game();
  go();
  v.owner = 2; addPact(S, 0, 2, 'alliance');
  advanceTo(S, a.due);
  assert.equal(standing(v).length, v.villages.length);
  assert.equal(a.target, S.players[0].home);
});

test('saves without villages get them from their land, and the old island has none', () => {
  const S = createGame({ seed: 7, players: people, land }), was = structuredClone(S.provinces);
  for (const v of S.provinces) delete v.villages;
  advanceTo(S, S.seasonMs); // still plays
  for (const p of [0, 1]) privateView(S, p);
  assert.deepEqual(publicView(S).provinces[0].burnt, []);
  settleVillages(S, land);
  assert.deepEqual(S.provinces.map((v) => v.villages), was.map((v) => v.villages));
  const old = createGame({ seed: 7, players: people }), x = old.armies[0], to = old.provinces[old.provinces[x.loc].adj[0]];
  assert.throws(() => act(old, x.owner, { type: 'march', army: x.id, target: to.id, raid: 0 }), /no such village/);
});
