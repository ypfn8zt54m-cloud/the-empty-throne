// Computer lords. They play by the same rules, through the same actions.
// They may only use what a person in their seat could see, count or work out:
// never read who is behind a plot, another court's loyalty, or a secret march.
import { findPath, GOODS } from '../shared/world.js';
import { PRICES, BUILDINGS, PLOTS, TACTICS, THRONE_SEASONS } from '../content/rules.js';
import { EVENTS } from '../content/events.js';
import { TRAITS } from '../content/people.js';
import { P, N, chance, pick, rand, lands, armiesOf, atCourt, captives, holder, allied, has, skill, grudge } from './core.js';
import { armyPower } from './war.js';
import { standing } from './raid.js';
import { levyRoom, forecast } from './game.js';
import { bargain, cooling, sworn, turned } from './envoy.js';

const family = (n) => ['ruler', 'spouse', 'heir'].includes(n.role);
const seasonsLeft = (S) => (S.throne.king == null ? null : THRONE_SEASONS - S.throne.held);

export function botTurn(S, pid, go) {
  const p = P(S, pid);
  const home = S.provinces[p.home];
  const L = lands(S, pid);
  const worst = Math.max(...L.map((v) => v.unrest));
  const people = L.reduce((s, v) => s + v.pop, 0);
  const yearFood = (people / 1000) * 9;
  const me = N(S, p.ruler);
  const king = S.throne.king, left = seasonsLeft(S);

  // Governing
  const hungry = forecast(S, p).hungry;
  go({
    type: 'govern',
    tax: worst > 55 ? 1 : p.res.gold < 60 && worst < 40 ? 3 : 2,
    rations: p.res.grain < yearFood * 0.8 || hungry === 0 ? 0 : p.res.grain > yearFood * 4 && worst > 45 ? 2 : 1,
    pay: p.res.gold > 260 ? 2 : p.res.gold < 40 ? 0 : 1,
  });
  if ((p.res.grain < yearFood * 1.2 || hungry === 0) && p.res.gold > 60) go({ type: 'market', good: 'grain', buy: true, qty: Math.min(120, Math.floor((p.res.gold - 30) / PRICES.grain)) });
  if (p.res.timber < 14 && p.res.gold > 200) go({ type: 'market', good: 'timber', buy: true, qty: 14 });
  if (p.res.iron < 10 && p.res.gold > 120) go({ type: 'market', good: 'iron', buy: true, qty: 8 });
  for (const g of ['iron', 'timber', 'salt', 'horses']) if (p.res[g] > 70) go({ type: 'market', good: g, buy: false, qty: p.res[g] - 50 });
  for (const v of S.provinces) if (v.siege) {
    if (v.siege.by === pid) go({ type: 'siege', prov: v.id, order: besiege(S, p, v) });
    else if (v.owner === pid && v.siege.supplies <= 1) go({ type: 'siege', prov: v.id, order: 'sally' });
  }
  if (king === pid) {
    const foe = S.throne.defy.filter((q) => !allied(S, pid, q)).sort((a, b) => grudge(p, b) - grudge(p, a))[0];
    if (foe != null && S.throne.traitor == null && chance(S, 0.4)) go({ type: 'crown', traitor: foe });
  }
  if (p.liege != null && armiesOf(S, pid).reduce((s, a) => s + a.men, 0) > 800 && chance(S, 0.2)) go({ type: 'rebel' });
  for (const n of captives(S, pid)) if (p.dread > 45 && grudge(p, n.court) > 30 && chance(S, 0.15)) go({ type: 'prisoner', npc: n.id, what: 'execute' });
  for (const t of S.truths) if (t.victim === pid && !t.closed && t.found >= 2) {
    // Believes the evidence, even when somebody paid for it to lie.
    const named = t.clues.slice(0, t.found).find((c) => c.points != null && c.points !== pid);
    if (named) go({ type: 'accuse', truth: t.id, pid: named.points });
  }
  cooling(S, p);
  bargain(S, p, go);

  // A private word
  const shaky = atCourt(S, pid).filter((n) => !family(n)).sort((a, b) => a.loyalty - b.loyalty)[0];
  const mystery = S.truths.some((t) => t.victim === pid && !t.closed && t.found < t.clues.length && S.turn - t.turn < 6);
  const prize = captives(S, pid).find((n) => !family(n));
  if (mystery && chance(S, 0.75)) go({ type: 'investigate' });
  else if (prize && chance(S, 0.6)) go({ type: 'persuade', npc: prize.id });
  else if (shaky) go({ type: p.res.gold > 120 ? 'gift' : 'praise', npc: shaky.id });

  // One decree
  const camps = armiesOf(S, pid).filter((a) => a.status === 'camp' && !a.lock).sort((a, b) => b.men - a.men);
  const general = holder(S, pid, 'general');
  let spare = camps[0];

  const besieged = L.find((v) => v.siege);
  if (besieged && spare && spare.loc !== besieged.id && go(march(S, p, spare, besieged, general))) return;

  // Riders bring a warning one season before an attack. Anybody who reads their letters can act on it.
  const alarm = p.inbox.filter((i) => i.kind === 'warning' && i.level === 1 && S.turn - i.turn <= 1).map((i) => S.provinces[i.prov]).find((v) => v?.owner === pid && !v.siege);
  let stay = false;
  if (alarm && alarm.kind !== 'wild' && spare) {
    if (spare.loc === alarm.id) stay = chance(S, 0.5);
    else if (findPath(S.provinces, spare.loc, alarm.id)?.length === 1 && go(march(S, p, spare, alarm, general))) return;
  }
  // A crown is worth more than another village.
  if (king === pid) {
    spare = camps.find((a) => a.loc !== 0 && a.men > 150);
    if (spare && go(march(S, p, spare, S.provinces[0], general))) return;
    stay = true;
  }

  // A second army finishes what the first one started.
  const mine = S.provinces.find((v) => v.siege?.by === pid && besiege(S, p, v) !== 'storm');
  if (!stay && mine && spare && spare.men > 200 && findPath(S.provinces, spare.loc, mine.id)?.length <= 3 && go(march(S, p, spare, mine, general))) return;

  // Four seasons is too short to cross the realm and break a wall.
  // When a rival sits outside the capital, or in it, wait within one season's march.
  const throne = S.provinces[0], rival = throne.siege ? throne.siege.by : king;
  if (!stay && rival != null && rival !== pid && !allied(S, pid, rival) && spare && spare.men > 400) {
    const near = findPath(S.provinces, spare.loc, 0)?.length;
    if (near === 1) stay = throne.siege != null;
    else if (near > (king != null ? 2 : 1)) {
      const post = L.filter((v) => v.adj.includes(0) && !v.siege && findPath(S.provinces, spare.loc, v.id)?.length < near).sort((a, b) => b.garrison - a.garrison)[0];
      if (post && go(march(S, p, spare, post, general))) return;
    }
  }

  const enemy = worstEnemy(S, p);
  const spite = enemy ? grudge(p, enemy.id) : 0;
  // Plots cost the season's decree, so they wait for spare gold and a reason.
  const urge = spite / 600 + (king != null && king !== pid ? 0.1 : 0) + (has(me, 'cunning') ? 0.05 : 0) + (['spider', 'jailer'].includes(p.ambition.id) && !p.ambition.done ? 0.05 : 0);
  if (king == null && enemy && p.res.gold > 160 && chance(S, urge) && scheme(S, p, enemy, go)) return;

  if (!stay && spare && spare.men > 250) {
    const targets = S.provinces.filter((v) => v.owner !== pid && !v.siege).map((v) => weigh(S, p, spare, v)).filter(Boolean).sort((a, b) => b.s - a.s);
    const bar = S.turn - p.lastWar > 5 ? 0.25 : 0.42;
    if (targets.length && targets[0].s > bar && (S.season !== 2 || king != null) && p.res.grain > yearFood * 0.4) {
      const v = targets[0].v;
      const order = march(S, p, spare, v, general);
      // Another house's banners cost 20 gold, and send the blame elsewhere.
      if (v.owner != null && p.res.gold > 150 && chance(S, has(me, 'cunning') ? 0.5 : 0.12)) {
        const mask = S.players.filter((q) => q.id !== pid && q.id !== v.owner && !allied(S, pid, q.id)).sort((a, b) => grudge(p, b.id) - grudge(p, a.id))[0];
        if (mask) order.feint = mask.id;
      }
      if (go(order)) return;
    }
  }
  if (!stay && spare) { const order = ravage(S, p, spare, general); if (order && go(order)) return; }
  if (king != null && enemy && p.res.gold > 110 && chance(S, urge + 0.15) && scheme(S, p, enemy, go)) return;
  if (worst > 60 && go({ type: 'pardon' })) return;
  const room = levyRoom(S, home);
  if (room > 300 && p.res.grain > yearFood && S.season !== 1 && chance(S, 0.7) && go({ type: 'raise', prov: home.id, men: Math.min(room, Math.max(50, Math.floor(p.res.gold / 0.06)), Math.max(50, Math.floor(p.res.iron / 0.008))) })) return;
  if (king != null && p.res.gold > 220 && chance(S, 0.5) && go({ type: 'hire', men: Math.min(1000, Math.floor(p.res.gold / 0.25)) })) return;
  if (enemy && chance(S, 0.3) && p.res.gold > 110 && scheme(S, p, enemy, go)) return;
  const wish = [
    ...(p.ambition.id === 'fortress' && !p.ambition.done ? [[home, 'walls']] : []),
    [home, worst > 40 ? 'church' : 'farms'], [home, 'market'], [home, 'walls'], [home, 'workshop'], [home, 'barracks'], [home, 'watchtower'],
    ...L.filter((v) => v.kind === 'wild').flatMap((v) => [[v, 'workshop'], [v, 'walls'], [v, 'market']]),
  ].filter(([v, b]) => (v.b[b] || 0) < BUILDINGS[b].max && chance(S, 0.7));
  for (const [v, b] of wish) if (go({ type: 'build', prov: v.id, what: b })) return;
  if (p.res.gold > 90 && p.ap.nobles < 45) go({ type: 'feast' });
}

