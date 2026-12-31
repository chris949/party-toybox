// 雪だるまの日かげ取りを、CPU どうしで1試合、最後まで回す（検査つき）。sim.ts・balance.ts と、テスト（tests/snow.rules.test.ts）が使う
import assert from 'node:assert/strict';
import type { Ability } from '../../src/modes/snow/skills';
import { cpuPlan, cpuTake, type Brain } from '../../src/modes/snow/ai';
import {
  alive, applyStep, DIRS, DRAFT_ROUNDS, draftOrder, field, finished, glared, judge, MAX_SIZE, newGame, offer, resolve, take, type State
} from '../../src/modes/snow/engine';
import { SHADE as shade } from '../../src/modes/snow/shade';
import type { Random } from '../../src/core/random';

export { shade };
const W = shade.reach * 2 + 1; assert.equal(shade.bin.length, shade.types.length * W * W * DIRS * 4, '判定表の大きさ');
export function seeded(seed: number): Random {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), seed | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function check(st: State) {
  const snow = alive(st);
  assert.equal(new Set(snow.map(m => m.cell)).size, snow.length, '同じマスに2人いない');
  for (const m of st.men) assert.ok(m.size ? m.cell >= 0 : m.cell === -1, '太陽になった人は、マスにいない');
  assert.ok(st.men.every(m => m.sun === null), '太陽の止まる所は、ラウンドの間だけ');
  assert.equal(new Set(st.town.map(b => b.cell)).size, st.town.length, '同じマスに建物が2つない');
  for (const m of snow) {
    assert.ok(m.size >= 0 && m.size <= MAX_SIZE && Number.isInteger(m.size));
    assert.ok(m.cell >= 0 && !st.town.some(b => b.cell === m.cell), '建物の中に人がいない');
  }
}
export interface Pick { id: number; a: Ability; behind: boolean }
export interface Tally {
  rounds: number;
  safe: number;
  turns: number;
  wipe: number;
  back: number;
  ghost: number;
  ev: Record<string, number>;
  mid: State | null;
  picks: Pick[];
  shows: Map<string, number>[]
}
/** random = 札をくじで配る（強さを測るとき）。false = CPU が選ぶ（ふだんの試合） */
export function play(
  rnd: Random, n: number, random: boolean, brains: Brain[] = Array.from({ length: n }, () => 'read')
): { st: State; tally: Tally } {
  let st = newGame(brains.map((_, i) => 'P' + i), shade, rnd);
  const T: Tally = { rounds: 0, safe: 0, turns: 0, wipe: 0, back: 0, ghost: 0, ev: {}, mid: null, picks: [], shows: brains.map(() => new Map()) };
  const show = (id: number, a: string, k = 1) => { const m = T.shows[id]; m.set(a, (m.get(a) ?? 0) + k); };
  while (!finished(st)) {
    if (DRAFT_ROUNDS.includes(st.round)) {
      let cards = offer(st, rnd);
      assert.equal(new Set(cards).size, n, '札は人数ぶんあって、かぶらない');
      const order = draftOrder(st, rnd);
      assert.ok(st.men[order[0]].size <= st.men[order[n - 1]].size, 'ライフの少ない人から選ぶ');
      order.forEach((id, i) => { const a = random ? cards[Math.floor(rnd() * cards.length)] : cpuTake(st, st.men[id], cards, rnd), r = take(st, id, a, shade, rnd); cards = cards.filter(c => c !== a); st = r.state; if (r.taken.after > r.taken.before) show(id, 'heal'); T.picks.push({ id, a: r.taken.as, behind: i < n / 2 }); check(st); });
      assert.equal(cards.length, 0);
    }
    const plans = st.men.map(m => cpuPlan(st, m, brains[m.id], shade, rnd)), before = JSON.stringify(st), r = resolve(st, plans, shade, rnd);
    assert.equal(JSON.stringify(st), before, '元の状態を書き換えない');
    check(r.state);
    const live = structuredClone(st);
    live.men.forEach((m, i) => { if (m.size && !st.town.some(b => b.cell === plans[i].cell)) m.cell = plans[i].cell; });
    for (const s of r.steps) {
      if (s.t === 'judge') {
        const who = glared(live);
        assert.deepEqual(s.out.map(o => o.safe), live.men.map(m => m.size > 0 && judge(shade, live, m, who).safe), '出来事を順に当てはめると、判定と同じになる');
        for (const o of s.out) {
          assert.equal(o.back === 'hit', o.hits.length > 0, '光を当てて溶かした人は、復活する');
          assert.ok(o.before ? !o.back : !o.fall && !o.gains.length, '太陽の人は、溶けも回復もしない');
          assert.equal(o.back ? o.low + o.after : o.low + o.gains.length, o.after, '溶けた直後のライフ＋増えた分＝終わりのライフ');
        }
      }
      applyStep(live, s);
      T.ev[s.t] = (T.ev[s.t] ?? 0) + 1;
      if (s.t === 'slide') show(s.id, s.sled ? 'sled' : 'ice');
      else if (s.t === 'bounce') { if (s.by != null) show(s.by, 'bound'); }
      else if (s.t === 'push') { if (s.how === 'sumo' || s.how === 'billiard') show(s.by, 'sumo'); else if (s.how === 'bound') show(s.by, 'bound'); }
      else if (s.t === 'firm') show(s.id, 'armor');
      else if (s.t === 'pull') show(s.by, 'magnet');
      else if (s.t === 'blast') show(s.by, 'bomb');
      else if (s.t === 'wall') show(s.id, 'wall');
      else if (s.t === 'stay') show(s.id, 'stay');
      else if (s.t === 'walk') show(s.owner, 'house');
      else if (s.t === 'beam') show(s.owner, 'beam');
      else if (s.t === 'swap') show(s.id, 'swap');
      else if (s.t === 'move') show(s.owner, 'move');
      else if (s.t === 'nudge') show(s.id, 'clock');
      if (s.t !== 'judge') continue;
      const here = s.out.filter(o => o.before), hit = here.filter(o => !o.safe);
      T.wipe += +(hit.length === here.length);
      T.safe += here.length - hit.length;
      T.turns += here.length;
      T.back += s.out.filter(o => o.back).length;
      T.ghost += n - here.length;
      for (const o of s.out) {
        if (o.ward) show(o.id, o.ward);
        if (o.by) show(o.id, o.by);
        if (o.mirror != null) show(o.mirror, 'mirror');
        if (o.back === 'phoenix') show(o.id, 'phoenix');
        for (const g of o.gains) if (g !== 'steal') show(o.id, g === 'cold' || g === 'igloo' ? 'freeze' : g);
        if (o.fall)
          for (const k of ['summer', 'twin', 'glare'] as const) {
            const f = field(live, k); if (f && f.owner !== o.id) show(f.owner, k, k === 'glare' ? 1 / Math.max(1, hit.length) : 1);
          }
      }
    }
    for (const k of ['fused', 'cell', 'size'] as const)
      assert.deepEqual(live.men.map(m => m[k]), r.state.men.map(m => m[k]), '出来事を最後まで当てはめると、結果と同じになる: ' + k);
    assert.deepEqual(live.town.map(b => b.cell), r.state.town.map(b => b.cell));
    st = r.state; T.rounds++; if (st.round <= 5) T.mid = st;
  }
  return { st, tally: T };
}
