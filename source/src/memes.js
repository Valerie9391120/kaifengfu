import MEMES from "../static/memes.json";
import { isOwnMeme } from "./memeBook.js";

// ---------- 表情包：构建时直接烤进文件，预览环境不联网也能显示 ----------
// 仓库里的那一批（2026 年 12 月 20 日起 101 张都烤进来了，见 tools/bake_memes.py）。
// 原来只烤了头 49 张，后 52 张画面上每回现去仓库取：那个地址连不上的手机上，这一半表情包只剩一个框的边（她报的）。
export const MEME_DATA = MEMES;
export const MEME_MAP = {};
MEME_DATA.forEach((m) => {
  MEME_MAP[m.file] = m;
});
// 后补烤进来的那些（memes.json 里带 late 的；头一批没有）。它们原来是开机去仓库 README 认的“新添的”：
// 存过的单子里没有它、也没删过它的，照旧接在单子后头（见 memeBook.js 的 withExtras）。现在不用等 README 了，
// 认表情包库的地方把这一份跟 README 里新认的并在一起给过去（App.jsx、alarm/wake.js）。
// 头一批不这样：它们一直在“没存过就是这一批”的那一份里，存过的单子里没有的就是没有
export const LATE_MEMES = MEME_DATA.filter((m) => m.late).map((m) => ({ file: m.file, name: m.name, text: m.text, tone: m.tone }));

export const RAW_BASE =
  "https://raw.githubusercontent.com/Valerie9391120/meme-library/main/";

// 她在开封府里自己添的表情包（见 memeBook.js）：图存在存档里（kfs2:memes:<编号>），开机取出来记在这张表上，
// 画面上哪儿要这张图（面板、气泡、管理页）都照 memeSrc 拿。表是这一份包里共用的，App.jsx 取到一张填一张
const PICS = {};
// 这张表变了（取到一张、删了一张）叫一声：气泡里正摆着“显示不了”的那一张好跟着换成图（见 chat/Bubble.jsx 的 MemeImg）。
// 开机的时候是一张一张填的，攒一小会儿一起叫
let picsVer = 0;
let picsTimer = null;
const picSubs = new Set();
export const onMemePics = (fn) => {
  picSubs.add(fn);
  return () => picSubs.delete(fn);
};
export const memePicsVer = () => picsVer;
export const setMemePic = (file, data) => {
  const next = typeof data === "string" && data.startsWith("data:image/") ? data : null;
  if ((PICS[file] || null) === next) return;
  if (next) PICS[file] = next;
  else delete PICS[file];
  if (picsTimer) return;
  picsTimer = setTimeout(() => {
    picsTimer = null;
    picsVer++;
    picSubs.forEach((fn) => {
      try {
        fn();
      } catch (e) {}
    });
  }, 60);
};
export const memePic = (file) => PICS[file] || null;

// 这一张的图。烤进来的、她添的（图已经在这台设备上）当场就有；仓库里有、还没烤进来的（往后往仓库里新添的）给仓库的地址。
// 她添的、图还没同步到这台设备上的：没有图可给，回 null。原来这种也给仓库的地址——仓库里根本没有这个文件，
// 白取一回；那个地址连不上的手机上还一直挂着不回，气泡里只剩一个框的边
export function memeSrc(file) {
  const m = MEME_MAP[file];
  if (m) return `data:${m.mime};base64,${m.b64}`;
  if (PICS[file]) return PICS[file];
  return !file || isOwnMeme(file) ? null : RAW_BASE + file;
}

// 他发的表情包，落地的时候没认出来的（存着的是他写的那几个字：一个旧名字、抄岔了的号……，见 memeBook.js 的 findMeme）：
// 画的时候照眼下的库再认一回。怎么认是 App.jsx 给的（它手里有眼下那一本），这里只是替画面上各处转一道
let finder = null;
export const setMemeFinder = (fn) => {
  finder = typeof fn === "function" ? fn : null;
};
// 认成哪一张的编号；认不出的回 ""
export function resolveMeme(file) {
  if (!file) return "";
  if (MEME_MAP[file] || PICS[file]) return file;
  const e = finder ? finder(file) : null;
  return e && e.file ? e.file : "";
}

// ---------- README解析（部署后用来同步新表情包） ----------
// 仓库里新加的表情包：已经烤进来的不算；文件名一样、只是扩展名不同的也不算（比如 .png 和 .jpg）
const stemOf = (f) => String(f || "").toLowerCase().replace(/\.[a-z0-9]+$/, "");
export function newMemesFrom(list) {
  const known = new Set(Object.keys(MEME_MAP).map(stemOf));
  const seen = new Set();
  return list.filter((m) => {
    const st = stemOf(m.file);
    if (!m.file || known.has(st) || seen.has(st)) return false;
    seen.add(st);
    return true;
  });
}

export function parseReadme(text) {
  const out = [];
  text
    .split(/^### /m)
    .slice(1)
    .forEach((block) => {
      const lines = block.split("\n");
      const m = { name: lines[0].trim() };
      lines.forEach((raw) => {
        const l = raw.trim();
        if (l.startsWith("- File:"))
          m.file = l.slice(7).trim().replace(/`/g, "");
        else if (l.startsWith("- Text:")) m.text = l.slice(7).trim();
        else if (l.startsWith("- Tone:")) m.tone = l.slice(7).trim();
      });
      if (m.file) out.push(m);
    });
  return out;
}
