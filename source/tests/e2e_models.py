# 选择模型那张面板（2026 年 12 月 8 日）：官方眼下能用的型号全列上，照名字收进四个小文件夹（Fable、Opus、Sonnet、Haiku）。
#   一进来只打开在用的那个型号所在的文件夹；点文件夹那一行开合，各管各的；收着的文件夹里有在用的，那一行右边写着它的名字。
#   点一个型号：存下、面板收起、下一句就照它寄；单子外的型号在最底下自己填，填了以后哪个文件夹都不开。
#   单子上是哪十四个、价钱屋子怎么认，见 models.test.mjs。
# 真的浏览器、假 Supabase。账号是编的。
# 先在 source/ 里 npm run build:test，起好两个服务（见开发说明），再：python3 tests/e2e_models.py
import json, os, re, time
from playwright.sync_api import sync_playwright
from mailkit import *

errors = []
SHOTS = os.environ.get("KFS_SHOTS", "")     # 给了目录就顺手拍几张
def shot(page, name):
    if SHOTS:
        os.makedirs(SHOTS, exist_ok=True)
        page.screenshot(path=os.path.join(SHOTS, name + ".png"))
FOLDERS = """() => [...document.querySelectorAll('.kfs-model-folder')].map((f) => { const head = f.querySelector('.kfs-model-line'); const u = f.querySelector('.kfs-model-using');
  return { line: f.dataset.line, open: f.dataset.open === '1', head: head.textContent, label: head.getAttribute('aria-label'), exp: head.getAttribute('aria-expanded'), using: u ? u.textContent : '',
    rows: [...f.querySelectorAll('.kfs-model-row')].map((r) => ({ id: r.dataset.model, name: r.firstElementChild.children[0].textContent, note: r.firstElementChild.children[1].textContent, on: r.children.length > 1,
      glass: (() => { const c = getComputedStyle(r); return (c.backdropFilter && c.backdropFilter !== 'none') || (c.webkitBackdropFilter && c.webkitBackdropFilter !== 'none') ? 1 : 0; })() })) }; })"""
def model(page): return json.loads(page.evaluate(KV, "kfs2:settings") or "{}").get("model")
def open_sheet(page, label):
    page.evaluate("document.activeElement && document.activeElement.blur()")   # 打字的时候模型那个按钮收着：先让键盘收下去
    page.get_by_role("button", name=re.compile("^" + re.escape(label))).click()
    page.get_by_text("选择模型", exact=True).wait_for(timeout=5000); page.wait_for_timeout(500)
def gone(page): return wait_mock(lambda: page.get_by_text("选择模型", exact=True).count() == 0, 5)
def line(page, key): return page.locator('.kfs-model-folder[data-line="%s"] .kfs-model-line' % key)


