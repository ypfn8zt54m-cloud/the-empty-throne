// A small ink map of the realm. It shows only what everybody can see on the big screen,
// and where this lord's own armies camp. New games have a drawn land that scrolls sideways.
// Older saves keep the round island, at the end of this file.
import { makeWorld, makeNoise, mulberry, findPath } from '/shared/world.js';
import { unpackLand, cellOf, Heap, W, H, GW, GH, CELL } from '/shared/land.js';
import { shieldSVG } from '/shared/emblems.js';
import { icon, GOOD_ICON } from './art.js';
import { G, me, pub, player, prov, esc } from './common.js';

const HIGH = 380; // CSS pixels tall. The width follows from the land.
const NAME = 12; // letter size, the same as in style.css
const INK = '#3a2417', PAPER = [229, 212, 172];
const GROUND = { highlands: [208, 194, 168], riverlands: [208, 209, 156], coast: [226, 214, 170], deepwood: [178, 186, 136], marches: [230, 206, 150] };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t;
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const camps = () => new Set(me().armies.filter((a) => a.status !== 'march').map((a) => a.loc));
const homeOf = (v) => pub().players.find((p) => p.home === v.id);

// `key` is the field a tap fills in. `from` and `to` draw the road between two territories.
export function map(key, { from = null, to = null } = {}) {
  if (!pub().land) return island(key, from, to);
  if (chart?.key !== landKey()) return `<div class="map wait" style="height:${HIGH + 2}px"><p>Unrolling the map</p></div>`;
  const { wide, spots } = chart, armies = camps(), shown = document.querySelector(`.sheet[data-map="${key}"]`);
  if (shown && places[key]) places[key].x = shown.parentElement.scrollLeft; // it is about to be replaced
  const path = from != null && to != null ? findPath(pub().provinces, from, to) : null;
  const road = path && path.map((id, i) => way(i ? path[i - 1] : from, id)).join('');
  const ashes = (v) => (v.burnt ?? []).map(({ id }) => { const { x, y } = chart.land.villages[id]; return `<path class="ash" d="M${chart.x(x) - 3} ${chart.y(y) - 3}l6 6m0-6l-6 6"/>`; }).join('');
  const badge = (cls, name, x, y) => `<g class="badge ${cls}" transform="translate(${x} ${y})"><circle r="8.5"/>${icon(name, 13).replace('<svg ', '<svg x="-6.5" y="-6.5" ')}</g>`;
  const marks = pub().provinces.map((v) => {
    const s = spots[v.id], lord = homeOf(v);
    const sign = lord ? shieldSVG(player(v.owner ?? lord.id).color, lord.emblem, 17).replace('<svg ', '<svg x="-8.5" y="-20" ')
      : v.kind === 'capital' ? icon('crown', 21).replace('<svg ', '<svg class="crown" x="-10.5" y="-42" ') : badge('', GOOD_ICON[v.resource] ?? 'coins', 0, -17);
    return `<g data-id="${v.id}">${ashes(v)}<g transform="translate(${s.x} ${s.y})">${sign}${v.siege ? badge('fire', 'fire', 20, -13) : ''}${armies.has(v.id) ? badge('camp', 'flag', -20, -13) : ''}</g><text class="${v.kind}" x="${s.name.x}" y="${s.name.y}">${esc(v.name)}</text></g>`;
  }).join('');
  const picked = to == null ? '' : area((l) => l === to);
  return `<div class="map wide"><div class="roll"><div class="sheet" data-map="${key}" data-aim="${to ?? from ?? ''}" style="width:${wide}px;height:${HIGH}px"><svg viewBox="0 0 ${wide} ${HIGH}" width="${wide}" height="${HIGH}" role="img" aria-label="Map of the realm">${picked ? `<path class="chosen under" d="${picked}"/><path class="chosen" d="${picked}"/>` : ''}${road ? `<path class="halo" d="${road}"/><path class="road" d="${road}"/>` : ''}${marks}</svg></div></div>${[[-1, 'West'], [1, 'East']].map(([d, t]) => `<button class="edge" data-a="pan" data-v="${d}" aria-label="${t}">${icon('arrow', 22)}</button>`).join('')}</div>`;
}

// The villages of a territory, once the land has arrived: { id, name, kind, size }.
export const villagesOf = (prov) => (chart?.key === landKey() ? chart.land.villages.flatMap((v, id) => (v.province === prov ? [{ id, ...v }] : [])) : []);

