// The drawn map: castles and what stands around them, the camps of besiegers, and the crown.
// A castle is drawn in its own small units: 16 wide for a home, `townSize` map units each, y counted downwards from the gate.
import { mulberry } from '/shared/world.js';
import { cellOf } from '/shared/land.js';
import { TAU, lerp, clamp, rgb, tone } from './tools.js';
import { ROOFS } from './stamps.js';

const BASE = { capital: 1.5, home: 1.15, wild: 0.86 }, HALF = { capital: 9.6, home: 8, wild: 6.4 }, TOP = { capital: 23, home: 16.5, wild: 11.5 };
// paint() sets `big` for the current zoom: seen from afar, castles are drawn larger than life.
export const townSize = (p) => BASE[p.kind] * (p.big ?? 1), flagTop = (p) => TOP[p.kind];
// The top of the second, smaller pole, for the banner of a liege lord. In castle units, like flagTop.
export const vassalPole = (p) => [HALF[p.kind] * 0.5, TOP[p.kind] + 1.2];
export const wallsOut = (p) => HALF[p.kind] + ((p.now?.walls ?? 0) > 2 ? 2.6 : 0.8);

// Stone and roofs differ from region to region, so that no two parts of the land build alike.
const STYLE = { highlands: { stone: [193, 189, 183], roof: '#5d6771' }, riverlands: { stone: [229, 216, 189], roof: '#a4502f' }, coast: { stone: [226, 222, 210], roof: '#56707f' }, deepwood: { stone: [203, 194, 169], roof: '#6d6c42' }, marches: { stone: [225, 201, 158], roof: '#a4693a' } };

