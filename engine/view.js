// What each screen is allowed to know. Anything secret must be filtered here,
// because friends share a Wi-Fi network and curiosity is a powerful thing.
import { P, N, court, captives, missing, armiesOf, lands, lordName, holder, has } from './core.js';
import { active, levyRoom, forecast } from './game.js';
import { hint } from './plots.js';
import { REGIONS } from '../shared/world.js';

const word = (v, w) => w[Math.min(w.length - 1, Math.floor((v / 100.01) * w.length))];

export function publicView(S) {
  const battles = S.battles.filter(b => b.asked).map(b => ({ id: b.id, prov: b.prov, att: b.attPid, def: b.defPid, due: b.due }));
  return {
    seed: S.land ? S.land.seed : S.seed, // the game's own seed would give away every secret. The old island cannot do without it
    n: S.n, land: S.land, turn: S.turn, season: S.season, year: S.year, phase: S.phase, winner: S.winner,
    legacy: S.v === 1, active: active(S) ?? undefined,
    now: S.now, nextSeason: S.nextSeason, seasonMs: S.seasonMs, paused: S.paused, pauseReason: S.pauseReason,
    law: S.law && { title: S.law.title, text: S.law.text },
    bill: S.bill && { title: S.bill.title, text: S.bill.text },
    throne: { king: S.throne.king, winAt: S.throne.winAt, held: S.throne.held, defy: S.throne.defy, traitor: S.throne.traitor, tribute: S.throne.tribute },
    pacts: S.pacts.filter((x) => x.type !== 'peace').map(({ a, b: c, type }) => ({ a, b: c, type })),
    battles, battle: battles[0] ?? null,
    players: S.players.map((p) => ({
      id: p.id, name: p.name, house: p.house, color: p.color, emblem: p.emblem, bot: p.bot, home: p.home, region: p.region,
      regionLabel: REGIONS[p.region].label, liege: p.liege, ruler: N(S, p.ruler).name,
      honour: word(p.honour, ['despised', 'distrusted', 'ordinary', 'respected', 'beloved']),
      dread: word(p.dread, ['harmless', 'stern', 'feared', 'terrifying']),
      lands: lands(S, p.id).length,
    })),
    provinces: S.provinces.map((v) => ({
      id: v.id, name: v.name, kind: v.kind, biome: v.biome, resource: v.resource, adj: v.adj, owner: v.owner,
      size: v.pop < 3000 ? 1 : v.pop < 6000 ? 2 : v.pop < 10000 ? 3 : 4,
      walls: v.b.walls || 0, farms: v.b.farms || 0, market: v.b.market || 0, church: v.b.church || 0, workshop: v.b.workshop || 0,
      smoke: v.unrest > 62, siege: v.siege ? { by: v.siege.by } : null,
      burnt: v.villages?.filter((x) => x.burnt).map((x) => ({ id: x.id, ...x.burnt })) ?? [], // `by` is whose banners people saw, not who it was
    })),
    log: S.log.slice(-60),
  };
}

