// The royal decree: a letter that is chosen, written, sealed and sent.
import { findPath, SEASONS } from '/shared/world.js';
import { BUILDINGS, PLOTS, RAID } from '/content/rules.js';
import { timer } from '/clock.js';
import { icon, sigil, animate, wait, spark, flyTitle, writeInk, pressSeal, sendOff } from './art.js';
import { map, villagesOf } from './map.js';
import { about } from './pages.js';
import { G, $, me, pub, player, prov, house, title, esc, plural, btn, price, select, act, toast } from './common.js';

const TYPES = [['raise', 'Raise soldiers', 'war'], ['build', 'Build', 'hammer'], ['march', 'March', 'flag'], ['raid', 'Burn villages', 'fire'], ['plot', 'Plot', 'plot'], ['feast', 'Hold a feast', 'feast'], ['pardon', 'Open the granaries', 'grain'], ['hire', 'Hire mercenaries', 'coins']];
const NONE = [['', 'Nobody']];
const camps = () => me().armies.filter((a) => a.status === 'camp');
const pickLand = () => { const L = me().lands; return L.find((v) => v.id === Number(G.F.prov)) ?? L.find((v) => v.id === me().home) ?? L[0]; };
const where = (v, label) => (me().lands.length > 1 ? select('prov', label, me().lands.map((x) => [x.id, esc(x.name)]), v.id) : '');