// ------------------------------------------------------------------ the mason's tools
function mason(c, r, stone, season, thin) {
  const near = thin < 0.17, ink = 'rgba(44,32,26,.88)', w = Math.max(0.17, thin * 0.95), cold = season === 3;
  const line = (pts, width, color, close) => { c.strokeStyle = color; c.lineWidth = width; c.beginPath(); pts.forEach(([x, y], i) => c[i ? 'lineTo' : 'moveTo'](x, y)); if (close) c.closePath(); c.stroke(); };
  const fill = (pts, color) => { c.fillStyle = color; c.beginPath(); pts.forEach(([x, y], i) => c[i ? 'lineTo' : 'moveTo'](x, y)); c.closePath(); c.fill(); };
  const across = (x0, x1, col, a, b, m = 0.35) => { const g = c.createLinearGradient(x0, 0, x1, 0); g.addColorStop(0, tone(col, a)); g.addColorStop(m, tone(col, lerp(a, b, 0.18))); g.addColorStop(1, tone(col, b)); return g; };
  // Rows of stones on a wall whose foot runs from (x0, y0) to (x1, y1).
  const courses = (x0, y0, x1, y1, h, a = 0.3) => {
    if (!near) return; const l = Math.abs(x1 - x0), n = Math.floor(h / 0.62); c.strokeStyle = `rgba(82,66,52,${a})`; c.lineWidth = Math.max(0.05, thin * 0.5); c.beginPath();
    for (let q = 1; q <= n; q++) { const d = (q / n) * h; c.moveTo(x0, y0 - d); c.lineTo(x1, y1 - d); for (let i = (q % 2) * 0.6 + 0.3; i < l; i += 1.1 + r() * 0.35) { if (r() < 0.16) continue; const t = i / l, x = lerp(x0, x1, t), y = lerp(y0, y1, t) - d; c.moveTo(x, y); c.lineTo(x, y + h / n); } } c.stroke();
    for (let q = 0; q < l * h * 0.13; q++) { const t = r(), d = (Math.floor(r() * n) / n) * h; c.fillStyle = r() < 0.5 ? 'rgba(255,248,228,.3)' : 'rgba(84,68,54,.2)'; c.fillRect(lerp(x0, x1, t), lerp(y0, y1, t) - d - h / n + 0.04, 0.9 * Math.min(1, l / 4), h / n - 0.08); }
  };
  const slit = (x, y, k = 1) => { c.fillStyle = '#33261f'; c.fillRect(x - 0.1 * k, y - 0.62 * k, 0.2 * k, 1.24 * k); if (near) c.fillRect(x - 0.3 * k, y - 0.14 * k, 0.6 * k, 0.2 * k); };
  const arch = (x, y, a, h, color) => { c.fillStyle = color; c.beginPath(); c.moveTo(x - a, y); c.lineTo(x - a, y - h + a); c.arc(x, y - h + a, a, Math.PI, 0); c.lineTo(x + a, y); c.fill(); };
  const window = (x, y, k = 1) => { if (near) arch(x, y + 0.08, 0.42 * k, 1.36 * k, 'rgba(255,248,226,.55)'); arch(x, y, 0.3 * k, 1.16 * k, '#38302c'); if (near) { c.fillStyle = 'rgba(232,214,170,.8)'; c.fillRect(x - 0.04, y - 1.1 * k, 0.08, 1.1 * k); } };
  const teeth = (x0, y0, x1, y1, col, size = 0.95) => { // battlements along a line
    const n = Math.max(2, Math.round(Math.abs(x1 - x0) / (size * 1.75))), l = (x1 - x0) / (n - 0.42); c.lineWidth = w * 0.72; c.strokeStyle = ink;
    for (let i = 0; i < n; i++) { const a = x0 + i * l, b = a + l * 0.58, t = (a - x0) / (x1 - x0), y = lerp(y0, y1, t), q = lerp(y0, y1, (b - x0) / (x1 - x0)); fill([[a, y + 0.1], [a, y - size], [b, q - size], [b, q + 0.1]], tone(col, 1.04)); if (!near) continue; line([[a, y], [a, y - size], [b, q - size], [b, q]], w * 0.72, ink); if (cold) fill([[a, y - size - 0.16], [b, q - size - 0.16], [b, q - size + 0.16], [a, y - size + 0.16]], '#fbfcfd'); }
  };
  const wall = (x0, y0, x1, y1, h, k = 1) => { // k below 1: a wall that lies in the shade
    fill([[x0, y0], [x1, y1], [x1, y1 - h], [x0, y0 - h]], across(x0, x1, stone, 1.03 * k, 0.9 * k)); c.fillStyle = 'rgba(66,52,42,.16)'; fill([[x0, y0], [x1, y1], [x1, y1 - h * 0.2], [x0, y0 - h * 0.2]], 'rgba(66,56,46,.2)'); courses(x0, y0, x1, y1, h); teeth(x0, y0 - h, x1, y1 - h, stone.map((v) => v * k)); line([[x0, y0], [x1, y1], [x1, y1 - h], [x0, y0 - h]], w, ink, true);
  };
  const cone = (x, y, a, h, color) => { // a pointed roof
    const col = rgb(color); fill([[x - a, y], [x, y - h], [x + a, y]], across(x - a, x + a, col, 1.24, 0.66, 0.42)); c.fillStyle = tone(col, 0.8); c.beginPath(); c.ellipse(x, y, a, a * 0.2, 0, 0, Math.PI); c.fill();
    if (near) { c.strokeStyle = 'rgba(30,18,14,.3)'; c.lineWidth = Math.max(0.05, thin * 0.5); c.beginPath(); const n = Math.round(h / 0.62); for (let q = 1; q < n; q++) { const t = q / n, b = a * t, Y = y - h * (1 - t); c.moveTo(x - b, Y); c.quadraticCurveTo(x, Y + b * 0.3, x + b, Y); for (let i = -b + 0.2 + (q % 2) * 0.22; i < b; i += 0.45) { c.moveTo(x + i, Y + 0.05); c.lineTo(x + i * 1.03, Y + 0.45); } } c.stroke(); }
    if (cold) { const e = Array.from({ length: 7 }, (_, q) => [x + a * 0.76 * (1 - q / 3), y - h * 0.24 + (q % 2) * h * 0.09]); fill([[x, y - h], ...e], '#f7f9fb'); fill([[x, y - h], ...e.slice(0, 3), [x + a * 0.12, y - h * 0.2]], '#ccd5e0'); }
    line([[x - a, y], [x, y - h], [x + a, y]], w, ink); c.beginPath(); c.ellipse(x, y, a, a * 0.2, 0, 0, Math.PI); c.stroke(); line([[x, y - h], [x, y - h - 0.75]], w * 0.8, ink);
  };
  const tower = (x, y, a, h, roof, tall = 2.5) => { // round: light runs across it from the left
    fill([[x - a * 1.08, y], [x - a, y - h * 0.24], [x - a, y - h], [x + a, y - h], [x + a, y - h * 0.24], [x + a * 1.08, y]], across(x - a, x + a, stone, 1.06, 0.66)); if (near) { c.save(); c.beginPath(); c.rect(x - a, y - h, a * 2, h); c.clip(); courses(x - a, y, x + a, y, h, 0.24); c.restore(); }
    if (h > 4) { slit(x - a * 0.2, y - h * 0.48); if (h > 8) slit(x + a * 0.22, y - h * 0.72); }
    line([[x - a * 1.08, y], [x - a, y - h * 0.24], [x - a, y - h], [x + a, y - h], [x + a, y - h * 0.24], [x + a * 1.08, y]], w, ink, true);
    const b = a + 0.38; if (near) { c.fillStyle = '#5b4a3d'; for (let i = -a; i < a; i += 0.52) c.fillRect(x + i + 0.06, y - h - 0.02, 0.2, 0.42); }
    fill([[x - b, y - h], [x + b, y - h], [x + b, y - h - 0.8], [x - b, y - h - 0.8]], across(x - b, x + b, stone, 1.1, 0.7)); line([[x - b, y - h], [x + b, y - h], [x + b, y - h - 0.8], [x - b, y - h - 0.8]], w, ink, true);
    if (roof) cone(x, y - h - 0.7, b + 0.28, a * tall, roof); else teeth(x - b, y - h - 0.8, x + b, y - h - 0.8, stone.map((v) => v * 0.97), 0.85);
  };
  const block = (x, y, a, h, side) => { // square: a lit front and a narrow side in the shade
    const m = x + a - side; fill([[x - a, y], [m, y], [m, y - h], [x - a, y - h]], across(x - a, m, stone, 1.07, 0.96)); fill([[m, y], [x + a, y - side * 0.42], [x + a, y - h - side * 0.1], [m, y - h]], tone(stone, 0.68)); courses(x - a, y, m, y, h, 0.26);
    if (near) for (const q of [x - a, m - 0.55]) { c.fillStyle = 'rgba(255,248,228,.28)'; c.fillRect(q, y - h, 0.55, h); line([[q + 0.55, y], [q + 0.55, y - h]], thin * 0.6 + 0.04, 'rgba(82,66,52,.4)'); }
    line([[x - a, y], [m, y], [x + a, y - side * 0.42], [x + a, y - h - side * 0.1], [m, y - h], [x - a, y - h]], w, ink, true); line([[m, y], [m, y - h]], w * 0.7, ink);
  };
  const gable = (x, y, a, h, color, side = 1.6) => { // the pitched roof of a hall or nave, seen from its long side
    const col = rgb(color), g = c.createLinearGradient(0, y - h, 0, y), P = [[x - a + side * 0.6, y - h], [x + a - side * 0.6, y - h], [x + a + 0.3, y], [x - a - 0.3, y]]; g.addColorStop(0, tone(col, 1.16)); g.addColorStop(1, tone(col, 0.78)); fill(P, g);
    if (near) { c.strokeStyle = 'rgba(30,18,14,.28)'; c.lineWidth = Math.max(0.05, thin * 0.5); c.beginPath(); const n = Math.max(2, Math.round(h / 0.5)); for (let q = 1; q < n; q++) { const t = q / n, L = lerp(P[0][0], P[3][0], t), R = lerp(P[1][0], P[2][0], t), Y = y - h * (1 - t); c.moveTo(L, Y); c.lineTo(R, Y); for (let i = L + 0.2 + (q % 2) * 0.22; i < R; i += 0.44) { c.moveTo(i, Y); c.lineTo(i, Y + h / n * 0.8); } } c.stroke(); }
    if (cold) fill([P[0], P[1], [x + a - 0.1, y - h * 0.3], ...[0.6, 0.2, -0.2, -0.6].map((q, i) => [x + a * q, y - h * (0.18 + (i % 2) * 0.16)]), [x - a + 0.1, y - h * 0.3]], '#f7f9fb'); line(P, w, ink, true);
  };
  const fence = (x0, y0, x1, y1, h, k = 1) => { // sharpened logs, side by side
    const n = Math.max(3, Math.round(Math.hypot(x1 - x0, y1 - y0) / 0.62)); for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, x = lerp(x0, x1, t), y = lerp(y0, y1, t), g = h * (0.9 + r() * 0.2), b = 0.33, v = k * (0.86 + r() * 0.28); fill([[x - b, y], [x - b, y - g], [x, y - g - 0.55], [x + b, y - g], [x + b, y]], tone([146, 110, 74], v)); if (near) { fill([[x + b * 0.2, y], [x + b * 0.2, y - g], [x + b, y - g], [x + b, y]], 'rgba(48,30,18,.3)'); line([[x - b, y], [x - b, y - g], [x, y - g - 0.55], [x + b, y - g]], 0.07, 'rgba(48,32,22,.7)'); } if (cold && near) fill([[x - b, y - g], [x, y - g - 0.6], [x + b, y - g]], '#fbfcfd'); }
    line([[x0, y0 - h * 0.62], [x1, y1 - h * 0.62]], 0.2, tone([92, 66, 44], k)); line([[x0, y0], [x0, y0 - h]], w * 0.5, ink); if (!near) line([[x0, y0 - h], [x1, y1 - h]], w, ink); line([[x0, y0], [x1, y1]], w * 0.8, ink);
  };
  const cloth = (x, y, a, h, color) => { // a house colour hung from the wall
    const col = rgb(color); fill([[x - a, y], [x + a, y], [x + a, y + h], [x, y + h - a * 0.8], [x - a, y + h]], tone(col, 1.06)); if (near) { fill([[x + a * 0.35, y], [x + a, y], [x + a, y + h], [x + a * 0.35, y + h - a * 0.5]], 'rgba(20,10,10,.2)'); line([[x - a * 0.62, y + 0.3], [x - a * 0.62, y + h - a * 0.8]], 0.07, 'rgba(244,226,176,.75)'); line([[x + a * 0.62, y + 0.3], [x + a * 0.62, y + h - a * 0.8]], 0.07, 'rgba(244,226,176,.6)'); } line([[x - a, y], [x + a, y], [x + a, y + h], [x, y + h - a * 0.8], [x - a, y + h]], w * 0.55, ink, true);
  };
  return { near, ink, w, cold, line, fill, across, slit, arch, window, teeth, wall, cone, tower, block, gable, fence, cloth };
}

