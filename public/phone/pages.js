// The five tabs. Each function returns HTML and is drawn again on every update.
import { shieldSVG } from '/shared/emblems.js';
import { SEASONS, GOODS } from '/shared/world.js';
import { PLOTS, PRICES } from '/content/rules.js';
import { timer } from '/clock.js';
import { icon, sigil, faces, SEASON_ICON } from './art.js';
import { portrait } from './portrait.js';
import { map, villagesOf } from './map.js';
import { G, me, pub, player, prov, house, personById, title, esc, cap, plural, btn, good, words } from './common.js';

// ---------------------------------------------------------------- pieces
const FAMILY = ['ruler', 'spouse', 'heir'];
export const stat = (k, label, v, bad) => `<div class="stat ${bad ? 'bad' : ''}">${icon(k, 22)}<b>${v}</b>${label}</div>`;
export const metric = (k, label, v) => `<span class="metric">${icon(k, 20)}${label} <b>${v}</b></span>`;
export const delta = (n) => `<span class="delta ${n < 0 ? 'minus' : n ? '' : 'zero'}">${n > 0 ? '+' : n < 0 ? '−' : '±'}${Math.abs(n)}</span>`;
export const unrest = (v) => (v > 62 ? 'High' : v > 38 ? 'Rising' : 'Low');
export const people = () => ['peasants', 'nobles', 'clergy', 'merchants'].map((k) => [cap(k), me().ap[k]]);
export const reputation = () => `<div class="traits">${metric('medal', 'Honour', me().honour)}${metric('skull', 'Dread', me().dread)}</div>`;
const heading = (t) => `<h2 class="cap">${t}</h2>`;
const none = (t) => `<p class="muted center">${t}</p>`;
const orders = (list, id, cur) => `<div class="choice">${list.map(([k, t]) => `<button data-a="siege" data-id="${id}" data-v="${k}" aria-pressed="${cur === k}">${t}</button>`).join('')}</div>`;
export const siegeDef = (v) => `<p><b>${house(v.siege.by)} is at the gate.</b> Next order in ${timer(v.siege.due)}. Food for ${plural(v.siege.supplies, 'season')}.</p>${orders([['hold', 'Hold'], ['sally', 'Break out'], ['yield', 'Surrender']], v.id, v.siege.order)}`;

export const promptCard = (q) => `<section class="leaf ask ${q.kind}"><h2>${esc(q.title)}</h2><p>${esc(q.text)}</p>${q.due ? `<div class="left">${icon('time', 17)}${timer(q.due)} left. If you say nothing: ${esc(q.options.find((o) => o.id === q.def)?.label)}.</div>` : ''}${q.options.map((o) => btn('answer', `<b>${esc(o.label)}</b>${o.hint ? `<small>${esc(o.hint)}</small>` : ''}`, '', `data-id="${q.id}" data-opt="${esc(o.id)}"`)).join('')}</section>`;

// ---------------------------------------------------------------- the steward's help
export const TIPS = [
  ['The hourglass', 'When it runs out, the season ends. Taxes come in, soldiers are paid, and everybody eats. The small numbers under your goods show what to expect.'],
  ['Your decree', 'You may seal one royal decree each season. Farms and soldiers are a safe start. A decree you do not use is wasted.'],
  ['Your court', 'You also get one private word each season. Open Court and tap somebody. Watch how they behave: nobody will tell you that they hate you.'],
  ['The other lords', 'Offer them grain, peace or a marriage from the Lords page. Or say nothing, and send a spy.'],
  ['The crown', 'Take Kingsrest and you are king. Hold it for four seasons and you win. The royal guard is strong, and everybody will want you dead.'],
];
const TIP_KEY = 'empty-throne-tips';
let read; // also kept in memory, for phones that block browser storage
function tipsRead() {
  if (read?.seed === pub().seed) return read.n;
  try { const [seed, n] = (localStorage.getItem(TIP_KEY) ?? '').split(':').map(Number); if (seed === pub().seed) return n; } catch { /* Start from the first tip. */ }
  return 0;
}
export function readTip(all) {
  read = { seed: pub().seed, n: all ? TIPS.length : tipsRead() + 1 };
  try { localStorage.setItem(TIP_KEY, `${read.seed}:${read.n}`); } catch { /* Memory is enough. */ }
}
function tip() {
  const n = tipsRead(), t = pub().turn < 4 && TIPS[n];
  return t ? `<section class="leaf"><div class="spread"><span class="kicker">A word from the steward</span><span class="kicker">${n + 1} of ${TIPS.length}</span></div><h3>${t[0]}</h3><p>${t[1]}</p><div class="actions">${btn('tip', n + 1 < TIPS.length ? 'Next' : 'Understood')}${n + 1 < TIPS.length ? btn('tip', 'I know all this', '', 'data-v="all"') : ''}</div></section>` : '';
}

