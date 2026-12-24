import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWorld, findPath } from '../shared/world.js';
import { pad, SHAPES, N, xOf, zOf } from '../shared/geography.js';
import { growLand } from '../public/table/land.js';
import { packLand, unpackLand, worldFrom } from '../shared/land.js';
import { createGame, COLORS } from '../engine/game.js';

test('a diagonal province boundary stays smooth between ownership cells', () => {
  const main = new Uint8Array(N).fill(1);
  const own = main.map((_, c) => xOf(c) > zOf(c) ? 1 : 0);
  const { locate } = worldFrom({ provinces: [] }, { main, own });
  for (let z = -2; z <= 2; z += 0.05) {
    const x = z + 0.5;
    assert.equal(locate(x - 0.05, z).id, 0);
    assert.equal(locate(x + 0.05, z).id, 1);
    assert.ok(locate(x, z).edge < 0.025);
  }
});

test('engine and both displays reproduce the same terrain-first layout', () => {
  const seed = 53, n = 4; // A narrow Inner Sea layout that used to fail to find four valid homes.
  const players = COLORS.slice(0, n).map((color, i) => ({ name: 'P' + i, house: 'H' + i, color, emblem: i }));
  const a = makeWorld(seed, n);
  const data = JSON.parse(JSON.stringify(packLand(a)));
  const b = unpackLand(data);
  const game = createGame({ seed: 777, players, land: data });
  assert.equal(game.landSeed, seed);
  assert.throws(() => createGame({ seed, players: players.slice(1), land: data }), /different number/);
  assert.deepEqual(a.grids, b.grids);
  for (let x = -95; x <= 95; x += 3.25) for (let z = -95; z <= 95; z += 4.5) {
    assert.deepEqual(a.locate(x, z), b.locate(x, z));
    assert.equal(a.coast(x, z), b.coast(x, z));
    assert.equal(a.elevation(x, z), b.elevation(x, z));
    assert.equal(a.isLake(x, z), b.isLake(x, z));
  }
  assert.deepEqual(a.roads, b.roads);
  assert.deepEqual(a.rivers, b.rivers);
  assert.ok(a.villages.length > 0);
  assert.deepEqual(a.villages, b.villages);
  assert.deepEqual(unpackLand({ ...data, villages: undefined }).villages, [], 'maps from before there were villages still open');
  assert.deepEqual(b.provinces, data.provinces);
  for (const p of game.provinces) {
    const town = a.provinces[p.id];
    for (const k of ['x', 'z', 'kind', 'homeOf', 'biome', 'resource', 'name', 'adj']) assert.deepEqual(town[k], p[k]);
  }
});

