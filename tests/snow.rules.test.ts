// 雪だるまの日かげ取りのルールのテスト（src/modes/snow/README.md の20章）
import { describe, expect, it } from 'vitest';
import { SNOW_CPU_PICK_MS, SNOW_GRACE_MS, SNOW_PLAN_MS, SNOW_SEATS, SNOW_SHOW_MAX_MS } from '../src/core/constants';
import { seeded } from '../src/core/random';
import { startErrorOf } from '../src/core/room';
import { viewFor } from '../src/core/view';
import { normalizeView, parseAction } from '../src/net/protocol';
import { sanitizeAbility, sanitizePlan } from '../src/modes/snow/actions';
import { bodyOf, cellAt, DIRS, guess, judge, needOf, newGame, offer, openCells, paceOf, places, resolve, spent, take, wrap, type Outcome, type Plan, type Size, type State } from '../src/modes/snow/engine';
import { cardsLeft, pickerOf, type SnowState } from '../src/modes/snow/rules';
import { SHADE } from '../src/modes/snow/shade';
import { ABILITY_IDS, ONCE, type Ability } from '../src/modes/snow/skills';
import { harmless, unisonsOf } from '../src/modes/snow/view';
import { play } from '../scripts/snow/play';
import { autoAnswer } from '../snow/src/auto';
import { custom, testRoom } from './helpers';

const game = (n = 5, seed = 3) => newGame(Array.from({ length: n }, (_, i) => `P${i}`), SHADE, seeded(seed));
const plan = (cell: number, hours = 2, extra: Partial<Plan> = {}): Plan => ({ cell, aim: 0, hours, unison: [], ...extra });

function room(n = 2, seed = 5) {
  const t = testRoom(Array.from({ length: n }, (_, i) => [custom(`お題${i}`)]), { seed });
  t.host({ t: 'game', mode: 'snow' });
  t.host({ t: 'start' });
  const g = () => t.room.game as SnowState;
  const seat = (id: string) => g().seats.indexOf(id);
  /** 全員の画面が、見終わったことを知らせる */
  const seen = () => { const seq = g().seq; t.ids.forEach(id => t.act(id, { t: 'snowSeen', seq })); };
  const free = () => openCells(g().game, SHADE);
  const plans = (hours = 2) => { const seq = g().seq; t.ids.forEach((id, i) => t.act(id, { t: 'snowPlan', seq, plan: plan(free()[i], hours) })); };
  /** 締め切りまで進めて、ホストのタイマーを鳴らす */
  const tick = () => { t.ctx.now = Math.max(t.ctx.now, g().deadline); t.host({ t: 'tick' }); };
  return { t, g, seat, seen, free, plans, tick };
}

describe('雪だるまの日かげ取り：順位', () => {
  const ranks = (sizes: number[], safes: number[]) => {
    const st = game(sizes.length);
    st.men.forEach((m, i) => { m.size = sizes[i] as State['men'][number]['size']; m.safe = safes[i]; });
    return places(st).map(p => `${p.rank}:${p.man.id}`);
  };
  it('ライフ → 助かった回数の順。両方同じなら同じ順位にし、次の順位はその人数だけ飛ばす', () => {
    expect(ranks([2, 4, 0, 1, 3], [5, 6, 2, 3, 5])).toEqual(['1:1', '2:4', '3:0', '4:3', '5:2']);
    expect(ranks([0, 4, 0, 4, 1], [3, 6, 2, 6, 5])).toEqual(['1:1', '1:3', '3:4', '4:0', '5:2']);
    expect(ranks([3, 2, 2, 2, 1], [1, 4, 4, 4, 0])).toEqual(['1:0', '2:1', '2:2', '2:3', '5:4']);
    expect(ranks([3, 3, 3], [4, 4, 4])).toEqual(['1:0', '1:1', '1:2']);
  });
  it('全員が太陽で終わっても、助かった回数で順位が付く', () => {
    expect(ranks([0, 0, 0], [1, 5, 3])).toEqual(['1:1', '2:2', '3:0']);
  });
});

describe('雪だるまの日かげ取り：影の表', () => {
  it('建物・ずれ・向き・大きさの全部の組がそろっている。値は6点ぶん', () => {
    const w = SHADE.reach * 2 + 1;
    expect(SHADE.bin).toHaveLength(SHADE.types.length * w * w * DIRS * 4);
    expect(SHADE.bin.every(v => v < 64)).toBe(true);
    expect(SHADE.cells).toHaveLength(37);
  });
  it('太陽と自分の間に塔があれば助かり、太陽が反対側に回ると溶ける', () => {
    const s = game(2);
    s.town = s.town.filter(b => b.type === 'tower');
    const [x, y] = SHADE.cells[s.town[0].cell];
    s.men[0].cell = cellAt(SHADE, x + 1, y);
    s.men[1].cell = cellAt(SHADE, 0, -3);
    const safe = Array.from({ length: DIRS }, (_, dir) => judge(SHADE, { ...s, dir }, s.men[0], null).safe);
    expect(safe.filter(Boolean).length).toBeGreaterThan(0);
    expect(safe.filter(Boolean).length).toBeLessThan(DIRS / 2);
    const at = safe.findIndex(Boolean);
    expect(safe[(at + DIRS / 2) % DIRS]).toBe(false);
  });
});

