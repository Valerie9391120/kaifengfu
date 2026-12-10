import MEMES from "../static/memes.json";

// ---------- 表情包：构建时直接烤进文件，预览环境不联网也能显示 ----------
export const MEME_DATA = MEMES;
export const MEME_MAP = {};
MEME_DATA.forEach((m) => {
  MEME_MAP[m.file] = m;
});

export const RAW_BASE =
  "https://raw.githubusercontent.com/Valerie9391120/meme-library/main/";

// 她在开封府里自己添的表情包（见 memeBook.js）：图存在存档里（kfs2:memes:<编号>），开机取出来记在这张表上，
// 画面上哪儿要这张图（面板、气泡、管理页）都照 memeSrc 拿。表是这一份包里共用的，App.jsx 取到一张填一张
const PICS = {};
export const setMemePic = (file, data) => {
  if (typeof data === "string" && data.startsWith("data:image/")) PICS[file] = data;
  else delete PICS[file];
};
export const memePic = (file) => PICS[file] || null;

export function memeSrc(file) {
  const m = MEME_MAP[file];
  return m ? `data:${m.mime};base64,${m.b64}` : PICS[file] || RAW_BASE + file;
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
