// The drawn map: small things that stand in great numbers, such as trees, peaks, houses and grass.
// Each kind is drawn by hand in many versions on one sheet, sharp for the current zoom, and then stamped onto the map.
import { mulberry } from '/shared/world.js';
import { TAU, lerp, clamp, rgb, tone } from './tools.js';

export const ROOFS = { mining: ['#6f6a66', '#837a70', '#76685c'], fishing: ['#7d6a58', '#5f7480', '#8c6f52'], logging: ['#7c5a3a', '#8d6a42', '#6b5138'], other: ['#a4552f', '#b3743c', '#8f4a2f', '#a98a4e', '#b98f52'] };
const ALL = Object.values(ROOFS).flat(), THATCH = ['#a98a4e', '#b98f52', '#8c6f52', '#8d6a42'], SHAPES = 4;
const poly = (c, pts) => { c.beginPath(); pts.forEach(([x, y], i) => c[i ? 'lineTo' : 'moveTo'](x, y)); };
const shape = (c, pts, fill) => { poly(c, pts); c.closePath(); c.fillStyle = fill; c.fill(); };
const disc = (c, x, y, a, b = a) => { c.beginPath(); c.ellipse(x, y, a, b, 0, 0, TAU); c.fill(); };
const down = (c, y0, y1, ...stops) => { const g = c.createLinearGradient(0, y0, 0, y1); stops.forEach((s, i) => g.addColorStop(i / (stops.length - 1), s)); return g; };

