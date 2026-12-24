import { DECISION } from './time.js';
import { THRONE_SEASONS } from '../content/rules.js';
// Marching, battles, sieges and capture.
import { TACTICS } from '../content/rules.js';
import { findPath } from '../shared/world.js';
import {
  P, N, clamp, rand, chance, pick, nid, log, tell, ask, honour, feel, has, remember, record,
  allied, friendly, pactsBetween, lordName, holder, atCourt, killNpc, lands, skill, wrong,
} from './core.js';
import { ride, burn } from './raid.js';

export function makeArmy(S, owner, loc, men, extra = {}) {
  const a = {
    id: nid(S), owner, loc, men: Math.round(men), quality: 3, morale: 60, general: null, lead: false,
    path: [], target: null, status: 'muster', feint: null, merc: false, ...extra,
  };
  if (S.v === 2 && a.status === 'muster') a.due = S.now + S.seasonMs;
  S.armies.push(a);
  return a;
}
export const army = (S, id) => S.armies.find((a) => a.id === id);
export const dropArmy = (S, a) => { S.armies = S.armies.filter((x) => x !== a); };

export function armyPower(S, a) {
  const g = a.general ? N(S, a.general) : null;
  const ruler = a.lead ? N(S, P(S, a.owner).ruler) : null;
  let m = (0.65 + a.quality * 0.1) * (0.45 + a.morale / 110);
  if (g) m *= 1 + g.skill * 0.03 + (has(g, 'brave') ? 0.05 : 0) - (has(g, 'cowardly') ? 0.06 : 0);
  if (ruler) m *= 1.1 + (has(ruler, 'brave') ? 0.06 : 0);
  return a.men * m;
}

export function goHome(S, a) {
  const home = P(S, a.owner).home;
  a.feint = null;
  delete a.raid;
  if (a.loc === home) { a.status = 'camp'; a.path = []; a.target = null; return; }
  a.path = findPath(S.provinces, a.loc, home) || [];
  a.target = home;
  a.status = 'march';
  if (S.v === 2) a.due = S.now + S.seasonMs;
}

// Everyone on the way gets a chance to notice. Clues get sharper as the army gets closer.
function sightings(S, a, dest, dist) {
  const real = a.owner;
  const shown = a.feint != null && chance(S, 0.75) ? a.feint : real;
  const banner = REG(S, shown);
  const target = dest.owner;
  if (target != null && !friendly(S, target, real)) {
    const towers = lands(S, target).reduce((s, v) => s + (v.b.watchtower || 0), 0);
    const p = [0.95, 0.75, 0.55][Math.min(2, dist - 1)] + towers * 0.12 + skill(S, target, 'spymaster') * 0.02 - 0.08;
    if (chance(S, p)) {
      const size = a.men > 1500 ? 'a great host' : a.men > 700 ? 'a large force' : 'a band of soldiers';
      const text = dist >= 3
        ? pick(S, ['Merchants say somebody is buying up boots and iron.', 'Travellers complain that the roads are full of carts, all going your way.', 'Crows are gathering along the far roads.'])
        : dist === 2
          ? pick(S, [`Shepherds near ${dest.name} saw more campfires than they could count.`, `A miller near ${dest.name} says his whole stock was bought in one night, in coin.`, `Dogs near ${dest.name} have been barking at the hills since yesterday.`])
          : `Riders came in half dead: ${size} is one season from ${dest.name}. The banners are ${banner}.`;
      tell(S, target, 'warning', text, { prov: dest.id, level: dist });
    }
  }
  const here = S.provinces[a.loc];
  if (here.owner != null && here.owner !== real && here.owner !== target && chance(S, 0.65)) {
    tell(S, here.owner, 'secret', `An army crossed ${here.name} by night under ${banner} banners. It was heading for ${dest.name}. ${target != null ? `${lordName(S, target)} may not know.` : ''}`, { prov: here.id });
  }
}
const REG = (S, pid) => `House ${P(S, pid).house}'s`;

