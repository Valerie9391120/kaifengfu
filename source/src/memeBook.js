// =====================================================
// 表情包库（2026 年 11 月 29 日搬进开封府的；原来是烤进包里的 49 张，加上每回开机去仓库读 README 认新添的）。
// 她在表情包面板头一格的加号里进管理页，自己传图；名字、图上文字、适用情绪都是他看着图写的
// （开封府把图和 MEME_DESC_RULE 那段要求单独寄给他一回，见 App.jsx 的 describeMeme），她可以改、可以叫他重写。
// **没有名字的不进面板、不进他的单子**（他是照名字发的）。
//
// 一张记成 { file, name, text, tone, pic }：
//   file  这一张的编号，到处拿它认（她发的那一条 { kind: "meme", file }、他回话里的 { type: "meme", file }）。
//         原来那批是文件名（pig_gaodiaoluguo.jpg）；她在开封府里添的是 "u" 开头的一串，不给人看
//   name  名字。给人看的；他发的时候跟在号后头写，当核对用（见下面“号”那一段）。库里不能重、里头不带空白和方括号竖线
//   no    号（1、2、3……）：他发表情包照它认。不存在这一份里，另存一份（见下面），读出来以后才挂在每一张上
//   text  图上文字（没有就是空的）     tone  适用情绪
//   pic   她添的才有：图存在 kfs2:memes:<file>（一张一条）。原来那批的图在包里（MEME_MAP）或者仓库里
//
// 存法（加密了跟着云端走）：
//   kfs2:memes          { v: 1, list: [...], gone: [...] }
//   kfs2:memes:<file>   她添的那张图（长边 PIC_SIDE 的 jpeg，data URL）
//   kfs2:memeno         { v: 1, map: { <file>: 号 } }   每一张的号（2026 年 12 月 10 日添的）
// list 是库里眼下有的，照面板上的先后；gone 是删掉的（旧聊天里发过的照样显示、照样叫得出名字，面板和他的单子里没有了，图留着）。
// 从没动过（没有 kfs2:memes）：就是烤进来的那一批。仓库 README 里有、库里和 gone 里都没有的，照旧认，排在最后（见 withExtras）。
//
//
// 号（2026 年 12 月 10 日，她的主意：名字只当描述，认哪一张靠一个不变的号）：
//   原来他是照名字发的（[MEME:名字]）。她给一张改了名，他照聊天记录里留着的旧名字写（他自己以前发的、以前翻库翻到的，
//   都是当时的名字），落地的时候认不出，那一条就成了“暂时显示不了”，她把名字改回去也不好使（只在落地那一下认一回）。
//   现在每一张有一个号：添的时候给，不改、删了也不再给别的用。他写 [MEME:号-名字]（单子里那一项原样抄）：
//   号做主；号后头的名字只当核对——它要是正好是**别的一张**眼下的名字，多半是号抄错了，照名字认；
//   只写号、只写名字（旧写法、没更新的闹钟）、照编号写的（最早那批）也都认。认的规矩见 findMeme。
//   号和名字之间用短横不用空格：旧的拆法（没更新的闹钟、通知的小后端）认记号的时候不许里头有空白，这样写它们也拆得出。
//   号另存一份（kfs2:memeno），不放进 kfs2:memes：没更新的那头存表情包库的时候不认得多出来的东西、会把它丢掉，
//   另存的这一份它碰不着。没有号的（头一回、别的设备新添的、仓库里新认的）照先后从最大的号往后给，哪台设备算出来都一样。
//
// 这里只管纯算的，手机那头（App.jsx）和家里的闹钟（alarm/wake.js）都用。
// =====================================================

