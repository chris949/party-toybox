// 親のページ（部屋の画面）とのやり取りの形。中身は main.ts の先頭を参照
import type { Plan } from '../../src/modes/snow/engine';
import type { Ability } from '../../src/modes/snow/skills';
import type { SnowView } from '../../src/modes/snow/view';

export type FromParent = { t: 'init'; host: boolean; volume: number } | { t: 'sound'; volume: number } | { t: 'state'; view: SnowView };
export type ToParent =
  | { t: 'ready' } | { t: 'plan'; seq: number; plan: Plan } | { t: 'take'; seq: number; ability: Ability } | { t: 'seen'; seq: number } | { t: 'lobby' };
export const toParent = (m: ToParent) => window.parent.postMessage(m, location.origin);
