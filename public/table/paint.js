// The drawn map, part two: the still picture. Painted again only when the view or the realm changes.
// Castles are in towns.js, trees and houses in stamps.js, the ground and the sea in ground.js.
import { mulberry } from '/shared/world.js';
import { W, H, cellOf } from '/shared/land.js';
import { TAU, INK, DW, DH, DM, clamp, smoothstep, mix, rgb, css, deep, cropped, Quilt, joined, curveText, fit, gather } from './atlas.js';
import { DEEP, groundOf, paper } from './ground.js';
import { ROOFS, sheetOf, tinted, stamp, versions, houseOf } from './stamps.js';
import { homesOf, suburb, jettiesOf, townSize, flagTop, wallsOut, builtYards, siegeCamp, drawCastle, drawYard, campThings, drawCamp, drawCrown } from './towns.js';
export { homesOf, suburb, townSize, flagTop, vassalPole, siegeCamp } from './towns.js';

const CREAM = 'rgba(246,238,216,';
// What the seasons do to things drawn as lines and shapes, spring to winter. Crops are in the order farmland() deals them out.
const YEAR = [
  { river: '#8fb9c4', bank: '#4b6a72', road: '#e4d2a8', edge: 'rgba(92,62,40,.7)', furrow: 'rgba(84,72,40,.34)', hedge: 'rgba(78,104,52,.75)', crops: ['#a5bd62', '#8db257', '#a98a60', '#bccb7e', '#96b160', '#b39a6b'] },
  { river: '#86b0c0', bank: '#46656f', road: '#e8d5a8', edge: 'rgba(92,60,36,.7)', furrow: 'rgba(104,82,40,.34)', hedge: 'rgba(74,94,48,.75)', crops: ['#dcbd62', '#a9b468', '#c8ab62', '#e3ce88', '#94a65c', '#cfc07a'] },
  { river: '#86abb8', bank: '#4a636b', road: '#e2cca0', edge: 'rgba(88,56,34,.7)', furrow: 'rgba(92,62,36,.38)', hedge: 'rgba(122,88,44,.75)', crops: ['#d3b270', '#bf9f62', '#98774f', '#dcc58e', '#b0a064', '#a98a5c'] },
  { river: '#b9ccd5', bank: '#74868f', road: '#dcd3c4', edge: 'rgba(98,82,72,.62)', furrow: 'rgba(120,108,100,.38)', hedge: 'rgba(120,116,110,.5)', crops: ['#eceae5', '#e2e4e2', '#d5cfc6', '#f0eeea', '#e4e6e4', '#dad4ca'] },
];