export const MEME_BOOK_KEY = "kfs2:memes";
export const MEME_NO_KEY = "kfs2:memeno";
export const memePicKey = (file) => `${MEME_BOOK_KEY}:${file}`;
export const MEME_NAME_MAX = 16; // 名字最多几个字
export const MEME_DESC_MAX = 100; // 图上文字、适用情绪各最多这么多字
export const MEME_MAX = 1000; // 保险：她说不设上限，这个数只防单子坏了以后没完没了
export const PIC_SIDE = 400; // 她添的图长边压到多少（寄给他的也是这一张）
export const isOwnMeme = (file) => /^u[0-9a-z]+$/.test(String(file || ""));

// 名字：空白都去掉，方括号、书名号、竖线去掉，最多 MEME_NAME_MAX 个字。空的回 ""
export function memeName(s) {
  const t = String(s == null ? "" : s).replace(/[\s\[\]【】「」『』｜|]/g, "");
  return Array.from(t).slice(0, MEME_NAME_MAX).join("");
}
// 图上文字、适用情绪：折行和连着的空白收成一个空格，头尾去掉，竖线换成顿号，最多 MEME_DESC_MAX 个字
export function memeDesc(s) {
  const t = String(s == null ? "" : s).replace(/\s+/g, " ").replace(/[｜|]/g, "、").trim();
  return Array.from(t).slice(0, MEME_DESC_MAX).join("").trim();
}
// 图上文字写的是“无”“没有”这一类：当没有
const noText = (s) => /^(无|没有|沒有|无字|没有字|none|n\/a|-|—)[。.]?$/i.test(s);
// 比名字的时候：空白不算（原来那批的名字她是手写在 README 里的，万一带着空格）
const squash = (s) => String(s == null ? "" : s).replace(/\s+/g, "");

const row = (e, own) => {
  if (!e || typeof e !== "object" || typeof e.file !== "string" || !e.file || /[\s\[\]]/.test(e.file)) return null;
  const pic = !!e.pic && isOwnMeme(e.file);
  return {
    file: e.file,
    // 她添的照规矩收拾；原来那批照 README 里写的原样留着
    name: pic || own ? memeName(e.name) : String(e.name == null ? "" : e.name).trim(),
    text: pic || own ? memeDesc(e.text) : String(e.text == null ? "" : e.text).trim(),
    tone: pic || own ? memeDesc(e.tone) : String(e.tone == null ? "" : e.tone).trim(),
    ...(pic ? { pic: true } : {}),
  };
};
const rows = (arr, seen) => {
  const out = [];
  for (const x of Array.isArray(arr) ? arr : []) {
    const e = row(x);
    if (!e || seen.has(e.file)) continue;
    seen.add(e.file);
    out.push(e);
    if (out.length >= MEME_MAX) break;
  }
  return out;
};

// 存着的那一份 → { list, gone, saved }。没有、坏了的：烤进来的那一批（saved 是 false）
export function readMemeBook(raw, baked = []) {
  let d = null;
  try {
    d = raw ? JSON.parse(raw) : null;
  } catch (x) {
    d = null;
  }
  if (!d || typeof d !== "object" || !Array.isArray(d.list)) return { list: rows(baked, new Set()), gone: [], saved: false };
  const seen = new Set();
  const list = rows(d.list, seen);
  return { list, gone: rows(d.gone, seen), saved: true };
}
const lean = (e) => ({ file: e.file, name: e.name || "", text: e.text || "", tone: e.tone || "", ...(e.pic ? { pic: 1 } : {}) });
export const packMemeBook = (book) => JSON.stringify({ v: 1, list: (book.list || []).map(lean), gone: (book.gone || []).map(lean) });

