// 試合ぜんたいの様子（助かる率・逆転・同点など）。使い方：node scripts/snow/run.mjs sim（人数を絞るなら、後ろに 5 など）
import { alive, ranking } from '../../src/modes/snow/engine';
import { play, seeded } from './play';
const pct = (a: number, b = 1) => (b ? Math.round(a / b * 100) : 0) + '%';
for (const n of Number(process.argv[3]) ? [Number(process.argv[3])] : [3, 5, 8]) {
  const G = n === 8 ? 300 : 700, rnd = seeded(7 + n);
  let safe = 0, turns = 0, wipe = 0, rounds = 0, tie = 0, fuse = 0, back0 = 0, ghost = 0, early = 0, none = 0, lead = 0, back = 0;
  const ev: Record<string, number> = {}, late = [0, 0, 0, 0, 0];
  for (let g = 0; g < G; g++) {
    const { st, tally: t } = play(rnd, n, false), r = ranking(st), top = r.filter(m => m.size === r[0].size && m.safe === r[0].safe),
      mid = ranking(t.mid!);
    safe += t.safe;
    turns += t.turns;
    wipe += t.wipe;
    rounds += t.rounds;
    tie += +(top.length > 1);
    fuse += (t.ev.unison ?? 0);
    back0 += t.back;
    ghost += t.ghost;
    early += +(st.round <= st.rounds);
    none += +!alive(st).length;
    lead += +top.some(m => m.id === mid[0].id);
    back += +top.some(m => m.id === mid[n - 1].id);
    st.men.forEach(m => { late[m.size]++; });
    for (const [k, v] of Object.entries(t.ev)) ev[k] = (ev[k] ?? 0) + v;
  }
  console.log(`■ ${n}人 助かる率${pct(safe, turns)} 全滅${pct(wipe, rounds)} 1位が同点${pct(tie, G)} ユニゾン${(fuse / G).toFixed(1)}回/試合 太陽になっている人${(ghost / rounds).toFixed(2)}人 復活${(back0 / G).toFixed(1)}回/試合（太陽1人1ラウンドあたり${pct(back0, ghost)}） 早じまい${pct(early, G)}・相打ち${pct(none, G)} 平均${(rounds / G).toFixed(1)}ラウンド`);
  console.log(`  4ラウンド後の1位がそのまま優勝${pct(lead, G)}・最下位が逆転優勝${pct(back, G)}（ならすと${pct(1 / n)}）｜最後のライフ0〜4の割合 ${late.map(v => pct(v, G * n)).join(' ')}`);
  console.log(
    '  1ラウンドあたり',
    Object.entries(ev).filter(([k]) => !['sun', 'judge', 'over', 'unison'].includes(k)).map(([k, v]) => `${k} ${(v / rounds).toFixed(2)}`).join(' / ')
  );
}
