// Builds castles, towns, camps and everything made by hand, from simple solids merged into one mesh.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry } from '/shared/world.js';
import { EMBLEMS } from '/shared/emblems.js';
import { stoneMaterial, glowMaterial, flagMaterial } from './materials.js';

const V = new THREE.Vector3(), Q = new THREE.Quaternion(), E = new THREE.Euler(), M = new THREE.Matrix4(), SC = new THREE.Vector3();

const C = {
  stone: [0.33, 0.305, 0.275], pale: [0.45, 0.42, 0.375], dark: [0.17, 0.155, 0.145],
  timber: [0.115, 0.066, 0.036], plaster: [0.52, 0.44, 0.32], thatch: [0.34, 0.235, 0.105], tile: [0.31, 0.095, 0.05], slate: [0.085, 0.105, 0.135],
  earth: [0.16, 0.105, 0.06], cloth: [0.62, 0.55, 0.43], gold: [0.75, 0.48, 0.12], skin: [0.45, 0.3, 0.2], steel: [0.36, 0.37, 0.4], hay: [0.52, 0.37, 0.12], salt: [0.46, 0.47, 0.48],
};
export const lin = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };

export class Kit {
  constructor() { this.parts = []; this.glow = []; this.smoke = []; this.flags = []; this.base = new THREE.Matrix4(); }
  add(geo, x, y, z, color, { ry = 0, rx = 0, rz = 0, s = 1, glow = false } = {}) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.deleteAttribute('uv');
    SC.set(...(Array.isArray(s) ? s : [s, s, s]));
    g.applyMatrix4(M.compose(V.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz)), SC)).applyMatrix4(this.base);
    if (glow) { this.glow.push(g); return; }
    const n = g.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) a.set(color, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    this.parts.push(g);
  }
  box(w, h, d, x, y, z, c, o) { this.add(new THREE.BoxGeometry(w, h, d), x, y + h / 2, z, c, o); }
  cyl(r0, r1, h, x, y, z, c, seg = 12, o) { this.add(new THREE.CylinderGeometry(r1, r0, h, seg), x, y + h / 2, z, c, o); }
  cone(r, h, x, y, z, c, seg = 12, o) { this.add(new THREE.ConeGeometry(r, h, seg), x, y + h / 2, z, c, o); }
  roof(w, h, d, x, y, z, c, o = {}) {
    // A gabled roof with its ridge along z
    const a = w / 2, b = d / 2;
    const p = [-a, 0, b, 0, h, b, 0, h, -b, -a, 0, b, 0, h, -b, -a, 0, -b, a, 0, b, a, 0, -b, 0, h, -b, a, 0, b, 0, h, -b, 0, h, b, -a, 0, b, a, 0, b, 0, h, b, -a, 0, -b, 0, h, -b, a, 0, -b];
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.computeVertexNormals();
    this.add(g, x, y, z, c, o);
  }
  at(x, y, z, ry, fn) { const old = this.base; this.base = old.clone().multiply(new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z)); fn(); this.base = old; }
  mark(list, x, y, z, extra = {}) { const v = new THREE.Vector3(x, y, z).applyMatrix4(this.base); list.push({ x: v.x, y: v.y, z: v.z, ...extra }); }
  mesh() {
    const g = new THREE.Group();
    if (this.parts.length) { const m = new THREE.Mesh(mergeGeometries(this.parts), stoneMaterial); m.castShadow = m.receiveShadow = true; g.add(m); }
    if (this.glow.length) g.add(new THREE.Mesh(mergeGeometries(this.glow), glowMaterial));
    return g;
  }

  // ---- pieces
  merlons(r, y, n, c, size = 0.12) { for (let i = 0; i < n; i++) { const a = (i / n) * 6.283; this.box(size, size * 1.15, size * 0.8, Math.cos(a) * r, y, Math.sin(a) * r, c, { ry: -a }); } }
  tower(x, z, r, h, c, roof, cap = 'crown') {
    this.cyl(r * 1.12, r, h, x, 0, z, c, 14);
    this.cyl(r * 1.0, r * 1.22, 0.16, x, h, z, c, 14);
    this.cyl(r * 1.22, r * 1.22, 0.1, x, h + 0.16, z, c, 14);
    this.at(x, 0, z, 0, () => this.merlons(r * 1.12, h + 0.26, 8, c, r * 0.34));
    if (cap === 'cone') { this.cyl(r * 0.86, r * 0.86, 0.34, x, h + 0.2, z, c, 12); this.cone(r * 1.2, r * 2.7, x, h + 0.5, z, roof, 14); this.cyl(0.02, 0.012, 0.35, x, h + 0.45 + r * 2.7, z, C.gold, 5); }
    for (let i = 0; i < 2; i++) this.add(new THREE.BoxGeometry(0.06, 0.15, 0.06), x + Math.cos(i * 2.4 + x) * r * 1.02, h * (0.5 + i * 0.25), z + Math.sin(i * 2.4 + x) * r * 1.02, null, { glow: true, ry: -(i * 2.4 + x) });
  }
  wall(x0, z0, x1, z1, h, t, c) {
    const L = Math.hypot(x1 - x0, z1 - z0), ry = -Math.atan2(z1 - z0, x1 - x0);
    this.at((x0 + x1) / 2, 0, (z0 + z1) / 2, ry, () => {
      this.box(L, h, t, 0, 0, 0, c);
      this.box(L, 0.06, t * 1.35, 0, h - 0.02, 0, c);
      const n = Math.max(2, Math.round(L / 0.27));
      for (let i = 0; i < n; i++) this.box(0.14, 0.15, 0.07, ((i + 0.5) / n - 0.5) * L, h + 0.03, t * 0.58, c);
    });
  }
  house(x, z, ry, s, rnd, rich = 0) {
    const w = 0.42 * s, d = (0.55 + rnd() * 0.25) * s, h = (0.3 + rnd() * 0.14 + rich * 0.12) * s;
    const roof = rnd() < 0.25 + rich * 0.6 ? C.tile : C.thatch, k = 0.8 + rnd() * 0.4;
    this.at(x, 0, z, ry, () => {
      this.box(w, h, d, 0, -0.1, 0, C.plaster.map((v) => v * k));
      this.box(w * 1.03, h * 0.28, d * 1.03, 0, -0.1, 0, C.dark);
      for (const q of [-0.5, 0, 0.5]) { this.box(0.035, h, 0.035, w / 2, -0.1, q * d * 0.98, C.timber); this.box(0.035, h, 0.035, -w / 2, -0.1, q * d * 0.98, C.timber); }
      this.roof(w * 1.4, h * 0.95, d * 1.16, 0, h - 0.12, 0, roof.map((v) => v * (0.75 + rnd() * 0.45)));
      if (rnd() < 0.5) this.add(new THREE.BoxGeometry(0.03, 0.07, 0.07), w / 2 + 0.005, h * 0.45, 0.12 * s, null, { glow: true });
      if (rnd() < 0.35) { this.box(0.08, 0.26, 0.08, w * 0.2, h + h * 0.35, d * 0.22, C.dark); this.mark(this.smoke, w * 0.2, h + h * 0.35 + 0.28, d * 0.22); }
    });
  }
  church(x, z, ry, s, stone = C.pale) {
    this.at(x, 0, z, ry, () => {
      this.box(0.6 * s, 0.6 * s, 1.3 * s, 0, 0, 0, stone);
      this.roof(0.72 * s, 0.5 * s, 1.36 * s, 0, 0.6 * s, 0, C.slate);
      this.box(0.42 * s, 1.25 * s, 0.42 * s, 0, 0, 0.8 * s, stone);
      this.cone(0.34 * s, 0.95 * s, 0, 1.25 * s, 0.8 * s, C.slate, 4, { ry: Math.PI / 4 });
      for (const q of [-0.4, 0, 0.4]) for (const e of [-1, 1]) this.add(new THREE.BoxGeometry(0.02, 0.26 * s, 0.09 * s), e * 0.302 * s, 0.33 * s, q * s, null, { glow: true });
    });
  }
}

