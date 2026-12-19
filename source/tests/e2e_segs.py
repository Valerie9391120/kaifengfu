# 对话拆成小段存（见 src/chatSegs.js、src/segStore.js、src/app/useSegsSwitch.js）：真的浏览器、假 Supabase，两台“手机”。
#   没装闹钟的账号：手机进门、跟云端对过一遍以后自己把开关（kfs2:segs）放上；
#   开关开着：新对话直接存成小段，没有整行；账户面板里“量一量对话”只给大小、什么都不写；
#   导进来的三天的旧对话直接切成一天一段；接着说一句只写新的一小段，旧的几段一个字不动；重新回答；
#   手上留着的整行（旧版存下的那种），下一回说话的时候自己搬成小段，画面上的话一句不少；
#   另一台设备登录、同步：拿到的是整段；头一台再说一句，另一台只取最后那一小段；
#   删对话、导出备份（备份里还是整段，小段和开关不往外带）；
#   要退的话：开关写成 "0"，再说一句，这段对话拼回一整行，手机不把开关改回去。
# 先在 source/ 里 npm run build:test，起好假 Supabase（8787）和测试网页（8080，用 tests/serve.py 起），再：python3 tests/e2e_segs.py
import os, json, time, tempfile
from playwright.sync_api import sync_playwright
from mailkit import *

SHOTS = os.environ.get("KFS_SHOTS", "")
errors = []
SYNC = "document.dispatchEvent(new Event('visibilitychange'))"
DAY = 86400000
# 手机本地存档里照前缀数钥匙名（没删的）
LOCALKEYS = """(prefix) => new Promise((res, rej) => { const o = indexedDB.open('kfs-local'); o.onsuccess = () => { const r = o.result.transaction('kv').objectStore('kv').getAll();
  r.onsuccess = () => res(r.result.filter((x) => !x.del && String(x.k).startsWith(prefix)).map((x) => x.k).sort()); r.onerror = () => rej(r.error); }; o.onerror = () => rej(o.error); })"""
# 直接往手机本地的存档里放几条（标成还没传上去的），重开页面以后它当成自己手上的东西
SEED = """(recs) => new Promise((res, rej) => { const o = indexedDB.open('kfs-local'); o.onsuccess = () => { const tx = o.result.transaction('kv', 'readwrite');
  recs.forEach((r) => tx.objectStore('kv').put({ k: r[0], v: r[1], dirty: 1, del: 0 })); tx.oncomplete = () => res(true); tx.onerror = () => rej(tx.error); }; o.onerror = () => rej(o.error); })"""

def egress(reset=False):
    return mock("/__debug/kv-egress" + ("?reset=1" if reset else ""))
def rows():
    return {r["key"]: (r.get("updated_at"), len(r["value"])) for r in mock("/__debug/rows")}
def syncs(page, n, gap=0.7):
    for _ in range(n):
        page.evaluate(SYNC)
        time.sleep(gap)
def segs(page, cid):
    return page.evaluate(LOCALKEYS, "kfs2:cseg:" + cid + ":")
def whole_row(page, cid):
    return page.evaluate(KV, "kfs2:chat:" + cid)
