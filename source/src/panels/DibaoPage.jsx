import { useEffect, useRef, useState } from "react";
import { Icon } from "../ui/Icon.jsx";
import { safeTopPx } from "../ui/parts.jsx";
import { store } from "../store.js";
import { newId } from "../util.js";
import { dataUrlToPhoto } from "../images.js";
import { DIBAO_ITEM, readItem, packItem, itemKey, textKey, origKey, picKey, keepItem, unkeepItem, readRd, deskOf, dayOf, safeUrl } from "../dibao.js";

/* global __KFS_DIBAO__ */
// 邸报那一层（南衙里那一行；见 ../dibao.js、开发说明“邸报”那几节）。
// 那一页是她做的札子（static/dibao/，build.mjs 拼成一个 HTML），照秘戏钱匣的办法装在一个隔开的框里：
// sandbox 只给 allow-scripts，来路是 null，碰不到开封府的网页、存档；暗号放在框的名字里带进去，两头只认带暗号的那几句。
// 这一头管存档：
//   - 框说 hello：把桌上这几册（这三天的）、只在收藏里的几册连字带图递进去（setup）；闹钟存的原图（pic: "raw"）头一回递之前压一遍存回去；
//   - keep：她收藏、不留了（记成她收的）；
//   - pos：读到哪儿（攒一会儿再写，关上的时候没写的写掉）；done 是读到出处那一折了，去掉；
//   - open：去看原文（框里开不了新窗口，这边照存档里那一份的网址开）；
//   - back：回去（同图画院，回到侧栏）。
// 云端拉下来别处改了的小抄（他收的、另一台设备上收的）：把收藏记号递进去（keeps）。
export const DIBAO_URL = typeof __KFS_DIBAO__ !== "undefined" ? __KFS_DIBAO__ : "./assets/dibao.html";
const PIC_SIDE = 1280; // 原图压到多大
const POS_WAIT = 1500; // 读到哪儿攒多久再写
const WAIT_MS = 15000;
const BG = "#e8e5e4"; // 那一页外面那张纸的颜色（static/dibao/page.html 的 --bg）
const INK = "#443f62";
const SONG = '"Songti SC", "STSong", "Noto Serif SC", "Source Han Serif SC", serif';
const NOTE = { slow: "邸报还在路上，网有点慢……", gone: "邸报这一页取不到了：把开封府从后台划掉、重新打开再试。" };

// 量一个长度（写成 CSS 的样子）在开封府这头是多少像素（同 qx/QxPage.jsx）
function px(css) {
  try {
    const d = document.createElement("div");
    d.style.cssText = `position:fixed;top:0;left:0;width:1px;height:${css};visibility:hidden;pointer-events:none`;
    document.body.appendChild(d);
    const h = d.getBoundingClientRect().height || 0;
    d.remove();
    return h;
  } catch (e) {
    return 0;
  }
}

// 存档里所有的邸报（小抄）
export const listDibao = () => store.keys(DIBAO_ITEM).map((k) => readItem(store.peek(k))).filter(Boolean);

// 一份的图：闹钟存的是原图（它没有画布，压不了），头一回在手机上打开的时候压一遍、存回去
async function picOf(it) {
  if (!it.pic) return "";
  const raw = store.peek(picKey(it.id));
  if (!raw || typeof raw !== "string" || !raw.startsWith("data:image/")) return "";
  if (it.pic !== "raw") return raw;
  try {
    const small = await dataUrlToPhoto(raw, PIC_SIDE);
    const cur = readItem(store.peek(itemKey(it.id)));
    if (cur && store.peek(picKey(it.id)) === raw) {
      await store.set(picKey(it.id), small);
      await store.set(itemKey(it.id), packItem({ ...cur, pic: 1 }));
    }
    return small;
  } catch (e) {
    return raw;
  }
}
// 递进框里的一份：小抄加上译文、原文、图
async function wire(it) {
  const zh = store.peek(textKey(it.id)) || it.gist || "";
  const orig = it.lang === "zh" ? "" : store.peek(origKey(it.id)) || "";
  const { gist, ...rest } = it;
  return { ...rest, zh: String(zh), orig: String(orig), pic: await picOf(it) };
}

