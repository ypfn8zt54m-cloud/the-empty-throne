// Everything that opens on top of a page, except the royal decree (letter.js).
import { SEASONS, GOODS } from '/shared/world.js';
import { TAX, RATIONS, PAY, BUILDINGS, PRICES } from '/content/rules.js';
import { ROLES, WANTS } from '/content/people.js';
import { timer } from '/clock.js';
import { icon, faces, mood, MOODS } from './art.js';
import { portrait } from './portrait.js';
import { TIPS, stat, delta, unrest, people, reputation, siegeDef } from './pages.js';
import { G, me, pub, house, title, esc, cap, btn, good, select, choice } from './common.js';

const head = (t) => `<div class="head"><span></span><h2>${t}</h2><button class="round" data-a="close" aria-label="Close">${icon('close')}</button></div>`;
const caption = (t) => `<div class="cap">${t}</div>`;
const signed = (n) => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n);
const act = (a, label, sub, extra = '') => `<button class="action two-lines" data-a="${a}" ${extra}><b>${label}</b><small>${sub}</small></button>`;
const pick = (k, v, label, sub = '') => `<button class="pickrow" data-a="set" data-k="${k}" data-v="${esc(v)}" aria-pressed="${String(G.F[k] ?? '') === String(v)}"><b>${label}</b>${sub ? `<small>${sub}</small>` : ''}</button>`;
const FAMILY = ['ruler', 'spouse', 'heir'];

function advice(f) {
  const m = me();
  if (f.hungry === 0) return 'My lord, the grain will not last the season.';
  if (f.hungry === 1) return 'There is food for now. There will not be next season.';
  if (m.res.gold + f.gold < 0) return 'We cannot pay the soldiers at this rate. They know it, too.';
  if (m.tax === 4) return 'We take the last coin in every house. Somebody will remember.';
  if (m.tax === 3) return 'The collectors have gone out twice this week. The villages are counting.';
  if (m.rations === 0) return 'Half rations stretch the stores. The villages can feel it.';
  if (m.pay === 0) return 'Poor pay saves gold. The soldiers talk about it at night.';
  if (f.hungry != null) return 'The stores look full. They will not look so full in a year.';
  return 'The villages can bear this, and so can the vault.';
}

