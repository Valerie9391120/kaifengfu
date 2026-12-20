# 聊天记录只画最近的一截（src/chat/window.js、src/app/useRowWindow.js）：
# 很长的一段点开只画最后一截；往上翻、快到顶了接上一截，眼前那几条原地不动、不被拽到底；
# 翻回最底下把接过的收掉；她发话、他回话照旧；点上面回到画出来的那一截的顶；换一段对话从最后一截重来；短的对话跟原来一样。
# 真的浏览器。先在 source/ 里 npm run build:test，起好两个服务（见开发说明），再：python3 tests/e2e_window.py
#
# 跑两遍：一遍照 iPhone 上 iOS 26 以前的 WebKit（没有“滚动锚定”，东西变高了位置不会自己挪），
# 一遍留着它（电脑上的 Chrome、iOS 27 起的 WebKit）。两种都得过：接一截的时候位置只许挪一回。
# 这里造的对话是编的，没有她的话。
import json, os, sys, time
from playwright.sync_api import sync_playwright
from mailkit import *

errors = []
SEED = """(recs) => new Promise((res, rej) => { const o = indexedDB.open('kfs-local'); o.onsuccess = () => { const tx = o.result.transaction('kv', 'readwrite');
  recs.forEach((r) => tx.objectStore('kv').put({ k: r[0], v: r[1], dirty: 1, del: 0 })); tx.oncomplete = () => res(true); tx.onerror = () => rej(tx.error); }; o.onerror = () => rej(o.error); })"""
NO_ANCHOR = "html, html * { overflow-anchor: none !important; }"

SC = "document.querySelector('.kfs-chat-scroll')"
ROWS = "document.querySelectorAll('.kfs-chat-rows > *').length"
GAP = f"(() => {{ const e = {SC}; return Math.round(e.scrollHeight - e.clientHeight - e.scrollTop); }})()"
TOP = f"Math.round({SC}.scrollTop)"
HAS = "(t) => [...document.querySelectorAll('.kfs-chat-rows > *')].some((n) => n.textContent.includes(t))"
# 眼下屏幕上（聊天记录那一片里）最靠上的那一行：记下它，回它离屏幕顶多远
MARK = f"""(() => {{ const box = {SC}.getBoundingClientRect(); const rows = [...document.querySelectorAll('.kfs-chat-rows > *')];
  const hit = rows.find((n) => n.getBoundingClientRect().top >= box.top + 4); window.__mark = hit; return hit ? Math.round(hit.getBoundingClientRect().top) : null; }})()"""
MARK_NOW = "(() => { const n = window.__mark; return n && n.isConnected ? Math.round(n.getBoundingClientRect().top) : null; })()"
AWAY = "(() => { const b = document.querySelector('.kfs-latest'); return !!b && getComputedStyle(b).visibility === 'visible'; })()"

# 一问一答 turns 个来回：她一行，他两行（心里话、回话）；一分钟一条，不另起钟点那一行
def long_chat(tag, turns):
    rows, t = [], int(time.time() * 1000) - turns * 2 * 60000 - 3600000
    for i in range(turns):
        t += 60000
        rows.append({"id": f"{tag}{i}h", "role": "her", "ts": t, "text": f"{tag}第{i}问" + "问" * (6 + i % 30)})
        t += 60000
        raw = f"{tag}第{i}答" + "答" * (20 + (i * 7) % 120)
        rows.append({"id": f"{tag}{i}m", "role": "him", "ts": t, "raw": raw, "items": [{"type": "text", "text": raw}], "thinking": "（编的心声）"})
    return rows

def plant(page, chats):
    index = json.loads(page.evaluate(KV, "kfs2:index") or "[]")
    recs = []
    for cid, title, rows in chats:
        index = [{"id": cid, "title": title, "preview": "旧的", "updatedAt": int(time.time() * 1000)}] + [c for c in index if c["id"] != cid]
        recs.append(["kfs2:chat:" + cid, json.dumps(rows, ensure_ascii=False)])
    recs.append(["kfs2:index", json.dumps(index, ensure_ascii=False)])
    page.evaluate(SEED, recs)
    page.reload(); kite(page); time.sleep(1.0)