export function DibaoPage({ now, onBack }) {
  const frame = useRef(null);
  const token = useRef(newId() + newId());
  const [state, setState] = useState("loading"); // loading / slow / live / gone
  const latest = useRef(null);
  latest.current = { onBack };

  useEffect(() => {
    let gone = false;
    let hello = false;
    let books = null;
    const pending = new Map(); // 读到哪儿，还没写的：编号 → rd（null 是读完了）
    let timer = 0;
    const post = (m) => {
      try {
        const w = frame.current && frame.current.contentWindow;
        if (w) w.postMessage({ ...m, tk: token.current }, "*"); // 框是隔开的，来路是 null，只能写 *；带着暗号，那一页只认带暗号的
      } catch (e) {}
    };
    const setup = (withBooks) => post({ db: "setup", safeT: safeTopPx(), safeB: px("var(--kfs-sab)"), ...(withBooks && books ? { books } : {}) });
    const today = dayOf(now ? new Date(now).getTime() : Date.now());
    (async () => {
      const { desk, kept } = deskOf(listDibao(), today);
      const b = { desk: [], kept: [] };
      for (const it of desk) b.desk.push(await wire(it));
      for (const it of kept) b.kept.push(await wire(it));
      if (gone) return;
      books = b;
      if (hello) setup(true);
    })();

    // 一份的小抄改一下写回去（这会儿存档里是什么就在它上头改）
    const edit = async (id, f) => {
      const cur = readItem(store.peek(itemKey(id)));
      if (!cur) return;
      await store.set(itemKey(id), packItem(f(cur)));
    };
    const flush = () => {
      clearTimeout(timer);
      timer = 0;
      for (const [id, rd] of pending)
        edit(id, (cur) => {
          if (rd) return { ...cur, rd };
          const { rd: _, ...rest } = cur;
          return rest;
        });
      pending.clear();
    };
    const onMsg = (e) => {
      const f = frame.current;
      const m = e.data || {};
      if (!f || e.source !== f.contentWindow || m.tk !== token.current) return;
      const id = typeof m.id === "string" ? m.id : "";
      if (m.db === "hello") {
        hello = true;
        if (books) setup(true);
      } else if (m.db === "ready") setState("live");
      else if (m.db === "keep" && id) edit(id, (cur) => (m.on ? keepItem(cur, "her", Date.now()) : unkeepItem(cur)));
      else if (m.db === "pos" && id) {
        const rd = m.done ? null : readRd(m);
        if (!m.done && !rd) return;
        pending.set(id, rd);
        clearTimeout(timer);
        timer = setTimeout(flush, POS_WAIT);
      } else if (m.db === "open" && id) {
        const it = readItem(store.peek(itemKey(id)));
        if (it && safeUrl(it.url)) window.open(it.url, "_blank", "noopener,noreferrer");
      } else if (m.db === "back") latest.current.onBack();
    };
    window.addEventListener("message", onMsg);
    const onResize = () => setup(false);
    window.addEventListener("resize", onResize);
    // 云端拉下来别处改了的小抄：收藏记号递进去
    const unsub = store.subscribe((keys) => {
      const ids = (keys || []).filter((k) => typeof k === "string" && k.startsWith(DIBAO_ITEM)).map((k) => k.slice(DIBAO_ITEM.length));
      if (!ids.length) return;
      const map = {};
      for (const i of ids) {
        const it = readItem(store.peek(itemKey(i)));
        map[i] = it && it.keep ? it.keep : null;
      }
      post({ db: "keeps", map });
    });
    // 网页底色换成那一页的纸色（底下空一条的手机，系统画的那条取网页底色；同秘戏钱匣）
    const r = document.documentElement,
      b = document.body;
    const was = [r.style.backgroundColor, b.style.backgroundColor];
    r.style.backgroundColor = b.style.backgroundColor = BG;
    return () => {
      gone = true;
      flush();
      window.removeEventListener("message", onMsg);
      window.removeEventListener("resize", onResize);
      unsub();
      r.style.backgroundColor = was[0];
      b.style.backgroundColor = was[1];
    };
  }, []);

  // 十五秒还没起来：问一声那一页还在不在（同秘戏钱匣）
  useEffect(() => {
    let gone = false;
    const t = setTimeout(() => {
      fetch(DIBAO_URL, { method: "HEAD", cache: "no-store" })
        .then((r) => r.status)
        .catch(() => 0)
        .then((code) => {
          if (!gone) setState((s) => (s === "loading" ? (code === 404 ? "gone" : "slow") : s));
        });
    }, WAIT_MS);
    return () => {
      gone = true;
      clearTimeout(t);
    };
  }, []);

  return (
    <div className="kfs-dibao kfs-fade absolute inset-0" style={{ zIndex: 60, background: BG }}>
      {state !== "gone" && (
        <iframe
          ref={frame}
          src={DIBAO_URL}
          name={token.current}
          sandbox="allow-scripts"
          title="邸报"
          style={{ position: "absolute", top: 0, left: 0, width: "100%", height: "100%", border: 0, display: "block", background: BG }}
        />
      )}
      {NOTE[state] && (
        <div className="kfs-dibao-note absolute inset-x-0 text-center" style={{ top: "44%", padding: "0 36px", color: INK, fontFamily: SONG, fontSize: 15, letterSpacing: "0.08em", lineHeight: 1.8, pointerEvents: "none" }}>
          {NOTE[state]}
        </div>
      )}
      {/* 那一页起来以前（或者起不来）：左上角先摆一个回去的箭头，起来了用它自己的 */}
      {state !== "live" && (
        <button
          onClick={() => latest.current.onBack()}
          aria-label="回去"
          className="kfs-dibao-back kfs-tap absolute"
          style={{ top: "calc(env(safe-area-inset-top) + 10px)", left: "calc(env(safe-area-inset-left) + 10px)", width: 40, height: 40, display: "grid", placeItems: "center", color: INK, background: "none", border: 0 }}
        >
          <Icon name="chevL" size={20} />
        </button>
      )}
    </div>
  );
}
