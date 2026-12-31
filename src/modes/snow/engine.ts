// 雪だるまの日かげ取りの中身（このフォルダの README.md の20章）。画面・通信・時刻は使わない（乱数は引数で受け取る）
//   太陽は低い高さのまま、広場のまわりを一周する（24時間 = 24方向）。
//   全員が同時に「立つマス」と「進める時間」を伏せて決め、合計ぶん太陽が進む。体の半分以上が日なたなら溶けて、ライフが減る。
//   部屋とのつなぎ役は rules.ts、誰に何を見せるかは view.ts、CPU の考え方は ai.ts、調整する数字は tune.ts、影の表は shade.ts
//   ライフ0の人は「リベンジサン」（小さな太陽）になり、輪の好きな所から、まん中へまっすぐ光の帯を当てる。当てた人が溶けたら、ライフ1で復活する
//   雪だるまが1体以下になったら、そこで終わり。3・5・7ラウンドの前に、順位の低い人からスキルを選ぶ
import {
  ABILITIES, ABILITY_IDS, FIELD_KINDS, FUSIONS, FUSION_IDS, fusionWith, ONCE, ready, type Ability, type FieldKind, type Fusion
} from './skills';
import { shuffle, type Random } from '../../core/random';
import { TUNE } from './tune';

export type Size = 0 | 1 | 2 | 3 | 4;
/** Blender が建物の立体から作った表。bin は [建物][ずれx][ずれy][向き][大きさ] の順で、体の6点のうち影に入っている点（ビット） */
export interface Shade {
  el: number;
  scale: number[];
  points: number[][];
  cells: number[][];
  types: string[];
  reach: number;
  layout: Record<string, number[]>;
  bin: Uint8Array
}

/** 溶けるときの崩れ方。どれになるかは運（ルールの側で決めるので、全員の画面で同じになる） */
export const FALLS = ['melt', 'headroll', 'plank', 'burst', 'balloon', 'slide', 'hatonly', 'spin'] as const;
export type Fall = typeof FALLS[number];

/** size 0 は、太陽になっている人。そのあいだ cell は -1。sun は、このラウンドに止まった向き（明かすまでは null） */
export interface Man {
  id: number;
  name: string;
  size: Size;
  cell: number;
  sun: number | null;
  safe: number;
  got: Ability[];
  fused: Fusion[];
  hat: boolean;
  swap: number;
  cold: number;
  /** ミラーコート・フェニックスの残り回数、ハイローラーの残りラウンド */ mirror: number; phoenix: number; roller: number;
  /** リカバリーフロスト：このラウンドは溶けない */ frost: boolean;
  /** 残りの回数とラウンド：スノーウォール・ハウスステイ・ペンギンバディ・クラウドカバー */ wall: number; stay: number; penguin: number; cloud: number;
  /** このラウンドだけのもの：ペンギンが立っているマスと、守ってくれている物（壁・家の中） */ pals: number[]; guard: 'wall' | 'stay' | null;
  rest: { house: number; swap: number; sled: number }
}
/** 建物。down > 0 は焼けて休み中（あと何ラウンドで建て直るか） */
/** owner は、ビルドアップで建てた人 */
export interface Block { id: number; type: string; cell: number; down: number; owner?: number }
export interface Field { kind: FieldKind; owner: number; left: number; big: boolean }
export interface State {
  round: number; rounds: number; dir: number; /** 弟の太陽の向き（ツインサンで1つ、トリニティサンで2つ） */ bro: number[]; men: Man[]; town: Block[]; fields: Field[]
}
/** 伏せて出すもの。cell は雪だるまが立つマス、aim は太陽になった人が止まる向き。unison = このラウンドに発動するユニゾン */
export interface Plan { cell: number; aim: number; hours: number; unison: Fusion[] }
/** ライフが増えたわけ。steal は、押し出した相手や1位からうばった分 */
/** 押し出したわけ：スノータックル・スノービリヤード・スノーボム・チェーンリアクション・バウンドボディ・跳んできた建物 */
export type Shove = 'sumo' | 'billiard' | 'bomb' | 'chain' | 'bound' | 'ram';
export type Gain = 'build' | 'cold' | 'igloo' | 'tree' | 'lucky' | 'roller' | 'drain' | 'steal';
export interface Outcome {
  id: number;
  /** 影に入っていたか */ safe: boolean;
  /** 焼いた太陽の数（重なっていれば2以上） */ power: number;
  shield: number | null;
  /** 日なたでも溶けなかったわけ */ ward: 'hat' | 'recover' | null;
  fall: Fall | null;
  before: Size;
  /** 溶けた直後のライフ（このあと gains の数だけ増えて、after になる） */ low: Size;
  after: Size;
  gains: Gain[];
  /** 太陽から、雪だるまに戻ったわけ */ back: 'hit' | 'phoenix' | null;
  /** 太陽になっている人が、光を当てて溶かした相手 */ hits: number[];
  /** 助かった・ダメージが減ったのは、このスキルのおかげ */ by: Ability | null;
  /** はね返った光で溶けたときの、もとの人（ミラーコートの持ち主） */ mirror: number | null
}
/** 1ラウンドで起きたことを、起きた順に並べたもの（画面は、これを順に演出する） */
export type Step =
  | { t: 'unison'; id: number; fusion: Fusion; trees: number[] } | { t: 'bro'; from: number[]; move: number[]; to: number[]; stack: number }
  | { t: 'ghost'; at: { id: number; dir: number }[] } | { t: 'back'; id: number; cell: number; size: Size }
  | { t: 'slide'; id: number; to: number; sled?: boolean } | { t: 'bounce'; id: number; to: number; /** はね返した人（バウンドボディ） */ by?: number } | { t: 'push'; by: number; id: number; to: number; far: boolean; how: Shove }
  | /** 押されたけれど、動かなかった（アイスアーマー） */ { t: 'firm'; by: number; id: number; how: Shove | 'magnet' }
  | { t: 'blast'; by: number; cell: number; /** チェーンリアクション（なければ、スノーボム） */ chain?: boolean } | { t: 'pull'; by: number; id: number; to: number } | { t: 'pals'; id: number; cells: number[] }
  | /** saves は、いっしょに守った人（本人を含む） */ { t: 'wall'; id: number; saves: number[] } | { t: 'stay'; id: number; block: number }
  | { t: 'walk'; block: number; to: number; owner: number; ram: boolean }
  | { t: 'sun'; from: number; total: number } | { t: 'nudge'; id: number; by: number } | { t: 'beam'; block: number; owner: number }
  | { t: 'move'; owner: number; to: { block: number; cell: number }[] }
  | { t: 'swap'; id: number; with: number } | { t: 'judge'; out: Outcome[] } | { t: 'rebuild'; block: number } | { t: 'over'; kind: FieldKind } | { t: 'rehat'; id: number };

