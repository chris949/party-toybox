// 雪だるまの日かげ取りのルールのテスト（src/modes/snow/README.md の20章）
import { describe, expect, it } from 'vitest';
import { SNOW_CPU_PICK_MS, SNOW_GRACE_MS, SNOW_PLAN_MS, SNOW_SEATS, SNOW_SHOW_MAX_MS } from '../src/core/constants';
import { seeded } from '../src/core/random';
import { startErrorOf } from '../src/core/room';
import { viewFor } from '../src/core/view';
import { normalizeView, parseAction } from '../src/net/protocol';
import { sanitizeAbility, sanitizePlan } from '../src/modes/snow/actions';
import { cellAt, DIRS, judge, newGame, openCells, places, resolve, take, type Plan, type State } from '../src/modes/snow/engine';
import { cardsLeft, pickerOf, type SnowState } from '../src/modes/snow/rules';
import { SHADE } from '../src/modes/snow/shade';
import { ABILITY_IDS } from '../src/modes/snow/skills';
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
    s = take(s, 0, 'parasol', SHADE).state;
    expect(unisonsOf(s, 0).find(u => u.id === 'igloo')).toMatchObject({ state: 'almost', missing: ['freeze'] });
    s = take(s, 0, 'freeze', SHADE).state;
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
