// The drawn map: battles in the open field and the men around a siege. Called by life.js on every frame.
// The screen must never show who is winning: both sides lose men at the same pace, and the line sways by chance alone.
import { W, H, GW, GH, CELL, cellOf } from '/shared/land.js';
import { TAU, lerp, clamp, smoothstep } from './atlas.js';
import { siegeCamp } from './paint.js';
import { POSE, DUST, SMOKE, put, puff, hash, soldiers, archers, horsemen, bearer, flags, wave, flames, glow, bird, stain } from './figures.js';

const LOCALS = '#8b8272', SQUASH = 0.62; // the ground is seen at a slant
export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// ------------------------------------------------------------------ where they fight
// The flattest dry open ground near the town. The armies need about 80 by 56 units.
export function battleSpot(at, prov) {
  const kept = (at.spots ??= {}); if (kept[prov]) return kept[prov];
  const { w } = at, p = w.provinces[prov], cost = new Float32Array(GW * GH), add = (x, y, r, v) => { for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (Math.hypot(i, j) <= r + 0.3 && x + i * CELL >= 0 && x + i * CELL < W && y + j * CELL >= 0 && y + j * CELL < H) cost[cellOf(x + i * CELL, y + j * CELL)] += v; };
  for (let k = 0; k < cost.length; k++) cost[k] = (w.L[k] > 3 ? 0 : 60) + (at.wet[k] ? 8 : 0) + Math.max(0, w.E[k] - 0.22) * 14 + at.woods[k] * 7 + (at.farms.taken[k] ? 1 : 0);
  for (const r of at.relief) if (r.kind === 'peak') add(r.x, r.y, 0, 6);
  for (const v of w.villages) { add(v.x, v.y, 3, 6); add(v.x, v.y, 5, 2); } for (const q of w.provinces) add(q.x, q.y, 5, 8); for (const l of [...w.roads, ...w.tracks]) for (const [x, y] of l) add(x, y, 0, 0.5);
  let best = null;
  for (let y = 30; y < H - 30; y += 6) for (let x = 40; x < W - 40; x += 6) {
    const d = Math.hypot(x - p.x, y - p.y); if (d < 42 || d > 130) continue; let s = Math.abs(d - 54) * 0.7 + (w.own[cellOf(x, y)] === prov ? 0 : 60);
    for (let j = -28; j <= 28; j += 4) for (let i = -40; i <= 40; i += 4) if ((i / 42) ** 2 + (j / 30) ** 2 < 1) s += cost[cellOf(x + i, y + j)];
    if (!best || s < best.s) best = { s, x, y };
  }
  const { x, y } = best ?? { x: p.x + 40, y: p.y + 10 }, tilt = (hash(prov, w.seed % 997) - 0.5) * 0.5;
  return (kept[prov] = { x, y, dir: p.x >= x ? tilt : Math.PI + tilt }); // the attackers face the town
}

// ------------------------------------------------------------------ the battle
const FILES = 24, RANKS = 4, SIZE = 1.3, STOP = 9, CHARGE = 11.2, CLASH = 12.6;
const fileAt = (f) => (f - 11.5) * 1.8 + (((f / 8) | 0) - 1) * 1.9; // three companies with a gap between them
// How far each army still is from the middle: marching up, waiting while the archers shoot, then the charge.
const far = (T) => (T < STOP ? 7.5 + (STOP - T) * 2.5 : T < CHARGE ? 7.5 : 7.5 * (1 - clamp((T - CHARGE) / (CLASH - CHARGE), 0, 1) ** 1.5));
const heave = (f, v, T) => smoothstep(CLASH, CLASH + 5, T) * (1.9 * Math.sin(T * 0.13 + f.a) + 1.2 * Math.sin(T * 0.21 + f.b) + 1.7 * Math.sin(v * 0.2 + T * 0.24 + f.b) + 0.9 * Math.sin(v * 0.47 - T * 0.33 + f.a));
const part = (f, v, T) => 1.5 + 3.4 * smoothstep(CLASH, CLASH + 3, T) * Math.max(0, Math.sin(T * 0.42 + v * 0.13 + f.b) * 0.7 + Math.sin(T * 0.23 - v * 0.21 + f.a) * 0.5 - 0.42); // the lines draw apart, then close again
const volley = (T, side) => { const k = Math.floor((T - 4.6 - side * 2.4) / 7.6); return { k, p: T - (4.6 + side * 2.4 + k * 7.6) }; };

