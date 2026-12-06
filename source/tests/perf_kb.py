# 量一量：对话长短不同的时候，键盘升降、打字、表情包面板各花多少工夫（脚本 / 算样式 / 排版 / 总共）。
# 不是 e2e（不判对错，只报数），改键盘、聊天记录那一列、输入框这几处之前之后各跑一回，拿数说话。
# 先在 source/ 里 npm run build:test，起好两个服务（同 e2e），再：
#   python3 tests/perf_kb.py 20 700        # 20 个来回、700 个来回各量一遍（700 个来回是两千行上下）
# 环境变量：THROTTLE=4（CPU 放慢几倍，装手机）；STEPS=12（键盘升降一路报几回；iOS 多半只在末尾报一两回，用 2）；
#           SEED_KB=405（装作这台手机早量过键盘多高，日常就是这样）；SAB=34（装作屏幕底下有横条，iPhone 就是这样）；KFS_BASE 换一个网址可以量别的版本（比如另起一份旧版）
import json, sys, time, os
from playwright.sync_api import sync_playwright
from mailkit import *

SEED = """(recs) => new Promise((res, rej) => { const o = indexedDB.open('kfs-local'); o.onsuccess = () => { const tx = o.result.transaction('kv', 'readwrite');
  recs.forEach((r) => tx.objectStore('kv').put({ k: r[0], v: r[1], dirty: 1, del: 0 })); tx.oncomplete = () => res(true); tx.onerror = () => rej(tx.error); }; o.onerror = () => rej(o.error); })"""
KB = """(() => {
  if (window.top !== window) return;
  const fake = new EventTarget();
  let h = null, top = 0;
  Object.defineProperty(fake, 'height', { get: () => (h == null ? window.innerHeight : h) });
  Object.defineProperty(fake, 'width', { get: () => window.innerWidth });
  Object.defineProperty(fake, 'offsetTop', { get: () => top });
  Object.defineProperty(fake, 'offsetLeft', { get: () => 0 });
  Object.defineProperty(fake, 'scale', { get: () => 1 });
  window.__kfsKeyboard = (height, offsetTop) => { h = height; top = offsetTop || 0; fake.dispatchEvent(new Event('resize')); fake.dispatchEvent(new Event('scroll')); };
  Object.defineProperty(window, 'visualViewport', { get: () => fake, configurable: true });
})();"""

def old_chat(tag, turns):
    rows, t = [], int(time.time() * 1000) - turns * 2 * 60000 - 3600000
    for i in range(turns):
        t += 60000
        rows.append({"id": f"{tag}{i}h", "role": "her", "ts": t, "text": f"{tag}旧话第{i}问" + "问" * (10 + i % 40)})
        t += 60000
        raw = f"{tag}旧话第{i}答" + "答" * (30 + (i * 7) % 160)
        rows.append({"id": f"{tag}{i}m", "role": "him", "ts": t, "raw": raw, "items": [{"type": "text", "text": raw}], "thinking": "（旧心声）"})
    return rows

def plant(page, cid, rows, title):
    page.wait_for_timeout(3000)
    index = json.loads(page.evaluate(KV, "kfs2:index") or "[]")
    index = [{"id": cid, "title": title, "preview": "旧的", "updatedAt": int(time.time() * 1000)}] + [c for c in index if c["id"] != cid]
    page.evaluate(SEED, [["kfs2:chat:" + cid, json.dumps(rows, ensure_ascii=False)], ["kfs2:index", json.dumps(index, ensure_ascii=False)], ["kfs2:lastChat", cid]])
    page.reload(); kite(page); page.wait_for_timeout(800)
    back_to_last(page)
    page.wait_for_timeout(1500)

KEYS = ["ScriptDuration", "RecalcStyleDuration", "LayoutDuration", "TaskDuration"]
def metrics(cdp):
    m = {x["name"]: x["value"] for x in cdp.send("Performance.getMetrics")["metrics"]}
    return {k: m[k] for k in KEYS} | {"Nodes": m.get("Nodes", 0)}
def delta(a, b): return {k: round((b[k] - a[k]) * 1000) for k in KEYS}
FRAME = "() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))"

