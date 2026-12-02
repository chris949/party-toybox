// ダイスレイドVS のルール（このフォルダの README.md の19章）。ゲームの中身は engine.ts にあり、
// ここは、部屋とのつなぎ役：誰がどの席か、誰の計画を受け付けるか、いつ一斉に解決するか、を決める。
// 画面・通信・ブラウザの機能は使わない（時刻と乱数は ctx で受け取る）
import { VS_PLAN_MS, VS_SEATS, VS_SHOW_MS, VS_SHOW_PER_EVENT_MS, VS_SHOW_MAX_MS } from '../../core/constants';
import { shuffle } from '../../core/random';
import type { ActionFrom, Ctx, RoomState, Timer } from '../../core/types';
import { CLASS_IDS } from '../raid/engine';
import { bossPlanAI, heroPlanAI } from './ai';
import { aliveHeroes, createVs, heroAt, LOOK_IDS, resolveRound, type Look, type Plan, type VsEvent, type VsState } from './engine';

export type VsPhase = 'plan' | 'show' | 'result';

export interface RaidVsState {
  kind: 'raidvs';
  phase: VsPhase;
  seats: (string | null)[];        // 席に座っている参加者のID。null = CPU の席
  names: Record<string, string>;
  game: VsState;
  plans: Record<number, Plan>;      // このラウンドに出された計画（席ごと。解決するまで本人にしか見せない）
  peeks: Record<number, number[]>;  // このラウンドの「のぞき見」：使った席 → 見た相手の席
  deadline: number;                 // 計画の締め切り
  showUntil: number;                // 解決の演出の終わり
  seq: number;                      // 解決の通し番号
  events: VsEvent[];                // 直前の解決で起きたこと
}

const online = (room: RoomState) => room.players.filter(p => p.online);
const isHuman = (room: RoomState, id: string | null) => {
  const p = id ? room.players.find(x => x.id === id) : undefined;
  return !!p && p.online && !p.bot;
};
export const seatOf = (g: RaidVsState, id: string) => g.seats.indexOf(id);

export function startError(room: RoomState): string | null {
  const n = online(room).length;
  if (n < room.minPlayers) return `あと${room.minPlayers - n}人必要です（${room.minPlayers}〜${VS_SEATS}人）`;
  if (n > VS_SEATS) return `ダイスレイドVSは${VS_SEATS}人までです（いま${n}人）`;
  return null;
}

export function start(room: RoomState, ctx: Ctx): RaidVsState {
  const players = shuffle(online(room), ctx.random).slice(0, VS_SEATS);
  room.players.forEach(p => { p.score = 0; });
  const seats: (string | null)[] = Array.from({ length: VS_SEATS }, (_, i) => players[i]?.id ?? null);
  // 魔王：立候補した人からランダム。いなければ CPU の席（全員が人なら、ランダムな1人）［提案］
  const cands = seats.filter((id): id is string => !!id && !!room.vsBossBy[id]);
  const cpuSeat = seats.indexOf(null);
  const bossSeat = cands.length ? seats.indexOf(cands[Math.floor(ctx.random() * cands.length)])
    : cpuSeat >= 0 ? cpuSeat : Math.floor(ctx.random() * VS_SEATS);
  const bossId = seats[bossSeat];
  const look: Look = (bossId && room.vsBossBy[bossId]) || LOOK_IDS[Math.floor(ctx.random() * LOOK_IDS.length)];
  // 勇者の職業：ロビーで選んだ職業（ダイスレイドと同じ選び方）。選んでいない人と CPU は、空いている職業から
  const heroSeats = seats.map((_, i) => i).filter(i => i !== bossSeat);
  const picked = heroSeats.map(i => (seats[i] && room.raidClassBy[seats[i]!]) || null);
  const free = CLASS_IDS.filter(c => !picked.includes(c));
  const classes = picked.map((c, i) => c ?? free.shift() ?? CLASS_IDS[i % CLASS_IDS.length]);
  const names = seats.map((id, i) => (id ? players.find(p => p.id === id)!.name : `CPU${i + 1}`));
  const game = createVs({ seed: Math.floor(ctx.random() * 2 ** 31), length: room.raidMode, bossSeat, look, names, classes });
  const g: RaidVsState = {
    kind: 'raidvs', phase: 'plan', seats, names: Object.fromEntries(players.map(p => [p.id, p.name])), game,
    plans: {}, peeks: {}, deadline: ctx.now + VS_PLAN_MS, showUntil: 0, seq: 0, events: [],
  };
  planCpus(room, g);
  return g;
}

