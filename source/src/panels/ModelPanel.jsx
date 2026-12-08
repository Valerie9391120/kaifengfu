import { useState } from "react";
import { LINES, MODELS, lineOf } from "../models.js";
import { T, fill, HAIRLINE, chipPrimary, field } from "../ui/style.js";
import { Icon } from "../ui/Icon.jsx";

// 选择模型（2026 年 12 月 8 日照她的意思改的）：官方眼下能用的型号全列上，照名字收进四个小文件夹（Fable、Opus、Sonnet、Haiku）。
// 一进来只打开眼下在用的那个型号所在的文件夹，别的收着；点文件夹那一行开合，各管各的。
// 收着的文件夹里要是有在用的那个，那一行右边写着它的名字。单子外的型号（往后出的新型号）还是在最底下那一格自己填。
// 一行一行不用毛玻璃（平的底、一根发丝线）：十几行每行一层毛玻璃 iPhone 吃不消，垫在面板上也看不出差别。
export function ModelPanel({ current, onPick }) {
  const mine = lineOf(current);
  const [open, setOpen] = useState(() => (mine ? { [mine]: true } : {}));
  const [custom, setCustom] = useState(MODELS.find((m) => m.id === current) ? "" : current);
  return (
    <div>
      <div className="flex flex-col" style={{ gap: 12 }}>
        {LINES.map((ln) => {
          const list = MODELS.filter((m) => m.line === ln.key);
          const isOpen = !!open[ln.key];
          const using = list.find((m) => m.id === current);
          return (
            <div key={ln.key} className="kfs-model-folder" data-line={ln.key} data-open={isOpen ? "1" : "0"}>
              <button
                onClick={() => setOpen((o) => ({ ...o, [ln.key]: !o[ln.key] }))}
                aria-expanded={isOpen}
                aria-label={`${ln.label}，${list.length} 个${using ? `，在用 ${using.label}` : ""}`}
                className="kfs-model-line kfs-tap w-full flex items-center text-left"
                style={{ padding: "6px 4px 6px 2px", gap: 8 }}
              >
                <span className="flex-shrink-0 flex items-center justify-center" style={{ width: 18, color: T.inkSoft, transform: isOpen ? "rotate(90deg)" : "none", transition: "transform .18s ease" }}>
                  <Icon name="chevR" size={15} sw={1.9} />
                </span>
                <span style={{ fontSize: 15.5, color: T.ink, letterSpacing: "0.02em" }}>{ln.label}</span>
                <span style={{ fontSize: 12, color: T.inkFaint }}>{list.length}</span>
                <span className="flex-1" />
                {using && !isOpen && (
                  <span className="kfs-model-using flex items-center" style={{ fontSize: 12.5, color: T.dai, gap: 4 }}>
                    {using.label}
                    <Icon name="check" size={14} color={T.dai} sw={2.2} />
                  </span>
                )}
              </button>
              {isOpen && (
                <div className="flex flex-col" style={{ gap: 6, marginTop: 4, paddingLeft: 12 }}>
                  {list.map((m) => {
                    const active = current === m.id;
                    return (
                      <button
                        key={m.id}
                        onClick={() => onPick(m.id)}
                        className="kfs-model-row flex items-center text-left"
                        data-model={m.id}
                        style={{ backgroundColor: fill(active ? 0.62 : 0.36), border: HAIRLINE, borderRadius: 16, padding: "11px 14px", gap: 10 }}
                      >
                        <span className="flex-1 min-w-0">
                          <span className="block" style={{ fontSize: 15, color: T.ink }}>
                            {m.label}
                          </span>
                          <span className="block" style={{ fontSize: 11.5, color: T.inkSoft, marginTop: 1 }}>
                            {m.note}
                          </span>
                        </span>
                        {active && <Icon name="check" size={18} color={T.dai} sw={2.2} />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <div style={{ marginTop: 18 }}>
        <div style={{ fontSize: 12, color: T.inkSoft, marginBottom: 6 }}>其他模型ID（以后出新模型时用）</div>
        <div className="flex" style={{ gap: 8 }}>
          <input className="kfs-field" value={custom} onChange={(e) => setCustom(e.target.value.trim())} placeholder="claude-…" autoCapitalize="off" autoCorrect="off" style={field} />
          <button onClick={() => custom && onPick(custom)} className="kfs-tap flex-shrink-0" style={chipPrimary}>
            用这个
          </button>
        </div>
      </div>
    </div>
  );
}
