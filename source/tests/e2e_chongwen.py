# 崇文院：南衙里收他写的文档、做的网页的那一栏（见 src/chongwen.js、src/app/useChongwen.js、src/panels/ChongwenPage.jsx）。
# 自动收、翻一遍补收、混排加筛选、点开、改名字、删、删了对话还在、她按停没蹦出来的不算。
# 样子（12 月 7、8 日照概念图改的）：三个大字是画出来的、筛选上的份数补两位、照月份分段、序号和日期、每个月最后一行底下不画线、
# 花和字跟着主题走（四个主题各一身牡丹，只取眼下那一张）、花不挨着“院”字。
import json, os, re, sys, time
from datetime import datetime
from zoneinfo import ZoneInfo
from playwright.sync_api import sync_playwright
from mailkit import *

SHOTS = os.environ.get("KFS_SHOTS")
def shot(page, name):
    if SHOTS: page.screenshot(path=os.path.join(SHOTS, f"chongwen_{name}.png"))

SEED = """(recs) => new Promise((res, rej) => { const o = indexedDB.open('kfs-local'); o.onsuccess = () => { const tx = o.result.transaction('kv', 'readwrite');
  recs.forEach((r) => tx.objectStore('kv').put({ k: r[0], v: r[1], dirty: 1, del: 0 })); tx.oncomplete = () => res(true); tx.onerror = () => rej(tx.error); }; o.onerror = () => rej(o.error); })"""
ROWS = """() => [...document.querySelectorAll('.kfs-nanya .kfs-nanya-row')].map((b) => { const t = b.children[1].children; return { name: t[0].textContent, sub: t[1].textContent }; })"""
LIST = """() => [...document.querySelectorAll('.kfs-cw .kfs-cw-row')].map((r) => ({ id: r.dataset.cw, name: r.querySelector('.kfs-cw-name').textContent, sub: r.querySelector('.kfs-cw-sub').textContent, label: r.getAttribute('aria-label'),
  no: r.querySelector('.kfs-cw-no').textContent, date: r.querySelector('.kfs-cw-date').textContent, line: getComputedStyle(r).borderBottomColor }))"""
# 照月份分的段：哪个月、那一行写的什么、段里是哪几份
GROUPS = """() => [...document.querySelectorAll('.kfs-cw .kfs-cw-group')].map((g) => ({ key: g.dataset.month, head: g.querySelector('.kfs-cw-month').textContent, ids: [...g.querySelectorAll('.kfs-cw-row')].map((r) => r.dataset.cw) }))"""
# 页面里的钟点是都柏林的（mailkit 的 IPHONE），这头照同一个时区算哪月哪天
TZ = ZoneInfo("Europe/Dublin")
CN = ["一", "二", "三", "四", "五", "六", "七", "八", "九", "十", "十一", "十二"]
def when(ms): return datetime.fromtimestamp(ms / 1000, TZ)
def day(ms): return when(ms).strftime("%m.%d")
def months(pairs):
    """pairs：[(编号, 钟点)…]（新的在前）→ 页面上该分成的段：[{key, head, ids}]"""
    out = []
    for cid, ms in pairs:
        d = when(ms); key = f"{d.year}-{d.month:02d}"
        if out and out[-1]["key"] == key: out[-1]["ids"].append(cid)
        else: out.append({"key": key, "year": d.year, "month": d.month, "ids": [cid]})
    return [{"key": g["key"], "head": f"{CN[g['month'] - 1]}月{g['year']}{len(g['ids']):02d}", "ids": g["ids"]} for g in out]
def clear(c): return c.replace(" ", "") in ("rgba(0,0,0,0)", "transparent")
TABS = """() => [...document.querySelectorAll('.kfs-cw .kfs-cw-filters [role=tab]')].map((b) => ({ t: b.textContent, on: b.getAttribute('aria-selected') === 'true' }))"""
QUIET = "!document.querySelector('.kfs-typing')"
# 本地存档里某个开头的钥匙（还在的那些：删了的不算）
KEYS = """(prefix) => new Promise((res, rej) => { const o = indexedDB.open('kfs-local'); o.onsuccess = () => { const rq = o.result.transaction('kv', 'readonly').objectStore('kv').getAll();
  rq.onsuccess = () => res(rq.result.filter((r) => String(r.k).startsWith(prefix) && !r.del && r.v != null).map((r) => r.k)); rq.onerror = () => rej(rq.error); }; o.onerror = () => rej(o.error); })"""

def side(page):
    if not page.evaluate(REACHABLE):
        page.get_by_role("button", name="打开侧栏").click(); page.wait_for_timeout(600)
