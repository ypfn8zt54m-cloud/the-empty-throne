import { connectGame } from '/connection.js';
import { syncClock, timer, freezeClock } from '/clock.js';
const client = Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-');
// The private screen. Shows one lord's secrets and sends their orders.
import { EMBLEMS, shieldSVG } from '/shared/emblems.js';
import { SEASONS, GOODS, findPath } from '/shared/world.js';
import { TAX, RATIONS, PAY, BUILDINGS, PLOTS, PRICES } from '/content/rules.js';
import { ROLES, WANTS } from '/content/people.js';
import { portrait } from './portrait.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const COLORS = ['#a8232b', '#2456a6', '#d19a1c', '#2f7a4a', '#6d3b8c'];
const KEY = 'empty-throne-seat';
// Keep the token in memory too, for phones that block browser storage.
let seatToken;
const store = {
  get() {
    if (seatToken !== undefined) return seatToken;
    try { return localStorage.getItem(KEY); } catch { return null; }
  },
  set(value) {
    seatToken = value;
    try { if (value) localStorage.setItem(KEY, value); else localStorage.removeItem(KEY); }
    catch { /* Still reconnect during this page's lifetime. */ }
  },
};

let S = null, tab = 'rule', seq = 0, online = false, seenInbox = 0, wasMine = false, sheetFn = null;
const waiting = new Map();
const form = { name: '', house: '', color: null, emblem: Math.floor(Math.random() * EMBLEMS.length) };

const hello = () => ({ t: 'hello', role: 'phone', token: store.get() });
function disconnected() {
  for (const resolve of waiting.values()) resolve(false);
  waiting.clear();
  online = false;
  freezeClock();
  draw();
}
function receive(m) {
  if (m.t === 'token') store.set(m.token);
  if (m.t === 'rejoin') send(hello());
  if (m.t === 'ok') { waiting.get(m.n)?.(true); waiting.delete(m.n); }
  if (m.t === 'error') { toast(m.text); waiting.get(m.n)?.(false); waiting.delete(m.n); }
  if (m.t === 'clock' && m.generation === S?.generation) syncClock(S.pub, m.now);
  if (m.t === 'state') {
    if (m.generation !== S?.generation || m.seat !== S?.seat) {
      closeSheet();
      tab = 'rule';
      seenInbox = 0;
    }
    online = true;
    S = m;
    syncClock(m.pub);
    draw();
  }
}

function submit(message) {
  if (send(message)) return true;
  toast('Reconnecting to the game…');
  return false;
}
function toast(t) { const el = $('toast'); el.textContent = t; el.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('on'), 3400); }
function act(a) {
  const n = ++seq;
  if (!submit({ t: 'act', client, generation: S.generation, n, a })) return Promise.resolve(false);
  return new Promise(r => waiting.set(n, r));
}
async function order(a, msg) { const ok = await act(a); if (ok) { closeSheet(); if (msg) toast(msg); } return ok; }

// ---------------------------------------------------------------- lookups
const me = () => S.me, pub = () => S.pub, player = (i) => pub().players[i], prov = (i) => pub().provinces[i];
const house = (i) => (i == null ? 'Nobody' : `House ${esc(player(i).house)}`);
const everyone = () => [...me().court, ...me().others.flatMap((o) => o.court), ...me().captives];
const personById = (id) => everyone().find((n) => n.id === id);
const title = (r) => ROLES[r]?.title ?? { ruler: 'Ruler', spouse: 'Spouse', heir: 'Heir', captain: 'Captain', courtier: 'Courtier' }[r] ?? cap(r);
const btn = (a, label, cls = '', extra = '') => `<button class="${cls}" data-a="${a}" ${extra}>${label}</button>`;
const cost = (o) => Object.entries(o).filter(([, v]) => v).map(([k, v]) => `${v} ${k}`).join(', ');

// ---------------------------------------------------------------- drawing
function draw() {
  if (!S) { $('app').innerHTML = '<div class="cover"><h1>The Empty Throne</h1><p class="dim">Finding the table</p></div>'; return; }
  if (S.seat == null) return drawJoin();
  if (!S.started) {
    const s = S.seats[S.seat];
    $('app').innerHTML = `<div class="cover">${shieldSVG(s.color, s.emblem, 120)}<h1>House ${esc(s.house)}</h1><p>You are at the table, ${esc(s.name)}.</p><p class="dim">The game begins on the big screen. Keep this phone to yourself.</p>${btn('leave', 'Change my house')}</div>`;
    return;
  }
  if (!me()) return;
  const y = scrollY, focus = document.activeElement?.id;
  document.documentElement.style.setProperty('--house', player(me().me).color);
  const m = me(), p = player(m.me), urgent = m.prompts.length + m.offers.filter((o) => o.to === m.me).length;
  const fresh = m.inbox.filter((i) => i.id > seenInbox).length;
  if (m.canOrder && !m.decree && !wasMine && navigator.userActivation?.hasBeenActive) navigator.vibrate?.([60, 60, 120]);
  wasMine = m.canOrder && !m.decree;
  const tabs = { rule: 'Rule', court: 'Court', war: 'War', lords: 'Lords', news: 'Letters' };
  $('app').innerHTML = `<header class="top"><div class="who">${shieldSVG(p.color, p.emblem, 38)}<div><h1>House ${esc(p.house)}</h1><p>${online ? `${SEASONS[pub().season]}, year ${pub().year}` : 'Reconnecting'}</p></div></div>
    <div class="res">${GOODS.map((g) => `<div class="${m.res[g] < (g === 'grain' ? 60 : g === 'gold' ? 30 : 5) ? 'low' : ''}"><b>${m.res[g]}</b>${cap(g)}</div>`).join('')}</div></header>
    <main>${turnBar()}${m.prompts.map(promptCard).join('')}${PAGES[tab]()}</main>
    <nav class="tabs">${Object.entries(tabs).map(([k, v]) => `<button data-tab="${k}" aria-current="${k === tab}">${v}${k === 'news' && fresh && tab !== 'news' ? `<i>${fresh}</i>` : ''}${k === 'lords' && urgent - m.prompts.length ? `<i>${urgent - m.prompts.length}</i>` : ''}</button>`).join('')}</nav>`;
  scrollTo(0, y);
  if (focus) $(focus)?.focus();
  if (tab === 'news') seenInbox = Math.max(seenInbox, m.inbox[0]?.id ?? 0);
  if ($('sheet').open && sheetFn && !$('sheet').querySelector('input:focus,select:focus')) sheetFn();
}

