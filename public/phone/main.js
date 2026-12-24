// The private screen. Shows one lord's secrets and sends their orders.
// pages.js draws the tabs, sheets.js the pop-ups, letter.js the royal decree.
import { connectGame } from '/connection.js';
import { syncClock, timer, freezeClock } from '/clock.js';
import { EMBLEMS, shieldSVG } from '/shared/emblems.js';
import { PRICES } from '/content/rules.js';
import { sigil, icon, animate } from './art.js';
import { G, $, me, pub, player, personById, esc, btn, act, submit, toast, answered, dropOrders } from './common.js';
import { PAGES, header, tabs, promptCard, readTip } from './pages.js';
import { SHEETS } from './sheets.js';
import { letter, tune, choose, seal } from './letter.js';
import { tapped } from './map.js';

const COLORS = ['#a8232b', '#2456a6', '#d19a1c', '#2f7a4a', '#6d3b8c'];
const KEY = 'empty-throne-seat';
// Keep the token in memory too, for phones that block browser storage.
let seatToken;
const store = {
  get() {
    if (seatToken !== undefined) return seatToken;
    try { seatToken = localStorage.getItem(KEY); } catch {
      try { seatToken = sessionStorage.getItem(KEY); } catch { /* Memory only. */ }
    }
    return seatToken ?? null;
  },
  set(value) {
    seatToken = value;
    try { if (value) localStorage.setItem(KEY, value); else localStorage.removeItem(KEY); }
    catch {
      try { if (value) sessionStorage.setItem(KEY, value); else sessionStorage.removeItem(KEY); }
      catch { /* Memory only. */ }
    }
  },
};

let tab = 'rule', online = false, seenInbox = 0, seenPrompt = 0, wasMine = false, sheet = null;
const form = { name: '', house: '', color: null, emblem: Math.floor(Math.random() * EMBLEMS.length) };

// ---------------------------------------------------------------- connection
const hello = () => ({ t: 'hello', role: 'phone', token: store.get() });
function disconnected() {
  dropOrders();
  online = false;
  freezeClock();
  update();
}
function receive(m) {
  const S = G.S;
  if (m.t === 'token') store.set(m.token);
  if (m.t === 'rejoin') G.send(hello());
  if (m.t === 'ok') answered(m.n, true);
  if (m.t === 'error') { toast(m.text); answered(m.n, false); }
  if (m.t === 'clock' && m.generation === S?.generation) syncClock(S.pub, m.now);
  if (m.t === 'state') {
    if (m.generation !== S?.generation || m.seat !== S?.seat) {
      G.F = {}; G.draft = null; G.look = null; G.unread = 0;
      closeSheet();
      tab = 'rule'; seenInbox = seenPrompt = 0;
    }
    online = true;
    G.S = m;
    syncClock(m.pub);
    // A lobby tap cannot be completed on the next screen. Never defer a
    // screen change while waiting for a pointerup that may have been lost.
    if (m.started !== S?.started || m.generation !== S?.generation || m.seat !== S?.seat) {
      pressed = stale = false;
      draw();
    } else update();
  }
}

// Redrawing under a finger would swallow the tap, so wait until it lifts.
let pressed = false, stale = false;
function update() { if (pressed) stale = true; else draw(); }
const lift = () => setTimeout(() => { pressed = false; if (stale) { stale = false; draw(); } }, 60);
document.addEventListener('pointerdown', () => { pressed = true; });
document.addEventListener('pointerup', lift);
document.addEventListener('pointercancel', lift);

