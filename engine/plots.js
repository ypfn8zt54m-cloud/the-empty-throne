// Spies, poison, kidnapping and the evidence they leave behind.
import { PLOTS } from '../content/rules.js';
import { TRAITS, HINTS } from '../content/people.js';
import { REGIONS } from '../shared/world.js';
import {
  P, N, clamp, rand, chance, pick, ri, log, tell, ask, honour, feel, has, remember, record, killNpc,
  lordName, holder, atCourt, court, skill, lands, armiesOf, wrong,
} from './core.js';
import { capture } from './war.js';

export function runPlots(S) {
  const due = S.plots.filter(x => S.v === 1 ? --x.left <= 0 : x.due <= S.now);
  S.plots = S.plots.filter(x => !due.includes(x));
  for (const x of due) resolve(S, x);
}

const accent = (S, pid) => REGIONS[P(S, pid).region].label.replace('The ', '');

// Clues point at whoever did it, unless they paid to point them somewhere else.
function evidence(S, x, scene) {
  const blame = x.frame != null && chance(S, 0.8) ? x.frame : x.by;
  const servant = pick(S, ['a kitchen boy', 'a groom', 'a laundress', 'a candle-maker', 'a page']);
  return [
    { text: scene, points: null },
    { text: `${cap(servant)} suddenly has more gold than they earn in a year, and will not say why.`, points: null },
    { text: `The coins are stamped in ${accent(S, blame)}.`, points: blame },
    { text: `Under questioning, ${servant} describes a visitor who swore by House ${P(S, blame).house}.`, points: blame },
  ];
}
const cap = (s) => s[0].toUpperCase() + s.slice(1);

function resolve(S, x) {
  const def = PLOTS[x.type];
  const t = P(S, x.target);
  const n = x.npc ? N(S, x.npc) : null;
  if (def.needsNpc && (!n || !n.alive || n.court !== x.target || n.captiveOf != null || (x.type === 'recruit' && n.agentOf === x.by))) {
    tell(S, x.by, 'plot', `Your plan at ${lordName(S, x.target)} came to nothing. The person you wanted is no longer there.`);
    return;
  }
  const mine = skill(S, x.by, 'spymaster') + (has(holder(S, x.by, 'spymaster'), 'cunning') ? 2 : 0);
  const theirs = skill(S, x.target, 'spymaster') + (S.law?.id === 'hang-spies' ? 2 : 0);
  let p = def.base + (mine - theirs) * 0.035 + (S.law?.id === 'open-roads' ? 0.06 : 0);

  if (x.type === 'recruit') return recruit(S, x, n, p);

  if (n && has(n, 'paranoid')) p -= 0.12;
  if (n?.role === 'ruler') p -= 0.1;
  if (x.type === 'poison') p -= skill(S, x.target, 'physician') * 0.012;
  if (x.type === 'kidnap') p -= skill(S, x.target, 'champion') * 0.012;
  // Someone on the inside helps a great deal.
  if (atCourt(S, x.target).some((m) => m.agentOf === x.by && !m.double)) p += 0.16;
  if (atCourt(S, x.target).some((m) => m.agentOf === x.by && m.double)) p -= 0.3;

  const ok = chance(S, clamp(p, 0.05, 0.85));
  const caught = !ok && chance(S, clamp(0.4 + (theirs - mine) * 0.04, 0.1, 0.85));
  if (caught) {
    const seen = x.frame != null && chance(S, 0.55) ? x.frame : x.by;
    const cost = S.law?.id === 'hang-spies' ? 22 : 14;
    honour(S, seen, -cost);
    wrong(S, x.target, seen, 30);
    tell(S, x.target, 'betrayal', `A man was caught in the act: ${def.label.toLowerCase()}${n ? ` (${n.name})` : ''}. Before he died, he named ${lordName(S, seen)}.`);
    tell(S, x.by, 'plot', seen === x.by ? 'Your agent was caught, and he talked.' : `Your agent was caught. He named ${lordName(S, seen)}, exactly as paid.`);
    log(S, 'plot', `An agent was caught and hanged at ${S.provinces[t.home].name}. ${lordName(S, seen)} stands accused.`, { pid: seen, prov: t.home });
    return;
  }
  if (!ok) { tell(S, x.by, 'plot', `${def.label}: it failed at ${lordName(S, x.target)}. Nobody noticed.`); return; }

  if (x.type === 'poison') {
    const wasRuler = n.role === 'ruler';
    record(S, 'poison', x.by, x.target, `${n.name} was poisoned.`, evidence(S, x, `The cup beside ${n.name} smells faintly of bitter almonds.`));
    log(S, 'death', `${n.name} of House ${t.house} was found dead this morning.`, { pid: x.target, prov: t.home });
    tell(S, x.target, 'mystery', `${n.name} is dead. The physician does not like the colour of the lips. You could investigate.`);
    for (const m of atCourt(S, x.target)) feel(m, 0, 8);
    killNpc(S, n, 'poison');
    tell(S, x.by, 'plot', `${n.name} drank it.${wasRuler ? ' House ' + t.house + ' has a new head.' : ''}`);
  } else if (x.type === 'kidnap') {
    record(S, 'kidnap', x.by, x.target, `${n.name} was taken in the night.`, evidence(S, x, 'The window was forced. There are three sets of footprints in the mud.')).npc = n.id;
    capture(S, n, x.by, null);
    n.hidden = true;
    S.log.pop(); // capture announces the captor's prize publicly; a kidnapping stays quiet
    log(S, 'captive', `${n.name} of House ${t.house} has vanished.`, { pid: x.target, prov: t.home });
    tell(S, x.target, 'mystery', `${n.name} did not come down to breakfast. The bed is cold. You could investigate.`);
  } else if (x.type === 'burn') {
    const lost = Math.round(t.res.grain * (0.3 + rand(S) * 0.25));
    t.res.grain -= lost;
    record(S, 'burn', x.by, x.target, 'The granaries were burned.', evidence(S, x, 'There is lamp oil on the stones. Nobody keeps lamps in a granary.'));
    tell(S, x.target, 'mystery', `Your granaries burned in the night. ${lost} grain is ash. You could investigate.`);
    log(S, 'fire', `Fire at ${S.provinces[t.home].name}. The granaries are gone.`, { prov: t.home, pid: x.target });
    tell(S, x.by, 'plot', `You can see the glow from here. ${lost} grain, gone.`);
  } else if (x.type === 'rumour') {
    for (const v of lands(S, x.target)) v.unrest = clamp(v.unrest + ri(S, 8, 16));
    for (const m of atCourt(S, x.target)) if (m.role !== 'ruler') feel(m, -ri(S, 2, 7), 0);
    record(S, 'rumour', x.by, x.target, 'Lies were spread through the markets.', evidence(S, x, 'The same story, word for word, was told in six different taverns.'));
    tell(S, x.target, 'mystery', 'People are repeating ugly stories about you, and they all use the same words. You could investigate.');
    tell(S, x.by, 'plot', `The story is everywhere in ${lordName(S, x.target)}'s lands. It gets worse each time it is told.`);
  }
}

