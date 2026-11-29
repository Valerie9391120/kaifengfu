import { plainOf } from "../rich.js";
import { isCallMark, markText } from "../call/marks.js";
import { isWakeMark } from "../fox.js";
import { lotBrief } from "../qx/pool.js";
import { pdBrief } from "../pindou/parts.js";
import { askBanner } from "../ask.js";
import { drawKeyOf, drawImgOf } from "../draw.js";
import { touchBrief } from "../touch/parts.js";

const cut18 = (t) => (t.length > 18 ? t.slice(0, 18) + "…" : t);

export function makeTitle(msgs, memeLookup) {
  const first = msgs.find((m) => m.role === "her");
  if (!first) return "新对话";
  if (first.kind === "meme") return `[${(memeLookup(first.file) || {}).name || "表情包"}]`;
  if (first.kind === "photo") return "[照片]";
  if (first.kind === "doc") return `[文档] ${first.name || ""}`.trim().slice(0, 22);
  if (first.kind === "lot") return cut18(lotBrief(first)); // 秘戏钱匣里丢进来的一签（见 qx/pool.js）
  if (first.kind === "pindou") return cut18(pdBrief(first)); // 拼豆作里发给他的一幅（见 pindou/parts.js）
  if (first.kind === "voice") {
    const v = (first.text || "").trim();
    return v ? (v.length > 18 ? v.slice(0, 18) + "…" : v) : "[语音]";
  }
  // 名字照气泡里摆出来的字起：她头一句要是带着井号、星号的记号，名字里不带
  const t = plainOf(touchBrief(first.text || "")).replace(/\s+/g, " ").trim(); // 开头是一段触摸的（触感空间）：写“[触摸]”，不摆译文
  return t.length > 18 ? t.slice(0, 18) + "…" : t || "新对话";
}

export function makePreview(msgs) {
  // 电话里被你打断的那一行聊天里不摆（见 rows.js），这里也跳过它，摆它前面那一条（他截剩下的话）
  // 他自己醒的时候落在别的对话里、她看不见的那一行（fox.js 的 hidden）：也跳过
  let at = msgs.length - 1;
  while (at >= 0 && ((isCallMark(msgs[at]) && msgs[at].phase === "cut") || (isWakeMark(msgs[at]) && msgs[at].hidden))) at -= 1;
  const last = msgs[at];
  if (!last) return "";
  if (isCallMark(last)) return `[${markText(last)}]`;
  if (isWakeMark(last)) return last.quiet ? "[醒了一会儿]" : "[醒了]";
  if (last.role === "event") return "[换了新头像]";
  if (last.role === "her") {
    if (last.kind === "meme") return "[表情包]";
    if (last.kind === "photo") return "[照片]";
    if (last.kind === "doc") return `[文档] ${last.name || ""}`.trim();
    if (last.kind === "voice") return `[语音] ${last.text || ""}`;
    if (last.kind === "lot") return lotBrief(last);
    if (last.kind === "pindou") return pdBrief(last);
    return plainOf(touchBrief(last.text || ""));
  }
  const t = (last.items || []).find((it) => it.type === "text");
  if (t) return plainOf(t.text);
  // 江湖棋局里只调了引擎、一个字没说的那一步：写它那一步头一张卡片（见 game/jianghu.js）。
  // 只翻了日记、一个字没说的那一步：写那一行小字（见 diaryTools.js）
  if (!(last.items || []).length && last.calls && last.calls.length) {
    const card = last.calls.flatMap((c) => c.card || [])[0];
    const note = last.calls.map((c) => c.note).find(Boolean);
    return card ? `[棋局] ${card.replace(/^〔[^〕]*〕/, "")}` : note ? `[${note}]` : "[棋局]";
  }
  if ((last.items || []).some((it) => it.type === "voice")) return "[语音]";
  if ((last.items || []).some((it) => it.type === "call")) return "[来电]";
  if ((last.items || []).some((it) => it.type === "draw")) return "[画]";
  // 他做的网页（走笔记本的时候，见 laptop.js）：写那一页的名字
  const page = (last.items || []).find((it) => it.type === "page");
  if (page) return `[网页] ${page.title || ""}`.trim();
  // 他弹给她的选项卡（见 ask.js）：写头一题，跟横幅一样
  const ask = (last.items || []).find((it) => it.type === "ask");
  if (ask) return askBanner(ask.qs);
  const d = (last.items || []).find((it) => it.type === "doc");
  return d ? `[文档] ${d.name}` : "[表情包]";
}

// 所有分支里的照片（删对话时一起清掉）
export function collectImgIds(msgs, out = []) {
  msgs.forEach((m) => {
    if (m.kind === "photo" && m.imgId) out.push(m.imgId);
    // 他画的画（见 draw.js）：画好的那一张也存成照片
    (m.role === "him" ? m.items || [] : []).forEach((it, j) => {
      if (it && it.type === "draw") out.push(drawImgOf(drawKeyOf(m.id, j)));
    });
    (m.alts || []).forEach((a) => {
      if (a.node && a.node.kind === "photo" && a.node.imgId) out.push(a.node.imgId);
      if (a.node && a.node.role === "him") collectImgIds([a.node], out);
      collectImgIds(a.after || [], out);
    });
  });
  return Array.from(new Set(out));
}

// 所有分支里她发过的文档（删对话时一起清掉）
export function collectDocIds(msgs, out = []) {
  msgs.forEach((m) => {
    if (m.kind === "doc" && m.docId) out.push(m.docId);
    (m.alts || []).forEach((a) => {
      if (a.node && a.node.kind === "doc" && a.node.docId) out.push(a.node.docId);
      collectDocIds(a.after || [], out);
    });
  });
  return Array.from(new Set(out));
}