// Pacts are sworn while armies are on the road. Turn back rather than attack a new friend.
export function keepWord(S, p, go) {
  for (const a of armiesOf(S, p.id)) {
    const o = a.status === 'march' && !a.lock ? S.provinces[a.target].owner : null;
    if (o != null && o !== p.id && !allied(S, p.id, o) && sworn(S, p, o)) go({ type: 'recall', army: a.id });
  }
}

// ---------------------------------------------------------------- war

function march(S, p, a, v, general) {
  const free = general && !S.armies.some((y) => y !== a && y.general === general.id);
  const lead = N(S, p.ruler).captiveOf == null && has(N(S, p.ruler), 'brave');
  return { type: 'march', army: a.id, target: v.id, general: free ? general.id : null, lead };
}

// Is this land worth marching on, and can it be taken?
function weigh(S, p, a, v) {
  const path = findPath(S.provinces, a.loc, v.id);
  if (!path || path.length > 5) return null;
  const me = N(S, p.ruler), king = S.throne.king, left = seasonsLeft(S), walls = v.b.walls || 0, o = v.owner;
  const guards = o == null ? 0 : armiesOf(S, o).filter((x) => x.loc === v.id).reduce((s, x) => s + x.men, 0);
  const scouts = 0.85 + rand(S) * 0.3, power = armyPower(S, a);
  const odds = power / Math.max(1, (v.garrison * (1 + walls * 0.42) + guards) * scouts);
  const field = power / Math.max(1, (v.garrison + guards) * scouts);
  const desperate = king != null && o === king && left <= 2;
  let want = 1;
  if (v.kind === 'capital') want = king == null ? (S.turn < 8 ? 0.2 : 3.2 + (has(me, 'ambitious') ? 1.4 : 0) - (has(me, 'cowardly') ? 0.8 : 0)) : desperate ? 4.5 : 3.2;
  else if (o != null) want = P(S, o).liege === p.id ? 0 : 0.8 * (1 + Math.min(80, grudge(p, o)) / 160);
  if (v.kind === 'home' && o === king) want *= 0.7;
  // An oath holds until the warning has been sent and a season has passed.
  if (o != null && sworn(S, p, o)) want = 0;
  if (v.kind === 'capital' && king != null && path.length * S.seasonMs > S.throne.winAt - S.now) want = 0.2;
  // A siege needs only enough men and patience. An army waiting outside must be beaten first.
  const enough = guards ? field > (desperate ? 0.6 : 0.85) : walls ? odds > (desperate ? 0.35 : king != null && v.kind === 'capital' ? 0.4 : 0.55) : odds > 1.12;
  return enough && want > 0 ? { v, s: (want * Math.min(odds, 2.2)) / (1 + path.length * 0.35) } : null;
}

