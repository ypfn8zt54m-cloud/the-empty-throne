// The drawn map, part three: everything that moves, drawn over the still picture on every frame.
// Where a thing is follows only from the clock and fixed seeds, so any moment can be drawn by itself.
import { mulberry, makeNoise } from '/shared/world.js';
import { W, H, GW, GH, CELL, Heap, cellOf } from '/shared/land.js';
import { TAU, lerp, clamp, smoothstep, gather } from './atlas.js';
import { gameTime } from '/clock.js';
import { homesOf, suburb, townSize, flagTop, vassalPole } from './paint.js';
import { wallsOut } from './towns.js';
import { SMOKE, BLACK, DUST, SPRAY, COLD, sheet, put, puff, hash, cogs, boats, traffic, people, herd, mills, horsemen, flags, wave, flames, glow, bird, stain } from './figures.js';
import { battles, siege, battleSpot } from './battle.js';
export { battleSpot };

// ------------------------------------------------------------------ worked out once per game
// Who travels where, and where waves break, beasts graze and mills stand.
function stir(at) {
  const { w, wet } = at, r = mulberry(w.seed ^ 0x6161), waves = [], ships = [], roads = [], mill = [], wheels = [], fishers = [], herds = [];
  const { title, rose } = at.notes, paper = (x, y) => (title && Math.abs(x - title.x) < 168 * title.k && Math.abs(y - title.y) < 48 * title.k) || (rose && Math.hypot(x - rose.x, y - rose.y) < 62 * rose.k); // nothing swims over the title or the compass
  for (let i = 0; i < 2600 && waves.length < 300; i++) { const x = r() * W, y = r() * H, k = cellOf(x, y); if (w.L[k] < -20 && !w.lake[k] && !paper(x, y)) waves.push([x, y, 3 + r() * 6, r()]); }
  // Ships sail between far-apart harbours, keeping off the shore.
  const ports = w.villages.filter((v) => v.sea).sort(() => r() - 0.5), g = 2, X = GW / g, Y = Math.floor(GH / g), node = (x, y) => clamp((y / CELL / g) | 0, 0, Y - 1) * X + clamp((x / CELL / g) | 0, 0, X - 1), depth = (c) => w.L[(((c / X) | 0) * g + 1) * GW + (c % X) * g + 1];
  for (let i = 0; i + 1 < ports.length && ships.length < 8; i += 2) {
    const a = ports[i], b = ports.slice(i + 1).sort((p, q) => Math.hypot(q.x - a.x, q.y - a.y) - Math.hypot(p.x - a.x, p.y - a.y))[Math.floor(r() * 3)] ?? ports[i + 1], s = node(a.sea[0], a.sea[1]), e = node(b.sea[0], b.sea[1]), dist = new Float64Array(X * Y).fill(1e9), prev = new Int32Array(X * Y).fill(-1), hp = new Heap(); dist[s] = 0; hp.push(0, s);
    while (hp.size) { const c = hp.pop(), d0 = hp.top; if (c === e) break; if (d0 > dist[c]) continue; const cx = c % X, cy = (c / X) | 0; for (let j = -1; j <= 1; j++) for (let q = -1; q <= 1; q++) { const nx = cx + q, ny = cy + j, n = ny * X + nx; if ((!q && !j) || nx < 0 || ny < 0 || nx >= X || ny >= Y) continue; const l = depth(n); if (l > -2 && n !== e) continue; const v = d0 + Math.hypot(q, j) * (l > -16 ? 5 : l > -30 ? 2 : 1) * (paper((nx + 0.5) * CELL * g, (ny + 0.5) * CELL * g) ? 9 : 1); if (v < dist[n]) { dist[n] = v; prev[n] = c; hp.push(v, n); } } }
    if (prev[e] < 0) continue; let pts = []; for (let c = e; c >= 0; c = prev[c]) pts.push([(c % X + 0.5) * CELL * g, (((c / X) | 0) + 0.5) * CELL * g]); if (pts.length < 14) continue; for (let it = 0; it < 5; it++) pts = pts.map((p, q) => (q && q < pts.length - 1 ? [(pts[q - 1][0] + 2 * p[0] + pts[q + 1][0]) / 4, (pts[q - 1][1] + 2 * p[1] + pts[q + 1][1]) / 4] : p)); ships.push({ ...measure(pts), speed: 4 + r() * 2.5, off: r() * 900, kind: r() > 0.6 ? 1 : 0 });
  }
  // Carts and horses keep to the roads. People on foot also use the tracks.
  for (const [lines, busy] of [[w.roads, true], [w.tracks, false]]) for (const l of lines) { if (l.length < 8) continue; const m = measure(l); for (let i = 0; i < clamp(m.len / (busy ? 55 : 80), 1, 5); i++) { const foot = !busy || r() < 0.4, kind = foot ? Math.floor(r() * 3) : Math.floor(r() * 4); roads.push({ ...m, foot, kind, n: foot ? 1 + Math.floor(r() * 3) : 1, speed: foot ? 1 + r() * 0.4 : kind === 2 ? 3.4 + r() : 1.8 + r() * 0.5, off: r() * 900 }); } }
  // A dry, open spot at some distance from a village, clear of houses, fields and woods.
  const built = (x, y) => w.provinces.some((p) => Math.hypot(x - p.x, y - p.y) < (p.kind === 'capital' ? 38 : 26)) || w.villages.some((v) => Math.hypot(x - v.x, y - v.y) < 8 + v.size * 2);
  const taken = (x, y) => { const k = cellOf(x, y); return !(w.L[k] > 3) || wet[k] || w.E[k] > 0.42 ? 9 : at.woods[k] * 2 + (at.farms.taken[k] ? 1 : 0); };
  const open = (v, from, to, need) => { let best = null; for (let i = 0; i < 26; i++) { const a = r() * TAU, d = lerp(from, to, r()), x = v.x + Math.cos(a) * d, y = v.y + Math.sin(a) * d * 0.85; if (built(x, y)) continue; let s = 0; for (let j = -1; j <= 1; j++) for (let q = -1; q <= 1; q++) s += taken(x + q * need, y + j * need * 0.7); if (s < 4 && (!best || s < best.s)) best = { x, y, s }; } return best; };
  for (const v of w.villages) {
    const { biome } = w.provinces[v.province], dry = v.kind !== 'mill' || r() < 0.45; // a village grinds its corn by water or by wind
    if (dry && v.size > 1 && v.kind !== 'mining' && r() < 0.6) { const s = open(v, 9 + v.size * 2, 16 + v.size * 3, 2.4); if (s) mill.push({ ...s, v, off: r() * 6 }); }
    if (!dry) { let best = null; for (const l of w.rivers) for (const [x, y] of l) { const d = Math.hypot(x - v.x, y - v.y); if (d < 22 && d > 5 + v.size * 2 && (!best || d < best.d)) best = { x, y, d }; } if (best) { const { x, y, d } = best, off = wet[cellOf(x, y)] / 2 + 1.5; wheels.push({ x, y, hx: x + ((v.x - x) / d) * off, hy: y + ((v.y - y) / d) * off, v, off: r() * 6 }); } }
    const sheep = v.kind === 'herding' || r() < (biome === 'highlands' || biome === 'marches' ? 0.8 : 0.3); if (sheep || r() < 0.6) { const s = open(v, 11 + v.size * 2, 26 + v.size * 3, 5); if (s) herds.push({ ...s, v, kind: sheep ? 0 : 1 + Math.floor(r() * 2), n: sheep ? 7 + v.size * 3 : 3 + v.size, off: r() * 99 }); }
    if (v.sea) for (let i = 0; i < (v.kind === 'fishing' ? 4 : 1); i++) { const a = v.sea[2] + (r() - 0.5) * 1.3, d = Math.hypot(v.sea[0] - v.x, v.sea[1] - v.y) + 5 + r() * 12, x = v.x + Math.cos(a) * d, y = v.y + Math.sin(a) * d; if (w.L[cellOf(x, y)] < -3) fishers.push({ x, y, off: r() * 9, v, i }); }
  }
  const flock = (n, k) => Array.from({ length: n }, () => ({ x: r() * W, y: r() * H, vx: 6 + r() * 5, vy: (r() - 0.5) * 4, n: k + Math.floor(r() * 4), off: r() * 9 }));
  const leaves = at.relief.filter((o) => o.kind === 'leaf').filter((_, i, a) => i % Math.ceil(a.length / 900) === 0).map((o) => [o.x, o.y, o.s * 1.9, r()]);
  return { waves, ships, roads, mills: mill, wheels, fishers, herds, leaves, surf: breakers(at, r), birds: flock(6, 3), geese: flock(4, 8), clouds: Array.from({ length: 5 }, () => ({ x: r() * 2400, y: r() * H, s: 0.7 + r() * 0.8, v: 5 + r() * 4 })), cloud: stain([24, 34, 50], w.seed ^ 0x99) };
}
// Short crests all along the coast. Neighbours keep nearly the same beat, so together they look like one wave.
function breakers({ w, o, cliff }, r) {
  const out = [], n = makeNoise(w.seed ^ 0x4242), deep = (x, y) => w.L[cellOf(x, y)];
  for (const c of o.chains) if (c.pair.includes(-1)) for (let i = 4, p = c.pts; i + 10 < p.length; i += 4) {
    const s = []; let turn = 0; for (let j = 0; j < 4; j++) { const [x, y] = p[i + j * 2], a = p[i + j * 2 - 4], b = p[i + j * 2 + 4], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = (a[1] - b[1]) / l, ny = (b[0] - a[0]) / l; turn += deep(x - nx * 10, y - ny * 10) - deep(x + nx * 10, y + ny * 10); s.push(x, y, nx, ny); }
    if (turn < 0) for (const j of [2, 3, 6, 7, 10, 11, 14, 15]) s[j] *= -1;
    for (let j = 0; j < 16; j += 4) if (s[j + 3] > 0) s[j + 1] += Math.sqrt(s[j + 3]) * smoothstep(0.24, 0.62, cliff.steep(s[j], s[j + 1])) * 3.7; // under a cliff they break at its foot
    if (deep(s[4] + s[6] * 12, s[5] + s[7] * 12) > -1.5) continue;
    const f = n(s[4] * 0.013, s[5] * 0.013) * 1.6 + r() * 0.05 + 4; out.push({ s, x: s[4], y: s[5], f }, { s, x: s[4], y: s[5], f: f + 0.5 });
  }
  return out;
}
function measure(pts) { const at = [0]; for (let i = 1; i < pts.length; i++) at.push(at[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); return { pts, at, len: at[at.length - 1] }; }
function along(m, t, rest = 40) { // there and back again, with a rest at each end
  const turn = m.len + rest, q = (t * m.speed + m.off) % (turn * 2), back = q > turn, s = clamp(back ? turn * 2 - q - rest : q, 0, m.len); let lo = 0, hi = m.at.length - 1; while (hi - lo > 1) { const c = (lo + hi) >> 1; if (m.at[c] <= s) lo = c; else hi = c; }
  const f = (s - m.at[lo]) / (m.at[hi] - m.at[lo] || 1), a = m.pts[lo], b = m.pts[hi], d = back ? -1 : 1; return { x: lerp(a[0], b[0], f), y: lerp(a[1], b[1], f), dx: (b[0] - a[0]) * d, dy: (b[1] - a[1]) * d, s, still: s <= 0 || s >= m.len };
}
// People who live here walk from door to door, never over a roof or a castle.
function folk({ w, wet }, v, homes, n) {
  if (v.folk?.homes === homes) return v.folk.list; const r = mulberry(cellOf(v.x, v.y) + 31), list = [];
  const s = v.size ? 0 : townSize(v) / (v.big ?? 1), inside = (x, y) => s && Math.abs(x - v.x) < (wallsOut(v) + 2.4) * s && y > v.y - 30 * s && y < v.y + 4 * s;
  const spot = () => { if (r() < 0.6) { const h = homes[(r() * homes.length) | 0]; return [h[0] - 0.5 * h[3], h[1] + 0.45]; } const a = r() * TAU, d = s ? 10 * s + r() * 12 : 2 + r() * (6 + v.size * 2); return [v.x + Math.cos(a) * d * 1.2, v.y + 1 + Math.sin(a) * d * 0.7]; };
  const clear = (a, b) => { for (let q = 0; q <= 8; q++) { const x = lerp(a[0], b[0], q / 8), y = lerp(a[1], b[1], q / 8), k = cellOf(x, y); if (!(w.L[k] > 2) || wet[k] || inside(x, y) || homes.some((h) => x > h[0] - 1.3 * h[3] && x < h[0] + 1.6 * h[3] && y > h[1] - 1.8 * h[3] && y < h[1] + 0.2)) return false; } return true; };
  for (let i = 0; i < n; i++) { const pts = []; for (let q = 0; q < 60 && pts.length < 7; q++) { const a = spot(), l = pts[pts.length - 1]; if (l ? Math.hypot(a[0] - l[0], a[1] - l[1]) < 9 && clear(l, a) : clear(a, a)) pts.push(a); } if (pts.length > 2) list.push({ ...measure(pts), speed: 0.6 + r() * 0.4, off: r() * 200, kind: [0, 1, 4, 5, 0, 1, 2][(r() * 7) | 0] }); }
  v.folk = { homes, list }; return list;
}

// ------------------------------------------------------------------ helpers for one frame
// Draws many small lines of a few strengths with one stroke for each strength.
const bins = new Uint8Array(8192);
function batch(ctx, list, steps, bin, style, trace) {
  const n = Math.min(list.length, bins.length); for (let i = 0; i < n; i++) bins[i] = bin(list[i], i);
  for (let s = 0; s < steps; s++) { let any = false; ctx.beginPath(); for (let i = 0; i < n; i++) if (bins[i] === s) { trace(list[i], i); any = true; } if (any) { style((s + 0.5) / steps); ctx.stroke(); } }
}
const SKIP = 255;
// Smoke rises, bends with the wind, spreads and thins out. p: the age of a puff, from 0 to 1.
function waft(ctx, tone, i, x, y, p, k, wind, sway) {
  const dark = tone === BLACK; ctx.globalAlpha = Math.min(1, p * 9) * (1 - p) ** 1.25 * (dark ? 0.85 : 0.8);
  puff(ctx, tone, i, x + (p * 2.2 + p * p * 7.5) * k * wind + Math.sin(p * 6 + sway) * 0.7 * p * k, y - p ** 0.85 * (dark ? 19 : 11) * k, (0.8 + p * (dark ? 4.4 : 3.4)) * k);
}
function plume({ ctx, t, wind, season }, x, y, seed, k, tone, n) {
  if (season === 3 && tone === SMOKE) tone = COLD; for (let i = n - 1; i >= 0; i--) { const a = t * (tone === BLACK ? 0.085 : 0.1) + i / n + seed; waft(ctx, tone, i + Math.floor(a), x, y, a % 1, k, wind, seed * 20 - t * 0.5); }
}
// From afar there are too many villages to build each smoke puff by puff: four loops of 24 pictures do for all.
const haze = (px, tone) => sheet('haze' + tone, px, 24, 4, [4, 31, 31, 4], (x, i, row) => { for (let j = 13; j >= 0; j--) waft(x, tone, row + (j & 1), 0, 0, ((j >> 1) + i / 24) / 7, j & 1 ? 2.2 : 1.9, 1, row * 1.6); }); // two layers, to show at this size

// ------------------------------------------------------------------ the frame
// t: seconds on a clock that never goes back.
export function life(ctx, at, pub, view, dpr, t) {
  const q = (at.stir ??= stir(at)), z = view.z, px = dpr * z, big = clamp(1.7 / z, 1, 1.9), fine = 1 / Math.sqrt(Math.max(1, z));
  ctx.setTransform(px, 0, 0, px, dpr * view.x, dpr * view.y); ctx.lineCap = ctx.lineJoin = 'round'; ctx.globalAlpha = 1; ctx.setLineDash([]); ctx.imageSmoothingQuality = 'low';
  const x0 = -view.x / z - 14, y0 = -view.y / z - 10, x1 = x0 + ctx.canvas.width / px + 28, y1 = y0 + ctx.canvas.height / px + 34, seen = (o) => o.x > x0 && o.x < x1 && o.y > y0 && o.y < y1;
  // One wind for smoke, dust and leaves. It freshens and drops, but never turns.
  const e = { ctx, at, pub, q, z, px, big, fine, t, x0, y0, x1, y1, seen, view, dpr, season: pub.season ?? 1, wind: 0.95 + Math.sin(t * 0.17) * 0.16 + Math.sin(t * 0.071 + 2) * 0.14 }; e.hearth = (x, y, seed, k, tone, n) => { plume(e, x, y, seed, k, tone, n); ctx.globalAlpha = 1; };
  // Travellers and herds keep away from sieges, revolts and battles.
  const trouble = [...at.w.provinces.filter((p) => pub.provinces[p.id].siege || pub.provinces[p.id].smoke), ...(at.fights ?? [])]; if (pub.battle) trouble.push(battleSpot(at, pub.battle.prov)); e.danger = (o, r) => trouble.some((p) => Math.hypot(p.x - o.x, p.y - o.y) < r);
  water(e); sailing(e); travel(e); pasture(e); villages(e); towns(e); battles(e); sky(e); ctx.globalAlpha = 1;
}

function water({ ctx, q, t, z, x0, x1, y0, y1, fine, at }) {
  const inside = (x, y) => x > x0 && x < x1 && y > y0 && y < y1;
  ctx.strokeStyle = '#eaf2ee'; // swell far out
  batch(ctx, q.waves, 6, ([x, y, , off]) => { const p = (t * 0.11 + off) % 1; return p < 0.5 && inside(x, y) ? (p * 12) | 0 : SKIP; }, (p) => { ctx.globalAlpha = Math.sin(p * Math.PI) * 0.4; ctx.lineWidth = 0.7 * fine; }, ([x, y, s, off]) => { const X = x + ((t * 0.11 + off) % 1) * 12; ctx.moveTo(X - s, y); ctx.quadraticCurveTo(X - s / 2, y - s * 0.36, X, y); ctx.quadraticCurveTo(X + s / 2, y - s * 0.36, X + s, y); });
  // Waves gather, run up the beach and draw back. Each crest is a thin line with a thicker middle: strokes are far cheaper than filled shapes.
  const run = (b) => { const p = (t * 0.105 + b.f) % 1; return p < 0.82 ? lerp(13, 0.4, (p / 0.82) ** 1.25) : lerp(0.4, 1.6, (p - 0.82) / 0.18); }, beat = (b) => (inside(b.x, b.y) ? (((t * 0.105 + b.f) % 1) * 12) | 0 : SKIP); ctx.strokeStyle = '#f4faf7';
  for (const [thick, trace] of [[z < 1.6 ? 0.8 : 0.4, (s, d) => { ctx.moveTo(s[0] + s[2] * d, s[1] + s[3] * d); ctx.bezierCurveTo(s[4] + s[6] * d, s[5] + s[7] * d, s[8] + s[10] * d, s[9] + s[11] * d, s[12] + s[14] * d, s[13] + s[15] * d); }], [1, (s, d) => { const X = (i) => s[i] + s[i + 2] * d, Y = (i) => s[i + 1] + s[i + 3] * d; ctx.moveTo((X(0) + 2 * X(4) + X(8)) / 4, (Y(0) + 2 * Y(4) + Y(8)) / 4); ctx.lineTo((X(4) + 2 * X(8) + X(12)) / 4, (Y(4) + 2 * Y(8) + Y(12)) / 4); }]].slice(0, z < 1.6 ? 1 : 2)) // from afar one line will do
    batch(ctx, q.surf, 12, beat, (p) => { ctx.globalAlpha = p < 0.82 ? (p / 0.82) ** 1.3 * 0.6 : 0.6 * (1 - (p - 0.82) / 0.2); ctx.lineWidth = (0.4 + p * 1.1) * thick * Math.max(0.55, fine); }, (b) => trace(b.s, run(b)));
  ctx.strokeStyle = '#eef6f6'; // light on the rivers, sliding downstream
  for (const [dash, speed, alpha, w] of [[[1.7, 8.5, 0.8, 13], 3.4, 0.5, 0.3], [[0.9, 15, 2.2, 21], 2.6, 0.38, 0.5]]) { ctx.globalAlpha = alpha; ctx.lineWidth = z < 2 ? 0.5 : w; ctx.setLineDash(dash); ctx.lineDashOffset = -t * speed; for (const f of at.flow) ctx.stroke(f); }
  ctx.setLineDash([]); ctx.globalAlpha = 1;
}

function sailing({ ctx, q, t, px, z, big, seen, season }) {
  if (z > 1.1) { const s = boats(px); for (const b of q.fishers) { if (!seen(b) || b.v.ruin || (season === 3 && b.i % 3)) continue; const x = b.x + Math.sin(t * 0.11 + b.off) * 2.2, y = b.y + Math.sin(t * 1.5 + b.off) * 0.16; put(ctx, s, b.i & 1, Math.cos(t * 0.11 + b.off) > 0 ? 0 : 1, x, y, 0.92); } }
  const ship = cogs(px * big * 0.9), k = 0.9 * big; for (const [i, m] of q.ships.entries()) {
    if (season === 3 && i % 2) continue; const s = along(m, t); if (!seen(s)) continue; const l = Math.hypot(s.dx, s.dy) || 1, ux = s.dx / l, uy = s.dy / l;
    if (!s.still) { ctx.lineWidth = 0.42 * k; ctx.strokeStyle = '#eef6f4'; for (const [a, b, o] of [[2.6, 6, 0.6], [6, 10.5, 0.34], [10.5, 16, 0.15]]) { ctx.globalAlpha = o; ctx.beginPath(); for (const w of [-1, 1]) for (const [d, r] of [[a, 0], [b, 1]]) ctx[r ? 'lineTo' : 'moveTo'](s.x - ux * d * k - uy * w * d * 0.24 * k, s.y - uy * d * k + ux * w * d * 0.17 * k); ctx.stroke(); } for (let j = 0; j < 3; j++) { ctx.globalAlpha = 0.3 - j * 0.08; puff(ctx, SPRAY, i + j, s.x - ux * (3 + j * 2.4) * k, s.y - uy * (3 + j * 2.4) * k, (0.9 + j * 0.35) * k); } ctx.globalAlpha = 1; }
    ctx.save(); ctx.translate(s.x, s.y + Math.sin(t * 1.5 + i) * 0.22 * k); ctx.rotate(Math.sin(t * 1.1 + i * 2) * 0.045); put(ctx, ship, m.kind, s.dx >= 0 ? 0 : 1, 0, 0, k); ctx.restore();
  }
}

function travel({ ctx, q, t, px, z, seen, season, danger }) {
  if (z < 1.3) return; const carts = traffic(px * 0.8), walkers = people(px * 0.85);
  for (const [i, m] of q.roads.entries()) {
    if (season === 3 && i % 2) continue; const c = along(m, t); if (c.still || !seen(c) || danger(c, 45)) continue; const face = c.dx >= 0 ? 0 : 1;
    if (!m.foot) { put(ctx, carts, Math.floor(c.s * 2.1) & 3, m.kind * 2 + face, c.x, c.y + 0.3, 0.8); continue; }
    const l = Math.hypot(c.dx, c.dy) || 1; if (z > 1.8) for (let j = 0; j < m.n; j++) put(ctx, walkers, (Math.floor(c.s * 2.8) + j) & 3, ((m.kind + j * 4) % 6 === 3 ? 0 : (m.kind + j * 4) % 6) * 2 + face, c.x - (c.dx / l) * j * 1.1 + (j & 1) * 0.3, c.y - (c.dy / l) * j * 1.1 + (j & 1) * 0.45, 0.85);
  }
}

function pasture({ ctx, q, t, px, z, seen, season, danger }) {
  if (z < 1.25) return; const m = mills(px, season === 3), beasts = herd(px * 0.85), walkers = people(px * 0.85);
  for (const s of q.herds) { if (!seen(s) || s.v.ruin || (s.kind && season === 3) || danger(s, 56)) continue; const step = s.kind ? 2.1 : 1.5; for (let i = 0; i < s.n; i++) { const a = i * 2.4 + s.off, d = Math.sqrt(i + 0.6) * step, x = s.x + Math.cos(a) * d + Math.sin(t * 0.05 + i * 3) * 0.9, y = s.y + Math.sin(a) * d * 0.6 + Math.cos(t * 0.043 + i * 5) * 0.45; put(ctx, beasts, Math.sin(t * 0.23 + i * 1.9) > 0.55 ? 1 : 0, s.kind * 2 + (Math.cos(t * 0.05 + i * 3) > 0 ? 0 : 1), x, y, 0.85); } if (!s.kind) put(ctx, walkers, 4, 4, s.x - 6.4, s.y + 0.8, 0.85); }
  for (const s of q.mills) if (seen(s) && !s.v.ruin) { put(ctx, m, 0, 0, s.x, s.y); ctx.save(); ctx.translate(s.x, s.y - 4.2); ctx.rotate(t * 0.65 + s.off + Math.sin(t * 0.2 + s.off) * 0.5); put(ctx, m, 1, 0, 0, 0, 0.9); ctx.restore(); }
  for (const s of q.wheels) if (seen(s) && !s.v.ruin) { const x = lerp(s.x, s.hx, 0.35), y = lerp(s.y, s.hy, 0.35), front = s.y >= s.hy; if (front) put(ctx, m, 2, 0, s.hx, s.hy); ctx.save(); ctx.translate(x, y - 0.5); ctx.rotate(t * 0.8 + s.off); put(ctx, m, 3, 0, 0, 0, 0.8); ctx.restore(); if (!front) put(ctx, m, 2, 0, s.hx, s.hy); for (let i = 0; i < 3; i++) { ctx.globalAlpha = 0.5 + Math.sin(t * 5 + i * 2) * 0.2; puff(ctx, SPRAY, i, x + (i - 1) * 0.7, y + 0.65 + Math.sin(t * 7 + i) * 0.08, 0.5); } ctx.globalAlpha = 1; }
}

function villages(e) {
  const { ctx, at, t, z, px, big, seen, season } = e, cold = season === 3 ? 1.2 : 1, far = z < 1.25 && haze(px, season === 3 ? COLD : SMOKE);
  const names = z < 1.25 ? at.nameBoxes ?? [] : [];
  for (const v of at.w.villages) {
    if (!seen(v)) continue; const homes = homesOf(v), id = hash(v.x, v.y);
    if (v.ruin) { burning(e, v, homes, id); continue; }
    if (z > 3) { const s = people(px * 0.8), n = (season === 3 ? 2 : 3) + v.size * 2; for (const m of folk(at, v, homes, n)) { const c = along(m, t, 5); put(ctx, s, c.still ? 4 : Math.floor(c.s * 2.9) & 3, m.kind * 2 + (c.dx >= 0 ? 0 : 1), c.x, c.y, 0.8); } }
    if (z < 1.25) { if (names.some((b) => b && v.x + 26 > b[0] && v.x < b[2] && v.y > b[1] && v.y - 26 < b[3])) continue; // smoke would hide the name of a town
      const s = 1.75 + v.size * 0.16; ctx.globalAlpha = season === 3 ? 0.6 : 1; put(ctx, far, ((t * 0.7 + id) * 24) % 24 | 0, (id * 97) & 3, v.x + 2.9 + s * 0.58, v.y - 1.2 - s * 2.2, 1.15 * cold); continue; }
    const n = z < 2.2 ? 1 : z < 4 ? 2 : v.size + 1; for (let i = 0; i < n; i++) { const h = homes[(i * 3 + 1) % homes.length]; if (h[2] !== 'church') plume(e, h[0] + h[3] * 0.58, h[1] - h[3] * 2.2, id + i * 0.31, clamp(4 / z, 1, 1.7) * cold, SMOKE, 9); }
  }
  ctx.globalAlpha = 1;
}

// A village on fire. The roofs burn for a minute while the raiders ride round them, then it smoulders until the next season.
const BLAZE = 60000;
function burning(e, v, homes, id) {
  const { ctx, pub, t, z, px, big } = e, age = gameTime() - v.ruin.at, heat = 1 - smoothstep(BLAZE * 0.55, BLAZE, age), cold = smoothstep(0.8, 1.2, age / pub.seasonMs); if (cold >= 1) return;
  const far = z < 1.25, at = homes.filter((h, i) => h[2] !== 'church' && (!far || i % 2 === 0)).map((h) => (far ? [v.x + (h[0] - v.x) * 0.7, v.y + (h[1] - v.y) * 0.7] : h)); if (!at.length) return;
  if (heat <= 0) { for (let i = 0; i < (far ? 1 : 3); i++) { const h = at[Math.floor(((i + 0.5) / 3) * at.length)]; plume(e, h[0], h[1] - 0.6, id + i * 0.31, (i === 1 || far ? 0.8 : 0.55) * lerp(1, big, 0.7) * (1 - cold * 0.7), BLACK, 9); } ctx.globalAlpha = 1; return; }
  const n = z < 2 ? 2 : 3; for (let i = 0; i < n; i++) { const h = at[Math.floor(((i + 0.5) / n) * at.length)]; plume(e, h[0], h[1] - 1.6, id + i * 0.31, (0.75 + heat * (i ? 0.3 : 0.6)) * lerp(1, big, 0.7), BLACK, 12); }
  ctx.globalCompositeOperation = 'lighter'; for (const [i, h] of at.entries()) { ctx.globalAlpha = heat * (0.5 + Math.sin(t * 8 + i * 2) * 0.08 + Math.sin(t * 13 + i) * 0.06); glow(ctx, h[0], h[1] - 0.8, 5 * big); } ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
  const men = z > 1.5 && age < BLAZE * 0.75 ? riders(e, v, age / BLAZE) : [], fire = flames(px * big), all = [...at.map((h, i) => ({ y: h[1], h, i })), ...men].sort((a, b) => a.y - b.y);
  for (const o of all) {
    if (o.draw) { o.draw(); continue; }
    for (const [dx, k] of [[-0.55, 0.7], [0.45, 0.95]]) { const size = k * big * heat * (0.72 + hash(o.i, dx) * 0.45); if (size > 0.1) put(ctx, fire, (t * 11 + o.i * 5 + dx * 9 + 9) % 12 | 0, o.i & 1, o.h[0] + dx, o.h[1] - 0.1, size); }
  }
  ctx.globalAlpha = heat * 0.9; ctx.fillStyle = '#ffb45a'; for (let i = 0; i < 14 && z > 1.5; i++) { const p = (t * (0.22 + hash(i, 5) * 0.16) + hash(i, 3)) % 1, h = at[i % at.length], r = 0.09 * (1 - p); ctx.fillRect(h[0] + (p * 5 + p * p * 6) * e.wind + Math.sin(t * 3 + i) * 0.5, h[1] - 1 - p * 11, r * 2, r * 2); } ctx.globalAlpha = 1; // sparks
}
// Six horsemen gallop round the houses, then ride off with their loot.
function riders({ ctx, pub, t, px, season }, v, p) {
  const lord = pub.players[v.ruin.by]; if (!lord) return []; const sheet = horsemen(lord.color, px, false), away = smoothstep(0.55, 0.75, p), rx = 9.5 + v.size * 2.4, ry = rx * 0.6;
  return Array.from({ length: 6 }, (_, i) => {
    const a = t * 0.55 + (i / 6) * TAU + hash(i, 7) * 0.5, x = v.x + Math.cos(a) * rx * (1 + away * 1.6), y = v.y + 1 + Math.sin(a) * ry * (1 + away * 1.6), left = -Math.sin(a) < 0 ? 1 : 0;
    return { y, draw() { ctx.globalAlpha = 1 - away; for (let j = 1; j < 4 && season !== 3; j++) { ctx.globalAlpha = (0.26 - j * 0.06) * (1 - away); puff(ctx, DUST, i + j, x + (left ? 1 : -1) * j * 1.3, y - 0.2 * j, 0.7 + j * 0.3); } ctx.globalAlpha = 1 - away; put(ctx, sheet, Math.floor(t * 9 + i * 2) % 6, left, x, y, 0.85); if (i % 2 === 0) { ctx.globalCompositeOperation = 'lighter'; glow(ctx, x + (left ? -0.6 : 0.6), y - 3, 1.5); ctx.globalCompositeOperation = 'source-over'; } ctx.globalAlpha = 1; } };
  });
}

function towns(e) {
  const { ctx, at, pub, t, z, px, big, seen, season } = e, { owner, list } = gather(at, pub), grow = clamp(1.4 / z, 1, 1.3);
  for (const p of at.w.provinces) {
    if (!seen(p)) continue; const v = pub.provinces[p.id], s = townSize(p), h = list[owner[p.id]], homes = suburb(p), id = p.id * 0.137;
    if (z > 3 && !v?.siege && !v?.smoke) { const w = people(px * 0.8); for (const m of folk(at, p, homes, p.kind === 'wild' ? 5 : 12)) { const c = along(m, t, 5); put(ctx, w, c.still ? 4 : Math.floor(c.s * 2.9) & 3, m.kind * 2 + (c.dx >= 0 ? 0 : 1), c.x, c.y, 0.8); } }
    if (z > 1.25) { for (let i = 0; i < (p.kind === 'wild' ? 2 : 4); i++) { const c = homes[i * 5 + 1]; if (c) plume(e, c[0] + c[3] * 0.58, c[1] - c[3] * 2.2, i * 0.29 + id, 0.9 * (season === 3 ? 1.2 : 1), SMOKE, z < 2.2 ? 6 : 8); } ctx.globalAlpha = 1; }
    if (v?.smoke) riot(e, p, s, homes, id); if (v?.siege) siege(e, p, s);
    if (!h && p.kind !== 'capital') continue; const x = p.x, y = p.y - (flagTop(p) + 7) * s, me = pub.players[owner[p.id]], lord = h?.seat === p.id ? pub.players[me.liege] : null;
    put(ctx, flags(h ? h.color : '#c79a3a', me?.emblem, px * s * grow), wave(t, id), 0, x, y, s * grow); if (lord) { const [a, b] = vassalPole(p); put(ctx, flags(lord.color, lord.emblem, px * s * 0.55 * grow), wave(t, id + 0.4), 0, p.x + a * s, p.y - b * s, s * 0.55 * grow); } // a vassal flies both
  }
}
// A town in revolt: houses burn and a crowd with torches gathers under the walls.
function riot(e, p, s, homes, id) {
  const { ctx, t, z, px, big } = e, n = p.kind === 'capital' ? 5 : 3, fire = flames(px * big), at = Array.from({ length: n }, (_, i) => homes[Math.floor(((i + 0.5) / n) * homes.length)]).filter(Boolean);
  for (const [i, h] of at.entries()) plume(e, h[0], h[1] - 2.4, id + i * 0.37, (i ? 1 : 1.35) * lerp(1, big, 0.7), BLACK, 13);
  const torch = people(px * 0.85), men = z > 1.5 ? Array.from({ length: 16 }, (_, i) => { const a = hash(i, p.id) * TAU, r = 1 + hash(p.id, i) * 4.5; return [p.x + Math.cos(a) * r * 1.7 + Math.sin(t * 0.4 + i * 2) * 0.8, p.y + 5 * s + 2 + Math.sin(a) * r * 0.6 + Math.sin(t * 0.33 + i) * 0.3, i]; }).sort((a, b) => a[1] - b[1]) : [];
  ctx.globalCompositeOperation = 'lighter'; for (const [i, h] of at.entries()) { ctx.globalAlpha = 0.6 + Math.sin(t * 8 + i * 2) * 0.08 + Math.sin(t * 13 + i) * 0.06; glow(ctx, h[0], h[1] - 1, 6.5 * big); } ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
  for (const [i, h] of at.entries()) for (const [dx, k] of [[-0.5, 0.75], [0.6, 0.9]]) put(ctx, fire, (t * 11 + i * 5 + dx * 9 + 9) % 12 | 0, i & 1, h[0] + dx * h[3], h[1] - 0.9 * h[3], k * big * 0.85);
  for (const [x, y, i] of men) put(ctx, torch, Math.floor(t * 2.2 + i) & 3, 6 + (x > p.x ? 1 : 0), x, y, 0.85); ctx.globalCompositeOperation = 'lighter'; for (const [x, y, i] of men) { ctx.globalAlpha = 0.5 + Math.sin(t * 9 + i * 3) * 0.12; glow(ctx, x + (x > p.x ? -0.7 : 0.7), y - 1.9, 1.7); } ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
}

// Clouds, birds, and what each season lets fall.
function sky(e) {
  const { ctx, at, q, t, z, big, seen, season, wind, x0, x1, y0, y1 } = e;
  ctx.save();
  ctx.globalAlpha = season === 1 ? 0.13 : 0.19; for (const c of q.clouds) ctx.drawImage(q.cloud, ((c.x + t * c.v) % 2500) - 550, c.y - 260 * c.s, 620 * c.s, 420 * c.s);
  const flying = []; for (const b of season === 2 ? q.geese : q.birds) { const south = season === 2, X = ((b.x + t * b.vx) % (W + 200)) - 100, Y = ((((b.y + t * (south ? 5 : b.vy)) % (H + 120)) + H + 120) % (H + 120)) - 60, mid = b.n >> 1; for (let i = 0; i < b.n; i++) { const o = south ? Math.abs(i - mid) : hash(i, b.off) * 3, x = X - o * 3.4 * big + (south ? 0 : Math.sin(t * 0.5 + i * 2) * 3), y = Y + (i - mid) * 2.6 * big - o * (south ? 1.5 : 0); if (x > x0 && x < x1 && y > y0 && y < y1 + 9) flying.push([x, y, Math.sin(t * (south ? 6 : 7) + b.off + i * 1.3) * (south || Math.sin(t * 0.6 + i + b.off) > -0.2 ? 0.9 : 0.12)]); } }
  if (flying.length) { ctx.lineWidth = 0.42 * big; ctx.globalAlpha = 0.16; ctx.strokeStyle = '#14181e'; ctx.beginPath(); for (const [x, y, f] of flying) bird(ctx, x + 3, y + 10, 0.9 * big, f); ctx.stroke(); ctx.globalAlpha = 0.9; ctx.strokeStyle = '#29272a'; ctx.beginPath(); for (const [x, y, f] of flying) bird(ctx, x, y, big, f); ctx.stroke(); }
  if (season < 2 && z > 2) { ctx.lineWidth = 0.17; ctx.globalAlpha = 0.8; ctx.strokeStyle = '#1f2430'; ctx.beginPath(); for (const v of at.w.villages) if (seen(v)) for (let i = 0; i < 2; i++) { const a = t * (0.55 + i * 0.07) + i * 2 + hash(v.x) * 9; bird(ctx, v.x + Math.sin(a) * 13 + Math.sin(a * 2.3) * 4, v.y - 8 + Math.sin(a * 1.7) * 5, 0.36, Math.sin(t * 14 + i * 2) * (Math.sin(a * 3) > 0 ? 0.9 : 0.2)); } ctx.stroke(); } // swallows
  if (season === 2 || season === 0) { // leaves in autumn, a little blossom in spring
    const autumn = season === 2, colors = autumn ? ['#b5562a', '#d39a3a', '#8c4226'] : ['#f6e6e4', '#efc9cc'], size = Math.max(0.42, 1.05 / z), every = autumn ? (z < 1.6 ? 3 : 1) : z < 1.6 ? 9 : 4; ctx.lineWidth = size * 0.55;
    for (const [c, color] of colors.entries()) { ctx.strokeStyle = color; ctx.globalAlpha = autumn ? 0.85 : 0.75; ctx.beginPath(); for (let i = c * every; i < q.leaves.length; i += colors.length * every) { const [x, y, h, off] = q.leaves[i]; if (x < x0 || x > x1 || y < y0 || y > y1) continue; for (let j = 0; j < (z > 2.5 ? 3 : 1); j++) { const p = (t * (0.13 + off * 0.05) + off + j * 0.37) % 1, a = t * 2.4 + off * 40 + j * 2, X = x + (off - 0.5) * 3 + (p * 5 + p * p * 5) * wind + Math.sin(a * 0.8) * 0.7, Y = y - h * (1 - p * 1.25) + Math.cos(a) * 0.25, k = size * Math.min(1, p * 6, (1 - p) * 6) * 0.5; ctx.moveTo(X - Math.cos(a) * k, Y - Math.sin(a) * k * 0.6); ctx.lineTo(X + Math.cos(a) * k, Y + Math.sin(a) * k * 0.6); } } ctx.stroke(); }
  }
  if (season === 3) { // snow, drawn against the screen so that it falls evenly at every zoom
    const w = ctx.canvas.width / e.dpr, h = ctx.canvas.height / e.dpr; ctx.setTransform(e.dpr, 0, 0, e.dpr, 0, 0); for (let i = 0; i < 320; i++) { const d = hash(i, 1), k = 0.5 + d * 0.8, X = hash(i, 2) * w + t * 26 * k * wind + Math.sin(t * 0.8 + i) * 9 + e.view.x * k, Y = hash(i, 3) * h + t * 44 * k + e.view.y * k; ctx.globalAlpha = 0.6 + d * 0.4; puff(ctx, SPRAY, i, ((X % w) + w) % w, ((Y % h) + h) % h, 1.5 + d * d * 3.6); }
  }
  ctx.restore();
}
