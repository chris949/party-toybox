# 雪だるまの日かげ取りの道具

ゲームには入らない、作るとき・測るときだけの道具。ルールの仕様は [src/modes/snow/README.md](../../src/modes/snow/README.md)。

## 強さを測る

数字（`src/modes/snow/tune.ts`）を変えたら、直す前とあとで測り比べる。新しい道具を入れずに動く。

```bash
node scripts/snow/run.mjs sim          # 4〜8人の試合ぜんたいの様子（助かる割合・全滅・逆転・同点）。人数を1つに絞るなら、後ろに 5 など
node scripts/snow/run.mjs balance      # スキルとユニゾンの強さを5つの軸で測り、src/modes/snow/weights.json に書き出す（約2分）
node scripts/snow/run.mjs balance 1200 dry summerRounds=2   # 試合数を減らし、数字を仮に変えて試す（ファイルは書き換えない。約40秒）
```

| ファイル | 中身 |
|---|---|
| `play.ts` | CPU どうしの1試合を、検査しながら最後まで回す（テストからも使う） |
| `sim.ts` / `balance.ts` | 上の2つの測定 |
| `run.mjs` | 測定の入口（vite で TypeScript を読む） |

`weights.json` は、CPU がスキルを選ぶときの目安にも使う。CPU どうしの結果なので、人の読み合いの強さは入っていない。

## 広場を作り直す

建物の形・場所・光を変えるときだけ。Blender 4.5 が要る。

```bash
/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python-exit-code 1 -P scripts/snow/stage.py -- 28
node scripts/snow/pack-shade.mjs
npm install --no-save @gltf-transform/core@4.5.1 @gltf-transform/extensions@4.5.1 @gltf-transform/functions@4.5.1 meshoptimizer@1.3.0
node scripts/snow/compress.mjs
npm ci
```

| 順 | 何をするか | できるもの |
|---|---|---|
| 1 | `stage.py`：広場の形・建物ごとの影の表・空の光の画像を作る（後ろの数字は、光の画像の細かさ） | `public/snow/light.jpg`、`scripts/snow/out/`（リポジトリには入れない） |
| 2 | `pack-shade.mjs`：影の表を文字にする | `src/modes/snow/shade.ts` |
| 3〜4 | `compress.mjs`：広場の形を軽くする（約2.4MB → 0.5MB）。使う部品は `package.json` に足さず、一時的に入れる | `public/snow/stage.glb` |
| 5 | `npm ci`：一時的に入れた部品を消す | — |

建物の場所や影を変えると、助かる割合が変わる。終わったら `sim` で測り直す。