export const DIRS = 24, ROUNDS = 8, MAX_SIZE = 4, START_SIZE = 4;
/** 6点のうち、これだけ影に入っていれば助かる（半分） */
export const NEED = 3;
export const DRAFT_ROUNDS = [3, 5, 7];

export const pickOne = <T,>(a: readonly T[], rnd: Random) => a[Math.floor(rnd() * a.length)];
const bits = (m: number) => { let n = 0; for (; m; m &= m - 1) n++; return n; };
export const wrap = (d: number) => ((d % DIRS) + DIRS) % DIRS;
export const cellAt = (s: Shade, x: number, y: number) => s.cells.findIndex(c => c[0] === x && c[1] === y);
const far = (s: Shade, a: number, b: number) => Math.hypot(s.cells[a][0] - s.cells[b][0], s.cells[a][1] - s.cells[b][1]);

export function newGame(names: string[], shade: Shade, rnd: Random): State {
  const town = Object.entries(shade.layout).map(([type, [x, y]], id) => ({ id, type, cell: cellAt(shade, x, y), down: 0 }));
  const spots = shuffle(shade.cells.map((_, i) => i).filter(i => !town.some(b => b.cell === i)), rnd);
  return {
    round: 1, rounds: ROUNDS, dir: Math.floor(rnd() * DIRS), bro: [], town, fields: [],
    men: names.map((name, id) => ({ id, name, size: START_SIZE, cell: spots[id], sun: null, safe: 0, got: [], fused: [], hat: false, swap: 0, cold: 0, mirror: 0, phoenix: 0, roller: 0, frost: false, wall: 0, stay: 0, penguin: 0, cloud: 0, pals: [], guard: null, rest: { house: 0, swap: 0, sled: 0 } }))
  };
}

// ───────────── スキルの効き目 ─────────────
export const has = (m: Man, a: Ability | Fusion) => (m.got as string[]).includes(a) || (m.fused as string[]).includes(a);
export const field = (st: State, kind: FieldKind) => st.fields.find(f => f.kind === kind) ?? null;
/** 残っている雪だるま（ライフ0は、太陽になっている） */
export const alive = (st: State) => st.men.filter(m => m.size > 0);
/** 試合の終わり：ラウンドを使いきるか、雪だるまが1体以下になったとき */
export const finished = (st: State) => st.round > st.rounds || alive(st).length <= 1;
/** 順位：ライフ → 助かった回数 */
export const ranking = (st: State) => [...st.men].sort((a, b) => b.size - a.size || b.safe - a.safe || a.id - b.id);
/** 順位を付けた並び。ライフも助かった回数も同じなら、同じ順位にする（席の順では分けない） */
export function places(st: State): { man: Man; rank: number }[] {
  const r = ranking(st); return r.map(man => ({ man, rank: 1 + r.filter(o => o.size > man.size || (o.size === man.size && o.safe > man.safe)).length }));
}
/** 使いきった・終わったスキル（一覧で、うすく出す） */
export const spent = (m: Man): Ability[] => m.got.filter(a => a === 'gift' || (a === 'hat' && !m.hat && !has(m, 'hatter')) || (a === 'swap' && !m.swap && !has(m, 'rewind'))
  || (a === 'copy' || (a === 'penguin' && !m.penguin) || (a === 'cloud' && !m.cloud) || (a === 'wall' && !m.wall) || (a === 'stay' && !m.stay))
  || (a === 'mirror' && !m.mirror) || (a === 'phoenix' && !m.phoenix) || (a === 'roller' && !m.roller));
/** 太陽がにらんでいる人（ターゲットロックの持ち主を除いた1位） */
export function glared(st: State): number | null {
  const f = field(st, 'glare'); return f ? ranking(st).find(m => m.id !== f.owner)?.id ?? null : null;
}
/** いま出ている太陽の向きと、狙われない人。先頭が長男で、弟は持ち主を狙わない */
export function suns(st: State): { dir: number; spare: number | null }[] {
  const f = field(st, 'twin'); return [{ dir: st.dir, spare: null }, ...(f ? st.bro.map(dir => ({ dir, spare: f.owner })) : [])];
}
/** リベンジサンの光の帯が、そのマスを通るか（輪の dir から、まん中を通って、まっすぐ反対側まで） */
export function inBeam(s: Shade, cell: number, dir: number) {
  const a = wrap(dir) * Math.PI * 2 / DIRS, [x, y] = s.cells[cell]; return Math.abs(x * Math.sin(a) - y * Math.cos(a)) <= TUNE.ghostWide;
}
/** その人を狙う太陽を、向きごとにまとめる（重なった太陽は、協力して強くなる） */
const aimed = (s: Shade, st: State, me: Man) => {
  const m = new Map<number, number>(), add = (dir: number) => m.set(dir, (m.get(dir) ?? 0) + 1);
  for (const u of suns(st)) if (u.spare !== me.id) add(u.dir);
  for (const g of st.men) if (!g.size && g.sun != null && inBeam(s, me.cell, g.sun)) add(g.sun);
  return m;
};
export const maxHours = (m: Man) => (has(m, 'clock') ? TUNE.clockMax : 3);
export const minHours = (m: Man) => (has(m, 'clock') ? TUNE.clockMin : 1);
/** 出した時間が、合計では何倍になるか */
export const paceOf = (m: Man) => (has(m, 'double') ? TUNE.doubleBy : 1);
/** 合計の見積もり：全員が取りうる、いちばん小さい合計・大きい合計・散らばり（計画の画面の「有力な辺り」と、CPU の読みに使う） */
export function guess(men: readonly Man[]) {
  let lo = 0, hi = 0, v = 0; for (const m of men) { const k = paceOf(m); lo += minHours(m) * k; hi += maxHours(m) * k; v += (has(m, 'clock') ? 2.9 : 0.67) * k * k; }
  return { lo, hi, mid: Math.round((lo + hi) / 2), sd: Math.sqrt(v) };
}
/** 影の判定に使う体の大きさ。ふつうはライフと同じ */
export const bodyOf = (m: Man): Size => (m.size && has(m, 'small') ? 1 : m.size);
/** 助かるのに要る、影の点の数。under は、雲の下にいるか（自分の雲なら、いつも） */
export function needOf(st: State, m: Man, target = glared(st), under = m.cloud > 0) {
  const need = has(m, 'parasol') ? TUNE.parasolNeed : NEED, base = under ? Math.max(1, need - TUNE.cloudEase) : need; return target === m.id ? Math.min(6, base + TUNE.glareExtra) : base;
}

