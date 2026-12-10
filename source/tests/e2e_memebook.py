# 表情包库（她 11 月 29 日要的，见开发说明“表情包库搬进开封府”那节、src/memeBook.js、src/panels/MemeBook.jsx）：
# 表情包面板头一格是加号，点了进管理页；她传图，名字、图上文字、适用情绪他看着图写（一张一回）；
# 点一格展开看那三样、编辑、重写；“整理”里打勾、移到最前、删除；新添的排最前；删掉的旧聊天里照样显示。
# 他那头：名帖里只列号和名字，照“号-名字”发（[MEME:号-名字]，12 月 10 日起；号做主、名字只当核对，只写名字的旧写法照旧认），细的用 book_look 翻；头像册不抄在名帖里，想换了翻。
# 她给一张改了名、他还照旧名字写：照号写的认得；只写旧名字的认不出，说一声库里没有，她改回去那一条自己就好了。
# 账号、图、话都是编的。先在 source/ 里 npm run build:test，起好两个服务（见开发说明），再：python3 tests/e2e_memebook.py
import json, os, time
from playwright.sync_api import sync_playwright
from mailkit import *

SHOTS = os.environ.get("KFS_SHOTS", "")
errors = []
ART = os.path.abspath(os.path.join(HERE, "..", ".cache", "memebook"))
os.makedirs(ART, exist_ok=True)
BAKED = json.load(open(os.path.join(HERE, "..", "static", "memes.json"), encoding="utf8"))
N0 = len(BAKED)

def make(name, color, box, size=(600, 480), alpha=False):
    from PIL import Image, ImageDraw
    im = Image.new("RGBA" if alpha else "RGB", size, (0, 0, 0, 0) if alpha else color); d = ImageDraw.Draw(im)
    d.ellipse(box, fill=color if alpha else (250, 244, 232)); d.rectangle([20, 20, 90, 60], fill=(40, 40, 60))
    path = os.path.join(ART, name); im.save(path); return path
A = make("a.png", (206, 112, 92), [150, 100, 450, 380])
B = make("b.png", (84, 124, 186), [100, 140, 300, 340])
C = make("c.png", (110, 160, 120), [220, 60, 520, 300], alpha=True)   # 透明底
D = make("d.png", (176, 140, 78), [60, 60, 240, 420])
E = make("e.png", (150, 90, 160), [300, 200, 560, 440])
F = make("f.png", (60, 150, 160), [40, 240, 330, 460])
BAD = os.path.join(ART, "bad.png"); open(BAD, "w").write("这不是一张图")

def shot(page, name):
    if SHOTS:
        os.makedirs(SHOTS, exist_ok=True); page.screenshot(path=os.path.join(SHOTS, name))
def smile(page): page.locator('.kfs-composer button[aria-label="表情包"]').tap(); page.wait_for_timeout(350)
DIG = "const dig = (u) => (u && u.length > 80 ? u.slice(0, 22) + ':' + u.length + ':' + u.slice(-24) : u || '');"
PANEL = """() => { %s const p = document.querySelector('.kfs-meme-panel'); if (!p) return null; const bs = [...p.querySelectorAll('.grid button')];
  return { plusFirst: bs.length > 0 && bs[0].classList.contains('kfs-meme-plus'), n: bs.length - 1, names: bs.slice(1).map((b) => b.getAttribute('aria-label')), srcs: bs.slice(1, 6).map((b) => dig(b.querySelector('img').getAttribute('src'))) }; }""" % DIG
BOOK = """() => { %s const g = document.querySelector('.kfs-memebook'); if (!g) return null;
  const q = (el) => { const b = el.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)]; };
  const kids = [...g.querySelector('.kfs-memebook-grid').children];
  const tiles = kids.filter((k) => k.classList.contains('kfs-memebook-tile'));
  const d = g.querySelector('.kfs-memebook-detail'); const box = d && d.querySelector('.kfs-memebook-desc');
  const t = (c) => { const e = box.querySelector('div.kfs-memebook-' + c); return e ? e.textContent : ''; };
  return { count: g.querySelector('.kfs-memebook-count').textContent, addFirst: kids[0].classList.contains('kfs-memebook-add'), add: !!g.querySelector('.kfs-memebook-add'),
    tidy: g.querySelector('.kfs-memebook-tidy').textContent.trim(), bar: [...g.querySelectorAll('.kfs-memebook-bar button')].map((b) => ({ t: b.textContent.trim(), off: b.disabled })),
    say: (g.querySelector('.kfs-memebook-say') || {}).textContent || '', n: tiles.length,
    tiles: tiles.slice(0, 12).map((b) => ({ file: b.dataset.file, state: b.dataset.state, cap: b.querySelector('.kfs-memebook-cap').textContent.trim(), flag: (b.querySelector('.kfs-memebook-flag') || {}).textContent || '',
      on: b.getAttribute('aria-pressed') === 'true', tick: !!b.querySelector('.kfs-memebook-tick'), at: q(b), src: b.querySelector('img') ? dig(b.querySelector('img').getAttribute('src')) : '' })),
    detailAt: d ? kids.indexOf(d) : -1, detail: d ? { at: q(d), state: box.dataset.state, pic: q(d.querySelector('.kfs-memebook-pic')), box: q(box), name: t('name'), text: t('text'), tone: t('tone'),
      busy: !!box.querySelector('.kfs-memebook-busy'), err: (box.querySelector('.kfs-memebook-err') || {}).textContent || '', note: (box.querySelector('.kfs-memebook-note') || {}).textContent || '',
      acts: [...box.querySelectorAll('.kfs-memebook-acts button')].map((b) => ({ t: b.textContent.trim(), off: b.disabled, at: q(b) })) } : null }; }""" % DIG