function muster(at, b, t) {
  const spot = battleSpot(at, b.prov), s = b.id * 7.13 + b.prov; return { id: b.id, att: b.att, def: b.def, start: t, ...spot, c: Math.cos(spot.dir), s: Math.sin(spot.dir), a: hash(s, 1) * TAU, b: hash(s, 2) * TAU, seed: s };
}
export function battles(e) {
  const { at, pub, t } = e, now = pub.battle, all = (at.fights ??= []);
  for (const f of all) if (f.end == null && f.id !== now?.id) f.end = t;
  if (now && !all.some((f) => f.id === now.id)) all.push(muster(at, now, calm() ? t - 45 : t));
  if (all.length) at.fights = all.filter((f) => f.end == null || (t - f.end < 6 && !calm()));
  for (const f of at.fights) if (f.x > e.x0 - 50 && f.x < e.x1 + 50 && f.y > e.y0 - 36 && f.y < e.y1 + 36) fight(e, f);
}
const crowd = []; // everybody on the field, sorted so that nearer men stand in front
const stand = (s, col, row, x, y, k = 1, flag = null) => crowd.push({ s, col, row, x, y, k: k * SIZE, flag });
function fight(e, f) {
  const { ctx, t, z } = e, px = e.px * SIZE, T = Math.max(0, t - f.start), over = f.end == null ? 0 : Math.max(0, t - f.end), D = far(T) + over * 2.9, melee = T > CLASH && !over, back = over > 0;
  const fade = smoothstep(0, 1.6, T) * (1 - smoothstep(3.4, 5.6, over)), X = (u, v) => f.x + (u * f.c - v * f.s) * SIZE, Y = (u, v) => f.y + (u * f.s + v * f.c) * SQUASH * SIZE, right = f.c > 0;
  const sides = [f.att, f.def].map((id) => { const h = e.pub.players[id], folk = !h, color = h ? h.color : LOCALS; return { color, folk, foot: soldiers(color, px, folk), bow: archers(color, px, folk), ride: horsemen(color, px, folk), bear: bearer(color, px, folk), flag: flags(color, h?.emblem, px * 0.62) }; });
  crowd.length = 0;
  // Trampled ground, darker the longer they fight.
  f.mud ??= stain([58, 43, 28], (f.seed * 100) | 0); ctx.globalAlpha = clamp(T * 0.012, 0, 0.62) * (1 - smoothstep(2.5, 6, over)); ctx.drawImage(f.mud, f.x - 36, f.y - 28, 72, 56);
  const lines = []; for (let i = 0; i < FILES; i++) { const v = fileAt(i); lines.push([v, heave(f, v, T), part(f, v, T), heave(f, v, T - 0.15), part(f, v, T - 0.15)]); }
  const DW = far(Math.max(0, T - 0.15)) + Math.max(0, over - 0.15) * 2.9;
  ctx.globalAlpha = fade;
  for (const side of [0, 1]) {
    const g = side ? 1 : -1, S = sides[side], row = (side ? !right : right) === !back ? 0 : 1, foe = volley(T, 1 - side), rain = !over && foe.k >= 0 && foe.p > 2 && foe.p < 3.4;
    for (let i = 0; i < FILES; i++) {
      const [v, F, G, F0, G0] = lines[i], id = i + side * 40, every = 17 + hash(id, 3) * 26, first = CLASH + 1.5 + hash(id, 4) * every, c = T < first ? 0 : Math.floor((T - first) / every) + 1, since = T - first - (c - 1) * every;
      const speed = Math.abs(F + g * (G / 2 + D) - F0 - g * (G0 / 2 + DW)) / 0.15, closing = G < G0 - 0.12 || (T > CHARGE && T < CLASH);
      // The last men of this file to fall lie where they fell.
      for (let q = 1; q <= Math.min(2, c); q++) { const n = c - q, T1 = first + n * every, s1 = T - T1, u = heave(f, v, T1) + g * (part(f, v, T1) / 2 + 0.2), kind = (hash(id, n) * 3) | 0, pose = s1 < 0.3 ? POSE.reel : s1 < 0.6 ? POSE.fall : POSE.lie, a = q === 2 ? 1 - since / every : 1; ctx.globalAlpha = fade * a; put(ctx, S.foot, pose, kind * 2 + (((side ? !right : right) ? 0 : 1) + (pose === POSE.lie && hash(n, id) < 0.4 ? 1 : 0)) % 2, X(u, v), Y(u, v) + (hash(n, id) - 0.5) * 1.2, SIZE); }
      ctx.globalAlpha = fade;
      for (let r = 0; r < RANKS; r++) { // when the first man falls the others step up, and a fresh man joins from behind
        const n = c + r, h = hash(id, n), h2 = hash(id + 7, n), late = c ? 1 - smoothstep(0.7 + r * 0.35, 2.3 + r * 0.35, since) : 0, rank = r + late * (r === RANKS - 1 ? 3.4 : 1), loose = T > CLASH ? 1 : 0.35;
        let u = F + g * (G / 2 + D + rank * 1.65 + (h - 0.5) * 0.9 * loose), y = v + (h2 - 0.5) * 1.1 * loose + (melee ? Math.sin(T * (0.5 + h * 0.5) + h2 * 9) * 0.22 : 0), pose = POSE.brace; const kind = (h * 3) | 0, moving = speed > 0.5 || (late > 0.02 && late < 0.98), step = (Math.floor(Math.abs(u) / 0.36 + h * 4) & 3);
        if (moving) pose = (closing || back ? POSE.run : POSE.walk) + step; else if (T < CLASH) pose = T > CHARGE - 1 ? POSE.brace : POSE.walk;
        if (back) pose = POSE.walk + step;
        if (melee && rank < 1.7 && !(moving && closing)) { // thrust, recover, take the next blow on the shield
          const p = (T / (1.25 + h * 1.5) + h2 * 5) % 1, near = G < 2.6; if (near && (rank < 0.7 || (kind !== 1 && p < 0.34))) { if (p < 0.16) pose = POSE.draw; else if (p < 0.34) { pose = POSE.thrust; u -= g * 0.45; } else if (p < 0.46) pose = POSE.swing; else if (p < 0.72) { pose = POSE.block; u += g * 0.16; } } else if (!moving && p > 0.6) pose = POSE.block;
        }
        if (rain && rank > 0.7 && h < 0.7) pose = POSE.block;
        stand(S.foot, pose, kind * 2 + row, X(u, y), Y(u, y));
      }
    }
    // Banners, archers, and the captain on his horse.
    const near = (i, r) => { const [v, F, G] = lines[i]; return [F + g * (G / 2 + D + r), v]; }, going = T < STOP || (T > CHARGE && T < CLASH) || back, march = (u, off) => Math.floor(Math.abs(u) / 0.36 + off) & 3;
    for (const i of [3, 12, 20]) { const [u, v] = near(i, 3.8), x = X(u, v + 0.8), y = Y(u, v + 0.8); stand(S.bear, going ? march(u, i) : 4, row, x, y, 1, [S.flag, i / 24, row ? -0.42 : 0.42]); }
    const shot = volley(T, side);
    for (let i = 0; i < 18; i++) { const h = hash(i + side * 50, 9), u = g * (D + 10.6 + (i % 2) * 1.9 + h * 0.6), v = (i - 8.5) * 2.05 + (h - 0.5), q = shot.p - 1.5 - h * 0.5; stand(S.bow, going ? march(u, h * 4) : !over && T > STOP - 5 && q > -1.3 && q < 0 && shot.k >= 0 ? 4 : q >= 0 && q < 0.5 && shot.k >= 0 ? 5 : 6, row, X(u, v), Y(u, v)); }
    { const v = Math.sin(T * 0.1 + f.a + side * 2) * 15, dv = Math.cos(T * 0.1 + f.a + side * 2) * f.s * -1, u = g * (D + 8.4); stand(S.ride, going ? 6 + march(u, 0) : 6 + (Math.floor(Math.abs(v) * 1.8) & 3), 2 + (going || Math.abs(dv) < 0.2 ? row : dv > 0 ? 0 : 1), X(u, v), Y(u, v), 1.06); }
    // Horsemen on both wings ride through each other, turn and come again. In the end each side rides home.
    for (let i = 0; i < 16; i++) {
      const wing = i & 1 ? 1 : -1, n = i >> 1, phase = Math.max(0, T - CLASH + 1.2) * 0.4 - (n % 4) * 0.07, q = Math.max(0, phase), h = hash(i + side * 30, 6), ride = lerp(Math.cos(q), 1, smoothstep(0, 3, over)), u = g * (ride * 12.5 + (over ? 0 : D) * 0.9 + (n >> 2) * 2.4 * Math.sign(ride)) + g * over * 2.9, v = wing * (28.5 + ((n % 4) - 1.5) * 2) + g * Math.sin(q) * 1.4 + (h - 0.5) * 1.2;
      const fast = Math.abs(Math.sin(q)) > 0.25 && !back, ahead = back ? 1 : Math.sin(q) >= -0.05 ? -1 : 1, face = (g * ahead > 0) === right ? 0 : 1, roll = Math.abs(u) + h * 4;
      stand(S.ride, fast ? Math.floor(roll / 0.62) % 6 : going || back ? 6 + (Math.floor(roll / 0.45) & 3) : 10, (h > 0.5 ? 2 : 0) + face, X(u, v), Y(u, v));
    }
  }
  crowd.sort((a, b) => a.y - b.y);
  for (const m of crowd) { put(ctx, m.s, m.col, m.row, m.x, m.y, m.k); if (m.flag) put(ctx, m.flag[0], wave(t, m.flag[1]), 0, m.x + m.flag[2], m.y - 5.8, 0.8); }
  // Arrows, in one path for those in the air and one for those stuck in the ground.
  if (z > 1.6) { const fly = [], stuck = []; for (const side of [0, 1]) { const g = side ? 1 : -1, cur = volley(T, side); for (const last of [0, 1]) { const k = cur.k - last, p0 = cur.p + last * 7.6; if (k < 0 || over) continue; for (let i = 0; i < 18; i++) for (const m of [0, 1]) { const h = hash(i + side * 50, 9), a = p0 - 1.5 - h * 0.5 - m * 0.35, p = a / 1.45; if (p < 0 || p > 3.4) continue; const j = hash(i + k * 31, side + m * 3), v0 = (i - 8.5) * 2.05, u0 = g * (D + 10.6), u1 = -g * (D + 2.5 + j * 8), v1 = v0 + (hash(j * 99, k) - 0.5) * 9; if (p >= 1) { stuck.push(X(u1, v1), Y(u1, v1), (X(u1, v1) - X(u0, v0)) > 0 ? 1 : -1); continue; } const path = (s) => [X(lerp(u0, u1, s), lerp(v0, v1, s)), Y(lerp(u0, u1, s), lerp(v0, v1, s)) - 1.7 * (1 - s) - 34 * s * (1 - s)]; fly.push(...path(p), ...path(Math.min(1, p + 0.04))); } } }
    ctx.strokeStyle = '#2f241b'; ctx.lineWidth = Math.max(0.09, 0.8 / z); ctx.beginPath(); for (let i = 0; i < fly.length; i += 4) { ctx.moveTo(fly[i], fly[i + 1]); ctx.lineTo(fly[i + 2], fly[i + 3]); } ctx.stroke();
    ctx.globalAlpha = fade * 0.7; ctx.beginPath(); for (let i = 0; i < stuck.length; i += 3) { ctx.moveTo(stuck[i], stuck[i + 1]); ctx.lineTo(stuck[i] - stuck[i + 2] * 0.45, stuck[i + 1] - 0.75); } ctx.stroke(); }
  // Dust under the feet and behind the horses. It hangs where it was raised, and drifts off with the wind.
  const settle = 1 - smoothstep(1.5, 5.5, over); for (let i = 0; i < 58; i++) {
    const life = 2.6 + hash(i, 1) * 2.4, n = Math.floor(T / life + hash(i, 2)), p = (T / life + hash(i, 2)) % 1, born = T - p * life; if (born < 0) continue; const h = hash(i, n), h2 = hash(n, i + 3), g = i & 1 ? 1 : -1, d = far(born); let u, v;
    if (i < 34) { v = (h - 0.5) * 48; u = heave(f, v, born) + g * (d + h2 * (d > 0 ? 7 : 3)); } else { const q = Math.max(0, born - CLASH + 1.2) * 0.4; v = (h > 0.5 ? 1 : -1) * (28.5 + (h2 - 0.5) * 7); u = g * (Math.cos(q) * 12.5 + d * 0.9); if (Math.abs(Math.sin(q)) < 0.3 && d === 0) continue; }
    ctx.globalAlpha = Math.min(1, p * 5) * (1 - p) ** 1.3 * 0.42 * settle * smoothstep(0, 2, T); puff(ctx, DUST, i, X(u, v) + p * 4 * e.wind, Y(u, v) - 0.4 - p * 3, 1.2 + p * 4.4);
  }
  // Crows wait above.
  ctx.globalAlpha = fade * 0.85 * smoothstep(14, 22, T); ctx.strokeStyle = '#1e1b1c'; ctx.lineWidth = 0.34; ctx.beginPath(); for (let i = 0; i < 7; i++) { const a = t * (0.2 + i * 0.012) + i * 2.3; bird(ctx, f.x + Math.cos(a) * (16 + i * 2.6), f.y - 25 + Math.sin(a) * (5 + i * 0.6), 0.75, Math.sin(t * 5 + i * 2) * clamp(Math.sin(t * 0.7 + i) * 2, 0, 1)); } ctx.stroke(); ctx.globalAlpha = 1;
}

