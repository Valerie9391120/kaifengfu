// =====================================================
// 表情包库的管理页（表情包面板头一格的加号点进来；她 11 月 29 日要的，照微信“添加的单个表情”那一页）。见 memeBook.js。
//   - 一格一格的，一行四张，头一格是加号：点了叫相册，可以一次选好几张。她只管传图；
//     名字、图上文字、适用情绪是他看着图写的，传上来就自动寄给他（一张一回，排着队），写着的那一格盖着“写着呢”。
//     没写成的盖着“没写成”，点开能叫他再写；没有名字的不进面板、不进他的单子。
//   - 点一格：那一行底下展开，左边图，右边方框里是名字、图上文字、适用情绪，右下角“编辑”“重写”（照他的头像册那一块）。
//   - 右上角“整理”：进去以后点一格是打勾，底下一条“移到最前”“删除”（删要再点一次）；“完成”出来。
//   - 新添的排最前面。删掉的旧聊天里照样显示，面板和他的单子里没有了。
// =====================================================
import { useEffect, useRef, useState } from "react";
import { T, chip, chipPrimary, field, fill, HAIRLINE } from "../ui/style.js";
import { Icon } from "../ui/Icon.jsx";
import { memeSrc, memePic } from "../memes.js";
import { MEME_DESC_MAX, memeName, named } from "../memeBook.js";
import { imeProps } from "./BookRows.jsx";

const small = { fontSize: 12, color: T.inkSoft, lineHeight: 1.6 };
const PIC = 116; // 展开以后左边那张图多大
const COLS = 4;
const miniChip = { ...chip, padding: "5px 11px", fontSize: 12 };
const miniPrimary = { ...chipPrimary, padding: "5px 11px", fontSize: 12 };
const clip = (s) => Array.from(String(s || "")).slice(0, MEME_DESC_MAX).join("");
const WHY = { name: "得有个名字，他是照着名字发的", dup: "库里已经有叫这个名字的了" };
// 这一张的图在不在这台设备上（原来那批的图在包里、仓库里，算在；她添的要等存档里那一条同步下来）
const hasPic = (e) => !e.pic || !!memePic(e.file);

