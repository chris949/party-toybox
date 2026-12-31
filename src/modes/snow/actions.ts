// 参加者から届いた計画とスキルの選択を検査して、形を整える（知らない形のものは捨てる）。
// できるかどうか（空いているマスか、残っている札か、など）は、ルールの側で確かめる
import { DIRS, type Plan } from './engine';
import { ABILITY_IDS, FUSION_IDS, type Ability, type Fusion } from './skills';

const int = (v: unknown, lo: number, hi: number): v is number => Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi;

/** cell の -1 は「選んでいない」（ルールの側で、空いているマスから選ぶ） */
export function sanitizePlan(raw: unknown): Plan | null {
  if (!raw || typeof raw !== 'object') return null;
  const p = raw as Record<string, unknown>;
  if (!int(p.cell, -1, 99) || !int(p.aim, 0, DIRS - 1) || !int(p.hours, 0, 9) || !Array.isArray(p.unison)) return null;
  const unison = FUSION_IDS.filter(f => (p.unison as unknown[]).slice(0, 16).includes(f)) as Fusion[];
  return { cell: p.cell, aim: p.aim, hours: p.hours, unison };
}

export const sanitizeAbility = (raw: unknown): Ability | null => ABILITY_IDS.find(a => a === raw) ?? null;
