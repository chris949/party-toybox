// ユニゾン発動の見せ場。伏せていた発動を、ここで全員に明かす
import { ABILITIES, FUSIONS } from '../../../src/modes/snow/skills';
import type { State, Step } from '../../../src/modes/snow/engine';
import { sfx } from '../sfx';
import { $, acting, clock, G, name, shake, sunSay, world } from '../stage';
import { refresh } from './players';

export async function ignited(before: State, now: State, s: Extract<Step, { t: 'unison' }>) {
  const d = FUSIONS[s.fusion], e = $('unison'), m = G.men[s.id];
  e.innerHTML = `<div class="mix"><i>${ABILITIES[d.a].icon}</i><i>${ABILITIES[d.b].icon}</i><i>${d.icon}</i></div><b>${name(s.id)} ─ UNISON</b><h2>${d.name}</h2><p>${d.text}</p>`;
  e.classList.add('on');
  sfx.fuse();
  void clock.wait(560).then(() => { shake(0.7); });
  await clock.wait(2100); e.classList.remove('on'); await clock.wait(180); refresh(now);
  if (s.trees.length) await Promise.all(s.trees.map(async (t, i) => { await clock.wait(i * 160); await world.growTree(t); }));
  if (now.bro.length > before.bro.length) { world.broGain = 1; await world.setSuns(now.bro); }
  if (s.fusion === 'trio' || s.fusion === 'lockon') {
    world.mood('burn'); sunSay(s.fusion === 'trio' ? '三兄弟、そろったぜ' : '1位は、オレがもらう', 1400); sfx.rumble(); await clock.wait(800); world.mood('cool');
  } else if (now.men[s.id].size) await acting(m, () => m.hop(m.root.position.clone(), 0.7, 340, Math.PI * 2));
}
