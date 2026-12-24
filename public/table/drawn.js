// The drawn map on the big screen: its pictures, the camera, and the hands that move it.
// Finished pictures slide and stretch under the camera, which costs nothing. Only what moves by itself is drawn on
// every frame. A new picture is painted out of sight, one piece a frame, and then faded in.
import { W, H, GW, GH, CELL, cellOf, unpackLand } from '/shared/land.js';
import { makeAtlas, gather, clamp, lerp, smoothstep } from './atlas.js';
import { paint, prepare } from './paint.js';
import { life, battleSpot } from './life.js';

const CLOSEST = 11, BACK = 1.5, MARGIN = 150; // the backdrop: its scale, and how much sea it shows around the board
const PIECE = [1250, 700]; // the largest piece painted in one frame, in real pixels
const RETURN = 20000; // how long the camera stays with the news
const pause = () => new Promise((r) => setTimeout(r, 30));

export class DrawnMap {
  // panels: what lies over the map, so that the whole land can be shown beside it
  constructor(box, panels = []) {
    this.box = box; this.panels = panels;
    const sheet = (on = true) => { const c = document.createElement('canvas'); if (on) box.append(c); return { c, pen: c.getContext('2d'), shown: false, rank: 0, alpha: 1, version: -1 }; };
    this.back = sheet(); this.pics = [sheet(), sheet(), sheet()]; this.live = sheet(); this.scrap = sheet(false);
    this.back.shown = true; this.live.c.style.zIndex = 1000;
    this.calm = matchMedia('(prefers-reduced-motion: reduce)');
    this.version = 0; this.scale = 1; this.fps = 0; this.battle = null; this.resting = true; this.tired = 0;
    this.loop = (now) => { this.raf = requestAnimationFrame(this.loop); this.frame(now); };
    this.hands();
    window.addEventListener('resize', () => { if (!this.resting) this.resize(); });
    document.addEventListener('visibilitychange', () => { this.last = performance.now(); this.pace = []; });
  }

  // ------------------------------------------------------------ one game
  async build(pub, progress) {
    progress(0.15, 'Unrolling the map');
    const r = await fetch('/land.json', { cache: 'no-store' });
    if (!r.ok) throw new Error('The land did not arrive.');
    const land = await r.json();
    if (land.seed !== pub.land.seed) throw new Error('That land belongs to another game.');
    await Promise.all(['20px Fell', 'italic 20px Fell', '20px FellSC'].map((f) => document.fonts.load(f)));
    progress(0.4, 'Drawing hills and rivers'); await pause();
    const at = makeAtlas(unpackLand(land));
    at.onChange = () => { if (this.at === at) this.version++; }; // a shield has loaded
    this.at = at; this.weigh(); gather(at, pub);
    // Every season has its own ground. Made now, a new season never holds up the game.
    for (const s of [0, 1, 2, 3]) { progress(0.7 + s * 0.07, ['Sowing the fields', 'Bringing in the hay', 'Turning the leaves', 'Letting it snow'][s]); await pause(); prepare(at, s); }
    progress(1, 'Inking the borders'); await pause();
    life(document.createElement('canvas').getContext('2d'), at, pub, { x: 0, y: 0, z: 1 }, 1, 0); // sets out the mills, herds and ships
  }

  // The first look at a game: from the capital out to the whole land, or straight to a battle.
  open(pub) {
    Object.assign(this, { flight: null, wish: null, job: null, battle: null, glide: null, passing: false, mark: null, front: null, turning: 0, touched: -1e9, stirred: -1e9, arrived: 0 });
    for (const p of this.pics) p.shown = false;
    this.view = null; this.resize(); this.sync(pub);
    const cap = this.at.w.provinces[0];
    this.view = this.calm.matches ? { ...this.home } : this.aim(cap.x, cap.y, this.home.z * 2.6);
    this.start(this.back); while (this.job) this.piece();
    this.start(this.free(), (p) => this.reveal(p, 0)); while (this.job) this.piece();
    if (!this.battle) this.overview(4);
  }

  rest(on) {
    this.resting = on; this.box.hidden = on; cancelAnimationFrame(this.raf);
    if (on) return;
    if (this.at) this.resize();
    this.last = performance.now(); this.pace = []; this.raf = requestAnimationFrame(this.loop);
  }

