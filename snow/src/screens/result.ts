// 結果：表彰式（3位 → 2位 → 1位 の順に、お立ち台へ）のあと、順位の一覧と、ロビーに戻るボタン（戻せるのはホストだけ）
import { alive, describe, MAX_SIZE, places, wrap, type State } from '../../../src/modes/snow/engine';
import { outCubic } from '../clock';
import { toParent } from '../link';
import { hush, sfx } from '../sfx';
import { $, acting, clock, focus, G, ME, say, shake, sizeK, world } from '../stage';
import { arrange, drop, makeCrown, Podium } from '../three/podium';
import { COLORS } from '../three/snowman';

type Place = ReturnType<typeof places>[number];
const names = (list: Place[]) => list.map(p => p.man.name).join(list.length > 2 ? '・' : 'と');
const FLOAT = 0.72; // 太陽の人が、足元から浮く高さ

/** quick：つなぎ直した人には、式を飛ばして、終わったあとの形だけを見せる */
export async function finale(host: boolean, quick: boolean) {
  const list = places(G.st);
  G.mode = 'end';
  document.body.classList.remove('playing');
  document.body.classList.add('end');
  $('fields').replaceChildren();
  $('panel').replaceChildren();
  world.heatTo = 0;
  world.iceTo = 0;
  if (quick) { clock.skip = true; hush(true); }
  try { await ceremony(list); } catch (e) { console.warn('表彰式を最後まで見せられませんでした', e); void world.dim(1); } // 結果とロビーに戻るボタンは、必ず出す
  if (quick) { clock.skip = document.hidden; hush(document.hidden); }
  champion(list);
  board(list, G.st, host);
}

/** 名前で呼んで、台に上げる */
async function ceremony(list: Place[]) {
  const st = G.st, on = list.filter(p => p.rank <= 3), off = list.filter(p => p.rank > 3), stands = arrange(on.map(p => p.rank)),
    podium = new Podium(stands, clock), half = Math.max(...stands.map(s => s.x)) + stands[0].wide / 2;
  world.hideGhosts();
  world.scene.add(podium.root);
  focus(null);
  world.marks(null);
  world.lookTo.set(0, 1.15, 0);
  world.tiltTo = 0.46;
  world.zoomTo = 1.45;
  world.yawTo = 0;
  sfx.gong();
  say('試合終了！ 結果発表', 1700);

  // 待つ場所：3位までの人は台の前に、席の順で並ぶ（並びで順位が分からないように）。4位以下は、台の両わき
  const spot = new Map<number, [number, number]>();
  [...on].sort((a, b) => a.man.id - b.man.id).forEach((p, i) => spot.set(p.man.id, [(i - (on.length - 1) / 2) * 0.95, 1.75]));
  off.forEach((p, i) => spot.set(p.man.id, [(i % 2 ? -1 : 1) * (half + 0.55 + Math.floor(i / 2) * 0.8), 0.75]));
  /** 雪だるまは跳ねて、太陽の人は弧を描いて、移る */
  const go = async (id: number, x: number, y: number, z: number, high: number, ms: number, spin = 0) => {
    const to = podium.spot(x, y, z), m = G.men[id];
    if (st.men[id].size) return acting(m, () => m.hop(to, high, ms, spin));
    const g = world.ghosts[id].root, from = g.position.clone(), end = to.clone().setY(to.y + FLOAT);
    sfx.whoosh();
    await clock.tween(ms, v => { g.position.lerpVectors(from, end, v); g.position.y += Math.sin(v * Math.PI) * high; });
  };
  // 太陽の人は、輪の外から降りてくる。光の帯は当てない
  for (const p of list) if (!p.man.size) { G.men[p.man.id].root.visible = false; world.ghost(p.man.id, wrap(p.man.id * 5), 0.8, 0, 1); }
  // 台の上で見やすいように、溶けて小さくなった雪だるまも、元の大きさに戻す
  const back = Promise.all(on.filter(p => p.man.size).map(p => {
    const m = G.men[p.man.id], a = m.k, b = sizeK(MAX_SIZE);
    return clock.tween(500, v => { m.k = a + (b - a) * v; }, outCubic);
  }));
  const sun = world.dir, near = Math.round(sun / 24) * 24; // 太陽は、台の右前から照らす所へ
  await Promise.all([
    back, world.sinkTown(), world.setSuns([], true), clock.tween(900, v => { world.setDir(sun + (near - sun) * v); }, outCubic).then(() => world.leaveSun()),
    ...list.map(async (p, i) => { await clock.wait(250 + i * 70); const [x, z] = spot.get(p.man.id)!; await go(p.man.id, x, 0.037, z, 1.1, 620); }),
  ]);
  sfx.rumble();
  shake(0.3);
  await podium.rise();

  for (const rank of [3, 2, 1]) {
    const now = on.map((p, i) => ({ ...p, s: stands[i] })).filter(p => p.rank === rank);
    if (!now.length) continue;
    const top = rank === 1;
    if (top) say('そして、優勝は……', 1500);
    sfx.drum(top ? 1.5 : 0.7);
    await Promise.all([world.dim(top ? 0.42 : 0.7), clock.wait(top ? 1500 : 700)]);
    void podium.light(rank);
    await Promise.all(now.map(p => go(p.man.id, p.s.x, p.s.top, 0, top ? 2.1 : 1.5, top ? 820 : 600, top ? Math.PI * 4 : 0)));
    if (top) { sfx.fanfare(); shake(0.45); } else { sfx.up(); say(`${rank}位　${names(now)}`, 1500); }
    if (!top) { await clock.wait(900); void podium.light(rank, false); continue; } // 光は、いま呼ばれた人だけに
    void world.dim(1);
    champion(list);
    if (world.shakeScale) void podium.confetti();
    await Promise.all(now.map(p => {
      const crown = makeCrown(), high = p.s.top + (p.man.size ? 1.3 : FLOAT + 0.82);
      world.tall.set(p.man.id, p.man.size ? 0.42 : 0.5);
      world.scene.add(crown);
      return drop(clock, crown, podium.spot(p.s.x, high, 0));
    }));
    void cheer(now.map(p => p.man.id), list.filter(p => p.rank !== 1).map(p => p.man.id));
  }
  await clock.wait(500);
}