def run(browser):
    ctx = browser.new_context(**IPHONE)
    ctx.add_init_script(STUB)
    pa = ctx.new_page()
    pa.on("pageerror", lambda e: errors.append(str(e)))
    mock("/__debug/reset")
    first_time(pa)

    # ================= 一进来 =================
    open_sheet(pa, "Sonnet 4.6")
    fs = pa.evaluate(FOLDERS)
    ok([f["line"] for f in fs] == ["fable", "opus", "sonnet", "haiku"] and [f["head"] for f in fs] == ["Fable3", "Opus6", "Sonnet3", "Haiku2"], f"四个小文件夹：Fable、Opus、Sonnet、Haiku，名字后头跟着里面有几个（{[f['head'] for f in fs]}）")
    ok([f["open"] for f in fs] == [False, False, True, False] and [f["exp"] for f in fs] == ["false", "false", "true", "false"] and all(not f["rows"] for f in fs if not f["open"]),
       "一进来只打开在用的那个型号（Sonnet 4.6）所在的文件夹，别的收着、里面的行不画")
    son = fs[2]["rows"]
    ok([r["name"] for r in son] == ["Sonnet 5.5", "Sonnet 5", "Sonnet 4.6"] and [r["on"] for r in son] == [False, False, True] and [r["id"] for r in son] == ["claude-sonnet-5-5", "claude-sonnet-5", "claude-sonnet-4-6"] and all(r["note"] for r in son),
       f"Sonnet 里三个，新的在上，在用的那一行打着勾，各有一句小字（{[(r['name'], r['note']) for r in son]}）")
    ok(all(r["glass"] == 0 for r in son) and fs[2]["using"] == "", "一行一行没有毛玻璃；开着的文件夹那一行右边不重复写在用的名字")
    shot(pa, "models_1_default")

    # ================= 开合：各管各的 =================
    line(pa, "opus").click(); pa.wait_for_timeout(300)
    fs = pa.evaluate(FOLDERS)
    ok([f["open"] for f in fs] == [False, True, True, False] and [r["name"] for r in fs[1]["rows"]] == ["Opus 5.5", "Opus 5", "Opus 4.8", "Opus 4.7", "Opus 4.6", "Opus 4.5"] and not any(r["on"] for r in fs[1]["rows"]),
       "点 Opus 那一行：它打开（六个，新的在上，都没打勾），Sonnet 还开着")
    ok("2027 年 1 月 22 日停用" in fs[1]["rows"][5]["note"], f"快停用的 Opus 4.5 那一行小字里写着哪天停（{fs[1]['rows'][5]['note']}）")
    shot(pa, "models_2_opus")
    line(pa, "sonnet").click(); pa.wait_for_timeout(300)
    fs = pa.evaluate(FOLDERS)
    ok([f["open"] for f in fs] == [False, True, False, False] and fs[2]["using"] == "Sonnet 4.6" and "在用 Sonnet 4.6" in fs[2]["label"] and [f["using"] for f in fs if f["line"] != "sonnet"] == ["", "", ""],
       f"把 Sonnet 收起来：那一行右边写着在用的是哪个（念出来也带着），别的文件夹没有（{fs[2]['label']}）")
    line(pa, "fable").click(); line(pa, "haiku").click(); pa.wait_for_timeout(300)
    fs = pa.evaluate(FOLDERS)
    ok([r["name"] for r in fs[0]["rows"]] == ["Fable 5.2", "Fable 5.1", "Fable 5"] and [r["name"] for r in fs[3]["rows"]] == ["Haiku 5.5", "Haiku 4.5"] and sum(len(f["rows"]) for f in fs) == 11,
       "Fable 三个、Haiku 两个；四个文件夹加起来十四个型号")
    shot(pa, "models_3_more")

    # ================= 点一个：存下、收起、照它寄 =================
    pa.locator('.kfs-model-row[data-model="claude-opus-5-5"]').click()
    ok(gone(pa) and model(pa) == "claude-opus-5-5", "点 Opus 5.5：面板收起，设置里存的是它")
    before = len(calls())
    say(pa, "换了个你")
    ok(wait_mock(lambda: len(calls()) > before, 20) and calls()[-1]["body"]["model"] == "claude-opus-5-5", "下一句照 Opus 5.5 寄出去")
    pa.get_by_text("第二条").last.wait_for(timeout=15000); time.sleep(1.2)
    open_sheet(pa, "Opus 5.5")
    fs = pa.evaluate(FOLDERS)
    ok([f["open"] for f in fs] == [False, True, False, False] and [r["on"] for r in fs[1]["rows"]] == [True, False, False, False, False, False] and [f["using"] for f in fs] == ["", "", "", ""],
       "再点开：只开着 Opus（在用的在那儿），勾打在 Opus 5.5 上；上回开过哪些不记")

    # ================= 型号名一个是另一个开头的：点哪个是哪个 =================
    pick_model(pa, "Opus 5")
    ok(gone(pa) and model(pa) == "claude-opus-5", "点 Opus 5：存的是 claude-opus-5，不是 5.5")
    open_sheet(pa, "Opus 5")
    fs = pa.evaluate(FOLDERS)
    ok([r["on"] for r in fs[1]["rows"]] == [False, True, False, False, False, False], "勾打在 Opus 5 上，Opus 5.5 那一行没有")
    pick_model(pa, "Haiku 5.5")
    ok(gone(pa) and model(pa) == "claude-haiku-5-5", "换到别的文件夹里的（Haiku 5.5）：先点开那个文件夹再点它")

    # ================= 单子外的型号：自己填 =================
    open_sheet(pa, "Haiku 5.5")
    pa.locator(".kfs-sheet-box input.kfs-field").fill("claude-new-9")
    pa.get_by_role("button", name="用这个").click()
    ok(gone(pa) and model(pa) == "claude-new-9", "最底下自己填一个单子外的型号：照填的存")
    open_sheet(pa, "claude-new-9")
    fs = pa.evaluate(FOLDERS)
    ok(not any(f["open"] for f in fs) and not any(f["using"] for f in fs) and pa.locator(".kfs-sheet-box input.kfs-field").input_value() == "claude-new-9",
       "再点开：哪个文件夹都不开、都不写在用，填的那个型号还在那一格里")
    shot(pa, "models_4_custom")
    pick_model(pa, "Sonnet 4.6")
    ok(gone(pa) and model(pa) == "claude-sonnet-4-6", "换回 Sonnet 4.6")
    ctx.close()


if __name__ == "__main__":
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"]) if CHROME else p.chromium.launch(args=["--no-sandbox"])
        try:
            run(browser)
        finally:
            browser.close()
    print("页面报错：" + "\n".join(errors) if errors else "页面没有报错")
    print(f"\n通过 {count['passed']}  失败 {count['failed']}")
    raise SystemExit(1 if count["failed"] or errors else 0)
