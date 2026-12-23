// Grows the land from the seed: heights, rivers, roads, forests and fields.
import { makeNoise, mulberry } from '/shared/world.js';

export const HALF = 100;
export const RES = 512;

const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

const BIOMES = {
  //            ridge hills forest farm dry
  highlands: { r: 17, h: 2.6, f: 0.42, a: 0.12, d: 0.35 },
  riverlands: { r: 0.6, h: 1.0, f: 0.22, a: 1.0, d: 0.0 },
  coast: { r: 1.6, h: 1.7, f: 0.3, a: 0.4, d: 0.25 },
  deepwood: { r: 4.2, h: 2.4, f: 1.0, a: 0.1, d: 0.0 },
  marches: { r: 2.6, h: 2.3, f: 0.1, a: 0.3, d: 1.0 },
};

class Heap {
  constructor() { this.k = []; this.v = []; }
  push(k, v) {
    let i = this.k.length; this.k.push(k); this.v.push(v);
    while (i) { const p = (i - 1) >> 1; if (this.k[p] <= k) break; this.k[i] = this.k[p]; this.v[i] = this.v[p]; i = p; }
    this.k[i] = k; this.v[i] = v;
  }
  pop() {
    const top = this.v[0], k = this.k.pop(), v = this.v.pop(), n = this.k.length;
    if (n) {
      let i = 0;
      for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && this.k[c + 1] < this.k[c]) c++; if (this.k[c] >= k) break; this.k[i] = this.k[c]; this.v[i] = this.v[c]; i = c; }
      this.k[i] = k; this.v[i] = v;
    }
    return top;
  }
  get size() { return this.k.length; }
}

const tick = () => new Promise((r) => setTimeout(r));