// view: { x, y, z } puts map point (0, 0) at screen pixel (x, y), with z pixels to a map unit.
// Add `wide`, the width of the screen, when this is only a piece of the picture: it decides how large the names are.
export function paint(ctx, at, pub, view, dpr = 1) {
  const { w } = at, P = w.provinces, z = view.z, { owner, list } = gather(at, pub), season = pub.season ?? 1, dots = z * dpr, wide = ctx.canvas.width / dpr, tall = ctx.canvas.height / dpr;
  for (const p of P) p.big = clamp(1.72 / z, 1, 1.5);
  const map = () => ctx.setTransform(dots, 0, 0, dots, dpr * view.x, dpr * view.y), x0 = -view.x / z, y0 = -view.y / z, x1 = x0 + wide / z, y1 = y0 + tall / z, seen = (t, m = 40) => t.x > x0 - m && t.x < x1 + m && t.y > y0 - Math.max(12, m / 2) && t.y < y1 + m;
  map(); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.setLineDash([]); ctx.lineJoin = ctx.lineCap = 'round'; ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'low';

  // The sea, then the land. From afar the land comes from a finished picture; close up it is drawn line by line, to stay sharp.
  ctx.fillStyle = css(DEEP); ctx.fillRect(x0, y0, x1 - x0, y1 - y0); ctx.drawImage(at.sea, -DM, -DM, DW * 2, DH * 2);
  if (season === 3) { ctx.fillStyle = 'rgba(150,164,176,.22)'; ctx.fillRect(x0, y0, x1 - x0, y1 - y0); }
  const { rose, title } = at.notes; if (rose && seen(rose, 80)) compass(ctx, rose); if (title && seen(title, 180)) cartouche(ctx, title, w.title);
  const box = [x0, y0, x1, y1], far = dots <= 4, realm = realmOf(at, list, season), step = (v) => Math.round(v * 20) / 20, hue = step(1 - smoothstep(2, 4, z) * 0.9), haze = step(1 - smoothstep(2, 4, z) * 0.4), siege = P.filter((p) => pub.provinces[p.id].siege).map((p) => campThings(at, pub, p.id));
  const ruins = w.villages.filter((v) => v.fresh), clear = [...ruins.map((v) => [v.x, v.y, 14, 12]), ...siege.map(([c]) => [c.x, c.my, 17, 12])];
  // Close up the land keeps its own colours, and mostly the borders are painted.
  if (far) { if (dots <= 2) ctx.drawImage(distant(at, season), 0, 0, W, H); else tiles(ctx, at, season, box); veil(ctx, realm, hue, haze); } else flatLand(ctx, at, season, z, box, () => veil(ctx, realm, hue, haze));
  borders(ctx, at, owner, z, box);

  // Everything that stands up, from north to south.
  const sheet = sheetOf(at, season, dots), looks = far ? [] : list.map((h) => tinted(sheet, realm.tint(h.c), realm.haze(h.c), hue, haze)), green = (own) => looks[owner[own]] ?? sheet.c;
  const things = [...at.bridges.filter((b) => seen(b) && z > 1.2), ...w.villages.filter((v) => seen(v)).map((v) => ({ kind: 'village', x: v.x, y: v.y, v })), ...P.filter((p) => seen(p, 60)).map((p) => ({ kind: 'town', x: p.x, y: p.y, p, h: list[owner[p.id]] })), ...siege.flat()].sort((a, b) => a.y - b.y);
  const pen = { ctx, at, z, dots, season, sheet, plain: sheet.c, liege: pub.players.map((p) => p.liege != null) };
  if (z > 2.5) meadow(pen, x0, y0, x1, y1, green, clamp((z - 2.5) / 0.8, 0, 1));
  const names = 1 - smoothstep(1.3, 1.85, z); if (names > 0) houseNames(ctx, list, names); // over the woods, but under the castles
  const sheets = [...new Set([sheet.c, ...looks])]; let n = 0;
  const wild = (upTo) => { // one sheet after the other: changing sheets for every tree is what makes a wood slow to draw
    const some = []; for (; n < at.relief.length && at.relief[n].y <= upTo; n++) { const t = at.relief[n]; if (seen(t, 12) && !clear.some(([a, b, rx, ry]) => Math.hypot((t.x - a) / rx, (t.y - b) / ry) < 1)) some.push(t); }
    for (const c of sheets) for (const t of some) if (green(t.own) === c) stamp(ctx, sheet, c, t.kind, pickOf(t), t.x, t.y, t.s);
  };
  for (const t of things) { if (!far) wild(t.y); DRAW[t.kind](pen, t); }
  if (!far) wild(H);
  const king = pub.throne?.king; if (king != null && list[king]) { const p = P[0], s = townSize(p), r = Math.max(2.9 * s, 14 / z); drawCrown(ctx, p.x, p.y - (flagTop(p) + 7.8) * s, r, list[king].color); }

  // Paper grain over it all, then the names.
  ctx.setTransform(dpr, 0, 0, dpr, dpr * view.x, dpr * view.y); ctx.fillStyle = at.grain ??= ctx.createPattern(paper(), 'repeat'); ctx.fillRect(-view.x, -view.y, wide, tall); map();
  const letters = landNames(ctx, at, owner, list, z, box);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); tags(ctx, at, pub, view, wide, tall, owner, list, letters); ctx.globalAlpha = 1;
}
// Is any water of the sea or a lake in sight?
const nearSea = (at, [x0, y0, x1, y1]) => { for (let y = y0; y < y1 + 6; y += 6) for (let x = x0; x < x1 + 6; x += 6) if (deep(at.D, x, y) > -9) return true; return false; };
// The land lying flat, without anybody's colours: ground, water, fields, roads and coast. `box` is the part in sight.
function flatLand(ctx, at, season, z, box, colours) {
  const Y = YEAR[season], fine = 1 / Math.sqrt(Math.max(1, z)), stroke = (path, width, color) => { ctx.lineWidth = width; ctx.strokeStyle = color; ctx.stroke(path); }, { cliff } = at, sea = nearSea(at, box), land = sea && cropped(at.ground, box);
  if (sea) for (const { path, a } of at.rings) stroke(path.seen(box), 0.95 * fine, `rgba(30,62,78,${a})`);
  if (sea) { ctx.save(); ctx.translate(1.6 * fine, 2.6 * fine); ctx.fillStyle = 'rgba(18,40,54,.34)'; ctx.fill(land, 'evenodd'); ctx.restore(); }
  const water = joined(at.water, box);
  ctx.save(); if (sea) ctx.clip(land, 'evenodd'); ctx.drawImage(groundOf(at, season), 0, 0, W, H); colours?.(); stroke(water, 0.9 * fine + 0.2, Y.bank);
  const inside = (v) => v.x > box[0] - 30 && v.x < box[2] + 30 && v.y > box[1] - 30 && v.y < box[3] + 30; trodden(ctx, at.w.villages.filter((v) => inside(v) && !v.ruin), at.w.provinces.filter(inside), season);
  ctx.fillStyle = Y.river; ctx.fill(water); if (z > 3) { ctx.save(); ctx.clip(water); ctx.translate(0.1, 0.5); stroke(water, 1, 'rgba(44,84,104,.26)'); ctx.restore(); } if (z > 2) stroke(water, 0.16, 'rgba(240,250,250,.4)'); ctx.restore(); // the near bank throws its shade on the water
  farmland(ctx, at, z, Y, box);
  const track = clamp(1.3 / z + 0.3, 0.45, 1.2), roads = joined(at.roads, box);
  ctx.lineCap = 'butt'; ctx.setLineDash([track * 1.8, track * 1.5]); stroke(joined(at.tracks, box), track * 0.72, Y.edge); ctx.setLineDash([]); ctx.lineCap = 'round';
  stroke(roads, track * 1.9, Y.edge); stroke(roads, track * 1.12, Y.road);
  if (!sea) return;
  ctx.fillStyle = season === 3 ? '#aba7a2' : '#a89880'; ctx.fill(cliff.face.seen(box)); if (z > 1.2) stroke(cliff.hatch.seen(box), 0.32, 'rgba(58,46,40,.5)'); stroke(cliff.foot.seen(box), 0.7 * fine, 'rgba(48,52,56,.75)');
  stroke(at.edge.seen(box), 1.05 * fine, 'rgba(44,48,52,.88)'); stroke(cliff.high.seen(box), 0.55 * fine, season === 3 ? 'rgba(255,255,255,.85)' : 'rgba(255,246,218,.5)');
  const mouths = at.mouths.filter(([x, y]) => x > box[0] - 9 && x < box[2] + 9 && y > box[1] - 9 && y < box[3] + 9); if (!mouths.length) return;
  ctx.save(); ctx.clip(water); for (const [x, y, a] of mouths) { const r = a * 1.6 + 2.6, g = ctx.createRadialGradient(x, y, 0, x, y, r), c = rgb(Y.river); g.addColorStop(0, css(c)); g.addColorStop(0.35, css(c, 0.9)); g.addColorStop(1, css(c, 0)); ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2); } ctx.restore(); // rivers open into the sea
}
// The land with its woods and mountains as finished pictures: the whole board at two dots to a map unit, and for the middle
// distance fifteen tiles at four dots. Each is made when it first comes into sight, or earlier by prepare().
function bake(at, season, dots, z, [x0, y0, x1, y1]) {
  const c = document.createElement('canvas'); c.width = (x1 - x0) * dots; c.height = (y1 - y0) * dots; const pen = c.getContext('2d'); pen.setTransform(dots, 0, 0, dots, -x0 * dots, -y0 * dots); pen.lineJoin = pen.lineCap = 'round';
  flatLand(pen, at, season, z, [x0, y0, x1, y1]); const sheet = sheetOf(at, season, dots); for (const t of at.relief) if (t.x > x0 - 12 && t.x < x1 + 12 && t.y > y0 - 12 && t.y < y1 + 12) stamp(pen, sheet, sheet.c, t.kind, pickOf(t), t.x, t.y, t.s);
  return c;
}
function distant(at, season) { mend(at); return finish(at, (at.distant[season] ??= bake(at, season, 2, 1.3, [0, 0, W, H]))); }
const TW = W / 5, TH = H / 3, LAP = 1; // tiles overlap a little, so that no seam shows
const corner = (i) => [(i % 5) * TW - LAP, ((i / 5) | 0) * TH - LAP];
function tile(at, season, i) {
  mend(at); const [x, y] = corner(i); if (at.tiles.season !== season) at.tiles = { season, list: [] };
  return finish(at, (at.tiles.list[i] ??= bake(at, season, 4, 2.8, [x, y, x + TW + 2 * LAP, y + TH + 2 * LAP])));
}
// When a village burns or a lord builds farms or great walls, only the ground around it is drawn anew.
// Each picture that shows it is mended when it is needed, or by prepare().
function mend(at) {
  const places = [...at.w.villages, ...at.w.provinces], now = places.map((v) => (v.ruin ? 'r' : v.now ? (v.now.farms ?? 0) + (v.now.walls > 2 ? 'w' : '') : '')), old = at.shown; at.shown = now; at.distant ??= []; at.tiles ??= { list: [] }; at.due ??= [];
  const changed = old ? places.filter((_, i) => now[i] !== old[i]) : []; if (changed.length > 8) { at.distant = []; at.tiles = { list: [] }; at.due = []; }
  for (const v of changed.length > 8 ? [] : changed) {
    const box = [v.x - 62, v.y - 52, v.x + 62, v.y + 52].map(Math.round), patch = (c, season, dots, z, x, y) => at.due.push({ c, work() { const pen = c.getContext('2d'), p = bake(at, season, dots, z, box); pen.setTransform(1, 0, 0, 1, 0, 0); pen.clearRect((box[0] - x) * dots, (box[1] - y) * dots, p.width, p.height); pen.drawImage(p, (box[0] - x) * dots, (box[1] - y) * dots); } });
    at.distant.forEach((c, season) => c && patch(c, season, 2, 1.3, 0, 0));
    at.tiles.list.forEach((c, i) => { const [x, y] = corner(i); if (c && box[0] < x + TW + 2 && box[2] > x && box[1] < y + TH + 2 && box[3] > y) patch(c, at.tiles.season, 4, 2.8, x, y); });
  }
}
function tiles(ctx, at, season, [x0, y0, x1, y1]) {
  for (let i = 0; i < 15; i++) { const x = (i % 5) * TW, y = ((i / 5) | 0) * TH; if (x > x1 || x + TW < x0 || y > y1 || y + TH < y0) continue; const c = tile(at, season, i); ctx.drawImage(c, 3, 3, c.width - 6, c.height - 6, x - LAP / 4, y - LAP / 4, TW + LAP / 2, TH + LAP / 2); }
}
function finish(at, c) { if (at.due.length) { for (const d of at.due) if (d.c === c) d.work(); at.due = at.due.filter((d) => d.c !== c); } return c; }
// Makes one of these pictures ahead of time, so that zooming in does not stutter. Call it in quiet moments until it says false.
export function prepare(at, season) {
  mend(at); if (at.due.length) { at.due.shift().work(); return true; }
  for (const s of [season, (season + 1) % 4]) if (!at.distant?.[s]) { distant(at, s); return true; }
  const list = at.tiles.season === season ? at.tiles.list : []; for (let i = 0; i < 15; i++) if (!list[i]) { tile(at, season, i); return true; } return false;
}
// Changes when a village burns or a lord builds farms or great walls: then the fields are laid out anew.
const farmKey = (at) => at.w.villages.map((v) => (v.ruin ? 1 : 0)).join('') + at.w.provinces.map((p) => (p.now?.farms ?? 0) + (p.now?.walls > 2 ? 'w' : '')).join();

