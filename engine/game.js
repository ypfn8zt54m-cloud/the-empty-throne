import { startClock, nextDueAt, reaction, DECISION } from './time.js';
import { endTurn, advance } from './legacy.js';
// The game itself: setup, player actions and what happens each season.
import { makeWorld, findPath, SEASONS, GOODS, REGIONS } from '../shared/world.js';
import { TAX, RATIONS, PAY, BUILDINGS, PLOTS, AMBITIONS, PRICES, THRONE_SEASONS, SEASON_MINUTES, MAX_LEVY, RAID } from '../content/rules.js';
import { EVENTS, LAWS } from '../content/events.js';
import { WANTS, TRAITS } from '../content/people.js';
import { REFUSALS } from '../content/letters.js';
import {
  P, N, clamp, rand, chance, pick, ri, nid, log, tell, ask, remember, feel, honour, has, record,
  lands, atCourt, court, holder, armiesOf, captives, missing, lordName, skill, allied, pactsBetween, addPact,
  makeNpc, fillCourt, killNpc, wrong,
} from './core.js';
import { makeArmy, army, dropArmy, goHome, moveArmies, finishBattles, runSieges } from './war.js';
import { settleVillages, resettle, waste } from './raid.js';
import { runPlots, spyReports, investigate } from './plots.js';
import { botTurn, botAnswer, keepWord } from './ai.js';
import { botOffer } from './envoy.js';

export const COLORS = ['#a8232b', '#2456a6', '#d19a1c', '#2f7a4a', '#6d3b8c'];

// `land` comes from engine/realm.js. Without one the game uses the round island of older saves.
export function createGame({ seed, players, minutes = SEASON_MINUTES.usual, land = null }) {
  const n = players.length;
  if (n < 2 || n > 5) throw new Error('The game needs 2 to 5 lords.');
  if (!SEASON_MINUTES.choices.includes(minutes)) throw new Error('Pick how long a season lasts.');
  if (land && land.n !== n) throw new Error('That land was drawn for another number of lords.');
  const w = land ?? makeWorld(seed, n);
  const S = {
    v: 2, seed, n, rng: seed ^ 0x2f6e2b1, ids: 0, turn: 0, season: 0, year: 1, phase: 'live',
    battles: [], prompts: [], offers: [], pacts: [], plots: [], truths: [],
    log: [], npcs: {}, armies: [], law: null, throne: { king: null, since: null, held: 0, defy: [], traitor: null, tribute: 1 },
    winner: null, players: [], provinces: [],
  };
  if (land) S.land = { v: land.v, seed: land.seed, title: land.title };
  S.provinces = w.provinces.map((p) => ({
    id: p.id, name: p.name, kind: p.kind, inner: !!p.inner, biome: p.biome, resource: p.resource, adj: [...p.adj], x: p.x, z: p.z ?? p.y,
    homeOf: p.homeOf ?? null, owner: p.homeOf ?? null,
    pop: p.kind === 'capital' ? 14000 : p.kind === 'home' ? 9000 : ri(S, 32, 48) * 100,
    unrest: p.kind === 'home' ? 20 : 30,
    garrison: p.kind === 'capital' ? 1300 : p.kind === 'home' ? 300 : ri(S, 26, 44) * 10,
    b: p.kind === 'capital' ? { walls: 3 } : p.kind === 'home' ? { walls: 1 } : {},
    siege: null, takenTurn: -9,
  }));
  if (land) settleVillages(S, land);
  // Lords are dealt their land at random.
  const seats = players.map((_, i) => i);
  for (let i = n - 1; i > 0; i--) { const j = ri(S, 0, i); [seats[i], seats[j]] = [seats[j], seats[i]]; }
  const goals = [...AMBITIONS].sort(() => rand(S) - 0.5);
  players.forEach((pl, i) => {
    const home = S.provinces.find((v) => v.homeOf === seats[i]);
    S.players.push({
      id: i, name: pl.name, house: pl.house, color: pl.color, emblem: pl.emblem, bot: !!pl.bot,
      home: home.id, region: home.biome, ruler: null,
      res: { gold: 180, grain: 230, iron: 25, timber: 30, salt: 15, horses: 10 },
      tax: 2, rations: 1, pay: 1, ap: { peasants: 58, nobles: 58, clergy: 58, merchants: 58 },
      honour: 60, dread: 10, liege: null, inbox: [], wins: 0, lastWar: 0,
      ambition: { ...goals[i], done: false }, seenTurn: 0, last: {},
    });
  });
  for (const p of S.players) S.provinces[p.home].owner = p.id;
  for (const p of S.players) {
    const s = chance(S, 0.5) ? 'm' : 'f';
    const r = makeNpc(S, p.id, 'ruler', { family: p.house, age: ri(S, 30, 46), sex: s });
    p.ruler = r.id;
    makeNpc(S, p.id, 'spouse', { family: p.house, age: ri(S, 28, 44), sex: s === 'm' ? 'f' : 'm' });
    makeNpc(S, p.id, 'heir', { family: p.house, age: ri(S, 16, 20) });
    makeNpc(S, p.id, 'heir', { family: p.house, age: ri(S, 9, 14) });
    fillCourt(S, p.id);
    makeArmy(S, p.id, p.home, p.region === 'coast' ? 280 : p.region === 'marches' ? 430 : 380, { status: 'camp', quality: baseQuality(S, p) });
    tell(S, p.id, 'story', `The king is dead and left no heir. You hold ${S.provinces[p.home].name} in ${REGIONS[p.region].label}. ${REGIONS[p.region].strong}. ${REGIONS[p.region].weak}.`);
  }
  log(S, 'story', 'The king is dead, and the throne is empty.', { prov: 0 });
  startClock(S, false, minutes);
  return S;
}

const baseQuality = (S, p) => (p.region === 'marches' ? 4 : 3) + (S.provinces[p.home].b.barracks || 0);
export const active = (S) => (S.phase === 'turns' ? S.order[S.at] : null);

// ---------------------------------------------------------------- actions

const int = (v, lo, hi, what = 'number') => {
  if (!Number.isInteger(v) || v < lo || v > hi) throw new Error(`That ${what} is not allowed.`);
  return v;
};
const need = (ok, msg) => { if (!ok) throw new Error(msg); };
const own = (table, key) => (typeof key === 'string' && Object.hasOwn(table, key) ? table[key] : null);

export function act(S, pid, a) {
  need(S.winner == null, 'The game is over.');
  const p = P(S, pid);
  need(p && a && typeof a === 'object', 'Unknown player.');
  need(!S.paused, 'The table is paused.');
  const legacy = S.v === 1;
  const f = own(FREE, a.type);
  if (f) {
    f(S, p, a);
    if (legacy) advance(S);
    return;
  }
  if (legacy) {
    need(active(S) === pid, 'Finish the saved rotation in order.');
    if (a.type === 'end') return endTurn(S);
  }
  const w = own(WORD, a.type);
  const action = w || own(DECREE, a.type);
  need(action, 'Unknown action. Refresh your phone.');
  const key = w ? 'word' : 'decree';
  need(legacy ? !p[key] : p[key + 'At'] <= S.now, w ? 'Your private word is not ready.' : 'Your decree is not ready.');
  action(S, p, a);
  if (legacy) p[key] = true;
  else p[key + 'At'] = S.now + S.seasonMs;
}