function ringHouses(k, rnd, n, r0, r1, gate, rich, clear = []) {
  let tries = 0;
  for (let i = 0; i < n && tries < n * 14; tries++) {
    const a = rnd() * 6.283, r = r0 + (r1 - r0) * rnd();
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (Math.abs(((a - gate + 9.425) % 6.283) - 3.1416) < 0.62 / Math.max(1, r)) continue;
    if (clear.some((q) => Math.hypot(q[0] - x, q[1] - z) < (q[2] || 0.62))) continue;
    clear.push([x, z, 0.62]);
    k.house(x, z, -a + (rnd() < 0.7 ? Math.PI / 2 : 0) + (rnd() - 0.5) * 0.5, 0.85 + rnd() * 0.35, rnd, rich);
    i++;
  }
}

function ringWall(k, r, n, h, tr, gate, stone, roof, conical) {
  const pts = [];
  for (let i = 0; i < n; i++) { const a = gate + ((i + 0.5) / n) * 6.283; pts.push([Math.cos(a) * r, Math.sin(a) * r]); }
  for (let i = 0; i < n; i++) {
    const [x0, z0] = pts[i], [x1, z1] = pts[(i + 1) % n];
    k.tower(x0, z0, tr, h * 1.38, stone, roof, conical && i % 2 === 0 ? 'cone' : 'crown');
    k.wall(x1, z1, x0, z0, h, 0.2, stone);
  }
  // Gatehouse
  const m = r * Math.cos(Math.PI / n);
  k.at(Math.cos(gate) * m, 0, Math.sin(gate) * m, -gate + Math.PI / 2, () => {
    k.tower(-0.42, 0.1, 0.25, h * 1.6, stone, roof, 'cone');
    k.tower(0.42, 0.1, 0.25, h * 1.6, stone, roof, 'cone');
    k.box(0.7, h * 1.35, 0.5, 0, 0, 0, stone);
    k.box(0.4, h * 0.72, 0.56, 0, 0, 0.02, C.timber);
    k.add(new THREE.BoxGeometry(0.1, 0.1, 0.04), -0.3, h * 0.55, 0.42, null, { glow: true });
    k.add(new THREE.BoxGeometry(0.1, 0.1, 0.04), 0.3, h * 0.55, 0.42, null, { glow: true });
  });
}

