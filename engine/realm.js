// Grows a new land from a seed and the number of lords. No drawing here, and no game rules.
// Order: shape, coast, heights, rivers, territories, capital and homes, regions and names, roads, villages.
// It takes a moment, so the server runs it in the background (server/land.js).
//
// The land lies on a grid of GW x GH cells, kept row by row in flat arrays. A cell `c` is a place in those arrays.
//   L      about how far from the coast, in map units: above 0 on land, 0 or less in water
//   E      height, 0 to 1
//   main   1 on the big land where the game is played, 0 on islets and water
//   own    the territory a cell belongs to
// `coastline` keeps a strip of sea along the edge of the board, so a cell on land always has all its neighbours.
import { mulberry, makeNoise } from '../shared/world.js';
import { W, H, GW, GH, CELL, Heap, cellOf } from '../shared/land.js';

const N = GW * GH;
const TAU = Math.PI * 2;
// The middle of each cell, in map units.
const X = Float64Array.from({ length: N }, (_, c) => ((c % GW) + 0.5) * CELL);
const Y = Float64Array.from({ length: N }, (_, c) => (Math.floor(c / GW) + 0.5) * CELL);
const span = (list) => Math.max(...list) - Math.min(...list);


// The one that scores best. Each is scored once, so the score may roll dice.
const most = (list, score) => list.map((x) => [x, score(x)]).reduce((a, b) => (b[1] > a[1] ? b : a))[0];

function shuffle(list, r) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}

