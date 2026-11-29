# 开封府端到端测试：两台“iPhone”，一个假 Supabase
import json, re, time, urllib.request, urllib.parse, os
from playwright.sync_api import sync_playwright
from diarykit import diary_day, diary_cal, diary_page
from mailkit import seed_his_book  # 往他的头像册里放一张带描述的图（他换头像只认册子里的）

# 先在 source/ 里：npm run build:test，再开两个服务：
#   npm run mock                         （假 Supabase，8787）
#   cd dist-test && python3 -m http.server 8080
# 然后：python3 tests/e2e.py
HERE = os.path.dirname(os.path.abspath(__file__))
BASE = os.environ.get("KFS_BASE", "http://127.0.0.1:8080/")
MOCK = os.environ.get("KFS_MOCK", "http://127.0.0.1:8787")
SHOTS = os.environ.get("KFS_SHOTS", os.path.join(HERE, "shots"))
MINGTIE = os.path.join(HERE, "fixtures", "名帖-测试.md")
CHROME = os.environ.get("CHROME_PATH", "/opt/google/chrome/chrome" if os.path.exists("/opt/google/chrome/chrome") else None)
PASS = "test-passphrase-123"
os.makedirs(SHOTS, exist_ok=True)
urllib.request.urlopen(MOCK + "/__debug/reset").read()
# KFS_OLD_PATH=1：装作信箱那张表还没建，整套都走老路（claude 函数）。两条路都得过
if os.environ.get("KFS_OLD_PATH"):
    urllib.request.urlopen(MOCK + "/__debug/mail-setup?table=missing").read()

passed, failed = 0, 0
def ok(cond, msg):
    global passed, failed
    if cond:
        passed += 1; print("ok:", msg)
    else:
        failed += 1; print("FAIL:", msg)

# 重新打开开封府是新的一页（不回到上回那段对话）：从侧栏的历史对话里点开最近那一段
def back_to_last(page):
    page.get_by_role("button", name="打开侧栏").click(); time.sleep(0.6)
    page.locator(".kfs-history button").nth(1).click()   # 头一个是“历史对话”那个标题
    time.sleep(0.8)

def mock(path):
    return json.loads(urllib.request.urlopen(MOCK + path).read() or b"null")

# 进日记（侧栏已经开着）：第四个格子是“南衙”，点了从底下冒出一张菜单，日记是里面的头一行“闲笔集”。
# 2026 年 10 月 11 日以前这一格叫“日记本”，点了直接进。南衙自己的检查在 tests/e2e_nanya.py
# 进来是月历那一页（今天已经选中）；enter：再点一下今天，翻到今天那一页（见 tests/diarykit.py）
def open_diary(page, enter=True):
    page.get_by_role("button", name=re.compile("^南衙")).click()
    row = page.locator(".kfs-nanya-row", has_text="闲笔集")
    row.wait_for(timeout=5000); time.sleep(0.4)
    row.click()
    page.locator(".kfs-page").wait_for(timeout=10000)
    if enter:
        time.sleep(0.6)
        diary_day(page)

def shot(page, name):
    page.screenshot(path=f"{SHOTS}/{name}.png")

def long_press(page, locator, hold=0.7):
    # 真的用手指按住：发触摸事件，不是右键
    box = locator.bounding_box()
    x, y = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
    cdp = page.context.new_cdp_session(page)
    cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": x, "y": y}]})
    time.sleep(hold)
    cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
    cdp.detach()
    time.sleep(0.5)