// The territory under a tap, or null for the open sea. Lifting a finger after a drag is not a tap.
export function tapped(e, el) {
  if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 12) return null;
  if (!pub().land) return islandTapped(e, el);
  const id = under(e, el), place = places[el.dataset.map];
  if (id != null && place) place.aim = String(id); // it is in sight already, so the map stays put
  return id;
}
function under(e, el) {
  const mark = e.target.closest('[data-id]');
  if (mark) return Number(mark.dataset.id);
  const r = el.getBoundingClientRect(), { z, left, top, lab } = chart, x = e.clientX - r.left, y = e.clientY - r.top;
  for (let far = 0; far <= 16; far += 4) for (let a = 0; a < 6.28; a += far ? 0.52 : 7) {
    const id = lab[cellOf((x + Math.cos(a) * far) / z + left, (y + Math.sin(a) * far) / z + top)];
    if (id >= 0 && prov(id)) return id;
  }
  return null;
}

// ---------------------------------------------------------------- fetching the land
let chart = null, wanted = '', retry, ready = () => {}, still = () => {};
const landKey = () => { const P = G.S?.pub; return P?.land ? `${P.seed}:${P.land.seed}` : ''; };
export function followMap(on) { ({ ready, still } = on); }

// Asks for the land once per game. The answer is thrown away if another game has started meanwhile.
export async function fetchLand() {
  const key = landKey();
  if (!key || chart?.key === key || wanted === key) return;
  wanted = key; clearTimeout(retry);
  try {
    const answer = await fetch('/land.json');
    if (!answer.ok) throw new Error('No land yet');
    const land = await answer.json();
    await document.fonts.load(`${NAME}px Fell`).catch(() => {}); // the names are measured
    if (key !== landKey()) return;
    if (land.seed !== pub().land.seed) throw new Error('The land of another game');
    chart = survey(key, unpackLand(land)); pictures = {}; places = {};
    ready();
  } catch { if (wanted === key) retry = setTimeout(fetchLand, 4000); }
  finally { if (wanted === key) wanted = ''; }
}

// ---------------------------------------------------------------- on the page
let pictures = {}, places = {}; // by the field a tap fills in
let down = null, held = null, gliding = 0;

// The page is written anew on every update. This puts the finished picture back, and the map where it was.
export function unroll() {
  for (const sheet of document.querySelectorAll('.map .sheet')) {
    const key = sheet.dataset.map, aim = sheet.dataset.aim, roll = sheet.parentElement, old = places[key];
    if (sheet.firstChild.nodeName === 'CANVAS') continue;
    sheet.prepend(picture(key));
    const x = chart.spots[aim || me().home].x, view = roll.clientWidth;
    // Stay where the player left it, unless something else was chosen that is out of sight.
    const seen = old && (!aim || old.aim === aim || (x > old.x + 40 && x < old.x + view - 40));
    roll.scrollLeft = seen ? old.x : x - view / 2;
    places[key] = { aim, x: roll.scrollLeft };
    edges(roll);
  }
}
const edges = (roll) => { const [w, e] = roll.parentElement.querySelectorAll('.edge'); w.hidden = roll.scrollLeft < 8; e.hidden = roll.scrollLeft > roll.scrollWidth - roll.clientWidth - 8; };
export const pan = (button, side) => { const roll = button.parentElement.querySelector('.roll'); roll.scrollBy({ left: side * roll.clientWidth * 0.7, behavior: 'smooth' }); };

// Replacing the map under a finger, or while it still glides, would stop it dead. The phone waits until it rests.
export const moving = () => !!(held?.isConnected || gliding);
const rest = () => { clearTimeout(gliding); gliding = setTimeout(() => { gliding = 0; still(); }, 160); };
document.addEventListener('scroll', (e) => {
  const roll = e.target;
  if (!roll.classList?.contains('roll')) return;
  const place = places[roll.firstChild.dataset.map];
  if (place && roll.isConnected) { place.x = roll.scrollLeft; edges(roll); }
  rest();
}, true);
document.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; }, true);
document.addEventListener('touchstart', (e) => { held = e.target.closest?.('.roll') ?? null; }, { passive: true });
for (const end of ['touchend', 'touchcancel']) document.addEventListener(end, (e) => { if (held && !e.touches.length) { held = null; rest(); } }, { passive: true });