/** CPU の席の計画は、ラウンドの始めに決めておく（千里眼・見破りで、のぞけるように） */
function planCpus(room: RoomState, g: RaidVsState) {
  const s = g.game;
  if (!isHuman(room, g.seats[s.boss.seat])) g.plans[s.boss.seat] = bossPlanAI(s);
  for (const h of aliveHeroes(s)) if (!isHuman(room, g.seats[h.seat])) g.plans[h.seat] = heroPlanAI(s, h.seat);
}

/** このラウンドに、人が計画を出す必要がある席（CPU・切断中の人の席は、解決のときに CPU が決める） */
export function humanSeats(room: RoomState, g: RaidVsState): number[] {
  const s = g.game;
  return g.seats.map((id, seat) => ({ id, seat })).filter(({ id, seat }) => {
    if (!isHuman(room, id)) return false;
    if (seat === s.boss.seat) return true;
    return !!heroAt(s, seat)?.alive;
  }).map(x => x.seat);
}

function resolve(room: RoomState, g: RaidVsState, ctx: Ctx) {
  const s = g.game;
  const plans: Record<number, Plan> = {};
  plans[s.boss.seat] = g.plans[s.boss.seat] ?? bossPlanAI(s);
  for (const h of aliveHeroes(s)) plans[h.seat] = g.plans[h.seat] ?? heroPlanAI(s, h.seat);
  const r = resolveRound(s, plans);
  g.game = r.state;
  g.events = r.events;
  g.plans = {};
  g.peeks = {};
  g.seq++;
  g.phase = 'show';
  g.showUntil = ctx.now + Math.min(VS_SHOW_MAX_MS, VS_SHOW_MS + VS_SHOW_PER_EVENT_MS * r.events.length);
  if (g.game.winner) {
    // 勝った側に1点（部屋の順位の表示用）
    g.seats.forEach((id, seat) => {
      const p = room.players.find(x => x.id === id);
      if (!p) return;
      const isBoss = seat === g.game.boss.seat;
      p.score = (g.game.winner === 'boss') === isBoss ? 1 : 0;
    });
  }
}

const allIn = (room: RoomState, g: RaidVsState) => humanSeats(room, g).every(seat => seat in g.plans);

export function checkAdvance(room: RoomState, g: RaidVsState, ctx: Ctx) {
  // 抜けた人がいて、残りの人がみな出し終えていたら、すぐに解決する
  if (g.phase === 'plan' && allIn(room, g)) resolve(room, g, ctx);
}

export function reduce(room: RoomState, g: RaidVsState, a: ActionFrom, ctx: Ctx): boolean {
  const isHost = a.from === room.hostId;
  const s = g.game;
  switch (a.t) {
    case 'vsPlan': {
      // 誰の計画かは、届いた中身ではなく、送ってきた人の席から決める
      const seat = seatOf(g, a.from);
      if (g.phase !== 'plan' || seat < 0 || !humanSeats(room, g).includes(seat)) return false;
      const isBoss = seat === s.boss.seat;
      if (isBoss !== ('moves' in (a.plan as object))) return false;
      g.plans[seat] = a.plan as Plan;
      if (allIn(room, g)) resolve(room, g, ctx);
      return true;
    }
    case 'vsPeek': {
      // のぞき見：勇者は「見破り」で魔王の狙いを、魔王は「千里眼」で勇者1人の構えを見る（19.6）
      const seat = seatOf(g, a.from);
      if (g.phase !== 'plan' || s.phase !== 'battle' || seat < 0) return false;
      const used = g.peeks[seat] ?? [];
      if (seat === s.boss.seat) {
        const t = heroAt(s, a.target);
        if (!t?.alive || s.boss.eyes < 1 || used.includes(a.target)) return false;
        s.boss.eyes--;
        g.peeks[seat] = [...used, a.target];
      } else {
        const h = heroAt(s, seat);
        if (!h?.alive || h.scouts < 1 || used.length || a.target !== s.boss.seat || !s.boss.intent) return false;
        h.scouts--;
        g.peeks[seat] = [s.boss.seat];
      }
      return true;
    }
    case 'tick':
      if (!isHost) return false;
      if (g.phase === 'plan' && ctx.now >= g.deadline) { resolve(room, g, ctx); return true; }
      if (g.phase === 'show' && ctx.now >= g.showUntil) {
        if (g.game.winner) g.phase = 'result';
        else { g.phase = 'plan'; g.deadline = ctx.now + VS_PLAN_MS; planCpus(room, g); }
        return true;
      }
      return false;
    default:
      return false;
  }
}

export function nextTimer(g: RaidVsState): Timer | null {
  if (g.phase === 'plan') return { at: g.deadline, action: { t: 'tick' } };
  if (g.phase === 'show') return { at: g.showUntil, action: { t: 'tick' } };
  return null;
}