// ---------------------------------------------------------------- drawing
function draw() {
  const S = G.S;
  if (!S) { $('app').innerHTML = '<div class="cover"><h1>The Empty Throne</h1><p>Finding the table</p></div>'; return; }
  if (S.drawing && !S.started) {
    $('app').innerHTML = '<div class="cover"><h1>The Empty Throne</h1><p>Preparing the map…</p></div>';
    return;
  }
  if (S.seat == null) return drawJoin();
  if (!S.started) {
    const s = S.seats[S.seat];
    document.documentElement.style.setProperty('--house', s.color);
    $('app').innerHTML = `<div class="cover"><div class="banner tall">${sigil(s.emblem, 96)}</div><h1>House ${esc(s.house)}</h1><p>You are at the table, ${esc(s.name)}.</p><p>The game begins on the big screen. Keep this phone to yourself.</p>${btn('leave', 'Change my house')}</div>`;
    return;
  }
  if (!me()?.forecast) {
    $('app').innerHTML = '<div class="cover"><h1>Game update needed</h1><p>The table sent incomplete house data. Ask the host to save the game and restart the server, then refresh this page.</p></div>';
    return;
  }
  const m = me(), y = scrollY, focus = document.activeElement?.id, ready = m.canOrder && !m.decree;
  const newest = Math.max(0, ...m.prompts.map((q) => q.id)), asked = newest > seenPrompt;
  const badges = { news: tab === 'news' ? 0 : m.inbox.filter((i) => i.id > seenInbox).length, lords: m.offers.filter((o) => o.to === m.me).length };
  document.documentElement.style.setProperty('--house', player(m.me).color);
  if (((ready && !wasMine) || asked) && navigator.userActivation?.hasBeenActive) navigator.vibrate?.([60, 60, 120]);
  wasMine = ready;
  $('app').innerHTML = `${header(online)}<main>${m.prompts.map(promptCard).join('')}${PAGES[tab]()}</main>${tabs(tab, badges)}`;
  scrollTo(0, asked ? 0 : y);
  if (focus) $(focus)?.focus({ preventScroll: true });
  seenPrompt = Math.max(seenPrompt, newest);
  if (tab === 'news') seenInbox = Math.max(seenInbox, m.inbox[0]?.id ?? 0);
  drawSheet();
}
function go(name) {
  tab = name;
  if (name === 'news') G.unread = seenInbox;
  draw(); scrollTo(0, 0);
  animate(document.querySelector('main'), [{ transform: 'translateY(7px)', opacity: 0.2 }, { transform: 'none', opacity: 1 }], 180);
}

// ---------------------------------------------------------------- joining
function drawJoin() {
  const S = G.S;
  if (S.started) {
    const open = S.seats.filter((s) => s.open);
    $('app').innerHTML = `<div class="cover"><h1>The game has begun</h1>${open.length ? '<p>Take an open seat:</p>' + open.map((s) => btn('seat', `${esc(s.name)} of House ${esc(s.house)}`, 'primary', `data-id="${s.i}"`)).join('') : '<p>If this is your seat, ask the host to open it from the menu on the big screen.</p>'}</div>`;
    return;
  }
  if ($('fName')) return updateJoin();
  $('app').innerHTML = `<form class="join"><div class="banner tall" id="fPrev"></div><h1>Found your house</h1>
    <div class="letter"><label><span class="kicker">Your name</span><input id="fName" maxlength="16" autocomplete="given-name" value="${esc(form.name)}"></label>
    <label><span class="kicker">Your house</span><input id="fHouse" maxlength="16" autocomplete="off" placeholder="Ravenmoor" value="${esc(form.house)}"></label>
    <div><span class="kicker">Colour</span><div class="pick" id="fCol"></div></div><div><span class="kicker">Emblem</span><div class="pick" id="fEmb"></div></div>
    <button class="action primary wide">Sit down</button></div></form>`;
  $('fName').oninput = (e) => { form.name = e.target.value; }; $('fHouse').oninput = (e) => { form.house = e.target.value; };
  document.querySelector('form').onsubmit = (e) => { e.preventDefault(); submit({ t: 'join', ...form }); };
  updateJoin();
}
function updateJoin() {
  const taken = G.S.seats.map((s) => s.color);
  if (!form.color || taken.includes(form.color)) form.color = COLORS.find((c) => !taken.includes(c)) ?? COLORS[0];
  document.documentElement.style.setProperty('--house', form.color);
  $('fPrev').innerHTML = sigil(form.emblem, 96);
  $('fCol').innerHTML = COLORS.map((c, i) => `<button type="button" data-col="${c}" aria-label="Colour ${i + 1}" aria-pressed="${c === form.color}" style="background:${c}" ${taken.includes(c) ? 'disabled' : ''}></button>`).join('');
  $('fEmb').innerHTML = EMBLEMS.map((e, i) => `<button type="button" data-emb="${i}" aria-label="${e.name}" aria-pressed="${i === form.emblem}">${sigil(i, 34)}</button>`).join('');
}