// ───────────── 影 ─────────────
function maskOf(s: Shade, type: string, from: number, cell: number, dir: number, size: Size) {
  const W = s.reach * 2 + 1, dx = s.cells[cell][0] - s.cells[from][0] + s.reach, dy = s.cells[cell][1] - s.cells[from][1] + s.reach;
  return s.bin[(((s.types.indexOf(type) * W + dx) * W + dy) * DIRS + wrap(dir)) * 4 + Math.max(0, size - 1)];
}
/** 建物の影に入っている点（ビット） */
export function wallMask(s: Shade, town: readonly Block[], cell: number, dir: number, size: Size, skip = -1) {
  let m = 0; for (const b of town) if (!b.down && b.id !== skip && b.cell !== cell) m |= maskOf(s, b.type, b.cell, cell, dir, size); return m;
}
/** ほかの雪だるまの影に入っている点（ビット）。太陽になった人は影を作らない */
function manMask(s: Shade, o: Man, me: Man, dir: number) {
  if (!o.size || o.id === me.id) return 0;
  const a = wrap(dir) * Math.PI * 2 / DIRS, ux = Math.cos(a), uy = Math.sin(a), rise = Math.tan(s.el * Math.PI / 180),
    k = s.scale[Math.max(0, bodyOf(me) - 1)], ko = s.scale[bodyOf(o) - 1], [x, y] = s.cells[me.cell], [ox, oy] = s.cells[o.cell];
  let m = 0;
  s.points.forEach(([side, z], i) => { const px = ox - (x - uy * side * k), py = oy - (y + ux * side * k), f = px * ux + py * uy; if (f > 0 && Math.abs(px * uy - py * ux) < 0.27 * ko && z * k + f * rise < ko) m |= 1 << i; });
  return m;
}
/** その人が助かるか。太陽が複数あれば、自分を狙う全部の太陽から隠れていないといけない。power は、焼いた太陽の重なり。burnt は、焼いた太陽の向き */
export function judge(s: Shade, st: State, m: Man, target: number | null, skip = -1): {
  safe: boolean; shield: number | null; power: number; burnt: number[]
}
{
  if (m.guard) return { safe: true, shield: null, power: 0, burnt: [] };
  const own = exposed(s, st, m, target, skip);
  // ペンギンが影に入っていれば、本人も助かる
  return !own.safe && m.pals.some(cell => exposed(s, st, { ...m, cell, size: 1 }, target, skip).safe) ? { safe: true, shield: null, power: 0, burnt: [] } : own;
}
function exposed(s: Shade, st: State, m: Man, target: number | null, skip: number): ReturnType<typeof judge> {
  const need = needOf(st, m, target, st.men.some(o => o.cloud > 0 && o.size > 0 && (o.id === m.id || far(s, o.cell, m.cell) < TUNE.cloudReach))); let shield: number | null = null, power = 0; const burnt: number[] = [];
  for (const [dir, n] of aimed(s, st, m)) {
    const wall = wallMask(s, st.town, m.cell, dir, bodyOf(m), skip); let all = wall, best = 0, who: number | null = null;
    for (const o of st.men) { const q = manMask(s, o, m, dir), g = bits(q & ~wall); if (g > best) { best = g; who = o.id; } all |= q; }
    if (bits(all) < need) { power = Math.max(power, n); burnt.push(dir); } else if (bits(wall) < need) shield = who;
  }
  return power ? { safe: false, shield: null, power, burnt } : { safe: true, shield, power: 0, burnt };
}