function recruit(S, x, n, p) {
  const bribe = n.traits.reduce((s, t) => s + (TRAITS[t].bribe || 0), 0) + (n.want === 'gold' ? 10 : 0);
  p += (50 - n.loyalty) * 0.011 + bribe * 0.007 - n.fear * 0.002;
  if (chance(S, clamp(p, 0.04, 0.92))) {
    n.agentOf = x.by; n.double = false;
    tell(S, x.by, 'plot', `${n.name} has agreed to be your eyes at ${lordName(S, x.target)}.`);
    remember(S, n, 'took a stranger\'s gold');
    return;
  }
  // A loyal target pretends to agree, then tells their lord everything.
  if (n.loyalty > 50 || n.fear > 60) {
    n.agentOf = x.by; n.double = true; n.lie = 'weak';
    tell(S, x.by, 'plot', `${n.name} has agreed to be your eyes at ${lordName(S, x.target)}.`);
    ask(S, x.target, {
      kind: 'confession', title: `${n.name} has something to tell you`, def: 'weak', data: { npc: n.id, by: x.by },
      text: `"${lordName(S, x.by)} offered me gold to spy on you. I said yes, because I thought you might prefer that." They are waiting for your answer.`,
      options: [
        { id: 'weak', label: 'Keep playing along. Say we are weak', hint: `${lordName(S, x.by)} will be told lies` },
        { id: 'strong', label: 'Keep playing along. Say we are strong', hint: 'Scare them off' },
        { id: 'stop', label: 'Cut contact, and reward the loyalty', hint: '20 gold' },
        { id: 'kill', label: 'You are lying to me. Hang them', hint: 'Your court will be terrified' },
      ],
    });
    return;
  }
  tell(S, x.by, 'plot', `${n.name} refused, and has not said a word about it to anyone. Yet.`);
  if (chance(S, 0.3)) tell(S, x.target, 'rumour', `Somebody has been trying to buy one of your people. You do not know who, or whom.`);
}