def open_chat(page, title):
    page.get_by_role("button", name="打开侧栏").click(); time.sleep(0.6)
    page.locator(".kfs-history button", has_text=title).first.click()
    time.sleep(1.2)

def scroll_to(page, top):
    page.evaluate(f"{SC}.scrollTop = {top}")
    time.sleep(0.35)

SYNC = "document.dispatchEvent(new Event('visibilitychange'))"
def syncs(page, n, gap=0.7):
    for _ in range(n):
        page.evaluate(SYNC)
        time.sleep(gap)
LOCALKEYS = """(prefix) => new Promise((res, rej) => { const o = indexedDB.open('kfs-local'); o.onsuccess = () => { const r = o.result.transaction('kv').objectStore('kv').getAll();
  r.onsuccess = () => res(r.result.filter((x) => !x.del && String(x.k).startsWith(prefix)).map((x) => x.k).sort()); r.onerror = () => rej(r.error); }; o.onerror = () => rej(o.error); })"""
# 另一台设备往这段对话的末尾添一批话：直接写进它本地的存档（标成还没传），重开一回让它传上去。
# 对话已经是小段的就另起一段，还是整行的就把整行重写
def append_on(pb, cid, more):
    keys = pb.evaluate(LOCALKEYS, "kfs2:cseg:" + cid + ":")
    if keys:
        no = max(int(k.rsplit(":", 1)[1]) for k in keys) + 1
        pb.evaluate(SEED, [[f"kfs2:cseg:{cid}:{no:06d}", json.dumps(more, ensure_ascii=False)]])
    else:
        whole = json.loads(pb.evaluate(KV, "kfs2:chat:" + cid) or "[]")
        pb.evaluate(SEED, [["kfs2:chat:" + cid, json.dumps(whole + more, ensure_ascii=False)]])
    pb.reload(); kite(pb); time.sleep(1.0)
    syncs(pb, 2)

