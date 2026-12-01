# 邸报（南衙里那一行；见 src/dibao.js、src/panels/DibaoPage.jsx、static/dibao/）：
#   桌上一册都没有的时候：南衙那一行写“今天的还没捞回来”，点开是一册空的，点封面说一句；
#   存档里摆几份（照闹钟存的样子：小抄、译文、原文、原图；译文原文在一段一段译的地方夹着分页符）：
#   南衙那一行写今天捞回几份、收着几份；点开：盖一层全屏，框里装着札子那一页（隔开的、名字里带暗号）；
#   桌上三册（三天以前没收藏的不摆、三天以前收的只在收藏里），后面两册露着；闹钟存的原图压过存回去；
#   翻开、往后翻：读到哪儿记进小抄；点剑兰弹出四个圆键：收藏（记成她收的）、切原文（记着看的是原文）；
#   合上再翻开：接着上回那一折；翻到出处那一折：读到哪儿去掉；去看原文交给开封府开；
#   收藏夹里有他收的那一份（印着“他”），点了拿出来翻开；不带暗号的话开封府不理；箭头回到侧栏。
# 真的浏览器、假 Supabase。文章、图都是编的。
# 先在 source/ 里 npm run build:test，起好两个服务（见开发说明），再：python3 tests/e2e_dibao.py
# 要截图给人看：KFS_SHOTS=某个文件夹 python3 tests/e2e_dibao.py
import base64, io, json, os, time
from playwright.sync_api import sync_playwright
from mailkit import *

errors = []
SHOTS = os.environ.get("KFS_SHOTS", "")
ROWS = """() => [...document.querySelectorAll('.kfs-nanya .kfs-nanya-row')].map((b) => { const t = b.children[1].children;
  return { name: t[0].textContent, sub: t[1].textContent, soon: b.dataset.soon || '' }; })"""
LAYER = """() => { const l = document.querySelector('.kfs-dibao'); if (!l) return null; const r = l.getBoundingClientRect(), f = l.querySelector('iframe');
  return { rect: [r.left, r.top, r.width, r.height], z: getComputedStyle(l).zIndex, src: f ? f.getAttribute('src') : '', sandbox: f ? f.getAttribute('sandbox') : '',
    named: f ? !!f.getAttribute('name') : false, sheet: !!document.querySelector('.kfs-nanya'), bg: getComputedStyle(document.body).backgroundColor }; }"""
# 往本地存档里写几条（照闹钟存的样子），重开一回开封府就读进来了
PUT = """(recs) => new Promise((res, rej) => { const o = indexedDB.open('kfs-local'); o.onsuccess = () => { const tx = o.result.transaction('kv', 'readwrite'); const s = tx.objectStore('kv');
  recs.forEach(([k, v]) => s.put({ k, v, dirty: true })); tx.oncomplete = () => res(true); tx.onerror = () => rej(tx.error); }; o.onerror = () => rej(o.error); })"""
DAY = """(back) => { const d = new Date(Date.now() - back * 86400000); const p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; }"""


def shot(pg, name):
    if SHOTS:
        os.makedirs(SHOTS, exist_ok=True)
        pg.screenshot(path=os.path.join(SHOTS, name + ".png"))


def poll(fn, timeout=8.0, step=0.15):
    end = time.time() + timeout
    while time.time() < end:
        try:
            if fn():
                return True
        except Exception:
            pass
        time.sleep(step)
    return False


def open_nanya(pg):
    pg.get_by_role("button", name="打开侧栏").click(); pg.wait_for_timeout(700)
    pg.locator(".kfs-side-scroll .grid > button").nth(3).click()
    pg.locator(".kfs-nanya").wait_for(timeout=5000); pg.wait_for_timeout(400)


def frame_of(pg, timeout=30):
    end = time.time() + timeout
    while time.time() < end:
        try:
            h = pg.query_selector(".kfs-dibao iframe")
            f = h.content_frame() if h else None
            if f and f.evaluate("!!window.__dibao && window.__dibao.ready"):
                return f
        except Exception:
            pass
        time.sleep(0.25)
    return None


def item(pg, iid):
    raw = pg.evaluate(KV, "kfs2:dibao:i:" + iid)
    return json.loads(raw) if raw else None