// Who holds what, like a map coloured by hand: one picture that turns its colours and one with a haze, stronger along the edges.
function realmOf(at, list, season) {
  const r = at.realms, cold = season === 3; if (r.wash?.cold === cold) return r.wash;
  const Q = 1.5, make = () => { const c = document.createElement('canvas'); c.width = W * Q; c.height = H * Q; const pen = c.getContext('2d'); pen.setTransform(Q, 0, 0, Q, 0, 0); pen.lineJoin = 'round'; return [c, pen]; }, [under, a] = make(), [over, b] = make();
  const tint = (c) => css(c, cold ? 0.55 : 0.42), haze = (c) => css(mix(c, [255, 255, 255], 0.3), cold ? 0.24 : 0.22);
  for (const h of list) { if (!h.lands.length) continue; a.fillStyle = tint(h.c); a.fill(h.path, 'evenodd'); b.save(); b.clip(h.path, 'evenodd'); b.fillStyle = haze(h.c); b.fillRect(0, 0, W, H); for (const [lw, k] of [[24, 0.13], [13, 0.2], [5, 0.36]]) { b.strokeStyle = css(h.c, k); b.lineWidth = lw; b.stroke(h.path); } b.restore(); }
  return (r.wash = { cold, under, over, tint, haze });
}
function veil(ctx, { under, over }, hue, haze) {
  ctx.globalAlpha = hue; ctx.globalCompositeOperation = 'color'; ctx.drawImage(under, 0, 0, W, H); ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = haze; ctx.drawImage(over, 0, 0, W, H); ctx.globalAlpha = 1;
}
// Which version of a stamp a thing uses. The snowy half of the peaks is kept for the highest ground.
const pickOf = (t) => (t.kind === 'peak' ? Math.floor(t.v * 14) + (t.e > 0.7 ? 14 : 0) : Math.floor(t.v * versions(t.kind)));