// ---------------------------------------------------------------- working out the land, once per game
function survey(key, land) {
  const N = GW * GH, lab = new Int8Array(N), P = land.provinces;
  let x0 = W, x1 = 0, y0 = H, y1 = 0;
  for (let k = 0; k < N; k++) {
    lab[k] = land.L[k] > 0 ? land.own[k] : land.lake[k] ? -2 : -1;
    if (lab[k] < 0) continue;
    const x = (k % GW) * CELL, y = ((k / GW) | 0) * CELL;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x);
    if (land.main[k]) { y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  }
  // As large as the height allows. A narrow land gets more sea beside it.
  const z = Math.min(0.6, HIGH / (y1 - y0 + 36)), wide = Math.ceil(Math.max(560, (x1 - x0 + 72) * z));
  const left = (x0 + x1 + CELL - wide / z) / 2, top = (y0 + y1 + CELL - HIGH / z) / 2;
  const c = { key, land, lab, z, wide, left, top, x: (v) => (v - left) * z, y: (v) => (v - top) * z, ways: new Map() };
  c.chains = trace(lab, c, makeNoise(land.seed ^ 0x3131));
  c.spots = P.map((p) => ({ x: Math.round(c.x(p.x)), y: Math.round(c.y(p.y)) }));
  nameSpots(c, P);
  c.ground = drawGround(c); c.ink = drawInk(c);
  return c;
}

// The lines between cells of different kinds, made smooth. Neighbours share the same line.
function trace(lab, c, nz) {
  const CW = GW + 1, node = new Map(), edge = [], chains = [];
  const add = (a, b, p, q) => { const e = { a, b, p, q }; edge.push(e); for (const n of [a, b]) node.has(n) ? node.get(n).push(e) : node.set(n, [e]); };
  for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) {
    const k = y * GW + x, n = y * CW + x;
    if (x < GW - 1 && lab[k] !== lab[k + 1]) add(n + 1, n + CW + 1, lab[k], lab[k + 1]);
    if (y < GH - 1 && lab[k] !== lab[k + GW]) add(n + CW, n + CW + 1, lab[k], lab[k + GW]);
  }
  const walk = (start, e) => {
    const ids = [start], pair = [e.p, e.q];
    for (let n = start; e && !e.done;) { e.done = true; n = e.a === n ? e.b : e.a; ids.push(n); if (node.get(n).length !== 2) break; e = node.get(n).find((v) => !v.done); }
    const loop = ids[0] === ids.at(-1);
    const pts = soften(ids.map((n) => [(n % CW) * CELL, Math.floor(n / CW) * CELL]), 5, loop).map(([x, y]) => [c.x(x + nz(x * 0.06, y * 0.06) * 3), c.y(y + nz(x * 0.06 + 50, y * 0.06) * 3)]);
    chains.push({ pair, a: ids[0], b: ids.at(-1), pts, there: bow(pts), back: bow([...pts].reverse()) });
  };
  for (const [n, list] of node) if (list.length !== 2) for (const e of list) if (!e.done) walk(n, e);
  for (const e of edge) if (!e.done) walk(e.a, e);
  return chains;
}
// Takes the steps out of a line, then keeps every second point. The ends stay where they are.
function soften(p, times, loop = false) {
  const m = p.length, last = m - 1;
  for (let t = 0; t < times; t++) p = p.map((v, i) => { const a = p[i - 1] ?? (loop && p[last - 1]), b = p[i + 1] ?? (loop && p[1]); return a && b ? [(a[0] + 2 * v[0] + b[0]) / 4, (a[1] + 2 * v[1] + b[1]) / 4] : v; });
  return p.filter((_, i) => i === last || i % 2 === 0);
}
// A curved SVG path through points. It gives the same curve when the points come in reverse.
const dot = (x, y) => `${x.toFixed(1)} ${y.toFixed(1)}`, curve = (p) => `M${dot(...p[0])}${bow(p)}`;
function bow(p) {
  const last = p.length - 1;
  let d = last > 1 ? '' : `L${dot(...p[last])}`;
  for (let i = 1; i < last; i++) d += `Q${dot(...p[i])} ${i === last - 1 ? dot(...p[last]) : dot((p[i][0] + p[i + 1][0]) / 2, (p[i][1] + p[i + 1][1]) / 2)}`;
  return d;
}
const lines = (c, test) => new Path2D(c.chains.filter((l) => test(...l.pair)).map((l) => `M${dot(...l.pts[0])}${l.there}`).join(''));
// The closed outline of every cell that passes the test.
function area(test, c = chart) {
  const list = c.chains.filter((l) => test(l.pair[0]) !== test(l.pair[1])), at = new Map(), used = new Set();
  for (const l of list) for (const n of [l.a, l.b]) at.has(n) ? at.get(n).push(l) : at.set(n, [l]);
  let d = '';
  for (const first of list) {
    if (used.has(first)) continue;
    let l = first, n = first.a;
    d += `M${dot(...first.pts[0])}`;
    while (l) {
      used.add(l);
      const on = l.a === n;
      d += on ? l.there : l.back;
      n = on ? l.b : l.a;
      l = n === first.a ? null : at.get(n).find((v) => !used.has(v));
    }
    d += 'Z';
  }
  return d;
}

