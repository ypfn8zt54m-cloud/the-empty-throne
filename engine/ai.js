// Computer lords. They play by the same rules, through the same actions.
import { findPath, GOODS } from '../shared/world.js';
import { PRICES, BUILDINGS } from '../content/rules.js';
import { P, N, chance, pick, rand, lands, armiesOf, atCourt, captives, holder, allied, pactsBetween, has } from './core.js';
import { armyPower } from './war.js';
import { levyRoom } from './game.js';

export function botTurn(S, pid, go) {
  const p = P(S, pid);
  const home = S.provinces[p.home];
  const L = lands(S, pid);
  const worst = Math.max(...L.map((v) => v.unrest));
  const people = L.reduce((s, v) => s + v.pop, 0);
  const yearFood = (people / 1000) * 9;

  // Governing
  go({
    type: 'govern',
    tax: worst > 55 ? 1 : p.res.gold < 60 && worst < 40 ? 3 : 2,
    rations: p.res.grain < yearFood * 0.8 ? 0 : p.res.grain > yearFood * 4 && worst > 45 ? 2 : 1,
    pay: p.res.gold > 260 ? 2 : p.res.gold < 40 ? 0 : 1,
  });
  if (p.res.grain < yearFood * 1.2 && p.res.gold > 60) go({ type: 'market', good: 'grain', buy: true, qty: Math.min(120, Math.floor((p.res.gold - 30) / PRICES.grain)) });
  if (p.res.timber < 14 && p.res.gold > 200) go({ type: 'market', good: 'timber', buy: true, qty: 14 });
  if (p.res.iron < 10 && p.res.gold > 120) go({ type: 'market', good: 'iron', buy: true, qty: 8 });
  for (const g of ['iron', 'timber', 'salt', 'horses']) if (p.res[g] > 70) go({ type: 'market', good: g, buy: false, qty: p.res[g] - 50 });
  for (const v of S.provinces) if (v.siege) {
    if (v.siege.by === pid) {
      const a = S.armies.find((x) => x.id === v.siege.army);
      const odds = a ? armyPower(S, a) / (v.garrison * (1 + v.b.walls * 0.42)) : 0;
      go({ type: 'siege', prov: v.id, order: odds > 1.25 ? 'storm' : odds < 0.12 ? 'lift' : p.res.gold > 260 ? 'bribe' : 'starve' });
    } else if (v.owner === pid && v.siege.supplies <= 1) go({ type: 'siege', prov: v.id, order: 'sally' });
  }
  if (S.throne.king === pid) {
    const foe = S.throne.defy.find((q) => !allied(S, pid, q));
    if (foe != null && S.throne.traitor == null && chance(S, 0.4)) go({ type: 'crown', traitor: foe });
  }
  if (p.liege != null && armiesOf(S, pid).reduce((s, a) => s + a.men, 0) > 800 && chance(S, 0.2)) go({ type: 'rebel' });
  for (const n of captives(S, pid)) if (p.dread > 45 && chance(S, 0.15)) go({ type: 'prisoner', npc: n.id, what: 'execute' });

  // A private word
  const shaky = atCourt(S, pid).filter((n) => !['ruler', 'spouse', 'heir'].includes(n.role)).sort((a, b) => a.loyalty - b.loyalty)[0];
  const mystery = S.truths.some((t) => t.victim === pid && !t.closed && t.found < t.clues.length && S.turn - t.turn < 5);
  const prize = captives(S, pid).find((n) => !['ruler', 'spouse', 'heir'].includes(n.role));
  if (mystery && chance(S, 0.7)) go({ type: 'investigate' });
  else if (prize && chance(S, 0.6)) go({ type: 'persuade', npc: prize.id });
  else if (shaky) go({ type: p.res.gold > 120 ? 'gift' : 'praise', npc: shaky.id });

  // One decree
  const spare = armiesOf(S, pid).filter((a) => a.status === 'camp').sort((a, b) => b.men - a.men)[0];
  const general = holder(S, pid, 'general');
  const king = S.throne.king;

  const besieged = L.find((v) => v.siege);
  if (besieged && spare && spare.loc !== besieged.id && go(march(S, p, spare, besieged, general))) return;

  if (spare && spare.men > 250) {
    const targets = S.provinces.filter((v) => v.owner !== pid && !v.siege).map((v) => {
      const path = findPath(S.provinces, spare.loc, v.id);
      if (!path || path.length > 5) return null;
      const wall = 1 + (v.b.walls || 0) * 0.42;
      const guards = v.owner == null ? 0 : armiesOf(S, v.owner).filter((a) => a.loc === v.id).reduce((s, a) => s + a.men, 0);
      const guess = (v.garrison * wall + guards) * (0.85 + rand(S) * 0.3);
      const odds = armyPower(S, spare) / Math.max(1, guess);
      let want = 1;
      if (v.owner != null) want = pactsBetween(S, pid, v.owner).length ? (has(N(S, p.ruler), 'cruel') ? 0.4 : 0.05) : P(S, v.owner).liege === pid ? 0 : 0.8;
      if (v.kind === 'capital') want = king == null ? 2.1 : 3.2;
      if (v.kind === 'capital' && king == null && S.turn < 8) want = 0.2;
      if (v.kind === 'home' && v.owner === king) want *= 0.7;
      // A siege does not need better odds, only enough men and patience.
      const enough = (v.b.walls || 0) > 0 ? odds > (king != null && v.kind === 'capital' ? 0.4 : 0.55) : odds > 1.12;
      return enough && want > 0 ? { v, s: (want * Math.min(odds, 2.2)) / (1 + path.length * 0.35) } : null;
    }).filter(Boolean).sort((a, b) => b.s - a.s);
    const bar = S.turn - p.lastWar > 5 ? 0.25 : 0.42;
    if (targets.length && targets[0].s > bar && S.season !== 2 && p.res.grain > yearFood * 0.4) {
      if (go(march(S, p, spare, targets[0].v, general))) return;
    }
  }
  if (worst > 60 && go({ type: 'pardon' })) return;
  const room = levyRoom(S, home);
  if (room > 300 && p.res.grain > yearFood && S.season !== 1 && chance(S, 0.7) && go({ type: 'raise', prov: home.id, men: Math.min(room, Math.max(50, Math.floor(p.res.gold / 0.06)), Math.max(50, Math.floor(p.res.iron / 0.008))) })) return;
  if (king != null && king !== pid && p.res.gold > 220 && chance(S, 0.5) && go({ type: 'hire', men: Math.min(1000, Math.floor(p.res.gold / 0.25)) })) return;
  if (chance(S, 0.3) && p.res.gold > 110) {
    const o = pick(S, S.players.filter((q) => q.id !== pid && !allied(S, pid, q.id)).concat(S.players.filter((q) => q.id !== pid)));
    const who = pick(S, atCourt(S, o.id).filter((n) => n.role !== 'ruler' && n.age > 15));
    const what = pick(S, ['recruit', 'recruit', 'recruit', 'burn', 'rumour', p.dread > 25 ? 'poison' : 'recruit', 'kidnap']);
    if (who && go({ type: 'plot', what, target: o.id, npc: who.id })) return;
  }
  const wish = [
    [home, worst > 40 ? 'church' : 'farms'], [home, 'market'], [home, 'walls'], [home, 'workshop'], [home, 'barracks'], [home, 'watchtower'],
    ...L.filter((v) => v.kind === 'wild').flatMap((v) => [[v, 'workshop'], [v, 'walls'], [v, 'market']]),
  ].filter(([v, b]) => (v.b[b] || 0) < BUILDINGS[b].max && chance(S, 0.7));
  for (const [v, b] of wish) if (go({ type: 'build', prov: v.id, what: b })) return;
  if (p.res.gold > 90 && p.ap.nobles < 45) go({ type: 'feast' });
}

