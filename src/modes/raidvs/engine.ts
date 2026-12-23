// ダイスレイドVS のゲームの中身（このフォルダの README.md の 19章）。
// 魔王1人と勇者3人が、全員同時に行動を決め、一斉に解決する。1ラウンド＝「全員が決める → 一斉に解決」。
// 画面・通信・ブラウザの機能は使わない。乱数は、状態の中の種から作る（ホストだけが進めても結果がぶれない）
import type { ClassId } from '../raid/engine';

// ───────────────────────── 定義 ─────────────────────────

export type VsLength = 'quick' | 'standard';
export type Look = 'dragon' | 'witch' | 'skeleton';
export type TileType = 'start' | 'coin' | 'card' | 'chest' | 'heal' | 'shop' | 'trap' | 'thief' | 'curse' | 'fate' | 'warp' | 'ambush' | 'scout';
export type CardId = 'potion' | 'bell' | 'ward' | 'power' | 'dash' | 'holy';
export type SkillId = 'normal' | 'sweep' | 'snipe' | 'roar' | 'curse' | 'summon' | 'confuse' | 'absorb' | 'charm';
export type MonsterKind = 'slime' | 'goblin' | 'orc';
export type Stance = 'guard' | 'evade';

/** 長さ：準備と決戦のラウンド数・魔王の HP・盤面の輪の数（19.3） */
export const VS_LENGTHS: Record<VsLength, { label: string; prep: number; battle: number; bossHp: number; rings: number }> = {
  quick: { label: 'ショート（約10分）', prep: 5, battle: 5, bossHp: 44, rings: 2 },
  standard: { label: 'ロング（約20分）', prep: 10, battle: 10, bossHp: 78, rings: 3 },
};

/** 勇者の職業ごとの数字（小さい数字。19.4） */
export const VS_CLASSES: Record<ClassId, { name: string; icon: string; hp: number; atk: number; range: number; passive: string }> = {
  warrior: { name: '戦士', icon: '⚔️', hp: 12, atk: 1, range: 1, passive: 'HPが半分以下なら攻撃+1。かばう：同じマスの仲間への狙い撃ちを引き受ける' },
  mage: { name: '魔法使い', icon: '🔮', hp: 8, atk: 1, range: 2, passive: '行動ダイスが5以上なら攻撃+1' },
  priest: { name: '僧侶', icon: '✝️', hp: 10, atk: 1, range: 1, passive: '「休む」で、同じマスと隣のマスの仲間も2回復。呪いを解く' },
  archer: { name: '弓兵', icon: '🏹', hp: 9, atk: 1, range: 3, passive: '距離2以上の相手への攻撃+1' },
};

export const MONSTERS: Record<MonsterKind, { name: string; hp: number; atk: number; coins: number }> = {
  slime: { name: 'スライム', hp: 2, atk: 1, coins: 2 },
  goblin: { name: 'ゴブリン', hp: 3, atk: 1, coins: 3 },
  orc: { name: 'オーク', hp: 5, atk: 2, coins: 5 },
};

export const TILE_INFO: Record<TileType, { name: string; icon: string; desc: string }> = {
  start: { name: '拠点', icon: '🏠', desc: '止まると、次のラウンドにレベルアップできる' },
  coin: { name: 'コイン', icon: '🪙', desc: 'コイン+3' },
  card: { name: 'カード', icon: '🃏', desc: 'カードを1枚引く' },
  chest: { name: '宝箱', icon: '🎁', desc: 'コイン+5か、カード（聖水が出やすい）' },
  heal: { name: '回復の泉', icon: '💚', desc: '同じマスの全員がHP+3' },
  shop: { name: 'ショップ', icon: '🛒', desc: '止まると、次のラウンドにカードを買う・レベルアップできる' },
  trap: { name: '罠', icon: '⚠️', desc: '1ダメージ（防げない）。魔王に千里眼が1つ入る' },
  thief: { name: '盗賊', icon: '🦝', desc: 'コインを3割（最低2枚）盗まれる' },
  curse: { name: '呪い', icon: '💀', desc: '次のラウンド、ダイスの1つが1になる' },
  fate: { name: '運命', icon: '❓', desc: '良いことも悪いことも起きる' },
  warp: { name: 'ワープ', icon: '🌀', desc: 'どこかのマスへ飛ばされる' },
  ambush: { name: '待ち伏せ', icon: '⚔️', desc: '魔物が現れて襲ってくる' },
  scout: { name: '偵察', icon: '🔭', desc: '「見破り」を1つもらう（決戦で、魔王の伏せた狙いを見られる）' },
};

export const CARDS: Record<CardId, { name: string; icon: string; desc: string; ally?: boolean }> = {
  potion: { name: '回復薬', icon: '🧪', desc: '自分のHP+3' },
  bell: { name: '癒しの鐘', icon: '🔔', desc: '勇者全員のHP+2' },
  ward: { name: '守りの札', icon: '🛡', desc: '仲間1人の、このラウンドの被ダメージ-2', ally: true },
  power: { name: '渾身', icon: '💥', desc: 'このラウンドの攻撃ダメージ×2' },
  dash: { name: '疾走', icon: '👟', desc: 'このラウンドの移動+2' },
  holy: { name: '聖水', icon: '💧', desc: '持っているだけで、混乱・魅了を1回防ぐ（使うと消える）' },
};
export const CARD_IDS = Object.keys(CARDS) as CardId[];
export const CARD_PRICE = 4;
export const HAND_MAX = 3;
/** レベルアップの費用（Lv1→2, 2→3, 3→4, 4→5） */
export const LEVEL_COSTS = [5, 7, 9, 11];
export const LEVEL_MAX = 5;
/** 魔王が1ラウンドに動かせる手の数（準備フェーズ） */
export const BOSS_MOVES = 2;
/** 威圧：魔王の隣のマスにいる勇者が、毎ラウンド受けるダメージの固定部分 */
export const AURA = 1;
/** 千里眼の上限 */
export const EYES_MAX = 2;

