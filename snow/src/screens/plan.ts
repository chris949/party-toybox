// 計画を決める画面：立つマス・進める時間・ユニゾンの発動。決定するまで、ほかの人には何も見せない
import { alive, describe, DIRS, glared, guess, has, inBeam, maxHours, minHours, paceOf, ready, spent, suns, wallSafe, wrap } from '../../../src/modes/snow/engine';
import { FUSIONS, type Ability } from '../../../src/modes/snow/skills';
import type { SnowView } from '../../../src/modes/snow/view';
import { SNOW_PLAN_MS } from '../../../src/core/constants';
import { toParent } from '../link';
import { sfx } from '../sfx';
import { $, at, countdown, G, ME, one, rnd, say, shade, sunSay, world } from '../stage';
import { armButton, openMenu, waitNote, whenArmed } from './players';

const SUN_IDLE = ['今日も焼くぜ', '日かげ？ 知らねえな', '逃げても 影は動くぜ', 'いい雪してんじゃねえか', '丸見えだぜ'];
let pick: number | null = null, hours = 2, aim = 0; export const look = { ahead: 0 };
const q = <T extends HTMLElement>(s: string) => document.querySelector<T>(s);
const hourButtons = () => {
  document.querySelectorAll<HTMLButtonElement>('.hours button').forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.h) === hours)));
};
/** リベンジサン：その向きから光を当てたとき、照らされるマス（建物の影を除く） */
const litBy = (d: number) => {
  const st = G.st, ref = alive(st)[0];
  return shade.cells.map((_, c) => c).filter(c => !st.town.some(b => b.cell === c) && inBeam(shade, c, d) && !wallSafe(shade, st, ref, c, d, null));
};
function redrawSun() {
  const lit = litBy(aim), v = q('.val'), r = q<HTMLInputElement>('#aim'), go = q<HTMLButtonElement>('#panel .go');
  world.ghost(ME, aim);
  world.marks(c => (lit.includes(c) ? 'lit' : null));
  if (v) v.textContent = `${lit.length}マス`;
  if (r) r.value = String(aim);
  hourButtons();
  if (go) go.textContent = G.armed.size ? '⚡ 発動して、ここから照らす！' : 'ここから照らす！';
}
function redraw() {
  if (!G.st.men[ME].size) { redrawSun(); return; }
  const st = G.st, d = Math.round(wrap(st.dir + look.ahead)) % DIRS, me = st.men[ME], who = glared(st);
  world.setDir(st.dir + look.ahead);
  world.marks(c => (c === pick ? 'pick' : !st.town.some(b => b.cell === c) && wallSafe(shade, st, me, c, d, who) ? 'shade' : null));
  const v = q('.val'), r = q<HTMLInputElement>('#ahead');
  if (v) v.textContent = look.ahead < 0.5 ? 'いま' : `${Math.round(look.ahead)}時間後`;
  if (r) r.value = String(look.ahead);
  hourButtons();
  const go = q<HTMLButtonElement>('#panel .go');
  if (go) { go.disabled = pick == null; go.textContent = pick == null ? '立つマスを押してください' : G.armed.size ? '⚡ 発動して、ここに決めた！' : 'ここに決めた！'; }
}
/** 広場のマスを押した */
export function pickTile(cell: number) { if (G.st.town.some(b => b.cell === cell)) return; pick = cell; sfx.tap(); redraw(); }
/** 太陽をつかんで動かした（dir は、指の指す向き） */
export function dragSun(dir: number) {
  if (!G.st.men[ME].size) { const d = wrap(Math.round(dir)); if (d !== aim) { aim = d; sfx.tap(); redraw(); } return; }
  const B = Math.min(guess(G.st.men).hi, DIRS - 1); let a = wrap(dir - G.st.dir); if (a > B) a = a > (B + DIRS) / 2 ? 0 : B; look.ahead = a; redraw(); }
let stop = () => {};
/** 画面を片づける（決めたあとと、決める前に時間切れになったとき） */
function clear() {
  stop();
  whenArmed(null);
  openMenu(null);
  G.armed.clear();
  $('panel').replaceChildren();
  world.aim(null);
  world.hideGhosts();
}
/** 計画の場面が終わった。影を先に見ていた分（look.ahead）は、次の演出の頭で戻す */
export function closePlan() { if (G.mode === 'plan') clear(); if (G.mode === 'plan' || G.mode === 'wait') G.mode = 'show'; }

