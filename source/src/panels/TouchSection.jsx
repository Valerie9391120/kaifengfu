import { T, glass } from "../ui/style.js";
import { Toggle } from "../ui/parts.jsx";
import { Pick } from "./ApiPanel.jsx";
import { TOUCH_EFFECTS, TOUCH_MAPS, touchOn, touchEffect, touchMap } from "../touch/parts.js";

// 账户面板里“触感空间”那一块（见 touch/parts.js）：一个开关，开着的时候底下两样（画面、说法）。
// 开关就是入口：对话页上不另添按钮。三样都存在设置里（kfs2:settings 的 touch），跟着云端走
export function TouchSection({ settings, onChange }) {
  const on = touchOn(settings);
  const set = (patch) => onChange({ touch: { on, effect: touchEffect(settings), map: touchMap(settings), ...patch } });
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
            <div className="kfs-touch-map">
              <Pick options={TOUCH_MAPS} value={touchMap(settings)} onPick={(v) => set({ map: v })} label="触感空间的说法" />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