// ---------------------------------------------------------------- sheets
// `sheet` is the name of what is open: 'decree', or a key of SHEETS.
function openSheet(name, F = {}) {
  keepDraft();
  sheet = name; G.F = F;
  $('sheet').append($('toast'), $('connection')); // or they would be hidden behind it
  if (!$('sheet').open) $('sheet').showModal();
  drawSheet(true);
  $('sheet').scrollTop = 0;
  animate($('sheetBody').firstElementChild, [{ opacity: 0, transform: 'translateY(26px)' }, { opacity: 1, transform: 'none' }], 215);
}
function openDecree(kind, fields = {}) {
  keepDraft();
  const draft = G.draft && (!kind || G.draft.kind === kind) ? G.draft : kind ? { kind } : {};
  openSheet('decree', { ...draft, ...fields });
}
function keepDraft() { if (sheet === 'decree' && G.F.kind) G.draft = { ...G.F, choosing: false }; }
function closeSheet() {
  if (G.busy || !sheet) return;
  keepDraft();
  sheet = null; G.F = {};
  document.body.append($('toast'), $('connection'));
  if ($('sheet').open) $('sheet').close();
  $('sheetBody').innerHTML = '';
  if (me()) draw();
}
$('sheet').addEventListener('cancel', (e) => { e.preventDefault(); closeSheet(); });
$('sheet').addEventListener('close', () => { if (!$('sheet').open) { G.busy = false; closeSheet(); } });

function drawSheet(force) {
  if (!sheet || !me()) return;
  const q = me().prompts[0], u = $('urgent');
  u.hidden = !q;
  if (q) u.innerHTML = `${icon(q.kind === 'battle' ? 'war' : 'mail', 20)}<b>${esc(q.title)}</b>${timer(q.due)}`;
  if (!force && (G.busy || $('sheetBody').querySelector('input:focus,select:focus'))) return sheet === 'decree' ? tune() : undefined;
  const y = $('sheet').scrollTop, list = $('sheetBody').querySelector('.picker')?.scrollTop;
  $('sheetBody').innerHTML = sheet === 'decree' ? letter() : `<article class="dialog">${SHEETS[sheet]()}</article>`;
  $('sheet').scrollTop = y;
  if (list) $('sheetBody').querySelector('.picker')?.scrollTo(0, list);
}
async function order(a, msg) { const ok = await act(a); if (ok) { closeSheet(); if (msg) toast(msg); } return ok; }

// ---------------------------------------------------------------- input
document.addEventListener('input', (e) => {
  const t = e.target, F = G.F;
  if (t.id === 'sMen') { F.men = Number(t.value); tune(); }
  if (t.dataset.side) { const v = Math.max(0, Math.floor(Number(t.value) || 0)); if (v) F[t.dataset.side][t.dataset.g] = v; else delete F[t.dataset.side][t.dataset.g]; }
  if (t.id === 'sNote') F.note = t.value;
  if (t.id === 'sQty') {
    F.qty = t.value;
    const q = Math.max(1, Math.floor(Number(t.value) || 1)), buy = Math.ceil(q * PRICES[F.good]), r = me().res;
    $('mBuy').textContent = `Buy for ${buy}`; $('mBuy').disabled = r.gold < buy;
    $('mSell').textContent = `Sell for ${Math.floor(q * PRICES[F.good] * 0.45)}`; $('mSell').disabled = r[F.good] < q;
  }
});
document.addEventListener('change', (e) => {
  const t = e.target, k = t.dataset.k;
  if (t.id === 'sMen') t.blur();
  if (t.tagName !== 'SELECT' || !k) return;
  G.F[k] = t.value;
  if (k === 'prov') G.F.men = undefined;
  if (sheet === 'decree' && ((k === 'what' && G.F.kind === 'plot') || k === 'target')) { G.F.npc = ''; G.F.frame = ''; }
  t.blur(); drawSheet(true);
  animate($('sentence'), [{ opacity: 0.1 }, { opacity: 1 }], 230);
});