const smooth = (from, to, x) => {
  const t = Math.max(0, Math.min(1, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

const apart = (x1, y1, x2, y2) => Math.sqrt((x1 - x2) ** 2 + (y1 - y2) ** 2);

// How far a point is from the line between two others.
const lineDist = (x, y, x1, y1, x2, y2) => {
  const dx = x2 - x1, dy = y2 - y1, long = dx * dx + dy * dy;
  const t = long ? Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / long)) : 0;
  return apart(x, y, x1 + dx * t, y1 + dy * t);
};

// ---------------------------------------------------------------- shapes
// A shape is a set of bones [x1, y1, x2, y2, radius] with land around them, and `bites` the sea takes out of it.
// `fits` says for how many lords it works.

const chain = (points, radius) => points.slice(1).map(([x, y], i) => [...points[i], x, y, radius()]);

const arc = (from, turn, rx, ry, count) => Array.from({ length: count }, (_, i) => {
  const a = from + (turn * i) / (count - 1);
  return [800 + Math.cos(a) * rx, 450 + Math.sin(a) * ry];
});

export const SHAPES = {
  long: {
    name: 'The Long Land', fits: [2, 3, 4],
    make(r) {
      const side = r() < 0.5 ? 1 : -1, sway = 70 + r() * 90;
      const y = (x) => 450 + side * Math.sin((x - 250) / 1100 * Math.PI * (1.3 + r() * 0.1)) * sway;
      return { land: chain([250, 470, 690, 910, 1130, 1350].map((x) => [x, y(x)]), () => 135 + r() * 62) };
    },
  },
  horseshoe: {
    name: 'The Horseshoe', fits: [2, 3],
    make(r, n) {
      const open = [Math.PI / 2, -Math.PI / 2, 0, Math.PI][Math.floor(r() * 4)], gap = 1.5 + r() * 0.5;
      return { land: chain(arc(open + gap / 2, TAU - gap, 470, 235, 12), () => 112 + n * 6 + r() * 30) };
    },
  },
  twins: {
    name: 'The Twin Lands', fits: [2, 4, 5],
    make(r) {
      const tilt = (r() - 0.5) * 200;
      return { land: [
        [420, 450 - tilt, 540, 400 - tilt, 225 + r() * 30],
        [1070, 470 + tilt, 1190, 450 + tilt, 225 + r() * 30],
        [540, 430 - tilt, 1070, 460 + tilt, 92 + r() * 24], // the neck
      ] };
    },
  },
  star: {
    name: 'The Broken Star', fits: [3, 4, 5],
    make(r, n) {
      const turn = r() * 7, arms = Math.max(4, n), land = [[720, 450, 880, 450, 175]];
      for (let i = 0; i < arms; i++) {
        const a = turn + (i / arms) * Math.PI * 2 + (r() - 0.5) * 0.3, reach = 0.9 + r() * 0.2;
        land.push([
          800 + Math.cos(a) * 170, 450 + Math.sin(a) * 100,
          800 + Math.cos(a) * 560 * reach, 450 + Math.sin(a) * 285 * reach, 108 + r() * 26,
        ]);
      }
      return { land };
    },
  },
  bitten: {
    name: 'The Torn Coast', fits: [2, 3, 4, 5],
    make(r) {
      const land = [[520, 450 + (r() - 0.5) * 120, 1080, 450 + (r() - 0.5) * 120, 318]], bites = [];
      const turn = r() * 7, count = 4 + Math.floor(r() * 2);
      for (let i = 0; i < count; i++) {
        const a = turn + (i / count) * Math.PI * 2 + (r() - 0.5) * 0.5, deep = 0.42 + r() * 0.18;
        bites.push([
          800 + Math.cos(a) * 850, 450 + Math.sin(a) * 520,
          800 + Math.cos(a) * 850 * deep, 450 + Math.sin(a) * 520 * deep, 34 + r() * 40,
        ]);
      }
      return { land, bites };
    },
  },
  innersea: {
    name: 'The Inner Sea', fits: [4],
    make: (r) => ({ land: chain(arc(r() * 7, TAU, 480, 235, 15), () => 128 + r() * 34) }),
  },
};

// How many territories there are, and how much bigger the land is, for each number of lords.
export const COUNT = { 2: 11, 3: 13, 4: 15, 5: 18 };
const ROOM = { 2: 0.86, 3: 0.93, 4: 1, 5: 1.05 };

// `shape` is only for trying one out. Left empty, the seed picks one that suits the number of lords.
export function growRealm(seed, n, shape) {
  const fits = Object.keys(SHAPES).filter((k) => SHAPES[k].fits.includes(n));
  shape ??= fits[Math.floor(mulberry(seed ^ 0x5bd1)() * fits.length)];
  let best = null;
  for (let i = 0; i < 6; i++) {
    const land = attempt(seed * 31 + i * 7919, n, shape);
    if (land && (!best || land.fair.score > best.fair.score)) best = land;
    if (land?.fair.ok) break;
  }
  return best && { seed, ...furnish(best) }; // growing this seed again gives this very land
}

function attempt(seed, n, shape) {
  const r = mulberry(seed);
  const noise = [0x11, 0x22, 0x33].map((k) => makeNoise(seed ^ k));
  const L = coastline(outline(shape, n, r), noise);
  const { main, lake, cells } = sortWater(L);
  if (cells.length < N * 0.24) return null; // too little land left to play on
  const E = heights(L, ranges(L, cells, n, r), noise[2]);
  const { flow, rivers, wide } = runRivers(L, E, noise[0]);
  const ground = { r, noise, L, E, main, cells, flow, wide, rough: roughness(L, E, wide, noise) };
  const plan = divide(ground, n);
  return plan && { n, shape, title: SHAPES[shape].name, ...plan, L, E, main, lake, rivers, ground };
}

// ---------------------------------------------------------------- coast

function outline(shape, n, r) {
  const { land, bites = [] } = SHAPES[shape].make(r, n);
  for (const bone of land) bone[4] *= ROOM[n];
  // Islets off the coast.
  for (let i = 0, count = 2 + r() * 4; i < count; i++) {
    const a = r() * 7;
    const x = 800 + Math.cos(a) * (560 + r() * 160), y = 450 + Math.sin(a) * (300 + r() * 90);
    land.push([x, y, x + (r() - 0.5) * 60, y + (r() - 0.5) * 60, 16 + r() * 24]);
  }
  // Lakes.
  for (let i = 0, count = r() * 3; i < count; i++) {
    const [x1, y1, x2, y2] = land[Math.floor(r() * Math.min(land.length, 6))], t = r();
    const x = x1 + (x2 - x1) * t, y = y1 + (y2 - y1) * t;
    bites.push([x, y, x + (r() - 0.5) * 50, y + (r() - 0.5) * 30, 13 + r() * 12]);
  }
  return { land, bites };
}

function coastline({ land, bites }, [bend, crumble]) {
  const L = new Float32Array(N);
  for (let c = 0; c < N; c++) {
    const x0 = X[c], y0 = Y[c];
    // Bend the straight bones, then make the coast crumble, in large pieces and in small ones.
    const x = x0 + bend(x0 * 0.0052, y0 * 0.0052) * 62 + bend(x0 * 0.017 + 9, y0 * 0.017) * 19;
    const y = y0 + bend(x0 * 0.0052 + 60, y0 * 0.0052 + 4) * 62 + bend(x0 * 0.017, y0 * 0.017 + 30) * 19;
    let d = -999;
    for (const b of land) d = Math.max(d, b[4] - lineDist(x, y, b[0], b[1], b[2], b[3]));
    d += crumble(x0 * 0.011, y0 * 0.011) * 26 + crumble(x0 * 0.03, y0 * 0.03) * 13 + crumble(x0 * 0.075, y0 * 0.075) * 6;
    for (const b of bites) d = Math.min(d, lineDist(x, y, b[0], b[1], b[2], b[3]) - b[4]);
    // Always some sea along the edge of the board.
    const edge = Math.min(x0, W - x0, y0, H - y0) - 46 + crumble(x0 * 0.02 + 5, y0 * 0.02) * 16;
    L[c] = Math.min(d, edge);
  }
  return L;
}

// Every separate piece of land and water.
function pieces(L) {
  const id = new Int32Array(N).fill(-1), list = [];
  for (let start = 0; start < N; start++) {
    if (id[start] !== -1) continue;
    const wet = L[start] <= 0, cells = [start], me = list.length;
    id[start] = me;
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i], x = c % GW;
      for (const d of [x > 0 ? c - 1 : -1, x < GW - 1 ? c + 1 : -1, c - GW, c + GW]) {
        if (d >= 0 && d < N && id[d] === -1 && (L[d] <= 0) === wet) { id[d] = me; cells.push(d); }
      }
    }
    list.push({ wet, cells });
  }
  return { id, list };
}

