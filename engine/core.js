// Shared helpers for the rules engine. State is plain JSON so it can be saved.
import { MEN, WOMEN, EPITHETS, ROLES, TRAITS, WANTS, SECRETS } from '../content/people.js';

export const clamp = (v, a = 0, b = 100) => Math.max(a, Math.min(b, v));

export function rand(S) {
  S.rng = (S.rng + 0x6d2b79f5) | 0;
  let t = Math.imul(S.rng ^ (S.rng >>> 15), 1 | S.rng);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export const chance = (S, p) => rand(S) < p;
export const ri = (S, a, b) => a + Math.floor(rand(S) * (b - a + 1));
export const pick = (S, arr) => arr[Math.floor(rand(S) * arr.length)];
export const nid = (S) => ++S.ids;

export const P = (S, pid) => S.players[pid];
export const N = (S, id) => S.npcs[id];
export const lands = (S, pid) => S.provinces.filter((v) => v.owner === pid);
export const court = (S, pid) => Object.values(S.npcs).filter((n) => n.court === pid && n.alive);
export const atCourt = (S, pid) => court(S, pid).filter((n) => n.captiveOf == null);
export const holder = (S, pid, role) => atCourt(S, pid).find((n) => n.role === role);
export const armiesOf = (S, pid) => S.armies.filter((a) => a.owner === pid);
export const captives = (S, pid) => Object.values(S.npcs).filter((n) => n.alive && n.captiveOf === pid);
// A kidnapping of this person that their house can still solve.
export const unsolved = (S, n) => S.truths.some((t) => t.type === 'kidnap' && t.victim === n.court && !t.closed && !(t.expires <= S.now) && (t.npc ? t.npc === n.id : t.text.startsWith(n.name)));
// Taken in secret: their house must not learn who holds them until the captor is proven guilty or names a price.
// Saves from before n.hidden existed fall back on the unsolved crime.
export const missing = (S, n) => n.captiveOf != null && (n.hidden ?? unsolved(S, n));
export const has = (n, t) => !!n && n.traits.includes(t);
export const lordName = (S, pid) => (pid == null ? 'Nobody' : `House ${P(S, pid).house}`);
export const npcName = (S, id) => N(S, id)?.name ?? 'someone';

export function skill(S, pid, role) {
  const n = holder(S, pid, role);
  return n ? clamp(n.skill + (has(n, 'drunkard') ? -1 : 0) + (n.loyalty < 25 ? -2 : 0), 1, 10) : 1;
}

export function log(S, type, text, extra = {}) {
  S.log.push({ id: nid(S), turn: S.turn, type, text, ...extra });
  if (S.log.length > 250) S.log.shift();
}
export function tell(S, pid, kind, text, extra = {}) {
  if (pid == null) return;
  const p = P(S, pid);
  p.inbox.push({ id: nid(S), turn: S.turn, kind, text, ...extra });
  if (p.inbox.length > 90) p.inbox.shift();
}
export function ask(S, pid, prompt) {
  const q = { id: nid(S), pid, def: prompt.options[0].id, ...prompt };
  if (S.v === 2) {
    delete q.blocking;
    q.due = q.kind === 'battle' ? S.battles.find(b => b.id === q.data.battle).due
      : q.kind === 'council' ? S.nextSeason : S.now + S.seasonMs;
    if (P(S, pid).bot) q.replyAt = S.now + ri(S, 1500, 4500);
  }
  S.prompts.push(q);
}
export function remember(S, n, text) {
  n.memory.push({ turn: S.turn, text });
  if (n.memory.length > 8) n.memory.shift();
}
export function feel(n, loyalty = 0, fear = 0) {
  n.loyalty = clamp(n.loyalty + loyalty);
  n.fear = clamp(n.fear + fear);
}
export function honour(S, pid, v) {
  const p = P(S, pid);
  p.honour = clamp(p.honour + v);
}

// What one house remembers about another, 0 to 100. Only for wrongs the victim knows about, or believes.
// Computer lords act on it. It fades with time, and is never shown.
export const grudge = (p, q) => p.grudge?.[q] || 0;
export function wrong(S, victim, by, v) {
  if (victim == null || by == null || victim === by) return;
  const p = P(S, victim);
  p.grudge ??= {};
  p.grudge[by] = clamp(grudge(p, by) + v);
}

export const pactsBetween = (S, a, b) => S.pacts.filter((x) => (x.a === a && x.b === b) || (x.a === b && x.b === a));
export const allied = (S, a, b) => a !== b && pactsBetween(S, a, b).some((x) => x.type !== 'peace');
export const friendly = (S, a, b) => a === b || allied(S, a, b);

export function addPact(S, a, b, type) {
  S.pacts = S.pacts.filter((x) => !(x.type === type && ((x.a === a && x.b === b) || (x.a === b && x.b === a))));
  S.pacts.push({ a, b, type, since: S.turn });
}

export function makeNpc(S, pid, role, opts = {}) {
  const sex = opts.sex ?? (chance(S, ['general', 'champion', 'chaplain'].includes(role) ? 0.2 : 0.45) ? 'f' : 'm');
  const names = sex === 'f' ? WOMEN : MEN;
  const used = new Set(Object.values(S.npcs).map((n) => n.name));
  let name;
  for (let i = 0; i < 40; i++) {
    name = opts.family ? `${pick(S, names)} ${opts.family}` : `${pick(S, names)} ${pick(S, EPITHETS)}`;
    if (!used.has(name)) break;
  }
  const keys = Object.keys(TRAITS);
  const t1 = pick(S, keys);
  let t2 = pick(S, keys);
  while (t2 === t1 || (t1 === 'brave' && t2 === 'cowardly') || (t1 === 'cowardly' && t2 === 'brave')) t2 = pick(S, keys);
  const lean = TRAITS[t1].loyal + TRAITS[t2].loyal;
  const id = nid(S);
  const n = {
    id, name, sex, role, court: pid, traits: [t1, t2],
    want: pick(S, Object.keys(WANTS)), secret: pick(S, SECRETS),
    loyalty: clamp(52 + lean + ri(S, -12, 12)),
    fear: clamp(12 + (TRAITS[t1].fear || 0) + (TRAITS[t2].fear || 0) + ri(S, 0, 10)),
    skill: ri(S, 3, 9), age: opts.age ?? ri(S, 26, 58), face: ri(S, 0, 1e6),
    alive: true, captiveOf: null, agentOf: null, double: false, lie: null, sick: 0, resolve: 0, memory: [],
    ...(opts.set || {}),
  };
  S.npcs[id] = n;
  return n;
}

export function fillCourt(S, pid) {
  for (const role of Object.keys(ROLES)) {
    if (!court(S, pid).some((n) => n.role === role)) {
      const n = makeNpc(S, pid, role);
      if (S.turn > 0) tell(S, pid, 'court', `${n.name} arrives at court as your new ${ROLES[role].title.toLowerCase()}.`);
    }
  }
}

// What really happened, and what evidence is left behind. Clues are built from this.
export function record(S, type, by, victim, text, clues) {
  const t = { id: nid(S), turn: S.turn, type, by, victim, text, clues, found: 0, closed: false };
  if (S.v === 2) t.expires = S.now + 8 * S.seasonMs;
  S.truths.push(t);
  return t;
}

export function killNpc(S, n, how) {
  n.alive = false;
  n.diedTurn = S.turn;
  n.how = how;
  n.captiveOf = null;
  if (n.role === 'ruler') succession(S, n.court, n);
  for (const a of S.armies) if (a.general === n.id) a.general = null;
}

export function succession(S, pid, dead) {
  const p = P(S, pid);
  const heir = court(S, pid).filter((n) => n.role === 'heir').sort((a, b) => (a.captiveOf != null) - (b.captiveOf != null) || b.age - a.age)[0];
  let next = heir;
  if (!next) {
    next = makeNpc(S, pid, 'heir', { family: p.house, age: ri(S, 22, 40) });
    honour(S, pid, -12);
    for (const n of atCourt(S, pid)) feel(n, -12, -5);
    p.ap.nobles = clamp(p.ap.nobles - 18);
    tell(S, pid, 'family', `Your line is broken. A distant cousin, ${next.name}, takes the seat, and the nobles whisper.`);
  } else if (next.captiveOf != null) {
    tell(S, pid, 'family', `${next.name} inherits everything from inside a dungeon.`);
  } else tell(S, pid, 'family', `${next.name} takes the seat at the age of ${next.age}.`);
  next.role = 'ruler';
  p.ruler = next.id;
  p.dread = clamp(p.dread - 15);
  for (const n of atCourt(S, pid)) if (n.id !== next.id) feel(n, ri(S, -12, 6), -12);
  for (const a of S.armies) if (a.owner === pid) a.lead = false;
  log(S, 'death', `${dead.name} is dead. ${next.name} now leads House ${p.house}.`, { pid, prov: p.home });
}
