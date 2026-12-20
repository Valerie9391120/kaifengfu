// =====================================================
// 聊天记录只画最近的一截（2026 年 12 月 19 日）
//
// 原来一段对话有多少条就画多少条。聊到几千条的时候：点开一回要把几万个零件摆一遍，
// 他回一句话前后三十来回小动静，每一回又把这一整列从头过一遍；照片也是有多少摆多少。
// 手机肯给一个网页的内存就那么多，顶到了系统就把整页收掉重开（12 月 19 日她报的：长对话很卡，会突然退回开机那一页）。
//
// 现在：点开只画最后一截（WIN_FIRST 行）；她往上翻、快到这一截的顶了，再往上接一截（WIN_STEP 行）。
// 接上去的那一截画好以后，把位置往下挪同样的高度，她眼前那几条原地不动（见 scroll.js 的 lift）。
// 画着的到了两截那么多、她又在最底下跟着（翻上去看完回来了；或者一直在底下聊，被新话撑长了）：收回最后一截
// （不然翻过一回旧话、聊久了，这一段又一直那么重）。收了以后叫 scroll.js 对一下账（kept）。
// 从哪一行画起，照那一行的记号（key）认：底下来了新话、上头的行数变了，画起的那一行不跟着挪。
// 短的对话（不到 WIN_FIRST 行）整段都在这一截里，跟原来一样。
//
// 这里只有规矩（纯算），好单独测（tests/window.test.mjs）；接到页面上的那几句在 app/useRowWindow.js。
// rows 是 chat/rows.js 的 buildRows 排出来的那一列：除了隔开的钟点（sep），每一行都带着它那一条话（msg）。
// =====================================================

export const WIN_FIRST = 240; // 点开一段对话，先画最后这么多行（一条话常常不止一行：心里话、几个气泡、翻版本各算一行）
export const WIN_STEP = 240; // 往上翻到头，一回再接这么多行
export const WIN_NEAR = 1500; // 离画出来的那一截的顶不到这么多像素，就往上接（差不多两屏：手指还没翻到头，上一截已经接好了）

const sameMsg = (a, b) => !!a && !!b && !!a.msg && !!b.msg && a.msg.id === b.msg.id;

// 从第 i 行画起的话，往前挪到那一条话的头一行：一条话的几行不拆开；它前头那行钟点也带上
export function alignStart(rows, i) {
  const n = rows.length;
  let k = Math.max(0, Math.min(Math.floor(i) || 0, n));
  if (k >= n) return k;
  while (k > 0 && sameMsg(rows[k - 1], rows[k])) k--;
  if (k > 0 && rows[k - 1] && rows[k - 1].type === "sep") k--;
  return k;
}

// 刚点开：从哪一行画起
export function firstStart(rows, first = WIN_FIRST) {
  return alignStart(rows, Math.max(0, rows.length - first));
}

// 往上再接一截：从哪一行画起（已经从头画起的，还是 0）
export function moreStart(rows, start, step = WIN_STEP) {
  if (start <= 0) return 0;
  return alignStart(rows, Math.max(0, Math.min(start, rows.length) - step));
}

// 这一列变了（来了新话、别的设备同步过来、上头插了一行提要）：原来画起的那一行现在排第几。
// 还在原地的直接认；不在的照记号找（先找近的）；找不着了（那一条话删了）照原来的位置，收到这一列里头。
// 认出来以后再照 alignStart 对一遍：它前头可能新冒出一行钟点（它前面那条话删了，隔得久了），那一行也带上
export function resolveStart(rows, start, key) {
  const n = rows.length;
  if (start <= 0) return 0;
  if (start < n && rows[start].key === key) return alignStart(rows, start);
  if (key != null) {
    for (let d = 1; d < n; d++) {
      const a = start - d;
      const b = start + d;
      if (a < 0 && b >= n) break;
      if (a >= 0 && a < n && rows[a].key === key) return alignStart(rows, a);
      if (b < n && rows[b].key === key) return alignStart(rows, b);
    }
  }
  return alignStart(rows, Math.min(start, n));
}

// 该不该往上接：上头还有没画的；她没在最底下跟着、页面也没在自己滑；离这一截的顶够近了
export function shouldGrow({ start, top, stick, gliding, near = WIN_NEAR }) {
  return start > 0 && !stick && !gliding && top <= near;
}

// 该不该收回最后一截：画着的到了两截那么多（往上接过一回，或者底下新来的话攒了一截）。
// 只多出几行的不收：每来一句话就在上头拆几行，白折腾。她在不在最底下由叫的那一头看（useRowWindow.js）
export function shouldTrim(rows, start, first = WIN_FIRST, step = WIN_STEP) {
  return rows.length - Math.max(0, start) >= first + step && firstStart(rows, first) > start;
}