const other = (S, p, id) => { int(id, 0, S.players.length - 1, 'lord'); need(id !== p.id, 'Pick another lord.'); return P(S, id); };
const mine = (S, p, id) => { const v = S.provinces[id]; need(v && !v.lock && v.owner === p.id, 'That is not your land.'); return v; };
const myArmy = (S, p, id) => { const a = army(S, id); need(a && !a.lock && a.owner === p.id, 'That is not your army.'); return a; };
const goods = (o) => {
  const r = {};
  for (const g of GOODS) { const v = o?.[g] ?? 0; int(v, 0, 9999, 'amount'); if (v) r[g] = v; }
  return r;
};
const afford = (p, cost) => GOODS.every((g) => p.res[g] >= (cost[g] || 0));
const pay = (p, cost) => { need(afford(p, cost), 'You cannot afford that.'); for (const g of GOODS) p.res[g] -= cost[g] || 0; };

// Actions with no recharge.
const FREE = {
  answer(S, p, a) {
    const q = S.prompts.find((x) => x.id === a.id && x.pid === p.id);
    need(q, 'That question has already been answered.');
    const o = q.options.find((x) => x.id === a.option);
    need(o, 'Pick one of the options.');
    if (S.v === 2 && q.kind === 'event' && o.id !== q.def) {
      const e = EVENTS.find(x => x.id === q.data.event);
      need(GOODS.every(g => p.res[g] + (e.options[o.id].effects?.[g] || 0) >= 0), 'You cannot afford that.');
    }
    if (q.kind === 'confession' && o.id === 'stop') need(p.res.gold >= 20, 'You need 20 gold.');
    settle(S, q, o.id);
  },
  govern(S, p, a) {
    const changes = {};
    for (const k of ['tax', 'rations', 'pay']) if (a[k] != null) changes[k] = int(a[k], 0, k === 'tax' ? 4 : 2, k);
    if (S.v === 2) accrue(S, p);
    Object.assign(p, changes);
  },
  offer(S, p, a) {
    const o = other(S, p, a.to);
    const give = goods(a.give), want = goods(a.want);
    const pact = ['peace', 'alliance', 'marriage'].includes(a.pact) ? a.pact : null;
    const giveNpc = a.giveNpc ? N(S, a.giveNpc) : null, wantNpc = a.wantNpc ? N(S, a.wantNpc) : null;
    need(!giveNpc || giveNpc.captiveOf === p.id, 'You are not holding that prisoner.');
    need(!wantNpc || (wantNpc.captiveOf === o.id && !missing(S, wantNpc)), 'They are not holding that prisoner.');
    need(Object.keys(give).length || Object.keys(want).length || pact || giveNpc || wantNpc, 'The offer is empty.');
    need(afford(p, give), 'You do not have what you are offering.');
    need(S.offers.filter((x) => x.from === p.id).length < 6, 'You already have six offers waiting.');
    const f = { id: nid(S), from: p.id, to: o.id, give, want, pact, giveNpc: giveNpc?.id ?? null, wantNpc: wantNpc?.id ?? null, note: String(a.note ?? '').slice(0, 140), turn: S.turn };
    need(S.offers.filter(x => x.from === p.id && x.to === o.id).length < 3, 'Three offers are already waiting with that house.');
    S.offers.push(f);
    if (giveNpc?.court === o.id) giveNpc.hidden = false; // naming a price tells them who has their person
    if (S.v === 2) {
      f.expires = S.now + 3 * S.seasonMs;
      f.given = giveNpc?.captivity || 0;
      f.wanted = wantNpc?.captivity || 0;
      if (o.bot) f.replyAt = reaction(S);
      return;
    }
    if (o.bot) botOffer(S, f, { accept: () => FREE.accept(S, o, f), refuse: () => FREE.refuse(S, o, f) });
  },
  accept(S, p, a) {
    const f = S.offers.find((x) => x.id === a.id && x.to === p.id);
    need(f, 'That offer is gone.');
    const o = P(S, f.from);
    need(afford(o, f.give), `${lordName(S, o.id)} can no longer pay for this.`);
    need(afford(p, f.want), 'You cannot afford that.');
    const gn = f.giveNpc && N(S, f.giveNpc), wn = f.wantNpc && N(S, f.wantNpc);
    need(!gn || (gn.alive && gn.captiveOf === o.id), 'That prisoner is no longer there.');
    need(!wn || (wn.alive && wn.captiveOf === p.id), 'That prisoner is no longer there.');
    need((gn?.captivity || 0) === (f.given || 0) && (wn?.captivity || 0) === (f.wanted || 0), 'That ransom has expired.');
    need(!f.pact || !pactsBetween(S, p.id, o.id).some(x => x.type === f.pact), 'That pact already exists.');
    pay(o, f.give); pay(p, f.want);
    for (const g of GOODS) { p.res[g] += f.give[g] || 0; o.res[g] += f.want[g] || 0; }
    for (const [n, to] of [[gn, p.id], [wn, o.id]]) if (n) { n.captivity = (n.captivity || 0) + 1; n.captiveOf = n.court === to ? null : to; if (n.captiveOf == null) feel(n, 14, 0); }
    if (f.pact) {
      addPact(S, o.id, p.id, f.pact);
      wrong(S, o.id, p.id, -25); wrong(S, p.id, o.id, -25);
      if (f.pact !== 'peace') log(S, 'pact', f.pact === 'marriage' ? `Houses ${o.house} and ${p.house} are joined by marriage.` : `Houses ${o.house} and ${p.house} have sworn an alliance.`, { pid: o.id });
      else log(S, 'pact', `Houses ${o.house} and ${p.house} have sworn peace.`, { pid: o.id });
    }
    for (const trader of [p, o]) if (trader.tradeSeason !== S.turn) {
      trader.ap.merchants = clamp(trader.ap.merchants + 2);
      trader.tradeSeason = S.turn;
    }
    S.offers = S.offers.filter((x) => x !== f);
    tell(S, o.id, 'deal', `${lordName(S, p.id)} accepted your offer.`);
  },
  refuse(S, p, a) {
    const f = S.offers.find((x) => x.id === a.id && (x.to === p.id || x.from === p.id));
    need(f, 'That offer is gone.');
    S.offers = S.offers.filter((x) => x !== f);
    if (f.to !== p.id) return;
    const why = p.bot && own(REFUSALS, a.why);
    tell(S, f.from, 'deal', `${lordName(S, p.id)} refused your offer.${why ? ` "${why}"` : ''}`);
    // Paying for peace was a demand. Refusing one is remembered.
    wrong(S, f.from, p.id, f.pact === 'peace' && f.want.gold ? 14 : 2);
  },
  siege(S, p, a) {
    const v = S.provinces[a.prov];
    need(v?.siege, 'There is no siege there.');
    if (v.siege.by === p.id) { need(['starve', 'storm', 'bribe', 'lift'].includes(a.order), 'Unknown order.'); v.siege.order = a.order; }
    else if (v.owner === p.id) { need(['hold', 'sally', 'yield'].includes(a.order), 'Unknown order.'); v.siege.defOrder = a.order; }
    else throw new Error('That is not your siege.');
  },
  recall(S, p, a) {
    const x = myArmy(S, p, a.army);
    need(x.status === 'march' || (x.status === 'camp' && x.loc !== p.home), 'That army cannot be recalled.');
    x.morale = clamp(x.morale - 12);
    goHome(S, x);
  },
  disband(S, p, a) {
    const x = myArmy(S, p, a.army);
    need(x.status === 'camp' && S.provinces[x.loc].owner === p.id, 'Bring them home first.');
    if (!x.merc) S.provinces[x.loc].pop += x.men;
    dropArmy(S, x);
  },
  garrison(S, p, a) {
    const x = myArmy(S, p, a.army);
    const v = S.provinces[x.loc];
    need(!v.lock && x.status === 'camp' && v.owner === p.id && !x.merc, 'That army cannot do that.');
    v.garrison += int(a.men, 1, x.men, 'number of men');
    x.men -= a.men;
    if (x.men < 1) dropArmy(S, x);
  },
  market(S, p, a) {
    need(Object.hasOwn(PRICES, a.good), 'Unknown goods.');
    const q = int(a.qty, 1, 500, 'amount');
    if (a.buy) { pay(p, { gold: Math.ceil(q * PRICES[a.good]) }); p.res[a.good] += q; }
    else { pay(p, { [a.good]: q }); p.res.gold += Math.floor(q * PRICES[a.good] * 0.45); }
  },
  prisoner(S, p, a) {
    const n = N(S, a.npc);
    need(n?.alive && n.captiveOf === p.id, 'That prisoner is not yours.');
    if (a.what === 'release') {
      n.captiveOf = null; feel(n, 0, -10); honour(S, p.id, 7);
      wrong(S, n.court, p.id, -20);
      log(S, 'captive', `${lordName(S, p.id)} let ${n.name} go home, and asked for nothing.`, { pid: p.id });
    } else if (a.what === 'execute') {
      p.dread = clamp(p.dread + 16); honour(S, p.id, n.age < 16 ? -25 : -12);
      wrong(S, n.court, p.id, 35);
      for (const m of atCourt(S, p.id)) if (m.role !== 'ruler') feel(m, -3, 12);
      log(S, 'execution', `${lordName(S, p.id)} executed ${n.name} of House ${P(S, n.court).house}.`, { pid: p.id, prov: p.home });
      killNpc(S, n, 'execution');
    } else throw new Error('Unknown choice.');
  },
  crown(S, p, a) {
    need(S.throne.king === p.id, 'You are not the king.');
    if (a.traitor != null) other(S, p, a.traitor);
    if (a.tribute != null) S.throne.tribute = int(a.tribute, 0, 2, 'tribute');
    if (a.traitor !== undefined) {
      if (a.traitor !== null) { other(S, p, a.traitor); if (S.throne.traitor !== a.traitor) { wrong(S, a.traitor, p.id, 15); log(S, 'crown', `The king has declared ${lordName(S, a.traitor)} a traitor. Nobody loses honour for attacking them.`, { pid: a.traitor }); } }
      S.throne.traitor = a.traitor;
    }
  },
  kneel(S, p, a) {
    need(S.throne.king != null && S.throne.king !== p.id, 'There is no king to answer to.');
    S.prompts = S.prompts.filter(q => q.kind !== 'kneel' || q.pid !== p.id);
    S.throne.defy = S.throne.defy.filter((x) => x !== p.id);
    if (a.defy) S.throne.defy.push(p.id);
  },
  rebel(S, p) {
    need(p.liege != null, 'You kneel to nobody.');
    log(S, 'betrayal', `House ${p.house} rises against ${lordName(S, p.liege)}.`, { pid: p.id, prov: p.home });
    honour(S, p.id, -5);
    wrong(S, p.liege, p.id, 15);
    p.liege = null; p.lastWar = S.turn;
  },
  accuse(S, p, a) {
    const t = S.truths.find((x) => x.id === a.truth && x.victim === p.id && !x.closed && (S.v === 1 || x.expires > S.now));
    need(t, 'There is nothing to accuse them of.');
    need(t.found >= 2, 'You need more evidence first.');
    const o = other(S, p, a.pid);
    t.closed = true;
    const points = t.clues.slice(0, t.found).some((c) => c.points === o.id);
    if (o.id === t.by || points) wrong(S, p.id, o.id, 35); else wrong(S, o.id, p.id, 15);
    if (o.id === t.by) {
      honour(S, o.id, -24);
      if (t.npc && N(S, t.npc).captiveOf === o.id) N(S, t.npc).hidden = false;
      log(S, 'plot', `${lordName(S, p.id)} has proved it: ${lordName(S, o.id)} was behind it. ${t.text}`, { pid: o.id, prov: p.home });
    } else if (points) {
      honour(S, o.id, -14);
      log(S, 'plot', `${lordName(S, p.id)} accuses ${lordName(S, o.id)}, and the evidence agrees. ${t.text}`, { pid: o.id, prov: p.home });
      tell(S, t.by, 'plot', `${lordName(S, o.id)} is being blamed for what you did.`);
    } else {
      honour(S, p.id, -9);
      log(S, 'plot', `${lordName(S, p.id)} accused ${lordName(S, o.id)} and could not prove it.`, { pid: p.id, prov: p.home });
    }
  },
  spyLie(S, p, a) {
    const n = N(S, a.npc);
    need(n?.court === p.id && n.double, 'They are not feeding anyone lies.');
    need(['weak', 'strong'].includes(a.lie), 'Unknown lie.');
    n.lie = a.lie;
  },
};