function march(S, p, a, v, general) {
  const free = general && !S.armies.some((y) => y !== a && y.general === general.id);
  const lead = N(S, p.ruler).captiveOf == null && has(N(S, p.ruler), 'brave');
  return { type: 'march', army: a.id, target: v.id, general: free ? general.id : null, lead };
}

export function botAnswer(S, q) {
  if (q.kind === 'battle') {
    const d = q.data;
    const b = S.battles.find((x) => x.id === d.battle);
    if (typeof d.side === 'number') {
      const known = allied(S, q.pid, b.attPid) ? 'att' : b.defPid != null && allied(S, q.pid, b.defPid) ? 'def' : 'hold';
      return P(S, q.pid).honour < 35 && chance(S, 0.3) ? (known === 'att' ? 'def' : 'att') : known;
    }
    return pick(S, ['charge', 'shield', 'volley', 'feint', 'ambush']);
  }
  if (q.kind === 'council') return chance(S, 0.5) ? 'yes' : 'no';
  if (q.kind === 'kneel') return chance(S, 0.75) ? 'defy' : 'kneel';
  return pick(S, q.options).id;
}

export function botOffer(S, f, { accept, refuse }) {
  const p = P(S, f.to);
  const from = P(S, f.from);
  const worth = (o) => GOODS.reduce((s, g) => s + (o[g] || 0) * (g === 'gold' ? 1 : PRICES[g] * (g === 'grain' && p.res.grain < 120 ? 1.6 : 1)), 0);
  let v = worth(f.give) - worth(f.want);
  const trust = from.honour - 45;
  if (f.pact === 'peace') v += trust + 5;
  if (f.pact === 'alliance') v += trust - 5 + (S.throne.king != null && S.throne.king !== p.id && S.throne.king !== from.id ? 60 : 0);
  if (f.pact === 'marriage') v += trust + 5;
  if (f.giveNpc) v += N(S, f.giveNpc).court === p.id ? 130 : 40;
  if (f.wantNpc) v -= N(S, f.wantNpc).role === 'ruler' ? 260 : 90;
  try { if (v >= 0) accept(); else refuse(); } catch { try { refuse(); } catch { /* the offer is already gone */ } }
}