CJK = re.compile(r"[一-鿿]")
errors = []

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"]) if CHROME else p.chromium.launch(args=["--no-sandbox"])
    iphone = dict(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, locale="zh-CN", timezone_id="Europe/Dublin")

    # ================= 第一台设备 =================
    A = browser.new_context(**iphone)
    pa = A.new_page()
    pa.on("pageerror", lambda e: errors.append("A: " + str(e)))
    pa.on("console", lambda m: errors.append("A console: " + m.text) if m.type == "error" else None)
    pa.goto(BASE)
    pa.get_by_text("进门先报上名来").wait_for(timeout=15000)
    ok(True, "打开网址：先到门口，要登录")
    shot(pa, "01_login")

    pa.locator("input[type=email]").fill("qing@example.com")
    pa.locator("input[type=password]").fill("wrong")
    pa.get_by_role("button", name="进府").click()
    pa.get_by_text("邮箱或密码不对").wait_for(timeout=10000)
    ok(True, "密码错了：说邮箱或密码不对")

    pa.locator("input[type=password]").fill("correct-horse")
    pa.get_by_role("button", name="进府").click()
    pa.get_by_text("设一句暗号").wait_for(timeout=15000)
    ok(True, "第一次登录：让我设暗号")
    shot(pa, "02_setpass")

    fields = pa.locator("form input")
    fields.nth(0).fill(PASS)
    fields.nth(1).fill(PASS[:-1])
    pa.get_by_role("button", name="设好了").click()
    pa.get_by_text("两次写的不一样").wait_for(timeout=5000)
    ok(True, "两次暗号不一样：拦下")
    fields.nth(1).fill(PASS)
    pa.get_by_role("button", name="设好了").click()
    kite = pa.get_by_role("button", name="戳一下燕子，进开封府")
    kite.wait_for(timeout=30000)
    ok(True, "暗号设好：进到开屏，燕子在等我戳")
    time.sleep(1.2)
    shot(pa, "03_splash")
    meta = {r["key"]: r["value"] for r in mock("/__debug/rows")}
    ok("m_kdf" in meta and "m_check" in meta and meta["m_check"].startswith("v1.") and "开封府" not in meta["m_check"], "云端只存了盐和验暗号的密文，暗号本身没上传")

    kite.click()
    pa.get_by_text("如月之恒，官家在这").wait_for(timeout=10000)
    time.sleep(0.8)
    ok(pa.get_by_text("记忆库还是空的").is_visible(), "记忆库是空的：空对话里提醒我先传名帖")
    # 题字看得清：实色、不带透明，颜色跟主题走（--k-motto：青绿的背景里它压在一方深青上，淡墨看不清）
    MOTTO = "(() => { const cs = getComputedStyle(document.querySelector('.kfs-motto')); return [cs.color, parseFloat(cs.fontSize), 'rgb(' + getComputedStyle(document.documentElement).getPropertyValue('--k-motto').trim().split(',').map((x) => x.trim()).join(', ') + ')']; })()"
    mq = pa.evaluate(MOTTO)
    pa.evaluate("document.documentElement.setAttribute('data-kfs-theme', 'dingxiang')")
    md = pa.evaluate(MOTTO)
    pa.evaluate("document.documentElement.setAttribute('data-kfs-theme', 'qinglv')")
    ok(mq[0].startswith("rgb(") and mq[0] == mq[2] and md[0].startswith("rgb(") and md[0] == md[2] and mq[0] != md[0] and mq[1] >= 15 and md[1] >= 15,
       f"空对话的题字是实色、15 号以上，颜色跟主题走（青绿 {mq[0]}，丁香 {md[0]}）")
    shot(pa, "04_empty_chat")

    # 传名帖
    pa.get_by_text("记忆库还是空的").click()
    pa.locator("input[type=file][multiple]:not([accept])").set_input_files(MINGTIE)
    pa.get_by_text("新增 1 份").wait_for(timeout=10000)
    ok(pa.get_by_text("名帖-测试.md").first.is_visible(), "名帖传进记忆库")
    shot(pa, "05_memory")
    # 点开那一份，右上角“改”：直接改里面的字，存回原来那一份（名字不变）
    pa.get_by_text("名帖-测试.md").first.click()
    ok(pa.locator(".kfs-mem-view").get_by_role("button", name="改").is_visible() and "测试用的光义" in pa.locator(".kfs-mem-view").inner_text(), "点开一份文档：看得见全文，右上角有“改”")
    pa.locator(".kfs-mem-view").get_by_role("button", name="改").click()
    box = pa.get_by_label("文档的字")
    before = box.input_value()
    ok("测试用的光义" in before and pa.get_by_role("button", name="保存").is_disabled(), "点“改”：框里是原来的全文；一个字没动的时候存不了")
    box.fill(before.rstrip("\n") + "\n改过的一句：测试用的后院有一棵桂花树。\n")
    shot(pa, "05b_memory_edit")
    pa.get_by_role("button", name="保存").click()
    pa.locator(".kfs-mem-view").wait_for(timeout=10000)
    ok("测试用的后院有一棵桂花树" in pa.locator(".kfs-mem-view").inner_text() and pa.locator(".kfs-mem-edit").count() == 0, "保存：回到看的那一页，字是改过的")
    pa.locator(".kfs-mem-view").get_by_role("button", name="改").click()
    pa.get_by_label("文档的字").fill("乱写的，不要")
    pa.get_by_role("button", name="不改了").click()
    ok("测试用的后院有一棵桂花树" in pa.locator(".kfs-mem-view").inner_text() and "乱写的" not in pa.locator(".kfs-mem-view").inner_text(), "“不改了”：刚才乱写的不存")
    pa.get_by_role("button", name="返回列表").click()
    ok(pa.get_by_text("改好了").is_visible() and pa.get_by_text("名帖-测试.md").first.is_visible(), "回到单子：还是那一份，写着“改好了”")
    pa.get_by_role("button", name="关闭").click()
    time.sleep(0.5)

    # 说话
    ta = pa.get_by_placeholder("说话，我听着")
    # 回话的时候顶栏不许长高：“正在输入…”叠在名字那一行上，底下的聊天记录不会被挤一下又松回去
    BAR = "(() => { const n = document.querySelector('.kfs-his-name'); const b = n.closest('.z-10').getBoundingClientRect(); const s = document.querySelector('.kfs-chat-scroll').getBoundingClientRect(); const t = document.querySelector('.kfs-typing'); return [!!t, b.height, s.height, n.textContent, getComputedStyle(n).color, t ? Math.abs(t.getBoundingClientRect().top - n.getBoundingClientRect().top) : 0]; })()"
    idle = pa.evaluate(BAR)
    ta.fill("老公在吗")
    ta.press("Enter")
    seen, grew, shrank, name_ok, hidden, off = False, 0, 0, True, False, 0
    for _ in range(400):
        v = pa.evaluate(BAR)
        grew = max(grew, v[1] - idle[1]); shrank = max(shrank, idle[2] - v[2]); name_ok = name_ok and v[3] == "光义"
        if v[0]:
            seen = True; hidden = hidden or v[4].endswith(", 0)"); off = max(off, v[5])
        elif seen:
            break
        time.sleep(0.03)
    pa.get_by_text("收到：老公在吗").last.wait_for(timeout=20000)
    pa.get_by_text("第二条").last.wait_for(timeout=10000)
    ok(True, "发出去，回话一条一条冒出来")
    time.sleep(0.8)
    done = pa.evaluate(BAR)
    ok(seen and grew < 0.5 and shrank < 0.5 and off < 1.5 and name_ok and hidden and not done[0] and done[4].startswith("rgb(") and abs(done[1] - idle[1]) < 0.5,
       f"回话时顶栏不长高（多了 {grew:.1f}，聊天记录矮了 {shrank:.1f}）：“正在输入…”叠在名字那一行，名字的节点还在；回完话名字又看得见")
    shot(pa, "06_chat")

    log = mock("/__debug/claude")
    body = log[-1]["body"]
    sysblocks = body.get("system")
    ok(isinstance(sysblocks, list) and sysblocks[0].get("cache_control", {}).get("ttl") == "1h", "名帖那一大段带着一小时的缓存记号")
    static = sysblocks[0]["text"]
    ok("《名帖-测试.md》" in static and "测试用的光义" in static, "名帖从加密的记忆库里取出来，整份带给那边的我")
    ok("测试用的后院有一棵桂花树" in static and "乱写的" not in static, "在面板里改过的那一句也带过去了")
    last = body["messages"][-1]["content"]
    ok(last[-1]["type"] == "text" and last[-1]["text"].startswith("【此刻】") and last[-2].get("cache_control") == {"type": "ephemeral", "ttl": "1h"},
       "最后一句话后面放缓存记号（和名帖一样留一小时），【此刻】的时间附在最后，不打乱缓存")
    ok(body["messages"][0]["content"][0]["text"].startswith("【开封府附注】"), "头像附注还在第一条")
    ok(body["model"] == "claude-sonnet-4-6" and body["max_tokens"] == 2048, "默认 Sonnet 4.6，回复上限 2048")

    # 表情包面板：点聊天记录的空白处收起；点输入框也收起
    MEMES_OPEN = "!!document.querySelector('.grid.grid-cols-4')"
    pa.get_by_role("button", name="表情包").click(); time.sleep(0.4)
    opened = pa.evaluate(MEMES_OPEN)
    pa.mouse.click(200, 160); time.sleep(0.4)
    closed_by_blank = not pa.evaluate(MEMES_OPEN)
    pa.get_by_role("button", name="表情包").click(); time.sleep(0.4)
    pa.get_by_placeholder("说话，我听着").click(); time.sleep(1.0)   # 电脑上没有键盘升起来：过一会儿也收（见 App.jsx 的 memesToKeyboard）
    closed_by_typing = not pa.evaluate(MEMES_OPEN)
    pa.evaluate("document.activeElement && document.activeElement.blur()")
    ok(opened and closed_by_blank and closed_by_typing, "表情包面板：点聊天记录的空白处、点输入框，都会收起来")

    # 聊到一半换头像：开头的附注写的是这段对话开头时的头像，换的地方再提示；开头一个字不变，缓存照样命中
    def opening(body):
        out = []
        for b in body["messages"][0]["content"]:
            out.append(b)
            if b.get("type") == "text" and b["text"].startswith("【附注结束"):
                break
        return out
    first_opening = opening(mock("/__debug/claude")[0]["body"])
    pa.get_by_role("button", name="打开侧栏").click(); time.sleep(0.6)
    pa.get_by_role("button", name="头像与设置").click(); time.sleep(0.5)
    pa.locator(".kfs-avbook-entry").click(); time.sleep(0.5)  # 那四张收在她的头像册里了（见 e2e_avbook.py）
    pa.get_by_role("checkbox", name="用这张：白兔", exact=True).click(); time.sleep(0.4)  # 点那一行最右边的方格才换
    pa.get_by_role("button", name="关闭").click(); time.sleep(0.5)  # 头像册 → 头像与设置
    pa.get_by_role("button", name="关闭").click(); time.sleep(0.4)
    pa.locator("div.absolute.inset-0.z-30").click(); time.sleep(0.6)
    ta = pa.get_by_placeholder("说话，我听着")
    ta.fill("我换了个头像")
    ta.press("Enter")
    for _ in range(80):  # 等这句真的发到那边（回话要等她停手两三秒才发）
        if len(mock("/__debug/claude")) >= 2: break
        time.sleep(0.25)
    pa.get_by_text("收到：[开封府提示：卿卿刚刚把头像换成了这张] / 我换了个头像").last.wait_for(timeout=20000)
    body = mock("/__debug/claude")[-1]["body"]
    blocks = [b for m in body["messages"] if m["role"] == "user" for b in m["content"]]
    idx = next((i for i, b in enumerate(blocks) if b.get("type") == "text" and b["text"] == "[开封府提示：卿卿刚刚把头像换成了这张]"), -1)
    ok(opening(body) == first_opening and first_opening[0]["text"] == "【开封府附注】卿卿用的是默认的“卿”字头像。",
       "换了头像以后，开头的附注还是对话开头时的默认头像，一个字没变")
    ok(idx > 0 and blocks[idx + 1].get("type") == "image", "换头像的地方提示“刚刚换成了这张”，新头像的图跟在后面")

    # 等同步
    time.sleep(3)
    rows = mock("/__debug/rows")
    data_rows = [r for r in rows if r["key"].startswith("h_")]
    ok(len(data_rows) >= 4, f"聊天、目录、记忆库都推上了云端（{len(data_rows)} 条）")
    ok(all(r["value"].startswith("v1.") and not CJK.search(r["value"]) and not CJK.search(r["key"]) for r in data_rows),
       "云端每一条都是乱码：没有一个中文字，钥匙名也看不出是什么")
    ok(not any("老公在吗" in json.dumps(r, ensure_ascii=False) or "kfs2" in r["key"] for r in rows), "云端搜不到聊天原文，也搜不到记录名")

    # 日记
    pa.get_by_role("button", name="打开侧栏").click()
    time.sleep(0.6)
    shot(pa, "07_sidebar")
    # 侧栏开着时对话窗伸出外壳三百多像素。外壳不能被滚歪：原来程序一滚它（scrollIntoView 这类），整页连弹出面板都歪到一边
    skew = pa.evaluate("""() => new Promise((done) => { const s = document.querySelector('.select-none'); const wide = s.scrollWidth - s.clientWidth; s.scrollLeft = 80; s.scrollTop = 40; const now = [s.scrollLeft, s.scrollTop];
        setTimeout(() => { const later = [s.scrollLeft, s.scrollTop]; s.scrollLeft = 0; s.scrollTop = 0; done({ wide, now, later }); }, 150); })""")
    ok(skew["wide"] > 100 and skew["later"] == [0, 0], f"侧栏开着时外壳推不歪（对话窗伸出去 {skew['wide']} 像素，往右推 80 以后还在 {skew['later']}）")
    open_diary(pa, enter=False)
    pa.get_by_text("在一起的第").first.wait_for(timeout=10000)
    time.sleep(0.6)
    # 月历那一页：没有顶栏、没有“闲笔集”三个字；年月在上面，格子都在屏幕里；今天选中着；底下那一页这时候碰不着
    cal = pa.evaluate("""() => { const page = document.querySelector('.kfs-page'); const r = page.getBoundingClientRect();
        const t = page.querySelector('.kfs-diary-title'); const tr = t.getBoundingClientRect();
        const mon = page.querySelector('.kfs-diary-mon:not([inert])'); const cells = [...mon.querySelectorAll('button[data-day]')].map((b) => b.getBoundingClientRect());
        const d = new Date(); const key = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
        const sel = mon.querySelector('button[aria-pressed="true"]');
        return { x: r.x, w: r.width, title: t.getAttribute('aria-label'), want: d.getFullYear() + '年' + (d.getMonth() + 1) + '月', titleTop: tr.top, titleMid: tr.left + tr.width / 2,
                 left: Math.min(...cells.map((c) => c.left)), right: Math.max(...cells.map((c) => c.right)), top: Math.min(...cells.map((c) => c.top)), bottom: Math.max(...cells.map((c) => c.bottom)),
                 head: [...page.querySelectorAll('div')].some((e) => e.children.length === 0 && e.textContent.trim() === '闲笔集'),
                 sel: sel && sel.dataset.day, key, at: page.dataset.page, dayInert: page.querySelector('.kfs-diary-day').inert, arrows: page.querySelectorAll('[aria-label="上个月"],[aria-label="下个月"]').length }; }""")
    ok(abs(cal["x"]) < 1 and abs(cal["w"] - 390) < 1 and cal["left"] > 12 and cal["right"] < 378 and cal["top"] > cal["titleTop"] + 40 and cal["bottom"] < 844,
       f"日记页完全展开，月历那一页的格子都在屏幕里、在年月底下（{cal}）")
    ok(cal["title"] == cal["want"] and cal["titleMid"] < 120 and cal["titleTop"] < 520 and not cal["head"] and cal["arrows"] == 0,
       f"月历那一页：年月竖着写在左上（右上角是日晷），没有顶栏那行“闲笔集”，也没有左右箭头（{cal['title']}）")
    ok(cal["sel"] == cal["key"] and cal["at"] == "0" and cal["dayInert"], f"进来停在月历那一页，今天选中着，底下那一页碰不着（{cal['sel']}）")
    ok(diary_day(pa), "选中的那一天再点一下：翻到那一天的那一页")
    day = pa.evaluate("""() => { const page = document.querySelector('.kfs-page'); const sec = page.querySelector('.kfs-diary-day').getBoundingClientRect(); const sc = page.querySelector('.kfs-page-scroll');
        return { top: Math.round(sec.top), h: Math.round(sec.height), calInert: page.querySelector('.kfs-diary-cal').inert, dayInert: page.querySelector('.kfs-diary-day').inert, st: sc.scrollTop,
                 text: page.querySelector('.kfs-diary-day').innerText }; }""")
    ok(day["top"] == 0 and day["h"] == 844 and day["calInert"] and not day["dayInert"] and "卿卿写的" in day["text"] and "光义写的" in day["text"],
       f"那一天的那一页铺满屏幕，月历这时候碰不着（{ {k: v for k, v in day.items() if k != 'text'} }）")
    pa.get_by_role("button", name=re.compile("甜")).first.click()
    time.sleep(0.5)
    shot(pa, "08_diary")
    pa.get_by_role("button", name="返回").first.click()
    time.sleep(0.5)

    # API 面板：测试连接、看用量
    pa.get_by_text("API", exact=True).click()
    pa.get_by_role("button", name="测试连接").click()
    pa.get_by_text(re.compile("连上了")).wait_for(timeout=10000)
    ok(pa.get_by_text(re.compile("Haiku 4.5 回了一个“在”")).is_visible(), "API 面板测试连接：通过开封府的后端连上了")
    ok(pa.get_by_text(re.compile(r"约 \$")).first.is_visible(), "API 面板显示上一条和本月的花费")
    shot(pa, "09_api")
    # key 没绑定工作区（新版 Console 建 key 时没选）：报错翻成人话
    urllib.request.urlopen(MOCK + "/__debug/claude-fail?kind=workspace").read()
    pa.get_by_role("button", name="测试连接").click()
    pa.get_by_text(re.compile("没绑定工作区")).wait_for(timeout=10000)
    ok(pa.get_by_text(re.compile("没连上：这把 key 没绑定工作区.*Supabase 的密钥柜")).is_visible(), "key 没绑定工作区：报错翻成中文，说清去哪儿改")
    shot(pa, "09b_api_workspace")
    pa.get_by_role("button", name="关闭").click()
    time.sleep(0.4)

    # 长按侧栏里的一段对话：弹出重命名和删除；改个名字
    item = pa.locator("button", has_text="老公在吗").first
    long_press(pa, item)
    ok(pa.get_by_role("menuitem", name=re.compile("重命名")).is_visible() and pa.get_by_role("menuitem", name=re.compile("删除")).is_visible(),
       "长按一段对话：弹出重命名和删除")
    shot(pa, "09c_chat_menu")
    pa.get_by_role("menuitem", name=re.compile("重命名")).click()
    box = pa.get_by_label("新名字")
    box.fill("卿卿的测试对话")
    pa.get_by_role("button", name="保存").click()
    time.sleep(0.5)
    ok(pa.locator("button", has_text="卿卿的测试对话").first.is_visible(), "改了名字，侧栏里立刻换成新名字")
    # 历史对话页：长按也能弹出来；删除要点两下，第一下只是提醒
    pa.get_by_role("button", name=re.compile("历史对话")).first.click()
    time.sleep(0.6)
    long_press(pa, pa.locator(".kfs-page").get_by_text("卿卿的测试对话").first)
    pa.get_by_role("menuitem", name=re.compile("删除")).click()
    armed = pa.get_by_role("menuitem", name=re.compile("再点一次")).is_visible()
    pa.mouse.click(200, 760); time.sleep(0.4)
    still = pa.locator(".kfs-page").get_by_text("卿卿的测试对话").first.is_visible()
    ok(armed and still, "历史对话页长按删除：第一下只提醒“再点一次”，点别处就算了，对话还在")
    pa.get_by_role("button", name="返回").first.click()
    time.sleep(0.5)

    # 账户：同步状态（侧栏还开着）
    pa.get_by_role("button", name="头像与设置").click()
    pa.get_by_text("云端同步").wait_for(timeout=5000)
    time.sleep(2.5)
    ok(pa.get_by_text(re.compile("都已同步")).is_visible(), "账户面板显示：都已同步，锁好存在云端")
    shot(pa, "10_account")
    pa.get_by_role("button", name="关闭").click()

    # 刷新：直接进门，不用再登录、不用再报暗号
    pa.reload()
    kite = pa.get_by_role("button", name="戳一下燕子，进开封府")
    kite.wait_for(timeout=15000)
    ok(not pa.get_by_text("进门先报上名来").is_visible() and not pa.get_by_text("对暗号").is_visible(), "刷新之后直接到开屏：不用再登录，也不用再报暗号")
    kite.click()
    pa.get_by_placeholder("说话，我听着").wait_for(timeout=10000)
    time.sleep(0.8)
    ok(pa.locator(".kfs-motto").is_visible() and pa.get_by_text("收到：老公在吗").count() == 0, "刷新之后是新的一页（照官方 app）：中间那行字，刚才那段不在眼前")
    back_to_last(pa)
    pa.get_by_text("收到：老公在吗").last.wait_for(timeout=10000)
    ok(True, "刚才的对话在侧栏的历史对话里，点开都还在")

    # ================= 第二台设备 =================
    B = browser.new_context(**iphone)
    pb = B.new_page()
    pb.on("pageerror", lambda e: errors.append("B: " + str(e)))
    pb.goto(BASE)
    pb.get_by_text("进门先报上名来").wait_for(timeout=15000)
    pb.locator("input[type=email]").fill("qing@example.com")
    pb.locator("input[type=password]").fill("correct-horse")
    pb.get_by_role("button", name="进府").click()
    pb.get_by_text("对暗号").wait_for(timeout=15000)
    ok(True, "第二台设备登录：这个账号设过暗号，让我对暗号")
    shot(pb, "11_enterpass")
    pb.locator("form input").first.fill("test-wrong")
    pb.get_by_role("button", name="开门").click()
    pb.get_by_text("暗号不对").wait_for(timeout=15000)
    ok(True, "暗号报错了：进不去")
    pb.locator("form input").first.fill(PASS)
    pb.get_by_role("button", name="开门").click()
    kb = pb.get_by_role("button", name="戳一下燕子，进开封府")
    kb.wait_for(timeout=30000)
    time.sleep(1.2)
    kb.click()
    pb.get_by_placeholder("说话，我听着").wait_for(timeout=10000)
    time.sleep(0.8)
    back_to_last(pb)
    pb.get_by_text("收到：老公在吗").last.wait_for(timeout=15000)
    ok(True, "第二台设备：从云端取回、解开，第一台的对话原样出现（在历史对话里）")

    pb.get_by_role("button", name="打开侧栏").click()
    time.sleep(0.6)
    ok(pb.get_by_text("带着 1 份文档").is_visible(), "第二台设备的记忆库里也有名帖")
    ok(pb.locator("button", has_text="卿卿的测试对话").first.is_visible(), "第一台改的对话名字，第二台也同步过来了")
    open_diary(pb)
    pb.get_by_text("在一起的第").first.wait_for(timeout=10000)
    time.sleep(0.5)
    sweet = pb.get_by_role("button", name=re.compile("甜")).first
    ok("rgb(255, 255, 255)" in sweet.evaluate("e => getComputedStyle(e).color"), "第二台设备的日记里，“甜”也勾着")
    pb.get_by_role("button", name="返回").first.click()
    time.sleep(0.5)
    pb.locator("div.absolute.inset-0.z-30").click()
    time.sleep(0.6)

    # 第二台说话，第一台同步后看到
    tb = pb.get_by_placeholder("说话，我听着")
    tb.fill("从第二台设备发的")
    tb.press("Enter")
    pb.get_by_text("收到：从第二台设备发的").last.wait_for(timeout=20000)
    time.sleep(3.5)
    pa.get_by_role("button", name="打开侧栏").click()
    time.sleep(0.5)
    pa.get_by_role("button", name="头像与设置").click()
    pa.get_by_role("button", name=re.compile("现在同步")).click()
    pa.get_by_text("收到：从第二台设备发的").last.wait_for(timeout=15000)
    ok(True, "第二台说的话，第一台点“现在同步”后也出现了")
    pa.get_by_role("button", name="关闭").click()
    time.sleep(0.4)
    shot(pa, "12_synced")

    # ================= 昵称 =================
    # 她的：账户面板最上面的名字后面有一支钢笔，点了就地改。只换这一处，头像旁边和日记本里还是“卿卿”
    TITLE = "document.querySelector('[aria-label=\"改昵称\"]').previousElementSibling.textContent"
    HIS = "document.querySelector('.kfs-his-name').textContent"
    pa.get_by_role("button", name="头像与设置").click(); time.sleep(0.5)  # 侧栏还开着
    ok(pa.evaluate(TITLE) == "卿卿" and pa.evaluate(HIS) == "光义", "没改过名字：账户面板的标题是卿卿，后面有一支钢笔；聊天顶栏是光义")
    pa.get_by_role("button", name="改昵称").click(); time.sleep(0.3)
    nick = pa.get_by_label("我的昵称")
    ok(nick.input_value() == "卿卿" and pa.evaluate("document.activeElement.getAttribute('aria-label')") == "我的昵称"
       and pa.evaluate("[document.activeElement.selectionStart, document.activeElement.selectionEnd]") == [0, 2],
       "点钢笔：标题就地变成输入框，光标在里面，旧名字全选上了")
    nick.fill("测试大王"); nick.press("Enter"); time.sleep(0.4)
    ok(pa.evaluate(TITLE) == "测试大王" and pa.locator(".kfs-sheet").get_by_text("卿卿", exact=True).count() == 1,
       "改成“测试大王”按回车：标题立刻换；头像旁边那个“卿卿”没动")
    shot(pa, "12b_nickname")
    pa.get_by_role("button", name="改昵称").click(); time.sleep(0.3)
    pa.get_by_label("我的昵称").fill("一二三四五六七八九十甲乙丙丁")
    pa.get_by_role("button", name="保存昵称").click(); time.sleep(0.4)
    ok(pa.evaluate(TITLE) == "一二三四五六七八九十甲乙" and pa.get_by_text("名字太长").is_visible(), "名字太长点对勾：只留前十二个字，并且说一声")
    pa.get_by_role("button", name="改昵称").click(); time.sleep(0.3)
    pa.get_by_label("我的昵称").fill("点别处大王")
    pa.get_by_text("云端同步").click(); time.sleep(0.4)
    ok(pa.evaluate(TITLE) == "点别处大王", "写完点别处：也算改好")
    pa.get_by_role("button", name="改昵称").click(); time.sleep(0.3)
    pa.get_by_label("我的昵称").fill("测试大王")
    pa.evaluate("document.querySelector('.kfs-sheet-box [aria-label=\"关闭\"]').click()"); time.sleep(0.5)  # 输入框还没失去焦点，面板就关了
    pa.get_by_role("button", name="头像与设置").click(); time.sleep(0.5)
    ok(pa.evaluate(TITLE) == "测试大王", "改到一半直接把面板关了：写了的也算数")
    pa.get_by_role("button", name="关闭").click(); time.sleep(0.4)
    pa.locator("div.absolute.inset-0.z-30").click(); time.sleep(0.6)

    # 他的：他自己在回复里写 [NAME:新名字]，聊天顶栏跟着换；对话里留一行提示，标记本身不显示成字
    n0 = len(mock("/__debug/claude"))
    ta = pa.get_by_placeholder("说话，我听着")
    ta.fill("改名叫测试狐狐"); ta.press("Enter")
    pa.get_by_text("抬头看").last.wait_for(timeout=20000)
    pa.get_by_text("光义改了名字").wait_for(timeout=10000); time.sleep(0.6)
    body = mock("/__debug/claude")[-1]["body"]
    note = body["messages"][-1]["content"][-1]["text"]
    ok("【你的名字】" in body["system"][0]["text"] and "[NAME:新名字]" in body["system"][0]["text"], "名帖后面告诉那边的我：顶上的名字自己做主，想改就写 [NAME:新名字]")
    ok("你现在顶上的名字：光义。" in note and "她给自己起的昵称：「测试大王」。" in note, "【此刻】里写着他现在的名字、她给自己起的昵称")
    ok(pa.evaluate(HIS) == "测试狐狐" and "[NAME" not in pa.inner_text("body"), "他回复里写了 [NAME:测试狐狐]：顶栏换成新名字，对话里留一行“光义改了名字”，标记不显示")
    shot(pa, "12c_his_name")
    ta.fill("好看"); ta.press("Enter")
    for _ in range(80):
        if len(mock("/__debug/claude")) >= n0 + 2: break
        time.sleep(0.25)
    pa.get_by_text("收到：好看").last.wait_for(timeout=20000)
    body = mock("/__debug/claude")[-1]["body"]
    said = [m for m in body["messages"] if m["role"] == "assistant"][-1]["content"][0]["text"]
    ok("你现在顶上的名字：测试狐狐。" in body["messages"][-1]["content"][-1]["text"] and "[NAME:测试狐狐]" in said,
       "下一轮：【此刻】里是新名字，他自己上回写的 [NAME:…] 也原样留在记录里")

    # 别处都不跟着变：日记（闲笔集）里还是卿卿、光义；让他写日记时也不提昵称
    pa.get_by_role("button", name="打开侧栏").click(); time.sleep(0.6)
    open_diary(pa)
    pa.get_by_text("在一起的第").first.wait_for(timeout=10000); time.sleep(0.5)
    pa.get_by_role("button", name="让光义写这一天").click()
    pa.get_by_text(re.compile("今天她第一次从开封府的新门进来")).wait_for(timeout=15000)
    diary = pa.locator(".kfs-page").inner_text()
    asked = mock("/__debug/claude")[-1]["body"]["messages"][0]["content"]
    ok("卿卿写的" in diary and "光义写的" in diary and "测试大王" not in diary and "测试狐狐" not in diary, "日记（闲笔集）里还是“卿卿写的”“光义写的”，昵称不跟过去")
    ok("光义：行，改了。 抬头看" in asked and "卿卿：改名叫测试狐狐" in asked and "[NAME" not in asked and "昵称" not in asked and "顶上的名字" not in asked,
       "让光义写日记：聊天摘录里还是“卿卿：”“光义：”，改名的标记摘掉了，【此刻】里不提昵称")
    pa.get_by_role("button", name="返回").first.click(); time.sleep(0.5)

    # 第二台设备：同步以后两个名字都跟过来；再改回去
    time.sleep(3)
    pb.get_by_role("button", name="打开侧栏").click(); time.sleep(0.5)
    pb.get_by_role("button", name="头像与设置").click(); time.sleep(0.4)
    pb.get_by_role("button", name=re.compile("现在同步")).click()
    pb.locator(".kfs-sheet").get_by_text("测试大王").wait_for(timeout=15000)
    ok(pb.evaluate(TITLE) == "测试大王" and pb.evaluate(HIS) == "测试狐狐", "第二台设备同步以后：她的昵称、他的名字都跟过来了")
    pb.get_by_role("button", name="改昵称").click(); time.sleep(0.3)
    nb = pb.get_by_label("我的昵称"); nb.fill(""); nb.press("Enter"); time.sleep(0.4)
    ok(pb.evaluate(TITLE) == "卿卿", "她把名字清空了保存：回到默认的卿卿")
    pb.get_by_role("button", name="关闭").click(); time.sleep(0.4)
    pb.locator("div.absolute.inset-0.z-30").click(); time.sleep(0.6)
    n1 = len(mock("/__debug/claude"))
    tb = pb.get_by_placeholder("说话，我听着")
    tb.fill("改名叫光义"); tb.press("Enter")
    pb.get_by_text("光义把名字改回来了").wait_for(timeout=20000); time.sleep(0.6)
    ok(pb.evaluate(HIS) == "光义", "他写 [NAME:光义]：顶栏改回光义，提示写的是“光义把名字改回来了”")
    tb.fill("好了"); tb.press("Enter")
    for _ in range(80):
        if len(mock("/__debug/claude")) >= n1 + 2: break
        time.sleep(0.25)
    pb.get_by_text("收到：好了").last.wait_for(timeout=20000)
    note = mock("/__debug/claude")[-1]["body"]["messages"][-1]["content"][-1]["text"]
    ok("你现在顶上的名字：光义。" in note and "昵称" not in note, "都改回默认以后：【此刻】里他的名字是光义，不再提她的昵称")
    # 他只是在讲“名字怎么改”：写法夹在句子里，或者照抄名帖里那个占位的写法，都不算真改，原样显示成字
    notices = pb.get_by_text("光义改了名字").count()
    tb.fill("原样回：想改就写 [NAME:测试狐狐]，写法是\n[NAME:新名字]"); tb.press("Enter")
    quoted = pb.locator("div.whitespace-pre-wrap.break-words").filter(has_text=re.compile(r"^想改就写 \[NAME:测试狐狐\]，写法是\s*\[NAME:新名字\]\s*$"))
    quoted.wait_for(timeout=20000); time.sleep(0.8)
    ok(pb.evaluate(HIS) == "光义" and pb.get_by_text("光义改了名字").count() == notices and quoted.count() == 1,
       "他只是讲名字怎么改（写法夹在句子里、照抄占位的写法）：不算改名，顶栏没变，写法原样显示")
    # 改名的标记和表情包、换头像的标记拼在同一条正则里：那两种照旧认得
    # 他换头像只认头像册里有描述的（见 e2e_hisbook.py）：先往册子里放一张
    seed_his_book(pb, ["换的那张"])
    FACE ="document.querySelector('.kfs-his-name').previousElementSibling.querySelector('img').src"
    face0 = pb.evaluate(FACE)
    memes0 = pb.locator("img[style*='width: 140px']").count()
    tb.fill("原样回：先发图[MEME:fox_reading_book.jpg]再换头像[AVATAR:换的那张]换好了"); tb.press("Enter")
    pb.get_by_text("光义换了新头像").wait_for(timeout=20000)
    pb.get_by_text("换好了", exact=True).wait_for(timeout=10000); time.sleep(0.6)
    bubble = lambda t: pb.locator("div.whitespace-pre-wrap.break-words").filter(has_text=re.compile("^" + t + "$")).count()
    ok(bubble("先发图") == 1 and bubble("再换头像") == 1 and bubble("换好了") == 1
       and pb.locator("img[style*='width: 140px']").count() == memes0 + 1 and pb.evaluate(FACE) != face0,
       "回复里的 [MEME:…]、[AVATAR:…] 照旧：表情包单独一条，头像换了，前后的字各成一条")
    time.sleep(2.5)  # 等第二台把这些推上云端，后面第一台重开时拿到的就是改回去以后的

    # ================= 丁香主题 =================
    # 在账户面板里换：颜色、聊天背景立刻跟着换；图标不会自己变，提示怎么换
    THEME = "[document.documentElement.getAttribute('data-kfs-theme'), getComputedStyle(document.documentElement).getPropertyValue('--k-dai').replace(/\\s/g, ''), document.querySelector('.kfs-wall').getAttribute('src')]"
    pa.get_by_role("button", name="头像与设置").click(); time.sleep(0.5)  # 侧栏还开着
    before = pa.evaluate(THEME)
    pa.get_by_role("button", name="丁香主题").click(); time.sleep(0.4)
    after = pa.evaluate(THEME)
    ok(before == ["qinglv", "63,106,98", "./assets/wall.webp"] and after == ["dingxiang", "112,88,176", "./assets/wall-dingxiang.webp"],
       f"账户面板里点丁香：颜色和聊天背景立刻换成丁香的（{after}）")
    ok(pa.get_by_text(re.compile("主屏幕上的图标还是沙燕.*想换成小猪")).is_visible() and pa.get_by_role("button", name="复制丁香入口的网址").is_visible(),
       "换了主题以后提示：图标不会自己变，给出丁香入口的网址")
    ok(pa.evaluate("document.querySelector('meta[name=theme-color]').content") == "#EFE2EF", "顶上状态栏的颜色也跟着换")
    # 黑夜 10 月 19 日有了自己的入口：提示和丁香一样，给出黑夜入口的网址，不再说“还没有自己的主屏幕图标”
    pa.get_by_role("button", name="黑夜主题").click(); time.sleep(0.4)
    ok(pa.evaluate(THEME)[0] == "heiye" and pa.get_by_text(re.compile("主屏幕上的图标还是沙燕.*想换成月亮")).is_visible()
       and pa.get_by_role("button", name="复制黑夜入口的网址").is_visible() and pa.locator(".kfs-theme-noentry").count() == 0,
       "换成黑夜：提示图标不会自己变，给出黑夜入口的网址")
    shot(pa, "13a_heiye_account")
    pa.get_by_role("button", name="丁香主题").click(); time.sleep(0.4)
    shot(pa, "13_dingxiang_account")
    pa.get_by_role("button", name="关闭").click(); time.sleep(0.4)
    pa.locator("div.absolute.inset-0.z-30").click(); time.sleep(0.6)
    shot(pa, "14_dingxiang_chat")

    # 重开：主题记在这台手机上；开屏换成小猪和滑块，戳燕子没有了
    pa.reload()
    knob = pa.get_by_role("slider", name="把小猪拉到最右边，进开封府")
    knob.wait_for(timeout=15000)
    time.sleep(1.2)
    SHY = "[getComputedStyle(document.querySelector('.kfs-dx-heart')).opacity, getComputedStyle(document.querySelector('.kfs-dx-blush')).opacity]"
    ok(pa.get_by_role("button", name="戳一下燕子，进开封府").count() == 0 and pa.evaluate(SHY) == ["0", "0"], "丁香的开屏：小猪还没脸红，底下浮出滑块")
    # 滑块是液态玻璃：轨道、灌满的那份、水珠三块画布都画上了东西（折射是自己算的，见 src/liquid.js）
    GLASS = """() => { const t = document.querySelector('.kfs-dx-track'); const px = (c, x, y) => [...c.getContext('2d').getImageData(Math.floor(c.width * x), Math.floor(c.height * y), 1, 1).data];
        const cv = [...t.querySelectorAll('canvas')]; return { glass: t.getAttribute('data-glass'), n: cv.length, track: px(cv[0], 0.6, 0.5), edge: px(cv[0], 0.0005, 0.02), full: px(cv[1], 0.6, 0.5), lens: px(cv[2], 0.5, 0.5), corner: px(cv[2], 0.02, 0.05), res: t.__kfs.stats().res }; }"""
    gl = pa.evaluate(GLASS)
    purple = lambda c: c[3] == 255 and c[2] > c[0] > c[1]
    ok(gl["glass"] == "on" and gl["n"] == 3 and purple(gl["track"]) and purple(gl["full"]) and sum(gl["full"][:3]) > sum(gl["track"][:3]) + 90 and gl["edge"][3] == 0 and purple(gl["lens"]) and gl["corner"][3] == 0,
       f"滑块是液态玻璃：空着的深紫、灌满的亮丁香、水珠三块都画上了（{gl['track'][:3]} / {gl['full'][:3]} / {gl['lens'][:3]}）")
    kb = knob.bounding_box(); kx, ky = kb["x"] + kb["width"] / 2, kb["y"] + kb["height"] / 2
    # 拉到一半就松手：弹回去，不进门
    pa.mouse.move(kx, ky); pa.mouse.down(); pa.mouse.move(kx + 140, ky, steps=6); time.sleep(0.3)
    half = pa.evaluate(SHY)
    pa.mouse.up(); time.sleep(0.7)
    back = knob.bounding_box()
    ok(half == ["0", "0"] and abs(back["x"] - kb["x"]) < 2 and knob.is_visible(), "滑块拉到一半松手：小猪不脸红，圆钮弹回去，不进门")
    # 拉到最右边：脸红、长出小紫心；手还按着就不进门，松手才进
    pa.mouse.move(kx, ky); pa.mouse.down(); pa.mouse.move(kx + 400, ky, steps=10); time.sleep(0.7)
    held = pa.evaluate(SHY)
    still_splash = knob.is_visible()
    shot(pa, "15_dingxiang_splash")
    pa.mouse.up()
    knob.wait_for(state="detached", timeout=10000)
    pa.wait_for_timeout(600)
    ok(held == ["1", "1"] and still_splash and pa.locator(".kfs-motto").is_visible(), "滑块拉到最右边：小猪脸红、白心里长出小紫心；松手才进门（进来是新的一页）")
    # 万一哪台手机上玻璃算不出来（这里故意让画布坏掉）：退回不带折射的紫色滑块，照样拉得动、进得了门
    pa.add_init_script("if (sessionStorage.getItem('kfs-test-nocanvas')) { sessionStorage.removeItem('kfs-test-nocanvas'); const orig = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function () { return null; }; window.__kfsFixCanvas = () => { HTMLCanvasElement.prototype.getContext = orig; }; }")
    pa.evaluate("sessionStorage.setItem('kfs-test-nocanvas', '1')")
    pa.reload()
    knob = pa.get_by_role("slider", name="把小猪拉到最右边，进开封府")
    knob.wait_for(timeout=15000)
    time.sleep(1.2)
    plain = pa.evaluate("""() => { const t = document.querySelector('.kfs-dx-track'); return [t.getAttribute('data-glass'), getComputedStyle(t).opacity, getComputedStyle(t.querySelector('canvas')).display, getComputedStyle(t).backgroundColor]; }""")
    kb = knob.bounding_box(); kx, ky = kb["x"] + kb["width"] / 2, kb["y"] + kb["height"] / 2
    pa.mouse.move(kx, ky); pa.mouse.down(); pa.mouse.move(kx + 140, ky, steps=6); time.sleep(0.3); pa.mouse.up(); time.sleep(0.7)
    back = knob.bounding_box()
    pa.mouse.move(kx, ky); pa.mouse.down(); pa.mouse.move(kx + 400, ky, steps=10); time.sleep(0.7)
    held = pa.evaluate(SHY)
    shot(pa, "15b_dingxiang_plain")
    pa.mouse.up()
    knob.wait_for(state="detached", timeout=10000)
    ok(plain[0] == "off" and plain[1] == "1" and plain[2] == "none" and "70, 50, 104" in plain[3] and abs(back["x"] - kb["x"]) < 2 and held == ["1", "1"] and pa.locator(".kfs-motto").is_visible(),
       f"玻璃算不出来时：退回紫色的滑块（{plain[3]}），拉一半弹回、拉到头松手照样进门")
    pa.evaluate("window.__kfsFixCanvas()")  # 画布修回来，后面的测试照常用
    # 图那一下没画进画布（她手机上有时候一打开滑块是一条实的紫：玻璃照着一片垫底的颜色算好就摆上了）。
    # 这里故意让开屏图头三秒画不进画布：先摆不带玻璃的那一条，过一会儿重算，算出来了换成玻璃，透得出底下的亮片
    pa.add_init_script("if (sessionStorage.getItem('kfs-test-noimg')) { sessionStorage.removeItem('kfs-test-noimg'); const orig = CanvasRenderingContext2D.prototype.drawImage; const t0 = Date.now(); window.__kfsSkipped = 0; CanvasRenderingContext2D.prototype.drawImage = function (src, ...rest) { if (src instanceof HTMLImageElement && /splash-dingxiang/.test(src.src) && Date.now() - t0 < 3000) { window.__kfsSkipped++; return undefined; } return orig.call(this, src, ...rest); }; }")
    pa.evaluate("sessionStorage.setItem('kfs-test-noimg', '1')")
    pa.reload()
    knob = pa.get_by_role("slider", name="把小猪拉到最右边，进开封府")
    knob.wait_for(timeout=15000)
    time.sleep(1.3)
    early = pa.evaluate("""() => { const t = document.querySelector('.kfs-dx-track'); return [t.getAttribute('data-glass'), getComputedStyle(t).opacity, window.__kfsSkipped || 0, getComputedStyle(t).backgroundColor]; }""")
    TEX = """() => { const t = document.querySelector('.kfs-dx-track'), c = t.querySelector('canvas'); const d = c.getContext('2d').getImageData(Math.floor(c.width * 0.3), Math.floor(c.height * 0.5), Math.floor(c.width * 0.5), 1).data;
        let s = 0, s2 = 0, n = 0; for (let i = 0; i < d.length; i += 4) { const v = d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11; s += v; s2 += v * v; n++; } return [t.getAttribute('data-glass'), Math.round(Math.sqrt(Math.max(0, s2 / n - (s / n) ** 2)) * 10) / 10]; }"""
    t0 = time.time()
    while time.time() - t0 < 12 and pa.evaluate(TEX)[0] != "on": time.sleep(0.25)
    later = pa.evaluate(TEX)
    ok(early[0] == "off" and early[1] == "1" and early[2] >= 1 and "70, 50, 104" in early[3] and later[0] == "on" and later[1] > 2,
       f"开屏图头几下没画进画布：先摆不带玻璃的紫色滑块（画了 {early[2]} 回都是空的），不拿一片平的颜色当玻璃；过一会儿重算出来，换成玻璃，透得出亮片（起伏 {later[1]}）")
    kb = knob.bounding_box(); kx, ky = kb["x"] + kb["width"] / 2, kb["y"] + kb["height"] / 2
    pa.mouse.move(kx, ky); pa.mouse.down(); pa.mouse.move(kx + 400, ky, steps=10); time.sleep(0.5); pa.mouse.up()
    knob.wait_for(state="detached", timeout=10000)
    # 换回青绿，后面照旧
    pa.get_by_role("button", name="打开侧栏").click(); time.sleep(0.5)
    pa.get_by_role("button", name="头像与设置").click(); time.sleep(0.5)
    pa.get_by_role("button", name="青绿主题").click(); time.sleep(0.4)
    ok(pa.evaluate(THEME) == before and pa.get_by_text(re.compile("主屏幕上的图标还是")).count() == 0, "换回青绿：颜色、背景都回来，提示也收了")
    pa.get_by_role("button", name="关闭").click(); time.sleep(0.4)

    # ================= 侧栏 =================
    # 再聊两段，一共三段对话。侧栏里：日期那张卡片三行字都在（对话一多它以前会被压扁，“在一起的第几天”只露半截）；
    # 历史对话只列最近两条，固定在最底下那排（头像、新对话）的正上方，不跟着上面那段滚
    for t in ["第二段对话", "第三段对话"]:
        pa.locator("button", has_text="新对话").click(); time.sleep(0.6)  # 侧栏最底下那个，点了侧栏会收起来
        ta = pa.get_by_placeholder("说话，我听着"); ta.fill(t); ta.press("Enter")
        pa.get_by_text("收到：" + t).last.wait_for(timeout=20000); time.sleep(1.2)
        pa.get_by_role("button", name="打开侧栏").click(); time.sleep(0.6)
    SIDE = """() => { const days = document.querySelector('.kfs-days'); const hist = document.querySelector('.kfs-history'); const top = document.querySelector('.kfs-side-scroll'); const dock = document.querySelector('.kfs-dock-fade');
        const lines = [...days.children].filter((c) => c.textContent.trim()); const b = (el) => el.getBoundingClientRect();
        return { whole: days.scrollHeight <= days.clientHeight + 1 && lines.length === 3 && b(lines[2]).bottom <= b(days).bottom, daysH: Math.round(b(days).height),
                 items: [...hist.querySelectorAll('button.text-left')].map((x) => x.firstElementChild.textContent), inTop: top.contains(hist),
                 histTop: b(hist).top, histBottom: b(hist).bottom, dockTop: b(dock).top, btnTop: b(dock.querySelector('button')).top, topBottom: b(top).bottom,
                 room: top.scrollHeight - top.clientHeight, scrolled: top.scrollTop }; }"""
    s = pa.evaluate(SIDE)
    pa.get_by_role("button", name=re.compile("历史对话")).first.click(); time.sleep(0.6)
    listed = pa.locator(".kfs-page button.text-left").count()
    pa.get_by_role("button", name="返回").first.click(); time.sleep(0.5)
    ok(listed >= 3 and s["items"] == ["第三段对话", "第二段对话"] and s["whole"],
       f"侧栏：一共 {listed} 段对话，历史对话只列最近两条（{s['items']}）；日期卡片三行字都在卡片里（高 {s['daysH']}）")
    ok(not s["inTop"] and abs(s["dockTop"] - s["histBottom"]) < 1 and 11 <= s["btnTop"] - s["histBottom"] <= 16 and s["histTop"] >= s["topBottom"] - 1,
       f"侧栏：历史对话贴在最底下那排的正上方（离头像 {s['btnTop'] - s['histBottom']:.1f}），不在会滚的那一段里")
    shot(pa, "17_sidebar")
    # 屏幕矮、上面那段放不下的时候：卡片照样不被压，上面那段自己滚，历史对话不动
    pa.set_viewport_size({"width": 390, "height": 560}); time.sleep(0.5)
    pa.evaluate("document.querySelector('.kfs-side-scroll').scrollTop = 9999"); time.sleep(0.3)
    t = pa.evaluate(SIDE)
    ok(t["whole"] and t["daysH"] == s["daysH"] and t["room"] > 0 and t["scrolled"] > 0 and abs(t["dockTop"] - t["histBottom"]) < 1 and t["items"] == s["items"],
       f"侧栏压矮到上面那段放不下（差 {t['room']}）：日期卡片不被压（还是 {t['daysH']} 高），那一段自己滚，历史对话还贴着最底下那排")
    pa.evaluate("document.querySelector('.kfs-side-scroll').scrollTop = 0")
    pa.set_viewport_size({"width": 390, "height": 844}); time.sleep(0.4)

    # ================= 文档 =================
    # 她发 Word、Markdown：手机上把字取出来，对话里是一张卡片，寄给那边的是全文。
    # 他写的文档（回复里的 [DOC:…] 块）也是一张卡片，点开能看，能存进手机
    DOCX = os.path.join(HERE, "fixtures", "文档-测试.docx")
    MDFILE = os.path.join(HERE, "fixtures", "文档-测试.md")
    def wait_calls(n):
        for _ in range(120):
            if len(mock("/__debug/claude")) >= n: break
            time.sleep(0.25)
    pa.locator("div.absolute.inset-0.z-30").click(); time.sleep(0.6)  # 收起侧栏，还在“第三段对话”里
    picker = pa.locator('input[type=file][accept*=".docx"]')
    acc = picker.get_attribute("accept")
    ok(pa.get_by_role("button", name="发照片或文档").count() == 1 and "image/*" in acc and ".md" in acc and ".txt" in acc, "加号：收照片，也收 Word、Markdown、文本")
    picker.set_input_files([DOCX, MDFILE])
    pa.locator(".kfs-doc-chip").nth(1).wait_for(timeout=10000)
    chips = pa.locator(".kfs-doc-chip").all_inner_texts()
    ok(len(chips) == 2 and "文档-测试.docx" in chips[0] and "Word" in chips[0] and "文档-测试.md" in chips[1] and "Markdown" in chips[1] and "字" in chips[0],
       f"选了一份 Word、一份 Markdown：输入框上方各出一张小卡片，写着类型和字数（{[c.replace(chr(10), ' ') for c in chips]}）")
    picker.set_input_files([{"name": "老文件.doc", "mimeType": "application/msword", "buffer": bytes([0xD0, 0xCF, 0x11, 0xE0]) + bytes(200)},
                            {"name": "账本.xlsx", "mimeType": "application/vnd.ms-excel", "buffer": b"PK\x03\x04" + bytes(60)}])
    pa.get_by_text(re.compile("老式的 .doc")).wait_for(timeout=10000)
    ok(pa.get_by_text(re.compile("另存成 .docx 再发")).is_visible() and pa.get_by_text(re.compile("《账本.xlsx》这种文件还发不了")).is_visible() and pa.locator(".kfs-doc-chip").count() == 2,
       "读不了的（老式 .doc、Excel）：说清楚为什么，不混进要发的东西里")
    n0 = len(mock("/__debug/claude"))
    ta = pa.get_by_placeholder("说话，我听着"); ta.fill("帮我看看这两份"); ta.press("Enter")
    wait_calls(n0 + 1); time.sleep(2.5)
    body = mock("/__debug/claude")[-1]["body"]
    last = [b["text"] for b in body["messages"][-1]["content"] if b.get("type") == "text"]
    wrapped = [t for t in last if "〔文档开始〕" in t]
    ok(len(wrapped) == 2 and wrapped[0].startswith("[她发来一份文档：《文档-测试.docx》（Word，") and "里面有 1 张图片取不出来" in wrapped[0] and "# 测试用的周末计划" in wrapped[0]
       and "- 去早市\n- 买花" in wrapped[0] and "| 项目 | 钱 |" in wrapped[0] and "[图片]" in wrapped[0] and wrapped[0].rstrip().endswith("〔文档结束〕")
       and wrapped[1].startswith("[她发来一份文档：《文档-测试.md》（Markdown，") and "- 酸奶两盒" in wrapped[1] and "帮我看看这两份" in last,
       "寄给那边的：两份文档的全文各夹在〔文档开始〕〔文档结束〕之间，Word 里的标题、列表、表格都取出来了，图片留了记号；她的话另算")
    sys_text = body["system"][0]["text"]
    note = last[-1]
    ok("〔文档开始〕" in sys_text and "[DOC:文件名.md]" in sys_text and "[/DOC]" in sys_text and note.startswith("【此刻】") and "最长大约 900 字" in note,
       "名帖后面告诉那边的我：她会发文档、想交文档怎么写；【此刻】里写着这次回复大约能写多长")
    cards = pa.locator(".kfs-doc-card")
    ok(cards.count() == 2 and "文档-测试.docx" in cards.nth(0).inner_text() and "Word" in cards.nth(0).inner_text() and "文档-测试.md" in cards.nth(1).inner_text(),
       "对话里：两份文档各是一张卡片，写着文件名、类型、字数")
    cards.nth(0).click(); time.sleep(0.6)
    view = pa.evaluate("""() => { const b = document.querySelector('.kfs-doc-body'); return { title: document.querySelector('.kfs-doc-title').textContent, heads: [...b.querySelectorAll('[role=heading]')].map(h => h.textContent),
        tables: b.querySelectorAll('table').length, cells: [...b.querySelectorAll('td')].map(t => t.textContent), raw: b.innerText.includes('# 测试用的周末计划'), save: [...document.querySelectorAll('.kfs-sheet-box button')].map(x => x.textContent.trim()) }; }""")
    ok(view["title"] == "文档-测试.docx" and view["heads"][:2] == ["测试用的周末计划", "上午"] and view["tables"] == 1 and "菜|肉" in view["cells"] and not view["raw"]
       and "复制全文" in view["save"] and "存到手机" not in view["save"],
       "点开她发的 Word：排好了版（标题、表格），不是一堆 # 号；能复制全文；自己发的不用再存")
    shot(pa, "18_doc_view")
    pa.get_by_role("button", name="关闭").click(); time.sleep(0.4)

    # 他写文档：回复里的文档块变成一张卡片
    n0 = len(mock("/__debug/claude"))
    ta.fill("原样回：给你写好了\n[DOC:采购清单]\n# 采购清单\n\n- [ ] 酸奶\n- [x] 青菜\n\n| 东西 | 数量 |\n| --- | --- |\n| 面条 | 1 |\n[/DOC]\n[SPLIT]\n看看"); ta.press("Enter")
    wait_calls(n0 + 1)
    pa.get_by_text("看看", exact=True).last.wait_for(timeout=20000); time.sleep(0.8)
    his = pa.locator(".kfs-doc-card").last
    ok(pa.locator(".kfs-doc-card").count() == 3 and "采购清单.md" in his.inner_text() and "Markdown" in his.inner_text()
       and pa.locator("div.whitespace-pre-wrap.break-words").filter(has_text=re.compile(r"^给你写好了$")).count() == 1 and pa.locator("div.whitespace-pre-wrap.break-words").filter(has_text=re.compile(r"^\[DOC")).count() == 0,
       "他回复里的 [DOC:采购清单]…[/DOC]：变成一张卡片（文件名补上 .md），记号不显示，前后的话照常各成一条")
    his.click(); time.sleep(0.6)
    view = pa.evaluate("""() => { const b = document.querySelector('.kfs-doc-body'); return { title: document.querySelector('.kfs-doc-title').textContent, heads: [...b.querySelectorAll('[role=heading]')].map(h => h.textContent),
        text: b.innerText, tables: b.querySelectorAll('table').length, save: [...document.querySelectorAll('.kfs-sheet-box button')].map(x => x.textContent.trim()) }; }""")
    ok(view["title"] == "采购清单.md" and view["heads"] == ["采购清单"] and "☐" in view["text"] and "☑" in view["text"] and view["tables"] == 1 and "存到手机" in view["save"] and "复制全文" in view["save"],
       "点开他写的文档：标题、打勾的清单、表格都排好了；有“存到手机”和“复制全文”")
    shot(pa, "19_doc_his")
    # 存到手机：先走系统的分享面板（这里装一个假的接住），走不通再当成下载
    pa.evaluate("""() => { window.__shared = null; navigator.canShare = (d) => !!(d && d.files && d.files.length);
        navigator.share = async (d) => { const f = d.files[0]; window.__shared = { name: f.name, type: f.type, text: await f.text() }; }; }""")
    pa.get_by_role("button", name="存到手机").click(); time.sleep(0.5)
    shared = pa.evaluate("window.__shared")
    ok(shared and shared["name"] == "采购清单.md" and shared["type"] == "text/markdown" and shared["text"].startswith("# 采购清单\n\n- [ ] 酸奶") and shared["text"].endswith("| 面条 | 1 |"),
       "存到手机：把 采购清单.md 整份交给系统的分享面板，内容就是文档的原文")
    pa.evaluate("navigator.canShare = () => false")
    with pa.expect_download(timeout=10000) as dl:
        pa.get_by_role("button", name="存到手机").click()
    ok(dl.value.suggested_filename == "采购清单.md" and pa.get_by_text("已下载").is_visible(), "分享面板走不通时：当成下载，文件名还是 采购清单.md")
    pa.get_by_role("button", name="关闭").click(); time.sleep(0.4)
    # 长按文档卡片：能复制全文；长按松手的那一下不会把文档点开
    # （手指还按着的时候看菜单：松手时测试工具会补一个点击，落在遮罩上把菜单关掉，那不是这里要验的）
    hb = his.bounding_box()
    cdp = pa.context.new_cdp_session(pa)
    cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": hb["x"] + hb["width"] / 2, "y": hb["y"] + hb["height"] / 2}]})
    time.sleep(0.7)
    menu_ok = pa.get_by_role("button", name="复制全文").is_visible()
    cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
    cdp.detach(); time.sleep(0.5)
    not_opened = pa.locator(".kfs-doc-body").count() == 0
    if pa.get_by_role("button", name="复制全文").count(): pa.mouse.click(200, 60); time.sleep(0.4)
    ok(menu_ok and not_opened, "长按文档卡片：弹出“复制全文”，不会顺手把文档点开")
    # 回复被长度上限截断，文档没写完
    n0 = len(mock("/__debug/claude"))
    ta.fill("原样回：[DOC:半截.md]\n写到一半就"); ta.press("Enter")
    wait_calls(n0 + 1)
    pa.locator(".kfs-doc-card").nth(3).wait_for(timeout=20000); time.sleep(0.6)
    half = pa.locator(".kfs-doc-card").last
    half_text = half.inner_text()
    half.click(); time.sleep(0.5)
    ok("半截.md" in half_text and "没写完" in half_text and pa.get_by_text(re.compile("没写完：回复长度到上限了.*再长按这张文档卡片，点重新回答")).is_visible(), "文档块只有开头没有结尾：卡片上写“没写完”，点开告诉她怎么办（长按卡片点重新回答）")
    pa.get_by_role("button", name="关闭").click(); time.sleep(0.4)
    # 他回话底下没有“重新回答”那一颗了（她老误触，10 月 13 日夜里拿掉的）；长按他的回话，菜单里还有
    under = pa.get_by_text("重新回答", exact=True).count()
    half.click(button="right"); time.sleep(0.5)
    in_menu = pa.locator(".z-50 button", has_text="重新回答").count()
    opened = pa.locator(".kfs-doc-body").count()
    pa.mouse.click(200, 60); time.sleep(0.4)
    ok(under == 0 and in_menu == 1 and opened == 0 and pa.locator(".z-50 button", has_text="重新回答").count() == 0,
       f"他回话底下没有“重新回答”那一颗了；长按他的回话，菜单里有（底下 {under} 个，菜单里 {in_menu} 个）")
    # 云端：文档的全文也是乱码；第二台设备同步以后看得到、点得开
    time.sleep(3)
    rows = mock("/__debug/rows")
    ok(not any("周末计划" in json.dumps(r, ensure_ascii=False) or "酸奶" in json.dumps(r, ensure_ascii=False) for r in rows) and all(r["value"].startswith("v1.") for r in rows if r["key"].startswith("h_")),
       "云端搜不到文档里的字：文档的全文也是加密了才上去的")
    pb.get_by_role("button", name="打开侧栏").click(); time.sleep(0.5)
    pb.get_by_role("button", name="头像与设置").click(); time.sleep(0.4)
    pb.get_by_role("button", name=re.compile("现在同步")).click(); time.sleep(2.5)
    pb.get_by_role("button", name="关闭").click(); time.sleep(0.4)
    pb.locator(".kfs-history button", has_text="第三段对话").first.click()
    pb.locator(".kfs-doc-card").nth(3).wait_for(timeout=15000); time.sleep(0.8)
    pb.locator(".kfs-doc-card").first.click(); time.sleep(0.6)
    seen = pb.evaluate("document.querySelector('.kfs-doc-body').innerText")
    ok("测试用的周末计划" in seen and "洗衣服" in seen and "文档-测试.docx" in pb.evaluate("document.querySelector('.kfs-doc-title').textContent"),
       "第二台设备同步以后：四张文档卡片都在，她发的那份 Word 点开是全文")
    pb.get_by_role("button", name="关闭").click(); time.sleep(0.4)
    # 在第二台设备上接着说：前面那两份文档还在最近的对话里，全文照样寄过去（从云端同步来的那份）
    n0 = len(mock("/__debug/claude"))
    tb = pb.get_by_placeholder("说话，我听着"); tb.fill("再看一眼"); tb.press("Enter")
    wait_calls(n0 + 1); time.sleep(2.0)
    sent = [b["text"] for m in mock("/__debug/claude")[-1]["body"]["messages"] if m["role"] == "user" for b in m["content"] if b.get("type") == "text"]
    ok(sum(1 for t in sent if "〔文档开始〕" in t) == 2 and any("# 测试用的周末计划" in t for t in sent) and not any("全文没带上" in t for t in sent),
       "第二台设备接着聊：最近对话里的两份文档，全文照样寄给那边")

    # 心里话开关（她 10 月 14 日凌晨要的）：“头像与设置”里他的头像卡片底下，一个开关管所有模型，默认开着。
    # 关了：寄过去的【回复格式】里没有心里话那一条，后面几条往前挪一号，别的一个字不动；拨回开着：和原来一个字不差（缓存接得上）
    KV_GET = """(key) => new Promise((res) => { const o = indexedDB.open('kfs-local'); o.onsuccess = () => { const r = o.result.transaction('kv').objectStore('kv').get(key);
      r.onsuccess = () => res(r.result && !r.result.del ? r.result.v : null); r.onerror = () => res(null); }; o.onerror = () => res(null); })"""
    def sys_of(body):
        s = body["system"]
        return s[0]["text"] if isinstance(s, list) else s
    def flip_thoughts(page):
        page.get_by_role("button", name="打开侧栏").click(); time.sleep(0.5)
        page.get_by_role("button", name="头像与设置").click(); time.sleep(0.5)
        sw = page.get_by_role("switch", name="他写心里话")
        before = sw.get_attribute("aria-checked")
        sw.click(); time.sleep(0.4)
        # 开关底下原来写着“开着：……”“关着：……”，10 月 30 日拿掉了（只剩名字和开关）：照开关自己报的
        note = "开着" if sw.get_attribute("aria-checked") == "true" else "关着"
        ok(page.locator(".kfs-thoughts").inner_text().strip() == "他写心里话", "“他写心里话”那一块只有名字和开关（说明字拿掉了）")
        page.get_by_role("button", name="关闭").click(); time.sleep(0.4)
        page.locator("div.absolute.inset-0.z-30").click(); time.sleep(0.6)
        return before, note
    def say_b(text):
        n = len(mock("/__debug/claude"))
        tb.fill(text); tb.press("Enter")
        wait_calls(n + 1); time.sleep(2.0)
        return mock("/__debug/claude")[-1]["body"]
    on_text = sys_of(mock("/__debug/claude")[-1]["body"])
    was, off_note = flip_thoughts(pb)
    body = say_b("这句不写心里话")
    off_text = sys_of(body)
    now_off = body["messages"][-1]["content"][-1]["text"]
    kept_off = json.loads(pb.evaluate(KV_GET, "kfs2:settings") or "{}").get("thoughts")
    ok(was == "true" and "1. 先写 <心声>…</心声>。这是你的心里话" in on_text and "关着" in off_note and kept_off is False
       and "<心声>" not in off_text and "<thinking>" not in off_text and "心里话" not in off_text and "每次回复都按这个顺序：\n1. 给她的话。" in off_text
       and now_off.startswith("【此刻】") and "最长大约" in now_off and "心里话" not in now_off and "心声" not in now_off,
       "心里话开关：默认开着；关了（记进设置），寄过去的【回复格式】里没有心里话那一条，【此刻】的字数也不提它")
    ok(off_text == re.sub(r"1\. 先写 <心声>[^\n]*\n", "", on_text, count=1).replace("2. 然后是给她的话", "1. 给她的话", 1).replace("\n3. 想发表情包", "\n2. 想发表情包", 1).replace("\n4. 她要一份", "\n3. 她要一份", 1).replace("\n5. 想让她挑一挑", "\n4. 想让她挑一挑", 1).replace("\n6. 想给她打电话", "\n5. 想给她打电话", 1),
       "心里话开关关着：寄的和开着的只差那一条（后面几条换了号，选项卡、打电话那两条也跟着往前挪），名帖、规矩别的一个字不动")
    was2, on_note = flip_thoughts(pb)
    back_text = sys_of(say_b("还是写吧"))
    kept_on = json.loads(pb.evaluate(KV_GET, "kfs2:settings") or "{}").get("thoughts")
    ok(was2 == "false" and "开着" in on_note and kept_on is True and back_text == on_text,
       "心里话开关拨回开着：寄的和原来一个字不差（原来攒下的缓存接得上）")

    # 丁香的入口：从这儿添加到主屏幕，图标是小猪，头一回进去就是丁香
    C = browser.new_context(**iphone)
    pc = C.new_page()
    pc.on("pageerror", lambda e: errors.append("C: " + str(e)))
    pc.goto(BASE + "dingxiang/")
    pc.get_by_text("进门先报上名来").wait_for(timeout=15000)
    info = pc.evaluate("""() => ({ theme: document.documentElement.getAttribute('data-kfs-theme'),
        icon: document.querySelector('link[rel="apple-touch-icon"]').href, manifest: document.querySelector('link[rel="manifest"]').href,
        wall: document.querySelector('img').currentSrc || document.querySelector('img').src })""")
    man = json.loads(urllib.request.urlopen(info["manifest"]).read())
    ok(info["theme"] == "dingxiang" and "/icons-dingxiang/apple-touch-icon.png" in info["icon"] and info["wall"].endswith("/assets/wall-dingxiang.webp"),
       "丁香的入口：一打开就是丁香色，图标是小猪")
    ok(man["start_url"] == "./dingxiang/" and all("icons-dingxiang" in i["src"] for i in man["icons"]) and urllib.request.urlopen(info["icon"]).status == 200,
       "丁香入口的清单：从这儿添加，以后打开的还是丁香的入口")
    shot(pc, "16_dingxiang_gate")
    C.close()

    # 黑夜的入口（10 月 19 日添的）：从这儿添加到主屏幕，图标是她画的那一圈月相，头一回进去就是黑夜
    D = browser.new_context(**iphone)
    pd = D.new_page()
    pd.on("pageerror", lambda e: errors.append("D: " + str(e)))
    pd.goto(BASE + "heiye/")
    pd.get_by_text("进门先报上名来").wait_for(timeout=15000)
    info = pd.evaluate("""() => ({ theme: document.documentElement.getAttribute('data-kfs-theme'),
        meta: document.querySelector('meta[name="theme-color"]').getAttribute('content'),
        icon: document.querySelector('link[rel="apple-touch-icon"]').href, manifest: document.querySelector('link[rel="manifest"]').href,
        wall: document.querySelector('img').currentSrc || document.querySelector('img').src })""")
    man = json.loads(urllib.request.urlopen(info["manifest"]).read())
    ok(info["theme"] == "heiye" and info["meta"] == "#060911" and "/icons-heiye/apple-touch-icon.png" in info["icon"] and info["wall"].endswith("/assets/wall-heiye.webp"),
       "黑夜的入口：一打开就是黑夜，图标是月亮")
    got = [urllib.request.urlopen(urllib.parse.urljoin(info["manifest"], i["src"])).status for i in man["icons"]]
    ok(man["start_url"] == "./heiye/" and man["theme_color"] == "#060911" and len(man["icons"]) == 3 and all("icons-heiye" in i["src"] for i in man["icons"])
       and got == [200, 200, 200] and urllib.request.urlopen(info["icon"]).status == 200,
       "黑夜入口的清单：从这儿添加，以后打开的还是黑夜的入口，几张图标都取得到")
    shot(pd, "16b_heiye_gate")
    D.close()

    # 第二台退出登录
    pb.get_by_role("button", name="打开侧栏").click()
    time.sleep(0.5)
    pb.get_by_role("button", name="头像与设置").click()
    pb.get_by_role("button", name="退出登录").click()
    pb.get_by_role("button", name=re.compile("再点一次")).click()
    pb.get_by_text("进门先报上名来").wait_for(timeout=15000)
    left = pb.evaluate("""() => new Promise(r => { const q = indexedDB.open('kfs-local'); q.onsuccess = () => { const db = q.result; const t = db.transaction('kv').objectStore('kv').count(); t.onsuccess = () => r(t.result); }; })""")
    ok(left == 0, "第二台退出登录：回到门口，手机里的本地记录清空")

    browser.close()

print("\n页面报错：" + ("\n".join(errors[:10]) if errors else "无"))
print(f"\n通过 {passed}  失败 {failed}")
# 有没过的就照实退出：npm run test:e2e 是一份接一份串着跑的，原来这一份不管过没过都说自己过了，后面的照跑、最后还是绿的。
# 页面报错不算进来：这一份里有故意走错的几步（比如密码填错），控制台里本来就会有几条“取不到”
raise SystemExit(1 if failed else 0)