// ------------------------------------------------------------------ mountains
// A slope from the foot to the top, steeper as it climbs and never straight.
const slope = (r, x0, x1, h, n, rough) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n, j = i && i < n ? (r() - 0.5) * rough : 0; return [lerp(x0, x1, t) + j * 0.7, -h * t ** 1.32 + j]; });
function summit(c, r, x, h, wl, wr, snow, season, thin) {
  const left = slope(r, x - wl, x, h, 7, 0.13), right = slope(r, x + wr, x, h, 7, 0.13), spine = [[x, -h]], cold = season === 3;
  for (let i = 1; i <= 6; i++) spine.push([x + (i / 6) * 0.2 * wr + (i % 2 ? 0.1 : -0.05) * (0.6 + r() * 0.8), -h * (1 - i / 6)]);
  shape(c, [...left, ...[...right].reverse()], down(c, -h, 0, cold ? '#f1f1f0' : '#efe5cf', cold ? '#d9d8d6' : '#d6c8ab', cold ? '#d0d2d2' : '#c3b693'));
  shape(c, [...spine, ...right], down(c, -h, 0, cold ? '#77767c' : '#6d645d', cold ? '#8d8d92' : '#867a6c', cold ? '#b1b4b7' : '#a89a80'));
  for (let i = 1; i < 6; i++) { // spurs that run down from the crest and catch the light on one side
    const [a, b] = spine[i], l = 0.2 + r() * 0.3 * (0.5 + i / 5), g = 0.26 + r() * 0.22;
    shape(c, [[a, b], [a - l, Math.min(-0.02, b + g)], [a - l * 0.45, Math.min(0, b + g * 1.25)]], 'rgba(92,78,66,.42)');
    if (i > 1) shape(c, [[a + 0.03, b], [a + l * 0.7, Math.min(0, b + g * 1.15)], [a + l * 1.25, Math.min(-0.03, b + g * 0.8)]], 'rgba(226,212,184,.2)');
  }
  if (snow > 0.02) {
    const line = -h * (1 - snow), edge = [], a = left.findIndex(([, y]) => y < line), b = right.findIndex(([, y]) => y < line), p = left[Math.max(0, a)], q = right[Math.max(0, b)], n = 6;
    for (let i = 0; i <= n; i++) edge.push([lerp(p[0], q[0], i / n), lerp(p[1], q[1], i / n) + (i % 2 ? 0.2 + r() * 0.14 : -0.03) * h * 0.62 * Math.min(1, snow * 2.4)]);
    const cap = [...left.slice(Math.max(0, a)), ...right.slice(Math.max(0, b)).reverse(), ...edge.reverse()];
    shape(c, cap, '#fbfaf6'); c.save(); poly(c, [...spine, ...right]); c.clip(); shape(c, cap, '#b4bcc9'); c.restore();
  }
  c.strokeStyle = 'rgba(66,52,44,.3)'; c.lineWidth = Math.max(0.022, thin * 0.5); c.beginPath(); // engraved strokes
  for (let i = 0; i < 9; i++) { const t = 0.25 + r() * 0.6, u = r(), X = x + lerp(-wl * t * 0.72, -0.08, u), Y = -h * (1 - t) - 0.02; if (-Y > h * (1 - snow) - 0.05) continue; c.moveTo(X, Y); c.lineTo(X - 0.07, Math.min(0, Y + 0.2)); }
  for (let i = 0; i < 14; i++) { const t = 0.2 + r() * 0.72, X = x + lerp(0.1, wr * t * 0.72, r()), Y = -h * (1 - t); c.moveTo(X, Y); c.lineTo(X + 0.1, Math.min(0, Y + 0.24)); } c.stroke();
  c.strokeStyle = down(c, -h, 0, 'rgba(54,42,36,.92)', 'rgba(60,48,40,.62)', 'rgba(70,56,46,0)'); c.lineWidth = Math.max(0.045, thin); poly(c, left); c.stroke(); poly(c, right); c.stroke(); c.lineWidth = Math.max(0.025, thin * 0.6); poly(c, spine.slice(0, 5)); c.stroke();
}
function peak(c, r, i, season, thin) {
  const tall = i >= 14, snow = tall ? [0.42, 0.27, 0.36, 0.72][season] : [0.12, 0, 0.05, 0.5][season], h = (tall ? 1.42 : 1.12) + r() * 0.3;
  if (r() < 0.62) { const s = r() < 0.5 ? -1 : 1, k = 0.52 + r() * 0.2; c.save(); c.translate(s * (0.42 + r() * 0.2), -0.06); summit(c, r, 0, h * k, 0.7, 0.72, snow * 0.8, season, thin); c.restore(); }
  summit(c, r, (r() - 0.5) * 0.3, h, 0.98 + r() * 0.16, 1.02 + r() * 0.22, snow, season, thin);
  // The foot melts into the ground, so a range reads as one mass and not as a row of stickers.
  c.globalCompositeOperation = 'destination-out'; c.fillStyle = down(c, -0.34, 0.02, 'rgba(0,0,0,0)', 'rgba(0,0,0,.35)', 'rgba(0,0,0,1)'); c.fillRect(-2, -0.34, 4, 0.8); c.globalCompositeOperation = 'source-over';
}
function hill(c, r, i, season, thin) { // only light and shade, so it takes the colour of the ground
  const h = 0.42 + r() * 0.2, m = -0.12 + r() * 0.24, cold = season === 3, dome = () => { c.beginPath(); c.moveTo(-1, 0); c.bezierCurveTo(-0.62, -h * 0.9, m - 0.3, -h * 1.12, m, -h * 1.05); c.bezierCurveTo(m + 0.34, -h * 0.98, 0.7, -h * 0.5, 1, 0); };
  dome(); c.closePath(); const g = c.createLinearGradient(-0.8, -h, 0.9, 0); g.addColorStop(0, `rgba(255,250,226,${cold ? 0.75 : 0.5})`); g.addColorStop(0.42, 'rgba(255,248,220,.1)'); g.addColorStop(0.6, 'rgba(70,58,50,.2)'); g.addColorStop(1, 'rgba(66,54,46,.46)'); c.fillStyle = g; c.fill();
  c.strokeStyle = 'rgba(74,58,42,.42)'; c.lineWidth = Math.max(0.022, thin * 0.55); c.beginPath(); for (let q = 0; q < 6; q++) { const t = 0.2 + q * 0.12 + r() * 0.05, y = -h * (1.02 - t * t * 0.95); c.moveTo(t, y + 0.03); c.quadraticCurveTo(t + 0.03, y + 0.1, t + 0.01, Math.min(-0.02, y + 0.13 + r() * 0.12)); } c.stroke();
  c.strokeStyle = 'rgba(74,58,42,.6)'; c.lineWidth = Math.max(0.04, thin * 0.8); dome(); c.stroke();
  c.globalCompositeOperation = 'destination-out'; c.fillStyle = down(c, -0.24, 0.02, 'rgba(0,0,0,0)', 'rgba(0,0,0,1)'); c.fillRect(-1.2, -0.24, 2.4, 0.4); c.globalCompositeOperation = 'source-over';
}
function rock(c, r, i, season) {
  c.fillStyle = 'rgba(44,36,28,.25)'; disc(c, 0.25, 0.02, 1, 0.24); const h = 0.7 + r() * 0.5, m = (r() - 0.5) * 0.5;
  shape(c, [[-0.95, 0], [-0.7, -h * 0.6], [m - 0.2, -h], [m + 0.3, -h * 0.86], [0.8, -h * 0.4], [0.95, 0]], season === 3 ? '#e4e4e2' : '#bdb19c'); shape(c, [[m + 0.05, 0], [m, -h * 0.7], [m + 0.3, -h * 0.86], [0.8, -h * 0.4], [0.95, 0]], '#7f7467');
}