// Finds a place for every name, clear of the other names and of the signs.
function nameSpots(c, P) {
  const pen = document.createElement('canvas').getContext('2d');
  const items = P.map((p, i) => {
    const { x, y } = c.spots[i], big = p.kind !== 'wild', tall = p.kind === 'capital' ? 42 : big ? 22 : 27;
    pen.font = `${big ? NAME + 1 : NAME}px Fell, Georgia, serif`;
    const w = pen.measureText(p.name).width / 2 + 3, side = w + 17;
    return { w, sign: [x - 14, y - tall, x + 14, y + 3], beside: [x - 29, y - 22, x + 29, y - 4], at: [[0, 14], [-w * 0.4, 14], [w * 0.4, 14], [0, -tall - 4], [side, 1], [-side, 1], [side, -9], [-side, -9], [-w * 0.8, 14], [w * 0.8, 14], [0, 20]].map(([a, b]) => [x + a, y + b]), use: 0 };
  });
  const box = (o, i) => [o.at[i][0] - o.w, o.at[i][1] - 10, o.at[i][0] + o.w, o.at[i][1] + 4];
  const cover = (a, b) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
  const cost = (o, i) => { const b = box(o, i); let s = i * 5 + (cover(b, [0, 0, c.wide, HIGH - 2]) < (b[2] - b[0]) * 14 - 1 ? 900 : 0); for (const v of items) if (v !== o) s += cover(b, box(v, v.use)) * 9 + cover(b, v.sign) * 5 + cover(b, v.beside); return s; };
  for (let round = 0; round < 6; round++) for (const o of items) o.at.forEach((_, i) => { if (cost(o, i) < cost(o, o.use)) o.use = i; });
  items.forEach((o, i) => { c.spots[i].name = { x: Math.round(o.at[o.use][0]), y: Math.round(o.at[o.use][1]) }; });
  c.taken = items.flatMap((o) => [box(o, o.use), o.sign]);
}

// The way between two neighbours. It keeps to the roads of the land, and goes around water and mountains.
function way(a, b) {
  const { land, lab, ways } = chart, key = a + '-' + b;
  if (ways.has(key)) return ways.get(key);
  chart.paved ??= new Set(land.roads.flat().map(([x, y]) => cellOf(x, y)));
  const [p, q] = [a, b].map((i) => land.provinces[i]), start = cellOf(p.x, p.y), end = cellOf(q.x, q.y);
  const dist = new Float64Array(GW * GH).fill(Infinity), prev = new Int32Array(GW * GH).fill(-1), heap = new Heap(), pts = [];
  const ahead = (n) => Math.hypot(n % GW - end % GW, Math.floor(n / GW) - Math.floor(end / GW));
  dist[start] = 0; heap.push(ahead(start), start);
  while (heap.size) {
    const n = heap.pop(), at = dist[n];
    if (n === end) break;
    if (heap.top > at + ahead(n) + 0.01) continue;
    for (const j of [-GW, 0, GW]) for (const i of [-1, 0, 1]) {
      const m = n + i + j, paved = chart.paved.has(m);
      if (!paved && lab[m] !== a && lab[m] !== b) continue; // off the road, only through these two lands
      const l = at + (i && j ? 1.414 : 1) * (paved ? 1 : 3 + 14 * Math.max(0, land.E[m] - 0.4));
      if (l < dist[m]) { dist[m] = l; prev[m] = n; heap.push(l + ahead(m), m); }
    }
  }
  for (let n = end; n >= 0; n = prev[n]) pts.unshift([chart.x((n % GW + 0.5) * CELL), chart.y((Math.floor(n / GW) + 0.5) * CELL)]);
  const d = curve(soften(pts, 3));
  ways.set(key, d);
  return d;
}
// ---------------------------------------------------------------- drawing
const sharp = () => Math.min(3, Math.max(2, devicePixelRatio || 1));
function blank(w, h, scale = 1) {
  const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d');
  canvas.width = Math.round(w * scale); canvas.height = Math.round(h * scale);
  ctx.scale(scale, scale); ctx.lineJoin = ctx.lineCap = 'round';
  return ctx;
}

