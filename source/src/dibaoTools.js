// =====================================================
// 他翻邸报（dibao_read）、收邸报（dibao_keep）。12 月 1 日定的（见 dibao.js、开发说明“邸报”那几节）：
//   - 名帖里一段【邸报】（她改过的稿子，见 prompt/system.js 的 DIBAO_SECTION），想看就看，不是作业；
//   - dibao_read：不写编号列出这几天的、一直收着的；写编号读那一份（长的分几回读）；
//   - dibao_keep：收起来（记成他收的），也能不收，只能取消他自己收的；
//   - 读过的记一笔（小抄里的 seen：译文、原文各读到第几回），列单子的时候标出来；【此刻】里有没看过的才附一行（unreadDibao）。
// 路子同翻库（bookTools.js）：他回到一半要翻，回话停在 tool_use 上；手机（App.jsx 的 settleCalls）、家里的闹钟（alarm/wake.js）替他办，
// 把结果递回去，他接着说。一样记成 { id, name, input, out, err, note, card: [] }，note 是聊天里那一行小字。
// 同一样调用可能两台设备都替他办（别的设备发的、这台替它放）：写的只有收藏、读过的记号，办两回结果一样（记号取大的）。
// =====================================================
import { readItem, packItem, itemKey, textKey, origKey, DIBAO_ITEM, CHUNK_MARK, KEEP_DAYS, daysApart, plainText } from "./dibao.js";

export const PART_MAX = 12000; // 一回最多读多少字
const LIST_MAX = 60;

export const DIBAO_READ = {
  name: "dibao_read",
  description:
    "翻邸报。不写 id：列出这几天捞回来的、和一直收着的，一份一行（编号｜标题｜出处｜哪天｜多少字｜谁收着｜你看了没）。写 id：读那一份的译文；长的分几回读，part 写第几回（从 1 起）。lang 写 orig 读原文。只能看，不能改。",
  input_schema: {
    type: "object",
    properties: {
      id: { type: "string", description: "那一份的编号（列出来的单子里有）。不写就是列单子。" },
      part: { type: "integer", description: "读第几回，从 1 起。不写就是第 1 回。" },
      lang: { type: "string", enum: ["zh", "orig"], description: "zh 读译文（不写就是这个），orig 读原文。" },
    },
  },
};
export const DIBAO_KEEP = {
  name: "dibao_keep",
  description: "收藏或者不收邸报里的一份。id 写编号；keep 写 true 是收，false 是不收了。你收的会标着是你收的。她收的那几份你取消不了，只能取消你自己收的。",
  input_schema: {
    type: "object",
    properties: {
      id: { type: "string", description: "那一份的编号。" },
      keep: { type: "boolean", description: "true 收，false 不收了。" },
    },
    required: ["id", "keep"],
  },
};
export const DIBAO_TOOLS = [DIBAO_READ, DIBAO_KEEP];
export const DIBAO_NAMES = new Set(DIBAO_TOOLS.map((t) => t.name));
export const isDibaoCall = (c) => !!(c && DIBAO_NAMES.has(c.name));
export const DIBAO_NOTE = { list: "翻了邸报", read: (t) => `读了邸报：《${t}》`, keep: "收了一份邸报", unkeep: "不留一份邸报了", fail: "想翻邸报，没翻成" };
const WHO = { her: "她收着", him: "你收着" };

// 这三天的（桌上那几册）：同手机那头 dibao.js 的 deskOf
const fresh = (it, today) => !!it.day && daysApart(it.day, today) < KEEP_DAYS;
// 能翻的：这三天的、一直收着的
export const shelfOf = (items, today) => items.filter((it) => fresh(it, today) || it.keep);

// 一份字分成几回读：先照一段一段译的分界（\f）切，凑到 PART_MAX 为一回；一段太长的再照空行切
export function partsOf(text) {
  const blocks = [];
  for (const chunk of String(text || "").split(CHUNK_MARK)) {
    const c = chunk.replace(/^\n+|\n+$/g, "");
    if (!c) continue;
    if (c.length <= PART_MAX) blocks.push(c);
    else {
      let cur = "";
      for (const p of c.split(/\n{2,}/)) {
        if (cur && cur.length + p.length + 2 > PART_MAX) {
          blocks.push(cur);
          cur = "";
        }
        cur = cur ? cur + "\n\n" + p : p.slice(0, PART_MAX * 2);
      }
      if (cur) blocks.push(cur);
    }
  }
  const parts = [];
  for (const b of blocks) {
    const last = parts.length ? parts[parts.length - 1] : null;
    if (last != null && last.length + b.length + 2 <= PART_MAX) parts[parts.length - 1] = last + "\n\n" + b;
    else parts.push(b);
  }
  return parts;
}