export function moveArmies(S) {
  for (const a of [...S.armies]) {
    if (S.v === 2 && (a.lock || a.due > S.now)) continue;
    if (a.status === 'muster') { a.status = 'camp'; continue; }
    if (a.status !== 'march') continue;
    if (S.season === 3) { a.men = Math.round(a.men * 0.95); a.morale = clamp(a.morale - 6); }
    if (a.path.length) a.loc = a.path.shift();
    const dest = S.provinces[a.target];
    if (a.path.length) {
      if (S.v === 2) a.due = S.now + S.seasonMs;
      const hostile = dest.owner == null ? false : !friendly(S, dest.owner, a.owner);
      if (hostile) sightings(S, a, dest, a.path.length);
      continue;
    }
    if (S.v === 1) arrive(S, a, dest);
    else {
      a.status = 'arrived';
      a.tie = rand(S);
    }
  }
  if (S.v === 2) processArrivals(S);
  mergeCamps(S);
}

// Hold later arrivals outside the engagement. Re-evaluate allegiance after each fight.
function processArrivals(S) {
  for (const v of S.provinces) {
    if (v.lock) continue;
    const waiting = S.armies.filter(a => a.loc === v.id && a.status === 'arrived');
    const priority = a => friendly(S, v.owner, a.owner) ? 0 : 1;
    waiting.sort((a, b) => a.due - b.due || priority(a) - priority(b) || a.tie - b.tie || a.id - b.id);
    for (const a of waiting) {
      if (v.lock) break;
      arrive(S, a, v);
      const b = S.battles.find(x => x.prov === v.id);
      if (!b) continue;
      b.due = S.now + DECISION;
      v.lock = b.id;
      for (const id of [b.att, ...b.defArmies, ...b.helpers.map(h => h.army)]) army(S, id).lock = b.id;
      askBattle(S, b);
    }
  }
}

export function finishBattles(S) {
  for (const b of [...S.battles]) {
    if (b.due > S.now) continue;
    const v = S.provinces[b.prov];
    S.battles.splice(S.battles.indexOf(b), 1);
    const committed = S.armies.filter(a => a.lock === b.id);
    for (const a of committed) {
      const g = N(S, a.general);
      if (!g?.alive || g.court !== a.owner || g.captiveOf != null) a.general = null;
      if (N(S, P(S, a.owner).ruler).captiveOf != null) a.lead = false;
      delete a.lock;
    }
    delete v.lock;
    const attacker = army(S, b.att);
    if ((b.relief ? v.siege?.by : v.owner) === b.defPid) resolveBattle(S, b);
    else if (attacker) goHome(S, attacker);
    for (const a of committed) {
      if (!S.armies.includes(a)) continue;
      if (a.pendingMen != null) {
        a.men = Math.round(a.men * a.pendingMen);
        delete a.pendingMen;
        if (a.men < 60) dropArmy(S, a);
      }
      if (a.status === 'muster' && a.due <= S.now) a.status = 'camp';
    }
    if (v.siege && !army(S, v.siege.army)) v.siege = null;
  }
  processArrivals(S);
  mergeCamps(S);
}

