// スキルと、2つそろうと発動できる「ユニゾン」の一覧（名前・説明・分類）。効き目は rules.ts
export const ABILITIES = {
  heal: { icon: '🍧', name: 'スノーチャージ', text: 'ライフ+1（最大4）。太陽になっていたら、雪だるまに戻れる', kind: 'self' },
  hat: { icon: '🎩', name: 'デコイハット', text: '溶けるのを1回だけ、帽子が身代わりになる', kind: 'self' },
  parasol: { icon: '⛱️', name: 'サンシェード', text: '少しでも影がかかれば助かる（ふつうは体の半分）', kind: 'self' },
  freeze: { icon: '🧊', name: 'ディープフリーズ', text: '影で2回助かるたびに、ライフ+1', kind: 'self' },
  swap: { icon: '🔄', name: 'シャドウスワップ', text: '日なたで止まったら、近くの影の人と場所を入れ替わる（1回）', kind: 'self' },
  clock: { icon: '⏰', name: 'タイムハック', text: '進める時間を0〜5から選べる。止まる瞬間、あなたに都合のいい方へ1時間ずれる', kind: 'self' },
  sumo: { icon: '💥', name: 'スノータックル', text: '着地すると、となりの人を1マス押し出す。その人が溶けたら、ライフを1うばう', kind: 'foe' },
  armor: { icon: '🧥', name: 'アイスアーマー', text: '1回に減るライフは1まで。重いので、押されても、すべる氷でも、動かない', kind: 'self' },
  mirror: { icon: '🪞', name: 'ミラーコート', text: 'あなたが溶けると、まわりの助かった人にも光をはね返して溶かす（2回まで）', kind: 'foe' },
  small: { icon: '🤏', name: 'コンパクトボディ', text: '体がいちばん小さくなる。低い影に隠れられ、同じマスの取り合いにも強い', kind: 'self' },
  recover: { icon: '🥶', name: 'リカバリーフロスト', text: '溶けた次のラウンドは、日なたでも溶けない', kind: 'self' },
  phoenix: { icon: '🐦', name: 'フェニックス', text: '太陽になっても、次のラウンドの終わりにライフ2で戻る（1回）', kind: 'self' },
  double: { icon: '⏩', name: 'ダブルカウント', text: 'ライフ+1。このあとずっと、あなたが出した時間は、合計では2倍になる', kind: 'self' },
  lucky: { icon: '🎰', name: 'ラッキーナンバー', text: '全員の合計が3の倍数なら、ライフ+1', kind: 'self' },
  roller: { icon: '🎲', name: 'ハイローラー', text: '3ラウンド、影で助かればライフ+1。溶けると、ダメージが1増える', kind: 'self' },
  drain: { icon: '🧛', name: 'ヒートドレイン', text: '2人以上が溶けたとき、自分が影で助かっていれば、ライフ+1', kind: 'self' },
  gift: { icon: '🎁', name: 'ミステリーギフト', text: '中身はおたのしみ。ランダムなスキルを2つもらう', kind: 'self' },
  penguin: { icon: '🐧', name: 'ペンギンバディ', text: '3ラウンド、となりにペンギンが立つ。あなたかペンギンが影なら助かる', kind: 'self' },
  wall: { icon: '🧱', name: 'スノーウォール', text: '日なたで止まったとき、となりに人がいれば、雪の壁が立つ。その人もいっしょに守ってしまう（2回）', kind: 'self' },
  cloud: { icon: '☁️', name: 'クラウドカバー', text: '3ラウンド、頭の上に雲がうかぶ。あなたと、となりの人は、影が足りなくても助かりやすい', kind: 'self' },
  sled: { icon: '🛷', name: 'スノースレッド', text: '日なたで止まったら、となりの影へすべり込む（次のラウンドは休み）', kind: 'self' },
  stay: { icon: '🚪', name: 'ハウスステイ', text: '日なたで止まったら、いちばん近い家の中に隠れて助かる（1回）', kind: 'self' },
  copy: { icon: '🐱', name: 'コピーキャット', text: '1位の人のスキルを1つまねる（まねるものがなければ、スノーチャージ）', kind: 'self' },
  magnet: { icon: '🧲', name: 'マグネットプル', text: '着地すると、2マス先の人を1マス引き寄せる。その人が溶けたら、ライフを1うばう', kind: 'foe' },
  bound: { icon: '🦔', name: 'バウンドボディ', text: '同じマスに来た人や、押してきた人を、はね返す。押してきた人が溶けたら、ライフを1うばう', kind: 'foe' },
  bomb: { icon: '💣', name: 'スノーボム', text: '立っていたマスに爆弾を残し、次のラウンド、まわりに来た人をはじき飛ばす。その人が溶けたら、ライフを1うばう', kind: 'foe' },
  build: { icon: '🗼', name: 'ビルドアップ', text: 'あなたのとなりに、時計塔が建つ。その塔のおかげで助かると、ライフ+1', kind: 'town' },
  house: { icon: '🏠', name: 'ホームガード', text: '日なたで止まったら、建物が1マス跳んできて、あなたをかばう（次のラウンドは休み）', kind: 'town' },
  tree: { icon: '🎄', name: 'ギガツリー', text: '近くの木が2本、塔の高さまで伸びる。巨大な木の影で助かると、ライフ+1', kind: 'town' },
  move: { icon: '🏗️', name: 'タウンシャッフル', text: '2ラウンド、太陽が止まった瞬間に町が全部引っこす。時計塔は、あなたをかばう', kind: 'field' },
  ice: { icon: '⛸️', name: 'アイスリンク', text: '2ラウンド、あなた以外は着地するとツーッとすべる。あなたは最後に、となりの影へすべり込める', kind: 'field' },
  twin: { icon: '🌞', name: 'ツインサン', text: '2ラウンド、太陽が2つになる。弟は気まぐれに動き、あなたは狙わない。重なると2ダメージ', kind: 'sun' },
  summer: { icon: '🔥', name: 'ヒートウェーブ', text: '3ラウンド、あなた以外は溶けるときのダメージが1増える', kind: 'sun' },
  glare: { icon: '😎', name: 'ターゲットロック', text: '2ラウンド、太陽が1位をにらむ。1位は全身が影でないと溶け、溶けたらライフがあなたに移る', kind: 'sun' },
  beam: { icon: '☄️', name: 'メルトビーム', text: '2ラウンド、太陽が止まるたびに、人を守っている建物を1つ焼きくずす', kind: 'sun' },
} as const;
export type Ability = keyof typeof ABILITIES;
export const ABILITY_IDS = Object.keys(ABILITIES) as Ability[];

