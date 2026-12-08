import { useEffect, useMemo, useRef, useState } from "react";
import { BackBtn } from "../ui/BackBtn.jsx";
import { SERIF, T, glass, fill, HAIRLINE } from "../ui/style.js";
import { Icon } from "../ui/Icon.jsx";
import { useLongPress } from "../ui/press.js";
import { useSlideIn } from "../ui/enter.js";
import { fmtChars } from "../util.js";
import { FILTERS, NAME_MAX, byMonth, cleanName, dayOf, filterBy, kindLine, monthName, pad2, showName } from "../chongwen.js";
import { BOX as TITLE_BOX, PATH as TITLE_PATH } from "../ui/art/chongwenTitle.js";
import { useBookRows } from "./BookRows.jsx";
import { REVEAL, REVEAL_ARMED } from "../avatarBook.js";

// 崇文院（见 chongwen.js、开发说明“崇文院”那一节）：他写的文档、做的网页都收在这儿。
// 摆法是她挑的：两样混在一起照时间排（新的在上），顶上“全部／文书／网页”三颗能筛。
// 点一份：文书进聊天里那张阅读页，网页全屏打开（都是 App 里现成的）；
// 长按一份：“改名字”、“删掉这份”（点一下变“再点一次”，再点才删；点别处算了），同图画院。
// 左滑一份（12 月 7 日添的，同头像册）：那一行右边让开一截，露出垃圾桶；点垃圾桶变成“再点一次删掉”，再点才删。
//   往右滑回去、点别处、去滑另一行都收回去。手指怎么算划、开着的是哪一行、点过一次没有，用的就是头像册那一套
//   （BookRows.jsx 的 useBookRows），这里只画自己的行。有一行开着的时候点行只是收回去，不点开。
// entries 收着的那几份（新的在前）；onOpen(e) 点开；onRemove(id) 删；onRename(id, 名字) 改名字（写空了回到他起的那个）
//
// 样子（2026 年 12 月 7、8 日照她和恩师的概念图改的，见开发说明“崇文院美化”那一节）：
//   颜色跟着主题走（input.css 的 .kfs-cw）：纸、字、线都用主题的；右上角一枝牡丹，一个主题一身
//   （恩师画的一枝，tools/make_chongwen_art.py 照主题重新上的色；黑夜那一身是“透光”的蓝白）。
//   左上角“崇文院”三个大字，同侧栏“開封府”一款刻本体，烤成一条路径（ui/art/chongwenTitle.js）。
//   筛选是一排字（份数补成两位），选中的底下一道线；清单照月份分段（汉字月份、年份、一道细线、这个月几份）；
//   一行一份，不带卡片，只有发丝线（每个月最后一行底下不画）：序号、图标、名字和一行小字、最右日期。数字都用斜体（Cormorant Garamond 里截的那几个字）。
//   她划掉的：花上的方格和圆、右边的竖线和星星、月份线末尾的星星；三个大字底下的短线、每个月最后一行底下的线；玉兰不要，都是牡丹。
//   整页没有毛玻璃（长按菜单、改名字那两张小的除外）。进来的那一下自己一帧一帧写（useSlideIn），不用 CSS 的入场动画。
/* global __KFS_CHONGWEN_ASSETS__ */
const ASSETS = typeof __KFS_CHONGWEN_ASSETS__ !== "undefined" ? __KFS_CHONGWEN_ASSETS__ : { peony: {}, num: "" };
// 图的地址写进 CSS 变量给样式表用：得写成完整的地址——变量里的相对地址，有的浏览器照“用它的那张样式表”在哪儿来算（那就找到 assets/assets/ 去了）
const cssUrl = (u) => (u && typeof document !== "undefined" ? `url("${new URL(u, document.baseURI).href}")` : "none");
// 四个主题四身牡丹的地址：--cw-peony-qinglv、-dingxiang、-baizhou、-heiye（input.css 照主题挑一个）
const PEONY_VARS = Object.fromEntries(["qinglv", "dingxiang", "baizhou", "heiye"].map((t) => [`--cw-peony-${t}`, cssUrl((ASSETS.peony || {})[t])]));
// 斜体数字那款字：头一回点进这一页才挂上（样式见 input.css 的 .kfs-cw-num）
let faced = false;
function ensureFace() {
  if (faced || typeof document === "undefined" || !ASSETS.num) return;
  faced = true;
  const st = document.createElement("style");
  st.setAttribute("data-kfs-cw-face", "");
  st.textContent = `@font-face{font-family:"KFS CwNum";src:url("${ASSETS.num}") format("woff");font-style:italic;font-weight:500;font-display:swap}`;
  document.head.appendChild(st);
}