export function castle(seed, { walls, size, color, gate, church, market }) {
  const k = new Kit(), rnd = mulberry(seed), roof = lin(color).map((v) => v * 0.62 + 0.02), stone = C.stone.map((v, i) => v * (0.92 + rnd() * 0.16) + (i === 0 ? 0.01 : 0));
  const lvl = Math.max(1, walls), r = 2.5 + lvl * 0.28, h = 0.72 + lvl * 0.2;
  // The motte
  k.cyl(r + 0.9, r + 0.45, 0.35, 0, -0.18, 0, C.earth, 28);
  k.at(0, 0.15, 0, 0, () => {
    ringWall(k, r, 5 + lvl, h, 0.3 + lvl * 0.025, gate, stone, roof, lvl > 1);
    // Keep
    const kh = 1.9 + lvl * 0.42, kw = 1.15 + lvl * 0.07;
    k.at(-Math.cos(gate) * 0.65, 0, -Math.sin(gate) * 0.65, -gate, () => {
      k.box(kw * 1.12, 0.4, kw * 1.12, 0, 0, 0, stone);
      k.box(kw, kh, kw, 0, 0, 0, stone);
      k.box(kw * 1.14, 0.14, kw * 1.14, 0, kh, 0, stone);
      for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        k.cyl(0.24, 0.22, kh + 0.55, sx * kw * 0.52, 0, sz * kw * 0.52, stone, 10);
        k.cone(0.32, 0.78, sx * kw * 0.52, kh + 0.55, sz * kw * 0.52, roof, 10);
      }
      for (let i = 0; i < 5; i++) for (const e of [-1, 1]) { k.box(0.12, 0.16, 0.1, ((i + 0.5) / 5 - 0.5) * kw, kh + 0.14, e * kw * 0.54, stone); k.box(0.1, 0.16, 0.12, e * kw * 0.54, kh + 0.14, ((i + 0.5) / 5 - 0.5) * kw, stone); }
      for (let f = 0; f < 3; f++) for (const q of [-0.22, 0.22]) for (const e of [-1, 1]) if (rnd() < 0.75) k.add(new THREE.BoxGeometry(0.03, 0.2, 0.1), e * kw * 0.503, 0.75 + f * 0.62, q * kw, null, { glow: true });
      k.cyl(0.03, 0.02, 1.25, 0, kh + 0.1, 0, C.timber, 6);
      k.mark(k.flags, 0, kh + 1.05, 0, { s: 1.15 });
      // Great hall
      k.box(0.78, 0.72, 1.55, 0.15, 0, kw * 0.52 + 0.85, stone); k.roof(0.96, 0.62, 1.64, 0.15, 0.72, kw * 0.52 + 0.85, roof);
      for (const q of [-0.4, 0, 0.4]) k.add(new THREE.BoxGeometry(0.02, 0.3, 0.12), 0.55, 0.42, kw * 0.52 + 0.85 + q, null, { glow: true });
      k.mark(k.smoke, 0.15, 1.4, kw * 0.52 + 1.2);
    });
    if (church) k.church(Math.cos(gate + 1.9) * r * 0.55, Math.sin(gate + 1.9) * r * 0.55, 1, 0.72);
    for (let i = 0; i < 5; i++) { const a = gate + 0.75 + i * 0.2 * (i % 2 ? 1 : -1) + (i > 2 ? 4.2 : 0); k.house(Math.cos(a) * r * 0.68, Math.sin(a) * r * 0.68, a, 0.72, rnd, 0.3); }
  });
  ringHouses(k, rnd, 9 + size * 7, r + 1.5, r + 3.7, gate, market * 0.25);
  for (let i = 0; i < market * 3; i++) { const a = gate + (i % 2 ? 0.24 : -0.24), q = r + 1.3 + i * 0.35; k.box(0.24, 0.16, 0.18, Math.cos(a) * q, 0, Math.sin(a) * q, C.timber); k.roof(0.36, 0.13, 0.3, Math.cos(a) * q, 0.28, Math.sin(a) * q, i % 2 ? roof : C.cloth); }
  return k;
}