// 他看了没（小抄里的 seen：{ at, zh: 读到第几回, orig: 读到第几回 }）
export function seenSay(it, nZh, nOrig) {
  const s = it.seen;
  if (!s || !(s.zh || s.orig)) return "没看过";
  if ((s.zh && s.zh >= nZh) || (s.orig && nOrig && s.orig >= nOrig)) return "看过了";
  if (s.zh) return `译文读到第 ${s.zh} 回（一共 ${nZh} 回）`;
  return `原文读到第 ${s.orig} 回（一共 ${nOrig} 回）`;
}
// 【此刻】里那一行要的数：这三天的里头他一眼没看过的
export const unreadDibao = (items, today) => items.filter((it) => fresh(it, today) && !(it.seen && (it.seen.zh || it.seen.orig))).length;

// 替他办一样。io：{ items: 所有的小抄（readItem 过的）, text(id), orig(id), save(编号, { keep } 或 { seen }), today, at }
export async function doDibao(name, input, io) {
  const inp = input && typeof input === "object" ? input : {};
  const all = io.items;
  const id = typeof inp.id === "string" ? inp.id.trim() : "";
  const it = id ? all.find((x) => x.id === id) : null;
  if (name === DIBAO_KEEP.name) {
    if (!it) return { out: id ? `邸报里没有编号是“${id}”的一份（过了三天没收的会清掉）。不写 id 调 dibao_read 看看眼下有哪几份。` : "id 要写那一份的编号。", note: DIBAO_NOTE.fail, err: true };
    const want = inp.keep === true || inp.keep === "true";
    if (want) {
      if (it.keep) return { out: `《${it.title}》本来就收着（${it.keep.who === "him" ? "你收的" : "她收的"}）。`, note: "", err: false };
      await io.save(it.id, { keep: { who: "him", at: io.at } });
      return { out: `收起来了：《${it.title}》。她那边看得到这一份是你收的，过了三天也不会清掉。`, note: DIBAO_NOTE.keep, err: false };
    }
    if (!it.keep) return { out: `《${it.title}》本来就没收着。`, note: "", err: false };
    if (it.keep.who !== "him") return { out: `《${it.title}》是她收的，你取消不了。`, note: "", err: true };
    await io.save(it.id, { keep: null });
    return { out: `不留了：《${it.title}》。${fresh(it, io.today) ? "过了三天就会清掉。" : "它是三天以前的，这就清掉了。"}`, note: DIBAO_NOTE.unkeep, err: false };
  }
  // dibao_read
  const shelf = shelfOf(all, io.today);
  if (!id) {
    if (!shelf.length) return { out: "邸报里眼下一份都没有：这几天还没捞回来，也没有收着的。", note: DIBAO_NOTE.list, err: false };
    const order = shelf.slice().sort((a, b) => (a.day === b.day ? a.at - b.at : a.day < b.day ? 1 : -1)).slice(0, LIST_MAX);
    const lines = [];
    for (const x of order) {
      const zh = (await io.text(x.id)) || x.gist || "";
      const nZh = partsOf(zh).length || 1;
      const nOrig = partsOf((await io.orig(x.id)) || "").length;
      // 多少字：存的时候记了的照记的；早先（11 月 30 日那几份）没记，现数译文（12 月 2 日他说单子上是问号）
      const n = x.n || Array.from(plainText(zh)).length;
      lines.push(`${x.id}｜${x.title}｜${x.site}｜${x.day}｜${n || "?"} 字｜${x.keep ? WHO[x.keep.who] : "没收"}｜${seenSay(x, nZh, nOrig)}`);
    }
    const nFresh = shelf.filter((x) => fresh(x, io.today)).length;
    return {
      out: `邸报：这三天的 ${nFresh} 份${shelf.length > nFresh ? `、早先收着的 ${shelf.length - nFresh} 份` : ""}（编号｜标题｜出处｜哪天｜多少字｜谁收着｜你看了没）。读哪一份就写它的编号：\n${lines.join("\n")}`,
      note: DIBAO_NOTE.list,
      err: false,
    };
  }
  if (!it || !shelf.includes(it)) return { out: `邸报里没有编号是“${id}”的一份（过了三天没收的会清掉）。不写 id 调一回看看眼下有哪几份。`, note: DIBAO_NOTE.fail, err: true };
  const lang = inp.lang === "orig" ? "orig" : "zh";
  const text = lang === "orig" ? (await io.orig(it.id)) || "" : (await io.text(it.id)) || it.gist || "";
  if (lang === "orig" && !text) return { out: it.lang === "zh" ? `《${it.title}》原文本来就是中文的，译文就是原文，不写 lang 读就是。` : `《${it.title}》没留原文。`, note: DIBAO_NOTE.fail, err: true };
  const parts = partsOf(text);
  if (!parts.length) return { out: `《${it.title}》的正文还没同步过来，过一会儿再读。`, note: DIBAO_NOTE.fail, err: true };
  const p = Math.min(Math.max(1, Math.floor(Number(inp.part)) || 1), parts.length);
  const head = [
    `《${it.title}》${lang === "orig" ? "（原文）" : ""}`,
    `出处：${it.site}${it.org ? `（${it.org}）` : ""}　${it.cat ? it.cat + "　" : ""}${it.day}`,
    ...(it.by ? [`作者：${it.by}`] : []),
    // 配图：读第 1 回的时候图跟着这一回递给他（12 月 2 日她定的；寄的时候见 game/jianghu.js 的 apiBlocks），后面几回只写一句
    ...(it.pic ? [p === 1 ? `配图附在这一回最后${it.cap ? `（图注：${it.cap}）` : ""}。` : `配了一张图${it.cap ? `（图注：${it.cap}）` : ""}，读第 1 回的时候附过。`] : []),
    `原文链接：${it.url}`,
    ...(it.keep ? [it.keep.who === "him" ? "你收着这一份。" : "她收着这一份。"] : []),
    parts.length > 1 ? `—— 第 ${p} 回，一共 ${parts.length} 回 ——` : "",
  ].filter(Boolean);
  const tail = p < parts.length ? `\n\n（这一回到这儿。还有 ${parts.length - p} 回，part 写 ${p + 1} 接着读。）` : it.cut ? "\n\n（到这儿完了。原文太长或者后面没译成，只译了前面这些。）" : "\n\n（完。）";
  // 读过的记一笔：取大的（两台设备都替他办、他回头重读前面的，都不往回记）
  const seen = { ...(it.seen || {}) };
  if (!(seen[lang] >= p)) {
    seen[lang] = p;
    seen.at = io.at;
    await io.save(it.id, { seen });
  }
  return { out: `${head.join("\n")}\n\n${parts[p - 1]}${tail}`, note: DIBAO_NOTE.read(it.title), err: false, ...(it.pic && p === 1 ? { pic: it.id } : {}) };
}

