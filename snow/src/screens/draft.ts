// スキルセレクト：ライフの少ない人から1枚ずつ取る。だれが何をそろえたかは、札には出さない（自分のメニューで確かめる）
import { SNOW_CPU_PICK_MS, SNOW_PICK_MS } from '../../../src/core/constants';
import { DRAFT_ROUNDS, has, suns, type State, type Taken } from '../../../src/modes/snow/engine';
import { cardsLeft, type Last } from '../../../src/modes/snow/rules';
import { ABILITIES, ready, type Ability } from '../../../src/modes/snow/skills';
import type { SnowView } from '../../../src/modes/snow/view';
import { toParent } from '../link';
import { sfx } from '../sfx';
import { $, acting, clock, countdown, focus, G, ME, name, one, plant, say, sizeOf, sunSay, world } from '../stage';
import { COLORS } from '../three/snowman';
import { comeback } from './ghost';
import { openMenu, refresh } from './players';

/** 札を並べた箱。出ていないときは null */
let box: HTMLElement | null = null, stop = () => {};
const btn = (a: Ability) => box!.querySelector<HTMLButtonElement>(`[data-a="${a}"]`)!;
const cards = () => box!.querySelectorAll<HTMLButtonElement>('.card');
const taken = (a: Ability, id: number) => { const b = btn(a); b.dataset.by = name(id); b.style.setProperty('--c', COLORS[id]); };

/** 札を出して（出ていれば、そのままで）、いまの番を示す */
export async function openDraft(v: SnowView, end: number) {
  const d = v.draft!, st = v.game, panel = $('panel');
  G.mode = 'draft';
  G.cards = cardsLeft(d);
  if (!box) {
    focus(null);
    panel.className = 'wide';
    say(st.round === DRAFT_ROUNDS[0] ? 'スキルセレクト！ ライフの少ない人から' : 'スキルセレクト！', 1500);
    const who = d.order.map((id, i) => `<span data-id="${id}" style="--c:${COLORS[id]}">${name(id)}${i === d.order.length - 1 ? '・ラスト' : ''}</span>`);
    const card = (a: Ability, i: number) => `<button type="button" class="card" disabled data-a="${a}" data-k="${ABILITIES[a].kind}" style="--i:${i}">
      <i>${ABILITIES[a].icon}</i><strong>${ABILITIES[a].name}</strong><p>${ABILITIES[a].text}</p></button>`;
    panel.innerHTML = `<div class="time"><i></i></div>
      <div class="order"><b>スキルセレクト</b>${who.join('')}<button type="button" class="link">ユニゾン表</button></div>
      <div class="cards" style="--n:${d.cards.length}">${d.cards.map(card).join('')}</div>`;
    box = panel.querySelector<HTMLElement>('.cards')!;
    panel.querySelector<HTMLButtonElement>('.link')!.onclick = () => { sfx.tap(); openMenu(ME); };
    d.took.forEach(t => taken(t.ability, t.seat));
    d.cards.forEach((_, i) => { void clock.wait(i * 70).then(sfx.deal); });
    await clock.wait(750);
  }
  turn(v, end);
}

/** いま選ぶ番の人を示す。自分の番なら、札を押せるようにする */
function turn(v: SnowView, end: number) {
  const d = v.draft!, id = d.order[d.took.length], panel = $('panel'), left = G.cards.length;
  panel.querySelectorAll<HTMLElement>('.order span').forEach(e => {
    const seat = Number(e.dataset.id);
    e.classList.toggle('now', seat === id);
    e.classList.toggle('done', d.took.some(t => t.seat === seat));
  });
  const bar = panel.querySelector<HTMLElement>('.time i')!;
  bar.style.transform = '';
  if (id === ME && left === 1) say('あなたは、残った1枚！', 1500);
  if (left === 1 || (id !== ME && v.left < SNOW_CPU_PICK_MS)) return; // 残り1枚のときと CPU の番は、待つだけで進む
  stop = countdown(bar, end, SNOW_PICK_MS, () => { /* 時間切れの札は、ホストが決める */ });
  if (id !== ME) return;
  say(!v.game.men[ME].size ? '太陽でも選べる！ スノーチャージなら、すぐ復活' : 'あなたの番！ 1枚えらぼう', 2000);
  box!.classList.add('my');
  cards().forEach(b => { b.disabled = !!b.dataset.by; });
  box!.onclick = e => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('.card');
    if (!b || b.disabled) return;
    lock();
    b.classList.add('look');
    toParent({ t: 'take', seq: v.seq, ability: b.dataset.a as Ability });
  };
}
function lock() { stop(); box!.onclick = null; box!.classList.remove('my'); cards().forEach(b => { b.disabled = true; }); }

