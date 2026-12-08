// =====================================================
// 崇文院（见开发说明“崇文院”那一节）：南衙里一栏，他写的文档、做的网页都收在这儿，不用再翻聊天记录找。
// 2026 年 12 月 6 日夜里要的：名字她挑的（北宋的崇文院就在开封，是皇家藏书的地方，跟图画院是一对），
// 摆法也是她挑的：两样混在一起照时间排，顶上“全部／文书／网页”能筛。
// 12 月 7、8 日照她和恩师的概念图换了样子（照月份分段、一行一份不带卡片、颜色跟主题走，见 panels/ChongwenPage.jsx）。
// 规矩照图画院：每一份都自动收；删了对话，这里的还在；想删在这里长按单独删；她能改名字。
//
// 收的是这两样（都是那边的我写的；她发给他的文档不算）：
//   文书：回话里的文档块 [DOC:名字.md]……[/DOC]，对话里一样 { type: "doc", name, text }（见 docs.js、reply.js）
//   网页：走笔记本的时候他做的网页，对话里一样 { type: "page", page, title, file, edited }，整页另存 kfs2:page:<page>（见 laptop.js）
// 画在图画院、语音在藏音匣、读报在邸报，这里不重复收。
//
// 这里只有不碰页面的零件：存在哪儿、一份什么样、怎么排怎么筛、哪几份还没收。测试在 Node 里跑（tests/chongwen.test.mjs）。
// =====================================================
import { PAGE_KEY } from "./laptop.js";

// 一份：kfs2:cw:<编号>，加密了跟着云端走。
//   编号：文书 d.<那一条回话的 id>.<第几样>；网页 p.<那一页的编号（laptop.js 的 pagesOf：回话的 id.第几页）>。
//   拿它当编号：哪台设备收、收几回都落在同一条上，不会收出两份。
//   内容 { v: 1, kind, chat, at, name, title, size, edited, cut, saved }：
//   kind 文书 "doc" 还是网页 "page"；chat 哪段对话（只是记着，删了对话这一份照样在）；at 他写的时候（那一条回话的钟点）；
//   name 他起的名字（文书是文件名，网页是 <title>）；title 她改的名字（没改过是空的，摆出来的时候她改的在先）；
//   size 文书有多少字（网页不记）；edited 网页是不是他改过的一版；cut 文书是不是没写完被截断的；saved 几点收进来的
// 删了的那一份：内容换成 { v: 1, gone: true, saved }，留着这一条（别的设备、补收的时候认得出是她删的，不再收回来）
export const CW_KEY = "kfs2:cw:";
// 文书的字：收进来的时候拷一份到 kfs2:cwt:<编号>（字不大，拷一份省事：删了对话这里照样看得见，点开也不用回聊天里找那一条）。
// 网页不另拷：整页本来就单独存着（kfs2:page:<page>），删对话的时候不跟着删。
// **往后要是给删对话添上“把那段对话的网页一起删”，得先看这里收没收着那一页**
export const CW_TEXT = "kfs2:cwt:";
export const NAME_MAX = 40;
export const KINDS = ["doc", "page"];
// 顶上那三颗筛的
export const FILTERS = [
  { v: "all", t: "全部" },
  { v: "doc", t: "文书" },
  { v: "page", t: "网页" },
];

const s = (x) => (typeof x === "string" ? x : "");
const num = (x) => Math.max(0, Number(x) || 0);
// 名字：换行换成空格，两头的空白去掉，太长截短（他起的、她改的都照这个收）
export const cleanName = (t) =>
  Array.from(s(t).replace(/[\r\n]+/g, " ").trim())
    .slice(0, NAME_MAX)
    .join("");

export const docId = (msgId, j) => `d.${msgId}.${j}`;
export const pageId = (page) => `p.${page}`;
// 网页那一份的编号 → 整页存在哪（文书的给 ""）
export const pageKeyOf = (id) => (s(id).startsWith("p.") ? PAGE_KEY + s(id).slice(2) : "");

export function packEntry(e) {
  const kind = e.kind === "page" ? "page" : "doc";
  return JSON.stringify({
    v: 1,
    kind,
    chat: s(e.chat),
    at: num(e.at),
    name: cleanName(e.name),
    title: cleanName(e.title),
    size: kind === "doc" ? num(e.size) : 0,
    edited: kind === "page" && !!e.edited,
    cut: kind === "doc" && !!e.cut,
    saved: num(e.saved),
  });
}
export const packGone = (saved) => JSON.stringify({ v: 1, gone: true, saved: num(saved) });

// 读一份：认不出来的给 null；删了的给 { id, gone: true }
export function readEntry(id, text) {
  try {
    const d = JSON.parse(text);
    if (!d || d.v !== 1) return null;
    if (d.gone) return { id: String(id), gone: true };
    if (!KINDS.includes(d.kind)) return null;
    return {
      id: String(id),
      kind: d.kind,
      chat: s(d.chat),
      at: num(d.at),
      name: cleanName(d.name),
      title: cleanName(d.title),
      size: d.kind === "doc" ? num(d.size) : 0,
      edited: d.kind === "page" && !!d.edited,
      cut: d.kind === "doc" && !!d.cut,
      saved: num(d.saved),
    };
  } catch (e) {
    return null;
  }
}