// ------------------------------------------------------------------ land and water
function borders(ctx, at, owner, z, box) {
  const fine = 1 / Math.sqrt(Math.max(1, z)); ctx.lineCap = 'butt';
  for (const front of [false, true]) { ctx.setLineDash((front ? [6, 2.2, 1.2, 2.2] : [2.2, 2.8]).map((v) => v * fine)); ctx.strokeStyle = front ? 'rgba(46,28,24,.88)' : 'rgba(70,52,40,.5)'; ctx.lineWidth = (front ? 1.45 : 0.8) * fine; ctx.stroke(joined(at.inland.filter(({ pair: [a, b] }) => (owner[a] !== owner[b]) === front), box)); }
  ctx.setLineDash([]); ctx.lineCap = 'round';
}
// Fields are gathered into one shape for each crop, and only gathered again when a village burns or a lord builds farms.
function farmland(ctx, at, z, Y, box) {
  const { farms } = at, key = farmKey(at);
  if (at.fields?.key !== key) {
    const crops = Array.from({ length: 6 }, () => new Quilt()), furrows = new Quilt(), hedges = new Quilt(), mid = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    for (const [v, blocks] of farms.of) for (const b of v.ruin ? [] : v.kind in FARMS ? blocks.slice(0, FARMS[v.kind] + (v.now?.farms ?? 0) * 6) : blocks) {
      const [A, B, C, D] = b.q.map(([x, y]) => [x + (b.x - x) * 0.07, y + (b.y - y) * 0.07]), n = b.crops.length, furrow = furrows.at(b.x, b.y), hedge = hedges.at(b.x, b.y); // strips run from side AD to side BC
      for (let i = 0; i < n; i++) { const p = mid(A, D, i / n), q = mid(B, C, i / n), r = mid(B, C, (i + 1) / n), s = mid(A, D, (i + 1) / n), k = crops[b.crops[i]].at(b.x, b.y); k.moveTo(...p); k.lineTo(...q); k.lineTo(...r); k.lineTo(...s); k.closePath(); for (const t of [0.33, 0.67, 1]) { furrow.moveTo(...mid(p, s, t)); furrow.lineTo(...mid(q, r, t)); } }
      hedge.moveTo(...A); for (const p of [B, C, D]) hedge.lineTo(...p); hedge.closePath();
    }
    at.fields = { key, crops, furrows, hedges };
  }
  ctx.globalAlpha = 0.86; at.fields.crops.forEach((p, i) => { ctx.fillStyle = Y.crops[i]; ctx.fill(p.seen(box)); }); ctx.globalAlpha = 1;
  if (z > 1.9) { ctx.globalAlpha = clamp((z - 1.9) / 0.8, 0, 1); ctx.strokeStyle = Y.furrow; ctx.lineWidth = 0.13; ctx.stroke(at.fields.furrows.seen(box)); ctx.globalAlpha = 1; }
  ctx.strokeStyle = Y.hedge; ctx.lineWidth = z > 1.9 ? 0.5 : 0.36; ctx.setLineDash(z > 1.9 ? [0.62, 0.5] : []); ctx.stroke(at.fields.hedges.seen(box)); ctx.setLineDash([]);
}
const FARMS = { capital: 9, home: 7, wild: 4 };
const chance = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5; return v - Math.floor(v); };
function meadow({ ctx, at, sheet }, x0, y0, x1, y1, green, alpha) { // grass, flowers and stones between the villages
  const { w } = at, g = 6.5; ctx.globalAlpha = alpha;
  for (let j = Math.floor(Math.max(0, y0) / g); j < Math.min(H, y1) / g; j++) for (let i = Math.floor(Math.max(0, x0) / g); i < Math.min(W, x1) / g; i++) {
    const h = chance(i, j); if (h > 0.6) continue; const x = (i + chance(j, i + 7)) * g, y = (j + chance(i + 3, j)) * g, k = cellOf(x, y);
    if (!(w.L[k] > 4) || at.wet[k] || at.farms.taken[k] || at.woods[k] > 0.4 || w.E[k] > 0.5) continue;
    const kind = h < 0.05 ? 'flower' : h < 0.075 ? 'bush' : h < 0.09 ? 'rock' : 'grass'; stamp(ctx, sheet, green(w.main[k] ? w.own[k] : -1), kind, Math.floor(chance(i + 9, j) * versions(kind)), x, y, kind === 'rock' ? 0.45 : 0.72 + h * 0.5);
  }
  ctx.globalAlpha = 1;
}

