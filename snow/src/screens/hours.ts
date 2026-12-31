// 進む時間の見せ場：全員の頭の上で数字が回って止まり、真ん中に飛び込んで合計になる。太陽が進む間は、経過時間を数える
import { inCubic, inOut } from '../clock';
import { sfx } from '../sfx';
import { $, clock, G, shake, spread, world } from '../stage';
import { COLORS } from '../three/snowman';

let num: HTMLElement, unit: HTMLElement, ring: HTMLElement, whole = 0;
const pop = (e: HTMLElement, cls: string) => { e.classList.remove(cls); void e.offsetWidth; e.classList.add(cls); };
/** pace は、合計では何倍に数えるか（ダブルカウント） */
export async function rollHours(hours: number[], from: number, pace: number[]) {
  const box = $('hours');
  whole = hours.reduce((n, h, i) => n + h * pace[i], 0);
  box.innerHTML = '<div class="sum"><div class="ring"><b>0</b><small>時間</small></div><p></p></div>';
  box.className = 'on';
  const sum = box.querySelector<HTMLElement>('.sum')!, eq = box.querySelector<HTMLElement>('p')!;
  num = box.querySelector('b')!;
  unit = box.querySelector('small')!;
  ring = box.querySelector('.ring')!;
  const dice = hours.map((_, i) => { const d = document.createElement('div'); d.className = pace[i] > 1 ? 'die twice' : 'die'; d.style.setProperty('--c', COLORS[i]); d.innerHTML = '<b>?</b>'; box.append(d); return d; }),
    all = () => spread(
      hours.map((_, i) => { const m = G.men[i]; if (!G.st.men[i].size) { /* 太陽になった人は、まだ居場所を明かさないので、一覧から出す */ const r = $('players').querySelector(`[data-id="${i}"]`)!.getBoundingClientRect(); return innerWidth < 600 ? { x: r.left + r.width / 2, y: r.bottom + 30 } : { x: r.right + 38, y: r.top + r.height / 2 }; } const p = m.root.position.clone(); p.y += m.flat ? 0.75 : 1.28 * m.k + 0.42; const q = world.screen(p); return { x: q.x, y: q.y }; }),
      innerWidth < 600 ? 50 : 64, innerWidth < 600 ? 50 : 64
    ),
    put = (d: HTMLElement, x: number, y: number, s = 1, r = 0) => {
      d.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${s}) rotate(${r}deg)`;
    };
  // 1. 頭の上で回り、左の人から順に止まる
  const T = 480 + hours.length * 170, done = new Set<number>(); let beat = -1;
  await clock.tween(
    T,
    v => {
      const t = v * T, b = Math.floor(t / 60);
      const at = all();
      dice.forEach((d, i) => { const p = at[i], stop = 480 + i * 170; if (t < stop) { if (b !== beat) d.firstElementChild!.textContent = String(1 + (b * 2 + i) % 3); put(d, p.x, p.y, Math.min(1, t / 160), Math.sin(t * 0.03 + i) * 12); } else { if (!done.has(i)) { done.add(i); d.firstElementChild!.textContent = String(hours[i]); d.classList.add('set'); sfx.stop(i); } put(d, p.x, p.y, 1 + Math.max(0, 1 - (t - stop) / 160) * 0.55); } });
      if (b !== beat && done.size < dice.length) sfx.rattle(b);
      beat = b;
    }
  );
  dice.forEach((d, i) => { d.classList.add('set'); d.firstElementChild!.textContent = String(hours[i]); }); await clock.wait(340);
  // 2. 1つずつ真ん中へ飛び込み、足し算になる
  sum.classList.add('show');
  await clock.wait(160);
  const c = ring.getBoundingClientRect(), cx = c.left + c.width / 2, cy = c.top + c.height / 2;
  let acc = 0;
  for (let i = 0; i < dice.length; i++) {
    const a = all()[i];
    await clock.tween(
      230, v => put(dice[i], a.x + (cx - a.x) * v, a.y + (cy - a.y) * v - Math.sin(v * Math.PI) * 46, 1.1 - 0.35 * v, v * 200), inCubic
    );
    dice[i].remove();
    acc += hours[i] * pace[i];
    num.textContent = String(acc);
    pop(ring, 'hit');
    sfx.add(i);
    eq.insertAdjacentHTML('beforeend', `${i ? '<i>＋</i>' : ''}<span style="--c:${COLORS[i]}">${hours[i]}${pace[i] > 1 ? `×${pace[i]}` : ''}</span>`);
    await clock.wait(70);
  }
  // 3. 合計が決まる。ゴールに旗が立つ
  await clock.wait(180);
  num.textContent = String(whole);
  unit.textContent = '時間 すすむ！';
  pop(ring, 'slam');
  sfx.slam();
  shake(0.4);
  world.goal(from, whole);
  await clock.wait(900);
  // 4. 右上に退いて、経過を数える係になる
  sum.classList.add('side'); countHours(0); await clock.tween(320, () => {}, inOut);
}
let shown = -1;
export function countHours(done: number) {
  const n = Math.floor(done + 0.001);
  ring.style.setProperty('--p', String(whole ? done / whole : 1));
  if (n !== shown) { shown = n; num.textContent = String(n); unit.textContent = `/ ${whole}時間`; }
}
export async function endHours() {
  shown = -1;
  num.textContent = String(whole);
  unit.textContent = '時間 到着！';
  pop(ring, 'hit');
  await clock.wait(380);
  $('hours').className = '';
  world.goal(0, 0);
}