const MENU_DEAF = 450; // 菜单刚冒出来这么久以内不认点（手指松开那一下浏览器会补一下点击，别落在菜单上）
const MENU_H = 112;
// 菜单摆在哪儿：那一行底下放得下就摆底下，放不下摆上面
function menuTop(rect) {
  const vh = typeof window !== "undefined" ? window.innerHeight : 844;
  if (rect.bottom + 8 + MENU_H <= vh - 12) return rect.bottom + 8;
  return Math.max(60, rect.top - MENU_H - 8);
}

const EASE = "cubic-bezier(.2,.8,.2,1)";

function Row({ e, no, last, rows, hadOpen, onOpen, onLong }) {
  const lp = useLongPress((rect) => {
    rows.shut();
    onLong(e, rect);
  });
  const name = showName(e);
  const dragging = !!(rows.drag && rows.drag.id === e.id);
  const isOpen = rows.open === e.id;
  const isArmed = isOpen && rows.armed === e.id;
  const reveal = dragging ? rows.drag.reveal : isOpen ? (isArmed ? REVEAL_ARMED : REVEAL) : 0;
  const shown = Math.min(1, reveal / REVEAL); // 垃圾桶露出来几成
  const move = dragging ? "none" : `.22s ${EASE}`;
  return (
    <div className="kfs-cw-item" data-open={isOpen ? "1" : undefined} onClickCapture={rows.swallow} style={{ position: "relative" }}>
      {/* 垃圾桶：垫在那一行右边让出来的那一截里，没让开的时候是透明的、点不着。
          带着 kfs-avbook-bin 这个名字：useBookRows 里“点别处收回去”认的是它（点垃圾桶不算点别处） */}
      <button
        onClick={() => {
          if (!isOpen) return;
          if (isArmed) {
            rows.shut();
            rows.onDrop(e.id);
          } else rows.setArmed(e.id);
        }}
        tabIndex={isOpen ? 0 : -1}
        aria-hidden={isOpen ? undefined : "true"}
        aria-label={isArmed ? undefined : `删掉：${name}`}
        className="kfs-avbook-bin kfs-cw-bin flex items-center justify-center"
        style={{
          position: "absolute",
          right: 0,
          top: "50%",
          height: 44,
          width: isArmed ? REVEAL_ARMED - 12 : 44,
          marginTop: -22,
          borderRadius: 13,
          background: T.red2,
          color: "#fff",
          fontSize: 12.5,
          whiteSpace: "nowrap",
          overflow: "hidden",
          opacity: shown,
          transform: `scale(${0.5 + 0.5 * shown})`,
          transition: dragging ? "none" : `opacity ${move}, transform ${move}, width ${move}`,
          pointerEvents: isOpen ? "auto" : "none",
          boxShadow: "0 6px 14px rgba(var(--k-red-2),0.28)",
        }}
      >
        {isArmed ? "再点一次删掉" : <Icon name="trash" size={18} />}
      </button>
      {/* 让开是那一行从右边收窄（改的是右边距），不是整行往左挪：左边的图标和名字一直看得见（同头像册） */}
      <div
        onPointerDown={(ev) => rows.onDown(ev, e)}
        onPointerMove={rows.onMove}
        onPointerUp={rows.onUp}
        onPointerCancel={rows.onUp}
        style={{ position: "relative", marginRight: reveal, transition: dragging ? "none" : `margin-right ${move}`, touchAction: "pan-y", userSelect: "none", WebkitUserSelect: "none" }}
      >
        <button
          {...lp}
          onClick={() => {
            // 手指落下的时候有一行开着：这一下只是收回去（useBookRows 里收），不点开。
            // 不能在这里看 rows.open：收回去的那一下排在这一下前头，到这儿已经是收了的
            if (hadOpen.current) return;
            onOpen(e);
          }}
          aria-label={`${e.kind === "page" ? "网页" : "文书"} ${name}`}
          data-cw={e.id}
          className="kfs-cw-row kfs-tap w-full flex items-center text-left"
          style={{ padding: "9px 0 10px", borderBottom: `1px solid ${last ? "transparent" : "var(--cw-hair)"}`, color: "var(--cw-ink)", WebkitTouchCallout: "none" }}
        >
          <span className="kfs-cw-no kfs-cw-num flex-shrink-0" style={{ width: 36, fontSize: 14, color: "var(--cw-faint)" }}>
            {pad2(no)}
          </span>
          <span className="flex items-center justify-center flex-shrink-0" style={{ width: 22, marginRight: 16, color: "var(--cw-accent)", opacity: 0.88 }}>
            <Icon name={e.kind === "page" ? "link" : "doc"} size={19} sw={1.5} />
          </span>
          <span className="block min-w-0 flex-1">
            <span className="kfs-cw-name block truncate" style={{ fontFamily: SERIF, fontSize: 15.5, lineHeight: 1.32, letterSpacing: "0.06em", color: "var(--cw-ink)" }}>
              {name}
            </span>
            <span className="kfs-cw-sub block truncate" style={{ fontFamily: SERIF, fontSize: 11.5, lineHeight: 1.35, letterSpacing: "0.12em", color: "var(--cw-soft)", marginTop: 3 }}>
              {kindLine(e, fmtChars)}
            </span>
          </span>
          <span className="kfs-cw-date kfs-cw-num flex-shrink-0" style={{ fontSize: 14, color: "var(--cw-soft)", marginLeft: 12 }}>
            {dayOf(e.at)}
          </span>
        </button>
      </div>
    </div>
  );
}

