// 1ラウンドの演出：ユニゾン → 跳ぶ → 時間の合計 → 太陽 → スキル → 判定 → 崩れる。engine.ts が並べた出来事を、順に見せるだけ
import * as THREE from 'three';
import { ABILITIES } from '../../../src/modes/snow/skills';
import { inOut, outCubic } from '../clock';
import { alive, applyStep, field, glared, has, judge, paceOf, suns, type Fall, type Gain, type Outcome, type Shove, type State, type Step } from '../../../src/modes/snow/engine';
import type { Last } from '../../../src/modes/snow/rules';
import { TUNE } from '../../../src/modes/snow/tune';
import { sfx } from '../sfx';
import { acting, at, busy, clock, focus, G, inside, name, one, plant, props, rnd, say, shade, shake, sizeOf, sunSay, world } from '../stage';
import type { Snowman } from '../three/snowman';
import { comeback, turnSun } from './ghost';
import { countHours, endHours, rollHours } from './hours';
import { life, mark, marked, refresh, tagOf } from './players';
import { look } from './plan';
import { ignited } from './unison';

const FALL_NAME: Record<Fall, string> = {
  melt: 'とろ〜り', headroll: '頭ぽろり', plank: 'ばたん', burst: 'パンッ', balloon: 'ぷしゅ〜', slide: 'ずるっ', hatonly: '帽子だけ', spin: 'くるくる',
};
const SHAKE: Partial<Record<Fall, [number, number]>> = { plank: [1090, 0.55], burst: [900, 0.6], headroll: [590, 0.35], slide: [1050, 0.35] },
  SUN_BURN = ['焼けろォ！', 'アチチの時間だ', 'ジュワッといくぜ', '溶けちまいな！'];

