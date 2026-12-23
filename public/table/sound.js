// Small synthesised sounds: war drums, a horn and the capital's bell. No audio files needed.
let ctx = null, out = null;
export function wake() {
  if (!ctx) {
    ctx = new AudioContext();
    out = ctx.createGain(); out.gain.value = 0.5;
    // A short artificial echo, like a stone hall
    const len = ctx.sampleRate * 2.2, ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3; }
    const rev = ctx.createConvolver(); rev.buffer = ir;
    const wet = ctx.createGain(); wet.gain.value = 0.32;
    out.connect(ctx.destination); out.connect(rev).connect(wet).connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume();
}
const env = (t, peak, decay) => { const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + decay); g.connect(out); return g; };
export function drum(n = 1) {
  if (!ctx) return;
  for (let i = 0; i < n; i++) { const t = ctx.currentTime + i * 0.42, o = ctx.createOscillator(); o.frequency.setValueAtTime(105, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.28); o.connect(env(t, 0.9, 0.75)); o.start(t); o.stop(t + 0.8); }
}
export function bell(n = 1) {
  if (!ctx) return;
  for (let i = 0; i < n; i++) for (const [r, a, d] of [[0.5, 0.3, 5], [1, 0.34, 4], [1.19, 0.2, 3], [1.5, 0.14, 2.4], [2, 0.16, 2], [2.74, 0.08, 1.2]]) { const t = ctx.currentTime + i * 1.7, o = ctx.createOscillator(); o.frequency.value = 208 * r; o.connect(env(t, a * 0.7, d)); o.start(t); o.stop(t + d); }
}
export function horn() {
  if (!ctx) return;
  const t = ctx.currentTime, f = ctx.createBiquadFilter(), g = ctx.createGain();
  f.type = 'lowpass'; f.frequency.setValueAtTime(240, t); f.frequency.linearRampToValueAtTime(900, t + 0.5); f.frequency.linearRampToValueAtTime(300, t + 2);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.24, t + 0.25); g.gain.setValueAtTime(0.24, t + 1.4); g.gain.linearRampToValueAtTime(0, t + 2.1);
  f.connect(g).connect(out);
  for (const h of [110, 110.7, 165]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(h * 0.94, t); o.frequency.linearRampToValueAtTime(h, t + 0.2); o.connect(f); o.start(t); o.stop(t + 2.2); }
}