export const SHEETS = {
  menu() {
    const m = me(), P = pub();
    return `${head(`House ${esc(P.players[m.me].house)}`)}<div class="leaf"><span class="kicker">Your secret ambition</span><p>${esc(m.ambition.text)}${m.ambition.done ? ' Done.' : ''}</p></div>
      ${P.law ? `<h3>${esc(P.law.title)}</h3><p>${esc(P.law.text)}</p>` : ''}${caption('How to rule')}${TIPS.map(([t, x]) => `<div><h3>${t}</h3><p>${x}</p></div>`).join('')}<div><h3>This phone</h3><p>It holds your secrets. Do not leave it on the table.</p></div>`;
  },

  ledger() {
    const m = me(), f = m.forecast, l = m.last, line = (t, n) => `<div class="spread"><span>${t}</span><b>${signed(n)}</b></div>`;
    const name = SEASONS[pub().season].toLowerCase();
    return `${head('Seasonal ledger')}<p>Your stores, and what the steward expects by the end of ${name}.</p>
      <div class="rows">${GOODS.map((g) => `<div class="row">${good(g, 30)}<span>${cap(g)}</span><b>${m.res[g]}</b><span class="end">${delta(f[g])}</span></div>`).join('')}</div>
      <div class="leaf"><span class="kicker">Expected this ${name}</span>${line('Gold earned', f.income)}${line('Wages and guards', -f.wages)}${f.owed ? line('Tribute and law', -f.owed) : ''}${line('Harvest', f.harvest)}${line('Grain eaten', -f.eaten)}<p>${advice(f)}</p></div>
      ${l.gold != null ? `<div class="leaf"><span class="kicker">Last season, in truth</span>${line('Gold earned', l.gold)}${line('Wages and guards', -l.wages)}${l.owed ? line('Tribute and law', -l.owed) : ''}${line('Harvest', l.grain)}${line('Grain eaten', -l.eaten)}${l.spoiled ? line(`Spoiled${m.res.salt < 8 ? ', for want of salt' : ''}`, -l.spoiled) : ''}</div>` : ''}
      <div class="actions">${btn('open', 'Policies', '', 'data-s="govern"')}${btn('open', 'Buy or sell', '', 'data-s="market"')}</div>`;
  },

  govern() {
    const m = me(), f = m.forecast, row = (k, i, t, list) => `<div><div class="flex">${icon(i)}<h3>${t}</h3></div>${choice(list.map((x, n) => [n, x.label]), m[k], 'gov', `data-k="${k}"`)}</div>`;
    return `${head('Govern')}${caption('The steward’s ledger')}<div class="leaf" aria-live="polite"><span class="kicker">By the end of ${SEASONS[pub().season].toLowerCase()}</span><div class="spread"><span>Gold after wages</span><b>${signed(f.gold)}</b></div><div class="spread"><span>Grain after meals</span><b>${signed(f.grain)}</b></div><p>${advice(f)}</p></div>
      ${row('tax', 'coins', 'Taxes', TAX)}${row('rations', 'grain', 'Food for the people', RATIONS)}${row('pay', 'war', 'Soldiers’ pay', PAY)}<p>Free to change at any time. Each choice counts for as long as it is in force.</p>`;
  },

  lands() {
    const m = me();
    return `${head('Your lands')}${m.lands.map((v) => `<div class="land"><div class="town"><h3>${esc(v.name)}</h3>${v.resource ? good(v.resource === 'silver' ? 'gold' : v.resource, 32) : icon('crown', 32)}</div>
      <div class="stats">${stat('court', 'People', v.pop.toLocaleString('en-US'))}${stat('shield', 'Guards', v.garrison)}${stat('fire', 'Unrest', unrest(v.unrest), v.unrest > 62)}</div>
      <p>${Object.entries(v.b).filter(([, n]) => n).map(([k, n]) => `${BUILDINGS[k].label} ${n}`).join(' · ') || 'Nothing built yet'}</p>${v.burnt.length ? `<p><b>${v.burnt.length} of ${v.villages} villages burned.</b> ${v.burnt.map(esc).join(', ')}. People come back once the land is quiet.</p>` : ''}${v.siege ? siegeDef(v) : btn('decree', `${icon('hammer', 20)}Build here`, '', `data-v="build" data-id="${v.id}"`)}</div>`).join('<div class="ruleline"></div>') || '<p>You have no land left.</p>'}`;
  },

  opinion() {
    const m = me(), P = Object.fromEntries(people());
    const talk = P.Peasants < 40 ? 'The villages mutter when your riders pass. Bread or lower taxes would help.' : P.Nobles < 40 ? 'The nobles have been at home too long. They want a feast, or a fight.' : P.Clergy < 40 ? 'The clergy pray for you out loud. It is not a good sign.' : P.Merchants < 40 ? 'The merchants hide their best goods when you visit.' : 'Nobody is plotting in the corridors. Nobody you can hear.';
    return `${head('Public opinion')}<div class="rows">${people().map(([k, v]) => `<div class="row"><span><b>${k}</b><small>${MOODS[mood(v)]}</small></span>${faces(v)}</div>`).join('')}</div><div class="leaf"><span class="kicker">A word from the steward</span><p>${talk}</p></div>${reputation()}<p>Honour makes promises believed. Dread keeps people quiet, for a while.</p>${btn('open', 'Policies', '', 'data-s="govern"')}`;
  },

  market() {
    const F = G.F, m = me(); F.good ??= 'grain'; F.qty ??= 20;
    const q = Math.max(1, Math.floor(Number(F.qty) || 1)), buy = Math.ceil(q * PRICES[F.good]), sell = Math.floor(q * PRICES[F.good] * 0.45);
    return `${head('Market')}<p>Foreign merchants sell high and buy low. Your friends may do better.</p><div class="goods">${Object.keys(PRICES).map((g) => `<button data-a="set" data-k="good" data-v="${g}" aria-pressed="${F.good === g}">${good(g, 28)}${cap(g)}</button>`).join('')}</div>
      <p>You have ${m.res[F.good]} ${F.good} and ${m.res.gold} gold.</p><label><span class="kicker">Amount</span><input id="sQty" type="number" inputmode="numeric" min="1" max="500" value="${q}"></label>
      <div class="actions"><button class="action" id="mSell" data-a="trade" data-v="" ${m.res[F.good] < q ? 'disabled' : ''}>Sell for ${sell}</button><button class="action primary" id="mBuy" data-a="trade" data-v="1" ${m.res.gold < buy ? 'disabled' : ''}>Buy for ${buy}</button></div>`;
  },

  person() {
    const m = me(), n = m.court.find((x) => x.id === Number(G.F.id)); if (!n) return `${head('Gone')}<p>They are no longer at your court.</p>`;
    const can = m.canOrder && !m.word, first = esc(n.name.split(' ')[0]), here = !n.away;
    const word = (k, t, d) => act('word', t, d, `data-v="${k}" data-id="${n.id}" ${can && (k !== 'gift' || m.res.gold >= 25) ? '' : 'disabled'}`);
    return `${head(esc(n.name))}<div class="big">${portrait(n)}<div><p><b>${title(n.role)}, ${n.age} years old</b></p><p>${cap(n.traits.join(' and '))}${ROLES[n.role] ? `. ${cap(n.skill)} at the job` : ''}.</p></div></div>
      <div class="leaf"><p>${n.hint ? `${first} ${esc(n.hint)}, and ${esc(WANTS[n.want].text)}.` : 'This is you.'}</p>${n.secret ? `<p>You have learned that ${first} ${esc(n.secret)}.</p>` : ''}</div>
      ${n.memory.length ? `<h3>They remember</h3>${n.memory.map((x) => `<p>${SEASONS[x.turn % 4]}, year ${1 + Math.floor(x.turn / 4)}: ${esc(x.text)}</p>`).join('')}` : ''}
      ${n.double ? `<h3>What should they tell ${house(n.double.by)}?</h3>${choice([['weak', 'We are weak'], ['strong', 'We are strong']], n.double.lie, 'lie', `data-id="${n.id}"`)}` : ''}
      ${n.role === 'ruler' || !here ? '' : `${caption('One private word')}${can ? '' : `<p>${m.canOrder ? `You can speak privately again in ${timer(m.wordAt)}.` : 'Orders are on hold.'}</p>`}<div class="grid2">${word('praise', 'Praise', 'In front of everyone')}${word('gift', 'Give a gift', '25 gold')}${word('threaten', 'Threaten', 'Fear works, for a while')}${FAMILY.includes(n.role) ? '' : word('dismiss', 'Send away', 'Someone new will come')}${word('hang', 'Hang', 'Everyone will watch')}</div>`}`;
  },

  captive() {
    const m = me(), n = m.captives.find((x) => x.id === Number(G.F.id)); if (!n) return `${head('Your dungeon')}<p>The cell is empty.</p>`;
    const can = m.canOrder && !m.word;
    return `${head(esc(n.name))}<div class="big">${portrait(n)}<div><p><b>${title(n.role)} of ${house(n.court)}</b></p><p>${cap(n.traits.join(' and '))}. Looks ${n.mood}.</p></div></div>
      <p>To ransom them, make ${house(n.court)} an offer.</p>${btn('open', 'Name a price', 'primary', `data-s="offer" data-id="${n.court}" data-npc="${n.id}"`)}
      <div class="grid2">${FAMILY.includes(n.role) ? '' : act('persuade', 'Win them over', 'Your private word. Takes patience', `data-id="${n.id}" ${can ? '' : 'disabled'}`) + act('persuade', 'With gold', '30 gold, and faster', `data-v="1" data-id="${n.id}" ${can && m.res.gold >= 30 ? '' : 'disabled'}`)}
      ${act('prisoner', 'Let them go', 'People will respect it', `data-v="release" data-id="${n.id}"`)}${act('prisoner', 'Execute them', 'There is no undoing it', `data-v="execute" data-id="${n.id}"`)}</div>`;
  },

  accuse: () => `${head('Accuse someone')}<p>If you are right, their name is ruined. If you cannot prove it, yours suffers.</p>${me().others.map((o) => btn('accuse', house(o.id), '', `data-id="${G.F.id}" data-v="${o.id}"`)).join('')}`,

  theircourt() {
    const o = me().others.find((x) => x.id === Number(G.F.id));
    return `${head(house(o.id))}<p>What everyone knows about them.</p><div class="rows">${o.court.map((n) => `<div class="row"><span class="person">${portrait(n)}</span><span><b>${esc(n.name)}</b><small>${title(n.role)}, ${n.age}</small>${n.mine ? '<strong>Your spy</strong>' : ''}<i>said to be ${n.trait}</i></span></div>`).join('')}</div>`;
  },

  offer() {
    const F = G.F, m = me(), to = Number(F.id), o = m.others.find((x) => x.id === to), held = m.court.filter((n) => o.holds.includes(n.id));
    F.give ??= {}; F.want ??= {}; F.pact ??= '';
    const side = (s) => `<div class="trade">${GOODS.map((g) => `<label>${good(g, 24)}<input type="number" inputmode="numeric" min="0" max="9999" aria-label="${cap(g)} ${s === 'give' ? 'you give' : 'you want'}" data-side="${s}" data-g="${g}" id="t${s}${g}" value="${F[s][g] || ''}" placeholder="${s === 'give' ? `of ${m.res[g]}` : '0'}"></label>`).join('')}</div>`;
    return `${head(`Offer to ${house(to)}`)}<h3>You give</h3>${side('give')}${m.captives.map((n) => pick('giveNpc', n.id, `${esc(n.name)}, alive`)).join('')}
      <h3>You want</h3>${side('want')}${held.map((n) => pick('wantNpc', n.id, `${esc(n.name)}, alive`)).join('')}
      <h3>And between your houses</h3>${select('pact', 'Pact', [['', 'Only the trade'], ['peace', 'Peace. Breaking it costs honour'], ['alliance', 'Alliance. Camp and fight together'], ['marriage', 'Marriage. Join your families']], F.pact)}
      <label><span class="kicker">A note</span><input id="sNote" maxlength="140" autocomplete="off" value="${esc(F.note || '')}" placeholder="Something charming, or threatening"></label>${btn('offer', 'Send the messenger', 'primary')}<p>You can have six offers waiting. Each lasts three seasons.</p>`;
  },
};
