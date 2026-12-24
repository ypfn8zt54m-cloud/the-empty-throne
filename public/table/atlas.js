// The drawn map, part one: turns the land into shapes, names and places for things. Done once per game.
// The picture of the ground itself is made in ground.js, which reads what is worked out here.
import { mulberry, makeNoise } from '/shared/world.js';
import { shieldSVG } from '/shared/emblems.js';
import { W, H, GW, GH, CELL, cellOf } from '/shared/land.js';
import { TAU, lerp, clamp, smoothstep, rgb, blur, deep, Quilt, boxed, DW, DH, DM } from './tools.js';
import { survey, seaPicture } from './ground.js';
export * from './tools.js';

const N = GW * GH;

// ------------------------------------------------------------------ turning cells into smooth shapes
function outline(w) {
  const lab = new Int16Array(N), nz = makeNoise(w.seed ^ 0x3131);
  for (let k = 0; k < N; k++) lab[k] = w.L[k] > 0 ? w.own[k] : w.lake[k] ? -2 : -1;
  const CW = GW + 1, node = new Map(), edges = [];
  const add = (a, b, p, q) => { const e = { a, b, p, q, done: false }; edges.push(e); for (const c of [a, b]) { if (!node.has(c)) node.set(c, []); node.get(c).push(e); } };
  for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) {
    const k = y * GW + x;
    if (x < GW - 1 && lab[k] !== lab[k + 1]) add(y * CW + x + 1, (y + 1) * CW + x + 1, lab[k], lab[k + 1]);
    if (y < GH - 1 && lab[k] !== lab[k + GW]) add((y + 1) * CW + x, (y + 1) * CW + x + 1, lab[k], lab[k + GW]);
  }
  const chains = [];
  const walk = (start, e) => {
    const ids = [start], pair = [e.p, e.q]; let c = start;
    while (e && !e.done) { e.done = true; c = e.a === c ? e.b : e.a; ids.push(c); if (node.get(c).length !== 2) break; e = node.get(c).find((x) => !x.done); }
    chains.push({ ids, pair, loop: ids[0] === c && node.get(c).length === 2 });
  };
  for (const [c, list] of node) if (list.length !== 2) for (const e of list) if (!e.done) walk(c, e);
  for (const e of edges) if (!e.done) walk(e.a, e);
  // Smooth the staircase, then roughen it by place, so that two neighbours always share the same line.
  for (const ch of chains) {
    let p = ch.ids.map((c) => [(c % CW) * CELL, Math.floor(c / CW) * CELL]);
    const m = p.length;
    for (let it = 0; it < 5; it++) p = p.map((v, i) => { const a = ch.loop ? p[(i - 1 + m - 1) % (m - 1)] : p[i - 1], b = ch.loop ? p[(i + 1) % (m - 1)] : p[i + 1]; return a && b ? [(a[0] + 2 * v[0] + b[0]) / 4, (a[1] + 2 * v[1] + b[1]) / 4] : v; });
    if (ch.loop) p[m - 1] = p[0];
    const q = [p[0]];
    for (let i = 1; i < m; i++) for (const t of [0.5, 1]) q.push([lerp(p[i - 1][0], p[i][0], t), lerp(p[i - 1][1], p[i][1], t)]);
    const s = ch.pair.some((v) => v < 0) ? 1 : 0.7;
    ch.pts = q.map(([x, y], i) => {
      const calm = 0.35 + 0.65 * clamp(nz(x * 0.008 + 3, y * 0.008) * 1.6 + 0.6, 0, 1), end = !ch.loop && (i === 0 || i === q.length - 1), f = end ? 0.7 : s * calm + (1 - calm) * 0.3;
      return [x + (nz(x * 0.06, y * 0.06) * 3.4 + nz(x * 0.19 + 9, y * 0.19) * 1.7) * f, y + (nz(x * 0.06 + 50, y * 0.06) * 3.4 + nz(x * 0.19, y * 0.19 + 9) * 1.7) * f];
    });
    ch.path = new Path2D(); ch.pts.forEach(([x, y], i) => ch.path[i ? 'lineTo' : 'moveTo'](x, y));
  }
  const loops = (test) => { // join the chains around every cell group that passes the test
    const all = [], left = chains.filter((c) => test(c.pair[0]) !== test(c.pair[1])), at = new Map(), used = new Set();
    for (const c of left) for (const e of [c.ids[0], c.ids[c.ids.length - 1]]) { if (!at.has(e)) at.set(e, []); at.get(e).push(c); }
    for (const c0 of left) {
      if (used.has(c0)) continue;
      let c = c0, end = c0.ids[0]; const from = end, loop = [];
      for (;;) {
        used.add(c); const fwd = c.ids[0] === end, pts = fwd ? c.pts : [...c.pts].reverse();
        for (const p of pts) loop.push(p);
        end = fwd ? c.ids[c.ids.length - 1] : c.ids[0]; if (end === from) break;
        const next = at.get(end).find((x) => !used.has(x)); if (!next) break; c = next;
      }
      all.push(loop);
    }
    return all;
  };
  const area = (test) => { const path = new Path2D(); for (const l of loops(test)) { l.forEach(([x, y], i) => path[i ? 'lineTo' : 'moveTo'](x, y)); path.closePath(); } return path; };
  return { chains, loops, area, lab };
}

