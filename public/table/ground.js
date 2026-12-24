// The drawn map: the painted ground and the painted sea, as pictures.
// The slow part, light and texture, is worked out once. Each season only mixes its own colours over it.
import { mulberry, makeNoise } from '/shared/world.js';
import { W, H, GW, GH, CELL } from '/shared/land.js';
import { clamp, lerp, smoothstep, blur, deep, DW, DH, DM } from './tools.js';

const S = 1.75, X = W * S, Y = H * S, N = GW * GH; // dots to a map unit
const BIOMES = ['highlands', 'riverlands', 'coast', 'deepwood', 'marches'];
// Colours by season, spring to winter. The five grounds are in the order of BIOMES.
const SEASONS = [
  { land: [[196, 201, 160], [198, 215, 146], [205, 214, 158], [168, 194, 132], [213, 212, 146]], wood: [104, 134, 76], rock: [172, 163, 146], sand: [234, 220, 178], damp: [150, 186, 108], snow: 0.62 },
  { land: [[203, 197, 164], [203, 212, 146], [214, 212, 162], [170, 189, 132], [224, 208, 150]], wood: [100, 124, 74], rock: [176, 164, 144], sand: [236, 221, 180], damp: [160, 184, 112], snow: 0.8 },
  { land: [[206, 189, 152], [214, 199, 134], [218, 204, 152], [198, 180, 116], [226, 196, 134]], wood: [146, 112, 62], rock: [174, 159, 138], sand: [234, 216, 172], damp: [184, 176, 104], snow: 0.7 },
  { land: [[228, 231, 233], [234, 236, 233], [231, 233, 229], [223, 229, 229], [237, 235, 228]], wood: [172, 180, 180], rock: [176, 174, 172], sand: [222, 214, 194], damp: [214, 224, 226], snow: 0.34 },
];

// A square of cloudy noise that can be laid edge to edge. Values run from about -1 to 1.
function cloth(seed, size, cells, octaves, sharp) {
  const out = new Float32Array(size * size); let gain = 1, total = 0; const r = mulberry(seed);
  for (let o = 0; o < octaves; o++, cells *= 2, gain *= 0.55) {
    const g = Float32Array.from({ length: cells * cells }, () => r() * 2 - 1), step = cells / size, ix = new Int32Array(size), jx = new Int32Array(size), f = new Float32Array(size);
    for (let i = 0; i < size; i++) { const u = i * step, p = Math.floor(u), t = u - p; ix[i] = p; jx[i] = (p + 1) % cells; f[i] = t * t * (3 - 2 * t); }
    for (let y = 0; y < size; y++) { const a = ix[y] * cells, b = jx[y] * cells, t = f[y]; for (let x = 0; x < size; x++) { const p = ix[x], q = jx[x], s = f[x], u = g[a + p] + (g[a + q] - g[a + p]) * s, v = g[b + p] + (g[b + q] - g[b + p]) * s, n = u + (v - u) * t; out[y * size + x] += gain * (sharp ? 1 - 2 * Math.abs(n) : n); } }
    total += gain;
  }
  for (let k = 0; k < out.length; k++) out[k] /= total * 0.7;
  return out;
}
// Reads one row of dots from a grid of cells, smoothly.
const COL = new Int32Array(X), PART = new Float32Array(X); for (let x = 0; x < X; x++) { const u = clamp((x + 0.5) / S / CELL - 0.5, 0, GW - 1.001); COL[x] = u | 0; PART[x] = u - (u | 0); }
function row(a, y, out) {
  const v = clamp((y + 0.5) / S / CELL - 0.5, 0, GH - 1.001), j = v | 0, t = v - j, o = j * GW, p = o + GW; let last = -1, q0 = 0, q1 = 0;
  for (let x = 0; x < X; x++) { const c = COL[x]; if (c !== last) { q0 = a[o + c] + (a[p + c] - a[o + c]) * t; q1 = a[o + c + 1] + (a[p + c + 1] - a[o + c + 1]) * t; last = c; } out[x] = q0 + (q1 - q0) * PART[x]; }
}

