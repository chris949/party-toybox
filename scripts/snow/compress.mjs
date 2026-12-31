// 広場の GLB を軽くする：重なった頂点をまとめ、数字の細かさを落とし、meshopt で圧縮する（out/stage.raw.glb → public/snow/stage.glb）。
// 使う部品は package.json に入れていない（広場を作り直すときだけ使うため）。入れ方は README.md を参照
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, meshopt, prune, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { statSync } from 'node:fs';
await MeshoptEncoder.ready;
const src = new URL('out/stage.raw.glb', import.meta.url).pathname;
const f = new URL('../../public/snow/stage.glb', import.meta.url).pathname;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const a = statSync(src).size, d = await io.read(src);
await d.transform(prune({ keepAttributes: true }), dedup(), weld(), meshopt({ encoder: MeshoptEncoder, level: 'high', quantizeTexcoord: 14 }));
await io.write(f, d);
console.log(`GLB ${(a / 1024).toFixed(0)}KB → ${(statSync(f).size / 1024).toFixed(0)}KB`);
