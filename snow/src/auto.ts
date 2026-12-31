// 3Dの広場を出せない端末で、画面の代わりに返す答え。ほかの人を待たせないように、すぐ返す
import { DIRS } from '../../src/modes/snow/engine';
import { cardsLeft } from '../../src/modes/snow/rules';
import type { SnowView } from '../../src/modes/snow/view';
import type { ToParent } from './link';

export function autoAnswer(v: SnowView, random: () => number): ToParent | null {
  if (v.phase === 'show') return { t: 'seen', seq: v.seq };
  // マスは -1（ホストが、空いているマスからくじで決める）
  if (v.phase === 'plan') return v.myPlan ? null : { t: 'plan', seq: v.seq, plan: { cell: -1, aim: Math.floor(random() * DIRS), hours: 2, unison: [] } };
  if (v.phase !== 'draft' || !v.draft || v.draft.order[v.draft.took.length] !== v.mySeat) return null;
  const left = cardsLeft(v.draft);
  return { t: 'take', seq: v.seq, ability: left[Math.floor(random() * left.length)] };
}