function arrive(S, a, v) {
  if (a.raid != null) {
    if (v.owner === a.owner) delete a.raid;
    else return raiders(S, a, v);
  }
  if (v.siege && v.siege.by !== a.owner && (friendly(S, v.owner, a.owner) || v.owner === a.owner)) {
    S.battles.push(newBattle(S, a, v, v.siege.by, [v.siege.army], true));
    return;
  }
  if (v.owner === a.owner || (v.owner != null && allied(S, v.owner, a.owner))) {
    a.status = 'camp'; a.target = null; a.feint = null;
    if (v.owner !== a.owner) tell(S, v.owner, 'army', `${REG(S, a.owner)} soldiers have arrived at ${v.name} as your guests: ${a.men} men.`);
    return;
  }
  if (v.siege) {
    if (v.siege.by === a.owner) { const s = army(S, v.siege.army); if (s) { join(S, s, a); return; } }
    if (allied(S, v.siege.by, a.owner)) { a.status = 'camp'; a.target = null; return; }
    tell(S, a.owner, 'army', `${v.name} is already under siege by ${lordName(S, v.siege.by)}. Your army turned back.`);
    goHome(S, a);
    return;
  }
  // Breaking an oath must be a choice. Nobody ordered this if a friend took the land on the way.
  if (a.against !== undefined && a.against !== v.owner && pactsBetween(S, a.owner, v.owner).length) {
    tell(S, a.owner, 'army', `${lordName(S, v.owner)} took ${v.name} before you got there. You have a pact, so your army turned back.`);
    goHome(S, a);
    return;
  }
  declareWar(S, a.owner, v);
  const defenders = S.armies.filter((x) => x.loc === v.id && x.owner === v.owner && ['camp', 'muster'].includes(x.status)).map((x) => x.id);
  if (!defenders.length && (v.b.walls || 0) > 0) return startSiege(S, v, a);
  S.battles.push(newBattle(S, a, v, v.owner, defenders, false));
}

// They came to burn, not to stay. Only an army in the field can stop them; walls are no help to a village.
function raiders(S, a, v) {
  if (a.against !== v.owner && pactsBetween(S, a.owner, v.owner).length) {
    tell(S, a.owner, 'army', `${lordName(S, v.owner)} took ${v.name} before you got there. You have a pact, so your men burned nothing and turned back.`);
    return goHome(S, a);
  }
  const defenders = v.siege ? [] : S.armies.filter((x) => x.loc === v.id && x.owner === v.owner && ['camp', 'muster'].includes(x.status)).map((x) => x.id);
  if (!defenders.length) return ride(S, a, v);
  declareWar(S, a.owner, v);
  S.battles.push(newBattle(S, a, v, v.owner, defenders, false));
}

function newBattle(S, a, v, defPid, defArmies, relief) {
  a.status = 'battle';
  const helpers = S.armies
    .filter((x) => x.loc === v.id && x.status === 'camp' && x.owner !== a.owner && x.owner !== defPid)
    .map((x) => ({ army: x.id, pid: x.owner }));
  return { id: nid(S), prov: v.id, att: a.id, attPid: a.owner, defPid, defArmies, relief, helpers, answers: {}, asked: false };
}

export function declareWar(S, by, v) {
  const p = P(S, by);
  p.lastWar = S.turn;
  if (v.owner == null) return;
  const t = v.owner;
  P(S, t).lastWar = S.turn;
  const pacts = pactsBetween(S, by, t);
  wrong(S, t, by, 18 + pacts.length * 20);
  const isKing = S.throne.king === t || S.throne.king === by;
  const outlaw = S.throne.traitor === t;
  let cost = outlaw ? 0 : S.law?.id === 'truce' ? 8 : 4;
  if (p.liege === t) { p.liege = null; cost += 6; log(S, 'betrayal', `House ${p.house} has thrown off its oath to ${lordName(S, t)}.`, { pid: by, prov: v.id }); }
  if (pacts.length) {
    cost += pacts.length * 14;
    S.pacts = S.pacts.filter((x) => !pacts.includes(x));
    p.ap.nobles = clamp(p.ap.nobles - 10);
    for (const n of atCourt(S, by)) if (n.role !== 'ruler') feel(n, has(n, 'honest') ? -14 : -5, 4);
    log(S, 'betrayal', `House ${p.house} has broken its word and marched on ${lordName(S, t)}.`, { pid: by, prov: v.id });
  }
  honour(S, by, -Math.round(cost * (isKing ? 0.5 : 1)));
}

const tacticOptions = () => [
  ...Object.entries(TACTICS).map(([id, t]) => ({ id, label: t.label, hint: t.text })),
  { id: 'withdraw', label: 'Pull back', hint: 'Give up the field and save your army' },
];