// Finds the big land and the lakes. Specks of land and puddles are removed from L.
function sortWater(L) {
  const { id, list } = pieces(L), sea = list[id[0]];
  const main = new Uint8Array(N), lake = new Uint8Array(N);
  const big = list.filter((p) => !p.wet).sort((a, b) => b.cells.length - a.cells.length)[0];
  for (const c of big.cells) main[c] = 1;
  for (const p of list) if (p.wet && p !== sea && p.cells.length >= 12 && p.cells.length < 1500) for (const c of p.cells) lake[c] = 1;
  for (const p of list) {
    if (p.cells.length >= (p.wet ? 12 : 14)) continue;
    // Too small to see: it becomes part of what lies around it.
    const near = p.cells.flatMap((c) => [c - 1, c + 1, c - GW, c + GW]).find((c) => id[c] !== id[p.cells[0]]);
    for (const c of p.cells) { L[c] = p.wet ? 3 : -3; main[c] = main[near]; lake[c] = lake[near]; }
  }
  return { main, lake, cells: big.cells };
}

// ---------------------------------------------------------------- mountains and rivers

// Mountain ranges: start somewhere inland and walk both ways, turning slowly.
function ranges(L, cells, n, r) {
  const list = [], inland = cells.filter((c) => L[c] > 62);
  for (let i = 0; i < 1 + Math.floor(r() * 2) + (n > 3 ? 1 : 0) && inland.length; i++) {
    const start = inland[Math.floor(r() * inland.length)], heading = r() * 7, line = [[X[start], Y[start]]];
    for (const back of [false, true]) {
      let x = X[start], y = Y[start], h = heading + (back ? Math.PI : 0);
      for (let s = 0; s < 4 + r() * 4; s++) {
        h += (r() - 0.5) * 0.7;
        x += Math.cos(h) * 42; y += Math.sin(h) * 42;
        if (x < 0 || y < 0 || x >= W || y >= H || L[cellOf(x, y)] < 26) break;
        if (back) line.unshift([x, y]); else line.push([x, y]);
      }
    }
    if (line.length > 3) list.push(line);
  }
  return list;
}

function heights(L, ridges, noise) {
  const E = new Float32Array(N);
  for (let c = 0; c < N; c++) {
    if (L[c] <= 0) { E[c] = Math.max(-1, L[c] / 130); continue; }
    const x = X[c], y = Y[c];
    const bentX = x + noise(x * 0.02, y * 0.02) * 16, bentY = y + noise(x * 0.02 + 8, y * 0.02) * 16;
    let d = 1e9; // to the nearest ridge
    for (const line of ridges) for (let i = 1; i < line.length; i++) {
      const from = line[i - 1], to = line[i];
      d = Math.min(d, lineDist(bentX, bentY, from[0], from[1], to[0], to[1]));
    }
    const hills = Math.max(0, noise(x * 0.0085 + 20, y * 0.0085)) * 0.3;
    const peaks = 0.72 * Math.exp(-((d / 17) ** 2)) * (0.72 + 0.5 * Math.abs(noise(x * 0.04, y * 0.04)));
    const slopes = 0.16 * Math.exp(-((d / 42) ** 2));
    const rise = 0.06 + 0.2 * smooth(0, 130, L[c]);
    E[c] = Math.min(1, rise + (hills + peaks + slopes) * smooth(4, 48, L[c]) + noise(x * 0.05, y * 0.05) * 0.02);
  }
  return E;
}

const STREAM = 170, WIDE = 420; // how much water makes a stream worth drawing, and one that is hard to cross

