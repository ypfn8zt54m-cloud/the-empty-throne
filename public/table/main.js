import { connectGame } from '/connection.js';
import { syncClock, timer, freezeClock } from '/clock.js';
// The big screen: lobby, map and public news. It never receives anybody's secrets.
import { WarTable } from './scene.js';
import { shieldSVG } from '/shared/emblems.js';
import { SEASONS } from '/shared/world.js';
import { TACTICS, SEASON_MINUTES } from '/content/rules.js';
import { drum, horn, bell, wake } from './sound.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const table = new WarTable($('view'));
window.table = table; // handy when working on the map

let state = null, built = null, building = false, lastLog = null, labels = [], cardTimer = null;
const queue = [];
// A fresh page opens the lobby. A socket reconnect keeps the chosen view.
let viewingGame = false;
const host = (what, extra) => send({ t: 'host', generation: state.generation, what, ...extra });

function disconnected() {
  freezeClock();
  if (news.battle != null) {
    hideCard();
    news.battle = null;
  }
}
function receive(m) {
  if (m.t === 'join') { $('qr').innerHTML = m.qr; $('url').textContent = m.url; }
  if (m.t === 'error') toast(m.text);
  if (m.t === 'clock' && m.generation === state?.generation) syncClock(state.pub, m.now);
  if (m.t === 'state') {
    if (!m.started) viewingGame = false;
    else if (state?.started === false) viewingGame = true;
    state = m;
    $('saveWarning').hidden = !m.saveFailed;
    syncClock(m.pub);
    render();
  }
}
function toast(text) { const t = $('toast'); t.textContent = text; t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 3200); }

async function render() {
  $('lobby').hidden = viewingGame; $('hud').hidden = !viewingGame;
  document.body.className = viewingGame ? 'game' : 'lobby';
  if (!viewingGame) { lastLog = null; queue.length = 0; next.busy = false; news.battle = null; clearTimeout(cardTimer); $('scene-card').hidden = true; return lobby(); }
  const key = state.generation;
  if (building) return;
  if (built !== key) {
    building = true; $('loading').hidden = false; $('loadText').textContent = 'Unrolling the map';
    await new Promise((r) => setTimeout(r, 40));
    try {
      if (state.generation === key && viewingGame) {
        table.synced = false;
        await table.build(state.pub, state.world, (p, text) => { $('loadBar').style.width = p * 100 + '%'; $('loadText').textContent = text; });
      }
    } finally { building = false; $('loading').hidden = true; }
    if (state.generation !== key || !viewingGame) return render();
    built = key; makeLabels(state.pub); table.sync(state.pub);
    table.camera.position.set(-60, 26, 74); table.controls.target.set(0, 4, 0);
    if (table.battle) table.look(table.battle.cx, table.battle.cz, 27, 3.2, 7, 4.2); else table.overview(6);
    // Opening a finished game still shows who won
    lastLog = (state.pub.phase === 'over' ? state.pub.log.at(-1).id - 1 : state.pub.log.at(-1)?.id) ?? 0;
    if (!state.started) return render();
  }
  table.sync(state.pub);
  hud(state.pub);
  news(state.pub);
}