export const FUSIONS = {
  igloo: { a: 'parasol', b: 'freeze', icon: '❄️', name: 'アイスドーム', text: '影で助かるたびに、ライフ+1' },
  ram: { a: 'house', b: 'sumo', icon: '🏘️', name: 'クラッシュハウス', text: '家が休まず、斜めからも跳んできて、かばうついでに、まわりの人をはじき飛ばす' },
  trio: { a: 'twin', b: 'summer', icon: '☀️', name: 'トリニティサン', text: '2ラウンド、太陽が3つ＋ヒートウェーブ。弟たちはあなたを狙わない。重なるほどダメージが増える' },
  billiard: { a: 'ice', b: 'sumo', icon: '🎱', name: 'スノービリヤード', text: '斜めの人も押し出せて、何かにぶつかるまですべり続ける' },
  lockon: { a: 'glare', b: 'beam', icon: '🎯', name: 'ジャッジメントレイ', text: '2ラウンド、太陽が1位だけをねらい、守っている建物から焼いていく' },
  hatter: { a: 'hat', b: 'heal', icon: '🧢', name: 'エンドレスハット', text: '身代わりの帽子が、2ラウンドごとに戻る' },
  rewind: { a: 'swap', b: 'clock', icon: '⏳', name: 'タイムリープ', text: 'シャドウスワップが、1ラウンドおきに何度でも使える' },
  forest: { a: 'tree', b: 'house', icon: '🌲', name: 'ギガフォレスト', text: '木が全部巨大になり、建物は3マス先からでも、かばいに来る' },
  parade: { a: 'penguin', b: 'sled', icon: '🐧', name: 'ペンギンパレード', text: '3ラウンド、ペンギンが4羽、広場に散らばる。1羽でも影なら助かる' },
  chain: { a: 'bomb', b: 'magnet', icon: '🧨', name: 'チェーンリアクション', text: '着地すると、2マス先までの人を引き寄せて、まとめて遠くへはじき飛ばす' },
} as const satisfies Record<string, { a: Ability; b: Ability; icon: string; name: string; text: string }>;
export type Fusion = keyof typeof FUSIONS;
export const FUSION_IDS = Object.keys(FUSIONS) as Fusion[];
/** 1人が1つ持てば足りるもの（2つ目は、ライフ+1に変わる） */
export const ONCE: readonly Ability[] = ['parasol', 'freeze', 'clock', 'sumo', 'house', 'armor', 'small', 'recover', 'double', 'lucky', 'drain', 'sled', 'magnet', 'bound', 'bomb', 'build'];
export const FIELD_KINDS = ['ice', 'move', 'twin', 'summer', 'glare', 'beam'] as const;
export type FieldKind = typeof FIELD_KINDS[number];
/** そのスキルを足すと、発動できるようになるユニゾン。なければ null */
export function fusionWith(got: readonly Ability[], fused: readonly Fusion[], add: Ability): Fusion | null {
  return got.includes(add) ? null
    : FUSION_IDS.find(f => { const { a, b } = FUSIONS[f]; return !fused.includes(f) && ((a === add && got.includes(b)) || (b === add && got.includes(a))); }) ?? null;
}
/** 2つそろっていて、まだ発動していないユニゾン */
export const ready = (m: { got: readonly Ability[]; fused: readonly Fusion[] }) => FUSION_IDS.filter(f => !m.fused.includes(f) && m.got.includes(FUSIONS[f].a) && m.got.includes(FUSIONS[f].b));
