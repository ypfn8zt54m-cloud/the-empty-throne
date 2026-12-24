// Both clients and the engine generate the same realm from the public seed.
export { mulberry, makeNoise } from './noise.js';
export { BOARD } from './geography.js';
export { makeWorld } from './realm.js';

export const REGIONS = {
  highlands: { label: 'The Highlands', resource: 'iron', strong: 'Iron, and hard to invade', weak: 'Barely any food' },
  riverlands: { label: 'The Riverlands', resource: 'grain', strong: 'Huge harvests, many people', weak: 'Open on all sides' },
  coast: { label: 'The Coast', resource: 'salt', strong: 'Trade, ships and gold', weak: 'Small army' },
  deepwood: { label: 'The Deepwood', resource: 'timber', strong: 'Timber, archers and ambushes', weak: 'Poor' },
  marches: { label: 'The Marches', resource: 'horses', strong: 'Cavalry and hardened soldiers', weak: 'Unruly people' },
};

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
