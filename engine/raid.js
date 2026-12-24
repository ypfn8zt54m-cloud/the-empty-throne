// Raids: riders who burn villages instead of breaking walls, and the people who come back later.
// Only games on a drawn land have villages. Older saves have none, and nothing here touches them.
import { RAID } from '../content/rules.js';
import { REGIONS } from '../shared/world.js';
import { P, clamp, chance, log, tell, honour, feel, has, wrong, record, atCourt, lordName } from './core.js';
import { goHome, dropArmy, declareWar } from './war.js';

// The villages as the rules know them. `id` is the place of the village in the list of the land.
// `burnt` is when it burned and whose banners people saw, or null.
export function settleVillages(S, land) {
  for (const v of S.provinces) {
    v.villages ??= land.villages.flatMap((x, id) => (x.province === v.id ? [{ id, name: x.name, kind: x.kind, size: x.size, burnt: null }] : []));
  }
}
export const standing = (v) => (v.villages ?? []).filter((x) => !x.burnt);
const weight = (list) => list.reduce((s, x) => s + x.size, 0);
const whole = (v) => RAID.town[v.kind] + weight(v.villages ?? []);
// How much of a territory lies in ashes, from 0 to 1. The town itself never burns.
export const waste = (v) => (v.villages ? weight(v.villages.filter((x) => x.burnt)) / whole(v) : 0);

export const and = (list) => (list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list.at(-1)}` : list[0]);

// The riders are there, and no army stands in their way.
export function ride(S, a, v) {
  if (!standing(v).length) {
    tell(S, a.owner, 'army', `There was nothing left to burn around ${v.name}. Your men turned back.`);
    return goHome(S, a);
  }
  // Guards ride out if they are more than the raiders, unless somebody else has them shut in.
  if (!v.siege && a.men < v.garrison) {
    declareWar(S, a.owner, v);
    const lost = Math.round(a.men * 0.25);
    a.men -= lost;
    a.morale = clamp(a.morale - 12);
    log(S, 'raid', `${lordName(S, a.owner)} sent raiders to the villages of ${v.name}. The guards rode out and drove them off.`, { prov: v.id, pid: a.owner, villages: [] });
    tell(S, a.owner, 'army', `The guards of ${v.name} were more than your men had been told. You lost ${lost}.`);
    if (a.men < 60) dropArmy(S, a); else goHome(S, a);
    return;
  }
  const masked = a.feint != null && a.feint !== v.owner && v.owner != null && chance(S, RAID.mask);
  if (!masked) {
    declareWar(S, a.owner, v);
    if (a.feint != null) tell(S, a.owner, 'army', `Somebody at ${v.name} knew one of your captains by sight. The borrowed banners fooled nobody.`);
  }
  a.men -= v.siege ? 0 : Math.round(v.garrison * 0.06);
  burn(S, a, v, masked);
}

// `masked`: people believe the banners they saw. Only the raider knows better.
export function burn(S, a, v, masked = false) {
  const left = standing(v).sort((x, y) => (y.id === a.raid) - (x.id === a.raid) || y.size - x.size || x.id - y.id);
  const hit = left.slice(0, clamp(Math.ceil(a.men / RAID.men), 1, RAID.most)), n = hit.length;
  if (!n) return goHome(S, a);
  const p = P(S, a.owner), who = v.owner, seen = masked ? a.feint : a.owner, names = and(hit.map((x) => x.name));

  v.pop = Math.round(v.pop * (1 - 0.4 * (weight(hit) / whole(v))));
  v.unrest = clamp(v.unrest + 5 * n);
  const loot = {};
  for (const x of hit) {
    x.burnt = { at: S.now, by: seen };
    for (const [g, k] of Object.entries(RAID.loot[x.kind] ?? RAID.loot.farming)) loot[g] = (loot[g] || 0) + k * x.size;
  }
  for (const g in loot) p.res[g] += loot[g];
  p.lastWar = S.turn;
  tell(S, a.owner, 'army', `${names} burned well. Your men are bringing home ${and(Object.entries(loot).map(([g, k]) => `${k} ${g}`))}.${masked ? ` Everybody saw the banners of ${lordName(S, seen)}.` : ''}`);

  const where = who == null ? `near ${v.name}` : `in the lands of ${lordName(S, who)}`;
  log(S, 'raid', masked ? `Riders under the banners of ${lordName(S, seen)} burned ${names}, ${where}.` : `${lordName(S, seen)} burned ${names}, ${where}.`, { prov: v.id, pid: seen, villages: hit.map((x) => x.id) });
  if (who != null) {
    const o = P(S, who);
    o.ap.peasants = clamp(o.ap.peasants - 3 * n);
    wrong(S, who, seen, (masked ? 18 : 0) + 12 * n);
    tell(S, who, masked ? 'mystery' : 'warning', `${names} ${n > 1 ? 'are' : 'is'} ash. The living are camped under the walls of ${v.name}, and they are looking at you.${masked ? ` They all saw the banners of ${lordName(S, seen)}. You could investigate.` : ''}`, { prov: v.id });
  }
  if (masked) record(S, 'raid', a.owner, who, `${names} ${n > 1 ? 'were' : 'was'} burned.`, [
    { text: `Everybody who lived saw the banners of ${lordName(S, seen)}.`, points: seen },
    { text: 'A torn banner was left in a hedge. The cloth is new, and has never seen rain.', points: null },
    { text: `A dead horse on the road carries a brand from ${REGIONS[p.region].label}.`, points: a.owner },
  ]);
  else {
    honour(S, a.owner, -4 * n);
    p.dread = clamp(p.dread + 4 * n);
    p.ap.clergy = clamp(p.ap.clergy - 4 * n);
    for (const m of atCourt(S, a.owner)) if (m.role !== 'ruler' && (has(m, 'honest') || has(m, 'pious'))) feel(m, -4, 3);
  }
  goHome(S, a);
}

// People come back to a burned village by themselves, once it is quiet enough to sleep there.
export function resettle(S) {
  for (const v of S.provinces) for (const x of v.villages ?? []) {
    if (!x.burnt || S.now - x.burnt.at < RAID.seasons * S.seasonMs || v.siege || v.unrest > 60) continue;
    x.burnt = null;
    log(S, 'build', `There is smoke over ${x.name} again. This time it comes from chimneys.`, { prov: v.id, pid: v.owner });
  }
}