export function capital(seed, { color, gate, walls }) {
  const k = new Kit(), rnd = mulberry(seed), stone = C.pale, roof = color ? lin(color).map((v) => v * 0.6 + 0.02) : C.slate;
  k.cyl(7.5, 6.9, 0.4, 0, -0.25, 0, C.earth, 40);
  k.at(0, 0.12, 0, 0, () => {
    ringWall(k, 6.2, 12, 1.15 + walls * 0.08, 0.38, gate, stone, roof, true);
    ringHouses(k, rnd, 64, 3.5, 5.55, gate, 0.8, [[Math.cos(gate + 2) * 4.4, Math.sin(gate + 2) * 4.4, 1.3]]);
  });
  // Inner citadel on its own hill
  k.cyl(3.4, 2.75, 1.0, 0, 0, 0, C.stone, 24);
  k.at(0, 1.0, 0, 0, () => {
    ringWall(k, 2.45, 8, 0.85, 0.27, gate, stone, roof, true);
    k.at(0, 0, 0, -gate, () => {
      k.box(1.5, 2.4, 1.9, -0.35, 0, 0, stone); k.roof(1.9, 1.15, 1.66, -0.35, 2.4, 0, roof, { ry: Math.PI / 2 });
      for (const [x, z, h, r] of [[0.45, 0.95, 3.9, 0.36], [0.45, -0.95, 3.9, 0.36], [-1.12, 0.95, 3.2, 0.3], [-1.12, -0.95, 3.2, 0.3]]) k.tower(x, z, r, h, stone, roof, 'cone');
      // The great tower of the empty throne
      k.cyl(0.62, 0.52, 5.3, -0.35, 0, 0, stone, 16); k.cyl(0.52, 0.72, 0.25, -0.35, 5.3, 0, stone, 16); k.cyl(0.5, 0.5, 0.75, -0.35, 5.55, 0, stone, 12); k.cone(0.78, 2.3, -0.35, 6.2, 0, roof, 16);
      for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283; k.add(new THREE.BoxGeometry(0.05, 0.42, 0.15), -0.35 + Math.cos(a) * 0.5, 5.92, Math.sin(a) * 0.5, null, { glow: true, ry: -a }); }
      k.cyl(0.03, 0.02, 1.2, -0.35, 8.4, 0, C.gold, 6); k.mark(k.flags, -0.35, 9.3, 0, { s: 1.5 });
      for (let f = 0; f < 3; f++) for (const q of [-0.5, 0, 0.5]) k.add(new THREE.BoxGeometry(0.03, 0.36, 0.14), 0.41, 0.8 + f * 0.62, q, null, { glow: true });
    });
  });
  k.at(0, 0.12, 0, 0, () => k.church(Math.cos(gate + 2) * 4.4, Math.sin(gate + 2) * 4.4, gate, 1.7));
  ringHouses(k, rnd, 26, 7.4, 9.1, gate, 0.3);
  return k;
}

export function village(seed, { walls, size, color, gate, church, market, resource, workshop, biome }) {
  const k = new Kit(), rnd = mulberry(seed), r = 1.9;
  if (walls > 0) {
    const roof = lin(color).map((v) => v * 0.6 + 0.02);
    ringWall(k, r + 0.3, 5 + walls, 0.5 + walls * 0.14, 0.22, gate, C.stone, roof, walls > 1);
    k.box(0.75, 1.5 + walls * 0.2, 0.75, 0, 0, 0, C.stone); k.roof(0.98, 0.6, 0.92, 0, 1.5 + walls * 0.2, 0, roof);
  } else {
    k.church(0, 0, gate, 0.78);
  }
  if (church && walls > 0) k.church(1.1, 0.5, gate, 0.6);
  k.cyl(0.035, 0.025, 1.9, 0.62, 0, -0.5, C.timber, 6); k.mark(k.flags, 0.62, 1.7, -0.5, { s: 0.85 });
  const clear = [[0, 0, 1.0]];
  const pa = gate + 2.4, px = Math.cos(pa) * 3.4, pz = Math.sin(pa) * 3.4;
  clear.push([px, pz, 1.25]);
  ringHouses(k, rnd, 9 + size * 5, walls > 0 ? r + 0.9 : 1.05, walls > 0 ? r + 2.2 : 3.4, gate, market * 0.3, clear);
  k.at(px, 0, pz, -pa, () => prop(k, resource, 1 + workshop * 0.25, rnd, biome));
  return k;
}

// ---- small villages out in the country
const LIVING = { farming: 'grain', mill: 'grain', herding: 'horses', logging: 'timber', mining: 'iron' };