// Let water find the sea from every point, then keep the big streams.
function runRivers(L, E, noise) {
  // Climb from the coast, lowest ground first. Each cell drains to the one it was reached from.
  const level = Float32Array.from(E), down = new Int32Array(N).fill(-1), seen = new Uint8Array(N);
  const order = [], heap = new Heap();
  for (let c = 0; c < N; c++) {
    if (L[c] > 0) continue;
    seen[c] = 1;
    if ([c - 1, c + 1, c - GW, c + GW].some((d) => L[d] > 0)) heap.push(level[c], c);
  }
  while (heap.size) {
    const c = heap.pop();
    if (L[c] > 0) order.push(c);
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const d = c + j * GW + i;
      if (seen[d]) continue;
      seen[d] = 1; down[d] = c;
      level[d] = Math.max(level[d] + (i && j ? 0.0005 : 0), level[c] + 0.0004);
      heap.push(level[d], d);
    }
  }
  // More rain falls on high ground.
  const flow = new Float32Array(N), fed = new Uint8Array(N);
  for (let i = order.length - 1; i >= 0; i--) {
    const c = order[i];
    flow[c] += 0.6 + E[c] * 1.7;
    flow[down[c]] += flow[c];
    if (flow[c] >= STREAM) fed[down[c]] = 1;
  }
  // Follow every stream from its spring to the sea, or to the river it joins. The highest come first.
  const springs = order.filter((c) => flow[c] >= STREAM && !fed[c]).sort((a, b) => level[b] - level[a]);
  const rivers = [], taken = new Uint8Array(N), wide = new Uint8Array(N);
  for (const spring of springs) {
    const points = [];
    for (let c = spring; ; c = down[c]) {
      const x = X[c], y = Y[c];
      points.push([x + noise(x * 0.03, y * 0.03) * 9, y + noise(x * 0.03 + 7, y * 0.03) * 9, flow[c]]);
      if (taken[c] || L[c] <= 0) break;
      taken[c] = 1;
      if (flow[c] > WIDE) wide[c] = 1;
    }
    if (points.length > 9) rivers.push(points);
  }
  return { flow, rivers, wide };
}

// ---------------------------------------------------------------- travel

// What it costs to enter each cell. Mountains and wide rivers are hard, so borders and roads follow them.
function roughness(L, E, wide, [bend, crumble]) {
  const rough = new Float32Array(N);
  for (let c = 0; c < N; c++) {
    if (L[c] <= 0) { rough[c] = 7; continue; }
    const x = X[c], y = Y[c];
    const whim = Math.max(-0.75, crumble(x * 0.022, y * 0.022) * 1.5 + bend(x * 0.07, y * 0.07) * 0.9);
    rough[c] = 1 + 9 * Math.max(0, E[c] - 0.42) + (wide[c] ? 3.2 : 0) + whim;
  }
  return rough;
}

// Spreads out from the starting cells, always the cheapest step first. `price` is the cost of entering each cell.
// Gives which start reached a cell first, and the cell it was entered from. A `step` of 2 looks at every second cell.
function spread(starts, price, step = 1, arrived = () => false) {
  const own = new Int16Array(N).fill(-1), from = new Int32Array(N).fill(-1);
  const dist = new Float64Array(N).fill(1e9), heap = new Heap();
  starts.forEach((c, i) => { dist[c] = 0; own[c] = i; heap.push(0, c); });
  while (heap.size) {
    const c = heap.pop(), soFar = heap.top;
    if (soFar > dist[c]) continue; // a cheaper way was found meanwhile
    if (arrived(c)) break;
    const col = c % GW, row = (c / GW) | 0;
    for (let j = -step; j <= step; j += step) for (let i = -step; i <= step; i += step) {
      if ((!i && !j) || col + i < 0 || col + i >= GW || row + j < 0 || row + j >= GH) continue;
      const d = c + j * GW + i, total = soFar + (i && j ? 1.414 : 1) * step * price[d];
      if (total < dist[d]) { dist[d] = total; own[d] = own[c]; from[d] = c; heap.push(total, d); }
    }
  }
  return { own, from };
}

// ---------------------------------------------------------------- territories

// Divides the land until everybody has an equal chance, or gives the best try.
function divide(ground, n) {
  const { main, cells, L, rough } = ground;
  // Every fourth cell is enough to find places for towns, and every second one to judge them.
  ground.coarse = cells.filter((c) => !(c % GW % 4) && !(((c / GW) | 0) % 4) && L[c] > 12);
  ground.inside = rough.map((cost, c) => (main[c] ? cost : Infinity));
  let best = null, spare = null;
  for (let i = 0; i < 24; i++) {
    const sites = scatter(ground, COUNT[n]);
    const quick = survey(ground, sites, 2), seats = quick && seat(quick.P, n);
    if (!seats) continue;
    if (!spare || seats.score > spare.score) spare = { score: seats.score, sites };
    if (!seats.ok) continue;
    const plan = settleOn(ground, sites, n);
    if (plan && (!best || plan.fair.score > best.fair.score)) best = plan;
    if (plan?.fair.ok) return plan;
  }
  return best ?? (spare && settleOn(ground, spare.sites, n));
}