// ------------------------------------------------------------------ the castle itself
function castle(c, p, look, season, thin) {
  const { walls, color, liege } = look, r = mulberry(cellOf(p.x, p.y) * 5 + 3), st = STYLE[p.biome], W = HALF[p.kind], deep = p.kind === 'capital' ? 4.4 : 3.5, m = r() < 0.5 ? -1 : 1, form = Math.floor(r() * 3), grow = r();
  const M = mason(c, r, st.stone, season, thin), { near, ink, w } = M, banner = color ?? (p.kind === 'capital' ? '#4d5560' : '#77706a'), h = [2, 3.1, 4.3, 4.9, 5.6][walls], tw = p.kind === 'wild' ? 1.35 : 1.65, top = TOP[p.kind];
  // Trodden earth, and the shadow the walls throw.
  c.fillStyle = season === 3 ? 'rgba(206,206,206,.75)' : 'rgba(196,174,132,.55)'; c.beginPath(); c.ellipse(0, -deep * 0.35, W + 3.4, deep + 2.1, 0, 0, TAU); c.fill();
  c.fillStyle = 'rgba(36,28,26,.3)'; c.beginPath(); c.ellipse(2.2, 0.1, W + 2.4, 2.4, 0, 0, TAU); c.fill();
  if (walls > 3) { // a ditch full of water
    c.lineWidth = 2.1; c.strokeStyle = '#4c6b78'; c.beginPath(); c.ellipse(0, -0.6, W + 4.2, deep + 3.1, 0, 0, TAU); c.stroke(); c.lineWidth = 1.6; c.strokeStyle = season === 3 ? '#bccdd5' : '#86adba'; c.stroke(); c.lineWidth = 0.18; c.strokeStyle = 'rgba(240,250,250,.5)'; c.setLineDash([1.6, 3.2]); c.stroke(); c.setLineDash([]);
  }
  const bx = W - 1.5, by = -deep, gate = p.kind === 'wild' ? 1.05 : 1.35;
  // The far side of the ring.
  if (walls) {
    M.wall(-bx, by, bx, by, h * 0.94, 0.86); M.wall(-W, 0, -bx, by, h * 0.97, 0.98); M.wall(W, 0, bx, by, h * 0.97, 0.72);
    M.tower(-bx, by, tw * 0.86, h + 1.9 + walls * 0.4, walls > 1 ? banner : null); M.tower(bx, by, tw * 0.86, h + 1.7 + walls * 0.4, walls > 1 ? banner : null);
  } else { M.fence(-bx, by, bx, by, h * 0.9, 0.76); M.fence(-W, 0, -bx, by, h, 0.92); M.fence(bx, by, W, 0, h, 0.7); }
  if (liege) { const [x, y] = vassalPole(p); M.line([[x, -deep * 0.4 - 5], [x, -y]], w * 0.9, ink); }
  // What the walls protect.
  if (p.kind === 'capital') {
    M.block(-m * 6, -1.7, 2.5, 6.2, 0.9); M.gable(-m * 6, -7.9, 2.7, 2.7, '#646a75'); // the great church
    for (let i = -1; i < 2; i++) M.window(-m * 6 - 0.4 + i * 1.3, -3.7, 1.1);
    M.tower(-m * 3.6, -2, 1.25, 12.6, '#646a75', 4.2); M.tower(m * 4, -2.2, 1.7, 13, banner, 2.9); M.tower(m * 7, -2, 1.2, 9, banner, 2.7);
    M.block(0, -1.9, 3.2, 13.4, 1.5); for (const y of [7, 10.6]) for (const x of [-1.9, -0.3]) M.window(x, -y, 1.15); M.teeth(-3.4, -15.3, 1.75, -15.3, st.stone);
    for (const [x, g] of [[-2.8, 2.1], [2.7, 1.9]]) M.tower(x, -14.6, 0.72, g, banner, 2.8);
    M.block(-0.2, -15.2, 1.45, 2.7, 0.7); M.cone(-0.05, -17.7, 1.95, 23 - 17.7, banner); if (color) M.cloth(-1.1, -14.4, 0.62, 3.1, color);
    M.block(m * 5.2, -0.9, 2.3, 3.3, 0.8); M.gable(m * 5.2, -4.2, 2.5, 1.8, st.roof);
  } else if (p.kind === 'home') {
    const s = 0.9 + grow * 0.2; M.block(-m * 4.5, -1.3, 2.3, 4.6 * s, 0.8); M.gable(-m * 4.5, -1.3 - 4.6 * s, 2.5, 2.3, st.roof); if (near) for (const i of [-1, 0, 1]) M.window(-m * 4.5 - 0.3 + i * 1.15, -3.2, 0.85);
    M.tower(m * 4.1, -1.7, 1.45, 8.6 + grow * 1.6, banner, 2.6);
    if (form === 0) { M.block(0, -1.7, 2.6, 12.6, 1.1); M.teeth(-2.75, -14.3, 1.65, -14.3, st.stone); M.tower(-1.7, -14, 0.78, 1, null); M.tower(1.7, -13.9, 0.85, 1.7, null); M.line([[0, -14], [0, -top]], w, ink); }
    else if (form === 1) { M.block(0, -1.7, 2.5, 10.4, 1.1); M.teeth(-2.65, -12.1, 1.55, -12.1, st.stone); M.cone(-0.1, -12.3, 2.1, top - 12.3, banner); for (const x of [-2.3, 2.2]) M.tower(x, -11.2, 0.62, 1.4, null); }
    else M.tower(0, -1.7, 2.35, 9.4, banner, (top - 11.8) / 2.35);
    for (const y of [6.6, 9.4]) for (const x of [-1.3, 0.25]) M.window(x, -y, 0.95); if (color) M.cloth(-0.5, -5.9 + 0.2, 0.55, 2.4, color);
    M.block(m * 1.9, -0.6, 1.4, 2.4, 0.5); M.gable(m * 1.9, -3, 1.6, 1.3, st.roof);
  } else {
    const timber = p.biome === 'deepwood' || (p.biome === 'marches' && form === 1);
    M.block(-m * 3.1, -1, 2, 2.9, 0.6); M.gable(-m * 3.1, -3.9, 2.25, 2, st.roof); if (near) { M.window(-m * 3.1 - 1, -1.9, 0.7); M.window(-m * 3.1 + 0.5, -1.9, 0.7); }
    if (timber) { // a watchtower of logs with a stone foot
      M.block(m * 0, -1.2, 1.75, 3, 0.7); M.fence(-1.5, -4.1, 1.5, -4.1, 3.4, 1); c.fillStyle = '#6e4f34'; c.fillRect(-2.15, -8.3, 4.3, 1.1); M.line([[-2.15, -8.3], [2.15, -8.3], [2.15, -7.2], [-2.15, -7.2]], w * 0.8, ink, true); c.fillStyle = '#3a2a20'; c.fillRect(-1.6, -9.2, 3.2, 0.9); M.cone(0, -9, 2.35, top - 9, banner);
    } else if (form === 0) { M.tower(0, -1.2, 1.8, 7.6, banner, (top - 9.5) / 1.8); M.window(-0.4, -5.6, 0.85); }
    else { M.block(0, -1.2, 1.95, 8.2, 0.85); M.teeth(-2.05, -9.4, 1.2, -9.4, st.stone); M.window(-1, -5.4, 0.9); M.window(0.2, -5.4, 0.9); if (form === 2) M.cone(-0.1, -9.5, 1.55, top - 9.5, banner); else { M.tower(1.2, -9, 0.7, 1.3, null); M.line([[0, -9], [0, -top]], w, ink); } }
    M.block(m * 3.4, -0.7, 1.2, 2, 0.4); M.gable(m * 3.4, -2.7, 1.4, 1.2, st.roof);
  }
  if (color || p.kind === 'capital') M.line([[0, -top], [0, -top - 7]], Math.max(0.26, thin * 1.1), '#4a3526');
  // The near side of the ring, and the gate.
  if (!walls) {
    M.fence(-W, 0, -gate - 0.9, 0, h, 1); M.fence(gate + 0.9, 0, W, 0, h, 0.9);
    for (const s of [-1, 1]) M.fence(s * (gate + 0.5) - 0.45, 0.1, s * (gate + 0.5) + 0.45, 0.1, h + 1.7, 1.06); c.fillStyle = '#5a4029'; c.fillRect(-gate - 1.1, -h - 1.5, gate * 2 + 2.2, 0.7); M.line([[-gate - 1.1, -h - 1.5], [gate + 1.1, -h - 1.5], [gate + 1.1, -h - 0.8], [-gate - 1.1, -h - 0.8]], w * 0.7, ink, true);
  } else {
    M.wall(-W, 0, W, 0, h); if (near) for (let x = -W + 2.8; x < W - 2; x += 2.3) if (Math.abs(x) > gate + 1.9) M.slit(x, -h * 0.52, 0.85);
    if (walls > 3) for (const x of [-W * 0.56, W * 0.56]) M.tower(x, 0.15, tw * 0.8, h + 1.7, null);
    const g = walls > 1 ? banner : null, up = [0, 1.5, 2.1, 2.7, 3.7][walls];
    M.tower(-W, 0.2, tw, h + up, walls > 2 ? g : null, 2.3); M.tower(W, 0.2, tw, h + up * 0.94, walls > 2 ? g : null, 2.3);
    if (walls > 1) { const q = gate + 0.95; M.block(0, 0.2, gate + 0.7, h + 1.5, 0.01); M.teeth(-gate - 0.7, -h - 1.3, gate + 0.7, -h - 1.3, st.stone, 0.8); for (const s of [-1, 1]) M.tower(s * q, 0.35, 0.95, h + 1.9, walls > 3 ? g : null, 2.4); }
    M.arch(0, 0.3, gate + 0.28, 3.1, tone(st.stone, 0.62));
  }
  M.arch(0, 0.32, gate, walls ? 2.8 : 2.2, '#2b1e18'); if (near && walls) { c.strokeStyle = 'rgba(168,150,124,.7)'; c.lineWidth = 0.09; c.beginPath(); for (let x = -gate + 0.3; x < gate; x += 0.42) { c.moveTo(x, -0.9); c.lineTo(x, -2.35); } for (const y of [-1.3, -1.85]) { c.moveTo(-gate + 0.1, y); c.lineTo(gate - 0.1, y); } c.stroke(); }
  if (color && walls) for (const s of [-1, 1]) M.cloth(s * (W * 0.5 + (walls > 1 ? 0.7 : 0)), -h + 0.5, 0.62, Math.min(2.7, h - 0.9), color);
  if (walls > 2) { // the great castles have a second, lower wall in front
    const O = W + 2.5, y = 2.5, g = 2.2; M.wall(-O, y - 0.9, -gate - 1, y, g); M.wall(gate + 1, y, O, y - 0.9, g, 0.93); for (const [x, q] of [[-O, y - 0.8], [-O * 0.5, y - 0.4], [O * 0.5, y - 0.4], [O, y - 0.8]]) M.tower(x, q + 0.2, 1.05, g + 1, null); for (const s of [-1, 1]) M.tower(s * (gate + 0.9), y + 0.25, 0.8, g + 1.5, walls > 3 ? banner : null, 2.2);
  }
  if (walls > 3) { M.fill([[-0.95, 2.6], [0.95, 2.6], [1.15, 5.6], [-1.15, 5.6]], '#a58862'); M.line([[-0.95, 2.6], [-1.15, 5.6]], w * 0.8, ink); M.line([[0.95, 2.6], [1.15, 5.6]], w * 0.8, ink); if (near) for (let y = 3; y < 5.6; y += 0.42) M.line([[-1, y], [1, y]], 0.07, 'rgba(48,32,22,.6)'); }
}

