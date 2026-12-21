# 表情包烤进包里：把 meme-library 仓库里的图压成长边 300 的 webp，连同 README 里记的名字、图上的字、氛围，
# 写进 static/memes.json（src/memes.js 打包时把它带上）。
#
# 为什么要烤：没烤进来的那几张，画面上每回都得现去 raw.githubusercontent.com 取（见 src/memes.js 的 memeSrc）。
# 那个地址连不上的手机上，这些表情包就只剩一个框的边；寄给他的那张小图也取不到。烤进来的哪儿都能显示。
# 2026 年 12 月 20 日以前只烤了头 49 张，这一回把仓库里的 101 张补齐。往后往仓库里添了新图，再跑一遍这个。
#
# 已经在 memes.json 里的一张不动（一个字节都不动：号、名字、图都照旧），只把还没有的接在后面，照 README 里的先后。
# 接在后面的每一张带一个 "late": true：头一批是“烤进来的那一批”，后补的这些原来是开机去仓库 README 认的“新添的”，
# 两种在“存过的单子里没有它”的时候规矩不一样（见 src/memeBook.js 开头、src/memes.js 的 LATE_MEMES），所以要分得出来。
# 认“有没有”照文件名去掉扩展名比（跟 src/memes.js 的 newMemesFrom 一个认法：.png 和 .jpg 算同一张）。
# 压法跟头一批一样：长边 300（小图不放大）、webp、质量 70。拿头一批对着原图重压过，大小对得上。
#
# 用法（在 source/ 里；仓库先拷下来：git clone --depth 1 https://github.com/Valerie9391120/meme-library）：
#   python3 tools/bake_memes.py <meme-library 的目录>            # 写 static/memes.json
#   python3 tools/bake_memes.py <meme-library 的目录> --check    # 只看：README 里记着的是不是都烤进来了，不写文件
import base64, io, json, os, re, sys
from PIL import Image, ImageOps

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "static", "memes.json")
SIDE, QUALITY = 300, 70

def stem(f):
    return re.sub(r"\.[a-z0-9]+$", "", str(f or "").lower())

# 跟 src/memes.js 的 parseReadme 一个读法：一张一段，“### 名字”起头，下面 - File / - Text / - Tone
def parse_readme(text):
    out = []
    for block in re.split(r"^### ", text, flags=re.M)[1:]:
        lines = block.split("\n")
        m = {"name": lines[0].strip()}
        for raw in lines:
            l = raw.strip()
            if l.startswith("- File:"): m["file"] = l[7:].strip().replace("`", "")
            elif l.startswith("- Text:"): m["text"] = l[7:].strip()
            elif l.startswith("- Tone:"): m["tone"] = l[7:].strip()
        if m.get("file"): out.append(m)
    return out

def bake(path):
    im = ImageOps.exif_transpose(Image.open(path))
    if im.mode in ("RGBA", "LA", "P"):  # 带透明的垫白底（画面上、寄给他的都是白底）
        rgba = im.convert("RGBA")
        white = Image.new("RGB", rgba.size, (255, 255, 255))
        white.paste(rgba, mask=rgba.split()[3])
        im = white
    else:
        im = im.convert("RGB")
    k = min(1, SIDE / max(im.size))
    im = im.resize((max(1, round(im.width * k)), max(1, round(im.height * k))), Image.LANCZOS)
    buf = io.BytesIO()
    im.save(buf, "WEBP", quality=QUALITY, method=6)
    return base64.b64encode(buf.getvalue()).decode("ascii")

def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    check = "--check" in sys.argv
    if len(args) != 1 or not os.path.isfile(os.path.join(args[0], "README.md")):
        print("给我 meme-library 仓库拷下来的那个目录（里头要有 README.md）")
        return 2
    repo = args[0]
    listed = parse_readme(open(os.path.join(repo, "README.md"), encoding="utf-8").read())
    have = json.loads(open(OUT, encoding="utf-8").read())
    known = {stem(m["file"]) for m in have}
    fresh, seen, missing = [], set(), []
    for m in listed:
        st = stem(m["file"])
        if st in known or st in seen: continue
        seen.add(st)
        if not os.path.isfile(os.path.join(repo, m["file"])): missing.append(m["file"]); continue
        fresh.append(m)
    if missing:
        print("README 里记着、仓库里没有这个文件：" + "、".join(missing))
        return 1
    if check:
        print(f"包里 {len(have)} 张，README 里 {len(listed)} 张，还没烤进来的 {len(fresh)} 张" + ("：" + "、".join(m["file"] for m in fresh) if fresh else ""))
        return 1 if fresh else 0
    added = 0
    for m in fresh:
        b64 = bake(os.path.join(repo, m["file"]))
        # late：后补的（头一批 49 张没有这一项）。见 src/memes.js 的 LATE_MEMES：存过的单子里没有它、也没删过它的，照旧接在单子后头
        have.append({"file": m["file"], "name": m["name"], "text": m.get("text", ""), "tone": m.get("tone", ""), "late": True, "mime": "image/webp", "b64": b64})
        added += len(b64)
    if fresh:
        with open(OUT, "w", encoding="utf-8") as f:
            f.write(json.dumps(have, ensure_ascii=False))  # 跟原来一个写法（不换行、不缩进），原有的那几张一个字节不动
    print(f"添了 {len(fresh)} 张（{added / 1000:.0f} K 字），现在一共 {len(have)} 张")
    return 0

if __name__ == "__main__":
    sys.exit(main())