// Who is too strong to conquer can still be hurt. Nobody does it without a reason, and decent lords seldom do it at all.
function ravage(S, p, a, general) {
  const me = N(S, p.ruler), king = S.throne.king;
  const temper = (has(me, 'cruel') ? 0.12 : 0) + (p.ambition.id === 'monster' && !p.ambition.done ? 0.15 : 0) - (has(me, 'honest') || has(me, 'pious') ? 0.25 : 0) - (p.honour > 72 ? 0.15 : 0);
  const reason = (o) => grudge(p, o) / 110 + (o === king ? 0.2 : 0);
  const best = S.provinces.filter((v) => v.owner != null && v.owner !== p.id && !v.siege && v.id !== a.loc && standing(v).length && reason(v.owner) > 0.12
    && P(S, v.owner).liege !== p.id && !allied(S, p.id, v.owner) && !sworn(S, p, v.owner)).map((v) => {
    const road = findPath(S.provinces, a.loc, v.id)?.length ?? 9, scouts = 0.85 + rand(S) * 0.3;
    const field = armiesOf(S, v.owner).filter((x) => x.loc === v.id).reduce((s, x) => s + x.men, 0);
    if (road > 3 || a.men < v.garrison * 1.15 * scouts || field * scouts > a.men * 0.6) return null;
    return { v, s: reason(v.owner) * standing(v).reduce((s, x) => s + x.size, 0) / (1 + road) };
  }).filter(Boolean).sort((x, y) => y.s - x.s)[0]?.v;
  // Summer and autumn, when the harvest is standing or just in.
  if (!best || !chance(S, reason(best.owner) + temper + (S.season === 1 || S.season === 2 ? 0.1 : 0))) return null;
  const order = { ...march(S, p, a, best, general), lead: false, raid: standing(best).sort((x, y) => y.size - x.size || x.id - y.id)[0].id };
  if (p.res.gold > 90 && chance(S, has(me, 'cunning') ? 0.6 : 0.15)) {
    const mask = S.players.filter((q) => q.id !== p.id && q.id !== best.owner && !allied(S, p.id, q.id)).sort((x, y) => grudge(p, y.id) - grudge(p, x.id))[0];
    if (mask) order.feint = mask.id;
  }
  return order;
}