// Everything about the ground that stays the same all year: light, bare rock, forest floor, sand and damp earth.
export function survey(at) {
  const { w, D } = at, n = X * Y, E = blur(Float32Array.from(w.E, (e) => Math.max(0, e)), 1), rough = cloth(w.seed ^ 0x909, 1024, 10, 6, true), fine = cloth(w.seed ^ 0x5151, 512, 24, 4), nz = makeNoise(w.seed ^ 0x6b6b);
  const tone = new Float32Array(N), sway = new Float32Array(N), beach = new Float32Array(N), river = new Float32Array(N), woods = Float32Array.from(at.woods);
  for (let k = 0; k < N; k++) { const x = (k % GW) * CELL, y = ((k / GW) | 0) * CELL; tone[k] = nz(x * 0.009, y * 0.009) * 0.8 + nz(x * 0.03 + 9, y * 0.03) * 0.5; sway[k] = nz(x * 0.012 + 50, y * 0.012) * 90; beach[k] = clamp(1.05 - at.cliff.steep(x, y) * 1.5, 0, 1); river[k] = at.wet[k] ? 1 : 0; }
  blur(river, 2);
  const Z = new Float32Array(n), line = () => new Float32Array(X), e = line(), s = line(), byte = () => new Uint8Array(n), light = byte(), rock = byte(), wood = byte(), sand = byte(), damp = byte(), snow = byte(), on = byte();
  const DX = Int32Array.from({ length: X }, (_, x) => (x / S + DM) >> 1);
  for (let y = 0; y < Y; y++) {
    row(E, y, e); row(sway, y, s); const Dy = (((y / S + DM) / 2) | 0) * DW, fy = (y & 511) << 9;
    for (let x = 0, o = y * X; x < X; x++, o++) {
      if (D[Dy + DX[x]] > 4) continue; // open water
      const h = e[x], r = h > 0.2 ? smoothstep(0.2, 0.7, h) * rough[(((y + s[x]) & 1023) << 10) + ((x + ((s[x] * 1.7) | 0)) & 1023)] : 0;
      on[o] = 1; Z[o] = h * 34 + r * 9.5 + fine[fy + (x & 511)] * 0.55;
    }
  }
  const t = line(), g = line(), wd = line(), dm = line(), shade = line(), part = (v) => (v <= 0 ? 0 : v >= 1 ? 1 : v), ease = (v) => (v <= 0 ? 0 : v >= 1 ? 1 : v * v * (3 - 2 * v));
  for (let y = 1; y < Y - 1; y++) {
    row(E, y, e); row(tone, y, t); row(beach, y, g); row(woods, y, wd); row(river, y, dm); row(woods, Math.max(0, y - 5), shade);
    const Dy = clamp((y / S + DM) / 2 - 0.5, 0, DH - 2), Dj = Dy | 0, Df = Dy - Dj, fy = (y & 511) << 9, by = ((y >> 2) & 511) << 9;
    for (let x = 1, o = y * X + 1; x < X - 1; x++, o++) {
      if (!on[o]) continue;
      const u = (x / S + DM) / 2 - 0.5, i = u | 0, q = Dj * DW + i, f = u - i, d0 = D[q] + (D[q + 1] - D[q]) * f, d = d0 + (D[q + DW] + (D[q + DW + 1] - D[q + DW]) * f - d0) * Df, h = e[x], grain = fine[fy + (x & 511)], blot = fine[by + ((x >> 2) & 511)];
      const gx = on[o + 1] && on[o - 1] ? (Z[o + 1] - Z[o - 1]) * (S / 2) : 0, gy = on[o + X] && on[o - X] ? (Z[o + X] - Z[o - X]) * (S / 2) : 0, steep = Math.sqrt(gx * gx + gy * gy);
      const trees = ease((wd[x] + grain * 0.1 - 0.3) * 3.125), cover = ease((shade[x > 5 ? x - 5 : 0] + grain * 0.1 - 0.3) * 2.5) - trees; // the forest darkens the grass to its south-east
      const lamp = 1 - (((gx + gy) * 0.68) / Math.sqrt(1 + steep * steep)) * 0.42, l = lamp * (1 + t[x] * 0.055 + blot * 0.03 + grain * 0.028) * (1 - (cover > 0 ? cover : 0) * 0.16);
      light[o] = (l < 0.4 ? 0.4 : l > 1.5 ? 1.5 : l) * 160;
      rock[o] = part((h - 0.36) * 2.1 + Math.min(1, steep * 0.55) * ease((h - 0.24) * 3.85) * 0.5 + grain * 0.12) * 235;
      wood[o] = trees * (1 - part((h - 0.5) * 6)) * 255;
      sand[o] = g[x] * (1 - ease((-d + grain * 0.9 - 1.4 - g[x] * 3.4 - t[x] * 2.4) / (1.6 + g[x] * 2.6))) * 255;
      damp[o] = ease((dm[x] + grain * 0.06 + blot * 0.06 - 0.05) * 2.7) * 255;
      snow[o] = part(h + grain * 0.07 + (lamp - 1) * 0.22) * 255;
    }
  }
  return { light, rock, wood, sand, damp, snow, on };
}
// The ground as it looks in one season, made when that season first comes and then kept.
export function groundOf(at, season) {
  if (at.grounds[season]) return at.grounds[season];
  const { w, base: b } = at, C = SEASONS[season], c = document.createElement('canvas'); c.width = X; c.height = Y;
  const { light, rock: bare, wood: trees, sand: beach, damp: moist, snow: frost, on } = b, lands = w.provinces.map((p) => C.land[BIOMES.indexOf(p.biome)]), tint = [0, 1, 2].map((i) => { const a = new Float32Array(N); for (let k = 0; k < N; k++) a[k] = lands[w.own[k]][i]; return blur(a, 8); }), [lr, lg, lb] = [0, 1, 2].map(() => new Float32Array(X)), [[wr, wg, wb], [rr, rg, rb], [sr, sg, sb], [mr, mg, mb]] = [C.wood, C.rock, C.sand, C.damp];
  const pen = c.getContext('2d'), im = pen.createImageData(X, Y), d = im.data, line = C.snow * 255;
  for (let y = 0; y < Y; y++) {
    row(tint[0], y, lr); row(tint[1], y, lg); row(tint[2], y, lb);
    for (let x = 0; x < X; x++) {
      const o = y * X + x; if (!on[o]) continue;
      const rock = bare[o] / 255, wood = trees[o] / 354, sand = beach[o] / 255, damp = moist[o] / 510, snow = clamp((frost[o] - line) / 34, 0, 1) * 0.86, l = light[o] / 160, cool = l < 1 ? (1 - l) * 34 : 0;
      let r = lr[x], g = lg[x], u = lb[x]; r += (mr - r) * damp; g += (mg - g) * damp; u += (mb - u) * damp; r += (wr - r) * wood; g += (wg - g) * wood; u += (wb - u) * wood;
      r += (rr - r) * rock; g += (rg - g) * rock; u += (rb - u) * rock; r += (sr - r) * sand; g += (sg - g) * sand; u += (sb - u) * sand; r += (246 - r) * snow; g += (247 - g) * snow; u += (248 - u) * snow;
      const q = o * 4; d[q] = r * l - cool * 0.3; d[q + 1] = g * l + cool * 0.2; d[q + 2] = u * l + cool * 0.7; d[q + 3] = 255; // shade leans to blue, so it never looks dirty
    }
  }
  pen.putImageData(im, 0, 0); return (at.grounds[season] = c);
}

