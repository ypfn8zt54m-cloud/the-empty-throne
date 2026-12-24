// The saved map is public and immutable. Never include player or game state.
import { GW, N, cell, distanceField, sample } from './geography.js';

// Cubic B-spline basis with a [1, 2, 1] smoothing pass folded in. Interpolate
// each province's coverage, never the numeric province IDs themselves.
function weights(t, w) {
  const a = (1 - t) ** 3, b = 4 - 6 * t * t + 3 * t ** 3;
  const d = t ** 3, c = 6 - a - b - d;
  w[0] = a / 24;
  w[1] = (2 * a + b) / 24;
  w[2] = (a + 2 * b + c) / 24;
  w[3] = (b + 2 * c + d) / 24;
  w[4] = (c + 2 * d) / 24;
  w[5] = d / 24;
}

function locator(own, main) {
  const edge = distanceField((c) => main[c] && [c - 1, c + 1, c - GW, c + GW].some((d) => main[d] && own[c] !== own[d]));
  const wx = new Float64Array(6), wz = new Float64Array(6), coverage = new Float64Array(32);
  return (x, z) => {
    const c = cell(x, z), far = sample(edge, x, z) + 0.5;
    if (edge[c] > 3) return { id: own[c], edge: far };
    const u = Math.floor(x), v = Math.floor(z), start = cell(u - 2, v - 2);
    weights(x - u, wx);
    weights(z - v, wz);
    coverage.fill(0);
    for (let j = 0; j < 6; j++) for (let i = 0; i < 6; i++) {
      coverage[own[start + j * GW + i]] += wx[i] * wz[j];
    }
    // The two strongest regions meet on a continuous curve. Use it for
    // picking, ownership colour and the line drawn between them.
    let id = own[c], second = 0;
    for (let i = 0; i < coverage.length; i++) {
      if (i === id) continue;
      if (coverage[i] > coverage[id]) { second = coverage[id]; id = i; }
      else if (coverage[i] > second) second = coverage[i];
    }
    const gap = coverage[id] - second;
    const blend = Math.min(1, Math.max(0, (gap - 0.7) / 0.3));
    return { id, edge: 1.15 * gap + blend * (far - 1.15 * gap) };
  };
}

// Reconstruct the same samplers from generated or saved fields. No world
// generation or seat selection is needed when opening a saved map.
export function worldFrom({ seed, n, shape, provinces, rivers, roads }, grids) {
  const { L, E, own, main, lake } = grids;
  return {
    seed, n, shape, provinces, rivers, roads, grids,
    regions: provinces.slice(1, n + 1).map((p) => p.biome),
    locate: locator(own, main),
    coast: (x, z) => sample(L, x, z) / 8,
    elevation: (x, z) => sample(E, x, z),
    isLake: (x, z) => sample(lake, x, z) > 0.5,
  };
}

// Keep every Float32 bit. Rounding the coast can move a point across sea level.
const VERSION = 1;
function encode(grid) {
  let bytes = grid;
  if (grid instanceof Float32Array) {
    const view = new DataView(new ArrayBuffer(4 * N));
    for (let i = 0; i < N; i++) view.setFloat32(4 * i, grid[i], true);
    bytes = new Uint8Array(view.buffer);
  }
  let text = '';
  for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(text);
}

function decode(data, floats = false) {
  const text = atob(data);
  if (text.length !== N * (floats ? 4 : 1)) throw new Error('Invalid terrain grid size.');
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  if (!floats) return bytes;
  const view = new DataView(bytes.buffer);
  return Float32Array.from({ length: N }, (_, i) => view.getFloat32(4 * i, true));
}

export function packLand({ seed, n, shape, provinces, rivers, roads, grids }) {
  const { L, E, own, main, lake } = grids;
  return {
    v: VERSION, seed, n, shape,
    provinces: provinces.map(({ id, name, kind, homeOf, biome, resource, x, z, adj }) =>
      ({ id, name, kind, homeOf, biome, resource, x, z, adj })),
    rivers, roads, coast: encode(L), height: encode(E),
    cells: encode(own.map((id, i) => id | (main[i] << 5) | (lake[i] << 6))),
  };
}

export function unpackLand(data) {
  if (data.v !== VERSION) throw new Error('Unsupported terrain format.');
  const cells = decode(data.cells);
  return worldFrom(data, {
    L: decode(data.coast, true), E: decode(data.height, true),
    own: cells.map((c) => c & 31), main: cells.map((c) => (c >> 5) & 1), lake: cells.map((c) => (c >> 6) & 1),
  });
}

// Ownership, population, buildings and sieges can change during play.
// Starting sites, resources and the marching graph must match exactly.
export function matchesLand(land, state) {
  return land?.v === VERSION && land.seed === state.landSeed && land.n === state.n
    && land.provinces.length === state.provinces.length
    && land.provinces.every((p, i) => {
      const v = state.provinces[i];
      return ['id', 'name', 'kind', 'homeOf', 'biome', 'resource', 'x', 'z'].every((k) => p[k] === v[k])
        && p.adj.length === v.adj.length && p.adj.every((a, j) => a === v.adj[j]);
    });
}