// ---- 号 ----
const validNo = (n) => Number.isInteger(n) && n >= 1 && n <= 999999;
// 存着的那一份号 → { 编号: 号 }。没有、坏了的：空的
export function readMemeNos(raw) {
  let d = null;
  try {
    d = raw ? JSON.parse(raw) : null;
  } catch (x) {
    d = null;
  }
  const map = {};
  if (d && typeof d === "object" && d.map && typeof d.map === "object") {
    for (const f of Object.keys(d.map)) if (validNo(d.map[f])) map[f] = d.map[f];
  }
  return map;
}
export const packMemeNos = (nos) => JSON.stringify({ v: 1, map: nos || {} });
// 给整本对上号 → { book（每一张挂着 no）, nos（整份号）, changed（有没有新给的号，有就该存） }。
// 存着号的照存着的；没有的（还有跟前面的撞了号的）照先后——库里的在前、删掉的在后——从最大的号往后给。
// nos 里有、这本里没有的那些（别的设备上的、早就清掉的）原样留着：它们的号不再给别的用
export function withNos(book, nos = {}) {
  const map = { ...(nos || {}) };
  let max = 0;
  for (const f of Object.keys(map)) if (map[f] > max) max = map[f];
  const used = new Set();
  let changed = false;
  let same = true;
  const fix = (e) => {
    let n = map[e.file];
    if (!validNo(n) || used.has(n)) {
      n = ++max;
      map[e.file] = n;
      changed = true;
    }
    used.add(n);
    if (e.no === n) return e;
    same = false;
    return { ...e, no: n };
  };
  const list = (book.list || []).map(fix);
  const gone = (book.gone || []).map(fix);
  return { book: same ? book : { ...book, list, gone }, nos: changed ? map : nos || {}, changed };
}
// 眼下的整本：存着的那一份，加上仓库里新认的，对上号
export const viewOf = (book, extras, nos) => withNos(withExtras(book, extras), nos);

// 仓库 README 里有、库里和删掉的里头都没有的：照旧认，排在最后（文件名一样、只是扩展名不同的不算新的，同原来 newMemesFrom 的规矩）
const stemOf = (f) => String(f || "").toLowerCase().replace(/\.[a-z0-9]+$/, "");
export function withExtras(book, extras = []) {
  const known = new Set(book.list.concat(book.gone).map((e) => stemOf(e.file)));
  const add = [];
  for (const x of extras || []) {
    const e = row(x);
    if (!e || isOwnMeme(e.file) || known.has(stemOf(e.file))) continue;
    known.add(stemOf(e.file));
    add.push(e);
  }
  return add.length ? { ...book, list: book.list.concat(add) } : book;
}

// 有名字才算数：面板上摆的、他单子里的
export const named = (e) => !!(e && e.name);
export const usable = (book) => ((book && book.list) || []).filter(named);
// 照编号找（库里的、删掉的都找：旧聊天里发过的那张叫什么）
export function lookupMeme(book, file) {
  if (!book || !file) return null;
  return book.list.find((e) => e.file === file) || book.gone.find((e) => e.file === file) || null;
}
// 他写的 [MEME:……] 认成哪一张（规矩的来历见文件头“号”那一段）：
//   一、照编号：原来那批他写的是文件名；被掐断的那一条写回去的也是编号（reply.js 的 rawOf）。删掉的、没名字的也认（旧记录里有）
//   二、整个就是库里某一张眼下的名字：就是它（旧写法；名字自己是一串数、或者数开头的也落在这儿）
//   三、开头是号（前头带不带 #、№ 都行），后头跟不跟名字都行、中间隔着短横空格竖线什么的都行：
//        号后头的名字正好是**别的一张**眼下的名字 → 号多半抄错了，照名字认；
//        不然照号认（名字是旧的、写岔了的都不碍事）。号在库里没有（没这个号、那张删了）→ 照后头的名字认
//   只在库里眼下有名字的里头找（二、三）：删掉的不能再发
const NO_TOKEN = /^[#＃№]?\s*([0-9０-９]{1,6})(?:[\s\-－—–_·.．:：,，、｜|/]+(.*))?$/;
const halfDigits = (t) => t.replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));
export function findMeme(book, token) {
  const t = String(token == null ? "" : token).trim().replace(/^[「『“"]+|[」』”"]+$/g, "");
  if (!book || !t) return null;
  const byFile = lookupMeme(book, t);
  if (byFile) return byFile;
  const live = usable(book);
  const byName = (x) => {
    const n = squash(x);
    return n ? live.find((e) => squash(e.name) === n) || null : null;
  };
  const whole = byName(t);
  if (whole) return whole;
  const m = NO_TOKEN.exec(t);
  if (!m) return null;
  const no = Number(halfDigits(m[1]));
  const rest = (m[2] || "").replace(/^[「『“"]+|[」』”"]+$/g, "");
  const named2 = byName(rest);
  const byNo = live.find((e) => e.no === no) || null;
  return named2 || byNo;
}
// 这一项是不是还没认出来的（存着的是他写的那几个字，不是哪一张的编号）：画的时候、寄给他的时候再认一回
export const looseMeme = (book, file) => !!file && !lookupMeme(book, file);
// 他这一回里的表情包：[MEME:号-名字] 换成那一张的编号。认不出的原样留着（画的时候再认一回，见 chat/Bubble.jsx；还认不出就说一声库里没有）
export const settleMemes = (items, book) =>
  (items || []).map((it) => {
    if (!it || it.type !== "meme") return it;
    const e = findMeme(book, it.file);
    return e && e.file !== it.file ? { ...it, file: e.file } : it;
  });