const sure = (q) => window.confirm(q), id = (d) => Number(d.id);
const CLICK = {
  leave() { store.set(null); submit({ t: 'leave' }); },
  seat: (d) => submit({ t: 'join', seat: id(d) }),
  end() { if (me().decree || sure('End your turn without giving a decree?')) act({ type: 'end' }); },
  answer: (d) => act({ type: 'answer', id: id(d), option: d.opt }),
  urgent() { closeSheet(); scrollTo(0, 0); },
  gov: (d) => act({ type: 'govern', [d.k]: Number(d.v) }),
  open: (d) => openSheet(d.s, { id: d.id != null ? id(d) : undefined, ...(d.npc ? { giveNpc: d.npc } : {}) }),
  close: closeSheet,
  tip(d) { readTip(!!d.v); draw(); },
  buyGrain: (d) => openSheet('market', { good: 'grain', qty: Number(d.v) }),

  decree: (d) => openDecree(d.v, d.id == null ? {} : d.v === 'march' ? { army: d.id } : { prov: d.id }),
  raidTo: (d) => openDecree('raid', { target: d.v }),
  marchTo: (d) => openDecree('march', { target: d.v }),
  choose: (d, b) => choose(d.v, b, drawSheet),
  replace() { G.F.choosing = true; drawSheet(true); },
  keep() { G.F.choosing = false; drawSheet(true); },
  men(d) { const s = $('sMen'); G.F.men = Math.max(+s.min, Math.min(+s.max, G.F.men + Number(d.v))); tune(); },
  seal: () => seal(() => drawSheet(true), closeSheet),

  set(d) { const F = G.F; F[d.k] = String(F[d.k]) === d.v && d.k.endsWith('Npc') ? undefined : d.v; drawSheet(true); },
  trade: (d) => act({ type: 'market', good: G.F.good, qty: Math.max(1, Math.floor(Number(G.F.qty) || 1)), buy: !!d.v }).then((ok) => ok && toast(d.v ? 'The merchants have delivered.' : 'Sold.')),
  word(d) { const n = personById(id(d)); if (d.v === 'hang' && !sure(`Hang ${n.name}?`)) return; if (d.v === 'dismiss' && !sure(`Send ${n.name} away for good?`)) return; order({ type: d.v, npc: id(d) }, { hang: 'It is done.', dismiss: 'They are gone by nightfall.' }[d.v] ?? 'They will remember this.'); },
  investigate: async () => { if (await act({ type: 'investigate' })) go('news'); },
  persuade: (d) => order({ type: 'persuade', npc: id(d), gold: !!d.v }, 'See your letters for how it went.'),
  prisoner(d) { const n = personById(id(d)); if (d.v === 'execute' && !sure(`Execute ${n.name}?`)) return; order({ type: 'prisoner', npc: id(d), what: d.v }); },
  accuse: (d) => order({ type: 'accuse', truth: id(d), pid: Number(d.v) }),
  offer() { const F = G.F; order({ type: 'offer', to: Number(F.id), give: F.give, want: F.want, pact: F.pact || null, giveNpc: F.giveNpc ? Number(F.giveNpc) : null, wantNpc: F.wantNpc ? Number(F.wantNpc) : null, note: F.note || '' }, 'Your messenger is on the road.'); },
  accept: (d) => act({ type: 'accept', id: id(d) }), refuse: (d) => act({ type: 'refuse', id: id(d) }),
  recall: (d) => sure('Turn back from the last border reached? This costs 12 morale.') && act({ type: 'recall', army: id(d) }),
  disband: (d) => { if (sure('Send this army home for good?')) act({ type: 'disband', army: id(d) }); },
  garrison: (d) => act({ type: 'garrison', army: id(d), men: 100 }),
  siege(d) { if (d.v === 'yield' && !sure('Open the gates and surrender?')) return; act({ type: 'siege', prov: id(d), order: d.v }); },
  rebel() { if (sure('Break your oath?')) act({ type: 'rebel' }); },
  kneel: (d) => act({ type: 'kneel', defy: !!d.v }), tribute: (d) => act({ type: 'crown', tribute: Number(d.v) }),
  traitor: (d) => act({ type: 'crown', traitor: pub().throne.traitor === Number(d.v) ? null : Number(d.v) }),
  lie: (d) => act({ type: 'spyLie', npc: id(d), lie: d.v }),
};
document.addEventListener('click', (e) => {
  if (G.busy) return;
  if (e.target === $('sheet') || e.target === $('sheetBody')) return closeSheet();
  const chart = e.target.closest('[data-map]');
  if (chart) {
    const place = tapped(e, chart), key = chart.dataset.map;
    if (place == null) return;
    if (key === 'look') { G.look = G.look === place ? null : place; return draw(); }
    G.F[key] = place;
    return drawSheet(true);
  }
  const b = e.target.closest('button'); if (!b || b.disabled) return;
  if (b.dataset.col) { form.color = b.dataset.col; return updateJoin(); }
  if (b.dataset.emb) { form.emblem = Number(b.dataset.emb); return updateJoin(); }
  if (b.dataset.tab) return go(b.dataset.tab);
  if (b.dataset.a) CLICK[b.dataset.a]?.(b.dataset, b);
});
draw();
G.send = connectGame(hello, receive, disconnected);
