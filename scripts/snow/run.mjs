// 雪だるまの日かげ取りの測定を動かす（新しい道具を足さずに、vite で TypeScript を読む）
//   node scripts/snow/run.mjs sim [人数]     … 試合ぜんたいの様子（助かる率・逆転・同点など）
//   node scripts/snow/run.mjs balance        … スキルとユニゾンの強さ（README.md を参照）
import { runnerImport } from 'vite';

const what = process.argv[2];
if (what !== 'sim' && what !== 'balance') { console.error('使い方：node scripts/snow/run.mjs sim または balance'); process.exit(1); }
await runnerImport(new URL(`./${what}.ts`, import.meta.url).pathname, { configFile: false, logLevel: 'error' });