def png(w, h, color):
    from PIL import Image, ImageDraw
    im = Image.new("RGB", (w, h), color); d = ImageDraw.Draw(im)
    d.ellipse([w * 0.3, h * 0.2, w * 0.7, h * 0.8], fill=(214, 196, 168))
    b = io.BytesIO(); im.save(b, format="PNG")
    return "data:image/png;base64," + base64.b64encode(b.getvalue()).decode()


def zh_text(tag, chunks=3, paras=6):
    # 一段一段译的：段和段之间夹分页符（同闹钟存的，见 src/dibao.js 的 CHUNK_JOIN）
    out = []
    for c in range(chunks):
        ps = [f"这是{tag}第{c + 1}段里的第{i + 1}节。" + "陶罐上的刻痕一道一道数过去，长的记整担，短的记零头，数到后来才知道是一本账。" * 3 for i in range(paras)]
        out.append("\n\n".join(ps))
    return "\n\n\f".join(out)


def en_text(tag, chunks=3, paras=6):
    out = []
    for c in range(chunks):
        ps = [f"This is part {c + 1}, paragraph {i + 1} of {tag}. " + "The marks on the jar were counted one by one, long strokes for full loads and short ones for the rest. " * 3 for i in range(paras)]
        out.append("\n\n".join(ps))
    return "\n\n\f".join(out)