// Each decree returns the fields to fill in, the sentence, the price, a note, what is missing, and the order.
const WRITE = {
  raise() {
    const F = G.F, v = pickLand(), max = v ? Math.floor(v.levy) : 0;
    const men = (F.men = Math.max(50, Math.min(F.men ?? Math.floor(Math.min(max * 0.6, me().res.gold / 0.045, me().res.iron / 0.008) / 10) * 10, Math.max(50, max))));
    const cost = { gold: Math.ceil(men * 0.045), iron: Math.ceil(men * 0.008) };
    return {
      fields: v ? where(v, 'Levy from') : '', slide: ['Soldiers', 50, max, 10],
      text: `From ${esc(v?.name)}, raise <b>${men}</b> soldiers. Let them gather under our banner.`, cost,
      note: `Every soldier is a farmer who is not farming. They are ready in one full season.${me().res.horses >= 8 ? ' Eight horses go with them, and they will fight better.' : ''}`,
      block: !v ? 'You have no land left.' : v.siege ? 'You cannot raise men under siege.' : max < 50 ? 'There is nobody left to call here.' : '',
      order: { type: 'raise', prov: v?.id, men }, done: `${men} men are called up. They will be ready in one full season.`,
    };
  },
  build() {
    const F = G.F, v = pickLand(), b = BUILDINGS[(F.what in BUILDINGS && F.what) || (F.what = 'farms')], l = v?.b[F.what] || 0;
    return {
      fields: v ? where(v, 'Where') + select('what', 'Building', Object.entries(BUILDINGS).map(([k, x]) => [k, `${x.label}${v.b[k] ? `, level ${v.b[k]}` : ''}`]), F.what) : '',
      text: `Raise the <b>${b.label.toLowerCase()}</b> at ${esc(v?.name)}${l ? ` to level ${l + 1}` : ''}.`, cost: { gold: b.gold * (l + 1), timber: b.timber * (l + 1) }, note: b.text,
      block: !v ? 'You have no land left.' : v.siege ? 'You cannot build under siege.' : l >= b.max ? 'That is as good as it gets.' : '',
      order: { type: 'build', prov: v?.id, what: F.what }, done: 'The builders have started.',
    };
  },
  march() {
    const F = G.F, m = me(), A = camps(), a = A.find((x) => x.id === Number(F.army)) ?? A[0];
    if (!a) return { fields: '', text: 'Send our soldiers to war.', cost: {}, note: '', block: 'You have no army ready to march. Raise soldiers first. They are ready in one full season.' };
    const captains = m.court.filter((n) => ['general', 'captain', 'champion'].includes(n.role) && !n.away && !m.armies.some((x) => x !== a && x.general === n.id));
    if (F.general === undefined) F.general = captains[0]?.id ?? '';
    const to = F.target === '' || F.target == null || Number(F.target) === a.loc ? null : prov(Number(F.target)), road = to && findPath(pub().provinces, a.loc, to.id);
    const g = captains.find((n) => n.id === Number(F.general)), lead = !!F.lead, feint = F.feint ? Number(F.feint) : null;
    return {
      fields: `${A.length > 1 ? select('army', 'Army', A.map((x) => [x.id, `${x.men} ${x.merc ? 'mercenaries' : 'men'} at ${esc(prov(x.loc).name)}`]), a.id) : ''}${map('target', { from: a.loc, to: to?.id ?? null })}
        <p class="footnote" id="place">${to ? `<b>${esc(to.name)}.</b> ${about(to)}` : 'Tap the map to choose where they go.'}</p>
        ${select('general', 'Led by', [...NONE, ...captains.map((n) => [n.id, `${esc(n.name)}, ${title(n.role).toLowerCase()}, ${n.skill}`])], F.general)}<div class="two">${select('lead', 'And you?', [['', 'Stay at home'], ['1', 'Ride with them']], F.lead ?? '')}${select('feint', 'Banners', [['', 'Our own'], ...m.others.map((o) => [o.id, house(o.id)])], F.feint ?? '')}</div>`,
      text: `Send the ${a.men} ${a.merc ? 'mercenaries' : 'men'} at ${esc(prov(a.loc).name)} to <b>${to ? esc(to.name) : '…'}</b>.${lead ? ' I ride with them.' : g ? ` ${esc(g.name)} leads them.` : ''}${feint != null ? ` Let them fly the banners of ${house(feint)}.` : ''}`,
      cost: { gold: feint != null ? 20 : 0 },
      note: road ? `The road takes ${plural(road.length, 'season')}.${lead ? ' You could be captured or killed.' : ' Keep your face still.'}` : '',
      block: !to ? 'Choose where they march.' : !road ? 'There is no road there.' : '',
      order: { type: 'march', army: a.id, target: to?.id, general: g?.id ?? null, lead, feint }, done: 'They march tonight. Keep your face still.',
    };
  },
  raid() {
    const F = G.F, m = me(), A = camps(), a = A.find((x) => x.id === Number(F.army)) ?? A[0];
    if (!a) return { fields: '', text: 'Send riders with torches.', cost: {}, note: '', block: 'You have no army ready to ride. Raise soldiers first. They are ready in one full season.' };
    const to = F.target === '' || F.target == null || Number(F.target) === a.loc ? null : prov(Number(F.target)), road = to && findPath(pub().provinces, a.loc, to.id);
    const left = to ? villagesOf(to.id).filter((v) => !to.burnt.some((b) => b.id === v.id)).sort((x, y) => y.size - x.size) : [], v = left.find((x) => x.id === Number(F.village)) ?? left[0];
    const n = Math.min(left.length, RAID.most, Math.ceil(a.men / RAID.men)), feint = F.feint && Number(F.feint) !== to?.owner ? Number(F.feint) : null, pact = to && m.pacts.some((x) => to.owner != null && (x.a === to.owner || x.b === to.owner));
    return {
      fields: `${A.length > 1 ? select('army', 'Army', A.map((x) => [x.id, `${x.men} ${x.merc ? 'mercenaries' : 'men'} at ${esc(prov(x.loc).name)}`]), a.id) : ''}${map('target', { from: a.loc, to: to?.id ?? null })}
        <p class="footnote" id="place">${to ? `<b>${esc(to.name)}.</b> ${about(to)}` : 'Tap the map to choose whose villages burn.'}</p>
        ${left.length ? `${select('village', 'Which village', left.map((x) => [x.id, `${x.name}, ${LIVING[x.kind] ?? 'farms'}`]), v.id)}${select('feint', 'Banners', [['', 'Our own'], ...m.others.filter((o) => o.id !== to.owner).map((o) => [o.id, house(o.id)])], F.feint ?? '')}` : ''}`,
      text: `Let ${a.men} ${a.merc ? 'mercenaries' : 'men'} ride to <b>${to ? esc(to.name) : '…'}</b> and burn <b>${v ? esc(v.name) : '…'}</b>${n > 1 ? `, and ${n - 1 === 1 ? 'one more village' : 'two more villages'}` : ''}.${feint != null ? ` Let them fly the banners of ${house(feint)}.` : ''}`,
      cost: { gold: feint != null ? 20 : 0 },
      note: road ? `The road takes ${plural(road.length, 'season')}. Then they come home with what they find. Walls do not matter, but an army there does, and so do guards who outnumber you.${feint != null ? ' Borrowed banners usually work.' : ` You will be feared for it, and not loved.${pact ? ' <b>It also breaks your word.</b>' : ''}`}` : '',
      block: !to ? 'Choose where they ride.' : to.owner === m.me ? 'Those are your own people.' : !road ? 'There is no road there.' : !villagesOf(to.id).length ? 'There are no villages there.' : !left.length ? 'Everything there has burned already.' : a.men < RAID.least ? `A raid needs at least ${RAID.least} men.` : '',
      order: { type: 'march', army: a.id, target: to?.id, raid: v?.id, feint }, done: 'They ride tonight, with torches they have not lit yet.',
    };
  },
  plot() {
    const F = G.F, m = me(), d = PLOTS[(F.what in PLOTS && F.what) || (F.what = 'rumour')], recruit = F.what === 'recruit';
    const o = m.others.find((x) => x.id === Number(F.target ?? m.others[0]?.id)) ?? m.others[0];
    const marks = d.needsNpc ? o.court.filter((n) => !recruit || (n.role !== 'ruler' && !n.mine)) : [], n = marks.find((x) => x.id === Number(F.npc));
    const frames = recruit ? [] : m.others.filter((x) => x !== o), frame = frames.find((x) => F.frame && x.id === Number(F.frame));
    const who = n ? `<b>${esc(n.name)}</b> of ${house(o.id)}` : `<b>…</b> of ${house(o.id)}`;
    return {
      fields: `${select('what', 'Plot', Object.entries(PLOTS).map(([k, x]) => [k, `${x.label} · ${x.cost} gold`]), F.what)}${select('target', 'Against', m.others.map((x) => [x.id, house(x.id)]), o.id)}${d.needsNpc ? select('npc', 'Who exactly', [['', 'Choose somebody'], ...marks.map((x) => [x.id, `${esc(x.name)}, ${title(x.role).toLowerCase()}. ${x.mine ? 'Your spy' : `Said to be ${x.trait}`}`])], n?.id ?? '') : ''}${frames.length ? select('frame', 'Leave evidence against', [...NONE, ...frames.map((x) => [x.id, `${house(x.id)} · 30 gold`])], frame?.id ?? '') : ''}`,
      text: { recruit: `Turn ${who} into my spy.`, poison: `Let ${who} drink something that does not agree with them.`, kidnap: `Bring me ${who}, alive.`, burn: `Burn the granaries of <b>${house(o.id)}</b>.`, rumour: `Spread lies about <b>${house(o.id)}</b>.` }[F.what] + (frame ? ` Let ${house(frame.id)} take the blame.` : ''),
      cost: { gold: d.cost + (frame ? 30 : 0) }, note: `${d.text} It takes ${plural(d.turns, 'season')}.`,
      block: d.needsNpc && !n ? 'Choose somebody at their court.' : '',
      order: { type: 'plot', what: F.what, target: o.id, npc: n?.id ?? null, frame: frame?.id ?? null }, done: 'It has begun.',
    };
  },
  feast: () => ({ fields: '', text: 'Invite the nobles to a feast in the great hall.', cost: { gold: 60, grain: 25 }, note: 'Your nobles and your court will like you more. Everyone at the table will hear about it.', block: '', order: { type: 'feast' }, done: 'The invitations are out.' }),
  pardon: () => ({ fields: '', text: 'Give out grain, and forgive old debts.', cost: { gold: 40, grain: 30 }, note: 'Unrest falls everywhere you rule, and people fear you a little less.', block: '', order: { type: 'pardon' }, done: 'The doors of the granaries are open.' }),
  hire() {
    const F = G.F, men = (F.men = Math.max(200, Math.min(F.men ?? 400, 1000)));
    return { fields: '', slide: ['Mercenaries', 200, 1000, 50], text: `Hire <b>${men}</b> mercenaries, and quarter them at ${esc(prov(me().home).name)}.`, cost: { gold: Math.ceil(men * 0.2) }, note: `Ready at once. They cost ${Math.round(men * 0.07)} gold every season, and leave the moment you cannot pay.`, block: '', order: { type: 'hire', men }, done: 'They have taken your gold.' };
  },
};