  sync(pub) {
    if (pub.phase === 'over') pub = { ...pub, battle: null }; // nobody fights on once the realm has a king
    const old = this.battle, now = pub.battle;
    this.pub = pub;
    // Everything the still picture shows. If any of it changed, a new one is due.
    const mark = JSON.stringify([pub.season, pub.provinces, pub.players.map((p) => [p.color, p.emblem, p.liege]), pub.throne.king, now?.id]);
    if (mark !== this.mark) { this.mark = mark; this.version++; }
    this.battle = now ?? null;
    if (now && now.id !== old?.id) { const s = battleSpot(this.at, now.prov); this.look(s.x, s.y, 8); this.passing = true; }
    if (old && !now) this.arrived = performance.now(); // stay a little, then go back
  }

  // ------------------------------------------------------------ where to look
  resize() {
    const w = window.innerWidth, h = window.innerHeight, whole = this.view && this.home && Math.abs(this.view.z / this.home.z - 1) < 0.01;
    if (this.view && this.w) { this.view.x += (w - this.w) / 2; this.view.y += (h - this.h) / 2; }
    this.w = w; this.h = h; this.home = this.fitLand();
    if (whole) this.view = { ...this.home };
    this.stirred = performance.now(); this.stale = true;
  }

  // Adds up how much land lies in any rectangle. Castles, with their shields and names, count for much more than fields.
  weigh() {
    const { w } = this.at, worth = new Float32Array(GW * GH), sum = (this.sum = new Float64Array((GW + 1) * (GH + 1)));
    let a = GW, b = GH, c = 0, d = 0;
    for (let k = 0; k < worth.length; k++) if (w.main[k]) { const x = k % GW, y = (k / GW) | 0; worth[k] = 1; a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x + 1); d = Math.max(d, y + 1); }
    for (const p of w.provinces) for (let j = -7; j <= 5; j++) for (let i = -12; i <= 12; i++) worth[cellOf(p.x + i * CELL, p.y + j * CELL)] += 9;
    for (let y = 0; y < GH; y++) for (let x = 0, row = 0; x < GW; x++) { row += worth[y * GW + x]; sum[(y + 1) * (GW + 1) + x + 1] = sum[y * (GW + 1) + x + 1] + row; }
    this.land = [a * CELL, b * CELL, c * CELL, d * CELL];
  }

  // The largest view of the whole land that keeps it out from under the panels.
  fitLand() {
    const [a, b, c, d] = this.land, all = this.sum[this.sum.length - 1], edge = 26;
    const cell = (v, max) => clamp(Math.round(v / CELL), 0, max), sum = (x, y) => this.sum[cell(y, GH) * (GW + 1) + cell(x, GW)];
    // A list that fills up over the game (the chronicle, which grows upwards) counts at its full height.
    const rects = this.panels.map((p) => { const r = p.getBoundingClientRect(), tall = parseFloat(getComputedStyle(p).maxHeight) || 0; return { left: r.left, right: r.right, top: r.bottom - Math.max(r.height, tall), bottom: r.bottom, width: r.width }; }).filter((r) => r.width);
    const most = Math.min((this.w - 2 * edge) / (c - a), (this.h - 2 * edge) / (d - b));
    let best = null;
    for (let z = most; z > most * 0.62; z *= 0.98) {
      const roomX = this.w - 2 * edge - (c - a) * z, roomY = this.h - 2 * edge - (d - b) * z;
      for (let i = 0; i <= 12; i++) for (let j = 0; j <= 12; j++) {
        const x = edge + (roomX * i) / 12 - a * z, y = edge + (roomY * j) / 12 - b * z; let under = 0;
        for (const r of rects) { const x0 = (r.left - 8 - x) / z, x1 = (r.right + 8 - x) / z, y0 = (r.top - 8 - y) / z, y1 = (r.bottom + 8 - y) / z; under += sum(x1, y1) - sum(x0, y1) - sum(x1, y0) + sum(x0, y0); }
        const out = [x, y, this.w - x - W * z, this.h - y - H * z], ends = out.filter((v) => v > 0).length; // the edge of the paper shows
        const dark = out.reduce((n, v) => n + Math.max(0, v - 26 * z), 0) / this.w; // and what lies beyond it
        const cost = (1 - z / most) + (under / all) * 9 + ends * 0.02 + dark * 2 + (Math.abs(i - 6) + Math.abs(j - 6)) * 0.002;
        if (!best || cost < best.cost) best = { cost, view: { x, y, z } };
      }
    }
    return best.view;
  }

  // Puts a point a little above the middle, so that the caption lies below it.
  aim(x, y, z) { return { x: this.w / 2 - x * z, y: this.h * 0.43 - y * z, z }; }
  middle(v = this.view) { return [(this.w / 2 - v.x) / v.z, (this.h / 2 - v.y) / v.z]; }
  look(x, y, z = 4.4) {
    const fit = clamp(Math.min(this.w / 1600, this.h / 900), 0.75, 2);
    this.wish = { view: this.aim(x, y, Math.min(CLOSEST, z * fit)) }; this.passing = false; this.glide = null;
  }
  lookProvince(id) { const p = this.at?.w.provinces[id]; if (p) this.look(p.x, p.y, p.kind === 'capital' ? 3.8 : p.kind === 'home' ? 4.2 : 4.6); }
  lookVillage(id) { const v = this.at?.w.villages[id]; if (v) this.look(v.x, v.y, 7); }
  overview(secs) { this.wish = { view: { ...this.home }, secs }; this.passing = false; this.glide = null; }

  pick(clientX, clientY) {
    if (!this.at) return null;
    const { w } = this.at, x = (clientX - this.view.x) / this.view.z, y = (clientY - this.view.y) / this.view.z;
    if (x < 0 || y < 0 || x >= W || y >= H) return null;
    const k = cellOf(x, y);
    return w.L[k] > 0 ? w.own[k] : null;
  }

  // ------------------------------------------------------------ hands
  hands() {
    const { box } = this, on = new Map(); let moved = 0, gap = 0, speed = [0, 0], at = 0;
    this.keys = new Set(); this.wheel = { x: 0, y: 0, left: 0 };
    box.addEventListener('pointerdown', (e) => {
      try { box.setPointerCapture(e.pointerId); } catch { /* the finger is already gone */ }
      on.set(e.pointerId, [e.clientX, e.clientY]); if (on.size === 1) moved = 0; gap = 0; speed = [0, 0]; this.glide = null;
    });
    box.addEventListener('pointermove', (e) => {
      const p = on.get(e.pointerId); if (!p || !this.view) return;
      const dx = e.clientX - p[0], dy = e.clientY - p[1], now = performance.now();
      moved += Math.hypot(dx, dy); if (moved < 5) return; // a click may tremble
      on.set(e.pointerId, [e.clientX, e.clientY]); this.touch();
      if (on.size === 1) {
        const dt = Math.max(4, now - at); at = now;
        speed = speed.map((v, i) => lerp(v, ([dx, dy][i] / dt) * 1000, 0.4));
        this.view.x += dx; this.view.y += dy; this.hold();
      } else {
        const [a, b] = [...on.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        this.view.x += dx / 2; this.view.y += dy / 2;
        if (gap) this.zoom((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, d / gap);
        gap = d; speed = [0, 0];
      }
    });
    const up = (e) => {
      if (!on.delete(e.pointerId)) return;
      gap = 0;
      if (!on.size && moved >= 5 && performance.now() - at < 60 && !this.calm.matches && Math.hypot(...speed) > 120) this.glide = speed;
    };
    box.addEventListener('pointerup', up); box.addEventListener('pointercancel', up);
    box.addEventListener('wheel', (e) => {
      e.preventDefault(); if (!this.view) return;
      const step = e.deltaY * (e.deltaMode ? 33 : 1) * (e.ctrlKey ? 0.009 : 0.0017);
      this.touch(); this.wheel = { x: e.clientX, y: e.clientY, left: clamp(this.wheel.left - step, -1.4, 1.4) };
    }, { passive: false });
    const KEYS = { ArrowLeft: [1, 0, 0], ArrowRight: [-1, 0, 0], ArrowUp: [0, 1, 0], ArrowDown: [0, -1, 0], '+': [0, 0, 1], '=': [0, 0, 1], '-': [0, 0, -1] };
    this.push = () => [...this.keys].reduce((s, k) => s.map((v, i) => v + KEYS[k][i]), [0, 0, 0]);
    window.addEventListener('keydown', (e) => { if (this.resting || !this.view || !KEYS[e.key] || e.ctrlKey || e.metaKey || document.querySelector('dialog[open]')) return; e.preventDefault(); this.touch(); this.keys.add(e.key); });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key)); window.addEventListener('blur', () => this.keys.clear());
  }
  get held() { return performance.now() - this.touched < 12000; } // somebody is looking around right now
  // Somebody moves the map: the camera stops what it was doing, and stays where they leave it.
  touch() {
    this.touched = this.stirred = performance.now(); this.wish = null; this.passing = false; this.stale = true;
    if (this.job?.trip) this.job = null;
    if (this.flight) { if (this.flight.pic.alpha > 0.5) this.front = this.flight.pic; this.flight = null; }
  }
  zoom(x, y, f) {
    const v = this.view, z = clamp(v.z * f, this.home.z * 0.88, CLOSEST), k = z / v.z;
    v.x = x - (x - v.x) * k; v.y = y - (y - v.y) * k; v.z = z; this.hold();
  }
  hold() { // the middle of the screen never leaves the land
    const v = this.view, [a, b, c, d] = this.land, [x, y] = this.middle();
    v.x += (x - clamp(x, a, c)) * v.z; v.y += (y - clamp(y, b, d)) * v.z;
  }

  // ------------------------------------------------------------ every frame
  frame(now) {
    if (!this.front) return;
    const dt = Math.min(0.1, Math.max(0, (now - this.last) / 1000)), was = `${this.view.x},${this.view.y},${this.view.z}`;
    const painting = !!this.job;
    this.last = now; this.steer(dt, now); this.work(now); this.tune(dt, painting);
    const moving = was !== `${this.view.x},${this.view.y},${this.view.z}`;
    if (moving) this.stale = true;
    // From afar everything moves slowly, and half the frames are enough.
    this.odd = !this.odd;
    if (this.calm.matches ? !this.stale && !this.turning : this.odd && !moving && !this.turning && !this.battle && this.view.z < 2) return;
    this.lay(now); this.breathe(this.calm.matches ? 40 : now / 1000 + 40); this.stale = false;
  }

  steer(dt, now) {
    if (this.flight) return this.fly(dt, now);
    const [kx, ky, kz] = this.push(), { wheel, glide } = this;
    if (kx || ky || kz) { this.touch(); this.view.x += kx * 850 * dt; this.view.y += ky * 850 * dt; this.hold(); if (kz) this.zoom(this.w / 2, this.h / 2, Math.exp(kz * 1.5 * dt)); }
    if (wheel.left) {
      const step = this.calm.matches || Math.abs(wheel.left) < 0.002 ? wheel.left : wheel.left * (1 - Math.exp(-13 * dt));
      wheel.left -= step; this.zoom(wheel.x, wheel.y, Math.exp(step)); this.stirred = now;
    }
    if (glide) {
      this.view.x += glide[0] * dt; this.view.y += glide[1] * dt; this.hold(); this.stirred = now;
      this.glide = Math.hypot(...glide) < 25 ? null : glide.map((v) => v * Math.exp(-4.5 * dt));
    }
    if (this.passing && !this.battle && !this.wish && !this.job && now - this.arrived > RETURN) this.overview();
  }

  // Zooming out a little on the way makes a long flight feel short: van Wijk and Nuij, "Smooth and efficient zooming and panning".
  depart(pic, { view: to, secs }) {
    if (this.calm.matches) { this.view = { ...to }; this.arrived = performance.now(); return this.reveal(pic, 0); }
    const from = { ...this.view }, [x0, y0] = this.middle(from), [x1, y1] = this.middle(to), w0 = this.w / from.z, w1 = this.w / to.z;
    const far = Math.hypot(x1 - x0, y1 - y0), rho = 1.1, r2 = rho * rho; let path, len;
    if (far < 0.5) { const all = Math.log(w1 / w0); len = Math.abs(all) / rho; path = (s) => [s, w0 * Math.exp(s * all)]; } else {
      const bend = (w, sign) => { const b = (w1 * w1 - w0 * w0 + sign * r2 * r2 * far * far) / (2 * w * r2 * far); return Math.log(Math.sqrt(b * b + 1) - b); }, a = bend(w0, 1), z = bend(w1, -1); len = (z - a) / rho;
      path = (s) => { const q = rho * s * len + a; return [ // how far along, and how much land is in view
        (w0 / (r2 * far)) * (Math.cosh(a) * Math.tanh(q) - Math.sinh(a)), (w0 * Math.cosh(a)) / Math.cosh(q)]; };
    }
    const out = to.z < from.z * 0.95, ranks = this.pics.filter((p) => p.shown).map((p) => p.rank);
    for (const p of this.pics) { p.from = p.alpha; p.fade = 0; }
    Object.assign(pic, { shown: true, alpha: out ? 1 : 0, rank: out ? Math.min(...ranks) - 1 : Math.max(...ranks) + 1 });
    this.turning = 0;
    this.flight = { pic, to, out, t: 0, wait: 4, secs: secs ?? clamp(1.1 + len * 0.6, 1.3, 3.2), at: (s) => { const [f, w] = path(s), x = lerp(x0, x1, f), y = lerp(y0, y1, f), z = this.w / w; return { x: this.w / 2 - x * z, y: this.h / 2 - y * z, z }; } };
  }
  fly(dt, now) {
    const f = this.flight; if (f.wait-- > 0) return; // the graphics card is still busy with the picture
    f.t = Math.min(1, f.t + dt / f.secs);
    const s = f.t * f.t * f.t * (f.t * (f.t * 6 - 15) + 10);
    if (f.t === 1) { this.view = { ...f.to }; this.flight = null; this.arrived = now; return this.reveal(f.pic, 0); }
    this.view = f.at(s);
    // The sharper picture lies on top: it comes into focus on the way in, and dissolves on the way out.
    if (f.out) for (const p of this.pics) { if (p !== f.pic) p.alpha = p.from * (1 - smoothstep(0.12, 0.55, s)); } else f.pic.alpha = smoothstep(0.7, 0.98, this.covers(f.pic)) * smoothstep(0, 0.3, s); // not before it nearly fills the screen, or its edges would show
  }

  // ------------------------------------------------------------ pictures
  // Decides what to paint next, and paints one piece of it.
  work(now = 0) {
    if (this.job?.sheet === this.back && this.wish) { this.job = null; this.back.version = -1; } // the backdrop can wait
    if (this.job) return this.piece();
    if (this.flight) return;
    if (this.wish) { const to = this.wish; this.wish = null; this.start(this.free(), (p) => this.depart(p, to), to.view); this.job.trip = true; return; }
    if (this.turning) return;
    const f = this.front, v = this.view, moving = now - this.stirred < 110, away = f.view.x !== v.x || f.view.y !== v.y || f.view.z !== v.z;
    if (f.version !== this.version || away) {
      if (moving && !(away && this.poor() && now - f.born > 900)) return;
      this.start(this.free(), (p) => this.reveal(p, f.version === p.version ? 160 : f.season !== p.season ? 2000 : 700));
    } else if (moving) return; else if (this.back.version !== this.version) this.start(this.back);
    else if (!this.battle && v.z < this.home.z * 1.3 && now > (this.ahead ?? 0)) this.ahead = now + (prepare(this.at, this.pub.season) ? 250 : 3000); // close-up pictures, one by one, for whoever zooms in next. Made close up, they would show as a stutter
  }
  poor() { // the picture is too coarse, or leaves too much of the screen to the backdrop
    return this.view.z / this.front.view.z > 2.2 || this.covers(this.front) < 0.5;
  }
  covers(p) { // how much of the screen a picture fills, from 0 to 1
    const v = this.view, k = v.z / p.view.z, x = v.x - p.view.x * k, y = v.y - p.view.y * k;
    return (Math.max(0, Math.min(this.w, x + p.w * k) - Math.max(0, x)) * Math.max(0, Math.min(this.h, y + p.h * k) - Math.max(0, y))) / (this.w * this.h);
  }
  free() { const p = this.pics.find((q) => !q.shown) ?? this.pics.filter((q) => q !== this.front).sort((a, b) => a.rank - b.rank)[0]; p.shown = false; return p; }

  start(sheet, done, view = this.view) {
    const back = sheet === this.back, dpr = back ? 1 : Math.min(1.5, Math.max(1, window.devicePixelRatio || 1));
    const w = Math.round(back ? (W + 2 * MARGIN) * BACK : this.w * dpr), h = Math.round(back ? (H + 2 * MARGIN) * BACK : this.h * dpr), { c } = sheet;
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; c.style.width = w / dpr + 'px'; c.style.height = h / dpr + 'px'; }
    Object.assign(sheet, { w: w / dpr, h: h / dpr, view: back ? { x: MARGIN * BACK, y: MARGIN * BACK, z: BACK } : { ...view }, version: this.version, season: this.pub.season });
    const cols = Math.ceil(w / PIECE[0]), rows = Math.ceil(h / PIECE[1]);
    this.job = { sheet, done, dpr, pub: this.pub, cols, rows, next: 0, pw: Math.ceil(w / cols), ph: Math.ceil(h / rows) };
  }
  piece() {
    const j = this.job, { sheet, dpr, pw, ph } = j, { c, pen } = this.scrap, x = (j.next % j.cols) * pw, y = Math.floor(j.next / j.cols) * ph;
    if (c.width !== pw || c.height !== ph) { c.width = pw; c.height = ph; }
    paint(pen, this.at, j.pub, { x: sheet.view.x - x / dpr, y: sheet.view.y - y / dpr, z: sheet.view.z, wide: sheet === this.back ? W : this.w }, dpr);
    sheet.pen.drawImage(c, x, y);
    if (++j.next === j.cols * j.rows) { this.job = null; j.done?.(sheet); this.stale = true; }
  }
  reveal(pic, ms) {
    const top = Math.max(0, ...this.pics.filter((p) => p.shown && p !== pic).map((p) => p.rank));
    Object.assign(pic, { shown: true, rank: top + 1, alpha: 0, born: performance.now(), fade: this.calm.matches ? 0 : ms });
    this.front = pic; this.turning = 1; this.stale = true;
    if (!pic.fade) this.settle();
  }
  settle() { // the new picture covers everything, the older ones are free again
    for (const p of this.pics) if (p !== this.front) p.shown = false;
    Object.assign(this.front, { alpha: 1, rank: 1 }); this.turning = 0;
  }

  // Slides every picture to where the camera wants it.
  lay(now) {
    if (this.turning) { const f = this.front; f.alpha = smoothstep(f.born, f.born + f.fade, now); if (f.alpha === 1) this.settle(); }
    for (const p of [this.back, ...this.pics]) {
      const s = p.c.style; s.visibility = p.shown ? 'visible' : 'hidden'; if (!p.shown) continue;
      const k = this.view.z / p.view.z;
      s.transform = `matrix(${k},0,0,${k},${this.view.x - p.view.x * k},${this.view.y - p.view.y * k})`; s.opacity = p.alpha; s.zIndex = p.rank + 100;
    }
  }
  breathe(t) {
    const { c, pen } = this.live, w = Math.round(this.w * this.scale), h = Math.round(this.h * this.scale);
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; c.style.width = this.w + 'px'; c.style.height = this.h + 'px'; }
    pen.setTransform(1, 0, 0, 1, 0, 0); pen.clearRect(0, 0, w, h);
    life(pen, this.at, this.pub, this.view, this.scale, t);
  }

  // Gives up sharpness in what moves before it gives up smoothness.
  tune(dt, painting) {
    if (painting || !dt || dt >= 0.1) return;
    this.pace.push(dt); if (this.pace.length < 45) return;
    const mid = this.pace.sort((a, b) => a - b)[this.pace.length >> 1], now = performance.now(), most = Math.max(1, window.devicePixelRatio || 1);
    this.pace = []; this.fps = Math.round(1 / mid); // the middle one: a single late frame says nothing
    if (mid > 1 / 42) { this.scale = Math.max(0.6, this.scale * 0.85); this.tired = now + 20000; }
    else if (mid < 1 / 55 && now > this.tired && this.scale < most) this.scale = Math.min(most, this.scale * 1.12);
  }
}
