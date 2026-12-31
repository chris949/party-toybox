// 広場の進行役：届いた状態を順に演出する・指の操作・毎コマの描画。画面ごとの中身は screens/
import * as THREE from 'three';
import type { SnowView } from '../../src/modes/snow/view';
import { toParent } from './link';
import { hush, setVolume, unlock } from './sfx';
import { $, at, busy, clock, focus, G, inside, ME, plant, props, setMe, shade, sizeOf, spread, talk, world } from './stage';
import { COLORS, makeHat, Snowman } from './three/snowman';
import { closeDraft, openDraft, showTake } from './screens/draft';
import { closePlan, dragSun, openPlan, pickTile } from './screens/plan';
import { makeTags, openMenu, refresh, tagOf, waitNote } from './screens/players';
import { finale } from './screens/result';
import { replay } from './screens/round';

/** いまの状態のとおりに、雪だるま・町・太陽を置き直す */
function setup() {
  for (const m of G.men) world.scene.remove(m.root);
  props.reset(); inside.clear();
  busy.clear(); G.armed.clear(); G.cards = []; makeTags(G.st);
  G.men = G.st.men.map(m => {
    const s = new Snowman(m.id, COLORS[m.id], clock, world.fx);
    s.k = sizeOf(m.id, m.size);
    if (m.size) s.root.position.copy(at(m.cell)); else s.root.visible = false;
    s.rest();
    world.scene.add(s.root);
    return s;
  });
  world.makeGhosts(G.st.men.length, i => ({ color: COLORS[i], hat: makeHat(i, COLORS[i]) }));
  world.town(G.st.town);
  plant(G.st);
  world.setDir(G.st.dir);
  void world.setSuns(G.st.bro, true);
  world.broGain = 1;
  world.mood('cool');
  world.goal(0, 0);
  world.marks(null);
  world.aim(null);
  openMenu(null);
  refresh(G.st);
}

// ───────────── 届いた状態を、順に演出する ─────────────
/** end は、締め切りの時刻（この端末の時計で） */
const queue: { view: SnowView; end: number }[] = [];
let running = false, host = false;

export const init = (h: boolean) => { host = h; };
export const volume = (v: number) => { setVolume(v); unlock(); };

/** 演出を飛ばすのは、画面が裏に回っているとき（コマが進まない）と、2つ以上たまったとき（ほかの人を待たせない） */
function pace() { const on = document.hidden || queue.length > 1; clock.skip = on; hush(on); }
document.addEventListener('visibilitychange', pace);

export function push(view: SnowView) {
  const it = { view, end: performance.now() + view.left }, now = G.view;
  if (now && view.seq < now.seq) return;
  if (now && view.seq === now.seq) { G.view = view; waitNote(); return; } // 同じ場面で、誰かが決めただけ
  const i = queue.findIndex(q => q.view.seq === view.seq);
  if (i >= 0) queue[i] = it; else queue.push(it);
  pace();
  void pump();
}

/** 演出なしで、いまの盤面にする */
function jump(view: SnowView) {
  closeDraft();
  setMe(view.mySeat);
  G.st = view.game;
  setup();
  focus(null);
  document.body.classList.add('playing');
}

/** 届いた1つの場面を、演出してから出す */
async function step({ view, end }: { view: SnowView; end: number }) {
  const prev = G.view;
  pace();
  G.view = view;
  closePlan(); // 決める前に時間切れになった
  waitNote();
  if (prev && view.seq === prev.seq + 1) {
    try {
      if (view.last?.t === 'round') await replay(view.last, view.game);
      else if (view.last?.t === 'take') await showTake(view.last);
    } catch (e) { // 演出でつまずいても、画面を止めたままにしない
      console.warn('演出を最後まで見せられませんでした', e);
      jump(view);
    }
  } else jump(view); // はじめて・つなぎ直したあと・途中が抜けた
  G.st = view.game;
  if (view.phase !== 'draft') closeDraft();
  $('round').textContent = view.phase === 'result' ? '結果' : `ラウンド ${Math.min(G.st.round, G.st.rounds)} / ${G.st.rounds}`;
  if (view.phase === 'draft') await openDraft(view, end);
  else if (view.phase === 'plan') openPlan(view, end);
  else if (view.phase === 'result') void finale(host, !prev);
  else { G.mode = 'wait'; toParent({ t: 'seen', seq: view.seq }); }
  waitNote();
}

async function pump() {
  if (running) return;
  running = true;
  try { while (queue.length) await step(queue.shift()!); }
  finally { running = false; } // 思わぬエラーで抜けても、次の場面が届いたら、また動き出す
}