def run(browser):
    ctx = browser.new_context(**IPHONE)
    ctx.add_init_script(STUB)
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: errors.append(str(e)))
    cdp = ctx.new_cdp_session(pg)
    cdp.send("Emulation.setSafeAreaInsetsOverride", {"insets": {"top": 59, "bottom": 34, "left": 0, "right": 0}})
    first_time(pg)

    # ---- 一份都没有 ----
    open_nanya(pg)
    row = next((r for r in pg.evaluate(ROWS) if r["name"] == "邸报"), None)
    ok(row and not row["soon"] and row["sub"] == "今天的还没捞回来", f"南衙：邸报那一行盖好了（不再写营造中），一份都没有写“今天的还没捞回来”（{row}）")
    pg.locator(".kfs-nanya .kfs-nanya-row", has_text="邸报").click()
    pg.locator(".kfs-dibao").wait_for(timeout=5000)
    fr = frame_of(pg)
    lay = pg.evaluate(LAYER)
    ok(fr is not None and lay["rect"] == [0, 0, 393, 852] and lay["z"] == "60" and "/assets/dibao-" in lay["src"] and not lay["sheet"] and lay["bg"] == "rgb(232, 229, 228)",
       f"点了：菜单收起，盖一层全屏（层高 60），框里装着札子那一页；网页底色换成那一页的纸色（{lay}）")
    ok(lay["sandbox"] == "allow-scripts" and lay["named"], f"框是隔开的（sandbox 只给 allow-scripts），名字里带着暗号（{lay['sandbox']}）")
    if not fr:
        shot(pg, "dibao_fail"); ctx.close(); return
    reach = fr.evaluate("(() => { try { return String(!!window.parent.document.body); } catch (e) { return 'blocked'; } })()")
    ok(reach == "blocked" and fr.evaluate("window.name") == "", f"那一页够不着开封府这一页；框名字里的暗号它读完就清掉了（{reach}）")
    st = fr.evaluate("({ empty: !!window.__dibao.book().item.empty, peeks: document.querySelectorAll('.peek').length, st: getComputedStyle(document.documentElement).getPropertyValue('--st').trim() })")
    ok(st["empty"] and st["peeks"] == 0 and st["st"] == "59px", f"桌上摆一册空的，后面没有露着的；顶上让开多高开封府递进去了（{st}）")
    pg.mouse.click(196, 430); pg.wait_for_timeout(500)
    note = fr.evaluate("({ on: document.getElementById('note').classList.contains('on'), t: document.getElementById('note').textContent, pos: window.__dibao.pos })")
    ok(note["on"] and note["t"].startswith("邸报还没捞回来") and note["pos"] == 0, f"点空的那一册：不翻开，说一句（{note['t']}）")
    shot(pg, "dibao_01_empty")
    fr.evaluate("window.parent.postMessage({ db: 'back' }, '*')"); pg.wait_for_timeout(500)
    ok(pg.locator(".kfs-dibao").count() == 1, "不带暗号说的话开封府不理（冒充“回去”，那一层还在）")
    pg.mouse.click(30, 79); pg.wait_for_timeout(700)
    ok(pg.locator(".kfs-dibao").count() == 0, "点左上角的箭头：回去了")

    # ---- 存档里摆几份 ----
    today, d1, d5, d10 = (pg.evaluate(DAY, n) for n in (0, 1, 5, 10))
    big = png(1600, 1000, (120, 140, 160))
    recs = []
    def put(iid, day, at, title, text, orig=None, lang="latin", pic=None, keep=None, **extra):
        it = {"v": 1, "id": iid, "day": day, "at": at, "title": title, "site": "某某博物馆", "org": "编的出处", "cat": "历史考古", "url": f"https://example.org/{iid}", "n": len(text), "lang": lang,
              "pic": "raw" if pic else 0, **({"keep": keep} if keep else {}), **extra}
        recs.append(["kfs2:dibao:i:" + iid, json.dumps(it, ensure_ascii=False)])
        recs.append(["kfs2:dibao:t:" + iid, text])
        if orig: recs.append(["kfs2:dibao:o:" + iid, orig])
        if pic: recs.append(["kfs2:dibao:p:" + iid, pic])
    put("a1", today, 1000, "一只会记账的陶罐", zh_text("陶罐", 3, 7), en_text("the jar", 3, 7), pic=big, by="编的作者", cap="肩上有三圈刻痕的陶罐")
    put("b2", today, 2000, "礁石上的钟", zh_text("礁石", 2, 4), en_text("the reef", 2, 4))
    put("c3", today, 3000, "三分画，七分裱", zh_text("装裱", 1, 5), lang="zh")
    put("d4", d1, 500, "昨天的一份", zh_text("昨天", 1, 3), en_text("yesterday", 1, 3))
    put("x5", d5, 500, "五天前没收的", zh_text("过期", 1, 3), en_text("old", 1, 3))
    put("k9", d10, 500, "十天前他收的", zh_text("收着", 1, 3), en_text("kept", 1, 3), keep={"who": "him", "at": 1700000000000})
    pg.evaluate(PUT, recs)
    pg.reload(); kite(pg)
    # ---- 他翻邸报（dibao_read、dibao_keep，见 src/dibaoTools.js）----
    say(pg, "翻邸报")
    pg.get_by_text("（测试邸报）").last.wait_for(timeout=20000); pg.wait_for_timeout(1200)
    body = calls()[-2]["body"]
    sys0 = json.dumps(body.get("system"), ensure_ascii=False)
    last_user = json.dumps(body["messages"][-1], ensure_ascii=False)
    ok("【邸报】" in sys0 and "南衙里有一份每日邸报。想看就看" in sys0 and {"dibao_read", "dibao_keep"} <= {t.get("name") for t in body.get("tools", [])},
       "寄给他的：名帖里有【邸报】那一段，工具里带着 dibao_read、dibao_keep")
    ok("邸报：有 4 份你还没看过。" in last_user, "【此刻】里附着一行：这三天的里头他还有几份没看过")
    cid, msgs = chat_of(pg)
    c = [m for m in msgs if m.get("stop") == "tool_use"][-1]["calls"][0]
    ok(c["name"] == "dibao_read" and c["note"] == "翻了邸报" and c["out"].startswith("邸报：这三天的 4 份、早先收着的 1 份") and "a1｜一只会记账的陶罐" in c["out"] and "x5" not in c["out"] and pg.get_by_text("翻了邸报").count() >= 1,
       f"他翻邸报：列出这几天的和早先收着的，聊天里一行“翻了邸报”（{c['out'][:60]}）")
    say(pg, "读邸报 b2")
    pg.get_by_text("（测试邸报）《礁石上的钟》").last.wait_for(timeout=20000); pg.wait_for_timeout(1200)
    ok((item(pg, "b2") or {}).get("seen", {}).get("zh") == 1 and pg.get_by_text("读了邸报：《礁石上的钟》").count() >= 1, f"他读一份：记着他读过了（{(item(pg, 'b2') or {}).get('seen')}）")
    say(pg, "收邸报 d4")
    pg.get_by_text("（测试邸报）收起来了").last.wait_for(timeout=20000); pg.wait_for_timeout(1200)
    ok((item(pg, "d4") or {}).get("keep", {}).get("who") == "him", "他收一份：记成他收的")
    ok("邸报：有 3 份你还没看过。" in json.dumps(calls()[-2]["body"]["messages"][-1], ensure_ascii=False), "读过一份以后：【此刻】那一行少一份")

    open_nanya(pg)
    row = next((r for r in pg.evaluate(ROWS) if r["name"] == "邸报"), None)
    ok(row and row["sub"] == "今天捞回 3 份，收着 2 份", f"南衙那一行：今天捞回几份、收着几份（{row}）")
    pg.locator(".kfs-nanya .kfs-nanya-row", has_text="邸报").click()
    fr = frame_of(pg)
    if not fr:
        ok(False, "札子那一页没起来"); shot(pg, "dibao_fail2"); ctx.close(); return
    desk = fr.evaluate("({ top: window.__dibao.book().item.id, peeks: document.querySelectorAll('.peek').length, pic: (window.__dibao.book().item.pic || '').slice(0, 23) })")
    ok(desk["top"] == "d4" or desk["top"] == "a1", f"桌上最上面一册是这几天里的（{desk['top']}）")
    ok(desk["peeks"] == 2, f"后面两册露着（{desk['peeks']}）")
    ok(poll(lambda: (item(pg, "a1") or {}).get("pic") == 1 and (pg.evaluate(KV, "kfs2:dibao:p:a1") or "").startswith("data:image/jpeg"), 6),
       "闹钟存的原图：头一回打开压过、存回去了（小抄里 pic 记成 1）")
    books = fr.evaluate("""(() => { const seen = []; for (let i = 0; i < 4; i++) { seen.push(window.__dibao.book().item.id); const p = document.querySelectorAll('.peek'); if (!p.length) break; p[p.length - 1].click(); } return seen; })()""")
    ok(set(books) == {"a1", "b2", "c3", "d4"} and "x5" not in books and "k9" not in books, f"点露着的那一册换上来，轮一圈：桌上是这三天的四份（五天前没收的不摆，十天前收的不摆）（{books}）")
    while fr.evaluate("window.__dibao.book().item.id") != "a1":
        fr.evaluate("(() => { const p = document.querySelectorAll('.peek'); p[p.length - 1].click(); })()")
    shot(pg, "dibao_02_desk")

    # ---- 翻开、往后翻 ----
    pg.mouse.click(196, 430); pg.wait_for_timeout(1600)
    lay = fr.evaluate("window.__dibao.layout()")
    nx = lambda: (pg.mouse.click(lay["Xr"] + lay["W"] * 0.85, 420), pg.wait_for_timeout(1050))
    ok(fr.evaluate("window.__dibao.pos") == 1, "点封面：翻开，头一折是图")
    shot(pg, "dibao_03_plate")
    nx(); nx(); nx()
    at = fr.evaluate("window.__dibao.pos")
    ok(poll(lambda: (item(pg, "a1") or {}).get("rd", {}).get("l") == "zh", 5), f"往后翻到第 {at} 折：读到哪儿记进小抄（{(item(pg, 'a1') or {}).get('rd')}）")
    rd1 = (item(pg, "a1") or {}).get("rd")

    # ---- 点剑兰：四个圆键 ----
    gx, gy = fr.evaluate("(() => { const r = document.getElementById('gl').getBoundingClientRect(); return [r.left + r.width * 0.55, r.top + r.height * 0.45]; })()")
    pg.mouse.click(gx, gy); pg.wait_for_timeout(900)
    pop = fr.evaluate("({ on: window.__dibao.popOpen, vis: [...document.querySelectorAll('#pop .pb')].filter((b) => !b.classList.contains('hide')).map((b) => b.dataset.act) })")
    ok(pop["on"] and pop["vis"] == ["zh", "orig", "keep", "fav"], f"点剑兰：右上角弹出四个圆键（{pop}）")
    shot(pg, "dibao_04_pop")
    fr.locator('.pb[data-act="keep"]').click(); pg.wait_for_timeout(400)
    ok(poll(lambda: (item(pg, "a1") or {}).get("keep", {}).get("who") == "her", 4), f"点收藏：小抄里记着是她收的（{(item(pg, 'a1') or {}).get('keep')}）")
    fr.locator('.pb[data-act="orig"]').click(); pg.wait_for_timeout(800)
    ok(poll(lambda: (item(pg, "a1") or {}).get("rd", {}).get("l") == "orig", 5) and fr.evaluate("window.__dibao.book().lang") == "orig",
       f"切到原文：整篇换成原文，读到哪儿记着看的是原文（{(item(pg, 'a1') or {}).get('rd')}）")
    shot(pg, "dibao_05_orig")
    saved = fr.evaluate("window.__dibao.pos")

    # ---- 合上再翻开：接着读 ----
    fr.locator("#back").click(); pg.wait_for_timeout(1800)
    ok(fr.evaluate("window.__dibao.pos") == 0 and pg.locator(".kfs-dibao").count() == 1, "翻开着点箭头：先合上，那一层还在")
    pg.mouse.click(196, 430); pg.wait_for_timeout(2600)
    back_at = fr.evaluate("window.__dibao.pos")
    ok(back_at == saved, f"再翻开：接着上回那一折（第 {saved} 折，原文），不从头来（{back_at}）")

    # ---- 出处那一折 ----
    n = fr.evaluate("window.__dibao.N")
    fr.evaluate(f"window.__dibao.set({n - 1})"); pg.wait_for_timeout(200)
    nx(); pg.wait_for_timeout(300)
    ok(fr.evaluate("window.__dibao.pos") == n and poll(lambda: "rd" not in (item(pg, "a1") or {"rd": 1}), 5), "翻到出处那一折：算读完了，读到哪儿去掉")
    pg.evaluate("window.__opened = []; window.open = (u) => { window.__opened.push(u); return null; }; true")
    fr.locator(".colophon button.lnk").click(); pg.wait_for_timeout(400)
    ok(pg.evaluate("window.__opened") == ["https://example.org/a1"], f"出处那一折点“去那边看原文”：开封府照存档里的网址开（{pg.evaluate('window.__opened')}）")
    seal = fr.evaluate("(document.querySelector('.colophon .seal') || {}).textContent || ''")
    ok(seal == "她", f"出处那一折：收着了，印着“她”（{seal}）")
    shot(pg, "dibao_06_colophon")

    # ---- 收藏夹 ----
    fr.locator('.pb[data-act="fav"]').click(); pg.wait_for_timeout(500)
    rows = fr.evaluate("[...document.querySelectorAll('#favlist .row')].map((r) => r.querySelector('.tt').textContent)")
    ok(len(rows) == 3 and any(r.startswith("十天前他收的") and r.endswith("他") for r in rows) and any(r.startswith("昨天的一份") and r.endswith("他") for r in rows) and any(r.startswith("一只会记账的陶罐") and r.endswith("她") for r in rows),
       f"收藏夹：她刚收的、他在聊天里收的、十天前他收的，各印着谁收的（{rows}）")
    shot(pg, "dibao_07_fav")
    fr.locator("#favlist .row", has_text="十天前他收的").click(); pg.wait_for_timeout(2200)
    ok(fr.evaluate("window.__dibao.book().item.id") == "k9" and fr.evaluate("window.__dibao.pos") >= 1, "点收藏夹里那一行：拿出那一册翻开")
    fr.locator("#back").click(); pg.wait_for_timeout(1800)
    fr.locator("#back").click(); pg.wait_for_timeout(500)
    ok(fr.evaluate("window.__dibao.book().item.id") != "k9", "合上以后再点箭头：那一册放回去，桌上还是这几天的")
    fr.locator("#back").click(); pg.wait_for_timeout(700)
    ok(pg.locator(".kfs-dibao").count() == 0 and pg.locator(".kfs-side-scroll").count() >= 1, "合着点箭头：回到侧栏")
    ctx.close()


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"]) if CHROME else p.chromium.launch(args=["--no-sandbox"])
    mock("/__debug/reset")
    run(browser)
    browser.close()

ok(not errors, f"没有没接住的错（{errors[:3]}）")
print(f"\n通过 {count['passed']}  失败 {count['failed']}")
raise SystemExit(1 if count["failed"] else 0)
