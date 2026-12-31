// スキルの強さを、5つの軸（ベクトル）で測る。使い方：node scripts/snow/run.mjs balance（試合数を変えるなら、後ろに 12000 など）
//   札をくじで配った試合をたくさん回し、結果を「スキルごとの効き目の足し算＋ユニゾンの上乗せ」で説明する式に当てはめる（重回帰）。
//   数字を仮に変えて試すなら `node scripts/snow/run.mjs balance 6000 dry summerRounds=2`（ファイルは書き換えない）
//   くじで配るので、上手い人・負けている人に偏らず、ユニゾンは「2つを別々に持ったときの合計」からの上乗せだけが残る
import { writeFileSync } from 'node:fs';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { ABILITIES, ABILITY_IDS, FUSIONS, FUSION_IDS } from '../../src/modes/snow/skills';
import { ranking } from '../../src/modes/snow/engine';
import { TUNE } from '../../src/modes/snow/tune';
import { play, seeded } from './play';

const A = ABILITY_IDS.length, F = FUSION_IDS.length, N = 5, P1 = 1 + A + F, P2 = 1 + A * 2 + F; // P1: スキル＋ユニゾン、P2: スキルを「負けている時／勝っている時」に分けたもの
interface Sum {
  xx: Float64Array;
  xy: Float64Array[];
  yy: number[];
  zz: Float64Array;
  zy: Float64Array;
  n: number;
  show: number[];
  held: number[];
  pair: Float64Array
}
const blank = (): Sum => ({ xx: new Float64Array(P1 * P1), xy: [0, 1, 2].map(() => new Float64Array(P1)), yy: [0, 0, 0], zz: new Float64Array(P2 * P2), zy: new Float64Array(P2), n: 0, show: Array(A).fill(0), held: Array(A).fill(0), pair: new Float64Array(A * A * P1 + A * A) });
function run(seed: number, games: number): Sum {
  const S = blank(), rnd = seeded(seed);
  for (let g = 0; g < games; g++) {
    const { st, tally: t } = play(rnd, N, true), r = ranking(st), top = r.filter(m => m.size === r[0].size && m.safe === r[0].safe),
      all = st.men.reduce((n, m) => n + m.size, 0);
    for (const m of st.men) {
      const x = new Float64Array(P1), z = new Float64Array(P2); x[0] = z[0] = 1;
      for (const p of t.picks)
        if (p.id === m.id) {
          const a = ABILITY_IDS.indexOf(p.a); x[1 + a]++; z[1 + a * 2 + (p.behind ? 0 : 1)]++;
        }
        for (const q of m.fused) { const f = FUSION_IDS.indexOf(q); x[1 + A + f] = 1; z[1 + A * 2 + f] = 1; }
      const win = top.includes(m) ? 100 / top.length : 0, y = [win, m.size, -(all - m.size) / (N - 1)];
      for (let i = 0; i < P1; i++)
        if (x[i]) { for (let j = 0; j < P1; j++) S.xx[i * P1 + j] += x[i] * x[j]; y.forEach((v, k) => { S.xy[k][i] += x[i] * v; }); }
      for (let i = 0; i < P2; i++) if (z[i]) { for (let j = 0; j < P2; j++) S.zz[i * P2 + j] += z[i] * z[j]; S.zy[i] += z[i] * win; }
      y.forEach((v, k) => { S.yy[k] += v * v; }); S.n++;
      // スキルの組ごとに、勝率の合計と「持ち物の合計」をためておく（あとで、足し算からのずれを出す）
      const mine = [...new Set(m.got)].map(a => ABILITY_IDS.indexOf(a)).sort((a, b) => a - b);
      for (let i = 0; i < mine.length; i++)
        for (let j = i + 1; j < mine.length; j++) {
          const k = mine[i] * A + mine[j]; S.pair[A * A * P1 + k] += win; for (let q = 0; q < P1; q++) S.pair[k * P1 + q] += x[q];
        }
      ABILITY_IDS.forEach((a, i) => { if (m.got.includes(a)) { S.held[i]++; S.show[i] += t.shows[m.id].get(a) ?? 0; } });
    }
  }
  return S;
}
if (!isMainThread) {
  const { seed, games, set } = workerData as { seed: number; games: number; set: object };
  Object.assign(TUNE, set);
  parentPort!.postMessage(run(seed, games));
}
else {
  const games = Number(process.argv[3]) || 5000, K = 4, t0 = Date.now(),
    base = Number(process.argv.find(a => a.startsWith('seed='))?.slice(5)) || 100,
    set = Object.fromEntries(process.argv.filter(a => a.split('=')[0] in TUNE).map(a => { const [k, v] = a.split('='); return [k, Number(v)]; }));
  if (Object.keys(set).length) { process.argv.push('dry'); console.log('仮の数字:', set); }
  // 手分けする相手も run.mjs から始める（TypeScript を読めるようにするため）
  const start = (i: number) => new Promise<Sum>((ok, ng) => {
    const w = new Worker(new URL('./run.mjs', import.meta.url), { argv: ['balance'], workerData: { seed: base + i * 7919, games: Math.ceil(games / K), set } });
    w.once('message', ok);
    w.once('error', ng);
  });
  const parts = await Promise.all(Array.from({ length: K }, (_, i) => start(i)));
  const S = blank(), add = (a: Float64Array | number[], b: Float64Array | number[]) => { for (let i = 0; i < a.length; i++) a[i] += b[i]; };
  for (const p of parts) {
    add(S.xx, p.xx);
    p.xy.forEach((v, k) => add(S.xy[k], v));
    add(S.yy, p.yy);
    add(S.zz, p.zz);
    add(S.zy, p.zy);
    add(S.show, p.show);
    add(S.held, p.held);
    add(S.pair, p.pair);
    S.n += p.n;
  }
  /** 逆行列（少しだけ正則化）。誤差の幅も出す */
  const inverse = (m: Float64Array, n: number) => {
    const a = Array.from({ length: n }, (_, i) => [...m.slice(i * n, i * n + n), ...Array.from({ length: n }, (_, j) => +(i === j))]);
    for (let i = 0; i < n; i++) a[i][i] += 0.5;
    for (let i = 0; i < n; i++) {
      let p = i;
      for (let k = i + 1; k < n; k++) if (Math.abs(a[k][i]) > Math.abs(a[p][i])) p = k;
      [a[i], a[p]] = [a[p], a[i]];
      const d = a[i][i];
      for (let j = 0; j < 2 * n; j++) a[i][j] /= d;
      for (let k = 0; k < n; k++) if (k !== i && a[k][i]) { const q = a[k][i]; for (let j = 0; j < 2 * n; j++) a[k][j] -= q * a[i][j]; }
    }
    return a.map(r => r.slice(n));
  };
  const I = inverse(S.xx, P1), beta = S.xy.map(y => I.map(r => r.reduce((s, v, j) => s + v * y[j], 0))),
    B2 = inverse(S.zz, P2).map(r => r.reduce((s, v, j) => s + v * S.zy[j], 0)), sse = S.yy[0] - beta[0].reduce((s, b, i) => s + b * S.xy[0][i], 0),
    se = I.map((r, i) => Math.sqrt(sse / S.n * r[i]));
  // 全員が必ず3枚もらうので、スキルの強さは「平均の1枚」を0として表す
  const share = ABILITY_IDS.map((_, i) => S.xx[1 + i]), tot = share.reduce((a, b) => a + b, 0),
    mean = beta.map(b => ABILITY_IDS.reduce((s, _, i) => s + b[1 + i] * share[i], 0) / tot), r1 = (v: number) => Math.round(v * 10) / 10,
    r2 = (v: number) => Math.round(v * 100) / 100;
  const back = ABILITY_IDS.map((_, i) => B2[1 + i * 2] - B2[2 + i * 2]), backMean = back.reduce((n, v, i) => n + v * share[i], 0) / tot;
  // 誤差は「平均の1枚との差」のもの（全員が3枚持つので、1枚だけの絶対値は決まらない）
  const err = ABILITY_IDS.map((_, i) => { const c = I.map((_, k) => (k === 1 + i ? 1 : 0) - (k >= 1 && k <= A ? share[k - 1] / tot : 0)); let v = 0; for (let p = 0; p < P1; p++) if (c[p]) for (let q = 0; q < P1; q++) if (c[q]) v += c[p] * I[p][q] * c[q]; return Math.sqrt(Math.max(0, sse / S.n * v)); });
  const ab = Object.fromEntries(ABILITY_IDS.map((a, i) => [a, { win: r1(beta[0][1 + i] - mean[0]), guard: r2(beta[1][1 + i] - mean[1]), attack: r2(beta[2][1 + i] - mean[2]), comeback: r1(back[i] - backMean), show: r1(S.show[i] / S.held[i]), se: r1(err[i]) }]));
  const fu = Object.fromEntries(FUSION_IDS.map((f, i) => { const k = 1 + A + i, d = FUSIONS[f]; return [f, { bonus: r1(beta[0][k]), guard: r2(beta[1][k]), attack: r2(beta[2][k]), total: r1(beta[0][k] + ab[d.a].win + ab[d.b].win), se: r1(se[k]) }]; }));
  const bar = (v: number, u: number) => {
    const n = Math.min(8, Math.round(Math.abs(v) / u));
    return v < 0 ? '▁'.repeat(n).padStart(8) + '|' + ' '.repeat(8) : ' '.repeat(8) + '|' + '█'.repeat(n).padEnd(8);
  }, sign = (v: number, w = 6) => ((v > 0 ? '+' : '') + v).padStart(w), LIM = 7, BON: [number, number] = [4, 18];
  console.log(`${games}試合・${Math.round((Date.now() - t0) / 1000)}秒。勝ち＝勝率への上乗せ（ポイント。平均の1枚が0）／守り＝自分のライフ／攻め＝ほかの人のライフを減らす量／巻き返し＝負けている時に取ると、ほかの札よりどれだけ効くか／見せ場＝1試合で発動する回数\n\n単体            勝ち±誤差                 守り   攻め  巻き返し 見せ場`);
  for (const [a, v] of Object.entries(ab).sort((x, y) => y[1].win - x[1].win))
    console.log(`${v.win > LIM ? '強すぎ' : v.win < -LIM ? '弱すぎ' : '　　　'} ${sign(v.win)}±${String(v.se).padEnd(3)} ${bar(v.win, 1.5)} ${sign(v.guard)} ${sign(v.attack)} ${sign(v.comeback)} ${String(v.show).padStart(6)}  ${ABILITIES[a as keyof typeof ABILITIES].name}`);
  console.log(`\nユニゾンの上乗せ（2つを別々に持った合計より、どれだけ強いか。目安 +${BON[0]}〜+${BON[1]}）`);
  for (const [f, v] of Object.entries(fu).sort((x, y) => y[1].bonus - x[1].bonus))
    console.log(`${v.bonus > BON[1] ? '強すぎ' : v.bonus < BON[0] ? '弱すぎ' : '　　　'} ${sign(v.bonus)}±${String(v.se).padEnd(3)} ${bar(v.bonus, 3)} ${sign(v.guard)} ${sign(v.attack)}  2枚込みの強さ${sign(v.total)}  ${FUSIONS[f as keyof typeof FUSIONS].name}`);
  // ユニゾンに入れていない組で、足し算より目立って強い／弱いもの（105通り見るので、誤差の4倍を超えたものだけ）
  const sd = Math.sqrt(sse / S.n), odd: { t: string; v: number; e: number }[] = [];
  for (let i = 0; i < A; i++)
    for (let j = i + 1; j < A; j++) {
      const k = i * A + j, n = S.pair[k * P1];
      if (n < 60 || FUSION_IDS.some(f => { const d = FUSIONS[f]; return (d.a === ABILITY_IDS[i] && d.b === ABILITY_IDS[j]) || (d.b === ABILITY_IDS[i] && d.a === ABILITY_IDS[j]); })) continue;
      let fit = 0;
      for (let q = 0; q < P1; q++) fit += beta[0][q] * S.pair[k * P1 + q];
      const v = (S.pair[A * A * P1 + k] - fit) / n, e = sd / Math.sqrt(n);
      if (Math.abs(v) > 4 * e) odd.push({ t: ABILITIES[ABILITY_IDS[i]].name + '×' + ABILITIES[ABILITY_IDS[j]].name, v, e });
    }
  console.log('\nユニゾンに入れていないのに、足し算からずれている組:', odd.sort((a, b) => b.v - a.v).map(o => `${o.t} ${sign(r1(o.v), 0)}±${r1(o.e)}`).join('、') || 'なし');
  if (!process.argv.includes('dry')) {
    writeFileSync(new URL('../../src/modes/snow/weights.json', import.meta.url), JSON.stringify({ games, abilities: ab, fusions: fu }, null, 1) + '\n');
    console.log('\nsrc/modes/snow/weights.json に書き出しました');
  }
}
