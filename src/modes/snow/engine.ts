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
  rest: { house: number; swap: number }
}
/** 建物。down > 0 は焼けて休み中（あと何ラウンドで建て直るか） */
export interface Block { id: number; type: string; cell: number; down: number }
export interface Field { kind: FieldKind; owner: number; left: number; big: boolean }
export interface State {
  round: number; rounds: number; dir: number; /** 弟の太陽の向き（ツインサンで1つ、トリニティサンで2つ） */ bro: number[]; men: Man[]; town: Block[]; fields: Field[]
}
/** 伏せて出すもの。cell は雪だるまが立つマス、aim は太陽になった人が止まる向き。unison = このラウンドに発動するユニゾン */
export interface Plan { cell: number; aim: number; hours: number; unison: Fusion[] }
export interface Outcome {
  id: number;
  safe: boolean;
  /** 焼いた太陽の数（重なっていれば2以上） */ power: number;
  shield: number | null;
  hat: boolean;
  fall: Fall | null;
  before: Size;
  after: Size;
  heal: 'cold' | 'igloo' | 'back' | 'tree' | null;
  /** 太陽になっている人が、光を当てて溶かした相手 */ hits: number[];
  steal: number;
  by: Ability | Fusion | null
}
/** 1ラウンドで起きたことを、起きた順に並べたもの（画面は、これを順に演出する） */
export type Step =
  | { t: 'unison'; id: number; fusion: Fusion; trees: number[] } | { t: 'bro'; from: number[]; move: number[]; to: number[]; stack: number }
  | { t: 'ghost'; at: { id: number; dir: number }[] } | { t: 'back'; id: number; cell: number }
  | { t: 'slide'; id: number; to: number } | { t: 'bounce'; id: number; to: number } | { t: 'push'; by: number; id: number; to: number; far: boolean }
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
    men: names.map((name, id) => ({ id, name, size: START_SIZE, cell: spots[id], sun: null, safe: 0, got: [], fused: [], hat: false, swap: 0, cold: 0, rest: { house: 0, swap: 0 } }))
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
export function needOf(st: State, m: Man, target = glared(st)) {
  const base = has(m, 'parasol') ? TUNE.parasolNeed : NEED; return target === m.id ? Math.min(6, base + TUNE.glareExtra) : base;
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
    k = s.scale[Math.max(0, me.size - 1)], ko = s.scale[o.size - 1], [x, y] = s.cells[me.cell], [ox, oy] = s.cells[o.cell];
  let m = 0;
  s.points.forEach(([side, z], i) => { const px = ox - (x - uy * side * k), py = oy - (y + ux * side * k), f = px * ux + py * uy; if (f > 0 && Math.abs(px * uy - py * ux) < 0.27 * ko && z * k + f * rise < ko) m |= 1 << i; });
  return m;
}
/** その人が助かるか。太陽が複数あれば、自分を狙う全部の太陽から隠れていないといけない。power は、焼いた太陽の重なり。burnt は、焼いた太陽の向き */
export function judge(s: Shade, st: State, m: Man, target: number | null, skip = -1): {
  safe: boolean; shield: number | null; power: number; burnt: number[]
}
{
  const need = needOf(st, m, target); let shield: number | null = null, power = 0; const burnt: number[] = [];
  for (const [dir, n] of aimed(s, st, m)) {
    const wall = wallMask(s, st.town, m.cell, dir, m.size, skip); let all = wall, best = 0, who: number | null = null;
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
/** 人数と同じ枚数の札を並べる。誰かの手持ちとユニゾンする札は、出やすくする */
export function offer(st: State, rnd: Random): Ability[] {
  const ok = ABILITY_IDS.filter(a => (a !== 'tree' || st.town.some(smallTree)) && !(ONCE.includes(a) && st.men.filter(m => has(m, a)).length >= 2)),
    out: Ability[] = [], n = st.men.length;
  const strong = (a: Ability) => (FIELD_KINDS as readonly string[]).includes(a), add = (a: Ability | undefined) => {
    if (a && out.length < n && ok.includes(a) && !out.includes(a) && !(strong(a) && out.filter(strong).length >= Math.ceil(n * 0.4))) out.push(a);
  };
  for (const m of shuffle(st.men, rnd)) {
    if (out.length >= Math.ceil(n * 0.4) || rnd() > 0.75) continue; add(pickOne(ok.filter(a => fusionWith(m.got, m.fused, a)), rnd));
  }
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
export interface Taken { id: number; ability: Ability; as: Ability; trees: number[]; before: Size; after: Size }
export function take(prev: State, id: number, ability: Ability, shade: Shade): { state: State; taken: Taken } {
  const st: State = structuredClone(prev), m = st.men[id], before = m.size,
    as: Ability = ONCE.includes(ability) && has(m, ability) ? 'heal' : ability;
  let trees: number[] = [];
  m.got.push(as);
  if (as === 'heal') { m.size = Math.min(MAX_SIZE, m.size + 1) as Size; if (m.cell < 0) m.cell = land(st, shade, -1); }
  if (as === 'hat') m.hat = true;
  if (as === 'swap') m.swap++;
  const near = (c: number) => (m.cell < 0 ? Math.hypot(...(shade.cells[c] as [number, number])) : far(shade, c, m.cell));
  if (as === 'tree') trees = giant(st.town.filter(smallTree).sort((a, c) => near(a.cell) - near(c.cell)).slice(0, TUNE.treeCount));
  if ((FIELD_KINDS as readonly string[]).includes(as))
    setField(st, as as FieldKind, id, as === 'move' ? TUNE.moveRounds : as === 'summer' ? TUNE.summerRounds : TUNE.fieldRounds);
  return { state: st, taken: { id, ability, as, trees, before, after: m.size } };
}
/** ユニゾンを発動する（st を書き換える）。伸びた木の番号を返す */
function ignite(st: State, id: number, f: Fusion): number[] {
  const m = st.men[id]; m.fused.push(f);
  if (f === 'trio') { setField(st, 'twin', id, TUNE.fieldRounds, true); setField(st, 'summer', id, TUNE.fieldRounds); }
  if (f === 'lockon') { setField(st, 'beam', id, TUNE.lockonRounds, true); setField(st, 'glare', id, TUNE.lockonRounds, true); }
  if (f === 'hatter') m.hat = true;
  return f === 'forest' ? giant(st.town.filter(smallTree)) : [];
}

// ───────────── 1ラウンド ─────────────
export function resolve(prev: State, plans: Plan[], shade: Shade, rnd: Random): { state: State; steps: Step[] } {
  const st: State = structuredClone(prev), men = st.men, snow = alive(st), steps: Step[] = [],
    built = (c: number) => st.town.some(b => b.cell === c), open = (c: number) => c >= 0 && !built(c),
    free = (c: number) => open(c) && !men.some(m => m.cell === c);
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
      if (m.id === ice.owner || m.cell === was[m.id]) continue;
      const [dx, dy] = dirTo(was[m.id], m.cell);
      let to = m.cell;
      for (let i = 0; i < TUNE.iceSlide; i++) {
        const n = go(to, dx, dy); if (!free(n)) break; to = n;
      }
      if (to !== m.cell) { m.cell = to; steps.push({ t: 'slide', id: m.id, to }); }
    }
  // 2. 同じマスに来たら、スノータックルの人 → 小さい人の順に残り、ほかは近くの空いたマスへはじき出される
  for (const cell of new Set(snow.map(m => m.cell))) {
    const here = shuffle(snow.filter(m => m.cell === cell), rnd).sort((a, b) => Number(has(b, 'sumo')) - Number(has(a, 'sumo')) || a.size - b.size);
    for (const m of here.slice(1)) {
      const cs = shade.cells.map((_, i) => i).filter(free), near = Math.min(...cs.map(i => far(shade, cell, i))),
        to = pickOne(cs.filter(i => far(shade, cell, i) < near + 0.01), rnd);
      m.cell = to;
      steps.push({ t: 'bounce', id: m.id, to });
    }
  }
  const pushed = new Map<number, number>(); // 押し出された人 → 押し出した人
  const shove = (by: Man, m: Man, from: number, long: boolean) => {
    const [dx, dy] = dirTo(from, m.cell);
    if (!dx && !dy) return;
    let c = m.cell;
    for (let i = 0; i < (long ? 7 : 1); i++) { const n = go(c, dx, dy); if (!free(n)) break; c = n; } if (c !== m.cell) {
      m.cell = c; pushed.set(m.id, by.id); steps.push({ t: 'push', by: by.id, id: m.id, to: c, far: long });
    }
  };
  // 3. スノータックル：まわりの人を押し出す
  for (const s of shuffle(snow.filter(m => has(m, 'sumo')), rnd))
    for (const m of snow)
      if (m !== s && far(shade, s.cell, m.cell) < (has(s, 'billiard') ? TUNE.billiardReach : TUNE.sumoReach)) shove(s, m, s.cell, has(s, 'billiard'));
  // 4. 合計ぶん、太陽が進む
  const total = hours.reduce((a, b) => a + b, 0); steps.push({ t: 'sun', from: st.dir, total }); st.dir = wrap(st.dir + total);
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
      spots = shuffle(shade.cells.map((_, i) => i).filter(i => !men.some(m => m.cell === i)), rnd), old = st.town.map(b => b.cell);
    st.town.forEach(b => { b.cell = -1; });
    const guard = (c: number) => !me.size ? 0 : suns(st).filter(u => u.spare !== me.id).reduce(
      (n, u) => n + bits(maskOf(shade, 'tower', c, me.cell, u.dir, me.size)), 0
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
    if (ram) for (const m of snow) if (m !== o && far(shade, plan.c, m.cell) < 1.5) shove(o, m, plan.c, has(o, 'billiard'));
  }
  // 6.5 アイスリンクの持ち主は、となりの影へすべり込める
  if (ice && men[ice.owner].size) {
    const m = men[ice.owner], from = m.cell;
    if (!look(m).safe) {
      const to = shuffle(
        shade.cells.map((_, i) => i).filter(i => free(i) && far(shade, i, from) < 1.5), rnd
      ).find(c => { m.cell = c; const ok = look(m).safe; m.cell = from; return ok; });
      if (to != null) { m.cell = to; steps.push({ t: 'slide', id: m.id, to }); }
    }
  }
  // 7. シャドウスワップ：日なたの人が、近くの影の人と場所を入れ替わる
  const used = new Set<number>();
  for (const m of shuffle(snow.filter(q => q.swap > 0 || has(q, 'rewind')), rnd)) {
    if (look(m).safe || (has(m, 'rewind') && m.rest.swap > 0)) continue;
    for (const o of snow.filter(q => q !== m && !used.has(q.id) && far(shade, q.cell, m.cell) <= TUNE.swapReach && look(q).safe).sort((a, b) => far(shade, a.cell, m.cell) - far(shade, b.cell, m.cell))) { const a = m.cell, b = o.cell; m.cell = b; o.cell = a; if (look(m).safe) { used.add(m.id).add(o.id); if (has(m, 'rewind')) m.rest.swap = TUNE.rewindRest + 1; else m.swap--; steps.push({ t: 'swap', id: m.id, with: o.id }); break; } m.cell = a; o.cell = b; }
  }
  // 8. 判定。日なたの人は溶ける。同じラウンドの中では、崩れ方がかぶらない
  const deck = shuffle(FALLS, rnd), summer = field(st, 'summer');
  const lit = new Map<number, number[]>(), none = { shield: null, hat: false, fall: null, heal: null, hits: [], steal: 0, by: null };
  const out = men.map((m): Outcome => {
    if (!m.size) return { id: m.id, safe: false, power: 0, before: 0, after: 0, ...none, hits: [] };
    const { safe, shield, power, burnt } = look(m), before = m.size;
    let after: number = before, heal: Outcome['heal'] = null, hat = false, fall: Fall | null = null, by: Outcome['by'] = null;
    if (safe) {
      if (has(m, 'parasol') && !judge(shade, { ...st, men: men.map(o => (o === m ? { ...m, got: m.got.filter(a => a !== 'parasol') } : o)) }, { ...m, got: m.got.filter(a => a !== 'parasol') }, target).safe) by = 'parasol';
      const mega = has(m, 'tree')
        && suns(st).some(u => st.town.some(b => !b.down && b.type === 'big' && maskOf(shade, 'big', b.cell, m.cell, u.dir, before) > 0)),
        cold = has(m, 'freeze') && ++m.cold >= TUNE.freezeEvery;
      if (cold) m.cold = 0;
      if (before < MAX_SIZE && (has(m, 'igloo') || mega || cold)) { after = before + 1; heal = has(m, 'igloo') ? 'igloo' : mega ? 'tree' : 'cold'; }
    }
    else {
      lit.set(m.id, burnt);
      if (m.hat) { m.hat = false; hat = true; } else {
        after = Math.max(0, before - power - (summer && summer.owner !== m.id ? TUNE.summerExtra : 0)); fall = deck.pop() ?? pickOne(FALLS, rnd);
      }
    }
    return { id: m.id, safe, power, shield, hat, fall, before, after: after as Size, heal, hits: [], steal: 0, by };
  });
  // 太陽になった人：光を当てた相手が溶けたら、復活する
  for (const g of ghosts) {
    const o = out[g.id];
    o.hits = out.filter(q => q.fall && lit.get(q.id)!.includes(g.sun!) && inBeam(shade, men[q.id].cell, g.sun!)).map(q => q.id);
    if (o.hits.length) { o.after = 1; o.heal = 'back'; }
  }
  // 押し出した相手が溶けたら、ライフを1もらう
  const glare = field(st, 'glare');
  for (const o of out)
    for (const by of [pushed.get(o.id), glare && o.id === target ? glare.owner : null])
      if (o.fall && by != null && men[by].size) { const q = out[by]; if (q.after < MAX_SIZE) { q.after = (q.after + 1) as Size; q.steal++; } }
  const spot = new Map(out.map(o => [o.id, o.hits.length ? men[o.hits[0]].cell : -1]));
  for (const o of out) {
    const m = men[o.id]; m.size = o.after; if (o.safe) m.safe++; if (!m.size) { m.cell = -1; m.cold = 0; } m.sun = null;
  }
  steps.push({ t: 'judge', out });
  for (const g of ghosts) if (g.size) { g.cell = land(st, shade, spot.get(g.id)!); steps.push({ t: 'back', id: g.id, cell: g.cell }); }
  // 9. 後片付け：効き目の切れたスキル、建て直し
  for (const m of men) { m.rest.house = Math.max(0, m.rest.house - 1); m.rest.swap = Math.max(0, m.rest.swap - 1); }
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
  return bits(wallMask(s, st.town, cell, dir, m.size)) >= needOf(st, m, target);
}
/** steps を1つ、状態に当てはめる（画面が、途中の「助かりそう／溶けそう」を出すために使う。resolve と食い違わないことは tests/snow.rules.test.ts で確かめている） */
export function applyStep(st: State, s: Step) {
  if (s.t === 'unison') ignite(st, s.id, s.fusion);
  else if (s.t === 'bro') st.bro = [...s.to];
  else if (s.t === 'over') { if (s.kind === 'twin') st.bro = []; }
  else if (s.t === 'ghost') for (const g of s.at) st.men[g.id].sun = g.dir;
  else if (s.t === 'back') { st.men[s.id].size = 1; st.men[s.id].cell = s.cell; } else if (s.t === 'judge') for (const o of s.out) {
    const m = st.men[o.id]; m.size = o.hits.length ? 0 : o.after; m.sun = null; if (!m.size) m.cell = -1;
  }
  else if (s.t === 'slide' || s.t === 'bounce' || s.t === 'push') st.men[s.id].cell = s.to;
  else if (s.t === 'walk') st.town[s.block].cell = s.to;
  else if (s.t === 'sun') st.dir = wrap(s.from + s.total);
  else if (s.t === 'nudge') st.dir = wrap(st.dir + s.by);
  else if (s.t === 'move') for (const q of s.to) st.town[q.block].cell = q.cell;
  else if (s.t === 'beam') st.town[s.block].down = 1;
  else if (s.t === 'swap') { const a = st.men[s.id], b = st.men[s.with], c = a.cell; a.cell = b.cell; b.cell = c; }
}
export const describe = (a: Ability | Fusion) => (a in ABILITIES ? ABILITIES[a as Ability] : FUSIONS[a as Fusion]);
export { FUSION_IDS, ready };
