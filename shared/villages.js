// Villages between the towns: where people settle, what they live from, and the track that takes them to a road.
import { mulberry, makeNoise } from './noise.js';
import { GW, N, xOf, zOf, cell, pad, distanceField } from './geography.js';

const FERTILE = { riverlands: 1.45, coast: 1.1, marches: 0.9, deepwood: 0.8, highlands: 0.7 };
const APART = 7.5; // between two villages, in world units

// The distance to the nearest of these points, for every cell.
function awayFrom(lines) {
  const mark = new Uint8Array(N);
  for (const line of lines) for (const [x, z] of line) mark[cell(x, z)] = 1;
  return distanceField((c) => mark[c]);
}

// `from` leads every cell to its own town along the cheapest way. `own` holds the final province ids.
export function settle({ seed, provinces: P, rivers, roads }, { L, E, main, own }, from) {
  const r = mulberry(seed ^ 0x51a6e), noise = makeNoise(seed ^ 0x3c1);
  const wet = distanceField((c) => L[c] <= 0), stream = awayFrom(rivers), road = awayFrom(roads.map((q) => q.points));
  const border = distanceField((c) => main[c] && [c - 1, c + 1, c - GW, c + GW].some((d) => main[d] && own[d] !== own[c]));
  const spots = [];
  for (let c = 0; c < N; c++) {
    // Dry, low, off the road and the river, and clearly inside one territory.
    if (!main[c] || from[c] < 0 || wet[c] < 3.2 || L[c] < 14 || E[c] > 0.45 || stream[c] < 3.3 || road[c] < 2 || border[c] < 2.2) continue;
    const x = xOf(c), z = zOf(c);
    const town = Math.min(...P.map((p) => Math.hypot(p.x - x, p.z - z) - pad(p)));
    if (town < 2.4) continue;
    const score = 1 + (stream[c] < 5 ? 1.3 : 0) + (wet[c] < 5 ? 0.5 : 0) + (road[c] < 5 ? 0.6 : 0)
      - Math.max(0, E[c] - 0.2) * 4 + noise(x * 0.06, z * 0.06) * 0.8;
    // Tight spots are only for territories that have nothing better.
    const tight = town < 3.4 || border[c] < 3 || road[c] < 2.4 || E[c] > 0.4;
    spots.push({ c, x, z, score: score + r() * 0.8, tight });
  }
  spots.sort((a, b) => b.score - a.score);

  const size = P.map(() => 0);
  for (let c = 0; c < N; c++) if (main[c]) size[own[c]]++;
  const average = size.reduce((a, b) => a + b, 0) / P.length;
  const room = P.map((p) => Math.max(2, Math.min(6, Math.round((size[p.id] / average) * FERTILE[p.biome] * 3.6))));
  const names = new Set(P.map((p) => p.name)), villages = [];
  // By the sea there is a place to live everywhere, so leave some people inland.
  const boats = room.map((k) => Math.ceil(k * 0.4)), nobody = P.map(() => true);
  for (const last of [false, true]) for (const { c, x, z, score, tight } of spots) {
    const p = P[own[c]], coast = wet[c] < 5;
    if (last ? !nobody[p.id] : tight || !room[p.id] || (coast && !boats[p.id])) continue;
    if (villages.some((v) => Math.hypot(v.x - x, v.z - z) < (last ? 5.5 : APART))) continue;
    room[p.id]--; nobody[p.id] = false;
    if (coast) boats[p.id]--;
    const kind = coast ? 'fishing' : E[c] > 0.31 ? 'mining' : stream[c] < 5 ? 'mill'
      : p.biome === 'deepwood' ? 'logging' : p.biome === 'marches' ? 'herding' : 'farming';
    villages.push({ x, z, province: p.id, kind, size: score > 3.2 ? 3 : score > 2.2 ? 2 : 1, name: villageName(kind, r, names), track: track(c, from, road) });
  }
  return villages;
}

// Follows the way home until it meets a road.
function track(c, from, road) {
  const points = [];
  for (; c >= 0; c = from[c]) { points.push([xOf(c), zOf(c)]); if (road[c] < 0.5) break; }
  for (let pass = 0; pass < 4; pass++) for (let i = 1; i < points.length - 1; i++) {
    points[i] = points[i].map((v, j) => (points[i - 1][j] + v * 2 + points[i + 1][j]) / 4);
  }
  return points.map((p) => p.map((v) => Math.round(v * 100) / 100 + 0));
}

const FIRST = {
  fishing: ['Crab', 'Net', 'Eel', 'Gull', 'Sand', 'Shell', 'Oar', 'Herring', 'Kelp', 'Pebble'],
  mining: ['Pick', 'Slag', 'Cinder', 'Stone', 'Flint', 'Ore', 'Scree', 'Grey'],
  mill: ['Mill', 'Otter', 'Reed', 'Rush', 'Heron', 'Weir', 'Alder', 'Trout', 'Wash', 'Fen'],
  logging: ['Axe', 'Stump', 'Birch', 'Ash', 'Moss', 'Char', 'Elm', 'Fern'],
  herding: ['Hoof', 'Colt', 'Drover', 'Fold', 'Hay', 'Thistle', 'Lamb', 'Gorse'],
  farming: ['Barley', 'Plough', 'Rook', 'Oat', 'Hen', 'Apple', 'Clay', 'Bramble', 'Rye', 'Goose'],
};
const LAST = {
  fishing: ['wick', 'cove', 'strand', 'staithe', 'ness'],
  mining: ['delve', 'pit', 'cleugh', 'scar', 'by'],
  mill: ['ford', 'bridge', 'brook', 'mere', 'bourne'],
  logging: ['ley', 'hurst', 'shaw', 'holt', 'wood'],
  herding: ['garth', 'fold', 'down', 'croft', 'by'],
  farming: ['ton', 'ham', 'thorpe', 'stead', 'field'],
};

function villageName(kind, r, names) {
  const pick = (list) => list[Math.floor(r() * list.length)];
  for (let i = 0; i < 60; i++) {
    const old = i > 12 ? pick(['Nether ', 'Upper ', 'Old ', 'Little ']) : ''; // two villages wanted the same name
    const name = old + pick(FIRST[kind]) + pick(LAST[kind]);
    if (!names.has(name)) { names.add(name); return name; }
  }
  return 'Nowhere';
}
