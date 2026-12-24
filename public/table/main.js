import { connectGame } from '/connection.js';
import { syncClock, timer, freezeClock } from '/clock.js';
// The big screen: lobby, map and public news. It never receives anybody's secrets.
import { WarTable } from './scene.js';
import { DrawnMap } from './drawn.js';
import { shieldSVG } from '/shared/emblems.js';
import { SEASONS } from '/shared/world.js';
import { TACTICS, SEASON_MINUTES } from '/content/rules.js';
import { drum, horn, bell, wake } from './sound.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
// Games with a drawn land get the drawn map. Older saves, and the lobby, have the 3D table.
const hall = new WarTable($('view')), drawn = new DrawnMap($('map'), [$('houses'), $('chronicle'), $('banner'), $('controls')]);
let table = window.table = hall; // handy when working on the map
function show(map) {
  if (table === map) return;
  table.rest(true); map.rest(false);
  $('labels').hidden = map === drawn;
  table = window.table = map;
}

// built: the land that is ready to show. opened: the game the camera has already introduced.
let state = null, built = null, opened = null, building = false, lastLog = null, labels = [], cardTimer = null;
const queue = [];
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
    state = m;
    $('saveWarning').hidden = !m.saveFailed;
    syncClock(m.pub);
    render();
  }
}
function toast(text) { const t = $('toast'); t.textContent = text; t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 3200); }

const landOf = (pub) => [pub.land ? 'drawn' : 'round', pub.land?.seed ?? pub.seed, pub.n].join(':');
async function render() {
  $('lobby').hidden = state.started; $('hud').hidden = !state.started;
  document.body.className = state.started ? 'game' : 'lobby';
  if (!state.started) { opened = lastLog = null; queue.length = 0; next.busy = false; news.battle = null; clearTimeout(cardTimer); $('scene-card').hidden = true; return lobby(); }
  if (building) return;
  if (opened !== state.generation) {
    building = true;
    try { await openGame(); } catch (e) {
      console.error(e); built = null; $('loadText').textContent = 'The map could not be drawn. Trying again.';
      await new Promise((r) => setTimeout(r, 2500));
    } finally { building = false; $('loading').hidden = true; }
    return render(); // things may have moved on meanwhile
  }
  table.sync(state.pub);
  hud(state.pub);
  news(state.pub);
}

async function openGame() {
  const land = landOf(state.pub), map = state.pub.land ? drawn : hall;
  loading('Unrolling the map', 0);
  await new Promise((r) => setTimeout(r, 40));
  if (built !== land) {
    built = null;
    await map.build(state.pub, (p, text) => loading(text, p));
    if (map === hall) makeLabels(state.pub);
    built = land;
  }
  if (!state.started || landOf(state.pub) !== land) return; // somebody left, or opened another game
  hud(state.pub); show(map); map.open(state.pub);
  opened = state.generation;
  // Opening a finished game still shows who won
  lastLog = (state.pub.phase === 'over' ? state.pub.log.at(-1).id - 1 : state.pub.log.at(-1)?.id) ?? 0;
  if (state.pub.land && state.pub.turn === 0 && state.pub.now < state.pub.seasonMs / 4 && !state.pub.battle) introduce(state.pub);
}
function loading(text, part) { // without a part, nobody knows how long it takes
  $('loading').hidden = false; $('loading').className = part == null ? 'endless' : '';
  $('loadText').textContent = text; $('loadBar').style.width = (part ?? 0) * 100 + '%';
}
function introduce(pub) {
  next.busy = true;
  showCard(`<h2>${esc(pub.land.title)}</h2><p>${pub.players.length} houses, and one empty throne.</p>`, 6500, 'title');
  setTimeout(() => { next.busy = false; next(); }, 6900);
}

$('pace').insertAdjacentHTML('beforeend', SEASON_MINUTES.choices.map((n) => `<label><input type="radio" name="pace" value="${n}" ${n === SEASON_MINUTES.usual ? 'checked' : ''}>${n} minute${n > 1 ? 's' : ''}</label>`).join(''));
function lobby() {
  const s = state.seats;
  show(hall);
  $('lobby').inert = !!state.drawing;
  if (state.drawing) loading('Drawing a new land'); else if (!building) $('loading').hidden = true;
  $('seats').innerHTML = s.map((x) => `<li>${shieldSVG(x.color, x.emblem, 34)}<span>${esc(x.name)} of House ${esc(x.house)}</span><em>${x.bot ? 'Computer' : x.online ? 'Ready' : 'Away'}</em>${state.host ? `<button data-out="${x.i}" aria-label="Remove House ${esc(x.house)}">Remove</button>` : ''}</li>`).join('') || '<li><em>Nobody yet</em></li>';
  $('start').disabled = s.length < 2 || !!state.drawing; $('bot').hidden = s.length >= 5;
  $('lobbyNote').textContent = s.length < 2 ? 'Two to five lords can play. Every game is fought over a new land.' : `A new land will be drawn for ${s.length} lords. Homes are dealt at random.`;
  $('saves').innerHTML = state.saves?.length ? `<h3>Continue a game</h3><div>${state.saves.map((g) => `<button data-load="${esc(g.id)}">${g.houses.map(esc).join(', ')}. ${g.over ? 'Finished' : `${SEASONS[g.season]}, year ${g.year}`}, ${new Date(g.savedAt).toLocaleDateString()}</button>`).join('')}</div>` : '';
}
$('lobby').addEventListener('click', (e) => {
  wake();
  const b = e.target.closest('button'); if (!b) return;
  if (b.id === 'start') host('start', { minutes: Number(document.querySelector('[name=pace]:checked').value) }); else if (b.id === 'bot') host('addBot');
  else if (b.dataset.out) host('removeSeat', { seat: Number(b.dataset.out) }); else if (b.dataset.load) host('load', { id: b.dataset.load });
});