// Trouble the lord can still prevent.
export function warnings() {
  const m = me(), f = m.forecast, out = [], when = (k) => (k === 0 ? `this ${SEASONS[pub().season].toLowerCase()}` : `in ${SEASONS[(pub().season + k) % 4].toLowerCase()}`);
  if (f.hungry != null && f.hungry < 2) {
    const short = f.hungry === 0 ? Math.min(500, -(m.res.grain + f.grain)) : 0;
    out.push(`<section class="warn">${icon('grain', 30)}<div><h3>The grain runs out ${when(f.hungry)}</h3><p>${short ? `You are ${short} short. ` : ''}Then people starve, and the living turn on you.</p></div><div class="actions">${btn('buyGrain', `Buy grain${short ? ` · ${Math.ceil(short * PRICES.grain)} gold` : ''}`, '', `data-v="${short || 40}"`)}${m.rations ? btn('open', 'Cut rations', '', 'data-s="govern"') : ''}</div></section>`);
  }
  if (m.res.gold + f.gold < 0) out.push(`<section class="warn">${icon('coins', 30)}<div><h3>The gold runs out ${when(0)}</h3><p>You are ${-(m.res.gold + f.gold)} short. Unpaid soldiers walk away.</p></div><div class="actions">${btn('open', 'Sell goods', '', 'data-s="market"')}${btn('open', 'Taxes and pay', '', 'data-s="govern"')}</div></section>`);
  return out.join('');
}

// ---------------------------------------------------------------- frame
export function header(online) {
  const m = me(), p = player(m.me), P = pub(), f = m.forecast;
  const clock = P.legacy ? '' : P.paused ? 'Paused' : `${icon('time', 16)}${timer(P.nextSeason)}`;
  const low = { grain: f.hungry != null && f.hungry < 2, gold: m.res.gold + f.gold < 0 };
  return `<header class="sky"><div class="banner">${sigil(p.emblem, 51)}</div><div><h1>House ${esc(p.house)}</h1><div class="date">${online ? `${icon(SEASON_ICON[P.season], 17)}${SEASONS[P.season]} · Year ${P.year}${clock ? `<span class="clock">${clock}</span>` : ''}` : 'Reconnecting'}</div></div><button class="round" data-a="open" data-s="menu" aria-label="Help and house">${icon('dots', 22)}</button></header>
  <div class="stock">${GOODS.map((g) => `<button data-a="open" data-s="ledger" class="${low[g] ? 'low' : ''}" aria-label="${cap(g)} ${m.res[g]}, expected change ${f[g]}. Open the ledger">${good(g, 25)}<b>${m.res[g]}</b>${delta(f[g])}</button>`).join('')}</div>`;
}
export function tabs(cur, badges) {
  return `<nav class="tabs" aria-label="House">${[['rule', 'Rule', 'crown'], ['court', 'Court', 'court'], ['war', 'War', 'war'], ['lords', 'Lords', 'shield'], ['news', 'Letters', 'mail']].map(([k, t, i]) => `<button data-tab="${k}" aria-current="${k === cur}">${icon(i, 26)}${t}${badges[k] ? `<sup>${badges[k]}</sup>` : ''}</button>`).join('')}</nav>`;
}