// Where everything stands, so that the ruins lie exactly where the houses were.
function plots(seed, size) {
  const rnd = mulberry(seed), list = [], work = rnd() * 6.283, clear = [[Math.cos(work) * 1.45, Math.sin(work) * 1.45, 1.15]];
  if (size > 2) clear.push([0, 0, 0.75]);
  for (let tries = 0, n = 4 + size * 3; list.length < n && tries < 200; tries++) {
    const a = rnd() * 6.283, r = 0.35 + rnd() * (1.15 + size * 0.22), x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (clear.some((q) => Math.hypot(q[0] - x, q[1] - z) < q[2])) continue;
    clear.push([x, z, 0.58]);
    list.push({ x, z, ry: -a + (rnd() < 0.7 ? Math.PI / 2 : 0) + (rnd() - 0.5) * 0.6, s: 0.72 + rnd() * 0.26 });
  }
  return { list, work, rnd };
}

export function hamlet(seed, { kind, size }) {
  const k = new Kit(), { list, work, rnd } = plots(seed, size);
  for (const h of list) k.house(h.x, h.z, h.ry, h.s, rnd);
  if (size > 2) k.church(0, 0, work, 0.55);
  k.at(Math.cos(work) * 1.45, 0, Math.sin(work) * 1.45, -work, () => {
    if (kind !== 'fishing') { k.at(0, 0, 0, 0, () => prop(k, LIVING[kind], 0.72, rnd)); return; }
    // Nets on racks, and boats pulled up on the grass.
    for (let i = 0; i < 3; i++) {
      for (const e of [-0.3, 0.3]) k.box(0.04, 0.36, 0.04, -0.4 + i * 0.32, 0, e, C.timber);
      k.box(0.03, 0.03, 0.7, -0.4 + i * 0.32, 0.34, 0, C.timber);
      k.box(0.012, 0.24, 0.52, -0.4 + i * 0.32, 0.1, 0, [0.2, 0.17, 0.12]);
    }
    for (const e of [-1, 1]) k.add(new THREE.SphereGeometry(0.3, 10, 5, 0, 6.283, 0, Math.PI / 2), 0.55, 0, e * 0.36, C.timber.map((v) => v * 1.7), { s: [1.4, 0.5, 0.5], ry: e * 0.3 });
  });
  return k;
}

// What the fire leaves: stumps of walls, leaning beams, and the chimneys, which are stone.
export function ruins(seed, { size }) {
  const k = new Kit(), { list, rnd } = plots(seed, size), soot = [0.022, 0.019, 0.017];
  for (const h of list) k.at(h.x, 0, h.z, h.ry, () => {
    const w = 0.42 * h.s, d = 0.66 * h.s;
    for (const [x, z, ww, dd] of [[w / 2, 0, 0.05, d], [-w / 2, 0, 0.05, d], [0, d / 2, w, 0.05], [0, -d / 2, w, 0.05]]) if (rnd() < 0.8) k.box(ww, 0.06 + rnd() * 0.16, dd * (0.5 + rnd() * 0.5), x, -0.03, z, soot);
    for (let i = 0; i < 3; i++) k.box(0.035, 0.3 + rnd() * 0.24, 0.035, (rnd() - 0.5) * w, -0.03, (rnd() - 0.5) * d, soot, { rx: (rnd() - 0.5) * 1.3, rz: (rnd() - 0.5) * 1.3 });
    if (rnd() < 0.55) k.box(0.1, 0.34 + rnd() * 0.16, 0.1, w * 0.2, 0, d * 0.22, C.dark);
  });
  if (size > 2) { k.box(0.36, 0.3, 0.75, 0, 0, 0, C.dark); k.box(0.24, 0.75, 0.24, 0, 0, 0.45, C.dark); }
  return k;
}

// A horse and its rider, facing +x. White parts take the colour of the house.
export function riderGeometry() {
  const k = new Kit(), w = [1, 1, 1], horse = [0.1, 0.055, 0.03];
  k.box(0.3, 0.12, 0.1, 0, 0.15, 0, horse); k.box(0.07, 0.19, 0.065, 0.16, 0.21, 0, horse, { rz: -0.5 }); k.box(0.14, 0.06, 0.055, 0.25, 0.37, 0, horse, { rz: -0.4 });
  k.box(0.1, 0.03, 0.03, -0.19, 0.2, 0, horse, { rz: 0.7 });
  for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) k.box(0.028, 0.17, 0.028, a * 0.115, 0, b * 0.032, horse, { rz: a * 0.25 });
  k.box(0.2, 0.05, 0.115, 0, 0.225, 0, w); k.box(0.085, 0.17, 0.09, 0, 0.26, 0, w);
  k.add(new THREE.IcosahedronGeometry(0.045, 0), 0.005, 0.475, 0, C.steel);
  k.box(0.013, 0.3, 0.013, 0.07, 0.3, 0.075, C.timber);
  return mergeGeometries(k.parts);
}