// ------------------------------------------------------------------ trees
// Three tones each: shade, body and light.
const LEAVES = [
  [['#4f6f3c', '#739452', '#a3bf74'], ['#5a7a3e', '#83a457', '#b4cb7c'], ['#466643', '#668a56', '#93b074'], ['#6b8546', '#97b060', '#c4d489'], ['#a77d7c', '#e3bfb9', '#fbeae2']],
  [['#445f38', '#66854a', '#93ac66'], ['#4f6a3a', '#758f4e', '#a4b56c'], ['#3d5a3c', '#5b7d50', '#86a26a'], ['#5d6f3c', '#86964f', '#b5b86d'], ['#4a653c', '#6c8a4d', '#9bb06a']],
  [['#8a5226', '#bf7c34', '#e3a94e'], ['#8f3f24', '#bd5e32', '#dd8a4c'], ['#8c6a28', '#c49a3c', '#e8c766'], ['#6a6a36', '#949049', '#bfb766'], ['#7c4a2a', '#a96f3c', '#cf9a58']],
];
function leaf(c, r, i, season, thin) {
  c.fillStyle = season === 3 ? 'rgba(70,82,98,.24)' : 'rgba(34,38,28,.3)'; disc(c, 0.42, 0.02, 0.95, 0.27);
  if (season === 3) { bare(c, r, thin); return; }
  const [dark, body, light] = LEAVES[season][!season && i % 10 === 9 ? 1 : i % 5], n = 6 + Math.floor(r() * 3), wide = 0.42 + r() * 0.16, tall = 0.36 + r() * 0.2, blobs = [[0, -1.08, 0.55]];
  for (let q = 0; q < n; q++) { const a = (q / n) * TAU + r() * 0.5; blobs.push([Math.cos(a) * wide, -1.08 + Math.sin(a) * tall, 0.3 + r() * 0.15]); }
  c.strokeStyle = '#4e3b2a'; c.lineWidth = 0.17; c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -0.75); c.stroke();
  c.fillStyle = 'rgba(40,36,24,.55)'; for (const [x, y, s] of blobs) disc(c, x, y, s + Math.max(0.045, thin * 0.7));
  c.fillStyle = dark; for (const [x, y, s] of blobs) disc(c, x, y, s);
  c.fillStyle = body; for (const [x, y, s] of blobs) disc(c, x - 0.1, y - 0.11, s * 0.8);
  c.fillStyle = light; for (const [x, y, s] of blobs) if (x < 0.22 && y < -0.86) disc(c, x - 0.17, y - 0.2, s * 0.46);
  for (let q = 0; q < 26; q++) { const a = r() * TAU, d = Math.sqrt(r()) * 0.72, x = Math.cos(a) * d, y = -1.08 + Math.sin(a) * d * 0.95; c.fillStyle = x + y < -1 ? light : r() < 0.5 ? dark : body; c.globalAlpha = 0.75; disc(c, x, y, 0.07 + r() * 0.045, 0.05); } c.globalAlpha = 1;
}
function bare(c, r, thin) { // a leafless crown: branches that fork again and again, inside a haze of twigs
  c.fillStyle = 'rgba(126,112,104,.3)'; disc(c, 0, -1.15, 0.72, 0.66); c.fillStyle = 'rgba(120,104,96,.28)'; disc(c, -0.1, -1.2, 0.46, 0.44); c.strokeStyle = '#5a4a42'; c.lineCap = 'round';
  const grow = (x, y, a, l, w, n) => { const X = x + Math.cos(a) * l, Y = y + Math.sin(a) * l; c.lineWidth = Math.max(w, thin * 0.5); c.beginPath(); c.moveTo(x, y); c.lineTo(X, Y); c.stroke(); if (n) for (const s of [-1, 1]) grow(X, Y, a + s * (0.3 + r() * 0.4), l * (0.66 + r() * 0.14), w * 0.6, n - 1); };
  grow(0, 0, -Math.PI / 2 + (r() - 0.5) * 0.14, 0.62, 0.16, 4); c.fillStyle = 'rgba(252,252,252,.85)'; for (let q = 0; q < 7; q++) disc(c, (r() - 0.6) * 0.9, -1 - r() * 0.6, 0.09, 0.05);
}
function fir(c, r, i, season, thin) {
  const cold = season === 3, h = 2.15 + r() * 0.5, tiers = 5, [dark, body, light] = [['#36543f', '#527556', '#7d9c6e'], ['#3d5a41', '#5c7d58', '#88a272'], ['#314c3f', '#4b6c55', '#73926d']][i % 3];
  c.fillStyle = cold ? 'rgba(70,82,98,.24)' : 'rgba(34,38,28,.3)'; disc(c, 0.4, 0.01, 0.85, 0.22); c.fillStyle = '#4a3727'; c.fillRect(-0.08, -0.3, 0.16, 0.3);
  for (let t = 0; t < tiers; t++) {
    const y1 = -0.14 - (t / tiers) * h * 0.86, y0 = Math.max(-h, y1 - h * 0.36), s = 0.7 * (1 - t / (tiers + 0.35)), n = 6, hem = Array.from({ length: n + 1 }, (_, q) => [lerp(-s, s, q / n) + (r() - 0.5) * 0.05, y1 + (q % 2 ? -0.1 : 0.03) - Math.abs(q / n - 0.5) * 0.14]), all = [[0, y0], ...hem.slice().reverse()];
    c.strokeStyle = 'rgba(30,34,26,.6)'; c.lineWidth = Math.max(0.05, thin * 0.8); poly(c, all); c.closePath(); c.stroke(); shape(c, all, dark); shape(c, [[0, y0], [0.05, y1 - 0.08], ...hem.slice(0, 4).reverse()], body); shape(c, [[-0.02, y0 + 0.06], [-s * 0.4, y1 - 0.12], [-s * 0.86, y1 - 0.07]], light);
    if (cold) { shape(c, [[0, y0], [s * 0.34, lerp(y0, y1, 0.66)], [0, lerp(y0, y1, 0.56)], [-s * 0.3, lerp(y0, y1, 0.82)], [-s * 0.78, y1 - 0.09]], '#f6f8fa'); }
  }
}
function bush(c, r, i, season) {
  const [dark, body, light] = season === 3 ? ['#8b8781', '#d5d8d9', '#f8f9fa'] : LEAVES[season][i % 4]; c.fillStyle = dark; for (const [x, s] of [[-0.45, 0.42], [0.1, 0.55], [0.55, 0.38]]) disc(c, x, -s * 0.7, s);
  c.fillStyle = body; for (const [x, s] of [[-0.5, 0.32], [0.02, 0.42], [0.48, 0.27]]) disc(c, x, -s * 1.05, s); c.fillStyle = light; disc(c, -0.12, -0.62, 0.2); disc(c, -0.56, -0.44, 0.14);
}

