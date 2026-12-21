// =====================================================
// 电脑上的宽窗口怎么排（2026 年 12 月 21 日）
//
// 开封府原来从头到尾照手机的宽度排：电脑上的窗口一宽，对话通栏铺开（他的话贴最左、她的贴最右），
// 侧栏占窗口的八成，四个方块撑成四个大空框。她挑的排法（两个样子里的“乙”）：
//   窗口够宽的时候，左边侧栏一直在（SIDE_W 宽，不用拉、也收不起来），右边是对话；
//   对话里的话、输入框、表情包面板收成中间一列（最宽 CHAT_COL），不再贴着两边；
//   从底下冒出来的那些面板收成居中的一张（最宽 SHEET_W），不撑满。
// 窗口不够宽（手机、电脑上拉窄了的窗口）一点不变：侧栏还是拉出来的那一种，占八成。
//
// 这里只有那几个数和“算不算宽”；接到页面上的在 App.jsx（侧栏多宽、对话窗摆在哪）和 input.css（[data-kfs-wide] 那一段）。
// CHAT_COL、SHEET_W 在 input.css 里也各写了一遍，改的时候两头一起改（tests/wide.test.mjs 对着）。
// =====================================================

export const WIDE_MIN = 900; // 开封府那一层宽到这么多像素算宽窗口（侧栏 380，右边还剩得下一部手机那么宽的对话）
export const SIDE_W = 380; // 宽窗口里侧栏的宽
export const CHAT_COL = 800; // 对话那一列最宽
export const SHEET_W = 560; // 从底下冒出来的面板最宽
export const NARROW_SIDE = 0.82; // 不宽的时候侧栏占几成（原来的数）

export const isWide = (w) => Number.isFinite(w) && w >= WIDE_MIN;
// 侧栏多宽
export const sideWidth = (w) => (isWide(w) ? SIDE_W : Math.round((Number.isFinite(w) ? w : 0) * NARROW_SIDE));
// 宽窗口里对话那一块多宽（不宽的时候就是整个窗口）
export const chatWidth = (w) => (isWide(w) ? w - SIDE_W : w);
