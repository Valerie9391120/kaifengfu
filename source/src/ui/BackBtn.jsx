// 南衙里每一页左上角的“返回”，统一成一个样子（卿卿 12 月 1 日 19:18 要统一，19:21 点的头）。
// 照藏音匣那一个（她 10 月 16 日定的）：没有底、没有字、一道很淡的细“<”，摆在同一个地方、一样大。
//
// 浅色的页（闲笔集、图画院、邸报）：深色的线，很淡。
// 深色照片的页（狐宇宙、秘戏钱匣、并蒂莲）：浅色的线，底下垫一圈很淡的暗光，不然被背景吃掉。
//
// 框里自己画的那几页（藏音匣 cangyin/style.js、拼豆作 pindou/style.js、书案 static/desk/desk.html、邸报 static/dibao/page.html）
// 不走这个组件，照这里的数抄过去：位置 左 max(10px, 安全区) / 上 安全区 + 8px，点的地方 40×40，箭头 18×18、线宽 1.6
export const BACK_PATH = "M11.5 3.5 L6 9 L11.5 14.5";

const BASE = {
  position: "absolute",
  zIndex: 30,
  left: "max(10px, env(safe-area-inset-left, 0px))",
  top: "calc(8px + env(safe-area-inset-top, 0px))",
  width: 40,
  height: 40,
  display: "grid",
  placeItems: "center",
  background: "none",
  border: 0,
  padding: 0,
};

// 深色那一款的暗光：一圈从里往外淡掉的暗色，再给线本身描一道细影
const HALO = "radial-gradient(closest-side, rgba(12,8,6,0.46) 0%, rgba(12,8,6,0.3) 50%, rgba(12,8,6,0) 100%)";
const LINE_SHADOW = "drop-shadow(0 0 1px rgba(12,8,6,0.85)) drop-shadow(0 1px 3px rgba(12,8,6,0.55))";

export function BackBtn({ onClick, dark = false, color, label = "返回", className = "", style }) {
  const look = dark
    ? { color: color || "rgba(247,240,228,0.96)", opacity: 0.82, background: HALO }
    : { color: color || "currentColor", opacity: 0.38 };
  return (
    <button onClick={onClick} aria-label={label} className={`kfs-tap kfs-back ${className}`.trim()} style={{ ...BASE, ...look, ...style }}>
      <svg viewBox="0 0 18 18" width="18" height="18" aria-hidden="true" style={dark ? { filter: LINE_SHADOW } : undefined}>
        <path d={BACK_PATH} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </button>
  );
}