// ------------------------------------------------------------------ houses and small things on the ground
// A house, lit from the left. Whatever its shape, the chimney stands at (0.58, -2.2), where the smoke comes out.
function house(c, r, i, season, thin) {
  const roof = rgb(ALL[Math.floor(i / SHAPES)]), form = i % SHAPES, thatch = THATCH.includes(ALL[Math.floor(i / SHAPES)]), lit = '#efe3c9', dim = '#c2af8c', wood = '#5d4332', ink = 'rgba(46,32,24,.85)', w = Math.max(0.07, thin * 0.8);
  shape(c, [[0.1, 0.04], [1.9, 0.22], [2.05, -0.3], [1.2, -0.55]], 'rgba(40,34,30,.28)');
  shape(c, [[0.44, -1.4], [0.44, -2.12], [0.72, -2.12], [0.72, -1.4]], '#7d6757'); shape(c, [[0.6, -1.4], [0.6, -2.12], [0.72, -2.12], [0.72, -1.4]], '#594a40'); c.fillStyle = '#40352d'; c.fillRect(0.4, -2.18, 0.36, 0.09);
  const slab = (pts, rows, k = 1) => { // a side of the roof: [top left, top right, bottom right, bottom left]
    const g = c.createLinearGradient(pts[0][0], pts[0][1], pts[3][0], pts[3][1]); g.addColorStop(0, tone(roof, 1.16 * k)); g.addColorStop(1, tone(roof, 0.84 * k)); shape(c, pts, g); const at = (u, v) => [lerp(lerp(pts[0][0], pts[1][0], u), lerp(pts[3][0], pts[2][0], u), v), lerp(lerp(pts[0][1], pts[1][1], u), lerp(pts[3][1], pts[2][1], u), v)];
    c.strokeStyle = 'rgba(40,24,16,.3)'; c.lineWidth = 0.035; c.beginPath();
    if (thatch) for (let q = 0; q < 26; q++) { const u = r(), v = r() * 0.75; c.moveTo(...at(u, v)); c.lineTo(...at(u, v + 0.22)); }
    else for (let v = 1; v < rows; v++) { c.moveTo(...at(0, v / rows)); c.lineTo(...at(1, v / rows)); for (let u = (v % 2) * 0.06; u < 1; u += 0.12) { c.moveTo(...at(u, v / rows)); c.lineTo(...at(u, (v + 0.8) / rows)); } } c.stroke();
    if (season === 3) { const e = Array.from({ length: 7 }, (_, q) => at(1 - q / 6, 0.74 + (q % 2) * 0.1)); shape(c, [at(0, 0), at(1, 0), ...e], '#f8f9fa'); }
    c.strokeStyle = ink; c.lineWidth = w; poly(c, pts); c.closePath(); c.stroke();
  };
  const pane = (x, y, s = 0.2) => { c.fillStyle = '#43342a'; c.fillRect(x, y, s, s * 1.15); c.fillStyle = 'rgba(240,226,190,.5)'; c.fillRect(x + s * 0.42, y, s * 0.12, s * 1.15); }, door = (x) => { c.fillStyle = '#4a3324'; c.fillRect(x, -0.52, 0.27, 0.52); c.fillStyle = '#7a5a3e'; c.fillRect(x + 0.04, -0.48, 0.07, 0.48); };
  const gable = (x0, x1, top, eave) => { const m = (x0 + x1) / 2; shape(c, [[x0, 0], [x0, eave], [m, top], [x1, eave], [x1, 0]], lit); c.strokeStyle = wood; c.lineWidth = 0.06; c.beginPath(); c.moveTo(x0, eave + 0.06); c.lineTo(x1, eave + 0.06); if (form !== 0) { c.moveTo(m, eave); c.lineTo(m, top + 0.1); c.moveTo(x0 + 0.05, 0); c.lineTo(x0 + 0.05, eave); c.moveTo(x1 - 0.05, 0); c.lineTo(x1 - 0.05, eave); } c.stroke(); };
  if (form === 0 || form === 3) { // the narrow end to the front
    c.fillStyle = dim; c.fillRect(-0.12, -0.8, 1.32, 0.8); gable(-1, -0.1, -1.66, -0.76); slab([[-0.55, -1.76], [0.76, -1.76], [1.3, -0.7], [-0.06, -0.7]], 6); pane(0.2, -0.52); pane(0.74, -0.52); door(-0.69); pane(-0.63, -1.12, 0.15);
    c.strokeStyle = ink; c.lineWidth = w; c.beginPath(); c.moveTo(-1.08, -0.68); c.lineTo(-0.55, -1.78); c.moveTo(-1, 0); c.lineTo(-1, -0.72); c.moveTo(1.2, 0); c.lineTo(1.2, -0.7); c.stroke();
    if (form === 3) { c.fillStyle = '#8f7150'; c.fillRect(1.05, -0.45, 0.62, 0.45); slab([[1.1, -0.74], [1.36, -0.74], [1.8, -0.36], [1.12, -0.36]], 3, 0.86); }
  } else { // the long side to the front
    c.fillStyle = form === 1 ? lit : dim; c.fillRect(-0.98, -0.78, 2.16, 0.78); c.strokeStyle = wood; c.lineWidth = 0.055; c.beginPath(); for (const x of [-0.95, -0.32, 0.4, 1.14]) { c.moveTo(x, 0); c.lineTo(x, -0.75); } c.moveTo(-0.95, -0.36); c.lineTo(-0.32, -0.36); c.moveTo(0.4, -0.02); c.lineTo(1.14, -0.72); c.stroke(); door(-0.12); pane(-0.76, -0.66); pane(0.62, -0.6);
    slab([[-0.76, -1.72], [0.96, -1.72], [1.34, -0.7], [-1.14, -0.7]], 6);
    if (form === 2) { gable(-0.92, -0.14, -1.42, -0.66); c.strokeStyle = tone(roof, 0.8); c.lineWidth = 0.17; poly(c, [[-1.02, -0.6], [-0.53, -1.44], [-0.04, -0.6]]); c.stroke(); if (season === 3) { c.strokeStyle = '#f8f9fa'; c.lineWidth = 0.09; poly(c, [[-0.98, -0.72], [-0.53, -1.5], [-0.08, -0.72]]); c.stroke(); } pane(-0.63, -0.94, 0.17); door(-0.68); }
  }
}
function grass(c, r, i, season, thin) {
  const cols = [['#5c7d33', '#7d9c48'], ['#66763a', '#8d8a48'], ['#946c30', '#7c5d2e'], ['#8f8374', '#aca08f']][season]; c.lineCap = 'round'; c.lineWidth = Math.max(0.1, thin * 0.7);
  for (let q = 0; q < 6; q++) { const x = (r() - 0.5) * 1.5, l = 0.5 + r() * 0.65; c.strokeStyle = cols[q % 2]; c.beginPath(); c.moveTo(x, 0); c.quadraticCurveTo(x + x * 0.15, -l * 0.6, x + x * 0.55 + 0.1, -l); c.stroke(); }
}
function flower(c, r, i, season, thin) {
  if (season > 1) { grass(c, r, i, season, thin); return; }
  c.globalAlpha = 0.8; grass(c, r, i, season, thin); c.globalAlpha = 1; c.fillStyle = ['#c9574a', '#f0dd8a', '#8d74ac', '#f3ece0'][i % 4]; for (let q = 0; q < 5; q++) disc(c, (r() - 0.5) * 1.9, -0.25 - r() * 0.7, 0.13);
}
function stack(c, r, i, season) { // a haystack, or a stook of corn at harvest
  c.fillStyle = 'rgba(40,34,24,.28)'; disc(c, 0.3, 0.02, 0.95, 0.24); const g = c.createLinearGradient(-0.7, 0, 0.7, 0); g.addColorStop(0, '#ecd183'); g.addColorStop(1, '#a98540'); c.fillStyle = g; c.beginPath(); c.moveTo(-0.66, 0); c.quadraticCurveTo(-0.72, -0.9, 0, -1.24); c.quadraticCurveTo(0.72, -0.9, 0.66, 0); c.fill();
  c.strokeStyle = 'rgba(94,68,26,.45)'; c.lineWidth = 0.06; c.beginPath(); for (let q = 0; q < 9; q++) { const x = (q / 8 - 0.5) * 1.1; c.moveTo(x * 0.25, -1.1); c.quadraticCurveTo(x, -0.8, x, -0.05); } c.stroke(); if (season === 3) { c.fillStyle = '#f8f9fa'; c.beginPath(); c.moveTo(-0.6, -0.55); c.quadraticCurveTo(-0.5, -1, 0, -1.28); c.quadraticCurveTo(0.5, -1, 0.6, -0.55); c.quadraticCurveTo(0, -0.8, -0.6, -0.55); c.fill(); }
}