export function askBattle(S, b) {
  b.asked = true;
  const v = S.provinces[b.prov];
  const a = army(S, b.att);
  const defMen = b.defArmies.reduce((s, id) => s + (army(S, id)?.men || 0), 0) + (b.relief ? 0 : v.garrison);
  const fuzz = (m) => Math.max(50, Math.round((m * (0.75 + rand(S) * 0.5)) / 50) * 50);
  const land = { highlands: 'steep, broken ground', riverlands: 'open fields', coast: 'dunes and wet sand', deepwood: 'thick forest', marches: 'wide grassland' }[v.biome];
  ask(S, b.attPid, {
    kind: 'battle', blocking: true, title: `Battle at ${v.name}`, def: 'charge', data: { battle: b.id, side: 'att', prov: v.id },
    text: `You have ${a.men} men on ${land}. Your scouts count about ${fuzz(defMen)} against you. Choose your plan. The enemy is choosing theirs.`,
    options: tacticOptions(),
  });
  if (b.defPid != null) ask(S, b.defPid, {
    kind: 'battle', blocking: true, title: `Battle at ${v.name}`, def: 'shield', data: { battle: b.id, side: 'def', prov: v.id },
    text: `${lordName(S, b.attPid)} is here with about ${fuzz(a.men)} men. You have ${defMen} on ${land}. Choose your plan.`,
    options: tacticOptions(),
  });
  else b.answers.def = pick(S, Object.keys(TACTICS).filter((t) => t === 'shield' || TACTICS[t].good.includes(v.biome)));
  for (const h of b.helpers) {
    const defSide = b.defPid != null ? lordName(S, b.defPid) : 'the defenders';
    ask(S, h.pid, {
      kind: 'battle', blocking: true, title: `Your army is at ${v.name}`, def: 'hold', data: { battle: b.id, side: h.army, prov: v.id },
      text: `${lordName(S, b.attPid)} is fighting ${defSide}, and your ${army(S, h.army)?.men ?? 0} men are standing right there. Nobody will know your choice until it happens.`,
      options: [
        { id: 'def', label: `Fight for ${defSide}` },
        { id: 'att', label: `Fight for ${lordName(S, b.attPid)}` },
        { id: 'hold', label: 'Stand still and watch' },
      ],
    });
  }
}