// ---------------------------------------------------------------- pages
export const PAGES = {
  rule() {
    const m = me(), P = pub();
    const over = P.phase === 'over', open = m.canOrder && !m.decree;
    const status = over ? 'The war is over' : P.paused ? 'The game is paused' : P.legacy ? (open ? 'Ready to issue' : 'Waiting for orders') : m.decree ? `Next one in ${timer(m.decreeAt)}` : G.draft ? 'Your draft is waiting' : 'Ready to issue';
    return `${over ? `<section class="leaf center"><h2>${house(P.winner)} rules the realm</h2></section>` : ''}${P.legacy ? `<section class="slab"><h3>Finish the saved season</h3>${m.canOrder ? btn('end', 'End turn', 'primary') : '<p>Waiting for the others.</p>'}</section>` : ''}
    ${warnings()}${tip()}
    <button class="folio" data-a="decree"><span><b>Royal Decree</b><span class="status">${open ? '<span class="dot"></span>' : ''}${status}</span></span>${icon('arrow', 20)}</button>
    <div class="tiles">${[['govern', 'Govern', 'govern'], ['lands', 'Lands', 'tower'], ['market', 'Market', 'coins']].map(([s, t, i]) => `<button class="tile" data-a="open" data-s="${s}">${icon(i, 40)}${t}</button>`).join('')}</div>
    <button class="slab opinion" data-a="open" data-s="opinion"><span class="cap">Public opinion</span><span class="pairs">${people().map(([k, v]) => `<span class="spread">${k}${faces(v)}</span>`).join('')}</span>${reputation()}</button>
    ${m.liege != null ? `<section class="slab"><h3>You kneel to ${house(m.liege)}</h3><p>They take a quarter of your income.</p>${btn('rebel', 'Rebel', 'primary')}</section>` : ''}${crown()}
    <p class="muted center">Your secret ambition: ${esc(m.ambition.text)}${m.ambition.done ? ' Done.' : ''}</p>`;
  },

  court() {
    const m = me(), A = m.court.filter((n) => FAMILY.includes(n.role)), B = m.court.filter((n) => !FAMILY.includes(n.role));
    const spies = m.others.flatMap((o) => o.court.filter((n) => n.mine).map((n) => ({ ...n, at: o.id })));
    return `<div class="wordbar">${icon('quill', 18)}Your private word ${m.word ? `returns in ${timer(m.wordAt)}` : 'is ready'}</div>
    ${heading('Your inner circle')}<section class="slab rows">${B.map(face).join('')}</section>
    ${heading('Your family')}<section class="slab rows">${A.map(face).join('')}</section>
    ${m.captives.length ? `${heading('In your dungeon')}<section class="slab rows">${m.captives.map((n) => row(n, 'captive', `${title(n.role)}, ${house(n.court)}`, `looks ${n.mood}`)).join('')}</section>` : ''}
    ${heading('Suspicions')}${m.mysteries.map((t) => `<section class="leaf"><h3>${esc(t.text)}</h3>${t.clues.map((c) => `<p>${esc(c)}</p>`).join('') || '<p>No clues yet.</p>'}${t.clues.length > 1 ? btn('open', 'Accuse someone', '', `data-s="accuse" data-id="${t.id}"`) : ''}</section>`).join('') || none('Nothing strange has happened. That you know of.')}
    ${btn('investigate', 'Investigate', 'wide', !m.canOrder || m.word ? 'disabled' : '')}
    ${heading('Your spies')}${spies.length || m.plots.length ? `<section class="slab rows">${spies.map((n) => `<div class="row">${icon('plot', 24)}<span><b>${esc(n.name)}</b><small>${title(n.role)} to ${house(n.at)}</small></span></div>`).join('')}${m.plots.map((x) => `<div class="row">${icon('time', 24)}<span><b>${PLOTS[x.type].label}</b><small>${house(x.target)}${x.npc ? `, ${esc(personById(x.npc)?.name ?? 'someone')}` : ''}${x.frame != null ? `, blaming ${house(x.frame)}` : ''}</small></span><span class="end">${timer(x.due) || plural(x.left, 'season')}</span></div>`).join('')}</section>` : none('You have no eyes in other courts.')}`;
  },

  war() {
    const m = me(), T = pub().throne, off = !m.canOrder || m.decree;
    const place = G.look != null && prov(G.look), besieged = m.lands.filter((v) => v.siege);
    return `${besieged.map((v) => `<section class="warn siege">${icon('fire', 30)}<div><h3>${esc(v.name)}</h3></div>${siegeDef(v)}</section>`).join('')}
    ${map('look', { to: G.look ?? null })}
    ${place ? `<section class="slab"><h3>${esc(place.name)}</h3><p>${about(place)}</p>${place.owner !== m.me && m.armies.some((a) => a.status === 'camp') ? `<div class="actions">${place.burnt && villagesOf(place.id).length > place.burnt.length ? btn('raidTo', 'Burn villages', '', `data-v="${place.id}"`) : ''}${btn('marchTo', 'March here', 'primary', `data-v="${place.id}"`)}</div>` : ''}</section>` : none('Tap a land to see who holds it. Flags mark your camps.')}
    ${heading('Your armies')}${m.armies.map(army).join('') || none('You have no soldiers in the field.')}
    <button class="action wide primary" data-a="decree" data-v="raise">${icon('war', 20)}Raise soldiers</button>
    ${m.sieges.length ? heading('Your sieges') + m.sieges.map((s) => `<section class="slab"><h3>${esc(s.name)}</h3><p>They have food for about ${plural(s.supplies, 'season')}.</p>${orders([['starve', 'Starve'], ['storm', 'Storm'], ['bribe', 'Bribe'], ['lift', 'Leave']], s.id, s.order)}<p>A bribe costs 120 gold and works best if someone inside hates their lord. Next order in ${timer(s.due)}.</p></section>`).join('') : ''}
    <section class="slab flex">${icon('crown', 44)}<span><h3>Kingsrest</h3><p>${T.king == null ? 'The royal guard still holds the capital. Take it and you will be crowned. Then hold it for four seasons.' : `${house(T.king)} holds the crown. ${timer(T.winAt)} until victory.`}</p></span></section>${off && !pub().legacy && m.decree ? none(`Marching needs a decree. Your next one is ready in ${timer(m.decreeAt)}.`) : ''}`;
  },

  lords() {
    const m = me(), out = m.offers.filter((o) => o.from === m.me), inc = m.offers.filter((o) => o.to === m.me);
    return `${inc.length ? heading('Offers for you') + inc.map((o) => `<section class="leaf"><h3>${house(o.from)}</h3>${offerText(o, 'They give', 'They want')}<div class="actions">${btn('refuse', 'Refuse', '', `data-id="${o.id}"`)}${btn('accept', 'Accept', 'primary', `data-id="${o.id}"`)}</div></section>`).join('') : ''}
    ${heading('Fellow lords')}${pub().players.filter((p) => p.id !== m.me).map((p) => {
      const pact = m.pacts.filter((x) => x.a === p.id || x.b === p.id).map((x) => ({ peace: 'at peace', alliance: 'your ally', marriage: 'family by marriage' })[x.type]);
      return `<section class="slab"><div class="flex">${shieldSVG(p.color, p.emblem, 40)}<span><h3>House ${esc(p.house)}</h3><p>${esc(p.name)}, ${p.regionLabel}</p></span></div><p>${esc(p.ruler)}. ${cap(p.honour)}, ${p.dread}. ${plural(p.lands, 'land')}${p.liege != null ? `, kneels to ${house(p.liege)}` : ''}. ${pact.length ? `<em>${cap(pact.join(', '))}.</em>` : 'No treaty binds you.'}</p><div class="actions">${btn('open', 'Their court', '', `data-s="theircourt" data-id="${p.id}"`)}${btn('open', 'Make an offer', 'primary', `data-s="offer" data-id="${p.id}"`)}</div></section>`;
    }).join('')}
    ${out.length ? heading('Waiting for an answer') + out.map((o) => `<section class="slab"><h3>${house(o.to)}</h3>${offerText(o, 'You give', 'You want')}${btn('refuse', 'Take it back', '', `data-id="${o.id}"`)}</section>`).join('') : ''}
    ${pub().law ? `<section class="slab"><h3>${esc(pub().law.title)}</h3><p>${esc(pub().law.text)}</p></section>` : ''}`;
  },

  news() {
    const when = (t) => `${SEASONS[t % 4]}, year ${1 + Math.floor(t / 4)}`;
    return heading('Letters and whispers') + (me().inbox.map((i) => `<section class="${i.id > G.unread ? 'leaf' : 'slab'} note ${i.kind}"><span class="kicker">${when(i.turn)}${i.from ? ` · From ${esc(i.from)}` : ''}</span><p>${esc(i.text)}</p></section>`).join('') || none('Nobody has written to you yet.'));
  },
};