// Places for the towns: far apart, then moved to the middle of their territory, away from peaks and coast.
function scatter(ground, count) {
  const { r, L, E, coarse, inside } = ground;
  const sites = [coarse[Math.floor(r() * coarse.length)]];
  const alone = new Float64Array(coarse.length).fill(1e9); // how far each spot is from the nearest town
  while (sites.length < count) {
    const last = sites.at(-1);
    let best = -1, far = -1;
    for (let i = 0; i < coarse.length; i++) {
      const c = coarse[i];
      alone[i] = Math.min(alone[i], apart(X[c], Y[c], X[last], Y[last]));
      const d = alone[i] * (0.85 + r() * 0.3);
      if (d > far) { far = d; best = c; }
    }
    sites.push(best);
  }
  for (let round = 0; round < 4; round++) {
    const { own } = spread(sites, inside, 4);
    const sumX = new Float64Array(count), sumY = new Float64Array(count), size = new Float64Array(count);
    for (const c of coarse) if (own[c] >= 0) { sumX[own[c]] += X[c]; sumY[own[c]] += Y[c]; size[own[c]]++; }
    const near = new Float64Array(count).fill(1e9), better = [...sites];
    for (const c of coarse) {
      const o = own[c];
      if (o < 0) continue;
      const off = apart(X[c], Y[c], sumX[o] / size[o], sumY[o] / size[o]);
      const d = off + Math.max(0, E[c] - 0.42) * 160 + Math.max(0, 40 - L[c]) * 0.8;
      if (d < near[o]) { near[o] = d; better[o] = c; }
    }
    sites.splice(0, count, ...better);
  }
  return sites;
}

// Grows the territories around their towns, and sees what is in them and who touches whom.
function survey({ main, L, E, wide, rough, inside }, sites, step) {
  const { own } = spread(sites, step === 1 ? rough : inside, step), count = sites.length;
  const P = sites.map((c, id) => ({ id, x: X[c], y: Y[c], cell: c, size: 0, high: 0, shore: 0, wet: 0, adj: [] }));
  const touch = new Uint16Array(count * count);
  for (let y = 0; y < GH; y += step) for (let x = 0; x < GW; x += step) {
    const c = y * GW + x;
    if (!main[c] || L[c] <= 0 || own[c] < 0) continue;
    const p = P[own[c]];
    p.size++; p.high += E[c];
    if (L[c] < 14) p.shore++;
    if (wide[c]) p.wet++;
    for (const d of [c + step, c + GW * step]) {
      if (d >= N || own[d] < 0 || !main[d] || L[d] <= 0 || own[d] === own[c]) continue;
      touch[Math.min(own[c], own[d]) * count + Math.max(own[c], own[d])]++;
    }
  }
  // A border shorter than this is only a corner. Nobody could tell that the two are neighbours.
  touch.forEach((long, k) => {
    if (long * step < 7) return;
    const a = (k / count) | 0, b = k % count;
    P[a].adj.push(b); P[b].adj.push(a);
  });
  return P.every((p) => p.adj.length) ? { own, P } : null;
}

// Works out a division in full: borders, seats and regions.
function settleOn(ground, sites, n) {
  const full = survey(ground, sites, 1), seats = full && seat(full.P, n);
  if (!seats) return null;
  // The capital first, then the homes: the game relies on it.
  const { own, P } = full, place = [];
  seats.order.forEach((old, id) => { place[old] = id; });
  const provinces = seats.order.map((old, id) => ({
    ...P[old], id, adj: P[old].adj.map((a) => place[a]).sort((a, b) => a - b),
    kind: id === 0 ? 'capital' : id <= n ? 'home' : 'wild', homeOf: id > 0 && id <= n ? id - 1 : null,
  }));
  for (let c = 0; c < N; c++) own[c] = place[own[c]];
  nameRegions(provinces, n, ground.r);
  const fair = fairness(provinces);
  return { provinces, own, fair: { ...fair, score: seats.score - (fair.why.includes('strong and weak homes') ? 4 : 0), ok: !fair.why.length } };
}

// ---------------------------------------------------------------- capital and homes

// Marches between all territories.
function hops(P) {
  return P.map((start) => {
    const d = new Array(P.length).fill(99), queue = [start.id];
    d[start.id] = 0;
    for (const c of queue) for (const a of P[c].adj) if (d[a] === 99) { d[a] = d[c] + 1; queue.push(a); }
    return d;
  });
}

// Every way to pick n of these, no two of them neighbours.
function* choose(list, n, D, from = 0, got = []) {
  if (got.length === n) { yield got; return; }
  for (let i = from; i <= list.length - (n - got.length); i++) {
    if (got.every((g) => D[g][list[i]] > 1)) yield* choose(list, n, D, i + 1, [...got, list[i]]);
  }
}

