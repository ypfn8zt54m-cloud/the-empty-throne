// World layout. Used by both the server (rules) and the browser (3D map),
// so the same seed always gives the same land.

export function mulberry(seed) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeNoise(seed) {
  const r = mulberry(seed);
  const perm = new Uint8Array(512);
  const p = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [p[i], p[j]] = [p[j], p[i]];
  }
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
  const G = Array.from({ length: 32 }, (_, i) => {
    const a = (i / 32) * Math.PI * 2;
    return [Math.cos(a), Math.sin(a)];
  });
  const f = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  // Gradient noise, about -1..1
  return (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const X = xi & 255, Y = yi & 255;
    const g = (ix, iy, dx, dy) => {
      const v = G[perm[perm[(X + ix) & 255] + ((Y + iy) & 255)] & 31];
      return v[0] * dx + v[1] * dy;
    };
    const u = f(xf), v = f(yf);
    const a = g(0, 0, xf, yf), b = g(1, 0, xf - 1, yf);
    const c = g(0, 1, xf, yf - 1), d = g(1, 1, xf - 1, yf - 1);
    return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 1.5;
  };
}

export const REGIONS = {
  highlands: { label: 'The Highlands', resource: 'iron', strong: 'Iron, and hard to invade', weak: 'Barely any food' },
  riverlands: { label: 'The Riverlands', resource: 'grain', strong: 'Huge harvests, many people', weak: 'Open on all sides' },
  coast: { label: 'The Coast', resource: 'salt', strong: 'Trade, ships and gold', weak: 'Small army' },
  deepwood: { label: 'The Deepwood', resource: 'timber', strong: 'Timber, archers and ambushes', weak: 'Poor' },
  marches: { label: 'The Marches', resource: 'horses', strong: 'Cavalry and hardened soldiers', weak: 'Unruly people' },
};

const NAMES = {
  highlands: ['Carrowmoor', 'Grimfell', 'Stonewake', 'Harrowcrag', 'Dunmarrow', 'Ironhythe', 'Coldtarn'],
  riverlands: ['Amberford', 'Willowmere', 'Larkwater', 'Goldenlea', 'Sallowbridge', 'Merrowfield', 'Harvestholt'],
  coast: ['Saltmere', 'Gullhaven', 'Wrackport', 'Tidewick', 'Pellharbour', 'Brineholm', 'Lanternquay'],
  deepwood: ['Thornholt', 'Ravenshade', 'Elderwyke', 'Mosswarden', 'Hollowoak', 'Briarfen', 'Duskhollow'],
  marches: ['Redmarch', 'Spurhold', 'Windhallow', 'Horsefell', 'Banneret', 'Wardenreach', 'Ashsteppe'],
};

const BIOME_FOR = { iron: 'highlands', silver: 'highlands', grain: 'riverlands', salt: 'coast', timber: 'deepwood', horses: 'marches' };

export const BOARD = 100; // half-width of the board
const OUTER = { 2: 6, 3: 9, 4: 8, 5: 10 };
const INNER = { 2: 4, 3: 3, 4: 4, 5: 5 };