function drawJoin() {
  if (S.started) {
    const open = S.seats.filter((s) => s.open);
    $('app').innerHTML = `<div class="cover"><h1>The game has begun</h1>${open.length ? '<p>Take an open seat:</p>' + open.map((s) => btn('seat', `${esc(s.name)} of House ${esc(s.house)}`, 'main', `data-id="${s.i}"`)).join('') : '<p class="dim">If this is your seat, ask the host to open it from the menu on the big screen.</p>'}</div>`;
    return;
  }
  if ($('fName')) return updateJoin();
  $('app').innerHTML = `<form class="joinpage"><h1>Found your house</h1><div class="preview" id="fPrev"></div>
    <label>Your name<input id="fName" maxlength="16" autocomplete="given-name" value="${esc(form.name)}"></label>
    <label>Your house<input id="fHouse" maxlength="16" autocomplete="off" placeholder="Ravenmoor" value="${esc(form.house)}"></label>
    <div><h3>Colour</h3><div class="pick" id="fCol"></div></div><div><h3>Emblem</h3><div class="pick" id="fEmb"></div></div>
    <button class="main">Sit down</button></form>`;
  $('fName').oninput = (e) => { form.name = e.target.value; }; $('fHouse').oninput = (e) => { form.house = e.target.value; };
  document.querySelector('form').onsubmit = (e) => { e.preventDefault(); submit({ t: 'join', ...form }); };
  updateJoin();
}
function updateJoin() {
  const taken = S.seats.map((s) => s.color);
  if (!form.color || taken.includes(form.color)) form.color = COLORS.find((c) => !taken.includes(c)) ?? COLORS[0];
  $('fPrev').innerHTML = shieldSVG(form.color, form.emblem, 118);
  $('fCol').innerHTML = COLORS.map((c, i) => `<button type="button" data-col="${c}" aria-label="Colour ${i + 1}" aria-pressed="${c === form.color}" style="background:${c}" ${taken.includes(c) ? 'disabled' : ''}></button>`).join('');
  $('fEmb').innerHTML = EMBLEMS.map((e, i) => `<button type="button" data-emb="${i}" aria-label="${e.name}" aria-pressed="${i === form.emblem}"><svg viewBox="0 0 100 100"><path fill="#f4ecdd" fill-rule="evenodd" d="${e.d}"/></svg></button>`).join('');
}

function turnBar() {
  const m = me();
  if (pub().phase === 'over') return `<div class="turnbar mine"><div><h2>${house(pub().winner)} rules the realm</h2></div></div>`;
  if (pub().legacy) return `<div class="turnbar"><h2>Finish saved season</h2>${m.canOrder ? btn('end', 'End turn') : 'Waiting for orders'}</div>`;
  const heading = pub().paused ? 'Paused · Host can resume in Menu' : SEASONS[pub().season] + ' · ' + timer(pub().nextSeason);
  const ready = (spent, at) => spent ? timer(at) : 'ready';
  return `<div class="turnbar ${m.canOrder && !m.decree ? 'mine' : ''}"><div><h2>${heading}</h2>
    <p>Decree ${ready(m.decree, m.decreeAt)} · Word ${ready(m.word, m.wordAt)}</p>
    ${pub().throne.king != null ? `<p>Crown victory in ${timer(pub().throne.winAt)}</p>` : ''}</div></div>`;
}
const promptCard = (q) => `<div class="ask ${q.kind === 'battle' ? 'battle' : ''}"><h2>${esc(q.title)}</h2><p>${esc(q.text)}</p>${q.due ? `<p>${timer(q.due)} left · Default is “${esc(q.options.find(o => o.id === q.def)?.label)}”</p>` : ''}${q.options.map((o) => btn('answer', `${esc(o.label)}${o.hint ? `<small>${esc(o.hint)}</small>` : ''}`, '', `data-id="${q.id}" data-opt="${esc(o.id)}"`)).join('')}</div>`;
const seg = (key, list, cur) => `<div class="seg">${list.map((x, i) => `<button data-a="gov" data-k="${key}" data-v="${i}" aria-pressed="${i === cur}">${x.label}</button>`).join('')}</div>`;