// ------------------------------------------------------------------ villages, towns and what is near them
const cottage = (p, x, y, roof, s) => stamp(p.ctx, p.sheet, p.plain, 'house', houseOf(roof, x, y), x, y, s);
const DRAW = {
  bridge({ ctx }, { x, y, a, w: wide }) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(a); const l = wide * 0.72 + 1.5; ctx.fillStyle = 'rgba(30,44,52,.35)'; ctx.fillRect(-l, 0.6, l * 2, 1.2); ctx.fillStyle = '#8e8374'; ctx.fillRect(-l, -1.05, l * 2, 2.1); ctx.fillStyle = '#d9cbaa'; ctx.fillRect(-l, -0.62, l * 2, 1.24);
    ctx.strokeStyle = 'rgba(50,38,28,.8)'; ctx.lineWidth = 0.18; ctx.beginPath(); for (const q of [-1.05, 1.05]) { ctx.moveTo(-l, q); ctx.lineTo(l, q); } for (let q = -l + 0.8; q < l; q += 0.8) { ctx.moveTo(q, -0.62); ctx.lineTo(q, 0.62); } ctx.stroke(); ctx.restore();
  },
  camp({ ctx, season, dots }, t) { drawCamp(ctx, t, season, dots); },
  village(p, { v }) {
    const { ctx, z, season, at } = p; if (v.ruin) { ruin(p, v); return; }
    if (z < 1.25) { const s = 1.75 + v.size * 0.16, roofs = ROOFS[v.kind] ?? ROOFS.other; for (const [dx, dy, i] of [[-3.1, -1.7, 0], [2.9, -1.2, 1], [0, 1.3, 2]].slice(v.size === 1 ? 1 : 0)) cottage(p, v.x + dx, v.y + dy, roofs[i % roofs.length], s); return; }
    const homes = homesOf(v);
    for (const [a, from, to] of jettiesOf(v)) jetty(ctx, v.x, v.y, a, from, to);
    for (const [x, y, roof, s] of homes) if (roof === 'church') drawYard(ctx, 'church', x, y, season, p.dots, null, x); else cottage(p, x, y, roof, s);
    trade(p, v, 4.6 + v.size * 1.9);
    if (v.fresh) { ctx.strokeStyle = 'rgba(158,60,32,.8)'; ctx.lineWidth = 0.4; ctx.setLineDash([1.4, 1.2]); ctx.beginPath(); ctx.ellipse(v.x, v.y, 7.5, 5, 0, 0, TAU); ctx.stroke(); ctx.setLineDash([]); }
  },
  town(p, { x, y, p: v, h }) {
    const { ctx, at, z, season, dots, liege } = p, now = v.now ?? {}, s = townSize(v), look = { walls: now.walls ?? 0, color: h?.color ?? null, liege: h && h.seat === v.id && liege[now.owner] };
    if (z < 1.25) { // from afar: the castle, and a few large roofs that show how big the place is
      const n = [1, 2, 4, 6][(now.size ?? 2) - 1], e = wallsOut(v) * s, spots = [[-1, 1, -0.5], [1, 1, -0.2], [-1, 1.35, 1.6], [1, 1.35, 1.9], [-1, 1.62, -0.6], [1, 1.62, 0.1]].slice(0, n).map(([d, k, dy]) => [x + d * (e * k + 1.4), y + dy * 1.7]).sort((a, b) => a[1] - b[1]);
      for (const [a, b] of spots) if (b < y) cottage(p, a, b, ROOFS.other[Math.floor(Math.abs(a)) % 5], 1.75); drawCastle(ctx, at, v, look, season, dots); for (const [a, b] of spots) if (b >= y) cottage(p, a, b, ROOFS.other[Math.floor(Math.abs(a)) % 5], 1.75); return;
    }
    const around = [...suburb(v).map((q) => ({ y: q[1], q })), ...builtYards(v).map((b) => ({ y: b[2], b }))].sort((a, b) => a.y - b.y), one = ({ q, b }) => (q ? cottage(p, q[0], q[1], q[2], q[3]) : drawYard(ctx, b[0], b[1], b[2], season, dots, h?.color, b[1]));
    for (const t of around) if (t.y < y) one(t); drawCastle(ctx, at, v, look, season, dots); for (const t of around) if (t.y >= y) one(t);
  },
};
function trodden(ctx, villages, towns, season) { // bare earth and lanes, all in one go
  const outer = new Path2D(), inner = new Path2D(), lanes = new Path2D(), patch = (p, x, y, a) => { p.moveTo(x + a, y); p.ellipse(x, y, a, a * 0.62, 0, 0, TAU); };
  for (const v of villages) { const a = 4.4 + v.size * 2.4; patch(outer, v.x, v.y, a); patch(inner, v.x, v.y, a * 0.68); for (let i = 0; i < 2 + v.size; i++) { const t = (cellOf(v.x, v.y) % 7) + i * 2.1; lanes.moveTo(v.x, v.y); lanes.quadraticCurveTo(v.x + Math.cos(t + 0.4) * 3, v.y + Math.sin(t + 0.4) * 2, v.x + Math.cos(t) * a, v.y + Math.sin(t) * a * 0.62); } }
  for (const p of towns) { const a = (wallsOut(p) + 5) * townSize(p); patch(outer, p.x, p.y + 2, a); patch(inner, p.x, p.y + 2, a * 0.84); }
  ctx.fillStyle = season === 3 ? 'rgba(204,200,194,.45)' : 'rgba(200,178,132,.38)'; ctx.fill(outer); ctx.fill(inner); ctx.strokeStyle = season === 3 ? 'rgba(168,156,146,.6)' : 'rgba(172,142,98,.7)'; ctx.lineWidth = 0.75; ctx.stroke(lanes);
}
function jetty(ctx, x, y, a, from, to) {
  const c = Math.cos(a), s = Math.sin(a); ctx.beginPath(); ctx.moveTo(x + c * from, y + s * from); ctx.lineTo(x + c * to, y + s * to); ctx.strokeStyle = '#5f4934'; ctx.lineWidth = 1; ctx.stroke(); ctx.strokeStyle = '#ab8f69'; ctx.lineWidth = 0.66; ctx.stroke();
  ctx.strokeStyle = 'rgba(70,48,32,.7)'; ctx.lineWidth = 0.1; ctx.beginPath(); for (let d = from; d < to; d += 0.42) { ctx.moveTo(x + c * d - s * 0.33, y + s * d + c * 0.33); ctx.lineTo(x + c * d + s * 0.33, y + s * d - c * 0.33); } ctx.stroke();
}
function trade(p, v, e) { // what the village lives from
  const { ctx } = p;
  if (v.kind === 'logging') for (const [i, q] of [[0, 0], [0.9, 0], [0.45, -0.7]]) { ctx.fillStyle = '#7a5737'; ctx.fillRect(v.x - e + i - 1.6, v.y + 2.2 + q, 3.2, 0.62); ctx.fillStyle = '#5a3e27'; ctx.fillRect(v.x - e + i - 1.6, v.y + 2.6 + q, 3.2, 0.22); ctx.fillStyle = '#d8b987'; ctx.beginPath(); ctx.arc(v.x - e + i + 1.6, v.y + 2.5 + q, 0.32, 0, TAU); ctx.fill(); }
  if (v.kind === 'mining') { // a timbered hole in the hillside and a heap of spoil
    const x = v.x + e, y = v.y - 1, g = ctx.createLinearGradient(x - 3, 0, x + 3, 0); g.addColorStop(0, '#b5a98f'); g.addColorStop(1, '#766b5c'); ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(x - 3.2, y); ctx.quadraticCurveTo(x - 2, y - 2.3, x - 0.2, y - 2.5); ctx.quadraticCurveTo(x + 2, y - 2.1, x + 3, y); ctx.fill();
    ctx.fillStyle = '#241a15'; ctx.fillRect(x - 0.8, y - 1.35, 1.6, 1.35); ctx.strokeStyle = '#7d5b3c'; ctx.lineWidth = 0.32; ctx.strokeRect(x - 0.8, y - 1.35, 1.6, 1.35); ctx.fillStyle = '#5c544c'; ctx.beginPath(); ctx.moveTo(x - 4.4, y + 1.5); ctx.lineTo(x - 2.9, y + 0.1); ctx.lineTo(x - 1.4, y + 1.5); ctx.fill(); ctx.fillStyle = '#8a7f72'; ctx.beginPath(); ctx.moveTo(x - 4.4, y + 1.5); ctx.lineTo(x - 2.9, y + 0.1); ctx.lineTo(x - 2.8, y + 1.5); ctx.fill();
  }
  if (v.kind === 'farming' || v.kind === 'mill') for (let i = 0; i < v.size + 1; i++) stamp(ctx, p.sheet, p.plain, 'stack', i % versions('stack'), v.x - e * 0.7 + i * 1.7, v.y + 3.1 + v.size * 0.8 + (i % 2) * 0.5, 0.72);
}
function ruin({ ctx, z }, v) {
  const g = ctx.createRadialGradient(0, 0, 2, 0, 0, 14); for (const [at, a] of [[0, 0.62], [0.45, 0.5], [0.75, 0.2], [1, 0]]) g.addColorStop(at, `rgba(38,26,20,${a})`); ctx.save(); ctx.translate(v.x, v.y); ctx.scale(1, 0.62); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, 14, 0, TAU); ctx.fill(); ctx.restore();
  const far = z < 1.25, k = far ? 1.5 : 1, r = mulberry(cellOf(v.x, v.y) + 3);
  for (const [hx, hy] of homesOf(v)) { const x = v.x + (hx - v.x) * (far ? 0.7 : 1), y = v.y + (hy - v.y) * (far ? 0.7 : 1); ctx.fillStyle = 'rgba(30,20,16,.6)'; ctx.fillRect(x - 0.95 * k, y - 0.4 * k, 2 * k, 0.45 * k); ctx.strokeStyle = '#1d1411'; ctx.lineWidth = 0.32 * k; ctx.beginPath(); for (const q of [-0.9, -0.2, 0.8]) { ctx.moveTo(x + q * k, y); ctx.lineTo(x + (q + (r() - 0.5) * 0.3) * k, y - (0.5 + r() * 1.3) * k); } ctx.stroke(); }
}