// Deep water, shelf and shallows, with slow drifts of tone. It reaches past the board on every side.
const WATER = [[-9, 186, 210, 200], [0, 176, 204, 196], [7, 146, 184, 184], [20, 116, 160, 168], [44, 92, 137, 152], [84, 74, 116, 136], [150, 60, 98, 120], [400, 54, 89, 111]];
export const DEEP = [56, 91, 113];
export function seaPicture(at) {
  const c = document.createElement('canvas'); c.width = DW; c.height = DH; const pen = c.getContext('2d'), im = pen.createImageData(DW, DH), n1 = makeNoise(at.w.seed ^ 0x51ea), r = mulberry(5);
  const slow = (f) => { // slow changes are worked out for every sixth dot and filled in between
    const n = DW / 6 + 2, a = new Float32Array(n * (DH / 6 + 2)); for (let k = 0; k < a.length; k++) a[k] = f((k % n) * 0.12, ((k / n) | 0) * 0.12);
    return (i, j) => { const u = i / 6, v = j / 6, p = u | 0, q = v | 0, s = u - p, t = v - q, o = q * n + p; return lerp(lerp(a[o], a[o + 1], s), lerp(a[o + n], a[o + n + 1], s), t); };
  }, drifts = slow((u, v) => n1(u * 0.55, v * 0.55) * 0.7 + n1(u * 1.6 + 7, v * 1.6) * 0.35), glow = slow((u, v) => 1 + n1(u * 0.8 + 30, v * 2.4) * 0.035);
  for (let j = 0; j < DH; j++) for (let i = 0; i < DW; i++) {
    const o = j * DW + i, d = at.D[o]; if (d < -14) continue; // under the land
    const drift = drifts(i, j), q = d + drift * clamp(d, 0, 60) * 0.75; let s = 1; while (s < WATER.length - 1 && WATER[s][0] < q) s++;
    const a = WATER[s - 1], b = WATER[s], f = clamp((q - a[0]) / (b[0] - a[0]), 0, 1), k = glow(i, j) + (r() - 0.5) * 0.02;
    const open = smoothstep(0, 40, Math.min(i, j, DW - 1 - i, DH - 1 - j)); // at its edges it turns into the plain colour of the deep, which goes on for ever
    for (let m = 0; m < 3; m++) im.data[o * 4 + m] = lerp(DEEP[m], lerp(a[m + 1], b[m + 1], f * f * (3 - 2 * f) * 0.6 + f * 0.4) * k, open); im.data[o * 4 + 3] = 255;
  }
  pen.putImageData(im, 0, 0); return c;
}

