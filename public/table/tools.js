// Small helpers shared by the files that draw the map.
import { GW, GH } from '/shared/land.js';

export const TAU = Math.PI * 2, INK = '#3a2c22';
export const lerp = (a, b, t) => a + (b - a) * t, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const mix = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));
export const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
export const css = (c, a = 1) => `rgba(${c.map((v) => Math.round(v)).join()},${a})`;
export const tone = (c, k) => css(c.map((v) => clamp(v * k, 0, 255))); // the same colour, lighter or darker

// A grid of distances to the coast: one value for each 2 units, reaching DM units past the board.
export const DW = 900, DH = 550, DM = 100;
export const deep = (D, x, y) => D[clamp(((y + DM) / 2) | 0, 0, DH - 1) * DW + clamp(((x + DM) / 2) | 0, 0, DW - 1)];

// Lines and shapes sorted into squares of the board, so that close up only the ones in sight are drawn.
export class Quilt {
  constructor(size = 90) { this.size = size; this.parts = new Map(); }
  at(x, y) { const i = Math.floor(x / this.size), j = Math.floor(y / this.size), key = i * 1000 + j; let e = this.parts.get(key); if (!e) this.parts.set(key, (e = { i, j, path: new Path2D() })); return e.path; }
  seen([x0, y0, x1, y1]) { const all = new Path2D(), s = this.size, m = 24; for (const { i, j, path } of this.parts.values()) if (i * s < x1 + m && (i + 1) * s > x0 - m && j * s < y1 + m && (j + 1) * s > y0 - m) all.addPath(path); return all; }
}
// The same for pieces of line that carry their own box.
export const boxed = (path, pts) => { const b = [1e9, 1e9, -1e9, -1e9]; for (const [x, y] of pts) { b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y); } return { path, b }; };
export const joined = (list, [x0, y0, x1, y1]) => { const all = new Path2D(); for (const { path, b } of list) if (b[0] < x1 + 5 && b[2] > x0 - 5 && b[1] < y1 + 5 && b[3] > y0 - 5) all.addPath(path); return all; };

// The part of some closed outlines that lies in or near the box. Cutting them first is far quicker than drawing them whole.
export function cropped(loops, [x0, y0, x1, y1]) {
  const out = new Path2D(), m = 12;
  for (let q of loops) {
    for (const [k, v, s] of [[0, x0 - m, 1], [0, x1 + m, -1], [1, y0 - m, 1], [1, y1 + m, -1]]) { // keep what lies inside of each side in turn
      const next = []; for (let i = 0; i < q.length; i++) { const a = q[i ? i - 1 : q.length - 1], b = q[i], p = (a[k] - v) * s >= 0, r = (b[k] - v) * s >= 0; if (p !== r) { const t = (v - a[k]) / (b[k] - a[k]); next.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); } if (r) next.push(b); }
      q = next;
    }
    q.forEach(([x, y], i) => out[i ? 'lineTo' : 'moveTo'](x, y)); if (q.length) out.closePath();
  }
  return out;
}

export function blur(a, r, X = GW, Y = GH) { // a soft blur, across and down, done in place
  const row = new Float32Array(Math.max(X, Y));
  for (let pass = 0; pass < 2; pass++) for (const [step, len, lines, next] of [[1, X, Y, X], [X, Y, X, 1]]) for (let l = 0; l < lines; l++) {
    const o = l * next; for (let q = 0; q < len; q++) row[q] = a[o + q * step];
    let s = 0; for (let q = -r; q <= r; q++) s += row[clamp(q, 0, len - 1)];
    for (let q = 0; q < len; q++) { a[o + q * step] = s / (2 * r + 1); s += row[Math.min(len - 1, q + r + 1)] - row[Math.max(0, q - r)]; }
  }
  return a;
}
