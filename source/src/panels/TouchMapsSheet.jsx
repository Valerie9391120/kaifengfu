import { useRef, useState } from "react";
import { T, SERIF, flat, chip, chipPrimary, field } from "../ui/style.js";
import { Sheet } from "../ui/parts.jsx";
import { BODY_TEXT, TEMPLATE_TEXT, MAP_MAX, mapName, parseMap, putMap, dropMap } from "../touch/maps.js";

// 说法库（触感空间“把屏幕当成什么”的那几套，见 touch/maps.js）：从“头像与设置”里那一粒“说法库”点进来。
//   内置两套（屏幕、上半身）改不了；上半身能复制一份出来改、能导出当样子
//   自己的：新写一套（给一份空模板）、导入文件（就是导出来的那种一行一行的字）、改、导出、删（先问一声）
//   改：一整块字直接改，存的时候照 parseMap 查一遍，哪一行不对说哪一行
// 说法只存在这台手机上，跟着云端走（云端只见乱码）。
// lib / onLib：那一份和存它的；cur / onUse：眼下用的是哪一套、换一套；onSave(name, text)：把一份字存进手机（走系统的分享面板）
const H = { fontFamily: SERIF, fontSize: 15, color: T.ink, letterSpacing: "0.08em", margin: "22px 2px 8px" };
const CAP = { fontSize: 12, color: T.inkFaint, letterSpacing: "0.04em", lineHeight: 1.7, margin: "0 2px 10px" };
const small = { ...chip, padding: "6px 12px", fontSize: 12.5 };