// Private word: how you treat a single person.
const WORD = {
  gift(S, p, a) { const n = mineNpc(S, p, a.npc); pay(p, { gold: 25 }); feel(n, WANTS[n.want].gift, -3); remember(S, n, 'you gave them a gift'); },
  praise(S, p, a) { const n = mineNpc(S, p, a.npc); feel(n, WANTS[n.want].praise, -4); remember(S, n, 'you praised them in front of everyone'); },
  threaten(S, p, a) { const n = mineNpc(S, p, a.npc); feel(n, -12, has(n, 'brave') ? 8 : 28); p.dread = clamp(p.dread + 3); remember(S, n, 'you threatened them'); },
  dismiss(S, p, a) {
    const n = mineNpc(S, p, a.npc);
    need(!['ruler', 'spouse', 'heir'].includes(n.role), 'You cannot dismiss family.');
    n.alive = false; n.how = 'left';
    if (n.agentOf != null) tell(S, n.agentOf, 'spy', `${n.name} was sent away from court. You have lost your eyes there.`);
  },
  hang(S, p, a) {
    const n = mineNpc(S, p, a.npc);
    const guilty = n.agentOf != null && !n.double;
    p.dread = clamp(p.dread + 12);
    honour(S, p.id, guilty ? -1 : -8);
    for (const m of atCourt(S, p.id)) if (m !== n && m.role !== 'ruler') feel(m, guilty ? -1 : -9, 16);
    log(S, 'execution', `${n.name} was hanged at ${S.provinces[p.home].name}${n.role === 'spouse' || n.role === 'heir' ? ', by their own family' : ''}.`, { pid: p.id, prov: p.home });
    const master = n.agentOf;
    killNpc(S, n, 'execution');
    if (master != null) tell(S, master, 'spy', `${n.name} has been hanged. You do not know what they said first.`);
    tell(S, p.id, 'court', guilty ? `A search of ${n.name}'s room found letters in code. You were right.` : `A search of ${n.name}'s room found nothing at all.`);
  },
  investigate(S, p) { investigate(S, p.id); },
  persuade(S, p, a) {
    const n = N(S, a.npc);
    need(n?.alive && n.captiveOf === p.id, 'That prisoner is not yours.');
    need(!['ruler', 'spouse', 'heir'].includes(n.role), 'Blood does not change sides.');
    const gift = a.gold ? 30 : 0;
    pay(p, { gold: gift });
    n.resolve -= 14 + (gift ? 12 : 0) + (p.honour > 60 ? 6 : 0) + (p.dread > 60 ? 8 : 0) + ri(S, 0, 8);
    if (n.resolve > 0) { tell(S, p.id, 'captive', n.resolve > 40 ? `${n.name} spat on the floor.` : `${n.name} is listening now.`); return; }
    const old = n.court;
    const faking = n.loyalty > 62 && chance(S, 0.45);
    n.court = p.id; n.captiveOf = null;
    if (faking) { n.agentOf = old; n.double = false; n.loyalty = 25; tell(S, old, 'spy', `A message from ${n.name}: "They think I am theirs. I am not."`); }
    else { n.loyalty = 58; n.agentOf = null; n.double = false; }
    if (holder(S, p.id, n.role) && holder(S, p.id, n.role) !== n) {
      const cur = atCourt(S, p.id).find((m) => m.role === n.role && m !== n);
      if (n.role === 'general') { cur.role = 'captain'; feel(cur, -14, 0); remember(S, cur, 'you gave their post to a former enemy'); } else n.role = 'courtier';
    }
    remember(S, n, 'you gave them a second life');
    log(S, 'captive', `${n.name} has sworn themselves to ${lordName(S, p.id)}.`, { pid: p.id });
  },
};
const mineNpc = (S, p, id) => { const n = N(S, id); need(n?.alive && n.court === p.id && n.captiveOf == null && n.role !== 'ruler', 'They are not at your court.'); return n; };

