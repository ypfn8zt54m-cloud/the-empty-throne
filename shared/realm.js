// The atlas's seat selection and region assignment operate on the actual dry
// borders of the 3D board. The same layout drives marching, picking and roads.
import { mulberry } from './noise.js';
import { GW, N, terrain, xOf, zOf } from './geography.js';
import { worldFrom } from './land.js';
import { drainage, spread, routes, WIDE } from './paths.js';
import { settle } from './villages.js';

const COUNT = { 2: 11, 3: 13, 4: 15, 5: 18 };

const span = (list) => Math.max(...list) - Math.min(...list);

// The one that scores best. Each is scored once, so the score may roll dice.
const most = (list, score) => list.map((x) => [x, score(x)]).reduce((a, b) => (b[1] > a[1] ? b : a))[0];

function shuffle(list, r) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}

// Marches between all territories.
function hops(P) {
  return P.map((start) => {
    const d = new Array(P.length).fill(99), queue = [start.id];
    d[start.id] = 0;
    for (const c of queue) for (const a of P[c].adj) if (d[a] === 99) { d[a] = d[c] + 1; queue.push(a); }
    return d;
  });
}

// Every way to pick n of these, no two of them neighbours.
function* choose(list, n, D, from = 0, got = []) {
  if (got.length === n) { yield got; return; }
  for (let i = from; i <= list.length - (n - got.length); i++) {
    if (got.every((g) => D[g][list[i]] > 1)) yield* choose(list, n, D, i + 1, [...got, list[i]]);
  }
}

// Starting-position weights carried over from the atlas's computer-lord simulations.
// Regions are not equally strong. A good place is far from the other lords, shares no neighbours with them, has little
// land beyond its neighbours for others to come through, more than one way to the capital, and grain next door.
const STRENGTH = { highlands: -0.33, deepwood: -0.13, coast: 0, riverlands: 0.15, marches: 0.32 };
const FAR = 0.28, SHARED = -0.14, BEYOND = -0.1, WAY = 0.09, GRAIN = 0.14;
const EVEN = 0.3; // the most that the luckiest home may have over the unluckiest

// How good the place of each home is, whatever its region. Grain counts once it is known where it grows.
function places(P, D, capital, homes) {
  return homes.map((h) => {
    const others = homes.filter((o) => o !== h), wild = P.filter((p) => p.id !== capital && !homes.includes(p.id));
    const near = wild.filter((p) => D[h][p.id] === 1);
    return FAR * others.reduce((sum, o) => sum + D[h][o], 0) / others.length
      + SHARED * near.filter((p) => others.some((o) => D[o][p.id] === 1)).length
      + BEYOND * wild.filter((p) => D[h][p.id] === 2).length
      + WAY * near.filter((p) => D[capital][p.id] === 1).length
      + GRAIN * near.filter((p) => p.resource === 'grain').length;
  });
}

// The most even result when the weakest region gets the best place, and so on.
const HANDS = [[]];
for (const s of Object.values(STRENGTH).sort((a, b) => b - a)) HANDS.push(...HANDS.map((hand) => [...hand, s]));
function evenness(place) {
  const sorted = [...place].sort((a, b) => a - b);
  return Math.min(...HANDS.filter((hand) => hand.length === place.length).map((hand) => span(sorted.map((x, i) => x + hand[i]))));
}

// Does this division treat every lord alike? `why` says what is wrong with it.
//   gap    marches between the two closest homes
//   free   neighbours of each home that nobody holds yet
//   reach  territories each lord can get to before anybody else. Ties are shared
function judge(P, D, capital, homes) {
  const n = homes.length, reach = homes.map(() => 0);
  let gap = 99;
  homes.forEach((h, i) => { for (const other of homes.slice(i + 1)) gap = Math.min(gap, D[h][other]); });
  const free = homes.map((h) => P[h].adj.filter((a) => a !== capital && !homes.includes(a)).length);
  for (const v of P) {
    if (v.id === capital || homes.includes(v.id)) continue;
    const away = homes.map((h) => D[h][v.id]), first = Math.min(...away), tied = away.filter((d) => d === first).length;
    away.forEach((d, i) => { if (d === first) reach[i] += 1 / tied; });
  }
  const why = [
    span(reach) > 2.5 && 'land within reach',
    (span(free) > 2 || Math.min(...free) < 2) && 'free neighbours',
    gap < (n < 3 ? 3 : 2) && 'homes too close',
    P[capital].adj.length < (n < 4 ? 3 : 4) && 'capital too closed',
    Math.max(...D.flat()) > 7 && 'too long',
  ].filter(Boolean);
  return { gap, free, reach, why };
}