const soften = (pts, passes) => { let q = pts; for (let it = 0; it < passes; it++) q = q.map((v, i) => (i && i < q.length - 1 ? [(q[i - 1][0] + 2 * v[0] + q[i + 1][0]) / 4, (q[i - 1][1] + 2 * v[1] + q[i + 1][1]) / 4] : v)); return q; };
const line = (q) => { const p = new Path2D(); q.forEach(([x, y], i) => { if (!i) p.moveTo(x, y); else if (i < q.length - 1) p.quadraticCurveTo(x, y, (x + q[i + 1][0]) / 2, (y + q[i + 1][1]) / 2); else p.lineTo(x, y); }); return p; };
// A long line in pieces, each with a box around it, so that only the pieces in sight are drawn.
function pieces(q, round) {
  const out = [], n = round ? 14 : 30, mid = (i) => [(q[i][0] + q[i + 1][0]) / 2, (q[i][1] + q[i + 1][1]) / 2];
  for (let s = 0; s < q.length - 1; s += n) {
    const e = Math.min(s + n, q.length - 1), p = new Path2D(); p.moveTo(...(s && round ? mid(s) : q[s]));
    for (let i = s + 1; i <= e; i++) if (round && i < q.length - 1) p.quadraticCurveTo(...q[i], ...mid(i)); else p.lineTo(...q[i]);
    out.push(boxed(p, q.slice(s, e + 2)));
  }
  return out;
}
// Smoothing pulls a road away from the side road that ended on it, so loose ends are tied to the nearest line again.
function smoothRoads(lists) {
  const out = lists.map((l) => soften(l, 4));
  out.forEach((l, i) => { for (const e of [0, l.length - 1]) { let best = null; out.forEach((o, j) => { if (j !== i) for (const p of o) { const d = Math.hypot(p[0] - l[e][0], p[1] - l[e][1]); if (d < 5 && (!best || d < best[0])) best = [d, p]; } }); if (best) l[e] = [...best[1]]; } });
  return out;
}

// ------------------------------------------------------------------ the sea
// How far every point is from the real, drawn coast: above 0 in the water, below 0 on land. One value for each 2 units.
function distances(land) {
  const c = document.createElement('canvas'); c.width = DW; c.height = DH;
  const x = c.getContext('2d', { willReadFrequently: true }); x.setTransform(0.5, 0, 0, 0.5, DM / 2, DM / 2); x.fill(land, 'evenodd');
  const px = x.getImageData(0, 0, DW, DH).data, out = new Float32Array(DW * DH);
  const pass = (f, n, d, v, z) => { // squared distance along one line (Felzenszwalb)
    let k = 0; v[0] = 0; z[0] = -1e9; z[1] = 1e9;
    const meet = (q, p) => (f[q] + q * q - f[p] - p * p) / (2 * q - 2 * p);
    for (let q = 1; q < n; q++) { let s = meet(q, v[k]); while (s <= z[k]) s = meet(q, v[--k]); v[++k] = q; z[k] = s; z[k + 1] = 1e9; }
    k = 0; for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; d[q] = (q - v[k]) ** 2 + f[v[k]]; }
  };
  for (const side of [1, -1]) {
    const g = new Float64Array(DW * DH), f = new Float64Array(DW), d = new Float64Array(DW), v = new Int32Array(DW), z = new Float64Array(DW + 1);
    for (let k = 0; k < g.length; k++) g[k] = (px[k * 4 + 3] > 127) === (side > 0) ? 0 : 1e8;
    for (let i = 0; i < DW; i++) { for (let j = 0; j < DH; j++) f[j] = g[j * DW + i]; pass(f, DH, d, v, z); for (let j = 0; j < DH; j++) g[j * DW + i] = d[j]; }
    for (let j = 0; j < DH; j++) { for (let i = 0; i < DW; i++) f[i] = g[j * DW + i]; pass(f, DW, d, v, z); for (let i = 0; i < DW; i++) out[j * DW + i] += side * Math.max(0, Math.sqrt(d[i]) * 2 - 1); }
  }
  return out;
}

