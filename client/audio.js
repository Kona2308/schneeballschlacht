// Alle Geräusche werden im Browser erzeugt, es gibt keine Tondateien.
let ctx, out, noise, volume = 0.7;
export function unlock() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume().catch(() => {}); return; }
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  ctx = new AC(); out = ctx.createGain(); out.gain.value = volume; out.connect(ctx.destination);
  noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}
export function setVolume(v) { volume = v; if (out) out.gain.value = v; }
function hiss(vol, len, type, f0, f1, q = 1) {
  if (!ctx || vol < 0.01) return; const t = ctx.currentTime, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noise; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + len);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + len); s.connect(f).connect(g).connect(out); s.start(t, Math.random() * 0.5, len);
}
function tone(vol, len, f0, f1, type = 'sine', delay = 0) {
  if (!ctx || vol < 0.01) return; const t = ctx.currentTime + delay, o = ctx.createOscillator(), g = ctx.createGain(); o.type = type;
  o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + len); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.001, t + len); o.connect(g).connect(out); o.start(t); o.stop(t + len);
}
export const sound = {
  throw: (v = 1) => hiss(0.35 * v, 0.2, 'bandpass', 700, 2200, 1.2),
  splat: (v = 1, big) => { hiss(0.55 * v, big ? 0.5 : 0.17, 'lowpass', big ? 900 : 2600, 200); if (big) tone(0.5 * v, 0.4, 110, 40); },
  step: (v = 1) => hiss(0.1 * v, 0.09, 'bandpass', 1500 + Math.random() * 500, 700, 1.5),
  pack: () => { hiss(0.2, 0.13, 'bandpass', 900, 1500, 2); tone(0.13, 0.09, 420, 640); },
  hit: () => { tone(0.24, 0.12, 920, 1250, 'triangle'); },
  head: () => { tone(0.24, 0.1, 1100, 1500, 'triangle'); tone(0.22, 0.16, 1650, 1900, 'triangle', 0.07); },
  ko: () => [523, 659, 784].forEach((f, i) => tone(0.2, 0.22, f, f, 'triangle', i * 0.08)),
  ouch: () => { hiss(0.5, 0.2, 'lowpass', 1500, 200); tone(0.25, 0.2, 300, 130, 'triangle'); },
  frozen: () => [660, 520, 390, 260].forEach((f, i) => tone(0.2, 0.25, f, f * 0.95, 'triangle', i * 0.11)),
  item: () => [660, 990].forEach((f, i) => tone(0.2, 0.18, f, f * 1.02, 'sine', i * 0.09)),
  end: () => [523, 659, 784, 1047].forEach((f, i) => tone(0.22, 0.4, f, f, 'triangle', i * 0.14)),
};