// 添一张（她传的图，还没有名字）。排最前面。回新的一份
export function addMeme(book, file) {
  if (!isOwnMeme(file) || lookupMeme(book, file) || book.list.length >= MEME_MAX) return null;
  return { ...book, list: [{ file, name: "", text: "", tone: "", pic: true }].concat(book.list) };
}
// 名字有没有被库里别的占着
export const nameTaken = (book, name, file) => {
  const n = squash(name);
  return !!n && book.list.some((e) => e.file !== file && squash(e.name) === n);
};
// 名字重了的时候往后添个数：等你、等你2、等你3
export function freeName(book, name, file) {
  const base = memeName(name);
  if (!base || !nameTaken(book, base, file)) return base;
  for (let i = 2; i < 1000; i++) {
    const tail = String(i);
    const n = Array.from(base).slice(0, MEME_NAME_MAX - tail.length).join("") + tail;
    if (!nameTaken(book, n, file)) return n;
  }
  return "";
}
// 写上名字、图上文字、适用情绪（他写回来的、她自己改的都走这儿）。
// 回 { book } 改了；{ why: "name" } 没名字；{ why: "dup" } 名字跟库里别的重了；null 没有这一张、没变
export function describeMeme(book, file, d) {
  const e = book.list.find((x) => x.file === file);
  if (!e) return null;
  const name = memeName(d && d.name);
  const text = memeDesc(d && d.text);
  const tone = memeDesc(d && d.tone);
  if (!name) return { why: "name" };
  if (nameTaken(book, name, file)) return { why: "dup" };
  const t = noText(text) ? "" : text;
  if (name === e.name && t === e.text && tone === e.tone) return null;
  return { book: { ...book, list: book.list.map((x) => (x.file === file ? { ...x, name, text: t, tone } : x)) } };
}
// 删掉几张：挪到 gone 里（旧聊天里照样显示）。还没名字的直接没了（没发过，留着没用），回 { book, dead }：dead 是图也该删的那几张
export function dropMemes(book, files) {
  const pick = new Set(files || []);
  const out = book.list.filter((e) => pick.has(e.file));
  if (!out.length) return null;
  const keep = out.filter(named);
  return {
    book: { list: book.list.filter((e) => !pick.has(e.file)), gone: keep.concat(book.gone).slice(0, MEME_MAX) },
    dead: out.filter((e) => !named(e) && e.pic).map((e) => e.file),
  };
}
// 移到最前：挑中的那几张照原来的先后排到最前面
export function frontMemes(book, files) {
  const pick = new Set(files || []);
  const head = book.list.filter((e) => pick.has(e.file));
  if (!head.length) return null;
  const list = head.concat(book.list.filter((e) => !pick.has(e.file)));
  return list.every((e, i) => e === book.list[i]) ? null : { ...book, list };
}