// What makes a home lucky, in parts of a fair share of the wins. Measured over 60,000 games between computer lords.
// Regions are not equally strong. A good place is far from the other lords, shares no neighbours with them, has little
// land beyond its neighbours for others to come through, more than one way to the capital, and grain next door.
const STRENGTH = { highlands: -0.33, deepwood: -0.13, coast: 0, riverlands: 0.15, marches: 0.32 };
const FAR = 0.28, SHARED = -0.14, BEYOND = -0.1, WAY = 0.09, GRAIN = 0.14;
const EVEN = 0.3; // the most that the luckiest home may have over the unluckiest

// How good the place of each home is, whatever its region. Grain counts once it is known where it grows.
function places(P, D, capital, homes) {
  return homes.map((h) => {
    const others = homes.filter((o) => o !== h), wild = P.filter((p) => p.id !== capital && !homes.includes(p.id));
    const near = wild.filter((p) => D[h][p.id] === 1);
    return FAR * others.reduce((sum, o) => sum + D[h][o], 0) / others.length
      + SHARED * near.filter((p) => others.some((o) => D[o][p.id] === 1)).length
      + BEYOND * wild.filter((p) => D[h][p.id] === 2).length
      + WAY * near.filter((p) => D[capital][p.id] === 1).length
      + GRAIN * near.filter((p) => p.resource === 'grain').length;
  });
}

// The most even result when the weakest region gets the best place, and so on.
const HANDS = [[]];
for (const s of Object.values(STRENGTH).sort((a, b) => b - a)) HANDS.push(...HANDS.map((hand) => [...hand, s]));
function evenness(place) {
  const sorted = [...place].sort((a, b) => a - b);
  return Math.min(...HANDS.filter((hand) => hand.length === place.length).map((hand) => span(sorted.map((x, i) => x + hand[i]))));
}

// Does this division treat every lord alike? `why` says what is wrong with it.
//   gap    marches between the two closest homes
//   free   neighbours of each home that nobody holds yet
//   reach  territories each lord can get to before anybody else. Ties are shared
function judge(P, D, capital, homes) {
  const n = homes.length, reach = homes.map(() => 0);
  let gap = 99;
  homes.forEach((h, i) => { for (const other of homes.slice(i + 1)) gap = Math.min(gap, D[h][other]); });
  const free = homes.map((h) => P[h].adj.filter((a) => a !== capital && !homes.includes(a)).length);
  for (const v of P) {
    if (v.id === capital || homes.includes(v.id)) continue;
    const away = homes.map((h) => D[h][v.id]), first = Math.min(...away), tied = away.filter((d) => d === first).length;
    away.forEach((d, i) => { if (d === first) reach[i] += 1 / tied; });
  }
  const why = [
    span(reach) > 2.5 && 'land within reach',
    (span(free) > 2 || Math.min(...free) < 2) && 'free neighbours',
    gap < (n < 3 ? 3 : 2) && 'homes too close',
    P[capital].adj.length < (n < 4 ? 3 : 4) && 'capital too closed',
    Math.max(...D.flat()) > 7 && 'too long',
  ].filter(Boolean);
  return { gap, free, reach, why };
}

// The same judgement for a finished land, where the capital comes first and the homes after it.
// `luck` is how the homes differ once their regions are known.
export function fairness(P) {
  const homes = P.filter((p) => p.kind === 'home').map((p) => p.id), D = hops(P), fair = judge(P, D, 0, homes);
  const luck = places(P, D, 0, homes).map((x, i) => x + STRENGTH[P[homes[i]].biome]);
  if (span(luck) > EVEN) fair.why.push('strong and weak homes');
  return { ...fair, luck };
}

// Finds the capital and homes that treat everybody alike.
function seat(P, n) {
  const D = hops(P), all = P.map((p) => p.id);
  if (D[0].includes(99)) return null; // some land cannot be reached
  let best = null;
  for (const c of all) {
    const doors = P[c].adj.length;
    if (doors < 3) continue;
    // Every home is two marches from the capital, or the nearest lord wins too often.
    const list = all.filter((i) => D[c][i] === 2 && P[i].adj.length >= 2);
    if (list.length < n || list.length > 15) continue;
    for (const homes of choose(list, n, D)) {
      const uneven = evenness(places(P, D, c, homes));
      if (best && 20 - uneven * 10 <= best.score) continue; // cannot win any more, so skip the slow part
      const fair = judge(P, D, c, homes), size = homes.map((h) => P[h].size);
      if (uneven > EVEN) fair.why.push('strong and weak homes');
      const score = 10 - uneven * 10 - span(fair.reach) * 0.8 - span(fair.free) * 0.8 + Math.min(fair.gap, 3) * 1.6
        + Math.min(...fair.free) * 0.5 - (span(size) / Math.max(...size)) * 1.5 + Math.min(doors, 5) * 0.25 - fair.why.length * 4;
      if (!best || score > best.score) best = { score, ok: !fair.why.length, order: [c, ...homes, ...all.filter((i) => i !== c && !homes.includes(i))] };
    }
  }
  return best;
}