// A finished castle, kept as a picture until something about it changes.
const ROOM = [19, 35, 21, 9]; // left, above, right, below
export function drawCastle(ctx, at, p, look, season, dots) {
  const s = townSize(p), k = clamp(2 ** (Math.ceil(Math.log2(dots * s * 1.05) * 2) / 2), 1, 26), key = [p.id, look.walls, look.color, look.liege, season, k.toFixed(2)].join();
  let pic = at.towns.get(key);
  if (!pic) {
    pic = document.createElement('canvas'); pic.width = Math.ceil((ROOM[0] + ROOM[2]) * k); pic.height = Math.ceil((ROOM[1] + ROOM[3]) * k); const pen = pic.getContext('2d'); pen.setTransform(k, 0, 0, k, ROOM[0] * k, ROOM[1] * k); pen.lineJoin = pen.lineCap = 'round';
    castle(pen, p, look, season, 1 / k); at.towns.set(key, pic); if (at.towns.size > 70) at.towns.delete(at.towns.keys().next().value);
  }
  ctx.drawImage(pic, p.x - ROOM[0] * s, p.y - ROOM[1] * s, (pic.width / k) * s, (pic.height / k) * s);
}

// ------------------------------------------------------------------ houses around walls and hearths
// Where a village by the sea has its jetties: direction, start and end, seen from its middle.
export const jettiesOf = (v) => { if (!v.sea) return []; const [x, y, a] = v.sea, d = Math.hypot(x - v.x, y - v.y); return (v.kind === 'fishing' ? [-0.22, 0.22] : [0]).map((q) => [a + q, d - 3.5, d + 3.4]); };
const onJetty = (v, x, y, gap) => jettiesOf(v).some(([a, from]) => { const c = Math.cos(a), s = Math.sin(a), l = (x - v.x) * c + (y - v.y) * s; return l > from - gap && Math.abs((y - v.y) * c - (x - v.x) * s) < gap; });
const inTheWay = (p, x, y, gap) => p.paths?.some(([a, b]) => Math.hypot(a - x, (b - y) * 1.3) < gap);
export function homesOf(v) { // the same houses every time, so the smoke knows its chimneys: [x, y, roof, scale]
  if (v.homes?.size === v.size) return v.homes.list;
  const r = mulberry(cellOf(v.x, v.y) * 7 + 1), roofs = ROOFS[v.kind] ?? ROOFS.other, n = [0, 6, 11, 17][v.size], list = [];
  if (v.size === 3) { // the church stands on the first dry spot, looking outwards from the middle
    let x = v.x, y = v.y - 0.6; for (let i = 0; i < 40 && [-2.4, 0, 2.4].some((q) => v.wet?.(x + q, y - 0.4) || onJetty(v, x + q, y - 1, 1.8)); i++) { const a = i * 2.4, d = 1 + i * 0.22; x = v.x + Math.cos(a) * d * 1.25; y = v.y + Math.sin(a) * d * 0.75; }
    list.push([x, y, 'church', 1]);
  }
  for (let i = 0; i < n * 14 && list.length < n + (v.size === 3); i++) {
    const a = r() * TAU, d = 1.8 + Math.sqrt(r()) * (3.3 + v.size * 2.1), x = v.x + Math.cos(a) * d * 1.25, y = v.y + Math.sin(a) * d * 0.75;
    if (v.wet?.(x, y) || onJetty(v, x, y - 0.6, 2.1) || inTheWay(v, x, y, 1.15) || !list.every((h) => Math.hypot(h[0] - x, (h[1] - y) * 1.45) > (h[2] === 'church' ? 3.7 : 2.75))) continue;
    list.push([x, y, roofs[Math.floor(r() * roofs.length)], 0.96 + r() * 0.3]);
  }
  if (!list.length) list.push([v.x, v.y, roofs[0], 1]);
  v.homes = { size: v.size, list: list.sort((a, b) => a[1] - b[1]) }; return v.homes.list;
}
// The town under the walls. A place grows by adding houses; those already there never move.
export function suburb(p) {
  const size = p.now?.size ?? 2, wide = (p.now?.walls ?? 0) > 2, key = size + (wide ? 'w' : ''); if (p.homes?.key === key) return p.homes.list;
  const r = mulberry(cellOf(p.x, p.y) * 3 + 9), n = { capital: [16, 26, 36, 46], home: [9, 15, 22, 30], wild: [4, 7, 11, 16] }[p.kind][size - 1], s = BASE[p.kind], from = (wide ? HALF[p.kind] + 3.4 : HALF[p.kind] + 1) * s, spread = p.kind === 'wild' ? 7 : 10, list = [], yards = yardsOf(p, from);
  for (let i = 0; i < n * 14 && list.length < n; i++) {
    const a = r() * TAU, d = from + r() ** 1.3 * spread, x = p.x + Math.cos(a) * d, y = p.y + 1 + Math.sin(a) * d * 0.66;
    if ((y < p.y + 2.5 * s && Math.abs(x - p.x) < from * 0.93) || (Math.abs(x - p.x) < 2 && y > p.y) || p.wet?.(x, y) || inTheWay(p, x, y, 1.3)) continue;
    if (list.every((h) => Math.hypot(h[0] - x, (h[1] - y) * 1.45) > 2.8) && yards.every((h) => Math.hypot(h[1] - x, (h[2] - y) * 1.3) > 4)) list.push([x, y, ROOFS.other[Math.floor(r() * 5)], 0.98 + r() * 0.3]);
  }
  if (!list.length) list.push([p.x + from, p.y + 2, ROOFS.other[0], 1]);
  p.homes = { key, list: list.sort((a, b) => a[1] - b[1]) }; return p.homes.list;
}
// Places kept free for what a lord may build: [what, x, y, needed level].
function yardsOf(p, from) {
  if (p.yards?.from === from) return p.yards.list; const r = mulberry(cellOf(p.x, p.y) * 11 + 4), list = [];
  for (const [what, level] of [['church', 1], ['market', 1], ['forge', 1], ['barn', 1], ['barn', 2], ['market', 2], ['forge', 2], ['barn', 3], ['market', 3], ['forge', 3]]) {
    for (let i = 0; i < 40; i++) { const a = r() * TAU, d = from + 5 + r() * (6 + i * 0.12), x = p.x + Math.cos(a) * d * 1.04, y = p.y + 1.5 + Math.sin(a) * d * 0.7; if ((y < p.y + 4 && Math.abs(x - p.x) < from + 1.5) || (Math.abs(x - p.x) < 3.4 && y > p.y) || [-2, 0, 2].some((q) => p.wet?.(x + q, y)) || inTheWay(p, x, y, 2.4) || list.some((h) => Math.hypot(h[1] - x, (h[2] - y) * 1.3) < 5.6)) continue; list.push([what, x, y, level]); break; }
  }
  p.yards = { from, list }; return list;
}
export function builtYards(p) { suburb(p); const n = p.now ?? {}, has = { church: n.church, market: n.market, forge: n.workshop, barn: n.farms }; return p.yards.list.filter(([what, , , level]) => (has[what] ?? 0) >= level).map((y) => (y[0] === 'church' && n.church > 1 ? ['minster', y[1], y[2]] : y)); }