/** だれかが1枚取った（G.view は、取ったあとの状態） */
export async function showTake(last: Extract<Last, { t: 'take' }>) {
  const { id, ability } = last.taken;
  if (box) {
    lock();
    // 自分が押した札は、もう光らせてある。ほかの人の分は、少し迷ってから取ったように見せる
    if (id !== ME) {
      const maybe = G.cards.filter(c => c !== ability);
      if (maybe.length) { btn(one(maybe)).classList.add('look'); await clock.wait(330); }
      cards().forEach(b => b.classList.remove('look'));
      btn(ability).classList.add('look');
      await clock.wait(330);
    }
    cards().forEach(b => b.classList.remove('look'));
    taken(ability, id);
    btn(ability).classList.add('fresh');
    $('panel').querySelector(`.order [data-id="${id}"]`)!.classList.add('done');
  }
  sfx.take();
  G.cards = G.cards.filter(c => c !== ability);
  G.st = G.view!.game;
  await clock.wait(260);
  await gained(last.before, last.taken);
  if (box) btn(ability).classList.remove('fresh');
  if (G.view!.phase !== 'draft') await clock.wait(400);
}
export function closeDraft() {
  if (!box) return;
  lock();
  box = null;
  G.cards = [];
  G.mode = 'show';
  $('panel').className = '';
  $('panel').replaceChildren();
  openMenu(null);
}

/** スキルを取った瞬間の演出 */
async function gained(before: State, { id, as, inside, from, trees, built }: Taken) {
  const st = G.st, m = G.men[id], grew = st.men[id].size > before.men[id].size, sun = !st.men[id].size;
  say(`${name(id)}：${ABILITIES[as].icon} ${ABILITIES[as].name}`, 1100);
  // ミステリーギフト・コピーキャット：中身を1つずつ明かす
  if (inside.length) { sfx.whirl(); await clock.wait(800); }
  for (const a of inside) { sfx.take(); say(from == null ? `🎁 → ${ABILITIES[a].icon} ${ABILITIES[a].name}！` : has(before.men[from], a) ? `🐱 ${name(from)}の ${ABILITIES[a].icon} ${ABILITIES[a].name}を、まねた！` : `🐱 まねるものがない… ${ABILITIES[a].icon} ${ABILITIES[a].name}`, 1200); await clock.wait(950); }
  const k = sizeOf(id, st.men[id].size);
  if (grew && !before.men[id].size) await comeback(id, st.men[id].cell, st.men[id].size); else if (!sun && (grew || Math.abs(k - m.k) > 0.001)) await acting(m, () => m.grow(k));
  refresh(st); if (!grew && !sun) await acting(m, () => m.hop(m.root.position.clone(), 0.55, 300));
  // そろったことは、本人にだけ知らせる
  if (id === ME && ready(st.men[ME]).length > ready(before.men[ME]).length) {
    sfx.freeze(); say('ユニゾンがそろった！ 次の計画で発動できる', 1700); await clock.wait(900);
  }
  plant(st);
  if (built.length) { world.town(st.town); await Promise.all(built.map(b => world.sprout(b))); }
  if (trees.length) await Promise.all(trees.map(async (t, i) => { await clock.wait(i * 160); await world.growTree(t); }));
  if (suns(st).length > suns(before).length) { await world.setSuns(st.bro); sunSay('兄貴、来たぜ！', 1300); await clock.wait(350); }
  for (const a of [as, ...inside]) if (a === 'summer' || a === 'beam' || a === 'glare') {
    world.mood('burn');
    sunSay(a === 'glare' ? '1位のやつ、見てるぜ' : a === 'beam' ? '建物ごと、いくぜ' : 'もっと熱くしてやる');
    sfx.rumble();
    await clock.wait(620);
    world.mood('cool');
  }
}
