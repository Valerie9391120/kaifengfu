# 电脑上的宽窗口（src/wide.js、App.jsx 里侧栏和对话窗怎么摆、input.css 里 [data-kfs-wide] 那一段）：
# 窗口够宽：侧栏一直在左边（380 宽），对话在右边，话和输入框收成中间一列，表情包面板的格子不撑大，从底下冒出来的面板收成居中的一张；
# 点历史对话、发话、开面板都照常；窗口拉窄了回到手机的排法（侧栏拉出来、占八成二），再拉宽又回来；手机上一点没变。
# 真的浏览器（电脑的窗口：没有手指、不装成手机）。先在 source/ 里 npm run build:test，起好两个服务（见开发说明），再：python3 tests/e2e_wide.py
# 这里的账号、话都是编的。
import json, sys, time, urllib.parse
from playwright.sync_api import sync_playwright
from mailkit import *

errors = []
SEED = """(recs) => new Promise((res, rej) => { const o = indexedDB.open('kfs-local'); o.onsuccess = () => { const tx = o.result.transaction('kv', 'readwrite');
  recs.forEach((r) => tx.objectStore('kv').put({ k: r[0], v: r[1], dirty: 1, del: 0 })); tx.oncomplete = () => res(true); tx.onerror = () => rej(tx.error); }; o.onerror = () => rej(o.error); })"""
# 量一量：最外头那一层带没带记号；侧栏、对话窗、那一列话、输入框托盘各在哪、多宽；“打开侧栏”那个键看不看得见
LOOK = """() => { const r = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return { x: Math.round(b.left), w: Math.round(b.width), r: Math.round(b.right) }; };
  const root = document.querySelector('[data-kfs-kbshell]');
  const side = document.querySelector('.kfs-side-title'); const sideBox = side ? side.parentElement : null;
  const top = document.querySelector('.kfs-topbar'); const win = top ? top.parentElement : null;
  const btn = document.querySelector('.kfs-topbar button[aria-label="打开侧栏"]');
  return { W: window.innerWidth, wide: !!root && root.hasAttribute('data-kfs-wide'), side: r(sideBox), sideOpacity: sideBox ? Number(getComputedStyle(sideBox).opacity) : null,
    win: r(win), rows: r(document.querySelector('.kfs-chat-rows')), composer: r(document.querySelector('.kfs-composer')),
    menuBtn: btn ? getComputedStyle(btn).visibility : null, cover: !!(win && [...win.children].some((c) => c.className === 'absolute inset-0 z-30')) }; }"""
# 那一列里他的气泡最靠左到哪、她的最靠右到哪
EDGES = """() => { const rows = document.querySelector('.kfs-chat-rows'); const all = [...rows.querySelectorAll('[data-kfs-bubble]')];
  const xs = all.map((b) => b.getBoundingClientRect()).filter((b) => b.width > 0);
  return xs.length ? { n: xs.length, left: Math.round(Math.min(...xs.map((b) => b.left))), right: Math.round(Math.max(...xs.map((b) => b.right))), widest: Math.round(Math.max(...xs.map((b) => b.width))) } : null; }"""
CELLS = """() => { const cells = [...document.querySelectorAll('.kfs-meme-panel .grid button')]; if (!cells.length) return null;
  const top = cells[0].getBoundingClientRect().top; const row = cells.filter((c) => Math.abs(c.getBoundingClientRect().top - top) < 2);
  return { n: cells.length, perRow: row.length, w: Math.round(cells[1].getBoundingClientRect().width) }; }"""
SHEET = """() => { const b = document.querySelector('.kfs-sheet-box'); if (!b) return null; const r = b.getBoundingClientRect();
  return { x: Math.round(r.left), w: Math.round(r.width), mid: Math.round(r.left + r.width / 2), bottom: Math.round(window.innerHeight - r.bottom) }; }"""