// 改名字：一个框，写好了点“好了”（回车也行），“算了”不改。写空了就是回到他起的那个名字
function Rename({ e, onDone, onCancel }) {
  const [text, setText] = useState(showName(e));
  const box = useRef(null);
  useEffect(() => {
    const t = setTimeout(() => box.current && box.current.focus(), 60);
    return () => clearTimeout(t);
  }, []);
  const save = () => onDone(cleanName(text));
  return (
    <div className="kfs-cw-rename absolute inset-0 z-50" onClick={onCancel} style={{ background: "rgba(var(--k-dim),0.22)" }}>
      <div
        className="kfs-in"
        data-kfs-kbfit=""
        onClick={(ev) => ev.stopPropagation()}
        style={{ position: "absolute", left: 16, right: 16, top: "calc(84px + env(safe-area-inset-top))", ...glass(0.9, 30), borderRadius: 22, padding: 14, border: HAIRLINE }}
      >
        <input
          ref={box}
          value={text}
          maxLength={NAME_MAX + 4}
          placeholder={e.name || "这一份叫什么"}
          onChange={(ev) => setText(ev.target.value)}
          onKeyDown={(ev) => {
            if (ev.key === "Enter" && !ev.nativeEvent.isComposing) save();
          }}
          className="kfs-cw-input w-full"
          style={{ fontFamily: SERIF, fontSize: 16, color: T.ink, background: fill(0.7), border: HAIRLINE, borderRadius: 14, padding: "10px 12px", outline: "none" }}
        />
        <div className="flex justify-end" style={{ gap: 10, marginTop: 12 }}>
          <button onClick={onCancel} className="kfs-tap kfs-cw-cancel" style={{ padding: "8px 16px", fontSize: 14.5, color: T.inkSoft, borderRadius: 999 }}>
            算了
          </button>
          <button onClick={save} className="kfs-tap kfs-cw-save" style={{ padding: "8px 18px", fontSize: 14.5, color: T.onDai, background: T.daiGrad, borderRadius: 999 }}>
            好了
          </button>
        </div>
      </div>
    </div>
  );
}