// ---- 提示词（她过目的；要动先把前后对照给她看）----
// 【回复格式】里发表情包那一条
export const MEME_RULE = "想发表情包就单独一行写 [MEME:号-名字]（号和名字照表情包库里的那一项原样抄），它会单独显示成一条。只能用表情包库里有的，宁缺毋滥，不是每次都要发。";
// 一张在单子上、在他写的记号里怎么写：号-名字（还没对上号的只写名字）
export const memeTag = (e) => (e && e.no ? `${e.no}-${squash(e.name)}` : squash(e && e.name));
// 名帖最后那一段：只列号和名字
export const MEME_INDEX_HEAD = "表情包库（这里只列号和名字，一项写成“号-名字”。每张图上写了什么、适合什么心情没抄在这里：光看名字拿不准，或者想照心情找一张的时候，用 book_look 翻，book 写 memes，query 写要找的词，不写就是整本）：";
export const MEME_EMPTY = "表情包库眼下是空的，先不发表情包。";
export function memeSection(list) {
  const names = (list || []).filter(named).map(memeTag);
  return names.length ? `${MEME_INDEX_HEAD}\n${names.join("、")}` : MEME_EMPTY;
}
// 叫他看着图起名字、写描述的那一回，跟在名帖后面的那段要求
export const MEME_DESC_RULE = `【给表情包起名字、写描述】
表情包库里添了一张新图，附在后面。以后你发表情包、她发这一张给你，都是照下面写的认。

写三行，照这个格式：
名字：给这张表情包起个名字，短，一眼认得出是哪张，十个字以内；图上有字的话多半就用那句话或者它的意思。不带空格和标点括号。
图上文字：图上写的字照抄；没有字就写“无”。
适用情绪：这张适合什么心情、什么时候发，几个词，用顿号隔开，不超过四十个字。

只写这三行。【回复格式】里的规矩这一回都不作数：不写 <心声>，不拆成几条消息，不要 [SPLIT]、[MEME]、[AVATAR]、[NAME]、[DOC]、[VOICE]、[CALL] 这些记号，也不用跟她说话。`;
// 她点“重写”的那一回，接在上面那段后面
export const memeDescRedo = (e) => `上一回你写的是：
名字：${e.name}
图上文字：${e.text || "无"}
适用情绪：${e.tone || "无"}
她想让你重新写一遍，换个写法，别照抄上一回的。`;
// 名字跟库里别的重了，再问一回的时候接在后面
export const memeDescDup = (name) => `「${name}」这个名字库里已经有一张在用了，换一个不重的名字，另外两行照写。`;
// 图前面的那一行记号
export const MEME_DESC_LEAD = "〔表情包库里的新图〕";

// 他写回来的三行 → { name, text, tone }。没写出名字的回 null
export function parseMemeDesc(text) {
  const t = String(text == null ? "" : text).replace(/\r/g, "");
  const labels = "名字|图上文字|适用情绪";
  const grab = (label) => {
    const m = new RegExp(`(?:^|\\n)[ \\t>*-]*\\**${label}\\**[：:]([\\s\\S]*?)(?=\\n[ \\t>*-]*\\**(?:${labels})\\**[：:]|$)`).exec(t);
    return m ? m[1].replace(/\*+/g, "") : "";
  };
  const name = memeName(grab("名字").replace(/^[「『“"《]+|[」』”"》。.]+$/g, ""));
  if (!name) return null;
  const words = memeDesc(grab("图上文字").replace(/^[「『“"]+|[」』”"]+$/g, ""));
  return { name, text: noText(words) ? "" : words, tone: memeDesc(grab("适用情绪")) };
}

// 翻库的时候一张写成一行：最前头那一截（号-名字）就是他发的时候要抄的
export const memeLine = (e) => `${memeTag(e)}｜图上文字：${e.text || "无"}｜适用情绪：${e.tone || "无"}`;