// ───────────── スキルを選ぶ ─────────────
/** 選ぶ順：ライフの少ない人から。ライフがいちばん多い人は、余りものになる */
export const draftOrder = (st: State, rnd: Random) => shuffle(st.men, rnd).sort((a, b) => a.size - b.size || a.safe - b.safe).map(m => m.id);
/** いちばん近い、空いたマス（from が -1 なら、まん中から） */
function land(st: State, s: Shade, from: number) {
  const [x, y] = from < 0 ? [0, 0] : s.cells[from], d = (c: number[]) => Math.hypot(c[0] - x, c[1] - y);
  let best = -1;
  s.cells.forEach((c, i) => { if (!st.town.some(b => b.cell === i) && !st.men.some(m => m.cell === i) && (best < 0 || d(c) < d(s.cells[best]))) best = i; });
  return best;
}
const smallTree = (b: Block) => b.type.startsWith('tree');
/** 太陽が激しくなるもの */
const HOT: readonly Ability[] = ['summer', 'twin', 'beam'];
/** 人数と同じ枚数の札を並べる。誰かの手持ちとユニゾンする札は、出やすくする */
export function offer(st: State, rnd: Random): Ability[] {
  const ok = ABILITY_IDS.filter(a => (a !== 'tree' || st.town.some(smallTree)) && !(ONCE.includes(a) && st.men.filter(m => has(m, a)).length >= 2)),
    out: Ability[] = [], n = st.men.length;
  const strong = (a: Ability) => (FIELD_KINDS as readonly string[]).includes(a), add = (a: Ability | undefined) => {
    if (a && out.length < n && ok.includes(a) && !out.includes(a) && !(strong(a) && out.filter(strong).length >= Math.ceil(n * 0.4))) out.push(a);
  };
  for (const m of shuffle(st.men, rnd)) {
    if (out.length >= Math.ceil(n * TUNE.pairShare) || rnd() > TUNE.pairRate) continue; add(pickOne(ok.filter(a => fusionWith(m.got, m.fused, a)), rnd));
  }
  if (rnd() < TUNE.hotRate && !out.some(a => HOT.includes(a))) add(pickOne(HOT, rnd));
  for (const a of shuffle(ok, rnd)) add(a);
  for (const a of shuffle(ok, rnd)) if (out.length < n && !out.includes(a)) out.push(a);
  return shuffle(out, rnd);
}
const setField = (st: State, kind: FieldKind, owner: number, rounds: number, big = false) => {
  const was = st.fields.find(f => f.kind === kind), left = was?.owner === owner ? Math.max(was.left, rounds) : rounds;
  /* 自分がかけた分は、発動で縮まない */ st.fields = st.fields.filter(f => f.kind !== kind);
  st.fields.push({ kind, owner, left, big });
  if (kind === 'twin') { const old = st.bro; st.bro = (big ? [8, 16] : [8]).map((g, i) => old[i] ?? wrap(st.dir + g)); }
};
const giant = (list: Block[]) => list.map(b => { b.type = 'big'; b.down = 0; return b.id; });
/** inside は、ミステリーギフトの中身か、コピーキャットがまねたもの（from は、まねた相手）。trees は伸びた木、built は建った塔 */
export interface Taken { id: number; ability: Ability; as: Ability; inside: Ability[]; from: number | null; trees: number[]; built: number[]; before: Size; after: Size }
export function take(prev: State, id: number, ability: Ability, shade: Shade, rnd: Random): { state: State; taken: Taken } {
  const st: State = structuredClone(prev), m = st.men[id], before = m.size, towns = st.town.length, trees: number[] = [], inside: Ability[] = [],
    as: Ability = ONCE.includes(ability) && has(m, ability) ? 'heal' : ability, lead = as === 'copy' ? ranking(st).find(o => o.id !== id)! : null;
  /** もらって意味のあるもの（箱の中の箱と、2つ目のいらないものは除く） */
  const useful = (a: Ability) => a !== 'gift' && a !== 'copy' && !(ONCE.includes(a) && has(m, a)) && (a !== 'tree' || st.town.some(smallTree));
  trees.push(...grant(st, id, as, shade, rnd));
  if (as === 'gift') inside.push(...shuffle(ABILITY_IDS.filter(useful), rnd).slice(0, TUNE.giftCount));
  if (lead) inside.push(pickOne([...new Set(lead.got)].filter(useful), rnd) ?? 'heal');
  for (const a of inside) trees.push(...grant(st, id, a, shade, rnd));
  return { state: st, taken: { id, ability, as, inside, from: lead?.id ?? null, trees, built: st.town.slice(towns).map(b => b.id), before, after: m.size } };
}
/** スキルを1つ身につける（st を書き換える）。伸びた木の番号を返す */
function grant(st: State, id: number, as: Ability, shade: Shade, rnd: Random): number[] {
  const m = st.men[id]; let trees: number[] = [];
  m.got.push(as);
  if (as === 'heal') { m.size = Math.min(MAX_SIZE, m.size + 1) as Size; if (m.cell < 0) m.cell = land(st, shade, -1); }
  if (as === 'double' && m.size) m.size = Math.min(MAX_SIZE, m.size + 1) as Size;
  if (as === 'hat') m.hat = true;
  if (as === 'swap') m.swap++;
  if (as === 'mirror') m.mirror += TUNE.mirrorUses;
  if (as === 'phoenix') m.phoenix++;
  if (as === 'roller') m.roller = TUNE.rollerRounds;
  if (as === 'penguin') m.penguin = TUNE.penguinRounds;
  if (as === 'cloud') m.cloud = TUNE.cloudRounds;
  if (as === 'wall') m.wall += TUNE.wallUses;
  if (as === 'stay') m.stay++;
  if (as === 'build') {
    const free = shade.cells.map((_, c) => c).filter(c => !st.town.some(b => b.cell === c) && !st.men.some(o => o.cell === c)),
      cell = (m.cell < 0 ? undefined : pickOne(free.filter(c => far(shade, c, m.cell) < 1.5), rnd)) ?? land(st, shade, m.cell);
    st.town.push({ id: st.town.length, type: 'tower', cell, down: 0, owner: id });
  }
  const near = (c: number) => (m.cell < 0 ? Math.hypot(...(shade.cells[c] as [number, number])) : far(shade, c, m.cell));
  if (as === 'tree') trees = giant(st.town.filter(smallTree).sort((a, c) => near(a.cell) - near(c.cell)).slice(0, TUNE.treeCount));
  if ((FIELD_KINDS as readonly string[]).includes(as))
    setField(st, as as FieldKind, id, as === 'move' ? TUNE.moveRounds : as === 'summer' ? TUNE.summerRounds : TUNE.fieldRounds);
  return trees;
}
/** ユニゾンを発動する（st を書き換える）。伸びた木の番号を返す */
function ignite(st: State, id: number, f: Fusion): number[] {
  const m = st.men[id]; m.fused.push(f);
  if (f === 'trio') { setField(st, 'twin', id, TUNE.fieldRounds, true); setField(st, 'summer', id, TUNE.fieldRounds); }
  if (f === 'lockon') { setField(st, 'beam', id, TUNE.lockonRounds, true); setField(st, 'glare', id, TUNE.lockonRounds, true); }
  if (f === 'hatter') m.hat = true;
  if (f === 'parade') m.penguin = TUNE.paradeRounds;
  return f === 'forest' ? giant(st.town.filter(smallTree)) : [];
}