function besiege(S, p, v) {
  const a = S.armies.find((x) => x.id === v.siege.army);
  const odds = a ? armyPower(S, a) / Math.max(1, v.garrison * (1 + v.b.walls * 0.42)) : 0;
  const inside = v.owner != null && atCourt(S, v.owner).some((n) => n.agentOf === p.id);
  const late = v.owner === S.throne.king && v.id === 0 && v.siege.supplies > seasonsLeft(S);
  if (odds > 1.25 || (late && odds > (seasonsLeft(S) <= 1 ? 0.6 : 0.85))) return 'storm';
  if (inside && p.res.gold > 130) return 'bribe';
  return odds < 0.12 ? 'lift' : p.res.gold > 260 ? 'bribe' : 'starve';
}

// Guess the enemy's plan from the land and from the battles everyone has watched, then answer it.
// Good generals read it better. Nobody reads it perfectly, or battles would be decided in advance.
export function plan(S, pid, enemy, biome, attacking) {
  const guess = {};
  for (const [id, t] of Object.entries(TACTICS)) {
    const suits = t.good.includes(biome);
    guess[id] = enemy == null ? Number(id === 'shield' || suits) : 1 + (suits ? 1 : 0) + (id === (attacking ? 'shield' : 'charge') ? 0.5 : 0);
  }
  if (enemy != null) for (const l of S.log) if (l.tactics) {
    const seen = l.att === enemy ? l.tactics[0] : l.def === enemy ? l.tactics[1] : null;
    if (seen in guess) guess[seen] += 1.5;
  }
  const total = Object.values(guess).reduce((s, x) => s + x, 0);
  const sharp = 2.5 + skill(S, pid, 'general') * 0.6;
  const odds = Object.entries(TACTICS).map(([id, t]) => {
    let v = t.good.includes(biome) ? 0.1 : 0;
    for (const e in guess) v += (guess[e] / total) * (t.beats.includes(e) ? 0.38 : TACTICS[e].beats.includes(id) ? -0.38 : 0);
    return [id, Math.exp(v * sharp)];
  });
  let x = rand(S) * odds.reduce((s, [, w]) => s + w, 0);
  for (const [id, w] of odds) if ((x -= w) <= 0) return id;
  return odds[0][0];
}