def shut_side(page):
    if page.locator("div.absolute.inset-0.z-30").count():
        page.locator("div.absolute.inset-0.z-30").click(); page.wait_for_timeout(600)
def nanya(page):
    side(page)
    page.get_by_role("button", name=re.compile("^南衙")).click()
    page.locator(".kfs-nanya").wait_for(timeout=5000); page.wait_for_timeout(700)
    return page.evaluate(ROWS)
def sub_of(rows): return next((r["sub"] for r in rows if r["name"] == "崇文院"), None)
def open_cw(page):
    rows = nanya(page)
    page.locator(".kfs-nanya-row", has_text="崇文院").click()
    page.locator(".kfs-cw").wait_for(timeout=5000); page.wait_for_timeout(900)
    return rows
def back(page):
    page.locator(".kfs-cw").get_by_role("button", name="返回").click(); page.wait_for_timeout(600)
    shut_side(page)
def rows(page): return page.evaluate(LIST)
def row(page, cid): return page.locator(f'.kfs-cw-row[data-cw="{cid}"]')
def reply(page, text, timeout=30000):
    say(page, "原样回：" + text)
    wait_js(page, "!!document.querySelector('.kfs-typing')", 8000)
    wait_js(page, QUIET, timeout); page.wait_for_timeout(600)
def entry(page, cid):
    v = page.evaluate(KV, "kfs2:cw:" + cid)
    return json.loads(v) if v else None