const LIVING = { farming: 'farms', mill: 'a mill', herding: 'herds', fishing: 'fishing boats', logging: 'timber', mining: 'mines' };

// Why the letter cannot be sealed yet, or nothing.
function trouble(w) {
  const m = me(), short = Object.keys(w.cost).find((g) => m.res[g] < w.cost[g]);
  if (w.block) return w.block;
  if (short) return `You do not have enough ${short}.`;
  if (pub().phase === 'over') return 'The war is over.';
  if (pub().paused) return 'The game is paused.';
  if (!m.canOrder) return 'It is not your turn.';
  return m.decree ? `Your next decree is ready in ${timer(m.decreeAt)}. You can write it now.` : '';
}
const footer = (w) => { const t = trouble(w); return { bill: `<span class="kicker">Cost</span>${price(w.cost)}`, note: `${w.note}${t ? `${w.note ? ' ' : ''}<strong>${t}</strong>` : ''}`, blocked: !!t }; };

export function letter() {
  const F = G.F, m = me(), p = player(m.me), type = TYPES.find(([k]) => k === F.kind), choosing = !type || F.choosing;
  const top = `<div class="head"><span></span><h2>Royal Decree</h2><button class="round" data-a="close" aria-label="Close">${icon('close')}</button></div><div class="cap">House ${esc(p.house)} · ${SEASONS[pub().season]}, year ${pub().year}</div><p>By my hand and seal, I hereby order:</p>`;
  if (choosing) return `<article class="letter">${top}<div class="slot empty" id="title">Choose a decree below</div>
    <div class="picker" role="group" aria-label="Types of decree">${TYPES.map(([k, t, i]) => `<button data-a="choose" data-v="${k}" aria-pressed="${k === F.kind}">${icon(i, 23)}<span>${t}</span>${icon('arrow', 17)}</button>`).join('')}</div>
    ${type ? btn('keep', 'Keep my draft') : ''}</article>`;
  const w = WRITE[F.kind](), f = footer(w), [label, min, max, step] = w.slide ?? [];
  return `<article class="letter">${top}<button class="slot" data-a="replace" id="title" aria-label="${type[1]}. Change the decree">${icon(type[2], 21)}${type[1]}${icon('down', 18)}</button>
    <div class="body">${w.fields}<div class="hand"><p id="sentence">${w.text}</p></div>
    ${w.slide && max > min ? `<div><div class="spread"><label for="sMen" class="kicker">${label}</label><output id="amount" for="sMen">${F.men}</output></div><div class="step"><button data-a="men" data-v="-${step}" aria-label="Fewer">−</button><input type="range" id="sMen" min="${min}" max="${max}" step="${step}" value="${F.men}" style="--pc:${pc(F.men, min, max)}"><button data-a="men" data-v="${step}" aria-label="More">+</button></div></div>` : ''}
    <div class="bill" id="bill">${f.bill}</div><div class="footnote" id="note" aria-live="polite">${f.note}</div>
    <div class="sign"><div class="signature">${esc(p.ruler)}</div><div class="target" id="target">${sigil(p.emblem, 38)}</div></div>
    ${btn('seal', `${icon('stamp', 24)}Seal and send`, 'primary wide', `id="seal" ${f.blocked ? 'disabled' : ''}`)}</div></article>`;
}
const pc = (v, min, max) => (100 * (v - min)) / Math.max(1, max - min) + '%';

