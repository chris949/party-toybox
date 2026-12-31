// CPU の考え方。人と同じ情報だけを使う（ほかの人が伏せているものは見ない）
import { ABILITIES, fusionWith, ONCE, ready, type Ability } from './skills';
import {
  alive, DIRS, glared, guess, has, inBeam, MAX_SIZE, maxHours, minHours, openCells, paceOf, pickOne, ranking, suns, wallSafe, wrap, type Man, type Plan,
  type Shade, type State
} from './engine';
import type { Random } from '../../core/random';
import { TUNE } from './tune';
import W from './weights.json';

/** read=影を読む／now=いま影の所に立つ／wild=適当 */
export type Brain = 'read' | 'now' | 'wild';
export function cpuPlan(st: State, m: Man, brain: Brain, s: Shade, rnd: Random): Plan {
  const unison = ready(m).filter(() => rnd() < 0.8);
  const lo = minHours(m), hi = maxHours(m), hours = lo + Math.floor(rnd() * (hi - lo + 1)), all = openCells(st, s);
  const aim = Math.floor(rnd() * DIRS), out = (cell: number, h = hours): Plan => ({ cell, aim, hours: h, unison });
  if (!m.size) return { cell: -1, aim: brain === 'wild' ? aim : ghostAim(st, s, rnd), hours, unison };
  if (brain === 'wild') return out(pickOne(all, rnd));
  if (brain === 'now') return out(pickOne(all.filter(c => wallSafe(s, st, m, c, st.dir)), rnd) ?? pickOne(all, rnd));
  // 読む人：ほかの人の合計を見積もり、いちばん影になりやすい「マスと時間の組」を、上位から選ぶ
  const sum = guess(st.men.filter(o => o !== m)), mid = sum.mid, sd = Math.max(1, sum.sd), my = paceOf(m), target = glared(st),
    w = Array.from({ length: 9 }, (_, i) => Math.exp(-((i - 4) ** 2) / (2 * sd * sd))), top: { cell: number; hours: number; v: number }[] = [],
    bros = suns(st).slice(1).filter(u => u.spare !== m.id).length, ghosts = st.men.length - alive(st).length;
  for (const cell of all) {
    const ok = new Map<number, number>(), at = (d: number) => {
      let q = ok.get(d); if (q == null) ok.set(d, q = Number(wallSafe(s, st, m, cell, d, target))); return q;
    };
    let cover = 1;
    // スノーボムの持ち主がいま立っているマスのまわりは、爆発するので避ける
    if (st.men.some(o => o !== m && o.size && has(o, 'bomb') && Math.hypot(s.cells[o.cell][0] - s.cells[cell][0], s.cells[o.cell][1] - s.cells[cell][1]) < TUNE.bombReach)) cover = 0.55;
    if (bros) { let n = 0; for (let d = 0; d < DIRS; d++) n += at(d); cover *= (0.25 + n / DIRS) ** bros; } if (ghosts) { let n = 0; for (let d = 0; d < DIRS; d++) n += Number(inBeam(s, cell, d) && !at(d)); cover *= (1 - n / DIRS) ** ghosts; } for (let h = lo; h <= hi; h++) { let v = rnd() * 0.35; for (let k = 0; k < 9; k++) v += w[k] * at(wrap(st.dir + mid + h * my + k - 4)); top.push({ cell, hours: h, v: v * cover }); }
  }
  const best = pickOne(top.sort((a, b) => b.v - a.v).slice(0, 6), rnd); return out(best.cell, best.hours);
}
/** 太陽になった CPU の狙い：長男の太陽から隠れられそうなマス（＝みんなが行きそうな所）を、いちばん多く照らせる向き */
function ghostAim(st: State, s: Shade, rnd: Random): number {
  const ref = alive(st)[0], mid = guess(st.men).mid,
    go = openCells(st, s).map(cell => { let v = 0; for (let k = -3; k <= 3; k++) v += Math.exp(-k * k / 6) * Number(wallSafe(s, st, ref, cell, wrap(st.dir + mid + k), null)); return { cell, v: v * v }; });
  const top = Array.from(
    { length: DIRS },
    (_, d) => ({ d, v: go.reduce((n, q) => n + (inBeam(s, q.cell, d) && !wallSafe(s, st, ref, q.cell, d, null) ? q.v : 0), 0) + rnd() * 2 })
  ).sort((a, b) => b.v - a.v);
  return pickOne(top.slice(0, 5), rnd).d;
}
/** CPU の選び方。測っておいた強さ（weights.json。単体＋ユニゾンの上乗せ＋負けている時の効き）に、少しむらを足して選ぶ */
export function cpuTake(st: State, m: Man, cards: readonly Ability[], rnd: Random): Ability {
  const behind = ranking(st).findIndex(o => o.id === m.id) / Math.max(1, st.men.length - 1) - 0.5; // -0.5=1位、+0.5=最下位
  const v = (a: Ability) => {
    const as = ONCE.includes(a) && has(m, a) ? 'heal' : a, f = fusionWith(m.got, m.fused, as), w = W.abilities[as];
    return w.win + w.comeback * behind + (f ? W.fusions[f].bonus : 0) + (as === 'heal' && m.size >= MAX_SIZE ? -8 : 0) + (m.size ? 0 : as === 'heal' || as === 'phoenix' ? 14 : as === 'gift' ? 0 : ABILITIES[as].kind === 'self' || ABILITIES[as].kind === 'foe' ? -4 : 0) + rnd() * 7;
  };
  return cards.map(a => ({ a, v: v(a) })).sort((a, b) => b.v - a.v)[0].a;
}
