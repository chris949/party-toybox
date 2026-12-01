"""ダイスレイドのモンスター1体ぶんのコマ絵を、横一列の絵から切り出す。

使い方（Pillow・numpy が要る）：
  python scripts/raid_sprite_row.py ~/Downloads/ゴブリン.png goblin right

入力：背景が透明で、1体を横一列に11コマ並べた絵。左から 待機×3・歩き×3・攻撃×2・被弾×3。
      マス目に合わせなくてよい。コマの間の、透明な縦の帯で見分ける（エフェクトも、同じ帯の中ならそのコマに入る）。
      3つめの引数は絵の向き（left / right）。ゲームの中で、向きに合わせて左右を反転する。
出力：public/raid/sd/{種類}_{動き}{番号}.png と、raid/src/sd-manifest.json の {種類} の書き換え。
      撃破の絵は描いていないので、被弾の3コマ目（倒れかけた姿）を撃破に使い、被弾は1・2コマ目にする。
"""
import glob
import json
import os
import sys
import numpy as np
from PIL import Image, ImageFilter

OUT = 'public/raid/sd'
MANIFEST = 'raid/src/sd-manifest.json'
SOLID = 40     # これより薄い所は、生成した絵のまわりの「もや」として捨てる
OUTLINE = 4    # 白いふち（ステッカー風）の太さ。scripts/raid_sprites.py と同じ
CELLS = ['idle', 'idle', 'idle', 'walk', 'walk', 'walk', 'attack', 'attack', 'hit', 'hit', 'ko']


def outlined(im):
    pad = OUTLINE + 2
    canvas = Image.new('RGBA', (im.width + pad * 2, im.height + pad * 2), (0, 0, 0, 0))
    canvas.paste(im, (pad, pad))
    solid = canvas.getchannel('A').point(lambda v: 255 if v > 90 else 0)
    ring = solid.filter(ImageFilter.MaxFilter(OUTLINE * 2 + 1)).filter(ImageFilter.GaussianBlur(0.7))
    white = Image.new('RGBA', canvas.size, (255, 255, 255, 0))
    white.putalpha(ring)
    white.alpha_composite(canvas)
    return white, pad


def foot(alpha):
    """足元（基準点）：横は、絵の重みの中心。縦は、ある程度の幅がある、いちばん下の行"""
    ys, xs = np.nonzero(alpha > SOLID)
    cols = np.bincount(xs - xs.min())
    w = cols ** 2
    cx = float((np.arange(len(cols)) * w).sum() / w.sum() + xs.min())
    rows = np.bincount(ys - ys.min())
    wide = np.nonzero(rows >= max(4, rows.max() * 0.15))[0]
    return cx, int(wide.max() + ys.min())


def split_columns(alpha, n):
    """絵のある列のかたまりを探し、すき間の狭いところから順につないで n 個にする（歩きの線・泡などの小さな飾りを、隣の本体に付けるため）"""
    used = (alpha > SOLID).sum(axis=0) >= 2
    runs, x = [], 0
    while x < len(used):
        if used[x]:
            start = x
            while x < len(used) and used[x]:
                x += 1
            runs.append([start, x])
        x += 1
    if len(runs) < n:
        raise SystemExit(f'コマが {len(runs)} 個しか見つからない（{n} 個いる）。コマどうしが重なっていないか確かめる')
    while len(runs) > n:
        gaps = [runs[i + 1][0] - runs[i][1] for i in range(len(runs) - 1)]
        i = int(np.argmin(gaps))
        runs[i] = [runs[i][0], runs[i + 1][1]]
        del runs[i + 1]
    return runs


def main(src, kind, facing):
    arr = np.array(Image.open(src).convert('RGBA'))
    arr[:, :, 3] = np.where(arr[:, :, 3] > SOLID, arr[:, :, 3], 0)
    runs = split_columns(arr[:, :, 3], len(CELLS))
    # 前の絵のコマ数が多いと、古い画像が残るので、先に消す
    for old in glob.glob(f'{OUT}/{kind}_*.png'):
        if not old.endswith('_fx.png'):
            os.remove(old)
    with open(MANIFEST) as f:
        manifest = json.load(f)
    entry = {'facing': facing, 'idle': [], 'walk': [], 'attack': [], 'hit': [], 'ko': []}
    for motion, (x0, x1) in zip(CELLS, runs):
        cell = Image.fromarray(arr[:, x0:x1].copy())
        bbox = cell.getchannel('A').getbbox()
        cell = cell.crop(bbox)
        fx, fy = foot(np.array(cell)[:, :, 3])
        piece, pad = outlined(cell)
        name = f'{kind}_{motion}{len(entry[motion]) + 1}'
        piece.save(f'{OUT}/{name}.png', optimize=True)
        entry[motion].append({'file': f'sd/{name}.png', 'w': piece.width, 'h': piece.height,
                              'ox': round((fx + pad) / piece.width, 3), 'oy': round((fy + pad) / piece.height, 3)})
    if 'fx' in manifest.get(kind, {}):
        entry['fx'] = manifest[kind]['fx']
    manifest[kind] = entry
    with open(MANIFEST, 'w') as f:
        json.dump(manifest, f, indent=1, ensure_ascii=False)
        f.write('\n')
    print(kind, facing, {m: len(v) for m, v in entry.items() if isinstance(v, list)})


if __name__ == '__main__':
    if len(sys.argv) != 4 or sys.argv[3] not in ('left', 'right'):
        raise SystemExit('使い方: raid_sprite_row.py 画像.png 種類（slime / goblin / orc） 向き（left / right）')
    main(*sys.argv[1:])