// Spies write home once a season. Doubled spies write what they are told to.
export function spyReports(S) {
  for (const n of Object.values(S.npcs)) {
    if (!n.alive || n.agentOf == null || n.captiveOf != null || n.court === n.agentOf) continue;
    const t = P(S, n.court);
    if (!chance(S, 0.8)) continue;
    const f = n.double ? (n.lie === 'strong' ? 1.7 : 0.45) : 0.92 + rand(S) * 0.16;
    const armies = armiesOf(S, t.id);
    const men = armies.reduce((s, a) => s + a.men, 0) + S.provinces[t.home].garrison;
    const facts = [
      `${lordName(S, t.id)} has about ${Math.max(100, Math.round((men * f) / 100) * 100)} men under arms.`,
      `There is around ${Math.round((t.res.gold * f) / 10) * 10} gold in the vault, and grain for ${Math.max(0, Math.round((t.res.grain * f) / Math.max(40, S.provinces[t.home].pop / 100)))} seasons.`,
    ];
    const march = armies.find((a) => a.status === 'march' && a.target !== t.home);
    if (march && !n.double) facts.push(`An army left for ${S.provinces[march.target].name}. ${t.id === n.agentOf ? '' : 'They have told nobody.'}`);
    else if (n.double && n.lie === 'strong') facts.push('They are talking about marching on you next.');
    const pl = S.plots.find((q) => q.by === t.id && q.target === n.agentOf);
    if (pl && !n.double && chance(S, 0.6)) facts.push(`They are planning something against you${pl.npc ? `. I heard the name ${N(S, pl.npc).name}` : ''}.`);
    tell(S, n.agentOf, 'spy', facts.slice(march || pl ? -2 : 0).join(' '), { npc: n.id, from: n.name });
    // A nervous spy who grows to love their lord may confess.
    if (!n.double && n.loyalty > 72 && chance(S, 0.12)) {
      n.double = true; n.lie = 'weak';
      ask(S, t.id, {
        kind: 'confession', title: `${n.name} breaks down`, def: 'weak', data: { npc: n.id, by: n.agentOf },
        text: `"I have been taking gold from ${lordName(S, n.agentOf)}. I cannot do it any more."`,
        options: [
          { id: 'weak', label: 'Then write them lies. Say we are weak' },
          { id: 'strong', label: 'Then write them lies. Say we are strong' },
          { id: 'stop', label: 'Forgive them and end it', hint: '20 gold' },
          { id: 'kill', label: 'Hang them' },
        ],
      });
    }
  }
}

// One readable hint per person per season. Never a number.
export function hint(S, n) {
  let h = (n.face * 31 + S.turn * 7919 + n.id * 13) >>> 0;
  const roll = (k) => { h = Math.imul(h ^ (h >>> 13), 1540483477) >>> 0; return h % k; };
  if (n.agentOf != null && !n.double && roll(100) < 38) return HINTS.spy[roll(HINTS.spy.length)];
  if (n.fear > 55 && roll(100) < 60) return HINTS.afraid[roll(HINTS.afraid.length)];
  const l = n.loyalty + roll(13) - 6;
  // Good liars hide it: very low loyalty sometimes looks merely cool.
  const k = l > 78 ? 'devoted' : l > 58 ? 'warm' : l > 40 ? 'cool' : l > 22 ? 'cold' : roll(100) < 30 ? 'cool' : 'hateful';
  return HINTS[k][roll(HINTS[k].length)];
}

export function investigate(S, pid) {
  const p = P(S, pid);
  const open = S.truths.filter((t) => t.victim === pid && !t.closed && t.found < t.clues.length && (S.v === 1 ? S.turn - t.turn < 8 : t.expires > S.now));
  const spies = atCourt(S, pid).filter((n) => n.agentOf != null && n.agentOf !== pid && !n.double);
  const s = skill(S, pid, 'spymaster');
  const t = open[open.length - 1];
  const lead = holder(S, pid, 'spymaster');
  if (lead && lead.agentOf != null && lead.agentOf !== pid && !lead.double) {
    tell(S, pid, 'mystery', `${lead.name} looked into it personally and is certain there is nothing to find.`);
    return;
  }
  if (t && chance(S, 0.45 + s * 0.05)) {
    const c = t.clues[t.found++];
    tell(S, pid, 'clue', c.text, { truth: t.id });
    return;
  }
  if (!t && spies.length && chance(S, 0.18 + s * 0.05)) {
    const n = pick(S, spies);
    tell(S, pid, 'clue', `Letters were found sewn into ${n.name}'s cloak. They are in code, and they are about you.`, { npc: n.id });
    return;
  }
  tell(S, pid, 'mystery', t ? 'A season of questions, and nothing new. Somebody is good at this.' : 'Your people looked everywhere. If there is something wrong at your court, they did not find it.');
}

export { court, honour };