$('pace').insertAdjacentHTML('beforeend', SEASON_MINUTES.choices.map((n) => `<label><input type="radio" name="pace" value="${n}" ${n === SEASON_MINUTES.usual ? 'checked' : ''}>${n} minute${n > 1 ? 's' : ''}</label>`).join(''));
function lobby() {
  $('lobby').inert = state.drawing;
  if (state.drawing) { $('lobbyNote').textContent = 'Preparing the map…'; return; }
  const s = state.seats;
  $('seats').innerHTML = s.map((x) => `<li>${shieldSVG(x.color, x.emblem, 34)}<span>${esc(x.name)} of House ${esc(x.house)}</span><em>${x.bot ? 'Computer' : x.online ? 'Ready' : 'Away'}</em>${state.host && !state.started ? `<button data-out="${x.i}" aria-label="Remove House ${esc(x.house)}">Remove</button>` : ''}</li>`).join('') || '<li><em>Nobody yet</em></li>';
  $('currentGame').hidden = !state.started;
  $('leaveCurrent').hidden = !state.host;
  $('pace').hidden = $('start').parentElement.hidden = $('saves').hidden = state.started;
  if (state.started) {
    const status = state.pub.phase === 'over' ? 'Finished' : state.pub.paused ? 'Paused' : 'In progress';
    $('lobbyNote').textContent = `${status} · ${SEASONS[state.pub.season]}, year ${state.pub.year}`;
    return;
  }
  $('start').disabled = s.length < 2; $('bot').hidden = s.length >= 5;
  $('lobbyNote').textContent = s.length < 2 ? 'Two to five lords can play. Territories are dealt at random.' : `${s.length} lords, ${s.length} territories, dealt at random.`;
  $('saves').innerHTML = state.saves?.length ? `<h3>Continue a game</h3><div>${state.saves.map((g) => `<button data-load="${esc(g.id)}">${g.houses.map(esc).join(', ')}. ${g.over ? 'Finished' : `${SEASONS[g.season]}, year ${g.year}`}, ${new Date(g.savedAt).toLocaleDateString()}</button>`).join('')}</div>` : '';
}
$('lobby').addEventListener('click', (e) => {
  wake();
  const b = e.target.closest('button'); if (!b) return;
  if (b.id === 'openCurrent') { viewingGame = true; return render(); }
  if (b.id === 'leaveCurrent' && confirm('Save and leave for everyone? You can then start a new game or load a save.')) return host('quit');
  if (b.id === 'start') host('start', { minutes: Number(document.querySelector('[name=pace]:checked').value) }); else if (b.id === 'bot') host('addBot');
  else if (b.dataset.out) host('removeSeat', { seat: Number(b.dataset.out) }); else if (b.dataset.load) host('load', { id: b.dataset.load });
});

function makeLabels(pub) {
  const villages = table.world.villages;
  $('labels').innerHTML = pub.provinces.map((v) => `<div class="${v.kind}">${esc(v.name)}</div>`).join('') + villages.map((v) => `<div class="village">${esc(v.name)}</div>`).join('');
  labels = [...$('labels').children].map((el, i) => { const u = villages[i - pub.provinces.length]; if (u) return { el, x: u.x, z: u.z, y: table.land.height(u.x, u.z) + 1.5, kind: 'village' }; const v = table.world.provinces[i]; return { el, x: v.x, z: v.z, y: table.land.height(v.x, v.z) + (v.kind === 'capital' ? 12.5 : v.kind === 'home' ? 6.6 : 4.2), kind: v.kind }; });
}
table.onFrame = () => {
  if (!viewingGame || building) return;
  const dist = table.camera.position.distanceTo(table.controls.target);
  const wide = window.innerWidth;
  for (const l of labels) {
    if (l.kind === 'village' && dist > 78) { l.el.style.opacity = 0; continue; } // only from close by
    const p = table.project(l.x, l.y, l.z);
    const s = Math.max(0.72, Math.min(1.25, 190 / dist)) * Math.max(0.75, Math.min(1.15, wide / 1500));
    // Keep names out from under the panels
    const hid = (p.y < 118 && Math.abs(p.x - wide / 2) < 250) || (p.x < 330 && p.y < 60 + state.pub.players.length * 82) || (p.y < 80 && p.x > wide - 320);
    l.el.style.opacity = p.on && !hid ? (l.kind === 'village' ? Math.min(0.85, (78 - dist) / 16) : 1) : 0;
    if (p.on) l.el.style.transform = `translate(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px) translate(-50%,-100%) scale(${s.toFixed(3)})`;
  }
};