export function resolveBattle(S, b) {
  const v = S.provinces[b.prov];
  const a = army(S, b.att);
  if (!a) return;
  const defs = b.defArmies.map((id) => army(S, id)).filter(Boolean);
  const at = b.answers.att || 'charge', dt = b.answers.def || 'shield';
  const dName = b.defPid == null ? `the defenders of ${v.name}` : lordName(S, b.defPid);

  if (at === 'withdraw') {
    goHome(S, a); a.morale = clamp(a.morale - 10);
    log(S, 'battle', `${lordName(S, a.owner)} looked at the enemy in ${v.name}, thought again, and left.`, { prov: v.id, att: a.owner, def: b.defPid, winner: b.defPid });
    return;
  }
  const garrison = b.relief ? 0 : v.garrison;
  if (dt === 'withdraw') {
    defs.forEach((d) => { if (b.relief) goHome(S, d); else shelter(S, d, v); d.morale = clamp(d.morale - 8); });
    log(S, 'battle', `${dName} gave up the field at ${v.name} without a fight.`, { prov: v.id, att: a.owner, def: b.defPid, winner: a.owner });
    return afterWin(S, a, v, b);
  }

  const notes = [];
  let ap = armyPower(S, a);
  let dp = defs.reduce((s, d) => s + armyPower(S, d), 0) + garrison * 0.95;
  const startA = a.men, startD = defs.reduce((s, d) => s + d.men, 0) + garrison;
  if (TACTICS[at].beats.includes(dt)) { ap *= 1.38; notes.push(`The ${TACTICS[at].label.toLowerCase()} broke the ${TACTICS[dt].label.toLowerCase()}.`); }
  else if (TACTICS[dt].beats.includes(at)) { dp *= 1.38; notes.push(`The ${TACTICS[dt].label.toLowerCase()} swallowed the ${TACTICS[at].label.toLowerCase()}.`); }
  else notes.push('Both sides had the same idea, and it became a slaughter.');
  if (TACTICS[at].good.includes(v.biome)) ap *= 1.1;
  if (TACTICS[dt].good.includes(v.biome)) dp *= 1.1;
  if (v.biome === 'highlands' && !b.relief) dp *= 1.12;
  if (S.season === 3) ap *= 0.9;

  // Allies who chose a side, or changed it.
  for (const h of b.helpers) {
    const x = army(S, h.army);
    const c = b.answers[h.army] || 'hold';
    if (!x || c === 'hold') { if (x) notes.push(`${lordName(S, h.pid)} stood and watched.`); continue; }
    const pw = armyPower(S, x);
    if (c === 'att') ap += pw; else dp += pw;
    x.men = Math.round(x.men * 0.85);
    const betrayed = c === 'att' ? b.defPid : a.owner;
    if (betrayed != null && allied(S, h.pid, betrayed)) {
      if (c === 'att') ap *= 1.12; else dp *= 1.12;
      S.pacts = S.pacts.filter((p) => !pactsBetween(S, h.pid, betrayed).includes(p));
      honour(S, h.pid, -28);
      wrong(S, betrayed, h.pid, 60);
      P(S, h.pid).dread = clamp(P(S, h.pid).dread + 12);
      notes.push(`In the middle of the fighting, ${lordName(S, h.pid)} turned on ${lordName(S, betrayed)}.`);
      log(S, 'betrayal', `${lordName(S, h.pid)} betrayed ${lordName(S, betrayed)} in the middle of a battle.`, { pid: h.pid, prov: v.id });
    } else notes.push(`${lordName(S, h.pid)} joined the fighting.`);
    x.status = 'camp';
  }

  // A general who belongs to the enemy.
  const traitor = (x, enemy) => { const g = x.general && N(S, x.general); return g && enemy != null && g.agentOf === enemy && !g.double && g.loyalty < 50 ? g : null; };
  const ta = traitor(a, b.defPid);
  if (ta) { ap *= 0.68; exposeGeneral(S, a, ta, b.defPid, notes); }
  for (const d of defs) { const td = traitor(d, a.owner); if (td) { dp *= 0.75; exposeGeneral(S, d, td, a.owner, notes); } }

  ap *= 0.88 + rand(S) * 0.24;
  dp *= 0.88 + rand(S) * 0.24;
  const win = ap > dp;
  const r = clamp(win ? dp / ap : ap / dp, 0.05, 1);
  const lossW = 0.05 + 0.2 * r, lossL = 0.3 + 0.25 * r;
  const cut = (x, l) => { x.men = Math.round(x.men * (1 - l)); };
  cut(a, win ? lossW : lossL);
  defs.forEach((d) => cut(d, win ? lossL : lossW));
  if (!b.relief) v.garrison = Math.round(v.garrison * (1 - (win ? 0.55 : lossW)));
  const endD = defs.reduce((s, d) => s + d.men, 0) + (b.relief ? 0 : v.garrison);
  a.morale = clamp(a.morale + (win ? 10 : -22));
  defs.forEach((d) => { d.morale = clamp(d.morale + (win ? -22 : 10)); });

  const winner = win ? a.owner : b.defPid;
  if (winner != null) { const w = P(S, winner); w.wins++; w.ap.nobles = clamp(w.ap.nobles + 10); }
  log(S, 'battle', `${win ? lordName(S, a.owner) : cap(dName)} won the battle of ${v.name}.`, {
    prov: v.id, att: a.owner, def: b.defPid, winner, notes, tactics: [at, dt],
    numbers: { a: startA, aLost: startA - a.men, d: startD, dLost: Math.max(0, startD - endD) },
  });
  const losers = win ? defs : [a];
  const by = win ? a.owner : b.defPid;
  for (const l of losers) aftermath(S, l, by, v);

  if (win) {
    defs.forEach((d) => { if (S.armies.includes(d)) { if (b.relief) goHome(S, d); else shelter(S, d, v); } });
    return afterWin(S, a, v, b);
  }
  if (a.men < 60) dropArmy(S, a); else goHome(S, a);
}
const cap = (s) => s[0].toUpperCase() + s.slice(1);

