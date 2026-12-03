// ダイスレイドVS の CPU（勇者と魔王）。ルールと同じく、画面も通信も使わない。
// CPU の迷いの乱数は、状態の中の種と席から作る（同じ状態なら、同じ手を選ぶ）
import {
  aliveHeroes, boardOf, bure, CARD_PRICE, choosesNext, HAND_MAX, halfTiles, heroAt, heroPower, levelCost, LEVEL_MAX,
  reachable, SKILLS, skillUsable, targetable, targetsFrom,
  type ActPlan, type BossMove, type BossPlan, type Hero, type HeroPlan, type SkillId, type TileType, type VsState,
} from './engine';

const TILE_VALUE: Record<TileType, number> = {
  start: 1, coin: 3, card: 3, chest: 5, heal: 0, shop: 2, trap: -4, thief: -2, curse: -2, fate: 1, warp: 0, ambush: -3, scout: 3,
};

/** 小さな決まった乱数（状態と席から作る） */
function jitter(s: VsState, seat: number, salt: number): number {
  let x = (s.rng ^ (seat * 2654435761) ^ (salt * 40503)) >>> 0;
  x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
  return ((x >>> 0) % 1000) / 1000;
}

/** 勇者から見たマスの種類（魔王が触ったマスは分からない） */
const seenType = (s: VsState, t: number): TileType | null => (s.tampered[t] ? null : s.types[t]);

export function heroPlanAI(s: VsState, seat: number): HeroPlan {
  const h = heroAt(s, seat)!;
  const b = boardOf(s.length);
  const intent = s.boss.intent;
  let best: { score: number; plan: HeroPlan } | null = null;
  for (const moveDie of [0, 1] as const) {
    const d = s.dice[seat];
    if (!d) break;
    const av = d[moveDie === 0 ? 1 : 0];
    for (const dest of reachable(b, h.tile, d[moveDie])) {
      let score = 0;
      const type = seenType(s, dest);
      if (s.phase === 'prep') {
        score += type ? TILE_VALUE[type] : -1;
        if (type === 'heal') score += Math.min(3, h.maxHp - h.hp) * 1.5;
        if ((type === 'shop' || type === 'start') && h.level < LEVEL_MAX && h.coins >= levelCost(h)) score += 5;
        if (!h.stats.explored.includes(dest)) score += 0.8;
        // 準備の終わりが近いほど、内側へ寄る
        if (s.round >= s.prepRounds - 1) score -= b.bossDist[dest] * 1.2;
      } else {
        const r = { warrior: 1, mage: 2, priest: 1, archer: 3 }[h.classId];
        if (b.bossDist[dest] <= r) score += 6 + bure(av) * 2;
        else score -= b.bossDist[dest];
        if (intent?.skill === 'sweep' && intent.sides) for (const side of intent.sides) if (halfTiles(s, side).includes(dest)) score -= 2.5;
        if (intent?.skill === 'normal' && b.bossDist[dest] === 1) score -= 1;
        if (type === 'heal') score += Math.min(3, h.maxHp - h.hp);
        if (type === 'trap') score -= 2;
      }
      const mon = s.monsters.find(m => m.tile === dest);
      if (mon) score += heroPower(s, h, av, 0) >= mon.hp ? 4 : -3;
      score += jitter(s, seat, dest + moveDie * 97) * 1.5;
      if (!best || score > best.score) best = { score, plan: { moveDie, dest, act: chooseAct(s, h, dest, av), stance: 'guard' } };
    }
  }
  const plan = best?.plan ?? { moveDie: 0, dest: h.tile, act: { k: 'rest' }, stance: 'guard' };
  // 構え：大きい一撃が来そうなら回避、咆哮は防御
  if (intent && s.phase === 'battle') plan.stance = intent.skill === 'roar' || intent.skill === 'normal' ? 'guard' : 'evade';
  if (h.charmed) {
    const allies = aliveHeroes(s).filter(x => x.seat !== seat).sort((a, b2) => b2.hp - a.hp);
    plan.act = allies[0] ? { k: 'charm', ally: allies[0].seat } : { k: 'rest' };
  }
  // カード
  const card = (id: string) => h.hand.indexOf(id as never);
  if (h.hp <= h.maxHp / 2 && card('potion') >= 0) plan.card = card('potion');
  else if (plan.act.k === 'attack' && plan.act.target.kind === 'boss' && card('power') >= 0) plan.card = card('power');
  else if (intent?.skill === 'snipe' && card('ward') >= 0) {
    plan.card = card('ward');
    plan.cardAlly = [...aliveHeroes(s)].sort((a, b2) => a.hp - b2.hp)[0].seat;
  } else if (aliveHeroes(s).reduce((a, x) => a + x.maxHp - x.hp, 0) >= 6 && card('bell') >= 0) plan.card = card('bell');
  // 買い物
  if (h.canLevel && h.level < LEVEL_MAX && h.coins >= levelCost(h)) plan.buy = { k: 'level', choice: h.level % 2 === 1 ? 'atk' : 'hp' };
  else if (h.canShop && h.coins >= CARD_PRICE && h.hand.length < HAND_MAX) plan.buy = { k: 'card', idx: Math.floor(jitter(s, seat, 7) * 3) };
  return plan;
}