// Royal decree: the big moves.
const DECREE = {
  build(S, p, a) {
    const v = mine(S, p, a.prov);
    const b = own(BUILDINGS, a.what);
    need(b, 'Unknown building.');
    need(!v.siege, 'You cannot build under siege.');
    const lvl = v.b[a.what] || 0;
    need(lvl < b.max, 'That is as good as it gets.');
    pay(p, { gold: b.gold * (lvl + 1), timber: b.timber * (lvl + 1) });
    v.b[a.what] = lvl + 1;
    log(S, 'build', a.what === 'watchtower' ? `Builders are busy at ${v.name}.` : `${v.name}: ${b.label.toLowerCase()} raised to level ${lvl + 1}.`, { prov: v.id, pid: p.id });
  },
  raise(S, p, a) {
    const v = mine(S, p, a.prov);
    need(!v.siege, 'You cannot raise men under siege.');
    const max = levyRoom(S, v);
    need(max >= 50, 'There is nobody left to call here.');
    int(a.men, 50, max, 'number of men');
    pay(p, { gold: Math.ceil(a.men * 0.045), iron: Math.ceil(a.men * 0.008) });
    v.pop -= a.men;
    let q = baseQuality(S, p) + (v.b.barracks || 0) * (v.id === p.home ? 0 : 1);
    if (p.res.horses >= 8) { p.res.horses -= 8; q += 0.6; }
    makeArmy(S, p.id, v.id, a.men, { quality: Math.min(7, q), morale: PAY[p.pay].morale });
  },
  hire(S, p, a) {
    need(S.law?.id !== 'no-mercenaries', 'The council has banned mercenaries this year.');
    const men = int(a.men, 200, 1000, 'number of men');
    pay(p, { gold: Math.ceil(men * 0.2) });
    makeArmy(S, p.id, p.home, men, { quality: 4.5, morale: 60, merc: true, status: 'camp' });
  },
  march(S, p, a) {
    const x = myArmy(S, p, a.army);
    need(x.status === 'camp', x.status === 'muster' ? 'They are still gathering. Ready next season.' : 'That army is busy.');
    const v = S.provinces[a.target];
    need(v && v.id !== x.loc, 'Pick somewhere else.');
    const path = findPath(S.provinces, x.loc, v.id);
    need(path, 'There is no road there.');
    // With `raid`, the number of a village, they burn it and ride home. Without it they mean to stay.
    if (a.raid != null) {
      const village = v.villages?.find((y) => y.id === a.raid);
      need(village, 'There is no such village.');
      need(!village.burnt, `${village.name} is ash already.`);
      need(v.owner !== p.id, 'Those are your own people.');
      need(x.men >= RAID.least, `A raid needs at least ${RAID.least} men.`);
      need(a.feint == null || a.feint !== v.owner, 'Nobody burns their own villages. Fly other banners.');
    }
    if (a.lead) {
      need(N(S, p.ruler).captiveOf == null, 'You are in a dungeon.');
      need(!armiesOf(S, p.id).some(y => y.lock && y.lead), 'You are already in battle.');
    }
    if (a.feint != null) {
      other(S, p, a.feint);
      need(p.res.gold >= 20, 'You cannot afford that.');
    }
    if (a.general) {
      const g = N(S, a.general);
      need(g?.alive && g.court === p.id && g.captiveOf == null && ['general', 'captain', 'champion'].includes(g.role), 'They cannot lead an army.');
      need(!S.armies.some((y) => y !== x && y.general === g.id), `${g.name} is leading another army.`);
      x.general = g.id;
    } else x.general = null;
    x.lead = !!a.lead;
    if (x.lead) {
      need(N(S, p.ruler).captiveOf == null, 'You are in a dungeon.');
      for (const y of armiesOf(S, p.id)) if (y !== x) y.lead = false;
    }
    x.feint = null;
    if (a.raid != null) x.raid = a.raid; else delete x.raid;
    if (a.feint != null) { const o = other(S, p, a.feint); pay(p, { gold: 20 }); x.feint = o.id; }
    if (S.v === 2) x.due = S.now + S.seasonMs;
    x.path = path; x.target = v.id; x.status = 'march'; x.against = v.owner;
  },
  feast(S, p) {
    pay(p, { gold: 60, grain: 25 });
    p.ap.nobles = clamp(p.ap.nobles + 16);
    for (const n of atCourt(S, p.id)) if (n.role !== 'ruler') feel(n, ri(S, 5, 11), -5);
    log(S, 'feast', `There is a feast at ${S.provinces[p.home].name}. You can hear it from the road.`, { pid: p.id, prov: p.home });
  },
  plot(S, p, a) {
    const o = other(S, p, a.target);
    const d = own(PLOTS, a.what);
    need(d, 'Unknown plot.');
    let npc = null;
    if (d.needsNpc) {
      const n = N(S, a.npc);
      need(n?.alive && n.court === o.id && n.captiveOf == null, 'They are not at that court.');
      need(a.what !== 'recruit' || (n.role !== 'ruler' && n.agentOf !== p.id), 'That will not work on them.');
      npc = n.id;
    }
    let frame = null;
    if (a.frame != null) { frame = other(S, p, a.frame).id; need(frame !== o.id, 'Frame somebody else.'); }
    pay(p, { gold: d.cost + (frame != null ? 30 : 0) });
    S.plots.push({ id: nid(S), by: p.id, type: a.what, target: o.id, npc, frame, ...(S.v === 1 ? { left: d.turns } : { due: S.now + d.turns * S.seasonMs }) });
  },
  pardon(S, p) {
    pay(p, { gold: 40, grain: 30 });
    for (const v of lands(S, p.id)) v.unrest = clamp(v.unrest - 18);
    p.ap.peasants = clamp(p.ap.peasants + 10); p.dread = clamp(p.dread - 6);
    log(S, 'feast', `${lordName(S, p.id)} opened the granaries and forgave old debts.`, { pid: p.id, prov: p.home });
  },
};

