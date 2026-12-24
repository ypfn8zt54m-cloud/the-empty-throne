// Drawings and movement for the phone, from Martin's design in docs/phone-redesign.html.
import { EMBLEMS } from '/shared/emblems.js';

// Line icons in a 24 x 24 box
const ICONS = {
  iron: 'M2 15 5 9h9l3 6H2Zm3-6 5-5h9l-5 5m5-5 3 6-5 5M2 19h15l5-5',
  timber: 'M9 15a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0Zm7 1a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0ZM4 12l7-7q4-2 6 2l-6 6m6-6q6-1 5 5l-7 7M6 15h.01m7 1h.01',
  salt: 'M2 19 5 9l5-5 5 5 4-2 3 12-10 2-10-2Zm3-10 5 3 5-3-3 12-2-9m6 3 3-8',
  horse: 'M5 21q0-5 5-9l-5 2-3-3 5-5 1-4 3 3 4-3v3q6 3 6 16Zm11-13q3 3 2 9m-8-9h.1M5 9l2 4',
  crown: 'M3 17 1 6l6 5 5-8 5 8 6-5-2 11H3Zm0 3h18M8 14h.1M12 11v3m4 0h.1',
  court: 'M9 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 9v-2a7 5 0 0 1 14 0v2H2Zm14-16a3.5 3.5 0 1 1 0 7m2 2q5 1 4 7h-3',
  war: 'M3 2l4 1 12 13-3 3L3 6Zm11 18 6-6m-2 4 4 4m-2 0 2-2M14 9l4-6 4-1-1 4-5 5M9 14l-4 4m-1-4 6 6M2 20l2 2m-2 0 5-5',
  shield: 'M12 2 3 5v7q1 7 9 10 8-3 9-10V5L12 2Zm0 4v12m-5-9h10',
  mail: 'M2 5h20v15H2Zm0 1 8 7m4 0 8-7M2 19l7-6m6 0 7 6M15 13a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  leaf: 'M3 22 17 8M5 18C-2 6 16 6 21 2c0 9-2 21-16 16Zm5-4 1-4m-1 4 5-1',
  time: 'M5 2h14M5 22h14M7 2v4q0 3 5 6-5 3-5 6v4M17 2v4q0 3-5 6 5 3 5 6v4M9 19l3-3 3 3Zm1-12h4',
  arrow: 'M9 5l7 7-7 7',
  down: 'M5 9l7 7 7-7',
  close: 'M5 5l14 14M19 5 5 19',
  medal: 'M7 15 5 22l4-2 2 2 1-5 2 5 2-2 4 2-3-8M19 9A7 7 0 1 1 5 9a7 7 0 0 1 14 0ZM12 5l1 3 3 1-3 1-1 3-1-3-3-1 3-1Z',
  skull: 'M8 21v-4l-4-2V9a8 7 0 0 1 16 0v6l-4 2v4Zm3 0v-3m2 3v-3M7 10l3 1v2H7Zm10 0-3 1v2h3Z',
  tower: 'M4 3h4v4h2V3h4v4h2V3h4v7l-2 2 1 9H5l1-9-2-2ZM6 11h12M10 21v-4a2 2 0 0 1 4 0v4',
  govern: 'M12 2v19M6 21h12M3 6l9-2 9 2M5 6 1 15h8L5 6Zm14 0-4 9h8l-4-9ZM1 15q4 6 8 0m6 0q4 6 8 0',
  quill: 'M2 22 17 7M6 18Q4 4 22 2l-2 7-6 2 4 1q-3 5-12 6Z',
  plot: 'M1 12q11-15 22 0-11 15-22 0Zm15 0a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  feast: 'M5 3h14q0 12-7 12T5 3ZM12 15v6m-5 0h10M6 8h12',
  grain: 'M12 22V7m0 11q-7 0-7-6 7 0 7 6Zm0-6Q5 12 5 6q7 0 7 6Zm0 6q7 0 7-6-7 0-7 6Zm0-6q7 0 7-6-7 0-7 6Zm0-4Q8 4 12 1q4 3 0 7Z',
  coins: 'M14 8a6 6 0 1 1-12 0 6 6 0 1 1 12 0Zm2 1q7 0 6 7t-12 2M8 5v6M6 8h4m6 5v5m-2-3h4',
  stamp: 'M7 14h10q-4-3-2-7a3.5 3.5 0 1 0-6 0q2 4-2 7Zm-3 1h16v4H4Zm1 7h14',
  reset: 'M3 4v6h6M3 10a9 9 0 1 1 2 8',
  dots: 'M5 12h.1m6.9 0h.1m6.9 0h.1',
  flag: 'M5 22V3q4-2 7 0t8 0v11q-5 2-8 0t-7 0',
  fire: 'M12 2q6 6 3 11l4-4q7 11-7 13Q0 21 5 9l3 4q-1-4 4-11Z',
  hammer: 'M2 8 9 2l10 5-5 5L9 8 5 12Zm11 4 8 7-3 3-8-9',
  bolt: 'M13 3 4 14h7l-1 8 10-12h-8Z',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2',
  snow: 'M12 2v20M3 7l18 10M21 7 3 17M9 3l3 3 3-3M9 21l3-3 3 3',
  scroll: 'M6 3h12q-2 2-2 4v11a3 3 0 0 1-3 3H4q2-1 2-3ZM6 3Q3 3 3 6h3m4 2h3m-3 4h3m-3 4h3',
  help: 'M8 9a4 4 0 1 1 6 3.5q-2 1-2 3M12 20h.1',
};
export const GOOD_ICON = { gold: 'coins', grain: 'grain', iron: 'iron', timber: 'timber', salt: 'salt', horses: 'horse' };
export const SEASON_ICON = ['grain', 'sun', 'leaf', 'snow'];
export const icon = (k, size = 22) => `<svg aria-hidden="true" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linejoin="round" stroke-linecap="round"><path d="${ICONS[k]}"/></svg>`;
export const sigil = (emblem, size = 44) => `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 100 100"><path d="${(EMBLEMS[emblem] ?? EMBLEMS[0]).d}" fill="currentColor" fill-rule="evenodd"/></svg>`;