// The sea, and the bare land: what grows there, and the light on the slopes.
function drawGround(c) {
  const { land, z } = c, ctx = blank(c.wide, HIGH, sharp()), coast = lines(c, (a, b) => a === -1 || b === -1);
  ctx.fillStyle = '#183a4b'; ctx.fillRect(0, 0, c.wide, HIGH);
  for (const [r, line, water] of [[19, '#2b5162', '#1d4152'], [12, '#386273', '#244b5d'], [6, '#507a88', '#2f5a6c']]) {
    ctx.strokeStyle = line; ctx.lineWidth = r * 2 + 1.4; ctx.stroke(coast);
    ctx.strokeStyle = water; ctx.lineWidth = r * 2; ctx.stroke(coast);
  }
  ctx.save(); ctx.clip(new Path2D(area((l) => l >= 0, c)), 'evenodd');
  // Both pictures are small. Stretching them makes the colours run into each other like a wash.
  const wash = blank(50, 28), light = blank(GW, GH), nz = makeNoise(land.seed ^ 0x909), dots = wash.createImageData(50, 28), slope = light.createImageData(GW, GH);
  for (let j = 0; j < 28; j++) for (let i = 0; i < 50; i++) {
    const tint = GROUND[land.provinces[land.own[j * 8 * GW + i * 8 + 4]]?.biome] ?? PAPER, o = (j * 50 + i) * 4;
    for (let n = 0; n < 3; n++) dots.data[o + n] = lerp(PAPER[n], tint[n], 0.75);
    dots.data[o + 3] = 255;
  }
  for (let y = 1; y < GH - 1; y++) for (let x = 1; x < GW - 1; x++) {
    const k = y * GW + x, E = land.E, s = (E[k + 1] - E[k - 1] + E[k + GW] - E[k - GW]) * 2.2 + nz(x * 0.09, y * 0.09) * 0.05 + nz(x * 0.4, y * 0.4) * 0.03 - Math.max(0, E[k] - 0.4) * 0.2;
    slope.data.set(s > 0 ? [255, 248, 226, Math.min(130, s * 255)] : [74, 50, 30, Math.min(110, s * -255)], k * 4);
  }
  wash.putImageData(dots, 0, 0); light.putImageData(slope, 0, 0);
  ctx.imageSmoothingQuality = 'high';
  for (const pic of [wash, light]) ctx.drawImage(pic.canvas, c.x(0), c.y(0), W * z, (pic === wash ? 28 * 32 : H) * z);
  ctx.restore();
  return ctx.canvas;
}