# 这段对话照规矩该是几段：里头的话落在几个日子上（照 UTC 的零点分；测试里的话都短，装不满一段）。
# 不写死成几段：测试要是正好跨着 UTC 的半夜跑，前后两句就落在两天上
def want(page, cid):
    return len({m["ts"] // DAY for m in chat_by(page, cid) if "ts" in m})
def open_chat(page, title):
    page.get_by_role("button", name="打开侧栏").click(); time.sleep(0.6)
    page.locator(".kfs-history button", has_text=title).first.click()
    time.sleep(0.8)
def until(fn, timeout=15, step=0.3):
    t0 = time.time()
    while time.time() - t0 < timeout:
        if fn(): return True
        time.sleep(step)
    return False

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"]) if CHROME else p.chromium.launch(args=["--no-sandbox"])
    mock("/__debug/reset")
    A = browser.new_context(**IPHONE, accept_downloads=True)
    A.add_init_script(STUB)
    pa = A.new_page()
    pa.on("pageerror", lambda e: errors.append(str(e)))
    try:
        first_time(pa)

        # ---------- 开关：没装闹钟，手机进门以后自己放上 ----------
        ok(until(lambda: pa.evaluate(KV, "kfs2:segs") == "1"), "没装闹钟的账号：手机进门、跟云端对过一遍以后，自己把开关放上了")
        time.sleep(2.5)
        chat(pa, "头一句：海边的风")
        chat(pa, "第二句：浪很大")
        time.sleep(2.5)
        cid = last_chat(pa)
        ok(whole_row(pa, cid) is None and len(segs(pa, cid)) == want(pa, cid) >= 1, "开关开着，新开的对话：直接存成小段，没有整行")
        msgs0 = chat_by(pa, cid)
        ok(len(msgs0) == 4 and "海边的风" in msgs0[0]["text"] and "浪很大" in msgs0[2]["text"], "小段接起来：她两句、他两条，次序对")
        n_rows = len(rows())

        # ---------- 量一量对话 ----------
        open_panel(pa)
        run = pa.locator(".kfs-weigh-run")
        run.scroll_into_view_if_needed(); time.sleep(0.3)
        ok(pa.locator(".kfs-weigh-out").count() == 0, "刚打开面板：还没量，底下没有字")
        run.click()
        pa.locator(".kfs-weigh-out").wait_for(timeout=10000)
        out = pa.locator(".kfs-weigh-out").inner_text()
        ok("一共 1 段对话" in out and "最大的那一段：4 条" in out and "哪样占地方：" in out, f"量出来了：几段对话、最大那段几条、哪样占地方（{out.splitlines()[0]}）")
        ok("他的话（拆好的一块块）" in out and "他的原话（又存的一份）" in out and "她的话" in out and "照小段存：切成" in out, "他的话两份、她的话各占多少，照小段存会切成几段，都写着")
        ok("海边" not in out and "浪很大" not in out and "收到" not in out, "量出来的字里没有一句对话的内容")
        if SHOTS:
            pa.locator(".kfs-weigh-out").scroll_into_view_if_needed(); time.sleep(0.3)
            pa.screenshot(path=os.path.join(SHOTS, "segs_weigh.png"))
        ok(len(rows()) == n_rows, "量一量什么都不写：云上一行没多")

        # ---------- 导进来一段三天的旧对话（备份里是整段的样子） ----------
        now = int(time.time() * 1000)
        old_id = "segold1"
        long = "这一天说了很多话，都是编出来凑字数的。" * 200
        # 照眼下这段对话里真的那两条的样子编（她一句、他一条），免得编出来的跟存的样子对不上
        her_t, him_t = msgs0[0], msgs0[1]
        old_msgs = []
        for d in (3, 2, 1):
            for i in range(2):
                at = (now // DAY - d) * DAY + 12 * 3600 * 1000 + i * 120000   # 那一天的正午前后：一天的话不会跨到第二天去
                old_msgs.append({**her_t, "id": f"o{d}_{i}h", "ts": at, "text": f"前{d}天第{i}句：{long}"})
                old_msgs.append({**him_t, "id": f"o{d}_{i}m", "ts": at + 60000})
        index = json.loads(pa.evaluate(KV, "kfs2:index"))
        index2 = [{"id": old_id, "title": "带进来的旧对话", "preview": "旧的", "updatedAt": now - 1000}] + index
        pack = {"app": "kaifengfu", "v": 1, "exportedAt": "2026-12-18T00:00:00.000Z", "data": {
            "kfs2:index": json.dumps(index2, ensure_ascii=False),
            "kfs2:chat:" + old_id: json.dumps(old_msgs, ensure_ascii=False),
        }}
        tmp = tempfile.mkdtemp(prefix="kfs-segs-")
        f = os.path.join(tmp, "带旧对话的备份.json")
        json.dump(pack, open(f, "w", encoding="utf-8"), ensure_ascii=False)
        pa.locator('input[type=file][accept*="json"]').set_input_files(f)
        time.sleep(0.5)
        kite(pa)
        time.sleep(2.5)
        ok(len(segs(pa, old_id)) == 3 and whole_row(pa, old_id) is None, f"导进来的三天的对话：直接切成三段，没有整行（{segs(pa, old_id)}）")
        ok([m["id"] for m in chat_by(pa, old_id)] == [m["id"] for m in old_msgs], "三段接起来：十二条，一条不少，次序没乱")

        # ---------- 在切成小段的对话里接着说 ----------
        open_chat(pa, "带进来的旧对话")
        pa.get_by_text("前3天第0句", exact=False).first.wait_for(timeout=10000)
        ok(pa.get_by_text("前1天第1句", exact=False).count() >= 1, "点开切成小段的对话：头一句、最后一句都在画面上")
        time.sleep(1.5); syncs(pa, 2)
        before = rows()
        chat(pa, "新的一句：今天接着说")
        time.sleep(2.5); syncs(pa, 1)
        after = rows()
        changed = [k for k in after if before.get(k) != after[k]]
        big_before = sorted([v[1] for v in before.values()], reverse=True)[:3]
        ok(len(segs(pa, old_id)) == 4, "今天说的头一句：另起一段（一共四段）")
        ok(min(big_before) > 20000 and max(after[k][1] for k in changed) < 9000 and 1 <= len(changed) <= 8, f"云上变了的那几行都是小的（最大 {max(after[k][1] for k in changed)} 字；旧的三段各三万多字，一个字没动）")
        j = chat_by(pa, old_id)
        ok(len(j) == 14 and "今天接着说" in (j[12].get("text") or "") and j[13]["role"] == "him", "接起来十四条：前十二条、她的新一句、他的回话")
        before = rows()
        chat(pa, "再一句：同一天")
        time.sleep(2.5); syncs(pa, 1)
        after = rows()
        changed = [k for k in after if before.get(k) != after[k]]
        ok(len(segs(pa, old_id)) == want(pa, old_id) and len(segs(pa, old_id)) in (4, 5) and max(after[k][1] for k in changed) < 12000, "接着再说一句：同一天的还在那一段里，只重写最后那一小段")

        # ---------- 重新回答 ----------
        retry_last(pa)
        wait_js(pa, "!document.querySelector('.kfs-typing')", 30000)
        time.sleep(2.5)
        j = chat_by(pa, old_id)
        ok(len(segs(pa, old_id)) == want(pa, old_id) and len(j) == 16 and "同一天" in (j[14].get("text") or "") and len(j[15].get("alts") or []) == 2, "重新回答他最后那条：段数没变、十六条，他最后那条带着两版")

        # ---------- 手上留着的整行（旧版存下的那种）：下一回说话的时候自己搬 ----------
        leg_id = "segleg1"
        leg = []
        for d in (2, 1):
            at = (now // DAY - d) * DAY + 12 * 3600 * 1000
            leg.append({**her_t, "id": f"l{d}h", "ts": at, "text": f"整行里前{d}天的一句"})
            leg.append({**him_t, "id": f"l{d}m", "ts": at + 60000})
        time.sleep(3.0)   # 等它把手上没传完的传完（不然直接放进本地的目录会被它盖回去）
        index = json.loads(pa.evaluate(KV, "kfs2:index"))
        index3 = [{"id": leg_id, "title": "整行的旧对话", "preview": "旧的", "updatedAt": int(time.time() * 1000)}] + index
        pa.evaluate(SEED, [["kfs2:chat:" + leg_id, json.dumps(leg, ensure_ascii=False)], ["kfs2:index", json.dumps(index3, ensure_ascii=False)]])
        pa.reload(); kite(pa); time.sleep(2.5)
        ok(whole_row(pa, leg_id) is not None and segs(pa, leg_id) == [], "手上留着的整行：没人动它，还是整行")
        open_chat(pa, "整行的旧对话")
        pa.get_by_text("整行里前2天的一句", exact=True).first.wait_for(timeout=10000)
        ok(count_text(pa, "整行里前1天的一句") == 1, "整行的对话照样点得开、看得见")
        chat(pa, "第三句：搬家")
        time.sleep(2.5)
        ok(whole_row(pa, leg_id) is None and len(segs(pa, leg_id)) == want(pa, leg_id) >= 3, "整行的那段对话说了一句：搬成小段了（两天的旧话各一段、今天一段），整行撤了")
        j = chat_by(pa, leg_id)
        ok(len(j) == 6 and [m["id"] for m in j[:4]] == ["l2h", "l2m", "l1h", "l1m"] and "搬家" in j[4]["text"], "搬完接起来六条：原来四条在前，新的两条在后")
        ok(count_text(pa, "整行里前2天的一句") == 1 and count_text(pa, "第三句：搬家") == 1, "画面上原来的话、新说的话都在，没有重的")

        # ---------- 关掉重开 ----------
        pa.reload()
        kite(pa)
        open_chat(pa, "带进来的旧对话")
        pa.get_by_text("新的一句：今天接着说", exact=True).first.wait_for(timeout=10000)
        ok(pa.get_by_text("前3天第0句", exact=False).count() >= 1 and count_text(pa, "再一句：同一天") == 1, "关掉重开再点开：从头一句到最后一句都在")

        # ---------- 另一台设备 ----------
        syncs(pa, 2)
        B = browser.new_context(**IPHONE)
        B.add_init_script(STUB)
        pb = B.new_page()
        pb.on("pageerror", lambda e: errors.append(str(e)))
        second_device(pb)
        time.sleep(1.5)
        ok(pb.evaluate(KV, "kfs2:segs") == "1" and all(segs(pb, c) == segs(pa, c) and len(segs(pb, c)) >= 1 and whole_row(pb, c) is None for c in (old_id, cid, leg_id)), "另一台登录：开关在，三段对话拿到的都是小段（跟头一台一样的那几段），没有整行")
        open_chat(pb, "带进来的旧对话")
        pb.get_by_text("新的一句：今天接着说", exact=True).first.wait_for(timeout=10000)
        ok(pb.get_by_text("前3天第0句", exact=False).count() >= 1 and count_text(pb, "再一句：同一天") == 1, "另一台点开：整段都在")
        syncs(pb, 2)
        egress(reset=True)
        chat(pa, "给另一台看的一句")
        time.sleep(2.5); syncs(pa, 1)
        egress(reset=True)
        syncs(pb, 3)
        e = egress(reset=True)
        pb.get_by_text("给另一台看的一句", exact=True).first.wait_for(timeout=10000)
        ok(count_text(pb, "给另一台看的一句") == 1, "头一台说一句，另一台同步：开着的那段对话里跟着出来了（听到的是“这段对话变了”）")
        ok(0 < e["value"] < 30000, f"另一台为这一句取的内容：{e['value']} 字（只有最后那一小段和目录；旧的三段九万多字没再取）")

        # ---------- 另一台往里说一句，头一台也拿得到 ----------
        chat(pb, "另一台说的一句")
        time.sleep(2.5); syncs(pb, 1)
        syncs(pa, 3)
        pa.get_by_text("另一台说的一句", exact=True).first.wait_for(timeout=10000)
        ok(count_text(pa, "另一台说的一句") == 1 and len(segs(pa, old_id)) == want(pa, old_id), "另一台说的一句：头一台同步以后也在，段数照旧对得上")

        # ---------- 导出备份：里头还是整段 ----------
        open_panel(pa)
        exp = pa.get_by_role("button", name="导出备份")
        exp.scroll_into_view_if_needed(); time.sleep(0.3)
        with pa.expect_download(timeout=15000) as dl:
            exp.click()
        data = json.load(open(dl.value.path(), encoding="utf-8")).get("data") or {}
        ok(all("kfs2:chat:" + c in data for c in (old_id, cid, leg_id)) and "另一台说的一句" in data["kfs2:chat:" + old_id] and "海边的风" in data["kfs2:chat:" + cid], "导出的备份：三段对话都照整段在里头")
        ok(not any(k.startswith("kfs2:cseg:") for k in data) and "kfs2:segs" not in data, "备份里没有小段、没有开关（样子跟原来一样，哪一版都读得了）")
        ok(len(json.loads(data["kfs2:chat:" + old_id])) == len(chat_by(pa, old_id)), "备份里那一段的条数跟小段接起来的一样")

        # ---------- 删对话 ----------
        clear = pa.get_by_role("button", name="删掉当前这段对话")
        clear.scroll_into_view_if_needed(); time.sleep(0.3)
        clear.click(); time.sleep(0.3)
        pa.get_by_role("button", name="再点一次，删掉这段对话").click()
        time.sleep(2.5); syncs(pa, 1)
        ok(segs(pa, old_id) == [] and chat_gone(pa, old_id), "删了切成小段的那段对话：小段一段不剩")
        ok(old_id not in [c["id"] for c in json.loads(pa.evaluate(KV, "kfs2:index"))], "目录里也没了")
        syncs(pb, 3)
        time.sleep(1.0)
        ok(chat_gone(pb, old_id) and old_id not in [c["id"] for c in json.loads(pb.evaluate(KV, "kfs2:index"))], "另一台同步以后：那段对话也没了")
        ok(len(segs(pb, cid)) == want(pb, cid) >= 1 and len(chat_by(pb, cid)) == 4 and len(chat_by(pb, leg_id)) == 6, "另外两段对话好好的")

        # ---------- 要退的话：开关写成 "0"，说一句就拼回一整行 ----------
        time.sleep(3.0)
        pa.evaluate(SEED, [["kfs2:segs", "0"]])
        pa.reload(); kite(pa); time.sleep(2.5)
        open_chat(pa, "头一句")
        pa.get_by_text("头一句：海边的风", exact=True).first.wait_for(timeout=10000)
        ok(count_text(pa, "第二句：浪很大") == 1 and segs(pa, cid) != [], "开关写成 0：还没存过的那段对话照样点得开（底下还是小段）")
        chat(pa, "往回搬的一句")
        time.sleep(2.5); syncs(pa, 2)
        back = whole_row(pa, cid)
        ok(back is not None and segs(pa, cid) == [] and "海边的风" in back and "往回搬的一句" in back and len(json.loads(back)) == 6, "开关写成 0，说了一句：这段对话拼回一整行（六条都在），小段撤了")
        ok(pa.evaluate(KV, "kfs2:segs") == "0" and len(segs(pa, leg_id)) >= 3, "手机没把开关改回去；没动过的那段对话还是小段，照样看得见")
        syncs(pb, 3); time.sleep(1.0)
        ok(pb.evaluate(KV, "kfs2:segs") == "0" and whole_row(pb, cid) is not None and segs(pb, cid) == [] and len(chat_by(pb, cid)) == 6, "另一台同步以后：那段对话也是一整行，六条都在")
    except Exception as e:
        ok(False, f"半路出了岔子：{e!r}")
        if SHOTS:
            try: pa.screenshot(path=os.path.join(SHOTS, "segs_fail.png"))
            except Exception: pass
    errs = [e for e in errors if "ResizeObserver" not in e]
    ok(not errs, f"页面没有报错（{errs[:3]}）")
    browser.close()

print(f"\n通过 {count['passed']}  失败 {count['failed']}")
raise SystemExit(1 if count["failed"] else 0)
