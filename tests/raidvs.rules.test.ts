// ダイスレイドVS のルールのテスト（src/modes/raidvs/README.md の19章）
import { describe, expect, it } from 'vitest';
import { VS_PLAN_MS, VS_SEATS, VS_SHOW_MAX_MS } from '../src/core/constants';
import { viewFor } from '../src/core/view';
import { sanitizeVsPlan } from '../src/modes/raidvs/actions';
import { bossPlanAI, heroPlanAI } from '../src/modes/raidvs/ai';
import {
  boardOf, buildBoard, bure, createVs, fixHeroPlan, heroAt, resolveRound, VS_LENGTHS,
  type BossPlan, type HeroPlan, type Plan, type VsLength, type VsState,
} from '../src/modes/raidvs/engine';
import type { RaidVsState } from '../src/modes/raidvs/rules';
import { custom, testRoom } from './helpers';

const setup = (seed = 1, length: VsLength = 'quick') =>
  createVs({ seed, length, bossSeat: 0, look: 'witch', names: ['魔王', 'A', 'B', 'C'], classes: ['warrior', 'mage', 'priest'] });

function cpuRound(s: VsState, over: Record<number, Plan> = {}) {
  const plans: Record<number, Plan> = { [s.boss.seat]: bossPlanAI(s) };
  for (const h of s.heroes) if (h.alive) plans[h.seat] = heroPlanAI(s, h.seat);
  return resolveRound(s, { ...plans, ...over });
}
function playOut(seed: number, length: VsLength) {
  let s = setup(seed, length);
  for (let i = 0; s.phase !== 'over'; i++) {
    if (i > 50) throw new Error('終わらない');
    s = cpuRound(s).state;
  }
  return s;
}

describe('ダイスレイドVS：盤面と数字', () => {
  it('ショートは2重24マス、ロングは3重48マス。どのマスも拠点から行ける', () => {
    for (const [rings, n] of [[2, 24], [3, 48]] as const) {
      const b = buildBoard(rings);
      expect(b.tiles).toHaveLength(n);
      expect(b.tiles.every(t => b.dist[b.start][t.id] < Infinity)).toBe(true);
      expect(b.tiles.filter(t => b.bossDist[t.id] === 1)).toHaveLength(8);
    }
  });
  it('ブレは、1〜2→0、3〜4→1、5〜6→2', () => {
    expect([1, 2, 3, 4, 5, 6].map(bure)).toEqual([0, 0, 1, 1, 2, 2]);
  });
  it('勇者3人と魔王。HP は小さい数字', () => {
    const s = setup();
    expect(s.heroes.map(h => h.hp)).toEqual([12, 8, 10]);
    expect(s.boss.hp).toBe(VS_LENGTHS.quick.bossHp);
    expect(s.heroes.every(h => s.dice[h.seat])).toBe(true);
  });
});

