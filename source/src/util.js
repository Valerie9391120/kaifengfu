export const newId = () =>
  Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

export function fmtChars(n) {
  return n < 10000 ? `${n} 字` : `${(n / 10000).toFixed(1)} 万字`;
}

// 存档里的字串读成东西；读不出来（坏了、空的）给 fallback。2026 年 12 月 6 日从 App.jsx 搬过来的，好让搬出去的几块也用
export function safeParse(s, fallback) {
  try {
    return JSON.parse(s);
  } catch (e) {
    return fallback;
  }
}