// One red frown, two yellow shrugs or three green smiles
export const mood = (v) => (v < 40 ? 1 : v < 70 ? 2 : 3);
export const MOODS = ['', 'Unhappy', 'Content', 'Happy'];
export function faces(v) {
  const n = mood(v);
  return `<span class="faces" role="img" aria-label="${MOODS[n]}">${`<svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true"><circle cx="12" cy="12" r="10.7" fill="${['', '#d9827a', '#d6ba74', '#8cbd9b'][n]}" stroke="${['', '#ffac97', '#ffdc8e', '#bfe599'][n]}"/><path stroke="#322313" stroke-linecap="round" stroke-width="2" fill="none" d="M8 9v1m8-1v1M7 ${n === 1 ? 17 : 14}q5 ${[0, -6, 0, 6][n]} 10 0"/></svg>`.repeat(n)}</span>`;
}

// ---------------------------------------------------------------- movement
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const wait = (ms) => new Promise((r) => setTimeout(r, reduced() ? 0 : ms));
export function animate(el, frames, ms, easing = 'ease-out') {
  if (!el?.animate || reduced()) return Promise.resolve();
  return el.animate(frames, { duration: ms, easing }).finished.catch(() => {});
}

const QUILL = '<svg viewBox="0 0 92 94" width="78" height="80"><path fill="#654421" d="M2 93L9 74l7 5Z"/><path d="M11 79Q24 7 89 2L77 30 57 38 73 36Q60 61 39 64L30 63 39 67Q29 73 11 79Z" fill="#fff2cb" stroke="#986632"/><path d="M12 78Q48 65 64 42L46 49 73 32 89 3Q43 33 12 78" fill="#d3ad70"/><path d="M6 87Q38 36 82 9M45 38l4-13M34 50l1-13M27 63l12-4" fill="none" stroke="#67411e" stroke-width="1.7"/></svg>';
const STAMP = '<svg viewBox="0 0 110 156" width="108" height="153"><defs><linearGradient id="wood"><stop stop-color="#210d08"/><stop offset=".28" stop-color="#6b2918"/><stop offset=".38" stop-color="#ad5838"/><stop offset=".56" stop-color="#582013"/><stop offset=".9" stop-color="#1e0b06"/><stop offset="1" stop-color="#592911"/></linearGradient><linearGradient id="brass"><stop stop-color="#753f10"/><stop offset=".12" stop-color="#e6ab48"/><stop offset=".36" stop-color="#fff3b3"/><stop offset=".6" stop-color="#be7f33"/><stop offset=".84" stop-color="#633412"/><stop offset="1" stop-color="#ffe59d"/></linearGradient></defs><path fill="url(#wood)" d="M33 101C72 60-5 39 29 10Q55-8 81 10C115 39 38 60 77 101Z"/><g fill="url(#brass)" stroke="#51220b"><rect x="32" y="95" width="46" height="14" rx="4"/><path d="M32 108H78Q79 120 97 124V143Q55 159 13 143V124Q31 120 32 108Z"/><path d="M12 124Q55 134 98 124V132Q55 142 12 132Z"/></g></svg>';
const wax = (emblem) => { const d = (EMBLEMS[emblem] ?? EMBLEMS[0]).d; return `<div class="wax"><svg viewBox="0 0 100 100" aria-hidden="true"><defs><radialGradient id="glaze" cx="42%" cy="40%" r="60%"><stop stop-color="#fff" stop-opacity=".21"/><stop offset=".58" stop-opacity=".18"/><stop offset=".62" stop-opacity=".6"/><stop offset=".68" stop-color="#fff" stop-opacity=".27"/><stop offset=".78" stop-opacity=".05"/><stop offset="1" stop-opacity=".64"/></radialGradient><path id="blob" d="M48 3Q60 0 66 6C77 6 83 13 85 19Q99 25 94 37C101 52 94 57 95 64Q94 76 84 81Q79 93 64 92Q56 101 45 94Q29 98 22 88Q5 84 8 70Q-2 58 5 48Q0 32 11 26Q13 12 25 12Q34 0 48 3Z"/></defs><use href="#blob" fill="currentColor"/><use href="#blob" fill="url(#glaze)"/><g stroke="#280d0666" fill="none"><circle cx="50" cy="50" r="32" stroke-width="3"/><circle cx="50" cy="50" r="28" stroke-dasharray="1 3" stroke-width="2"/></g><g transform="translate(25 25) scale(.5)" fill="currentColor" fill-rule="evenodd"><path d="${d}" stroke="#260808a1" stroke-width="5"/><path d="${d}" fill="#fff1" stroke="#ffdfa680" stroke-width="2.4" transform="translate(1 -1)"/></g></svg></div>`; };