export async function growLand(world, progress = () => {}) {
  const R = RES, n1 = makeNoise(world.seed), n2 = makeNoise(world.seed ^ 0x77e1), n3 = makeNoise(world.seed ^ 0x1d2c3);
  const P = world.provinces;
  const H = new Float32Array(R * R);
  const forest = new Float32Array(R * R), farm = new Float32Array(R * R), dry = new Float32Array(R * R);
  const id = new Uint8Array(R * R), edge = new Float32Array(R * R);
  const at = (i) => (i / (R - 1) - 0.5) * 2 * HALF;
  const pad = (p) => (p.kind === 'capital' ? 9.5 : p.kind === 'home' ? 7.5 : 4.6);

  for (let j = 0; j < R; j++) {
    if (j % 32 === 0) { progress(0.05 + 0.45 * (j / R), 'Raising the mountains'); await tick(); }
    for (let i = 0; i < R; i++) {
      const x = at(i), z = at(j), k = j * R + i;
      const loc = world.locate(x, z);
      id[k] = loc.id; edge[k] = loc.edge;
      let W = 0, r = 0, h = 0, f = 0, a = 0, d = 0, wc = 0, near = 1e9, site = null;
      for (const p of P) {
        const q = Math.hypot(p.x - x, p.z - z);
        if (q - pad(p) < near) { near = q - pad(p); site = p; }
        const w = 1 / (1 + (q / 9) ** 4), b = BIOMES[p.biome];
        W += w; r += w * b.r; h += w * b.h; f += w * b.f; a += w * b.a; d += w * b.d;
        if (p.biome === 'coast') wc += w;
      }
      r /= W; h /= W; f /= W; a /= W; d /= W; wc /= W;
      const rad = Math.hypot(x, z);
      const shore = 82 - wc * 5 + n1(x * 0.021 + 5, z * 0.021) * 17 + n1(x * 0.055, z * 0.055) * 8 + n1(x * 0.12, z * 0.12) * 3.4 + n2(x * 0.3, z * 0.3) * 1.1;
      let e = (Math.min(shore, 95) - rad) / 9;
      e = Math.max(e, 1.2 - Math.max(0, near) * 0.35); // towns never drown
      let y = e > 0 ? 0.15 + 1.5 * smooth(0, 1, e) : -6.5 * smooth(0, 1.6, -e);
      const inland = smooth(0.1, 1.7, e);
      // Ridged noise gives sharp crests and long spurs.
      const wx = x + n2(x * 0.03, z * 0.03) * 9, wz = z + n2(x * 0.03 + 50, z * 0.03) * 9;
      let ridge = 0, amp = 0.55, fr = 0.036, prev = 1;
      for (let o = 0; o < 5; o++) {
        let v = 1 - Math.abs(n1(wx * fr + o * 17, wz * fr - o * 9));
        v = v * v * (o ? 0.35 + prev * 0.65 : 1); prev = v;
        ridge += v * amp; amp *= 0.48; fr *= 2.08;
      }
      const mask = smooth(0.32, 0.95, ridge);
      const hills = (n3(x * 0.055, z * 0.055) * 0.6 + n3(x * 0.13, z * 0.13) * 0.27 + n3(x * 0.3, z * 0.3) * 0.1 + 0.45);
      const open = smooth(-1.5, 13, near); // keep the valleys around towns gentle
      y += inland * (r * mask * ridge * open * 1.15 + Math.max(0, hills) * h * (0.3 + 0.7 * open));
      const flat = 1 - smooth(0, 5, near);
      const ph = site.kind === 'capital' ? 3.6 : site.kind === 'home' ? 2.9 : 2.1;
      y = lerp(y, ph, flat);
      H[k] = y;
      const clump = n2(x * 0.075 + 9, z * 0.075) * 0.62 + n2(x * 0.22, z * 0.22) * 0.3;
      forest[k] = smooth(0.32, 0.6, f * 0.72 + clump * 0.7) * smooth(-0.5, 2, near);
      farm[k] = smooth(0.25, 0.6, a * 0.8 + n3(x * 0.06, z * 0.06 + 30) * 0.35 - Math.max(0, near) * 0.022) * smooth(-0.5, 1.2, near);
      dry[k] = d;
    }
  }

  // Rivers: flood inland from the sea, so every drop has a way out, then follow the drops back.
  progress(0.55, 'Letting the rain find the sea'); await tick();
  const G = 256, g = new Float32Array(G * G), down = new Int32Array(G * G).fill(-1), done = new Uint8Array(G * G), order = [];
  const toG = (i) => Math.round((i / (G - 1)) * (R - 1));
  const heap = new Heap();
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
    const x = (i / (G - 1) - 0.5) * 2 * HALF, z = (j / (G - 1) - 0.5) * 2 * HALF;
    let v = H[toG(j) * R + toG(i)] + n3(x * 0.2, z * 0.2) * 0.4;
    for (const p of P) { const q = Math.hypot(p.x - x, p.z - z) - pad(p); if (q < 2) v += 4 * (2 - Math.max(0, q)); }
    g[j * G + i] = v;
    if (i === 0 || j === 0 || i === G - 1 || j === G - 1) { heap.push(v, j * G + i); done[j * G + i] = 1; }
  }
  while (heap.size) {
    const c = heap.pop(); order.push(c);
    const ci = c % G, cj = (c / G) | 0;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const i = ci + di, j = cj + dj, q = j * G + i;
      if (i < 0 || j < 0 || i >= G || j >= G || done[q]) continue;
      done[q] = 1; down[q] = c; g[q] = Math.max(g[q], g[c] + 0.0006); heap.push(g[q], q);
    }
  }
  const flow = new Float32Array(G * G).fill(1);
  for (let k = order.length - 1; k >= 0; k--) { const c = order[k]; if (down[c] >= 0) flow[down[c]] += flow[c] * (H[toG((c / G) | 0) * R + toG(c % G)] > 0 ? 1 : 0); }
  const river = new Float32Array(R * R);
  const stamp = (arr, x, z, rad, val, fn) => {
    const s = (R - 1) / (2 * HALF), ci = (x + HALF) * s, cj = (z + HALF) * s, m = Math.ceil(rad * s) + 1;
    for (let j = Math.max(0, Math.floor(cj - m)); j <= Math.min(R - 1, cj + m); j++) for (let i = Math.max(0, Math.floor(ci - m)); i <= Math.min(R - 1, ci + m); i++) {
      const d = Math.hypot(i - ci, j - cj) / s / rad;
      if (d < 1) { const k = j * R + i, v = val * (1 - d * d); if (v > arr[k]) arr[k] = v; if (fn) fn(k, 1 - d); }
    }
  };
  const posOf = (c) => {
    const x = ((c % G) / (G - 1) - 0.5) * 2 * HALF, z = (((c / G) | 0) / (G - 1) - 0.5) * 2 * HALF;
    return [x + n2(x * 0.17, z * 0.17) * 1.9, z + n2(x * 0.17 + 33, z * 0.17) * 1.9];
  };
  // Average each point with the next few downstream, so rivers bend instead of zigzagging.
  const course = (c) => { let x = 0, z = 0, w = 0, q = c; for (let i = 0; i < 7 && q >= 0; i++) { const p = posOf(q), k = 7 - i; x += p[0] * k; z += p[1] * k; w += k; q = down[q]; } return [x / w, z / w]; };
  for (let c = 0; c < G * G; c++) {
    if (flow[c] < 420 || down[c] < 0) continue;
    const [x0, z0] = course(c), [x1, z1] = course(down[c]);
    const w = Math.min(1.25, 0.2 + Math.sqrt(flow[c] - 400) * 0.0135);
    for (let s = 0; s < 4; s++) stamp(river, lerp(x0, x1, s / 4), lerp(z0, z1, s / 4), w * 1.6, 1);
  }
  for (let k = 0; k < R * R; k++) if (river[k] > 0 && H[k] > 0) {
    const t = smooth(0, 0.8, river[k]);
    H[k] -= t * Math.min(0.75, Math.max(0.1, H[k] - 0.12) * 0.6);
    forest[k] *= 1 - t; farm[k] *= 1 - t;
  }

  // Roads: cheapest route between neighbouring towns.
  progress(0.68, 'Laying the roads'); await tick();
  const road = new Float32Array(R * R);
  const D = 160, cell = (x) => Math.max(0, Math.min(D - 1, Math.round(((x + HALF) / (2 * HALF)) * (D - 1))));
  const hd = new Float32Array(D * D), rv = new Float32Array(D * D);
  for (let j = 0; j < D; j++) for (let i = 0; i < D; i++) { const k = Math.round((j / (D - 1)) * (R - 1)) * R + Math.round((i / (D - 1)) * (R - 1)); hd[j * D + i] = H[k]; rv[j * D + i] = river[k]; }
  const used = new Uint8Array(D * D);
  const bridges = [];
  for (const p of P) {
    const targets = p.adj.filter((a) => a > p.id);
    if (!targets.length) continue;
    const dist = new Float32Array(D * D).fill(1e9), prev = new Int32Array(D * D).fill(-1), hp = new Heap();
    const s = cell(p.z) * D + cell(p.x);
    dist[s] = 0; hp.push(0, s);
    const left = new Set(targets.map((t) => cell(P[t].z) * D + cell(P[t].x)));
    const seen = new Uint8Array(D * D);
    while (hp.size && left.size) {
      const c = hp.pop(); if (seen[c]) continue; seen[c] = 1; left.delete(c);
      const ci = c % D, cj = (c / D) | 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const i = ci + di, j = cj + dj; if ((!di && !dj) || i < 0 || j < 0 || i >= D || j >= D) continue;
        const q = j * D + i; if (hd[q] < 0.25) continue;
        const len = Math.hypot(di, dj), slope = Math.abs(hd[q] - hd[c]) / len;
        const cost = dist[c] + len * (1 + slope * slope * 14 + slope * 3 + (rv[q] > 0.3 ? 4 : 0)) * (used[q] ? 0.45 : 1);
        if (cost < dist[q]) { dist[q] = cost; prev[q] = c; hp.push(cost, q); }
      }
    }
    for (const t of targets) {
      const pts = [];
      for (let c = cell(P[t].z) * D + cell(P[t].x); c >= 0; c = prev[c]) { used[c] = 1; pts.push([((c % D) / (D - 1) - 0.5) * 2 * HALF, (((c / D) | 0) / (D - 1) - 0.5) * 2 * HALF]); }
      for (let it = 0; it < 3; it++) for (let q = 1; q < pts.length - 1; q++) pts[q] = [(pts[q - 1][0] + pts[q][0] * 2 + pts[q + 1][0]) / 4, (pts[q - 1][1] + pts[q][1] * 2 + pts[q + 1][1]) / 4];
      for (let q = 0; q < pts.length - 1; q++) for (let u = 0; u < 5; u++) stamp(road, lerp(pts[q][0], pts[q + 1][0], u / 5), lerp(pts[q][1], pts[q + 1][1], u / 5), 0.5, 1);
    }
  }
  for (let k = 0; k < R * R; k++) if (road[k] > 0) { forest[k] *= 1 - Math.min(1, road[k] * 2); farm[k] *= 1 - road[k] * 0.8; }

  // Soft shading in the hollows, baked once so it costs nothing while playing.
  progress(0.78, 'Settling the dust'); await tick();
  const blur = (src, r) => {
    const t = new Float32Array(R * R), o = new Float32Array(R * R), w = 2 * r + 1;
    for (let j = 0; j < R; j++) { let s = 0; for (let i = -r; i <= r; i++) s += src[j * R + Math.max(0, Math.min(R - 1, i))]; for (let i = 0; i < R; i++) { t[j * R + i] = s / w; s += src[j * R + Math.min(R - 1, i + r + 1)] - src[j * R + Math.max(0, i - r)]; } }
    for (let i = 0; i < R; i++) { let s = 0; for (let j = -r; j <= r; j++) s += t[Math.max(0, Math.min(R - 1, j)) * R + i]; for (let j = 0; j < R; j++) { o[j * R + i] = s / w; s += t[Math.min(R - 1, j + r + 1) * R + i] - t[Math.max(0, j - r) * R + i]; } }
    return o;
  };
  const b1 = blur(H, 4), b2 = blur(H, 14), fb = blur(forest, 2);
  const ao = new Float32Array(R * R);
  for (let k = 0; k < R * R; k++) ao[k] = Math.max(0.35, Math.min(1, 0.92 + (H[k] - b1[k]) * 0.42 + (H[k] - b2[k]) * 0.07 - fb[k] * 0.28));

  const height = (x, z) => {
    const u = Math.max(0, Math.min(R - 1.001, ((x + HALF) / (2 * HALF)) * (R - 1))), v = Math.max(0, Math.min(R - 1.001, ((z + HALF) / (2 * HALF)) * (R - 1)));
    const i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * R + i;
    return lerp(lerp(H[k], H[k + 1], a), lerp(H[k + R], H[k + R + 1], a), b);
  };
  const sample = (arr, x, z) => arr[Math.round(((z + HALF) / (2 * HALF)) * (R - 1)) * R + Math.round(((x + HALF) / (2 * HALF)) * (R - 1))] || 0;

  const byte = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
  const mapA = new Uint8Array(R * R * 4), mapB = new Uint8Array(R * R * 4);
  for (let k = 0; k < R * R; k++) {
    mapA.set([byte(river[k]), byte(forest[k]), byte(farm[k]), byte(edge[k] / 8)], k * 4);
    mapB.set([byte(ao[k]), byte(road[k]), byte(dry[k]), 255], k * 4);
  }

  // Province ids at a higher resolution, so borders stay crisp.
  const I = 1024, ids = new Uint8Array(I * I);
  for (let j = 0; j < I; j++) {
    if (j % 128 === 0) { progress(0.8 + 0.12 * (j / I), 'Drawing the borders'); await tick(); }
    for (let i = 0; i < I; i++) ids[j * I + i] = world.locate((i / (I - 1) - 0.5) * 2 * HALF, (j / (I - 1) - 0.5) * 2 * HALF).id;
  }

  const rnd = mulberry(world.seed ^ 0xabc);
  const trees = [];
  for (let t = 0; t < 90000 && trees.length < 9000; t++) {
    const x = (rnd() - 0.5) * 180, z = (rnd() - 0.5) * 180, y = height(x, z);
    if (y < 0.7 || y > 9.5) continue;
    const f = sample(forest, x, z);
    if (rnd() > f * 0.95 + 0.012) continue;
    const s = Math.abs(height(x + 0.5, z) - y) + Math.abs(height(x, z + 0.5) - y);
    if (s > 1.1 || sample(road, x, z) > 0.1 || sample(river, x, z) > 0.1 || sample(farm, x, z) > 0.5) continue;
    if (P.some((p) => Math.hypot(p.x - x, p.z - z) < pad(p) - 0.4)) continue;
    trees.push({ x, y, z, conifer: rnd() < smooth(2.5, 6, y + n2(x * 0.05, z * 0.05) * 3.4), s: 0.6 + rnd() * 0.65, r: rnd() * 6.28, c: rnd() });
  }
  return { R, H, mapA, mapB, ids, I, height, trees, sample: (name, x, z) => sample({ river, road, forest, farm }[name], x, z), pad, bridges };
}
