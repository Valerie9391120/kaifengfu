# 表情包的图从哪儿来（src/memes.js 的 memeSrc、chat/Bubble.jsx 的 MemeImg、tools/bake_memes.py）：
# 仓库里的那 101 张都在包里，不靠上网：仓库那个地址（raw.githubusercontent.com）一直挂着不回的手机上，面板、气泡照样有图，寄给他的也带着图；
# 她在开封府里添的，图还没同步到这台设备的：气泡里说“表情包暂时显示不了”，不去仓库取一个不存在的地址、不剩一个框的边；
# 图同步到了：气泡当场换成图，不用重开。
# 真的浏览器，两台设备。先在 source/ 里 npm run build:test，起好两个服务（见开发说明），再：python3 tests/e2e_memepics.py
# 这里的账号、话、添的那张图都是编的。
import json, sys, time
from playwright.sync_api import sync_playwright
from mailkit import *

errors = []
raw_hits = []   # 往仓库那个地址去取了什么
SEED = """(recs) => new Promise((res, rej) => { const o = indexedDB.open('kfs-local'); o.onsuccess = () => { const tx = o.result.transaction('kv', 'readwrite');
  recs.forEach((r) => tx.objectStore('kv').put({ k: r[0], v: r[1], dirty: 1, del: 0 })); tx.oncomplete = () => res(true); tx.onerror = () => rej(tx.error); }; o.onerror = () => rej(o.error); })"""
SYNC = "document.dispatchEvent(new Event('visibilitychange'))"
def syncs(page, n, gap=0.7):
    for _ in range(n):
        page.evaluate(SYNC)
        time.sleep(gap)
# 一张小的 jpeg（页面里现画的）
TINY = """() => { const c = document.createElement('canvas'); c.width = 120; c.height = 90; const x = c.getContext('2d'); x.fillStyle = '#c96'; x.fillRect(0, 0, 120, 90); x.fillStyle = '#246'; x.fillRect(20, 20, 50, 40); return c.toDataURL('image/jpeg', 0.8); }"""
# 面板上的格子：头一格是进管理页的加号，后面一格一张
PANEL = """() => { const all = [...document.querySelectorAll('.kfs-meme-panel .grid button')]; const cells = all.slice(1);
  return { n: cells.length, plus: all.length && !all[0].querySelector('img') ? 1 : 0, noimg: cells.filter((b) => !b.querySelector('img')).length,
    remote: cells.map((b) => b.querySelector('img')).filter((i) => i && !String(i.getAttribute('src') || '').startsWith('data:image/')).length,
    names: cells.map((b) => b.getAttribute('aria-label')) }; }"""
# 聊天记录里最后一个表情包气泡：是图（多宽多高、图解出来没有、地址是哪一种），还是那句“显示不了”
LAST = """() => { const rows = document.querySelector('.kfs-chat-rows'); if (!rows) return null;
  const imgs = [...rows.querySelectorAll('img')].filter((i) => i.style.width === '140px');
  const miss = [...rows.querySelectorAll('.kfs-meme-missing')];
  const i = imgs[imgs.length - 1], m = miss[miss.length - 1];
  return { imgs: imgs.length, miss: miss.length,
    img: i ? { h: Math.round(i.getBoundingClientRect().height), w: Math.round(i.getBoundingClientRect().width), ok: i.complete && i.naturalWidth > 0, src: String(i.getAttribute('src') || '').slice(0, 24) } : null,
    missText: m ? m.textContent : null, missWhy: m ? m.dataset.why : null }; }"""
def smile(page):
    page.locator('.kfs-composer button[aria-label="表情包"]').click(); page.wait_for_timeout(400)

held = []       # 挂着没回的那几个请求（收场的时候放掉，不然关浏览器的时候一串报错）
def hang_raw(ctx):
    # 仓库那个地址：连得上、就是一直不回（她那台手机上是这样）。记下要过什么
    def hold(route):
        raw_hits.append(route.request.url)
        held.append(route)
    ctx.route("**://raw.githubusercontent.com/**", hold)