// The same judgement for a finished land, where the capital comes first and the homes after it.
// `luck` is how the homes differ once their regions are known.
export function fairness(P) {
  const homes = P.filter((p) => p.kind === 'home').map((p) => p.id), D = hops(P), fair = judge(P, D, 0, homes);
  const luck = places(P, D, 0, homes).map((x, i) => x + STRENGTH[P[homes[i]].biome]);
  if (span(luck) > EVEN) fair.why.push('strong and weak homes');
  return { ...fair, luck };
}

// Finds the capital and homes that treat everybody alike.
function seat(P, n) {
  const D = hops(P), all = P.map((p) => p.id);
  if (D[0].includes(99)) return null; // some land cannot be reached
  let best = null;
  for (const c of all) {
    const doors = P[c].adj.length;
    if (doors < 3 || P[c].room < 13 || P[c].radius < 10.3) continue;
    // Every home is two marches from the capital, or the nearest lord wins too often.
    const list = all.filter((i) => D[c][i] === 2 && P[i].adj.length >= 2 && P[i].room >= 11);
    if (list.length < n || list.length > 15) continue;
    for (const homes of choose(list, n, D)) {
      const uneven = evenness(places(P, D, c, homes));
      if (best && 20 - uneven * 10 <= best.score) continue; // cannot win any more, so skip the slow part
      const fair = judge(P, D, c, homes), size = homes.map((h) => P[h].size);
      if (uneven > EVEN) fair.why.push('strong and weak homes');
      const score = 10 - uneven * 10 - span(fair.reach) * 0.8 - span(fair.free) * 0.8 + Math.min(fair.gap, 3) * 1.6
        + Math.min(...fair.free) * 0.5 - (span(size) / Math.max(...size)) * 1.5 + Math.min(doors, 5) * 0.25 - fair.why.length * 4;
      if (!best || score > best.score) best = { score, ok: !fair.why.length, order: [c, ...homes, ...all.filter((i) => i !== c && !homes.includes(i))] };
    }
  }
  return best;
}

// ---------------------------------------------------------------- regions and names

const NAMES = {
  highlands: ['Carrowmoor', 'Grimfell', 'Stonewake', 'Harrowcrag', 'Dunmarrow', 'Ironhythe', 'Coldtarn', 'Skerrow', 'Wolfscar', 'Tarnhelm', 'Bleakrigg', 'Cairnhold'],
  riverlands: ['Amberford', 'Willowmere', 'Larkwater', 'Goldenlea', 'Sallowbridge', 'Merrowfield', 'Harvestholt', 'Osierham', 'Swanreach', 'Eelbrook', 'Barrowlea', 'Mallowford'],
  coast: ['Saltmere', 'Gullhaven', 'Wrackport', 'Tidewick', 'Pellharbour', 'Brineholm', 'Lanternquay', 'Kelpstrand', 'Sealwick', 'Grayshoal', 'Anchorfast', 'Mewstone'],
  deepwood: ['Thornholt', 'Ravenshade', 'Elderwyke', 'Mosswarden', 'Hollowoak', 'Briarfen', 'Duskhollow', 'Yewbarrow', 'Hartswood', 'Fernhelm', 'Crowsholt', 'Lindenmark'],
  marches: ['Redmarch', 'Spurhold', 'Windhallow', 'Horsefell', 'Banneret', 'Wardenreach', 'Ashsteppe', 'Lancefield', 'Bridlemoor', 'Greywarden', 'Saddlecombe', 'Hoofprint'],
};
const GOOD = { highlands: 'iron', riverlands: 'grain', coast: 'salt', deepwood: 'timber', marches: 'horses' };