const PAGES = {
  rule() {
    const m = me(), l = m.last, off = !m.canOrder || m.decree;
    const home = m.lands.find((v) => v.id === m.home);
    const D = [['build', 'Build', 'Walls, farms, markets and more'], ['raise', 'Raise soldiers', 'Farmers become an army'], ['march', 'March', 'Secret until it is too late'], ['plot', 'Plot', 'Spies, poison and fire'], ['feast', 'Hold a feast', '60 gold, 25 grain. Nobles and court love you'], ['pardon', 'Open the granaries', '40 gold, 30 grain. Calms your people'], ['hire', 'Hire mercenaries', 'Fast, costly, and gone if unpaid']];
    return `<section><h2>Royal decree</h2><p class="dim">Choose one. All decrees share a one-season recharge.</p><div class="grid2">${D.map(([k, t, d]) => `<button class="act" data-a="open" data-s="${k}" ${off ? 'disabled' : ''}><b>${t}</b><span>${d}</span></button>`).join('')}</div></section>
    <section><h2>Govern</h2><p class="dim">Projected wages and guards cost ${m.projection.wages} gold. Food costs ${m.projection.eaten} grain. Policies count for the time they are in force.</p><div class="gov"><div><h3>Taxes</h3>${seg('tax', TAX, m.tax)}</div><div><h3>Food for the people</h3>${seg('rations', RATIONS, m.rations)}</div><div><h3>Soldiers' pay</h3>${seg('pay', PAY, m.pay)}</div></div></section>
    <section><h2>What they think of you</h2><div class="bars">${['peasants', 'nobles', 'clergy', 'merchants'].map((k) => bar(cap(k), m.ap[k])).join('')}${bar('Honour', m.honour)}${bar('Dread', m.dread, true)}</div></section>
    ${l.gold != null ? `<section><h2>Last season</h2><table><tr><td>Gold earned</td><td>${l.gold}</td></tr><tr><td>Wages and guards</td><td>-${l.wages}</td></tr>${l.owed ? `<tr><td>Tribute and law</td><td>-${l.owed}</td></tr>` : ''}<tr><td>Grain harvested</td><td>${l.grain}</td></tr><tr><td>Grain eaten</td><td>-${l.eaten}</td></tr>${l.spoiled ? `<tr><td>Grain spoiled${m.res.salt < 8 ? ' (no salt)' : ''}</td><td>-${l.spoiled}</td></tr>` : ''}</table></section>` : ''}
    <section><h2>Your lands</h2>${m.lands.map((v) => `<div class="item"><h3>${esc(v.name)}</h3><p>${v.pop.toLocaleString()} people, ${v.garrison} guards${v.resource ? `, ${v.resource}` : ''}</p><div class="bars">${bar('Unrest', v.unrest, true)}</div><p class="dim">${Object.entries(v.b).filter(([, n]) => n).map(([k, n]) => `${BUILDINGS[k].label} ${n}`).join(', ') || 'Nothing built yet'}</p>${v.siege ? siegeDef(v) : ''}</div>`).join('')}</section>
    <section><h2>Market</h2><p class="dim">Foreign merchants always buy low and sell high. Your friends may do better.</p>${btn('open', 'Buy or sell goods', '', 'data-s="market"')}</section>
    <section><h2>Your secret ambition</h2><p>${esc(m.ambition.text)}${m.ambition.done ? ' Done.' : ''}</p></section>${home ? '' : ''}
    ${m.liege != null ? `<section><h2>You kneel to ${house(m.liege)}</h2><p class="dim">They take a quarter of your income.</p>${btn('rebel', 'Rebel', 'main')}</section>` : ''}${crownBox()}`;
  },
  court() {
    const m = me(), fam = ['ruler', 'spouse', 'heir'], A = m.court.filter((n) => fam.includes(n.role)), B = m.court.filter((n) => !fam.includes(n.role));
    const spies = m.others.flatMap((o) => o.court.filter((n) => n.mine).map((n) => ({ ...n, at: o.id })));
    return `<section><h2>Your inner circle</h2><p class="dim">Tap someone to speak with them. Watch how they behave.</p><div class="people">${B.map(face).join('')}</div></section>
    <section><h2>Your family</h2><div class="people">${A.map(face).join('')}</div></section>
    ${m.captives.length ? `<section><h2>In your dungeon</h2><div class="people">${m.captives.map((n) => `<button class="person" data-a="open" data-s="captive" data-id="${n.id}">${portrait(n)}<div><b>${esc(n.name)}</b><small>${title(n.role)}, ${house(n.court)}</small><em>looks ${n.mood}</em></div></button>`).join('')}</div></section>` : ''}
    <section><h2>Suspicions</h2>${m.mysteries.map((t) => `<div class="item"><h3>${esc(t.text)}</h3>${t.clues.length ? t.clues.map((c) => `<p>${esc(c)}</p>`).join('') : '<p class="dim">No clues yet.</p>'}${t.clues.length > 1 ? btn('open', 'Accuse someone', '', `data-s="accuse" data-id="${t.id}"`) : ''}</div>`).join('') || '<p class="dim">Nothing strange has happened. That you know of.</p>'}
      <div style="margin-top:12px">${btn('investigate', 'Investigate', '', !m.canOrder || m.word ? 'disabled' : '')}</div></section>
    <section><h2>Your spies</h2>${spies.map((n) => `<div class="item"><h3>${esc(n.name)}</h3><p>${title(n.role)} to ${house(n.at)}</p></div>`).join('') || '<p class="dim">You have no eyes in other courts.</p>'}${m.plots.map((x) => `<div class="item"><h3>${PLOTS[x.type].label}</h3><p>${house(x.target)}${x.npc ? `, ${esc(personById(x.npc)?.name ?? 'someone')}` : ''}. ${timer(x.due) || x.left + " seasons"} left${x.frame != null ? `, blaming ${house(x.frame)}` : ''}.</p></div>`).join('')}</section>`;
  },
  war() {
    const m = me();
    return `<section><h2>Your armies</h2>${m.armies.map((a) => {
      const w = { arrived: 'Waiting outside the battle', muster: `Gathering · ${timer(a.due)}`, camp: `Camped at ${esc(prov(a.loc).name)}`, march: `Marching to ${esc(prov(a.target ?? m.home).name)}, ${timer(a.due) || a.eta + " seasons"} away`, siege: `Besieging ${esc(prov(a.loc).name)}`, battle: 'In battle' }[a.status];
      const g = a.general && personById(a.general);
      return `<div class="item"><h3>${a.men.toLocaleString()} ${a.merc ? 'mercenaries' : 'men'}</h3><p>${w}</p><p class="dim">${a.quality >= 5 ? 'Veterans' : a.quality >= 4 ? 'Well trained' : 'Farmers with spears'}${g ? `, led by ${esc(g.name)}` : ''}${a.lead ? ', and by you in person' : ''}${a.feint != null ? `, flying ${house(a.feint)}'s banners` : ''}</p><div class="bars">${bar('Morale', a.morale)}</div>
      <div class="row">${a.status === 'camp' ? btn('open', 'March', 'main', `data-s="march" data-id="${a.id}" ${!m.canOrder || m.decree ? 'disabled' : ''}`) : ''}${a.status === 'march' && a.target !== m.home ? btn('recall', 'Turn back', '', `data-id="${a.id}"`) : ''}${a.status === 'camp' && a.loc !== m.home ? btn('recall', 'Bring home', '', `data-id="${a.id}"`) : ''}${a.status === 'camp' && prov(a.loc).owner === m.me ? btn('disband', 'Send home to farm', '', `data-id="${a.id}"`) : ''}${a.status === 'camp' && prov(a.loc).owner === m.me && !a.merc && a.men > 120 ? btn('garrison', 'Leave 100 as guards', '', `data-id="${a.id}"`) : ''}</div></div>`;
    }).join('') || '<p class="dim">You have no soldiers in the field.</p>'}</section>
    ${m.sieges.length ? `<section><h2>Your sieges</h2>${m.sieges.map((s) => `<div class="item"><h3>${esc(s.name)}</h3><p>They have food for about ${s.supplies} season${s.supplies === 1 ? '' : 's'}.</p><div class="seg">${[['starve', 'Starve'], ['storm', 'Storm'], ['bribe', 'Bribe'], ['lift', 'Leave']].map(([k, t]) => `<button data-a="siege" data-id="${s.id}" data-v="${k}" aria-pressed="${s.order === k}">${t}</button>`).join('')}</div><p class="dim">A bribe costs 120 gold and works best if someone inside hates their lord. Next order in ${timer(s.due)}.</p></div>`).join('')}</section>` : ''}
    <section><h2>Under siege</h2>${m.lands.filter((v) => v.siege).map((v) => `<div class="item"><h3>${esc(v.name)}</h3>${siegeDef(v)}</div>`).join('') || '<p class="dim">Your walls are quiet.</p>'}</section>
    <section><h2>The capital</h2><p>${pub().throne.king == null ? 'The royal guard still holds Kingsrest. Take it and you will be crowned. Then hold it for four seasons.' : `${house(pub().throne.king)} holds the crown. ${timer(pub().throne.winAt)} until victory.`}</p></section>`;
  },
  lords() {
    const m = me();
    const mineO = m.offers.filter((o) => o.from === m.me), inc = m.offers.filter((o) => o.to === m.me);
    return `${inc.length ? `<section><h2>Offers for you</h2>${inc.map((o) => `<div class="item"><h3>${house(o.from)}</h3>${offerText(o, 'They give', 'They want')}<div class="row">${btn('accept', 'Accept', 'main', `data-id="${o.id}"`)}${btn('refuse', 'Refuse', '', `data-id="${o.id}"`)}</div></div>`).join('')}</section>` : ''}
    <section><h2>The other lords</h2>${pub().players.filter((p) => p.id !== m.me).map((p) => {
      const pact = m.pacts.filter((x) => x.a === p.id || x.b === p.id).map((x) => ({ peace: 'at peace', alliance: 'your ally', marriage: 'family by marriage' })[x.type]);
      return `<div class="item"><div class="who">${shieldSVG(p.color, p.emblem, 42)}<div><h3>House ${esc(p.house)}</h3><p>${esc(p.name)}, ${p.regionLabel}</p></div></div><p>${esc(p.ruler)}. ${cap(p.honour)}, ${p.dread}. ${p.lands} land${p.lands > 1 ? 's' : ''}${p.liege != null ? `, kneels to ${house(p.liege)}` : ''}.${pact.length ? ` <b>${cap(pact.join(', '))}.</b>` : ''}</p><div class="row">${btn('open', 'Make an offer', 'main', `data-s="offer" data-id="${p.id}"`)}${btn('open', 'Their court', '', `data-s="theircourt" data-id="${p.id}"`)}</div></div>`;
    }).join('')}</section>
    ${mineO.length ? `<section><h2>Waiting for an answer</h2>${mineO.map((o) => `<div class="item"><h3>${house(o.to)}</h3>${offerText(o, 'You give', 'You want')}${btn('refuse', 'Take it back', '', `data-id="${o.id}"`)}</div>`).join('')}</section>` : ''}
    ${pub().law ? `<section><h2>${esc(pub().law.title)}</h2><p>${esc(pub().law.text)}</p></section>` : ''}`;
  },
  news() {
    const m = me();
    return `<section><h2>Letters and whispers</h2><div class="news">${m.inbox.map((i) => `<p class="${i.kind} ${i.id > seenInbox ? 'new' : ''}"><small>${SEASONS[i.turn % 4]}, year ${1 + Math.floor(i.turn / 4)}${i.from ? `. From ${esc(i.from)}` : ''}</small>${esc(i.text)}</p>`).join('')}</div></section>`;
  },
};
const bar = (label, v, bad) => `<span>${label}</span><i><u class="${(bad ? v > 60 : v < 32) ? 'bad' : ''}" style="width:${Math.max(2, v)}%"></u></i>`;
const face = (n) => `<button class="person" data-a="open" data-s="person" data-id="${n.id}">${portrait(n)}<div><b>${esc(n.name)}</b><small>${title(n.role)}, ${n.age}</small>${n.double ? `<span class="tag">Lying to ${house(n.double.by)} for you</span>` : ''}${n.sick ? '<span class="tag">Gravely ill</span>' : ''}${n.hint ? `<em>${esc(n.hint)}</em>` : ''}</div></button>`;
const siegeDef = (v) => `<p><b>${house(v.siege.by)} is at the gate.</b> Next order in ${timer(v.siege.due)}. Food for ${v.siege.supplies} season${v.siege.supplies === 1 ? '' : 's'}.</p><div class="seg">${[['hold', 'Hold'], ['sally', 'Break out'], ['yield', 'Surrender']].map(([k, t]) => `<button data-a="siege" data-id="${v.id}" data-v="${k}" aria-pressed="${v.siege.order === k}">${t}</button>`).join('')}</div>`;
const offerText = (o, a, b) => {
  const g = [cost(o.give), o.npcNames.give && `${esc(o.npcNames.give)}, alive`].filter(Boolean).join(', '), w = [cost(o.want), o.npcNames.want && `${esc(o.npcNames.want)}, alive`].filter(Boolean).join(', ');
  return `${o.expires ? `<p>Expires in ${timer(o.expires)}</p>` : ''}${g ? `<p>${a}: ${g}</p>` : ''}${w ? `<p>${b}: ${w}</p>` : ''}${o.pact ? `<p>And ${{ peace: 'a sworn peace', alliance: 'an alliance', marriage: 'a marriage between your houses' }[o.pact]}</p>` : ''}${o.note ? `<p><em>"${esc(o.note)}"</em></p>` : ''}`;
};
function crownBox() {
  const T = pub().throne, m = me();
  if (T.king == null) return '';
  if (T.king !== m.me) { const defy = T.defy.includes(m.me); return `<section><h2>The crown</h2><p class="dim">${defy ? 'You defy the king and pay nothing.' : 'You kneel, and pay tribute every season.'}</p>${btn('kneel', defy ? 'Kneel' : 'Defy the king', '', `data-v="${defy ? '' : '1'}"`)}</section>`; }
  return `<section><h2>You wear the crown</h2><p>Hold Kingsrest until four seasons have passed. ${timer(T.winAt)} remaining.</p><h3>Tribute</h3><div class="seg">${['Light', 'Fair', 'Harsh'].map((t, i) => `<button data-a="tribute" data-v="${i}" aria-pressed="${T.tribute === i}">${t}</button>`).join('')}</div><h3 style="margin-top:12px">Declare a traitor</h3><div class="row">${pub().players.filter((p) => p.id !== m.me).map((p) => `<button data-a="traitor" data-v="${p.id}" aria-pressed="${T.traitor === p.id}" class="${T.traitor === p.id ? 'main' : ''}">${esc(p.house)}</button>`).join('')}</div></section>`;
}