function prop(k, kind, s, rnd) {
  if (kind === 'iron' || kind === 'silver') {
    const ore = kind === 'iron' ? [0.24, 0.12, 0.08] : [0.55, 0.56, 0.6];
    k.add(new THREE.DodecahedronGeometry(1.05 * s, 0), 0.5, 0.2, 0, C.dark, { s: [1, 0.85, 1.2], ry: 0.6 });
    k.add(new THREE.DodecahedronGeometry(0.75 * s, 0), 0.7, 0.3, 0.9, C.stone, { ry: 1.4 });
    k.box(0.12, 0.62, 0.1, -0.42, 0, 0.24, C.timber); k.box(0.12, 0.62, 0.1, -0.42, 0, -0.24, C.timber); k.box(0.16, 0.12, 0.72, -0.42, 0.6, 0, C.timber);
    k.box(0.1, 0.56, 0.4, -0.36, 0, 0, [0.005, 0.004, 0.004]);
    for (let i = 0; i < 3; i++) k.cone(0.24 + rnd() * 0.14, 0.3, -0.8 - rnd() * 0.5, -0.02, (i - 1) * 0.65, ore, 7);
    k.box(0.3, 0.16, 0.2, -0.85, 0.06, 0.05, C.timber); k.box(0.22, 0.08, 0.14, -0.85, 0.2, 0.05, ore);
  } else if (kind === 'timber') {
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3 - i; j++) k.add(new THREE.CylinderGeometry(0.11, 0.11, 1.15, 8), -0.3 + j * 0.23 + i * 0.115, 0.1 + i * 0.19, -0.1, C.timber.map((v) => v * 1.8), { rx: Math.PI / 2 });
    k.box(0.75, 0.42, 0.55, 0.75, 0, 0.35, C.timber); k.roof(0.62, 0.34, 0.95, 0.75, 0.42, 0.35, C.thatch, { ry: Math.PI / 2 });
    k.add(new THREE.CylinderGeometry(0.26, 0.26, 0.03, 16), 0.3, 0.28, 0.4, C.steel, { rz: Math.PI / 2 });
    for (let i = 0; i < 6; i++) k.cyl(0.07, 0.07, 0.1, -0.9 + rnd() * 0.5, 0, 0.5 + rnd() * 0.7, C.hay, 7);
  } else if (kind === 'salt') {
    for (let i = 0; i < 4; i++) { const x = (i % 2) * 0.85 - 0.4, z = (i >> 1) * 0.7 - 0.35; k.box(0.74, 0.07, 0.58, x, 0, z, C.dark); k.box(0.64, 0.05, 0.48, x, 0.03, z, i % 3 ? C.salt : [0.3, 0.42, 0.44]); }
    for (let i = 0; i < 4; i++) k.cone(0.16, 0.24, 1.05 + (i % 2) * 0.3, 0, -0.45 + i * 0.28, C.salt, 8);
  } else if (kind === 'horses') {
    for (let i = 0; i < 14; i++) { const a = (i / 14) * 6.283; k.box(0.04, 0.22, 0.04, Math.cos(a) * 0.95, 0, Math.sin(a) * 0.8, C.timber); k.box(0.42, 0.03, 0.02, Math.cos(a + 0.22) * 0.94, 0.14, Math.sin(a + 0.22) * 0.79, C.timber, { ry: -a - 0.22 + Math.PI / 2 }); }
    for (let i = 0; i < 5; i++) k.at((rnd() - 0.5) * 1.1, 0, (rnd() - 0.5) * 0.9, rnd() * 6.28, () => { const c = [[0.16, 0.08, 0.04], [0.3, 0.2, 0.12], [0.05, 0.04, 0.04], [0.5, 0.46, 0.4]][Math.floor(rnd() * 4)]; k.box(0.26, 0.1, 0.09, 0, 0.12, 0, c); k.box(0.06, 0.16, 0.06, 0.14, 0.18, 0, c, { rz: -0.5 }); k.box(0.12, 0.05, 0.05, 0.22, 0.3, 0, c, { rz: -0.4 }); for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) k.box(0.025, 0.13, 0.025, a * 0.1, 0, b * 0.03, c); });
    k.box(0.8, 0.4, 0.45, 1.3, 0, 0.3, C.timber); k.roof(0.6, 0.3, 0.9, 1.3, 0.4, 0.3, C.thatch, { ry: Math.PI / 2 });
  } else {
    windmill(k, 0, 0, 1.1);
    for (let i = 0; i < 5; i++) { const a = 1 + i * 0.75; k.cyl(0.17, 0.15, 0.2, Math.cos(a) * 0.95, 0, Math.sin(a) * 0.95, C.hay, 9); k.cone(0.2, 0.17, Math.cos(a) * 0.95, 0.2, Math.sin(a) * 0.95, C.hay, 9); }
  }
}
export function windmill(k, x, z, s) {
  k.cyl(0.36 * s, 0.24 * s, 1.1 * s, x, 0, z, C.plaster, 10); k.cone(0.32 * s, 0.4 * s, x, 1.1 * s, z, C.timber, 10);
  const v = new THREE.Vector3(x + 0.3 * s, 1.08 * s, z).applyMatrix4(k.base);
  const dir = new THREE.Vector3(1, 0, 0).transformDirection(k.base);
  (k.mills ??= []).push({ x: v.x, y: v.y, z: v.z, s, ry: Math.atan2(-dir.z, dir.x) });
}
export function sails() {
  const k = new Kit();
  for (let i = 0; i < 4; i++) k.at(0, 0, 0, 0, () => {
    const a = (i * Math.PI) / 2;
    k.add(new THREE.BoxGeometry(0.03, 0.95, 0.03), 0, Math.cos(a) * 0.47, Math.sin(a) * 0.47, C.timber, { rx: a });
    k.add(new THREE.BoxGeometry(0.012, 0.72, 0.2), 0.01, Math.cos(a) * 0.55 - Math.sin(a) * 0.1, Math.sin(a) * 0.55 + Math.cos(a) * 0.1, C.cloth, { rx: a });
  });
  return k.mesh();
}

