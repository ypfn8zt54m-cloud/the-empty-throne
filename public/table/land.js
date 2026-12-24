// Grows the land from the seed: heights, rivers, roads, forests and fields.
import { BOARD, makeNoise, mulberry } from '../../shared/world.js';
import { pad } from '../../shared/geography.js';

export const HALF = BOARD;
export const RES = 512;

const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

const BIOMES = {
  //            ridge hills forest farm dry
  highlands: { r: 9, h: 2.4, f: 0.42, a: 0.12, d: 0.35 },
  riverlands: { r: 0.6, h: 1.0, f: 0.22, a: 1.0, d: 0.0 },
  coast: { r: 1.6, h: 1.7, f: 0.3, a: 0.4, d: 0.25 },
  deepwood: { r: 4.2, h: 2.4, f: 1.0, a: 0.1, d: 0.0 },
  marches: { r: 2.6, h: 2.3, f: 0.1, a: 0.3, d: 1.0 },
};

const tick = () => new Promise((r) => setTimeout(r));

export async function growLand(world, progress = () => {}) {
  const R = RES, n1 = makeNoise(world.seed), n2 = makeNoise(world.seed ^ 0x77e1), n3 = makeNoise(world.seed ^ 0x1d2c3);
  const P = world.provinces;
  const H = new Float32Array(R * R);
  const forest = new Float32Array(R * R), farm = new Float32Array(R * R), dry = new Float32Array(R * R);
  const edge = new Float32Array(R * R);
  const at = (i) => (i / (R - 1) - 0.5) * 2 * HALF;
  progress(0.02, 'Tracing the coastline'); await tick();
  const clearance = new Float32Array(R * R);

  for (let j = 0; j < R; j++) {
    if (j % 32 === 0) { progress(0.05 + 0.45 * (j / R), 'Raising the mountains'); await tick(); }
    for (let i = 0; i < R; i++) {
      const x = at(i), z = at(j), k = j * R + i;
      const shore = world.coast(x, z);
      if (shore <= 0) { H[k] = -0.08 - 6.42 * smooth(0, 14, -shore); continue; }
      edge[k] = world.locate(x, z).edge;
      let W = 0, r = 0, h = 0, f = 0, a = 0, d = 0, near = 1e9, site = null;
      for (const p of P) {
        const q = Math.hypot(p.x - x, p.z - z);
        if (q - pad(p) < near) { near = q - pad(p); site = p; }
        const w = 1 / (1 + (q / 9) ** 4), b = BIOMES[p.biome];
        W += w; r += w * b.r; h += w * b.h; f += w * b.f; a += w * b.a; d += w * b.d;
      }
      r /= W; h /= W; f /= W; a /= W; d /= W;
      clearance[k] = near;
      const e = world.elevation(x, z);
      const inland = smooth(0, 5, shore);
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
      // Range placement comes from the atlas. Keep local relief on the slopes,
      // with a gentler transition to the original flat castle foundations.
      const detail = (0.5 + r * 0.12) * mask * ridge * (0.2 + e) + Math.max(0, hills) * h * 0.38;
      let y = 0.15 + 0.65 * smooth(0, 3, shore)

        + inland * (e * (5 + 7 * e) + detail * open);
      // Halved the rise above the foothills before blending in flat town sites.
      if (y > 3) y = 3 + (y - 3) * 0.5;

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

  // Every village gets level ground, a clearing, and its own fields.
  for (const v of world.villages) {
    const reach = 6.5, scale = (R - 1) / (2 * HALF), u = (v.x + HALF) * scale, w = (v.z + HALF) * scale, around = [];
    for (let j = Math.ceil(w - reach * scale); j <= w + reach * scale; j++) for (let i = Math.ceil(u - reach * scale); i <= u + reach * scale; i++) {
      const d = Math.hypot(i - u, j - w) / scale;
      if (d < reach && H[j * R + i] > 0) around.push([j * R + i, d]);
    }
    const core = around.filter(([, d]) => d < 1.8);
    const y = Math.max(0.62, core.reduce((s, [k]) => s + H[k], 0) / core.length);
    const grows = { farming: 1, mill: 1, herding: 0.75 }[v.kind] ?? 0.45;
    for (const [k, d] of around) {
      H[k] = lerp(y, H[k], smooth(1.6, 3.8, d));
      clearance[k] = Math.min(clearance[k], d - 1.5); // rivers keep out, as they do at the towns
      forest[k] *= smooth(1.9, 3.6, d);
      // Ragged at the outside, or the fields look like a coin.
      const wild = n3((k % R) * 0.09, Math.floor(k / R) * 0.09) * 1.5;
      farm[k] = Math.max(farm[k] * smooth(1.2, 2, d), grows * smooth(1.5, 2.3, d) * (1 - smooth(3.4 + v.size * 0.4, 4.8 + v.size * 0.4, d + wild)));
    }
  }

  // Use the same channels that shaped the provinces. Flow increases at
  // every step, so processing segments by flow handles tributaries first.
  progress(0.55, 'Letting the rain find the sea'); await tick();
  const river = new Float32Array(R * R), road = new Float32Array(R * R);
  const index = (x, z) => Math.round((z + HALF) * (R - 1) / (2 * HALF)) * R
    + Math.round((x + HALF) * (R - 1) / (2 * HALF));
  const stamp = (x, z, radius, apply) => {
    const scale = (R - 1) / (2 * HALF), u = (x + HALF) * scale, v = (z + HALF) * scale;
    const reach = radius * scale;
    for (let j = Math.ceil(v - reach); j <= v + reach; j++) for (let i = Math.ceil(u - reach); i <= u + reach; i++) {
      const d = Math.hypot(i - u, j - v) / reach;
      if (d < 1) apply(j * R + i, d);
    }
  };
  const beds = new Float32Array(H.length).fill(Infinity);
  const segments = world.rivers.flatMap((line) => line.slice(1).map((b, i) => [line[i], b]));
  segments.sort(([a], [b]) => a[2] - b[2]);
  for (const [a, b] of segments) {
    const i = index(...a), j = index(...b);
    beds[i] = Math.min(beds[i], Math.max(0.14, H[i] - 0.3));
    beds[j] = Math.min(beds[j], Math.max(0.14, Math.min(beds[i] - 0.01, H[j] - 0.3)));
  }
  const uncut = H.slice();
  for (const [[x, z, flow], [u, v]] of segments) {
    const start = beds[index(x, z)], end = beds[index(u, v)];
    const width = Math.min(1.7, 0.36 + Math.sqrt(flow) * 0.023);
    for (let i = 0; i <= 6; i++) {
      const t = i / 6, bed = lerp(start, end, t);
      stamp(lerp(x, u, t), lerp(z, v, t), width * 2.5, (k, d) => {
        if (uncut[k] <= 0) return;
        const open = smooth(0.35, 1.35, clearance[k]);
        river[k] = Math.max(river[k], open * (1 - smooth(0.14, 0.4, d)));
        H[k] = Math.min(H[k], lerp(uncut[k], bed, open * (1 - smooth(0.23, 1, d))));
      });
    }
  }

  // Follow the exact border crossings used for marching and the phone preview.
  progress(0.68, 'Laying the roads'); await tick();
  const bridges = [];
  const ways = [...world.roads.map((q) => ({ points: q.points, broad: 0.53 })), ...world.villages.map((v) => ({ points: v.track, broad: 0.4 }))];
  for (const { points, broad } of ways) {
    const path = [];
    for (let i = 1; i < points.length; i++) {
      const [x, z] = points[i - 1], [u, v] = points[i];
      for (let q = 0; q < 6; q++) {
        const a = lerp(x, u, q / 6), b = lerp(z, v, q / 6);
        stamp(a, b, broad, (k, d) => { if (H[k] > 0) road[k] = Math.max(road[k], (1 - d * d) * (broad < 0.5 ? 0.62 : 1)); });
        path.push({ x: a, z: b, wet: river[index(a, b)] > 0.28 });
      }
    }
    // One deck per crossing, including when two routes share this stretch.
    for (let i = 0; i < path.length; i++) {
      if (!path[i].wet) continue;
      const a = path[Math.max(0, i - 3)];
      while (i < path.length && path[i].wet) i++;
      const b = path[Math.min(path.length - 1, i + 2)];
      const x = (a.x + b.x) / 2, z = (a.z + b.z) / 2;
      if (bridges.some((p) => Math.hypot(x - p.x, z - p.z) < 1.5)) continue;
      const length = Math.hypot(b.x - a.x, b.z - a.z);
      const y0 = H[index(a.x, a.z)], y1 = H[index(b.x, b.z)];
      bridges.push({ x, z, length, angle: Math.atan2(b.z - a.z, b.x - a.x), y0, y1 });
    }
  }
  for (let k = 0; k < R * R; k++) {
    forest[k] *= 1 - Math.min(1, Math.max(river[k], road[k]) * 2);
    farm[k] *= 1 - Math.max(river[k], road[k] * 0.8);
  }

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

  // The last channel of mapB is 255 on living ground. Fire lowers it: see scorch in scene.js.
  const byte = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
  const mapA = new Uint8Array(R * R * 4), mapB = new Uint8Array(R * R * 4);
  for (let k = 0; k < R * R; k++) {
    mapA.set([byte(river[k]), byte(forest[k]), byte(farm[k]), byte(edge[k] / 8)], k * 4);
    mapB.set([byte(ao[k]), byte(road[k]), byte(dry[k]), 255], k * 4);
  }

  // Province ids at a higher resolution, so borders stay crisp.
  // First every fourth point each way. In between only the squares that a border runs through are looked at.
  const STEP = 4, K = 512 + 1, I = (K - 1) * STEP, ids = new Uint8Array(I * I), coarse = new Uint8Array(K * K);
  const whose = (i, j) => world.locate((i / (I - 1) - 0.5) * 2 * HALF, (j / (I - 1) - 0.5) * 2 * HALF).id;
  for (let j = 0; j < K; j++) for (let i = 0; i < K; i++) coarse[j * K + i] = whose(Math.min(I - 1, i * STEP), Math.min(I - 1, j * STEP));
  for (let v = 0; v < K - 1; v++) {
    if (v % 64 === 0) { progress(0.8 + 0.12 * (v / K), 'Drawing the borders'); await tick(); }
    for (let u = 0; u < K - 1; u++) {
      const c = v * K + u, id = coarse[c], one = id === coarse[c + 1] && id === coarse[c + K] && id === coarse[c + K + 1];
      for (let j = v * STEP; j < (v + 1) * STEP; j++) for (let i = u * STEP; i < (u + 1) * STEP; i++) ids[j * I + i] = one ? id : whose(i, j);
    }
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
    if (P.some((p) => Math.hypot(p.x - x, p.z - z) < pad(p) - 0.4) || world.villages.some((v) => Math.hypot(v.x - x, v.z - z) < 2.3)) continue;
    trees.push({ x, y, z, conifer: rnd() < smooth(2.5, 6, y + n2(x * 0.05, z * 0.05) * 3.4), s: 0.6 + rnd() * 0.65, r: rnd() * 6.28, c: rnd() });
  }
  return { R, H, mapA, mapB, ids, I, height, trees, sample: (name, x, z) => sample({ river, road, forest, farm }[name], x, z), pad, bridges };
}