// Change only the words and numbers, so a slider or menu in use is left alone.
export function tune() {
  if (G.busy || !$('sentence') || !WRITE[G.F.kind]) return;
  const w = WRITE[G.F.kind](), f = footer(w), s = $('sMen');
  $('sentence').innerHTML = w.text; $('bill').innerHTML = f.bill; $('note').innerHTML = f.note; $('seal').disabled = f.blocked;
  if (s) { s.value = G.F.men; s.style.setProperty('--pc', pc(G.F.men, +s.min, +s.max)); $('amount').textContent = G.F.men; }
}

export async function choose(kind, button, redraw) {
  const type = TYPES.find(([k]) => k === kind), layer = $('sheet');
  if (G.F.kind !== kind) G.F = { kind };
  G.F.choosing = false;
  G.busy = true;
  try {
    const span = button.querySelector('span'), from = span.getBoundingClientRect(), to = $('title').getBoundingClientRect();
    span.style.visibility = 'hidden'; $('title').textContent = '';
    await flyTitle(layer, from, to, type[1]);
    redraw(true);
    spark(layer, $('title').getBoundingClientRect(), 22, true);
    animate(layer.querySelector('.body'), [{ opacity: 0 }, { opacity: 1 }], 225);
    await writeInk($('sentence'));
  } finally { G.busy = false; }
  redraw();
}

// The seal is pressed only after the server has accepted the order. A refused letter stays open.
export async function seal(redraw, close) {
  const w = WRITE[G.F.kind]();
  if (G.busy || trouble(w)) return;
  G.busy = true;
  $('seal').disabled = true; $('seal').textContent = 'Sealing…';
  let ok = false;
  try {
    ok = await act(w.order);
    if (ok) {
      const paper = $('sheet').querySelector('.letter');
      await pressSeal($('sheet'), $('target'), paper, player(me().me).emblem);
      $('seal').textContent = 'Sealed';
      await wait(600);
      await sendOff(paper);
    }
  } finally { G.busy = false; }
  if (!ok) return redraw();
  G.F = {}; G.draft = null;
  close();
  toast(w.done);
}