// ---------------------------------------------------------------- sheets
let F = {};
function openSheet(name, id) {
  F = { id };
  sheetFn = () => { const y = $('sheet').scrollTop; $('sheet').innerHTML = `<div class="sheet">${SHEETS[name]()}<button class="close" data-a="close">Close</button></div>`; $('sheet').scrollTop = y; };
  sheetFn(); $('sheet').showModal(); $('sheet').scrollTop = 0;
}
function closeSheet() { sheetFn = null; if ($('sheet').open) $('sheet').close(); }
$('sheet').addEventListener('close', () => { sheetFn = null; });
const opt = (k, v, label, sub = '', right = '', dis = false) => `<button class="opt" data-a="set" data-k="${k}" data-v="${esc(v)}" aria-pressed="${String(F[k]) === String(v)}" ${dis ? 'disabled' : ''}><span>${label}${sub ? `<small>${sub}</small>` : ''}</span>${right !== '' ? `<span>${right}</span>` : ''}</button>`;
const afford = (o) => Object.entries(o).every(([k, v]) => me().res[k] >= v);

const SHEETS = {
  build() {
    const m = me(); F.prov ??= m.home;
    const v = m.lands.find((x) => x.id === Number(F.prov)) ?? m.lands[0];
    return `<h2>Build</h2>${m.lands.length > 1 ? `<select id="sProv" data-k="prov" aria-label="Where">${m.lands.map((x) => `<option value="${x.id}" ${x.id === v.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>` : ''}
      ${Object.entries(BUILDINGS).map(([k, b]) => { const l = v.b[k] || 0, c = { gold: b.gold * (l + 1), timber: b.timber * (l + 1) }; return `<button class="opt" data-a="build" data-v="${k}" data-id="${v.id}" ${l >= b.max || !afford(c) ? 'disabled' : ''}><span>${b.label}${l ? `, level ${l}` : ''}<small>${b.text}</small></span><span>${l >= b.max ? 'Finished' : cost(c)}</span></button>`; }).join('')}`;
  },
  raise() {
    const m = me(); F.prov ??= m.home;
    const v = m.lands.find((x) => x.id === Number(F.prov)) ?? m.lands[0];
    const max = Math.max(0, Math.min(v.levy, Math.floor(m.res.gold / 0.045), Math.floor(m.res.iron / 0.008)));
    F.men = Math.min(F.men ?? Math.round(max * 0.6), max);
    return `<h2>Raise soldiers</h2><p class="dim">Every soldier is a farmer who is not farming. They will be ready in one full season.</p>${m.lands.length > 1 ? `<select id="sProv" data-k="prov" aria-label="Where">${m.lands.map((x) => `<option value="${x.id}" ${x.id === v.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>` : ''}
      ${max < 50 ? '<p>There are not enough men, gold or iron here.</p>' : `<h3 id="menOut">${F.men} men, ${Math.ceil(F.men * 0.045)} gold, ${Math.ceil(F.men * 0.008)} iron</h3><input id="sMen" type="range" min="50" max="${max}" value="${F.men}" aria-label="Number of men">${btn('raise', 'Call them up', 'main', `data-id="${v.id}"`)}`}<p class="dim">With 8 horses in your stables, they fight better.</p>`;
  },
  hire() {
    const max = Math.min(1000, Math.floor(me().res.gold / 0.2)); F.men = Math.min(F.men ?? 400, max);
    return `<h2>Hire mercenaries</h2><p>Professional killers, ready at once. They cost far more to keep, and leave the moment you cannot pay.</p>${max < 200 ? '<p>They laughed at your purse. You need at least 40 gold.</p>' : `<h3 id="menOut">${F.men} men, ${Math.ceil(F.men * 0.2)} gold</h3><input id="sMen" type="range" min="200" max="${max}" step="10" value="${F.men}" aria-label="Number of men">${btn('hire', 'Pay them', 'main')}`}`;
  },
  march() {
    const m = me(), A = m.armies.filter((a) => a.status === 'camp');
    if (!A.length) return '<h2>March</h2><p>You have no army ready to march. Raise soldiers first, and they will be ready in one full season.</p>';
    F.army ??= F.id ?? A[0].id;
    const a = A.find((x) => x.id === Number(F.army)) ?? A[0];
    const dest = pub().provinces.filter((v) => v.id !== a.loc).map((v) => ({ v, d: findPath(pub().provinces, a.loc, v.id)?.length ?? 99 })).filter((x) => x.d < 9).sort((x, y) => x.d - y.d);
    const G = m.court.filter((n) => ['general', 'captain', 'champion'].includes(n.role) && n.captiveOf == null);
    if (F.general === undefined) F.general = G[0]?.id ?? '';
    return `<h2>March</h2>${A.length > 1 ? `<select data-k="army" id="sArmy" aria-label="Army">${A.map((x) => `<option value="${x.id}" ${x === a ? 'selected' : ''}>${x.men} men at ${esc(prov(x.loc).name)}</option>`).join('')}</select>` : `<p>${a.men} men at ${esc(prov(a.loc).name)}</p>`}
      <h3>Where to?</h3>${dest.map(({ v, d }) => opt('target', v.id, esc(v.name), `${v.owner == null ? (v.kind === 'capital' ? 'The royal guard' : 'Belongs to nobody') : v.owner === m.me ? 'Yours' : house(v.owner)}${v.walls ? `, walls ${v.walls}` : ''}${v.resource ? `, ${v.resource}` : ''}`, `${d} season${d > 1 ? 's' : ''}`)).join('')}
      <h3>Who leads?</h3>${opt('general', '', 'Nobody')}${G.map((n) => opt('general', n.id, esc(n.name), `${title(n.role)}, ${n.skill}`)).join('')}
      ${opt('lead', F.lead ? '' : '1', F.lead ? 'You are riding with them' : 'Ride with them yourself', 'They fight harder. You can be captured or killed.')}
      <h3>False banners</h3><p class="dim">For 20 gold, scouts will think the army belongs to somebody else.</p>${opt('feint', '', 'Your own banners')}${pub().players.filter((p) => p.id !== m.me).map((p) => opt('feint', p.id, `House ${esc(p.house)}`)).join('')}
      ${btn('march', 'Give the order', 'main', `data-id="${a.id}" ${F.target == null ? 'disabled' : ''}`)}`;
  },
  plot() {
    const m = me(); const o = F.target != null ? m.others.find((x) => x.id === Number(F.target)) : null, d = F.what && PLOTS[F.what];
    return `<h2>Plot</h2>${Object.entries(PLOTS).map(([k, p]) => opt('what', k, p.label, p.text, `${p.cost} gold`, m.res.gold < p.cost)).join('')}
      ${d ? `<h3>Against whom?</h3>${m.others.map((x) => opt('target', x.id, house(x.id))).join('')}` : ''}
      ${d?.needsNpc && o ? `<h3>Who exactly?</h3>${o.court.filter((n) => F.what !== 'recruit' || (n.role !== 'ruler' && !n.mine)).map((n) => opt('npc', n.id, esc(n.name), `${title(n.role)}, ${n.age}. Said to be ${n.trait}${n.mine ? '. Your spy' : ''}`)).join('')}` : ''}
      ${d && o && F.what !== 'recruit' && m.others.length > 1 ? `<h3>Leave evidence against</h3><p class="dim">30 gold extra. It does not always work.</p>${opt('frame', '', 'Nobody')}${m.others.filter((x) => x !== o).map((x) => opt('frame', x.id, house(x.id))).join('')}` : ''}
      ${btn('plot', 'Set it in motion', 'main', !d || !o || (d.needsNpc && !F.npc) ? 'disabled' : '')}`;
  },
  feast: () => `<h2>Hold a feast</h2><p>Costs 60 gold and 25 grain. Your nobles and your court will like you more. Everyone at the table will hear about it.</p>${btn('do', 'Send the invitations', 'main', 'data-v="feast"')}`,
  pardon: () => `<h2>Open the granaries</h2><p>Costs 40 gold and 30 grain. Unrest falls everywhere you rule, and people fear you a little less.</p>${btn('do', 'Open the doors', 'main', 'data-v="pardon"')}`,
  market() {
    F.good ??= 'grain'; F.qty ??= 20; const q = Math.max(1, Math.floor(Number(F.qty) || 1));
    return `<h2>Market</h2><div class="seg">${Object.keys(PRICES).map((g) => `<button data-a="set" data-k="good" data-v="${g}" aria-pressed="${F.good === g}">${cap(g)}</button>`).join('')}</div><p>You have ${me().res[F.good]} ${F.good} and ${me().res.gold} gold.</p><label>Amount<input id="sQty" type="number" inputmode="numeric" min="1" max="500" value="${q}"></label><div class="row">${btn('trade', `Buy for ${Math.ceil(q * PRICES[F.good])}`, 'main', 'data-v="1" id="mBuy"')}${btn('trade', `Sell for ${Math.floor(q * PRICES[F.good] * 0.45)}`, '', 'data-v="" id="mSell"')}</div>`;
  },
  person() {
    const m = me(), n = m.court.find((x) => x.id === Number(F.id)); if (!n) return '<p>They are no longer at your court.</p>';
    const can = m.canOrder && !m.word, fam = ['ruler', 'spouse', 'heir'].includes(n.role), here = n.captiveOf == null;
    return `<div class="big">${portrait(n)}<div><h2>${esc(n.name)}</h2><p class="dim">${title(n.role)}, ${n.age} years old</p><p>${cap(n.traits.join(' and '))}${ROLES[n.role] ? `. ${cap(n.skill)} at the job` : ''}.</p></div></div>
      ${n.hint ? `<p><em>${esc(n.name.split(' ')[0])} ${esc(n.hint)}, and ${esc(WANTS[n.want].text)}.</em></p>` : '<p>This is you.</p>'}${n.secret ? `<p>You have learned that ${esc(n.name.split(' ')[0])} ${esc(n.secret)}.</p>` : ''}
      ${n.memory.length ? `<h3>They remember</h3>${n.memory.map((x) => `<p class="dim">${SEASONS[x.turn % 4]}, year ${1 + Math.floor(x.turn / 4)}: ${esc(x.text)}</p>`).join('')}` : ''}
      ${n.double ? `<h3>What should they tell ${house(n.double.by)}?</h3><div class="seg">${[['weak', 'We are weak'], ['strong', 'We are strong']].map(([k, t]) => `<button data-a="lie" data-id="${n.id}" data-v="${k}" aria-pressed="${n.double.lie === k}">${t}</button>`).join('')}</div>` : ''}
      ${n.role === 'ruler' || !here ? '' : `<h3>One private word</h3>${can ? '' : `<p class="dim">${m.canOrder ? 'Your private word is recharging.' : 'Orders are on hold.'}</p>`}<div class="grid2">${[['gift', 'Give a gift', '25 gold'], ['praise', 'Praise them', 'In front of everyone'], ['threaten', 'Threaten them', 'Fear works, for a while'], ...(fam ? [] : [['dismiss', 'Send them away', 'Someone new will come']]), ['hang', 'Hang them', 'Everyone will watch']].map(([k, t, d]) => `<button class="act" data-a="word" data-v="${k}" data-id="${n.id}" ${can ? '' : 'disabled'}><b>${t}</b><span>${d}</span></button>`).join('')}</div>`}`;
  },
  captive() {
    const m = me(), n = m.captives.find((x) => x.id === Number(F.id)); if (!n) return '<p>The cell is empty.</p>';
    const can = m.canOrder && !m.word, blood = ['ruler', 'spouse', 'heir'].includes(n.role);
    return `<div class="big">${portrait(n)}<div><h2>${esc(n.name)}</h2><p class="dim">${title(n.role)} of ${house(n.court)}</p><p>${cap(n.traits.join(' and '))}. Looks ${n.mood}.</p></div></div>
      <p>To ransom them, make ${house(n.court)} an offer.</p>${btn('open', 'Name a price', 'main', `data-s="offer" data-id="${n.court}" data-npc="${n.id}"`)}
      ${blood ? '' : `<div class="grid2"><button class="act" data-a="persuade" data-id="${n.id}" ${can ? '' : 'disabled'}><b>Win them over</b><span>Your private word. Takes patience</span></button><button class="act" data-a="persuade" data-v="1" data-id="${n.id}" ${can && m.res.gold >= 30 ? '' : 'disabled'}><b>With gold</b><span>30 gold, and faster</span></button></div>`}
      <div class="grid2"><button class="act" data-a="prisoner" data-v="release" data-id="${n.id}"><b>Let them go</b><span>People will respect it</span></button><button class="act" data-a="prisoner" data-v="execute" data-id="${n.id}"><b>Execute them</b><span>There is no undoing it</span></button></div>`;
  },
  accuse: () => `<h2>Accuse someone</h2><p>If you are right, their name is ruined. If you cannot prove it, yours suffers.</p>${me().others.map((o) => btn('accuse', house(o.id), '', `data-id="${F.id}" data-v="${o.id}"`)).join('')}`,
  theircourt() { const o = me().others.find((x) => x.id === Number(F.id)); return `<h2>${house(o.id)}</h2><p class="dim">What everyone knows about them.</p><div class="people">${o.court.map((n) => `<div class="person">${portrait(n)}<div><b>${esc(n.name)}</b><small>${title(n.role)}, ${n.age}</small><em>said to be ${n.trait}</em>${n.mine ? '<span class="tag">Your spy</span>' : ''}</div></div>`).join('')}</div>`; },
  offer() {
    const m = me(), to = Number(F.id), o = m.others.find((x) => x.id === to), mine = m.captives, held = m.court.filter((n) => o.holds.includes(n.id));
    F.give ??= {}; F.want ??= {}; F.pact ??= '';
    const inputs = (side) => `<div class="trade">${GOODS.map((g) => `<label>${cap(g)}<input type="number" inputmode="numeric" min="0" max="9999" data-side="${side}" data-g="${g}" id="t${side}${g}" value="${F[side][g] || ''}" placeholder="0"></label>`).join('')}</div>`;
    return `<h2>Offer to ${house(to)}</h2><h3>You give</h3><p class="dim">You have ${GOODS.map((g) => `${m.res[g]} ${g}`).join(', ')}.</p>${inputs('give')}${mine.map((n) => opt('giveNpc', n.id, `${esc(n.name)}, alive`)).join('')}
      <h3>You want</h3>${inputs('want')}${held.map((n) => opt('wantNpc', n.id, `${esc(n.name)}, alive`)).join('')}
      <h3>And between your houses</h3>${opt('pact', '', 'Only the trade')}${opt('pact', 'peace', 'Peace', 'Breaking it costs honour')}${opt('pact', 'alliance', 'Alliance', 'Your armies can camp together and fight together')}${opt('pact', 'marriage', 'Marriage', 'Join your families')}
      <label>A note<input id="sNote" maxlength="140" value="${esc(F.note || '')}" placeholder="Something charming, or threatening"></label>${btn('offer', 'Send it', 'main')}`;
  },
};

// ---------------------------------------------------------------- input
document.addEventListener('input', (e) => {
  const t = e.target;
  if (t.id === 'sMen') { F.men = Number(t.value); $('menOut').textContent = $('sheet').querySelector('[data-a=raise]') ? `${F.men} men, ${Math.ceil(F.men * 0.045)} gold, ${Math.ceil(F.men * 0.008)} iron` : `${F.men} men, ${Math.ceil(F.men * 0.2)} gold`; }
  if (t.dataset.side) { const v = Math.max(0, Math.floor(Number(t.value) || 0)); if (v) F[t.dataset.side][t.dataset.g] = v; else delete F[t.dataset.side][t.dataset.g]; }
  if (t.id === 'sNote') F.note = t.value;
  if (t.id === 'sQty') { F.qty = t.value; const q = Math.max(1, Math.floor(Number(t.value) || 1)); $('mBuy').textContent = `Buy for ${Math.ceil(q * PRICES[F.good])}`; $('mSell').textContent = `Sell for ${Math.floor(q * PRICES[F.good] * 0.45)}`; }
});
document.addEventListener('change', (e) => { if (e.target.dataset.k && e.target.tagName === 'SELECT') { F[e.target.dataset.k] = e.target.value; F.men = undefined; e.target.blur(); sheetFn?.(); } });

const sure = (q) => window.confirm(q);
const CLICK = {
  leave() { store.set(null); submit({ t: 'leave' }); },
  seat: (d) => submit({ t: 'join', seat: Number(d.id) }),
  end() { const m = me(); if (m.decree || sure('End your turn without giving a decree?')) act({ type: 'end' }); },
  answer: (d) => act({ type: 'answer', id: Number(d.id), option: d.opt }),
  gov: (d) => act({ type: 'govern', [d.k]: Number(d.v) }),
  open(d) { const npc = d.npc; if ($('sheet').open) $('sheet').close(); openSheet(d.s, d.id != null ? Number(d.id) : undefined); if (npc) { F.giveNpc = npc; sheetFn(); } },
  close: closeSheet,
  set(d) { const same = String(F[d.k]) === d.v && d.k.endsWith('Npc'); F[d.k] = same ? undefined : d.v; if (d.k === 'target' && F.what) { F.npc = undefined; F.frame = ''; } if (d.k === 'what') F.npc = undefined; sheetFn(); },
  build: (d) => order({ type: 'build', prov: Number(d.id), what: d.v }, 'The builders have started.'),
  raise: (d) => order({ type: 'raise', prov: Number(d.id), men: F.men }, 'The call goes out. They will be ready in one full season.'),
  hire: () => order({ type: 'hire', men: F.men }, 'They have taken your gold.'),
  march: (d) => order({ type: 'march', army: Number(d.id), target: Number(F.target), general: F.general ? Number(F.general) : null, lead: !!F.lead, feint: F.feint ? Number(F.feint) : null }, 'They march tonight. Keep your face still.'),
  plot: () => order({ type: 'plot', what: F.what, target: Number(F.target), npc: F.npc ? Number(F.npc) : null, frame: F.frame ? Number(F.frame) : null }, 'It has begun.'),
  do: (d) => order({ type: d.v }),
  trade: (d) => act({ type: 'market', good: F.good, qty: Math.max(1, Math.floor(Number(F.qty) || 1)), buy: !!d.v }),
  word(d) { const n = personById(Number(d.id)); if (d.v === 'hang' && !sure(`Hang ${n.name}?`)) return; if (d.v === 'dismiss' && !sure(`Send ${n.name} away for good?`)) return; order({ type: d.v, npc: Number(d.id) }, d.v === 'hang' ? 'It is done.' : undefined); },
  investigate: async () => { if (await act({ type: 'investigate' })) { tab = 'news'; draw(); scrollTo(0, 0); } },
  persuade: (d) => order({ type: 'persuade', npc: Number(d.id), gold: !!d.v }, 'See your letters for how it went.'),
  prisoner(d) { const n = personById(Number(d.id)); if (d.v === 'execute' && !sure(`Execute ${n.name}?`)) return; order({ type: 'prisoner', npc: Number(d.id), what: d.v }); },
  accuse: (d) => order({ type: 'accuse', truth: Number(d.id), pid: Number(d.v) }),
  offer: () => order({ type: 'offer', to: Number(F.id), give: F.give, want: F.want, pact: F.pact || null, giveNpc: F.giveNpc ? Number(F.giveNpc) : null, wantNpc: F.wantNpc ? Number(F.wantNpc) : null, note: F.note || '' }, 'Your messenger is on the road.'),
  accept: (d) => act({ type: 'accept', id: Number(d.id) }), refuse: (d) => act({ type: 'refuse', id: Number(d.id) }),
  recall: (d) => sure('Turn back from the last border reached? This costs 12 morale.') && act({ type: 'recall', army: Number(d.id) }), disband: (d) => { if (sure('Send this army home for good?')) act({ type: 'disband', army: Number(d.id) }); },
  garrison: (d) => act({ type: 'garrison', army: Number(d.id), men: 100 }),
  siege(d) { if (d.v === 'yield' && !sure('Open the gates and surrender?')) return; act({ type: 'siege', prov: Number(d.id), order: d.v }); },
  rebel() { if (sure('Break your oath?')) act({ type: 'rebel' }); },
  kneel: (d) => act({ type: 'kneel', defy: !!d.v }), tribute: (d) => act({ type: 'crown', tribute: Number(d.v) }),
  traitor: (d) => act({ type: 'crown', traitor: pub().throne.traitor === Number(d.v) ? null : Number(d.v) }),
  lie: (d) => act({ type: 'spyLie', npc: Number(d.id), lie: d.v }),
};
document.addEventListener('click', (e) => {
  if (e.target === $('sheet')) return closeSheet();
  const b = e.target.closest('button'); if (!b || b.disabled) return;
  if (b.dataset.col) { form.color = b.dataset.col; return updateJoin(); }
  if (b.dataset.emb) { form.emblem = Number(b.dataset.emb); return updateJoin(); }
  if (b.dataset.tab) { tab = b.dataset.tab; draw(); scrollTo(0, 0); return; }
  if (b.dataset.a) CLICK[b.dataset.a]?.(b.dataset);
});
draw();
const send = connectGame(hello, receive, disconnected);
