# 崇文院那一页的两样零件（在 source/ 里跑）：
#   python3 tools/make_chongwen_art.py <恩师画的牡丹.png>
# 生成：
#   static/chongwen/peony-<主题>.webp  顶上那枝牡丹，一个主题一身（qinglv 青绿、dingxiang 丁香、baizhou 白昼、heiye 黑夜）。
#                                画是恩师 2026 年 12 月 7 日画的（透明底：一朵斜侧着开的酒红牡丹、一个花苞、几片叶、一根往右下弯的枝），原图不进仓库；
#                                这里裁掉四边的空白、缩到长边 LONG 像素（那一页上摆三百宽，三倍屏够用），再照主题重新上色
#                                （她 12 月 8 日定的：这一页跟主题色走；黑夜那一身要“透光”的）。怎么上色见下面“牡丹”那一段。
#   static/chongwen/num.woff     那一页的斜体数字（序号、日期、份数、年份）：Cormorant Garamond 500 Italic 里只截 0–9 和几个标点。
#                                Cormorant Garamond, Copyright 2015 the Cormorant Project Authors (github.com/CatharsisFonts/Cormorant)，
#                                SIL Open Font License 1.1；取自装好的 @fontsource/cormorant-garamond（同页手帐也用它，见 tools/tyfonts.mjs），
#                                授权全文拷一份到 static/chongwen/OFL-Cormorant.txt。
# build.mjs 把这两样放进 assets/（名字带指纹），地址交给 ChongwenPage.jsx（__KFS_CHONGWEN_ASSETS__）。
import os
import sys
import numpy as np
from scipy.ndimage import gaussian_filter
from PIL import Image
from fontTools import subset
from fontTools.ttLib import TTFont

LONG = 960
PAD = 6
NUM_CHARS = "0123456789.-/"
FONT = "node_modules/@fontsource/cormorant-garamond/files/cormorant-garamond-latin-500-italic.woff"
LICENSE = "node_modules/@fontsource/cormorant-garamond/LICENSE"

if len(sys.argv) != 2:
    sys.exit("用法：python3 tools/make_chongwen_art.py <恩师画的牡丹.png>")
os.makedirs("static/chongwen", exist_ok=True)

# ---- 牡丹：一个主题一身 ----
im = Image.open(sys.argv[1]).convert("RGBA")
alpha = im.getchannel("A").point(lambda a: 255 if a > 5 else 0)
box = alpha.getbbox()
if not box:
    sys.exit("这张图是空的（没有不透明的地方）")
x0, y0, x1, y1 = box
x0, y0, x1, y1 = max(0, x0 - PAD), max(0, y0 - PAD), min(im.width, x1 + PAD), min(im.height, y1 + PAD)
full = im.crop((x0, y0, x1, y1))
k = min(1, LONG / max(full.size))
size = (round(full.width * k), round(full.height * k))

# 都在没缩的图上算，算完再缩
a = np.asarray(full).astype(np.float32) / 255
rgb, al = a[..., :3], a[..., 3]
R, G, B = rgb[..., 0], rgb[..., 1], rgb[..., 2]
lum = 0.299 * R + 0.587 * G + 0.114 * B          # 原画上多亮：最深的酒红 0.2 上下，最淡的瓣 0.9 上下
mx, mn = rgb.max(-1), rgb.min(-1)
span = np.maximum(mx - mn, 1e-6)
sat = np.where(mx > 0, (mx - mn) / np.maximum(mx, 1e-6), 0)
hue = np.where(mx == R, ((G - B) / span) % 6, np.where(mx == G, (B - R) / span + 2, (R - G) / span + 4)) * 60
# 花蕊：金黄的那一撮按色相认出来，哪一身都留着金色
gold = ((hue > 18) & (hue < 62) & (sat > 0.22) & (lum > 0.55) & (al > 0.5)).astype(np.float32)
gold = np.clip(gaussian_filter(gold, 0.8) * 1.4, 0, 1)