def run(browser, anchor):
    tag = "留着滚动锚定" if anchor else "照 iPhone（没有滚动锚定）"
    mock("/__debug/reset")
    ctx = browser.new_context(**IPHONE)
    ctx.add_init_script(STUB)
    page = ctx.new_page()
    page.on("pageerror", lambda e: errors.append(tag + ": " + str(e)))
    first_time(page)
    time.sleep(2.0)
    TURNS = 400   # 一千二百行
    plant(page, [("winlong", "很长的一段", long_chat("长", TURNS)), ("winshort", "短的一段", long_chat("短", 12))])
    if not anchor:
        page.add_style_tag(content=NO_ANCHOR)

    # ---- 短的对话：跟原来一样，整段都画 ----
    open_chat(page, "短的一段")
    ok(page.evaluate(ROWS) == 37, f"[{tag}] 短的对话（十二个来回）整段都画出来：三十六行，加最前头一行钟点（实际 {page.evaluate(ROWS)}）")
    ok(page.evaluate(HAS, "短第0问") and page.evaluate(HAS, "短第11答"), f"[{tag}] 短的对话头一句、最后一句都在")

    # ---- 很长的一段：只画最后一截 ----
    open_chat(page, "很长的一段")
    n0 = page.evaluate(ROWS)
    ok(240 <= n0 <= 243, f"[{tag}] 很长的一段点开只画最后一截：二百四十行上下（实际 {n0}，整段一千二百行）")
    ok(page.evaluate(HAS, f"长第{TURNS - 1}答") and not page.evaluate(HAS, "长第0问"), f"[{tag}] 最后一句在，头一句没画")
    ok(page.evaluate(GAP) < 2, f"[{tag}] 点开停在最底下（离底 {page.evaluate(GAP)}）")
    first_txt = page.evaluate("document.querySelector('.kfs-chat-rows > *').textContent")
    ok("问" in first_txt and "答" not in first_txt, f"[{tag}] 这一截从一条话的头一行画起，不从半条中间起（头一行是她的一问）")

    # ---- 往上翻一点：离顶还远，不接 ----
    scroll_to(page, 4000)
    ok(page.evaluate(ROWS) == n0, f"[{tag}] 往上翻、离这一截的顶还远（四千像素）：不接")
    ok(page.evaluate(AWAY), f"[{tag}] 翻上去了，“回到最新”的圆钮出来")

    # ---- 快到顶了：接上一截，眼前那几条原地不动，不被拽到底 ----
    scroll_to(page, 1600)
    y0 = page.evaluate(MARK)
    page.evaluate(f"{SC}.scrollTop = 900")
    time.sleep(0.5)
    n1 = page.evaluate(ROWS)
    y1 = page.evaluate(MARK_NOW)
    ok(n1 - n0 == 240, f"[{tag}] 离顶不到一千五百像素：往上接一截，多画二百四十行（{n0} → {n1}）")
    ok(y1 is not None and abs((y1 - y0) - 700) <= 2, f"[{tag}] 接上去以后眼前那几条原地不动：只有她自己翻的那七百像素（记下的那一行挪了 {None if y1 is None else y1 - y0}）")
    ok(page.evaluate(GAP) > 3000 and page.evaluate(AWAY), f"[{tag}] 没被拽到最底下（离底 {page.evaluate(GAP)}），圆钮还在")
    top_after = page.evaluate(TOP)
    time.sleep(0.8)
    ok(page.evaluate(TOP) == top_after and page.evaluate(ROWS) == n1, f"[{tag}] 接完就停：不动的时候不接第二截，位置也不再变")

    # ---- 她自己滑回最底下（不点圆钮）：接过的那一截收掉 ----
    page.evaluate(f"{SC}.scrollTop = {SC}.scrollHeight")
    time.sleep(0.8)
    nb = page.evaluate(ROWS)
    ok(240 <= nb <= 243 and page.evaluate(GAP) < 2 and not page.evaluate(AWAY), f"[{tag}] 自己滑回最底下：接过的那一截收掉（{n1} → {nb}），停在最底下，圆钮收了")
    ok(page.evaluate(HAS, f"长第{TURNS - 1}答"), f"[{tag}] 收完最后一句还在眼前")
    # 刚离开最底下一点点（圆钮刚出来）：不接也不收，位置不动
    scroll_to(page, page.evaluate(TOP) - 300)
    t_small = page.evaluate(TOP)
    time.sleep(0.5)
    ok(page.evaluate(ROWS) == nb and page.evaluate(TOP) == t_small and page.evaluate(AWAY), f"[{tag}] 往上翻三百像素：不接也不收，位置不动，圆钮出来")

    # ---- 一路翻到最头上：能看到头一句，到头了不再接 ----
    for _ in range(12):
        if page.evaluate(HAS, "长第0问"): break
        page.evaluate(f"{SC}.scrollTop = 300"); time.sleep(0.35)
    n_all = page.evaluate(ROWS)
    ok(page.evaluate(HAS, "长第0问") and n_all == TURNS * 3 + 1, f"[{tag}] 一截一截往上翻，翻得到头一句；这时候整段都画着（{n_all} 行，连最前头那行钟点）")
    page.evaluate(f"{SC}.scrollTop = 0"); time.sleep(0.4)
    ok(page.evaluate(ROWS) == n_all and page.evaluate(TOP) == 0, f"[{tag}] 到头了：不再接，停在最顶上")

    # ---- 点圆钮回到最新：接过的收掉，停在最底下 ----
    page.get_by_role("button", name="回到最新").click()
    time.sleep(1.4)
    n2 = page.evaluate(ROWS)
    ok(240 <= n2 <= 243, f"[{tag}] 点“回到最新”：往上接过的收掉，又只画最后一截（{n_all} → {n2}）")
    ok(page.evaluate(GAP) < 2 and not page.evaluate(AWAY), f"[{tag}] 停在最底下（离底 {page.evaluate(GAP)}），圆钮收了")
    ok(page.evaluate(HAS, f"长第{TURNS - 1}答"), f"[{tag}] 最后一句还在眼前")

    # ---- 她发话、他回话：照旧，停在底下；这一截跟着长，不往回缩 ----
    chat(page, "新说的一句")
    n3 = page.evaluate(ROWS)
    ok(page.evaluate(HAS, "新说的一句") and page.evaluate(HAS, "收到：新说的一句") and page.evaluate(HAS, "第二条"), f"[{tag}] 在很长的这一段里发话、他回两条：都摆出来了")
    ok(n3 > n2 and n3 - n2 <= 6 and page.evaluate(GAP) < 2, f"[{tag}] 新来的几行接在底下（{n2} → {n3}），上头那一截不动，人在最底下")
    whole = json.loads(page.evaluate(KV, "kfs2:chat:winlong") or "null")
    if whole is None:
        segs = page.evaluate("""() => new Promise((res) => { const o = indexedDB.open('kfs-local'); o.onsuccess = () => { const r = o.result.transaction('kv').objectStore('kv').getAll();
          r.onsuccess = () => res(r.result.filter((x) => String(x.k).startsWith('kfs2:cseg:winlong:') && !x.del).sort((a, b) => (a.k < b.k ? -1 : 1)).map((x) => x.v)); }; })""")
        whole = [m for s in segs for m in json.loads(s)]
    ok(len(whole) >= TURNS * 2 + 2 and whole[0]["id"] == "长0h" and any(m.get("text") == "新说的一句" for m in whole), f"[{tag}] 存下来的还是整段：八百条旧的一条不少，加上新说的（共 {len(whole)} 条）")

    # ---- 她翻着旧的，他回话：不拽她 ----
    say(page, "翻着的时候来话")
    time.sleep(0.25)
    scroll_to(page, 5000)
    page.evaluate(MARK)
    ya = page.evaluate(MARK_NOW)
    page.get_by_text("第二条").last.wait_for(timeout=20000, state="attached")
    wait_js(page, "(() => [...document.querySelectorAll('.kfs-chat-rows > *')].some((n) => n.textContent.includes('收到：翻着的时候来话')))()", 20000)
    time.sleep(1.5)
    yb = page.evaluate(MARK_NOW)
    ok(ya is not None and yb is not None and abs(yb - ya) <= 2 and page.evaluate(AWAY), f"[{tag}] 她翻着旧的、他的回话到了：眼前那几条不动（挪了 {None if yb is None or ya is None else yb - ya}），圆钮出来")
    ok(page.evaluate(HAS, "收到：翻着的时候来话"), f"[{tag}] 回话画在底下了")

    # ---- 点上面：滑到画出来的那一截的顶，滑的工夫里不接；手指一落再接上一截 ----
    n4 = page.evaluate(ROWS)
    page.locator(".kfs-bar-mid").click()
    time.sleep(1.0)
    ok(page.evaluate(TOP) == 0 and page.evaluate(ROWS) == n4, f"[{tag}] 点上面：滑到画出来的这一截的顶，滑的工夫里不往上接（还是 {n4} 行）")
    page.evaluate(MARK)
    yc = page.evaluate(MARK_NOW)
    page.locator(".kfs-chat-scroll").dispatch_event("wheel", {"deltaY": -40})
    time.sleep(0.5)
    n5 = page.evaluate(ROWS)
    yd = page.evaluate(MARK_NOW)
    ok(n5 - n4 == 240, f"[{tag}] 到了顶再动一下（滚轮、手指）：接上一截（{n4} → {n5}）")
    ok(yd is not None and abs(yd - yc) <= 2 and page.evaluate(TOP) > 1000, f"[{tag}] 接上以后眼前那几条不动（挪了 {None if yd is None else yd - yc}），上头有了可以接着翻的")

    # ---- 换一段对话再回来：从最后一截重来 ----
    open_chat(page, "短的一段")
    ok(page.evaluate(ROWS) == 37, f"[{tag}] 换到短的那一段：整段都画")
    open_chat(page, "很长的一段")
    n6 = page.evaluate(ROWS)
    ok(240 <= n6 <= 246 and page.evaluate(GAP) < 2, f"[{tag}] 再回到很长的那一段：从最后一截重来（{n6} 行），停在最底下")

    # ---- 划掉重开，再从历史里点开：也只画最后一截 ----
    page.reload(); kite(page); time.sleep(1.0)
    if not anchor:
        page.add_style_tag(content=NO_ANCHOR)
    open_chat(page, "很长的一段")
    n7 = page.evaluate(ROWS)
    ok(240 <= n7 <= 246 and page.evaluate(HAS, "收到：翻着的时候来话") and not page.evaluate(HAS, "长第0问") and page.evaluate(GAP) < 2, f"[{tag}] 划掉重开、再从历史里点开：只画最后一截（{n7} 行），最后那句在，停在最底下")

    # ---- 她翻着旧的，别的设备往这一段里添了一大批话：这一截只往下长，眼前那几条不动，不收 ----
    syncs(page, 2)
    B = browser.new_context(**IPHONE)
    B.add_init_script(STUB)
    pb = B.new_page()
    pb.on("pageerror", lambda e: errors.append(tag + "（另一台）: " + str(e)))
    second_device(pb)
    time.sleep(2.0)
    scroll_to(page, page.evaluate(TOP) - 2500)
    page.evaluate(MARK)
    ye = page.evaluate(MARK_NOW)
    append_on(pb, "winlong", long_chat("远", 90))
    syncs(page, 3)
    wait_js(page, "(() => [...document.querySelectorAll('.kfs-chat-rows > *')].some((n) => n.textContent.includes('远第89答')))()", 20000)
    time.sleep(0.8)
    n8 = page.evaluate(ROWS)
    yf = page.evaluate(MARK_NOW)
    ok(n8 == n7 + 270, f"[{tag}] 她翻着旧的、另一台添了九十个来回：这一截往下长了二百七十行（{n7} → {n8}），上头不动、也不收")
    ok(ye is not None and yf is not None and abs(yf - ye) <= 2 and page.evaluate(AWAY), f"[{tag}] 眼前那几条不动（挪了 {None if ye is None or yf is None else yf - ye}），圆钮在")
    page.evaluate(f"{SC}.scrollTop = {SC}.scrollHeight")
    time.sleep(0.8)
    n9 = page.evaluate(ROWS)
    ok(240 <= n9 <= 246 and page.evaluate(GAP) < 2 and not page.evaluate(AWAY) and page.evaluate(HAS, "远第89答"), f"[{tag}] 滑回最底下：画着两截多了，收回最后一截（{n8} → {n9}），最后一句在眼前")

    # ---- 她在最底下跟着，新话攒了一截（另一台又添了一大批；一直在底下聊也是这样）：收回最后一截，照旧跟到底 ----
    append_on(pb, "winlong", long_chat("再", 90))
    syncs(page, 3)
    wait_js(page, "(() => [...document.querySelectorAll('.kfs-chat-rows > *')].some((n) => n.textContent.includes('再第89答')))()", 20000)
    time.sleep(0.8)
    n10 = page.evaluate(ROWS)
    ok(240 <= n10 <= 246, f"[{tag}] 她在最底下、底下一下子多了二百七十行：收回最后一截（画着 {n10} 行，没有攒成五百多行）")
    ok(page.evaluate(GAP) < 2 and not page.evaluate(AWAY) and page.evaluate(HAS, "再第89答") and not page.evaluate(HAS, "远第0问"), f"[{tag}] 照旧跟到最底下（离底 {page.evaluate(GAP)}），圆钮没出来，最新那句在眼前")
    B.close()
    ctx.close()

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"]) if CHROME else p.chromium.launch(args=["--no-sandbox"])
    run(browser, False)
    run(browser, True)
    browser.close()

ok(not errors, f"页面没有报错（{errors[:2]}）")
print(f"\n{count['passed']} passed, {count['failed']} failed")
sys.exit(1 if count["failed"] else 0)
