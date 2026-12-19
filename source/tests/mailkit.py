# 替她等回话的端到端测试共用的零件（tests/e2e_mail_edge.py 在用）。
# 假的“系统”（通知的许可、订阅、装“不在眼前”的开关）和 tests/e2e_mail.py 里的是同一套。
import json, os, re, time, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
BASE = os.environ.get("KFS_BASE", "http://127.0.0.1:8080/")
MOCK = os.environ.get("KFS_MOCK", "http://127.0.0.1:8787")
CHROME = os.environ.get("CHROME_PATH", "/opt/google/chrome/chrome" if os.path.exists("/opt/google/chrome/chrome") else None)
PASS = "test-passphrase-123"
GRACE = 6.0   # 小后端把回话放进信箱以后，等这么多秒再敲手机
IPHONE = dict(viewport={"width": 393, "height": 852}, device_scale_factor=2, is_mobile=True, has_touch=True, locale="zh-CN", timezone_id="Europe/Dublin")

count = {"passed": 0, "failed": 0}
def ok(cond, msg):
    if cond:
        count["passed"] += 1; print("ok:", msg, flush=True)
    else:
        count["failed"] += 1; print("FAIL:", msg, flush=True)
        if os.environ.get("KFS_FAILFAST"):      # 故意改坏了看拦不拦得住的时候：头一条没过就收工
            raise SystemExit(1)

def mock(path, data=None):
    req = urllib.request.Request(MOCK + path, data=data.encode() if data is not None else None, method="POST" if data is not None else "GET")
    return json.loads(urllib.request.urlopen(req).read() or b"null")

STUB = """(() => {
  const MOCK = "__MOCK__";
  const KEY = "__fake_push__";
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } };
  const save = (s) => localStorage.setItem(KEY, JSON.stringify(s));
  const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\\+/g, "-").replace(/\\//g, "_").replace(/=+$/, "");
  const unb64u = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
  Object.defineProperty(Notification, "permission", { configurable: true, get: () => load().permission || "default" });
  Notification.requestPermission = async () => { const s = load(); s.permission = "granted"; save(s); return "granted"; };
  const wrap = (d) => d ? {
    endpoint: d.endpoint, expirationTime: null,
    options: { userVisibleOnly: true, applicationServerKey: unb64u(d.key).buffer },
    toJSON: () => ({ endpoint: d.endpoint, expirationTime: null, keys: { p256dh: d.p256dh, auth: d.auth } }),
    getKey: (n) => unb64u(n === "p256dh" ? d.p256dh : d.auth).buffer,
    unsubscribe: async () => { const s = load(); delete s.device; save(s); return true; },
  } : null;
  PushManager.prototype.permissionState = async function () { return load().permission || "prompt"; };
  PushManager.prototype.getSubscription = async function () { return wrap(load().device); };
  PushManager.prototype.subscribe = async function (opts) {
    const key = b64u(opts.applicationServerKey);
    const d = await (await fetch(MOCK + "/__debug/push-device?key=" + key)).json();
    const s = load(); s.device = { ...d, key }; save(s);
    return wrap(s.device);
  };
  // 装“切走了”“回来了”
  let hidden = false;
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (hidden ? "hidden" : "visible") });
  Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
  window.__away = (v) => { hidden = !!v; document.dispatchEvent(new Event("visibilitychange")); };
})();""".replace("__MOCK__", MOCK)

# 手机本地存档里的一条（没上锁的那份）
KV = """(key) => new Promise((res, rej) => { const o = indexedDB.open('kfs-local'); o.onsuccess = () => { const r = o.result.transaction('kv').objectStore('kv').get(key);
  r.onsuccess = () => res(r.result && !r.result.del ? r.result.v : null); r.onerror = () => rej(r.error); }; o.onerror = () => rej(o.error); })"""
REACHABLE = """(() => { const b = document.querySelector('[aria-label="头像与设置"]'); if (!b) return false; const r = b.getBoundingClientRect();
  const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!top && (top === b || b.contains(top)); })()"""
TYPING = "document.body.innerText.includes('正在输入')"

def wait_js(page, expr, timeout=15000):
    end = time.time() + timeout / 1000
    while time.time() < end:
        if page.evaluate(expr):
            return True
        time.sleep(0.15)
    return False

def wait_mock(cond, timeout=20, step=0.15):
    end = time.time() + timeout
    while time.time() < end:
        if cond():
            return True
        time.sleep(step)
    return False

# 戳一下燕子进门（开屏）
def kite(page):
    k = page.get_by_role("button", name="戳一下燕子，进开封府")
    k.wait_for(timeout=30000)
    time.sleep(1.0)
    k.click()
    page.get_by_placeholder("说话，我听着").wait_for(timeout=10000)
    wait_js(page, "!document.querySelector('[aria-label=\"戳一下燕子，进开封府\"]')")
    time.sleep(0.5)