function hud(pub) {
  $('date').textContent = `${SEASONS[pub.season]}, year ${pub.year}`;
  const conflicts = pub.battles.map(b => esc(pub.provinces[b.prov].name) + ' ' + timer(b.due));
  $('turn').innerHTML = pub.phase === 'over' ? 'The realm has a king'
    : pub.legacy ? 'Finishing saved season · ' + esc(pub.players[pub.active]?.name ?? 'Decisions pending')
    : pub.paused ? esc(pub.pauseReason || 'Paused') + ' · Resume from Menu'
    : [timer(pub.nextSeason) + ' until season end', ...conflicts].join(' · ');
  $('houses').innerHTML = pub.players.map((p) => {
    const line = pub.throne.king === p.id ? `Victory in ${timer(pub.throne.winAt)}` : p.liege != null ? `Kneels to House ${esc(pub.players[p.liege].house)}` : `${p.regionLabel}, ${p.lands} ${p.lands === 1 ? 'land' : 'lands'}`;
    return `<li class="${pub.active === p.id ? 'now' : ''} ${state.seats[p.id]?.online ? '' : 'off'}">${shieldSVG(p.color, p.emblem, 36)}<div><strong>${esc(p.house)}</strong><span>${line}</span><span>${pub.throne.traitor === p.id ? 'Declared a traitor' : `${p.honour[0].toUpperCase() + p.honour.slice(1)}, ${p.dread}`}</span></div></li>`;
  }).join('');
  const color = (l) => (l.pid != null ? pub.players[l.pid].color : l.winner != null ? pub.players[l.winner].color : '#f2ead950');
  $('chronicle').innerHTML = pub.log.slice(-7).map((l) => `<p style="--c:${color(l)}">${esc(l.text)}</p>`).join('');
}

function news(pub) {
  if (pub.phase === 'over' && pub.log.at(-1)?.id > lastLog) {
    // An unresolved battle does not block an expired crown deadline.
    if (news.battle != null) { hideCard(); news.battle = null; }
    queue.length = 0;
  } else if (pub.phase !== 'over' && pub.battle && (news.battle !== pub.battle.id || news.paused !== pub.paused)) {
    if (news.battle !== pub.battle.id) horn();
    news.battle = pub.battle.id;
    news.paused = pub.paused;
    const v = pub.provinces[pub.battle.prov], side = (id) => (id == null ? '<b>The locals</b>' : `${shieldSVG(pub.players[id].color, pub.players[id].emblem, 44)}<b>${esc(pub.players[id].house)}</b>`);
    showCard(`<h2>Battle at ${esc(v.name)}</h2><div class="sides"><div>${side(pub.battle.att)}</div><i>against</i><div>${side(pub.battle.def)}</div></div><p>Battle plans are secret. ${pub.paused ? 'Game paused.' : timer(pub.battle.due)}</p>`, 0);
  }
  if (!pub.battle && news.battle != null) { news.battle = null; hideCard(); }
  for (const l of pub.log) if (l.id > lastLog) { lastLog = l.id; if (['battle', 'capture', 'crown', 'betrayal', 'victory', 'execution', 'death', 'siege', 'council', 'revolt', 'fire', 'raid'].includes(l.type)) queue.push(l); }
  if (queue.length > 7) queue.splice(0, queue.length - 7);
  next();
}
function next() {
  if (next.busy || !queue.length || !state?.started || (state.pub.phase !== 'over' && state.pub.battle && !queue.some((q) => q.type === 'battle'))) return;
  const pub = state.pub;
  while (queue.length > 1 && queue[0].turn < pub.turn - 1) queue.shift(); // old news is no news
  const l = queue.shift();
  next.busy = true;
  if (l.prov != null && !table.battle) { if (l.villages?.length) table.lookVillage(l.villages[0]); else table.lookProvince(l.prov); }
  const big = { battle: 6500, crown: 6000, victory: 0, capture: 4800, betrayal: 5200, council: 5200, raid: 7500 }[l.type] ?? 3800;
  if (l.type === 'victory') {
    const w = pub.players[l.pid]; bell(5);
    showCard(`${shieldSVG(w.color, w.emblem, 150)}<h2>House ${esc(w.house)}</h2><p>${esc(l.text)}</p>`, 0, 'victory');
    return;
  }
  if (l.type === 'crown' || l.type === 'council') bell(l.type === 'crown' ? 3 : 1); else drum(['battle', 'capture', 'raid'].includes(l.type) ? 3 : 1);
  let html = `<h2>${esc(l.text)}</h2>`;
  if (l.numbers) {
    const nm = (id) => (id == null ? 'The locals' : esc(pub.players[id].house)), n = l.numbers;
    html = `<h2>${esc(l.text)}</h2><div class="sides"><div><b>${nm(l.att)}</b>${TACTICS[l.tactics[0]].label}<span>${n.aLost} of ${n.a} men lost</span></div><i>against</i><div><b>${nm(l.def)}</b>${TACTICS[l.tactics[1]].label}<span>${n.dLost} of ${n.d} men lost</span></div></div>${l.notes.map((x) => `<p>${esc(x)}</p>`).join('')}`;
  }
  showCard(html, big);
  setTimeout(() => { next.busy = false; next(); }, big + 350);
}
function showCard(html, ms, cls = '') { const c = $('scene-card'); c.hidden = true; void c.offsetWidth; c.className = cls; c.innerHTML = html; c.hidden = false; clearTimeout(cardTimer); if (ms) cardTimer = setTimeout(hideCard, ms); }
function hideCard() { $('scene-card').hidden = true; }