// ---------------------------------------------------------------- regions and names

const NAMES = {
  highlands: ['Carrowmoor', 'Grimfell', 'Stonewake', 'Harrowcrag', 'Dunmarrow', 'Ironhythe', 'Coldtarn', 'Skerrow', 'Wolfscar', 'Tarnhelm', 'Bleakrigg', 'Cairnhold'],
  riverlands: ['Amberford', 'Willowmere', 'Larkwater', 'Goldenlea', 'Sallowbridge', 'Merrowfield', 'Harvestholt', 'Osierham', 'Swanreach', 'Eelbrook', 'Barrowlea', 'Mallowford'],
  coast: ['Saltmere', 'Gullhaven', 'Wrackport', 'Tidewick', 'Pellharbour', 'Brineholm', 'Lanternquay', 'Kelpstrand', 'Sealwick', 'Grayshoal', 'Anchorfast', 'Mewstone'],
  deepwood: ['Thornholt', 'Ravenshade', 'Elderwyke', 'Mosswarden', 'Hollowoak', 'Briarfen', 'Duskhollow', 'Yewbarrow', 'Hartswood', 'Fernhelm', 'Crowsholt', 'Lindenmark'],
  marches: ['Redmarch', 'Spurhold', 'Windhallow', 'Horsefell', 'Banneret', 'Wardenreach', 'Ashsteppe', 'Lancefield', 'Bridlemoor', 'Greywarden', 'Saddlecombe', 'Hoofprint'],
};
const GOOD = { highlands: 'iron', riverlands: 'grain', coast: 'salt', deepwood: 'timber', marches: 'horses' };

// Gives each land the region that suits it: iron where it is high, salt by the sea.
function nameRegions(P, n, r) {
  const top = (k) => Math.max(...P.map((p) => p[k] / p.size)) || 1, tops = { high: top('high'), shore: top('shore'), wet: top('wet') };
  const share = (p, k) => p[k] / p.size / tops[k];
  const fit = {
    highlands: (p) => share(p, 'high') * 1.7 - 0.5,
    coast: (p) => (p.shore ? 0.25 : -3) + share(p, 'shore') * 1.2,
    riverlands: (p) => 0.25 + share(p, 'wet') * 0.9 - share(p, 'high') * 0.5,
    deepwood: () => 0.35 + r() * 0.5,
    marches: (p) => 0.3 + r() * 0.5 - share(p, 'wet') * 0.3,
  };
  const kinds = Object.keys(fit), homes = P.filter((p) => p.kind === 'home'), wild = P.filter((p) => p.kind === 'wild');

  // Every lord gets a different region: the way that suits the ground best, among those that are fair.
  const place = places(P, hops(P), 0, homes.map((p) => p.id));
  const suits = homes.map((p) => Object.fromEntries(kinds.map((k) => [k, fit[k](p) + r() * 0.35])));
  let best = null;
  const deal = (used) => {
    if (used.length < n) { for (const k of kinds) if (!used.includes(k)) deal([...used, k]); return; }
    const uneven = span(place.map((x, i) => x + STRENGTH[used[i]]));
    const score = used.reduce((sum, k, i) => sum + suits[i][k], 0) - (uneven > EVEN ? 100 * uneven : 0);
    if (!best || score > best.score) best = { score, used };
  };
  deal([]);
  const names = Object.fromEntries(Object.entries(NAMES).map(([k, list]) => [k, shuffle(list, r)]));
  homes.forEach((p, i) => { p.biome = best.used[i]; });
  P[0].biome = 'riverlands';

  // What nobody starts with must lie somewhere. The coast picks first, because not every land has one.
  const missing = kinds.filter((k) => !best.used.includes(k)).sort((a, b) => (b === 'coast') - (a === 'coast'));
  for (const k of missing) most(wild.filter((q) => !q.biome), fit[k]).biome = k;
  for (const p of wild) p.biome ??= most(kinds, (k) => fit[k](p) + r() * 0.6);

  let mines = 0;
  for (const p of P) {
    p.name = p.id ? names[p.biome].pop() ?? 'Farhold' : 'Kingsrest';
    p.resource = p.id ? GOOD[p.biome] : null;
    // Every second mine gives silver, as long as there is iron elsewhere.
    const spare = P.filter((q) => q.resource === 'iron').length > 1;
    if (p.kind === 'wild' && p.biome === 'highlands' && mines++ % 2 === 0 && spare) p.resource = 'silver';
  }
}

// ---------------------------------------------------------------- roads and villages

const REUSE = 0.5; // what an old road costs, against new ground