export function makeWorld(seed, n) {
  const r = mulberry(seed);
  const shuffle = (a) => {
    a = [...a];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  const regions = shuffle(Object.keys(REGIONS)).slice(0, n);
  const names = Object.fromEntries(Object.entries(NAMES).map(([k, v]) => [k, shuffle(v)]));
  const turn0 = r() * Math.PI * 2;
  const outer = OUTER[n], inner = INNER[n];
  const P = [];
  P.push({ kind: 'capital', biome: 'riverlands', resource: null, name: 'Kingsrest', x: 0, z: 0 });

  // Resources nobody starts with go to contested land first.
  const have = new Set(regions.map((k) => REGIONS[k].resource));
  const missing = ['iron', 'grain', 'salt', 'timber', 'horses'].filter((x) => !have.has(x));
  const wildOuter = outer - n;
  const need = shuffle([...missing, 'silver', 'iron', 'salt', 'grain', 'silver', 'timber', 'horses', 'grain'])
    .sort((a, b) => (missing.includes(b) ? 1 : 0) - (missing.includes(a) ? 1 : 0))
    .slice(0, wildOuter + inner)
    .sort((a, b) => (b === 'salt' ? 1 : 0) - (a === 'salt' ? 1 : 0)); // salt must touch the sea
  while (need.length < wildOuter + inner) need.push('grain');
  const outerRes = shuffle(need.slice(0, wildOuter));
  const innerRes = shuffle(need.slice(wildOuter)).map((x) => (x === 'salt' ? 'silver' : x));

  let h = 0;
  for (let i = 0; i < outer; i++) {
    const isHome = i % (outer / n) === 0;
    const a = turn0 + (i / outer) * Math.PI * 2 + (isHome ? 0 : (r() - 0.5) * 0.12);
    const rad = isHome ? 63 : 60 + r() * 7;
    const base = { x: Math.cos(a) * rad, z: Math.sin(a) * rad };
    if (isHome) {
      const region = regions[h];
      P.push({ kind: 'home', homeOf: h++, biome: region, resource: REGIONS[region].resource, name: names[region].pop(), ...base });
    } else {
      const res = outerRes.pop();
      const biome = BIOME_FOR[res];
      P.push({ kind: 'wild', biome, resource: res, name: names[biome].pop(), ...base });
    }
  }
  for (let i = 0; i < inner; i++) {
    const a = turn0 + (i / inner) * Math.PI * 2 + (r() - 0.5) * 0.15;
    const res = innerRes.pop();
    const biome = BIOME_FOR[res];
    P.push({ kind: 'wild', inner: true, biome, resource: res, name: names[biome].pop(), x: Math.cos(a) * 33, z: Math.sin(a) * 33 });
  }
  P.forEach((p, i) => { p.id = i; p.adj = []; });

  const world = { seed, n, provinces: P, regions };
  world.locate = makeLocator(world);

  // Neighbours are provinces that share a border on the finished map.
  const G = 120, cells = new Int16Array(G * G), touch = {};
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
    const x = (i / (G - 1) - 0.5) * 180, z = (j / (G - 1) - 0.5) * 180;
    cells[j * G + i] = Math.hypot(x, z) < 82 ? world.locate(x, z).id : -1;
  }
  for (let j = 0; j < G - 1; j++) for (let i = 0; i < G - 1; i++) {
    const a = cells[j * G + i];
    for (const b of [cells[j * G + i + 1], cells[(j + 1) * G + i]]) {
      if (a < 0 || b < 0 || a === b) continue;
      const k = Math.min(a, b) + '-' + Math.max(a, b);
      touch[k] = (touch[k] || 0) + 1;
    }
  }
  for (const [k, c] of Object.entries(touch)) {
    if (c < 4) continue;
    const [a, b] = k.split('-').map(Number);
    P[a].adj.push(b);
    P[b].adj.push(a);
  }
  return world;
}

function makeLocator(world) {
  const nz = makeNoise(world.seed ^ 0x51ab);
  const P = world.provinces;
  // Returns the province at a point and how far the nearest border is.
  return (x, z) => {
    const wx = x + nz(x * 0.045, z * 0.045) * 6 + nz(x * 0.16 + 40, z * 0.16) * 1.6;
    const wz = z + nz(x * 0.045 + 90, z * 0.045 + 7) * 6 + nz(x * 0.16, z * 0.16 + 70) * 1.6;
    let d1 = 1e9, d2 = 1e9, id = 0;
    for (const p of P) {
      const d = Math.hypot(p.x - wx, p.z - wz) - (p.kind === 'capital' ? 3 : 0);
      if (d < d1) { d2 = d1; d1 = d; id = p.id; } else if (d < d2) d2 = d;
    }
    return { id, edge: (d2 - d1) / 2 };
  };
}

export function findPath(provinces, from, to) {
  const prev = { [from]: null };
  const q = [from];
  while (q.length) {
    const c = q.shift();
    if (c === to) break;
    for (const a of provinces[c].adj) if (!(a in prev)) { prev[a] = c; q.push(a); }
  }
  if (!(to in prev)) return null;
  const path = [];
  for (let c = to; c !== from; c = prev[c]) path.unshift(c);
  return path;
}

export const SEASONS = ['Spring', 'Summer', 'Autumn', 'Winter'];
export const GOODS = ['gold', 'grain', 'iron', 'timber', 'salt', 'horses'];