# 头一台设备：注册、设暗号
def first_time(page):
    page.goto(BASE)
    page.get_by_text("进门先报上名来").wait_for(timeout=15000)
    page.locator("input[type=email]").fill("qing@example.com")
    page.locator("input[type=password]").fill("correct-horse")
    page.get_by_role("button", name="进府").click()
    page.get_by_text("设一句暗号").wait_for(timeout=15000)
    fields = page.locator("form input")
    fields.nth(0).fill(PASS); fields.nth(1).fill(PASS)
    page.get_by_role("button", name="设好了").click()
    kite(page)

# 另一台设备：登录、对暗号
def second_device(page):
    page.goto(BASE)
    page.get_by_text("进门先报上名来").wait_for(timeout=15000)
    page.locator("input[type=email]").fill("qing@example.com")
    page.locator("input[type=password]").fill("correct-horse")
    page.get_by_role("button", name="进府").click()
    page.get_by_text("对暗号").wait_for(timeout=15000)
    page.locator("form input").first.fill(PASS)
    page.get_by_role("button", name="开门").click()
    kite(page)

def say(page, text):
    ta = page.get_by_placeholder("说话，我听着")
    ta.fill(text)
    ta.press("Enter")

# 发一句、等他回完（假的那边的我回两条：“收到：…”“第二条”）
def chat(page, text):
    say(page, text)
    page.get_by_text("收到：" + text).last.wait_for(timeout=20000)
    page.get_by_text("第二条").last.wait_for(timeout=10000)
    time.sleep(1.5)

def open_panel(page):
    if not page.evaluate(REACHABLE):
        page.get_by_role("button", name="打开侧栏").click(); time.sleep(0.6)
    page.get_by_role("button", name="头像与设置").click()
    page.locator(".kfs-push").wait_for(timeout=10000)
    page.locator(".kfs-push").scroll_into_view_if_needed()
    wait_js(page, "(() => { const p = document.querySelector('.kfs-push'); return !!p && p.dataset.state !== 'checking'; })()")
    time.sleep(0.3)

# 往他的头像册里放几张带描述的图（走界面：“头像与设置”→ 他那张卡片上的“头像册”→ 添一张、起名字、整理描述）。
# 11 月 18 日起他换头像只认头像册里有描述的（见 src/hisBook.js）：要测他换头像的，先用它备好。回来的时候面板都关好了。
# 每一张要问一回假的那边的我（写描述）：数 calls() 的测试，在它之后再记数
SEED_COLORS = [(206, 112, 92), (84, 124, 186), (110, 160, 120), (176, 140, 78)]
def seed_his_book(page, names):
    from PIL import Image, ImageDraw
    art = os.path.abspath(os.path.join(HERE, "..", ".cache", "hisbook-seed"))
    os.makedirs(art, exist_ok=True)
    open_panel(page)
    page.locator(".kfs-hisbook-entry").scroll_into_view_if_needed()
    page.locator(".kfs-hisbook-entry").click()
    page.locator(".kfs-hisbook").wait_for(timeout=5000); time.sleep(0.45)
    for i, name in enumerate(names):
        path = os.path.join(art, f"seed{i}.png")
        im = Image.new("RGB", (400, 400), SEED_COLORS[i % len(SEED_COLORS)]); d = ImageDraw.Draw(im)
        d.rectangle([40 + 60 * i, 120, 160 + 60 * i, 280], fill=(248, 240, 228)); im.save(path)
        with page.expect_file_chooser(timeout=5000) as fc:
            page.locator(".kfs-avbook-add").click()
        fc.value.set_files(path); time.sleep(0.7)
        page.locator(".kfs-avbook-name").fill(name)
        page.locator(".kfs-avbook-save").click()
        page.locator(".kfs-hisbook-write").wait_for(timeout=5000)
        page.locator(".kfs-hisbook-write").click()
        if not wait_js(page, "!!document.querySelector('.kfs-hisbook-desc[data-state=\"has\"]')", 20000):
            raise RuntimeError("他的头像册：描述没写回来（" + name + "）")
        time.sleep(0.3)
    page.get_by_role("button", name="关闭").click(); time.sleep(0.45)
    close_panel(page)

# 装输入法：在眼下点着的输入框里一个字母一个字母打拼音（还没选字），再选字。回还没选字那会儿框里的字。
# 她 11 月 18 日报的毛病就是这样试出来的：一边打字一边收拾的输入框，拼音打到一半被改了字，输入法就把字母交了出来
IME = {}
def ime(page, box, pinyin, final):
    cdp = IME.setdefault(page, page.context.new_cdp_session(page))
    box.click()
    for i in range(1, len(pinyin) + 1):
        cdp.send("Input.imeSetComposition", {"text": pinyin[:i], "selectionStart": i, "selectionEnd": i})
    page.wait_for_timeout(200)
    mid = box.input_value()
    cdp.send("Input.insertText", {"text": final}); page.wait_for_timeout(200)
    return mid

def close_panel(page):
    page.get_by_role("button", name="关闭").click(); time.sleep(0.4)
    if page.locator("div.absolute.inset-0.z-30").count():
        page.locator("div.absolute.inset-0.z-30").click(); time.sleep(0.6)

def enable_notifications(page):
    mock("/__debug/push-secrets?make=1")
    open_panel(page)
    page.get_by_role("button", name="开启通知").click()
    wait_js(page, "(() => { const p = document.querySelector('.kfs-push'); return !!p && p.dataset.state === 'on'; })()")
    time.sleep(0.5)
    close_panel(page)