function exposeGeneral(S, a, g, enemy, notes) {
  notes.push(`${g.name} led ${lordName(S, a.owner)}'s men into a trap, then crossed the field to join the enemy.`);
  a.general = null;
  g.court = enemy; g.agentOf = null; g.loyalty = 60; g.role = holder(S, enemy, 'general') ? 'captain' : 'general';
  tell(S, a.owner, 'betrayal', `${g.name} belonged to ${lordName(S, enemy)} all along.`);
}

// Beaten defenders fall back behind their walls if there are any.
function shelter(S, d, v) {
  if ((v.b.walls || 0) > 0) { v.garrison += d.men; dropArmy(S, d); return; }
  if (d.men < 60) dropArmy(S, d); else goHome(S, d);
  if (d.loc === v.id && d.status === 'camp') { v.garrison += d.men; dropArmy(S, d); }
}

// Leaders on the losing side can be killed or captured.
function aftermath(S, l, by, v) {
  const p = P(S, l.owner);
  if (l.lead) {
    const r = N(S, p.ruler);
    const x = rand(S);
    if (x < 0.12) { log(S, 'death', `${r.name} fell at ${v.name}.`, { prov: v.id, pid: l.owner }); killNpc(S, r, 'battle'); }
    else if (x < 0.34 && by != null) capture(S, r, by, v);
    l.lead = false;
  }
  const g = l.general && N(S, l.general);
  if (g && chance(S, 0.32)) {
    l.general = null;
    if (by != null && chance(S, 0.75)) capture(S, g, by, v);
    else { log(S, 'death', `${g.name}, general of House ${p.house}, was killed at ${v.name}.`, { prov: v.id, pid: l.owner }); killNpc(S, g, 'battle'); }
  }
}
export function capture(S, n, by, v) {
  n.captiveOf = by;
  n.hidden = false; // everyone saw it. A kidnapping sets this to true afterwards
  n.captivity = (n.captivity || 0) + 1;
  if (n.role === 'ruler') for (const a of S.armies) if (a.owner === n.court) a.lead = false;
  n.resolve = Math.round(clamp(n.loyalty * 0.9 + 10));
  for (const a of S.armies) if (a.general === n.id) a.general = null;
  log(S, 'captive', `${n.name} of House ${P(S, n.court).house} was taken prisoner${v ? ` at ${v.name}` : ''}.`, { pid: n.court, prov: v?.id });
  tell(S, by, 'captive', `${n.name} is in your dungeon. Ransom them, win them over, or end it.`);
}

function afterWin(S, a, v, b) {
  if (b.relief) {
    v.siege = null;
    a.status = 'camp'; a.target = null;
    log(S, 'siege', `The siege of ${v.name} has been broken.`, { prov: v.id });
    return;
  }
  if (a.raid != null) return burn(S, a, v);
  if ((v.b.walls || 0) > 0 && v.garrison > 30) return startSiege(S, v, a);
  takeProvince(S, v, a);
}

function startSiege(S, v, a) {
  a.status = 'siege'; a.target = null; a.path = []; a.loc = v.id;
  v.siege = { by: a.owner, army: a.id, supplies: 2 + v.b.walls + (v.kind === 'capital' ? 1 : 0), order: 'starve', defOrder: 'hold', since: S.turn };
  if (S.v === 2) v.siege.due = S.now + S.seasonMs;
  log(S, 'siege', `${lordName(S, a.owner)} has laid siege to ${v.name}.`, { prov: v.id, pid: a.owner });
  tell(S, v.owner, 'warning', `${v.name} is surrounded. You have food behind the walls for ${v.siege.supplies} seasons.`, { prov: v.id, level: 1 });
}

