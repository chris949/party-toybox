// BGM と効果音。曲・効果音のファイルがあれば Howler.js で鳴らし、ないものはブラウザの中で合成して鳴らす。
// 曲の優先順：各自が端末で選んだ曲 → 同梱の曲（public/audio/manifest.json）→ 内蔵のスーファミ風BGM（audio/snes）
import { Howl } from 'howler';
import { SnesPlayer } from './snes/engine';
import { SONGS } from './snes/songs';
import { deleteCustomTrack, loadCustomTracks, saveCustomTrack } from '../storage/audioFiles';
import { loadSoundMode, loadVolumes, saveSoundMode, saveVolumes, type SoundMode, type Volumes } from '../storage/local';

export type Scene = 'lobby' | 'pick' | 'reveal' | 'result';
export const SCENES: Record<Scene, string> = { lobby: 'ロビー・ホーム', pick: '並び替え（準備・予想）', reveal: '答え合わせ', result: '最終結果' };
export type SfxName = 'click' | 'start' | 'pop' | 'tick' | 'drumroll' | 'fanfare' | 'perfect' | 'fall' | 'saved' | 'shot' | 'boom';

interface Track { url: string; format: string; label: string }

let mode: SoundMode = loadSoundMode();
let vol: Volumes = loadVolumes();
let started = false; // 最初に画面に触れたか（ブラウザの決まりで、それまでは音を出せない）
let scene: Scene = 'lobby';
let playing: { url: string | null; howl: Howl | null; scene: Scene } | null = null; // url が null なら内蔵のBGM

// quiet = いったん黙る（ダイスレイドの盤面のページが、自分の音を鳴らしている間）
let quiet = false;
const effBgm = () => quiet ? 0 : mode === 'all' ? vol.bgm : 0;
const effSe = () => quiet ? 0 : mode === 'off' ? 0 : vol.se;
const BASE = import.meta.env.BASE_URL;
const extOf = (s: string) => (s.match(/\.([a-z0-9]+)(?:$|\?)/i)?.[1] ?? 'mp3').toLowerCase();
const FORMAT_BY_TYPE: Record<string, string> = { 'audio/mpeg': 'mp3', 'audio/mp3': 'mp3', 'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a', 'audio/aac': 'aac', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/ogg': 'ogg', 'audio/webm': 'webm', 'audio/flac': 'flac' };

// ===== 曲の出どころ =====
let manifest: { bgm: Partial<Record<Scene, string>>; se: Partial<Record<SfxName, string>> } = { bgm: {}, se: {} };
const custom: Partial<Record<Scene, Track & { name: string }>> = {};
const failed = new Set<string>(); // 読み込めなかった曲（合成音で代わりに鳴らす）

export const ready = Promise.all([
  fetch(`${BASE}audio/manifest.json`).then(r => r.ok ? r.json() : null).then(m => { if (m) manifest = { bgm: m.bgm ?? {}, se: m.se ?? {} }; }).catch(() => {}),
  loadCustomTracks().then(all => {
    for (const [k, t] of Object.entries(all)) {
      custom[k as Scene] = { url: URL.createObjectURL(t.blob), format: FORMAT_BY_TYPE[t.type] ?? extOf(t.name), label: '自分の曲', name: t.name };
    }
  }),
]).then(() => { if (started) startScene(); });

function trackFor(s: Scene): Track | null {
  const c = custom[s];
  if (c && !failed.has(c.url)) return c;
  const path = manifest.bgm[s];
  if (path && !failed.has(`${BASE}audio/${path}`)) return { url: `${BASE}audio/${path}`, format: extOf(path), label: '同梱の曲' };
  return null;
}

export const sourceOf = (s: Scene) => custom[s] ? `自分の曲：${custom[s]!.name}` : manifest.bgm[s] ? '同梱の曲' : `内蔵の曲「${SONGS[s].title}」`;
export const hasCustom = (s: Scene) => !!custom[s];

// ===== BGM（ファイル） =====
const howls = new Map<string, Howl>();
function howlOf(t: Track): Howl {
  let h = howls.get(t.url);
  if (!h) {
    h = new Howl({
      src: [t.url], format: [t.format], loop: true, volume: 0,
      onloaderror: () => { failed.add(t.url); if (playing?.url === t.url) startScene(); }, // 読めなければ合成BGMに切り替える
      onplayerror: () => { h!.once('unlock', () => h!.play()); },
    });
    howls.set(t.url, h);
  }
  return h;
}

// 今の場面の曲を鳴らす。曲が変わるときは1秒かけて前の曲を小さくする
function startScene() {
  if (!started) return;
  const t = trackFor(scene);
  const url = t?.url ?? null;
  if (playing && playing.url === url && (url !== null || playing.scene === scene)) { applyVolumes(); return; }
  const old = playing?.howl;
  if (old) { old.fade(old.volume(), 0, 1000); setTimeout(() => { if (playing?.howl !== old) old.stop(); }, 1050); }
  if (t) {
    stopSynth();
    const h = howlOf(t);
    if (!h.playing()) h.play();
    h.fade(h.volume(), effBgm(), 1000);
    playing = { url, howl: h, scene };
  } else {
    playing = { url: null, howl: null, scene };
    startSynth();
  }
}

// ===== 内蔵の音（ファイルがないとき） =====
let ctx: AudioContext | null = null;
let seGain: GainNode, noiseBuf: AudioBuffer;
const midi = (m: number) => 440 * 2 ** ((m - 69) / 12);

function ensureCtx() {
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    seGain = ctx.createGain();
    seGain.connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === 'suspended') void ctx.resume();
}

