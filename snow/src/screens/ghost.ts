// ライフ0の人が太陽（リベンジサン）になる場面と、雪だるまに復活する場面
import { acting, at, G, one, sizeOf, sunSay, world } from '../stage';
import { tagOf } from './players';

const TAUNT = ['まだ終わってないぞ', 'こんどは、こっちの番', '上から失礼', '道づれにしてやる'];
/** 溶けた雪だるまが、太陽になって昇っていく */
export async function turnSun(id: number) {
  const m = G.men[id], p = m.root.position.clone();
  tagOf(id).style.opacity = '0';
  m.root.visible = false;
  sunSay(one(TAUNT), 1400, id);
  await world.ascend(id, p);
  tagOf(id).style.opacity = '';
}
/** 太陽から降りてきて、ライフ n の雪だるまに戻る */
export async function comeback(id: number, cell: number, n = 1) {
  const m = G.men[id], to = at(cell); if (!world.ghosts[id].root.visible) world.ghost(id, G.st.dir + 12, 1, 0, 1); await world.descend(id, to);
  m.root.position.copy(to); m.k = sizeOf(id, n); m.flat = true; m.root.visible = true; m.rest(); await acting(m, () => m.refreeze(sizeOf(id, n)));
}