export function runSieges(S) {
  for (const v of S.provinces) {
    const s = v.siege;
    if (!s || v.lock) continue;
    if (S.v === 2) {
      if (s.due > S.now) continue;
      s.due = S.now + S.seasonMs;
    }
    const a = army(S, s.army);
    if (!a || a.men < 60) { v.siege = null; if (a) dropArmy(S, a); log(S, 'siege', `The siege of ${v.name} melted away.`, { prov: v.id }); continue; }
    if (s.order === 'lift') { v.siege = null; goHome(S, a); log(S, 'siege', `${lordName(S, s.by)} has abandoned the siege of ${v.name}.`, { prov: v.id }); continue; }
    if (s.defOrder === 'yield') { log(S, 'siege', `${v.name} opened its gates and surrendered.`, { prov: v.id }); takeProvince(S, v, a); continue; }
    const wall = 1 + v.b.walls * 0.42;
    if (s.defOrder === 'sally') {
      s.defOrder = 'hold';
      const won = v.garrison * (0.8 + rand(S) * 0.5) > armyPower(S, a) * 0.75;
      v.garrison = Math.round(v.garrison * (won ? 0.85 : 0.6));
      a.men = Math.round(a.men * (won ? 0.6 : 0.88));
      a.morale = clamp(a.morale - (won ? 20 : 4));
      log(S, 'siege', won ? `The garrison of ${v.name} burst out at dawn and burned the siege camp.` : `The garrison of ${v.name} tried to break out and was thrown back.`, { prov: v.id });
      if (won && a.men < 250) { v.siege = null; goHome(S, a); continue; }
    }
    if (s.order === 'bribe') {
      s.order = 'starve';
      const p = P(S, s.by);
      if (p.res.gold >= 120) {
        p.res.gold -= 120;
        const weak = v.owner == null ? null : atCourt(S, v.owner).filter((n) => n.role !== 'ruler' && (n.loyalty < 38 || n.agentOf === s.by) && !n.double && n.fear < 60)[0];
        if (weak || chance(S, v.kind === 'capital' ? 0.06 : 0.12)) {
          log(S, 'siege', `Somebody opened the gates of ${v.name} in the night.`, { prov: v.id });
          if (weak) {
            record(S, 'gate', s.by, v.owner, `The gates of ${v.name} were opened from inside.`, [
              { text: 'The gate was unlocked with a key, not broken.', points: null },
              { text: `${weak.name} was the last person seen near the gatehouse.`, points: s.by },
            ]);
            remember(S, weak, 'opened the gate for gold');
          }
          takeProvince(S, v, a);
          continue;
        }
        tell(S, s.by, 'army', `Your 120 gold went over the wall at ${v.name}. The gate stayed shut.`);
      } else tell(S, s.by, 'army', 'You do not have the 120 gold needed for a bribe.');
    }
    if (s.order === 'storm') {
      s.order = 'starve';
      const ap = armyPower(S, a) * (0.85 + rand(S) * 0.3);
      const dp = v.garrison * wall * (s.supplies <= 1 ? 0.7 : 1) * (0.85 + rand(S) * 0.3);
      if (ap > dp) {
        a.men = Math.round(a.men * (1 - 0.12 - 0.25 * (dp / ap)));
        log(S, 'siege', `${lordName(S, s.by)}'s men are over the walls. ${v.name} has fallen.`, { prov: v.id });
        P(S, s.by).wins++;
        takeProvince(S, v, a);
      } else {
        a.men = Math.round(a.men * 0.62); v.garrison = Math.round(v.garrison * (1 - 0.3 * (ap / dp)));
        a.morale = clamp(a.morale - 18);
        log(S, 'siege', `The assault on ${v.name} failed. The ditch is full.`, { prov: v.id });
      }
      continue;
    }
    s.supplies--;
    a.men = Math.round(a.men * (S.season === 3 ? 0.9 : 0.96));
    if (s.supplies <= 0) {
      log(S, 'siege', `${v.name} ate its last horse and opened the gates.`, { prov: v.id });
      takeProvince(S, v, a);
    } else tell(S, v.owner, 'warning', `${v.name} can hold for ${s.supplies} more season${s.supplies > 1 ? 's' : ''}.`, { prov: v.id, level: 1 });
  }
}

