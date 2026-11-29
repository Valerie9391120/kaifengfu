import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createSurface } from "./surface.js";
import { TOUCH_PAUSE } from "./parts.js";

// 触感空间开着的时候盖在聊天记录上面的那一层（见 parts.js）：一张透明的画布，正好盖住聊天记录那一片
// （顶栏、输入框不盖：照样能打字、能点进设置）。手指落在上面是“摸”：记下来，停手两秒翻成一段话交出去（onBatch）。
// 底下的聊天记录看得见、点不着、滑不动；新来的话照旧自己滚到底（她没碰着那一片，scroll.js 一直当她在最底下）。
// 这一层上不摆任何按钮：要关，去设置里把开关关掉。
// target：聊天记录那一片（.kfs-chat-scroll）的 ref；这一层和它是同一个盒子里的兄弟，位置照它的 offsetTop 那几样摆
// api：外面留着的一个 ref，里头放 take()：把手上攒着还没发的那一批译文拿走（没有就是 null）
// describe：眼下选的那套说法（maps.js 的 describerOf 给的函数）
export function TouchLayer({ target, effect, describe, onBatch, api }) {
  const canvasRef = useRef(null);
  const surf = useRef(null);
  const cb = useRef(onBatch);
  cb.current = onBatch;
  const how = useRef(describe);
  how.current = describe;
  const [box, setBox] = useState(null);
  useLayoutEffect(() => {
    const el = target.current;
    if (!el) return undefined;
    const fit = () => setBox((b) => (b && b.t === el.offsetTop && b.l === el.offsetLeft && b.w === el.offsetWidth && b.h === el.offsetHeight ? b : { t: el.offsetTop, l: el.offsetLeft, w: el.offsetWidth, h: el.offsetHeight }));
    fit();
    const ro = typeof ResizeObserver === "function" ? new ResizeObserver(fit) : null;
    if (ro) {
      ro.observe(el);
      if (el.parentElement) ro.observe(el.parentElement);
    }
    window.addEventListener("resize", fit);
    return () => {
      if (ro) ro.disconnect();
      window.removeEventListener("resize", fit);
    };
  }, [target]);
  useEffect(() => {
    if (!canvasRef.current) return undefined;
    const s = createSurface(canvasRef.current, { effect, describe: (strokes, f) => how.current(strokes, f), pause: TOUCH_PAUSE, onBatch: (text) => cb.current && cb.current(text) });
    surf.current = s;
    if (api) api.current = { take: () => s.flush(true) };
    return () => {
      if (api) api.current = null;
      s.flush(); // 关掉的那一刻手上还攒着的：照发，不丢
      s.destroy();
      surf.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!box]);
  useEffect(() => {
    if (surf.current) surf.current.setEffect(effect);
  }, [effect]);
  if (!box) return null;
  return (
    <div className="kfs-touch absolute" style={{ top: box.t, left: box.l, width: box.w, height: box.h, zIndex: 11 }}>
      <canvas ref={canvasRef} className="kfs-touch-canvas" aria-label="触感空间" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", display: "block", touchAction: "none", WebkitTouchCallout: "none", WebkitUserSelect: "none", userSelect: "none" }} />
    </div>
  );
}