// 展开的那一块：左边图，右边名字、图上文字、适用情绪的方框
function Detail({ e, busy, err, onEdit, onDescribe }) {
  const [draft, setDraft] = useState(null); // 她正在改的 { name, text, tone }；null 是没在改
  const [note, setNote] = useState("");
  const has = named(e);
  const area = { ...field, width: "100%", padding: "7px 10px", borderRadius: 12, fontSize: 16, lineHeight: 1.45, resize: "none", userSelect: "text", WebkitUserSelect: "text" };
  const tag = { fontSize: 11.5, color: T.inkSoft, marginBottom: 2 };
  const words = { fontSize: 13, color: T.ink, lineHeight: 1.55, wordBreak: "break-word" };
  const save = () => {
    const why = onEdit(e.file, draft);
    if (why) {
      setNote(WHY[why] || "没改成");
      return;
    }
    setNote("");
    setDraft(null);
  };
  return (
    <div className="kfs-memebook-detail kfs-in flex items-start" style={{ gridColumn: "1 / -1", gap: 10, padding: "2px 0 6px" }}>
      {hasPic(e) ? (
        <img
          className="kfs-memebook-pic flex-shrink-0"
          src={memeSrc(e.file)}
          alt={e.name || "表情包"}
          draggable={false}
          style={{ display: "block", width: PIC, height: PIC, borderRadius: 20, objectFit: "contain", backgroundColor: fill(0.36), border: HAIRLINE, boxShadow: "0 8px 20px rgba(var(--k-shade),0.16)" }}
        />
      ) : (
        <div className="kfs-memebook-pic flex-shrink-0 flex items-center justify-center" style={{ width: PIC, height: PIC, borderRadius: 20, border: HAIRLINE, backgroundColor: fill(0.36), ...small }}>
          图还在路上
        </div>
      )}
      <div
        className="kfs-memebook-desc flex flex-col flex-1 min-w-0"
        data-state={draft ? "edit" : busy ? "busy" : has ? "has" : "none"}
        style={{ minHeight: PIC, borderRadius: 18, border: HAIRLINE, backgroundColor: fill(0.36), padding: "10px 12px 8px" }}
      >
        {draft ? (
          <>
            <div style={tag}>名字</div>
            <input className="kfs-memebook-name kfs-field" value={draft.name} {...imeProps((v) => setDraft((d) => (d ? { ...d, name: v } : d)), memeName)} aria-label="名字" style={{ ...area, padding: "6px 10px" }} />
            <div style={{ ...tag, marginTop: 8 }}>图上文字</div>
            <textarea className="kfs-memebook-text kfs-field" rows={2} value={draft.text} {...imeProps((v) => setDraft((d) => (d ? { ...d, text: v } : d)), clip)} aria-label="图上文字" placeholder="没有字就空着" style={area} />
            <div style={{ ...tag, marginTop: 8 }}>适用情绪</div>
            <textarea className="kfs-memebook-tone kfs-field" rows={3} value={draft.tone} {...imeProps((v) => setDraft((d) => (d ? { ...d, tone: v } : d)), clip)} aria-label="适用情绪" style={area} />
          </>
        ) : busy ? (
          <div className="kfs-memebook-busy" style={{ ...words, color: T.inkSoft }}>
            他在看图，写着呢…
          </div>
        ) : has ? (
          <>
            {/* 名字后头小字写着这一张的号：他发表情包照号认（见 ../memeBook.js 文件头“号”那一段），名字随便改 */}
            <div style={tag}>
              名字
              {e.no ? (
                <span className="kfs-memebook-no" style={{ marginLeft: 8 }}>
                  {e.no} 号
                </span>
              ) : null}
            </div>
            <div className="kfs-memebook-name" style={words}>
              {e.name}
            </div>
            <div style={{ ...tag, marginTop: 8 }}>图上文字</div>
            <div className="kfs-memebook-text" style={{ ...words, color: e.text ? T.ink : T.inkFaint }}>
              {e.text || "无"}
            </div>
            <div style={{ ...tag, marginTop: 8 }}>适用情绪</div>
            <div className="kfs-memebook-tone" style={{ ...words, color: e.tone ? T.ink : T.inkFaint }}>
              {e.tone || "没写"}
            </div>
          </>
        ) : (
          <div className="kfs-memebook-none" style={{ ...words, color: T.inkFaint }}>
            还没有名字，他还没写
          </div>
        )}
        {err && !draft && !busy && (
          <div className="kfs-memebook-err" style={{ fontSize: 12, color: T.red2, marginTop: 6, lineHeight: 1.5 }}>
            没写成：{err}
          </div>
        )}
        {note && draft && (
          <div className="kfs-memebook-note" style={{ fontSize: 12, color: T.red2, marginTop: 6, lineHeight: 1.5 }}>
            {note}
          </div>
        )}
        <div className="kfs-memebook-acts flex justify-end" style={{ gap: 6, marginTop: "auto", paddingTop: 8 }}>
          {draft ? (
            <>
              <button
                onClick={() => {
                  setDraft(null);
                  setNote("");
                }}
                className="kfs-tap"
                style={miniChip}
              >
                不改了
              </button>
              <button onClick={save} className="kfs-tap kfs-memebook-done" style={miniPrimary}>
                好了
              </button>
            </>
          ) : (
            <>
              <button onClick={() => setDraft({ name: e.name, text: e.text, tone: e.tone })} disabled={busy} className="kfs-tap kfs-memebook-edit" style={{ ...miniChip, opacity: busy ? 0.45 : 1 }}>
                {has ? "编辑" : "我来写"}
              </button>
              <button onClick={() => onDescribe(e.file, has)} disabled={busy || !hasPic(e)} className="kfs-tap kfs-memebook-redo" style={{ ...(has ? miniChip : miniPrimary), opacity: busy || !hasPic(e) ? 0.45 : 1 }}>
                {has ? "重写" : "叫他写"}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export function MemeBook({ list, busy = {}, errs = {}, onAdd, onDrop, onFront, onEdit, onDescribe }) {
  const fileRef = useRef(null);
  const [big, setBig] = useState(null); // 展开着的那一张
  const [tidy, setTidy] = useState(false); // 在“整理”里
  const [picked, setPicked] = useState([]); // 整理里打了勾的
  const [armed, setArmed] = useState(false); // “删除”点过一次
  const [note, setNote] = useState("");
  const [adding, setAdding] = useState(false);

  // “再点一次删掉”三秒没点收回去
  useEffect(() => {
    if (!armed) return undefined;
    const t = setTimeout(() => setArmed(false), 3000);
    return () => clearTimeout(t);
  }, [armed]);
  // 库里没有了的（别的设备删的）：勾、展开都跟着没
  const files = new Set(list.map((e) => e.file));
  const chosen = picked.filter((f) => files.has(f));
  const open = big && files.has(big) && !tidy ? big : null;

  const pick = async (ev) => {
    const fs = Array.from(ev.target.files || []);
    ev.target.value = "";
    if (!fs.length) return;
    setAdding(true);
    setNote("");
    const r = (await onAdd(fs)) || {};
    setAdding(false);
    const says = [];
    if (r.bad) says.push(`${r.bad} 张读不出来`);
    if (r.same) says.push(`${r.same} 张库里已经有了`);
    setNote(says.length ? `有 ${says.join("，")}，没添` : "");
  };
  const leaveTidy = () => {
    setTidy(false);
    setPicked([]);
    setArmed(false);
  };
  const toggle = (file) => {
    setArmed(false);
    setPicked((cur) => (cur.includes(file) ? cur.filter((f) => f !== file) : cur.concat(file)));
  };

  const count = list.filter(named).length;
  const waiting = list.length - count;
  const tiles = [];
  if (!tidy) {
    tiles.push(
      <button
        key="+"
        onClick={() => fileRef.current && fileRef.current.click()}
        disabled={adding}
        aria-label="添几张"
        className="kfs-tap kfs-memebook-add flex items-center justify-center"
        style={{ aspectRatio: "1 / 1", borderRadius: 16, border: `1.5px dashed rgba(var(--k-soft),0.5)`, color: T.inkSoft, opacity: adding ? 0.45 : 1 }}
      >
        <Icon name="plus" size={26} />
      </button>
    );
  }
  list.forEach((e) => {
    const on = chosen.includes(e.file);
    const state = busy[e.file] ? "busy" : named(e) ? "has" : errs[e.file] ? "err" : "none";
    tiles.push(
      <button
        key={e.file}
        onClick={() => (tidy ? toggle(e.file) : setBig(open === e.file ? null : e.file))}
        aria-label={tidy ? `选：${e.name || "还没名字的一张"}` : e.name || "还没名字的一张"}
        aria-pressed={tidy ? on : open === e.file}
        data-file={e.file}
        data-state={state}
        className="kfs-tap kfs-memebook-tile relative flex flex-col items-stretch"
        style={{ gap: 3 }}
      >
        <span
          className="relative block overflow-hidden"
          style={{ aspectRatio: "1 / 1", borderRadius: 16, border: open === e.file || on ? `1.5px solid ${T.dai}` : HAIRLINE, boxShadow: "0 3px 10px rgba(var(--k-shade),0.12)", backgroundColor: fill(0.36) }}
        >
          {hasPic(e) && <img src={memeSrc(e.file)} alt="" loading="lazy" draggable={false} className="w-full h-full object-cover" style={{ opacity: state === "has" ? 1 : 0.55 }} />}
          {state !== "has" && (
            <span className="kfs-memebook-flag absolute inset-x-0 bottom-0 text-center" style={{ fontSize: 11, lineHeight: "20px", color: state === "err" ? T.red2 : T.ink, backgroundColor: fill(0.78) }}>
              {state === "busy" ? "写着呢" : state === "err" ? "没写成" : hasPic(e) ? "没名字" : "图在路上"}
            </span>
          )}
          {tidy && (
            <span
              className="kfs-memebook-tick absolute flex items-center justify-center"
              style={{ top: 5, right: 5, width: 20, height: 20, borderRadius: 7, border: on ? "none" : `1.5px solid rgba(var(--k-soft),0.6)`, background: on ? T.daiGrad : fill(0.7), color: T.onDai }}
            >
              {on && <Icon name="check" size={13} />}
            </span>
          )}
        </span>
        <span className="kfs-memebook-cap truncate text-center" style={{ fontSize: 11, color: named(e) ? T.inkSoft : T.inkFaint, lineHeight: 1.3 }}>
          {e.name || "　"}
        </span>
      </button>
    );
  });
  // 展开的那一块插在那一张所在的那一行后面，占整行
  if (open) {
    const at = tiles.findIndex((t) => t.key === open);
    const e = list.find((x) => x.file === open);
    const end = Math.min(tiles.length, (Math.floor(at / COLS) + 1) * COLS);
    tiles.splice(end, 0, <Detail key={"d:" + open} e={e} busy={!!busy[open]} err={errs[open] || ""} onEdit={onEdit} onDescribe={onDescribe} />);
  }

  return (
    <div className="kfs-memebook">
      <div className="flex items-center justify-between" style={{ gap: 8, marginBottom: 10 }}>
        <span className="kfs-memebook-count" style={small}>
          {tidy ? (chosen.length ? `选了 ${chosen.length} 张` : "点一张打勾") : `${count} 张${waiting ? `，还有 ${waiting} 张没名字` : ""}`}
        </span>
        <button onClick={() => (tidy ? leaveTidy() : (setBig(null), setTidy(true)))} disabled={!list.length} className="kfs-tap kfs-memebook-tidy" style={{ ...(tidy ? chipPrimary : chip), padding: "6px 14px", opacity: list.length ? 1 : 0.45 }}>
          {tidy ? "完成" : "整理"}
        </button>
      </div>
      <input ref={fileRef} className="kfs-memebook-file" type="file" accept="image/*" multiple onChange={pick} style={{ display: "none" }} />
      {note && (
        <div className="kfs-memebook-say" style={{ fontSize: 12, color: T.red2, marginBottom: 10 }}>
          {note}
        </div>
      )}
      <div className="kfs-memebook-grid grid" style={{ gridTemplateColumns: `repeat(${COLS}, minmax(0, 1fr))`, gap: "10px 10px", paddingBottom: tidy ? 64 : 0 }}>
        {tiles}
      </div>
      {list.length === 0 && (
        <div className="kfs-memebook-empty" style={{ ...small, padding: "14px 2px 0" }}>
          库里还空着，点加号添
        </div>
      )}
      {tidy && (
        <div className="kfs-memebook-bar flex items-center justify-end" style={{ position: "sticky", bottom: 0, gap: 8, marginTop: -52, padding: "10px 0 2px" }}>
          <button
            onClick={() => {
              onFront(chosen);
              setPicked([]);
              setArmed(false);
            }}
            disabled={!chosen.length}
            className="kfs-tap kfs-memebook-front"
            style={{ ...chip, opacity: chosen.length ? 1 : 0.45 }}
          >
            移到最前
          </button>
          <button
            onClick={() => {
              if (!armed) {
                setArmed(true);
                return;
              }
              onDrop(chosen);
              setPicked([]);
              setArmed(false);
            }}
            disabled={!chosen.length}
            className="kfs-tap kfs-memebook-drop"
            style={{ ...chip, color: T.red2, opacity: chosen.length ? 1 : 0.45 }}
          >
            {armed ? "再点一次删掉" : "删除"}
          </button>
        </div>
      )}
    </div>
  );
}
