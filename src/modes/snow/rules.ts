// 雪だるまの日かげ取りのルール（このフォルダの README.md の20章）。ゲームの中身は engine.ts にあり、
// ここは、部屋とのつなぎ役：誰がどの席か、誰の計画を受け付けるか、いつ解決するか、いつ次へ進むか、を決める。
// 画面・通信・ブラウザの機能は使わない（時刻と乱数は ctx で受け取る）
import { SNOW_CPU_PICK_MS, SNOW_GRACE_MS, SNOW_MAX_PLAYERS, SNOW_PICK_MS, SNOW_PLAN_MS, SNOW_SEATS, SNOW_SHOW_MAX_MS, SNOW_TAKE_MS } from '../../core/constants';
import { shuffle } from '../../core/random';
import type { ActionFrom, Ctx, RoomState, Timer } from '../../core/types';
import { cpuPlan, cpuTake, type Brain } from './ai';
import { DRAFT_ROUNDS, draftOrder, finished, newGame, offer, openCells, pickOne, ranking, resolve, take, type Plan, type State, type Step, type Taken } from './engine';
import { SHADE } from './shade';
import type { Ability } from './skills';

/** draft = スキルセレクト、plan = 計画を決める、show = 全員の画面が見終わるのを待つ */
export type SnowPhase = 'draft' | 'plan' | 'show' | 'result';

/** スキルセレクトの札。いまの番は order[took.length] */
export interface Draft { order: number[]; cards: Ability[]; took: { seat: number; ability: Ability }[] }

/** 直前に起きたこと（画面は、before から順に演出して、いまの盤面に追いつく）。null = 演出なし */
export type Last =
  | { t: 'round'; before: State; cells: number[]; hours: number[]; steps: Step[] }
  | { t: 'take'; before: State; taken: Taken };

export interface SnowState {
  kind: 'snow';
  phase: SnowPhase;
  seats: (string | null)[];     // 席に座っている参加者のID。null = CPU の席
  brains: Brain[];              // CPU が代わりに決めるときの考え方（席ごと）
  game: State;
  plans: Record<number, Plan>;  // このラウンドに出された計画（席ごと。解決するまで本人にしか見せない）
  draft: Draft | null;
  last: Last | null;
  seen: number[];               // 演出を見終わった席
  deadline: number;             // いまの場面の締め切り
  seq: number;                  // 場面か盤面が変わるたびに1つ増える（画面が、順番どおりに演出するため）
}

// CPU の席の名前と考え方。読みの上手さをばらけさせる（全員が同じだと、合計が読めすぎる）
const CPU_NAMES = ['ゆきち', 'こおりん', 'ふぶき', 'しもちゃん'];
const CPU_BRAINS: Brain[] = ['read', 'read', 'wild', 'now'];

const online = (room: RoomState) => room.players.filter(p => p.online);
const isHuman = (room: RoomState, id: string | null) => {
  const p = id ? room.players.find(x => x.id === id) : undefined;
  return !!p && p.online && !p.bot;
};
export const seatOf = (g: SnowState, id: string) => g.seats.indexOf(id);
/** 人が操作している席（CPU の席と、切断中の人の席は、ルールの側で代わりに決める） */
export const humanSeats = (room: RoomState, g: SnowState): number[] => g.seats.map((_, i) => i).filter(i => isHuman(room, g.seats[i]));
/** スキルセレクトで、いま選ぶ番の席 */
export const pickerOf = (g: SnowState): number | null => (g.phase === 'draft' && g.draft ? g.draft.order[g.draft.took.length] ?? null : null);
/** まだ誰も取っていない札 */
export const cardsLeft = (d: Draft): Ability[] => d.cards.filter(c => !d.took.some(t => t.ability === c));

export function startError(room: RoomState): string | null {
  const n = online(room).length;
  if (n < room.minPlayers) return `あと${room.minPlayers - n}人必要です（${room.minPlayers}〜${SNOW_MAX_PLAYERS}人）`;
  if (n > SNOW_MAX_PLAYERS) return `雪だるまの日かげ取りは${SNOW_MAX_PLAYERS}人までです（いま${n}人）`;
  return null;
}

export function start(room: RoomState, ctx: Ctx): SnowState {
  const players = shuffle(online(room), ctx.random).slice(0, SNOW_MAX_PLAYERS);
  room.players.forEach(p => { p.score = 0; });
  // 雪だるまが5体に満たない分は、CPU が埋める（合計の読み合いと、スキルの強さを、5体で合わせてあるため）
  const seats: (string | null)[] = Array.from({ length: Math.max(SNOW_SEATS, players.length) }, (_, i) => players[i]?.id ?? null);
  const cpu = (i: number) => i - players.length;
  const names = seats.map((_, i) => players[i]?.name ?? `🤖${CPU_NAMES[cpu(i)]}`);
  const brains = seats.map((_, i): Brain => (players[i] ? 'read' : CPU_BRAINS[cpu(i)]));
  return {
    kind: 'snow', phase: 'show', seats, brains, game: newGame(names, SHADE, ctx.random), plans: {}, draft: null, last: null,
    // 始まりは「見終わるのを待つ」場面から：広場の素材を読み込む時間が人によって違うので、全員の用意ができてから計画に入る
    seen: [], deadline: ctx.now + SNOW_SHOW_MAX_MS, seq: 1,
  };
}

function to(g: SnowState, phase: SnowPhase, deadline: number, last: Last | null) {
  g.phase = phase;
  g.deadline = deadline;
  g.last = last;
  g.seen = [];
  g.seq++;
}