let down = null;
$('view').addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; wake(); });
$('view').addEventListener('pointerup', (e) => {
  if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5 || !viewingGame || building) return;
  const id = table.pick(e.clientX, e.clientY);
  if (id == null) { $('place').innerHTML = ''; return; }
  const v = state.pub.provinces[id], o = v.owner != null ? state.pub.players[v.owner] : null;
  const near = table.pickVillage(e.clientX, e.clientY);
  if (near != null) {
    const { name, kind } = table.world.villages[near], lives = { farming: 'a farming village', mill: 'a mill village', herding: 'a village of herders', fishing: 'a fishing village', logging: 'a village of woodcutters', mining: 'a mining village' }[kind];
    table.lookVillage(near);
    $('place').innerHTML = `<h3>${esc(name)}</h3><p>${v.burnt?.some((b) => b.id === near) ? `It was ${lives}. Now it is ash.` : `${lives[0].toUpperCase()}${lives.slice(1)} that belongs to ${esc(v.name)}.`}</p>`;
    return;
  }
  table.lookProvince(id);
  const walls = ['no walls', 'a simple wall', 'strong walls', 'great walls', 'walls nobody has ever broken'][v.walls];
  $('place').innerHTML = `<h3>${esc(v.name)}</h3><p>${o ? `Held by House ${esc(o.house)}` : v.kind === 'capital' ? 'Held by the old royal guard' : 'Belongs to nobody'}, with ${walls}.${v.resource ? ` Known for its ${v.resource}.` : ' The empty throne is here.'}${v.siege ? ` Under siege by House ${esc(state.pub.players[v.siege.by].house)}.` : ''}${v.burnt?.length ? ` ${v.burnt.length === 1 ? 'One village lies' : `${v.burnt.length} villages lie`} in ashes.` : ''}</p>`;
});
$('btnView').onclick = () => { $('place').innerHTML = ''; table.overview(2.4); };
$('btnMenu').onclick = () => {
  const m = $('menu');
  m.innerHTML = `<h2>Menu</h2><p>The game saves itself after every move.</p>
    <h3>Seats</h3><ul>${state.seats.filter((s) => !s.bot).map((s) => `<li><span>${esc(s.name)} of House ${esc(s.house)}${s.open ? ', open' : s.online ? '' : ', away'}</span><button data-open="${s.i}">Open seat</button></li>`).join('')}</ul>
    <p>Open a seat if someone changes phones. Whoever takes it sees that lord's secrets.</p>
    <h3>Phones join at</h3><p>${esc($('url').textContent)}</p><h3>Table</h3>
    <div class="row">${state.pub.legacy ? '<button data-x="force">Skip saved decision</button>' : state.pub.phase === 'over' ? '' : state.pub.paused ? '<button data-x="resume">Resume</button>' : '<button data-x="pause">Pause</button>'}<button data-x="quit">Save and leave</button><button data-x="close" class="main">Back to the game</button></div>`;
  m.showModal();
};
$('menu').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.open) { host('openSeat', { seat: Number(b.dataset.open) }); toast('Seat open. Join from the other phone.'); }
  if (['pause', 'resume', 'force'].includes(b.dataset.x)) host(b.dataset.x);
  if (b.dataset.x === 'quit') { host('quit'); queue.length = 0; next.busy = false; }
  $('menu').close();
});
const send = connectGame(() => ({ t: 'hello', role: 'table' }), receive, disconnected);