// 存档里那一串（[钥匙, 内容]）→ 摆出来的那几份，从新到旧（照他写的时候；同一刻的照收进来的先后）。删了的不摆
export function listEntries(pairs) {
  const out = [];
  for (const [k, v] of pairs || []) {
    if (!k || !String(k).startsWith(CW_KEY) || v == null) continue;
    const e = readEntry(String(k).slice(CW_KEY.length), v);
    if (e && !e.gone) out.push(e);
  }
  return out.sort((a, b) => b.at - a.at || b.saved - a.saved || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0));
}

// 顶上筛的那一下：全部、只看文书、只看网页
export const filterBy = (list, which) => (which === "doc" || which === "page" ? (list || []).filter((e) => e.kind === which) : list || []);

// 摆出来叫什么：她改过的在先，没改过用他起的；都没有就照是哪一样叫
export const showName = (e) => (e && (e.title || e.name)) || (e && e.kind === "page" ? "网页" : "文档");

// 一条回话里他写的文书、做的网页：[{ id, kind, j（第几样）, name, text（文书的字）, page（网页的编号）, edited, cut }]
// 没字的文档块、太大没存下的网页（toobig）不算
export function worksIn(m) {
  const out = [];
  if (!m || m.role !== "him") return out;
  (m.items || []).forEach((it, j) => {
    if (!it) return;
    if (it.type === "doc" && s(it.text)) out.push({ id: docId(m.id, j), kind: "doc", j, name: cleanName(it.name), text: it.text, cut: !!it.cut });
    else if (it.type === "page" && s(it.page) && !it.toobig) out.push({ id: pageId(it.page), kind: "page", j, name: cleanName(it.title || it.file), page: it.page, edited: !!it.edited });
  });
  return out;
}

// 一段对话里他写过、做过的每一份（摆着的这一支、翻过去的那些版本里的都算，同图画院）：每一样多带一个 m（那一条回话）
export function worksOf(msgs, out = []) {
  (msgs || []).forEach((m) => {
    worksIn(m).forEach((w) => out.push({ ...w, m }));
    (m && m.alts ? m.alts : []).forEach((a) => {
      if (a && a.node) worksOf([a.node], out);
      if (a && a.after) worksOf(a.after, out);
    });
  });
  const seen = new Set();
  return out.filter((x) => (seen.has(x.id) ? false : (seen.add(x.id), true)));
}

// 还没收的那几份：这里还没有这一条的（删了的也算有，不再收回来）；网页还得整页存着（没存下的收了也点不开）
// has(钥匙)：存档里有没有这一条（App.jsx 里是 store.peek(…) != null）
export function toCollect(msgs, has) {
  return worksOf(msgs).filter((x) => !has(CW_KEY + x.id) && (x.kind === "doc" || has(PAGE_KEY + x.page)));
}

// 存着的一段对话（一整段字）里有没有这两样：没有的不用拆开看（绝大多数对话没有）
export const mayHaveWorks = (raw) => typeof raw === "string" && (raw.includes('"doc"') || raw.includes('"page"'));

// 南衙那一行的小字
export const cwSub = (n) => (n > 0 ? `收了 ${n} 份` : "还空着");

// ---- 那一页的摆法（2026 年 12 月 7 日照她和恩师的概念图改的）：照月份分段，一行一份不带卡片 ----
const MONTH_CN = ["一", "二", "三", "四", "五", "六", "七", "八", "九", "十", "十一", "十二"];
// 月份那一行的大字：十二月
export const monthName = (m) => `${MONTH_CN[m - 1] || ""}月`;
// 序号、份数：补成两位（01、09、15）；过了九十九照原样写
export const pad2 = (n) => String(Math.max(0, Math.floor(Number(n) || 0))).padStart(2, "0");
// 每行最右那个日期：12.06（哪一年看月份那一行）
export function dayOf(ms) {
  const d = new Date(ms);
  return `${pad2(d.getMonth() + 1)}.${pad2(d.getDate())}`;
}
// 照月份分段（list 已经是新的在前）：[{ key: "2026-12", year, month, items }]，段里、段和段之间都还是新的在前
export function byMonth(list) {
  const out = [];
  for (const e of list) {
    const d = new Date(e.at);
    const year = d.getFullYear();
    const month = d.getMonth() + 1;
    const last = out[out.length - 1];
    if (last && last.year === year && last.month === month) last.items.push(e);
    else out.push({ key: `${year}-${pad2(month)}`, year, month, items: [e] });
  }
  return out;
}
// 每份名字底下那一行小字：文书写多少字（没写完的说一声），网页写“网页”（改过的一版说一声）。日期不在这一行，在最右
// chars：多少字怎么写（页面上用 util.js 的 fmtChars）
export function kindLine(e, chars) {
  if (e.kind === "page") return e.edited ? "网页 · 改过的一版" : "网页";
  return `文书 · ${chars(e.size)}${e.cut ? " · 没写完" : ""}`;
}