/** 1位は台の上で喜び、ほかの人はその場で小さく跳ねる。何度かくり返したら、落ち着く */
async function cheer(win: number[], others: number[]) {
  const jump = (id: number, high: number, ms: number) => {
    const m = G.men[id];
    return G.st.men[id].size ? acting(m, () => m.hop(m.root.position.clone(), high, ms)) : Promise.resolve();
  };
  for (let i = 0; i < 4; i++) {
    void Promise.all(others.map(async (id, k) => { await clock.wait(k * 120); await jump(id, 0.22, 300); }));
    await Promise.all(win.map(id => { G.men[id].mood('calm'); return jump(id, 0.3, 380); }));
    await clock.wait(900);
  }
}

/** 画面の上に出たままにする、優勝者の名前 */
function champion(list: Place[]) {
  const won = list.filter(p => p.rank === 1), e = $('champ');
  if (!e.hidden) return;
  e.className = won.length > 2 ? 'many' : '';
  e.innerHTML = `<small>👑 ${won.length > 2 ? `${won.length}人が同点で優勝` : won.length > 1 ? '同点で優勝' : '優勝'}</small><b>${names(won)}</b>`;
  e.hidden = false;
}

const MEDAL = ['🥇', '🥈', '🥉'];
function board(list: Place[], st: State, host: boolean) {
  const left = alive(st).length, mine = list.find(p => p.man.id === ME),
    end = !left ? '全員、太陽になった！' : left === 1 && st.round <= st.rounds ? '最後の1体まで残った！' : '',
    you = G.view!.mySeat < 0 || !mine ? '結果' : mine.rank === 1 ? 'あなたの勝ち！' : `あなたは${mine.rank}位`;
  const row = ({ man: m, rank }: Place) => `<li class="${m.id === ME ? 'me' : ''}"><b>${MEDAL[rank - 1] ?? `${rank}位`}</b><s style="background:${COLORS[m.id]}"></s><span>${m.name}
    <small>${[...m.fused, ...new Set(m.got)].map(a => describe(a).icon).join('')}</small></span>
    <em>${m.size ? `ライフ ${m.size}` : '☀️ 太陽'}<br>助かった ${m.safe}回</em></li>`;
  const p = $('panel');
  p.className = 'rank';
  p.innerHTML = `<h1>${you}</h1>${end ? `<p class="note">${end}</p>` : ''}<ol>${list.map(row).join('')}</ol>
    <button type="button" class="go"${host ? '' : ' disabled'}>${host ? 'ロビーに戻る' : 'ホストがロビーに戻すのを待っています…'}</button>`;
  p.querySelector<HTMLButtonElement>('.go')!.onclick = () => toParent({ t: 'lobby' });
}