// Everything drawn with a pen: water, roads, hills, woods and towns.
function drawInk(c) {
  const { land, z, spots } = c, ctx = blank(c.wide, HIGH, sharp()), P = land.provinces, r = mulberry(land.seed ^ 0x777);
  const busy = new Uint8Array(GW * GH), mark = (x, y, m) => { for (let j = -m; j <= m; j++) for (let i = -m; i <= m; i++) busy[cellOf(x + i * CELL, y + j * CELL)] = 1; };
  const run = (pts) => { for (const [x, y] of pts) mark(x, y, 1); return new Path2D(curve(soften(pts, 3).map(([x, y]) => [c.x(x), c.y(y)]))); };
  const water = '#4d7480';
  const lake = new Path2D(area((l) => l === -2, c));
  ctx.fillStyle = water; ctx.fill(lake, 'evenodd');
  for (const river of land.rivers) {
    const bed = river.filter(([x, y]) => c.lab[cellOf(x, y)] >= 0);
    if (bed.length < 8) continue;
    const flow = bed.at(-1)[2]; if (flow < 260) continue; // brooks are left out at this size
    ctx.strokeStyle = water; ctx.lineWidth = clamp(Math.sqrt(flow) * 0.045, 0.8, 2.4); ctx.stroke(run(river.slice(river.indexOf(bed[0]), river.indexOf(bed.at(-1)) + 2)));
  }
  ctx.strokeStyle = INK; ctx.lineWidth = 0.8; ctx.stroke(lake);
  for (const road of land.roads.map(run)) { ctx.strokeStyle = '#f2e3bd'; ctx.lineWidth = 2.2; ctx.stroke(road); ctx.strokeStyle = '#7b5230'; ctx.lineWidth = 0.9; ctx.stroke(road); }
  ctx.strokeStyle = INK; ctx.lineWidth = 1.2; ctx.stroke(lines(c, (a, b) => a === -1 || b === -1));

  // Names, signs and borders keep clear ground around them.
  for (const l of c.chains) if (l.pair[0] >= 0 && l.pair[1] >= 0) for (const [x, y] of l.pts) mark(x / z + c.left, y / z + c.top, 1);
  for (const b of c.taken) for (let y = b[1]; y < b[3] + 2; y += 1.5) for (let x = b[0]; x < b[2] + 2; x += 1.5) busy[cellOf(x / z + c.left, y / z + c.top)] = 1;
  const nz = makeNoise(land.seed ^ 0x222), wood = { deepwood: 0.66, highlands: 0.24, riverlands: 0.05, coast: 0.08, marches: -0.14 };
  const things = [], sow = (dx, dy, f) => { for (let y = 0; y < HIGH; y += dy) for (let x = 0; x < c.wide; x += dx) { const X = x + r() * dx * 0.7 + ((y / dy) % 2) * dx * 0.5, Y = y + r() * dy * 0.6, mx = X / z + c.left, my = Y / z + c.top, k = cellOf(mx, my); if (mx > 0 && my > 0 && mx < W && my < H && land.L[k] > 9 && !busy[k]) f(X, Y, land.E[k], mx, my, k); } };
  sow(9, 6, (x, y, e) => { if (e > 0.58) things.push([y, peak, x, 3.6 + (e - 0.58) * 9 + r() * 1.4]); else if (e > 0.4 && r() < 0.4) things.push([y, hill, x, 3 + r()]); });
  sow(4.6, 3.8, (x, y, e, mx, my, k) => { if (e < 0.5 && nz(mx * 0.015, my * 0.015) * 0.75 + nz(mx * 0.05, my * 0.05) * 0.2 + wood[P[land.own[k]].biome] > 0.3) things.push([y, tree, x, 1.7 + r() * 0.5]); });
  P.forEach((p, i) => things.push([spots[i].y, p.kind === 'wild' ? town : castle, spots[i].x, p.kind === 'capital']));
  ctx.lineWidth = 0.7;
  for (const [y, draw, x, size] of things.sort((a, b) => a[0] - b[0])) draw(ctx, x, y, size);
  return ctx.canvas;
}
const shape = (ctx, fill, pts, line = INK) => { ctx.beginPath(); for (const [x, y] of pts) ctx.lineTo(x, y); ctx.closePath(); if (fill) { ctx.fillStyle = fill; ctx.fill(); } if (line) { ctx.strokeStyle = line; ctx.stroke(); } };
function peak(ctx, x, y, s) {
  shape(ctx, '#e6d9ba', [[x - s, y], [x - s * 0.45, y - s * 0.75], [x, y - s * 1.35], [x + s * 0.5, y - s * 0.6], [x + s, y]], null);
  shape(ctx, '#94816a', [[x, y - s * 1.35], [x + s * 0.5, y - s * 0.6], [x + s, y], [x + s * 0.15, y], [x - s * 0.1, y - s * 0.6]], null);
  ctx.strokeStyle = INK; ctx.beginPath(); ctx.moveTo(x - s, y); ctx.lineTo(x - s * 0.45, y - s * 0.75); ctx.lineTo(x, y - s * 1.35); ctx.lineTo(x + s * 0.5, y - s * 0.6); ctx.lineTo(x + s, y); ctx.stroke();
}
function hill(ctx, x, y, s) { ctx.strokeStyle = '#6b5136'; ctx.beginPath(); ctx.moveTo(x - s, y); ctx.quadraticCurveTo(x, y - s * 1.3, x + s, y); ctx.stroke(); }
function tree(ctx, x, y, s) {
  ctx.fillStyle = '#3c3a2455'; ctx.beginPath(); ctx.ellipse(x + s * 0.6, y, s * 1.1, s * 0.45, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#46532f'; ctx.beginPath(); ctx.ellipse(x, y - s, s, s * 1.15, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#7f8d56'; ctx.beginPath(); ctx.ellipse(x - s * 0.25, y - s * 1.3, s * 0.55, s * 0.6, 0, 0, 7); ctx.fill();
}
function town(ctx, x, y) {
  for (const [a, b, w] of [[-5.5, -2, 5.5], [5, -2.4, 5], [0, 0.6, 6.5]]) {
    const X = x + a, Y = y + b, h = w * 0.45;
    shape(ctx, '#eadcb9', [[X - w / 2, Y], [X - w / 2, Y - h], [X + w / 2, Y - h], [X + w / 2, Y]]);
    shape(ctx, '#94492f', [[X - w / 2 - 0.7, Y - h], [X, Y - h - w * 0.5], [X + w / 2 + 0.7, Y - h]]);
  }
}
function castle(ctx, x, y, great) {
  const tower = (a, w, h) => { const l = x + a - w / 2, t = y - h, n = w / 5, teeth = [0, 1, 2, 3, 4].flatMap((i) => [[l + i * n, i % 2 ? t + 1.8 : t], [l + (i + 1) * n, i % 2 ? t + 1.8 : t]]); shape(ctx, '#e4d6b4', [[l, y], ...teeth, [l + w, y]]); shape(ctx, '#5a3c2440', [[l + w * 0.6, y], [l + w * 0.6, t + 2], [l + w, t + 2], [l + w, y]], null); };
  if (great) tower(0, 9, 23);
  tower(0, 20, great ? 10 : 9);
  for (const a of [-10.5, 10.5]) tower(a, 6.5, 15);
  if (great) { ctx.fillStyle = INK; ctx.beginPath(); ctx.arc(x, y - 3, 2.2, Math.PI, 0); ctx.lineTo(x + 2.2, y); ctx.lineTo(x - 2.2, y); ctx.fill(); }
}

// The finished picture. It is put together again only when a territory changes hands.
function picture(name) {
  const c = chart, owner = pub().provinces.map((v) => v.owner), key = owner.join(), old = pictures[name];
  if (old?.key === key) return old.canvas;
  const { ctx } = (pictures[name] = old ?? { ctx: blank(c.wide, HIGH, sharp()) });
  Object.assign(pictures[name], { key, canvas: ctx.canvas });
  ctx.drawImage(c.ground, 0, 0, c.wide, HIGH);
  for (const p of pub().players) {
    if (!owner.includes(p.id)) continue;
    const realm = new Path2D(area((l) => l >= 0 && owner[l] === p.id, c)), dye = (a) => `rgba(${rgb(p.color)},${a})`;
    ctx.save(); ctx.clip(realm, 'evenodd'); ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = dye(0.42); ctx.fillRect(0, 0, c.wide, HIGH);
    ctx.strokeStyle = dye(0.5); ctx.lineWidth = 9; ctx.stroke(realm);
    ctx.restore();
  }
  // Two lands of the same lord share a dashed line, enemies a solid one.
  const inner = lines(c, (a, b) => a >= 0 && b >= 0 && owner[a] === owner[b]), front = lines(c, (a, b) => a >= 0 && b >= 0 && owner[a] !== owner[b]);
  ctx.strokeStyle = '#4a2a1430'; ctx.lineWidth = 6; ctx.stroke(inner);
  ctx.strokeStyle = '#3a2417d8'; ctx.lineWidth = 1.3; ctx.setLineDash([4.5, 3.2]); ctx.stroke(inner);
  ctx.strokeStyle = INK; ctx.lineWidth = 1.5; ctx.setLineDash([]); ctx.stroke(front);
  ctx.drawImage(c.ink, 0, 0, c.wide, HIGH);
  return ctx.canvas;
}

// ---------------------------------------------------------------- the round island of older saves
const SIZE = 320, SPAN = 172; // drawing units across, and how much of the world they cover
const RES = 640; // pixels across, enough for a sharp phone screen
const at = (w) => (w / SPAN + 0.5) * SIZE;
let isle = null, painted = { key: '', url: '' };

// Which territory each pixel belongs to. Slow, so it is done once per game.
function islandSurvey() {
  const { seed, n } = pub(), key = seed + ':' + n;
  if (isle?.key === key) return isle;
  const world = makeWorld(seed, n), nz = makeNoise(seed ^ 0x77), ids = new Int8Array(RES * RES);
  for (let j = 0; j < RES; j++) for (let i = 0; i < RES; i++) {
    const x = (i / RES - 0.5) * SPAN, z = (j / RES - 0.5) * SPAN;
    const far = Math.hypot(x, z);
    if (far > 88) { ids[j * RES + i] = -1; continue; }
    const shore = 79 + nz(x * 0.05, z * 0.05) * 6 + nz(x * 0.2, z * 0.2) * 2;
    ids[j * RES + i] = far < shore ? world.locate(x, z).id : -1;
  }
  return (isle = { key, ids, places: world.provinces, nz });
}

function islandPaint(chosen) {
  const { key: k, ids, nz } = islandSurvey(), owners = pub().provinces.map((v) => v.owner);
  const key = [k, owners.map((o) => o ?? '-').join(), chosen ?? ''].join('|');
  if (painted.key === key) return painted.url;
  const paper = [222, 200, 158], tint = owners.map((o) => { if (o == null) return paper; const c = rgb(player(o).color); return paper.map((p, i) => p * 0.42 + c[i] * 0.58); });
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = RES;
  const ctx = canvas.getContext('2d'), img = ctx.createImageData(RES, RES), px = img.data;
  const id = (i, j) => (i < 0 || j < 0 || i >= RES || j >= RES ? -1 : ids[j * RES + i]);
  for (let j = 0; j < RES; j++) for (let i = 0; i < RES; i++) {
    const a = id(i, j);
    if (a < 0) continue;
    const near = [id(i + 1, j), id(i, j + 1), id(i - 1, j), id(i, j - 1), id(i + 2, j), id(i, j + 2)], o = (j * RES + i) * 4;
    const coast = near.includes(-1), border = near.some((b) => b !== a), front = near.some((b) => b >= 0 && owners[b] !== owners[a]);
    const shade = (a === chosen ? 1.2 : 1) * (0.96 + nz(i * 0.03, j * 0.05) * 0.05) * (coast ? 0.3 : front ? 0.36 : border ? 0.68 : 1);
    for (let c = 0; c < 3; c++) px[o + c] = tint[a][c] * shade;
    px[o + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  painted = { key, url: canvas.toDataURL() };
  return painted.url;
}

function island(key, from, to) {
  const { places } = islandSurvey(), P = pub().provinces, armies = camps();
  const spot = (id) => [at(places[id].x), at(places[id].z)];
  const path = from != null && to != null ? findPath(P, from, to) : null;
  const road = path && [from, ...path].map((id) => spot(id).map((v) => v.toFixed(1)).join()).join(' ');
  const marks = P.map((v) => {
    const [x, y] = spot(v.id), lord = homeOf(v);
    const sign = lord ? shieldSVG(player(v.owner ?? lord.id).color, lord.emblem, 21).replace('<svg ', `<svg x="${x - 10.5}" y="${y - 25}" `)
      : icon(v.kind === 'capital' ? 'crown' : GOOD_ICON[v.resource] ?? 'coins', v.kind === 'capital' ? 25 : 14).replace('<svg ', `<svg x="${x - (v.kind === 'capital' ? 12.5 : 7)}" y="${y - (v.kind === 'capital' ? 25 : 15)}" `);
    return `${sign}<text x="${x}" y="${y + 9}">${esc(v.name)}</text>${v.siege ? icon('fire', 15).replace('<svg ', `<svg class="fire" x="${x + 9}" y="${y - 22}" `) : ''}${armies.has(v.id) ? icon('flag', 15).replace('<svg ', `<svg class="camp" x="${x - 25}" y="${y - 21}" `) : ''}`;
  }).join('');
  return `<div class="map" data-map="${key}"><svg viewBox="0 0 ${SIZE} ${SIZE}" role="img" aria-label="Map of the realm"><image href="${islandPaint(to)}" width="${SIZE}" height="${SIZE}"/>${road ? `<polyline class="halo" points="${road}"/><polyline class="road" points="${road}"/>` : ''}${marks}</svg></div>`;
}

function islandTapped(e, el) {
  const r = el.getBoundingClientRect(), { ids } = islandSurvey();
  const i = Math.floor(((e.clientX - r.left) / r.width) * RES), j = Math.floor(((e.clientY - r.top) / r.height) * RES);
  const id = i < 0 || j < 0 || i >= RES || j >= RES ? -1 : ids[j * RES + i];
  return id < 0 || !prov(id) ? null : id;
}