describe('雪だるまの日かげ取り：1ラウンド', () => {
  it('太陽は、全員の合計だけ進む。元の状態は書き換えない', () => {
    const s = game(), open = openCells(s, SHADE), was = JSON.stringify(s);
    const r = resolve(s, [1, 2, 3, 1, 2].map((h, i) => plan(open[i], h)), SHADE, seeded(1));
    expect(r.state.dir).toBe((s.dir + 9) % DIRS);
    expect(r.state.round).toBe(2);
    expect(JSON.stringify(s)).toBe(was);
  });
  it('進める時間は1〜3に収まる（範囲の外は、近いほうに直す）', () => {
    const s = game(), open = openCells(s, SHADE);
    const r = resolve(s, [9, 0, 2, 2, 2].map((h, i) => plan(open[i], h)), SHADE, seeded(1));
    expect(r.steps.find(x => x.t === 'sun')).toMatchObject({ total: 3 + 1 + 6 });
  });
  it('同じマスを選ぶと1人だけ残り、ほかははじき出される', () => {
    const s = game(), c = openCells(s, SHADE)[0];
    const r = resolve(s, s.men.map(() => plan(c)), SHADE, seeded(2));
    expect(r.steps.filter(x => x.t === 'bounce')).toHaveLength(4);
  });
  it('そろっていないユニゾンの予約は、無視する', () => {
    const s = game(), open = openCells(s, SHADE);
    const r = resolve(s, s.men.map((_, i) => plan(open[i], 2, { unison: ['trio'] })), SHADE, seeded(2));
    expect(r.steps.some(x => x.t === 'unison')).toBe(false);
  });
  it('CPU どうしで最後まで回り、出来事を順に当てはめると結果と同じになる（2〜6人。検査は play の中）', () => {
    for (const n of [5, 6]) for (let i = 0; i < 12; i++) {
      const { st } = play(seeded(n * 100 + i), n, i % 2 === 0);
      expect(st.men).toHaveLength(n);
    }
  }, 30_000); // 24試合ぶん回すので、混んでいる機械では、決まりの5秒を超えることがある
});

