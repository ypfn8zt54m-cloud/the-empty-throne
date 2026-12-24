import { GW, N, xOf, zOf, cell, sample } from './geography.js';

// A queue that always hands back the smallest key first.
class Heap {
  constructor() { this.k = []; this.v = []; }
  get size() { return this.k.length; }
  push(k, v) {
    let i = this.k.length;
    this.k.push(k); this.v.push(v);
    while (i) {
      const p = (i - 1) >> 1;
      if (this.k[p] <= k) break;
      this.k[i] = this.k[p]; this.v[i] = this.v[p]; i = p;
    }
    this.k[i] = k; this.v[i] = v;
  }
  pop() {
    const top = this.v[0];
    this.top = this.k[0]; // the key that belonged to it
    const k = this.k.pop(), v = this.v.pop(), n = this.k.length;
    if (n) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= n) break;
        if (c + 1 < n && this.k[c + 1] < this.k[c]) c++;
        if (this.k[c] >= k) break;
        this.k[i] = this.k[c]; this.v[i] = this.v[c]; i = c;
      }
      this.k[i] = k; this.v[i] = v;
    }
    return top;
  }
}

// Flood from every shoreline, including lakes. A raised spill level resolves
// depressions without cycles. Keep castle foundations out of the drainage graph.
const STREAM = 85;
export const WIDE = 210;
export function drainage({ L, E }, blocked) {
  const level = E.slice(), down = new Int32Array(N).fill(-1), seen = blocked.slice();
  const order = [], heap = new Heap(), flow = new Float32Array(N);
  for (let c = 0; c < N; c++) {
    if (L[c] > 0) continue;
    seen[c] = 1;
    if (L[c - 1] > 0 || L[c + 1] > 0 || L[c - GW] > 0 || L[c + GW] > 0) heap.push(0, c);
  }
  while (heap.size) {
    const c = heap.pop();
    if (L[c] > 0) order.push(c);
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const d = c + j * GW + i;
      if (seen[d]) continue;
      seen[d] = 1;
      down[d] = c;
      level[d] = Math.max(E[d] + (i && j ? 0.0005 : 0), level[c] + 0.0004);
      heap.push(level[d], d);
    }
  }
  const fed = new Uint8Array(N);
  for (let i = order.length - 1; i >= 0; i--) {
    const c = order[i];
    flow[c] += 0.6 + E[c] * 1.7;
    flow[down[c]] += flow[c];
    if (flow[c] >= STREAM) fed[down[c]] = 1;
  }
  // Trace each reach just once. All tributaries use the same confluence point.
  const rivers = [], taken = new Uint8Array(N);
  for (const spring of order) {
    if (fed[spring] || flow[spring] < STREAM) continue;
    const line = [];
    for (let c = spring; ; c = down[c]) {
      line.push([xOf(c), zOf(c), flow[c]]);
      if (taken[c] || L[c] <= 0) break;
      taken[c] = 1;
    }
    rivers.push(line);
  }
  // Round stair steps without moving springs, river mouths or confluences.
  const joints = new Set(rivers.map((line) => cell(...line.at(-1))));
  for (const line of rivers) {
    for (let pass = 0; pass < 3; pass++) for (let i = 1; i < line.length - 1; i++) {
      const [x, z, water] = line[i];
      if (joints.has(cell(x, z))) continue;
      const u = (line[i - 1][0] + 2 * x + line[i + 1][0]) / 4;
      const v = (line[i - 1][1] + 2 * z + line[i + 1][1]) / 4;
      if (sample(L, u, v) > 0 && !blocked[cell(u, v)]) line[i] = [u, v, water];
    }
  }
  return { rivers, flow };
}

// Grow territories simultaneously along the cheapest overland routes. The
// predecessor tree gives each cell an unbroken road home through its province.
export function spread(sites, { land, E, rough }, flow, reserved) {
  const own = new Int16Array(N).fill(-1), from = new Int32Array(N).fill(-1);
  const dist = new Float64Array(N).fill(Infinity), price = new Float32Array(N);
  const heap = new Heap();
  for (const c of land) {
    const crossing = flow[c] >= WIDE ? 6 : flow[c] >= STREAM ? 3 : 0;
    price[c] = rough[c] + (reserved[c] ? 0 : 10 * Math.max(0, E[c] - 0.38) + crossing);
  }
  sites.forEach((c, i) => { own[c] = i; dist[c] = 0; heap.push(0, c); });
  while (heap.size) {
    const c = heap.pop();
    if (heap.top > dist[c]) continue;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const d = c + j * GW + i;
      if (!price[d] || d === c || (reserved[d] && reserved[d] !== own[c] + 1)) continue;
      if (i && j && (!price[c + i] || !price[c + j * GW])) continue;
      const slope = reserved[d] ? 0 : Math.abs(E[c] - E[d]);
      const cost = dist[c] + (i && j ? Math.SQRT2 : 1) * (price[d] + 70 * slope * slope);
      if (cost >= dist[d]) continue;
      dist[d] = cost; own[d] = own[c]; from[d] = c;
      heap.push(cost, d);
    }
  }
  return { own, from, dist };
}

// Keep endpoints (town centres and both sides of the crossing) fixed. A
// smoothed point must still belong to the same walkable province.
export function routes(borders, from, place, own) {
  const trace = (c) => {
    const points = [], province = own[c];
    for (; c >= 0; c = from[c]) points.push([xOf(c), zOf(c)]);
    for (let pass = 0; pass < 5; pass++) {
      for (let i = 1; i < points.length - 1; i++) {
        const mid = points[i].map((v, j) => (points[i - 1][j] + v * 2 + points[i + 1][j]) / 4);
        if (own[cell(...mid)] === province) points[i] = mid;
      }
    }
    return points;
  };
  return borders.map(({ a, b, left, right }) => ({
    a: place[a], b: place[b],
    points: [...trace(left).reverse(), ...trace(right)],
  }));
}
