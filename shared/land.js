// The land as data. The server grows it once (engine/realm.js) and every screen reads the same copy.
// It holds only what anybody can see on the big screen.

export const W = 1600, H = 900; // the board, in map units
export const GW = 400, GH = 225, CELL = W / GW; // the grid laid over it, row by row
export const cellOf = (x, y) => Math.max(0, Math.min(GH - 1, (y / CELL) | 0)) * GW + Math.max(0, Math.min(GW - 1, (x / CELL) | 0));

// A queue that always hands back the smallest key first.
export class Heap {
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

const pack = (a) => { let s = ''; for (let i = 0; i < a.length; i += 8192) s += String.fromCharCode(...a.subarray(i, i + 8192)); return btoa(s); };
const unpack = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const MAIN = 64, LAKE = 32;

// Three bytes for each cell: distance from the coast, height, and whose territory it is.
export function packLand(w) {
  const N = GW * GH, coast = new Uint8Array(N), high = new Uint8Array(N), own = new Uint8Array(N);
  for (let k = 0; k < N; k++) {
    const d = w.L[k];
    coast[k] = 128 + Math.max(-127, Math.min(127, d > 0 ? Math.ceil(d) : Math.floor(d)));
    high[k] = Math.round(Math.max(0, w.E[k]) * 255);
    own[k] = Math.max(0, w.own[k]) + (w.main[k] ? MAIN : 0) + (w.lake[k] ? LAKE : 0);
  }
  const short = (v) => Math.round(v * 10) / 10;
  return {
    v: 1, seed: w.seed, n: w.n, shape: w.shape, title: w.title,
    provinces: w.provinces.map(({ id, name, kind, homeOf, biome, resource, adj, x, y }) => ({ id, name, kind, homeOf, biome, resource, adj, x, y })),
    villages: w.villages.map(({ x, y, province, kind, size, name }) => ({ x, y, province, kind, size, name })),
    rivers: w.rivers.map((r) => r.map(([x, y, f]) => [short(x), short(y), Math.round(f)])),
    roads: w.roads, tracks: w.tracks,
    coast: pack(coast), high: pack(high), own: pack(own),
  };
}

// L: about how far from the coast, above 0 on land. E: height, 0 to 1. main: the big land, not the islets.
export function unpackLand(d) {
  const N = GW * GH, coast = unpack(d.coast), high = unpack(d.high), mix = unpack(d.own);
  const L = new Float32Array(N), E = new Float32Array(N), own = new Uint8Array(N), main = new Uint8Array(N), lake = new Uint8Array(N);
  for (let k = 0; k < N; k++) {
    L[k] = coast[k] - 128; E[k] = high[k] / 255;
    own[k] = mix[k] & 31; main[k] = mix[k] & MAIN ? 1 : 0; lake[k] = mix[k] & LAKE ? 1 : 0;
  }
  return { ...d, L, E, own, main, lake };
}
