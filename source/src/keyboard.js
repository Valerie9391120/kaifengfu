// =====================================================
// 键盘弹出来的时候，让开封府正好铺在键盘上面
// iOS 的键盘不会把网页变矮，只会把整页往上推，推到刚好露出光标那一行为止，
// 输入框底下那排按钮就压在键盘底下了，顶栏也被推出屏幕。
// 这里跟着“可视区”（visualViewport）走：键盘开着时，外壳挪到可视区的顶上、高度等于可视区，
// 输入框整块贴在键盘上面，顶栏留在屏幕最上面，中间的聊天记录变矮。
// 只管输入框、弹出面板和门口这几处（.kfs-composer、.kfs-sheet、data-kfs-kbfit），
// 日记那种整页往下滚的地方还是让 iOS 自己推。
// 外壳（带 data-kfs-kbshell 的那一层，见 App.jsx 和 Gate.jsx）的 top 和 height 直接写在它自己身上；
// 平时的样子在 input.css 里（[data-kfs-kbshell]）。
// 原来是往整页最顶上（html）写 --kfs-kb-top、--kfs-kb-h 两个变量：变量是一层层传下去的，
// 顶上一改，浏览器要把整页每一个元素的样式重算一遍——对话长了有上万个元素，键盘升降一路报十几回，
// 每回都重算，一顿一顿（12 月 6 日凌晨量的：两千行的对话，键盘升一回光算样式 700 毫秒；改成写在外壳身上以后见开发说明）。
// 顺手量一下这台手机的键盘多高（--kfs-kb-px，记在这台手机上）：表情包面板沉在输入框底下，照键盘那么高，
// 键盘和面板换来换去的时候输入框不跳（见 input.css 的 .kfs-meme-panel）。这个数还写在整页顶上（面板要用），
// 但只在键盘收起来的那一下、跟上回不一样的时候才写（面板和键盘你下我上，键盘开着的时候面板压成 0，用不着这个数），
// 不跟着键盘一路写。
// =====================================================

const FIT = ".kfs-composer, .kfs-sheet, [data-kfs-kbfit]";
const SHELL = "[data-kfs-kbshell]";
const KB_KEY = "kfs-kb-px";
const KB_MIN = 150;
const KB_MAX = 900;

// 把外壳挪到可视区上、压成可视区那么高（两个都给空的就是放回平时的样子）
function fitShells(top, height) {
  document.querySelectorAll(SHELL).forEach((el) => {
    if (el.style.top !== top) el.style.top = top;
    if (el.style.height !== height) el.style.height = height;
  });
}

const isTextField = (a) =>
  !!a && (a.tagName === "TEXTAREA" || (a.tagName === "INPUT" && !/^(checkbox|radio|file|button|submit|range|color)$/i.test(a.type || "")));

// 焦点到底落在谁身上：落在一个框里（并蒂莲那一页）的时候，开封府这头的 activeElement 是那个框，
// 要再往框里看一层（同一个网址下的框才看得进去，看不进去的回 null）。gap.js 也用它
export function focusInside(a) {
  if (!a || a.tagName !== "IFRAME") return a || null;
  try {
    return (a.contentDocument && a.contentDocument.activeElement) || null;
  } catch (e) {
    return null;
  }
}

function typingHere() {
  const a = document.activeElement;
  // 隔开的框（手帐本子，sandbox）里头看不进去：框里自己报在打字没有，框上记着 data-kfs-typing（见 tongye/TongyeFrame.jsx）。
  // 焦点落在框里的时候这边的焦点照说是那个框；哪天浏览器把框挪到别的进程里、这边只说落在 body 上，框报着在打字也认
  // （键盘真起来了才铺，见 update 里可视区变矮那一条）
  const typingFrame = document.querySelector("[data-kfs-kbfit] iframe[data-kfs-typing]");
  if (typingFrame && (a === typingFrame || !a || a === document.body || a === document.documentElement)) return true;
  if (!a || !a.closest || !a.closest(FIT)) return false;
  // 框身上带 data-kfs-kbfit 的（并蒂莲那一页），看框里的焦点是不是落在输入框上（它底下那个起名框）
  return isTextField(focusInside(a));
}

export function initKeyboardFit() {
  const vv = window.visualViewport;
  if (!vv) return;
  const root = document.documentElement;
  let raf = 0;
  let open = false;
  let kbPx = 0; // 写在整页顶上的那个键盘高（键盘本身加上面那条“上一项、下一项、完成”）
  let kbSeen = 0; // 这一回键盘开着的时候量到的高（一路在变，键盘收的时候才写上去）
  try {
    const v = Number(localStorage.getItem(KB_KEY));
    if (v >= KB_MIN && v <= KB_MAX) {
      kbPx = v;
      root.style.setProperty("--kfs-kb-px", v + "px");
    }
  } catch (e) {}
  // 量到的高跟写着的不一样：写上去（写一回整页重算一回样式，所以不跟着键盘一路写，只在键盘收的时候写）
  const commitKb = () => {
    if (kbSeen && kbSeen !== kbPx) {
      kbPx = kbSeen;
      root.style.setProperty("--kfs-kb-px", kbPx + "px");
    }
  };

  const update = () => {
    raf = 0;
    // 不开键盘时整页有多高：撑满时 html 比 innerHeight 高（见 gap.js）
    const base = Math.max(window.innerHeight, Math.round(root.getBoundingClientRect().height));
    const now = typingHere() && (vv.scale || 1) < 1.05 && vv.height < base - 120;
    if (now) {
      fitShells(Math.round(vv.offsetTop) + "px", Math.round(vv.height) + "px");
      // 键盘往上升的那一阵这个数一直在变，最后一回的就是它停下来的高：先记着，键盘收的时候再写（见 commitKb）
      const kb = Math.round(base - vv.height);
      if (kb >= KB_MIN && kb <= KB_MAX) kbSeen = kb;
      if (!open) {
        open = true;
        root.setAttribute("data-kfs-kb", "");
        window.dispatchEvent(new CustomEvent("kfs-kb", { detail: { open: true } }));
      }
    } else if (open) {
      open = false;
      commitKb(); // 键盘收了：量到的高这就写上（表情包面板马上要照它摆）
      if (kbPx) {
        try {
          localStorage.setItem(KB_KEY, String(kbPx));
        } catch (e) {}
      }
      root.removeAttribute("data-kfs-kb");
      fitShells("", "");
      window.dispatchEvent(new CustomEvent("kfs-kb", { detail: { open: false } }));
    }
  };
  const schedule = () => {
    if (!raf) raf = requestAnimationFrame(update);
  };
  vv.addEventListener("resize", schedule);
  vv.addEventListener("scroll", schedule);
  window.addEventListener("focusin", schedule);
  window.addEventListener("focusout", () => setTimeout(schedule, 60));
  // 框里报了一声开始打字、不打了（手帐本子，见 typingHere）：再看一遍。
  // 外壳刚摆出来（App、Gate 摆好的时候也报这一声）：键盘要是正开着，把新摆出来的这一层也铺好
  window.addEventListener("kfs-kbcheck", schedule);
}
