// 画面どうしが一緒に使うもの：広場・時計・いまの状態・セリフ・カメラ
import * as THREE from 'three';
import { bodyOf, has, type Size, type State } from '../../src/modes/snow/engine';
import { SHADE } from '../../src/modes/snow/shade';
import type { Ability, Fusion } from '../../src/modes/snow/skills';
import type { SnowView } from '../../src/modes/snow/view';
import { Props } from './three/props';
import type { Snowman } from './three/snowman';
import { toWorld, World } from './three/world';

/** 自分の席 */
export let ME = 0;
export const setMe = (seat: number) => { ME = Math.max(0, seat); };
export const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
export const shade = SHADE;
export const world = new World($<HTMLCanvasElement>('c'), shade), clock = world.clock, props = new Props(world, clock);
/** 建物の中に隠れている人と、その建物の場所（ハウスステイ）。名札は、建物の上に出す */
export const inside = new Map<number, { home: THREE.Vector3; back: THREE.Vector3 }>();
/** 爆弾を、持ち主がいま立っているマスに置き直す */
export const plant = (st: State) => { props.plant(new Map(st.men.filter(m => m.size && has(m, 'bomb')).map(m => [m.id, at(m.cell)]))); };

/** いまの場面。st は、画面に出ている盤面（演出の間は、起きる前のもの）。armed は、自分が発動を予約したユニゾン（決定まで、ほかの人には送らない） */
export const G = {
  view: null as SnowView | null, st: null as unknown as State, men: [] as Snowman[], mode: 'show' as 'plan' | 'wait' | 'draft' | 'show' | 'end',
  armed: new Set<Fusion>(), /** スキルセレクトで、残っている札 */ cards: [] as Ability[],
};
export const rnd = Math.random, one = <T,>(a: readonly T[]) => a[Math.floor(rnd() * a.length)];
export const sizeK = (n: number) => shade.scale[Math.max(0, n - 1)], at = (cell: number) => toWorld(shade.cells[cell]),
  name = (id: number) => G.st.men[id].name;
/** その人の、ライフが n のときの見た目の大きさ（コンパクトボディの持ち主は、いつもいちばん小さい） */
export const sizeOf = (id: number, n: number) => sizeK(bodyOf({ ...G.st.men[id], size: n as Size }));
export const busy = new Set<Snowman>();
/** 演出中は、待ち姿の動きを止める */
export const acting = async <T,>(m: Snowman, p: () => Promise<T>) => { busy.add(m); try { return await p(); } finally { busy.delete(m); m.rest(); } };
const flash = (id: string) => {
  let timer = 0;
  return (text: string, ms = 1500) => {
    const e = $(id);
    e.textContent = text;
    e.classList.add('on');
    clearTimeout(timer);
    timer = window.setTimeout(() => e.classList.remove('on'), ms / clock.speed);
  };
};
const bubble = flash('sunsay');
export const say = flash('say');
/** 太陽のセリフ。by は、しゃべるリベンジサン（なければ長男） */
export const talk = { by: null as number | null };
export const sunSay = (text: string, ms = 1500, by: number | null = null) => { talk.by = by; bubble(text, ms); };
/** 重なった札を、少しずつ押し広げる（w・h は、離しておきたい幅と高さ） */
export function spread(p: { x: number; y: number }[], w: number, h: number, vertical = false) {
  for (let k = 0; k < 6; k++) for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) {
    const a = p[i], b = p[j], dx = b.x - a.x, dy = b.y - a.y, ox = w - Math.abs(dx), oy = h - Math.abs(dy); if (ox <= 0 || oy <= 0) continue;
    if (!vertical && ox < oy) {
      const m = ox / 2 * (dx < 0 ? -1 : 1); a.x -= m; b.x += m;
    } else { const m = oy / 2 * (dy < 0 ? -1 : 1); a.y -= m; b.y += m; }
  }
  return p;
}
export const focus = (p: THREE.Vector3 | null, zoom = 1.45) => {
  world.lookTo.set(p ? p.x * 0.7 : 0, p ? 0.5 : 0.55, p ? p.z * 0.7 : 0); world.zoomTo = p ? zoom : 1;
};
export const shake = (v: number) => { world.trauma = Math.min(1, world.trauma + v); };
/** 時間切れの棒。end は締め切りの時刻、full は棒がいっぱいのときの長さ（ミリ秒）。時間が来たら done を呼ぶ。止める関数を返す */
export function countdown(bar: HTMLElement, end: number, full: number, done: () => void) {
  let raf = 0;
  const loop = () => {
    const left = end - performance.now();
    bar.style.transform = `scaleX(${Math.max(0, Math.min(1, left / full))})`;
    if (left <= 0) done(); else raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);
  return () => cancelAnimationFrame(raf);
}