// Everything a land needs once its territories are settled.
function furnish({ ground, ...land }) {
  // On foot, bad ground is worse than it looks, and there is no way over water.
  const price = Float64Array.from(ground.rough, (cost, c) => (land.L[c] > 0 ? cost ** 1.5 : Infinity));
  const used = new Uint8Array(N);
  const roads = buildRoads(land.provinces, price, used);
  const villages = settle(land, ground);
  return { ...land, roads, villages, tracks: buildTracks(villages, price, used) };
}

// Joins the towns of all neighbours. An old road is cheaper than a new one, so roads share stretches instead of
// running side by side. Only the steps that no road takes yet are added, so one way between two towns may be made of
// several roads, but it never has a gap.
function buildRoads(P, base, used) {
  const price = Float64Array.from(base), roads = [], built = new Set();
  for (const p of P) {
    const goals = p.adj.filter((a) => a > p.id).map((a) => P[a].cell), left = new Set(goals);
    if (!goals.length) continue;
    const { from } = spread([p.cell], price, 1, (c) => left.delete(c) && !left.size);
    for (const goal of goals) {
      let road = null;
      for (let c = goal; c !== p.cell; c = from[c]) {
        const next = from[c], step = Math.min(c, next) * N + Math.max(c, next);
        if (built.has(step)) { road = null; continue; }
        built.add(step);
        if (!road) roads.push(road = [[X[c], Y[c]]]);
        road.push([X[next], Y[next]]);
        for (const d of [c, next]) if (!used[d]) { used[d] = 1; price[d] *= REUSE; }
      }
    }
  }
  return roads;
}

// The cheapest way from every village to a road, or to the track of another village.
function buildTracks(villages, price, used) {
  const onRoad = [];
  for (let c = 0; c < N; c++) if (used[c]) onRoad.push(c);
  const { from } = spread(onRoad, price);
  const tracks = [];
  for (const v of villages) {
    const points = [];
    let c = v.cell;
    for (; !used[c]; c = from[c]) { points.push([X[c], Y[c]]); used[c] = 1; }
    if (points.length) tracks.push([...points, [X[c], Y[c]]]);
  }
  return tracks;
}

const FERTILE = { riverlands: 1.45, coast: 1.1, marches: 0.85, deepwood: 0.75, highlands: 0.6 };
const BAY = [[8, 0], [-8, 0], [0, 8], [0, -8], [6, 6], [-6, 6], [6, -6], [-6, -6]].map(([x, y]) => y * GW + x);

// People settle where life is easier: by a stream, where two rivers meet, in a sheltered bay, on low ground.
function settle({ provinces: P, own, L, E, main }, { flow, noise, r }) {
  const spots = [];
  for (let c = 0; c < N; c++) {
    if (!main[c] || L[c] < 3 || E[c] > 0.5) continue;
    let stream = 0, wet = 0, sea = 0;
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {
      const d = c + j * GW + i;
      if (flow[d] >= STREAM) { stream = Math.max(stream, flow[d]); wet++; }
      if (L[d] <= 0) sea++;
    }
    const sheltered = sea && BAY.filter((d) => L[c + d] > 0).length > 4;
    const score = 1 + (stream ? 1.1 + Math.min(1, stream / 1500) : 0) + (wet > 9 ? 0.9 : 0)
      + (sea ? 0.5 + (sheltered ? 0.8 : 0) : 0) - Math.max(0, E[c] - 0.2) * 4
      + noise[1](X[c] * 0.02 + 40, Y[c] * 0.02) * 0.9;
    spots.push({ c, stream, sea, score: score + r() * 0.5 });
  }
  spots.sort((a, b) => b.score - a.score);

  const average = P.reduce((sum, p) => sum + p.size, 0) / P.length;
  const room = P.map((p) => Math.max(2, Math.min(8, Math.round((p.size / average) * FERTILE[p.biome] * 5))));
  const villages = [], names = new Set(P.map((p) => p.name));
  for (const { c, stream, sea, score } of spots) {
    const p = P[own[c]], x = X[c], y = Y[c];
    if (!room[p.id] || P.some((q) => apart(q.x, q.y, x, y) < 34) || villages.some((v) => apart(v.x, v.y, x, y) < 33)) continue;
    room[p.id]--;
    const kind = sea && !stream ? 'fishing' : E[c] > 0.36 ? 'mining' : stream ? 'mill'
      : p.biome === 'deepwood' ? 'logging' : p.biome === 'marches' ? 'herding' : 'farming';
    villages.push({ x, y, cell: c, province: p.id, kind, size: score > 3.4 ? 3 : score > 2.2 ? 2 : 1, name: villageName(kind, r, names) });
  }
  return villages;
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
  for (let i = 0; i < 40; i++) {
    const old = i > 12 ? pick(['Nether ', 'Upper ', 'Old ', 'Little ']) : ''; // two villages wanted the same name
    const name = old + pick(FIRST[kind]) + pick(LAST[kind]);
    if (!names.has(name)) { names.add(name); return name; }
  }
  return 'Nowhere';
}
