// The drawn map: men, horses, ships, flags, smoke and fire as little pictures. Each is drawn once, then stamped many times.
import { makeNoise } from '/shared/world.js';
import { EMBLEMS } from '/shared/emblems.js';
import { TAU, clamp, mix, rgb } from './atlas.js';

const kept = new Map(), canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const shade = (hex, k) => '#' + mix(rgb(hex), k < 0 ? [22, 15, 12] : [250, 242, 226], Math.abs(k)).map((v) => Math.round(v).toString(16).padStart(2, '0')).join(''); // k: -1 dark to 1 pale
export const hash = (a, b = 0) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };

// A sheet of pictures in columns and rows. px: screen pixels to a map unit. box: how far a picture reaches
// left, up, right and down from its foot. Sheets are kept at a few sizes, so they are sharp at every zoom.
export function sheet(key, px, cols, rows, box, draw) {
  const res = px <= 2.2 ? 2 : px <= 4.4 ? 4 : px <= 8.8 ? 8 : 16, id = key + '/' + res; let s = kept.get(id); if (s) return s;
  const [l, u, r, d] = box, w = Math.ceil((l + r) * res), h = Math.ceil((u + d) * res), c = canvas(w * cols, h * rows), x = c.getContext('2d');
  for (let row = 0; row < rows; row++) for (let col = 0; col < cols; col++) { x.save(); x.beginPath(); x.rect(col * w, row * h, w, h); x.clip(); x.translate(col * w + l * res, row * h + u * res); x.scale(res, res); x.lineCap = x.lineJoin = 'round'; draw(x, col, row); x.restore(); }
  s = { c, w, h, l, u, W: w / res, H: h / res }; kept.set(id, s); return s;
}
export const put = (ctx, s, col, row, x, y, k = 1) => ctx.drawImage(s.c, col * s.w, row * s.h, s.w, s.h, x - s.l * k, y - s.u * k, s.W * k, s.H * k);

// ------------------------------------------------------------------ pens
const line = (x, color, w, ...p) => { x.strokeStyle = color; x.lineWidth = w; x.beginPath(); x.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) x.lineTo(p[i], p[i + 1]); x.stroke(); };
const area = (x, color, ...p) => { x.fillStyle = color; x.beginPath(); x.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) x.lineTo(p[i], p[i + 1]); x.closePath(); x.fill(); };
const blob = (x, color, a, b, r, s = r, from = 0, to = TAU) => { x.fillStyle = color; x.beginPath(); x.ellipse(a, b, r, s, 0, from, to); x.fill(); };
const EDGE = 'rgba(34,23,18,.8)', STEEL = '#a9adb0', IRON = '#5f6265', WOOD = '#6d4c31', SKIN = '#cfa078';