// Church, market, forge and barn, each drawn around the point where it stands.
export function drawYard(c, what, x, y, season, dots, color, seed) {
  const r = mulberry(Math.floor(seed * 97)); c.save(); c.translate(x, y); const M = mason(c, r, [226, 214, 190], season, 1 / dots), { w, ink } = M;
  if (what !== 'market') { c.fillStyle = 'rgba(38,30,26,.26)'; c.beginPath(); c.ellipse(1, 0.1, 3.4, 0.9, 0, 0, TAU); c.fill(); }
  if (what === 'church' || what === 'minster') { const k = what === 'minster' ? 1.35 : 1; c.scale(k * 0.62, k * 0.62); M.block(1.5, 0, 2.8, 2.7, 0.7); M.gable(1.5, -2.7, 3, 2.1, '#646a75'); for (const i of [0, 1.3, 2.6]) M.window(i, -0.8, 0.8); M.block(-2, 0.1, 1.15, 5.4, 0.6); M.window(-2.2, -3.4, 0.8); M.cone(-2, -5.3, 1.5, k > 1 ? 4.8 : 3.4, '#5a606b'); M.arch(-2.2, 0.1, 0.42, 1.4, '#3a2a20'); const t = k > 1 ? -10.9 : -9.5; M.line([[-2, t], [-2, t + 1.4]], w * 0.9, ink); M.line([[-2.4, t + 0.45], [-1.6, t + 0.45]], w * 0.9, ink); }
  if (what === 'barn') { c.scale(0.72, 0.72); c.fillStyle = '#8d6844'; c.fillRect(-2.6, -2.1, 5.2, 2.1); c.strokeStyle = 'rgba(48,30,20,.45)'; c.lineWidth = 0.08; c.beginPath(); for (let i = -2.4; i < 2.6; i += 0.4) { c.moveTo(i, 0); c.lineTo(i, -2.1); } c.stroke(); c.fillStyle = '#4b3423'; c.fillRect(-0.8, -1.7, 1.6, 1.7); M.line([[-0.8, 0], [0.8, -1.7]], 0.12, '#a98a5e'); M.line([[0.8, 0], [-0.8, -1.7]], 0.12, '#a98a5e'); M.line([[-2.6, 0], [2.6, 0], [2.6, -2.1], [-2.6, -2.1]], w * 0.8, ink, true); M.gable(0, -2, 2.8, 2.2, '#a98f58'); }
  if (what === 'forge') { c.scale(0.68, 0.68); M.block(0.9, 0, 2.1, 1.9, 0.5); M.gable(0.9, -1.9, 2.3, 1.6, '#5f5a58'); c.fillStyle = '#75655a'; c.fillRect(1.6, -5.2, 0.9, 2.6); M.line([[1.6, -2.7], [1.6, -5.2], [2.5, -5.2], [2.5, -2.6]], w * 0.8, ink); M.arch(0.4, 0, 0.8, 1.5, '#2a1a14'); M.arch(0.4, 0, 0.5, 0.8, '#d9692c'); c.fillStyle = '#6b4b30'; c.fillRect(-3.2, -1.6, 2, 0.24); c.fillRect(-3.1, -1.5, 0.2, 1.5); c.fillRect(-1.5, -1.5, 0.2, 1.5); c.fillStyle = '#4b4b50'; c.fillRect(-2.6, -0.7, 0.9, 0.3); c.fillRect(-2.35, -0.4, 0.4, 0.4); for (const i of [0, 1, 2]) { c.fillStyle = '#7f6246'; c.fillRect(3.2 + i * 0.5, -0.45, 0.4, 0.45); } }
  if (what === 'market') { // striped stalls around a well
    c.fillStyle = season === 3 ? 'rgba(214,212,208,.8)' : 'rgba(206,184,142,.75)'; c.beginPath(); c.ellipse(0, 0, 4.1, 2.3, 0, 0, TAU); c.fill(); const cols = ['#a8322b', '#c08a2c', '#3f6b7c', '#5d7440', color ?? '#7a4a5c'];
    [[-2.1, -0.7], [0.5, -1.2], [2.3, -0.3], [-1.4, 1.1], [1.2, 1.3]].forEach(([a, b], i) => { const d = rgb(cols[(i + Math.floor(seed)) % 5]); c.fillStyle = 'rgba(38,28,22,.28)'; c.fillRect(a - 0.6, b - 0.05, 1.7, 0.28); c.fillStyle = '#7b5a3c'; c.fillRect(a - 0.7, b - 0.5, 1.4, 0.5); if (M.near) for (let q = 0; q < 4; q++) { c.fillStyle = ['#c9803a', '#8fa64c', '#d8c58a', '#a5473a'][(q + i) % 4]; c.beginPath(); c.arc(a - 0.48 + q * 0.32, b - 0.54, 0.14, 0, TAU); c.fill(); } M.line([[a - 0.7, b], [a - 0.7, b - 1.3]], 0.1, '#54392a'); M.line([[a + 0.7, b], [a + 0.7, b - 1.3]], 0.1, '#54392a');
      for (let q = 0; q < 6; q++) M.fill([[a - 0.6 + q * 0.2, b - 1.72], [a - 0.4 + q * 0.2, b - 1.72], [a - 0.57 + q * 0.29, b - 1.08], [a - 0.86 + q * 0.29, b - 1.08]], q % 2 ? '#f3ead4' : tone(d, 1)); M.line([[a - 0.6, b - 1.72], [a + 0.6, b - 1.72], [a + 0.88, b - 1.08], [a - 0.86, b - 1.08]], Math.min(w, 0.1), ink, true); });
    c.fillStyle = '#a39782'; c.beginPath(); c.ellipse(0, 0.2, 0.55, 0.32, 0, 0, TAU); c.fill(); c.fillStyle = '#2f3b42'; c.beginPath(); c.ellipse(0, 0.12, 0.36, 0.19, 0, 0, TAU); c.fill();
  }
  c.restore();
}