/** 魔王の技（19.6）。mana＞0 が大技 */
export const SKILLS: Record<SkillId, { name: string; mana: number; target: 'none' | 'hero' | 'side'; desc: string }> = {
  normal: { name: '通常攻撃', mana: 0, target: 'hero', desc: '隣にいる勇者1人に「2＋ブレ」' },
  sweep: { name: '薙ぎ払い', mana: 0, target: 'side', desc: '予告した2つの範囲のどちらかの全員に「3＋ブレ」' },
  snipe: { name: '狙い撃ち', mana: 0, target: 'hero', desc: '勇者1人に「4＋ブレ」' },
  roar: { name: '咆哮', mana: 0, target: 'none', desc: '勇者全員に1。回避できない' },
  curse: { name: '呪い', mana: 0, target: 'hero', desc: '勇者1人の、次に振るダイスの1つが1になる' },
  summon: { name: '召喚', mana: 0, target: 'none', desc: 'ザコを2体呼ぶ' },
  confuse: { name: '混乱', mana: 2, target: 'hero', desc: '勇者1人の、次のラウンドの行動がルーレットになる' },
  absorb: { name: '吸収', mana: 2, target: 'hero', desc: '勇者1人のカードを1枚奪い、魔王のHP+3' },
  charm: { name: '魅了', mana: 3, target: 'hero', desc: '勇者1人が、次のラウンドだけ味方を攻撃する（殴る相手は本人が選ぶ）' },
};
export const SKILL_IDS = Object.keys(SKILLS) as SkillId[];
/** 候補に出る技（通常攻撃は、いつでも選べるので候補には出さない） */
const DRAW_SKILLS = SKILL_IDS.filter(k => k !== 'normal');

/** 魔王の見た目。技は共通で、名前だけが変わる（19.7） */
export const LOOKS: Record<Look, { name: string; boss: string; names: Partial<Record<SkillId, string>> }> = {
  dragon: { name: '竜', boss: '魔竜ヴォルグ', names: { confuse: '竜の幻惑', charm: '竜眼', roar: '咆哮', sweep: '尾の薙ぎ払い' } },
  witch: { name: '魔女', boss: '魔女ネブラ', names: { confuse: '幻惑の香', charm: '甘い誘惑', roar: '金切り声', sweep: '魔法陣' } },
  skeleton: { name: '骸骨王', boss: '骸骨王ザルグ', names: { confuse: '亡者のささやき', charm: '死の契約', roar: '骨鳴らし', sweep: '大鎌' } },
};
export const LOOK_IDS = Object.keys(LOOKS) as Look[];
export const skillName = (look: Look, k: SkillId) => LOOKS[look].names[k] ?? SKILLS[k].name;

/** 薙ぎ払いの範囲（盤面を半分に分けたもの） */
export const HALVES = ['北', '東', '南', '西'] as const;
const inHalf = (h: number, x: number, y: number) => (h === 0 ? y < 0 : h === 1 ? x > 0 : h === 2 ? y > 0 : x < 0);

/** ブレ：サイコロの出目を、ダメージの小さな上乗せにしたもの（1〜2→0、3〜4→1、5〜6→2） */
export const bure = (v: number) => Math.max(0, Math.ceil(v / 2) - 1);

// ───────────────────────── 盤面 ─────────────────────────

export interface Tile { id: number; x: number; y: number; ring: number; adj: number[] }
export interface Board { tiles: Tile[]; start: number; bossDist: number[]; dist: number[][] }

/**
 * 魔王を中心にした、四角い輪の盤面。輪 r は max(|x|,|y|) = r のマス（8r マス）。
 * 輪の中は隣どうし、輪と輪は各辺のまん中でつながる。ショートは2重（24マス）、ロングは3重（48マス）
 */
export function buildBoard(rings: number): Board {
  const tiles: Tile[] = [];
  const at = new Map<string, number>();
  for (let r = 1; r <= rings; r++) {
    for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) {
      if (Math.max(Math.abs(x), Math.abs(y)) !== r) continue;
      at.set(`${x},${y}`, tiles.length);
      tiles.push({ id: tiles.length, x, y, ring: r, adj: [] });
    }
  }
  const link = (a: number, b: number) => { if (!tiles[a].adj.includes(b)) { tiles[a].adj.push(b); tiles[b].adj.push(a); } };
  for (const t of tiles) {
    for (const [dx, dy] of [[1, 0], [0, 1]]) {
      const n = at.get(`${t.x + dx},${t.y + dy}`);
      if (n !== undefined && tiles[n].ring === t.ring) link(t.id, n);
    }
  }
  for (let r = 1; r < rings; r++) {
    for (const [x, y] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) link(at.get(`${x * r},${y * r}`)!, at.get(`${x * (r + 1)},${y * (r + 1)}`)!);
  }
  const dist = tiles.map(t => {
    const d = tiles.map(() => Infinity);
    d[t.id] = 0;
    const q = [t.id];
    while (q.length) { const c = q.shift()!; for (const n of tiles[c].adj) if (d[n] === Infinity) { d[n] = d[c] + 1; q.push(n); } }
    return d;
  });
  const inner = tiles.filter(t => t.ring === 1).map(t => t.id);
  const bossDist = tiles.map(t => 1 + Math.min(...inner.map(i => dist[t.id][i])));
  return { tiles, start: at.get(`${-rings},${-rings}`)!, bossDist, dist };
}
const BOARDS: Record<VsLength, Board> = { quick: buildBoard(2), standard: buildBoard(3) };
export const boardOf = (len: VsLength) => BOARDS[len];

/** そのマスから、steps 歩以内で行けるマス（戻り道もよい） */
export function reachable(b: Board, from: number, steps: number): number[] {
  return b.tiles.filter(t => b.dist[from][t.id] <= steps).map(t => t.id);
}

// ───────────────────────── 状態 ─────────────────────────