// ------------------------------------------------------------------ people. Everybody faces right; `flip` turns them round.
function weapon(x, kind, a, b, turn) {
  x.save(); x.translate(a, b); x.rotate(turn);
  if (kind === 'spear') { line(x, '#4b3322', 0.1, -1.05, 0, 1.6, 0); area(x, '#d5d9da', 1.55, -0.1, 2.05, 0, 1.55, 0.1); }
  if (kind === 'fork') { line(x, '#5b4029', 0.1, -0.9, 0, 1.3, 0); for (const q of [-0.14, 0.14]) line(x, IRON, 0.06, 1.25, 0, 1.4, q, 1.8, q); }
  if (kind === 'sword') { line(x, '#e1e4e4', 0.12, 0.1, 0, 1.15, 0); line(x, IRON, 0.08, 0.1, -0.17, 0.1, 0.17); }
  if (kind === 'axe') { line(x, '#5b4029', 0.1, -0.2, 0, 1.1, 0); area(x, '#c4c8c9', 0.8, 0, 0.72, 0.36, 1.12, 0.32, 1.06, 0); }
  if (kind === 'staff' || kind === 'pole') line(x, '#5b4029', 0.09, -1, 0, kind === 'pole' ? 3.4 : 0.9, 0);
  if (kind === 'torch') { line(x, '#4b3322', 0.12, 0, 0, 0.75, 0); blob(x, '#ff9d35', 0.95, 0, 0.22, 0.17); blob(x, '#ffe9a0', 0.92, 0, 0.11); }
  x.restore();
}
function shield(x, color, a, b, round, mark = 0) {
  if (round) { blob(x, EDGE, a, b, 0.41, 0.45); blob(x, color, a, b, 0.34, 0.38); blob(x, IRON, a, b, 0.11); return; }
  const path = (k) => { x.beginPath(); x.moveTo(a - 0.36 * k, b - 0.46 * k); x.lineTo(a + 0.36 * k, b - 0.46 * k); x.lineTo(a + 0.34 * k, b + 0.08 * k); x.quadraticCurveTo(a + 0.24 * k, b + 0.46 * k, a, b + 0.66 * k); x.quadraticCurveTo(a - 0.24 * k, b + 0.46 * k, a - 0.34 * k, b + 0.08 * k); x.closePath(); };
  path(1.14); x.fillStyle = EDGE; x.fill(); path(1); x.fillStyle = shade(color, 0.12); x.fill(); area(x, 'rgba(20,12,10,.25)', a + 0.04, b - 0.44, a + 0.35, b - 0.44, a + 0.32, b + 0.1, a + 0.04, b + 0.58); const pale = 'rgba(244,232,206,.85)'; if (mark === 0) line(x, pale, 0.12, a - 0.24, b - 0.02, a, b - 0.24, a + 0.24, b - 0.02); if (mark === 1) { line(x, pale, 0.1, a, b - 0.32, a, b + 0.36); line(x, pale, 0.1, a - 0.2, b - 0.12, a + 0.2, b - 0.12); } if (mark === 2) line(x, pale, 0.13, a - 0.22, b - 0.3, a + 0.2, b + 0.2);
}
function head(x, a, b, hat, cloth) {
  blob(x, SKIN, a + 0.03, b, 0.2, 0.22);
  if (hat === 'helm') { blob(x, IRON, a - 0.02, b + 0.02, 0.24, 0.25, Math.PI * 0.55, Math.PI * 1.5); blob(x, STEEL, a, b - 0.04, 0.25, 0.27, Math.PI, 0); line(x, '#d6d9da', 0.06, a + 0.21, b - 0.05, a + 0.21, b + 0.09); }
  else if (hat === 'kettle') { blob(x, STEEL, a, b - 0.08, 0.21, 0.23, Math.PI, 0); line(x, '#7d8184', 0.1, a - 0.32, b - 0.06, a + 0.34, b - 0.06); }
  else if (hat === 'hood') { blob(x, cloth, a - 0.04, b - 0.02, 0.26, 0.28, Math.PI * 0.45, Math.PI * 1.72); }
  else if (hat === 'straw') { line(x, '#c9a65a', 0.11, a - 0.36, b - 0.08, a + 0.38, b - 0.08); blob(x, '#d8b768', a, b - 0.1, 0.18, 0.16, Math.PI, 0); }
  else if (hat === 'veil') { blob(x, '#e6dcc6', a - 0.05, b, 0.25, 0.28, Math.PI * 0.4, Math.PI * 1.75); }
  else blob(x, '#4a3223', a - 0.03, b - 0.05, 0.22, 0.2, Math.PI * 0.8, Math.PI * 1.9);
}
// step: how far through a pace. lean: forward or back. hand: where the weapon is held. guard: where the shield is.
function man(x, { step, lean = 0, cloth, legs = '#4a4038', sleeve = '#7d7f80', hat, arm, turn = 0, hand = [0.42, -1.12], guard, face, round, mark, gown, shadow = true }) {
  if (shadow) blob(x, 'rgba(28,20,14,.3)', 0.22, 0, 0.66, 0.17);
  const sx = lean, sy = -1.46, hx = lean * 0.3, hy = -0.8;
  for (const side of [-1, 1]) { let fx = side * 0.27 - lean * 0.3, up = 0; if (step != null) { const a = step + (side > 0 ? 0 : Math.PI); fx = Math.sin(a) * 0.42; up = Math.max(0, Math.cos(a)) * 0.2; } const dark = side < 0; line(x, dark ? shade('#4a4038', -0.35) : legs, 0.22, hx, hy, (hx + fx) / 2 + 0.07, -0.42 - up * 0.6, fx, -0.08 - up); line(x, '#2b1f18', 0.17, fx - 0.02, -0.07 - up, fx + 0.16, -0.06 - up); }
  if (arm && arm !== 'bow') { weapon(x, arm, sx + hand[0], hand[1], turn); }
  const hem = gown ? -0.12 : hy + 0.24, wide = gown ? 0.36 : 0.29;
  area(x, EDGE, sx - 0.3, sy - 0.05, sx + 0.27, sy - 0.05, hx + wide + 0.05, hem + 0.05, hx - wide - 0.06, hem + 0.05); area(x, cloth, sx - 0.24, sy, sx + 0.21, sy, hx + wide, hem, hx - wide, hem); area(x, 'rgba(20,12,10,.24)', sx + 0.04, sy, sx + 0.21, sy, hx + wide, hem, hx + 0.06, hem); line(x, 'rgba(34,22,16,.85)', 0.07, hx - 0.24, hy - 0.06, hx + 0.24, hy - 0.06);
  head(x, sx + lean * 0.2, sy - 0.27, hat, '#5c4a38');
  line(x, sleeve, 0.17, sx - 0.02, sy + 0.1, sx + hand[0] * 0.45, (sy + hand[1]) / 2 + 0.14, sx + hand[0], hand[1]);
  if (arm === 'bow') { x.save(); x.translate(sx + hand[0], hand[1]); x.rotate(turn); x.strokeStyle = '#4b2f1d'; x.lineWidth = 0.09; x.beginPath(); x.arc(-0.42, 0, 0.78, -1.05, 1.05); x.stroke(); const pull = face ? -0.55 : 0; line(x, 'rgba(236,228,206,.8)', 0.03, -0.03, -0.67, pull, 0, -0.03, 0.67); if (face) line(x, '#d9ccab', 0.05, pull, 0, 0.5, 0); x.restore(); }
  if (guard) shield(x, cloth, sx + guard[0], guard[1], round, mark);
}
export function horse(x, step, gait, coat, cloth) { // gait 0 standing, 0.5 walking, 1 at a gallop
  blob(x, 'rgba(28,20,14,.3)', 0.15, 0, 1.25, 0.2); const far = shade(coat, -0.4), up = gait > 0.7 ? Math.sin(step) * 0.1 - 0.06 : 0;
  x.save(); x.translate(0, up);
  const leg = (a, off, color) => { const s = Math.sin(step + off) * gait * 0.75, bend = Math.max(0, Math.cos(step + off)) * gait * 1.25, k = [a + Math.sin(s) * 0.46, -0.95 + Math.cos(s) * 0.46], f = s - bend; line(x, color, 0.2, a, -0.95, k[0], k[1]); line(x, color, 0.14, k[0], k[1], k[0] + Math.sin(f) * 0.46, k[1] + Math.cos(f) * 0.46); };
  const pace = gait > 0.7 ? [0.5, 2.9] : [Math.PI, Math.PI * 1.5]; leg(-0.68, pace[0], far); leg(0.55, pace[1], far);
  x.strokeStyle = shade(coat, -0.45); x.lineWidth = 0.17; x.beginPath(); x.moveTo(-0.95, -1.42); x.quadraticCurveTo(-1.35 - gait * 0.2, -1.35, -1.28 - gait * 0.3, -0.75 - gait * 0.25); x.stroke();
  const body = () => { x.beginPath(); x.moveTo(-0.98, -1.22); x.bezierCurveTo(-0.98, -1.62, -0.55, -1.62, -0.1, -1.5); x.quadraticCurveTo(0.35, -1.5, 0.55, -1.68); x.lineTo(0.95, -2.18); x.lineTo(1.07, -2.32); x.lineTo(1.13, -2.16); x.lineTo(1.55, -1.82); x.quadraticCurveTo(1.55, -1.64, 1.36, -1.7); x.lineTo(1.08, -1.82); x.quadraticCurveTo(0.95, -1.5, 0.84, -1.12); x.quadraticCurveTo(0.6, -0.8, 0.2, -0.86); x.quadraticCurveTo(-0.3, -0.92, -0.62, -0.8); x.quadraticCurveTo(-0.98, -0.85, -0.98, -1.22); };
  body(); x.strokeStyle = EDGE; x.lineWidth = 0.12; x.stroke(); x.fillStyle = coat; x.fill(); x.save(); body(); x.clip(); blob(x, 'rgba(20,12,8,.28)', 0, -0.72, 1.1, 0.32); blob(x, 'rgba(255,240,215,.16)', -0.45, -1.5, 0.5, 0.16); x.restore();
  leg(-0.78, pace[0] + 0.7, coat); leg(0.66, pace[1] + 0.7, coat);
  line(x, shade(coat, -0.55), 0.16, 0.5, -1.72, 0.92, -2.22); line(x, 'rgba(40,24,16,.9)', 0.05, 1.32, -1.96, 1.25, -1.74, 0.45, -1.62);
  if (cloth) { x.fillStyle = cloth; x.beginPath(); x.moveTo(-0.97, -1.45); x.quadraticCurveTo(-0.5, -1.66, 0.1, -1.5); x.lineTo(0.6, -1.68); x.lineTo(0.86, -1.3); x.lineTo(0.8, -0.72 + Math.sin(step) * 0.05); x.lineTo(0.35, -0.8); x.lineTo(-0.35, -0.78); x.lineTo(-1.05, -0.64 - Math.sin(step) * 0.05); x.closePath(); x.fill(); x.strokeStyle = EDGE; x.lineWidth = 0.06; x.stroke(); line(x, 'rgba(246,234,208,.7)', 0.07, 0.76, -0.8, 0.35, -0.87, -0.35, -0.86, -1, -0.72); }
  x.restore(); return up;
}
function rider(x, up, { cloth, hat = 'helm', arm, turn = 0, guard, lean = 0.08 }) {
  x.save(); x.translate(-0.02, up); line(x, '#5b3a24', 0.2, -0.25, -1.58, 0.2, -1.58); if (arm) weapon(x, arm, 0.4 + lean, -1.98, turn);
  area(x, EDGE, lean - 0.29, -2.4, lean + 0.27, -2.4, 0.27, -1.48, -0.31, -1.48); area(x, cloth, lean - 0.23, -2.35, lean + 0.21, -2.35, 0.22, -1.53, -0.26, -1.53); area(x, 'rgba(20,12,10,.24)', lean + 0.04, -2.35, lean + 0.21, -2.35, 0.22, -1.53, 0.04, -1.53);
  line(x, '#55565a', 0.2, 0, -1.55, 0.27, -1.2, 0.17, -0.86); line(x, '#2b1f18', 0.15, 0.15, -0.84, 0.32, -0.82); head(x, lean * 1.3, -2.62, hat, '#5c4a38'); line(x, '#7d7f80', 0.17, lean, -2.24, lean + 0.2, -1.92, lean + 0.4, -1.98); if (guard) shield(x, cloth, lean + 0.02, -1.92); x.restore();
}
const flip = (x, row) => { if (row % 2) x.scale(-1, 1); };

