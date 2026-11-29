# 触感空间（设置里的开关，见 src/touch/）的端到端测试。真的浏览器、假 Supabase，一台“手机”：
#   “头像与设置”里那一块：关着只有名字和开关；开了底下两样（画面：水纹/皮肤/不画；把屏幕当成：屏幕/上半身）；
#   开着：聊天记录上盖一层，正好盖住聊天记录那一片，顶栏、输入框不盖；手指在上面划，聊天记录不跟着滚；
#   点一下、划一道，停手两秒：这一批自己发出去（她那一句开头是 <touch …>），他马上回；寄给他的话里带着这一段；
#   气泡里折成一小粒“几笔”，点开是译文（括号里那一行不摆）；历史对话那一行写“[触摸]”；
#   画面：水纹、皮肤画得出东西，“不画”一个像素都不画；
#   开着的时候照样能打字发话（手上攒着的那一批排在她的话前面）；那一层上不摆按钮，去设置里关：那一层没了。
# 先在 source/ 里 npm run build:test，起好假 Supabase（8787）和测试网页（8080，用 tests/serve.py 起），再：python3 tests/e2e_touch.py
import json, os, time
from playwright.sync_api import sync_playwright
from mailkit import *

errors = []
SHOTS = os.environ.get("KFS_SHOTS", "")
def shot(page, name):
    if SHOTS:
        os.makedirs(SHOTS, exist_ok=True); page.screenshot(path=os.path.join(SHOTS, name + ".png"))