function makeLabels(pub) {
  $('labels').innerHTML = pub.provinces.map((v) => `<div class="${v.kind}">${esc(v.name)}</div>`).join('');
  labels = [...$('labels').children].map((el, i) => { const v = hall.world.provinces[i]; return { el, x: v.x, z: v.z, y: hall.land.height(v.x, v.z) + (v.kind === 'capital' ? 12.5 : v.kind === 'home' ? 6.6 : 4.2), kind: v.kind }; });
}
hall.onFrame = () => {
  if (!state?.started || building) return;
  const dist = hall.camera.position.distanceTo(hall.controls.target);
  const wide = window.innerWidth;
  for (const l of labels) {
    const p = hall.project(l.x, l.y, l.z);
    const s = Math.max(0.72, Math.min(1.25, 190 / dist)) * Math.max(0.75, Math.min(1.15, wide / 1500));
    // Keep names out from under the panels
    const hid = (p.y < 118 && Math.abs(p.x - wide / 2) < 250) || (p.x < 330 && p.y < 60 + state.pub.players.length * 82) || (p.y < 80 && p.x > wide - 320);
    l.el.style.opacity = p.on && !hid ? 1 : 0;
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
    const line = pub.throne.king === p.id ? (pub.phase === 'over' ? 'Wears the crown' : `Victory in ${timer(pub.throne.winAt)}`) : p.liege != null ? `Kneels to House ${esc(pub.players[p.liege].house)}` : `${p.regionLabel}, ${p.lands} ${p.lands === 1 ? 'land' : 'lands'}`;
    return `<li class="${pub.active === p.id ? 'now' : ''} ${state.seats[p.id]?.online ? '' : 'off'} ${pub.throne.king === p.id ? 'king' : ''}">${shieldSVG(p.color, p.emblem, 36)}<div><strong>${esc(p.house)}</strong><span>${line}</span><span>${pub.throne.traitor === p.id ? 'Declared a traitor' : `${p.honour[0].toUpperCase() + p.honour.slice(1)}, ${p.dread}`}</span></div></li>`;
  }).join('');
  const color = (l) => (l.pid != null ? pub.players[l.pid].color : l.winner != null ? pub.players[l.winner].color : '#68441859');
  $('chronicle').innerHTML = pub.log.slice(-5).map((l) => `<p style="--c:${color(l)}">${esc(l.text)}</p>`).join('');
  for (const c = $('chronicle'); c.scrollHeight > c.clientHeight + 1 && c.children.length > 1;) c.firstChild.remove(); // only whole lines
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
  if (l.prov != null && !table.battle && !table.held) { if (l.villages?.length && table.lookVillage) table.lookVillage(l.villages[0]); else table.lookProvince(l.prov); table.passing = true; } // only a visit
  const big = { battle: 6500, crown: 6000, victory: 0, capture: 4800, betrayal: 5200, council: 5200, raid: 6500 }[l.type] ?? 3800;
  if (l.type === 'victory') {
    const w = pub.players[l.pid]; bell(5); table.lookProvince(0);
    showCard(`${shieldSVG(w.color, w.emblem, 150)}<h2>House ${esc(w.house)}</h2><p>${esc(l.text)}</p>`, 0, 'victory');
    return;
  }
  if (l.type === 'crown' || l.type === 'council') bell(l.type === 'crown' ? 3 : 1); else drum(l.type === 'battle' || l.type === 'capture' ? 3 : 1);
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
const press = (e) => { down = e.isPrimary ? [e.clientX, e.clientY] : null; wake(); };
const release = (e) => {
  if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5 || !state?.started || building) return;
  const id = table.pick(e.clientX, e.clientY);
  if (id == null) { $('place').innerHTML = ''; return; }
  const v = state.pub.provinces[id], o = v.owner != null ? state.pub.players[v.owner] : null;
  table.lookProvince(id);
  const walls = ['no walls', 'a simple wall', 'strong walls', 'great walls', 'walls nobody has ever broken'][v.walls];
  $('place').innerHTML = `<h3>${esc(v.name)}</h3><p>${o ? `Held by House ${esc(o.house)}` : v.kind === 'capital' ? 'Held by the old royal guard' : 'Belongs to nobody'}, with ${walls}.${v.resource ? ` Known for its ${v.resource}.` : state.pub.throne.king == null ? ' The empty throne is here.' : ' The king sits here.'}${v.siege ? ` Under siege by House ${esc(state.pub.players[v.siege.by].house)}.` : ''}${v.burnt?.length ? ` ${v.burnt.length === 1 ? 'One village lies' : `${v.burnt.length} villages lie`} in ashes.` : ''}</p>`;
};
for (const id of ['view', 'map']) { $(id).addEventListener('pointerdown', press); $(id).addEventListener('pointerup', release); }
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