describe('ダイスレイドVS：進行', () => {
  it('CPU だけで、最後まで進む（どちらの長さでも）。ラウンド数は準備＋決戦を超えない', () => {
    for (const len of ['quick', 'standard'] as const) {
      for (let seed = 1; seed <= 20; seed++) {
        const s = playOut(seed * 7919, len);
        expect(['heroes', 'boss']).toContain(s.winner);
        expect(s.round).toBeLessThanOrEqual(VS_LENGTHS[len].prep + VS_LENGTHS[len].battle + 1);
      }
    }
  });
  it('同じ種なら、同じ結果になる', () => {
    expect(playOut(42, 'quick')).toEqual(playOut(42, 'quick'));
  });
  it('準備の最後のラウンドに選んだ技が、決戦の最初のラウンドに予告される', () => {
    let s = setup(3);
    while (s.round < s.prepRounds) s = cpuRound(s).state;
    expect(s.boss.candidates).toHaveLength(3);
    const r = cpuRound(s, { 0: { moves: [], next: 'normal' } as BossPlan });
    expect(r.state.phase).toBe('battle');
    expect(r.state.boss.intent?.skill).toBe('normal');
  });
  it('大技は魔力を払い、2ラウンド続けては使えない', () => {
    let s = setup(5);
    while (s.round < s.prepRounds) s = cpuRound(s).state;
    s = structuredClone(s);
    s.boss.mana = 9;
    s.boss.candidates = ['charm', 'confuse', 'snipe'];
    s = cpuRound(s, { 0: { moves: [], next: 'charm' } as BossPlan }).state;
    expect(s.boss.intent?.skill).toBe('charm');
    // 予告したときに3払う（この計画には「貯める」がないので、増えない）
    expect(s.boss.mana).toBe(6);
    s.boss.candidates = ['confuse', 'snipe', 'roar'];
    const target = s.heroes[0].seat;
    s = cpuRound(s, { 0: { moves: [], next: 'confuse', target } as BossPlan }).state;
    // 2ラウンド続けての大技は、通常攻撃に直る
    expect(s.boss.intent?.skill).toBe('normal');
    expect(s.boss.mana).toBe(6);
  });
  it('魅了された勇者は、次のラウンドに、本人が選んだ味方を攻撃する', () => {
    let s = setup(8);
    while (s.round <= s.prepRounds) s = cpuRound(s).state;
    s = structuredClone(s);
    s.boss.intent = { skill: 'charm' };
    s.heroes.forEach(h => { h.hand = []; });
    const victim = s.heroes[1];
    s = cpuRound(s, { 0: { moves: [], next: 'normal', target: victim.seat } as BossPlan }).state;
    expect(heroAt(s, victim.seat)!.charmed).toBe(true);
    const ally = s.heroes.find(h => h.seat !== victim.seat && h.alive)!;
    const plan = fixHeroPlan(s, heroAt(s, victim.seat)!, { moveDie: 0, dest: heroAt(s, victim.seat)!.tile, act: { k: 'attack', target: { kind: 'boss' } }, stance: 'guard' });
    // 攻撃のつもりでも、魅了中は味方への攻撃に直る
    expect(plan.act.k).toBe('charm');
    const before = heroAt(s, ally.seat)!.hp;
    const r = cpuRound(s, { [victim.seat]: { ...plan, act: { k: 'charm', ally: ally.seat } } as HeroPlan });
    expect(r.events.some(e => e.text.includes(`魅了された${victim.name}が、${ally.name}を攻撃`))).toBe(true);
    expect(heroAt(r.state, victim.seat)!.stats.charmDmg).toBeGreaterThanOrEqual(0);
    expect(heroAt(r.state, ally.seat)!.hp).toBeLessThanOrEqual(before + 3);
  });
  it('聖水を持っていると、混乱を1回防ぐ', () => {
    let s = setup(9);
    while (s.round <= s.prepRounds) s = cpuRound(s).state;
    s = structuredClone(s);
    s.boss.intent = { skill: 'confuse' };
    const h = s.heroes.find(x => x.alive)!;
    h.hand = ['holy'];
    s = cpuRound(s, { 0: { moves: [], next: 'normal', target: h.seat } as BossPlan }).state;
    expect(heroAt(s, h.seat)!.confused).toBe(false);
    expect(heroAt(s, h.seat)!.hand).not.toContain('holy');
  });
  it('準備中に倒れた勇者は拠点に戻り、決戦で倒れた勇者は脱落する', () => {
    let s = setup(11);
    s = structuredClone(s);
    const h = s.heroes[1];
    h.hp = 1;
    s.types[h.tile] = 'start';
    const trapTile = boardOf(s.length).tiles.find(t => t.id !== h.tile && boardOf(s.length).dist[h.tile][t.id] === 1)!.id;
    s.types[trapTile] = 'trap';
    s.monsters = [];
    s.dice[h.seat] = [1, 1];
    s = resolveRound(s, { 0: { moves: [] }, [h.seat]: { moveDie: 0, dest: trapTile, act: { k: 'rest' }, stance: 'guard' } }).state;
    expect(heroAt(s, h.seat)!.alive).toBe(true);
    expect(heroAt(s, h.seat)!.tile).toBe(boardOf(s.length).start);
    while (s.round <= s.prepRounds) s = cpuRound(s).state;
    s = structuredClone(s);
    // 魔法使い（HP1）を、狙い撃ちで倒す。戦士がかばわないよう、別のマスに置く
    const v = s.heroes[1];
    const w = s.heroes[0];
    v.alive = true; v.hp = 1; v.hand = [];
    if (w.tile === v.tile) w.tile = boardOf(s.length).start === v.tile ? 0 : boardOf(s.length).start;
    s.boss.intent = { skill: 'snipe' };
    s.boss.lastTarget = null;
    const r = cpuRound(s, { 0: { moves: [], next: 'normal', target: v.seat } as BossPlan, [v.seat]: { moveDie: 0, dest: v.tile, act: { k: 'rest' }, stance: 'guard' } });
    expect(heroAt(r.state, v.seat)!.alive).toBe(false);
    expect(r.events.some(e => e.text.includes(`${v.name}が脱落した`))).toBe(true);
  });
});