export function levyRoom(S, v) {
  const away = S.armies.filter((a) => a.owner === v.owner && !a.merc).reduce((s, a) => s + a.men, 0);
  const total = lands(S, v.owner).reduce((s, q) => s + q.pop, 0) + away;
  const cap = Math.floor(total * MAX_LEVY) - away;
  return Math.max(0, Math.min(cap, Math.floor(v.pop * 0.12)));
}

// Resolve all effects at one instant before accepting an order stamped at that time.
export function advanceTo(S, target) {
  if (S.phase !== 'live' || S.paused) return false;
  need(Number.isSafeInteger(target) && target >= S.now, 'Invalid clock time.');
  let changed = false;
  for (let due = nextDueAt(S); due <= target; due = nextDueAt(S)) {
    if (due <= S.now) throw new Error('Unconsumed deadline at ' + due);
    S.now = due;
    changed = true;
    const close = due === S.nextSeason;
    for (const q of [...S.prompts]) if (q.due <= due) settle(S, q, q.def);
    S.offers = S.offers.filter(f => f.expires > due);
    if (close) STEPS.economy(S);
    moveArmies(S);
    finishBattles(S);
    runSieges(S);
    runPlots(S);
    if (close) {
      STEPS.people(S);
      STEPS.events(S);
      if (S.bill) STEPS.count(S);
    } else if (S.season === 3 && !S.bill && due === S.nextSeason - DECISION) STEPS.council(S);
    checkVictory(S);
    if (S.winner != null) return true;
    if (close) {
      S.turn++;
      S.season = S.turn % 4;
      S.year = 1 + Math.floor(S.turn / 4);
      S.nextSeason += S.seasonMs;
    }
    think(S);
  }
  S.now = target;
  return changed;
}

function think(S) {
  for (const q of [...S.prompts]) if (q.replyAt <= S.now) {
    const option = botAnswer(S, q);
    try { act(S, q.pid, { type: 'answer', id: q.id, option }); }
    catch (e) { if (e.constructor !== Error) throw e; settle(S, q, q.def); }
  }
  for (const f of [...S.offers]) if (f.replyAt <= S.now) {
    botOffer(S, f, {
      accept: () => act(S, f.to, { type: 'accept', id: f.id }),
      refuse: (why) => act(S, f.to, { type: 'refuse', id: f.id, why }),
    });
  }
  for (const p of S.players) if (p.bot) {
    const go = a => {
      try { act(S, p.id, a); return true; }
      catch (e) { if (e.constructor !== Error) throw e; return false; }
    };
    keepWord(S, p, go);
    if (p.thinkAt > S.now) continue;
    botTurn(S, p.id, go);
    p.thinkAt = Math.max(S.now + S.seasonMs / 2, p.decreeAt, p.wordAt);
  }
}

export function checkVictory(S) {
  const T = S.throne;
  if (T.king == null) return;
  if (S.provinces[0].owner !== T.king) {
    S.throne = { king: null, held: 0, defy: [], traitor: null, tribute: 1 };
    S.prompts = S.prompts.filter(q => q.kind !== 'kneel');
    return;
  }
  T.held = THRONE_SEASONS - Math.ceil((T.winAt - S.now) / S.seasonMs);
  if (S.now < T.winAt) return;
  S.winner = T.king;
  S.phase = 'over';
  log(S, 'victory', `${N(S, P(S, T.king).ruler).name} of House ${P(S, T.king).house} has held the throne for a full year. The realm has a king.`, { pid: T.king, prov: 0 });
}

export function settle(S, q, option) {
  if (!S.prompts.includes(q)) return;
  S.prompts = S.prompts.filter((x) => x !== q);
  const p = P(S, q.pid);
  const d = q.data || {};
  if (q.kind === 'battle') { const b = S.battles.find((x) => x.id === d.battle); if (b) b.answers[d.side] = option; }
  else if (q.kind === 'council') { S.votes[q.pid] = option; }
  else if (q.kind === 'kneel') { S.throne.defy = S.throne.defy.filter((x) => x !== q.pid); if (option === 'defy') S.throne.defy.push(q.pid); }
  else if (q.kind === 'confession') {
    const n = N(S, d.npc);
    if (!n?.alive || n.court !== p.id || n.captiveOf != null || n.agentOf !== d.by) return;
    wrong(S, p.id, d.by, 18);
    if (option === 'kill') {
      log(S, 'execution', `${n.name} was hanged at ${S.provinces[p.home].name}.`, { pid: p.id, prov: p.home });
      record(S, 'hanging', p.id, d.by, `${n.name} was hanged.`, []);
      killNpc(S, n, 'execution');
      for (const m of atCourt(S, p.id)) if (m.role !== 'ruler') feel(m, -8, 18);
      p.dread = clamp(p.dread + 8);
      tell(S, d.by, 'spy', `${n.name} has been hanged. You do not know what they said first.`);
    } else if (option === 'stop') {
      n.agentOf = null; n.double = false; feel(n, 12, -10); p.res.gold = Math.max(0, p.res.gold - 20);
      tell(S, d.by, 'spy', `${n.name} has stopped writing.`);
    } else { n.double = true; n.lie = option; feel(n, 6, 0); }
  } else if (q.kind === 'event') {
    const e = EVENTS.find((x) => x.id === d.event);
    const o = e?.options[Number(option)];
    if (!o) return;
    applyEffects(S, p, o.effects);
    let text = o.result;
    if (o.risk && chance(S, o.risk.chance)) { applyEffects(S, p, o.risk.effects); text = o.risk.result; }
    tell(S, p.id, 'event', `${e.title}: ${text}`);
  }
}

