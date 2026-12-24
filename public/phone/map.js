// A small ink map of the realm. It shows only what everybody can see on the big screen.
import { makeNoise, findPath } from '/shared/world.js';
import { shieldSVG } from '/shared/emblems.js';
import { icon, GOOD_ICON } from './art.js';
import { G, me, pub, player, prov, esc } from './common.js';

const SIZE = 320, SPAN = 184; // drawing units across, and how much of the world they cover
const RES = 640; // pixels across, enough for a sharp phone screen
const at = (w) => (w / SPAN + 0.5) * SIZE;
let land = null, picture = { key: '', url: '' };

// Which territory each pixel belongs to. Slow, so it is done once per game.
function survey() {
  const { generation: key, world } = G.S;
  if (land?.key === key) return land;
  const nz = makeNoise(world.seed ^ 0x77), ids = new Int8Array(RES * RES);
  for (let j = 0; j < RES; j++) for (let i = 0; i < RES; i++) {
    const x = (i / RES - 0.5) * SPAN, z = (j / RES - 0.5) * SPAN;
    ids[j * RES + i] = world.coast(x, z) > 0 ? world.locate(x, z).id : -1;
  }
  return (land = { key, ids, places: world.provinces, roads: world.roads, nz });
}

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
function paint(chosen) {
  const { key: k, ids, nz } = survey(), owners = pub().provinces.map((v) => v.owner);
  const key = [k, owners.map((o) => o ?? '-').join(), chosen ?? ''].join('|');
  if (picture.key === key) return picture.url;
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
  picture = { key, url: canvas.toDataURL() };
  return picture.url;
}

// `key` is the field a tap fills in. `from` and `to` draw the road between two territories.
export function map(key, { from = null, to = null } = {}) {
  const { places, roads } = survey(), P = pub().provinces, m = me();
  const spot = (id) => [at(places[id].x), at(places[id].z)];
  const path = from != null && to != null ? findPath(P, from, to) : null;
  const road = path && path.flatMap((b, i) => {
    const a = i ? path[i - 1] : from;
    const route = roads.find((r) => (r.a === a && r.b === b) || (r.a === b && r.b === a));
    return route.a === a ? route.points : [...route.points].reverse();
  }).map(([x, z]) => [at(x), at(z)].map((v) => v.toFixed(1)).join()).join(' ');
  // A dot for every village, or a cross where one burned.
  const huts = P.map((v) => villagesOf(v.id).map(({ id, x, z, size }) => {
    const [cx, cy] = [at(x), at(z)].map((q) => Number(q.toFixed(1)));
    return v.burnt?.some((b) => b.id === id) ? `<path class="ash" d="M${cx - 2.6} ${cy - 2.6}l5.2 5.2m0-5.2l-5.2 5.2"/>` : `<circle class="hut" cx="${cx}" cy="${cy}" r="${0.9 + size * 0.25}"/>`;
  }).join('')).join('');
  const camps = [...new Set(m.armies.filter((a) => a.status !== 'march').map((a) => a.loc))];
  const marks = P.map((v) => {
    const [x, y] = spot(v.id), lord = pub().players.find((p) => p.home === v.id);
    const sign = lord ? shieldSVG(player(v.owner ?? lord.id).color, lord.emblem, 21).replace('<svg ', `<svg x="${x - 10.5}" y="${y - 25}" `)
      : icon(v.kind === 'capital' ? 'crown' : GOOD_ICON[v.resource] ?? 'coins', v.kind === 'capital' ? 25 : 14).replace('<svg ', `<svg x="${x - (v.kind === 'capital' ? 12.5 : 7)}" y="${y - (v.kind === 'capital' ? 25 : 15)}" `);
    return `${sign}<text x="${x}" y="${y + 9}">${esc(v.name)}</text>${v.siege ? icon('fire', 15).replace('<svg ', `<svg class="fire" x="${x + 9}" y="${y - 22}" `) : ''}${camps.includes(v.id) ? icon('flag', 15).replace('<svg ', `<svg class="camp" x="${x - 25}" y="${y - 21}" `) : ''}`;
  }).join('');
  return `<div class="map" data-map="${key}"><svg viewBox="0 0 ${SIZE} ${SIZE}" role="img" aria-label="Map of the realm"><image href="${paint(to)}" width="${SIZE}" height="${SIZE}"/>${road ? `<polyline class="halo" points="${road}"/><polyline class="road" points="${road}"/>` : ''}${huts}${marks}</svg></div>`;
}

// The villages of a territory: { id, name, kind, size, x, z }.
export const villagesOf = (prov) => (G.S.world?.villages ?? []).flatMap((v, id) => (v.province === prov ? [{ id, ...v }] : []));

// The territory under a tap, or null for the sea.
export function tapped(e, el) {
  const r = el.getBoundingClientRect(), { ids } = survey();
  const i = Math.floor(((e.clientX - r.left) / r.width) * RES), j = Math.floor(((e.clientY - r.top) / r.height) * RES);
  const id = i < 0 || j < 0 || i >= RES || j >= RES ? -1 : ids[j * RES + i];
  return id < 0 || !prov(id) ? null : id;
}