// ------------------------------------------------------------------ a siege
// Where the besiegers of a town have their camp, in map units. `dir` is the way they face: towards the castle.
export function siegeCamp(at, pub, id) {
  const { w } = at, p = w.provinces[id], by = pub.provinces[id].siege?.by, home = pub.players[by] && w.provinces[pub.players[by].home], s = BASE[p.kind], k = p.big ?? 1, far = (HALF[p.kind] + 3) * s * (1 + (k - 1) * 0.6) + 15 * (0.6 + s * 0.3);
  const lean = home && home.x < p.x ? 1 : -1, tries = [0.62, 0.4, 0.86, -0.62, -0.4, -0.86, 1.15, -1.15, 1.5, -1.5, 2, -2, 2.6, -2.6]; let best = null;
  for (const t of tries) {
    const a = Math.PI / 2 + t * lean, x = p.x + Math.cos(a) * far, y = p.y + Math.sin(a) * far * 0.8; let bad = Math.abs(t) * 0.8;
    for (let q = 0; q < 9; q++) { const a = x + (q % 3 - 1) * 8, b = y + (((q / 3) | 0) - 1) * 5.5, c = cellOf(a, b); if (!(w.L[c] > 3)) bad += 3; else if (p.wet?.(a, b)) bad += 1.6; else if (w.E[c] > 0.55) bad += 1.2; }
    for (const v of w.villages) if (Math.hypot(v.x - x, v.y - y) < 19) bad += 3; if (!best || bad < best.bad) best = { x, y, bad };
  }
  const { x, y } = best, dir = Math.atan2(p.y - y, p.x - x), c = Math.cos(dir), n = Math.sin(dir), put = (f, l) => [x + (f * c - l * n) * k, y + (f * n + l * c) * 0.72 * k];
  return { x, y, dir, tents: [[-1, 0], [-0.5, -5.2], [-1, 5], [-4.8, -2.8], [-4.6, 2.9], [-5, -8], [-4.4, 8.2]].map(([f, l]) => put(f, l)), engines: [[5.6, -5], [6.2, 4.6]].map(([f, l]) => put(f, l)), stakes: Array.from({ length: 15 }, (_, i) => put(9.4 - ((i - 7) / 7) ** 2 * 3, (i - 7) * 1.35)) };
}
export function campThings(at, pub, id) { // tents, engines and stakes as separate things, so they can stand between the houses
  const s = siegeCamp(at, pub, id), color = pub.players[pub.provinces[id].siege.by].color, big = at.w.provinces[id].big ?? 1, thing = (what, i, [x, y]) => ({ kind: 'camp', what, i, x, y, color, big, left: Math.cos(s.dir) < 0 });
  return [{ kind: 'camp', what: 'mud', x: s.x, y: s.y - 60, my: s.y, big, color }, ...s.tents.map((t, i) => thing('tent', i, t)), ...s.engines.map((t, i) => thing('engine', i, t)), ...s.stakes.map((t, i) => thing('stake', i, t))];
}
export function drawCamp(c, t, season, dots) {
  c.save(); c.translate(t.x, t.my ?? t.y); c.scale(t.big, t.big); const M = mason(c, mulberry(t.i ?? 1), [200, 180, 150], season, 1 / dots / t.big), { w, ink } = M, col = rgb(t.color);
  if (t.what === 'mud') { const g = c.createRadialGradient(0, 0, 4, 0, 0, 15), m = season === 3 ? '146,132,120' : '116,88,58'; g.addColorStop(0, `rgba(${m},.5)`); g.addColorStop(0.6, `rgba(${m},.38)`); g.addColorStop(1, `rgba(${m},0)`); c.scale(1, 0.64); c.fillStyle = g; c.beginPath(); c.arc(0, 0, 15, 0, TAU); c.fill(); }
  if (t.what === 'stake') { const s = t.left ? -1 : 1; M.line([[-0.5 * s, 0.1], [0.55 * s, -1.35]], Math.max(0.3, w), '#4a3222'); M.line([[-0.5 * s, 0.1], [0.55 * s, -1.35]], 0.16, '#a07c52'); }
  if (t.what === 'tent') {
    const lord = !t.i, a = lord ? 2.4 : 1.55, h = lord ? 2 : 1.25, tip = lord ? 4.6 : 2.9; c.fillStyle = 'rgba(36,26,20,.3)'; c.beginPath(); c.ellipse(0.8, 0.1, a * 1.25, a * 0.34, 0, 0, TAU); c.fill();
    const pale = [240, 230, 206], n = 6; for (let i = 0; i < n; i++) { const u = (i / n) * 2 - 1, v = ((i + 1) / n) * 2 - 1, q = (i % 2 === 0) === (t.i % 3 !== 2) ? col : pale, k = 1.12 - i * 0.085; M.fill([[u * a * 0.86, 0], [v * a * 0.86, 0], [v * a, -h], [u * a, -h]], tone(q, k * 0.94)); M.fill([[u * a, -h], [v * a, -h], [0, -tip]], tone(q, k)); }
    M.fill([[-0.42, 0.02], [0, -h * 0.92], [0.46, 0.02]], '#33231b'); M.line([[-a * 0.86, 0], [-a, -h], [0, -tip], [a, -h], [a * 0.86, 0]], w * 0.8, ink, true); M.line([[-a, -h], [a, -h]], w * 0.6, ink); M.line([[0, -tip], [0, -tip - (lord ? 2.4 : 1.1)]], w * 0.8, ink); if (!lord) M.fill([[0, -tip - 1.1], [1.1, -tip - 0.75], [0, -tip - 0.4]], tone(col, 1));
    if (season === 3) M.fill([[0, -tip], [-a * 0.7, -h * 1.35], [-a * 0.2, -h * 1.5], [a * 0.15, -h * 1.3]], 'rgba(250,252,253,.9)');
  }
  if (t.what === 'engine') { // a trebuchet and a covered ram
    if (t.left) c.scale(-1, 1); c.fillStyle = 'rgba(36,26,20,.3)'; c.beginPath(); c.ellipse(0.4, 0.15, 3.3, 0.7, 0, 0, TAU); c.fill(); const wood = '#8a6440', bar = (pts, k = 0.42) => { M.line(pts, k + w, ink); M.line(pts, k, wood); };
    if (t.i === 0) { bar([[-2.4, 0], [2.4, 0]]); bar([[-1.6, 0], [0, -3.6], [1.6, 0]], 0.36); bar([[-0.9, -1.6], [0.9, -1.6]], 0.3); bar([[-3.6, -5.6], [1.5, -2.7]], 0.36); M.fill([[0.8, -2.8], [2.2, -2.5], [2, -0.9], [0.9, -1.2]], '#6b5a48'); M.line([[0.8, -2.8], [2.2, -2.5], [2, -0.9], [0.9, -1.2]], w * 0.8, ink, true); M.line([[-3.6, -5.6], [-3.9, -3.7]], 0.14, '#5b4632'); c.fillStyle = '#8b8378'; c.beginPath(); c.arc(-3.9, -3.5, 0.38, 0, TAU); c.fill(); }
    else { M.fill([[-2.4, -1.2], [2.4, -1.2], [1.7, -2.7], [-1.7, -2.7]], '#8d6c48'); M.line([[-2.4, -1.2], [2.4, -1.2], [1.7, -2.7], [-1.7, -2.7]], w * 0.8, ink, true); if (M.near) for (let i = -1.8; i < 2.2; i += 0.5) M.line([[i, -1.2], [i * 0.72, -2.7]], 0.07, 'rgba(48,30,20,.6)'); bar([[-2, -0.7], [3.3, -0.7]], 0.4); c.fillStyle = '#54545a'; c.fillRect(3.1, -1, 0.7, 0.6); for (const i of [-1.6, 0, 1.6]) { c.fillStyle = '#4a3323'; c.beginPath(); c.arc(i, -0.2, 0.52, 0, TAU); c.fill(); c.fillStyle = '#a07c52'; c.beginPath(); c.arc(i, -0.2, 0.26, 0, TAU); c.fill(); } }
  }
  c.restore();
}