// ------------------------------------------------------------------ the siege
export function siege(e, p, s) {
  const { ctx, at, pub, t, px, z, big } = e, by = pub.players[pub.provinces[p.id].siege.by]; if (!by) return;
  const camp = siegeCamp(at, pub, p.id), k = p.big ?? 1, c = Math.cos(camp.dir), n = Math.sin(camp.dir), right = c > 0, id = p.id * 13, g = right ? 1 : -1;
  const put2 = (f, l) => [camp.x + (f * c - l * n) * k, camp.y + (f * n + l * c) * 0.72 * k]; // towards the town, and across
  // Camp fires.
  const fire = flames(px * 0.6), fires = [put2(1.9, -2.7), put2(2, 2.5), put2(-3.2, 0.2)]; for (const [i, [x, y]] of fires.entries()) { ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.5 + Math.sin(t * 9 + i * 3) * 0.08; glow(ctx, x, y - 0.4, 3.4 * big); ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; put(ctx, fire, (t * 11 + i * 5) % 12 | 0, i & 1, x, y, 0.55 * big); e.hearth(x, y - 1.2, i * 0.37, big, SMOKE, 6); }
  // Men stand at the fires and walk the camp. Bowmen shoot from behind the stakes, and the town shoots back.
  if (z > 1.5) {
    const foot = soldiers(by.color, px, false), bow = archers(by.color, px, false), bowman = (i) => { const h = hash(i, id + 4); return [...put2(9.2 + (i % 2) * 1.5, (i - 4.5) * 1.75 + h), h, 6 + h * 3]; }; crowd.length = 0;
    for (let i = 0; i < 26; i++) { const h = hash(i, id), h2 = hash(id, i), walks = i % 3 === 0, a = t * 0.07 + h * TAU, f = fires[i % 3], [x, y] = walks ? put2(Math.cos(a) * 8 - 1, Math.sin(a) * (8 + h2 * 3)) : [f[0] + Math.cos(h * TAU) * (1.7 + h2), f[1] + Math.sin(h * TAU) * (0.9 + h2 * 0.6)]; stand(foot, POSE.walk + (walks ? Math.floor(a * 26) & 3 : 0), ((h2 * 3) | 0) * 2 + (walks ? (Math.sin(a) * c + Math.cos(a) * n > 0 ? 1 : 0) : Math.cos(h * TAU) > 0 ? 1 : 0), x, y); }
    for (let i = 0; i < 10; i++) { const [x, y, h, beat] = bowman(i), q = (t / beat + h) % 1; stand(bow, q < 0.2 ? 4 : q < 0.26 ? 5 : 6, right ? 0 : 1, x, y); }
    crowd.sort((a, b) => a.y - b.y); for (const m of crowd) put(ctx, m.s, m.col, m.row, m.x, m.y, 0.95);
    ctx.strokeStyle = '#2f241b'; ctx.lineWidth = Math.max(0.08, 0.7 / z); ctx.beginPath();
    for (let i = 0; i < 16; i++) { const [x, y, h, beat] = bowman(i % 10), own = i < 10, u = ((((t + (own ? 0 : 3)) / beat + h) % 1) - 0.2) * beat / 1.1; if (u < 0 || u > 1) continue; const wall = [p.x - g * (2 + h * 4) * s, p.y - (4.5 + h) * s], [a, b] = own ? [[x, y - 1.6], wall] : [wall, [x + h * 2, y]], f = (q) => [lerp(a[0], b[0], q), lerp(a[1], b[1], q) - 13 * q * (1 - q)]; ctx.moveTo(...f(u)); ctx.lineTo(...f(Math.min(1, u + 0.08))); }
    ctx.stroke();
  }
  for (const [i, spot] of [put2(6, -9.6), put2(6.4, 10)].entries()) trebuchet(e, spot, [p.x - g * (3 + i * 2.6) * s, p.y - (2.6 + i) * s], i * 6.4 + hash(id) * 9);
  const cloth = flags(by.color, by.emblem, px * 0.6 * big); for (const [i, [f, l, high]] of [[-1, 0, 6.9], [8, -5.6, 5.6], [8, 6.4, 5.6]].entries()) { const [x, y] = put2(f, l), h = high * (i ? big : k); if (i) { ctx.strokeStyle = '#3d2a1d'; ctx.lineWidth = 0.18 * big; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - h); ctx.stroke(); } put(ctx, cloth, wave(t, i * 0.3), 0, x, y - h, 0.6 * big); }
}