export function privateView(S, pid) {
  const p = P(S, pid);
  const person = (n) => ({
    id: n.id, name: n.name, sex: n.sex, role: n.role, age: n.age, face: n.face, traits: n.traits, court: n.court,
    skill: n.skill >= 8 ? 'brilliant' : n.skill >= 6 ? 'capable' : n.skill >= 4 ? 'ordinary' : 'poor',
  });
  const incoming = new Set(armiesOf(S, pid).map((a) => a.id));
  const spymaster = holder(S, pid, 'spymaster');
  return {
    me: pid, home: p.home, region: p.region, res: p.res, tax: p.tax, rations: p.rations, pay: p.pay, ap: Object.fromEntries(Object.entries(p.ap).map(([k, v]) => [k, Math.round(v)])),
    honour: Math.round(p.honour), dread: Math.round(p.dread), decreeAt: p.decreeAt, wordAt: p.wordAt, last: p.last, liege: p.liege, wins: p.wins,
    ambition: { text: p.ambition.text, done: p.ambition.done },
    forecast: forecast(S, p),
    canOrder: S.v === 1 ? active(S) === pid : !S.paused && S.phase === 'live',
    decree: S.v === 1 ? p.decree : p.decreeAt > S.now,
    word: S.v === 1 ? p.word : p.wordAt > S.now,
    court: court(S, pid).map((n) => ({
      ...person(n), away: n.captiveOf != null, captiveOf: missing(S, n) ? null : n.captiveOf, sick: n.sick > 0,
      hint: n.role === 'ruler' ? null : missing(S, n) ? 'is missing' : n.captiveOf != null ? `is held by ${lordName(S, n.captiveOf)}` : n.age < 8 ? 'is a small child' : hint(S, n),
      want: n.want, memory: n.memory.slice(-3),
      double: n.double && n.agentOf != null ? { by: n.agentOf, lie: n.lie } : null,
      secret: has(n, 'drunkard') || (spymaster && spymaster.id !== n.id && spymaster.skill >= 8 && (n.id + S.turn) % 5 === 0) ? n.secret : null,
      leading: S.armies.find((a) => a.general === n.id)?.id ?? null,
    })),
    captives: captives(S, pid).map((n) => ({ ...person(n), mood: n.resolve > 60 ? 'defiant' : n.resolve > 30 ? 'tired' : 'wavering' })),
    others: S.players.filter((o) => o.id !== pid).map((o) => ({
      id: o.id,
      court: court(S, o.id).filter((n) => n.captiveOf == null).map((n) => ({ id: n.id, name: n.name, sex: n.sex, role: n.role, age: n.age, face: n.face, trait: n.traits[0], court: n.court, mine: n.agentOf === pid })),
      holds: captives(S, o.id).filter((n) => n.court === pid && !missing(S, n)).map((n) => n.id),
    })),
    lands: lands(S, pid).map((v) => ({
      id: v.id, name: v.name, kind: v.kind, resource: v.resource, pop: v.pop, unrest: Math.round(v.unrest), garrison: v.garrison, b: v.b,
      villages: v.villages?.length ?? 0, burnt: v.villages?.filter((x) => x.burnt).map((x) => x.name) ?? [],
      levy: levyRoom(S, v), siege: v.siege && { by: v.siege.by, due: v.siege.due, supplies: v.siege.supplies, order: v.siege.defOrder },
    })),
    armies: armiesOf(S, pid).map((a) => ({
      id: a.id, loc: a.loc, men: a.men, quality: Math.round(a.quality * 10) / 10, morale: Math.round(a.morale), status: a.lock ? 'battle' : a.status,
      due: a.status === 'march' ? a.due + (a.path.length - 1) * S.seasonMs : a.due,
      target: a.target, eta: a.path.length, general: a.general, lead: a.lead, merc: a.merc, feint: a.feint, raid: a.raid,
    })),
    sieges: S.provinces.filter((v) => v.siege?.by === pid).map((v) => ({ id: v.id, name: v.name, due: v.siege.due, supplies: v.siege.supplies, order: v.siege.order, army: v.siege.army })),
    plots: S.plots.filter((x) => x.by === pid).map((x) => ({ id: x.id, type: x.type, target: x.target, npc: x.npc, frame: x.frame, due: x.due, left: x.left })),
    mysteries: S.truths.filter((t) => t.victim === pid && !t.closed && t.clues.length && (S.v === 1 ? S.turn - t.turn < 8 : t.expires > S.now)).map((t) => ({ id: t.id, turn: t.turn, text: t.text, clues: t.clues.slice(0, t.found).map((c) => c.text) })),
    prompts: S.prompts.filter((q) => q.pid === pid).sort((a, b) => a.due - b.due).map(({ id, kind, title, text, options, def, due }) => ({ id, kind, title, text, options, def, due })),
    offers: S.offers.filter((o) => o.to === pid || o.from === pid).map((o) => ({ id: o.id, from: o.from, to: o.to, give: o.give, want: o.want, giveNpc: o.giveNpc, wantNpc: o.wantNpc, pact: o.pact, note: o.note, expires: o.expires, npcNames: { give: o.giveNpc && N(S, o.giveNpc).name, want: o.wantNpc && N(S, o.wantNpc).name } })),
    pacts: S.pacts.filter((x) => x.a === pid || x.b === pid),
    inbox: p.inbox.slice(-60).reverse(),
    marching: incoming.size,
  };
}
