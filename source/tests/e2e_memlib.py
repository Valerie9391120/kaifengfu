# 万岁殿（记忆库）：主套 e2e.py 看着“传一份、点开、改、带给那边”，这里补它没看的几样：
# 一回传好几份、同名重传、读不出字的、开关、删（见 src/app/useMemoryLib.js）。
# 12 月 6 日把这一节从 App.jsx 搬出去的时候补的：在没搬的代码上跑过，搬完再跑，前后一样才算数。
import json, os, sys, tempfile, time
from playwright.sync_api import sync_playwright
from mailkit import *

SHOTS = os.environ.get("KFS_SHOTS")

def index(page):
    return json.loads(page.evaluate(KV, "kfs2:memindex") or "[]")

def open_hall(page):
    if not page.evaluate(REACHABLE):
        page.get_by_role("button", name="打开侧栏").click(); time.sleep(0.6)
    page.get_by_text("万岁殿", exact=True).first.click()
    page.get_by_role("button", name="上传文档").wait_for(timeout=8000); time.sleep(0.3)

def tile_sub(page):
    if not page.evaluate(REACHABLE):
        page.get_by_role("button", name="打开侧栏").click(); time.sleep(0.6)
    return page.evaluate("""() => { const t = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').startsWith('万岁殿')); return t ? t.textContent.replace('万岁殿', '') : ''; }""")

def static_of_last():
    body = calls()[-1]["body"]
    return body["system"][0]["text"]