def run():
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"]) if CHROME else p.chromium.launch(args=["--no-sandbox"])
        mock("/__debug/reset")
        ctx = browser.new_context(**IPHONE)
        ctx.add_init_script(STUB)
        pa = ctx.new_page()
        errs = []
        pa.on("pageerror", lambda e: errs.append(str(e)))
        first_time(pa)

        # ================= 刚开始：空的 =================
        r0 = open_cw(pa)
        names = [r["name"] for r in r0]
        ok("崇文院" in names and names.index("崇文院") == names.index("图画院") - 1 and names.index("崇文院") == names.index("藏音匣") + 1, f"南衙里有“崇文院”这一行，排在藏音匣后面、图画院前面（{names}）")
        ok(sub_of(r0) == "还空着", f"一份都没有的时候，那一行的小字写“还空着”（{sub_of(r0)}）")
        ok(pa.locator(".kfs-cw-empty").inner_text().startswith("还空着") and len(rows(pa)) == 0, "点进去：一页空的，写着他写了、做了会自己收进来")
        tabs = pa.evaluate(TABS)
        ok([t["t"] for t in tabs] == ["全部00", "文书00", "网页00"] and [t["on"] for t in tabs] == [True, False, False], f"顶上三样：全部、文书、网页，各跟着有几份（补成两位）；一进来是“全部”（{tabs}）")
        head = pa.evaluate("""() => { const t = document.querySelector('.kfs-cw .kfs-cw-title'); const p = t && t.querySelector('svg path'); return { label: t && t.getAttribute('aria-label'), role: t && t.getAttribute('role'), d: p ? p.getAttribute('d').length : 0, groups: document.querySelectorAll('.kfs-cw .kfs-cw-group').length }; }""")
        ok(head["label"] == "崇文院" and head["role"] == "img" and head["d"] > 5000 and head["groups"] == 0, f"左上角三个大字是画出来的一条路径（念得出“崇文院”）；空着的时候没有月份那一行（{head}）")
        shot(pa, "1_empty")
        back(pa)

        # ================= 他在眼前这段对话里写了一份：自己收进来 =================
        reply(pa, "给你写好了\n[DOC:冬至的信]\n# 冬至\n\n见字如面，汤圆趁热吃。\n[/DOC]\n[SPLIT]\n看看")
        cid = last_chat(pa)
        msgs = chat_by(pa, cid)
        him = [m for m in msgs if m["role"] == "him"][-1]
        j = next(i for i, it in enumerate(him["items"]) if it.get("type") == "doc")
        live = f"d.{him['id']}.{j}"
        e = entry(pa, live)
        text_live = "# 冬至\n\n见字如面，汤圆趁热吃。"
        ok(e and e["kind"] == "doc" and e["name"] == "冬至的信.md" and e["chat"] == cid and e["at"] == him["ts"] and e["size"] == len(text_live) and e["title"] == "", f"他回话里写了一份文档：不用点什么，崇文院里自己记了一条（{e and e['name']}，{e and e['size']} 字）")
        ok(pa.evaluate(KV, "kfs2:cwt:" + live) == text_live, "那一份的字拷了一份过来")

        # ================= 以前的对话里的：点开南衙的时候补收 =================
        T0 = int(time.time() * 1000) - 40 * 86400000
        DAY = 86400000
        old = [
            {"id": "o1h", "role": "her", "ts": T0, "text": "给我写个清单"},
            {"id": "o1m", "role": "him", "ts": T0 + 1000, "raw": "写好了", "items": [{"type": "text", "text": "写好了"}, {"type": "doc", "name": "年货清单.md", "text": "# 年货\n\n- 糖\n- 茶"}]},
            {"id": "o2h", "role": "her", "ts": T0 + DAY - 1000, "text": "做个小游戏"},
            {"id": "o2m", "role": "him", "ts": T0 + DAY, "raw": "做好了", "items": [{"type": "text", "text": "做好了"}, {"type": "page", "page": "o2m.0", "title": "接元宝", "file": "yuanbao.html", "edited": False}, {"type": "page", "page": "o2m.1", "title": "太大的那页", "file": "big.html", "toobig": 2500000}]},
            {"id": "o3h", "role": "her", "ts": T0 + 2 * DAY - 1000, "text": "改一改，再写点别的"},
            {"id": "o3m", "role": "him", "ts": T0 + 2 * DAY, "raw": "改好了", "items": [{"type": "page", "page": "o3m.0", "title": "接元宝", "file": "yuanbao.html", "edited": True}, {"type": "doc", "name": "断了的.md", "text": "写到一半就", "cut": True}],
             "alts": [{"node": {"id": "o3old", "role": "him", "ts": T0 + 2 * DAY - 5000, "raw": "头一版", "items": [{"type": "doc", "name": "头一版.md", "text": "头一版的字"}]}}]},
        ]
        html1 = "<!doctype html><title>接元宝</title><body><h1 id='yb'>接元宝 第一版</h1></body>"
        html2 = "<!doctype html><title>接元宝</title><body><h1 id='yb'>接元宝 改过的</h1></body>"
        pa.wait_for_timeout(2500)
        index = json.loads(pa.evaluate(KV, "kfs2:index") or "[]")
        index2 = index + [{"id": "cwold", "title": "旧的一段", "preview": "旧的", "updatedAt": T0 + 2 * DAY}]
        pa.evaluate(SEED, [["kfs2:chat:cwold", json.dumps(old, ensure_ascii=False)], ["kfs2:index", json.dumps(index2, ensure_ascii=False)],
                           ["kfs2:page:o2m.0", json.dumps({"file": "yuanbao.html", "title": "接元宝", "html": html1, "edited": False}, ensure_ascii=False)],
                           ["kfs2:page:o3m.0", json.dumps({"file": "yuanbao.html", "title": "接元宝", "html": html2, "edited": True}, ensure_ascii=False)]])
        pa.reload(); kite(pa); pa.wait_for_timeout(1200)
        ok(entry(pa, "d.o1m.1") is None, "不在眼前的那段旧对话里的：还没点开南衙的时候没收")
        r1 = nanya(pa)
        wait_js(pa, "true", 100)
        pa.wait_for_timeout(1200)
        pa.get_by_role("button", name="关闭").click(); pa.wait_for_timeout(400)
        r1 = nanya(pa)
        ok(sub_of(r1) == "收了 6 份", f"点开南衙：所有对话翻了一遍，补收进来，那一行写着收了六份（{sub_of(r1)}）")
        got = {k: entry(pa, k) for k in ["d.o1m.1", "p.o2m.0", "p.o2m.1", "p.o3m.0", "d.o3m.1", "d.o3old.0"]}
        ok(all(got[k] for k in ["d.o1m.1", "p.o2m.0", "p.o3m.0", "d.o3m.1", "d.o3old.0"]) and got["p.o2m.1"] is None, "旧对话里的文书、网页、翻过去那一版里的文书都收了；太大没存下的那一页不收")
        ok(got["p.o2m.0"]["kind"] == "page" and got["p.o2m.0"]["name"] == "接元宝" and got["p.o2m.0"]["edited"] is False and got["p.o3m.0"]["edited"] is True and got["d.o3m.1"]["cut"] is True and got["d.o1m.1"]["at"] == T0 + 1000 and got["d.o1m.1"]["chat"] == "cwold",
           "每一条记着：是文书还是网页、名字、是不是改过的一版、是不是没写完、他写的时候、哪段对话")
        ok(pa.evaluate(KV, "kfs2:cwt:d.o3old.0") == "头一版的字" and pa.evaluate(KV, "kfs2:cwt:p.o2m.0") is None, "文书的字拷过来了；网页不另拷（整页本来就单独存着）")

        # ================= 那一页：混在一起照时间排，顶上能筛 =================
        pa.locator(".kfs-nanya-row", has_text="崇文院").click()
        pa.locator(".kfs-cw").wait_for(timeout=5000); pa.wait_for_timeout(900)
        ls = rows(pa)
        ids = [x["id"] for x in ls]
        ok(len(ls) == 6 and ids[0] == live and ids[-1] == "d.o1m.1" and set(ids[1:3]) == {"p.o3m.0", "d.o3m.1"} and ids[3] == "d.o3old.0" and ids[4] == "p.o2m.0", f"六份混在一起，新的在上、旧的在下（{ids}）")
        by = {x["id"]: x for x in ls}
        ok(by[live]["name"] == "冬至的信.md" and by[live]["sub"] == "文书 · %d 字" % len(text_live), f"文书那一行：名字，底下“文书 · 多少字”（{by[live]['sub']}）")
        ok(by["p.o2m.0"]["name"] == "接元宝" and by["p.o2m.0"]["sub"] == "网页" and by["p.o3m.0"]["sub"] == "网页 · 改过的一版" and by["d.o3m.1"]["sub"].startswith("文书 · ") and by["d.o3m.1"]["sub"].endswith(" 字 · 没写完"),
           f"网页那一行写“网页”，改过的一版、没写完的各说一声（{by['p.o3m.0']['sub']}；{by['d.o3m.1']['sub']}）")
        # 序号、日期、照月份分段
        at = {x: entry(pa, x)["at"] for x in ids}
        ok([x["no"] for x in ls] == ["01", "02", "03", "04", "05", "06"] and all(x["date"] == day(at[x["id"]]) for x in ls), f"每行最左是序号（从新到旧 01 起），最右是哪月哪天（{[(x['no'], x['date']) for x in ls]}）")
        want = months([(x, at[x]) for x in ids])
        gs = pa.evaluate(GROUPS)
        ok(gs == want and len(want) >= 2, f"照月份分段：每段一行写着汉字月份、哪一年、这个月几份，段里还是新的在上（{[(g['head'], len(g['ids'])) for g in gs]}）")
        tails = {g["ids"][-1] for g in gs}
        ok(all(clear(x["line"]) == (x["id"] in tails) for x in ls), f"行和行之间一道发丝线；每个月最后一行底下不画（{[(x['no'], x['line']) for x in ls]}）")
        ok(by[live]["label"] == "文书 冬至的信.md" and by["p.o2m.0"]["label"] == "网页 接元宝", "每一行念得出是文书还是网页")
        tabs = pa.evaluate(TABS)
        ok([t["t"] for t in tabs] == ["全部06", "文书04", "网页02"], f"顶上三样跟着的数：全部 06、文书 04、网页 02（{[t['t'] for t in tabs]}）")
        shot(pa, "2_all")
        pa.get_by_role("tab", name=re.compile("^网页")).click(); pa.wait_for_timeout(300)
        ok([x["id"] for x in rows(pa)] == ["p.o3m.0", "p.o2m.0"] and [t["on"] for t in pa.evaluate(TABS)] == [False, False, True], "点“网页”：只剩两份网页，还是新的在上")
        ok([x["no"] for x in rows(pa)] == ["01", "02"] and pa.evaluate(GROUPS) == months([(x, at[x]) for x in ["p.o3m.0", "p.o2m.0"]]), "筛过以后序号从 01 重新数，月份那一行的份数也只算筛出来的")
        shot(pa, "3_pages")
        pa.get_by_role("tab", name=re.compile("^文书")).click(); pa.wait_for_timeout(300)
        ok(len(rows(pa)) == 4 and all(x["id"].startswith("d.") for x in rows(pa)), "点“文书”：只剩四份文书")
        shot(pa, "4_docs")
        pa.get_by_role("tab", name=re.compile("^全部")).click(); pa.wait_for_timeout(300)
        ok(len(rows(pa)) == 6, "点回“全部”：六份都在")

        # ================= 点开 =================
        row(pa, "d.o1m.1").tap(); pa.wait_for_timeout(700)
        ok(pa.locator(".kfs-doc-title").inner_text() == "年货清单.md" and "年货" in pa.locator(".kfs-sheet").inner_text() and "糖" in pa.locator(".kfs-sheet").inner_text(), "点一份文书：聊天里那张阅读页打开，名字、字都对")
        shot(pa, "5_doc_open")
        pa.locator(".kfs-sheet").get_by_role("button", name="关闭").click(); pa.wait_for_timeout(500)
        ok(pa.locator(".kfs-cw").count() == 1 and len(rows(pa)) == 6, "关了阅读页：还在崇文院")
        row(pa, "p.o3m.0").tap()
        got_open = wait_js(pa, "(() => { const v = document.querySelector('.kfs-page-view'); return !!v && v.dataset.state === 'open' && !!v.querySelector('iframe'); })()", 8000)
        ok(got_open and pa.locator(".kfs-page-view iframe").get_attribute("title") == "接元宝", "点一份网页：全屏打开那一页")
        pa.get_by_role("button", name="关掉网页").click(); pa.wait_for_timeout(500)
        ok(pa.locator(".kfs-page-view").count() == 0 and pa.locator(".kfs-cw").count() == 1, "关掉网页：还在崇文院")

        # ================= 长按：改名字 =================
        long_press(pa, row(pa, "d.o1m.1"))
        items = pa.evaluate("[...document.querySelectorAll('.kfs-cw-menu button')].map((b) => b.textContent)")
        ok(items == ["改名字", "删掉这份"], f"长按一份：“改名字”“删掉这份”（{items}）")
        shot(pa, "6_menu")
        pa.locator(".kfs-cw-name-btn").click(); pa.wait_for_timeout(500)
        box = pa.locator(".kfs-cw-input")
        ok(box.input_value() == "年货清单.md" and float(pa.evaluate("parseFloat(getComputedStyle(document.querySelector('.kfs-cw-input')).fontSize)")) >= 16, "点“改名字”：框里先摆着现在的名字；十六像素的字，iPhone 上点进去不放大")
        box.fill("过年要买的")
        shot(pa, "7_rename")
        pa.locator(".kfs-cw-save").click(); pa.wait_for_timeout(500)
        ok({x["id"]: x["name"] for x in rows(pa)}["d.o1m.1"] == "过年要买的" and entry(pa, "d.o1m.1")["title"] == "过年要买的" and entry(pa, "d.o1m.1")["name"] == "年货清单.md", "改好了：那一行换成她起的名字；他起的那个还记着")
        row(pa, "d.o1m.1").tap(); pa.wait_for_timeout(600)
        ok(pa.locator(".kfs-doc-title").inner_text() == "过年要买的", "点开：阅读页顶上也是她起的名字")
        pa.locator(".kfs-sheet").get_by_role("button", name="关闭").click(); pa.wait_for_timeout(400)
        long_press(pa, row(pa, "d.o1m.1")); pa.locator(".kfs-cw-name-btn").click(); pa.wait_for_timeout(400)
        pa.locator(".kfs-cw-input").fill("   "); pa.locator(".kfs-cw-input").press("Enter"); pa.wait_for_timeout(500)
        ok({x["id"]: x["name"] for x in rows(pa)}["d.o1m.1"] == "年货清单.md" and entry(pa, "d.o1m.1")["title"] == "", "名字清空了按回车：回到他起的那个")
        long_press(pa, row(pa, "p.o2m.0")); pa.locator(".kfs-cw-name-btn").click(); pa.wait_for_timeout(400)
        pa.locator(".kfs-cw-input").fill("不改了"); pa.locator(".kfs-cw-cancel").click(); pa.wait_for_timeout(400)
        ok({x["id"]: x["name"] for x in rows(pa)}["p.o2m.0"] == "接元宝", "点“算了”：不改")

        # ================= 长按：删 =================
        long_press(pa, row(pa, "d.o3old.0"))
        pa.locator(".kfs-cw-drop").click(); pa.wait_for_timeout(300)
        ok(pa.locator(".kfs-cw-drop").inner_text() == "再点一次，删掉这份" and len(rows(pa)) == 6, "点“删掉这份”：先变成“再点一次”，还没删")
        pa.locator(".kfs-cw-menu").click(position={"x": 5, "y": 5}); pa.wait_for_timeout(600)
        ok(pa.locator(".kfs-cw-menu").count() == 0 and len(rows(pa)) == 6, "点别处：算了，没删")
        long_press(pa, row(pa, "d.o3old.0"))
        pa.locator(".kfs-cw-drop").click(); pa.wait_for_timeout(300); pa.locator(".kfs-cw-drop").click(); pa.wait_for_timeout(600)
        ok("d.o3old.0" not in [x["id"] for x in rows(pa)] and len(rows(pa)) == 5 and entry(pa, "d.o3old.0") == {"v": 1, "gone": True, "saved": entry(pa, "d.o3old.0")["saved"]} and pa.evaluate(KV, "kfs2:cwt:d.o3old.0") is None,
           "再点一次：这一份没了；留着一个“她删了”的记号，拷过来的字删掉")
        ok([t["t"] for t in pa.evaluate(TABS)] == ["全部05", "文书03", "网页02"], "顶上的数跟着少一份")
        back(pa)
        pa.reload(); kite(pa); pa.wait_for_timeout(1200)
        r2 = open_cw(pa)
        pa.wait_for_timeout(1000)
        ok(len(rows(pa)) == 5 and "d.o3old.0" not in [x["id"] for x in rows(pa)], "刷新以后再翻一遍：她删了的不会又收回来")
        back(pa)

        # ================= 删了对话：崇文院里的还在；删之前没收的先收 =================
        new = [
            {"id": "n1h", "role": "her", "ts": T0 + 5 * DAY, "text": "再写一份"},
            {"id": "n1m", "role": "him", "ts": T0 + 5 * DAY + 1000, "raw": "好", "items": [{"type": "doc", "name": "还没收就删了对话.md", "text": "删对话以前先收进来的字"}]},
        ]
        pa.wait_for_timeout(2500)
        index = json.loads(pa.evaluate(KV, "kfs2:index") or "[]")
        pa.evaluate(SEED, [["kfs2:chat:cwnew", json.dumps(new, ensure_ascii=False)], ["kfs2:index", json.dumps(index[:1] + [{"id": "cwnew", "title": "新的一段", "preview": "新的", "updatedAt": T0 + 5 * DAY}] + index[1:], ensure_ascii=False)]])  # 侧栏只列最近两段：插在眼前这段后头
        pa.reload(); kite(pa); pa.wait_for_timeout(1200)
        ok(entry(pa, "d.n1m.0") is None, "又一段对话里他写了一份，还没翻到、没收")
        for title in ["新的一段", "旧的一段"]:
            side(pa)
            long_press(pa, pa.locator(".kfs-history button", has_text=title).first)
            pa.get_by_role("menuitem", name=re.compile("删除")).click(); pa.wait_for_timeout(300)
            if pa.get_by_role("menuitem", name=re.compile("再点一次")).count():
                pa.get_by_role("menuitem", name=re.compile("再点一次")).click()
            pa.wait_for_timeout(1500)
            shut_side(pa)
        ok(pa.evaluate(KV, "kfs2:chat:cwnew") is None and pa.evaluate(KV, "kfs2:chat:cwold") is None, "两段对话都删了")
        e = entry(pa, "d.n1m.0")
        ok(e and e["name"] == "还没收就删了对话.md" and pa.evaluate(KV, "kfs2:cwt:d.n1m.0") == "删对话以前先收进来的字", "删之前没收的那一份：删对话的时候先收进来了")
        open_cw(pa)
        ids = [x["id"] for x in rows(pa)]
        ok(len(ids) == 6 and "d.n1m.0" in ids and all(k in ids for k in ["d.o1m.1", "p.o2m.0", "p.o3m.0", "d.o3m.1"]), f"崇文院里：删了的那两段对话里的照旧都在（{len(ids)} 份）")
        row(pa, "d.n1m.0").tap(); pa.wait_for_timeout(600)
        ok("删对话以前先收进来的字" in pa.locator(".kfs-sheet").inner_text(), "对话删了，文书照样点得开")
        pa.locator(".kfs-sheet").get_by_role("button", name="关闭").click(); pa.wait_for_timeout(400)
        row(pa, "p.o2m.0").tap()
        ok(wait_js(pa, "(() => { const v = document.querySelector('.kfs-page-view'); return !!v && v.dataset.state === 'open'; })()", 8000), "对话删了，网页照样点得开")
        pa.get_by_role("button", name="关掉网页").click(); pa.wait_for_timeout(400)
        back(pa)

        # ================= 她按停、没蹦出来的那一份：不算 =================
        # 回话落地的那一下三样都在，崇文院当场收了文档那一样；她在头一句蹦出来的时候按停，后两样没蹦出来、掐掉，收了的那一条跟着拿掉
        before = set(pa.evaluate(KEYS, "kfs2:cw:d."))
        say(pa, "原样回：先说一句\n[SPLIT]\n再说一句\n[SPLIT]\n[DOC:没蹦出来.md]\n这一份她没看见\n[/DOC]")
        # 等他的头一个气泡蹦出来（气泡里正好是这一句的；她那一条里也有这几个字，不算）
        wait_js(pa, "[...document.querySelectorAll('.whitespace-pre-wrap')].some((e) => e.textContent.trim() === '先说一句')", 30000)
        pa.wait_for_timeout(150)
        fresh = [k for k in pa.evaluate(KEYS, "kfs2:cw:d.") if k not in before]
        landed = len(fresh) == 1 and json.loads(pa.evaluate(KV, fresh[0]))["name"] == "没蹦出来.md"
        stop = pa.get_by_role("button", name="停", exact=True)
        can_stop = stop.count() == 1
        if can_stop: stop.click()
        pa.wait_for_timeout(1800)
        cid = last_chat(pa)
        hims = [m for m in chat_by(pa, cid) if m["role"] == "him"]
        cut = len(hims) == 1 and not any(it.get("type") == "doc" for it in hims[-1]["items"]) and pa.locator(".kfs-doc-card").count() == 0
        ok(landed and can_stop and cut, f"他回了三样、第三样是文档；头一句蹦出来的时候她按了停，文档那一样没蹦出来（落地就收了：{landed}；按得着停：{can_stop}；那一样掐掉了：{cut}）")
        after = [k for k in pa.evaluate(KEYS, "kfs2:cw:d.") if k not in before]
        ok(landed and after == [] and pa.evaluate(KV, fresh[0].replace("kfs2:cw:", "kfs2:cwt:")) is None, f"崇文院里那一条跟着拿掉了（她没看见的不算他写的），不留记号（{after}）")
        r3 = nanya(pa)
        ok(sub_of(r3) == "收了 6 份", f"南衙那一行还是六份（{sub_of(r3)}）")
        shot(pa, "8_nanya")

        # ================= 左滑：让出垃圾桶，点两下才删（12 月 7 日添的，同头像册） =================
        pa.locator(".kfs-nanya-row", has_text="崇文院").click()
        pa.locator(".kfs-cw").wait_for(timeout=5000); pa.wait_for_timeout(900)
        def swipe(cid, dx):
            b = row(pa, cid).bounding_box()
            x, y = b["x"] + b["width"] * 0.6, b["y"] + b["height"] / 2
            pa.mouse.move(x, y); pa.mouse.down(); pa.mouse.move(x + dx, y, steps=6); pa.mouse.up(); pa.wait_for_timeout(450)
        def state(cid):
            return pa.evaluate("""(id) => { const r = document.querySelector('.kfs-cw-row[data-cw="' + id + '"]'); const it = r.closest('.kfs-cw-item'); const bin = it.querySelector('.kfs-cw-bin'); const c = r.getBoundingClientRect();
              return { open: it.dataset.open === '1', bin: bin.textContent, binOn: getComputedStyle(bin).pointerEvents !== 'none', gap: Math.round(it.getBoundingClientRect().right - c.right), left: Math.round(c.left) }; }""", cid)
        s0 = state("d.n1m.0")
        swipe("d.n1m.0", -90)
        s1 = state("d.n1m.0")
        ok(not s0["open"] and s0["gap"] == 0 and not s0["binOn"] and s1["open"] and s1["gap"] == 56 and s1["binOn"] and s1["left"] == s0["left"],
           f"往左划一行：右边让开一截露出垃圾桶，左边的图标和名字不动（让开 {s0['gap']} → {s1['gap']}，左边 {s0['left']} → {s1['left']}）")
        shot(pa, "9_swipe")
        row(pa, "d.n1m.0").click(); pa.wait_for_timeout(500)
        ok(not state("d.n1m.0")["open"] and pa.locator(".kfs-doc-title").count() == 0 and len(rows(pa)) == 6, "开着的时候点那一行：只是收回去，不点开、也没删")
        swipe("d.n1m.0", -90); swipe("p.o2m.0", -90)
        ok(not state("d.n1m.0")["open"] and state("p.o2m.0")["open"], "划开一行再去划另一行：前一行收回去")
        swipe("p.o2m.0", 90)
        ok(not state("p.o2m.0")["open"], "往右划回去：收了")
        swipe("p.o2m.0", -90)
        pa.get_by_role("tab", name=re.compile("^文书")).click(); pa.wait_for_timeout(300)
        pa.get_by_role("tab", name=re.compile("^全部")).click(); pa.wait_for_timeout(300)
        ok(not state("p.o2m.0")["open"] and len(rows(pa)) == 6, "换一颗筛的：开着的那一行收回去")
        swipe("d.n1m.0", -90)
        pa.locator('.kfs-cw-item[data-open="1"] .kfs-cw-bin').click(); pa.wait_for_timeout(350)
        s2 = state("d.n1m.0")
        ok(s2["open"] and s2["bin"] == "再点一次删掉" and s2["gap"] == 124 and len(rows(pa)) == 6, f"点垃圾桶：变成“再点一次删掉”，还没删（{s2['bin']}）")
        shot(pa, "10_swipe_armed")
        pa.locator('.kfs-cw-item[data-open="1"] .kfs-cw-bin').click(); pa.wait_for_timeout(600)
        gone = entry(pa, "d.n1m.0")
        ok("d.n1m.0" not in [x["id"] for x in rows(pa)] and len(rows(pa)) == 5 and gone and gone.get("gone") is True and pa.evaluate(KV, "kfs2:cwt:d.n1m.0") is None,
           "再点一次：这一份删了（留着“她删了”的记号，拷过来的字删掉），跟长按菜单里删的是同一个删法")
        ok([t["t"] for t in pa.evaluate(TABS)] == ["全部05", "文书03", "网页02"] and pa.locator('.kfs-cw-item[data-open="1"]').count() == 0, "顶上的数跟着少一份；没有哪一行还开着")
        long_press(pa, row(pa, "d.o1m.1"))
        ok(pa.evaluate("[...document.querySelectorAll('.kfs-cw-menu button')].map((b) => b.textContent)") == ["改名字", "删掉这份"], "长按照旧出那张小菜单（改名字还从这儿走）")
        pa.locator(".kfs-cw-menu").click(position={"x": 5, "y": 5}); pa.wait_for_timeout(600)
        back(pa)
        ok(sub_of(nanya(pa)) == "收了 5 份", "南衙那一行少了一份")

        # ================= 跟着主题走：四个主题各一身牡丹、字和线用主题的颜色 =================
        pa.locator(".kfs-nanya-row", has_text="崇文院").click()
        pa.locator(".kfs-cw").wait_for(timeout=5000); pa.wait_for_timeout(900)
        LOOK = """async () => { const q = (s) => document.querySelector('.kfs-cw ' + s); const peony = q('.kfs-cw-peony'); const title = q('.kfs-cw-title');
          const bg = getComputedStyle(peony).backgroundImage; const url = (bg.match(/url\\("?([^")]+)"?\\)/) || [])[1] || '';
          const res = url ? await fetch(url) : null;
          return { url, status: res ? res.status : 0, type: res ? res.headers.get('content-type') : '', title: getComputedStyle(title).color, ink: getComputedStyle(q('.kfs-cw-name')).color,
            gap: Math.round(peony.getBoundingClientRect().left - title.querySelector('svg').getBoundingClientRect().right), click: getComputedStyle(peony).pointerEvents,
            glass: [...document.querySelectorAll('.kfs-cw .kfs-cw-row, .kfs-cw .kfs-cw-filters button')].filter((e) => { const c = getComputedStyle(e); return (c.backdropFilter && c.backdropFilter !== 'none') || (c.webkitBackdropFilter && c.webkitBackdropFilter !== 'none'); }).length }; }"""
        looks = {}
        for t in ["qinglv", "dingxiang", "baizhou", "heiye"]:
            pa.evaluate("(t) => document.documentElement.setAttribute('data-kfs-theme', t)", t); pa.wait_for_timeout(700)
            looks[t] = pa.evaluate(LOOK)
            shot(pa, "11_theme_" + t)
        pa.evaluate("document.documentElement.setAttribute('data-kfs-theme', 'qinglv')"); pa.wait_for_timeout(300)
        ok(all(("cw-peony-" + t + "-") in v["url"] and v["status"] == 200 and "webp" in (v["type"] or "") for t, v in looks.items()) and len({v["url"] for v in looks.values()}) == 4,
           f"右上角那枝牡丹一个主题一身，换主题就换成那一张，都取得到（{[v['url'].split('/')[-1] for v in looks.values()]}）")
        ok(len({v["title"] for v in looks.values()}) == 4 and len({v["ink"] for v in looks.values()}) == 4, f"三个大字、清单上的字跟着主题换颜色（{[v['title'] for v in looks.values()]}）")
        ok(all(v["gap"] >= 8 and v["click"] == "none" and v["glass"] == 0 for v in looks.values()), f"花离“院”字留着空、点不着；行和筛选上没有毛玻璃（{[(v['gap'], v['glass']) for v in looks.values()]}）")
        face = pa.evaluate("""async () => { const st = document.querySelector('style[data-kfs-cw-face]'); const got = await document.fonts.load('italic 500 14px "KFS CwNum"', '0123456789.');
          return { style: !!st, n: document.querySelectorAll('style[data-kfs-cw-face]').length, loaded: got.length, fam: getComputedStyle(document.querySelector('.kfs-cw .kfs-cw-no')).fontFamily, it: getComputedStyle(document.querySelector('.kfs-cw .kfs-cw-date')).fontStyle }; }""")
        ok(face["style"] and face["n"] == 1 and face["loaded"] == 1 and face["fam"].startswith('"KFS CwNum"') and face["it"] == "italic", f"序号、日期用的斜体数字那款字挂上了、取得到，只挂一回（{face}）")
        back(pa)

        ok(not errs, "页面没有报错" + (f"：{errs[:2]}" if errs else ""))
        browser.close()

if __name__ == "__main__":
    run()
    print(f"\n通过 {count['passed']}  失败 {count['failed']}")
    raise SystemExit(1 if count["failed"] else 0)
