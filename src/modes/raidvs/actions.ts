// 参加者から届いた計画を検査して、形を整える（知らない形のものは捨てる）。
// 中身ができるかどうか（届く距離か、持っているカードか、など）は、解決のときにルールの側で直す（engine の fixHeroPlan・fixBossPlan）
import { LOOK_IDS, SKILL_IDS, type ActPlan, type BossMove, type BossPlan, type HeroPlan, type Look, type Plan } from './engine';

const int = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < 1000;

function act(v: unknown): ActPlan | null {
  const a = v as Record<string, unknown> | undefined;
  if (a?.k === 'rest') return { k: 'rest' };
  if (a?.k === 'charm' && int(a.ally)) return { k: 'charm', ally: a.ally };
  if (a?.k === 'attack') {
    const t = a.target as Record<string, unknown> | undefined;
    if (t?.kind === 'boss') return { k: 'attack', target: { kind: 'boss' } };
    if (t?.kind === 'monster' && int(t.id)) return { k: 'attack', target: { kind: 'monster', id: t.id } };
  }
  return null;
}

function move(v: unknown): BossMove | null {
  const m = v as Record<string, unknown> | undefined;
  if (m?.k === 'save') return { k: 'save' };
  if (m?.k === 'shift' && int(m.from) && int(m.to)) return { k: 'shift', from: m.from, to: m.to };
  if (m?.k === 'swap' && int(m.a) && int(m.b)) return { k: 'swap', a: m.a, b: m.b };
  return null;
}

export function sanitizeVsPlan(raw: unknown): Plan | null {
  if (!raw || typeof raw !== 'object') return null;
  const p = raw as Record<string, unknown>;
  if ('moves' in p) {
    if (!Array.isArray(p.moves) || p.moves.length > 2) return null;
    const moves = p.moves.map(move);
    if (moves.some(m => !m)) return null;
    const out: BossPlan = { moves: moves as BossMove[] };
    if (typeof p.next === 'string' && (SKILL_IDS as string[]).includes(p.next)) out.next = p.next as BossPlan['next'];
    if (int(p.target)) out.target = p.target;
    if (p.side === 0 || p.side === 1) out.side = p.side;
    return out;
  }
  const a = act(p.act);
  if ((p.moveDie !== 0 && p.moveDie !== 1) || !int(p.dest) || !a || (p.stance !== 'guard' && p.stance !== 'evade')) return null;
  const out: HeroPlan = { moveDie: p.moveDie, dest: p.dest, act: a, stance: p.stance };
  if (int(p.card)) out.card = p.card;
  if (int(p.cardAlly)) out.cardAlly = p.cardAlly;
  const b = p.buy as Record<string, unknown> | undefined;
  if (b?.k === 'card' && int(b.idx)) out.buy = { k: 'card', idx: b.idx };
  if (b?.k === 'level' && (b.choice === 'atk' || b.choice === 'hp')) out.buy = { k: 'level', choice: b.choice };
  return out;
}

export const sanitizeLook = (v: unknown): Look | null | undefined =>
  v === null ? null : typeof v === 'string' && (LOOK_IDS as string[]).includes(v) ? v as Look : undefined;