const PUSH: Record<Shove, (by: string, id: string) => string> = {
  sumo: by => `${by}のタックル！`, billiard: (by, id) => `${by}のビリヤード！ ${id}が吹っとぶ！`, bomb: (_, id) => `${id}が吹っとんだ！`, chain: (_, id) => `${id}が吹っとんだ！`,
  bound: (by, id) => `🦔 ${by}が、${id}をはね返した！`, ram: (_, id) => `${id}が、建物に押し出された！`,
};
/** last の出来事を、起きる前の盤面から順に見せる。state は、終わったあとの盤面 */
export async function replay(last: Extract<Last, { t: 'round' }>, state: State) {
  const st = G.st = last.before, live = structuredClone(st), men = G.men, { steps, cells, hours } = last;
  G.mode = 'show';
  world.marks(null);
  world.goal(0, 0);
  {
    const a = look.ahead, g = world.broGain;
    await clock.tween(a > 0.01 ? 420 : 160, v => { world.broGain = g + (1 - g) * v; world.setDir(st.dir + a * (1 - v)); }, inOut);
    look.ahead = 0;
  }
  for (const s of steps)
    if (s.t === 'unison') { const before = structuredClone(live); applyStep(live, s); await ignited(before, live, s); }
  // いっせいに跳ぶ
  for (const m of alive(live)) m.cell = cells[m.id];
  await Promise.all(alive(live).map(async ({ id: i }) => {
    const m = men[i], same = alive(live).filter(o => o.id < i && cells[o.id] === cells[i]).length; // 同じマスを選んだ人は、少しずらして立たせる
    await clock.wait(i * 70);
    await acting(m, () => m.hop(at(cells[i]).add(new THREE.Vector3(same * 0.16, 0, same * 0.1))));
  }));
  const settle = () => alive(live).forEach(({ id, cell }) => { if (!busy.has(men[id])) men[id].root.position.copy(at(cell)); });
  /** 太陽が全部止まったあとは、名札の色で「このままだと助かる／溶ける」を見せ続ける */
  let stopped = false;
  const heat = () => {
    if (!stopped) return;
    const who = glared(live);
    alive(live).forEach(m => { const i = m.id, s = judge(shade, live, m, who).safe ? 'cool' : 'hot'; if (marked(i) !== s) { mark(i, s); men[i].mood(s === 'hot' ? 'panic' : 'normal'); } });
  };
  /** 弟やリベンジサンが、まだ後に控えているか */
  const more = (i: number) => steps.slice(i + 1).some(q => q.t === 'bro' || q.t === 'ghost');
  const after: Step[] = []; let out: Outcome[] = [];
  for (const [i, s] of steps.entries()) {
   
    if (s.t === 'unison') continue;
    if (s.t === 'judge') { out = s.out; await burn(out); applyStep(live, s); continue; } if (out.length) { after.push(s); continue; }
    if (s.t === 'sun') {
      settle();
      await sunRun(s.from, s.total, hours, live.men.map(paceOf));
      if (s.total % TUNE.luckyBy === 0 && alive(live).some(m => has(m, 'lucky'))) { say(`🎰 合計${s.total}は、${TUNE.luckyBy}の倍数！ ラッキーナンバー！`, 1500); sfx.up(); await clock.wait(700); }
      applyStep(live, s);
      stopped = !more(i);
      heat();
      await clock.wait(stopped ? 380 : 60);
      continue;
    }
    await show(s, live);
    applyStep(live, s);
    if ((s.t === 'bro' || s.t === 'ghost') && !more(i)) stopped = true;
    settle();
    heat();
    if (stopped) await clock.wait(260);
  }
  G.st = state;
  for (const s of after) if (s.t === 'back') await show(s, live); world.hideGhosts();
  for (const s of after) if (s.t !== 'back') await show(s, live);
  men.forEach((m, i) => { mark(i, null); m.mood('normal'); }); plant(state); refresh(state); focus(null); await clock.wait(380);
}
async function sunRun(from: number, total: number, hours: number[], paces: number[]) {
  await rollHours(hours, from, paces); world.mood('march'); const pace = Math.min(260, 2500 / Math.max(1, total));
  for (let i = 0; i < total; i++) {
    const rest = total - i;
    sfx.tick(i);
    await clock.tween(
      rest === 1 ? 820 : rest === 2 ? 480 : pace, v => { world.setDir(from + i + v); world.goal(from, total, (i + v) / total); countHours(i + v); },
      rest === 1 ? inOut : undefined
    );
  }
  world.setDir(from + total); world.mood('cool'); sfx.gong(); await endHours();
}
/** 出来事を1つ見せる（live は、起きる前の状態） */
async function show(s: Step, live: State) {
  const men = G.men;
  switch (s.t) {
    case 'bro': {
      say(s.from.length > 1 ? '弟たちが、気まぐれに走りだした！' : '弟が、気まぐれに走りだした！', 1700); world.mood('march'); sfx.whirl(); let tick = -1;
      await clock.tween(
        2100,
        v => {
          world.bros = s.from.map((d, i) => d + s.move[i] * v);
          world.setDir(world.dir);
          const n = Math.floor(s.move[0] * v);
          if (n !== tick) { tick = n; sfx.tick(n % 12); }
        },
        outCubic
      );
      world.bros = [...s.to];
      world.setDir(world.dir);
      world.mood('cool');
      sfx.gong();
      if (s.stack > 1) {
        world.mood('burn');
        world.heatTo = 0.8;
        say(s.stack > 2 ? '3つとも重なった！！ 3ダメージ！' : '太陽が重なった！ 2ダメージ！', 1700);
        sunSay(s.stack > 2 ? '三兄弟アタック！' : '協力プレイだ！', 1500);
        shake(0.85);
        sfx.fuse();
        await clock.wait(1200);
        world.mood('cool');
        world.heatTo = 0.3;
      }
      break;
    }
    case 'ghost': say(s.at.length > 1 ? `リベンジサン ${s.at.length}人、参上！` : `${name(s.at[0].id)}、リベンジサンで参上！`, 1500);
    await world.dive(s.at);
    await clock.wait(450);
    {
      const main = suns(live).map(u => u.dir);
      if (s.at.some(g => main.includes(g.dir) || s.at.some(o => o !== g && o.dir === g.dir))) {
        say('光が重なった！ 帯の中は2ダメージ！', 1500); sfx.fuse(); shake(0.6); await clock.wait(800);
      }
    }
    break;
    case 'back': say(s.size > 1 ? `🐦 フェニックス！ ${name(s.id)}、よみがえる！` : `${name(s.id)}、カムバック！`, 1500); if (s.size > 1) world.ember.burst(at(s.cell), 40, 3.4, 0.06); await comeback(s.id, s.cell, s.size); life(s.id, s.size); break;
    case 'slide': {
      if (s.sled) {
        say(`🛷 ${name(s.id)}、そりで影へ！`, 1000);
        const off = props.ride(men[s.id].root); await acting(men[s.id], () => men[s.id].glide(at(s.to))); off();
        break;
      }
      const mine = field(live, 'ice')?.owner === s.id;
      say(mine ? `${name(s.id)}、影へすべり込んだ！` : `${name(s.id)}、つるっ！`, 900);
      await acting(men[s.id], () => men[s.id].glide(at(s.to)));
      break;
    }
    case 'bounce': sfx.boing();
    world.trauma = 0.4;
    say(s.by == null ? `${name(s.id)}、はじき出された！` : PUSH.bound(name(s.by), name(s.id)), 900);
    await acting(men[s.id], () => men[s.id].hop(at(s.to), 1.7, 600, Math.PI * 2));
    break;
    case 'push': {
      say(PUSH[s.how](name(s.by), name(s.id)), 1000);
      if (s.how === 'sumo' || s.how === 'billiard' || s.how === 'bound') await acting(men[s.by], () => men[s.by].shove(men[s.id].root.position));
      shake(s.far ? 0.7 : 0.45);
      if (s.far) sfx.pop();
      await acting(men[s.id], () => (s.far ? men[s.id].glide(at(s.to), 760) : men[s.id].hop(at(s.to), 0.6, 380, Math.PI * 2)));
      break;
    }
    case 'firm': say(`${name(s.id)}は、びくともしない！`, 1000);
    if (s.how === 'sumo' || s.how === 'billiard') await acting(men[s.by], () => men[s.by].shove(men[s.id].root.position));
    await acting(men[s.id], () => men[s.id].firm());
    break;
    case 'blast': {
      say(s.chain ? `🧨 チェーンリアクション！！` : `💣 ${name(s.by)}の爆弾が、ドカン！`, 1200);
      await props.boom(s.by, at(s.cell));
      break;
    }
    case 'pull': say(`🧲 ${name(s.by)}が、${name(s.id)}を引き寄せた！`, 1000);
    await props.magnet(men[s.by].root.position, men[s.id].root.position);
    await acting(men[s.id], () => men[s.id].glide(at(s.to), 420));
    break;
    case 'pals': say(s.cells.length > 1 ? `🐧 ペンギンパレード！ ${s.cells.length}羽が散らばった！` : `🐧 ${name(s.id)}のとなりに、ペンギン！`, 1100);
    await props.land(s.id, s.cells.map(at));
    break;
    case 'wall': {
      const also = s.saves.filter(i => i !== s.id);
      say(`🧱 ${name(s.id)}の雪の壁！${also.length ? ` ${also.map(name).join('と')}まで守った！` : ''}`, 1500);
      await props.raise(at(live.men[s.id].cell), world.suns[0].root.position);
      await clock.wait(also.length ? 500 : 200);
      break;
    }
    case 'stay': {
      const m = men[s.id], b = world.blockOf(s.block);
      say(`🚪 ${name(s.id)}、建物の中に隠れた！`, 1300);
      await acting(m, () => m.hop(b.position.clone(), 1.5, 460));
      m.root.visible = false; inside.set(s.id, { home: b.position.clone(), back: at(live.men[s.id].cell) });
      await props.gulp(b);
      break;
    }
    case 'walk': say(`ホームガード！ 建物が${name(s.owner)}をかばう！`, 1300);
    await world.hopBlock(s.block, s.to, 1.7);
    if (s.ram) { world.trauma = 0.9; sfx.pop(); } break;
    case 'nudge': say(`${name(s.id)}のタイムハック！ ${s.by > 0 ? '1時間すすむ' : '1時間もどる'}`, 1400);
    world.mood('march');
    sfx.charge();
    { const d = live.dir; await clock.tween(700, v => world.setDir(d + s.by * v), inOut); } world.mood('cool');
    sfx.gong();
    sunSay('おい、押すな！', 1100);
    break;
    case 'move': say('タウンシャッフル！！', 1500);
    await Promise.all(s.to.map(async (q, i) => { await clock.wait(i * 90); await world.hopBlock(q.block, q.cell, 2.2 + rnd(), 700); }));
    await clock.wait(120);
    break;
    case 'beam': {
      focus(world.blockAt(s.block), 1.12);
      world.mood('burn');
      sunSay('消えな', 900);
      say('メルトビーム！', 1300);
      world.heatTo = 0.8;
      await world.beam(s.block);
      world.mood('cool');
      world.heatTo = 0.2;
      focus(null);
      break;
    }
    case 'swap': {
      const a = men[s.id], b = men[s.with];
      say(`シャドウスワップ！ ${name(s.id)} ⇄ ${name(s.with)}`, 1300);
      sfx.whirl();
      await Promise.all([acting(a, () => a.hop(at(live.men[s.with].cell), 1.9, 720, Math.PI * 4)), acting(b, () => b.hop(at(live.men[s.id].cell), 1.0, 720, -Math.PI * 4))]);
      break;
    }
    case 'rebuild': await world.rebuild(s.block); break;
    case 'over': say(`${ABILITIES[s.kind].name}、おわり`, 1000);
    if (s.kind === 'twin') await world.setSuns([]);
    refresh(G.st);
    await clock.wait(240);
    break;
    case 'rehat': say(`${name(s.id)}の帽子が戻った！`, 1000);
    men[s.id].wear(G.st.men[s.id]);
    await acting(men[s.id], () => men[s.id].hop(men[s.id].root.position.clone(), 0.6, 320));
    break;
    default:
  }
}
const WHY: Record<Gain, string> = {
  build: 'ビルドアップ',
  cold: 'ディープフリーズ', igloo: 'アイスドーム', tree: 'ギガツリーの恵み', lucky: 'ラッキーナンバー', roller: 'ハイローラー', drain: 'ヒートドレイン', steal: '横取り',
};
/** 判定。太陽が本気を出し、日なたの人から順に崩れる */
async function burn(all: Outcome[]) {
  // はね返った光で溶ける人（mirror）は、ミラーコートの持ち主が溶けたあとに見せる
  const out = all.filter(o => o.before), men = G.men, first = out.filter(o => o.mirror == null), hit = first.filter(o => o.fall),
    helped = out.find(o => o.shield != null), warded = first.filter(o => o.ward), saved = (['penguin', 'cloud', 'parasol', 'small'] as const).find(a => out.some(o => o.safe && o.by === a));
  world.mood('burn');
  sfx.rumble();
  if (hit.length || warded.length) { sunSay(one(SUN_BURN), 1200); sfx.sizzle(); } world.heatTo = 1;
  shake(0.35);
  if (helped) say(`${name(helped.id)}、${name(helped.shield!)}の影で助かった！`, 1700);
  else if (saved) say(`${out.filter(o => o.safe && o.by === saved).map(o => name(o.id)).join('と')}、${ABILITIES[saved].name}でセーフ！`, 1500);
  else if (out.every(o => o.safe)) say('全員、影に入った！', 1500);
  else if (out.every(o => !o.safe)) say('全員、日なた！！', 1500);
  await Promise.all(out.map(o => { const m = men[o.id]; if (!o.safe) for (let i = 0; i < 3; i++) void clock.wait(i * 220).then(() => { world.smoke.burst(m.root.position.clone().setY(0.7), 2, 0.7, 0.07); world.ember.burst(m.root.position, 3 * o.power, 1.4, 0.03); }); return acting(m, () => (o.safe ? (m.flat ? clock.wait(500) : m.phew()) : m.sweat(helped ? 1100 : 820))); }));
  await ward(warded);
  const queue = [...hit].sort((a, b) => a.before - b.before), two = queue.length > 3;
  while (queue.length) {
    const g = queue.splice(0, two && queue.length > 1 ? 2 : 1);
    await drop(g);
    for (const o of g) await reflect(o, out.filter(q => q.mirror === o.id));
    await sunrise(g);
  }
  world.mood('cool');
  focus(null);
  world.heatTo = 0.1;
  await Promise.all([props.leave(), ...[...inside.keys()].map(comeOut)]);
  for (const o of out)
    if (o.gains.length) {
      say(o.gains.every(g => g === 'steal') ? `${name(o.id)}、ライフをうばった！` : `${name(o.id)}、${o.gains.map(g => WHY[g]).join('＋')}！ ライフ+${o.gains.length}`, 1200);
      const m = men[o.id];
      await acting(m, () => (m.flat ? m.refreeze(sizeOf(o.id, o.after)) : m.grow(sizeOf(o.id, o.after))));
      life(o.id, o.after);
    }
}
/** 隠れていた人が、建物から飛び出して、元のマスに戻る */
async function comeOut(id: number) {
  const m = G.men[id], { home, back } = inside.get(id)!;
  inside.delete(id); m.root.position.copy(home); m.root.visible = true;
  await acting(m, () => m.hop(back, 1.4, 460));
}
/** 身代わりがあって、日なたでも溶けなかった人 */
async function ward(list: Outcome[]) {
  const men = G.men;
  for (const [why, text] of [['hat', '帽子が身代わり！'], ['recover', 'カチコチで溶けない！']] as const) {
    const g = list.filter(o => o.ward === why); if (!g.length) continue;
    say(`${g.map(o => name(o.id)).join('と')}、${text}`, 1400);
    await Promise.all(g.map(o => acting(men[o.id], () => (why === 'hat' ? men[o.id].hatSave(world.ember) : men[o.id].firm()))));
    g.forEach(o => { mark(o.id, null); });
  }
}
/** いっしょに崩れる（1〜2人ずつ） */
async function drop(g: Outcome[]) {
  const men = G.men, mid = g.reduce((v, o) => v.add(men[o.id].root.position), new THREE.Vector3()).divideScalar(g.length);
  focus(mid, g.length > 1 ? 1.12 : 1.3);
  world.heatTo = 0.5;
  say(
    g.map(o => { const lost = o.before - o.low; return `${name(o.id)} ${FALL_NAME[o.fall!]}${lost > 1 ? `（−${lost}！）` : o.by === 'armor' ? '（よろいで −1）' : ''}`; }).join('　'),
    1700
  );
  await Promise.all(g.map(async o => { await fall(men[o.id], o.fall!, sizeOf(o.id, o.low), !o.low); mark(o.id, null); life(o.id, o.low); }));
}
/** 溶けきった人は、太陽になる */
async function sunrise(g: Outcome[]) {
  for (const o of g) if (!o.after) { say(`${name(o.id)}、リベンジサンになった！`, 1700); await turnSun(o.id); }
}
/** ミラーコート：溶けた人から光がはね返り、まわりの助かった人も溶ける */
async function reflect(from: Outcome, list: Outcome[]) {
  if (!list.length) return;
  const men = G.men, eye = men[from.id].root.position.clone().setY(0.35);
  focus(eye, 1.15);
  say(`🪞 ミラーコート！ ${name(from.id)}が、光をはね返した！`, 1600);
  await clock.wait(500);
  await Promise.all(list.map(o => { men[o.id].mood('panic'); return world.ray(eye, men[o.id].root.position.clone().setY(0.45)); }));
  await ward(list.filter(o => o.ward));
  const hit = list.filter(o => o.fall);
  while (hit.length) { const g = hit.splice(0, 2); await drop(g); await sunrise(g); }
}
async function fall(m: Snowman, f: Fall, next: number, flat = false) {
  const tag = tagOf(m.id), s = SHAKE[f];
  tag.style.opacity = '0';
  if (s) void clock.wait(s[0]).then(() => { shake(s[1]); });
  await acting(m, () => m.collapse(f, next, flat));
  tag.style.opacity = '';
}
