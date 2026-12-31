// 効果音。音のファイルは使わず、その場で作る
let ctx: AudioContext | null = null, out: GainNode | null = null, level = 0.35, quiet = false;
/** 音量は、部屋の画面の「効果音」の設定に合わせる（0 = 消音） */
export function setVolume(v: number) { level = Math.max(0, Math.min(1, v)) * 0.7; if (out) out.gain.value = level; }
/** 演出を飛ばしている間は鳴らさない（たくさんの音が、いちどに鳴ってしまう） */
export function hush(on: boolean) { quiet = on; }
export function unlock() {
  if (ctx) { void ctx.resume(); return; }
  try { ctx = new AudioContext(); out = ctx.createGain(); out.gain.value = level; out.connect(ctx.destination); } catch { ctx = null; }
}
function tone(f0: number, f1: number, sec: number, type: OscillatorType, vol: number, at = 0, wob = 0) {
  if (!ctx || !out || quiet) return;
  const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + sec);
  if (wob) {
    const l = ctx.createOscillator(), lg = ctx.createGain();
    l.frequency.value = wob;
    lg.gain.value = f0 * 0.18;
    l.connect(lg).connect(o.frequency);
    l.start(t);
    l.stop(t + sec);
  }
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + sec);
  o.connect(g).connect(out); o.start(t); o.stop(t + sec + 0.02);
}
function noise(sec: number, f: number, vol: number, at = 0, q = 0.8) {
  if (!ctx || !out || quiet) return;
  const t = ctx.currentTime + at, n = Math.floor(ctx.sampleRate * sec), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 2;
  const s = ctx.createBufferSource(), fl = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = b; fl.type = 'bandpass'; fl.frequency.value = f; fl.Q.value = q; g.gain.value = vol; s.connect(fl).connect(g).connect(out); s.start(t);
}
export const sfx = {
  rattle: (i: number) => noise(0.035, 1700 + (i % 4) * 260, 0.22, 0, 1.6),
  stop: (i: number) => { tone(420 + i * 60, 640 + i * 70, 0.1, 'square', 0.12); noise(0.06, 900, 0.4); },
  add: (i: number) => { const f = 392 * 2 ** (i * 2 / 12); tone(f, f * 1.02, 0.16, 'triangle', 0.36); noise(0.08, 420, 0.5); },
  slam: () => { tone(150, 52, 0.4, 'sine', 1); noise(0.25, 700, 0.8); [784, 988, 1175].forEach(f => tone(f, f, 0.45, 'triangle', 0.16, 0.03)); },
  whoosh: () => noise(0.4, 620, 0.5, 0, 0.7),
  stomp: () => { tone(95, 38, 0.32, 'sine', 1); noise(0.22, 200, 0.9); },
  grow: () => { tone(180, 760, 0.7, 'triangle', 0.3, 0, 9); noise(0.4, 900, 0.3, 0.25); },
  charge: () => { tone(120, 1300, 0.6, 'sawtooth', 0.12, 0, 34); tone(240, 1900, 0.6, 'sine', 0.16); },
  laser: () => { tone(1900, 160, 0.55, 'sawtooth', 0.22, 0, 40); noise(0.7, 1500, 0.6, 0, 0.4); tone(90, 40, 0.5, 'sine', 0.8); },
  crumble: () => { for (let i = 0; i < 7; i++) noise(0.16, 240 + (i % 3) * 120, 0.6, i * 0.11); tone(110, 40, 0.8, 'sine', 0.5); },
  sizzle: () => { noise(1.1, 5200, 0.38, 0, 0.5); noise(0.9, 3100, 0.25, 0.1, 0.6); },
  rumble: () => { tone(62, 40, 1.0, 'sawtooth', 0.28, 0, 13); noise(0.9, 130, 0.8, 0, 0.6); },
  slip: () => tone(1100, 420, 0.5, 'sine', 0.2, 0, 7),
  up: () => { [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.12, 'triangle', 0.28, i * 0.07)); },
  freeze: () => { [1568, 2093, 2637, 3136].forEach((f, i) => tone(f, f * 1.01, 0.22, 'sine', 0.14, i * 0.07)); },
  deal: () => noise(0.07, 2200, 0.35, 0, 0.6),
  take: () => { tone(660, 990, 0.12, 'triangle', 0.32); tone(990, 1320, 0.12, 'triangle', 0.24, 0.08); },
  fuse: () => {
    tone(110, 880, 0.55, 'sawtooth', 0.14, 0, 20);
    [523, 659, 784, 1047, 1319].forEach((f, i) => { tone(f, f, 0.5, 'triangle', 0.24, 0.5 + i * 0.045); });
    noise(0.5, 3000, 0.4, 0.5, 0.4);
    tone(130, 65, 0.6, 'sine', 0.7, 0.5);
  },
  /** ドラムロール（sec 秒）と、締めの一打 */
  drum: (sec: number) => { const n = Math.round(sec * 22); for (let i = 0; i < n; i++) noise(0.05, 260 + (i % 2) * 50, 0.22 + 0.4 * i / n, i / 22, 1.1); tone(140, 60, 0.3, 'sine', 0.8, sec); noise(0.3, 3800, 0.5, sec, 0.4); },
  fanfare: () => {
    [[523, 0], [523, 0.14], [523, 0.28], [698, 0.42], [659, 0.72], [784, 0.9]].forEach(([f, at], i) => { const s = i === 5 ? 1.1 : i > 2 ? 0.3 : 0.13; for (const k of [1, 1.26, 1.5]) tone(f * k, f * k, s, 'triangle', 0.17, at); tone(f / 2, f / 2, s, 'square', 0.05, at); });
    noise(0.6, 5200, 0.3, 0.9, 0.4);
  },
  tap: () => tone(620, 820, 0.07, 'triangle', 0.25),
  hop: () => tone(260, 520, 0.14, 'triangle', 0.3),
  land: () => noise(0.12, 500, 0.5),
  boing: () => { tone(180, 620, 0.32, 'triangle', 0.5, 0, 16); },
  tick: (i: number) => tone(700 + i * 22, 700 + i * 22, 0.05, 'square', 0.06),
  gong: () => { tone(392, 390, 0.9, 'sine', 0.4); tone(588, 584, 0.7, 'sine', 0.2); },
  phew: () => { noise(0.35, 1400, 0.25, 0, 0.6); tone(740, 520, 0.28, 'sine', 0.12, 0.05); },
  uhoh: () => { tone(520, 500, 0.12, 'square', 0.1); tone(390, 370, 0.2, 'square', 0.1, 0.16); },
  drip: () => { tone(900, 260, 0.5, 'sine', 0.35); tone(1200, 500, 0.09, 'sine', 0.25, 0.5); tone(1000, 420, 0.09, 'sine', 0.25, 0.66); },
  thud: () => { tone(130, 50, 0.24, 'sine', 0.9); noise(0.16, 260, 0.8); },
  roll: () => { for (let i = 0; i < 6; i++) noise(0.07, 380 + i * 30, 0.35, i * 0.11); },
  pop: () => { noise(0.22, 900, 1.1, 0, 0.5); tone(300, 90, 0.18, 'square', 0.3); },
  puff: () => noise(0.25, 700, 0.55, 0, 0.5),
  deflate: () => tone(420, 95, 1.5, 'sawtooth', 0.16, 0, 27),
  whirl: () => tone(200, 980, 1.0, 'triangle', 0.22, 0, 11),
  born: () => { tone(420, 980, 0.13, 'triangle', 0.4); tone(980, 1240, 0.1, 'triangle', 0.25, 0.1); },
};
