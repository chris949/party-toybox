// 結果：順位と、ロビーに戻るボタン（戻せるのはホストだけ）
import { alive, describe, ranking, wrap } from '../../../src/modes/snow/engine';
import { toParent } from '../link';
import { sfx } from '../sfx';
import { $, acting, focus, G, ME, world } from '../stage';
import { COLORS } from '../three/snowman';

export function finale(host: boolean) {
  const st = G.st, left = alive(st).length, r = ranking(st), top = r[0], best = r.filter(m => m.safe === top.safe && m.size === top.size);
  G.mode = 'end';
  document.body.classList.remove('playing');
  $('fields').replaceChildren();
  world.heatTo = 0;
  world.iceTo = 0;
  focus(null);
  world.hideGhosts();
  st.men.filter(m => !m.size).forEach((m, i) => { world.ghost(m.id, wrap(st.dir + 5 + i * 4), 1, 0); });
  sfx.fuse();
  const end = !left ? '全員、太陽になった！ ' : left === 1 && st.round <= st.rounds ? '最後の1体！ ' : '',
    won = best.length > 1 ? best.map(m => m.name).join('と') + 'が同点1位' : top.id === ME ? 'あなたの勝ち！' : top.name + 'の勝ち！';
  const row = (m: typeof top) => `<li class="${m.id === ME ? 'me' : ''}"><s style="background:${COLORS[m.id]}"></s>${m.name}
    <small>${[...m.fused, ...new Set(m.got)].map(a => describe(a).icon).join('')}</small>
    <em>${m.size ? `ライフ ${m.size}` : '☀️ 太陽'}・助かった ${m.safe}回</em></li>`;
  $('panel').innerHTML = `<h1>${end}${won}</h1><ol>${r.map(row).join('')}</ol>
    <button type="button" class="go"${host ? '' : ' disabled'}>${host ? 'ロビーに戻る' : 'ホストがロビーに戻すのを待っています…'}</button>`;
  $('panel').querySelector<HTMLButtonElement>('.go')!.onclick = () => toParent({ t: 'lobby' });
  best.filter(b => b.size).forEach(b => {
    const m = G.men[b.id];
    void acting(m, () => m.hop(m.root.position.clone(), 1.2, 600, Math.PI * 2));
  });
}