/** end は、締め切りの時刻 */
export function openPlan(v: SnowView, end: number) {
  const st = G.st, me = st.men[ME], sun = !me.size;
  look.ahead = 0;
  world.broGain = 0.3;
  if (v.mySeat < 0 || v.myPlan) { G.mode = 'wait'; return; } // つなぎ直したが、もう決めてあった
  const { lo: A, hi: B, sd } = guess(st.men), can = ready(me), foes = st.men.length - alive(st).length;
  G.mode = 'plan';
  pick = null;
  hours = 2;
  G.armed.clear();
  if (sun) aim = wrap(st.dir + 12);
  const hint = sun ? (me.phoenix ? 'フェニックス：だれも溶かせなくても、このラウンドの終わりに戻れる。' : '') + '赤い枠に光が当たる。広場のまわりを押すか、太陽をつかんで動かす。みんながどこへ跳ぶかは、まだ分からない' : [
    `その時刻に、あなたが影に入れるマス。全員の合計で ${A}〜${B}時間進む（輪の赤い辺りが有力）`,
    suns(st).length > 1 ? '弟の太陽は、どこへ行くか分からない' : '',
    st.men.some(m => m.id !== ME && m.size && has(m, 'bomb')) ? '赤い四角の中に行くと、爆弾で飛ばされる' : '',
    foes ? `リベンジサンが${foes}人：光はまん中を通るので、外側ほど当たりにくい` : '',
    can.length ? 'ユニゾンの予約は、ほかの人には見えない' : '',
  ].filter(Boolean).join('。');
  world.forecast(st.dir, A, B, sd, true);
  const who = glared(st);
  world.aim(who != null ? at(st.men[who].cell) : null);
  if (sun) say('あなたはリベンジサン！ 光で溶かせば復活', 2400);
  else if (me.frost) say('カチコチ！ このラウンドは、日なたでも溶けない', 2400);
  else if (who === ME) say('太陽ににらまれている！ 全身を影に入れよう', 2200);
  else if (rnd() < 0.7) sunSay(one(SUN_IDLE), 1900);

  const mine = [...me.fused, ...new Set(me.got)].filter(a => !(spent(me) as string[]).includes(a)).map(a => `<button type="button" class="${a in FUSIONS ? 'f' : ''}" data-d="${a}">${describe(a).icon} ${describe(a).name}</button>`);
  const range = sun ? '<span>光を当てる所</span><input id="aim" type="range" min="0" max="23" step="1" aria-label="輪のどこから光を当てるか">'
    : `<span>影を先に見る</span><input id="ahead" type="range" min="0" max="${B}" step="0.25" value="0" aria-label="何時間後の影を見るか">`;
  const steps = Array.from({ length: maxHours(me) - minHours(me) + 1 }, (_, i) => minHours(me) + i);
  $('panel').className = '';
  $('panel').innerHTML = `<div class="time"><i></i></div>
    ${mine.length ? `<div class="gots"><span>あなたのスキル</span>${mine.join('')}</div>` : ''}<div class="arms"></div>
    <div class="row">${range}<span class="val">いま</span></div>
    <div class="row"><span>進める時間</span><div class="hours">${steps.map(h => `<button type="button" data-h="${h}">${h}時間${paceOf(me) > 1 ? `<small>×${paceOf(me)}</small>` : ''}</button>`).join('')}</div></div>
    <button type="button" class="go">決定</button><p class="note${sun ? ' lit' : ''}"><i></i><span>${hint}</span></p>`;
  const arms = () => { q('.arms')?.replaceChildren(...can.map(armButton)); redraw(); };
  whenArmed(arms);
  arms();
  const bar = q<HTMLInputElement>(sun ? '#aim' : '#ahead')!;
  bar.oninput = () => { if (sun) aim = Number(bar.value); else look.ahead = Number(bar.value); redraw(); };
  document.querySelectorAll<HTMLButtonElement>('.hours button').forEach(b => { b.onclick = () => { hours = Number(b.dataset.h); sfx.tap(); redraw(); }; });
  document.querySelectorAll<HTMLButtonElement>('.gots button').forEach(b => {
    b.onclick = () => { const d = describe(b.dataset.d as Ability); q('.note span')!.textContent = `${d.name}：${d.text}`; sfx.tap(); };
  });
  const decide = () => {
    if (G.mode !== 'plan') return;
    // マスを選ばないまま時間切れになったら -1 を送る（空いているマスを、ホストがくじ引きで決める）
    toParent({ t: 'plan', seq: v.seq, plan: { cell: sun ? me.cell : pick ?? -1, aim, hours, unison: [...G.armed] } });
    clear();
    G.mode = 'wait';
    waitNote();
  };
  q<HTMLButtonElement>('#panel .go')!.onclick = () => { sfx.tap(); decide(); };
  stop = countdown(q('.time i')!, end, SNOW_PLAN_MS, decide);
}