def run(turns, throttle):
    out = {}
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"]) if CHROME else p.chromium.launch(args=["--no-sandbox"])
        mock("/__debug/reset")
        ctx = browser.new_context(**IPHONE)
        ctx.add_init_script(STUB); ctx.add_init_script(KB)
        if os.environ.get('SEED_KB'): ctx.add_init_script("try { localStorage.setItem('kfs-kb-px', '" + os.environ['SEED_KB'] + "'); } catch (e) {}")
        page = ctx.new_page()
        # SAB=34：装作屏幕底下有那根横条（iPhone 上 env(safe-area-inset-bottom) 是 34，这边默认是 0）。
        # 不装的话，“键盘一开横条不用让了”那一下 --kfs-sab 从 0 翻到 0，等于没翻，量不出来
        sab = int(os.environ.get("SAB", "0"))
        if sab:
            ctx.new_cdp_session(page).send("Emulation.setSafeAreaInsetsOverride", {"insets": {"bottom": sab}})
        errs = []
        page.on("pageerror", lambda e: errs.append(str(e)))
        first_time(page)
        plant(page, "perf" + str(turns), old_chat("p", turns), "长对话")
        cdp = ctx.new_cdp_session(page)
        cdp.send("Performance.enable")
        if throttle > 1: cdp.send("Emulation.setCPUThrottlingRate", {"rate": throttle})
        out["rows"] = page.evaluate("document.querySelectorAll('.kfs-chat-rows > *').length")
        out["sab"] = page.evaluate("(() => { const d = document.createElement('div'); d.style.cssText = 'position:fixed;height:var(--kfs-sab)'; document.body.appendChild(d); const h = d.getBoundingClientRect().height; d.remove(); return h; })()")
        out["dom"] = page.evaluate("document.querySelectorAll('*').length")
        ta = "document.querySelector('.kfs-composer textarea')"
        # 甲：键盘升起（点进输入框，可视区分 12 步变矮到 447）
        a = metrics(cdp)
        page.evaluate(ta + ".focus()"); page.evaluate(FRAME)
        S = int(os.environ.get('STEPS', '12'))
        for i in range(1, S + 1):
            page.evaluate("(h) => window.__kfsKeyboard(h, 0)", round(852 - (852 - 447) * i / S)); page.evaluate(FRAME)
        page.wait_for_timeout(250)
        b = metrics(cdp); out["kb_open"] = delta(a, b)
        # 乙：打十个字
        a = metrics(cdp)
        page.keyboard.type("abcdefghij", delay=20); page.evaluate(FRAME)
        b = metrics(cdp); out["type10"] = delta(a, b)
        page.evaluate("(() => { const t = " + ta + "; const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set; set.call(t, ''); t.dispatchEvent(new Event('input', { bubbles: true })); })()")
        page.evaluate(FRAME)
        # 丙：键盘落下（失焦，可视区分 12 步变回去）
        a = metrics(cdp)
        page.evaluate("document.activeElement && document.activeElement.blur()"); page.evaluate(FRAME)
        for i in range(1, S + 1):
            h = round(447 + (852 - 447) * i / S)
            page.evaluate("(h) => window.__kfsKeyboard(h, 0)", None if i == S else h); page.evaluate(FRAME)
        page.wait_for_timeout(200)
        b = metrics(cdp); out["kb_close"] = delta(a, b)
        # 丁：表情包面板开、合（她说不卡的那个）
        a = metrics(cdp)
        page.evaluate("document.querySelector('.kfs-composer button[aria-label=\"表情包\"]').click()"); page.evaluate(FRAME); page.wait_for_timeout(300)
        b = metrics(cdp); out["meme_open"] = delta(a, b)
        a = metrics(cdp)
        page.evaluate("document.querySelector('.kfs-composer button[aria-label=\"表情包\"]').click()"); page.evaluate(FRAME); page.wait_for_timeout(300)
        b = metrics(cdp); out["meme_close"] = delta(a, b)
        out["errs"] = errs[:2]
        browser.close()
    return out

if __name__ == "__main__":
    throttle = int(os.environ.get("THROTTLE", "4"))
    for turns in [int(x) for x in sys.argv[1:]] or [20, 700]:
        r = run(turns, throttle)
        print(f"\n== {turns} 个来回：{r['rows']} 行，页面上 {r['dom']} 个元素，底下横条让 {r['sab']:g}（CPU 放慢 {throttle} 倍；单位毫秒）")
        for k in ("kb_open", "type10", "kb_close", "meme_open", "meme_close"):
            d = r[k]; print(f"  {k:10s} 脚本 {d['ScriptDuration']:5d}  算样式 {d['RecalcStyleDuration']:5d}  排版 {d['LayoutDuration']:5d}  总 {d['TaskDuration']:5d}")
        if r["errs"]: print("  页面报错：", r["errs"])