function battle(S, q) {
  const { side, battle: id } = q.data;
  const b = S.battles.find((x) => x.id === id);
  const p = P(S, q.pid);
  if (typeof side === 'number') {
    const like = (o) => (o == null ? 0 : sworn(S, p, o) ? 60 : -grudge(p, o));
    const d = like(b.attPid) - like(b.defPid);
    return d > 20 ? 'att' : d < -20 ? 'def' : 'hold';
  }
  const v = S.provinces[b.prov], attacking = side === 'att';
  const power = (ids) => ids.map((i) => S.armies.find((a) => a.id === i)).filter(Boolean).reduce((s, a) => s + armyPower(S, a), 0);
  const att = power([b.att]), def = power(b.defArmies) + (b.relief ? 0 : v.garrison * 0.95);
  const odds = ((attacking ? att / Math.max(1, def) : def / Math.max(1, att))) * (0.8 + rand(S) * 0.4);
  const walls = !attacking && !b.relief && (v.b.walls || 0) > 0;
  // Behind walls, stepping back inside costs nothing. In the open it gives the land away.
  if (odds < (walls ? 0.65 : 0.45) && !(v.id === 0 && attacking && S.throne.king != null)) return 'withdraw';
  return plan(S, q.pid, attacking ? b.defPid : b.attPid, v.biome, attacking);
}

// ---------------------------------------------------------------- plots

function worstEnemy(S, p) {
  const K = S.throne.king;
  return S.players.filter((q) => q.id !== p.id && (!allied(S, p.id, q.id) || turned(S, p, q.id)))
    .map((q) => ({ q, s: grudge(p, q.id) + (K === q.id ? 45 : 0) + lands(S, q.id).length * 3 + rand(S) * 12 }))
    .sort((a, b) => b.s - a.s)[0]?.q;
}

// Spies need no excuse. Harm needs a reason: a grudge, a crown, or an oath the lord swore to himself.
function scheme(S, p, o, go) {
  const crowned = S.throne.king === o.id, anger = grudge(p, o.id), me = N(S, p.ruler);
  const cause = crowned || anger >= 12;
  const all = atCourt(S, o.id).filter((n) => n.age > 15);
  const staff = all.filter((n) => n.role !== 'ruler' && n.agentOf !== p.id);
  const spies = all.some((n) => n.agentOf === p.id);
  const aim = p.ambition.done ? null : p.ambition.id;
  const list = [['recruit', aim === 'spider' ? 8 : spies ? 0.5 : 4]];
  if (cause) list.push(['burn', S.season === 2 ? 5 : 1], ['rumour', 2]);
  if (cause || aim === 'jailer') list.push(['kidnap', aim === 'jailer' ? 5 : has(me, 'greedy') ? 2 : 1]);
  if (cause && (p.dread > 25 || has(me, 'cruel') || anger > 55 || crowned)) list.push(['poison', crowned ? 4 : 2]);
  const open = list.filter(([k]) => p.res.gold > PLOTS[k].cost + 30);
  let x = rand(S) * open.reduce((s, [, w]) => s + w, 0), what = null;
  for (const [k, w] of open) if ((x -= w) <= 0) { what = k; break; }
  if (!what) return false;
  // Everybody can see one trait of each person at another court.
  const useful = { general: 8, spymaster: 8, steward: 4, chancellor: 4 };
  const best = (people, score) => people.map((n) => [n, score(n) + rand(S) * 12]).sort((a, b) => b[1] - a[1])[0]?.[0];
  const who = what === 'recruit' ? best(staff.filter((n) => !family(n)), (n) => (TRAITS[n.traits[0]].bribe || 0) + (useful[n.role] || 0))
    : what === 'poison' ? best(all, (n) => (n.role === 'ruler' ? 9 : useful[n.role] || 0))
      : best(staff, (n) => (family(n) ? 10 : useful[n.role] || 0));
  if (PLOTS[what].needsNpc && !who) return false;
  const act = { type: 'plot', what, target: o.id, npc: who?.id };
  if (what !== 'recruit' && p.res.gold > PLOTS[what].cost + 90 && chance(S, has(me, 'cunning') ? 0.5 : 0.15)) {
    const goat = S.players.filter((q) => q.id !== p.id && q.id !== o.id && !allied(S, p.id, q.id)).sort((a, b) => grudge(p, b.id) - grudge(p, a.id))[0];
    if (goat) act.frame = goat.id;
  }
  return go(act);
}