// A tile of fine paper grain, laid over the whole picture so that no colour is ever quite flat.
let grain = null;
export function paper() {
  if (grain) return grain; const Q = 256, c = document.createElement('canvas'); c.width = c.height = Q; const pen = c.getContext('2d'), im = pen.createImageData(Q, Q), a = cloth(77, Q, 64, 2), b = cloth(78, Q, 8, 3), r = mulberry(9);
  for (let k = 0; k < Q * Q; k++) { const v = a[k] * 0.55 + b[k] * 0.35 + (r() - 0.5) * 0.9; im.data.set(v > 0 ? [255, 250, 232, v * 17] : [44, 30, 18, -v * 21], k * 4); }
  pen.putImageData(im, 0, 0);
  pen.lineWidth = 0.5; for (let i = 0; i < 46; i++) { const x = 14 + r() * (Q - 28), y = 14 + r() * (Q - 28), t = r() * 7; pen.strokeStyle = r() < 0.5 ? 'rgba(60,40,22,.05)' : 'rgba(255,250,232,.07)'; pen.beginPath(); pen.moveTo(x, y); pen.quadraticCurveTo(x + Math.cos(t) * 5, y + Math.sin(t) * 5, x + Math.cos(t + 0.6) * 12, y + Math.sin(t + 0.6) * 12); pen.stroke(); }
  return (grain = c);
}