def run():
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"]) if CHROME else p.chromium.launch(args=["--no-sandbox"])
        mock("/__debug/reset")
        ctx = browser.new_context(**IPHONE)
        ctx.add_init_script(STUB)
        page = ctx.new_page()
        errs = []
        page.on("pageerror", lambda e: errs.append(str(e)))
        first_time(page)

        tmp = tempfile.mkdtemp(prefix="kfs-memlib-")
        def write(name, text, mode="w"):
            path = os.path.join(tmp, name)
            if mode == "wb": open(path, "wb").write(text)
            else: open(path, "w", encoding="utf-8").write(text)
            return path
        a = write("甲-家里的事.md", "甲这份写的是：院子里有一口井。")
        b = write("乙-爱吃的.md", "乙这份写的是：她爱吃桂花糕。")
        picker = 'input[type=file][multiple]:not([accept])'

        # ---------- 一回传两份 ----------
        open_hall(page)
        ok(page.get_by_text("还没有文档").is_visible(), "刚开始：万岁殿里还没有文档")
        page.locator(picker).set_input_files([a, b])
        page.get_by_text("新增 2 份").wait_for(timeout=10000)
        idx = index(page)
        ok([f["name"] for f in idx] == ["甲-家里的事.md", "乙-爱吃的.md"] and all(f["enabled"] for f in idx), f"一回传两份：单子上两份，都带着（{[f['name'] for f in idx]}）")
        ida, idb = idx[0]["id"], idx[1]["id"]
        ok(page.evaluate(KV, "kfs2:mem:" + ida) == "甲这份写的是：院子里有一口井。" and idx[0]["size"] == len("甲这份写的是：院子里有一口井。"), "每份的字各存一条，单子上记着字数")

        # ---------- 同名重传 ----------
        a2 = write("甲-家里的事.md", "甲这份改过了：院子里的井边种了一棵石榴。")
        page.locator(picker).set_input_files(a2)
        page.get_by_text("更新 1 份").wait_for(timeout=10000)
        idx = index(page)
        ok(len(idx) == 2 and idx[0]["id"] == ida and idx[0].get("updatedAt") and page.evaluate(KV, "kfs2:mem:" + ida).startswith("甲这份改过了"), "同名的再传一回：还是那一份（没多出一份），字换成新的，记了改的时间")

        # ---------- 读不出字的 ----------
        bad = write("丙-一张图.bin", b"\x00\x01\x02\x03" * 200, "wb")
        empty = write("丁-空的.md", "   \n  ")
        c = write("戊-新的.md", "戊这份写的是：门口有两只石狮子。")
        page.locator(picker).set_input_files([bad, empty, c])
        page.get_by_text("新增 1 份，2 份读不出文字").wait_for(timeout=10000)
        idx = index(page)
        ok([f["name"] for f in idx] == ["甲-家里的事.md", "乙-爱吃的.md", "戊-新的.md"], "夹着读不出字的两份一起传：读得出的那份照收，读不出的不进单子，小字里说了几份")
        idc = idx[2]["id"]
        if SHOTS: page.screenshot(path=os.path.join(SHOTS, "memlib_list.png"))

        # ---------- 关掉一份：单子上记着，寄名帖的时候不带 ----------
        page.get_by_role("switch", name="带上乙-爱吃的.md").click(); time.sleep(0.4)
        idx = index(page)
        ok([f["enabled"] for f in idx] == [True, False, True], "关掉乙那份：单子上记着它不带了，另外两份照带")
        ok(page.evaluate(KV, "kfs2:mem:" + idb) is not None, "关掉只是不带，字还在")
        page.get_by_role("button", name="关闭").click(); time.sleep(0.5)
        ok("带着 2 份文档" in tile_sub(page), f"侧栏那一格写着带着两份（{tile_sub(page)}）")
        page.locator("div.absolute.inset-0.z-30").click() if page.locator("div.absolute.inset-0.z-30").count() else None
        time.sleep(0.5)
        n0 = len(calls())
        say(page, "原样回：看看带了哪几份")
        wait_mock(lambda: len(calls()) > n0, timeout=30)
        st = static_of_last()
        ok("《甲-家里的事.md》" in st and "井边种了一棵石榴" in st and "《戊-新的.md》" in st and "石狮子" in st, "寄给那边的名帖里：甲（改过的字）、戊都带着")
        ok("《乙-爱吃的.md》" not in st and "桂花糕" not in st, "关掉的乙没带")
        time.sleep(2.0)

        # ---------- 再打开、删一份 ----------
        open_hall(page)
        page.get_by_role("switch", name="带上乙-爱吃的.md").click(); time.sleep(0.4)
        ok([f["enabled"] for f in index(page)] == [True, True, True], "再打开乙：三份都带着")
        rows = page.get_by_role("button", name="删除文档")
        rows.nth(0).click(); time.sleep(0.3)
        ok(len(index(page)) == 3 and page.get_by_text("确认删除").is_visible(), "点一下垃圾桶：先问一句“确认删除”，还没删")
        page.get_by_text("确认删除").click(); time.sleep(0.5)
        idx = index(page)
        ok([f["name"] for f in idx] == ["乙-爱吃的.md", "戊-新的.md"] and page.evaluate(KV, "kfs2:mem:" + ida) is None, "再点“确认删除”：甲从单子上没了，它的字也删了")
        ok(page.evaluate(KV, "kfs2:mem:" + idb) is not None and page.evaluate(KV, "kfs2:mem:" + idc) is not None, "别的两份的字原样在")
        page.get_by_role("button", name="关闭").click(); time.sleep(0.5)
        if page.locator("div.absolute.inset-0.z-30").count():
            page.locator("div.absolute.inset-0.z-30").click(); time.sleep(0.5)
        n0 = len(calls())
        say(page, "原样回：删了一份以后")
        wait_mock(lambda: len(calls()) > n0, timeout=30)
        st = static_of_last()
        ok("《甲-家里的事.md》" not in st and "《乙-爱吃的.md》" in st and "桂花糕" in st and "《戊-新的.md》" in st, "删了甲、打开了乙以后寄的名帖：没有甲，乙和戊带着")
        time.sleep(2.0)

        # ---------- 刷新以后还是这样 ----------
        page.reload(); kite(page); time.sleep(1.0)
        ok("带着 2 份文档" in tile_sub(page), f"刷新以后侧栏那一格还是带着两份（{tile_sub(page)}）")
        page.get_by_text("万岁殿", exact=True).first.click()
        page.get_by_role("button", name="上传文档").wait_for(timeout=8000); time.sleep(0.3)
        ok(page.get_by_text("乙-爱吃的.md").first.is_visible() and page.get_by_text("戊-新的.md").first.is_visible() and page.get_by_text("甲-家里的事.md").count() == 0, "万岁殿里：乙、戊在，甲不在")

        ok(not errs, "页面没有报错" + (f"：{errs[:2]}" if errs else ""))
        browser.close()

if __name__ == "__main__":
    run()
    print(f"\n通过 {count['passed']}  失败 {count['failed']}")
    raise SystemExit(1 if count["failed"] else 0)
