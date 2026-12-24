// Shared by every part of the phone: what it knows, and small helpers for drawing.
import { ROLES } from '/content/people.js';
import { icon, GOOD_ICON } from './art.js';

// S: the last message from the server. F: what is filled in on the open sheet.
// draft: a decree that was closed before it was sealed. look: the land tapped on the War map.
// unread: letters newer than this are new. busy: ink or wax is moving, so do not redraw the sheet.
export const G = { S: null, F: {}, draft: null, look: null, unread: 0, busy: false, send: () => false };

export const $ = (id) => document.getElementById(id);
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const cap = (s) => s[0].toUpperCase() + s.slice(1);
export const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// ---------------------------------------------------------------- lookups
export const me = () => G.S.me, pub = () => G.S.pub, player = (i) => pub().players[i], prov = (i) => pub().provinces[i];
export const house = (i) => (i == null ? 'Nobody' : `House ${esc(player(i).house)}`);
export const personById = (id) => [...me().court, ...me().others.flatMap((o) => o.court), ...me().captives].find((n) => n.id === id);
export const title = (r) => ROLES[r]?.title ?? { ruler: 'Ruler', spouse: 'Spouse', heir: 'Heir', captain: 'Captain', courtier: 'Courtier' }[r] ?? cap(r);
export const afford = (o) => Object.entries(o).every(([k, v]) => me().res[k] >= v);

// ---------------------------------------------------------------- html
export const btn = (a, label, cls = '', extra = '') => `<button class="action ${cls}" data-a="${a}" ${extra}>${label}</button>`;
export const good = (g, size = 24) => `<span class="ico ${g}" style="--s:${size}px">${icon(GOOD_ICON[g], size)}</span>`;
export const price = (o) => Object.entries(o).filter(([, v]) => v).map(([g, v]) => `<strong aria-label="${v} ${g}">${good(g, 22)}${v}</strong>`).join('') || 'Nothing';
export const words = (o) => Object.entries(o).filter(([, v]) => v).map(([k, v]) => `${v} ${k}`).join(', ');
export const select = (k, label, rows, cur) => `<label><span class="kicker">${label}</span><select id="s${k}" data-k="${k}">${rows.map(([v, t]) => `<option value="${esc(v)}" ${String(v) === String(cur ?? '') ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`;
export const choice = (rows, cur, a, extra = '') => `<div class="choice">${rows.map(([v, t]) => `<button data-a="${a}" data-v="${v}" ${extra} aria-pressed="${v === cur}">${t}</button>`).join('')}</div>`;

// ---------------------------------------------------------------- talking to the server
const client = Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-');
const waiting = new Map();
let seq = 0;

export function toast(t) { const el = $('toast'); el.textContent = t; el.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('on'), 3400); }
export function submit(message) {
  if (G.send(message)) return true;
  toast('Reconnecting to the game…');
  return false;
}
// Resolves to true once the server has accepted the order, or false if it refused.
export function act(a) {
  const n = ++seq;
  if (!submit({ t: 'act', client, generation: G.S.generation, n, a })) return Promise.resolve(false);
  return new Promise((r) => waiting.set(n, r));
}
export function answered(n, ok) { waiting.get(n)?.(ok); waiting.delete(n); }
export function dropOrders() { for (const r of waiting.values()) r(false); waiting.clear(); }