// Soldiers. Columns are poses, rows are three kinds of men, each facing right and then left.
export const POSE = { walk: 0, run: 4, brace: 8, draw: 9, thrust: 10, block: 11, swing: 12, reel: 13, fall: 14, lie: 15 };
const POSES = 16;
export const soldiers = (color, px, folk) => sheet('men' + color + folk, px, POSES, 6, [3.3, 3.7, 3.3, 0.5], (x, i, row) => {
  flip(x, row); const kind = row >> 1, arm = folk ? ['fork', 'axe', 'spear'][kind] : ['spear', 'sword', 'spear'][kind], long = arm === 'spear' || arm === 'fork';
  const cloth = folk ? ['#90876f', '#786d5a', '#a1957a'][kind] : shade(color, [0, -0.16, 0.08][kind]), o = { cloth, arm, round: folk, mark: kind, hat: folk ? ['bare', 'hood', 'straw'][kind] : ['kettle', 'helm', 'helm'][kind], sleeve: folk ? '#8d7c62' : '#7d7f80', guard: folk && kind === 0 ? null : [0.36, -1.08] };
  if (i < 4) return man(x, { ...o, step: (i * TAU) / 4, turn: long ? -1.45 : -1.1 });
  if (i < 8) return man(x, { ...o, step: (i * TAU) / 4, lean: 0.2, turn: long ? -0.12 : -0.9, hand: [0.4, -1.2] });
  if (i === 8) return man(x, { ...o, lean: 0.08, turn: long ? -0.06 : -1, hand: [0.3, -1.22] });
  if (i === 9) return man(x, { ...o, lean: -0.1, turn: long ? -0.1 : -2, hand: long ? [-0.1, -1.24] : [0.02, -1.66] });
  if (i === 10) return man(x, { ...o, lean: 0.3, turn: long ? 0.03 : -0.1, hand: [0.62, -1.24], guard: o.guard && [0.12, -1.06] });
  if (i === 11) return man(x, { ...o, lean: -0.06, turn: long ? -0.5 : -1.7, hand: [0.1, -1.2], guard: o.guard && [0.42, -1.42] });
  if (i === 12) return man(x, { ...o, lean: 0.2, turn: long ? -0.25 : 0.35, hand: [0.56, -1.12], guard: o.guard && [0.16, -1.12] });
  if (i === 13) { x.rotate(-0.3); return man(x, { ...o, lean: -0.16, turn: -1.9, hand: [-0.1, -1.5], guard: null }); }
  if (i === 14) { x.rotate(-0.95); return man(x, { ...o, step: 1, lean: -0.1, arm: null, hand: [0.2, -1.6], guard: null, shadow: false }); }
  blob(x, 'rgba(28,20,14,.32)', -0.6, 0.02, 1.15, 0.2); if (o.guard) { x.save(); x.translate(0.7, 0.12); x.scale(1, 0.5); shield(x, shade(folk ? '#6c6152' : color, -0.25), 0, 0, folk); x.restore(); } x.save(); x.translate(0.35, -0.08); x.rotate(-1.52); x.scale(0.85, 1); man(x, { ...o, cloth: shade(color, -0.3), arm: null, hand: [0.45, -1.5], guard: null, shadow: false }); x.restore(); weapon(x, arm, -0.4, 0.24, 0.1);
});
// Archers: four paces, then drawing, loosing and standing.
export const archers = (color, px, folk) => sheet('bows' + color + folk, px, 7, 2, [1.7, 2.7, 1.7, 0.4], (x, i, row) => {
  flip(x, row); const o = { cloth: folk ? '#75694f' : shade(color, -0.08), arm: 'bow', hat: folk ? 'hood' : 'kettle', sleeve: folk ? '#8d7c62' : '#8a6d4c' };
  man(x, i < 4 ? { ...o, step: (i * TAU) / 4, turn: 0.9, hand: [0.3, -0.98] } : i === 4 ? { ...o, lean: -0.08, turn: -0.75, hand: [0.48, -1.72], face: true } : i === 5 ? { ...o, lean: -0.02, turn: -0.7, hand: [0.52, -1.7] } : { ...o, turn: 0.35, hand: [0.36, -1.05] });
});
// Horsemen: six frames at a gallop, four walking, one standing. Two kinds of men.
export const horsemen = (color, px, folk) => sheet('horse' + color + folk, px, 11, 4, [2.9, 4.6, 2.9, 0.5], (x, i, row) => {
  flip(x, row); const kind = row >> 1, up = horse(x, i < 6 ? (i * TAU) / 6 : ((i - 6) * TAU) / 4, i < 6 ? 1 : i < 10 ? 0.45 : 0, ['#5a3f2c', '#3e3430'][kind], folk ? null : shade(color, -0.1));
  rider(x, up, { cloth: folk ? '#7f7565' : color, hat: folk ? 'hood' : 'helm', arm: kind ? 'sword' : 'spear', turn: i < 6 ? (kind ? -0.9 : -0.05) : -1.4, lean: i < 6 ? 0.2 : 0.02, guard: !folk });
});
export const bearer = (color, px, folk) => sheet('bearer' + color + folk, px, 5, 2, [1.1, 4.8, 1.1, 0.4], (x, i, row) => { flip(x, row); man(x, { cloth: folk ? '#7f7565' : color, hat: folk ? 'bare' : 'helm', step: i < 4 ? (i * TAU) / 4 : null, arm: 'pole', turn: -Math.PI / 2, hand: [0.32, -1.1] }); });

