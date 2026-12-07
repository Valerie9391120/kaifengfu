import { useEffect, useMemo, useRef, useState } from "react";
import { BackBtn } from "../ui/BackBtn.jsx";
import { SERIF, T, glass, fill, HAIRLINE } from "../ui/style.js";
import { Icon } from "../ui/Icon.jsx";
import { Glows } from "../ui/parts.jsx";
import { useLongPress } from "../ui/press.js";
import { useSlideIn } from "../ui/enter.js";
import { fmtChars } from "../util.js";
import { dateOf } from "../tuhua.js";
import { FILTERS, NAME_MAX, cleanName, filterBy, showName, subOf } from "../chongwen.js";

// 崇文院（见 chongwen.js、开发说明“崇文院”那一节）：他写的文档、做的网页都收在这儿。
// 摆法是她挑的：两样混在一起照时间排（新的在上），顶上“全部／文书／网页”三颗能筛。
// 点一份：文书进聊天里那张阅读页，网页全屏打开（都是 App 里现成的）；
// 长按一份：“改名字”、“删掉这份”（点一下变“再点一次”，再点才删；点别处算了），同图画院。
// entries 收着的那几份（新的在前）；onOpen(e) 点开；onRemove(id) 删；onRename(id, 名字) 改名字（写空了回到他起的那个）
//
// 每一行不用毛玻璃（只铺一层半透的底、描一道细边）：攒多了一行一层毛玻璃 iPhone 吃不消（长对话卡顿、历史对话那一页都吃过这个亏）。
// 进来的那一下同历史对话那一页，自己一帧一帧写（useSlideIn），不用 CSS 的入场动画。

const MENU_DEAF = 450; // 菜单刚冒出来这么久以内不认点（手指松开那一下浏览器会补一下点击，别落在菜单上）
const MENU_H = 112;
// 菜单摆在哪儿：那一行底下放得下就摆底下，放不下摆上面
function menuTop(rect) {
  const vh = typeof window !== "undefined" ? window.innerHeight : 844;
  if (rect.bottom + 8 + MENU_H <= vh - 12) return rect.bottom + 8;
  return Math.max(60, rect.top - MENU_H - 8);
}

function Row({ e, nowYear, onOpen, onLong }) {
  const lp = useLongPress((rect) => onLong(e, rect));
  const name = showName(e);
  return (
    <button
      {...lp}
      onClick={() => onOpen(e)}
      aria-label={`${e.kind === "page" ? "网页" : "文书"} ${name}`}
      data-cw={e.id}
      className="kfs-cw-row kfs-tap w-full flex items-center text-left"
      style={{ background: fill(0.5), border: HAIRLINE, borderRadius: 18, padding: "11px 14px 11px 11px", gap: 11, WebkitTouchCallout: "none" }}
    >
      <span className="flex items-center justify-center flex-shrink-0" style={{ width: 38, height: 38, borderRadius: 13, background: fill(0.7), color: T.dai }}>
        <Icon name={e.kind === "page" ? "dice" : "doc"} size={20} />
      </span>
      <span className="block min-w-0 flex-1">
        <span className="kfs-cw-name block truncate" style={{ fontSize: 15, color: T.ink }}>
          {name}
        </span>
        <span className="kfs-cw-sub block truncate" style={{ fontSize: 11.5, color: T.inkSoft, marginTop: 2 }}>
          {subOf(e, dateOf(e.at, nowYear), fmtChars)}
        </span>
      </span>
    </button>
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

export function ChongwenPage({ entries, now, onBack, onOpen, onRemove, onRename }) {
  const pageRef = useRef(null);
  useSlideIn(pageRef);
  const [which, setWhich] = useState("all");
  const [act, setAct] = useState(null); // 长按出来的那张小菜单：{ e, rect, at, armed }
  const [naming, setNaming] = useState(null); // 正在改名字的那一份
  const nowYear = (now || new Date()).getFullYear();
  const shown = useMemo(() => filterBy(entries, which), [entries, which]);
  const counts = useMemo(() => ({ all: entries.length, doc: filterBy(entries, "doc").length, page: filterBy(entries, "page").length }), [entries]);
  // 菜单开着的时候那一份被删了（别的设备删的）：菜单收掉
  useEffect(() => {
    if (act && !entries.some((e) => e.id === act.e.id)) setAct(null);
    if (naming && !entries.some((e) => e.id === naming.id)) setNaming(null);
  }, [entries]);

  return (
    <div ref={pageRef} className="kfs-cw absolute inset-0 z-40 flex flex-col kfs-page" style={{ background: T.bg, animation: "none", color: T.ink }}>
      <Glows />
      <BackBtn onClick={onBack} />
      <div className="relative z-10 text-center" style={{ paddingTop: "calc(15px + env(safe-area-inset-top))", fontFamily: SERIF, fontSize: 17, letterSpacing: "0.14em", color: T.ink }}>
        崇文院
      </div>
      {/* 顶上三颗筛的：全部、文书、网页（每颗后面跟着有几份） */}
      <div className="kfs-cw-filters relative z-10 flex items-center" role="tablist" style={{ gap: 8, padding: "16px 16px 0" }}>
        {FILTERS.map((f) => {
          const on = which === f.v;
          return (
            <button
              key={f.v}
              role="tab"
              aria-selected={on}
              onClick={() => setWhich(f.v)}
              className="kfs-tap"
              style={{ borderRadius: 999, padding: "7px 14px", fontSize: 13.5, color: on ? T.onDai : T.inkSoft, background: on ? T.daiGrad : fill(0.5), border: on ? "1px solid transparent" : HAIRLINE }}
            >
              {f.t}
              <span style={{ fontSize: 11.5, marginLeft: 5, opacity: on ? 0.82 : 0.7 }}>{counts[f.v]}</span>
            </button>
          );
        })}
      </div>
      <div className="kfs-page-scroll kfs-cw-list relative z-10 flex-1 overflow-y-auto kfs-scroll flex flex-col" style={{ marginTop: 12, padding: "0 12px calc(16px + var(--kfs-sab))", gap: 8 }}>
        {shown.length === 0 && (
          <p className="kfs-cw-empty text-center" style={{ fontSize: 13, color: T.inkSoft, marginTop: 72, lineHeight: 1.8 }}>
            {entries.length === 0 ? "还空着。他写了文档、做了网页，会自己收进来。" : which === "page" ? "还没有网页。" : "还没有文书。"}
          </p>
        )}
        {shown.map((e) => (
          <Row key={e.id} e={e} nowYear={nowYear} onOpen={onOpen} onLong={(x, rect) => setAct({ e: x, rect, at: Date.now(), armed: false })} />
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