def panel(page): return page.evaluate(PANEL)
def book(page): return page.evaluate(BOOK)
def tile(page, i): return page.locator(".kfs-memebook-tile").nth(i)
def by_cap(page, cap): return next(t for t in book(page)["tiles"] if t["cap"] == cap)
def open_book(page):
    if not page.locator(".kfs-meme-panel").count(): smile(page)
    page.locator(".kfs-meme-plus").tap()
    page.locator(".kfs-memebook").wait_for(timeout=5000); page.wait_for_timeout(450)
def close_book(page):
    page.get_by_role("button", name="关闭").click(); page.wait_for_timeout(450)
def add(page, paths):
    with page.expect_file_chooser(timeout=5000) as fc:
        page.locator(".kfs-memebook-add").click()
    fc.value.set_files(paths); page.wait_for_timeout(500)
def settle(page, timeout=30000):
    return wait_js(page, "!document.querySelector('.kfs-memebook-tile[data-state=\"busy\"]')", timeout)
def saved(page): return json.loads(page.evaluate(KV, "kfs2:memes") or "null")
# 每一张的号（另存的一条）：{ 编号: 号 }
def nos(page): return (json.loads(page.evaluate(KV, "kfs2:memeno") or "null") or {}).get("map", {})
MISSING = "他想发表情包「%s」，库里没有这一张"
def is_desc(c): return any((x.get("text") or "").startswith("【给表情包起名字、写描述】") for x in c["body"].get("system", []) if isinstance(x, dict))
def desc_calls(): return [c for c in calls() if is_desc(c)]
def chats(): return [c for c in calls() if not is_desc(c) and not c["body"].get("ping")]
def static_of(c): return c["body"]["system"][0]["text"]
def tail_of(st): return st[st.rindex("\n\n") + 2:]
def blocks(m): return m["content"] if isinstance(m["content"], list) else [{"type": "text", "text": m["content"]}]
# 聊天记录里的表情包（她发的、他发的）：图的地址，照先后
BUBBLES = """() => { %s return [...document.querySelectorAll('[data-kfs-bubble] img')].filter((i) => parseFloat(i.style.width) === 140).map((i) => ({ who: i.closest('[data-kfs-bubble]').dataset.kfsBubble, src: dig(i.getAttribute('src')), ok: i.naturalWidth > 0 })); }""" % DIG
def bubbles(page): return page.evaluate(BUBBLES)
NOTES = "() => [...document.querySelectorAll('.kfs-call-note')].map((e) => e.textContent.trim())"

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"]) if CHROME else p.chromium.launch(args=["--no-sandbox"])
    mock("/__debug/reset")
    ctx = browser.new_context(**IPHONE); ctx.add_init_script(STUB)
    # 开封府一开机会去仓库读 README 认新添的表情包：这头通不通网、仓库里眼下有几张都是变数，这两台一律读不到（最后另开一台喂一份假的 README）
    ctx.route("**/raw.githubusercontent.com/**", lambda r: r.abort())
    pa = ctx.new_page(); pa.on("pageerror", lambda e: errors.append(str(e)))
    first_time(pa)
    chat(pa, "在吗")

    # ---- 没动过：名帖只列号和名字；面板头一格是加号 ----
    st0 = static_of(chats()[-1]); tail0 = tail_of(st0)
    ok(tail0.startswith("表情包库（这里只列号和名字，一项写成“号-名字”。") and tail0.split("\n")[1] == "、".join(f"{i + 1}-{m['name']}" for i, m in enumerate(BAKED)) and BAKED[0]["file"] not in st0 and "表情包索引（文件名" not in st0 and "[MEME:号-名字]" in st0,
       f"名帖最后是表情包库那一段：抬头，下面一行 {N0} 项“号-名字”（原来那批照先后是 1 到 {N0} 号）；一个文件名都没有，【回复格式】里教的是照“号-名字”发")
    n0 = nos(pa)
    ok(len(n0) == N0 and n0.get(BAKED[0]["file"]) == 1 and n0.get(BAKED[-1]["file"]) == N0 and saved(pa) is None, f"头一回开机就把号对好、另存了一条；表情包库那一份没动（{len(n0)}）")
    names_ = [t["name"] for t in chats()[-1]["body"]["tools"]]
    ok("book_look" in names_ and names_[-3:] == ["book_look", "dibao_read", "dibao_keep"], f"平常聊天带着翻库那一样（排在翻邸报那两样前面，12 月 1 日起邸报那两样排最后）（{names_[-3:]}）")
    smile(pa)
    p0 = panel(pa)
    ok(p0["plusFirst"] and p0["n"] == N0 and p0["names"][0] == BAKED[0]["name"], f"表情包面板：头一格是加号，后面是原来那 {N0} 张")
    shot(pa, "01-panel.png")

    # ---- 点加号：管理页 ----
    open_book(pa)
    b0 = book(pa)
    ok(b0["count"] == f"{N0} 张" and b0["addFirst"] and b0["n"] == N0 and b0["tidy"] == "整理" and b0["tiles"][0]["cap"] == BAKED[0]["name"] and b0["tiles"][0]["state"] == "has" and saved(pa) is None,
       f"点加号进管理页：写着 {N0} 张，头一格是加号，右上角“整理”，每格底下是名字；没动过的时候单子还没存")
    shot(pa, "02-book.png")

    # ---- 一次添两张：自动叫他起名字写描述，一张一回 ----
    n_before = len(desc_calls())
    mock("/__debug/claude-hold?ms=20000&kind=desc")
    add(pa, [A, B])
    wait_js(pa, "document.querySelectorAll('.kfs-memebook-tile[data-state=\"busy\"]').length === 2", 8000)
    b1 = book(pa)
    ok(b1["n"] == N0 + 2 and [t["state"] for t in b1["tiles"][:2]] == ["busy", "busy"] and b1["tiles"][0]["flag"] == "写着呢" and b1["tiles"][0]["cap"] == "" and b1["count"] == f"{N0} 张，还有 2 张没名字",
       f"一次选两张：都排到最前面，盖着“写着呢”，还没名字（{b1['count']}）")
    smile_n = panel(pa)
    ok(smile_n is None or smile_n["n"] == N0, "还没名字的不进面板")
    shot(pa, "03-writing.png")
    mock("/__debug/claude-release")
    ok(settle(pa), "他写完了")
    pa.wait_for_timeout(400)
    b2 = book(pa)
    caps = [t["cap"] for t in b2["tiles"][:2]]
    ok(all(c.startswith("测试图") for c in caps) and caps[0] != caps[1] and b2["count"] == f"{N0 + 2} 张" and [t["state"] for t in b2["tiles"][:2]] == ["has", "has"], f"写回来：两张各有各的名字（{caps}），算进张数")
    dc = desc_calls()[n_before:]
    one = dc[0]["body"]
    ok(len(dc) == 2 and one["tool_choice"] == {"type": "none"} and one["system"][0]["text"].startswith("【开封府】") and len(one["messages"]) == 1
       and [b["type"] for b in one["messages"][0]["content"]] == ["text", "image"] and one["messages"][0]["content"][0]["text"] == "〔表情包库里的新图〕" and one["messages"][0]["content"][1]["source"]["media_type"] == "image/jpeg",
       "寄给他的：一张一回，名帖照旧，后面跟那段要求，一行记号加这张图，这一回不许调工具")
    sv = saved(pa)
    f0, f1 = sv["list"][0]["file"], sv["list"][1]["file"]
    pic0 = pa.evaluate(KV, "kfs2:memes:" + f0)
    ok(sv["v"] == 1 and len(sv["list"]) == N0 + 2 and f0.startswith("u") and sv["list"][0]["pic"] == 1 and sv["list"][0]["name"] == caps[0] and "pic" not in sv["list"][2] and sv["list"][2]["file"] == BAKED[0]["file"]
       and "base64" not in json.dumps(sv) and pic0.startswith("data:image/jpeg;base64,"), "存法：单子一条（新添的在最前、记着 pic，原来那批照旧是文件名），图一张一条（jpeg）")
    dim = pa.evaluate("(u) => new Promise((r) => { const i = new Image(); i.onload = () => r([i.width, i.height]); i.src = u; })", pic0)
    ok(max(dim) == 400 and dim == [400, 320], f"图压到长边 400（{dim}）")

    # ---- 点一格：那一行底下展开 ----
    tile(pa, 0).tap(); pa.wait_for_timeout(400)
    b3 = book(pa); d = b3["detail"]
    ok(d and b3["detailAt"] == 4 and d["state"] == "has" and d["name"] == caps[0] and d["text"].startswith("（测试）图上的字") and d["tone"] == "开心、测试" and [a["t"] for a in d["acts"]] == ["编辑", "重写"]
       and d["pic"][0] < d["box"][0] and d["pic"][2] == 116 and d["at"][1] >= b3["tiles"][0]["at"][1] + b3["tiles"][0]["at"][3] - 1 and d["at"][1] < b3["tiles"][3]["at"][1] + 400 and b3["tiles"][3]["at"][1] > d["at"][1] + 100,
       "点一格：那一行底下展开，左边图、右边名字／图上文字／适用情绪，右下角“编辑”“重写”；下一行往下让")
    shot(pa, "04-detail.png")
    tile(pa, 5).tap(); pa.wait_for_timeout(350)
    b3b = book(pa)
    ok(b3b["detail"]["name"] == BAKED[3]["name"] and b3b["detailAt"] == 8 and len([t for t in b3b["tiles"] if t["on"]]) == 1, "点另一格：换成那一张，一次只展开一张；原来那批也看得到那三样")
    tile(pa, 5).tap(); pa.wait_for_timeout(300)
    ok(book(pa)["detail"] is None, "再点一下收起")

    # ---- 编辑 ----
    tile(pa, 0).tap(); pa.wait_for_timeout(350)
    pa.locator(".kfs-memebook-edit").tap(); pa.wait_for_timeout(250)
    ok(book(pa)["detail"]["state"] == "edit" and pa.locator("input.kfs-memebook-name").input_value() == caps[0], "点“编辑”：三样就地变成输入框")
    pa.locator("input.kfs-memebook-name").fill(BAKED[0]["name"]); pa.locator(".kfs-memebook-done").tap(); pa.wait_for_timeout(250)
    ok(book(pa)["detail"]["note"] == "库里已经有叫这个名字的了" and book(pa)["detail"]["state"] == "edit", "名字跟库里别的重了：说一声，没改")
    pa.locator("input.kfs-memebook-name").fill("  "); pa.locator(".kfs-memebook-done").tap(); pa.wait_for_timeout(250)
    ok(book(pa)["detail"]["note"].startswith("得有个名字"), "名字清空了：不行")
    pa.locator("input.kfs-memebook-name").fill("我的 [小猪]"); pa.locator("textarea.kfs-memebook-text").fill("哼"); pa.locator("textarea.kfs-memebook-tone").fill("撒娇、得意")
    pa.locator(".kfs-memebook-done").tap(); pa.wait_for_timeout(350)
    d = book(pa)["detail"]
    ok(d["state"] == "has" and d["name"] == "我的小猪" and d["text"] == "哼" and d["tone"] == "撒娇、得意" and book(pa)["tiles"][0]["cap"] == "我的小猪" and saved(pa)["list"][0]["name"] == "我的小猪", "她自己改：名字里的空白和方括号去掉，三样都存上")
    # ---- 重写 ----
    n_before = len(desc_calls())
    pa.locator(".kfs-memebook-redo").tap()
    ok(wait_js(pa, "document.querySelector('.kfs-memebook-desc').dataset.state === 'has' && document.querySelector('div.kfs-memebook-text').textContent === '重写的字'", 20000), "点“重写”：他重写了一遍")
    redo = desc_calls()[n_before:]
    ok(len(redo) == 1 and "上一回你写的是：\n名字：我的小猪\n图上文字：哼\n适用情绪：撒娇、得意\n她想让你重新写一遍" in redo[0]["body"]["system"][1]["text"] and book(pa)["detail"]["name"].endswith("改"), "重写的那一回：要求后面接着上一回写的三行")
    pa.locator(".kfs-memebook-edit").tap(); pa.wait_for_timeout(200)
    pa.locator("input.kfs-memebook-name").fill("我的小猪"); pa.locator(".kfs-memebook-done").tap(); pa.wait_for_timeout(300)
    close_book(pa)

    # ---- 面板：新添的在最前；发出去 ----
    p1 = panel(pa)
    ok(p1["n"] == N0 + 2 and p1["names"][:2] == ["我的小猪", caps[1]] and p1["srcs"][0].startswith("data:image/jpeg"), "面板：新添的两张排在加号后面最前头")
    n_chat = len(chats())
    pa.locator(".kfs-meme-panel .grid button:not(.kfs-meme-plus)").first.tap()
    wait_mock(lambda: len(chats()) > n_chat); pa.wait_for_timeout(2500)
    last = chats()[-1]["body"]
    her = [m for m in last["messages"] if m["role"] == "user"][-1]
    hb = blocks(her)
    ok(hb[0]["type"] == "image" and hb[0]["source"]["data"] == pic0.split(",", 1)[1] and hb[1]["text"] == "[她发了一张表情包：我的小猪，图上写着“重写的字”]",
       f"她发新添的那一张：寄给他的是那张图，加一句“名字，图上写着什么”（{hb[1].get('text')}）")
    nn = nos(pa)
    ok(len(nn) == N0 + 2 and sorted([nn[f0], nn[f1]]) == [N0 + 1, N0 + 2] and all(nn[m["file"]] == i + 1 for i, m in enumerate(BAKED)), f"她添的两张接着往后给号（{nn[f0]}、{nn[f1]}），原来那批的号不动")
    ok(tail_of(static_of(chats()[-1])).split("\n")[1].startswith(f"{nn[f0]}-我的小猪、{nn[f1]}-{caps[1]}、1-{BAKED[0]['name']}") and f0 not in json.dumps(last, ensure_ascii=False) and '"no"' not in pa.evaluate(KV, "kfs2:memes"),
       "名帖里跟着添上了（号-名字），排在最前；编号不寄给他；号不写进表情包库那一份里")
    bb = bubbles(pa)
    ok(len(bb) == 1 and bb[0]["who"] == "her" and bb[0]["src"].startswith("data:image/jpeg") and bb[0]["ok"], "对话里那一张显示得出来")
    pa.mouse.click(200, 300); pa.wait_for_timeout(400)

    # ---- 他照名字发；原来那批照文件名发的照旧认 ----
    say(pa, f"原样回：给你[MEME:我的小猪]还有[MEME:{BAKED[1]['file']}]再来[MEME:{BAKED[2]['name']}]和[MEME:没有这一张]")
    wait_js(pa, "document.querySelectorAll('[data-kfs-bubble=\"him\"] img').length >= 3", 20000); pa.wait_for_timeout(1500)
    bb = bubbles(pa)
    his = [b for b in bb if b["who"] == "him"]
    cid, msgs = chat_of(pa)
    items = [it["file"] for it in msgs[-1]["items"] if it["type"] == "meme"]
    ok(items == [f0, BAKED[1]["file"], BAKED[2]["file"], "没有这一张"] and len(his) == 3 and his[0]["src"] == bb[0]["src"] and all(h["ok"] for h in his) and pa.get_by_text(MISSING % "没有这一张").count() == 1,
       f"旧写法照旧认：只写名字的认成库里那一张；原来那批写文件名、写名字都认；库里没有的说一声库里没有这一张（{items}）")
    # ---- 照“号-名字”发：号做主，名字只当核对 ----
    say(pa, f"原样回：一[MEME:{nn[f0]}-我的小猪]二[MEME:{nn[f0]}-早就不叫这个了]三[MEME:999-{BAKED[2]['name']}]四[MEME:{nn[f0]}-{BAKED[1]['name']}]五[MEME:2]六[MEME:999-没这张]")
    wait_js(pa, "document.querySelectorAll('[data-kfs-bubble=\"him\"] img').length >= 8", 20000); pa.wait_for_timeout(1500)
    cid, msgs = chat_of(pa)
    items = [it["file"] for it in msgs[-1]["items"] if it["type"] == "meme"]
    ok(items == [f0, f0, BAKED[2]["file"], BAKED[1]["file"], BAKED[1]["file"], "999-没这张"] and pa.get_by_text(MISSING % "999-没这张").count() == 1 and all(b["ok"] for b in bubbles(pa)),
       f"照“号-名字”发：号对就是那一张（后头名字写岔了也认）；号后头的名字是别的一张的，照名字认；号没有的照名字认；只写号也认；都对不上的说库里没有（{items}）")
    chat(pa, "嗯")
    sent = json.dumps([m for m in chats()[-1]["body"]["messages"] if m["role"] == "assistant"], ensure_ascii=False)
    ok(sent.count(f"[MEME:{nn[f0]}-我的小猪]") == 3 and sent.count(f"[MEME:2-{BAKED[1]['name']}]") == 3 and sent.count(f"[MEME:3-{BAKED[2]['name']}]") == 2 and BAKED[1]["file"] not in sent and "[MEME:没有这一张]" in sent and "[MEME:999-没这张]" in sent and "早就不叫这个了" not in sent,
       "他发过的表情包，下一轮寄回去写的都是眼下的“号-名字”（他当时写的是文件名、旧名字、抄岔了的号都一样）；认不出的原样")

    # ---- 她给一张改了名，他还照旧名字写（12 月 10 日她碰上的那一回）----
    open_book(pa)
    tile(pa, 0).tap(); pa.wait_for_timeout(350)
    ok(pa.locator(".kfs-memebook-no").text_content().strip() == f"{nn[f0]} 号", "管理页里那一张的名字后头写着它的号")
    shot(pa, "04a-no.png")
    pa.locator(".kfs-memebook-edit").tap(); pa.wait_for_timeout(250)
    pa.locator("input.kfs-memebook-name").fill("改了名的小猪"); pa.locator(".kfs-memebook-done").tap(); pa.wait_for_timeout(350)
    close_book(pa); pa.mouse.click(200, 300); pa.wait_for_timeout(400)
    ok(nos(pa)[f0] == nn[f0] and saved(pa)["list"][0]["name"] == "改了名的小猪", "改了名：号不变")
    imgs_before = len([b for b in bubbles(pa) if b["who"] == "him"])
    say(pa, f"原样回：旧名[MEME:我的小猪]带号[MEME:{nn[f0]}-我的小猪]")
    pa.get_by_text(MISSING % "我的小猪").wait_for(timeout=20000); pa.wait_for_timeout(1500)
    shot(pa, "05a-renamed.png")
    cid, msgs = chat_of(pa)
    items = [it["file"] for it in msgs[-1]["items"] if it["type"] == "meme"]
    ok(items == ["我的小猪", f0] and len([b for b in bubbles(pa) if b["who"] == "him"]) == imgs_before + 1, f"改名以后他还照旧名字写：带着号的那一个认得出（号做主）；只写旧名字的认不出，说一声库里没有（{items}）")
    chat(pa, "哦")
    sent = json.dumps([m for m in chats()[-1]["body"]["messages"] if m["role"] == "assistant"], ensure_ascii=False)
    ok(f"[MEME:{nn[f0]}-改了名的小猪]" in sent and f"[MEME:{nn[f0]}-我的小猪]" not in sent and "[MEME:我的小猪]" in sent, "寄回去的旧话里那一张换成了新名字（他不会再从自己的旧话里学到旧名字）；认不出的那一个原样")
    open_book(pa)
    tile(pa, 0).tap(); pa.wait_for_timeout(350)
    pa.locator(".kfs-memebook-edit").tap(); pa.wait_for_timeout(250)
    pa.locator("input.kfs-memebook-name").fill("我的小猪"); pa.locator(".kfs-memebook-done").tap(); pa.wait_for_timeout(350)
    close_book(pa); pa.mouse.click(200, 300); pa.wait_for_timeout(600)
    cid, msgs2 = chat_of(pa)
    ok(pa.get_by_text(MISSING % "我的小猪").count() == 0 and len([b for b in bubbles(pa) if b["who"] == "him"]) == imgs_before + 2 and all(b["ok"] for b in bubbles(pa)) and [it["file"] for m in msgs2 if m["id"] == msgs[-1]["id"] for it in m["items"] if it["type"] == "meme"] == ["我的小猪", f0],
       "她把名字改回去：认不出的那一条自己好了（画的时候照眼下的库再认一回，不用重开；存着的那一条没动）")
    chat(pa, "好了")
    sent = json.dumps([m for m in chats()[-1]["body"]["messages"] if m["role"] == "assistant"], ensure_ascii=False)
    ok("[MEME:我的小猪]" not in sent and f"[MEME:{nn[f0]}-改了名的小猪]" not in sent and sent.count(f"[MEME:{nn[f0]}-我的小猪]") == 5, "寄回去的旧话里也都认回来了，写的是眼下的号和名字")

    # ---- 他翻库 ----
    say(pa, "翻表情包 重写")
    pa.get_by_text("（测试翻库）").last.wait_for(timeout=20000); pa.wait_for_timeout(1500)
    cid, msgs = chat_of(pa)
    step = [m for m in msgs if m.get("stop") == "tool_use"][-1]; c = step["calls"][0]
    ok(c["name"] == "book_look" and c["input"] == {"book": "memes", "query": "重写"} and c["note"] == "翻了表情包库" and not c.get("err") and f"{nn[f0]}-我的小猪｜图上文字：重写的字｜适用情绪：" in c["out"] and "照抄每行最前头那一截" in c["out"] and f0 not in c["out"],
       f"他翻表情包库（带着词）：翻回来一张一行（名字｜图上文字｜适用情绪），聊天里记一行“翻了表情包库”")
    ok(pa.get_by_text("翻了表情包库").count() >= 1 and [it["file"] for it in msgs[-1]["items"] if it["type"] == "meme"] != [] , "翻完照翻到的名字发了一张")
    say(pa, "翻头像册")
    pa.get_by_text("（测试翻库）头像册里眼下还没有能换的图。").last.wait_for(timeout=20000); pa.wait_for_timeout(800)
    cid, msgs = chat_of(pa)
    c = [m for m in msgs if m.get("stop") == "tool_use"][-1]["calls"][0]
    ok(c["input"] == {"book": "avatars"} and c["note"] == "翻了头像册" and pa.get_by_text("翻了头像册").count() >= 1, "他翻头像册：册子空着照实说，聊天里记一行“翻了头像册”")
    say(pa, "翻到一半的库")
    pa.get_by_text("翻着翻着").last.wait_for(timeout=20000); pa.wait_for_timeout(800)
    cid, msgs = chat_of(pa)
    ok(msgs[-1].get("stop") != "tool_use" and msgs[-1]["calls"][0]["err"] and msgs[-1]["calls"][0]["note"] == "想翻库，没翻成", "回话写到上限被截断的那一回：不替他翻")
    shot(pa, "05-chat.png")

    # ---- 整理：打勾、移到最前、删除 ----
    open_book(pa)
    pa.locator(".kfs-memebook-tidy").tap(); pa.wait_for_timeout(300)
    t0 = book(pa)
    ok(t0["tidy"] == "完成" and not t0["add"] and t0["count"] == "点一张打勾" and [x["t"] for x in t0["bar"]] == ["移到最前", "删除"] and all(x["off"] for x in t0["bar"]) and all(t["tick"] for t in t0["tiles"]),
       "点“整理”：加号收起，每格右上角一个方格，底下“移到最前”“删除”（没选的时候点不了），右上角变“完成”")
    tile(pa, 4).tap(); tile(pa, 6).tap(); pa.wait_for_timeout(250)
    t1 = book(pa)
    ok(t1["count"] == "选了 2 张" and [t["on"] for t in t1["tiles"][:8]] == [False, False, False, False, True, False, True, False] and t1["detail"] is None and not t1["bar"][0]["off"], "整理里点一格是打勾，不展开")
    shot(pa, "06-tidy.png")
    pa.locator(".kfs-memebook-front").tap(); pa.wait_for_timeout(350)
    t2 = book(pa)
    ok([t["cap"] for t in t2["tiles"][:4]] == [BAKED[2]["name"], BAKED[4]["name"], "我的小猪", caps[1]] and t2["count"] == "点一张打勾" and [e["file"] for e in saved(pa)["list"][:2]] == [BAKED[2]["file"], BAKED[4]["file"]],
       "移到最前：挑中的两张照原来的先后排到最前面，勾清掉，还在整理里")
    tile(pa, 2).tap(); tile(pa, 5).tap(); pa.wait_for_timeout(200)
    pa.locator(".kfs-memebook-drop").tap(); pa.wait_for_timeout(250)
    ok(book(pa)["bar"][1]["t"] == "再点一次删掉" and book(pa)["n"] == N0 + 2, "点“删除”：先变成“再点一次删掉”")
    pa.wait_for_timeout(3200)
    ok(book(pa)["bar"][1]["t"] == "删除", "三秒没点收回去")
    pa.locator(".kfs-memebook-drop").tap(); pa.wait_for_timeout(200); pa.locator(".kfs-memebook-drop").tap(); pa.wait_for_timeout(400)
    t3 = book(pa); sv = saved(pa)
    ok(t3["n"] == N0 and "我的小猪" not in [t["cap"] for t in t3["tiles"]] and [e["file"] for e in sv["gone"]] == [f0, BAKED[1]["file"]] and sv["gone"][0]["name"] == "我的小猪" and pa.evaluate(KV, "kfs2:memes:" + f0) == pic0,
       "再点才删：两张都没了；单子里挪到删掉的那一栏，图留着")
    pa.locator(".kfs-memebook-tidy").tap(); pa.wait_for_timeout(300)
    ok(book(pa)["tidy"] == "整理" and book(pa)["add"] and not book(pa)["tiles"][0]["tick"], "点“完成”：回到平常的样子")
    close_book(pa)
    p2 = panel(pa)
    ok(p2["n"] == N0 and "我的小猪" not in p2["names"] and p2["names"][:3] == [BAKED[2]["name"], BAKED[4]["name"], caps[1]], "面板跟着变：删掉的没了，先后照新的")
    pa.mouse.click(200, 300); pa.wait_for_timeout(400)
    bb = bubbles(pa)
    ok(len([b for b in bb if b["ok"] and b["src"] == bb[0]["src"]]) >= 2, "删掉的那一张：旧聊天里她发的、他发的照样显示")
    chat(pa, "还在吗")
    lastb = chats()[-1]["body"]
    names_now = tail_of(static_of(chats()[-1])).split("\n")[1].split("、")
    ok("我的小猪" not in names_now and BAKED[1]["name"] not in names_now and "[她发了一张表情包：我的小猪，图上写着“重写的字”]" in json.dumps(lastb, ensure_ascii=False), "他的单子里没有删掉的了；旧话里那一句照样叫得出名字")
    say(pa, f"原样回：再发[MEME:我的小猪]和[MEME:{nn[f0]}]")
    pa.get_by_text(MISSING % str(nn[f0])).wait_for(timeout=20000); pa.wait_for_timeout(800)
    # “我的小猪”那一句有两处：这一回新写的，加上前头改名那一回只写了旧名字、后来认回来的那一条（那张删了，它又认不出了）
    seen = (pa.get_by_text(MISSING % "我的小猪").count(), pa.get_by_text(MISSING % str(nn[f0])).count(), nos(pa).get(f0), [t for t in pa.evaluate("[...document.querySelectorAll('.kfs-meme-missing')].map((e) => e.textContent)")])
    ok(seen[0] == 2 and seen[1] == 1 and seen[2] == nn[f0], f"删掉以后他再照名字、照号写：都不认；那个号留着不给别的用（{seen}）")
    pa.wait_for_timeout(1200)

    # ---- 没写成、不照格式、名字重了 ----
    open_book(pa)
    mock("/__debug/claude-fail?kind=desc")
    add(pa, [C]); settle(pa)
    pa.wait_for_timeout(300)
    e0 = book(pa)
    ok(e0["tiles"][0]["state"] == "err" and e0["tiles"][0]["flag"] == "没写成" and e0["count"] == f"{N0} 张，还有 1 张没名字", "那边太挤没写成：那一格盖着“没写成”，不进张数")
    tile(pa, 0).tap(); pa.wait_for_timeout(350)
    d = book(pa)["detail"]
    ok(d["state"] == "none" and d["err"].startswith("没写成：") and [a["t"] for a in d["acts"]] == ["我来写", "叫他写"], f"点开：写着缘故（{d['err']}），右下角“我来写”“叫他写”")
    mock("/__debug/claude-fail?kind=desc-bad")
    pa.locator(".kfs-memebook-redo").tap(); settle(pa); pa.wait_for_timeout(300)
    ok("没照“名字”“图上文字”“适用情绪”三行写" in book(pa)["detail"]["err"], "他不照三行写：照实说")
    mock("/__debug/claude-fail?kind=meme-dup")
    n_before = len(desc_calls())
    pa.locator(".kfs-memebook-redo").tap(); settle(pa); pa.wait_for_timeout(300)
    dup = desc_calls()[n_before:]
    ok(len(dup) == 2 and "「高调路过」这个名字库里已经有一张在用了" in dup[1]["body"]["system"][1]["text"] and book(pa)["detail"]["name"].endswith("换") and book(pa)["detail"]["state"] == "has",
       f"他起的名字跟库里的重了：再问一回叫他换一个（{book(pa)['detail']['name']}）")
    pic_c = pa.evaluate(KV, "kfs2:memes:" + saved(pa)["list"][0]["file"])
    white = pa.evaluate("(u) => new Promise((r) => { const i = new Image(); i.onload = () => { const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const x = c.getContext('2d'); x.drawImage(i, 0, 0); r([...x.getImageData(3, i.height - 3, 1, 1).data]); }; i.src = u; })", pic_c)
    ok(min(white[:3]) > 240, f"透明底的图垫的是白底，不是黑的（{white}）")
    mock("/__debug/claude-fail?kind=meme-dup2")
    add(pa, [D]); settle(pa); pa.wait_for_timeout(300)
    ok(book(pa)["tiles"][0]["cap"] == "高调路过2", f"叫他换他还起这个名字：后面添个数（{book(pa)['tiles'][0]['cap']}）")
    mock("/__debug/claude-fail")
    # 她自己写
    add(pa, [E]); settle(pa); pa.wait_for_timeout(300)
    # ---- 读不出来的、库里已经有的 ----
    add(pa, [BAD, E]); settle(pa); pa.wait_for_timeout(300)
    ok(book(pa)["say"] == "有 1 张读不出来，1 张库里已经有了，没添" and book(pa)["n"] == N0 + 3, f"不是图的、同一张图：说一声，没添（{book(pa)['say']}）")
    shot(pa, "07-book-after.png")
    close_book(pa)

    # ---- 重开都在；另一台设备同一份 ----
    names_a = panel(pa)["names"]
    pa.mouse.click(200, 300); pa.wait_for_timeout(300)
    wait_mock(lambda: True, 1)
    pa.wait_for_timeout(2500)
    pa.reload(); kite(pa)
    smile(pa)
    ok(wait_js(pa, "document.querySelectorAll('.kfs-meme-panel .grid button').length === %d" % (N0 + 4), 10000) and panel(pa)["names"] == names_a and panel(pa)["srcs"][0].startswith("data:image/jpeg"), "划掉重开：库照旧，她添的图也在")
    ctx2 = browser.new_context(**IPHONE); ctx2.add_init_script(STUB)
    ctx2.route("**/raw.githubusercontent.com/**", lambda r: r.abort())
    pb = ctx2.new_page(); pb.on("pageerror", lambda e: errors.append(str(e)))
    second_device(pb)
    smile(pb)
    ok(wait_js(pb, "document.querySelectorAll('.kfs-meme-panel .grid button').length === %d" % (N0 + 4), 15000) and panel(pb)["names"] == names_a, "另一台设备：同一份库，先后一样，她添的图也到了")
    # 那台添一张，这台跟着有
    open_book(pb); add(pb, [F]); settle(pb); pb.wait_for_timeout(500)
    new_name = book(pb)["tiles"][0]["cap"]
    close_book(pb)
    got = False
    for _ in range(40):
        pa.evaluate("document.dispatchEvent(new Event('visibilitychange'))"); pa.wait_for_timeout(500)
        got = pa.evaluate("(() => { const b = document.querySelectorAll('.kfs-meme-panel .grid button'); return b.length === %d && b[1].getAttribute('aria-label') === %s; })()" % (N0 + 5, json.dumps(new_name)))
        if got: break
    ok(got,
       f"那台添了一张（{new_name}），这台开着的面板自己跟着多一张")
    shot(pb, "08-second.png")

    # ---- 仓库 README 里新认的：照旧接在最后，删了不再长回来 ----
    README = "# 库\n\n### 仓库里新来的\n- File: `gh_new_one.png`\n- Text: 你好呀\n- Tone: 打招呼\n\n### 换了扩展名的老图\n- File: `%s`\n- Text: x\n- Tone: y\n" % BAKED[5]["file"].rsplit(".", 1)[0] + ".png"
    ctx3 = browser.new_context(**IPHONE); ctx3.add_init_script(STUB)
    ctx3.route("**/raw.githubusercontent.com/**", lambda r: r.fulfill(status=200, content_type="text/plain; charset=utf-8", body=README) if r.request.url.endswith("README.md") else r.fulfill(status=200, content_type="image/png", body=open(A, "rb").read()))
    pc = ctx3.new_page(); pc.on("pageerror", lambda e: errors.append(str(e)))
    second_device(pc)
    smile(pc)
    ok(wait_js(pc, "(() => { const b = document.querySelectorAll('.kfs-meme-panel .grid button'); return b.length === %d && b[b.length - 1].getAttribute('aria-label') === '仓库里新来的'; })()" % (N0 + 6), 15000),
       "仓库 README 里新添的一张：照旧认，接在最后；只是换了扩展名的不算新的")
    open_book(pc)
    pc.locator(".kfs-memebook-tidy").tap(); pc.wait_for_timeout(250)
    pc.locator('.kfs-memebook-tile[data-file="gh_new_one.png"]').scroll_into_view_if_needed(); pc.locator('.kfs-memebook-tile[data-file="gh_new_one.png"]').tap()
    pc.locator(".kfs-memebook-drop").tap(); pc.wait_for_timeout(200); pc.locator(".kfs-memebook-drop").tap(); pc.wait_for_timeout(600)
    pc.get_by_role("button", name="关闭").click(); pc.wait_for_timeout(2500)
    pc.reload(); kite(pc); smile(pc); pc.wait_for_timeout(1500)
    ok(panel(pc)["n"] == N0 + 4 and "仓库里新来的" not in panel(pc)["names"], "把它删了：重开以后 README 里还有，也不再长回来")

    if errors: print("页面报错：", errors[:3])
    else: print("页面没有报错")
    ok(not errors, "页面没有报错")
    browser.close()
print(f"\n通过 {count['passed']}  失败 {count['failed']}")
raise SystemExit(1 if count["failed"] else 0)