const row = (n, sheet, sub, hint, tag = '') => `<button class="row" data-a="open" data-s="${sheet}" data-id="${n.id}"><span class="person">${portrait(n)}</span><span><b>${esc(n.name)}</b><small>${sub}</small>${tag}${hint ? `<i>${esc(hint)}</i>` : ''}</span>${icon('arrow', 17)}</button>`;
const face = (n) => row(n, 'person', `${title(n.role)}, ${n.age}`, n.hint, `${n.double ? `<strong>Lying to ${house(n.double.by)} for you</strong>` : ''}${n.sick ? '<strong>Gravely ill</strong>' : ''}`);

export const about = (v) => `${v.owner == null ? (v.kind === 'capital' ? 'Held by the royal guard' : 'Belongs to nobody') : v.owner === me().me ? 'Yours' : `Held by ${house(v.owner)}`}${v.resource ? `. Rich in ${v.resource}` : ''}. ${['', 'Few people', 'A small town', 'Many people', 'A great city'][v.size]}, ${v.walls ? `walls of level ${v.walls}` : 'no walls'}${v.siege ? `. Besieged by ${house(v.siege.by)}` : ''}.${ashes(v)}`;
const ashes = (v) => { const n = v.burnt?.length; return n ? ` ${n === villagesOf(v.id).length ? 'Every village lies in ashes.' : `${plural(n, 'village')} burned down.`}` : ''; };