export function takeProvince(S, v, a) {
  const by = a.owner, old = v.owner;
  v.siege = null;
  wrong(S, old, by, 20);
  v.pop = Math.round(v.pop * 0.93);
  a.target = null; a.path = []; a.status = 'camp';
  if (v.kind === 'home') {
    // Nobody is eliminated. A beaten lord kneels and keeps playing.
    const p = P(S, old);
    const loot = Math.floor(p.res.gold * 0.5);
    p.res.gold -= loot; P(S, by).res.gold += loot;
    p.liege = by;
    for (const q of S.players) if (q.id !== by && q.liege === old) q.liege = by;
    if (P(S, by).liege === old) P(S, by).liege = null;
    v.garrison = Math.max(150, Math.round(v.garrison * 0.5));
    v.unrest = clamp(v.unrest + 15);
    S.pacts = S.pacts.filter((x) => !pactsBetween(S, by, old).includes(x));
    for (const x of S.armies) if (x.status === 'camp' && x.loc === v.id && x.owner !== by && x.owner !== old) goHome(S, x);
    goHome(S, a);
    log(S, 'capture', `${v.name} has fallen. House ${p.house} kneels to ${lordName(S, by)}, who takes ${loot} gold from the vault.`, { prov: v.id, pid: by, old });
    return;
  }
  v.owner = by;
  v.takenTurn = S.turn;
  const stay = Math.min(200, Math.round(a.men * 0.2));
  v.garrison = stay + (v.kind === 'capital' ? 150 : 0);
  a.men -= stay;
  v.unrest = clamp(v.unrest + (v.kind === 'capital' ? 10 : 22));
  log(S, 'capture', `${lordName(S, by)} has taken ${v.name}${old != null ? ` from ${lordName(S, old)}` : ''}.`, { prov: v.id, pid: by, old });
  if (v.kind === 'capital') crown(S, by);
}

export function crown(S, pid) {
  S.throne = { king: pid, since: S.turn, held: 0, defy: [], traitor: null, tribute: 1 };
  if (S.v === 2) {
    S.throne.reign = nid(S);
    S.throne.winAt = S.now + THRONE_SEASONS * S.seasonMs;
    S.prompts = S.prompts.filter(q => q.kind !== 'kneel');
  }
  for (const p of S.players) if (p.id !== pid) {
    ask(S, p.id, {
      kind: 'kneel', title: 'There is a new king', def: 'defy',
      text: `${N(S, P(S, pid).ruler).name} of ${lordName(S, pid)} wears the crown. If nobody takes the capital within four seasons, the game is over. A lord who kneels pays tribute. A lord who defies the crown pays nothing.`,
      options: [{ id: 'defy', label: 'Defy the crown' }, { id: 'kneel', label: 'Kneel, for now' }],
    });
    S.throne.defy.push(p.id);
  }
  log(S, 'crown', `${N(S, P(S, pid).ruler).name} of House ${P(S, pid).house} has been crowned.`, { pid, prov: 0 });
}

function join(S, into, a) {
  const t = into.men + a.men;
  into.quality = (into.quality * into.men + a.quality * a.men) / t;
  into.morale = (into.morale * into.men + a.morale * a.men) / t;
  into.men = t;
  into.general ??= a.general;
  into.lead ||= a.lead;
  dropArmy(S, a);
}
function mergeCamps(S) {
  const seen = {};
  for (const a of [...S.armies]) {
    if (a.status !== 'camp' || a.lock || S.provinces[a.loc].lock) continue;
    const k = a.owner + ':' + a.loc + ':' + a.merc;
    if (seen[k]) join(S, seen[k], a); else seen[k] = a;
  }
}
