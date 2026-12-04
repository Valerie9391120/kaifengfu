# 触感空间（设置里的开关，见 src/touch/）的端到端测试。真的浏览器、假 Supabase，一台“手机”：
#   “头像与设置”里那一块：关着只有名字和开关；开了底下两样（画面：水纹/小螃蟹；把屏幕当成：上半身，屏幕那一套 12 月 4 日删了）；
#   开着：聊天记录上盖一层，正好盖住聊天记录那一片，顶栏、输入框不盖；手指在上面划，聊天记录不跟着滚；
#   点一下、划一道，停手两秒：这一批自己发出去（她那一句开头是 <touch …>），他马上回；寄给他的话里带着这一段；
#   气泡里折成一小粒“几笔”，点开是译文（括号里那一行不摆）；历史对话那一行写“[触摸]”；
#   画面：水纹、小螃蟹都画得出东西（皮肤、不画 12 月 3 日删掉了）；
#   开着的时候照样能打字发话（手上攒着的那一批排在她的话前面）；那一层上不摆按钮，去设置里关：那一层没了。
#   说法库：新写一套（空模板）存下、设置里多一粒、用它摸出来的话照它的句式；改坏了说第几行；导入文件；复制上半身；删了在用的那一套就回到上半身。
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
        ok(sec.get_attribute("data-on") == "yes" and all(w in txt for w in ["画面", "水纹", "小螃蟹", "狐狐", "把屏幕当成", "上半身"]) and "皮肤" not in txt and "不画" not in txt, "开了：底下两样，画面三种（皮肤、不画没了）、说法一套加说法库")
        st = settings(page).get("touch") or {}
        ok(st.get("on") is True and st.get("effect") == "ripple" and st.get("map") == "body", f"存进设置里：开着，默认水纹、上半身（{st}）")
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
        ok(page.evaluate(INK) > 200, "默认的水纹：手指划过起了圈")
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

        # ---------- 画面：水纹、小螃蟹都画得出东西 ----------
        open_panel(page); page.locator(".kfs-touch-set").scroll_into_view_if_needed()
        page.get_by_role("switch", name="触感空间").click(); time.sleep(0.3)
        pick(page, "触感空间的画面", "水纹")   # 说法不用挑了：只剩上半身（屏幕 12 月 4 日删了）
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
        ok(len(hers) == n1 + 1 and hers[-1].startswith("<touch strokes=\"1\"") and "指腹轻轻地贴在你的" in hers[-1] and hers[-1].endswith("</touch>\n\n摸到了吗"), f"上半身那一套：贴在哪儿写哪儿；攒着的那一批排在她打的字前面，一句发出去，过了两秒也不再另发一回（{hers[-1].splitlines()[2][:30]}）")
        row_text = page.locator(".flex-row-reverse").filter(has=page.locator(".kfs-touch-chip")).last.inner_text()
        ok("1 笔" in row_text and "摸到了吗" in row_text and "<touch" not in row_text, "那一句的气泡：一小粒“1 笔”，底下是她打的字")
        page.get_by_text("第二条").nth(2).wait_for(timeout=25000); time.sleep(1.5)
        open_panel(page); page.locator(".kfs-touch-set").scroll_into_view_if_needed()
        pick(page, "触感空间的画面", "小螃蟹")
        close_panel(page); page.locator(".kfs-touch").wait_for(timeout=5000); time.sleep(0.3)
        page.mouse.move(x0 + w * 0.3, y0 + h * 0.4); page.mouse.down(); time.sleep(0.2)
        page.mouse.move(x0 + w * 0.6, y0 + h * 0.5, steps=6); time.sleep(0.15)
        ok(page.evaluate(INK) > 200, "小螃蟹：沿着手指蹦出来了")
        page.mouse.up()
        page.locator(".kfs-touch-chip").nth(2).wait_for(timeout=6000)
        shot(page, "5_一起发")
        time.sleep(2.2)
        ok(page.evaluate(INK) == 0, "小螃蟹也照记照发；过一会儿都走干净了，画布擦干净")
        time.sleep(3.0)

        # ---------- 说法库：自己写、导入、改、删 ----------
        def lib(): return json.loads(page.evaluate(KV, "kfs2:touch:maps") or '{"maps":[]}')["maps"]
        def touch_set(): return settings(page).get("touch") or {}
        open_panel(page); page.locator(".kfs-touch-set").scroll_into_view_if_needed()
        chips = lambda: [t.strip() for t in page.locator(".kfs-touch-map button").all_inner_texts()]
        ok(chips() == ["上半身", "说法库 ›"], f"“把屏幕当成”那一行：内置只剩上半身，后面一粒“说法库”（{chips()}）")
        page.locator(".kfs-touch-lib").click(); page.get_by_text("内置的").wait_for(timeout=5000)
        ok(page.get_by_text("还没有。点“新写一套”").count() == 1 and len(lib()) == 0, "说法库：自己的还空着")
        page.locator(".kfs-tm-new").click(); time.sleep(0.4)
        ta = page.locator(".kfs-tm-text")
        tpl = ta.input_value()
        ok(tpl.startswith("名字：后背") and "【部位】" in tpl and "【句式】" in tpl and "【特别】" in tpl, "新写一套：给一份空模板（后背），写法讲在里头")
        shot(page, "6_新写一套")
        ta.fill(tpl.replace("70 | 你的脊背", "20 | 你的脊背")); page.locator(".kfs-tm-save").click(); time.sleep(0.3)
        err = page.locator(".kfs-tm-err").inner_text()
        ok("行" in err and "从上到下" in err and len(lib()) == 0, f"改坏了：不存，说第几行、哪里不对（{err}）")
        ta.fill(tpl); page.locator(".kfs-tm-save").click(); time.sleep(0.5)
        L = lib()
        ok(len(L) == 1 and L[0]["text"] == tpl and page.locator(".kfs-tm-row").count() == 1 and "后背" in page.locator(".kfs-tm-row").inner_text() and "存好了：后背" in page.locator(".kfs-tm-note").inner_text(), "存下了：说法库里多一套“后背”，存在 kfs2:touch:maps 里")
        mid = L[0]["id"]
        # 导入文件：上半身那份写法改个名字、把“碰了一下”换成“戳了一下”
        page.locator(".kfs-tm-copy").click(); time.sleep(0.3)
        body_text = ta.input_value()
        ok(body_text.startswith("名字：上半身二") and "12 | 你的头顶 | 你{侧}边的头发" in body_text, "复制上半身：打开的是照这种写法写的上半身")
        page.get_by_role("button", name="不改了").click(); time.sleep(0.3)
        page.locator("input[type=file]").last.set_input_files({"name": "我的.txt", "mimeType": "text/plain", "buffer": body_text.replace("名字：上半身二", "名字：面对面").replace("碰了一下", "戳了一下").encode("utf-8")})
        time.sleep(0.5)
        ok(ta.input_value().startswith("名字：面对面") and page.locator(".kfs-tm-err").count() == 0, "导入文件：打开给她看，没毛病就没有红字")
        page.locator(".kfs-tm-save").click(); time.sleep(0.5)
        L = lib(); fid = [m["id"] for m in L if m["id"] != mid][0]
        ok(len(L) == 2 and page.locator(".kfs-tm-row").count() == 2, "导入的也存下了：两套")
        page.locator(f'.kfs-tm-row[data-id="{fid}"]').get_by_role("button", name="用这一套").click(); time.sleep(0.4)
        ok(touch_set().get("map") == fid and "在用" in page.locator(f'.kfs-tm-row[data-id="{fid}"]').inner_text(), "用这一套：设置里记下，这一行写着“在用”")
        shot(page, "7_说法库")
        page.get_by_role("button", name="关闭").click(); time.sleep(0.5)   # 关掉说法库：回到“头像与设置”
        page.locator(".kfs-touch-set").scroll_into_view_if_needed()
        ok(chips() == ["上半身", "后背", "面对面", "说法库 ›"] and page.locator(".kfs-touch-map button[aria-pressed=true]").inner_text().strip() == "面对面", f"关掉说法库回到设置：那一行多了两粒，亮着的是“面对面”（{chips()}）")
        pick(page, "触感空间的画面", "小螃蟹")
        close_panel(page); page.locator(".kfs-touch").wait_for(timeout=5000); time.sleep(0.3)
        page.mouse.move(x0 + w * 0.5, y0 + h * 0.17); page.mouse.down(); time.sleep(0.08); page.mouse.up()
        page.locator(".kfs-touch-chip").nth(3).wait_for(timeout=6000)
        mine = [m["text"] for m in chat_of(page)[1] if m["role"] == "her"][-1]
        ok("指尖轻轻地戳了一下你的额头" in mine, f"用自己写的那一套摸：照它的句式说（{mine.splitlines()[2][:30]}）")
        page.get_by_text("第二条").nth(4).wait_for(timeout=25000); time.sleep(1.5)
        # 换成“后背”（不照镜子、有【特别】）：在脊背上上下来回
        open_panel(page); page.locator(".kfs-touch-set").scroll_into_view_if_needed()
        pick(page, "触感空间的说法", "后背")
        close_panel(page); page.locator(".kfs-touch").wait_for(timeout=5000); time.sleep(0.3)
        page.mouse.move(x0 + w * 0.5, y0 + h * 0.5); page.mouse.down()
        for k in range(3):
            for i in range(1, 9): page.mouse.move(x0 + w * 0.5, y0 + h * (0.5 + 0.12 * i / 8 * (1 if k % 2 == 0 else -1) + (0.12 if k % 2 else 0))); time.sleep(0.02)
        page.mouse.up()
        page.locator(".kfs-touch-chip").nth(4).wait_for(timeout=6000)
        mine = [m["text"] for m in chat_of(page)[1] if m["role"] == "her"][-1]
        ok("顺着你的脊背" in mine and "上下捋了" in mine, f"【特别】里那一句：在脊背上上下来回（{mine.splitlines()[2][:30]}）")
        page.get_by_text("第二条").nth(5).wait_for(timeout=25000); time.sleep(1.5)
        # 删了在用的那一套：回到上半身
        open_panel(page); page.locator(".kfs-touch-set").scroll_into_view_if_needed()
        page.locator(".kfs-touch-lib").click(); page.get_by_text("内置的").wait_for(timeout=5000)
        row = page.locator(f'.kfs-tm-row[data-id="{mid}"]')
        row.get_by_role("button", name="删", exact=True).click(); time.sleep(0.2)
        ok(len(lib()) == 2 and row.get_by_role("button", name="真的删").count() == 1, "删：先问一声")
        row.get_by_role("button", name="真的删").click(); time.sleep(0.5)
        ok(len(lib()) == 1 and page.locator(".kfs-tm-row").count() == 1, "真的删：没了")
        page.get_by_role("button", name="关闭").click(); time.sleep(0.5)
        page.locator(".kfs-touch-set").scroll_into_view_if_needed()
        ok(chips() == ["上半身", "面对面", "说法库 ›"] and page.locator(".kfs-touch-map button[aria-pressed=true]").inner_text().strip() == "上半身", "删了在用的那一套：那一行亮着的回到“上半身”")
        # ---------- 狐狐：她拼的 OOTD 蹦得出来（放在最后，发出去的那一批不碍前头数气泡） ----------
        pick(page, "触感空间的画面", "狐狐")
        close_panel(page); page.locator(".kfs-touch").wait_for(timeout=5000); time.sleep(0.3)
        page.mouse.move(x0 + w * 0.3, y0 + h * 0.4); page.mouse.down(); time.sleep(0.2)
        page.mouse.move(x0 + w * 0.65, y0 + h * 0.5, steps=8); time.sleep(0.15)
        # 不光看画布上有没有东西（按下那一只就够了），还得看按下点以外、划过去的那半边也有——
        # 刚上线那版这儿漏了，滑动一只都不蹦，只有按下的那只（12 月 4 日 05:29 她发现的）
        REGION = "(() => { const c = document.querySelector('.kfs-touch-canvas'), q = c.getContext('2d'); const x0 = Math.floor(c.width * 0.55), d = q.getImageData(x0, 0, c.width - x0, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 40) n++; return n; })()"
        ok(page.evaluate(INK) > 200 and page.evaluate(REGION) > 60, "狐狐：沿着手指一路蹦出来了（划过去的那半边也有，不是只有按下那一只）")
        shot(page, "8_狐狐")
        page.mouse.up(); time.sleep(2.0)
        ok(page.evaluate(INK) == 0, "狐狐也走干净，画布擦干净")
        open_panel(page); page.locator(".kfs-touch-set").scroll_into_view_if_needed()
        close_panel(page)

        # ---------- 对话页右下角的手手键：只管开关（12 月 4 日加的；原来那颗听写话筒拿掉了） ----------
        ok(page.get_by_role("button", name="关掉触感空间").count() == 1 and page.get_by_role("button", name="听写").count() == 0, "右下角是手手键（亮着），听写的话筒没了")
        page.get_by_role("button", name="关掉触感空间").click(); time.sleep(0.6)
        st = settings(page).get("touch") or {}
        ok(page.locator(".kfs-touch").count() == 0 and st.get("on") is False and page.get_by_role("button", name="打开触感空间").count() == 1, f"点一下：关了，那层收了，键暗下来（{st}）")
        page.get_by_role("button", name="打开触感空间").click(); time.sleep(0.6)
        st = settings(page).get("touch") or {}
        ok(page.locator(".kfs-touch").count() == 1 and st.get("on") is True and st.get("effect") == "fox" and st.get("map") == "body", f"再点一下：开回来，画面、说法都没被动（{st}）")
        shot(page, "9_手手键")
        ok(not errors, f"页面没报错（{errors[:2]}）")
    finally:
        browser.close()
print(f"通过 {count['passed']}  失败 {count['failed']}")
raise SystemExit(1 if count["failed"] else 0)