def talk(now, n=8):
    out, t = [], now - 40 * 60000
    for i in range(n):
        t += 70000
        out.append({"id": f"w{i}h", "role": "her", "ts": t, "text": f"第{i}问：" + "编的一句话，说得长一点好看它怎么折行。" * (1 + i % 3)})
        t += 70000
        raw = f"第{i}答：" + "也是编的，替它凑够字数，看看气泡最宽到哪儿。" * (1 + (i + 1) % 3)
        out.append({"id": f"w{i}m", "role": "him", "ts": t, "raw": raw, "items": [{"type": "text", "text": raw}]})
    return out

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"]) if CHROME else p.chromium.launch(args=["--no-sandbox"])
    mock("/__debug/reset")
    ctx = browser.new_context(viewport={"width": 1440, "height": 900}, device_scale_factor=1, locale="zh-CN", timezone_id="UTC")
    ctx.add_init_script(STUB)
    page = ctx.new_page()
    page.on("pageerror", lambda e: errors.append(str(e)))
    first_time(page)
    time.sleep(1.5)
    now = int(time.time() * 1000)
    index = json.loads(page.evaluate(KV, "kfs2:index") or "[]")
    index = [{"id": "widechat", "title": "宽窗口里的一段", "preview": "旧的", "updatedAt": now}, {"id": "widechat2", "title": "另一段", "preview": "旧的", "updatedAt": now - 86400000}] + index
    page.evaluate(SEED, [["kfs2:chat:widechat", json.dumps(talk(now), ensure_ascii=False)], ["kfs2:chat:widechat2", json.dumps(talk(now - 86400000, 2), ensure_ascii=False)], ["kfs2:index", json.dumps(index, ensure_ascii=False)]])
    page.reload(); kite(page); time.sleep(1.2)

    # ---- 一、窗口 1440 宽：侧栏一直在，对话在右边 ----
    v = page.evaluate(LOOK)
    ok(v["wide"] and v["side"]["x"] == 0 and v["side"]["w"] == 380 and v["sideOpacity"] == 1, f"1440 宽的窗口：侧栏一直在左边，380 宽，没人点它也在（{v['side']}）")
    ok(v["win"]["x"] == 380 and v["win"]["w"] == 1060 and v["win"]["r"] == 1440, f"对话在右边：从 380 排到窗口右边（{v['win']}）")
    ok(v["menuBtn"] == "hidden" and not v["cover"], "顶上“打开侧栏”那个键不摆了；对话上面没有那层“点一下收侧栏”的罩子")
    ok(page.get_by_text("历史对话").first.is_visible() and page.get_by_text("万岁殿", exact=True).first.is_visible() and page.get_by_role("button", name="头像与设置").is_visible(), "侧栏里的东西都看得见：四个方块、历史对话、头像")
    page.locator(".kfs-history button", has_text="宽窗口里的一段").first.click()
    time.sleep(1.0)
    v = page.evaluate(LOOK)
    ok(page.get_by_text("第7答", exact=False).first.is_visible() and v["side"]["x"] == 0 and v["win"]["x"] == 380, "点历史对话：右边换成那一段，侧栏还在原地（不收）")
    mid = 380 + 1060 // 2
    ok(v["rows"]["w"] == 800 and abs((v["rows"]["x"] + v["rows"]["r"]) / 2 - mid) <= 1, f"话收成中间一列：800 宽，正居中（{v['rows']}）")
    ok(v["composer"]["w"] == 828 and abs((v["composer"]["x"] + v["composer"]["r"]) / 2 - mid) <= 1, f"输入框那块托盘也收在中间（{v['composer']}）")
    e = page.evaluate(EDGES)
    ok(e and e["left"] >= v["rows"]["x"] and e["right"] <= v["rows"]["r"] and e["left"] > 380 + 100 and e["right"] < 1440 - 100, f"他的气泡不贴对话窗最左、她的不贴最右，都在那一列里（{e}）")
    ok(e["widest"] <= 700, f"气泡最宽 {e['widest']}，一行不会拉得老长")

    # ---- 二、发话、回话照常 ----
    chat(page, "宽窗口里说一句")
    v2 = page.evaluate(LOOK)
    ok(page.get_by_text("收到：宽窗口里说一句").last.is_visible() and page.get_by_text("第二条").last.is_visible(), "在宽窗口里发话、他回两条：都摆出来了")
    ok(v2["side"]["x"] == 0 and v2["win"]["x"] == 380 and v2["rows"]["w"] == 800, "发完话排法没变")
    ok(page.evaluate("(() => { const e = document.querySelector('.kfs-chat-scroll'); return Math.round(e.scrollHeight - e.clientHeight - e.scrollTop); })()") < 2, "停在最底下")

    # ---- 二之二、点进输入框不缩成一行；他弹的选项卡也收在那一列里 ----
    page.locator(".kfs-composer textarea").click(); page.wait_for_timeout(400)
    comp = page.evaluate("() => { const c = document.querySelector('.kfs-composer'); return { compact: c.hasAttribute('data-compact'), focused: document.activeElement && document.activeElement.tagName === 'TEXTAREA', h: Math.round(c.getBoundingClientRect().height) }; }")
    ok(comp["focused"] and not comp["compact"] and comp["h"] > 80, f"宽窗口里点进输入框：不缩成一行，底下那排（模型、听写）还在（{comp}）")
    mock("/__debug/reply-queue?text=" + urllib.parse.quote("我来问问你：\n[ASK]\n问：今晚吃什么？\n- 火锅｜天冷了，热乎乎的\n- 烧烤\n- 麻辣烫\n[/ASK]\n[SPLIT]\n挑好了告诉我"))
    say(page, "今晚吃什么好呢")
    page.get_by_text("挑好了告诉我").last.wait_for(timeout=25000)
    page.locator(".kfs-ask").wait_for(timeout=15000)
    page.wait_for_timeout(500)
    a = page.evaluate("() => { const b = document.querySelector('.kfs-ask').getBoundingClientRect(); return { x: Math.round(b.left), w: Math.round(b.width), mid: Math.round(b.left + b.width / 2) }; }")
    ok(a["w"] == 804 and abs(a["mid"] - mid) <= 1, f"他弹的选项卡：804 宽，跟那一列对齐，不通栏（{a}）")
    ok(page.locator(".kfs-ask").get_by_text("火锅").first.is_visible(), "卡片里的选项照常")
    page.locator(".kfs-ask").get_by_text("烧烤").first.click(); page.wait_for_timeout(600)
    page.get_by_text("第二条").last.wait_for(timeout=25000)
    ok(not page.locator(".kfs-ask").count(), "点一个选项：答出去了，卡片收了")
    page.locator(".kfs-chat-scroll").click(position={"x": 40, "y": 150}); page.wait_for_timeout(300)

    # ---- 三、表情包面板：格子不撑大 ----
    page.locator('.kfs-composer button[aria-label="表情包"]').click(); page.wait_for_timeout(500)
    c = page.evaluate(CELLS)
    ok(c and c["perRow"] >= 6 and 100 <= c["w"] <= 140, f"表情包面板：一行排 {c and c['perRow']} 张，一张 {c and c['w']} 宽（原来一行四张、一张三百多）")
    page.locator(".kfs-chat-scroll").click(position={"x": 40, "y": 150}); page.wait_for_timeout(400)

    # ---- 四、从底下冒出来的面板：居中的一张 ----
    page.get_by_text("API", exact=True).first.click(); page.wait_for_timeout(700)
    s = page.evaluate(SHEET)
    ok(s and s["w"] == 560 and abs(s["mid"] - 720) <= 1, f"点 API 那个方块：面板 560 宽，在整个窗口正中（{s}）")
    ok(page.get_by_text("传话走哪儿").first.is_visible(), "面板里的东西照常")
    page.get_by_role("button", name="关闭").first.click(); page.wait_for_timeout(500)
    ok(page.evaluate(SHEET) is None, "关得掉")
    page.get_by_role("button", name="头像与设置").click(); page.wait_for_timeout(700)
    s = page.evaluate(SHEET)
    ok(s and s["w"] == 560 and abs(s["mid"] - 720) <= 1, "头像与设置：也是居中的一张")
    page.get_by_role("button", name="关闭").first.click(); page.wait_for_timeout(500)

    # ---- 五、新对话、换一段 ----
    page.locator(".kfs-dock-fade button", has_text="新对话").click(); page.wait_for_timeout(700)
    v = page.evaluate(LOOK)
    ok(v["side"]["x"] == 0 and v["win"]["x"] == 380 and not page.get_by_text("第7答", exact=False).count(), "点新对话：右边换成空的一段，侧栏还在")
    page.locator(".kfs-history button", has_text="另一段").first.click(); page.wait_for_timeout(900)
    ok(page.get_by_text("第1答", exact=False).first.is_visible(), "再点另一段历史对话：换过去了")

    # ---- 六、窗口一千宽、九百宽：还是宽的排法 ----
    for w, h in [(1024, 720), (900, 700)]:
        page.set_viewport_size({"width": w, "height": h}); page.wait_for_timeout(700)
        v = page.evaluate(LOOK)
        ok(v["wide"] and v["side"]["w"] == 380 and v["win"]["x"] == 380 and v["win"]["r"] == w and v["rows"]["r"] <= w and v["composer"]["r"] <= w, f"窗口 {w} 宽：侧栏 380，对话占右边剩下的 {w - 380}，话和输入框不出界（{v['rows']}）")

    # ---- 七、拉窄到九百以下：回到手机的排法 ----
    page.set_viewport_size({"width": 820, "height": 700}); page.wait_for_timeout(900)
    v = page.evaluate(LOOK)
    ok(not v["wide"] and v["win"]["x"] == 0 and v["win"]["w"] == 820 and v["menuBtn"] == "visible", f"窗口拉到 820：不算宽了，对话占满，“打开侧栏”的键回来了（{v['win']}）")
    ok(v["rows"]["w"] > 800 - 40 and v["composer"]["w"] == 820, "话和输入框不再收成一列（跟手机上一个排法）")
    page.get_by_role("button", name="打开侧栏").click(); page.wait_for_timeout(700)
    v = page.evaluate(LOOK)
    ok(v["side"]["w"] == 672 and v["win"]["x"] == 672 and v["cover"], f"点它：侧栏拉出来，占八成二（672），对话让到右边、上面有那层罩子（{v['win']}）")
    page.mouse.click(780, 350); page.wait_for_timeout(700)
    v = page.evaluate(LOOK)
    ok(v["win"]["x"] == 0 and not v["cover"], "点一下露在右边的对话：侧栏收回去")
    # 侧栏开着的时候拉宽：变成常驻；再拉窄：是收着的
    page.get_by_role("button", name="打开侧栏").click(); page.wait_for_timeout(600)
    page.set_viewport_size({"width": 1280, "height": 800}); page.wait_for_timeout(900)
    v = page.evaluate(LOOK)
    ok(v["wide"] and v["side"]["w"] == 380 and v["win"]["x"] == 380 and v["win"]["w"] == 900 and not v["cover"] and v["menuBtn"] == "hidden", f"侧栏拉着的时候把窗口拉宽：变成常驻的排法，对话上没有罩子（{v['win']}）")
    page.locator(".kfs-history button", has_text="宽窗口里的一段").first.click(); page.wait_for_timeout(900)
    ok(page.get_by_text("收到：宽窗口里说一句").last.is_visible(), "这时候点历史对话：点得着、换得过去")
    page.set_viewport_size({"width": 700, "height": 800}); page.wait_for_timeout(900)
    v = page.evaluate(LOOK)
    ok(not v["wide"] and v["win"]["x"] == 0 and not v["cover"], "再拉窄：侧栏是收着的，对话占满")

    # ---- 八、划掉重开（宽窗口）：一打开就是常驻的排法，不是先占满再滑过去 ----
    page.set_viewport_size({"width": 1440, "height": 900}); page.wait_for_timeout(500)
    page.reload(); kite(page); page.wait_for_timeout(300)
    v = page.evaluate(LOOK)
    ok(v["wide"] and v["side"]["w"] == 380 and v["win"]["x"] == 380 and v["win"]["w"] == 1060, f"宽窗口里重开：一进来就是侧栏在左、对话在右（{v['win']}）")
    ctx.close()

    # ---- 九、手机：一点没变 ----
    ph = browser.new_context(**IPHONE)
    ph.add_init_script(STUB)
    pp = ph.new_page()
    pp.on("pageerror", lambda e: errors.append("（手机）" + str(e)))
    second_device(pp)
    time.sleep(2.0)
    v = pp.evaluate(LOOK)
    ok(not v["wide"] and v["win"]["x"] == 0 and v["win"]["w"] == 393 and v["menuBtn"] == "visible" and v["composer"]["w"] == 393, f"手机（393 宽）：没有那个记号，对话占满，输入框通栏（{v['win']}）")
    pp.get_by_role("button", name="打开侧栏").click(); pp.wait_for_timeout(700)
    v = pp.evaluate(LOOK)
    ok(v["side"]["w"] == 322 and v["win"]["x"] == 322 and v["cover"], "手机上点“打开侧栏”：侧栏 322（八成二），跟原来一样")
    pp.locator(".kfs-history button", has_text="宽窗口里的一段").first.click(); pp.wait_for_timeout(900)
    v = pp.evaluate(LOOK)
    ok(v["win"]["x"] == 0 and abs(v["rows"]["w"] - 393) <= 40, f"点开一段对话：侧栏收回去，话那一列还是手机那么宽（{v['rows']}）")
    pp.locator('.kfs-composer button[aria-label="表情包"]').click(); pp.wait_for_timeout(500)
    c = pp.evaluate(CELLS)
    ok(c and c["perRow"] == 4, "手机上表情包面板还是一行四张")
    ph.close()
    browser.close()

ok(not errors, f"页面没有报错（{errors[:2]}）")
print(f"\n{count['passed']} passed, {count['failed']} failed")
sys.exit(1 if count["failed"] else 0)