function tone(freq: number, t: number, dur: number, type: OscillatorType, gain: number, dest: AudioNode = seGain) {
  const o = ctx!.createOscillator(), g = ctx!.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.05);
  return o;
}
function noise(t: number, dur: number, gain: number, dest: AudioNode = seGain, cutoff = 3000) {
  const src = ctx!.createBufferSource(), f = ctx!.createBiquadFilter(), g = ctx!.createGain();
  src.buffer = noiseBuf; f.type = 'highpass'; f.frequency.value = cutoff;
  g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f); f.connect(g); g.connect(dest); src.start(t); src.stop(t + dur + 0.05);
}

// 内蔵のBGM（スーファミ風のオリジナル曲）。曲が変わるときは、2台の再生機を入れ替えて前の曲を小さくしていく
const HURRY_RATE = 1.25; // 残りわずかのときの BGM の速さ
let hurry = false;
const SNES_LEVEL = 0.5; // 音量の設定 100% のときの大きさ
let snes: [SnesPlayer, SnesPlayer] | null = null, active = 0, snesOn = false;
function startSynth() {
  if (!ctx) return;
  snes ??= [new SnesPlayer(ctx), new SnesPlayer(ctx)];
  if (snesOn) snes[active].stop(1);
  active = 1 - active;
  snes[active].play(SONGS[scene], effBgm() * SNES_LEVEL, 1);
  snesOn = true;
}
function setRate(r: number) {
  if (snes && snesOn) snes[active].setRate(r);
  playing?.howl?.rate(r);
}
function stopSynth() { if (snes && snesOn) snes[active].stop(1); snesOn = false; }

const SYNTH_SFX: Record<SfxName, (t: number) => void> = {
  click: t => { tone(880, t, 0.08, 'sine', 0.5); },
  start: t => [67, 72].forEach((m, i) => tone(midi(m), t + i * 0.1, 0.15, 'triangle', 0.6)),
  pop: t => { tone(520, t, 0.2, 'triangle', 0.8).frequency.exponentialRampToValueAtTime(1040, t + 0.12); },
  tick: t => { tone(1320, t, 0.05, 'square', 0.2); },
  drumroll: t => { for (let i = 0; i < 26; i++) noise(t + i * 0.07, 0.06, 0.25 + i * 0.02, seGain, 1200); },
  fanfare: t => [72, 76, 79, 84].forEach((m, i) => tone(midi(m), t + i * 0.11, i === 3 ? 0.7 : 0.16, 'triangle', 0.7)),
  perfect: t => [84, 88, 91, 96, 91, 96].forEach((m, i) => tone(midi(m), t + i * 0.07, 0.14, 'sine', 0.45)),
  // 床が開く「ガコン」→ 落ちていく「ヒュ〜」→ 底に着く「ドスン」
  fall: t => {
    noise(t, 0.12, 0.7, seGain, 400); tone(110, t, 0.15, 'square', 0.4);
    tone(1400, t + 0.5, 0.85, 'sine', 0.5).frequency.exponentialRampToValueAtTime(140, t + 1.3);
    tone(60, t + 1.35, 0.3, 'sine', 0.9); noise(t + 1.35, 0.18, 0.5, seGain, 150);
  },
  // レーザーを撃つ「ピシュン」
  shot: t => {
    tone(1800, t, 0.18, 'sawtooth', 0.45).frequency.exponentialRampToValueAtTime(220, t + 0.16);
    noise(t, 0.06, 0.5, seGain, 3000);
  },
  // 爆発「ドカーン」：低い音が、長く尾を引く
  boom: t => {
    noise(t, 0.9, 1, seGain, 220); noise(t, 0.25, 0.8, seGain, 1200);
    tone(90, t, 0.7, 'sine', 1).frequency.exponentialRampToValueAtTime(32, t + 0.6);
    tone(180, t, 0.2, 'square', 0.35).frequency.exponentialRampToValueAtTime(60, t + 0.18);
  },
  // 床が開いたのに助かった「ガコン…ほっ」
  saved: t => {
    noise(t, 0.12, 0.7, seGain, 400); tone(110, t, 0.15, 'square', 0.4);
    [64, 67, 72].forEach((m, i) => tone(midi(m), t + 0.9 + i * 0.09, 0.2, 'triangle', 0.6));
  },
};