// n: how many versions. size: their usual size in map units. box: room to the left, above, to the right and below, in that size.
const KINDS = {
  peak: { n: 28, size: 4.4, box: [1.45, 1.9, 1.55, 0.1], draw: peak }, hill: { n: 9, size: 3.6, box: [1.1, 0.8, 1.1, 0.1], draw: hill }, rock: { n: 5, size: 0.9, box: [1.1, 1.4, 1.4, 0.35], draw: rock },
  leaf: { n: 25, size: 2, box: [1.15, 2.15, 1.45, 0.35], draw: leaf }, fir: { n: 15, size: 2, box: [0.9, 2.8, 1.35, 0.3], draw: fir }, bush: { n: 8, size: 0.8, box: [1, 1.2, 1, 0.1], draw: bush },
  house: { n: ALL.length * SHAPES, size: 1, box: [1.25, 2.35, 2.15, 0.35], draw: house }, grass: { n: 7, size: 1, box: [1.4, 1.4, 1.5, 0.2], draw: grass }, flower: { n: 8, size: 1, box: [1.4, 1.4, 1.5, 0.2], draw: flower }, stack: { n: 3, size: 0.8, box: [0.9, 1.4, 1.4, 0.35], draw: stack },
};
export const versions = (kind) => KINDS[kind].n;
// Which version of a house to use: one roof colour, four shapes.
export const houseOf = (roof, x, y) => Math.max(0, ALL.indexOf(roof)) * SHAPES + Math.floor(Math.abs(x * 7.3 + y * 3.1)) % SHAPES;