// All crossings share a mesh. Tilt the deck between the two banks.
export function bridges(crossings) {
  const k = new Kit();
  for (const { x, z, angle, length, y0, y1 } of crossings) {
    const span = Math.hypot(length, y1 - y0), rz = Math.atan2(y1 - y0, length);
    k.at(x, (y0 + y1) / 2, z, -angle, () => {
      k.box(span + 0.18, 0.13, 0.84, 0, 0, 0, C.timber, { rz });
      for (const side of [-0.37, 0.37]) {
        k.box(span, 0.06, 0.06, 0, 0.34, side, C.timber, { rz });
        for (const t of [-0.45, 0, 0.45]) {
          k.box(0.08, 0.95, 0.08, t * length, t * (y1 - y0) - 0.56, side, C.timber);
        }
      }
    });
  }
  return k.mesh();
}

export function ship(color) {
  const k = new Kit();
  k.add(new THREE.SphereGeometry(0.5, 12, 6, 0, 6.283, Math.PI / 2, Math.PI / 2), 0, 0.17, 0, C.timber, { s: [1.35, 0.62, 0.46] });
  k.box(1.3, 0.04, 0.4, 0, 0.13, 0, C.timber.map((v) => v * 1.6)); k.box(0.3, 0.2, 0.36, -0.5, 0.13, 0, C.timber);
  k.cyl(0.028, 0.018, 1.25, 0.08, 0.1, 0, C.timber, 6);
  const g = new THREE.PlaneGeometry(0.85, 0.72, 8, 6), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, 0.17 * Math.cos(p.getX(i) * 3.2) * Math.cos(p.getY(i) * 3));
  g.computeVertexNormals();
  k.add(g, 0.08, 0.8, 0, color ? lin(color) : C.cloth, { ry: Math.PI / 2 });
  const b = g.clone().scale(-1, 1, 1); b.computeVertexNormals();
  k.add(b, 0.075, 0.8, 0, color ? lin(color) : C.cloth, { ry: Math.PI / 2 });
  return k.mesh();
}

export function camp(seed, color, facing) {
  const k = new Kit(), rnd = mulberry(seed), c = lin(color);
  for (let i = 0; i < 11; i++) {
    const a = facing + (rnd() - 0.5) * 2.2, r = rnd() * 1.9, x = Math.cos(a) * r, z = Math.sin(a) * r;
    const big = i === 0;
    k.cone(big ? 0.44 : 0.26, big ? 0.7 : 0.4, x, 0, z, i % 3 === 0 ? c : C.cloth, 8);
    if (big) { k.cyl(0.02, 0.02, 1.5, x, 0, z, C.timber, 5); k.mark(k.flags, x, 1.35, z, { s: 0.85 }); }
  }
  for (let i = 0; i < 3; i++) { const a = facing + 1.2 + i * 1.9; k.mark(k.smoke, Math.cos(a) * 1.1, 0.1, Math.sin(a) * 1.1, { dark: 0.5 }); k.add(new THREE.OctahedronGeometry(0.09), Math.cos(a) * 1.1, 0.08, Math.sin(a) * 1.1, null, { glow: true }); }
  // Trebuchet, aimed at the walls
  k.at(Math.cos(facing) * -1.7, 0, Math.sin(facing) * -1.7, -facing, () => {
    for (const e of [-0.2, 0.2]) { k.box(0.9, 0.06, 0.06, 0, 0, e, C.timber); k.box(0.06, 0.85, 0.06, -0.16, 0, e, C.timber, { rz: -0.32 }); k.box(0.06, 0.85, 0.06, 0.16, 0, e, C.timber, { rz: 0.32 }); }
    k.box(1.65, 0.06, 0.06, 0.2, 0.86, 0, C.timber, { rz: 0.62 }); k.box(0.28, 0.28, 0.28, -0.42, 0.36, 0, C.dark);
  });
  return k;
}