/** 演出を見終わったあと：試合の終わり・スキルセレクト・計画のどれかへ */
function next(room: RoomState, g: SnowState, ctx: Ctx) {
  if (finished(g.game)) {
    const r = ranking(g.game), top = r.filter(m => m.size === r[0].size && m.safe === r[0].safe).map(m => g.seats[m.id]);
    room.players.forEach(p => { p.score = top.includes(p.id) ? 1 : 0; });
    to(g, 'result', 0, null);
  } else if (DRAFT_ROUNDS.includes(g.game.round)) {
    g.draft = { order: draftOrder(g.game, ctx.random), cards: offer(g.game, ctx.random), took: [] };
    to(g, 'draft', 0, null);
    g.deadline = pickDeadline(room, g, ctx);
  } else to(g, 'plan', ctx.now + SNOW_PLAN_MS + SNOW_GRACE_MS, null);
}

/** 次の人が選ぶ締め切り。CPU の番と、残り1枚のとき（選ぶ余地がない）は、演出の間だけ置いて進める */
function pickDeadline(room: RoomState, g: SnowState, ctx: Ctx) {
  const seat = pickerOf(g), last = cardsLeft(g.draft!).length === 1;
  return ctx.now + (seat != null && isHuman(room, g.seats[seat]) && !last ? SNOW_TAKE_MS + SNOW_PICK_MS + SNOW_GRACE_MS : SNOW_CPU_PICK_MS);
}

function pick(room: RoomState, g: SnowState, ability: Ability, ctx: Ctx) {
  const seat = pickerOf(g)!, before = g.game, r = take(before, seat, ability, SHADE), d = g.draft!;
  g.game = r.state;
  d.took.push({ seat, ability });
  const last: Last = { t: 'take', before, taken: r.taken };
  if (d.took.length < d.order.length) { to(g, 'draft', 0, last); g.deadline = pickDeadline(room, g, ctx); return; }
  g.draft = null;
  to(g, 'plan', ctx.now + SNOW_TAKE_MS + SNOW_PLAN_MS + SNOW_GRACE_MS, last);
}

function resolveRound(room: RoomState, g: SnowState, ctx: Ctx) {
  const before = g.game, open = openCells(before, SHADE);
  const plans = before.men.map((m): Plan => {
    const mine = g.plans[m.id];
    // 計画を出さずに時間切れになった人は、マスも時間もくじ引き（1回きりのユニゾンは、勝手に使わない）
    if (!mine && isHuman(room, g.seats[m.id])) return { ...cpuPlan(before, m, 'wild', SHADE, ctx.random), unison: [] };
    // CPU の席と、切断中の人は、CPU の考え方で決める
    if (!mine) return cpuPlan(before, m, g.brains[m.id], SHADE, ctx.random);
    return open.includes(mine.cell) ? mine : { ...mine, cell: pickOne(open, ctx.random) };
  });
  const r = resolve(before, plans, SHADE, ctx.random);
  g.game = r.state;
  g.plans = {};
  to(g, 'show', ctx.now + SNOW_SHOW_MAX_MS, { t: 'round', before, cells: plans.map(p => p.cell), hours: plans.map(p => p.hours), steps: r.steps });
}

export function checkAdvance(room: RoomState, g: SnowState, ctx: Ctx) {
  const humans = humanSeats(room, g);
  if (g.phase === 'plan' && humans.every(s => s in g.plans)) resolveRound(room, g, ctx);
  else if (g.phase === 'show' && humans.every(s => g.seen.includes(s))) next(room, g, ctx);
  // 選ぶ番の人が抜けたら、CPU の番と同じ間で進める
  else if (g.phase === 'draft') g.deadline = Math.min(g.deadline, pickDeadline(room, g, ctx));
}

export function reduce(room: RoomState, g: SnowState, a: ActionFrom, ctx: Ctx): boolean {
  // 誰の操作かは、届いた中身ではなく、送ってきた人の席から決める（なりすましを防ぐ）
  const seat = seatOf(g, a.from), human = seat >= 0 && isHuman(room, g.seats[seat]);
  switch (a.t) {
    case 'snowPlan':
      if (g.phase !== 'plan' || !human || a.seq !== g.seq || seat in g.plans) return false;
      g.plans[seat] = a.plan;
      checkAdvance(room, g, ctx);
      return true;
    case 'snowTake':
      if (g.phase !== 'draft' || !human || a.seq !== g.seq || pickerOf(g) !== seat || !cardsLeft(g.draft!).includes(a.ability)) return false;
      pick(room, g, a.ability, ctx);
      return true;
    case 'snowSeen':
      if (g.phase !== 'show' || !human || a.seq !== g.seq || g.seen.includes(seat)) return false;
      g.seen.push(seat);
      checkAdvance(room, g, ctx);
      return true;
    case 'tick': {
      if (a.from !== room.hostId || g.phase === 'result' || ctx.now < g.deadline) return false;
      if (g.phase === 'plan') resolveRound(room, g, ctx);
      else if (g.phase === 'show') next(room, g, ctx);
      else { const id = pickerOf(g)!; pick(room, g, cpuTake(g.game, g.game.men[id], cardsLeft(g.draft!), ctx.random), ctx); }
      return true;
    }
    default:
      return false;
  }
}

export const nextTimer = (g: SnowState): Timer | null => (g.phase === 'result' ? null : { at: g.deadline, action: { t: 'tick' } });