// ------------------------------------------------------------------ names
const inkOf = (h) => (h ? css(mix(h.c, [30, 18, 14], 0.6)) : INK);
function houseNames(ctx, list, alpha) {
  for (const h of list) { if (!h.bend) continue; const s = fit(ctx, h.name, h.bend, 0.16, 48, 1.6); if (s < 12) continue; ctx.globalAlpha = alpha * 0.86; curveText(ctx, h.name, h.bend, s, { gap: 0.16, ink: css(mix(h.c, [24, 12, 12], h.c[0] + h.c[1] > 300 ? 0.56 : 0.36)), halo: CREAM + '.5)' }); } ctx.globalAlpha = 1;
}
function landNames(ctx, at, owner, list, z, box) { // the great curved names, once the overview is left behind
  const alpha = smoothstep(1.75, 2.25, z) * (1 - smoothstep(2.8, 3.5, z)) * 0.8, letters = []; if (alpha <= 0) return letters;
  for (const p of at.w.provinces) { const b = at.names[p.id]; if (!b || p.kind === 'capital' || !b.pts.some(([x, y]) => x > box[0] - 60 && x < box[2] + 60 && y > box[1] - 40 && y < box[3] + 40)) continue; const s = fit(ctx, p.name, b, 0.12, 21); if (s < 6) continue; ctx.globalAlpha = alpha; for (const [, x, y] of curveText(ctx, p.name, b, s, { gap: 0.12, ink: inkOf(list[owner[p.id]]), halo: CREAM + '.42)' })) letters.push([x - s * 0.36, y - s * 0.36, x + s * 0.36, y + s * 0.36]); }
  ctx.globalAlpha = 1; return letters;
}
// Straight names, always the same size on the screen. Each one takes the first place around its castle where it touches nothing.
function tags(ctx, at, pub, view, wide, tall, owner, list, letters) {
  const { w } = at, z = view.z, scale = clamp((view.wide ?? wide) / 1600, 1, 2.4), far = Math.max(1 - smoothstep(1.75, 2.15, z), smoothstep(2.9, 3.4, z)), taken = [], put = [], sx = (x) => view.x + x * z, sy = (y) => view.y + y * z;
  const hits = (a, b) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  const write = (text, x, y, s, color, alpha, halo = 3) => { ctx.globalAlpha = alpha; ctx.font = `${s}px Fell`; ctx.lineJoin = 'round'; for (const [k, a] of [[0.46, '.28)'], [0.3, '.5)'], [0.16, '.9)']].slice(3 - halo)) { ctx.lineWidth = s * k; ctx.strokeStyle = CREAM + a; ctx.strokeText(text, x, y); } ctx.fillStyle = color; ctx.fillText(text, x, y); };
  const close = z > 3.3, icons = w.provinces.map((p) => { const s = townSize(p) * z, e = (wallsOut(p) + 1) * s; return [sx(p.x) - e, sy(p.y) - flagTop(p) * s, sx(p.x) + e, close ? sy(p.y + (wallsOut(p) * 0.66 + 5.2) * townSize(p)) : sy(p.y) + 3 * s]; });
  for (const p of w.provinces) if (pub.provinces[p.id].siege) { const c = siegeCamp(at, pub, p.id), k = p.big * z; taken.push([sx(c.x) - 12 * k, sy(c.y) - 9 * k, sx(c.x) + 12 * k, sy(c.y) + 7 * k]); }
  const seat = new Map(list.map((h) => [h.seat, h.shield])), arms = [], shields = 26 * scale;
  if (!close) for (const [id, img] of seat) if (id != null) { const b = icons[id], x = b[0] - shields - 3, y = b[3] - shields * 1.18 - 2 * scale; taken.push([x - 2, y - 2, x + shields + 2, y + shields * 1.18 + 2]); arms.push([img, x, y]); } // each house shows its arms beside its seat
  for (const p of [...w.provinces].sort((a, b) => KIND[a.kind] - KIND[b.kind])) {
    if (p.kind !== 'capital' && far <= 0) continue; const b = icons[p.id]; if (b[2] < -90 || b[0] > wide + 90 || b[3] < -60 || b[1] > tall + 30) continue;
    const cx = sx(p.x), s = [21, 17.5, 15.5][KIND[p.kind]] * scale; ctx.font = `${s}px Fell`; const half = ctx.measureText(p.name).width / 2 + 3, camp = pub.provinces[p.id].siege; let best = null;
    const spots = [[0, b[3] + s * 0.86], [0, b[3] + s * 1.3], [half * 0.5, b[3] + s * 0.95], [-half * 0.5, b[3] + s * 0.95], [0, b[1] - s * 0.5 - 7 * townSize(p) * z], [b[2] - cx + half + 3, b[3] - s * 0.4], [b[0] - cx - half - 3, b[3] - s * 0.4], [half * 0.9, b[3] + s * 1.7], [-half * 0.9, b[3] + s * 1.7], [0, b[3] + s * 2.3], [half, b[1] - s], [-half, b[1] - s]];
    spots.forEach(([dx, y], i) => { const x = cx + dx, box = [x - half, y - s * 0.8, x + half, y + s * 0.28], bad = i * 9 + (camp && !close && i < 4 ? 60 : 0) + taken.reduce((q, t) => q + hits(box, t) * 40, 0) + icons.reduce((q, t, j) => q + (j === p.id ? 0 : hits(box, t) * 3), 0); if (!best || bad < best.bad) best = { x, y, box, bad }; });
    if (z < 1.3) (at.nameBoxes ??= [])[p.id] = [(best.box[0] - view.x) / z, (best.box[1] - view.y) / z, (best.box[2] - view.x) / z, (best.box[3] - view.y) / z];
    taken.push(best.box); put.push([p, best.x, best.y, s]); if (close && seat.has(p.id)) arms.push([seat.get(p.id), best.x - half - shields - 3, best.y - shields * 0.86]);
  }
  for (const [a, b, c, d] of letters) taken.push([sx(a), sy(b), sx(c), sy(d)]);
  const small = smoothstep(1.6, 2.2, z); // villages
  if (small > 0) for (const m of at.stir?.mills ?? []) taken.push([sx(m.x - 4.5), sy(m.y - 9), sx(m.x + 4.5), sy(m.y + 1)]); // windmills are drawn later, by life.js, over the names
  if (small > 0) for (const v of w.villages) {
    const x = sx(v.x), low = sy(v.y + 6.4 + v.size * 1.3) + 9; if (x < -80 || x > wide + 80 || low < -20 || low > tall + 140) continue; const s = (v.size === 3 ? 15 : 13.5) * scale * clamp(z / 3, 0.94, 1.25); ctx.font = `${s}px Fell`; const half = ctx.measureText(v.name).width / 2, box = (y) => [x - half, y - s * 0.8, x + half, y + s * 0.25];
    const y = [low, low + s, sy(v.y - 7 - v.size * 1.6), low + s * 2].find((y) => ![...taken, ...icons].some((t) => hits(box(y), t))); if (y == null) continue; taken.push(box(y)); write(v.name, x, y, s, v.ruin ? '#6d2a20' : INK, small, 2);
  }
  ctx.globalAlpha = 1; for (const [img, x, y] of arms) { if (!img.complete || !img.naturalWidth) continue; ctx.save(); ctx.shadowColor = 'rgba(30,16,10,.5)'; ctx.shadowBlur = 4 * scale; ctx.shadowOffsetY = 1; ctx.drawImage(img, x, y, shields, shields * 1.18); ctx.restore(); }
  for (const [p, x, y, s] of put) write(p.name, x, y, s, inkOf(list[owner[p.id]]), p.kind === 'capital' ? 1 : far);
}
const KIND = { capital: 0, home: 1, wild: 2 };

