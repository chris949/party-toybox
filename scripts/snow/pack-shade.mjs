// 影の表（Blender の stage.py が作る out/shade.json と out/shade.bin）を、文字にして src/modes/snow/shade.ts に書き出す。
// ルールはホストの本体の画面で動くので、別ファイルの読み込みを待たずに使えるよう、コードと一緒に配る
//   使い方：node scripts/snow/pack-shade.mjs（表のある場所を変えるときは、後ろにフォルダを書く）
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const dir = resolve(process.argv[2] ?? new URL('out', import.meta.url).pathname);
const info = JSON.parse(readFileSync(`${dir}/shade.json`, 'utf8')), bin = readFileSync(`${dir}/shade.bin`);
const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
// 同じ値の続きを「値1文字＋長さ2文字」にする（表の大半は、影が1点もかからない 0 の続き）
let text = '';
for (let i = 0; i < bin.length;) {
  let n = 1;
  while (n < 4095 && i + n < bin.length && bin[i + n] === bin[i]) n++;
  text += ABC[bin[i]] + ABC[n >> 6] + ABC[n & 63];
  i += n;
}
const lines = text.match(/.{1,150}/g).map(l => `  '${l}',`).join('\n');
writeFileSync(new URL('../../src/modes/snow/shade.ts', import.meta.url), `// 影の表。scripts/snow/pack-shade.mjs が書き出したもの（手で直さない）。
// 中身は「建物ごと・ずれごと・太陽の向きごと・体の大きさごとに、体の6点のうちどれが影に入るか」（引き方は engine.ts の maskOf）
import type { Shade } from './engine';

const ABC = '${ABC}';
// 「値1文字＋続く長さ2文字」のくり返し
const RUNS = [
${lines}
].join('');

function unpack(): Uint8Array {
  const at = new Map([...ABC].map((c, i) => [c, i]));
  const out: number[] = [];
  for (let i = 0; i < RUNS.length; i += 3) {
    const v = at.get(RUNS[i])!, n = at.get(RUNS[i + 1])! * 64 + at.get(RUNS[i + 2])!;
    for (let k = 0; k < n; k++) out.push(v);
  }
  return Uint8Array.from(out);
}

export const SHADE: Shade = {
${Object.entries(info).map(([k, v]) => `  ${k}: ${JSON.stringify(v).replace(/,/g, ', ').replace(/"/g, "'")},`).join('\n')}
  bin: unpack(),
};
`);
console.log(`影の表：${bin.length}バイト → ${text.length}文字`);
