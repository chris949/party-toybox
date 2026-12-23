// ダイスレイドVS で、各参加者に見せてよい情報（19.10）。
// 魔王と勇者で、見える物が違う：
//   勇者には、魔王が触ったマスの種類を見せない（足跡だけ）。魔王の技の候補・伏せた狙いも見せない（見破りを使えば、狙いだけ見える）
//   魔王には、勇者の手札の中身を見せない（枚数だけ）。勇者の構えも見せない（千里眼を使えば、その人の構えだけ見える）
//   出された計画は、解決するまで本人にしか見せない。乱数の種も送らない（先の出目を計算できないように）
import { titles, type BossPlan, type CardId, type HeroPlan, type Plan, type Title, type TileType, type VsEvent, type VsState } from './engine';
import { humanSeats, seatOf, type RaidVsState, type VsPhase } from './rules';
import type { RoomState } from '../../core/types';

export type SeenTile = TileType | 'unknown';
export interface VsPeek { seat: number; target?: number; side?: 0 | 1; stance?: HeroPlan['stance']; submitted: boolean }

export interface RaidVsView {
  phase: VsPhase;
  seq: number;
  mySeat: number;            // 自分の席（座っていなければ -1）
  seats: (string | null)[];
  game: Omit<VsState, 'types' | 'heroes'> & { types: SeenTile[]; heroes: (VsState['heroes'][number] & { handCount: number })[] };
  myPlan: Plan | null;
  waiting: number[];         // まだ計画を出していない、人の席
  peeks: VsPeek[];           // 自分が使ったのぞき見の結果
  events: VsEvent[];
  left: number;              // 締め切り（計画）／演出の終わり（解決）までの残り（ミリ秒）
  titles: Title[];
}

export function raidVsView(room: RoomState, g: RaidVsState, id: string, now: number): RaidVsView {
  const s = g.game;
  const mySeat = seatOf(g, id);
  const amBoss = mySeat === s.boss.seat;
  const over = s.phase === 'over';
  const types: SeenTile[] = s.types.map((t, i) => (amBoss || over || !s.tampered[i] ? t : 'unknown'));
  const heroes = s.heroes.map(h => ({
    ...h,
    handCount: h.hand.length,
    hand: amBoss && !over ? ([] as CardId[]) : h.hand,
  }));
  const boss = { ...s.boss, candidates: amBoss ? s.boss.candidates : [] };
  const peeks: VsPeek[] = (g.peeks[mySeat] ?? []).map(t => {
    const p = g.plans[t];
    if (t === s.boss.seat) {
      const bp = p as BossPlan | undefined;
      return { seat: t, target: bp?.target, side: bp?.side, submitted: !!bp };
    }
    const hp = p as HeroPlan | undefined;
    return { seat: t, stance: hp?.stance, submitted: !!hp };
  });
  const pending = humanSeats(room, g).filter(seat => !(seat in g.plans));
  return {
    phase: g.phase,
    seq: g.seq,
    mySeat,
    seats: g.seats,
    game: { ...s, seed: 0, rng: 0, types, heroes, boss },
    myPlan: g.plans[mySeat] ?? null,
    waiting: g.phase === 'plan' ? pending : [],
    peeks,
    events: g.events,
    left: Math.max(0, (g.phase === 'plan' ? g.deadline : g.phase === 'show' ? g.showUntil : 0) - now),
    titles: over ? titles(s) : [],
  };
}