export interface HeroStats { dmg: number; explored: number[]; heal: number; guard: number; charmDmg: number; traps: number; targeted: number }
export interface Hero {
  seat: number; name: string; classId: ClassId;
  hp: number; maxHp: number; atkBonus: number; level: number; coins: number; hand: CardId[];
  tile: number; alive: boolean;
  cursed: boolean;   // 次に振るダイスの1つが1になる
  confused: boolean; // このラウンドの行動がルーレット
  charmed: boolean;  // このラウンドだけ味方を攻撃する
  confuseNext: boolean; charmNext: boolean; // 魔王の技を受けた。次のラウンドに混乱・魅了になる
  ward: number; power: boolean; // このラウンドだけの効果
  scouts: number;    // 見破り
  canShop: boolean;  // ショップに止まった（次のラウンドに買える）
  canLevel: boolean; // ショップか拠点に止まった（次のラウンドにレベルアップできる）
  stats: HeroStats;
}
export interface Monster { id: number; kind: MonsterKind; hp: number; maxHp: number; atk: number; tile: number }
export interface BossState {
  seat: number; name: string; look: Look;
  hp: number; maxHp: number; mana: number; eyes: number;
  /** 予告中の技（このラウンドに撃つ）。薙ぎ払いなら、範囲の候補2つ */
  intent: { skill: SkillId; sides?: [number, number] } | null;
  /** 次のラウンドの技の候補（魔王だけが見る） */
  candidates: SkillId[];
  lastBig: boolean; lastTarget: number | null;
  appeared: boolean;
}
export interface VsState {
  seed: number; rng: number; length: VsLength;
  round: number; prepRounds: number; battleRounds: number;
  phase: 'prep' | 'battle' | 'over';
  types: TileType[];      // マスの本当の種類
  tampered: boolean[];    // 魔王が触ったマス（勇者には足跡だけが見える）
  heroes: Hero[];         // 勇者（席の番号は seat）
  boss: BossState;
  monsters: Monster[]; nextMonsterId: number;
  dice: Record<number, [number, number]>; // 勇者のこのラウンドの出目
  winner: 'heroes' | 'boss' | null;
  log: string[];
}

// 勇者の計画（同時に、伏せて決める）
export type ActPlan =
  | { k: 'attack'; target: { kind: 'boss' } | { kind: 'monster'; id: number } }
  | { k: 'rest' }
  | { k: 'charm'; ally: number }; // 魅了されているとき：殴る味方の席
export interface HeroPlan {
  moveDie: 0 | 1; dest: number; act: ActPlan; stance: Stance;
  card?: number; cardAlly?: number;           // 使うカード（手札の番号）と、守りの札の相手
  buy?: { k: 'card'; idx: number } | { k: 'level'; choice: 'atk' | 'hp' };
}
export type BossMove = { k: 'shift'; from: number; to: number } | { k: 'swap'; a: number; b: number } | { k: 'save' };
export interface BossPlan {
  moves: BossMove[];   // 準備フェーズ：2手まで
  next?: SkillId;      // 次のラウンドの技（候補から。通常攻撃はいつでも）
  target?: number;     // 予告中の技の対象（勇者の席）
  side?: 0 | 1;        // 予告中の薙ぎ払いの、どちらの範囲か
}
export type Plan = HeroPlan | BossPlan;

export type VsEvent = { text: string; tone: 'good' | 'bad' | 'info' | 'big'; seat?: number };

export interface VsSetup { seed: number; length: VsLength; bossSeat: number; look: Look; names: string[]; classes: ClassId[] }

// ───────────────────────── 乱数 ─────────────────────────