// ------------------------------------------------------------------ the crown over the capital, while somebody wears it
export function drawCrown(c, x, y, s, color) { // s: half its width in map units, y: its lower edge
  c.save(); c.translate(x, y); c.scale(s, s);
  const glow = c.createRadialGradient(0, -0.6, 0, 0, -0.6, 2.3); glow.addColorStop(0, 'rgba(255,238,178,.75)'); glow.addColorStop(1, 'rgba(255,232,160,0)'); c.fillStyle = glow; c.fillRect(-2.4, -3, 4.8, 4.8);
  c.lineJoin = 'round'; c.strokeStyle = '#4a2f12'; c.lineWidth = 0.11; const gold = c.createLinearGradient(-1, 0, 1, 0); gold.addColorStop(0, '#fbe9a4'); gold.addColorStop(0.35, '#e3b441'); gold.addColorStop(0.55, '#fbe08a'); gold.addColorStop(1, '#a87420');
  c.fillStyle = color; c.beginPath(); c.moveTo(-0.86, -0.4); c.quadraticCurveTo(-0.8, -1.12, 0, -1.16); c.quadraticCurveTo(0.8, -1.12, 0.86, -0.4); c.fill(); c.stroke(); // the cap inside
  c.fillStyle = gold; c.beginPath(); c.moveTo(-0.92, 0); c.lineTo(-1.12, -1.08); c.lineTo(-0.66, -0.58); c.lineTo(-0.54, -1.32); c.lineTo(-0.24, -0.66); c.lineTo(0, -1.56); c.lineTo(0.24, -0.66); c.lineTo(0.54, -1.32); c.lineTo(0.66, -0.58); c.lineTo(1.12, -1.08); c.lineTo(0.92, 0); c.quadraticCurveTo(0, 0.24, -0.92, 0); c.fill(); c.stroke();
  for (const [a, b, q] of [[-1.12, -1.12, 0.12], [-0.54, -1.38, 0.12], [0, -1.64, 0.16], [0.54, -1.38, 0.12], [1.12, -1.12, 0.12]]) { c.fillStyle = '#fbe9a4'; c.beginPath(); c.arc(a, b, q, 0, TAU); c.fill(); c.lineWidth = 0.07; c.stroke(); }
  c.lineWidth = 0.06; c.beginPath(); c.moveTo(-0.96, -0.3); c.quadraticCurveTo(0, -0.08, 0.96, -0.3); c.stroke(); for (const [a, b] of [[-0.6, -0.1], [0, -0.02], [0.6, -0.1]]) { c.fillStyle = color; c.beginPath(); c.ellipse(a, b, 0.13, 0.09, 0, 0, TAU); c.fill(); c.stroke(); }
  c.restore();
}