// Common people: a labourer, a woman with a basket, a monk, a man with a torch.
export const people = (px) => sheet('people', px, 5, 12, [1.2, 2.8, 1.2, 0.4], (x, i, row) => {
  flip(x, row); const step = i < 4 ? (i * TAU) / 4 : null, kind = row >> 1;
  if (kind === 1 || kind === 4) { man(x, { step, gown: true, cloth: kind === 1 ? '#8a4f41' : '#5d6f78', hat: 'veil', sleeve: '#c9b08c', hand: [0.3, -0.95] }); blob(x, '#8d6a3c', 0.42, -0.82, 0.26, 0.18); return; }
  if (kind === 2) return man(x, { step, gown: true, cloth: '#5a4634', hat: 'hood', sleeve: '#5a4634', arm: 'staff', turn: -1.5, hand: [0.45, -1.05] });
  man(x, { step, cloth: ['#7c6a48', 0, 0, '#5b5145', 0, '#6d7a52'][kind], hat: ['straw', 0, 0, 'hood', 0, 'bare'][kind], sleeve: '#a08a66', arm: kind === 3 ? 'torch' : null, turn: -1.2, hand: kind === 3 ? [0.42, -1.4] : [0.22, -0.92] });
});
// Traffic on the roads: a covered cart, a hay cart, a traveller on horseback, a pack horse with its driver.
export const traffic = (px) => sheet('traffic', px, 4, 8, [4.4, 3.6, 4.4, 0.5], (x, i, row) => {
  flip(x, row); const kind = row >> 1, step = (i * TAU) / 4;
  if (kind === 2) { x.translate(-0.4, 0); rider(x, horse(x, step, 0.5, '#6a4a30'), { cloth: '#4d5a4a', hat: 'hood' }); return; }
  if (kind === 3) { x.translate(-1, 0); horse(x, step, 0.45, '#7a6248'); blob(x, '#a88c5c', -0.1, -1.5, 0.55, 0.42); blob(x, '#8b5f39', -0.45, -1.2, 0.36, 0.34); x.translate(2.4, 0); man(x, { step, cloth: '#6b5138', hat: 'straw', sleeve: '#a08a66' }); return; }
  x.translate(0.7, 0); horse(x, step, 0.42, kind ? '#8a6a48' : '#5b4331'); x.translate(-2.8, 0); blob(x, 'rgba(28,20,14,.3)', 0, 0.02, 1.7, 0.22); line(x, WOOD, 0.1, 1.1, -0.9, 2.6, -1.15);
  if (kind) { blob(x, '#b8954a', -0.05, -1.25, 1.35, 1.05, Math.PI, 0); blob(x, '#d8b768', -0.25, -1.32, 1.05, 0.82, Math.PI, 0); for (const q of [-0.8, -0.3, 0.3, 0.7]) line(x, 'rgba(110,80,30,.6)', 0.06, q, -1.3, q * 0.8, -1.95); }
  else { blob(x, EDGE, 0, -1.2, 1.32, 1.26, Math.PI, 0); blob(x, '#e2d5b6', 0, -1.2, 1.25, 1.18, Math.PI, 0); for (const q of [-0.6, 0, 0.6]) { x.strokeStyle = 'rgba(120,98,66,.6)'; x.lineWidth = 0.07; x.beginPath(); x.ellipse(0, -1.2, Math.abs(q) + 0.01, 1.18, 0, q < 0 ? Math.PI : -Math.PI / 2, q < 0 ? Math.PI * 1.5 : 0); x.stroke(); } }
  area(x, EDGE, -1.45, -1.32, 1.35, -1.32, 1.2, -0.62, -1.3, -0.62); area(x, '#7c5635', -1.38, -1.25, 1.27, -1.25, 1.14, -0.69, -1.23, -0.69);
  for (const q of [-0.8, 0.75]) { x.strokeStyle = '#33241a'; x.lineWidth = 0.13; x.beginPath(); x.arc(q, -0.48, 0.45, 0, TAU); x.stroke(); x.lineWidth = 0.06; x.beginPath(); for (let s = 0; s < 4; s++) { const a = (s * Math.PI) / 4 + i * 0.39; x.moveTo(q + Math.cos(a) * 0.42, -0.48 + Math.sin(a) * 0.42); x.lineTo(q - Math.cos(a) * 0.42, -0.48 - Math.sin(a) * 0.42); } x.stroke(); }
});
// Beasts at pasture: sheep and two kinds of cattle, grazing or looking up.
export const herd = (px) => sheet('herd', px, 2, 6, [1.8, 1.8, 1.8, 0.3], (x, i, row) => {
  flip(x, row); const kind = row >> 1;
  if (!kind) { blob(x, 'rgba(28,20,14,.25)', 0.1, 0, 0.75, 0.15); for (const q of [-0.35, 0.3]) line(x, '#2f2620', 0.11, q, -0.4, q, -0.03); blob(x, '#8f8571', 0, -0.6, 0.68, 0.43); blob(x, '#efe7d6', -0.04, -0.65, 0.62, 0.38); blob(x, '#fbf6ea', -0.2, -0.75, 0.3, 0.18); blob(x, '#3a2f28', 0.68, i ? -0.72 : -0.3, 0.19, 0.15); return; }
  const coat = kind === 1 ? '#7a4b30' : '#3f342e'; blob(x, 'rgba(28,20,14,.28)', 0.1, 0, 1.2, 0.18); for (const [q, c] of [[-0.55, -0.4], [0.5, -0.4], [-0.75, 0], [0.7, 0]]) line(x, shade(coat, c), 0.17, q, -0.7, q, -0.05);
  x.fillStyle = coat; x.strokeStyle = EDGE; x.lineWidth = 0.08; x.beginPath(); x.moveTo(-0.95, -1.2); x.quadraticCurveTo(0, -1.32, 0.85, -1.22); x.quadraticCurveTo(1.05, -0.8, 0.7, -0.62); x.quadraticCurveTo(0, -0.42, -0.8, -0.62); x.quadraticCurveTo(-1.08, -0.9, -0.95, -1.2); x.stroke(); x.fill(); if (kind === 2) { blob(x, '#e4dac6', -0.2, -0.95, 0.35, 0.2); blob(x, '#e4dac6', 0.6, -0.85, 0.16, 0.2); }
  const hy = i ? -1.25 : -0.4; line(x, coat, 0.34, 0.75, -1.05, 1.1, hy); blob(x, coat, 1.24, hy + 0.04, 0.26, 0.17); line(x, '#d9ccab', 0.07, 1.08, hy - 0.14, 1.22, hy - 0.32); line(x, shade(coat, -0.4), 0.07, -0.95, -1.15, -1.08, -0.5);
});
// Ships: a cog with a pale or a red sail, and a fishing boat. Drawn at the waterline.
export const cogs = (px) => sheet('cogs', px, 2, 2, [5, 9.4, 5, 1.2], (x, kind, row) => {
  flip(x, row); const hull = () => { x.beginPath(); x.moveTo(-3.5, -2.3); x.lineTo(-2.3, -1.25); x.quadraticCurveTo(0.3, -0.85, 2.5, -1.3); x.lineTo(4, -2.5); x.quadraticCurveTo(3.2, 0.1, 1.8, 0.35); x.lineTo(-2, 0.35); x.quadraticCurveTo(-3.2, 0, -3.5, -2.3); };
  line(x, '#3d2a1d', 0.24, 0, -0.9, 0, -8.6); x.strokeStyle = 'rgba(50,36,26,.65)'; x.lineWidth = 0.08; x.beginPath(); for (const q of [-3.2, -2, 2.2, 3.7]) { x.moveTo(0, -8.3); x.lineTo(q, -1.8); } x.stroke();
  const sail = () => { x.beginPath(); x.moveTo(-2.4, -7.7); x.lineTo(2.4, -7.7); x.quadraticCurveTo(3.6, -5.2, 2.9, -2.6); x.quadraticCurveTo(0.6, -2, -1.9, -2.6); x.quadraticCurveTo(-1.2, -5.2, -2.4, -7.7); }; sail(); x.fillStyle = '#eadfc4'; x.fill(); x.save(); sail(); x.clip(); if (kind) for (const q of [-2, 0, 2]) area(x, '#a3452f', q - 0.5, -8, q + 0.5, -8, q + 1.4, -2, q + 0.4, -2); area(x, 'rgba(60,40,26,.2)', 0.9, -8, 5, -8, 5, -2, 2, -2); x.restore(); sail(); x.strokeStyle = 'rgba(58,40,28,.85)'; x.lineWidth = 0.14; x.stroke(); line(x, '#3d2a1d', 0.2, -2.7, -7.75, 2.7, -7.75);
  hull(); x.fillStyle = '#6b482d'; x.fill(); x.save(); hull(); x.clip(); area(x, 'rgba(30,16,10,.35)', -4, -0.35, 4, -0.35, 4, 1, -4, 1); x.strokeStyle = 'rgba(40,24,14,.55)'; x.lineWidth = 0.08; x.beginPath(); for (const q of [-1.1, -0.7, -0.3]) { x.moveTo(-3.4, q - 0.4); x.quadraticCurveTo(0, q + 0.25, 3.6, q - 0.5); } x.stroke(); x.restore(); hull(); x.strokeStyle = '#2f2017'; x.lineWidth = 0.16; x.stroke();
  area(x, '#7d5838', -3.6, -3, -2.2, -2.7, -2.2, -1.5, -3.4, -2); for (const [q, c] of [[-1.3, '#7c2f2a'], [0.8, '#4d5a4a'], [1.7, '#8a6d4c']]) { line(x, c, 0.32, q, -1.2, q, -1.65); blob(x, SKIN, q, -1.98, 0.17); }
});
export const boats = (px) => sheet('boats', px, 2, 2, [2.5, 3.8, 2.5, 0.8], (x, kind, row) => {
  flip(x, row); blob(x, 'rgba(18,32,46,.3)', 0.1, 0.25, 2, 0.32); if (kind) { line(x, '#3d2a1d', 0.12, 0.2, -0.3, 0.2, -3.5); area(x, EDGE, 0.24, -3.55, 1.75, -0.65, 0.24, -0.65); area(x, '#dccfae', 0.32, -3.2, 1.56, -0.74, 0.32, -0.74); }
  x.fillStyle = '#75512f'; x.strokeStyle = '#2f2017'; x.lineWidth = 0.13; x.beginPath(); x.moveTo(-1.8, -0.75); x.quadraticCurveTo(0, -0.35, 1.95, -0.85); x.quadraticCurveTo(1.4, 0.32, 0.4, 0.3); x.lineTo(-0.9, 0.3); x.quadraticCurveTo(-1.6, 0.2, -1.8, -0.75); x.fill(); x.stroke();
  for (const [q, c] of kind ? [[-0.8, '#6c6152']] : [[-0.7, '#6c6152'], [0.6, '#7c4a36']]) { line(x, c, 0.36, q, -0.55, q + 0.05, -1.05); blob(x, SKIN, q + 0.08, -1.38, 0.17); } if (!kind) line(x, '#a98c66', 0.08, 0.7, -0.9, 1.9, 0.35);
});
// Mills: the tower, four sails, the hut by the river and its wheel. Sails and wheel are turned when stamped.
export const mills = (px, snow) => sheet('mills' + snow, px, 4, 1, [4.6, 6.4, 4.6, 4.6], (x, i) => {
  if (i === 0) { area(x, 'rgba(40,28,20,.26)', 0.6, 0.2, 4.4, -0.5, 4, -1.4, 1.2, -1.2); area(x, EDGE, -1.55, 0.12, -1.05, -4.15, 1.05, -4.15, 1.55, 0.12); area(x, '#e3d6ba', -1.42, 0, -0.94, -4.05, 0.94, -4.05, 1.42, 0); area(x, '#b4a383', 0.25, 0, 0.2, -4.05, 0.94, -4.05, 1.42, 0); area(x, '#3a281e', -0.75, 0, -0.75, -0.95, -0.15, -0.95, -0.15, 0); area(x, '#4a3b30', 0.3, -2.1, 0.3, -2.6, 0.62, -2.6, 0.62, -2.1); area(x, EDGE, -1.35, -3.95, 0, -5.8, 1.35, -3.95); area(x, snow ? '#f7f9fb' : '#7a4a32', -1.12, -4.05, 0, -5.55, 0.15, -4.05); area(x, snow ? '#ccd5e0' : '#5b3626', 0.1, -4.05, 0, -5.55, 1.12, -4.05); }
  if (i === 1) for (let q = 0; q < 4; q++) { x.save(); x.rotate((q * TAU) / 4); area(x, 'rgba(244,236,214,.94)', 0.1, -4.1, 1.05, -4.1, 1.05, -0.95, 0.1, -0.95); x.strokeStyle = 'rgba(70,50,36,.8)'; x.lineWidth = 0.08; x.beginPath(); for (let a = 1; a < 4.2; a += 0.62) { x.moveTo(0.1, -a); x.lineTo(1.05, -a); } x.moveTo(0.55, -4.1); x.lineTo(0.55, -0.95); x.moveTo(1.05, -4.1); x.lineTo(1.05, -0.95); x.stroke(); line(x, '#4d3421', 0.18, 0, 0, 0, -4.2); x.restore(); }
  if (i === 2) { area(x, 'rgba(48,36,24,.28)', 0.4, 0.1, 3, 0.35, 3, -0.7, 1.4, -0.9); area(x, EDGE, -1.7, 0.1, -1.7, -1.75, 1.7, -1.75, 1.7, 0.1); area(x, '#cdbd9c', -1.6, 0, -1.6, -1.7, 1.6, -1.7, 1.6, 0); area(x, '#8c7d64', -1.6, 0, -1.6, -0.55, 1.6, -0.55, 1.6, 0); area(x, EDGE, -2.05, -1.5, -1.3, -3.2, 1.3, -3.2, 2.05, -1.5); area(x, '#8a5638', -1.86, -1.6, -1.2, -3.08, 1.2, -3.08, 1.86, -1.6); if (snow) area(x, '#f4f6f8', -1.72, -1.9, -1.2, -3.08, 1.2, -3.08, 1.72, -1.9); line(x, 'rgba(40,22,14,.4)', 0.08, -1.45, -2.4, 1.45, -2.4); area(x, '#3a281e', 0.5, 0, 0.5, -1, 1.1, -1, 1.1, 0); }
  if (i === 3) { x.strokeStyle = '#33231a'; x.lineWidth = 0.2; x.beginPath(); x.arc(0, 0, 1.35, 0, TAU); x.stroke(); x.strokeStyle = '#6d4c31'; x.lineWidth = 0.14; x.beginPath(); x.arc(0, 0, 1.12, 0, TAU); for (let q = 0; q < 10; q++) { const a = (q * TAU) / 10; x.moveTo(Math.cos(a) * 0.2, Math.sin(a) * 0.2); x.lineTo(Math.cos(a) * 1.62, Math.sin(a) * 1.62); } x.stroke(); blob(x, '#33231a', 0, 0, 0.24); }
});