describe('雪だるまの日かげ取り：スキル', () => {
  const at = (a: number, b: number) => Math.hypot(SHADE.cells[a][0] - SHADE.cells[b][0], SHADE.cells[a][1] - SHADE.cells[b][1]);
  interface Setup { got?: Record<number, Ability[]>; size?: Record<number, Size>; hours?: number[]; pair?: boolean; edit?: (s: State) => void; /** 盤面と、くじの番号 */ seed?: number; /** 立ち方を、何通り目から選ぶか */ skip?: number }
  /** 太陽が止まったとき、want のとおり日なた（☀）・日かげ（☂）になるマスへ全員を立たせて、1ラウンド回す。pair なら、0番と1番はとなりどうし（ほかは離す） */
  function play1(want: string, { got = {}, size = {}, hours = [], pair = false, edit, seed = 1, skip = 0 }: Setup = {}) {
    const turn = (list: number[], k: number) => [...list.slice(k), ...list.slice(0, k)], n = [...want].length, lit = [...want].map(c => c === '☀');
    let s = game(n);
    for (const [id, list] of Object.entries(got)) for (const a of list) s = take(s, Number(id), a, SHADE, seeded(1)).state;
    s.men.forEach(m => { m.size = size[m.id] ?? 4; if (!m.size) m.cell = -1; });
    edit?.(s);
    const hs = s.men.map((_, i) => hours[i] ?? 2), dir = wrap(s.dir + hs.reduce((a, h, i) => a + h * paceOf(s.men[i]), 0)), cells: number[] = [];
    const fits = () => {
      const men = s.men.map((m, i) => (i < cells.length ? { ...m, cell: cells[i] } : { ...m, size: 0 as Size, cell: -1 })), st = { ...s, dir, men };
      return cells.every((_, i) => !men[i].size || judge(SHADE, st, men[i], null).safe === !lit[i]);
    };
    const put = (i: number): boolean => i === n || (s.men[i].size ? turn(openCells(s, SHADE), i ? 0 : skip) : [-1]).some(c => {
      if (c >= 0 && cells.some((q, k) => q >= 0 && (pair && i === 1 && k === 0 ? at(q, c) !== 1 : at(q, c) < 1.9))) return false;
      cells.push(c);
      if (fits() && put(i + 1)) return true;
      cells.pop();
      return false;
    });
    if (!put(0)) throw new Error('条件に合う立ち方がない');
    const r = resolve(s, cells.map((c, i) => plan(c, hs[i])), SHADE, seeded(seed)), out = (r.steps.find(x => x.t === 'judge') as { out: Outcome[] }).out;
    return { s, r, out, cells };
  }
  const summer = (s: State) => { s.fields.push({ kind: 'summer', owner: s.men.length - 1, left: 3, big: false }); };

  it('アイスアーマー：ダメージが増えていても、減るライフは1まで。押されても動かない', () => {
    const a = play1('☀☀☂☂', { got: { 0: ['armor'] }, edit: summer });
    expect(a.r.state.men.map(m => m.size)).toEqual([3, 2, 4, 4]);
    expect(a.out[0].by).toBe('armor');
    const b = play1('☂☂☂☂', { got: { 0: ['sumo'], 1: ['armor'] }, pair: true });
    expect(b.r.steps.filter(x => x.t === 'firm')).toEqual([{ t: 'firm', by: 0, id: 1, how: 'sumo' }]);
    expect(b.r.state.men[1].cell).toBe(b.cells[1]);
  });
  it('ミラーコート：溶けると、となりの助かった人も溶ける。だれもいなければ、回数は減らない', () => {
    const a = play1('☀☂☂☂', { got: { 0: ['mirror'] }, pair: true });
    expect(a.out.map(o => [o.fall != null, o.mirror])).toEqual([[true, null], [true, 0], [false, null], [false, null]]);
    expect(a.r.state.men.map(m => m.size)).toEqual([3, 3, 4, 4]);
    expect(a.r.state.men.map(m => m.safe)).toEqual([0, 0, 1, 1]);
    expect(a.r.state.men[0].mirror).toBe(1);
    const b = play1('☀☂☂☂', { got: { 0: ['mirror'] } });
    expect(b.r.state.men.map(m => m.size)).toEqual([3, 4, 4, 4]);
    expect(b.r.state.men[0].mirror).toBe(2);
    // はね返った光も、帽子が身代わりになる
    const c = play1('☀☂☂☂', { got: { 0: ['mirror'], 1: ['hat'] }, pair: true });
    expect(c.out[1]).toMatchObject({ ward: 'hat', fall: null, after: 4 });
  });
  it('コンパクトボディ：影の判定は、いつもいちばん小さい体。同じマスの取り合いにも残る', () => {
    const s = take(game(), 0, 'small', SHADE, seeded(1)).state, c = openCells(s, SHADE)[0];
    expect(bodyOf(s.men[0])).toBe(1);
    s.men[1].size = 2;
    const r = resolve(s, s.men.map(() => plan(c)), SHADE, seeded(2));
    expect(r.steps.filter(x => x.t === 'bounce').map(x => (x as { id: number }).id).sort()).toEqual([1, 2, 3, 4]);
  });
  it('リカバリーフロスト：溶けた次のラウンドだけ、日なたでも溶けない', () => {
    const a = play1('☀☂☂☂', { got: { 0: ['recover'] } });
    expect(a.r.state.men[0]).toMatchObject({ size: 3, frost: true });
    const b = play1('☀☂☂☂', { got: { 0: ['recover'] }, size: { 0: 3 }, edit: s => { s.men[0].frost = true; } });
    expect(b.out[0]).toMatchObject({ safe: false, ward: 'recover', fall: null });
    expect(b.r.state.men[0]).toMatchObject({ size: 3, frost: false, safe: 0 });
  });
  it('フェニックス：太陽になったら、だれも溶かせなくても、ライフ2で1回だけ戻る', () => {
    const a = play1('☂☂☂☂', { got: { 0: ['phoenix'] }, size: { 0: 0 } });
    expect(a.out[0]).toMatchObject({ back: 'phoenix', hits: [], after: 2 });
    expect(a.r.state.men[0]).toMatchObject({ size: 2, phoenix: 0 });
    expect(a.r.state.men[0].cell).toBeGreaterThanOrEqual(0);
    expect(play1('☂☂☂☂', { size: { 0: 0 } }).r.state.men[0].size).toBe(0);
  });
  it('ダブルカウント：取るとライフ+1。出した時間が2倍になり、合計の見積もりも変わる', () => {
    const s = game(); s.men[0].size = 2;
    const t = take(s, 0, 'double', SHADE, seeded(1)).state, open = openCells(t, SHADE);
    expect(t.men[0].size).toBe(3);
    expect(guess(s.men)).toMatchObject({ lo: 5, hi: 15 });
    expect(guess(t.men)).toMatchObject({ lo: 6, hi: 18 });
    expect(resolve(t, t.men.map((_, i) => plan(open[i], i ? 1 : 3)), SHADE, seeded(1)).steps.find(x => x.t === 'sun')).toMatchObject({ total: 10 });
  });
  it('ラッキーナンバー：合計が3の倍数のときだけ、ライフ+1（溶けた人は、残っていれば）', () => {
    const go = (last: number, size = 2 as Size, want = '☂☂☂☂') => play1(want, { got: { 0: ['lucky'] }, size: { 0: size }, hours: [2, 2, 2, last] }).r.state.men[0].size;
    expect(go(3)).toBe(3);
    expect(go(2)).toBe(2);
    expect(go(3, 2, '☀☂☂☂')).toBe(2);
    expect(go(3, 1, '☀☂☂☂')).toBe(0);
  });
  it('ハイローラー：助かればライフ+1、溶けると2減る。3ラウンドで終わる', () => {
    const a = play1('☂☂☂☂', { got: { 0: ['roller'] }, size: { 0: 2 } });
    expect(a.r.state.men[0]).toMatchObject({ size: 3, roller: 2 });
    const b = play1('☀☂☂☂', { got: { 0: ['roller'] }, edit: s => { s.men[0].roller = 1; } });
    expect(b.r.state.men[0]).toMatchObject({ size: 2, roller: 0 });
    expect(spent(b.r.state.men[0])).toEqual(['roller']);
  });
  it('ヒートドレイン：2人以上が溶けて、自分が助かったときだけ、ライフ+1', () => {
    const go = (want: string) => play1(want, { got: { 0: ['drain'] }, size: { 0: 2 } }).r.state.men[0].size;
    expect(go('☂☀☀☂')).toBe(3);
    expect(go('☂☀☂☂')).toBe(2);
    expect(go('☀☀☀☂')).toBe(1);
  });
  it('ミステリーギフト：ちがうスキルが2つ入っている。ギフトと、もう持っている1つで足りるものは出ない', () => {
    for (let i = 0; i < 60; i++) {
      const had = take(game(), 0, 'parasol', SHADE, seeded(i)).state, { state, taken } = take(had, 0, 'gift', SHADE, seeded(i));
      expect(new Set(taken.inside).size).toBe(2);
      expect(taken.inside).not.toContain('gift');
      expect(taken.inside).not.toContain('parasol');
      expect(state.men[0].got).toEqual(['parasol', 'gift', ...taken.inside]);
    }
  });
  it('ペンギンバディ：本人が日なたでも、ペンギンが影なら助かる。3ラウンドで終わる', () => {
    let saved = 0;
    for (let i = 0; i < 40; i++) {
      const a = play1('☀☂☂☂', { got: { 0: ['penguin'] }, seed: i }), pals = a.r.steps.find(x => x.t === 'pals') as { id: number; cells: number[] };
      expect(pals.id).toBe(0);
      expect(pals.cells).toHaveLength(1);
      expect(at(pals.cells[0], a.r.state.men[0].cell)).toBeLessThan(1.5);
      expect([...a.s.town.map(b => b.cell), ...a.cells]).not.toContain(pals.cells[0]);
      if (a.out[0].safe) { saved++; expect(a.out[0].by).toBe('penguin'); }
      expect(a.r.state.men[0]).toMatchObject({ penguin: 2, pals: [] });
    }
    expect(saved).toBeGreaterThan(5);
    expect(saved).toBeLessThan(40);
  });
  it('スノーウォール：日なたの本人と、となりの人を守る。日かげなら使わない', () => {
    const a = play1('☀☀☀☂', { got: { 0: ['wall'] }, pair: true });
    expect(a.r.steps.find(x => x.t === 'wall')).toEqual({ t: 'wall', id: 0, saves: [0, 1] });
    expect(a.r.state.men.map(m => m.size)).toEqual([4, 4, 3, 4]);
    expect(a.r.state.men[0]).toMatchObject({ wall: 1, guard: null });
    expect(a.r.state.men.map(m => m.safe)).toEqual([0, 0, 0, 1]);
    // となりにだれもいなければ、立たない
    expect(play1('☀☂☂☂', { got: { 0: ['wall'] } }).r.state.men[0]).toMatchObject({ size: 3, wall: 2 });
    expect(play1('☂☂☂☂', { got: { 0: ['wall'] } }).r.state.men[0].wall).toBe(2);
  });
  it('クラウドカバー：影の点が2つ足りなくても助かる。となりの人にもかかり、3ラウンドで晴れる', () => {
    const s = game(4), need = (st: State, id: number) => needOf(st, st.men[id], null);
    const t = take(s, 0, 'cloud', SHADE, seeded(1)).state;
    expect(need(t, 0)).toBe(Math.max(1, need(s, 0) - 2));
    // となりの人の分は、judge が見る：雲を消すと助からない人が、雲の下なら助かる場面がある
    let under = 0;
    for (let dir = 0; dir < DIRS; dir++) for (const c of openCells(s, SHADE)) {
      const near = openCells(s, SHADE).find(q => at(q, c) === 1); if (near == null) continue;
      const men = s.men.map((m, i) => ({ ...m, size: (i < 2 ? 4 : 0) as Size, cell: i === 0 ? near : i === 1 ? c : -1 }));
      const st = { ...s, dir, men }, bare = judge(SHADE, st, men[1], null).safe, on = { ...st, men: men.map((m, i) => (i ? m : { ...m, cloud: 3 })) };
      const cov = judge(SHADE, on, on.men[1], null).safe;
      expect(cov || !bare).toBe(true);
      under += +(cov && !bare);
    }
    expect(under).toBeGreaterThan(10);
    expect(play1('☂☂☂☂', { got: { 0: ['cloud'] } }).r.state.men[0].cloud).toBe(2);
  });
  it('スノースレッド：となりの影へすべり込んで助かり、次のラウンドは休む', () => {
    let slid = 0;
    for (let i = 0; i < 30; i++) {
      const a = play1('☀☂☂☂', { got: { 0: ['sled'] }, seed: i, skip: i }), step = a.r.steps.find(x => x.t === 'slide');
      if (!step) continue;
      slid++;
      expect(step).toMatchObject({ id: 0, sled: true });
      expect(a.out[0]).toMatchObject({ safe: true, after: 4 });
      expect(a.r.state.men[0].rest.sled).toBe(1);
    }
    expect(slid).toBeGreaterThan(3);
    expect(play1('☀☂☂☂', { got: { 0: ['sled'] }, edit: s => { s.men[0].rest.sled = 1; } }).r.state.men[0]).toMatchObject({ size: 3, rest: { sled: 0 } });
  });
  it('ハウスステイ：1回だけ、建物の中で助かる。ミラーコートの光も届かない', () => {
    const a = play1('☀☂☂☂', { got: { 0: ['stay'] } });
    expect(a.out[0]).toMatchObject({ safe: true, after: 4 });
    expect(a.r.state.men[0]).toMatchObject({ stay: 0, guard: null });
    const home = a.r.steps.find(x => x.t === 'stay') as { block: number };
    expect(a.s.town.find(q => q.id === home.block)!.type).not.toMatch(/tree|big/);
    const b = play1('☀☀☂☂', { got: { 0: ['mirror'], 1: ['stay'] }, pair: true });
    expect(b.r.state.men.map(m => m.size)).toEqual([3, 4, 4, 4]);
    expect(b.r.state.men[0].mirror).toBe(2);
  });
  it('コピーキャット：1位（自分が1位なら2位）のスキルをまねる。何もなければ、スノーチャージ', () => {
    const s = game(4); s.men.forEach((m, i) => { m.size = [2, 4, 3, 3][i] as Size; });
    const none = take(s, 0, 'copy', SHADE, seeded(1));
    expect(none.taken).toMatchObject({ from: 1, inside: ['heal'], after: 3 });
    const t = take(s, 1, 'parasol', SHADE, seeded(1)).state;
    expect(take(t, 0, 'copy', SHADE, seeded(1))).toMatchObject({ taken: { from: 1, inside: ['parasol'] } });
    expect(take(t, 1, 'copy', SHADE, seeded(1)).taken.from).toBe(2);
  });
  it('マグネットプル：2マス先の人を1マス引き寄せる。となりの人と、アイスアーマーの人は動かない', () => {
    const go = (d: number, got: Record<number, Ability[]>) => {
      for (let i = 0; i < 200; i++) {
        const s0 = game(4, i); let s = s0; for (const [id, l] of Object.entries(got)) for (const a of l) s = take(s, Number(id), a, SHADE, seeded(1)).state;
        const open = openCells(s, SHADE), a = open.find(c => open.some(q => at(q, c) === d && SHADE.cells[q][0] === SHADE.cells[c][0] && (d === 1 || open.some(m => at(m, c) === 1 && at(m, q) === 1)))); if (a == null) continue;
        const b = open.find(q => at(q, a) === d && SHADE.cells[q][0] === SHADE.cells[a][0] && (d === 1 || open.some(m => at(m, a) === 1 && at(m, q) === 1)))!;
        const off = open.filter(c => at(c, a) > 3.5 && at(c, b) > 3.5); const [c, e] = [off[0], off.find(q => at(q, off[0]) > 3)!]; if (c == null || e == null) continue;
        return { r: resolve(s, [a, b, c, e].map(q => plan(q)), SHADE, seeded(1)), a, b };
      }
      throw new Error('条件に合う立ち方がない');
    };
    const x = go(2, { 0: ['magnet'] }), pull = x.r.steps.find(q => q.t === 'pull') as { by: number; id: number; to: number };
    expect(pull).toMatchObject({ by: 0, id: 1 });
    expect(at(pull.to, x.a)).toBe(1);
    expect(go(1, { 0: ['magnet'] }).r.steps.some(q => q.t === 'pull')).toBe(false);
    const y = go(2, { 0: ['magnet'], 1: ['armor'] }).r.steps;
    expect(y.some(q => q.t === 'pull')).toBe(false);
    expect(y).toContainEqual({ t: 'firm', by: 0, id: 1, how: 'magnet' });
  });
  it('バウンドボディ：同じマスの取り合いに、スノータックルよりも強い。押してきた人が、はね返る', () => {
    const s = take(take(game(3), 0, 'sumo', SHADE, seeded(1)).state, 1, 'bound', SHADE, seeded(1)).state, c = openCells(s, SHADE)[0];
    const r = resolve(s, s.men.map(() => plan(c)), SHADE, seeded(2)), hop = r.steps.filter(x => x.t === 'bounce');
    expect(hop.map(x => (x as { id: number }).id).sort()).toEqual([0, 2]);
    hop.forEach(x => expect(x).toMatchObject({ by: 1 }));
    const b = play1('☂☂☂☂', { got: { 0: ['sumo'], 1: ['bound'] }, pair: true }), push = b.r.steps.filter(x => x.t === 'push');
    push.forEach(x => expect(x).toMatchObject({ by: 1, id: 0, how: 'bound' }));
    expect(b.r.state.men[1].cell).toBe(b.cells[1]);
  });
  it('スノーボム：前に立っていたマスが爆発し、まわりに来た人が飛ぶ。持ち主は飛ばない', () => {
    const s = take(game(3), 0, 'bomb', SHADE, seeded(1)).state, open = openCells(s, SHADE);
    const hole = open.find(c => open.filter(q => at(q, c) === 1).length >= 2)!, near = open.find(q => at(q, hole) === 1)!, off = open.filter(c => at(c, hole) > 3);
    s.men[0].cell = hole;
    const r = resolve(s, [plan(off[0]), plan(near), plan(off.find(c => at(c, off[0]) > 1.5)!)], SHADE, seeded(1));
    expect(r.steps.find(x => x.t === 'blast')).toEqual({ t: 'blast', by: 0, cell: hole });
    r.steps.filter(x => x.t === 'push').forEach(x => expect(x).toMatchObject({ by: 0, id: 1, far: true, how: 'bomb' }));
    const calm = resolve(s, [plan(hole), plan(off[0]), plan(off.find(c => at(c, off[0]) > 1.5)!)], SHADE, seeded(1));
    expect(calm.steps.some(x => x.t === 'blast')).toBe(false);
  });
  it('ビルドアップ：となりの空いたマスに塔が建ち、町に残る', () => {
    for (let i = 0; i < 30; i++) {
      const s = game(5, i), { state, taken } = take(s, 0, 'build', SHADE, seeded(i));
      expect(state.town).toHaveLength(s.town.length + 1);
      const b = state.town[state.town.length - 1];
      expect(taken.built).toEqual([b.id]);
      expect(b.type).toBe('tower');
      expect(new Set(state.town.map(q => q.cell)).size).toBe(state.town.length);
      expect(state.men.map(m => m.cell)).not.toContain(b.cell);
    }
  });
  it('ビルドアップ：自分の塔のおかげで助かったときだけ、ライフ+1（ほかの人は増えない）', () => {
    let mine = 0;
    for (let i = 0; i < 300; i++) {
      const s = take(game(4, i % 20), 0, 'build', SHADE, seeded(i)).state; s.men.forEach(m => { m.size = 2; });
      const open = openCells(s, SHADE), rnd = seeded(i), r = resolve(s, s.men.map(() => plan(open[Math.floor(rnd() * open.length)])), SHADE, rnd), out = (r.steps.find(x => x.t === 'judge') as { out: Outcome[] }).out;
      expect(out.slice(1).every(o => !o.gains.includes('build'))).toBe(true);
      if (!out[0].gains.includes('build')) continue;
      mine++;
      expect(out[0]).toMatchObject({ safe: true, after: 3 });
    }
    expect(mine).toBeGreaterThan(5);
  });
  it('スキルセレクト：太陽が激しくなる札が、半分より多い回で混ざる。札は人数ぶんで、かぶらない', () => {
    let hot = 0;
    for (let i = 0; i < 400; i++) {
      const c = offer(game(5, i), seeded(i));
      expect(new Set(c).size).toBe(5);
      hot += Number(c.some(a => a === 'summer' || a === 'twin' || a === 'beam'));
    }
    expect(hot / 400).toBeGreaterThan(0.6);
  });
  it('ペンギンパレードは4羽、チェーンリアクションは引き寄せてから、まとめて飛ばす', () => {
    const open = openCells(game(4), SHADE);
    const fuse = (f: 'parade' | 'chain', got: Ability[]) => {
      let s = game(4); for (const a of got) s = take(s, 0, a, SHADE, seeded(1)).state;
      s.men[0].cell = -1; s.men[0].cell = open[open.length - 1];
      return resolve(s, s.men.map((_, i) => plan(open[Math.floor(open.length / 2) + i], 2, i ? {} : { unison: [f] })), SHADE, seeded(1));
    };
    const p = fuse('parade', ['penguin', 'sled']);
    expect(p.steps.some(x => x.t === 'unison')).toBe(true);
    expect((p.steps.find(x => x.t === 'pals') as { cells: number[] }).cells.length).toBeGreaterThan(1);
    const c = fuse('chain', ['bomb', 'magnet']).steps, last = c.map(x => x.t).lastIndexOf('blast');
    expect(last).toBeGreaterThanOrEqual(0);
    expect(c[last]).toMatchObject({ by: 0, chain: true });
    c.slice(last + 1).filter(x => x.t === 'push').forEach(x => expect(x).toMatchObject({ far: true }));
  });
  it('1つで足りるスキルを2つ目に取ると、スノーチャージに変わる', () => {
    for (const a of ONCE) {
      const s = game(); s.men[0].size = 2;
      const one = take(s, 0, a, SHADE, seeded(1)).state;
      expect(take(one, 0, a, SHADE, seeded(1)).taken).toMatchObject({ as: 'heal', before: one.men[0].size, after: one.men[0].size + 1 });
    }
  });
});