// Engraved lines that follow the coast, wander more the further out they are, and break up before they end.
const RINGS = [2.6, 6, 10.6, 16.6, 24.5, 35, 48], FADE = [0.46, 0.27, 0.13]; // how strong the first two, the next two and the rest are
function waterlines(D, seed) {
  const nz = makeNoise(seed ^ 0x4a4a), F = new Float32Array(DW * DH);
  for (let k = 0; k < F.length; k++) { const d = D[k], i = k % DW, j = (k / DW) | 0; F[k] = d > 0 && d < 74 ? d + (nz(i * 0.055, j * 0.055) * 0.42 + nz(i * 0.017 + 70, j * 0.017) * 0.5) * Math.min(d, 34) * 0.62 : d; }
  const links = RINGS.map(() => new Map()), out = FADE.map((a) => ({ path: new Quilt(), a })), join = (m, a, b) => { for (const [p, q] of [[a, b], [b, a]]) { const e = m.get(p[2]); if (e) e.to.push(q); else m.set(p[2], { p, to: [q] }); } };
  for (let j = 0; j < DH - 1; j++) for (let i = 0; i < DW - 1; i++) {
    const k = j * DW + i, a = F[k], b = F[k + 1], c = F[k + DW + 1], d = F[k + DW], lo = Math.min(a, b, c, d), hi = Math.max(a, b, c, d);
    if (hi < 2 || lo > 49) continue;
    RINGS.forEach((v, n) => { // where the line crosses the four sides of this square; the third value names the side
      if (lo > v || hi <= v) return; const x = i * 2 - DM + 1, y = j * 2 - DM + 1, cut = [];
      if (a > v !== b > v) cut.push([x + (2 * (v - a)) / (b - a), y, k * 2]); if (b > v !== c > v) cut.push([x + 2, y + (2 * (v - b)) / (c - b), k * 2 + 3]);
      if (d > v !== c > v) cut.push([x + (2 * (v - d)) / (c - d), y + 2, (k + DW) * 2]); if (a > v !== d > v) cut.push([x, y + (2 * (v - a)) / (d - a), k * 2 + 1]);
      for (let q = 0; q + 1 < cut.length; q += 2) join(links[n], cut[q], cut[q + 1]);
    });
  }
  links.forEach((m, n) => {
    const { path } = out[Math.min(2, n >> 1)], gap = ([x, y]) => n && nz(x * 0.021 + n * 17, y * 0.021) + nz(x * 0.09, y * 0.09 + n * 9) * 0.35 > 0.42 - n * 0.09;
    const draw = (q) => { q = soften(q, 3).filter((_, i, l) => i % 2 === 0 || i === l.length - 1); for (let i = 0; i < q.length - 1; i += 12) { const part = q.slice(i, i + 13), to = path.at(...part[0]); part.forEach((p, j) => to[j ? 'lineTo' : 'moveTo'](p[0], p[1])); } };
    for (const start of m.values()) { // follow each line to its end, leaving gaps where it is worn away
      if (start.used) continue; let run = [], e = start; while (e && !e.used) { e.used = true; if (gap(e.p)) { if (run.length > 4) draw(run); run = []; } else run.push(e.p); e = e.to.map((p) => m.get(p[2])).find((o) => !o.used); }
      if (run.length > 4) draw(run);
    }
  });
  return out;
}
// Where the ground is high or the coast is wild it ends in a cliff. We look from the south, so only those faces show.
function cliffs(w, chains) {
  const nz = makeNoise(w.seed ^ 0x7c1f), r = mulberry(w.seed ^ 0xc1f), all = { face: new Quilt(), foot: new Quilt(), hatch: new Quilt(), high: new Quilt() };
  const steep = (x, y) => clamp(nz(x * 0.011 + 5, y * 0.011) * 1.5 + 0.12 + w.E[cellOf(x, y)] * 1.3, 0, 1);
  for (const c of chains) {
    const wet = c.pair.findIndex((v) => v < 0); if (wet < 0 || (c.pair[0] < 0 && c.pair[1] < 0)) continue;
    // Which side of the line is water: ask a few places along it and take the majority.
    let vote = 0; for (let q = 1; q < 8; q++) { const i = clamp(Math.floor((q / 8) * c.pts.length), 1, c.pts.length - 1), [ax, ay] = c.pts[i - 1], [bx, by] = c.pts[i], l = Math.hypot(bx - ax, by - ay) || 1; vote += w.L[cellOf(ax - ((by - ay) / l) * 6, ay + ((bx - ax) / l) * 6)] <= 0 ? 1 : -1; }
    const side = vote > 0 ? 1 : -1, n = c.pts.length;
    const h = c.pts.map(([x, y], i) => { const a = c.pts[Math.max(0, i - 3)], b = c.pts[Math.min(n - 1, i + 3)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, down = ((b[0] - a[0]) / l) * side; return down <= 0 ? 0 : Math.sqrt(down) * smoothstep(0.24, 0.62, steep(x, y)) * (3.1 + nz(x * 0.12, y * 0.12) * 1.5); });
    for (let i = 1; i < n; i++) {
      const [ax, ay] = c.pts[i - 1], [bx, by] = c.pts[i], p = h[i - 1], q = h[i]; if (p + q < 0.25) continue; const face = all.face.at(ax, ay), foot = all.foot.at(ax, ay), high = all.high.at(ax, ay), hatch = all.hatch.at(ax, ay);
      face.moveTo(ax, ay - 0.3); face.lineTo(bx, by - 0.3); face.lineTo(bx, by + q); face.lineTo(ax, ay + p); face.closePath();
      foot.moveTo(ax, ay + p); foot.lineTo(bx, by + q); high.moveTo(ax, ay - 0.5); high.lineTo(bx, by - 0.5);
      for (let u = r() * 0.5; u < 1; u += 0.34 + r() * 0.3) { const x = lerp(ax, bx, u), y = lerp(ay, by, u), g = lerp(p, q, u), s = r() * 0.3; hatch.moveTo(x, y + g * s); hatch.lineTo(x + (r() - 0.5) * 0.5, y + g * (s + 0.35 + r() * 0.4)); }
    }
  }
  return { ...all, steep };
}

// Rivers as shapes with two banks: thin at the spring, wide at the mouth, never quite even.
function streams(w, wide, D) {
  const nz = makeNoise(w.seed ^ 0x2f2f), water = [], flow = [], lines = [], mid = [], mouths = [];
  const across = (q, i) => { const a = q[Math.max(0, i - 1)], b = q[Math.min(q.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; };
  for (const r of w.rivers) {
    const sea = r.findIndex(([x, y]) => w.L[cellOf(x, y)] <= 0), end = sea < 0 ? r.length : Math.min(r.length, sea + 1); if (end < 4) continue;
    let q = soften(r.slice(0, end), 3); q = q.flatMap((p, i) => (i ? [[(q[i - 1][0] + p[0]) / 2, (q[i - 1][1] + p[1]) / 2], p] : [p]));
    const m = q.length; q = soften(q.map((p, i) => { const [nx, ny] = across(q, i), s = nz(p[0] * 0.07, p[1] * 0.07) * 1.9 * Math.min(1, i / 5, (m - 1 - i) / 5); return [p[0] + nx * s, p[1] + ny * s]; }), 1);
    const mouth = sea >= 0 || deep(D, ...q[m - 1]) > -12;
    if (mouth) { // on to the real water, which begins a little further than the cells say, bending towards it
      const unit = ([x, y]) => { const l = Math.hypot(x, y) || 1; return [x / l, y / l]; }, a = q[m - 4]; let p = q[m - 1], u = unit([p[0] - a[0], p[1] - a[1]]);
      for (let i = 0; i < 22 && deep(D, ...p) < 7; i++) { const g = unit([deep(D, p[0] + 4, p[1]) - deep(D, p[0] - 4, p[1]), deep(D, p[0], p[1] + 4) - deep(D, p[0], p[1] - 4)]); u = unit([u[0] + g[0] * 0.35, u[1] + g[1] * 0.35]); q.push((p = [p[0] + u[0] * 1.5, p[1] + u[1] * 1.5])); }
    }
    lines.push({ q, mouth, f: (i) => r[Math.min(end - 1, i >> 1)][2] });
  }
  for (const l of lines) if (!l.mouth) { // a stream that joins another ends in the middle of it
    const e = l.q[l.q.length - 1]; let best = null; for (const o of lines) if (o !== l) for (const p of o.q) { const d = Math.hypot(p[0] - e[0], p[1] - e[1]); if (d < 12 && (!best || d < best.d)) best = { d, p }; }
    if (best) l.q = soften([...l.q.slice(0, -2), ...[0.5, 1].map((t) => [lerp(l.q[l.q.length - 3][0], best.p[0], t), lerp(l.q[l.q.length - 3][1], best.p[1], t)])], 1);
  }
  for (const { q, mouth, f } of lines) {
    const L = [], R = [], m = q.length;
    q.forEach((p, i) => { const s = (wide(f(i)) / 2) * clamp(0.06 + i / 14, 0.06, 1) * (1 + nz(p[0] * 0.13 + 20, p[1] * 0.13) * 0.34) * (mouth ? 1 + smoothstep(9, 0, m - 1 - i) * 0.7 : 1), [nx, ny] = across(q, i); L.push([p[0] + nx * s, p[1] + ny * s]); R.push([p[0] - nx * s, p[1] - ny * s]); });
    const banks = [...L, ...R.reverse()], body = new Path2D(); banks.forEach(([x, y], i) => body[i ? 'lineTo' : 'moveTo'](x, y)); body.closePath(); water.push(boxed(body, banks)); flow.push(line(q.slice(2, mouth ? -6 : undefined))); for (const [i, [x, y]] of q.entries()) { const [nx, ny] = across(q, i); mid.push([x, y, wide(f(i)) / 2, Math.atan2(-nx, ny)]); } // where the water runs, half its width and its direction
    const e = mouth ? q.findLastIndex((p) => deep(D, ...p) < 0) : -1; if (e > 0) mouths.push([...q[e], wide(f(e)) * 0.85]);
  }
  return { water, flow, mid, mouths };
}

// ------------------------------------------------------------------ curved names
// Looks for the gently bent line inside an area that takes the largest letters. long: how many letter sizes the text is wide.
function bend(inside, long, room) {
  const dist = new Float32Array(N); for (let k = 0; k < N; k++) dist[k] = inside(k) ? 999 : 0;
  for (let y = 1; y < GH; y++) for (let x = 1; x < GW - 1; x++) { const k = y * GW + x; dist[k] = Math.min(dist[k], dist[k - 1] + 1, dist[k - GW] + 1, dist[k - GW - 1] + 1.41, dist[k - GW + 1] + 1.41); }
  for (let y = GH - 2; y >= 0; y--) for (let x = GW - 2; x > 0; x--) { const k = y * GW + x; dist[k] = Math.min(dist[k], dist[k + 1] + 1, dist[k + GW] + 1, dist[k + GW + 1] + 1.41, dist[k + GW - 1] + 1.41); }
  const spots = []; for (let k = 0; k < N; k += 3) if (dist[k] > 3) spots.push([dist[k], k]); spots.sort((a, b) => b[0] - a[0]);
  const tries = spots.filter((_, i) => i < 4 || i % Math.ceil(spots.length / 24) === 0).slice(0, 28); let best = null;
  for (const [d0, k] of tries) {
    const x = (k % GW + 0.5) * CELL, y = (((k / GW) | 0) + 0.5) * CELL, need = Math.min(d0 * 0.42, 9);
    const ray = (a) => { let l = 0; for (;; l += 6) { const X = ((x + Math.cos(a) * l) / CELL) | 0, Y = ((y + Math.sin(a) * l) / CELL) | 0; if (X < 1 || Y < 1 || X >= GW - 1 || Y >= GH - 1 || dist[Y * GW + X] < need) return Math.max(0, l - 6); } };
    for (let t = -64; t <= 64; t += 8) for (const b of [-16, -8, 0, 8, 16]) {
      const A = (t + b) * Math.PI / 180, B = (t + 180 - b) * Math.PI / 180, l = Math.min(ray(A), ray(B), 420), s = Math.min((l * 1.8) / long, d0 * CELL * room, 48) * (1 - (Math.abs(t) / 66) ** 2 * 0.88) * (1 - Math.abs(b) / 120);
      if (!best || s > best.s) best = { s, l, d: d0 * CELL, pts: [[x + Math.cos(B) * l, y + Math.sin(B) * l], [x, y], [x + Math.cos(A) * l, y + Math.sin(A) * l]] };
    }
  }
  return best;
}
export function curveText(ctx, text, b, size, o) { // o.halo may be left out
  const [p, m, q] = b.pts, c = [2 * m[0] - (p[0] + q[0]) / 2, 2 * m[1] - (p[1] + q[1]) / 2], at = (t) => [(1 - t) ** 2 * p[0] + 2 * t * (1 - t) * c[0] + t * t * q[0], (1 - t) ** 2 * p[1] + 2 * t * (1 - t) * c[1] + t * t * q[1]];
  const T = [[0, at(0)]]; for (let i = 1; i <= 60; i++) { const v = at(i / 60), u = T[i - 1]; T.push([u[0] + Math.hypot(v[0] - u[1][0], v[1] - u[1][1]), v]); }
  const len = T[60][0], pos = (s) => { s = clamp(s, 0, len - 0.01); const i = T.findIndex((v) => v[0] > s), a = T[i - 1], z = T[i], f = (s - a[0]) / (z[0] - a[0]); return [lerp(a[1][0], z[1][0], f), lerp(a[1][1], z[1][1], f), Math.atan2(z[1][1] - a[1][1], z[1][0] - a[1][0])]; };
  ctx.font = `${size}px Fell`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const gap = size * o.gap, ws = [...text].map((ch) => ctx.measureText(ch).width + gap), total = ws.reduce((a, v) => a + v, -gap); let s = (len - total) / 2;
  const put = [...text].map((ch, i) => { const v = [ch, ...pos(s + (ws[i] - gap) / 2)]; s += ws[i]; return v; });
  for (const pass of o.halo ? [0, 1] : [1]) for (const [ch, x, y, a] of put) { ctx.save(); ctx.translate(x, y); ctx.rotate(a); if (!pass) { ctx.strokeStyle = o.halo; ctx.lineWidth = size * 0.16; ctx.lineJoin = 'round'; ctx.strokeText(ch, 0, 0); } else { ctx.fillStyle = o.ink; ctx.fillText(ch, 0, 0); } ctx.restore(); }
  return put;
}
export const fit = (ctx, text, b, gap, max, room = 1.1) => { ctx.font = '100px Fell'; const width = ctx.measureText(text).width / 100 + gap * (text.length - 1); return Math.min(max, (b.l * 2 * 0.9) / width, b.d * room); };

// ------------------------------------------------------------------ farmland, forests and mountains
// Open fields: a patchwork of blocks around each settlement, every block cut into long strips.
// Neighbouring blocks share their corners, so the patchwork has no gaps. `rank` says which blocks come first.
function farmland(w, wet, busy) {
  const nz = makeNoise(w.seed ^ 0x1f1f), out = new Map(), taken = new Uint8Array(N);
  const homes = [...w.villages.map((v) => ({ v, x: v.x, y: v.y, inner: 6.6 + v.size * 2.1, outer: v.kind === 'mining' || v.kind === 'logging' ? 0 : 19 + v.size * 3.6 - (v.kind === 'fishing' ? 6 : 0) })),
    ...w.provinces.map((v) => ({ v, x: v.x, y: v.y, inner: v.kind === 'capital' ? 21 : v.kind === 'home' ? 17 : 12.5, outer: v.kind === 'capital' ? 42 : v.kind === 'home' ? 36 : 28 }))];
  for (const h of homes) {
    const r = mulberry(cellOf(h.x, h.y) * 13 + 5), tilt = r() * TAU, c = Math.cos(tilt), s = Math.sin(tilt), blocks = [];
    const corner = (i, j) => { const u = i * 8.4 + 2, v = j * 6.2 + 1, x = h.x + u * c - v * s, y = h.y + (u * s + v * c) * 0.8; return [x + nz(x * 0.09, y * 0.09) * 3.2, y + nz(x * 0.09 + 40, y * 0.09) * 2.6]; };
    if (h.outer) for (let j = -6; j < 6; j++) for (let i = -5; i < 5; i++) {
      const q = [corner(i, j), corner(i + 1, j), corner(i + 1, j + 1), corner(i, j + 1)], x = (q[0][0] + q[2][0]) / 2, y = (q[0][1] + q[2][1]) / 2, d = Math.hypot(x - h.x, (y - h.y) * 1.25), luck = r(), turn = r() < 0.42, crops = Array.from({ length: 7 }, () => Math.floor(r() * 6)), main = Math.floor(r() * 6);
      if (d < h.inner + 2 || d > h.outer || luck < 0.12) continue;
      const spots = [[x, y], ...q, ...q.map((p, n) => [(p[0] + q[(n + 1) % 4][0]) / 2, (p[1] + q[(n + 1) % 4][1]) / 2])].map(([a, b]) => cellOf(a, b));
      if (spots.some((k) => !(w.L[k] > 4) || wet[k] || busy[k] || taken[k] || w.E[k] > 0.42) || homes.some((o) => o !== h && Math.hypot(o.x - x, (o.y - y) * 1.25) < o.inner + 5)) continue;
      blocks.push({ q: turn ? [q[1], q[2], q[3], q[0]] : q, crops: crops.map((v) => (r() < 0.72 ? main : v)), rank: d + luck * 7, x, y });
    }
    blocks.sort((a, b) => a.rank - b.rank);
    for (const { q } of blocks) for (let u = 0; u <= 1; u += 0.25) for (let t = 0; t <= 1; t += 0.25) taken[cellOf(lerp(lerp(q[0][0], q[1][0], u), lerp(q[3][0], q[2][0], u), t), lerp(lerp(q[0][1], q[1][1], u), lerp(q[3][1], q[2][1], u), t))] = 1;
    out.set(h.v, blocks);
  }
  return { of: out, taken };
}

// Forest as one thick cover with clear edges, not trees sown evenly: 0 is open ground, 1 is deep forest.
const WOODS = { deepwood: 0.36, highlands: 0.06, riverlands: -0.06, coast: -0.05, marches: -0.2 };
function forest(w, blocked) {
  const nz = makeNoise(w.seed ^ 0x222), F = new Float32Array(N), bias = new Float32Array(N); for (let k = 0; k < N; k++) bias[k] = WOODS[w.provinces[w.own[k]].biome];
  blur(bias, 6); // so that a forest does not stop dead at a border
  for (let k = 0; k < N; k++) {
    if (!(w.L[k] > 4) || w.E[k] > 0.64) continue;
    const x = (k % GW) * CELL, y = ((k / GW) | 0) * CELL, v = nz(x * 0.0125, y * 0.0125) * 0.8 + nz(x * 0.036, y * 0.036) * 0.3 + nz(x * 0.1, y * 0.1) * 0.13 + bias[k];
    F[k] = smoothstep(0.16, 0.24, v) * smoothstep(0.64, 0.56, w.E[k]) * (blocked[k] ? 0 : 1);
  }
  return F;
}

// Where peaks, hills and trees stand. Peaks are small: never wider than a castle.
function relief(w, wet, busy, woods) {
  const r = mulberry(w.seed ^ 0x777), nz = makeNoise(w.seed ^ 0x909), out = [], grid = new Map();
  const near = (x, y, gap, flat) => { const cx = (x / 10) | 0, cy = (y / 10) | 0, m = Math.ceil(gap / 10); for (let j = -m; j <= m; j++) for (let i = -m; i <= m; i++) for (const o of grid.get((cx + i) * 1000 + cy + j) ?? []) if (Math.hypot(o.x - x, (o.y - y) * flat) < Math.max(o.gap, gap)) return true; return false; };
  const put = (kind, x, y, s, gap, k) => { const o = { kind, x, y, s, gap, v: r(), e: w.E[k], own: w.main[k] ? w.own[k] : -1 }; out.push(o); if (!gap) return; const g = ((x / 10) | 0) * 1000 + ((y / 10) | 0); if (!grid.has(g)) grid.set(g, []); grid.get(g).push(o); };
  const high = []; for (let k = 0; k < N; k++) if (w.L[k] > 6 && !busy[k] && w.E[k] > 0.3) high.push([w.E[k] + r() * 0.07, k]);
  high.sort((a, b) => b[0] - a[0]);
  // The highest ground first, so the great peaks line up along the crest and lesser ones crowd around them.
  for (const [e, k] of high) {
    const x = (k % GW + r()) * CELL, y = (((k / GW) | 0) + r()) * CELL;
    if (e > 0.56 && (e > 0.63 || r() < 0.4)) { const s = clamp(2.5 + (e - 0.56) * 9.5, 2.4, 5.4) * (0.82 + r() * 0.34); if (!near(x, y, s * 1.22, 1.9)) put('peak', x, y, s, s * 1.22, k); }
    else if (e > 0.34) { const s = 2.8 + r() * 1.6; if (nz(x * 0.03, y * 0.03) > -0.12 && !near(x, y, s * 2.2, 1.6)) put('hill', x, y, s, s * 2.2, k); }
    if (e < 0.7 && r() < 0.05) put('rock', x, y, 0.5 + r() * 0.7, 0, k);
  }
  const plant = (x, y, k, s) => { const fir = nz(x * 0.02 + 30, y * 0.02) * 0.5 + r() * 0.42 + w.E[k] * 1.25 - 0.1; put(fir > 0.46 ? 'fir' : 'leaf', x, y, s, 0, k); };
  for (let j = 0, y0 = 2; y0 < H; y0 += 2.55, j++) for (let x0 = (j % 2) * 1.7; x0 < W; x0 += 3.3) { // the forest itself, tree by tree
    const x = x0 + (r() - 0.5) * 2.6, y = y0 + (r() - 0.5) * 2, k = cellOf(x, y), f = woods[k]; if (!f || busy[k] || r() > f * 1.15) continue;
    if (w.E[k] > 0.5 && near(x, y, 2, 1.4)) continue;
    plant(x, y, k, 1.45 + r() * 0.7);
  }
  for (let y0 = 4; y0 < H; y0 += 13) for (let x0 = 4; x0 < W; x0 += 14) { // and a few trees that stand alone or in small groups
    const x = x0 + r() * 13, y = y0 + r() * 12, k = cellOf(x, y), n = r() < 0.3 ? 3 : 1; if (woods[k] || !(w.L[k] > 5) || w.E[k] > 0.52 || r() > 0.4 + WOODS[w.provinces[w.own[k]].biome]) continue;
    for (let i = 0; i < n; i++) { const X = x + (i ? (r() - 0.5) * 7 : 0), Y = y + (i ? (r() - 0.5) * 4.5 : 0), q = cellOf(X, Y); if (!busy[q] && w.L[q] > 4) plant(X, Y, q, 1.35 + r() * 0.75); }
  }
  return out.sort((a, b) => a.y - b.y);
}

// ------------------------------------------------------------------ everything together
export function makeAtlas(w) {
  const lines = smoothRoads([...w.roads, ...w.tracks]); w.roads = lines.slice(0, w.roads.length); w.tracks = lines.slice(w.roads.length);
  const o = outline(w), P = w.provinces, land = o.area((l) => l >= 0), lakes = o.area((l) => l === -2), coast = new Path2D(), shore = new Path2D(), edge = new Quilt();
  for (const c of o.chains) { if (c.pair.includes(-1)) coast.addPath(c.path); if (c.pair.includes(-2)) shore.addPath(c.path); }
  for (const c of o.chains) if (c.pair.some((v) => v < 0)) for (let i = 0; i < c.pts.length - 1; i += 10) { const part = c.pts.slice(i, i + 11), path = edge.at(...part[0]); part.forEach(([x, y], j) => path[j ? 'lineTo' : 'moveTo'](x, y)); }
  const inland = o.chains.filter((c) => c.pair[0] >= 0 && c.pair[1] >= 0).flatMap((c) => pieces(c.pts).map((p) => ({ pair: c.pair, ...p })));
  const names = P.map((p) => bend((k) => o.lab[k] === p.id && w.main[k] && Math.hypot((k % GW) * CELL - p.x, ((k / GW) | 0) * CELL - p.y) > 24, p.name.length * 0.56, 1.1));
  const wide = (f) => clamp(0.45 + Math.sqrt(Math.max(0, f - 160)) * 0.042, 0.6, 4.2);
  const wet = new Float32Array(N); for (const r of w.rivers) for (const p of r) wet[cellOf(p[0], p[1])] = wide(p[2]); // which cells hold a river
  const D = distances(land), river = streams(w, wide, D), bridges = [];
  for (const l of lines) for (let i = 1; i < l.length - 1; i++) { // a bridge wherever a road goes over running water
    const [x, y] = l[i], a = Math.atan2(l[i + 1][1] - l[i - 1][1], l[i + 1][0] - l[i - 1][0]); let best = null, near = 3.2;
    for (const m of river.mid) { const d = Math.abs(m[0] - x) + Math.abs(m[1] - y); if (d < near) { near = d; best = m; } }
    if (!best) continue; const cross = Math.sin(best[3] - a); if (Math.abs(cross) < 0.4) continue;
    const s = ((best[0] - x) * Math.sin(best[3]) - (best[1] - y) * Math.cos(best[3])) / cross, bx = x + Math.cos(a) * s, by = y + Math.sin(a) * s;
    if (Math.abs(s) < 4 && !bridges.some((b) => Math.hypot(b.x - bx, b.y - by) < 9)) bridges.push({ kind: 'bridge', x: bx, y: by, a, w: Math.max(1, best[2] * 2) / Math.abs(cross) });
  }
  for (const v of w.villages) harbour(v, w);
  const way = lines.flatMap((l) => l.flatMap((p, i) => (i ? [[(p[0] + l[i - 1][0]) / 2, (p[1] + l[i - 1][1]) / 2], p] : [p])));
  for (const v of [...w.villages, ...P]) { // houses keep off the water and off the roads
    const near = river.mid.filter(([x, y]) => Math.abs(x - v.x) < 42 && Math.abs(y - v.y) < 34); v.wet = (x, y) => deep(D, x, y) > -2.4 || near.some((q) => Math.hypot(q[0] - x, q[1] - y) < q[2] + 1.7);
    v.paths = way.filter(([x, y]) => Math.abs(x - v.x) < 42 && Math.abs(y - v.y) < 34);
  }
  // Ground that must stay clear of fields and trees.
  const busy = Uint8Array.from(wet, (v) => (v ? 1 : 0)), mark = (to, x, y, rx, ry) => { for (let j = -ry; j <= ry; j += 3) for (let i = -rx; i <= rx; i += 3) if (rx < 3 || (i / rx) ** 2 + (j / ry) ** 2 <= 1) to[cellOf(x + i, y + j)] = 1; };
  for (const l of lines) for (const [x, y] of l) mark(busy, x, y, 1, 1);
  const farms = farmland(w, wet, busy), blocked = Uint8Array.from(busy, (v, k) => v || farms.taken[k]);
  for (const p of P) { const [a, b] = p.kind === 'capital' ? [27, 19] : p.kind === 'home' ? [22, 15] : [15, 10]; mark(blocked, p.x, p.y + 1, a, b); }
  for (const v of w.villages) mark(blocked, v.x, v.y, 8 + v.size * 2.2, 6 + v.size * 1.4);
  const woods = forest(w, blocked), cliff = cliffs(w, o.chains);
  const at = { w, o, land, lakes, coast, shore, edge, inland, names, wet, wide, bridges, farms, woods, D, cliff, water: river.water, flow: river.flow, mouths: river.mouths, rivers: w.rivers, rings: waterlines(D, w.seed), relief: relief(w, wet, blocked, woods), roads: w.roads.flatMap((l) => pieces(l, true)), tracks: w.tracks.flatMap((l) => pieces(l, true)), ground: o.loops((l) => l >= 0), realms: null, arms: new Map(), grounds: [], sheets: new Map(), towns: new Map() };
  at.base = survey(at); at.sea = seaPicture(at); at.notes = ornaments(at);
  return at;
}
// The nearest open water, for jetties and boats.
function harbour(v, w) { v.sea = null; for (let d = 6; d < 24 && !v.sea; d += 2) for (let a = 0; a < TAU; a += 0.35) { const x = v.x + Math.cos(a) * d, y = v.y + Math.sin(a) * d, k = cellOf(x, y); if (w.L[k] < -1 && !w.lake[k]) { v.sea = [x, y, a]; break; } } }

// Empty sea for the title and the compass. The corners where the big screen keeps its lists come last.
function ornaments(at) {
  const free = (hw, hh, bad) => { let best = null; for (let y = 80 + hh; y <= H - 80 - hh; y += 10) for (let x = 120 + hw; x <= W - 120 - hw; x += 10) { let d = 1e9; for (const i of [-1, -0.5, 0, 0.5, 1]) for (const j of [-1, 0, 1]) d = Math.min(d, deep(at.D, x + i * hw, y + j * hh)); if (d < 14 || bad?.(x, y)) continue; const s = Math.min(d, 60) - (x < 420 && y < 400 ? 40 : 0) - (x > 1150 && y > 500 ? 26 : 0) - (y < 170 && x > 600 && x < 1000 ? 50 : 0) + (y / H) * 12; if (!best || s > best.s) best = { x, y, s }; } return best; };
  let title = null; for (const k of [1, 0.84, 0.7, 0.58]) { const f = free(158 * k, 40 * k); if (f) { title = { ...f, k }; break; } }
  let rose = null; for (const k of [1, 0.8, 0.62]) { const f = free(58 * k, 62 * k, (x, y) => title && Math.abs(x - title.x) < 185 * title.k + 70 * k && Math.abs(y - title.y) < 50 * title.k + 75 * k); if (f) { rose = { ...f, k }; break; } }
  return { title, rose };
}

const TALL = { capital: 60, home: 40, wild: 28 };
// Who holds what right now: an outline, a colour, a shield and a place for the name of each house.
export function gather(at, pub) {
  const { w, o } = at; pub.provinces.forEach((v, i) => { w.provinces[i].now = v; });
  for (const v of w.villages) v.ruin = null; for (const v of pub.provinces) for (const b of v.burnt ?? []) w.villages[b.id].ruin = b; // when it burned, and under whose banners
  const owner = pub.provinces.map((v) => v.owner ?? -1), key = owner.join() + pub.players.map((p) => p.color + p.emblem + p.house);
  if (at.realms?.key === key) return at.realms;
  const list = pub.players.map((p) => {
    const lands = owner.flatMap((v, i) => (v === p.id ? [i] : [])), mine = (l) => l >= 0 && owner[l] === p.id;
    const clear = (k) => lands.every((l) => { const dx = (k % GW) * CELL - w.provinces[l].x, dy = ((k / GW) | 0) * CELL - w.provinces[l].y, half = w.provinces[l].name.length * 4.4 + 4; return dx < -Math.max(44, half) || dx > Math.max(28, half) || dy < -TALL[w.provinces[l].kind] || dy > 30; }); // room for the castle, its flag, its arms and its name
    return { name: 'House ' + p.house, color: p.color, c: rgb(p.color), lands, seat: lands.includes(p.home) ? p.home : lands[0], shield: shield(at, p), path: o.area(mine), bend: lands.length > 1 ? bend((k) => mine(o.lab[k]) && w.main[k] && clear(k), (p.house.length + 6) * 0.61, 1.6) : null };
  });
  return (at.realms = { key, owner, list });
}
function shield(at, p) {
  const key = p.color + p.emblem; if (at.arms.has(key)) return at.arms.get(key);
  const i = new Image(); i.onload = () => at.onChange?.(); at.arms.set(key, i);
  i.src = 'data:image/svg+xml,' + encodeURIComponent(shieldSVG(p.color, p.emblem, 200).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ')); return i;
}
