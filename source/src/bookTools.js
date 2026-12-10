// =====================================================
// 翻库（book_look）：他自己翻表情包库、翻他的头像册。2026 年 11 月 29 日她定的：
//   - 表情包库：名帖里只列号和名字（见 memeBook.js 的 memeSection），图上文字、适用情绪要用的时候再翻；
//   - 他的头像册：名帖里一张都不抄，只说有这么一本，想换头像了翻一遍整本（见 hisBook.js 的 hisSection）。
// 两边共用这一样工具。只读：一个字不写，库里的东西只有她在界面上能动。
// 路子同翻日记、翻梦廊：他回到一半要翻，回话停在 tool_use 上；手机（App.jsx 的 settleCalls）、家里的闹钟（alarm/wake.js）替他翻，
// 把翻到的递回去，他接着说。一样记成 { id, name, input, out, err, note, card: [] }，note 是聊天里那一行小字。
// =====================================================
import { usable, memeLine } from "./memeBook.js";
import { pickable } from "./hisBook.js";

const OUT_MAX = 16000; // 一回最多递多少字
const TERMS_MAX = 5;

export const BOOK_TOOL = {
  name: "book_look",
  description:
    "翻库。book 写 memes：翻表情包库，一张一行（号-名字｜图上文字｜适用情绪）；query 写要找的词（一个名字、图上的字、一种心情，空格隔开几个词表示都得有），不写就是整本。book 写 avatars：翻她给你攒的头像册，整本，一张一行（名字｜画面｜氛围）。只能看，不能改。",
  input_schema: {
    type: "object",
    properties: {
      book: { type: "string", enum: ["memes", "avatars"], description: "翻哪一本：memes 表情包库，avatars 你的头像册。" },
      query: { type: "string", description: "要找的词（只对表情包库有用）。不写就是整本。" },
    },
    required: ["book"],
  },
};
export const BOOK_TOOLS = [BOOK_TOOL];
export const BOOK_NAMES = new Set([BOOK_TOOL.name]);
export const isBookCall = (c) => !!(c && BOOK_NAMES.has(c.name));
export const BOOK_NOTE = { memes: "翻了表情包库", avatars: "翻了头像册", fail: "想翻库，没翻成" };

const fit = (lines, head) => {
  const out = [];
  let n = head.length;
  for (const l of lines) {
    if (n + l.length + 1 > OUT_MAX) break;
    out.push(l);
    n += l.length + 1;
  }
  const left = lines.length - out.length;
  return `${head}\n${out.join("\n")}${left ? `\n（后面还有 ${left} 张没列出来，写个 query 找。）` : ""}`;
};

// 替他翻一样。books：{ memes: 表情包库（memeBook.js 的那一份 { list, gone }）, avatars: 他的头像册（hisBook.js 的单子） }
export function lookBook(books, input = {}) {
  const which = input && (input.book === "memes" || input.book === "avatars") ? input.book : "";
  if (!which) return { out: "book 要写 memes（表情包库）或者 avatars（你的头像册），挑一本。", note: BOOK_NOTE.fail, err: true };
  if (which === "avatars") {
    const list = pickable((books && books.avatars) || []);
    if (!list.length) return { out: "头像册里眼下还没有能换的图。", note: BOOK_NOTE.avatars, err: false };
    return {
      out: fit(list.map((e) => `${e.label}｜画面：${e.look}｜氛围：${e.mood || "无"}`), `你的头像册，一共 ${list.length} 张（名字｜画面｜氛围）。挑中了就在回复里单独一行写 [AVATAR:名字]：`),
      note: BOOK_NOTE.avatars,
      err: false,
    };
  }
  const all = usable(books && books.memes);
  if (!all.length) return { out: "表情包库眼下是空的。", note: BOOK_NOTE.memes, err: false };
  const terms = String(input.query == null ? "" : input.query).toLowerCase().split(/[\s,，、]+/).filter(Boolean).slice(0, TERMS_MAX);
  if (!terms.length) return { out: fit(all.map(memeLine), `表情包库，一共 ${all.length} 张（号-名字｜图上文字｜适用情绪）。要发就单独一行写 [MEME:号-名字]，照抄每行最前头那一截：`), note: BOOK_NOTE.memes, err: false };
  const hay = (e) => `${e.name} ${e.text} ${e.tone}`.toLowerCase();
  let hit = all.filter((e) => terms.every((t) => hay(e).includes(t)));
  let loose = false;
  if (!hit.length && terms.length > 1) {
    // 几个词凑不齐的：有一个词对得上的也列出来，说明白
    hit = all.filter((e) => terms.some((t) => hay(e).includes(t)));
    loose = hit.length > 0;
  }
  if (!hit.length) return { out: `表情包库里没找到写着“${terms.join(" ")}”的。换个词，或者不写 query 翻整本（一共 ${all.length} 张）。`, note: BOOK_NOTE.memes, err: false };
  return {
    out: fit(hit.map(memeLine), `${loose ? "几个词都有的没找到，有其中一个的" : "找到"} ${hit.length} 张（号-名字｜图上文字｜适用情绪）。要发就单独一行写 [MEME:号-名字]，照抄每行最前头那一截：`),
    note: BOOK_NOTE.memes,
    err: false,
  };
}

// 替他翻他调的那几样（还没结果的），回新的一份。books 是个取库的函数（要翻的时候才取）。一步里一样的小字只留一行
export async function runBookCalls(calls, books) {
  const out = [];
  const said = new Set();
  let got = null;
  for (const c of calls || []) {
    if (!isBookCall(c) || typeof c.out === "string") {
      out.push(c);
      continue;
    }
    const input = c.input && typeof c.input === "object" ? c.input : {};
    let r;
    try {
      if (!got) got = await books();
      r = lookBook(got, input);
    } catch (e) {
      if (e && (e.code === "badlogin" || e.code === "secret")) throw e;
      r = { out: "这会儿翻不了（开封府的存档出了岔子），跟她说一声，过一会儿再试。", note: BOOK_NOTE.fail, err: true };
    }
    let note = r.note || "";
    if (note && said.has(note)) note = "";
    if (note) said.add(note);
    out.push({ ...c, input, out: r.out, err: !!r.err, note, card: [] });
  }
  return out;
}

// 回话写到长度上限被截断、没停在调工具上：不替他翻
export const cutBook = (c) => ({ ...c, out: "（这一步没写完，没翻成。要翻的话重新调一次。）", err: true, note: BOOK_NOTE.fail, card: [] });