test('every supported shape has dry, distinct foundations and routes across real borders', () => {
  for (const [shape, { fits }] of Object.entries(SHAPES)) for (const n of fits) {
    const w = makeWorld(121, n, shape), P = w.provinces;
    const label = shape + ' with ' + n + ' players';
    assert.equal(w.shape, shape);
    assert.equal(P[0].kind, 'capital');
    assert.equal(new Set(w.regions).size, n);
    assert.equal(new Set(P.map((p) => p.name)).size, P.length);
    assert.ok(P.length <= 20);
    for (const p of P) {
      if (p.kind === 'home') {
        assert.equal(findPath(P, p.id, 0).length, 2, label);
        assert.ok(p.adj.every((id) => P[id].kind === 'wild'));
      }
      for (let i = 0; i < 32; i++) {
        const x = p.x + pad(p) * Math.cos(i * Math.PI / 16);
        const z = p.z + pad(p) * Math.sin(i * Math.PI / 16);
        assert.ok(w.coast(x, z) > 0, label);
        assert.equal(w.locate(x, z).id, p.id, label);
      }
      for (const q of p.adj) {
        assert.ok(P[q].adj.includes(p.id));
        assert.equal(w.roads.filter(({ a, b }) => (a === p.id && b === q) || (b === p.id && a === q)).length, 1);
      }
    }
    for (const { a, b, points } of w.roads) {
      assert.deepEqual(points[0], [P[a].x, P[a].z]);
      assert.deepEqual(points.at(-1), [P[b].x, P[b].z]);
      let last = a, crossings = 0;
      for (const [i, [x, z]] of points.entries()) {
        assert.ok(w.coast(x, z) > 0, label);
        if (i) assert.ok(Math.hypot(x - points[i - 1][0], z - points[i - 1][1]) < 2, label);
        const id = w.locate(x, z).id;
        if (last !== id) crossings++;
        last = id;
      }
      assert.equal(crossings, 1, label);
    }
    const names = new Set();
    for (const v of w.villages) {
      assert.ok(w.coast(v.x, v.z) > 0.8, label + ': a village in the water');
      assert.equal(w.locate(v.x, v.z).id, v.province, label);
      assert.ok(P.every((p) => Math.hypot(p.x - v.x, p.z - v.z) > pad(p) + 2.3), label + ': a village inside a town');
      assert.ok(w.villages.every((u) => u === v || Math.hypot(u.x - v.x, u.z - v.z) > 5.4), label + ': villages on top of each other');
      assert.ok(v.name !== 'Nowhere' && !names.has(v.name), label);
      names.add(v.name);
      // The track starts here and ends on a road.
      const [x, z] = v.track.at(-1);
      assert.deepEqual(v.track[0], [v.x, v.z]);
      assert.ok(w.roads.some((r) => r.points.some(([a, b]) => Math.hypot(a - x, b - z) < 1.6)), label + ': a track leads nowhere');
    }
    assert.ok(P.every((p) => w.villages.some((v) => v.province === p.id)), label + ': a territory without villages');
    assert.ok(w.rivers.length);
    for (const line of w.rivers) {
      const [x, z] = line.at(-1);
      assert.ok(w.coast(x, z) <= 0 || w.rivers.some((other) =>
        other !== line && other.some(([u, v]) => u === x && v === z)), label);
      for (let i = 1; i < line.length; i++) assert.ok(line[i][2] >= line[i - 1][2], label);
    }
  }
});

test('3D terrain follows shared roads, river channels, settlement pads and the open shipping lane', async () => {
  const world = unpackLand(packLand(makeWorld(53, 4))), land = await growLand(world);
  assert.ok(land.H.every(Number.isFinite));
  for (const p of world.provinces) {
    const y = land.height(p.x, p.z);
    assert.ok(y > 2);
    for (let i = 0; i < 16; i++) {
      const x = p.x + (pad(p) - 0.5) * Math.cos(i * Math.PI / 8);
      const z = p.z + (pad(p) - 0.5) * Math.sin(i * Math.PI / 8);
      assert.ok(Math.abs(land.height(x, z) - y) < 0.01);
      assert.equal(land.sample('river', x, z), 0);
    }
  }
  for (const { points } of world.roads) for (const [x, z] of points) {
    assert.ok(land.height(x, z) > 0);
    assert.ok(land.sample('road', x, z) > 0.1);
  }
  for (const v of world.villages) {
    const y = land.height(v.x, v.z);
    assert.ok(y > 0.5);
    for (let i = 0; i < 8; i++) assert.ok(Math.abs(land.height(v.x + 1.2 * Math.cos(i), v.z + 1.2 * Math.sin(i)) - y) < 0.25);
  }
  assert.ok(land.H.every((y) => y < 7), 'no mountain towers over the castles');
  for (const line of world.rivers) for (const [x, z] of line) {
    if (world.coast(x, z) > 1) assert.ok(land.sample('river', x, z) > 0.25);
  }
  assert.ok(land.bridges.length);
  for (const b of land.bridges) assert.ok(b.length > 0 && b.y0 > 0 && b.y1 > 0);
  for (let i = 0; i < 360; i++) assert.ok(land.height(91 * Math.cos(i), 91 * Math.sin(i)) < 0);
});