def calls():
    return mock("/__debug/claude")
def box():
    return mock("/__debug/mail")
def banners():
    return mock("/__debug/push")["delivered"]
# “选择模型”那张面板里点一个型号（面板已经开着）：型号照名字收在四个小文件夹里，它那个文件夹收着的话先点开
# label 是面板上写的名字，如 "Opus 5.5"、"Sonnet 4.6"（头一个词就是文件夹的名字）
def pick_model(page, label):
    folder = page.locator('.kfs-model-folder[data-line="%s"]' % label.split(" ")[0].lower())
    if folder.get_attribute("data-open") != "1":
        folder.locator(".kfs-model-line").click()
        page.wait_for_timeout(250)
    folder.locator(".kfs-model-row", has=page.get_by_text(label, exact=True)).click()

# 对话里有几个气泡写着这句（侧栏里那行预览不算）
def count_text(page, text):
    return page.evaluate("(t) => [...document.querySelectorAll('.items-end span')].filter((e) => e.children.length === 0 && e.textContent === t).length", text)
def jobs(page):
    return json.loads(page.evaluate("localStorage.getItem('kfs-jobs')") or "[]")
def last_chat(page):
    return page.evaluate(KV, "kfs2:lastChat")
# 手机本地存档里的一段对话（整段的字）：存成小段的把小段照次序接起来，还是整行的就是那一行；没有这段对话回 None
# （对话照小段存以后，kfs2:chat:<编号> 那一行多半已经没有了，见 src/chatSegs.js）
CHAT = """(cid) => new Promise((res, rej) => { const o = indexedDB.open('kfs-local'); o.onsuccess = () => { const r = o.result.transaction('kv').objectStore('kv').getAll();
  r.onsuccess = () => { const all = r.result.filter((x) => !x.del); const pre = 'kfs2:cseg:' + cid + ':';
    const segs = all.filter((x) => String(x.k).startsWith(pre)).sort((a, b) => (a.k < b.k ? -1 : 1));
    if (segs.length) { let out = []; for (const s of segs) out = out.concat(JSON.parse(s.v)); res(JSON.stringify(out)); return; }
    const whole = all.find((x) => x.k === 'kfs2:chat:' + cid); res(whole ? whole.v : null); };
  r.onerror = () => rej(r.error); }; o.onerror = () => rej(o.error); })"""
def chat_text(page, cid):
    return page.evaluate(CHAT, cid)
def chat_gone(page, cid):
    return page.evaluate(CHAT, cid) is None
def chat_by(page, cid):
    return json.loads(page.evaluate(CHAT, cid) or "[]")
# 眼前（上次停的）那段对话：编号和里面的话
def chat_of(page):
    cid = last_chat(page)
    return cid, chat_by(page, cid)
def note_count(page, pattern="点这里重发|没成功"):
    return page.get_by_text(re.compile(pattern)).count()
# 重新打开开封府是新的一页（不回到上回那段对话）：从侧栏的历史对话里点开最近那一段（就是上回说话的那段）
def back_to_last(page):
    page.get_by_role("button", name="打开侧栏").click(); time.sleep(0.6)
    page.locator(".kfs-history button").nth(1).click()   # 头一个是“历史对话”那个标题，后面才是一段一段的对话
    time.sleep(0.8)
# 重新回答他最后那条回话：右键他最后一个气泡叫出长按的菜单（右键也出这个菜单，比长按快），点菜单里的“重新回答”。
# 10 月 13 日夜里起他回话底下那颗“重新回答”拿掉了（她老误触），只剩菜单里这一个。
# 原来那一颗要等他回完、话全蹦完才摆出来，所以先等顶上的“正在输入…”（念语音时是“正在录音…”）收了，和原来点它一样
def retry_last(page, timeout=30000):
    wait_js(page, "!document.querySelector('.kfs-typing')", timeout)
    page.locator(".kfs-chat-rows [data-kfs-bubble='him']").last.click(button="right")
    page.locator(".z-50 button", has_text="重新回答").first.click()
# 长按一个气泡（手指按住不放）
def long_press(page, locator, hold=0.7):
    b = locator.bounding_box()
    x, y = b["x"] + b["width"] / 2, b["y"] + b["height"] / 2
    cdp = page.context.new_cdp_session(page)
    cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": x, "y": y}]})
    time.sleep(hold)
    cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
    cdp.detach()
    time.sleep(0.5)

# 南衙里点了“狐宇宙”以后，翻到狐宇宙那段对话（信匣）：测试用的浏览器不开 WebGL（--disable-3d-apis），
# 案上那一页画不出来，那一层写一句、摆一颗“去信匣”（见 src/desk/DeskPage.jsx），点了关上那一层、翻到那段对话，底下摆着便签纸
def fox_box(page, timeout=60000):
    page.locator(".kfs-desk-box").wait_for(timeout=timeout)
    page.locator(".kfs-desk-box").click()
    page.locator(".kfs-fox-pad").wait_for(timeout=5000)
    time.sleep(0.4)