export function ChongwenPage({ entries, onBack, onOpen, onRemove, onRename }) {
  const pageRef = useRef(null);
  useSlideIn(pageRef);
  useEffect(ensureFace, []);
  const [which, setWhich] = useState("all");
  const [act, setAct] = useState(null); // 长按出来的那张小菜单：{ e, rect, at, armed }
  const [naming, setNaming] = useState(null); // 正在改名字的那一份
  // 左滑删：手指、开着哪一行、垃圾桶点过一次没有，用头像册那一套（见 BookRows.jsx）；这里不用它的改名字，给个空的
  const rows = useBookRows({ list: entries, onDrop: onRemove, onRename: () => {} });
  const hadOpen = useRef(false); // 手指落下的那一刻有没有哪一行开着（见 Row 里点开的那一下）
  const shown = useMemo(() => filterBy(entries, which), [entries, which]);
  const groups = useMemo(() => byMonth(shown), [shown]);
  const nos = useMemo(() => new Map(shown.map((e, i) => [e.id, i + 1])), [shown]); // 序号：眼前筛出来的这些，从新到旧 01 起
  const counts = useMemo(() => ({ all: entries.length, doc: filterBy(entries, "doc").length, page: filterBy(entries, "page").length }), [entries]);
  // 菜单开着的时候那一份被删了（别的设备删的）：菜单收掉
  useEffect(() => {
    if (act && !entries.some((e) => e.id === act.e.id)) setAct(null);
    if (naming && !entries.some((e) => e.id === naming.id)) setNaming(null);
  }, [entries]);

  return (
    <div
      ref={pageRef}
      className="kfs-cw absolute inset-0 z-40 flex flex-col kfs-page"
      style={{ animation: "none", overflow: "hidden", ...PEONY_VARS }}
    >
      {/* 右上角那枝牡丹（样子、摆在哪儿见 input.css 的 .kfs-cw-peony）：一个主题一身，眼下用哪张由主题定，只取那一张 */}
      <div className="kfs-cw-peony" aria-hidden="true" />
      <BackBtn onClick={onBack} color="var(--cw-ink)" />
      {/* 三个大字是画出来的（同侧栏“開封府”）。底下原来有一道短线，她 12 月 8 日圈掉了 */}
      <div className="kfs-cw-head relative z-10" style={{ padding: "calc(52px + var(--cw-top)) 28px 0" }}>
        <h1 className="kfs-cw-title" role="img" aria-label="崇文院" style={{ margin: 0, color: "var(--cw-accent)" }}>
          <svg viewBox={TITLE_BOX.join(" ")} height={40} fill="currentColor" aria-hidden="true" style={{ display: "block" }}>
            <path d={TITLE_PATH} />
          </svg>
        </h1>
      </div>
      {/* 筛的三样：全部、文书、网页，各跟着有几份（补成两位）；选中的底下一道线 */}
      <div className="kfs-cw-filters relative z-10 grid" role="tablist" style={{ gridTemplateColumns: "repeat(3, 1fr)", margin: "44px 22px 0" }}>
        {FILTERS.map((f, i) => {
          const on = which === f.v;
          return (
            <button
              key={f.v}
              role="tab"
              aria-selected={on}
              onClick={() => {
                rows.shut();
                setWhich(f.v);
              }}
              className="kfs-tap"
              style={{ position: "relative", padding: "9px 0 12px", textAlign: "center", fontFamily: SERIF, fontSize: 15.5, letterSpacing: "0.22em", color: on ? "var(--cw-accent)" : "var(--cw-soft)" }}
            >
              {i > 0 && <span aria-hidden="true" style={{ position: "absolute", left: 0, top: "50%", width: 1, height: 15, marginTop: -9, background: "var(--cw-hair)" }} />}
              {f.t}
              <span className="kfs-cw-num" style={{ fontSize: 13.5, marginLeft: 5, opacity: on ? 0.92 : 0.8 }}>
                {pad2(counts[f.v])}
              </span>
              <span aria-hidden="true" style={{ position: "absolute", left: "20%", right: "20%", bottom: 0, height: 1.5, background: "var(--cw-accent)", opacity: on ? 1 : 0, transition: "opacity .2s" }} />
            </button>
          );
        })}
      </div>
      <div
        className="kfs-page-scroll kfs-cw-list relative z-10 flex-1 overflow-y-auto kfs-scroll"
        onPointerDownCapture={() => {
          hadOpen.current = !!rows.open;
        }}
        style={{ marginTop: 4, padding: "0 26px calc(28px + var(--kfs-sab))" }}
      >
        {shown.length === 0 && (
          <p className="kfs-cw-empty text-center" style={{ fontFamily: SERIF, fontSize: 13.5, letterSpacing: "0.1em", color: "var(--cw-soft)", marginTop: 84, lineHeight: 2 }}>
            {entries.length === 0 ? "还空着。他写了文档、做了网页，会自己收进来。" : which === "page" ? "还没有网页。" : "还没有文书。"}
          </p>
        )}
        {groups.map((g) => (
          <section key={g.key} className="kfs-cw-group" data-month={g.key}>
            {/* 月份那一行：汉字月份、年份、一道细线、这个月几份 */}
            <div className="kfs-cw-month flex items-center" style={{ gap: 10, padding: "20px 0 3px" }}>
              <span style={{ fontFamily: SERIF, fontSize: 20, letterSpacing: "0.14em", color: "var(--cw-ink)" }}>{monthName(g.month)}</span>
              <span className="kfs-cw-num" style={{ fontSize: 14, color: "var(--cw-faint)", alignSelf: "flex-end", paddingBottom: 3 }}>
                {g.year}
              </span>
              <span aria-hidden="true" className="flex-1" style={{ height: 1, background: "var(--cw-hair)", marginLeft: 6 }} />
              <span className="kfs-cw-count kfs-cw-num" style={{ fontSize: 15, color: "var(--cw-soft)" }}>
                {pad2(g.items.length)}
              </span>
            </div>
            {/* 每个月最后一行底下不画线：下一个月份那一行自己带着一道，两道叠着嫌多 */}
            {g.items.map((e, i) => (
              <Row key={e.id} e={e} no={nos.get(e.id)} last={i === g.items.length - 1} rows={rows} hadOpen={hadOpen} onOpen={onOpen} onLong={(x, rect) => setAct({ e: x, rect, at: Date.now(), armed: false })} />
            ))}
          </section>
        ))}
      </div>

      {act && (
        <div className="kfs-cw-menu absolute inset-0 z-50" onClick={() => Date.now() - act.at > MENU_DEAF && setAct(null)} style={{ background: "rgba(var(--k-dim),0.14)" }}>
          <div
            className="kfs-in"
            onClick={(ev) => ev.stopPropagation()}
            onClickCapture={(ev) => {
              if (Date.now() - act.at <= MENU_DEAF) {
                ev.stopPropagation();
                ev.preventDefault();
              }
            }}
            style={{ position: "fixed", top: menuTop(act.rect), left: 24, width: 216, ...glass(0.86, 30), borderRadius: 20, padding: "4px 0", border: HAIRLINE }}
          >
            <button
              className="kfs-cw-name-btn w-full flex items-center text-left"
              onClick={() => {
                setNaming(act.e);
                setAct(null);
              }}
              style={{ gap: 12, padding: "12px 18px", fontSize: 15, color: T.ink }}
            >
              <Icon name="pen" size={19} />
              改名字
            </button>
            <button
              className="kfs-cw-drop w-full flex items-center text-left"
              onClick={() => {
                if (!act.armed) return setAct({ ...act, armed: true });
                onRemove(act.e.id);
                setAct(null);
              }}
              style={{ gap: 12, padding: "12px 18px", fontSize: 15, color: act.armed ? T.red2 : T.ink, background: act.armed ? fill(0.4) : "transparent" }}
            >
              <Icon name="trash" size={19} />
              {act.armed ? "再点一次，删掉这份" : "删掉这份"}
            </button>
          </div>
        </div>
      )}

      {naming && (
        <Rename
          e={naming}
          onCancel={() => setNaming(null)}
          onDone={(name) => {
            // 写空了、写回他起的那个：就是不要她改的名字了
            const title = name === naming.name ? "" : name;
            if (title !== (naming.title || "")) onRename(naming.id, title);
            setNaming(null);
          }}
        />
      )}
    </div>
  );
}