// ───────────── 指・マウス：太陽をつかめば影の先見、横に動かせば回る、押せばマスを選ぶ ─────────────
const cv = $<HTMLCanvasElement>('c');
let down: { x: number; y: number; yaw: number; sun: boolean; moved: boolean } | null = null;
document.addEventListener('pointerdown', unlock); // 音は、最初に触れたときから鳴らせる
cv.addEventListener('pointerdown', e => {
  if (!G.st) return;
  const mine = G.mode === 'plan' && !G.st.men[ME].size, s = (mine && world.ghostScreen(ME)) || world.sunScreen(),
    d = mine ? world.dirAt(e.clientX, e.clientY) : null, near = Math.hypot(e.clientX - s.x, e.clientY - s.y);
  if (d != null && near > 70) dragSun(d); // 太陽の人は、どこを押しても向きが変わる
  down = { x: e.clientX, y: e.clientY, yaw: world.yawTo, moved: false, sun: mine || (G.mode === 'plan' && near < 52) };
  cv.setPointerCapture(e.pointerId);
});
cv.addEventListener('pointermove', e => {
  if (!down) return;
  if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 8) down.moved = true;
  if (down.sun && G.mode === 'plan') { const d = world.dirAt(e.clientX, e.clientY); if (d != null) dragSun(d); }
  else if (down.moved) world.yawTo = Math.max(-1.5, Math.min(1.5, down.yaw - (e.clientX - down.x) * 0.006));
});
cv.addEventListener('pointerup', e => {
  if (down && !down.moved && !down.sun && G.mode === 'plan') { const t = world.tileAt(e.clientX, e.clientY); if (t != null) pickTile(t); }
  down = null;
});
cv.addEventListener('pointercancel', () => { down = null; });

// ───────────── 毎コマ ─────────────
/** 一覧とパネルに隠れない所へ、広場を寄せる */
function fit() {
  const root = document.documentElement.style, list = $('players').getBoundingClientRect(), on = document.body.classList.contains('playing'),
    side = innerWidth >= 600;
  const rank = G.mode === 'end' && innerWidth >= 900 && $('panel').childElementCount > 0; // 広い画面では、順位の一覧を左に置く
  world.left = rank ? Math.round($('panel').getBoundingClientRect().right) : on && side ? Math.round(list.right) : 0;
  world.top = on && !side ? Math.round(list.bottom) : $('champ').hidden ? 0 : Math.round($('champ').offsetTop + $('champ').offsetHeight); // 優勝者の札に、名札が隠れないように
  root.setProperty('--padl', world.left + 'px');
  root.setProperty('--padt', world.top + 'px');
  const p = $('panel').childElementCount ? $('panel').getBoundingClientRect() : null;
  world.padTo = p && (p.width > innerWidth * 0.42 || innerWidth < 700) ? Math.min(innerHeight * 0.52, innerHeight - p.top) : 0;
}
const HIDDEN = { x: -999, y: -999 }, lift: number[] = [], cost: number[] = [];
let last = performance.now(), frames = 0;
function frame(now: number) {
  const ms = now - last;
  last = now;
  requestAnimationFrame(frame);
  frames++;
  cost.push(ms); if (cost.length > 120) cost.shift();
  fit();
  G.men.forEach((m, i) => { if (!busy.has(m)) { m.root.rotation.y = Math.PI / 4 + world.yaw; m.idle(clock.now + i * 700); } });
  props.idle(clock.now);
  world.frame(ms, frames % 3 === 0 || down != null);
  $('heat').style.opacity = String(Math.max(0, world.heatNow * 1.1 - 0.12).toFixed(3));
  // 名札どうしが重なったら、上下に逃がす（急に飛ばないよう、少しずつ寄せる）
  const pos = G.men.map((m, i) => {
    const up = world.ghostScreen(i);
    if (up) return up;
    const home = inside.get(i); if (home) return world.screen(home.home.clone().setY(1.9));
    if (!m.root.visible) return { x: HIDDEN.x, y: HIDDEN.y - i * 40 };
    return world.screen(m.root.position.clone().add(new THREE.Vector3(0, (m.flat ? 0.42 : (m.cloudy ? 2.06 : 1.28 * m.k + 0.06)) + (world.tall.get(i) ?? 0), 0)));
  });
  const free = spread(pos.map(p => ({ x: p.x, y: p.y })), 74, 25, true);
  G.men.forEach((_, i) => {
    const p = pos[i];
    lift[i] = (lift[i] ?? 0) + (free[i].y - p.y - (lift[i] ?? 0)) * Math.min(1, ms / 120);
    tagOf(i).style.transform = `translate(${p.x}px, ${p.y + lift[i]}px) translate(-50%, -100%)`;
  });
  const s = (talk.by != null && world.ghostScreen(talk.by)) || world.sunScreen(), left = s.x > innerWidth * 0.6;
  $('sunsay').style.transform = `translate(${s.x + (left ? -46 : 46)}px, ${s.y - 34}px) translate(${left ? '-100%' : '0'}, -50%)`;
}

export async function load() {
  await world.load();
  requestAnimationFrame(frame);
  $('load').classList.add('off');
  void world.warm();
}
// 動作確認用：?dev のときだけ、開発者ツールから触れるようにする
if (new URLSearchParams(location.search).has('dev')) Object.assign(window, {
  __snow: { world, clock, shade, G, queue, fps: () => 1000 / (cost.reduce((a, b) => a + b, 0) / cost.length) },
});