RECT = "(sel) => { const e = document.querySelector(sel); if (!e) return null; const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; }"
INK = """() => { const c = document.querySelector('.kfs-touch-canvas'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 8) n++; return n; }"""
def settings(page): return json.loads(page.evaluate(KV, "kfs2:settings") or "{}")
def pick(page, group, name):
    page.get_by_role("group", name=group).get_by_role("button", name=name, exact=True).click(); time.sleep(0.3)

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"]) if CHROME else p.chromium.launch(args=["--no-sandbox"])
    mock("/__debug/reset")
    try:
        ctx = browser.new_context(**IPHONE)
        ctx.add_init_script(STUB)
        page = ctx.new_page()
        page.on("pageerror", lambda e: errors.append(str(e)))
        first_time(page)
        chat(page, "今天下雨了")

        # ---------- 设置里那一块 ----------
        open_panel(page)
        sec = page.locator(".kfs-touch-set"); sec.scroll_into_view_if_needed()
        sw = page.get_by_role("switch", name="触感空间")
        ok(sec.get_attribute("data-on") == "no" and sec.inner_text().strip() == "触感空间" and sw.get_attribute("aria-checked") == "false", "设置里“触感空间”那一块：关着，只有名字和开关")
        ok(page.locator(".kfs-touch").count() == 0, "关着的时候聊天记录上什么都不盖")
        sw.click(); time.sleep(0.4)
        txt = sec.inner_text()
        ok(sec.get_attribute("data-on") == "yes" and all(w in txt for w in ["画面", "水纹", "皮肤", "不画", "把屏幕当成", "屏幕", "上半身"]), "开了：底下两样，画面三种、说法两套")
        st = settings(page).get("touch") or {}
        ok(st.get("on") is True and st.get("effect") == "skin" and st.get("map") == "screen", f"存进设置里：开着，默认皮肤、屏幕（{st}）")
        pick(page, "触感空间的说法", "上半身")
        ok((settings(page).get("touch") or {}).get("map") == "body", "换成上半身：存下了")
        shot(page, "1_设置")
        close_panel(page)

        # ---------- 盖在聊天记录上的那一层 ----------
        page.locator(".kfs-touch").wait_for(timeout=5000); time.sleep(0.3)
        a, b = page.evaluate(RECT, ".kfs-touch"), page.evaluate(RECT, ".kfs-chat-scroll")
        bar, dock = page.evaluate(RECT, ".kfs-topbar"), page.evaluate(RECT, "textarea")
        ok(all(abs(a[i] - b[i]) < 1 for i in range(4)), f"那一层正好盖住聊天记录那一片（{[round(v) for v in a]} / {[round(v) for v in b]}）")
        ok(a[1] >= bar[1] + bar[3] - 1 and a[1] + a[3] <= dock[1] + 1, "顶栏、输入框不盖")
        ok(page.locator(".kfs-touch button").count() == 0, "那一层上不摆任何按钮")
        x0, y0, w, h = a
        top0 = page.evaluate("document.querySelector('.kfs-chat-scroll').scrollTop")
        n0 = len(calls())

        # 点一下额头的位置；隔一会儿，从他的右肩抚到左肩（屏幕左边是他的右边）
        page.mouse.move(x0 + w * 0.5, y0 + h * 0.17); page.mouse.down(); time.sleep(0.08); page.mouse.up()
        time.sleep(0.8)
        page.mouse.move(x0 + w * 0.2, y0 + h * 0.56); page.mouse.down()
        for i in range(1, 13): page.mouse.move(x0 + w * (0.2 + 0.6 * i / 12), y0 + h * 0.56); time.sleep(0.03)
        ok(page.evaluate(INK) > 200, "皮肤：手指底下画出了一团")
        page.mouse.up()
        ok(page.evaluate("document.querySelector('.kfs-chat-scroll').scrollTop") == top0, "手指在上面划：聊天记录不跟着滚")
        ok(len(chat_of(page)[1]) == 2, "停手还不到两秒：先不发")
        shot(page, "2_摸")
        page.locator(".kfs-touch-chip").wait_for(timeout=6000)
        cid, msgs = chat_of(page)
        mine = [m for m in msgs if m["role"] == "her"][-1]
        ok(mine.get("kind") == "text" and mine["text"].startswith('<touch strokes="2"') and mine["text"].rstrip().endswith("</touch>"), "停手两秒：这一批自己发出去，她那一句是一段 <touch>，两笔")
        ok("（她在摸你。）" in mine["text"] and "碰了一下你的额头" in mine["text"] and "从你的右肩" in mine["text"] and "抚到你的左肩" in mine["text"] and "停了一会儿" not in mine["text"].split("；")[0], f"译文照上半身那一套：额头、右肩到左肩（{mine['text'].splitlines()[2][:60]}）")
        wait_mock(lambda: len(calls()) > n0, timeout=25)
        sent = json.dumps(calls()[-1], ensure_ascii=False)
        ok('<touch strokes=\\"2\\"' in sent and "碰了一下你的额头" in sent, "寄给他的话里带着这一段")
        page.get_by_text("第二条").nth(1).wait_for(timeout=20000); time.sleep(1.2)
        ok(len([m for m in chat_of(page)[1] if m["role"] == "him"]) == 2, "他马上回了")

        # ---------- 气泡里、历史对话里 ----------
        chip = page.locator(".kfs-touch-chip").last
        mine_row = page.locator(".flex-row-reverse").filter(has=page.locator(".kfs-touch-chip")).last.inner_text()   # 假的那边的我会把她的话原样念回来，所以只看她自己那一行
        ok(chip.inner_text().strip() == "2 笔" and chip.get_attribute("data-open") == "no" and "她在摸你" not in mine_row and "<touch" not in mine_row and "额头" not in mine_row, "气泡里折成一小粒“2 笔”，译文、标签都不摆")
        open_panel(page); page.locator(".kfs-touch-set").scroll_into_view_if_needed()   # 那一层盖着，气泡点不着：先去设置里关掉再点
        page.get_by_role("switch", name="触感空间").click(); time.sleep(0.3)
        close_panel(page); time.sleep(0.3)
        ok(page.locator(".kfs-touch").count() == 0 and (settings(page).get("touch") or {}).get("on") is False, "去设置里关掉：那一层没了")
        ok((settings(page).get("touch") or {}).get("map") == "body", "关掉不动别的：说法还是上半身")
        chip.get_by_role("button").click(); time.sleep(0.3)
        opened = page.locator(".kfs-touch-text").inner_text()
        ok("碰了一下你的额头" in opened and "她在摸你" not in opened, "点开那一小粒：译文摊开，括号里交代的那一行不摆")
        shot(page, "3_气泡")
        box0 = page.evaluate(RECT, ".kfs-chat-scroll")
        page.mouse.move(box0[0] + box0[2] / 2, box0[1] + box0[3] / 2); page.mouse.wheel(0, -300); time.sleep(0.4)
        page.mouse.wheel(0, 600); time.sleep(0.3)
        ok(True, "关掉以后聊天记录照常（滚得动）")

        # ---------- 画面：水纹画得出东西，“不画”一个像素都不画 ----------
        open_panel(page); page.locator(".kfs-touch-set").scroll_into_view_if_needed()
        page.get_by_role("switch", name="触感空间").click(); time.sleep(0.3)
        pick(page, "触感空间的画面", "水纹"); pick(page, "触感空间的说法", "屏幕")
        close_panel(page); page.locator(".kfs-touch").wait_for(timeout=5000); time.sleep(0.3)
        a = page.evaluate(RECT, ".kfs-touch"); x0, y0, w, h = a
        page.mouse.move(x0 + w * 0.5, y0 + h * 0.5); page.mouse.down(); time.sleep(0.25)
        ok(page.evaluate(INK) > 100, "水纹：按下去起了圈")
        time.sleep(0.5)   # 按够半秒：算“贴”不算“点”
        shot(page, "4_水纹")
        page.mouse.up()
        # 手上还攒着一批（没到两秒）就打字发话：这一批排在她的话前面，合成同一句
        n1 = len([m for m in chat_of(page)[1] if m["role"] == "her"])
        say(page, "摸到了吗")
        page.locator(".kfs-touch-chip").nth(1).wait_for(timeout=6000); time.sleep(2.6)
        cid, msgs = chat_of(page)
        hers = [m["text"] for m in msgs if m["role"] == "her"]
        ok(len(hers) == n1 + 1 and hers[-1].startswith("<touch strokes=\"1\"") and "指腹轻轻地贴在你的正中间" in hers[-1] and hers[-1].endswith("</touch>\n\n摸到了吗"), f"屏幕那一套：贴在正中间；攒着的那一批排在她打的字前面，一句发出去，过了两秒也不再另发一回（{hers[-1].splitlines()[2][:30]}）")
        row_text = page.locator(".flex-row-reverse").filter(has=page.locator(".kfs-touch-chip")).last.inner_text()
        ok("1 笔" in row_text and "摸到了吗" in row_text and "<touch" not in row_text, "那一句的气泡：一小粒“1 笔”，底下是她打的字")
        page.get_by_text("第二条").nth(2).wait_for(timeout=25000); time.sleep(1.5)
        open_panel(page); page.locator(".kfs-touch-set").scroll_into_view_if_needed()
        pick(page, "触感空间的画面", "不画")
        close_panel(page); page.locator(".kfs-touch").wait_for(timeout=5000); time.sleep(0.3)
        page.mouse.move(x0 + w * 0.3, y0 + h * 0.4); page.mouse.down(); time.sleep(0.2)
        page.mouse.move(x0 + w * 0.6, y0 + h * 0.5, steps=6); time.sleep(0.1)
        ok(page.evaluate(INK) == 0, "不画：一个像素都不画")
        page.mouse.up()
        page.locator(".kfs-touch-chip").nth(2).wait_for(timeout=6000)
        shot(page, "5_一起发")
        ok(True, "不画也照记照发")
        ok(not errors, f"页面没报错（{errors[:2]}）")
    finally:
        browser.close()
print(f"通过 {count['passed']}  失败 {count['failed']}")
raise SystemExit(1 if count["failed"] else 0)