export function applyEffects(S, p, e = {}) {
  const home = S.provinces[p.home];
  for (const [k, v] of Object.entries(e)) {
    if (GOODS.includes(k)) p.res[k] = Math.max(0, p.res[k] + v);
    else if (k in p.ap) p.ap[k] = clamp(p.ap[k] + v);
    else if (k === 'honour' || k === 'dread') p[k] = clamp(p[k] + v);
    else if (k === 'unrest') for (const l of lands(S, p.id)) l.unrest = clamp(l.unrest + v);
    else if (k === 'pop') home.pop = Math.round(home.pop * (1 + v / 100));
    else if (k === 'walls') home.b.walls = clamp((home.b.walls || 0) + v, 0, 4);
    else if (k === 'loyalty') for (const n of atCourt(S, p.id)) feel(n, v, 0);
    else if (k === 'fear') for (const n of atCourt(S, p.id)) feel(n, 0, v);
    else if (k === 'men') for (const a of armiesOf(S, p.id)) changeStrength(a, 1 + v / 100);
    else if (k === 'sickRuler' && chance(S, v / 100)) {
      N(S, p.ruler).sick = 2;
      tell(S, p.id, 'family', `${N(S, p.ruler).name} has taken to bed, and is not getting better.`);
    }
  }
}

const HARVEST = [0.12, 0.28, 0.55, 0.05];
const YIELD = { highlands: 30, riverlands: 66, coast: 38, deepwood: 42, marches: 40 };

function changeStrength(a, factor) {
  if (a.lock) a.pendingMen = (a.pendingMen ?? 1) * factor;
  else a.men = Math.round(a.men * factor);
}

// Store time per setting so rounding happens only at settlement.
function accrue(S, p) {
  const ledger = p.ledger ??= { at: S.nextSeason - S.seasonMs, tax: TAX.map(() => 0), pay: PAY.map(() => 0), rations: RATIONS.map(() => 0) };
  for (const k of ['tax', 'pay', 'rations']) ledger[k][p[k]] += S.now - ledger.at;
  ledger.at = S.now;
}

// Average of the settings in force this season, if nothing changes before it ends.
function policy(S, p) {
  const share = (key, i) => (p.ledger ? (p.ledger[key][i] + (p[key] === i ? S.nextSeason - p.ledger.at : 0)) / S.seasonMs : Number(p[key] === i));
  const avg = (key, table, field) => table.reduce((sum, row, i) => sum + share(key, i) * (typeof field === 'function' ? field(i) : row[field]), 0);
  return {
    rate: avg('tax', TAX, 'per1000'), pressure: avg('tax', TAX, i => i),
    harsh: avg('tax', TAX, i => i === 4 ? 10 : 0),
    peasants: avg('tax', TAX, 'peasants') + avg('rations', RATIONS, 'peasants'),
    unrest: avg('tax', TAX, 'unrest') + avg('rations', RATIONS, 'unrest'),
    wages: avg('pay', PAY, 'cost'), morale: avg('pay', PAY, 'morale'), eat: avg('rations', RATIONS, 'eat'),
  };
}

// What one season brings in and uses up. Changes nothing, so the phone's forecast can use it too.
function books(S, p, rates, season = S.season) {
  const L = lands(S, p.id), men = armiesOf(S, p.id);
  const soldiers = men.filter((a) => !a.merc).reduce((s, a) => s + a.men, 0);
  const people = L.reduce((s, v) => s + v.pop, 0);
  // Soldiers are farmers. Men away at harvest time are missed.
  const labour = clamp(1 - (soldiers / Math.max(1, people + soldiers)) * 2.6, 0.55, 1);
  let gold = 0, grain = 0;
  const got = { iron: 0, timber: 2, salt: 0, horses: 0 };
  for (const v of L) {
    if (v.siege) continue;
    const calm = clamp(1.15 - v.unrest / 120, 0.35, 1.1) * (1 - waste(v) * 0.8); // nobody works in a burned village
    gold += (v.pop / 1000) * rates.rate * calm + (v.b.market || 0) * 13 * (S.law?.id === 'open-roads' ? 1.35 : 1);
    grain += (v.pop / 1000) * YIELD[v.biome] * HARVEST[season] * labour * (1 + (v.b.farms || 0) * 0.22) * calm * (v.resource === 'grain' && v.kind === 'wild' ? 1.5 : 1);
    const out = (v.kind === 'home' ? 8 : 6) * (1 + (v.b.workshop || 0) * 0.6) * calm;
    if (v.resource === 'silver') gold += out * 4; else if (v.resource && v.resource !== 'grain') got[v.resource] += out;
    if (v.kind === 'capital') gold += 45;
  }
  gold += skill(S, p.id, 'steward') * 2 + p.ap.merchants * 0.18 + (p.region === 'coast' ? 24 : 0);
  const wages = men.reduce((s, a) => s + (a.men / 1000) * (a.merc ? 70 : 26) * rates.wages, 0) + L.reduce((s, v) => s + v.garrison * 0.008, 0);
  const eaten = ((people / 1000) * 9 + (soldiers / 1000) * 14) * rates.eat;
  return { L, men, labour, gold, grain, got, wages, eaten };
}

// Who takes a cut of a lord's income.
function dues(S, p, gold) {
  const share = Math.max(0, gold), K = S.throne, to = [];
  if (p.liege != null) to.push([p.liege, share * 0.25]);
  if (K.king != null && K.king !== p.id && !K.defy.includes(p.id)) to.push([K.king, share * [0.06, 0.12, 0.2][K.tribute]]);
  return to;
}
const spoilage = (season, salt) => (season === 3 ? (salt >= 8 ? 0.03 : 0.14) : 0);

// What the lord can expect if nothing changes. A thieving steward is left out on purpose:
// coming up short is the clue. `hungry` is how many seasons ahead the grain runs out, or null.
export function forecast(S, p) {
  const now = books(S, p, policy(S, p));
  let owed = dues(S, p, now.gold).reduce((s, [, t]) => s + t, 0);
  if (S.law?.id === 'war-tax') owed += Math.min(15, p.res.gold);
  let grain = p.res.grain, salt = p.res.salt, first, hungry = null;
  const later = policy(S, { ...p, ledger: null });
  for (let k = 0; k < 4 && hungry == null; k++) {
    const season = (S.season + k) % 4, b = k ? books(S, p, later, season) : now;
    grain = Math.round(grain * (1 - spoilage(season, salt)) + b.grain - b.eaten);
    if (season === 3 && salt >= 8) salt -= 8;
    if (!k) first = { grain, salt: salt + Math.round(b.got.salt) };
    if (grain < 0) hungry = k;
  }
  const { iron, timber, horses } = now.got;
  return {
    gold: Math.round(now.gold - now.wages - owed), grain: first.grain - p.res.grain, salt: first.salt - p.res.salt,
    iron: Math.round(iron), timber: Math.round(timber), horses: Math.round(horses),
    income: Math.round(now.gold), wages: Math.round(now.wages), owed: Math.round(owed), harvest: Math.round(now.grain), eaten: Math.round(now.eaten), hungry,
  };
}

