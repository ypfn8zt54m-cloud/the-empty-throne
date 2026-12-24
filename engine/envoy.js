// How computer lords bargain: the offers they send, and how they judge the ones they get.
import { GOODS } from '../shared/world.js';
import { PRICES } from '../content/rules.js';
import { NOTES, COLD } from '../content/letters.js';
import { P, N, has, pick, ri, chance, lands, court, armiesOf, captives, allied, pactsBetween, tell, grudge } from './core.js';

const size = (S, pid) => lands(S, pid).length;
const say = (S, lines, who = '') => pick(S, lines).replace('{who}', who);
const friends = (S, pid) => S.players.filter((q) => allied(S, pid, q.id));
const family = (n) => ['ruler', 'spouse', 'heir'].includes(n.role);
const ransom = (n) => (n.role === 'ruler' ? 170 : family(n) ? 110 : 70);
// A kidnapping is still a mystery: neither side should talk about it.
const secret = (S, n) => S.truths.some((t) => t.type === 'kidnap' && t.victim === n.court && !t.closed && t.expires > S.now && t.text.startsWith(n.name));

// What a lord wants to keep in store. Goods below this are dear to them, goods above it are cheap.
export function reserve(S, p) {
  const people = lands(S, p.id).reduce((s, v) => s + v.pop, 0);
  return { grain: (people / 1000) * 10, iron: 14, timber: 18, salt: 10, horses: 10 };
}

// Anyone with a pact gives one warning, at least a season before breaking it.
export function cooling(S, p) {
  p.cold ??= {};
  for (const q of S.players) {
    if (q.id === p.id) continue;
    if (!pactsBetween(S, p.id, q.id).length) { delete p.cold[q.id]; continue; }
    const crowned = S.throne.king === q.id;
    if (p.cold[q.id] != null || (grudge(p, q.id) < 35 && !crowned)) continue;
    p.cold[q.id] = S.turn;
    tell(S, q.id, 'rumour', say(S, crowned ? COLD.king : COLD.grudge, p.house));
  }
}
export const turned = (S, p, q) => p.cold?.[q] != null && S.turn > p.cold[q];
export const sworn = (S, p, q) => pactsBetween(S, p.id, q).length > 0 && !turned(S, p, q);
const marchingOn = (S, p, q) => armiesOf(S, p.id).some((a) => a.status === 'march' && S.provinces[a.target].owner === q);

