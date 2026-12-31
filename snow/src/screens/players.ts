// 左のプレーヤー一覧（ライフ・取ったスキル）と、押すと開くメニュー。ユニゾンの発動は、自分のメニューからだけできる
import { ABILITIES, FUSIONS, type Fusion } from '../../../src/modes/snow/skills';
import { describe, field, MAX_SIZE, type State } from '../../../src/modes/snow/engine';
import { sfx } from '../sfx';
import { $, G, ME, name, world } from '../stage';
import { COLORS } from '../three/snowman';
import { rowsOf, unisonsOf, type Row } from '../../../src/modes/snow/view';

const tags: HTMLElement[] = [];
let open: number | null = null, onArm: (() => void) | null = null;
/** 予約が変わったときに呼ぶもの（計画の画面が、ボタンの見た目をそろえるために使う） */
export const whenArmed = (f: (() => void) | null) => { onArm = f; };
export const tagOf = (id: number) => tags[id];
/** 頭の上の名札は、名前だけ */
export function makeTags(st: State) {
  $('tags').replaceChildren();
  tags.length = 0;
  for (const m of st.men) {
    const t = document.createElement('div');
    t.className = 'tag' + (m.id === ME ? ' me' : '');
    t.textContent = m.name;
    $('tags').append(t);
    tags.push(t);
  }
}