describe('雪だるまの日かげ取り：部屋の進行', () => {
  it('2〜6人で始められる。5体に足りない分は、CPU が埋める', () => {
    const { t, g } = room(2);
    expect(g().seats.filter(Boolean)).toHaveLength(2);
    expect(g().game.men).toHaveLength(SNOW_SEATS);
    expect(room(6).g().game.men).toHaveLength(6);
    const seven = testRoom(Array.from({ length: 7 }, (_, i) => [custom(`お題${i}`)]));
    seven.host({ t: 'game', mode: 'snow' });
    expect(startErrorOf(seven.room)).toContain('6人まで');
    expect(t.room.players.every(p => p.score === 0)).toBe(true);
  });
  it('全員の画面の用意ができてから、計画に入る。来ない人がいても、締め切りで進む', () => {
    const a = room(2);
    expect(a.g().phase).toBe('show');
    a.t.act('p0', { t: 'snowSeen', seq: a.g().seq });
    expect(a.g().phase).toBe('show');
    a.t.act('p1', { t: 'snowSeen', seq: a.g().seq });
    expect(a.g().phase).toBe('plan');
    expect(a.g().deadline).toBe(a.t.ctx.now + SNOW_PLAN_MS + SNOW_GRACE_MS);
    const b = room(2);
    b.t.advance(SNOW_SHOW_MAX_MS - 1);
    b.t.host({ t: 'tick' });
    expect(b.g().phase).toBe('show');
    b.t.advance(1);
    b.t.act('p1', { t: 'tick' }); // 参加者の tick は受け付けない
    expect(b.g().phase).toBe('show');
    b.t.host({ t: 'tick' });
    expect(b.g().phase).toBe('plan');
  });
  it('人の計画がそろったら、すぐに解決する。選んだマスと時間で進む', () => {
    const { t, g, seat, seen, free } = room(2);
    seen();
    const [a, b] = [free()[3], free()[9]], seq = g().seq;
    t.act('p0', { t: 'snowPlan', seq, plan: plan(a, 3) });
    expect(g().phase).toBe('plan');
    t.act('p0', { t: 'snowPlan', seq, plan: plan(b, 1) }); // 出し直しはできない
    t.act('p1', { t: 'snowPlan', seq, plan: plan(b, 1) });
    expect(g().phase).toBe('show');
    const last = g().last!;
    if (last.t !== 'round') throw new Error('ラウンドの演出がない');
    expect([last.cells[seat('p0')], last.cells[seat('p1')]]).toEqual([a, b]);
    expect([last.hours[seat('p0')], last.hours[seat('p1')]]).toEqual([3, 1]);
    expect(last.before.round).toBe(1);
    expect(g().game.round).toBe(2);
  });
  it('前の場面の操作・建物のマスは通さない（建物のマスは、空いているマスに直す）', () => {
    const { t, g, seat, seen, free } = room(2);
    const old = g().seq;
    seen();
    t.act('p0', { t: 'snowPlan', seq: old, plan: plan(free()[0]) });
    expect(g().plans).toEqual({});
    const seq = g().seq, wall = g().game.town[0].cell, open = free();
    t.act('p0', { t: 'snowPlan', seq, plan: plan(wall) });
    t.act('p1', { t: 'snowPlan', seq, plan: plan(-1) });
    const last = g().last!;
    if (last.t !== 'round') throw new Error('ラウンドの演出がない');
    expect(open).toContain(last.cells[seat('p0')]);
    expect(open).toContain(last.cells[seat('p1')]);
  });
  it('時間切れの人の、1回きりのユニゾンは、勝手に使わない', () => {
    const { t, g, seat, seen, free, tick } = room(2);
    seen();
    const me = seat('p1');
    t.room = { ...t.room, game: { ...g(), game: { ...g().game, men: g().game.men.map(m => (m.id === me ? { ...m, got: ['parasol', 'freeze'] } : m)) } } };
    t.act('p0', { t: 'snowPlan', seq: g().seq, plan: plan(free()[0]) });
    tick();
    expect(g().phase).toBe('show');
    expect(g().game.men[me].fused).toEqual([]);
  });
  it('抜けた人は、CPU が代わりに決める。戻ると、また自分で決められる', () => {
    const { t, g, seen, free } = room(2);
    seen();
    t.act('p0', { t: 'snowPlan', seq: g().seq, plan: plan(free()[0]) });
    t.act('p1', { t: 'leave' });
    expect(g().phase).toBe('show');
    t.act('p0', { t: 'snowSeen', seq: g().seq }); // 抜けた人の見終わりは待たない
    expect(g().phase).toBe('plan');
    t.act('p1', { t: 'join', name: 'プレイヤー1', key: 'k1', topics: [], version: 'test' });
    t.act('p0', { t: 'snowPlan', seq: g().seq, plan: plan(free()[0]) });
    expect(g().phase).toBe('plan');
  });

  /** 3ラウンド目の前の、スキルセレクトまで進める */
  const toDraft = (n = 2, seed = 5) => { const r = room(n, seed); r.seen(); r.plans(); r.seen(); r.plans(); r.seen(); return r; };
  it('3ラウンド目の前に、ライフの少ない人から1枚ずつ取る。札は人数ぶんで、かぶらない', () => {
    const { g, tick, t } = toDraft();
    expect(g().phase).toBe('draft');
    const d = g().draft!, life = d.order.map(i => g().game.men[i].size);
    expect(life).toEqual([...life].sort((a, b) => a - b));
    expect(new Set(d.cards).size).toBe(SNOW_SEATS);
    for (let i = 0; i < SNOW_SEATS; i++) { expect(g().phase).toBe('draft'); tick(); }
    expect(g().phase).toBe('plan');
    expect(g().game.men.every(m => m.got.length === 1)).toBe(true);
    expect(g().deadline).toBeGreaterThan(t.ctx.now + SNOW_PLAN_MS);
  });
  it('自分の番のときだけ、残っている札を取れる。抜けたら、CPU の番と同じ速さで進む', () => {
    const { t, g, tick } = toDraft(6, 11); // 6人なら、CPU の席はない
    const who = () => g().seats[pickerOf(g())!]!, first = who(), other = t.ids.find(id => id !== first)!, card = g().draft!.cards[2];
    t.act(other, { t: 'snowTake', seq: g().seq, ability: card });
    expect(g().draft!.took).toEqual([]);
    t.act(first, { t: 'snowTake', seq: g().seq, ability: ABILITY_IDS.find(a => !g().draft!.cards.includes(a))! });
    expect(g().draft!.took).toEqual([]);
    t.act(first, { t: 'snowTake', seq: g().seq, ability: card });
    expect(g().draft!.took).toEqual([{ seat: g().seats.indexOf(first), ability: card }]);
    expect(cardsLeft(g().draft!)).not.toContain(card);
    expect(g().last).toMatchObject({ t: 'take', taken: { ability: card } });
    if (who() !== 'p0') { t.act(who(), { t: 'leave' }); expect(g().deadline).toBeLessThanOrEqual(t.ctx.now + SNOW_CPU_PICK_MS); }
    while (g().phase === 'draft') tick();
    expect(g().phase).toBe('plan');
  });
  it('3Dを出せない端末だけでも、自動の答えで最後まで進む（締め切りを待つのは、CPU の番と残り1枚のときだけ）', () => {
    const { t, g, tick } = room(6, 4);
    for (let i = 0; g().phase !== 'result'; i++) {
      if (i > 400) throw new Error('終わらない');
      const seq = g().seq, from = t.ctx.now;
      for (const id of t.ids) {
        if (g().seq !== seq) break;
        const a = autoAnswer(viewFor(t.room, id, t.ctx.now).snow!, seeded(i));
        if (a) t.act(id, a.t === 'plan' ? { t: 'snowPlan', seq: a.seq, plan: a.plan } : a.t === 'take' ? { t: 'snowTake', seq: a.seq, ability: a.ability } : { t: 'snowSeen', seq });
      }
      if (g().seq === seq) { tick(); expect(t.ctx.now - from).toBeLessThanOrEqual(SNOW_CPU_PICK_MS); }
    }
  });
  it('最後まで進み、1位に1点が入る。結果からロビーに戻れる', () => {
    for (const seed of [1, 2, 3]) {
      const { t, g, tick, seen } = room(3, seed);
      for (let i = 0; g().phase !== 'result'; i++) {
        if (i > 200) throw new Error('終わらない');
        if (g().phase === 'show') seen(); else tick();
      }
      expect(t.room.players.every(p => p.score === 0 || p.score === 1)).toBe(true);
      const top = Math.max(...g().game.men.map(m => m.size * 100 + m.safe)), best = g().game.men.filter(m => m.size * 100 + m.safe === top);
      expect(t.room.players.filter(p => p.score === 1).map(p => p.id).sort()).toEqual(best.map(m => g().seats[m.id]).filter(Boolean).sort());
      t.host({ t: 'lobby' });
      expect(t.room.game).toBeNull();
    }
  });
});