// ------------------------------------------------------------------ flags, smoke, fire
// A flag in 16 moments of one wave. The cloth is cut into upright slices, so the emblem bends with it.
export const flags = (color, emblem, px) => sheet('flag' + color + emblem, px, 16, 1, [0.6, 1.6, 7.8, 6.2], (x, i) => {
  const S = 20, flat = canvas(7 * S, 5 * S), f = flat.getContext('2d'); f.scale(S, S); f.beginPath(); f.moveTo(0.1, 0.15); f.lineTo(6.85, 0.55); f.lineTo(5.6, 2.35); f.lineTo(6.75, 4.15); f.lineTo(0.1, 4.75); f.closePath(); f.fillStyle = color; f.fill(); f.strokeStyle = 'rgba(40,24,18,.85)'; f.lineWidth = 0.26; f.stroke();
  if (EMBLEMS[emblem]) { f.translate(1.05, 0.85); f.scale(0.032, 0.032); f.fillStyle = '#f3ead6'; f.fill(new Path2D(EMBLEMS[emblem].d), 'evenodd'); }
  const n = 70, w = 7 / n; for (let k = 0; k < n; k++) { const q = k / n, a = (i / 16) * TAU - q * 6.2, y = Math.sin(a) * (0.12 + q * 0.75) + q * q * 0.7; x.drawImage(flat, k * w * S, 0, w * S, 5 * S, k * w, y, w * 1.35, 5); }
  x.globalCompositeOperation = 'source-atop'; for (let k = 0; k < n; k++) { const q = k / n, s = Math.cos((i / 16) * TAU - q * 6.2) * Math.min(1, q * 4); x.fillStyle = s > 0 ? `rgba(20,10,8,${s * 0.3})` : `rgba(255,246,228,${-s * 0.2})`; x.fillRect(k * w, -2, w, 9); }
});
export const wave = (t, off) => ((t * 0.85 + off) * 16 & 15); // which moment of the wave
let soft = null;
// Soft uneven puffs: hearth smoke, dark smoke, dust, white spray, and hearth smoke against snow. Four of each.
export const SMOKE = 0, BLACK = 1, DUST = 2, SPRAY = 3, COLD = 4;
export function puff(ctx, tone, i, x, y, r) {
  if (!soft) {
    const S = 64; soft = canvas(S * 4, S * 5); const c = soft.getContext('2d'), n = makeNoise(77);
    [[226, 220, 212], [54, 46, 42], [168, 142, 104], [240, 246, 244], [128, 124, 126]].forEach((tone, row) => { for (let k = 0; k < 4; k++) { const im = new ImageData(S, S); for (let b = 0; b < S; b++) for (let a = 0; a < S; a++) { const u = (a + 0.5) / S * 2 - 1, v = (b + 0.5) / S * 2 - 1, d = Math.hypot(u, v), g = n(a * 0.07 + k * 40, b * 0.07) * 0.75 + n(a * 0.16, b * 0.16 + k * 40) * 0.35, e = clamp((1 - d + g * 0.42) * 1.25, 0, 1) * clamp((1 - d) * 3.2, 0, 1), l = 1 - (u + v) * 0.2 + g * 0.16; im.data.set([tone[0] * l, tone[1] * l, tone[2] * l, e * e * (3 - 2 * e) * 255], (b * S + a) * 4); } c.putImageData(im, k * S, row * S); } });
  }
  ctx.drawImage(soft, (i & 3) * 64, tone * 64, 64, 64, x - r, y - r, r * 2, r * 2);
}
// Flames in 12 moments of one loop, built from many small lights that rise and die, and the light around them.
export const flames = (px) => sheet('flames', px, 12, 2, [1.6, 3.8, 1.6, 0.5], (x, i, row) => {
  x.globalCompositeOperation = 'lighter';
  for (let k = 0; k < 34; k++) { const h = hash(k, row), p = (i / 12 + hash(k, 5)) % 1, a = (h - 0.5) * 1.5 * (1 - p * 0.75) + Math.sin(p * 5 + k) * 0.16, b = -0.1 - p * (1.4 + 1.9 * (1 - Math.abs(h - 0.5) * 2)), r = 0.52 * (1 - p) + 0.1, c = p < 0.25 ? '255,190,90' : p < 0.6 ? '235,105,30' : '150,40,18', g = x.createRadialGradient(a, b, 0, a, b, r); g.addColorStop(0, `rgba(${c},${0.75 * (1 - p)})`); g.addColorStop(1, `rgba(${c},0)`); x.fillStyle = g; x.fillRect(a - r, b - r, r * 2, r * 2); }
});
let lamp = null;
export function glow(ctx, x, y, r) { if (!lamp) { lamp = canvas(64, 64); const c = lamp.getContext('2d'), g = c.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,150,60,.9)'); g.addColorStop(0.35, 'rgba(255,110,35,.38)'); g.addColorStop(1, 'rgba(220,70,20,0)'); c.fillStyle = g; c.fillRect(0, 0, 64, 64); } ctx.drawImage(lamp, x - r, y - r, r * 2, r * 2); }

// One bird, added to the path that is open. flap: -1 wings down to 1 wings up.
export const bird = (ctx, x, y, k, flap) => { ctx.moveTo(x - 1.7 * k, y - flap * 0.9 * k); ctx.quadraticCurveTo(x - 0.8 * k, y - (0.75 + flap * 0.3) * k, x, y); ctx.quadraticCurveTo(x + 0.8 * k, y - (0.75 + flap * 0.3) * k, x + 1.7 * k, y - flap * 0.9 * k); };
// Broad uneven stains, stretched over a wide area: the shadow of a cloud, and trampled ground.
export function stain(color, seed, S = 160) {
  const c = canvas(S, S), im = new ImageData(S, S), n = makeNoise(seed); for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const d = Math.hypot(x / S - 0.5, y / S - 0.5) * 2, v = clamp((1 - d) * 1.5 + n(x * 0.035, y * 0.05) * 0.9 + n(x * 0.09, y * 0.12) * 0.4 - 0.45, 0, 1) * clamp((1 - d) * 4, 0, 1); im.data.set([...color, v * 255], (y * S + x) * 4); } c.getContext('2d').putImageData(im, 0, 0); return c;
}