// Gives each land the region that suits it: iron where it is high, salt by the sea.
function nameRegions(P, n, r) {
  const top = (k) => Math.max(...P.map((p) => p[k] / p.size)) || 1, tops = { high: top('high'), shore: top('shore'), wet: top('wet') };
  const share = (p, k) => p[k] / p.size / tops[k];
  const fit = {
    highlands: (p) => share(p, 'high') * 1.7 - 0.5,
    coast: (p) => (p.shore ? 0.25 : -3) + share(p, 'shore') * 1.2,
    riverlands: (p) => 0.25 + share(p, 'wet') * 0.9 - share(p, 'high') * 0.5,
    deepwood: () => 0.35 + r() * 0.5,
    marches: (p) => 0.3 + r() * 0.5 - share(p, 'wet') * 0.3,
  };
  const kinds = Object.keys(fit), homes = P.filter((p) => p.kind === 'home'), wild = P.filter((p) => p.kind === 'wild');

  // Every lord gets a different region: the way that suits the ground best, among those that are fair.
  const place = places(P, hops(P), 0, homes.map((p) => p.id));
  const suits = homes.map((p) => Object.fromEntries(kinds.map((k) => [k, fit[k](p) + r() * 0.35])));
  let best = null;
  const deal = (used) => {
    if (used.length < n) { for (const k of kinds) if (!used.includes(k)) deal([...used, k]); return; }
    const uneven = span(place.map((x, i) => x + STRENGTH[used[i]]));
    const score = used.reduce((sum, k, i) => sum + suits[i][k], 0) - (uneven > EVEN ? 100 * uneven : 0);
    if (!best || score > best.score) best = { score, used };
  };
  deal([]);
  const names = Object.fromEntries(Object.entries(NAMES).map(([k, list]) => [k, shuffle(list, r)]));
  homes.forEach((p, i) => { p.biome = best.used[i]; });
  P[0].biome = 'riverlands';

  // What nobody starts with must lie somewhere. The coast picks first, because not every land has one.
  const missing = kinds.filter((k) => !best.used.includes(k)).sort((a, b) => (b === 'coast') - (a === 'coast'));
  for (const k of missing) most(wild.filter((q) => !q.biome), fit[k]).biome = k;
  for (const p of wild) p.biome ??= most(kinds, (k) => fit[k](p) + r() * 0.6);

  let mines = 0;
  for (const p of P) {
    p.name = p.id ? names[p.biome].pop() ?? 'Farhold ' + p.id : 'Kingsrest';
    p.resource = p.id ? GOOD[p.biome] : null;
    // Every second mine gives silver, as long as there is iron elsewhere.
    const spare = P.filter((q) => q.resource === 'iron').length > 1;
    if (p.kind === 'wild' && p.biome === 'highlands' && mines++ % 2 === 0 && spare) p.resource = 'silver';
  }
}

// Pick separated lowland sites. Favour enough room for a siege, but allow
// smaller settlements to use a peninsula that cannot accommodate a castle.
function scatter({ land, room, E }, count, r) {
  const candidates = land.filter((c) => room[c] >= 8 && !(xOf(c) % 2 || zOf(c) % 2));
  const near = new Float32Array(N).fill(Infinity);
  const sites = [];
  while (sites.length < count) {
    const last = sites.at(-1);
    let best = -Infinity, site;
    for (const c of candidates) {
      if (last != null) {
        const dx = xOf(c) - xOf(last), dz = zOf(c) - zOf(last);
        near[c] = Math.min(near[c], dx * dx + dz * dz);
        if (near[c] < 17 ** 2) continue;
      }
      const score = Math.min(60, Math.sqrt(near[c])) * (0.83 + r() * 0.34)
        - Math.max(0, 14 - room[c]) * 2.2 - Math.max(0, E[c] - 0.35) * 30;
      if (score > best) { site = c; best = score; }
    }
    if (site == null) return null;
    sites.push(site);
  }
  return sites;
}