export const STEPS = {
  economy(S) {
    const tribute = {};
    for (const p of S.players) {
      const rates = policy(S, p);
      delete p.ledger;
      let { L, men, labour, gold, grain, got, wages, eaten } = books(S, p, rates);
      const steward = holder(S, p.id, 'steward');
      if (steward && steward.loyalty < 30 && has(steward, 'greedy')) { gold -= 14; if (chance(S, 0.3)) tell(S, p.id, 'rumour', 'The treasury counts keep coming out a little short.'); }
      const spoil = spoilage(S.season, p.res.salt);
      if (S.season === 3 && p.res.salt >= 8) p.res.salt -= 8;
      let owed = 0;
      for (const [to, t] of dues(S, p, gold)) { tribute[to] = (tribute[to] || 0) + t; owed += t; }
      if (S.law?.id === 'war-tax') owed += Math.min(15, p.res.gold);
      const before = { gold: p.res.gold, grain: p.res.grain };
      p.res.gold += Math.round(gold - wages - owed);
      p.res.grain = Math.round(p.res.grain * (1 - spoil) + grain - eaten);
      for (const g in got) p.res[g] += Math.round(got[g]);
      p.last = { gold: Math.round(gold), wages: Math.round(wages), owed: Math.round(owed), grain: Math.round(grain), eaten: Math.round(eaten), spoiled: Math.round(before.grain * spoil) };

      let hunger = 0;
      if (p.res.grain < 0) {
        hunger = clamp(-p.res.grain / Math.max(1, eaten), 0, 1);
        p.res.grain = 0;
        for (const v of L) { v.pop = Math.round(v.pop * (1 - 0.07 * hunger)); v.unrest = clamp(v.unrest + 24 * hunger); }
        for (const a of men) a.morale = clamp(a.morale - 18 * hunger);
        tell(S, p.id, 'hunger', hunger > 0.5 ? 'The granaries are empty. People are eating bark, and burying children.' : 'The bread ran out before the season did.');
      }
      if (p.res.gold < 0) {
        const broke = -p.res.gold;
        p.res.gold = 0;
        for (const a of [...men]) { a.morale = clamp(a.morale - 20); changeStrength(a, a.merc ? 0.4 : 0.85); if (!a.lock && a.men < 60) dropArmy(S, a); }
        for (const n of atCourt(S, p.id)) if (n.role !== 'ruler') feel(n, -4, 0);
        tell(S, p.id, 'broke', `You are ${broke} gold short. Soldiers are leaving, and taking their swords.`);
        const h = S.provinces[p.home];
        if (chance(S, 0.2) && h.b.walls > 1) { h.b.walls--; log(S, 'decay', `Part of the wall at ${h.name} has collapsed. Nobody was paid to fix it.`, { prov: h.id, pid: p.id }); }
      }
      for (const a of men) a.morale = clamp(a.morale + (rates.morale - a.morale) * 0.3);

      const drift = (k, t, s = 0.25) => { p.ap[k] = clamp(p.ap[k] + (clamp(t) - p.ap[k]) * s); };
      drift('peasants', rates.peasants - (1 - labour) * 45 + (p.honour - 50) * 0.15);
      drift('nobles', 62 - Math.max(0, S.turn - p.lastWar - 6) * 4 + (p.honour - 50) * 0.3 - (p.liege != null ? 12 : 0) - rates.harsh);
      drift('clergy', 52 + L.reduce((s, v) => s + (v.b.church || 0), 0) * 9 + (p.honour - 50) * 0.3 - p.dread * 0.15 + skill(S, p.id, 'chaplain'));
      drift('merchants', 50 + L.reduce((s, v) => s + (v.b.market || 0), 0) * 7 - (rates.pressure - 2) * 9 + (S.turn - p.lastWar > 4 ? 6 : -6));
      for (const v of L) {
        const t = 26 + rates.unrest + hunger * 30 + (1 - labour) * 50 - (p.ap.peasants - 50) * 0.25
          - (v.b.church || 0) * 7 - (p.ap.clergy - 50) * 0.12 - Math.min(12, v.garrison / 60) - p.dread * 0.12 + (S.turn - v.takenTurn < 5 ? 14 : 0) + waste(v) * 30;
        v.unrest = clamp(v.unrest + (clamp(t) - v.unrest) * 0.35);
        const cap = { capital: 16000, home: 13000, wild: 6500 }[v.kind] * (1 + (v.b.farms || 0) * 0.12) * (1 - waste(v) / 2);
        v.pop = Math.round(v.pop * (1 + 0.012 * (1 - v.pop / cap) * 2 - (v.unrest > 60 ? 0.02 : 0)));
        if (!v.lock && v.unrest > 72 && chance(S, (v.unrest - 66) / 70)) revolt(S, p, v);
      }
      p.dread = clamp(p.dread - 1.5);
      p.honour = clamp(p.honour + (p.honour < 50 ? 1 : 0));
      if (S.turn - p.lastWar === 9) tell(S, p.id, 'court', 'Your nobles have started calling you "the Gardener". It is not a compliment. They want a war.');
    }
    resettle(S);
    for (const [pid, g] of Object.entries(tribute)) P(S, pid).res.gold += Math.round(g);
    if (S.law?.id === 'war-tax') [...S.players].sort((a, b) => a.res.gold - b.res.gold)[0].res.gold += 15 * S.players.length;
    // The empty throne makes everything worse with time.
    if (S.throne.king == null) {
      const c = S.provinces[0];
      if (S.season === 3) { c.garrison = Math.max(500, c.garrison - 130); log(S, 'story', 'Another winter without a king. More of the royal guard have gone home.', { prov: 0 }); }
      for (const v of S.provinces) if (v.owner != null && chance(S, Math.min(0.12, S.turn * 0.004))) v.unrest = clamp(v.unrest + 6);
    }
  },

  march: moveArmies,
  battles() {},
  siege: runSieges,
  plots: runPlots,

  people(S) {
    const newYear = S.season === 3;
    for (const n of Object.values(S.npcs)) {
      if (!n.alive) continue;
      if (newYear) n.age++;
      const p = P(S, n.court);
      if (n.role === 'ruler') {
        if (n.sick > 0) {
          n.sick--;
          if (chance(S, 0.3 - skill(S, p.id, 'physician') * 0.022)) { tell(S, p.id, 'family', `${n.name} died in the night.`); killNpc(S, n, 'illness'); continue; }
          if (!n.sick) tell(S, p.id, 'family', `${n.name} is out of bed and shouting at people again.`);
        }
        if (newYear && n.age > 54 && chance(S, (n.age - 52) * 0.022)) { killNpc(S, n, 'age'); continue; }
        continue;
      }
      if (n.captiveOf != null) continue;
      const family = ['spouse', 'heir'].includes(n.role);
      const lean = n.traits.reduce((s, t) => s + TRAITS[t].loyal, 0);
      const base = clamp(48 + lean + (p.honour - 50) * 0.35 + (family ? 18 : 0) - (p.liege != null ? 8 : 0));
      n.loyalty = clamp(n.loyalty + (base - n.loyalty) * 0.07);
      n.fear = clamp(n.fear + (p.dread * 0.6 - n.fear) * 0.12);
      // Fear keeps people in line only while you look strong.
      const weak = armiesOf(S, p.id).reduce((s, a) => s + a.men, 0) + S.provinces[p.home].garrison < 350 || !!S.provinces[p.home].siege;
      const held = weak ? 0 : n.fear;
      if (!family && n.loyalty < 24 && held < 45 && chance(S, 0.16)) defect(S, n, p);
    }
    for (const p of S.players) {
      for (const q in p.grudge) p.grudge[q] *= 0.93;
      fillCourt(S, p.id);
      const r = N(S, p.ruler);
      const spouse = holder(S, p.id, 'spouse');
      const kids = court(S, p.id).filter((n) => n.role === 'heir');
      if (newYear && spouse && r.captiveOf == null && r.age < 50 && spouse.age < 46 && kids.length < 4 && chance(S, 0.25)) {
        const k = makeNpc(S, p.id, 'heir', { family: p.house, age: 0 });
        tell(S, p.id, 'family', `A child is born: ${k.name}.`);
      }
    }
    spyReports(S);
  },

  events(S) {
    for (const p of S.players) {
      if (!chance(S, 0.42) || S.prompts.some((q) => q.pid === p.id && q.kind === 'event')) continue;
      const home = S.provinces[p.home];
      const ok = EVENTS.filter((e) => {
        const w = e.when || {};
        if (p.recent?.includes(e.id)) return false;
        return (!w.season || w.season === SEASONS[S.season]) && (!w.region || w.region === p.region) && (w.minTax == null || p.tax >= w.minTax)
          && (w.minUnrest == null || home.unrest >= w.minUnrest) && (w.maxGold == null || p.res.gold <= w.maxGold)
          && (w.minTurn == null || S.turn >= w.minTurn) && (w.atWar == null || (S.turn - p.lastWar < 3 && S.turn > 2) === w.atWar);
      }).flatMap((e) => Array(e.weight || 1).fill(e));
      if (!ok.length) continue;
      const e = pick(S, ok);
      p.recent = [...(p.recent || []), e.id].slice(-7);
      const fallback = { 'red-sickness': 2, 'tax-collector': 2, deserters: 1, 'silver-tongue': 1, witch: 1, pirates: 1, flood: 1, tournament: 1, relic: 1, 'foreign-host': 1 };
      ask(S, p.id, { kind: 'event', def: String(fallback[e.id] ?? 0), title: e.title, text: e.text, data: { event: e.id }, options: e.options.map((o, i) => ({ id: String(i), label: o.label, hint: costHint(o.effects) })) });
    }
    checkAmbitions(S);
  },

  council(S) {
    if (S.season !== 3) return;
    S.votes = {};
    const law = pick(S, LAWS.filter((l) => l.id !== S.law?.id));
    S.bill = law;
    for (const p of S.players) ask(S, p.id, {
      kind: 'council', blocking: true, title: 'The council meets', def: 'no', data: { law: law.id },
      text: `${law.title}. ${law.text} Votes are secret. What people say out loud is up to them.`,
      options: [{ id: 'yes', label: 'Vote for it' }, { id: 'no', label: 'Vote against it' }],
    });
    if (S.v === 1) S.queue.unshift('count');
  },
  count(S) {
    const yes = Object.values(S.votes).filter((v) => v === 'yes').length;
    const no = S.players.length - yes;
    const king = S.throne.king != null && S.votes[S.throne.king] === 'yes' ? 0.5 : 0;
    const pass = yes + king > no;
    S.law = pass ? S.bill : null;
    log(S, 'council', `The council voted ${yes} to ${no}. ${S.bill.title} ${pass ? `is law. ${S.bill.text}` : 'was thrown out.'}`, { prov: 0 });
    S.bill = null;
  },

};

