# 备份：账户面板里“导出备份”“导入备份”那两颗（见 src/backup.js、src/app/useBackup.js）。
# 12 月 6 日把这一节从 App.jsx 搬出去之前补的网：先在没搬的代码上跑过，搬完再跑，前后一样才算数。
import json, os, re, sys, tempfile, time
from playwright.sync_api import sync_playwright
from mailkit import *

SHOTS = os.environ.get("KFS_SHOTS")

def note(page):
    return page.evaluate("""() => { const ns = [...document.querySelectorAll('div')].filter((d) => !d.children.length && /^(备份已下载|备份交给你了|导入了|导入没成功)/.test(d.textContent || '')); return ns.length ? ns[0].textContent : ''; }""")

def run():
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"]) if CHROME else p.chromium.launch(args=["--no-sandbox"])
        mock("/__debug/reset")
        ctx = browser.new_context(**IPHONE, accept_downloads=True)
        ctx.add_init_script(STUB)
        page = ctx.new_page()
        errs = []
        page.on("pageerror", lambda e: errs.append(str(e)))
        first_time(page)
        say(page, "原样回：备份之前说的话")
        page.get_by_text("备份之前说的话", exact=True).first.wait_for(timeout=20000)
        wait_js(page, "document.body.innerText.split('备份之前说的话').length >= 3", timeout=30000)
        time.sleep(1.5)
        cid = last_chat(page)
        settings0 = page.evaluate(KV, "kfs2:settings")

        # ---------- 导出 ----------
        open_panel(page)
        exp = page.get_by_role("button", name="导出备份")
        exp.scroll_into_view_if_needed(); time.sleep(0.3)
        ok(note(page) == "", "刚打开面板：备份底下没有那行小字")
        with page.expect_download(timeout=15000) as dl:
            exp.click()
        d = dl.value
        name = d.suggested_filename
        ok(re.fullmatch(r"开封府备份-\d{4}-\d{2}-\d{2}\.json", name) is not None, f"导出备份：下了一份文件，名字带日子（{name}）")
        obj = json.load(open(d.path(), encoding="utf-8"))
        data = obj.get("data") or {}
        ok(obj.get("app") == "kaifengfu" and obj.get("v") == 1 and bool(obj.get("exportedAt")), "文件里记着是开封府的备份、第几版、几时导的")
        chat_key = "kfs2:chat:" + cid
        ok("kfs2:index" in data and chat_key in data and "备份之前说的话" in data[chat_key], "文件里有对话目录，也有这段对话（她说的那句在里头）")
        ok(all(isinstance(v, str) for v in data.values()), "文件里每一条都是原样的字串")
        time.sleep(0.3)
        ok(note(page) == f"备份已下载：{name}", f"底下一行小字说下好了（{note(page)}）")
        if SHOTS: page.screenshot(path=os.path.join(SHOTS, "backup_export.png"))
        close_panel(page)
        open_panel(page)
        page.get_by_role("button", name="导出备份").scroll_into_view_if_needed(); time.sleep(0.3)
        ok(note(page) == "", "面板关了再开：那行小字收了")

        # ---------- 导入：不是备份的文件 ----------
        tmp = tempfile.mkdtemp(prefix="kfs-backup-")
        bad = os.path.join(tmp, "不是备份.json")
        json.dump({"app": "别家", "data": {"kfs2:index": "[]"}}, open(bad, "w", encoding="utf-8"), ensure_ascii=False)
        picker = page.locator('input[type=file][accept*="json"]')
        picker.set_input_files(bad); time.sleep(0.6)
        ok(note(page) == "导入没成功：这不是开封府的备份", f"拿别家的文件来导：说不是开封府的备份（{note(page)}）")
        broken = os.path.join(tmp, "坏的.json")
        open(broken, "w", encoding="utf-8").write("{不是 json")
        picker.set_input_files(broken); time.sleep(0.6)
        ok(note(page).startswith("导入没成功："), f"文件坏了：说没成功（{note(page)}）")
        ok(json.loads(page.evaluate(KV, "kfs2:index")) and last_chat(page) == cid, "没导成的两回：存档原样")

        # ---------- 导入：一份多了一段对话的备份 ----------
        index = json.loads(data["kfs2:index"])
        new_id = "backupnew1"
        newer = max([c.get("updatedAt", 0) for c in index] + [0]) + 60000
        index2 = [{"id": new_id, "title": "备份里带来的那一段", "preview": "从备份里来", "updatedAt": newer}] + index
        new_chat = [{"id": "bn1h", "role": "her", "ts": newer - 1000, "text": "备份里带来的话"}]
        pack = {"app": "kaifengfu", "v": 1, "exportedAt": "2026-12-06T00:00:00.000Z", "data": {
            "kfs2:index": json.dumps(index2, ensure_ascii=False),
            "kfs2:chat:" + new_id: json.dumps(new_chat, ensure_ascii=False),
            chat_key: json.dumps([{"id": "x", "role": "her", "ts": 1, "text": "备份里的旧样子，不该盖掉眼下的"}], ensure_ascii=False),
            "kfs2:settings": json.dumps({"model": "备份里的设置，不该盖掉眼下的"}, ensure_ascii=False),
            "kfs2:lastChat": new_id,
            "别的东西": "不是开封府的键",
            "kfs2:odd": 123,
        }}
        good = os.path.join(tmp, "开封府备份-带一段新的.json")
        json.dump(pack, open(good, "w", encoding="utf-8"), ensure_ascii=False)
        picker.set_input_files(good); time.sleep(0.5)
        ok(note(page) == "导入了 2 条记录，马上刷新。", f"导进一份多了一段对话的备份：说导了两条（目录、新的那段），马上刷新（{note(page)}）")
        if SHOTS: page.screenshot(path=os.path.join(SHOTS, "backup_import.png"))
        kite(page)  # 过一会儿它自己刷新了，燕子又出来
        time.sleep(1.0)
        index3 = json.loads(page.evaluate(KV, "kfs2:index"))
        ids = [c["id"] for c in index3]
        ok(ids.count(new_id) == 1 and ids.count(cid) == 1 and len(ids) == len(index) + 1, f"刷新以后目录里多了备份带来的那一段，原来的一段没重（{len(index)} → {len(ids)}）")
        ok(ids[0] == new_id, "目录照最近动过的排：新带来的那段排最前")
        got = page.evaluate(KV, "kfs2:chat:" + new_id)
        ok(got is not None and "备份里带来的话" in got, "新带来的那段对话存下了")
        mine = page.evaluate(KV, chat_key)
        ok("备份之前说的话" in mine and "不该盖掉" not in mine, "眼下已经有的那段对话没被备份里的旧样子盖掉")
        ok(page.evaluate(KV, "kfs2:settings") == settings0, "眼下的设置没被备份里的盖掉")
        ok(last_chat(page) == cid, "眼下开着的还是原来那段（lastChat 不跟着备份走）")
        ok(page.evaluate(KV, "别的东西") is None and page.evaluate(KV, "kfs2:odd") is None, "不是开封府的键、不是字串的：没导")
        ok("备份之前说的话" in page.evaluate("document.body.innerText"), "刷新以后原来那段对话还在眼前")

        ok(not errs, "页面没有报错" + (f"：{errs[:2]}" if errs else ""))
        browser.close()

if __name__ == "__main__":
    run()
    print(f"\n通过 {count['passed']}  失败 {count['failed']}")
    raise SystemExit(1 if count["failed"] else 0)