// ------------------------------------------------------------------ ornaments
function compass(ctx, { x, y, k }) {
  ctx.save(); ctx.translate(x, y); ctx.scale(k, k); ctx.globalAlpha = 0.82; ctx.lineJoin = 'miter'; ctx.strokeStyle = 'rgba(232,226,200,.75)';
  for (const [r, l] of [[38, 0.9], [35.5, 0.4], [27, 0.4]]) { ctx.lineWidth = l; ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.stroke(); }
  ctx.lineWidth = 0.5; ctx.beginPath(); for (let i = 0; i < 72; i++) { const a = (i / 72) * TAU, r = i % 6 ? 36.8 : 38; ctx.moveTo(Math.cos(a) * 35.5, Math.sin(a) * 35.5); ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); } ctx.stroke();
  for (const [from, len, half] of [[1, 24, 3.2], [2, 33, 4.2], [0, 48, 5.6]]) for (let i = 0; i < (from === 1 ? 8 : 4); i++) {
    ctx.save(); ctx.rotate(from === 1 ? ((i + 0.5) * TAU) / 8 : (i * TAU) / 4 + (from === 2 ? TAU / 8 : 0)); for (const [d, c] of [[-1, '#f0e8cd'], [1, '#2c4657']]) { ctx.fillStyle = c; ctx.beginPath(); ctx.moveTo(0, -len); ctx.lineTo(half * d, -half * 1.2); ctx.lineTo(0, 0); ctx.fill(); } ctx.strokeStyle = 'rgba(28,44,56,.75)'; ctx.lineWidth = 0.4; ctx.beginPath(); ctx.moveTo(0, -len); ctx.lineTo(half, -half * 1.2); ctx.lineTo(0, 0); ctx.lineTo(-half, -half * 1.2); ctx.closePath(); ctx.stroke(); ctx.restore();
  }
  ctx.fillStyle = '#f0e8cd'; ctx.beginPath(); ctx.arc(0, 0, 2.2, 0, TAU); ctx.fill(); ctx.font = '15px Fell'; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.fillText('N', 0, -51); ctx.restore();
}
function cartouche(ctx, { x, y, k }, title) { // the name of the land on a ribbon of parchment
  ctx.save(); ctx.translate(x, y); ctx.scale(k, k); ctx.lineJoin = 'round'; const ink = '#4a3423', bow = (dy) => { ctx.moveTo(-118, dy + 5); ctx.bezierCurveTo(-60, dy - 7, 60, dy - 7, 118, dy + 5); };
  const sheet = () => { ctx.beginPath(); bow(-25); ctx.lineTo(118, 28); ctx.bezierCurveTo(60, 16, -60, 16, -118, 28); ctx.closePath(); };
  ctx.fillStyle = 'rgba(16,34,46,.35)'; ctx.save(); ctx.translate(3, 5); sheet(); ctx.fill(); ctx.restore();
  for (const s of [-1, 1]) { // the two ends, folded behind
    ctx.save(); ctx.scale(s, 1); ctx.fillStyle = '#cdb888'; ctx.strokeStyle = ink; ctx.lineWidth = 0.9; ctx.beginPath(); ctx.moveTo(100, -10); ctx.quadraticCurveTo(130, -8, 154, -15); ctx.lineTo(143, 9); ctx.lineTo(155, 33); ctx.quadraticCurveTo(130, 41, 100, 37); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#8f7549'; ctx.beginPath(); ctx.moveTo(118, 28); ctx.lineTo(100, 25); ctx.lineTo(100, 37); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
  }
  const g = ctx.createLinearGradient(-118, 0, 118, 0); g.addColorStop(0, '#d9c596'); g.addColorStop(0.16, '#f1e4c0'); g.addColorStop(0.84, '#efe1bb'); g.addColorStop(1, '#d3bd8b'); ctx.fillStyle = g; sheet(); ctx.fill(); ctx.strokeStyle = ink; ctx.lineWidth = 1.1; ctx.stroke();
  ctx.save(); ctx.scale(0.955, 0.84); ctx.lineWidth = 0.55; sheet(); ctx.stroke(); ctx.restore();
  ctx.font = '27px FellSC'; const size = Math.min(27, (27 * 196) / ctx.measureText(title).width); ctx.strokeStyle = 'rgba(74,52,35,.6)'; ctx.fillStyle = '#3b2519'; curveText(ctx, title, { pts: [[-112, 1.5], [0, -7.5], [112, 1.5]] }, size, { gap: 0.03, ink: '#3b2519' });
  ctx.fillStyle = '#8c2f25'; for (const [a, r] of [[0, 2.2], [-9, 1.3], [9, 1.3]]) { ctx.beginPath(); ctx.moveTo(a, 11 - r); ctx.lineTo(a + r, 11); ctx.lineTo(a, 11 + r); ctx.lineTo(a - r, 11); ctx.fill(); }
  ctx.lineWidth = 0.6; ctx.strokeStyle = ink; ctx.beginPath(); for (const s of [-1, 1]) { ctx.moveTo(s * 14, 11); ctx.quadraticCurveTo(s * 40, 10.5, s * 58, 13); } ctx.stroke(); ctx.restore();
}