// ───────────── 1ラウンド ─────────────
export function resolve(prev: State, plans: Plan[], shade: Shade, rnd: Random): { state: State; steps: Step[] } {
  const st: State = structuredClone(prev), men = st.men, snow = alive(st), steps: Step[] = [],
    built = (c: number) => st.town.some(b => b.cell === c), open = (c: number) => c >= 0 && !built(c),
    free = (c: number) => open(c) && !men.some(m => m.cell === c || m.pals.includes(c));
  const go = (c: number, dx: number, dy: number) => cellAt(shade, shade.cells[c][0] + dx, shade.cells[c][1] + dy),
    dirTo = (a: number, b: number): [number, number] => [
      Math.sign(shade.cells[b][0] - shade.cells[a][0]), Math.sign(shade.cells[b][1] - shade.cells[a][1])
    ];
  // 0. ユニゾン：伏せていた発動を、いっせいに明かす
  for (const m of shuffle(men, rnd))
    for (const f of plans[m.id].unison ?? []) if (ready(m).includes(f)) steps.push({ t: 'unison', id: m.id, fusion: f, trees: ignite(st, m.id, f) });
  const was = men.map(m => m.cell), hours = plans.map((p, i) => Math.max(minHours(men[i]), Math.min(maxHours(men[i]), Math.round(p.hours))));
  for (const m of snow) if (open(plans[m.id].cell)) m.cell = plans[m.id].cell;
  // 1. アイスリンク：跳んできた向きに、すべる
  const ice = field(st, 'ice');
  if (ice)
    for (const m of shuffle(snow, rnd)) {
      if (m.id === ice.owner || m.cell === was[m.id] || has(m, 'armor')) continue;
      const [dx, dy] = dirTo(was[m.id], m.cell);
      let to = m.cell;
      for (let i = 0; i < TUNE.iceSlide; i++) {
        const n = go(to, dx, dy); if (!free(n)) break; to = n;
      }
      if (to !== m.cell) { m.cell = to; steps.push({ t: 'slide', id: m.id, to }); }
    }
  // 2. 同じマスに来たら、バウンドボディの人 → スノータックルの人 → 小さい人の順に残り、ほかは近くの空いたマスへはじき出される
  const pushed = new Map<number, number>(); // 押し出された人 → 押し出した人
  for (const cell of new Set(snow.map(m => m.cell))) {
    const here = shuffle(snow.filter(m => m.cell === cell), rnd).sort((a, b) => Number(has(b, 'bound')) - Number(has(a, 'bound')) || Number(has(b, 'sumo')) - Number(has(a, 'sumo')) || bodyOf(a) - bodyOf(b)),
      by = has(here[0], 'bound') ? here[0].id : undefined;
    for (const m of here.slice(1)) {
      const cs = shade.cells.map((_, i) => i).filter(free), near = Math.min(...cs.map(i => far(shade, cell, i))),
        to = pickOne(cs.filter(i => far(shade, cell, i) < near + 0.01), rnd);
      m.cell = to;
      steps.push({ t: 'bounce', id: m.id, to, ...(by == null ? {} : { by }) });
    }
  }
  /** from から見て外向きに、len マスまで押す。バウンドボディの人を体で押すと、押したほうがはね返る */
  const shove = (by: Man, m: Man, from: number, len: number, how: Shove) => {
    if (has(m, 'bound') && from === by.cell && !has(by, 'bound')) { shove(m, by, m.cell, 1, 'bound'); return; }
    let [dx, dy] = dirTo(from, m.cell);
    if (!dx && !dy) [dx, dy] = pickOne([[1, 0], [-1, 0], [0, 1], [0, -1]] as [number, number][], rnd);
    if (has(m, 'armor')) { steps.push({ t: 'firm', by: by.id, id: m.id, how }); return; }
    let c = m.cell;
    for (let i = 0; i < len; i++) { const n = go(c, dx, dy); if (!free(n)) break; c = n; } if (c !== m.cell) {
      m.cell = c; pushed.set(m.id, by.id); steps.push({ t: 'push', by: by.id, id: m.id, to: c, far: len > 1, how });
    }
  };
  // 3. スノーボム：前のラウンドに立っていたマスの爆弾が、まわりに来た人をはじき飛ばす
  for (const s of shuffle(snow.filter(m => has(m, 'bomb') && was[m.id] >= 0), rnd)) {
    const near = snow.filter(m => m !== s && far(shade, was[s.id], m.cell) < TUNE.bombReach); if (!near.length) continue;
    steps.push({ t: 'blast', by: s.id, cell: was[s.id] });
    for (const m of near) shove(s, m, was[s.id], TUNE.bombFar, 'bomb');
  }
  // 3.2 マグネットプル：2マス先の人を、となりへ引き寄せる
  for (const s of shuffle(snow.filter(m => has(m, 'magnet')), rnd)) {
    for (const m of shuffle(snow, rnd)) {
      const d = far(shade, s.cell, m.cell); if (m === s || d < 1.5 || d > (has(s, 'chain') ? 2.9 : TUNE.magnetReach)) continue;
      if (has(m, 'bound') && !has(s, 'bound')) { shove(m, s, m.cell, 1, 'bound'); continue; }
      if (has(m, 'armor')) { steps.push({ t: 'firm', by: s.id, id: m.id, how: 'magnet' }); continue; }
      const to = go(m.cell, ...dirTo(m.cell, s.cell)); if (!free(to)) continue;
      m.cell = to; pushed.set(m.id, s.id); steps.push({ t: 'pull', by: s.id, id: m.id, to });
    }
    // チェーンリアクション：集めた人を、まとめてはじき飛ばす
    if (has(s, 'chain')) {
      const near = snow.filter(m => m !== s && far(shade, s.cell, m.cell) < 1.5); if (!near.length) continue;
      steps.push({ t: 'blast', by: s.id, cell: s.cell, chain: true });
      for (const m of near) shove(s, m, s.cell, 7, 'chain');
    }
  }
  // 3.4 スノータックル：まわりの人を押し出す（自分で引き寄せた人は、押し返さない）
  for (const s of shuffle(snow.filter(m => has(m, 'sumo')), rnd))
    for (const m of snow)
      if (m !== s && pushed.get(m.id) !== s.id && far(shade, s.cell, m.cell) < (has(s, 'billiard') ? TUNE.billiardReach : TUNE.sumoReach)) shove(s, m, s.cell, has(s, 'billiard') ? 7 : 1, has(s, 'billiard') ? 'billiard' : 'sumo');
  // 3.6 ペンギンバディ：となりの空いたマスに、ペンギンが立つ。パレードなら、広場のあちこちに散らばる
  //     （となりに並ぶだけだと、本人が日なたのときはペンギンも日なたになりやすく、何羽いても効かない）
  for (const m of shuffle(snow.filter(q => q.penguin > 0), rnd)) {
    m.pals = shuffle(shade.cells.map((_, i) => i).filter(c => free(c) && (has(m, 'parade') || far(shade, c, m.cell) < 1.5)), rnd).slice(0, has(m, 'parade') ? TUNE.paradeCount : 1);
    if (m.pals.length) steps.push({ t: 'pals', id: m.id, cells: [...m.pals] });
  }
  // 4. 合計ぶん、太陽が進む
  const total = hours.reduce((n, h, i) => n + h * paceOf(men[i]), 0); steps.push({ t: 'sun', from: st.dir, total }); st.dir = wrap(st.dir + total);
  // 4.2 弟の太陽は、長男と関係なく気まぐれに走り回る。近くに止まったら重なって、協力する
  if (field(st, 'twin') && st.bro.length) {
    const from = [...st.bro], move = from.map(() => TUNE.broMin + Math.floor(rnd() * DIRS)), near = (a: number, b: number) => {
      const d = wrap(b - a); return d > DIRS / 2 ? d - DIRS : d;
    };
    const at: number[] = [st.dir];
    from.forEach((d, i) => { const to = wrap(d + move[i]), pull = at.map(a => near(to, a)).filter(q => Math.abs(q) <= TUNE.broSnap).sort((a, b) => Math.abs(a) - Math.abs(b))[0] ?? 0; move[i] += pull; at.push(wrap(to + pull)); });
    st.bro = at.slice(1); steps.push({ t: 'bro', from, move, to: [...st.bro], stack: Math.max(...at.map(a => at.filter(b => b === a).length)) });
  }
  // 4.3 太陽になった人が、輪の思い思いの所に現れる
  const ghosts = men.filter(m => !m.size);
  for (const g of ghosts) g.sun = wrap(Math.round(plans[g.id].aim));
  if (ghosts.length) steps.push({ t: 'ghost', at: ghosts.map(g => ({ id: g.id, dir: g.sun! })) });
  const target = glared(st), look = (m: Man, skip = -1) => judge(shade, st, m, target, skip);
  // 4.5 タイムハック：止まる瞬間に、持ち主が助かる方へ少しだけずらす
  for (const m of shuffle(snow.filter(q => has(q, 'clock')), rnd)) {
    if (look(m).safe) continue;
    const d0 = st.dir,
      by = shuffle([-1, 1], rnd).map(q => q * TUNE.clockNudge).find(q => { st.dir = wrap(d0 + q); const ok = look(m).safe; st.dir = d0; return ok; });
    if (by) { st.dir = wrap(d0 + by); steps.push({ t: 'nudge', id: m.id, by }); break; }
  }
  // 5. タウンシャッフル：町が全部、空いたマスへ跳ぶ。時計塔だけは、持ち主を守れる所を選ぶ
  const move = field(st, 'move');
  if (move) {
    const me = men[move.owner], tower = st.town.find(b => b.type === 'tower')!,
      spots = shuffle(shade.cells.map((_, i) => i).filter(i => !men.some(m => m.cell === i || m.pals.includes(i))), rnd), old = st.town.map(b => b.cell);
    st.town.forEach(b => { b.cell = -1; });
    const guard = (c: number) => !me.size ? 0 : suns(st).filter(u => u.spare !== me.id).reduce(
      (n, u) => n + bits(maskOf(shade, 'tower', c, me.cell, u.dir, bodyOf(me))), 0
    ),
      used: number[] = [], put = (b: Block, c: number) => { b.cell = c; used.push(c); };
    put(tower, [...spots].sort((a, b) => guard(b) - guard(a) || (me.size ? far(shade, a, me.cell) - far(shade, b, me.cell) : 0))[0]);
    for (const b of shuffle(st.town.filter(q => q !== tower), rnd)) {
      const rest = spots.filter(c => !used.includes(c));
      put(b, rest.find(c => !used.some(u => far(shade, u, c) < 1.1) && c !== old[b.id]) ?? rest[0]);
    }
    steps.push({ t: 'move', owner: me.id, to: st.town.map(b => ({ block: b.id, cell: b.cell })) });
  }
  // 5.5 メルトビーム：人を守っている建物を、1つ焼きくずす（持ち主を守っている建物は狙わない）
  const beam = field(st, 'beam');
  if (beam) {
    const me = men[beam.owner], mine = me.size > 0 && look(me).safe, lead = beam.big ? target : null;
    const rate = st.town.filter(b => !b.down && !(mine && !look(me, b.id).safe)).map(b => ({ b, v: snow.reduce((n, m) => n + (m.id !== me.id && look(m).safe && !look(m, b.id).safe ? (m.id === lead ? 10 : 1) : 0), 0) + rnd() * 0.5 })).sort((a, b) => b.v - a.v)[0];
    if (rate) { rate.b.down = TUNE.beamDown; steps.push({ t: 'beam', block: rate.b.id, owner: me.id }); }
  }
  // 6. ホームガード：日なたの持ち主を影に入れられる建物が、跳んでくる
  for (const o of shuffle(snow.filter(m => has(m, 'house')), rnd)) {
    if (look(o).safe || (o.rest.house > 0 && !has(o, 'ram'))) continue;
    const reach = has(o, 'forest') ? TUNE.forestReach : has(o, 'ram') ? TUNE.ramReach : TUNE.houseReach;
    const plan = st.town.filter(b => !b.down).flatMap(b => shade.cells.map((_, c) => ({ b, c, d: far(shade, b.cell, c) }))).filter(p => p.d <= reach && free(p.c)).map(p => ({ ...p, v: p.d + far(shade, p.c, o.cell) * 0.3 + rnd() * 0.2 })).sort((x, y) => x.v - y.v).find(p => { const from = p.b.cell; p.b.cell = p.c; const ok = look(o).safe; p.b.cell = from; return ok; });
    if (!plan) continue;
    plan.b.cell = plan.c;
    o.rest.house = TUNE.houseRest + 1;
    const ram = has(o, 'ram');
    steps.push({ t: 'walk', block: plan.b.id, to: plan.c, owner: o.id, ram });
    if (ram) for (const m of snow) if (m !== o && far(shade, plan.c, m.cell) < 1.5) shove(o, m, plan.c, has(o, 'billiard') ? 7 : 1, 'ram');
  }
  // 6.5 アイスリンクの持ち主は、となりの影へすべり込める
  const nook = (m: Man) => {
    const from = m.cell;
    return shuffle(shade.cells.map((_, i) => i).filter(i => free(i) && far(shade, i, from) < 1.5), rnd).find(c => { m.cell = c; const ok = look(m).safe; m.cell = from; return ok; });
  };
  if (ice && men[ice.owner].size) {
    const m = men[ice.owner], to = look(m).safe ? undefined : nook(m);
    if (to != null) { m.cell = to; steps.push({ t: 'slide', id: m.id, to }); }
  }
  // 6.7 スノースレッド：同じように、となりの影へすべり込む
  for (const m of shuffle(snow.filter(q => has(q, 'sled') && !q.rest.sled), rnd)) {
    const to = look(m).safe ? undefined : nook(m);
    if (to != null) { m.cell = to; m.rest.sled = TUNE.sledRest + 1; steps.push({ t: 'slide', id: m.id, to, sled: true }); }
  }
  // 7. シャドウスワップ：日なたの人が、近くの影の人と場所を入れ替わる
  const used = new Set<number>();
  for (const m of shuffle(snow.filter(q => q.swap > 0 || has(q, 'rewind')), rnd)) {
    if (look(m).safe || (has(m, 'rewind') && m.rest.swap > 0)) continue;
    for (const o of snow.filter(q => q !== m && !used.has(q.id) && far(shade, q.cell, m.cell) <= TUNE.swapReach && look(q).safe).sort((a, b) => far(shade, a.cell, m.cell) - far(shade, b.cell, m.cell))) { const a = m.cell, b = o.cell; m.cell = b; o.cell = a; if (look(m).safe) { used.add(m.id).add(o.id); if (has(m, 'rewind')) m.rest.swap = TUNE.rewindRest + 1; else m.swap--; steps.push({ t: 'swap', id: m.id, with: o.id }); break; } m.cell = a; o.cell = b; }
  }
  // 7.3 スノーウォール：雪の壁が、本人ととなりの人を守る
  for (const m of shuffle(snow.filter(q => q.wall > 0), rnd)) {
    if (look(m).safe) continue;
    const near = snow.filter(o => far(shade, o.cell, m.cell) < TUNE.wallReach); if (near.length < 2) continue;
    const saves = near.filter(o => !look(o).safe);
    m.wall--;
    for (const o of saves) o.guard = 'wall';
    steps.push({ t: 'wall', id: m.id, saves: saves.map(o => o.id) });
  }
  // 7.6 ハウスステイ：いちばん近い家か塔の中に隠れる（木には入れない）
  for (const m of shuffle(snow.filter(q => q.stay > 0), rnd)) {
    const home = look(m).safe ? undefined : st.town.filter(b => !b.down && !smallTree(b) && b.type !== 'big').sort((a, b) => far(shade, a.cell, m.cell) - far(shade, b.cell, m.cell))[0];
    if (home) { m.stay--; m.guard = 'stay'; steps.push({ t: 'stay', id: m.id, block: home.id }); }
  }
  // 8. 判定。日なたの人は溶ける。同じラウンドの中では、崩れ方がかぶらない
  const deck = shuffle(FALLS, rnd), summer = field(st, 'summer'), lit = new Map<number, number[]>();
  /** そのスキルがなくても、助かったか */
  const without = (m: Man, a: Ability) => {
    const bare = (o: Man): Man => (a === 'cloud' ? { ...o, cloud: 0 } : o !== m ? o : a === 'penguin' ? { ...o, pals: [] } : { ...o, got: o.got.filter(q => q !== a) });
    return judge(shade, { ...st, men: men.map(bare) }, bare(m), target).safe;
  };
  /** 溶けて、ライフが減る。身代わりがあれば、溶けない */
  const melt = (o: Outcome, m: Man, loss: number) => {
    if (m.frost) { o.ward = 'recover'; return; }
    if (m.hat) { m.hat = false; o.ward = 'hat'; return; }
    if (has(m, 'armor') && loss > 1) { loss = 1; o.by = 'armor'; }
    o.low = o.after = Math.max(0, m.size - loss) as Size;
    o.fall = deck.pop() ?? pickOne(FALLS, rnd);
  };
  const out = men.map((m): Outcome => {
    const o: Outcome = { id: m.id, safe: false, power: 0, shield: null, ward: null, fall: null, before: m.size, low: m.size, after: m.size, gains: [], back: null, hits: [], by: null, mirror: null };
    if (!m.size) return o;
    const { safe, shield, power, burnt } = look(m);
    Object.assign(o, { safe, shield, power });
    if (safe) o.by = m.guard ? null : (['penguin', 'cloud', 'parasol', 'small'] as const).find(a => (a === 'cloud' ? men.some(q => q.cloud) : a === 'penguin' ? m.pals.length : has(m, a)) && !without(m, a)) ?? null;
    else { lit.set(m.id, burnt); melt(o, m, power + (summer && summer.owner !== m.id ? TUNE.summerExtra : 0) + (m.roller ? TUNE.rollerExtra : 0)); }
    return o;
  });
  // 太陽になった人：光を当てた相手が溶けたら、復活する。フェニックスの持ち主は、当てられなくても戻る
  for (const g of ghosts) {
    const o = out[g.id];
    o.hits = out.filter(q => q.fall && lit.get(q.id)!.includes(g.sun!) && inBeam(shade, men[q.id].cell, g.sun!)).map(q => q.id);
    if (!o.hits.length && !g.phoenix) continue;
    o.back = o.hits.length ? 'hit' : 'phoenix';
    o.after = (g.phoenix ? TUNE.phoenixLife : 1) as Size;
    if (g.phoenix) g.phoenix--;
  }
  // ミラーコート：持ち主が太陽に溶かされると、まわりの助かった人に光をはね返す（はね返った光は、もうはね返らない）
  for (const o of out.filter(q => q.fall && men[q.id].mirror > 0)) {
    const near = out.filter(q => q.before && q.safe && !q.fall && !q.ward && men[q.id].guard !== 'stay' && q.id !== o.id && far(shade, men[q.id].cell, men[o.id].cell) < TUNE.mirrorReach);
    if (!near.length) continue;
    men[o.id].mirror--;
    for (const q of near) { q.mirror = o.id; melt(q, men[q.id], 1); }
  }
  // ライフが増えるもの。ライフ0になった人は、うばったときだけ踏みとどまる
  const gain = (o: Outcome, why: Gain) => { if (o.after < MAX_SIZE && (o.after > 0 || why === 'steal')) { o.after = (o.after + 1) as Size; o.gains.push(why); } };
  const melted = out.filter(o => o.fall).length, glare = field(st, 'glare');
  for (const o of out) {
    const m = men[o.id]; if (!o.before) continue;
    if (o.safe && !o.fall) {
      const mega = has(m, 'tree')
        && suns(st).some(u => st.town.some(b => !b.down && b.type === 'big' && maskOf(shade, 'big', b.cell, m.cell, u.dir, bodyOf(m)) > 0)),
        cold = has(m, 'freeze') && ++m.cold >= TUNE.freezeEvery;
      if (cold) m.cold = 0;
      if (has(m, 'igloo') || mega || cold) gain(o, has(m, 'igloo') ? 'igloo' : mega ? 'tree' : 'cold');
      if (m.roller) gain(o, 'roller');
      // ビルドアップ：自分の塔がなければ溶けていたなら、ライフ+1（ペンギンや家に守られたときは数えない）
      if (!m.guard && st.town.some(b => b.owner === m.id && !b.down) && !judge(shade, { ...st, men, town: st.town.filter(b => b.owner !== m.id) }, m, target).safe) gain(o, 'build');
      if (has(m, 'drain') && melted >= TUNE.drainNeed) gain(o, 'drain');
    }
    if (has(m, 'lucky') && total % TUNE.luckyBy === 0) gain(o, 'lucky');
  }
  // 押し出した相手や、にらまれた1位が溶けたら、ライフを1もらう
  for (const o of out)
    for (const by of [pushed.get(o.id), glare && o.id === target ? glare.owner : null]) if (o.fall && by != null && men[by].size) gain(out[by], 'steal');
  const spot = new Map(out.map(o => [o.id, o.hits.length ? men[o.hits[0]].cell : -1]));
  for (const o of out) {
    const m = men[o.id];
    m.size = o.after;
    if (o.safe && !o.fall && !m.guard) m.safe++;
    m.frost = !!o.fall && m.size > 0 && has(m, 'recover');
    if (m.roller) m.roller--;
    if (m.penguin) m.penguin--;
    if (m.cloud) m.cloud--;
    m.pals = []; m.guard = null;
    if (!m.size) { m.cell = -1; m.cold = 0; }
    m.sun = null;
  }
  steps.push({ t: 'judge', out });
  for (const g of ghosts) if (g.size) { g.cell = land(st, shade, spot.get(g.id)!); steps.push({ t: 'back', id: g.id, cell: g.cell, size: g.size }); }
  // 9. 後片付け：効き目の切れたスキル、建て直し
  for (const m of men) { m.rest.house = Math.max(0, m.rest.house - 1); m.rest.swap = Math.max(0, m.rest.swap - 1); m.rest.sled = Math.max(0, m.rest.sled - 1); }
  for (const b of st.town) if (b.down && --b.down === 0) steps.push({ t: 'rebuild', block: b.id });
  for (const f of st.fields) if (--f.left <= 0) steps.push({ t: 'over', kind: f.kind });
  st.fields = st.fields.filter(f => f.left > 0);
  if (!field(st, 'twin')) st.bro = [];
  if (st.round % 2 === 0) for (const m of men) if (m.size && has(m, 'hatter') && !m.hat) { m.hat = true; steps.push({ t: 'rehat', id: m.id }); }
  st.round++;
  return { state: st, steps };
}