// Drops of ink, or sparks from the wax. `layer` must be inside the open dialog to be seen.
export function spark(layer, rect, n, ink = false) {
  if (reduced()) return;
  for (let j = 0; j < n; j++) {
    const p = document.createElement('span'), r = (ink ? 1 : 2) + Math.random() * 4;
    const t = Math.random() * Math.PI * 2, d = (ink ? 20 : 33) + Math.random() * (ink ? 52 : 96), x = Math.cos(t) * d, y = Math.sin(t) * d;
    p.className = 'particle';
    p.style.cssText = `width:${r}px;height:${r}px;left:${rect.left + rect.width * 0.5 + (ink ? (Math.random() - 0.5) * rect.width * 0.47 : Math.cos(t) * 31)}px;top:${rect.top + rect.height * 0.5 + (ink ? 0 : Math.sin(t) * 31)}px;--spark:${ink ? '#491807' : j % 3 === 0 ? '#ffcd74' : 'var(--house)'}`;
    layer.append(p);
    animate(p, [{ transform: 'scale(.5)', opacity: 0.9 }, { offset: 0.66, transform: `translate(${x}px,${y}px) scale(1)`, opacity: 1 }, { transform: `translate(${x * 1.1}px,${y + 16}px) scale(.2)`, opacity: 0 }], 350 + Math.random() * 400).then(() => p.remove());
  }
}

