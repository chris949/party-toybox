// 雪だるまの日かげ取りで、各参加者に見せてよい情報（このフォルダの README.md の 20.9）。
//   見せる：名前・ライフ・助かった回数・取ったスキル・発動ずみのユニゾン（取る瞬間を全員が見ているので、秘密ではない）
//   見せない：ほかの人の計画（立つマス・進める時間・リベンジサンの止まる所・発動の予約）。解決が始まるまでは、出したかどうかだけ
import type { RoomState } from '../../core/types';
import { SNOW_GRACE_MS } from '../../core/constants';
import { glared, spent, type Plan, type Size, type State } from './engine';
import { humanSeats, seatOf, type Draft, type Last, type SnowPhase, type SnowState } from './rules';
import { FUSIONS, FUSION_IDS, ready, type Ability, type Fusion } from './skills';

export interface SnowView {
  phase: SnowPhase;
  seq: number;
  mySeat: number;        // 自分の席（座っていなければ -1）
  game: State;
  draft: Draft | null;
  last: Last | null;
  myPlan: Plan | null;
  waiting: number[];     // まだ計画を出していない（まだ見終わっていない）、人の席
  left: number;          // 締め切りまでの残り（ミリ秒）。届くまでの遅れの分は、引いてある
}

export function snowView(room: RoomState, g: SnowState, id: string, now: number): SnowView {
  const mySeat = seatOf(g, id);
  return {
    phase: g.phase, seq: g.seq, mySeat, game: g.game, draft: g.draft, last: g.last,
    myPlan: g.plans[mySeat] ?? null,
    waiting: humanSeats(room, g).filter(s => (g.phase === 'plan' ? !(s in g.plans) : g.phase === 'show' && !g.seen.includes(s))),
    left: Math.max(0, g.deadline - SNOW_GRACE_MS - now),
  };
}

// ───────────── 広場のページが、一覧とメニューに出すもの ─────────────
export interface Row { id: number; name: string; size: Size; safe: number; skills: Ability[]; unisons: Fusion[]; aimed: boolean; /** 使いきったスキル。note は、残り回数などのひとこと */ spent: Ability[]; note: Partial<Record<Ability, string>> }
/** 自分にだけ見せるユニゾンの状態。missing は、足りないほうのスキル */
export interface UnisonRow { id: Fusion; state: 'ready' | 'almost' | 'used' | 'none'; missing: Ability[] }

export function rowsOf(st: State): Row[] {
  const target = glared(st);
  return st.men.map(m => ({
    id: m.id, name: m.name, size: m.size, safe: m.safe, skills: [...new Set(m.got)], unisons: [...m.fused], aimed: target === m.id, spent: spent(m), note: {
      ...(m.mirror ? { mirror: `あと${m.mirror}回` } : {}), ...(m.roller ? { roller: `あと${m.roller}ラウンド` } : {}), ...(m.frost ? { recover: 'いま、カチコチ' } : {}),
      ...(m.wall ? { wall: `あと${m.wall}回` } : {}), ...(m.penguin ? { penguin: `あと${m.penguin}ラウンド` } : {}), ...(m.cloud ? { cloud: `あと${m.cloud}ラウンド` } : {}), ...(m.rest.sled ? { sled: '休み中' } : {}),
    },
  }));
}
/** 本人の画面だけで使う（ほかの人が「いま発動できる」ことは、どこにも出さない） */
export function unisonsOf(st: State, me: number): UnisonRow[] {
  const mine = st.men[me], can = ready(mine), order = { ready: 0, almost: 1, used: 2, none: 3 };
  return FUSION_IDS.map((id): UnisonRow => {
    const missing = [FUSIONS[id].a, FUSIONS[id].b].filter(a => !mine.got.includes(a));
    return { id, missing, state: mine.fused.includes(id) ? 'used' : can.includes(id) ? 'ready' : missing.length === 1 ? 'almost' : 'none' };
  }).sort((a, b) => order[a.state] - order[b.state]);
}

// ───────────── 広場のページに渡す前の下ごしらえ ─────────────
const WIDE: Record<string, string> = { '<': '＜', '>': '＞', '&': '＆', '"': '”', "'": '’', '`': '｀' };
/** 広場のページは HTML を文字で組み立てるので、名前などに混ざった記号を、渡す前にまとめて全角にする（どこで使っても安全になるように） */
export function harmless<T>(v: T): T {
  if (typeof v === 'string') return v.replace(/[<>&"'`]/g, c => WIDE[c]) as T;
  if (Array.isArray(v)) return v.map(harmless) as T;
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [harmless(k), harmless(x)])) as T;
  return v;
}