export const openCells = (st: State, s: Shade) => s.cells.map((_, i) => i).filter(i => !st.town.some(b => b.cell === i));
/** そのマス・その向きで、長男の太陽から建物だけで隠れられるか（画面の青い枠と、CPU の読みに使う。弟の動きは読めない） */
export function wallSafe(s: Shade, st: State, m: Man, cell: number, dir: number, target = glared(st)) {
  return bits(wallMask(s, st.town, cell, dir, bodyOf(m))) >= needOf(st, m, target);
}
/** steps を1つ、状態に当てはめる（画面が、途中の「助かりそう／溶けそう」を出すために使う。resolve と食い違わないことは tests/snow.rules.test.ts で確かめている） */
export function applyStep(st: State, s: Step) {
  if (s.t === 'unison') ignite(st, s.id, s.fusion);
  else if (s.t === 'bro') st.bro = [...s.to];
  else if (s.t === 'over') { if (s.kind === 'twin') st.bro = []; }
  else if (s.t === 'ghost') for (const g of s.at) st.men[g.id].sun = g.dir;
  else if (s.t === 'back') { st.men[s.id].size = s.size; st.men[s.id].cell = s.cell; } else if (s.t === 'judge') for (const o of s.out) {
    const m = st.men[o.id]; m.size = o.back ? 0 : o.after; m.sun = null; m.pals = []; m.guard = null; if (!m.size) m.cell = -1;
  }
  else if (s.t === 'slide' || s.t === 'bounce' || s.t === 'push' || s.t === 'pull') st.men[s.id].cell = s.to;
  else if (s.t === 'pals') st.men[s.id].pals = [...s.cells];
  else if (s.t === 'wall') for (const id of s.saves) st.men[id].guard = 'wall';
  else if (s.t === 'stay') st.men[s.id].guard = 'stay';
  else if (s.t === 'walk') st.town[s.block].cell = s.to;
  else if (s.t === 'sun') st.dir = wrap(s.from + s.total);
  else if (s.t === 'nudge') st.dir = wrap(st.dir + s.by);
  else if (s.t === 'move') for (const q of s.to) st.town[q.block].cell = q.cell;
  else if (s.t === 'beam') st.town[s.block].down = 1;
  else if (s.t === 'swap') { const a = st.men[s.id], b = st.men[s.with], c = a.cell; a.cell = b.cell; b.cell = c; }
}
export const describe = (a: Ability | Fusion) => (a in ABILITIES ? ABILITIES[a as Ability] : FUSIONS[a as Fusion]);
export { FUSION_IDS, ready };
