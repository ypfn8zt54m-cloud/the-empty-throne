// Atlas shapes, coastline and relief adapted from new-map's engine/realm.js.
import { mulberry, makeNoise } from './noise.js';

// A cell is one world unit, or eight units in the original shape templates.
export const BOARD = 100;
const W = 1600, H = W, CELL = 8, SCALE = W / (2 * BOARD);
export const GW = W / CELL + 1, N = GW * GW;
const GH = GW, TAU = 2 * Math.PI;
export const xOf = (c) => c % GW - BOARD;
export const zOf = (c) => Math.floor(c / GW) - BOARD;
export const cell = (x, z) => Math.round(z + BOARD) * GW + Math.round(x + BOARD);
const X = Float32Array.from({ length: N }, (_, c) => (c % GW) * CELL);
const Y = Float32Array.from({ length: N }, (_, c) => Math.floor(c / GW) * CELL);
const cellOf = (x, y) => Math.round(y / CELL) * GW + Math.round(x / CELL);
export const pad = (p) => p.kind === 'capital' ? 9.5 : p.kind === 'home' ? 7.5 : 4.6;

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

const ROOM = { 2: 0.92, 3: 0.98, 4: 1.04, 5: 1.12 };

// ---------------------------------------------------------------- coast

function outline(shape, n, r, attempt) {
  const { land, bites = [] } = SHAPES[shape].make(r, n);
  // Reposition the atlas skeleton on a square. Keep cross sections circular.
  for (const b of [...land, ...bites]) {
    for (const i of [0, 2]) {
      b[i] = 800 + (b[i] - 800) * 0.96;
      b[i + 1] = 800 + (b[i + 1] - 450) * 1.62;
    }
    // Narrow shapes need a second row of towns on larger boards.
    const width = ['long', 'star', 'twins'].includes(shape) ? 1.4 : shape === 'innersea' ? 1.32 : 1.2;
    b[4] *= ROOM[n] * (width + 0.05 * Math.min(attempt, 5));
  }
  // Islets off the coast.
  for (let i = 0, count = 2 + r() * 4; i < count; i++) {
    const a = r() * 7;
    const x = 800 + Math.cos(a) * (560 + r() * 160), y = 800 + Math.sin(a) * (520 + r() * 155);
    land.push([x, y, x + (r() - 0.5) * 60, y + (r() - 0.5) * 60, 16 + r() * 24]);
  }
  // Lakes.
  for (let i = 0, count = r() * 3; i < count; i++) {
    const [x1, y1, x2, y2] = land[Math.floor(r() * Math.min(land.length, 6))], t = r();
    const x = x1 + (x2 - x1) * t, y = y1 + (y2 - y1) * t;
    bites.push([x, y, x + (r() - 0.5) * 50, y + (r() - 0.5) * 30, 19 + r() * 22]);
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
    // Ships sail at radius 91-94. Leave the entire shipping lane open.
    const edge = 670 - Math.hypot(x0 - 800, y0 - 800) + crumble(x0 * 0.02 + 5, y0 * 0.02) * 22;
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
  for (const p of list) if (p.wet && p !== sea && p.cells.length >= 12) for (const c of p.cells) lake[c] = 1;
  for (const p of list) {
    if (p.cells.length >= (p.wet ? 12 : 14)) continue;
    // Too small to see: it becomes part of what lies around it.
    const near = p.cells.flatMap((c) => [c - 1, c + 1, c - GW, c + GW]).find((c) => id[c] !== id[p.cells[0]]);
    for (const c of p.cells) { L[c] = p.wet ? 3 : -3; main[c] = main[near]; lake[c] = lake[near]; }
  }
  return { main, lake, cells: big.cells };
}

// ---------------------------------------------------------------- mountains and rivers

// Mountain ranges, few and short: start somewhere inland and walk both ways, turning slowly.
function ranges(L, cells, n, r) {
  const list = [], inland = cells.filter((c) => L[c] > 62);
  for (let i = 0, count = 1 + (r() < (n > 3 ? 0.7 : 0.25)); i < count && inland.length; i++) {
    const start = inland[Math.floor(r() * inland.length)], heading = r() * 7, line = [[X[start], Y[start]]];
    for (const back of [false, true]) {
      let x = X[start], y = Y[start], h = heading + (back ? Math.PI : 0);
      for (let s = 0; s < 2 + r() * 2; s++) {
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
    const hills = Math.max(0, noise(x * 0.0085 + 20, y * 0.0085)) * 0.24;
    const peaks = 0.5 * Math.exp(-((d / 24) ** 2)) * (0.72 + 0.5 * Math.abs(noise(x * 0.04, y * 0.04)));
    const slopes = 0.12 * Math.exp(-((d / 58) ** 2));
    const rise = 0.06 + 0.2 * smooth(0, 130, L[c]);
    E[c] = Math.min(1, rise + (hills + peaks + slopes) * smooth(4, 48, L[c]) + noise(x * 0.05, y * 0.05) * 0.02);
  }
  return E;
}

// Bilinear samples on the same axes as the table's heightmap.
export function sample(field, x, z) {
  const u = (x + BOARD) * SCALE / CELL, v = (z + BOARD) * SCALE / CELL;
  if (u < 0 || u >= GW - 1 || v < 0 || v >= GH - 1) return -1;
  const i = Math.floor(u), j = Math.floor(v), k = j * GW + i;
  const a = u - i, b = v - j;
  return (1 - b) * ((1 - a) * field[k] + a * field[k + 1])
    + b * ((1 - a) * field[k + GW] + a * field[k + GW + 1]);
}

// Two chamfer passes give clearance from water or a province boundary.
export function distanceField(isSource) {
  const d = new Float32Array(N);
  for (let c = 0; c < N; c++) d[c] = isSource(c) ? 0 : GW;
  for (const step of [1, -1]) {
    const row = step * GW;
    for (let c = step > 0 ? GW + 1 : N - GW - 2; c >= GW && c < N - GW; c += step) {
      if (c % GW === 0 || c % GW === GW - 1) continue;
      d[c] = Math.min(d[c], 1 + Math.min(d[c - step], d[c - row]),
        Math.SQRT2 + Math.min(d[c - row - 1], d[c - row + 1]));
    }
  }
  return d;
}

// Select one connected interior. Roads and shared borders need enough width
// for an actual path, even when two peninsulas almost meet at a sandbar.
function interior(main, room) {
  const free = main.map((v, c) => v && room[c] >= 2);
  let largest = [];
  for (let c = 0; c < N; c++) {
    if (!free[c]) continue;
    const part = [c];
    free[c] = 0;
    for (const q of part) for (const d of [q - GW, q - 1, q + 1, q + GW]) {
      if (free[d]) { part.push(d); free[d] = 0; }
    }
    if (part.length > largest.length) largest = part;
  }
  return largest;
}

export function terrain(seed, n, shape, attempt) {
  const fits = Object.keys(SHAPES).filter((k) => SHAPES[k].fits.includes(n));
  shape ??= fits[Math.floor(mulberry(seed ^ 0x5bd1)() * fits.length)];
  const key = seed * 31 + attempt * 7919, r = mulberry(key);
  const L = coastline(outline(shape, n, r, attempt), [makeNoise(key ^ 17), makeNoise(key ^ 34)]);
  const { main, lake, cells } = sortWater(L);
  const room = distanceField((c) => L[c] <= 0);
  const land = interior(main, room);
  const E = heights(L, ranges(L, cells, n, mulberry(key ^ 73)), makeNoise(key ^ 51));
  // Local variations in travel cost break up grid-aligned paths across plains.
  const noise = makeNoise(key ^ 92), rough = new Float32Array(N);
  for (const c of land) {
    const x = xOf(c), z = zOf(c);
    rough[c] = Math.max(0.45, 1 + noise(x * 0.09, z * 0.09) * 0.65 + noise(x * 0.23, z * 0.23) * 0.25);
  }
  return { shape, L, E, room, land, lake, main, rough };
}
