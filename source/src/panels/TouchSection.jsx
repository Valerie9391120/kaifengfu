import { T, glass, flat } from "../ui/style.js";
import { Toggle } from "../ui/parts.jsx";
import { Pick } from "./ApiPanel.jsx";
import { TOUCH_EFFECTS, touchOn, touchEffect, touchMap, touchMapList } from "../touch/parts.js";
import { mapName } from "../touch/maps.js";

// 账户面板里“触感空间”那一块（见 touch/parts.js）：一个开关，开着的时候底下两样（画面、说法）。
// 开关就是入口：对话页上不另添按钮。三样都存在设置里（kfs2:settings 的 touch），跟着云端走。
// 说法：内置的屏幕、上半身，后面跟着说法库里自己写的（lib，见 touch/maps.js）；最后一粒“说法库”点进去导入、导出、改（onLib）
const pill = (on) => ({
  ...(on ? { background: T.daiGrad, color: T.onDai, border: "1px solid transparent" } : { ...flat(0.5), color: T.ink }),
  borderRadius: 999,
  padding: "7px 13px",
  fontSize: 13,
});
export function TouchSection({ settings, onChange, lib, onLib }) {
  const on = touchOn(settings);
  const cur = touchMap(settings, lib);
  const set = (patch) => onChange({ touch: { on, effect: touchEffect(settings), map: cur, ...patch } });
  return (
    <div className="kfs-touch-set" data-on={on ? "yes" : "no"}>
      <div style={{ ...glass(0.5, 16), borderRadius: 16, padding: "10px 14px", marginTop: 10 }}>
        <div className="flex items-center justify-between" style={{ gap: 12 }}>
          <div style={{ fontSize: 13.5, color: T.ink, lineHeight: 1.5 }}>触感空间</div>
          <Toggle on={on} onChange={(v) => set({ on: v })} label="触感空间" />
        </div>
        {on && (
          <div style={{ marginTop: 12 }}>
            <div style={{ fontSize: 12, color: T.inkSoft, marginBottom: 8 }}>画面</div>
            <div className="kfs-touch-effect">
              <Pick options={TOUCH_EFFECTS} value={touchEffect(settings)} onPick={(v) => set({ effect: v })} label="触感空间的画面" />
            </div>
            <div style={{ fontSize: 12, color: T.inkSoft, margin: "12px 0 8px" }}>把屏幕当成</div>
            <div className="kfs-touch-map flex flex-wrap" role="group" aria-label="触感空间的说法" style={{ gap: 8 }}>
              {touchMapList(lib, mapName).map((o) => (
                <button key={o.v} onClick={() => set({ map: o.v })} aria-pressed={cur === o.v} className="kfs-tap" style={pill(cur === o.v)}>
                  {o.t}
                </button>
              ))}
              <button onClick={onLib} className="kfs-touch-lib kfs-tap" style={{ ...pill(false), color: T.inkSoft }}>
                说法库 ›
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