function rnd(s: VsState): number {
  // mulberry32
  let t = (s.rng = (s.rng + 0x6d2b79f5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const d6 = (s: VsState) => 1 + Math.floor(rnd(s) * 6);
const pickOne = <T,>(s: VsState, a: readonly T[]): T => a[Math.floor(rnd(s) * a.length)];
function shuffled<T>(s: VsState, a: readonly T[]): T[] {
  const r = [...a];
  for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(rnd(s) * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; }
  return r;
}

// ───────────────────────── 生成 ─────────────────────────

/** マスの種類の配分（拠点を除く）。ショート23マス・ロング47マス */
const TILE_BAG: Record<VsLength, Partial<Record<TileType, number>>> = {
  quick: { coin: 4, card: 3, chest: 2, heal: 2, shop: 2, trap: 3, thief: 1, curse: 1, fate: 2, warp: 1, ambush: 1, scout: 1 },
  standard: { coin: 8, card: 6, chest: 4, heal: 4, shop: 3, trap: 6, thief: 2, curse: 2, fate: 4, warp: 2, ambush: 3, scout: 3 },
};

export function createVs(o: VsSetup): VsState {
  const cfg = VS_LENGTHS[o.length];
  const b = boardOf(o.length);
  const s: VsState = {
    seed: o.seed, rng: o.seed, length: o.length, round: 1, prepRounds: cfg.prep, battleRounds: cfg.battle, phase: 'prep',
    types: [], tampered: b.tiles.map(() => false), heroes: [],
    boss: {
      seat: o.bossSeat, name: LOOKS[o.look].boss, look: o.look, hp: cfg.bossHp, maxHp: cfg.bossHp, mana: 0, eyes: 0,
      intent: null, candidates: [], lastBig: false, lastTarget: null, appeared: false,
    },
    monsters: [], nextMonsterId: 1, dice: {}, winner: null, log: [],
  };
  // マスの種類：拠点だけ決まった場所。ほかは、配分どおりにランダムに置く（19.5）
  const bag = Object.entries(TILE_BAG[o.length]).flatMap(([k, n]) => Array.from({ length: n! }, () => k as TileType));
  const order = shuffled(s, bag);
  s.types = b.tiles.map(t => (t.id === b.start ? 'start' : order.pop()!));
  let ci = 0;
  for (let seat = 0; seat < o.names.length; seat++) {
    if (seat === o.bossSeat) continue;
    const classId = o.classes[ci++];
    const c = VS_CLASSES[classId];
    s.heroes.push({
      seat, name: o.names[seat], classId, hp: c.hp, maxHp: c.hp, atkBonus: 0, level: 1, coins: 0, hand: [],
      tile: b.start, alive: true, cursed: false, confused: false, charmed: false, confuseNext: false, charmNext: false, ward: 0, power: false, scouts: 0,
      canShop: false, canLevel: false,
      stats: { dmg: 0, explored: [b.start], heal: 0, guard: 0, charmDmg: 0, traps: 0, targeted: 0 },
    });
  }
  // 最初のザコ：拠点から離れた外側のマスに
  const outer = b.tiles.filter(t => t.ring === cfg.rings && b.dist[b.start][t.id] >= 3).map(t => t.id);
  for (const tile of shuffled(s, outer).slice(0, cfg.rings === 2 ? 3 : 6)) spawnMonster(s, rnd(s) < 0.6 ? 'slime' : 'goblin', tile);
  rollDice(s);
  return s;
}

function spawnMonster(s: VsState, kind: MonsterKind, tile: number) {
  const m = MONSTERS[kind];
  s.monsters.push({ id: s.nextMonsterId++, kind, hp: m.hp, maxHp: m.hp, atk: m.atk, tile });
}

function rollDice(s: VsState) {
  s.dice = {};
  for (const h of s.heroes) {
    if (!h.alive) continue;
    const d: [number, number] = [d6(s), d6(s)];
    if (h.cursed) { d[0] = 1; h.cursed = false; }
    s.dice[h.seat] = d;
  }
}

// ───────────────────────── 問い合わせ（画面・CPU 用） ─────────────────────────

export const heroAt = (s: VsState, seat: number) => s.heroes.find(h => h.seat === seat);
export const aliveHeroes = (s: VsState) => s.heroes.filter(h => h.alive);
export const isBattle = (s: VsState) => s.phase === 'battle';
/** 予告の技を選ぶ（候補が出る）ラウンドか：準備の最後のラウンドから */
export const choosesNext = (s: VsState) => s.phase !== 'over' && s.round >= s.prepRounds && s.round < s.prepRounds + s.battleRounds;
export const levelCost = (h: Hero) => LEVEL_COSTS[h.level - 1] ?? Infinity;

export function moveSteps(s: VsState, h: Hero, plan: Pick<HeroPlan, 'moveDie' | 'card'>): number {
  const d = s.dice[h.seat];
  if (!d) return 0;
  const dash = plan.card != null && h.hand[plan.card] === 'dash' ? 2 : 0;
  return d[plan.moveDie] + dash;
}
export function actionValue(s: VsState, h: Hero, moveDie: 0 | 1): number {
  const d = s.dice[h.seat];
  return d ? d[moveDie === 0 ? 1 : 0] : 0;
}

/** 攻撃の威力（ダメージ） */
export function heroPower(_s: VsState, h: Hero, actValue: number, dist: number, power = h.power): number {
  const c = VS_CLASSES[h.classId];
  let p = c.atk + h.atkBonus + bure(actValue);
  if (h.classId === 'mage' && actValue >= 5) p += 1;
  if (h.classId === 'archer' && dist >= 2) p += 1;
  if (h.classId === 'warrior' && h.hp <= h.maxHp / 2) p += 1;
  if (power) p *= 2;
  return Math.max(1, p);
}

/** そのマスから攻撃できる相手 */
export function targetsFrom(s: VsState, h: Hero, tile: number): ({ kind: 'boss' } | { kind: 'monster'; id: number })[] {
  const b = boardOf(s.length);
  const r = VS_CLASSES[h.classId].range;
  const out: ({ kind: 'boss' } | { kind: 'monster'; id: number })[] = s.monsters.filter(m => b.dist[tile][m.tile] <= r).map(m => ({ kind: 'monster' as const, id: m.id }));
  if (s.phase === 'battle' && b.bossDist[tile] <= r) out.unshift({ kind: 'boss' });
  return out;
}

/** 薙ぎ払いの範囲に入るマス */
export const halfTiles = (s: VsState, h: number) => boardOf(s.length).tiles.filter(t => inHalf(h, t.x, t.y)).map(t => t.id);

/** その技に、いまの魔力と決まりで使えるか（大技は2ラウンド続けて使えない） */
export function skillUsable(s: VsState, k: SkillId): boolean {
  const sk = SKILLS[k];
  if (sk.mana > 0 && (s.boss.mana < sk.mana || s.boss.lastBig)) return false;
  return true;
}
/** 予告中の技の対象に選べる勇者（生きていて、前のラウンドに狙った人ではない） */
export function targetable(s: VsState): number[] {
  const alive = aliveHeroes(s).map(h => h.seat);
  const not = alive.filter(seat => seat !== s.boss.lastTarget);
  return not.length ? not : alive;
}

// ───────────────────────── 計画の検査 ─────────────────────────

/** 勇者の計画を、できる形に直す（できない部分は、無難なものにする） */
export function fixHeroPlan(s: VsState, h: Hero, p: HeroPlan): HeroPlan {
  const b = boardOf(s.length);
  const out: HeroPlan = { moveDie: p.moveDie === 1 ? 1 : 0, dest: h.tile, act: { k: 'rest' }, stance: p.stance === 'evade' ? 'evade' : 'guard' };
  if (p.card != null && Number.isInteger(p.card) && h.hand[p.card]) {
    out.card = p.card;
    if (CARDS[h.hand[p.card]].ally) {
      const ally = aliveHeroes(s).find(x => x.seat === p.cardAlly) ?? h;
      out.cardAlly = ally.seat;
    }
  }
  const steps = moveSteps(s, h, out);
  if (Number.isInteger(p.dest) && b.tiles[p.dest] && b.dist[h.tile][p.dest] <= steps) out.dest = p.dest;
  if (h.charmed) {
    const allies = aliveHeroes(s).filter(x => x.seat !== h.seat);
    const ally = allies.find(x => p.act?.k === 'charm' && x.seat === p.act.ally) ?? allies[0];
    out.act = ally ? { k: 'charm', ally: ally.seat } : { k: 'rest' };
  } else if (p.act?.k === 'attack') {
    out.act = p.act;
  }
  if (p.buy?.k === 'card' && h.canShop && Number.isInteger(p.buy.idx) && p.buy.idx >= 0 && p.buy.idx < 3) out.buy = p.buy;
  if (p.buy?.k === 'level' && h.canLevel && (p.buy.choice === 'atk' || p.buy.choice === 'hp')) out.buy = p.buy;
  return out;
}

export function fixBossPlan(s: VsState, p: BossPlan): BossPlan {
  const out: BossPlan = { moves: [] };
  if (s.phase === 'prep') out.moves = (Array.isArray(p.moves) ? p.moves : []).slice(0, BOSS_MOVES);
  if (choosesNext(s)) {
    const ok = p.next && (p.next === 'normal' || (s.boss.candidates.includes(p.next) && skillUsable(s, p.next)));
    out.next = ok ? p.next : 'normal';
  }
  const it = s.boss.intent;
  if (it) {
    if (SKILLS[it.skill].target === 'hero') {
      const ts = targetable(s);
      out.target = ts.includes(p.target as number) ? p.target : ts[0];
    }
    if (it.skill === 'sweep') out.side = p.side === 1 ? 1 : 0;
  }
  return out;
}

/** ショップの品ぞろえ（勇者ごと・ラウンドごとに決まる。同時に買っても、ぶつからない） */
export function shopOffers(s: VsState, h: Hero): CardId[] {
  const pool: CardId[] = ['potion', 'power', 'ward', 'dash', 'bell', 'holy'];
  const k = (s.seed + s.round * 31 + h.seat * 7) >>> 0;
  return [0, 1, 2].map(i => pool[(k + i * 5 + Math.floor(k / 3) * i) % pool.length]);
}

// ───────────────────────── 1ラウンドを解決する ─────────────────────────

interface Ctx { s: VsState; ev: VsEvent[] }
const say = (c: Ctx, text: string, tone: VsEvent['tone'] = 'info', seat?: number) => {
  c.ev.push({ text, tone, seat });
  c.s.log.push(text);
  if (c.s.log.length > 60) c.s.log.splice(0, c.s.log.length - 60);
};

/**
 * 全員の計画をそろえて、1ラウンドを解決する。plans は席ごと（足りない席は、呼ぶ側が CPU の計画で埋める）。
 * 解決の順番（19.2）：魔王の手 → カード・買い物 → 勇者の移動 → マスの効果・接敵 → 魔王の技 → 勇者の行動 → 倒れた人の処理 → 次のラウンドの用意
 */
export function resolveRound(prev: VsState, plans: Record<number, Plan>): { state: VsState; events: VsEvent[] } {
  const s = structuredClone(prev);
  const c: Ctx = { s, ev: [] };
  if (s.phase === 'over') return { state: s, events: [] };
  const b = boardOf(s.length);
  const bossPlan = fixBossPlan(s, (plans[s.boss.seat] ?? { moves: [] }) as BossPlan);
  const heroPlans = new Map<number, HeroPlan>();
  for (const h of aliveHeroes(s)) {
    let p = fixHeroPlan(s, h, (plans[h.seat] ?? { moveDie: 0, dest: h.tile, act: { k: 'rest' }, stance: 'guard' }) as HeroPlan);
    if (h.confused) p = rouletteOf(c, h, p);
    heroPlans.set(h.seat, p);
  }

  // 1. 魔王の手（準備フェーズ）
  if (s.phase === 'prep') for (const m of bossPlan.moves) bossMove(c, m);

  // 2. カード・買い物
  for (const h of aliveHeroes(s)) {
    const p = heroPlans.get(h.seat)!;
    if (p.buy) doBuy(c, h, p.buy);
    if (p.card != null && h.hand[p.card]) useCard(c, h, p);
  }

  // 3. 移動（全員いっせいに）。ショップ・拠点で買える権利は、このラウンドかぎり
  for (const h of aliveHeroes(s)) {
    h.canShop = false;
    h.canLevel = false;
    const p = heroPlans.get(h.seat)!;
    h.tile = p.dest;
    if (!h.stats.explored.includes(p.dest)) h.stats.explored.push(p.dest);
  }

  // 4. マスの効果と接敵（席の順）
  for (const h of aliveHeroes(s)) land(c, h, heroPlans.get(h.seat)!);
  // 罠・接敵で倒れた人は、ここで処理する（あとの回復で生き返らないように）
  checkEnd(c);

  // 5. 魔王の技（決戦フェーズ）と、威圧（魔王の隣のマスにいる勇者に、毎ラウンド「1＋ブレ」）
  if (s.phase === 'battle' && s.boss.intent) bossSkill(c, s.boss.intent, bossPlan, heroPlans);
  if (s.phase === 'battle' && !s.winner) {
    for (const h of aliveHeroes(s)) if (b.bossDist[h.tile] === 1) takeHit(c, h, AURA + bure(d6(s)), heroPlans.get(h.seat)!.stance, false, '威圧');
    checkEnd(c);
  }

  // 6. 勇者の行動
  for (const h of aliveHeroes(s)) {
    if (s.winner) break;
    heroAct(c, h, heroPlans.get(h.seat)!, heroPlans);
  }

  // 7. このラウンドだけの効果を消し、倒れた人を処理する
  for (const h of s.heroes) {
    h.ward = 0;
    h.power = false;
    // 魔王の技で受けた混乱・魅了は、次のラウンドに効く
    h.confused = h.confuseNext;
    h.charmed = h.charmNext;
    h.confuseNext = h.charmNext = false;
  }
  if (!s.winner) checkEnd(c);

  // 8. 次のラウンド
  if (!s.winner) {
    if (choosesNext(s)) {
      const next = bossPlan.next ?? 'normal';
      const sk = SKILLS[next];
      // 大技の魔力は、予告したときに払う（fixBossPlan で、払える技だけに絞ってある）
      s.boss.mana -= sk.mana;
      s.boss.lastBig = sk.mana > 0;
      const sides = next === 'sweep' ? shuffled(s, [0, 1, 2, 3]).slice(0, 2) as [number, number] : undefined;
      s.boss.intent = { skill: next, sides };
    } else {
      s.boss.intent = null;
    }
    s.round++;
    if (s.round > s.prepRounds && s.phase === 'prep') {
      s.phase = 'battle';
      s.boss.appeared = true;
      say(c, `${s.boss.name}が玉座に現れた！ 決戦フェーズ`, 'big');
    }
    if (s.round > s.prepRounds + s.battleRounds) {
      s.winner = 'boss';
      s.phase = 'over';
      say(c, `決戦のラウンドが尽きた。${s.boss.name}の勝ち！`, 'big');
    } else {
      rollDice(s);
      if (choosesNext(s)) drawCandidates(s);
      if (s.boss.intent) say(c, `次の魔王の技：${skillName(s.boss.look, s.boss.intent.skill)}${s.boss.intent.sides ? `（${HALVES[s.boss.intent.sides[0]]}か${HALVES[s.boss.intent.sides[1]]}）` : ''}`, 'big');
    }
  }
  return { state: s, events: c.ev };
}

/** 次のラウンドの技の候補を3つ引く（使えない大技も候補には出る。選べるかは skillUsable で決まる） */
export function drawCandidates(s: VsState) {
  const pool = DRAW_SKILLS.filter(k => !(k === 'summon' && s.monsters.length >= 4));
  s.boss.candidates = shuffled(s, pool).slice(0, 3);
}

/** 混乱：行動をルーレットで決める（移動先・行動・構え） */
function rouletteOf(c: Ctx, h: Hero, p: HeroPlan): HeroPlan {
  const s = c.s;
  const b = boardOf(s.length);
  const moveDie = (rnd(s) < 0.5 ? 0 : 1) as 0 | 1;
  const dests = reachable(b, h.tile, moveSteps(s, h, { moveDie }));
  const dest = pickOne(s, dests);
  const targets = targetsFrom(s, h, dest);
  const roll = Math.floor(rnd(s) * 3);
  const act: ActPlan = roll === 0 && targets.length ? { k: 'attack', target: pickOne(s, targets) } : { k: 'rest' };
  say(c, `${h.name}は混乱している… ルーレットで行動が決まった`, 'bad', h.seat);
  return { ...p, moveDie, dest, act, stance: rnd(s) < 0.5 ? 'guard' : 'evade', card: undefined, buy: undefined };
}

function bossMove(c: Ctx, m: BossMove) {
  const s = c.s;
  const b = boardOf(s.length);
  if (m.k === 'save') {
    s.boss.mana++;
    say(c, '魔王が魔力を貯めた', 'info', s.boss.seat);
    return;
  }
  const ok = (t: number) => Number.isInteger(t) && !!b.tiles[t] && t !== b.start;
  if (m.k === 'shift') {
    if (!ok(m.from) || !ok(m.to) || !b.tiles[m.from].adj.includes(m.to)) return;
    const mon = s.monsters.find(x => x.tile === m.from);
    if (mon) mon.tile = m.to;
    else if (s.types[m.from] === 'trap' || s.types[m.from] === 'ambush') [s.types[m.from], s.types[m.to]] = [s.types[m.to], s.types[m.from]];
    else return;
    s.tampered[m.from] = s.tampered[m.to] = true;
    say(c, 'ダンジョンのどこかで、何かが動いた…', 'info', s.boss.seat);
  } else if (m.k === 'swap') {
    if (!ok(m.a) || !ok(m.b) || m.a === m.b) return;
    const pair = [s.types[m.a], s.types[m.b]].sort().join('/');
    if (pair !== 'chest/trap') return;
    [s.types[m.a], s.types[m.b]] = [s.types[m.b], s.types[m.a]];
    s.tampered[m.a] = s.tampered[m.b] = true;
    say(c, 'ダンジョンのどこかで、何かがすり替わった…', 'info', s.boss.seat);
  }
}

function doBuy(c: Ctx, h: Hero, buy: NonNullable<HeroPlan['buy']>) {
  if (buy.k === 'card') {
    const id = shopOffers(c.s, h)[buy.idx];
    if (!id || h.coins < CARD_PRICE || h.hand.length >= HAND_MAX) return;
    h.coins -= CARD_PRICE;
    h.hand.push(id);
    say(c, `${h.name}は「${CARDS[id].name}」を買った`, 'good', h.seat);
  } else {
    if (h.level >= LEVEL_MAX || h.coins < levelCost(h)) return;
    h.coins -= levelCost(h);
    h.level++;
    if (buy.choice === 'atk') h.atkBonus++;
    else { h.maxHp += 2; h.hp += 2; }
    say(c, `${h.name}はLv${h.level}に上がった（${buy.choice === 'atk' ? '攻撃+1' : '最大HP+2'}）`, 'good', h.seat);
  }
  h.canShop = false;
  h.canLevel = false;
}

function heal(h: Hero, n: number): number {
  const before = h.hp;
  h.hp = Math.min(h.maxHp, h.hp + n);
  return h.hp - before;
}

function useCard(c: Ctx, h: Hero, p: HeroPlan) {
  const id = h.hand[p.card!];
  if (id === 'holy') return; // 聖水は、持っているだけで効く
  h.hand.splice(p.card!, 1);
  // 手札の番号がずれるので、使ったあとは計画から消す
  p.card = undefined;
  const s = c.s;
  switch (id) {
    case 'potion': heal(h, 3); break;
    case 'bell': for (const x of aliveHeroes(s)) { const n = heal(x, 2); if (x !== h) h.stats.heal += n; } break;
    case 'ward': { const t = heroAt(s, p.cardAlly ?? h.seat) ?? h; t.ward += 2; break; }
    case 'power': h.power = true; break;
    case 'dash': break; // 移動の歩数は、計画の検査のときに足してある
  }
  say(c, `${h.name}は「${CARDS[id].name}」を使った`, 'good', h.seat);
}

function drawCard(s: VsState, h: Hero, holyBias = false): CardId | null {
  if (h.hand.length >= HAND_MAX) return null;
  const pool: CardId[] = holyBias ? ['holy', 'holy', 'potion', 'power', 'ward'] : ['potion', 'potion', 'power', 'ward', 'dash', 'bell', 'holy'];
  const id = pickOne(s, pool);
  h.hand.push(id);
  return id;
}

/** 防げないダメージ（罠など） */
function hurt(h: Hero, n: number) {
  if (!h.alive || n <= 0) return;
  h.hp -= n;
}

/** 攻撃を受ける（構え・守りの札を当てる）。受けたダメージを返す */
function takeHit(c: Ctx, h: Hero, power: number, stance: Stance, noEvade: boolean, label: string): number {
  const s = c.s;
  let dmg = power;
  if (stance === 'evade' && !noEvade) {
    const r = d6(s);
    if (r >= 4) {
      h.stats.guard++;
      say(c, `${h.name}は${label}を回避！（出目${r}）`, 'good', h.seat);
      return 0;
    }
  } else if (stance === 'guard') {
    dmg -= 1;
    h.stats.guard++;
  }
  if (h.ward > 0) { const w = Math.min(h.ward, dmg); h.ward -= w; dmg -= w; }
  dmg = Math.max(0, dmg);
  h.hp -= dmg;
  say(c, `${label} → ${h.name}に${dmg}ダメージ${stance === 'guard' ? '（防御）' : stance === 'evade' && !noEvade ? '（回避失敗）' : ''}`, dmg > 0 ? 'bad' : 'info', h.seat);
  return dmg;
}

function land(c: Ctx, h: Hero, p: HeroPlan) {
  const s = c.s;
  const b = boardOf(s.length);
  const t = h.tile;
  // 魔王が触ったマスは、勇者が踏むと正体が分かる
  s.tampered[t] = false;
  // 接敵：魔物のいるマスに止まったら、先に殴り、生き残られたら殴り返される
  const mon = s.monsters.find(m => m.tile === t);
  if (mon) {
    const av = actionValue(s, h, p.moveDie);
    fightMonster(c, h, mon, heroPower(s, h, av, 0));
    if (s.monsters.includes(mon)) takeHit(c, h, mon.atk + bure(d6(s)), p.stance, false, `${MONSTERS[mon.kind].name}の攻撃`);
    // 接敵した人は、そのラウンドの行動を使い切る
    if (p.act.k === 'attack') p.act = { k: 'rest' };
  }
  const type = s.types[t];
  const info = TILE_INFO[type];
  switch (type) {
    case 'coin': h.coins += 3; say(c, `${h.name}：${info.icon}コイン+3`, 'good', h.seat); break;
    case 'card': { const id = drawCard(s, h); say(c, `${h.name}：${info.icon}${id ? `「${CARDS[id].name}」を引いた` : '手札がいっぱいだった'}`, 'good', h.seat); break; }
    case 'chest': {
      if (rnd(s) < 0.5) { h.coins += 5; say(c, `${h.name}：${info.icon}宝箱からコイン+5`, 'good', h.seat); }
      else { const id = drawCard(s, h, true); say(c, `${h.name}：${info.icon}宝箱から${id ? `「${CARDS[id].name}」` : '何も持てなかった'}`, 'good', h.seat); }
      break;
    }
    case 'heal': for (const x of aliveHeroes(s).filter(x => x.tile === t)) { const n = heal(x, 3); if (x !== h) h.stats.heal += n; } say(c, `${h.name}：${info.icon}HP回復`, 'good', h.seat); break;
    case 'shop': h.canShop = true; h.canLevel = true; say(c, `${h.name}：${info.icon}ショップ（次のラウンドに買える）`, 'info', h.seat); break;
    case 'start': h.canLevel = true; say(c, `${h.name}：${info.icon}拠点（次のラウンドにレベルアップできる）`, 'info', h.seat); break;
    case 'trap': {
      hurt(h, 1);
      h.stats.traps++;
      if (s.boss.eyes < EYES_MAX) s.boss.eyes++;
      say(c, `${h.name}：${info.icon}罠を踏んだ！ 1ダメージ（魔王に千里眼）`, 'bad', h.seat);
      break;
    }
    case 'thief': { const lost = Math.min(h.coins, Math.max(2, Math.floor(h.coins * 0.3))); h.coins -= lost; say(c, `${h.name}：${info.icon}コインを${lost}枚盗まれた`, 'bad', h.seat); break; }
    case 'curse': h.cursed = true; say(c, `${h.name}：${info.icon}呪われた（次のダイスの1つが1に）`, 'bad', h.seat); break;
    case 'fate': {
      const r = Math.floor(rnd(s) * 4);
      if (r === 0) { for (const x of aliveHeroes(s)) heal(x, 2); say(c, `${h.name}：${info.icon}流れ星！ 勇者全員のHP+2`, 'good', h.seat); }
      else if (r === 1) { h.coins += 5; say(c, `${h.name}：${info.icon}金脈！ コイン+5`, 'good', h.seat); }
      else if (r === 2) { hurt(h, 2); say(c, `${h.name}：${info.icon}落石！ 2ダメージ`, 'bad', h.seat); }
      else { const lost = Math.floor(h.coins / 2); h.coins -= lost; say(c, `${h.name}：${info.icon}財布を落とした（コイン-${lost}）`, 'bad', h.seat); }
      break;
    }
    case 'warp': {
      const to = pickOne(s, b.tiles.filter(x => x.id !== t && s.types[x.id] !== 'warp').map(x => x.id));
      h.tile = to;
      if (!h.stats.explored.includes(to)) h.stats.explored.push(to);
      say(c, `${h.name}：${info.icon}ワープで飛ばされた`, 'info', h.seat);
      break;
    }
    case 'ambush': {
      const kind: MonsterKind = s.phase === 'battle' || s.round > s.prepRounds / 2 ? 'goblin' : 'slime';
      say(c, `${h.name}：${info.icon}待ち伏せ！ ${MONSTERS[kind].name}が襲ってきた`, 'bad', h.seat);
      spawnMonster(s, kind, t);
      const m = s.monsters[s.monsters.length - 1];
      takeHit(c, h, m.atk + bure(d6(s)), p.stance, false, `${MONSTERS[kind].name}の攻撃`);
      break;
    }
    case 'scout': h.scouts++; say(c, `${h.name}：${info.icon}偵察で「見破り」を1つ手に入れた`, 'good', h.seat); break;
  }
}

function fightMonster(c: Ctx, h: Hero, m: Monster, power: number) {
  const s = c.s;
  const dealt = Math.min(m.hp, power);
  m.hp -= power;
  h.stats.dmg += dealt;
  if (m.hp > 0) { say(c, `${h.name}の攻撃 → ${MONSTERS[m.kind].name}に${power}ダメージ`, 'good', h.seat); return; }
  s.monsters = s.monsters.filter(x => x !== m);
  const coins = MONSTERS[m.kind].coins;
  h.coins += coins;
  say(c, `${h.name}が${MONSTERS[m.kind].name}を倒した！ コイン+${coins}`, 'good', h.seat);
}

function bossSkill(c: Ctx, it: NonNullable<BossState['intent']>, bp: BossPlan, plans: Map<number, HeroPlan>) {
  const s = c.s;
  const b = boardOf(s.length);
  const name = skillName(s.boss.look, it.skill);
  const roll = () => bure(d6(s));
  const stanceOf = (h: Hero) => plans.get(h.seat)?.stance ?? 'guard';
  const target = bp.target != null ? heroAt(s, bp.target) : undefined;
  const holy = (h: Hero) => {
    const i = h.hand.indexOf('holy');
    if (i < 0) return false;
    h.hand.splice(i, 1);
    h.stats.guard++;
    say(c, `${h.name}は聖水で${name}を防いだ！`, 'good', h.seat);
    return true;
  };
  say(c, `${s.boss.name}の${name}！`, 'big', s.boss.seat);
  switch (it.skill) {
    case 'normal': {
      if (!target?.alive) break;
      target.stats.targeted++;
      if (b.bossDist[target.tile] !== 1) { say(c, `${target.name}は届かない所にいた`, 'good', target.seat); break; }
      takeHit(c, target, 2 + roll(), stanceOf(target), false, name);
      break;
    }
    case 'sweep': {
      const side = it.sides![bp.side ?? 0];
      say(c, `範囲は${HALVES[side]}側！`, 'big');
      const tiles = halfTiles(s, side);
      for (const h of aliveHeroes(s)) if (tiles.includes(h.tile)) { h.stats.targeted++; takeHit(c, h, 3 + roll(), stanceOf(h), false, name); }
      break;
    }
    case 'snipe': {
      if (!target?.alive) break;
      // 戦士は、同じマスの仲間への狙い撃ちを引き受ける
      const guard = aliveHeroes(s).find(x => x.classId === 'warrior' && x !== target && x.tile === target.tile);
      const t = guard ?? target;
      if (guard) say(c, `${guard.name}が${target.name}をかばった！`, 'good', guard.seat);
      t.stats.targeted++;
      takeHit(c, t, 4 + roll(), stanceOf(t), false, name);
      break;
    }
    case 'roar': for (const h of aliveHeroes(s)) takeHit(c, h, 1, stanceOf(h), true, name); break;
    case 'curse': if (target?.alive) { target.stats.targeted++; target.cursed = true; say(c, `${target.name}は呪われた（次のダイスの1つが1に）`, 'bad', target.seat); } break;
    case 'summon': {
      const free = b.tiles.filter(t => t.ring > 1 && !s.monsters.some(m => m.tile === t.id) && !aliveHeroes(s).some(h => h.tile === t.id)).map(t => t.id);
      for (const t of shuffled(s, free).slice(0, 2)) spawnMonster(s, rnd(s) < 0.5 ? 'goblin' : 'orc', t);
      say(c, 'ザコが2体現れた', 'bad');
      break;
    }
    case 'confuse': if (target?.alive) { target.stats.targeted++; if (!holy(target)) { target.confuseNext = true; say(c, `${target.name}は混乱した！ 次のラウンドはルーレット`, 'bad', target.seat); } } break;
    case 'charm': if (target?.alive) { target.stats.targeted++; if (!holy(target)) { target.charmNext = true; say(c, `${target.name}は魅了された！ 次のラウンド、味方を1人殴る`, 'big', target.seat); } } break;
    case 'absorb': {
      if (!target?.alive) break;
      target.stats.targeted++;
      if (target.hand.length) {
        const card = target.hand.splice(Math.floor(rnd(s) * target.hand.length), 1)[0];
        say(c, `${target.name}の「${CARDS[card].name}」が奪われた`, 'bad', target.seat);
      }
      s.boss.hp = Math.min(s.boss.maxHp, s.boss.hp + 3);
      say(c, `${s.boss.name}のHPが3回復`, 'bad');
      break;
    }
  }
  if (SKILLS[it.skill].target === 'hero' && bp.target != null) s.boss.lastTarget = bp.target;
  else s.boss.lastTarget = null;
  checkEnd(c);
}

function heroAct(c: Ctx, h: Hero, p: HeroPlan, plans: Map<number, HeroPlan>) {
  const s = c.s;
  const b = boardOf(s.length);
  if (!h.alive || h.hp <= 0) return;
  const av = actionValue(s, h, p.moveDie);
  const act = p.act;
  if (act.k === 'charm') {
    const ally = heroAt(s, act.ally);
    if (!ally?.alive) return;
    const dmg = heroPower(s, h, av, b.dist[h.tile][ally.tile]);
    say(c, `魅了された${h.name}が、${ally.name}を攻撃！`, 'big', h.seat);
    // 殴られる側は、自分の構えで受ける
    h.stats.charmDmg += takeHit(c, ally, dmg, plans.get(ally.seat)?.stance ?? 'guard', false, `${h.name}の攻撃`);
    return;
  }
  if (act.k === 'rest') {
    if (h.classId === 'priest') {
      // 僧侶の「休む」は祈り：同じマスと隣のマスの仲間も回復し、呪いを解く
      for (const x of aliveHeroes(s).filter(x => b.dist[h.tile][x.tile] <= 1)) {
        const n = heal(x, x === h ? 1 : 2);
        if (x !== h) h.stats.heal += n;
        x.cursed = false;
      }
      say(c, `${h.name}は祈った（近くの仲間を回復）`, 'good', h.seat);
    } else {
      heal(h, 1);
    }
    return;
  }
  const tg = act.target;
  if (tg.kind === 'boss') {
    if (s.phase !== 'battle' || b.bossDist[h.tile] > VS_CLASSES[h.classId].range) { say(c, `${h.name}の攻撃は魔王に届かなかった`, 'info', h.seat); return; }
    const dmg = heroPower(s, h, av, b.bossDist[h.tile]);
    const dealt = Math.min(s.boss.hp, dmg);
    s.boss.hp -= dmg;
    h.stats.dmg += dealt;
    say(c, `${h.name}の攻撃 → ${s.boss.name}に${dmg}ダメージ`, 'good', h.seat);
    if (s.boss.hp <= 0) {
      s.boss.hp = 0;
      s.winner = 'heroes';
      s.phase = 'over';
      say(c, `${s.boss.name}を倒した！ 勇者たちの勝ち！`, 'big');
    }
  } else {
    const m = s.monsters.find(x => x.id === tg.id);
    if (!m || b.dist[h.tile][m.tile] > VS_CLASSES[h.classId].range) return;
    fightMonster(c, h, m, heroPower(s, h, av, b.dist[h.tile][m.tile]));
  }
}

/** 倒れた勇者の処理と、決着の判定。準備中は拠点に戻され、決戦では脱落する（19.8） */
function checkEnd(c: Ctx) {
  const s = c.s;
  const b = boardOf(s.length);
  for (const h of s.heroes) {
    if (!h.alive || h.hp > 0) continue;
    if (s.phase === 'prep') {
      h.hp = Math.ceil(h.maxHp / 2);
      h.tile = b.start;
      say(c, `${h.name}が倒れた… 拠点に戻された`, 'bad', h.seat);
    } else {
      h.alive = false;
      h.hp = 0;
      say(c, `${h.name}が脱落した！`, 'big', h.seat);
    }
  }
  if (s.phase === 'battle' && !aliveHeroes(s).length) {
    s.winner = 'boss';
    s.phase = 'over';
    say(c, `勇者が全員倒れた。${s.boss.name}の勝ち！`, 'big');
  }
}

// ───────────────────────── 称号（19.9） ─────────────────────────

export interface Title { title: string; seat: number; value: number }
export function titles(s: VsState): Title[] {
  const out: Title[] = [];
  const top = (title: string, f: (h: Hero) => number, min = 1) => {
    const best = [...s.heroes].sort((a, b) => f(b) - f(a))[0];
    if (best && f(best) >= min) out.push({ title, seat: best.seat, value: f(best) });
  };
  top('⚔️ 最多ダメージ', h => h.stats.dmg);
  top('🗺 最多踏破', h => h.stats.explored.length);
  top('💚 最多回復', h => h.stats.heal);
  top('🛡 鉄壁（防いだ回数）', h => h.stats.guard);
  top('💘 魅了で一番味方を削った', h => h.stats.charmDmg);
  top('⚠️ 罠を一番踏んだ', h => h.stats.traps);
  top('🎯 一番狙われた', h => h.stats.targeted);
  return out;
}