const pips = (n: number) => (n ? Array.from({ length: MAX_SIZE }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('') : '<em>☀️ 太陽</em>');
function row(p: Row, can: boolean) {
  const mine = p.id === ME, list = [...p.unisons, ...p.skills];
  const chip = (a: (typeof list)[number]) => `<span class="${a in FUSIONS ? 'u' : (p.spent as string[]).includes(a) ? 'off' : ''}">${describe(a).icon}${mine ? `<b> ${describe(a).name}</b>` : ''}</span>`;
  const skills = mine && !list.length ? '<span class="none">スキルはまだない</span>' : list.map(chip).join('');
  return `<button type="button" class="pl${mine ? ' me' : ''}${can ? ' can' : ''}${p.size ? '' : ' sun'}" data-id="${p.id}" style="--c:${COLORS[p.id]}" aria-expanded="${open === p.id}">
    <span class="who">${p.name}${p.aimed ? ' 🎯' : ''}</span><span class="life" aria-label="ライフ${p.size}">${pips(p.size)}</span><span class="sk">${skills}</span>${can ? '<span class="uni">⚡ ユニゾン可能</span>' : ''}</button>`;
}
/** 一覧・全体に効いているスキル・広場への反映を、状態に合わせる */
export function refresh(s: State) {
  const can = unisonsOf(s, ME).some(u => u.state === 'ready');
  // 自分を一番上に出す（席の番号は、試合ごとにくじで決まるため）
  $('players').innerHTML = rowsOf(s).sort((a, b) => +(b.id === ME) - +(a.id === ME)).map(p => row(p, p.id === ME && can)).join('');
  s.men.forEach((m, i) => { G.men[i].wear(m); });
  $('fields').innerHTML = s.fields.map(f => `<span class="${ABILITIES[f.kind].kind === 'field' ? 'town' : ''}">${ABILITIES[f.kind].icon} <b>${f.kind === 'twin' && f.big ? FUSIONS.trio.name : ABILITIES[f.kind].name} </b>あと${f.left}</span>`).join('');
  world.iceTo = field(s, 'ice') ? 1 : 0;
  world.heatTo = field(s, 'summer') ? 0.34 : 0;
  if (open != null) menu(s);
}
/** 「このままだと助かる／溶ける」の印。名札と一覧の両方に付ける */
export function mark(id: number, s: 'hot' | 'cool' | null) {
  for (const e of [tags[id], $('players').querySelector<HTMLElement>(`[data-id="${id}"]`)])
    if (e) { if (s) e.dataset.s = s; else delete e.dataset.s; }
}
/** まだ決めていない人の印（計画のあいだだけ）と、自分が終わったあとの「だれを待っているか」 */
export function waitNote() {
  const v = G.view!, mine = G.mode === 'wait', who = v.waiting.filter(id => id !== ME), e = $('wait');
  $('players').querySelectorAll<HTMLElement>('.pl').forEach(b => b.classList.toggle('think', v.phase === 'plan' && v.waiting.includes(Number(b.dataset.id))));
  e.hidden = !mine || !who.length;
  if (!e.hidden) e.textContent = `${who.map(id => name(id)).join('・')}を待っています…`;
}
export const marked = (id: number) => tags[id].dataset.s;
export function life(id: number, n: number) {
  const e = $('players').querySelector<HTMLElement>(`[data-id="${id}"] .life`);
  if (e) { e.innerHTML = pips(n); e.classList.remove('pop'); void e.offsetWidth; e.classList.add('pop'); }
}

function toggle(f: Fusion) {
  if (G.armed.has(f)) G.armed.delete(f); else G.armed.add(f);
  (G.armed.has(f) ? sfx.freeze : sfx.tap)();
  onArm?.();
  menu(G.st);
}
/** 発動ボタン（メニューと計画の画面で共通） */
export function armButton(f: Fusion) {
  const b = document.createElement('button'), on = G.armed.has(f);
  b.type = 'button';
  b.className = 'arm';
  b.setAttribute('aria-pressed', String(on));
  b.textContent = on ? `⚡ ${FUSIONS[f].name} 予約中 ✕` : `⚡ ユニゾン発動！ ${FUSIONS[f].icon} ${FUSIONS[f].name}`;
  b.onclick = () => toggle(f);
  return b;
}
function menu(s: State) {
  const e = $('menu'), id = open;
  e.hidden = id == null;
  if (id == null) return;
  const p = rowsOf(s)[id], keep = e.scrollTop,
    item = (icon: string, title: string, text: string, cls = '') => `<div class="it ${cls}"><i>${icon}</i><b>${title}</b><span>${text}</span></div>`;
  e.innerHTML = `<header style="--c:${COLORS[id]}"><b>${p.name}</b><span class="life">${pips(p.size)}</span><small>助かった ${p.safe}回</small><button type="button" class="x" aria-label="閉じる">✕</button></header>
    ${p.size ? '' : '<p class="note">リベンジサン：輪の好きな所から、まん中へまっすぐ光を当てる。当てた相手が溶けたら、雪だるまに復活</p>'}<h3>スキル</h3>${p.skills.length ? p.skills.map(a => (p.spent.includes(a) ? item(ABILITIES[a].icon, ABILITIES[a].name, '使いきった', 'none') : item(ABILITIES[a].icon, ABILITIES[a].name + (p.note[a] ? `<small>${p.note[a]}</small>` : ''), ABILITIES[a].text))).join('') : '<p class="note">まだ持っていない。3・5・7ラウンドの前に選べる</p>'}
    ${id === ME ? '<h3>ユニゾン<small>ほかの人には見えない</small></h3><div class="unis"></div>' : p.unisons.length ? `<h3>発動ずみのユニゾン</h3>${p.unisons.map(f => item(FUSIONS[f].icon, FUSIONS[f].name, FUSIONS[f].text, 'used')).join('')}` : ''}`;
  const box = e.querySelector('.unis');
  if (box) for (const u of unisonsOf(s, ME)) {
    const d = FUSIONS[u.id], w = document.createElement('div');
    w.className = `it ${u.state}`;
    const part = (a: typeof d.a | typeof d.b) => `<u class="${u.missing.includes(a) ? 'no' : ''}">${ABILITIES[a].icon} ${ABILITIES[a].name}</u>`,
      now = u.missing.length === 1 && G.cards.includes(u.missing[0]);
    w.innerHTML = `<i>${d.icon}</i><b>${d.name}${u.state === 'used' ? '<small>発動ずみ</small>' : now ? '<small class="now">いま取れる！</small>' : ''}</b><span>${part(d.a)}＋${part(d.b)}<br>${d.text}</span>`;
    if (u.state === 'ready' && G.mode === 'plan') w.append(armButton(u.id)); // 発動できるのは、計画を決めている間だけ
    box.append(w);
  }
  e.querySelector<HTMLButtonElement>('.x')!.onclick = () => openMenu(null);
  e.scrollTop = keep;
}
export function openMenu(id: number | null) {
  open = id;
  $('players').querySelectorAll<HTMLElement>('.pl').forEach(b => b.setAttribute('aria-expanded', String(Number(b.dataset.id) === id)));
  menu(G.st);
  if (id != null) $('menu').scrollTop = 0;
}
$('players').addEventListener(
  'click',
  e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('.pl');
    if (!b) return;
    const id = Number(b.dataset.id);
    sfx.tap();
    openMenu(open === id ? null : id);
  }
);