// The sheet for one season and one sharpness (dots to a map unit). A few are kept, since people zoom back and forth.
export function sheetOf(at, season, dots) {
  const step = clamp(2 ** (Math.ceil(Math.log2(dots * 1.1) * 2) / 2), 1.4, 23), key = season + ':' + step.toFixed(2); let s = at.sheets.get(key);
  if (s) { at.sheets.delete(key); at.sheets.set(key, s); return s; }
  const wide = 1024 * (step > 4 ? 2 : 1), at0 = {}; let x = 1, y = 1, tall = 0;
  for (const [kind, { n, size, box }] of Object.entries(KINDS)) { const k = size * step, w = Math.ceil((box[0] + box[2]) * k) + 2, h = Math.ceil((box[1] + box[3]) * k) + 2, spots = []; for (let i = 0; i < n; i++) { if (x + w > wide) { x = 1; y += tall + 1; tall = 0; } spots.push([x, y]); x += w + 1; tall = Math.max(tall, h); } at0[kind] = { spots, k, w: (box[0] + box[2]) * k, h: (box[1] + box[3]) * k, box }; }
  const c = document.createElement('canvas'); c.width = wide; c.height = y + tall + 1; const pen = c.getContext('2d'); pen.lineJoin = 'round';
  for (const [kind, { draw, box }] of Object.entries(KINDS)) at0[kind].spots.forEach(([X, Y], i) => { const { k } = at0[kind]; pen.save(); pen.setTransform(k, 0, 0, k, X + box[0] * k, Y + box[1] * k); draw(pen, mulberry(i * 911 + kind.length * 77 + 3), i, season, 0.55 / k); pen.restore(); });
  s = { c, at0, tints: new Map() }; at.sheets.set(key, s); if (at.sheets.size > 5) at.sheets.delete(at.sheets.keys().next().value); return s;
}
// The same sheet in a house's colours, for whatever grows on its land: tinted and hazed exactly like the ground there.
export function tinted(s, tint, haze, a, b) { // a and b: how strong the two are
  const key = tint + haze + a + '/' + b; let c = s.tints.get(key); if (c) return c; if (s.tints.size > 14) s.tints.clear();
  c = document.createElement('canvas'); c.width = s.c.width; c.height = s.c.height; const pen = c.getContext('2d'), lay = (mode, color) => { pen.globalCompositeOperation = mode; pen.fillStyle = color; pen.fillRect(0, 0, c.width, c.height); };
  pen.drawImage(s.c, 0, 0); pen.globalAlpha = a; lay('color', tint); pen.globalAlpha = b; lay('source-over', haze); pen.globalAlpha = 1; pen.globalCompositeOperation = 'destination-in'; pen.drawImage(s.c, 0, 0); s.tints.set(key, c); return c;
}
export function stamp(ctx, s, img, kind, i, x, y, size) { const a = s.at0[kind], [X, Y] = a.spots[i], b = a.box; ctx.drawImage(img, X, Y, a.w, a.h, x - b[0] * size, y - b[1] * size, (b[0] + b[2]) * size, (b[1] + b[3]) * size); }