function chooseAct(s: VsState, h: Hero, dest: number, av: number): ActPlan {
  const ts = targetsFrom(s, h, dest);
  const boss = ts.find(t => t.kind === 'boss');
  if (boss) return { k: 'attack', target: boss };
  const b = boardOf(s.length);
  const mon = ts.filter(t => t.kind === 'monster')
    .map(t => s.monsters.find(m => m.id === (t as { id: number }).id)!)
    .filter(m => m.tile !== dest)
    .sort((a, b2) => a.hp - b2.hp)[0];
  if (mon && heroPower(s, h, av, b.dist[dest][mon.tile]) >= 1) return { k: 'attack', target: { kind: 'monster', id: mon.id } };
  return { k: 'rest' };
}

export function bossPlanAI(s: VsState): BossPlan {
  const b = boardOf(s.length);
  const plan: BossPlan = { moves: [] };
  const heroes = aliveHeroes(s);
  if (s.phase === 'prep') {
    // 勇者が次に行けそうなマス（出目が見えているので分かる）
    const reach = new Map<number, number>();
    for (const h of heroes) {
      const d = s.dice[h.seat];
      if (!d) continue;
      for (const t of reachable(b, h.tile, Math.max(d[0], d[1]))) reach.set(t, (reach.get(t) ?? 0) + 1);
    }
    const good = (t: number) => ['coin', 'card', 'chest', 'heal', 'shop', 'scout'].includes(s.types[t]);
    const moves: { v: number; m: BossMove }[] = [];
    for (const t of b.tiles) {
      if (s.types[t.id] === 'trap' || s.monsters.some(m => m.tile === t.id)) {
        for (const n of t.adj) {
          if (n === b.start || s.monsters.some(m => m.tile === n)) continue;
          const v = (reach.get(n) ?? 0) * (good(n) ? 2 : 1) - (reach.get(t.id) ?? 0);
          moves.push({ v, m: { k: 'shift', from: t.id, to: n } });
        }
      }
      if (s.types[t.id] === 'chest' && (reach.get(t.id) ?? 0) > 0) {
        const trap = b.tiles.find(x => s.types[x.id] === 'trap' && !reach.get(x.id));
        if (trap) moves.push({ v: (reach.get(t.id) ?? 0) * 2.5, m: { k: 'swap', a: t.id, b: trap.id } });
      }
    }
    moves.sort((a, c) => c.v - a.v);
    // 決戦のために魔力も貯める：いちばん良い手が弱いときは貯める
    const first = moves[0];
    plan.moves.push(first && first.v >= 2 + jitter(s, s.boss.seat, s.round) ? first.m : { k: 'save' });
    plan.moves.push(s.round >= 3 || jitter(s, s.boss.seat, s.round + 50) < 0.6 ? { k: 'save' } : (moves[1]?.m ?? { k: 'save' }));
  }
  if (choosesNext(s)) {
    const opts: SkillId[] = [...s.boss.candidates.filter(k => skillUsable(s, k)), 'normal'];
    const pref: Record<SkillId, number> = { charm: 9, confuse: 7, snipe: 6, sweep: 5, absorb: 4, curse: 3, summon: 2, roar: 3, normal: 1 };
    opts.sort((a, c) => pref[c] + jitter(s, s.boss.seat, a.length) * 2 - pref[a] - jitter(s, s.boss.seat, c.length) * 2);
    plan.next = opts[0];
  }
  const it = s.boss.intent;
  if (it) {
    if (SKILLS[it.skill].target === 'hero') {
      const ts = targetable(s).map(seat => heroAt(s, seat)!);
      if (it.skill === 'normal') {
        const near = ts.filter(h => b.bossDist[h.tile] <= 2);
        plan.target = (near[0] ?? ts[0])?.seat;
      } else if (it.skill === 'charm' || it.skill === 'confuse') {
        plan.target = [...ts].sort((a, c) => c.stats.dmg - a.stats.dmg)[0]?.seat;
      } else {
        plan.target = [...ts].sort((a, c) => a.hp - c.hp)[0]?.seat;
      }
    }
    if (it.skill === 'sweep' && it.sides) {
      const count = (side: number) => heroes.filter(h => halfTiles(s, side).includes(h.tile)).length;
      plan.side = count(it.sides[1]) > count(it.sides[0]) ? 1 : count(it.sides[1]) === count(it.sides[0]) && jitter(s, s.boss.seat, 3) < 0.5 ? 1 : 0;
    }
  }
  return plan;
}