export function soldierGeometry() {
  const k = new Kit(), w = [1, 1, 1];
  k.box(0.1, 0.17, 0.075, 0, 0.07, 0, w); k.box(0.035, 0.09, 0.05, 0, 0, 0.025, C.dark); k.box(0.035, 0.09, 0.05, 0, 0, -0.03, C.dark);
  k.add(new THREE.IcosahedronGeometry(0.042, 0), 0, 0.29, 0, C.steel); k.box(0.012, 0.44, 0.012, 0.045, 0.05, 0.065, C.timber); k.cone(0.018, 0.06, 0.045, 0.49, 0.065, C.steel, 4);
  k.box(0.015, 0.13, 0.095, 0.062, 0.1, -0.01, w);
  return mergeGeometries(k.parts);
}

export function treeGeometry(conifer) {
  const k = new Kit(), leaf = (v) => [v, 0.6 + v * 0.4, 0], wood = [0.5, 0.1, 0];
  if (conifer) {
    k.cyl(0.05, 0.035, 0.3, 0, -0.1, 0, wood, 5);
    k.cone(0.36, 0.62, 0, 0.14, 0, leaf(0.25), 7); k.cone(0.28, 0.55, 0, 0.42, 0, leaf(0.55), 7, { ry: 0.5 }); k.cone(0.18, 0.5, 0, 0.72, 0, leaf(0.9), 6, { ry: 1 });
  } else {
    k.add(new THREE.CylinderGeometry(0.04, 0.055, 0.42, 5, 1, true), 0, 0.11, 0, wood);
    k.add(new THREE.IcosahedronGeometry(0.27, 1), 0, 0.56, 0, leaf(0.85), { s: [1, 0.9, 1] });
    k.add(new THREE.IcosahedronGeometry(0.22, 0), 0.2, 0.42, 0.1, leaf(0.4)); k.add(new THREE.IcosahedronGeometry(0.21, 0), -0.17, 0.45, -0.13, leaf(0.5));
  }
  const g = mergeGeometries(k.parts);
  g.setAttribute('color', g.attributes.color);
  return g;
}

const flagGeo = new THREE.PlaneGeometry(1, 0.62, 14, 4).translate(0.5, 0, 0);
const flagCache = new Map();
export function flag(color, emblem) {
  const key = color + emblem;
  if (!flagCache.has(key)) {
    const c = document.createElement('canvas'); c.width = 320; c.height = 200;
    const g = c.getContext('2d');
    g.fillStyle = color; g.fillRect(0, 0, 320, 200);
    g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(0, 0, 320, 16); g.fillRect(0, 184, 320, 16);
    g.fillStyle = '#e9d9b0'; g.fillRect(0, 16, 320, 5); g.fillRect(0, 179, 320, 5);
    if (emblem != null) { g.translate(90, 30); g.scale(1.4, 1.4); g.fillStyle = '#f4ead2'; g.fill(new Path2D(EMBLEMS[emblem].d), 'evenodd'); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    flagCache.set(key, flagMaterial(t));
  }
  const m = new THREE.Mesh(flagGeo, flagCache.get(key));
  m.castShadow = false;
  return m;
}

export function candle(h) {
  const k = new Kit(), wax = [0.72, 0.6, 0.4];
  k.cyl(3.4, 3.8, 0.5, 0, 0, 0, [0.3, 0.19, 0.07], 28); k.cyl(3.9, 3.9, 0.35, 0, 0.5, 0, [0.38, 0.24, 0.09], 28);
  k.cyl(1.75, 1.6, h, 0, 0.6, 0, wax, 22); k.cyl(1.6, 1.25, 0.35, 0, h + 0.6, 0, wax, 22);
  for (let i = 0; i < 6; i++) { const a = i * 1.1 + 0.4; k.cyl(0.32, 0.2, h * (0.25 + (i % 3) * 0.2), Math.cos(a) * 1.62, h * (0.72 - (i % 3) * 0.2), Math.sin(a) * 1.62, wax, 7); }
  k.cyl(0.09, 0.07, 0.8, 0, h + 0.9, 0, C.dark, 5);
  return k.mesh();
}