// The chosen title flies from the list into the letter.
export async function flyTitle(layer, from, to, text) {
  if (reduced()) return;
  const fly = document.createElement('div');
  fly.className = 'flying'; fly.textContent = text; layer.append(fly);
  const x = from.left + (from.width - fly.offsetWidth) / 2, y = from.top + (from.height - fly.offsetHeight) / 2;
  fly.style.left = x + 'px'; fly.style.top = y + 'px';
  const dx = to.left + (to.width - fly.offsetWidth) / 2 - x, dy = to.top + (to.height - fly.offsetHeight) / 2 - y;
  await animate(fly, [{ transform: 'scale(.88)' }, { offset: 0.5, transform: `translate(${dx * 0.4 + 8}px,${dy * 0.54}px) rotate(-6deg) scale(1.16)` }, { transform: `translate(${dx}px,${dy}px)` }], 520, 'cubic-bezier(.32,.04,.18,1)');
  fly.remove();
}

// A quill writes the sentence, one line at a time.
export async function writeInk(line) {
  if (reduced() || !line) return;
  const pen = document.createElement('div');
  pen.className = 'pen'; pen.innerHTML = QUILL;
  line.parentElement.append(pen);
  const rows = Math.max(1, Math.round(line.offsetHeight / 24)), frames = [];
  for (let i = 0; i < rows; i++) for (let j = 0; j <= 12; j++) frames.push({ left: (j / 12) * 88 + '%', bottom: 100 - (100 * (i + 1)) / rows + '%', transform: `rotate(${j % 2 ? 5 : 0}deg) translateY(${j % 2 ? -3 : 0}px)` });
  const reveal = frames.map((f) => { const y = 100 - parseFloat(f.bottom), x = (parseFloat(f.left) * 100) / 88, up = y - 100 / rows; return { clipPath: `polygon(0 0,100% 0,100% ${up}%,${x}% ${up}%,${x}% ${y}%,0 ${y}%)` }; });
  animate(line, reveal, 540, 'linear');
  await animate(pen, frames, 540, 'linear');
  pen.remove();
}

// The stamp comes down, the wax spreads, and the letter shakes.
export async function pressSeal(layer, target, letter, emblem) {
  const box = target.getBoundingClientRect();
  target.innerHTML = wax(emblem);
  const blob = target.firstChild;
  if (!reduced()) {
    const press = document.createElement('div');
    press.className = 'press'; press.innerHTML = STAMP; target.append(press);
    animate(press, [{ transform: 'translateY(-240px) scale(1.5) rotate(12deg)', opacity: 0 }, { offset: 0.41, transform: 'none', opacity: 1 }, { offset: 0.55, transform: 'none', opacity: 1 }, { transform: 'translateY(-190px) rotate(-9deg)', opacity: 0 }], 760, 'linear').then(() => press.remove());
  }
  await animate(blob, [{ transform: 'scale(.27)', opacity: 0 }, { offset: 0.78, transform: 'scale(.4)', opacity: 0 }, { transform: 'scale(.94)', opacity: 1 }], 315, 'cubic-bezier(.55,.03,.93,.58)');
  spark(layer, box, 38);
  animate(letter, [{ transform: 'translate(0,5px)' }, { transform: 'translate(-4px,-3px)' }, { transform: 'translate(3px,2px)' }, { transform: 'translate(-2px,0)' }, { transform: 'none' }], 245);
  animate(blob, [{ transform: 'scale(.91)' }, { transform: 'scale(1.04)' }, { transform: 'scale(1)' }], 245);
}
export const sendOff = (letter) => animate(letter, [{ transform: 'translateY(0)' }, { offset: 0.16, transform: 'translateY(12px) rotate(1deg)' }, { transform: 'translateY(-130%) rotate(-3deg)' }], 575, 'cubic-bezier(.6,.04,.67,1)');