def let_go():
    for r in held:
        try: r.abort()
        except Exception: pass
    held.clear()

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"]) if CHROME else p.chromium.launch(args=["--no-sandbox"])
    mock("/__debug/reset")
    ctx = browser.new_context(**IPHONE)
    ctx.add_init_script(STUB)
    hang_raw(ctx)
    page = ctx.new_page()
    page.on("pageerror", lambda e: errors.append(str(e)))
    first_time(page)
    time.sleep(1.5)

    # ---- 一、仓库里的那一批：都在包里 ----
    baked = json.load(open("static/memes.json", encoding="utf-8"))
    late = [m for m in baked if m.get("late")]
    ok(len(baked) >= 101 and len(late) >= 52, f"包里烤着 {len(baked)} 张，其中后补的 {len(late)} 张")
    smile(page)
    pan = page.evaluate(PANEL)
    ok(pan["n"] == len(baked) and pan["plus"] == 1, f"仓库那个地址挂着不回：面板上照样摆着整批（{pan['n']} 张，前头一格加号）")
    ok(pan["noimg"] == 0 and pan["remote"] == 0, f"每一格的图都是包里现成的，没有一格要上网取（没图的 {pan['noimg']} 格，要上网的 {pan['remote']} 格）")
    pick = late[0]
    cell = page.locator(f'.kfs-meme-panel .grid button[aria-label="{pick["name"]}"]')
    cell.scroll_into_view_if_needed(); page.wait_for_timeout(300)
    ok(cell.locator("img").evaluate("(i) => i.complete && i.naturalWidth > 0"), f"后补的那一张（{pick['name']}）在面板上看得见图")
    last_cell = page.locator(".kfs-meme-panel .grid button").last
    last_cell.scroll_into_view_if_needed(); page.wait_for_timeout(300)
    ok(last_cell.locator("img").evaluate("(i) => i.complete && i.naturalWidth > 0"), "面板最后一格也看得见图")
    n_calls = len(calls())
    cell.click()
    page.get_by_text("第二条").last.wait_for(timeout=20000)
    time.sleep(0.5)
    b = page.evaluate(LAST)
    ok(b and b["img"] and b["img"]["ok"] and b["img"]["h"] > 60 and b["img"]["src"].startswith("data:image/webp"), f"点一下发出去：气泡里是图（{b and b['img']}），不是一道白杠")
    ok(b["miss"] == 0, "没有“暂时显示不了”")
    sent = [c for c in calls()[n_calls:] if isinstance(c, dict)]
    body = json.dumps(sent, ensure_ascii=False)
    ok(pick["b64"][:60] in body and '"media_type": "image/webp"' in body.replace('":"', '": "'), "寄给他的那一回带着这张图（包里的那一份）")
    pics = [u for u in raw_hits if not u.endswith("README.md")]
    ok(not pics, f"这一路没去仓库取过一张图（取过的：{[u.rsplit('/', 1)[-1] for u in pics][:3]}）")

    # ---- 二、她添的一张，图还没同步到这台设备 ----
    book = {"v": 1, "list": [{"file": "uzz9miss", "name": "还没到的那张", "text": "", "tone": "编的", "pic": 1}] + [{"file": m["file"], "name": m["name"], "text": m["text"], "tone": m["tone"]} for m in baked], "gone": []}
    now = int(time.time() * 1000)
    index = json.loads(page.evaluate(KV, "kfs2:index") or "[]")
    index = [{"id": "picchat", "title": "有一张没到的", "preview": "旧的", "updatedAt": now}] + index
    msgs = [{"id": "p1", "role": "her", "ts": now - 60000, "text": "先说一句"}, {"id": "p2", "role": "him", "ts": now - 50000, "raw": "嗯", "items": [{"type": "text", "text": "嗯"}]},
            {"id": "p3", "role": "her", "ts": now - 40000, "kind": "meme", "file": "uzz9miss"}, {"id": "p4", "role": "him", "ts": now - 30000, "raw": "看到了", "items": [{"type": "text", "text": "看到了"}]}]
    page.evaluate(SEED, [["kfs2:memes", json.dumps(book, ensure_ascii=False)], ["kfs2:chat:picchat", json.dumps(msgs, ensure_ascii=False)], ["kfs2:index", json.dumps(index, ensure_ascii=False)]])
    let_go()
    raw_hits.clear()
    page.reload(); kite(page); time.sleep(1.0)
    page.get_by_role("button", name="打开侧栏").click(); time.sleep(0.6)
    page.locator(".kfs-history button", has_text="有一张没到的").first.click()
    time.sleep(1.2)
    b = page.evaluate(LAST)
    ok(b and b["miss"] == 1 and b["missText"] == "表情包暂时显示不了" and b["missWhy"] == "pic" and b["imgs"] == 0, f"她添的那张、图还没到这台设备：气泡里说“表情包暂时显示不了”，不是一个空框（{b}）")
    ok(not any("uzz9miss" in u for u in raw_hits), "没去仓库取它（仓库里本来就没有她添的图）")
    smile(page)
    pan = page.evaluate(PANEL)
    ok("还没到的那张" not in pan["names"] and pan["n"] == len(baked), "面板上不摆它（图没到的不摆，规矩没变）")
    page.locator(".kfs-chat-scroll").click(position={"x": 20, "y": 120}); page.wait_for_timeout(300)

    # ---- 三、另一台设备把图传上来了：这边气泡当场换成图，不用重开 ----
    syncs(page, 2)
    B = browser.new_context(**IPHONE)
    B.add_init_script(STUB)
    hang_raw(B)
    pb = B.new_page()
    pb.on("pageerror", lambda e: errors.append("（另一台）" + str(e)))
    second_device(pb)
    time.sleep(2.0)
    tiny = pb.evaluate(TINY)
    pb.evaluate(SEED, [["kfs2:memes:uzz9miss", tiny]])
    pb.reload(); kite(pb); time.sleep(1.0)
    syncs(pb, 2)
    syncs(page, 3)
    wait_js(page, "(() => [...document.querySelectorAll('.kfs-chat-rows img')].some((i) => i.style.width === '140px'))()", 15000)
    time.sleep(0.5)
    b = page.evaluate(LAST)
    ok(b and b["imgs"] == 1 and b["miss"] == 0 and b["img"]["ok"] and b["img"]["src"].startswith("data:image/jpeg") and b["img"]["h"] > 60, f"图同步到了：开着的这段对话里，气泡当场换成图（{b}）")
    smile(page)
    pan = page.evaluate(PANEL)
    ok("还没到的那张" in pan["names"] and pan["remote"] == 0, "面板上也有它了")
    ok(not any("uzz9miss" in u for u in raw_hits), "从头到尾没去仓库取过她添的那张")

    let_go()
    B.close(); ctx.close(); browser.close()

ok(not errors, f"页面没有报错（{errors[:2]}）")
print(f"\n{count['passed']} passed, {count['failed']} failed")
sys.exit(1 if count["failed"] else 0)