function survey(ground, sites, n) {
  // Reserve the largest foundation that fits each site before routing water.
  const reserved = new Uint8Array(N);
  const radii = sites.map((c) => Math.min(11, ground.room[c] - 1,
    ...sites.filter((d) => d !== c).map((d) => 0.5 * Math.hypot(xOf(c) - xOf(d), zOf(c) - zOf(d)))));
  for (const [id, c] of sites.entries()) {
    const radius = radii[id];
    for (let j = -11; j <= 11; j++) for (let i = -11; i <= 11; i++) {
      if (i * i + j * j <= radius * radius) reserved[c + j * GW + i] = id + 1;
    }
  }
  const { rivers, flow } = drainage(ground, reserved);
  const { own, from, dist } = spread(sites, ground, flow, reserved);
  const P = sites.map((c, id) => ({
    id, x: xOf(c), z: zOf(c), room: ground.room[c], radius: radii[id], size: 0, high: 0, shore: 0, wet: 0, adj: [],
  }));
  const contacts = new Map();
  for (const c of ground.land) {
    const p = P[own[c]];
    if (!p) return null;
    p.size++; p.high += ground.E[c];
    if (ground.room[c] <= 3) p.shore++;
    if (flow[c] >= WIDE) p.wet++;
    for (const d of [c + 1, c + GW]) {
      if (own[d] < 0 || own[d] === p.id) continue;
      const [left, right] = p.id < own[d] ? [c, d] : [d, c];
      const a = own[left], b = own[right], key = a * P.length + b;
      if (!contacts.has(key)) contacts.set(key, { a, b, length: 0, cost: Infinity });
      const edge = contacts.get(key);
      edge.length++;
      const cost = dist[left] + dist[right] + 12 * Math.abs(ground.E[left] - ground.E[right]);
      if (cost < edge.cost) Object.assign(edge, { left, right, cost });
    }
  }
  // Ignore tiny corner contacts. Both sides of every accepted border have
  // a route to their own seat, so no third province is needed to march.
  const borders = [...contacts.values()].filter((b) => b.length >= 4);
  for (const { a, b } of borders) { P[a].adj.push(b); P[b].adj.push(a); }
  const seats = seat(P, n);
  if (!seats) return null;
  return { P, seats, borders, own, from, rivers };
}

// Fill beaches first, then extend ownership through the sea to decorative
// islands. These extra cells never create marching links.
function fillOwnership(own, place, main) {
  const queue = [];
  for (let c = 0; c < N; c++) if (own[c] >= 0) {
    own[c] = place[own[c]];
    queue.push(c);
  }
  for (const inland of [true, false]) for (const c of queue) {
    for (const d of [c - 1, c + 1, c - GW, c + GW]) {
      if (own[d] !== -1 || (inland && !main[d]) || Math.abs(xOf(c) - xOf(d)) > 1) continue;
      own[d] = own[c]; queue.push(d);
    }
  }
  return Uint8Array.from(own);
}

function finish(seed, n, ground, plan, r) {
  const { P, seats, borders, own, from, rivers } = plan;
  const place = [];
  seats.order.forEach((old, id) => { place[old] = id; });
  const provinces = seats.order.map((old, id) => ({
    ...P[old], id, adj: P[old].adj.map((a) => place[a]).sort((a, b) => a - b),
    kind: id === 0 ? 'capital' : id <= n ? 'home' : 'wild',
    homeOf: id > 0 && id <= n ? id - 1 : null,
  }));
  nameRegions(provinces, n, r);
  const roads = routes(borders, from, place, own);
  const { L, E, main, lake, shape } = ground;
  const land = { seed, n, shape, provinces, rivers, roads }, grids = { L, E, main, lake, own: fillOwnership(own, place, main) };
  return worldFrom({ ...land, villages: settle(land, grids, from) }, grids);
}

export function makeWorld(seed, n, shape) {
  for (let attempt = 0; attempt < 10; attempt++) {
    const ground = terrain(seed, n, shape, attempt);
    const r = mulberry(seed ^ (attempt * 7919) ^ 0x1fe2);
    let best = null;
    for (let i = 0; i < 6; i++) {
      const sites = scatter(ground, COUNT[n], r);
      if (!sites) continue;
      const plan = survey(ground, sites, n);
      if (plan?.seats.ok) return finish(seed, n, ground, plan, r);
      if (plan && (!best || plan.seats.score > best.seats.score)) best = plan;
    }
    if (best) return finish(seed, n, ground, best, r);
  }
  throw new Error('Could not find connected provinces with suitable homes.');
}
