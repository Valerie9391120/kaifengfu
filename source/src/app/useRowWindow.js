// 聊天记录只画最近的一截：规矩在 chat/window.js（见那边开头），这里把它接到页面上。
//   rows：整段对话排出来的那一列；chatId：眼下是哪段对话（换了一段，从最后一截重新画起）；
//   el()：聊天记录那个会滚的盒子；rowsEl()：里头装着一行行话的那一层；
//   follow：scroll.js 那一套（问它“她是不是在最底下跟着”“是不是正自己滑着”；接了一截、收了一截以后叫它把位置和账对上）。
// 交回去：shown 是该画的那几行；check() 在聊天记录滚了、手指落下、滚轮动了的时候叫一声，够近了就往上接一截
import { useLayoutEffect, useMemo, useReducer, useRef } from "react";
import { flushSync } from "react-dom";
import { firstStart, moreStart, resolveStart, shouldGrow, shouldTrim } from "../chat/window.js";

export function useRowWindow(rows, chatId, { el, rowsEl, follow }) {
  // 从哪一行画起记在这里，不放进 state：换对话的那一遍画面就得是新的一截，等不了再画一遍
  const w = useRef({ chat: undefined, start: 0, key: null, busy: false, trimmed: false }).current;
  const [, redraw] = useReducer((n) => n + 1, 0);
  const live = useRef(rows);
  live.current = rows;

  if (w.chat !== chatId || (w.key == null && rows.length)) {
    // 换了一段对话；或者这一段上一遍还是空的（话是后到的）：从最后一截画起
    w.chat = chatId;
    w.start = firstStart(rows);
  } else {
    // 不然照原来那一行的记号接着认（底下来了新话、别的设备同步过来，画起的那一行不跟着挪）
    w.start = resolveStart(rows, w.start, w.key);
    // 画着的比两截还多，她又在最底下跟着（翻上去看完回来了；或者一直在底下聊，这一截被新话撑长了）：收回最后一截。
    // 收的是上头、她眼下看不见的那些。问的是 scroll.js 当下认的（不是画面上那个晚一拍的“圆钮出没出来”）：
    // 她刚往上翻、圆钮还没来得及出来的那一下不许收
    if (shouldTrim(rows, w.start) && follow.stick() && !follow.gliding()) {
      w.start = firstStart(rows);
      w.trimmed = true;
    }
  }
  w.key = w.start < rows.length ? rows[w.start].key : null;

  const start = w.start;
  const shown = useMemo(() => (start > 0 ? rows.slice(start) : rows), [rows, start]);

  // 收了一截：上头矮了，有的浏览器自己把位置挪了一下。那一下不是她翻的，叫 scroll.js 照“还跟着”对到底
  useLayoutEffect(() => {
    if (!w.trimmed) return;
    w.trimmed = false;
    follow.kept();
  });

  const check = () => {
    if (w.start <= 0 || w.busy) return;
    const e = el();
    if (!e || e.clientHeight <= 0) return;
    if (!shouldGrow({ start: w.start, top: e.scrollTop, stick: follow.stick(), gliding: !!follow.gliding() })) return;
    const list = live.current;
    const next = moreStart(list, w.start);
    if (next >= w.start) return;
    // 接之前，眼下最上头那一行在屏幕上多高的地方；接好以后它被顶下去多少，位置就往下挪多少。
    // 照它量、不照“整列高了多少”算：有的浏览器（电脑上的 Chrome）自己会挪，照它量就不会挪两回；iPhone 的不会挪
    const box = rowsEl && rowsEl();
    const first = box ? box.firstElementChild : null;
    const y0 = first ? first.getBoundingClientRect().top : 0;
    const h0 = e.scrollHeight;
    w.busy = true;
    try {
      w.start = next;
      w.key = next < list.length ? list[next].key : null;
      // 当场画完再挪：等下一拍的话，手指还带着惯性，那几毫秒里她看见的是更早的话闪一下
      flushSync(redraw);
    } finally {
      w.busy = false;
    }
    follow.lift(first && first.isConnected ? first.getBoundingClientRect().top - y0 : e.scrollHeight - h0);
  };

  return { shown, check, start };
}