def ramp(x, stops):
    """x（0..1）照几个节点上色：stops 是 [(位置, (r, g, b))...]，位置从小到大。"""
    xs = [p for p, _ in stops]
    return np.dstack([np.interp(x, xs, [c[i] / 255 for _, c in stops]) for i in range(3)]).astype(np.float32)


def save(name, col, alpha, gold_rgb):
    g = gold[..., None]
    col = col * (1 - g) + (np.array(gold_rgb, np.float32) / 255) * g
    out = Image.fromarray((np.clip(np.dstack([col, np.maximum(alpha, gold * al)]), 0, 1) * 255).astype(np.uint8), "RGBA")
    if k < 1:
        out = out.resize(size, Image.LANCZOS)
    path = f"static/chongwen/peony-{name}.webp"
    out.save(path, "WEBP", quality=80, method=6, exact=False)
    print(f"{path}：{out.width}×{out.height}，{os.path.getsize(path) // 1024} KB")


# 亮的三个主题：明暗照原画不动，只把酒红换成那个主题的颜色。
# 四个节点照原画的亮度排：最深处、主题的正色（--k-dai）、浅一档（--k-dai-a）、最淡的瓣（比那个主题的纸略深一点，不然瓣化在纸里）；青绿另收过，见下。
TINTS = {
    # 青绿：照主题正色（偏青的绿，色相 169° 上下）直接上，她 12 月 8 日看了嫌绿得过头，定了往黄绿挪、颜色收一点：
    # 四个节点明度不动，饱和度打八折，色相挪到 116°（跟这个主题那张偏黄的纸是一路的）
    "qinglv": [(0.20, (39, 63, 37)), (0.45, (69, 102, 67)), (0.68, (129, 159, 127)), (0.90, (204, 218, 203))],
    "dingxiang": [(0.20, (70, 48, 132)), (0.45, (112, 88, 176)), (0.68, (176, 154, 230)), (0.90, (226, 214, 246))],
    "baizhou": [(0.20, (128, 62, 42)), (0.45, (196, 108, 79)), (0.68, (226, 156, 128)), (0.90, (247, 223, 211))],
}
for name, stops in TINTS.items():
    save(name, ramp(lum, stops), al, (236, 196, 120))

# 黑夜：“透光”那一身（她 12 月 8 日挑的）。原画上颜料越厚（越深的酒红）这里越亮、越实，最淡的瓣只留三成多、透得出底下的黑；
# 颜色走三段蓝（照黑夜主题的 --k-dai）。透不透照的是抹匀了的厚薄（细的纹理只留在颜色里）：透明那一层平顺，图小三分之一，看着一样。
LUM_PALE, LUM_DEEP, THIN = 0.93, 0.30, 0.34
t = np.clip((LUM_PALE - lum) / (LUM_PALE - LUM_DEEP), 0, 1) ** 0.8
soft = gaussian_filter(t, 2.2)
save("heiye", ramp(t, [(0.0, (72, 98, 150)), (0.5, (150, 178, 226)), (1.0, (240, 246, 255))]), al * (THIN + (1 - THIN) * np.clip(soft * 1.25, 0, 1)), (238, 222, 178))
print(f"（原图里裁的是 {x0},{y0}–{x1},{y1}）")

# ---- 斜体数字 ----
opts = subset.Options()
opts.flavor = "woff"
opts.layout_features = ["kern", "lnum"]   # 要齐头的数字（这款字默认就是）、字距
opts.name_IDs = [0, 1, 2, 13, 14]         # 留着版权、授权那几条
opts.notdef_outline = True
font = TTFont(FONT, recalcTimestamp=False)   # 不改字里的“改动时间”：重跑出来的文件一个字节不差，名字里的指纹才不会白换
sub = subset.Subsetter(opts)
sub.populate(text=NUM_CHARS)
sub.subset(font)
font.flavor = "woff"
font.save("static/chongwen/num.woff")
with open(LICENSE, encoding="utf-8") as f:
    lic = f.read()
with open("static/chongwen/OFL-Cormorant.txt", "w", encoding="utf-8") as f:
    f.write(lic)
print(f"static/chongwen/num.woff：{os.path.getsize('static/chongwen/num.woff')} 字节（{NUM_CHARS}）")