// ---------------------------------------------------------------- questions

export function botAnswer(S, q) {
  const p = P(S, q.pid), me = N(S, p.ruler);
  const men = armiesOf(S, p.id).reduce((s, a) => s + a.men, 0);
  if (q.kind === 'battle') return battle(S, q);
  if (q.kind === 'council') return chance(S, vote(S, p, q.data.law)) ? 'yes' : 'no';
  if (q.kind === 'kneel') return p.liege === S.throne.king || men < 250 ? (chance(S, 0.7) ? 'kneel' : 'defy') : chance(S, 0.88) ? 'defy' : 'kneel';
  if (q.kind === 'confession') {
    if (has(me, 'cruel') && chance(S, 0.4)) return 'kill';
    return p.res.gold > 200 && chance(S, 0.25) ? 'stop' : men < 500 ? 'strong' : 'weak';
  }
  if (q.kind === 'event') return choose(S, p, q);
  return pick(S, q.options).id;
}

function vote(S, p, law) {
  const poorest = S.players.every((q) => q.id === p.id || lands(S, q.id).length >= lands(S, p.id).length);
  const markets = lands(S, p.id).reduce((s, v) => s + (v.b.market || 0), 0);
  return {
    truce: S.turn - p.lastWar > 3 ? 0.7 : 0.35, 'no-mercenaries': p.res.gold > 200 ? 0.25 : 0.7,
    'open-roads': markets ? 0.85 : 0.5, 'war-tax': poorest ? 0.8 : 0.25, 'hang-spies': S.plots.some((x) => x.by === p.id) ? 0.2 : 0.65,
  }[law] ?? 0.5;
}

function choose(S, p, q) {
  const e = EVENTS.find((x) => x.id === q.data.event), me = N(S, p.ruler);
  if (!e) return q.def;
  const unrest = S.provinces[p.home].unrest;
  const price = (fx = {}) => Object.entries(fx).reduce((s, [k, v]) => s + v * (
    GOODS.includes(k) ? (k === 'gold' ? 1 : PRICES[k]) * (p.res[k] < 60 ? 1 : 0.6)
      : k === 'honour' ? 1.6 : k === 'dread' ? (has(me, 'cruel') ? 0.6 : -0.5) : k === 'unrest' ? -(1 + unrest / 40)
        : k === 'pop' ? 6 : k === 'walls' ? 80 : k === 'loyalty' ? 3 : k === 'fear' ? 0.3 : k === 'men' ? 2.5 : k === 'sickRuler' ? -1.5 : 0.9), 0);
  const score = e.options.map((o, i) => ({ id: String(i), can: GOODS.every((g) => p.res[g] + (o.effects?.[g] || 0) >= 0),
    v: price(o.effects) + (o.risk ? o.risk.chance * price(o.risk.effects) : 0) + rand(S) * 25 })).filter((o) => o.can || o.id === q.def);
  return score.sort((a, b) => b.v - a.v)[0]?.id ?? q.def;
}