describe('ダイスレイドVS：魔王の手と、見える情報', () => {
  it('魔王が罠をずらすと、勇者にはそのマスが「分からない」になり、魔王には見える', () => {
    const t = vsRoom(4, { boss: 0 });
    const g = t.g;
    const s = g.game;
    const b = boardOf(s.length);
    const trap = b.tiles.find(x => s.types[x.id] === 'trap' && x.adj.some(n => n !== b.start))!;
    const to = trap.adj.find(n => n !== b.start)!;
    const bossId = g.seats[s.boss.seat]!;
    t.act(bossId, { t: 'vsPlan', plan: { moves: [{ k: 'shift', from: trap.id, to }] } });
    for (const h of s.heroes) {
      const id = g.seats[h.seat]!;
      t.act(id, { t: 'vsPlan', plan: { moveDie: 0, dest: h.tile, act: { k: 'rest' }, stance: 'guard' } });
    }
    expect(t.g.phase).toBe('show');
    const heroId = t.g.seats[t.g.game.heroes[0].seat]!;
    const heroView = viewFor(t.room, heroId, t.ctx.now).raidvs!;
    const bossView = viewFor(t.room, bossId, t.ctx.now).raidvs!;
    expect(heroView.game.types[to]).toBe('unknown');
    expect(bossView.game.types[to]).toBe('trap');
    // 魔王には、勇者の手札の中身は見えない。乱数の種は、誰にも送らない
    expect(bossView.game.heroes.every(h => h.hand.length === 0)).toBe(true);
    expect(heroView.game.rng).toBe(0);
  });
  it('計画は、全員がそろうか、締め切りで解決する。出した計画は本人にしか見えない', () => {
    const t = vsRoom(2);
    const g = t.g;
    const human = t.ids.find(id => g.seats.includes(id))!;
    const seat = g.seats.indexOf(human);
    const plan = seat === g.game.boss.seat ? { moves: [{ k: 'save' }] } : { moveDie: 0, dest: 0, act: { k: 'rest' }, stance: 'guard' };
    t.act(human, { t: 'vsPlan', plan });
    if (t.g.phase === 'plan') {
      const other = t.ids.find(id => id !== human)!;
      expect(viewFor(t.room, other, t.ctx.now).raidvs!.myPlan).toBeNull();
      expect(viewFor(t.room, human, t.ctx.now).raidvs!.myPlan).not.toBeNull();
      t.advance(VS_PLAN_MS);
      t.host({ t: 'tick' });
    }
    expect(t.g.phase).toBe('show');
    expect(t.g.seq).toBe(1);
    t.advance(VS_SHOW_MAX_MS);
    t.host({ t: 'tick' });
    expect(t.g.phase).toBe('plan');
    expect(t.g.game.round).toBe(2);
  });
  it('席にいない人・番でない役の計画は受け付けない', () => {
    const t = vsRoom(4, { boss: 0 });
    const g = t.g;
    const bossId = g.seats[g.game.boss.seat]!;
    const before = t.room;
    // 魔王が、勇者の形の計画を出しても受け付けない
    t.act(bossId, { t: 'vsPlan', plan: { moveDie: 0, dest: 0, act: { k: 'rest' }, stance: 'guard' } });
    expect(t.room).toBe(before);
  });
  it('届いた計画は、検査して整える', () => {
    expect(sanitizeVsPlan(null)).toBeNull();
    expect(sanitizeVsPlan({ moves: [{ k: 'hack' }] })).toBeNull();
    expect(sanitizeVsPlan({ moves: [{ k: 'save' }, { k: 'save' }, { k: 'save' }] })).toBeNull();
    expect(sanitizeVsPlan({ moves: [], next: 'charm', target: 2, side: 1 })).toEqual({ moves: [], next: 'charm', target: 2, side: 1 });
    expect(sanitizeVsPlan({ moveDie: 2, dest: 0, act: { k: 'rest' }, stance: 'guard' })).toBeNull();
    expect(sanitizeVsPlan({ moveDie: 1, dest: 3, act: { k: 'attack', target: { kind: 'boss' } }, stance: 'evade', card: 0 }))
      .toEqual({ moveDie: 1, dest: 3, act: { k: 'attack', target: { kind: 'boss' } }, stance: 'evade', card: 0 });
  });
  it('魔王に立候補した人が、魔王の席になる。CPU の席がある部屋で立候補がいなければ、CPU が魔王', () => {
    const a = vsRoom(3, { boss: 1 });
    expect(a.g.seats[a.g.game.boss.seat]).toBe(a.ids[1]);
    expect(a.g.game.boss.look).toBe('skeleton');
    const b = vsRoom(2);
    expect(b.g.seats[b.g.game.boss.seat]).toBeNull();
    expect(b.g.seats).toHaveLength(VS_SEATS);
  });
});

// 部屋を作って、ダイスレイドVS を始める
function vsRoom(n: number, opts: { boss?: number; seed?: number } = {}) {
  const t = testRoom(Array.from({ length: n }, () => [custom('軽いお題')]), { seed: opts.seed });
  t.host({ t: 'game', mode: 'raidvs' });
  if (opts.boss != null) t.act(t.ids[opts.boss], { t: 'vsBoss', look: 'skeleton' });
  t.host({ t: 'start' });
  return {
    ids: t.ids, ctx: t.ctx, act: t.act, host: t.host, advance: t.advance,
    get room() { return t.room; },
    get g() { return t.room.game as RaidVsState; },
  };
}