// 効果音のファイル（同梱されていれば使う）
const seHowls: Partial<Record<SfxName, Howl>> = {};
function seHowl(name: SfxName): Howl | null {
  const path = manifest.se[name];
  if (!path || failed.has(`${BASE}audio/${path}`)) return null;
  const url = `${BASE}audio/${path}`;
  return seHowls[name] ??= new Howl({ src: [url], format: [extOf(path)], onloaderror: () => failed.add(url) });
}

function applyVolumes() {
  if (ctx) seGain.gain.value = effSe() * 0.28;
  if (snes && snesOn) snes[active].setVolume(effBgm() * SNES_LEVEL);
  if (playing?.howl) playing.howl.volume(effBgm());
}

// 音の設定が変わったときの知らせ先（枠の中の別ページが、同じ音量で鳴らすため）
const watchers = new Set<() => void>();
const notify = () => watchers.forEach(f => f());

// ===== 外から使う =====
export const Sound = {
  get mode() { return mode; },
  get volumes() { return vol; },
  // 最初に画面に触れたとき
  ensure() {
    ensureCtx();
    if (!started) { started = true; startScene(); } else applyVolumes();
  },
  cycle(): SoundMode {
    mode = mode === 'all' ? 'se' : mode === 'se' ? 'off' : 'all';
    saveSoundMode(mode);
    applyVolumes();
    notify();
    return mode;
  },
  setVolume(kind: keyof Volumes, v: number) {
    vol = { ...vol, [kind]: Math.max(0, Math.min(1, v)) };
    saveVolumes(vol);
    applyVolumes();
    notify();
  },
  // 枠の中の別ページが使う、効果音の音量（消音なら0）。変わったら f を呼ぶ
  get seLevel() { return mode === 'off' ? 0 : vol.se; },
  watch(f: () => void) { watchers.add(f); return () => { watchers.delete(f); }; },
  // 別のページ（枠の中）が音を鳴らす間、こちらの BGM と効果音を止める
  setQuiet(on: boolean) { if (on === quiet) return; quiet = on; applyVolumes(); },
  setScene(s: Scene) { if (s === scene) return; Sound.setHurry(false); scene = s; startScene(); },
  // 制限時間の残りわずか：BGM を少し速くする
  setHurry(on: boolean) { if (on === hurry) return; hurry = on; setRate(on ? HURRY_RATE : 1); },
  play(name: SfxName, delay = 0) {
    if (effSe() === 0) return;
    const h = seHowl(name);
    if (h && h.state() === 'loaded') { setTimeout(() => { h.volume(effSe()); h.play(); }, delay * 1000); return; }
    if (ctx?.state === 'running') SYNTH_SFX[name](ctx.currentTime + 0.02 + delay);
  },
  // 各自の曲を設定する／同梱の曲に戻す
  async setCustom(s: Scene, file: File) {
    await saveCustomTrack(s, { name: file.name, type: file.type, blob: file });
    if (custom[s]) URL.revokeObjectURL(custom[s]!.url);
    custom[s] = { url: URL.createObjectURL(file), format: FORMAT_BY_TYPE[file.type] ?? extOf(file.name), label: '自分の曲', name: file.name };
    if (s === scene) startScene();
  },
  async clearCustom(s: Scene) {
    await deleteCustomTrack(s);
    const c = custom[s];
    delete custom[s];
    if (s === scene) startScene();
    if (c) { howls.get(c.url)?.unload(); howls.delete(c.url); URL.revokeObjectURL(c.url); }
  },
};

// 同梱の効果音は、最初に触れたときに読み込んでおく
const preloadSe = () => { void ready.then(() => (Object.keys(manifest.se) as SfxName[]).forEach(seHowl)); };
document.addEventListener('pointerdown', () => { Sound.ensure(); preloadSe(); }, { capture: true });
document.addEventListener('keydown', () => Sound.ensure(), { capture: true });