function army(a) {
  const m = me(), here = esc(prov(a.loc).name), g = a.general && personById(a.general), mine = prov(a.loc).owner === m.me;
  const what = { arrived: 'Waiting outside the battle', muster: `Gathering at ${here}. Ready in ${timer(a.due)}`, camp: `Camped at ${here}`, march: `${a.raid != null ? 'Riding to burn villages at' : 'Marching to'} ${esc(prov(a.target ?? m.home).name)}. ${timer(a.due) || plural(a.eta, 'season')} away`, siege: `Besieging ${here}`, battle: 'In battle' }[a.status];
  const act = [
    a.status === 'march' && a.target !== m.home && btn('recall', 'Turn back', '', `data-id="${a.id}"`),
    a.status === 'camp' && a.loc !== m.home && btn('recall', 'Bring home', '', `data-id="${a.id}"`),
    a.status === 'camp' && mine && btn('disband', 'Send to farm', '', `data-id="${a.id}"`),
    a.status === 'camp' && mine && !a.merc && a.men > 120 && btn('garrison', 'Leave 100 guards', '', `data-id="${a.id}"`),
    a.status === 'camp' && `<button class="action primary" data-a="decree" data-v="march" data-id="${a.id}">March</button>`,
  ].filter(Boolean);
  return `<section class="slab"><div class="flex">${icon('flag', 26)}<span><h3>${a.merc ? 'Mercenaries' : a.lead ? 'Your own army' : g ? `${esc(g.name)}'s army` : 'Army'}</h3><p>${what}${g && a.lead ? `, with ${esc(g.name)}` : ''}${a.feint != null ? `, flying ${house(a.feint)}'s banners` : ''}</p></span></div><div class="stats">${stat('war', 'Soldiers', a.men.toLocaleString('en-US'))}${stat('medal', 'Skill', a.quality >= 5 ? 'Veteran' : a.quality >= 4 ? 'Trained' : 'Farmers')}${stat('bolt', 'Morale', a.morale >= 65 ? 'High' : a.morale >= 40 ? 'Steady' : 'Low', a.morale < 40)}</div>${act.length ? `<div class="actions">${act.join('')}</div>` : ''}</section>`;
}

function offerText(o, a, b) {
  const side = (goods, who) => [words(goods), who && `${esc(who)}, alive`].filter(Boolean).join(', '), g = side(o.give, o.npcNames.give), w = side(o.want, o.npcNames.want);
  return `${g ? `<p>${a}: ${g}</p>` : ''}${w ? `<p>${b}: ${w}</p>` : ''}${o.pact ? `<p>And ${{ peace: 'a sworn peace', alliance: 'an alliance', marriage: 'a marriage between your houses' }[o.pact]}</p>` : ''}${o.note ? `<p><i>“${esc(o.note)}”</i></p>` : ''}${o.expires ? `<div class="left">${icon('time', 17)}Expires in ${timer(o.expires)}</div>` : ''}`;
}

function crown() {
  const T = pub().throne, m = me();
  if (T.king == null) return '';
  if (T.king !== m.me) { const defy = T.defy.includes(m.me); return `<section class="slab"><h3>The crown of ${house(T.king)}</h3><p>${defy ? 'You defy the king and pay nothing.' : 'You kneel, and pay tribute every season.'} They win in ${timer(T.winAt)}.</p>${btn('kneel', defy ? 'Kneel' : 'Defy the king', '', `data-v="${defy ? '' : '1'}"`)}</section>`; }
  return `<section class="slab"><h3>You wear the crown</h3><p>Hold Kingsrest for ${timer(T.winAt)} more, and the realm is yours.</p><span class="kicker">Tribute</span><div class="choice">${['Light', 'Fair', 'Harsh'].map((t, i) => `<button data-a="tribute" data-v="${i}" aria-pressed="${T.tribute === i}">${t}</button>`).join('')}</div><span class="kicker">Declare a traitor</span><div class="choice">${pub().players.filter((p) => p.id !== m.me).map((p) => `<button data-a="traitor" data-v="${p.id}" aria-pressed="${T.traitor === p.id}">${esc(p.house)}</button>`).join('')}</div></section>`;
}