// At most one letter at a time, and rarely twice in a row to the same lord.
export function bargain(S, p, go) {
  p.wrote ??= {};
  const open = (q) => S.turn - (p.wrote[q.id] ?? -9) >= 3 && !S.offers.some((f) => (f.from === p.id && f.to === q.id) || (f.from === q.id && f.to === p.id))
    && S.offers.filter((f) => f.to === q.id).length < 3;
  const others = S.players.filter((q) => q.id !== p.id && open(q));
  const send = (q, a) => { if (!go({ type: 'offer', to: q.id, ...a })) return false; p.wrote[q.id] = S.turn; return true; };
  const me = N(S, p.ruler), king = S.throne.king;
  const men = armiesOf(S, p.id).reduce((s, a) => s + a.men, 0);

  for (const n of captives(S, p.id)) {
    const q = others.find((o) => o.id === n.court);
    if (q && !secret(S, n) && (family(n) || p.res.gold < 80) && send(q, { giveNpc: n.id, want: { gold: ransom(n) }, note: say(S, NOTES.ransom) })) return;
  }
  for (const n of court(S, p.id)) {
    const q = n.captiveOf != null && family(n) && others.find((o) => o.id === n.captiveOf);
    if (q && !secret(S, n) && p.res.gold > ransom(n) + 30 && send(q, { wantNpc: n.id, give: { gold: ransom(n) }, note: say(S, NOTES.buyback) })) return;
  }

  const strangers = others.filter((q) => !allied(S, p.id, q.id) && grudge(p, q.id) < 35);
  const calm = (q) => grudge(p, q.id);
  if (king != null && king !== p.id && S.throne.defy.includes(p.id) && friends(S, p.id).length < 2) {
    const q = strangers.filter((o) => o.id !== king && S.throne.defy.includes(o.id)).sort((a, b) => calm(a) - calm(b))[0];
    if (q && send(q, { pact: 'alliance', note: say(S, NOTES.againstKing) })) return;
  }
  if (king == null && S.players.length > 2 && !friends(S, p.id).length) {
    const top = S.players.filter((q) => q.id !== p.id).sort((a, b) => size(S, b.id) - size(S, a.id))[0];
    const q = strangers.filter((o) => o !== top).sort((a, b) => calm(a) - calm(b))[0];
    if (q && size(S, top.id) >= size(S, p.id) + 2 && send(q, { pact: 'alliance', note: say(S, NOTES.againstLeader, top.house) })) return;
  }

  const unsworn = others.filter((q) => !pactsBetween(S, p.id, q.id).length && !marchingOn(S, p, q.id) && q.id !== king && p.id !== king);
  const hurt = unsworn.filter((q) => grudge(p, q.id) > 15 && size(S, q.id) >= size(S, p.id)).sort((a, b) => size(S, b.id) - size(S, a.id))[0];
  if (hurt && men < 450 && chance(S, 0.5) && send(hurt, { pact: 'peace', give: p.res.gold > 90 ? { gold: 30 } : {}, note: say(S, NOTES.peace) })) return;
  const weak = unsworn.filter((q) => size(S, q.id) + 2 <= size(S, p.id)).sort((a, b) => size(S, a.id) - size(S, b.id))[0];
  if (weak && men > 700 && (has(me, 'cruel') || has(me, 'greedy') || p.dread > 30) && chance(S, 0.4)
    && send(weak, { pact: 'peace', want: { gold: 10 * ri(S, 3, 6) }, note: say(S, NOTES.demand) })) return;

  const buyers = others.filter((q) => grudge(p, q.id) < 25);
  if (!buyers.length || !chance(S, 0.3)) return;
  const keep = reserve(S, p), q = pick(S, buyers);
  if (p.res.grain < keep.grain && p.res.gold > 80) { send(q, { give: { gold: 48 }, want: { grain: 40 }, note: say(S, NOTES.buyGrain) }); return; }
  const g = GOODS.filter((x) => x !== 'gold' && p.res[x] > keep[x] * 1.6 + 12).sort((a, b) => p.res[b] / keep[b] - p.res[a] / keep[a])[0];
  if (!g) return;
  const qty = g === 'grain' ? 40 : 12;
  send(q, { give: { [g]: qty }, want: { gold: Math.ceil(qty * PRICES[g] * 0.75) }, note: say(S, NOTES.sell) });
}

export function botOffer(S, f, { accept, refuse }) {
  const p = P(S, f.to), from = P(S, f.from), keep = reserve(S, p);
  // Full stores make more of the same nearly worthless, and scarce goods dear.
  const gain = GOODS.reduce((s, g) => s + (f.give[g] || 0) * (g === 'gold' ? 1 : PRICES[g] * (p.res[g] < keep[g] ? 1.15 : 0.5)), 0);
  const loss = GOODS.reduce((s, g) => s + (f.want[g] || 0) * (g === 'gold' ? 1 : PRICES[g] * (p.res[g] - (f.want[g] || 0) < keep[g] ? 1.4 : 0.6)), 0);
  let v = gain - loss, why = 'price';
  if (f.pact) {
    const trust = from.honour - 45, anger = grudge(p, from.id), king = S.throne.king;
    const crowded = f.pact === 'alliance' && friends(S, p.id).length >= 2 ? 50 : 0;
    // The weaker side is easier to talk into peace.
    const awe = f.pact === 'peace' ? Math.max(0, size(S, from.id) - size(S, p.id)) * 10 : 0;
    const cause = f.pact === 'alliance' && king != null && king !== p.id && king !== from.id ? 60 : 0;
    v += trust + (f.pact === 'alliance' ? -5 : 5) + awe + cause - anger - crowded;
    if (marchingOn(S, p, from.id)) v = -999;
    if (v < 0) why = anger > 25 ? 'grudge' : trust < 0 ? 'honour' : crowded ? 'friends' : 'price';
  }
  if (f.giveNpc) v += N(S, f.giveNpc).court === p.id ? ransom(N(S, f.giveNpc)) + 20 : 40;
  if (f.wantNpc) v -= N(S, f.wantNpc).role === 'ruler' ? 260 : ransom(N(S, f.wantNpc)) - 10;
  try { if (v >= 0) accept(); else refuse(why); } catch { try { refuse(); } catch { /* the offer is already gone */ } }
}