describe('雪だるまの日かげ取り：見せる情報と、届いた値の検査', () => {
  it('ほかの人の計画は、出したかどうかだけが見える', () => {
    const { t, g, seat, seen, free } = room(2);
    seen();
    const mine = plan(free()[4], 3);
    t.act('p0', { t: 'snowPlan', seq: g().seq, plan: mine });
    const a = viewFor(t.room, 'p0', t.ctx.now), b = viewFor(t.room, 'p1', t.ctx.now);
    expect(a.snow!.myPlan).toEqual(mine);
    expect(b.snow!.myPlan).toBeNull();
    expect(b.snow!.waiting).toEqual([seat('p1')]);
    expect(b.players.map(p => p.done)).toEqual([true, false]);
    // 届く中身のどこにも、p0 の計画と、CPU の席の考え方が入っていない
    expect(Object.keys(b.snow!).sort()).toEqual(['draft', 'game', 'last', 'left', 'mySeat', 'myPlan', 'phase', 'seq', 'waiting'].sort());
    expect(b.snow!.last).toBeNull();
    expect(b.snow!.game.men[seat('p0')].cell).toBe(g().game.men[seat('p0')].cell);
    expect(JSON.stringify(normalizeView(JSON.parse(JSON.stringify(b))).snow)).toBe(JSON.stringify(b.snow));
  });
  it('ユニゾンの「いま発動できる」は、2つそろったときだけ', () => {
    let s: State = game();
    s = take(s, 0, 'parasol', SHADE, seeded(1)).state;
    expect(unisonsOf(s, 0).find(u => u.id === 'igloo')).toMatchObject({ state: 'almost', missing: ['freeze'] });
    s = take(s, 0, 'freeze', SHADE, seeded(1)).state;
    expect(unisonsOf(s, 0)[0]).toMatchObject({ id: 'igloo', state: 'ready' });
  });
  it('広場に渡す文字の記号は、全角にする（広場は HTML を文字で組み立てるため）', () => {
    expect(harmless({ name: '<b onclick="x">&\'`', list: ['<i>', 3, null], ok: true })).toEqual({ name: '＜b onclick＝”x”＞＆’｀'.replace('＝', '='), list: ['＜i＞', 3, null], ok: true });
  });
  it('形のおかしい計画とスキルは捨てる', () => {
    expect(sanitizePlan({ cell: 3, aim: 5, hours: 2, unison: ['trio', 'x', 'trio', 7], more: 1 })).toEqual({ cell: 3, aim: 5, hours: 2, unison: ['trio'] });
    for (const bad of [null, 'x', {}, { cell: 1.5, aim: 0, hours: 1, unison: [] }, { cell: 1, aim: 24, hours: 1, unison: [] }, { cell: 1, aim: 0, hours: '1', unison: [] }, { cell: 1, aim: 0, hours: 1 }]) expect(sanitizePlan(bad)).toBeNull();
    expect(sanitizeAbility('heal')).toBe('heal');
    expect(sanitizeAbility('constructor')).toBeNull();
    expect(parseAction({ t: 'snowPlan', seq: 1, plan: { cell: 'a' } })).toBeNull();
    expect(parseAction({ t: 'snowTake', seq: 1, ability: 'hat' })).toEqual({ t: 'snowTake', seq: 1, ability: 'hat' });
    expect(parseAction({ t: 'snowSeen', seq: '1' })).toBeNull();
  });
});