function costHint(e = {}) {
  const good = GOODS.filter((g) => e[g]).map((g) => `${e[g] > 0 ? '+' : ''}${e[g]} ${g}`);
  return good.join(', ');
}

function revolt(S, p, v) {
  const lost = Math.round(v.garrison * 0.45);
  v.garrison -= lost;
  v.pop = Math.round(v.pop * 0.95);
  if (v.kind === 'wild' && chance(S, 0.55)) {
    v.owner = null; v.unrest = 40; v.garrison = 260;
    log(S, 'revolt', `${v.name} has thrown out ${lordName(S, p.id)}'s men and shut its gates.`, { prov: v.id, pid: p.id });
    for (const a of S.armies) if (a.owner === p.id && a.loc === v.id && a.status === 'camp') goHome(S, a);
  } else {
    const loot = Math.min(p.res.gold, ri(S, 30, 80));
    p.res.gold -= loot; v.unrest = clamp(v.unrest - 25);
    if (v.b.walls > 1 && chance(S, 0.35)) v.b.walls--;
    log(S, 'revolt', `Revolt at ${v.name}. They got as far as the treasury.`, { prov: v.id, pid: p.id });
    tell(S, p.id, 'revolt', `The mob took ${loot} gold and killed ${lost} of your guards.`);
  }
}

function defect(S, n, p) {
  const o = pick(S, S.players.filter((q) => q.id !== p.id));
  const men = armiesOf(S, p.id).reduce((s, a) => s + a.men, 0);
  tell(S, p.id, 'betrayal', `${n.name} left in the night with everything they know about you.`);
  tell(S, o.id, 'secret', `${n.name}, late of House ${p.house}, is at your gate asking for work. They say ${lordName(S, p.id)} has ${men} men in the field and ${p.res.gold} gold in the vault.`);
  log(S, 'betrayal', `${n.name} has abandoned House ${p.house}.`, { pid: p.id, prov: p.home });
  for (const a of S.armies) if (a.general === n.id) a.general = null;
  n.court = o.id; n.role = n.role === 'general' ? 'captain' : 'courtier'; n.loyalty = 48; n.agentOf = null; n.double = false; n.fear = 10;
}

function checkAmbitions(S) {
  for (const p of S.players) {
    if (p.ambition.done) continue;
    const ok = {
      land: () => lands(S, p.id).length >= 4,
      rich: () => p.res.gold >= 600,
      butcher: () => p.wins >= 3,
      spider: () => Object.values(S.npcs).filter((n) => n.alive && n.agentOf === p.id && n.court !== p.id).length >= 3,
      jailer: () => captives(S, p.id).length >= 2,
      saint: () => p.honour >= 85,
      monster: () => p.dread >= 75,
      fortress: () => (S.provinces[p.home].b.walls || 0) >= 4,
    }[p.ambition.id];
    if (ok?.()) {
      p.ambition.done = true;
      p.ap.nobles = clamp(p.ap.nobles + 15); p.res.gold += 80;
      const c = S.provinces[0];
      if (c.owner == null) { c.garrison = Math.max(300, c.garrison - 150); }
      tell(S, p.id, 'story', 'You did what you swore to do. 80 gold arrives from admirers, and 150 of the royal guard have quietly left their posts for you.');
      log(S, 'story', `Songs are being sung about House ${p.house}.`, { pid: p.id });
    }
  }
}

export { allied, pactsBetween };