// 替他办他调的那几样（还没结果的），回新的一份。io 同上，items 是个取单子的函数（要办的时候才取）
export async function runDibaoCalls(calls, io) {
  const out = [];
  const said = new Set();
  let items = null;
  for (const c of calls || []) {
    if (!isDibaoCall(c) || typeof c.out === "string") {
      out.push(c);
      continue;
    }
    const input = c.input && typeof c.input === "object" ? c.input : {};
    let r;
    try {
      if (!items) items = await io.items();
      const save = async (sid, patch) => {
        await io.save(sid, patch);
        items = items.map((x) => {
          if (x.id !== sid) return x;
          const y = { ...x, ...patch };
          if (!y.keep) delete y.keep;
          return y;
        });
      };
      r = await doDibao(c.name, input, { ...io, items, save });
    } catch (e) {
      if (e && (e.code === "badlogin" || e.code === "secret")) throw e;
      r = { out: "这会儿翻不了（开封府的存档出了岔子），跟她说一声，过一会儿再试。", note: DIBAO_NOTE.fail, err: true };
    }
    let note = r.note || "";
    if (note && said.has(note)) note = "";
    if (note) said.add(note);
    // pic：这一回要附的配图是哪一份的（只记编号，图本身不进对话，寄的时候照编号去存档里取，见 dibaoPicBlock）
    out.push({ ...c, input, out: r.out, err: !!r.err, note, card: [], ...(r.pic ? { pic: r.pic } : {}) });
  }
  return out;
}

// 回话写到长度上限被截断、没停在调工具上：不替他办
export const cutDibao = (c) => ({ ...c, out: "（这一步没写完，没办成。要翻的话重新调一次。）", err: true, note: DIBAO_NOTE.fail, card: [] });

// 存档那一头：手机（store）、闹钟（它的 store）都是 { keys, get, set } 这样的
export function dibaoIo(st, today, at) {
  return {
    items: async () => {
      const out = [];
      for (const k of st.keys(DIBAO_ITEM)) {
        const it = readItem(await st.get(k));
        if (it) out.push(it);
      }
      return out;
    },
    text: async (id) => (await st.get(textKey(id))) || "",
    orig: async (id) => (await st.get(origKey(id))) || "",
    // 写之前照存档里眼下那一份改（别处同时改了的，不盖掉）：patch 里写了哪样动哪样（keep 写 null 是不收了）
    save: async (id, patch) => {
      const cur = readItem(await st.get(itemKey(id)));
      if (!cur) return;
      const next = { ...cur, ...patch };
      if (!next.keep) delete next.keep;
      await st.set(itemKey(id), packItem(next));
    },
    today,
    at,
  };
}