// One shot takes 15 seconds: the arm is winched down, waits, swings, and the stone flies in an arc to the wall.
function trebuchet({ ctx, t, z, wind }, [x, y], [tx, ty], off) {
  const q = (t + off) % 15, k = tx > x ? 1 : -1, down = 2.5, up = -0.95, rest = up + Math.sin(q * 5) * 0.22 * Math.exp(-q * 0.7), angle = q < 9 ? lerp(rest, down, smoothstep(1.5, 9, q)) : q < 10.4 ? down : lerp(down, up, clamp((q - 10.4) / 0.45, 0, 1) ** 2), fly = (q - 10.8) / 1.7, hit = q - 12.5 < 0 ? q + 2.5 : q - 12.5;
  const pen = (color, w, ...p) => { ctx.strokeStyle = color; ctx.lineWidth = w; ctx.beginPath(); for (let i = 0; i < p.length; i += 4) { ctx.moveTo(p[i], p[i + 1]); ctx.lineTo(p[i + 2], p[i + 3]); } ctx.stroke(); };
  if (z > 1.3) {
    ctx.save(); ctx.translate(x, y); ctx.scale(k, 1); ctx.fillStyle = 'rgba(28,20,14,.3)'; ctx.beginPath(); ctx.ellipse(0.3, 0.1, 3.4, 0.6, 0, 0, TAU); ctx.fill();
    const legs = [-2.6, 0, 2.6, 0, -1.9, 0, 0, -4.4, 1.9, 0, 0, -4.4, -1, -2, 1, -2]; pen('#2f2017', 0.52, ...legs); pen('#80593a', 0.3, ...legs);
    ctx.translate(0, -4.4); ctx.rotate(-angle * 0.62 + 0.3); pen('#2f2017', 0.42, 1.7, 0, -5.4, 0); pen('#94694a', 0.22, 1.7, 0, -5.4, 0); ctx.save(); ctx.translate(1.7, 0); ctx.rotate(angle * 0.62 - 0.3); ctx.fillStyle = '#2f2017'; ctx.fillRect(-0.85, 0.1, 1.7, 1.75); ctx.fillStyle = '#6d4c31'; ctx.fillRect(-0.7, 0.25, 1.4, 1.45); ctx.restore(); ctx.restore();
  }
  if (fly > 0 && fly < 1) { const X = lerp(x, tx, fly), Y = lerp(y - 9, ty, fly) - 40 * fly * (1 - fly); ctx.fillStyle = '#3f3a35'; ctx.beginPath(); ctx.arc(X, Y, Math.max(0.7, 1.4 / z), 0, TAU); ctx.fill(); }
  if (hit < 4) { for (let i = 0; i < 11; i++) { const p = clamp(hit / (1.6 + hash(i, 3) * 2.2), 0, 1); if (p >= 1) continue; ctx.globalAlpha = (1 - p) * 0.85; puff(ctx, DUST, i, tx + (hash(i, 1) - 0.5) * 9 * p ** 0.5 + wind * 4 * p, ty + 0.8 - hash(i, 2) * 5 * p ** 0.6, 1.3 + p * 4); } ctx.globalAlpha = 1;
    if (hit < 1) { ctx.fillStyle = '#6f665b'; for (let i = 0; i < 8; i++) { const a = -0.4 - hash(i, 8) * 2.4, v = 4 + hash(i, 9) * 5; ctx.fillRect(tx + Math.cos(a) * v * hit, ty + Math.sin(a) * v * hit + 7 * hit * hit, 0.45, 0.45); } } }
}