export function TouchMapsSheet({ lib, onLib, cur, onUse, onSave, onClose }) {
  const [edit, setEdit] = useState(null); // 正在改的那一套：{ id（新写的是 ""）, text }
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");
  const [asking, setAsking] = useState(""); // 要删的那一套的编号：先问一声
  const file = useRef(null);
  const full = lib.maps.length >= MAP_MAX;

  const open = (id, text) => {
    setErr("");
    setNote("");
    setAsking("");
    setEdit({ id, text });
  };
  const save = () => {
    const r = putMap(lib, edit.id, edit.text);
    if (!r.ok) {
      setErr(`第 ${r.line} 行：${r.msg}`);
      return;
    }
    onLib(r.lib);
    setEdit(null);
    setNote(`存好了：${r.name}`);
  };
  const onFile = (e) => {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    const rd = new FileReader();
    rd.onload = () => {
      const text = String(rd.result || "");
      const r = parseMap(text);
      // 写得不对的也打开给她看：哪一行不对，改了就能存
      open("", text);
      if (!r.ok) setErr(`第 ${r.line} 行：${r.msg}`);
    };
    rd.onerror = () => setNote("这份文件读不出来");
    rd.readAsText(f);
  };

  if (edit) {
    return (
      <Sheet title={edit.id ? "改说法" : "新的一套说法"} onClose={() => setEdit(null)}>
        <textarea
          className="kfs-tm-text kfs-scroll"
          value={edit.text}
          onChange={(e) => {
            setEdit({ ...edit, text: e.target.value });
            setErr("");
          }}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          aria-label="说法的全文"
          style={{ ...field, height: "52vh", fontSize: 16, lineHeight: 1.7, resize: "none", whiteSpace: "pre-wrap", wordBreak: "break-all" }}
        />
        {err && (
          <div className="kfs-tm-err" style={{ fontSize: 12.5, color: T.red, margin: "10px 2px 0", lineHeight: 1.6 }}>
            {err}
          </div>
        )}
        <div className="flex items-center justify-end" style={{ gap: 8, marginTop: 14 }}>
          <button onClick={() => setEdit(null)} className="kfs-tap" style={chip}>
            不改了
          </button>
          <button onClick={save} className="kfs-tm-save kfs-tap" style={chipPrimary}>
            存
          </button>
        </div>
      </Sheet>
    );
  }
  return (
    <Sheet title="说法库" onClose={onClose}>
      <input ref={file} type="file" accept=".txt,.md,text/plain,text/markdown" onChange={onFile} style={{ display: "none" }} />
      <div style={CAP}>“把屏幕当成什么”的那几套说法。自己写的只存在这台手机上，跟着云端走，云端只见乱码。</div>
      <div className="flex flex-wrap" style={{ gap: 8 }}>
        <button onClick={() => open("", TEMPLATE_TEXT)} disabled={full} className="kfs-tm-new kfs-tap" style={{ ...chipPrimary, opacity: full ? 0.5 : 1 }}>
          新写一套
        </button>
        <button
          onClick={() => {
            setNote("");
            if (file.current) {
              file.current.value = "";
              file.current.click();
            }
          }}
          disabled={full}
          className="kfs-tm-import kfs-tap"
          style={{ ...chip, opacity: full ? 0.5 : 1 }}
        >
          导入文件
        </button>
      </div>
      {note && (
        <div className="kfs-tm-note" style={{ fontSize: 12.5, color: T.inkSoft, margin: "10px 2px 0" }}>
          {note}
        </div>
      )}

      <div style={H}>自己的</div>
      {lib.maps.length === 0 && <div style={CAP}>还没有。点“新写一套”，照着模板改；或者把上半身复制一份出来改。</div>}
      {lib.maps.map((m) => (
        <div key={m.id} className="kfs-tm-row" data-id={m.id} style={{ ...flat(0.5), borderRadius: 16, padding: "10px 12px", marginBottom: 8 }}>
          <div className="flex items-center justify-between" style={{ gap: 8 }}>
            <div style={{ fontSize: 14.5, color: T.ink }}>
              {mapName(m)}
              {cur === m.id && <span style={{ fontSize: 12, color: T.inkFaint, marginLeft: 8 }}>在用</span>}
            </div>
            {cur !== m.id && (
              <button onClick={() => onUse(m.id)} className="kfs-tap" style={small}>
                用这一套
              </button>
            )}
          </div>
          <div className="flex flex-wrap" style={{ gap: 6, marginTop: 8 }}>
            <button onClick={() => open(m.id, m.text)} className="kfs-tap" style={small}>
              改
            </button>
            <button onClick={() => onSave(mapName(m) + ".txt", m.text)} className="kfs-tap" style={small}>
              导出
            </button>
            {asking === m.id ? (
              <>
                <button
                  onClick={() => {
                    onLib(dropMap(lib, m.id));
                    setAsking("");
                    setNote(`删了：${mapName(m)}`);
                  }}
                  className="kfs-tm-drop kfs-tap"
                  style={{ ...small, color: T.red }}
                >
                  真的删
                </button>
                <button onClick={() => setAsking("")} className="kfs-tap" style={small}>
                  不删
                </button>
              </>
            ) : (
              <button onClick={() => setAsking(m.id)} className="kfs-tap" style={small}>
                删
              </button>
            )}
          </div>
        </div>
      ))}

      <div style={H}>内置的</div>
      <div className="kfs-tm-built" style={{ ...flat(0.5), borderRadius: 16, padding: "10px 12px", marginBottom: 8 }}>
        <div style={{ fontSize: 14.5, color: T.ink }}>
          上半身
          {cur === "body" && <span style={{ fontSize: 12, color: T.inkFaint, marginLeft: 8 }}>在用</span>}
        </div>
        <div className="flex flex-wrap" style={{ gap: 6, marginTop: 8 }}>
          <button onClick={() => open("", BODY_TEXT.replace("名字：上半身", "名字：上半身二"))} disabled={full} className="kfs-tm-copy kfs-tap" style={{ ...small, opacity: full ? 0.5 : 1 }}>
            复制一份来改
          </button>
          <button onClick={() => onSave("上半身.txt", BODY_TEXT)} className="kfs-tap" style={small}>
            导出
          </button>
        </div>
      </div>
      <div style={{ ...flat(0.5), borderRadius: 16, padding: "10px 12px" }}>
        <div style={{ fontSize: 14.5, color: T.ink }}>
          屏幕
          {cur === "screen" && <span style={{ fontSize: 12, color: T.inkFaint, marginLeft: 8 }}>在用</span>}
        </div>
        <div style={{ ...CAP, margin: "6px 0 0" }}>把整块屏幕当成他，不分部位，说“正中间”“偏右上”。这一套是算出来的，写不成一张表，所以不能复制来改。</div>
      </div>
    </Sheet>
  );
}
