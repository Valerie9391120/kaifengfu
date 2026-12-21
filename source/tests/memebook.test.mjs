// 表情包库（src/memeBook.js）和翻库那一样工具（src/bookTools.js）：纯算的那一部分
import {
  MEME_BOOK_KEY, MEME_NO_KEY, memePicKey, MEME_NAME_MAX, MEME_DESC_MAX, isOwnMeme, memeName, memeDesc, readMemeBook, packMemeBook, withExtras, named, usable,
  readMemeNos, packMemeNos, withNos, viewOf, looseMeme, memeTag,
  lookupMeme, findMeme, settleMemes, addMeme, nameTaken, freeName, describeMeme, dropMemes, frontMemes,
  MEME_RULE, MEME_INDEX_HEAD, MEME_EMPTY, memeSection, MEME_DESC_RULE, memeDescRedo, memeDescDup, MEME_DESC_LEAD, parseMemeDesc, memeLine,
} from "../src/memeBook.js";
import { BOOK_TOOL, BOOK_TOOLS, BOOK_NAMES, isBookCall, BOOK_NOTE, lookBook, runBookCalls, cutBook } from "../src/bookTools.js";
import { MEME_DATA, LATE_MEMES, memeSrc, memePic, setMemePic, setMemeFinder, resolveMeme, RAW_BASE, newMemesFrom, onMemePics, memePicsVer } from "../src/memes.js";
import { parseReply } from "../src/reply.js";
import { buildSystem } from "../src/prompt/system.js";
import { memeNote, memeLabel, buildMessages } from "../src/prompt/messages.js";

let pass = 0, failN = 0;
const ok = (c, m) => { if (c) { pass++; console.log("ok:", m); } else { failN++; console.log("FAIL:", m); } };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const BAKED = MEME_DATA.map((m) => ({ file: m.file, name: m.name, text: m.text, tone: m.tone }));
const PIC = "data:image/jpeg;base64,AAAA";

// ---- 存在哪 ----
ok(MEME_BOOK_KEY === "kfs2:memes" && memePicKey("uabc") === "kfs2:memes:uabc" && !"kfs2:memethumb:x".startsWith(MEME_BOOK_KEY), "单子一条、图一张一条；不跟仓库小图那几条（kfs2:memethumb:）撞");
ok(isOwnMeme("umabc123") && !isOwnMeme("pig_gaodiaoluguo.jpg") && !isOwnMeme("u") && !isOwnMeme("") && !isOwnMeme("U123"), "她添的编号是 u 开头的一串；原来那批是文件名");

// ---- 名字、描述怎么收拾 ----
ok(memeName("  等 你\n回来 ") === "等你回来" && memeName("[坏]【猫】｜|「x」") === "坏猫x" && Array.from(memeName("一".repeat(40))).length === MEME_NAME_MAX && memeName(null) === "", "名字：空白、方括号、书名号、竖线都去掉，最多十六个字");
ok(memeDesc("  开心、\n  得意 ｜ 炫耀 ") === "开心、 得意 、 炫耀" && Array.from(memeDesc("字".repeat(300))).length === MEME_DESC_MAX, "描述：折行收成空格、竖线换顿号、最多一百个字");

// ---- 没存过：烤进来的那一批 ----
const fresh = readMemeBook(null, BAKED);
ok(!fresh.saved && fresh.list.length === MEME_DATA.length && fresh.gone.length === 0 && fresh.list[0].file === MEME_DATA[0].file && fresh.list[0].name === MEME_DATA[0].name && !fresh.list[0].pic, "没存过：就是烤进来的那一批，照原来的先后");
ok(eq(readMemeBook("{坏了", BAKED).list, fresh.list) && eq(readMemeBook(JSON.stringify({ v: 1 }), BAKED).list, fresh.list), "坏了的当没存过");
ok(usable(fresh).length === MEME_DATA.length && new Set(fresh.list.map((e) => e.name)).size === MEME_DATA.length, "烤进来的那一批都有名字，名字不重");

// ---- 仓库 README 里新认的 ----
const extras = [{ file: "new_one.png", name: "新来的", text: "你好", tone: "打招呼" }, { file: MEME_DATA[0].file.replace(/\.\w+$/, ".png"), name: "同名不同扩展名" }, { file: "u123abc", name: "冒充她添的" }, { name: "没文件名" }];
const withX = withExtras(fresh, extras);
ok(withX.list.length === MEME_DATA.length + 1 && withX.list[withX.list.length - 1].file === "new_one.png" && withExtras(withX, extras) === withX, "README 里新认的接在最后；扩展名不同的不算新的；认过的不再添");

// ---- 添 ----
let book = addMeme(withX, "uaaa1");
ok(book.list[0].file === "uaaa1" && book.list[0].pic === true && book.list[0].name === "" && !named(book.list[0]) && usable(book).length === withX.list.length, "添一张：排最前面，还没名字，不进面板和他的单子");
ok(addMeme(book, "uaaa1") === null && addMeme(book, "not-own.jpg") === null, "同一个编号不添第二遍；不是 u 开头的编号不添");

// ---- 写名字、图上文字、适用情绪 ----
let r = describeMeme(book, "uaaa1", { name: " 得意的 测试老鼠 ", text: "得意的测试老鼠", tone: "得意、炫耀" });
ok(r.book && r.book.list[0].name === "得意的测试老鼠" && r.book.list[0].text === "得意的测试老鼠" && r.book.list[0].tone === "得意、炫耀" && usable(r.book)[0].file === "uaaa1", "写上三样：有了名字就进面板，排最前");
book = r.book;
ok(describeMeme(book, "uaaa1", { name: "得意的测试老鼠", text: "得意的测试老鼠", tone: "得意、炫耀" }) === null && describeMeme(book, "nope", { name: "x" }) === null, "没变的、没有这一张的：不用存");
ok(describeMeme(book, "uaaa1", { name: "  ", text: "x" }).why === "name" && describeMeme(book, "uaaa1", { name: MEME_DATA[0].name }).why === "dup", "没名字的不行；名字跟库里别的重了的不行");
ok(describeMeme(book, "uaaa1", { name: "得意的测试老鼠", text: "无", tone: "得意" }).book.list[0].text === "" && describeMeme(book, "uaaa1", { name: "得意的测试老鼠", text: "没有。", tone: "x" }).book.list[0].text === "", "图上文字写的是“无”“没有”：当没有字");
ok(describeMeme(book, MEME_DATA[1].file, { name: "改了名的老图", text: "", tone: "" }).book.list.find((e) => e.file === MEME_DATA[1].file).name === "改了名的老图", "原来那批也能改");
ok(nameTaken(book, "得意的 测试老鼠", "uzzz") && !nameTaken(book, "得意的测试老鼠", "uaaa1") && !nameTaken(book, "", "x"), "名字被没被占：比的时候空白不算，自己不算");
book = addMeme(book, "uaaa2");
ok(freeName(book, "得意的测试老鼠", "uaaa2") === "得意的测试老鼠2" && freeName(book, "没人用的", "uaaa2") === "没人用的" && freeName(book, "", "uaaa2") === "", "名字重了往后添个数");
const long = "一二三四五六七八九十一二三四五六";
const book16 = describeMeme(book, "uaaa2", { name: long }).book;
ok(Array.from(freeName(addMeme(book16, "uaaa3"), long, "uaaa3")).length === MEME_NAME_MAX && freeName(addMeme(book16, "uaaa3"), long, "uaaa3").endsWith("2"), "添了数也不超过十六个字");

// ---- 存了再读 ----
const packed = packMemeBook(book);
const back = readMemeBook(packed, BAKED);
ok(back.saved && eq(back.list, book.list) && !packed.includes("base64") && JSON.parse(packed).list[1].pic === 1 && JSON.parse(packed).v === 1, "存了再读是同一份；单子里没有图，她添的记着 pic");
ok(readMemeBook(JSON.stringify({ v: 1, list: [{ file: "a.jpg", name: "甲" }, { file: "a.jpg", name: "重了" }, { name: "没编号" }, null, { file: "有 空格.jpg" }, { file: "b.jpg", name: "乙", pic: 1 }] }), BAKED).list.map((e) => e.file + (e.pic ? "+" : "")).join() === "a.jpg,b.jpg",
  "认不出的行、重了的编号不要；不是她添的编号不算带图");
ok(readMemeBook(JSON.stringify({ v: 1, list: [] }), BAKED).list.length === 0 && readMemeBook(JSON.stringify({ v: 1, list: [] }), BAKED).saved, "删光了存过的：就是空的，烤进来的那批不会自己长回来");

// ---- 认他写的 [MEME:……] ----
ok(findMeme(book, "得意的测试老鼠").file === "uaaa1" && findMeme(book, "「得意的测试老鼠」").file === "uaaa1" && findMeme(book, MEME_DATA[2].file).file === MEME_DATA[2].file && findMeme(book, MEME_DATA[2].name).file === MEME_DATA[2].file,
  "照名字认（连书名号一起抄的也认）；原来那批文件名、名字都认");
ok(findMeme(book, "没有这一张") === null && findMeme(book, "") === null && findMeme(null, "x") === null, "库里没有的不认");
const parsed = parseReply(`给你一张\n[MEME:得意的测试老鼠]\n[SPLIT]\n[MEME:${MEME_DATA[3].file}]\n[MEME:瞎编的]`);
const settled = settleMemes(parsed.items, book).filter((it) => it.type === "meme").map((it) => it.file);
ok(eq(settled, ["uaaa1", MEME_DATA[3].file, "瞎编的"]), `他这一回的表情包：名字认成编号，文件名照旧，认不出的原样留着（${settled.join()}）`);

// ---- 移到最前、删 ----
const moved = frontMemes(book, [MEME_DATA[5].file, MEME_DATA[2].file]);
ok(moved.list[0].file === MEME_DATA[2].file && moved.list[1].file === MEME_DATA[5].file && moved.list.length === book.list.length && frontMemes(moved, [MEME_DATA[2].file]) === null && frontMemes(book, ["nope"]) === null,
  "移到最前：挑中的照原来的先后排到最前面；已经在最前的、没有的不用存");
const dropped = dropMemes(book, ["uaaa1", "uaaa2", MEME_DATA[0].file, "nope"]);
ok(dropped.book.list.length === book.list.length - 3 && eq(dropped.book.gone.map((e) => e.file), ["uaaa1", MEME_DATA[0].file]) && eq(dropped.dead, ["uaaa2"]),
  "删：有名字的挪到 gone（图留着）；还没名字的连图一起删");
const after = dropped.book;
ok(lookupMeme(after, "uaaa1").name === "得意的测试老鼠" && findMeme(after, "uaaa1").file === "uaaa1" && findMeme(after, "得意的测试老鼠") === null && !usable(after).some((e) => e.file === "uaaa1"),
  "删掉的：旧聊天里照编号还叫得出名字；面板和他的单子里没有了，他照名字写也不认");
ok(dropMemes(book, ["nope"]) === null && !nameTaken(after, "得意的测试老鼠", "x"), "没有的不用存；删掉的名字腾出来了");
ok(withExtras(dropMemes(withX, ["new_one.png"]).book, extras).list.every((e) => e.file !== "new_one.png"), "仓库里新认的那张删了以后，README 里还有也不再长回来");
const afterBack = readMemeBook(packMemeBook(after), BAKED);
ok(eq(afterBack.gone, after.gone) && afterBack.gone[0].pic === true, "删掉的也存着（连是不是她添的）");

// ---- 图从哪拿 ----
setMemePic("uaaa1", PIC);
ok(memeSrc("uaaa1") === PIC && memePic("uaaa1") === PIC && memeSrc(MEME_DATA[0].file).startsWith("data:") && memeSrc("github_only.jpg") === RAW_BASE + "github_only.jpg", "图：她添的从存档里那一张拿，烤进来的在包里，别的去仓库");
setMemePic("uaaa1", null);
ok(memePic("uaaa1") === null, "图删了就没了");

// ---- 名帖 ----
ok(MEME_RULE === "想发表情包就单独一行写 [MEME:号-名字]（号和名字照表情包库里的那一项原样抄），它会单独显示成一条。只能用表情包库里有的，宁缺毋滥，不是每次都要发。", "【回复格式】里发表情包那一条（12 月 10 日起照“号-名字”写）");
ok(MEME_INDEX_HEAD === "表情包库（这里只列号和名字，一项写成“号-名字”。每张图上写了什么、适合什么心情没抄在这里：光看名字拿不准，或者想照心情找一张的时候，用 book_look 翻，book 写 memes，query 写要找的词，不写就是整本）：" && MEME_EMPTY === "表情包库眼下是空的，先不发表情包。", "名帖最后那一段的抬头；库空着时的那一句");
const sec = memeSection(book.list);
ok(sec === `${MEME_INDEX_HEAD}\n${usable(book).map((e) => e.name).join("、")}` && sec.split("\n").length === 2 && !sec.includes(".jpg") && !sec.includes("图上文字：") && !sec.includes("｜"), "那一段（还没对上号的一本）：抬头，下面一行名字，顿号隔开；没有文件名、图上文字、情绪");
ok(memeSection([]) === MEME_EMPTY && memeSection([{ file: "ux1", name: "", pic: true }]) === MEME_EMPTY, "库空着、只有没名字的：那一句");
const sys = buildSystem({ now: new Date(2026, 10, 29, 20, 0), memeList: book.list, hisAvatarName: "", memDocs: [{ name: "名帖", content: "x" }] });
ok(sys.staticText.endsWith(sec) && sys.staticText.includes(MEME_RULE) && !sys.staticText.includes("表情包索引（文件名") && !sys.staticText.includes("[MEME:文件名]") && !sys.staticText.includes(MEME_DATA[0].file),
  "名帖：最后是表情包库那一段，【回复格式】里是照“号-名字”发；一个文件名都没有");
const sysBig = buildSystem({ now: new Date(2026, 10, 29, 20, 0), memeList: Array.from({ length: 200 }, (_, i) => ({ file: "u" + i.toString(36) + "x", name: "表情包" + i, text: "图上的一句话写在这里", tone: "开心、得意、炫耀、撒娇", pic: true })), hisAvatarName: "", memDocs: [] });
const secBig = sysBig.staticText.slice(sysBig.staticText.indexOf("表情包库（"));
ok(secBig.length < 2200, `两百张的那一段不到两千二百字（${secBig.length}）`);
// 她发的那一句
ok(memeNote(lookupMeme(book, "uaaa1")) === "[她发了一张表情包：得意的测试老鼠，图上写着“得意的测试老鼠”]" && memeNote({ name: "抱抱", text: "" }) === "[她发了一张表情包：抱抱]" && memeNote(null) === "[她发了一张表情包]" && memeLabel(null) === "一张表情包",
  "她发的那一句：名字，图上写着什么；没字的只有名字；库里查不到的只说发了一张");

// ---- 叫他起名字写描述 ----
ok(MEME_DESC_RULE.startsWith("【给表情包起名字、写描述】\n") && ["名字：", "图上文字：", "适用情绪：", "只写这三行", "不写 <心声>"].every((w) => MEME_DESC_RULE.includes(w)) && MEME_DESC_LEAD === "〔表情包库里的新图〕", "写给他的那段要求：三行的格式、别的规矩这一回不作数；图前面那一行记号");
ok(memeDescRedo({ name: "抱抱", text: "", tone: "撒娇" }) === "上一回你写的是：\n名字：抱抱\n图上文字：无\n适用情绪：撒娇\n她想让你重新写一遍，换个写法，别照抄上一回的。" && memeDescDup("抱抱").includes("「抱抱」这个名字库里已经有一张在用了"), "重写、名字重了再问的那两句");
ok(eq(parseMemeDesc("名字：得意的测试老鼠\n图上文字：得意的测试老鼠\n适用情绪：得意、炫耀、小人得志"), { name: "得意的测试老鼠", text: "得意的测试老鼠", tone: "得意、炫耀、小人得志" }), "他写回来的三行");
ok(eq(parseMemeDesc("好的，写好了：\n\n**名字**: 「温馨夜晚」。\n- 适用情绪：晚安、哄睡\n- 图上文字：“温馨夜晚 做个好梦 晚安”\n就这些"), { name: "温馨夜晚", text: "温馨夜晚 做个好梦 晚安", tone: "晚安、哄睡 就这些" }) ||
  eq(parseMemeDesc("好的，写好了：\n\n**名字**: 「温馨夜晚」。\n- 适用情绪：晚安、哄睡\n- 图上文字：“温馨夜晚 做个好梦 晚安”"), { name: "温馨夜晚", text: "温馨夜晚 做个好梦 晚安", tone: "晚安、哄睡" }),
  "半角冒号、加了粗、带小横线、倒着写、名字套了书名号、前面多说了话：都认");
ok(parseMemeDesc("名字：裹毯子小猪\n图上文字：无\n适用情绪：冷、困").text === "" && parseMemeDesc("图上文字：没名字\n适用情绪：x") === null && parseMemeDesc("") === null && parseMemeDesc("名字：  \n图上文字：x") === null, "图上没字写“无”的是空的；没写出名字的不算");

// ---- 翻库 ----
ok(BOOK_TOOLS.length === 1 && BOOK_TOOL.name === "book_look" && eq(BOOK_TOOL.input_schema.properties.book.enum, ["memes", "avatars"]) && eq(BOOK_TOOL.input_schema.required, ["book"]) && BOOK_NAMES.has("book_look") && isBookCall({ name: "book_look" }) && !isBookCall({ name: "diary_read" }) && !isBookCall(null),
  "翻库那一样叫 book_look：翻表情包库（memes）、翻头像册（avatars）");
const mouse = book.list.find((e) => e.file === "uaaa1");
ok(memeLine(mouse) === "得意的测试老鼠｜图上文字：得意的测试老鼠｜适用情绪：得意、炫耀", "翻回来一张一行：名字｜图上文字｜适用情绪（还没对上号的一本；对上号的见下面“号”那一段）");
const all = lookBook({ memes: book }, { book: "memes" });
ok(!all.err && all.note === BOOK_NOTE.memes && all.note === "翻了表情包库" && all.out.includes(`一共 ${usable(book).length} 张`) && all.out.split("\n").length === usable(book).length + 1 && all.out.includes(memeLine(mouse)) && !all.out.includes(".jpg｜") && !all.out.includes("uaaa1"),
  "不写 query：整本，一张一行，没有编号");
const hit = lookBook({ memes: book }, { book: "memes", query: "得意 炫耀" });
ok(hit.out.includes("找到") && hit.out.includes("得意的测试老鼠｜") && hit.out.split("\n").length < usable(book).length, "写了词：几个词都得有");
ok(lookBook({ memes: book }, { book: "memes", query: "得意的测试老鼠 根本没有这个词xyz" }).out.includes("几个词都有的没找到，有其中一个的") && lookBook({ memes: book }, { book: "memes", query: "根本没有这个词xyz" }).out.includes("没找到"), "几个词凑不齐：有一个对得上的也列；一个都没有的照实说");
ok(!lookBook({ memes: after }, { book: "memes" }).out.includes("得意的测试老鼠") && lookBook({ memes: readMemeBook(JSON.stringify({ v: 1, list: [] }), BAKED) }, { book: "memes" }).out === "表情包库眼下是空的。", "删掉的、没名字的翻不到；空着的照实说");
ok(lookBook({ memes: book }, {}).err && lookBook({ memes: book }, { book: "photos" }).note === BOOK_NOTE.fail, "book 没写对：说明白，算没翻成");
const big = { list: Array.from({ length: 700 }, (_, i) => ({ file: "u" + i.toString(36) + "y", name: "表情" + i, text: "字".repeat(30), tone: "情".repeat(30), pic: true })), gone: [] };
const bigOut = lookBook({ memes: big }, { book: "memes" }).out;
ok(bigOut.length <= 16100 && /后面还有 \d+ 张没列出来/.test(bigOut), "太长的截住，写明还有几张");
const ran = await runBookCalls([{ id: "b1", name: "book_look", input: { book: "memes", query: "得意" } }, { id: "d1", name: "diary_read", input: {} }, { id: "b2", name: "book_look", input: { book: "memes" } }, { id: "b3", name: "book_look", input: { book: "avatars" } }, { id: "b4", name: "book_look", input: { book: "memes" }, out: "翻过了" }],
  async () => ({ memes: book, avatars: [] }));
ok(ran.length === 5 && typeof ran[0].out === "string" && ran[0].note === "翻了表情包库" && ran[1].out === undefined && ran[2].note === "" && ran[3].note === "翻了头像册" && ran[4].out === "翻过了" && eq(ran[0].card, []),
  "替他翻：只翻这一样、还没结果的；一步里一样的小字只留一行；别的工具不碰");
const broke = await runBookCalls([{ id: "b5", name: "book_look", input: { book: "memes" } }], async () => { throw new Error("坏了"); });
ok(broke[0].err && broke[0].note === BOOK_NOTE.fail, "取不到库：这一回没翻成");
let threw = false;
try { await runBookCalls([{ id: "b6", name: "book_look", input: { book: "memes" } }], async () => { throw Object.assign(new Error("x"), { code: "badlogin" }); }); } catch (e) { threw = e.code === "badlogin"; }
ok(threw, "凭据坏了往外抛（闹钟那头）");
ok(cutBook({ id: "b7", name: "book_look", input: {} }).err && cutBook({ id: "b7", name: "book_look", input: {} }).note === BOOK_NOTE.fail, "回话被截断的那一回：不替他翻");

// =====================================================
// 号（2026 年 12 月 10 日）：他发表情包照号认，名字跟着写、只当核对
// =====================================================
ok(MEME_NO_KEY === "kfs2:memeno" && !MEME_NO_KEY.startsWith(MEME_BOOK_KEY + ":") && MEME_NO_KEY !== MEME_BOOK_KEY && !MEME_NO_KEY.startsWith("kfs2:memethumb:"), "号另存一条，不跟单子、图、仓库小图那几条撞");
// ---- 给整本对上号 ----
const n0 = withNos(fresh, {});
ok(n0.changed && eq(n0.book.list.map((e) => e.no), MEME_DATA.map((_, i) => i + 1)) && Object.keys(n0.nos).length === MEME_DATA.length && n0.nos[MEME_DATA[0].file] === 1 && fresh.list[0].no === undefined,
  "头一回：照先后从 1 往后给，一张一个；原来那一本不动");
const n0again = withNos(n0.book, n0.nos);
ok(!n0again.changed && n0again.book === n0.book && n0again.nos === n0.nos && eq(withNos(fresh, n0.nos).book.list.map((e) => e.no), n0.book.list.map((e) => e.no)), "号存下以后再对：一个不变、不用再存；没挂号的那一本对出来是同样的号");
ok(eq(withNos(readMemeBook(null, BAKED), {}).nos, n0.nos), "两台设备各算各的：同一本算出来是同样的号");
// 挪了先后、删了：号跟着那一张走
const nMoved = withNos(frontMemes(n0.book, [MEME_DATA[5].file]), n0.nos);
ok(!nMoved.changed && nMoved.book.list[0].file === MEME_DATA[5].file && nMoved.book.list[0].no === 6 && nMoved.book.list[1].no === 1, "挪到最前：号不变（第六张还是 6 号）");
const nDropped = withNos(dropMemes(n0.book, [MEME_DATA[1].file]).book, n0.nos);
ok(!nDropped.changed && nDropped.book.gone[0].no === 2 && !nDropped.book.list.some((e) => e.no === 2), "删掉的那张带着它的号走，号不腾出来");
// 新添的：最大的号往后
const nAdd = withNos(addMeme(nDropped.book, "unew1"), n0.nos);
ok(nAdd.changed && nAdd.book.list[0].file === "unew1" && nAdd.book.list[0].no === MEME_DATA.length + 1 && nAdd.nos.unew1 === MEME_DATA.length + 1 && n0.nos.unew1 === undefined, "新添一张：给最大的号加一（删掉的那个 2 号不拿来用）；原来那份号不动");
// 那张彻底没了（没起名就删了）以后再添：它的号也不再给
const nGoneNos = { ...nAdd.nos };
const nNext = withNos(addMeme(nDropped.book, "unew2"), nGoneNos);
ok(nNext.book.list[0].no === MEME_DATA.length + 2 && nNext.nos.unew1 === MEME_DATA.length + 1, "单子里已经没有的那一张，号还留在那份号里，不给别的用");
// 撞了号的（两台设备各添了一张）：先来的留着，后面那张另给
const clash = withNos({ list: [{ file: "ua", name: "甲" }, { file: "ub", name: "乙" }, { file: "uc", name: "丙" }], gone: [] }, { ua: 3, ub: 3, uc: 1, uold: 9 });
ok(clash.changed && eq(clash.book.list.map((e) => e.no), [3, 10, 1]) && clash.nos.ub === 10 && clash.nos.uold === 9, "撞了号：先后在前的那张留着，后面那张给最大的号加一");
// 读、存
ok(eq(readMemeNos(packMemeNos(n0.nos)), n0.nos) && eq(readMemeNos(null), {}) && eq(readMemeNos("{坏了"), {}) && eq(readMemeNos(JSON.stringify({ v: 1, map: { a: 1, b: 0, c: "3", d: 1.5, e: -2, f: 7 } })), { a: 1, f: 7 }) && eq(readMemeNos(JSON.stringify({ v: 1 })), {}),
  "那份号存了再读是同一份；没有的、坏了的是空的；不是正整数的不要");
ok(!packMemeBook(n0.book).includes('"no"') && eq(readMemeBook(packMemeBook(n0.book), BAKED).list[0].no, undefined), "号不写进表情包库那一份里（没更新的那头存的时候会把不认得的丢掉）：另存");
// 仓库里新认的：接在后面给号
const vx = viewOf(fresh, extras, n0.nos);
ok(vx.changed && vx.book.list[vx.book.list.length - 1].file === "new_one.png" && vx.book.list[vx.book.list.length - 1].no === MEME_DATA.length + 1 && viewOf(fresh, [], n0.nos).book.list.length === MEME_DATA.length, "眼下的整本：存着的加上仓库里新认的，新认的接着往后给号");

// ---- 认他写的：号做主，名字核对 ----
let nb = withNos(book, {}).book; // uaaa2（没名字）1 号，uaaa1「得意的测试老鼠」2 号，原来那批从 3 号起（第二张改名叫“改了名的老图”的没存进 book）
const noOf = (file) => nb.list.find((e) => e.file === file).no;
const N1 = noOf("uaaa1"), NB0 = noOf(MEME_DATA[0].file), NB3 = noOf(MEME_DATA[3].file);
const fm = (t) => (findMeme(nb, t) || {}).file || null;
ok(fm(`${N1}-得意的测试老鼠`) === "uaaa1" && fm(`${N1}`) === "uaaa1" && fm(`#${N1}`) === "uaaa1" && fm(`${N1} 得意的测试老鼠`) === "uaaa1" && fm(`${N1}｜得意的测试老鼠`) === "uaaa1" && fm(`${N1}：得意的测试老鼠`) === "uaaa1" && fm(`「${N1}-得意的测试老鼠」`) === "uaaa1",
  "照“号-名字”认；只写号、前头带 #、中间隔着空格竖线冒号的、连书名号一起抄的都认");
ok(fm(`${N1}-以前叫的旧名字`) === "uaaa1" && fm(`${N1}-得意的老鼠`) === "uaaa1", "号对、名字是旧的或者写岔了（库里没有哪张叫这个）：照号认——改名不碍事");
ok(fm(`${NB3}-得意的测试老鼠`) === "uaaa1" && fm(`${N1}-${MEME_DATA[0].name}`) === MEME_DATA[0].file, "号后头的名字正好是别的一张眼下的名字：号多半抄错了，照名字认");
ok(fm(`9999-得意的测试老鼠`) === "uaaa1" && fm("9999-没有这一张") === null && fm("9999") === null && fm("0-没有") === null, "号在库里没有：照后头的名字认；名字也没有的不认");
ok(fm("得意的测试老鼠") === "uaaa1" && fm(MEME_DATA[2].file) === MEME_DATA[2].file && fm(MEME_DATA[2].name) === MEME_DATA[2].file, "旧写法照旧认：只写名字的、原来那批写文件名的");
ok(fm(`${noOf("uaaa2")}`) === null && fm(`${noOf("uaaa2")}-随便`) === null, "还没名字的那一张（不在他的单子里）：照号也不认");
const nbGone = withNos(dropMemes(nb, ["uaaa1"]).book, withNos(book, {}).nos).book;
ok(findMeme(nbGone, `${N1}-得意的测试老鼠`) === null && findMeme(nbGone, `${N1}`) === null && findMeme(nbGone, "uaaa1").file === "uaaa1" && nbGone.gone[0].no === N1, "删掉的那张：照号、照名字都不能再发；旧聊天里照编号还认得");
// 名字自己是一串数、数开头的
const digits = withNos({ list: [{ file: "ud1", name: "520" }, { file: "ud2", name: "666爱你" }, { file: "ud3", name: "晚安" }, { file: "ud4", name: "3-2" }], gone: [] }, { ud1: 7, ud2: 520, ud3: 3, ud4: 2 }).book;
const fd = (t) => (findMeme(digits, t) || {}).file || null;
ok(fd("520") === "ud1" && fd("7-520") === "ud1" && fd("7") === "ud1" && fd("520-666爱你") === "ud2" && fd("666爱你") === "ud2" && fd("3-晚安") === "ud3" && fd("3") === "ud3" && fd("3-2") === "ud4" && fd("2-3-2") === "ud4",
  "名字自己是一串数的（520）、数开头的（666爱你）、长得像“号-名字”的（3-2）：整个对得上名字的先算名字，不然才拆成号");
ok(fd("５２０") === "ud2" || fd("５２０") === "ud1", "全角的数也认");
// 落地：认成编号
const parsedN = parseReply(`给你\n[MEME:${N1}-得意的测试老鼠]\n[SPLIT]\n[MEME:${NB0}-改过名以前的名字]\n[MEME:${NB3}]\n[MEME:9999-瞎编的]`);
const marksN = parsedN.items.filter((it) => it.type === "meme").map((it) => it.file);
ok(eq(marksN, [`${N1}-得意的测试老鼠`, `${NB0}-改过名以前的名字`, `${NB3}`, "9999-瞎编的"]), `记号里号和名字之间是短横、没有空白：原来的拆法也拆得出（${marksN.join("｜")}）`);
const settledN = settleMemes(parsedN.items, nb).filter((it) => it.type === "meme").map((it) => it.file);
ok(eq(settledN, ["uaaa1", MEME_DATA[0].file, MEME_DATA[3].file, "9999-瞎编的"]), `他这一回的表情包：照号认成编号（名字是旧的也认），认不出的原样留着（${settledN.join()}）`);
const taught = parseReply("要发就写 [MEME:号-名字]，以前是 [MEME:名字]，比如\n[MEME:" + N1 + "-得意的测试老鼠]");
ok(taught.items.filter((it) => it.type === "meme").length === 1 && taught.items.filter((it) => it.type === "meme")[0].file === `${N1}-得意的测试老鼠` && taught.items.some((it) => it.type === "text" && it.text.includes("[MEME:号-名字]") && it.text.includes("[MEME:名字]")),
  "他照抄教的写法（[MEME:号-名字]、旧的 [MEME:名字]）是在讲怎么发，不当成发了一张，留着当字");
ok(looseMeme(nb, "9999-瞎编的") && looseMeme(nb, "等信等到天荒") && !looseMeme(nb, "uaaa1") && !looseMeme(nbGone, "uaaa1") && !looseMeme(nb, MEME_DATA[0].file) && !looseMeme(nb, ""), "还没认出来的那种（存着的是他写的字，不是编号）认得出来");

// ---- 单子、翻库：一项写成“号-名字” ----
ok(memeTag(nb.list.find((e) => e.file === "uaaa1")) === `${N1}-得意的测试老鼠` && memeTag({ name: "没 号" }) === "没号" && memeTag(null) === "", "一项怎么写：号-名字；还没对上号的只有名字");
const secN = memeSection(nb.list);
ok(secN === `${MEME_INDEX_HEAD}\n${usable(nb).map((e) => `${e.no}-${e.name}`).join("、")}` && secN.includes(`${N1}-得意的测试老鼠、`) && !secN.includes(".jpg") && !secN.includes("uaaa1"), "名帖那一段：一项一个“号-名字”，顿号隔开；没有文件名、编号");
ok(usable(nb).every((e) => fm(memeTag(e)) === e.file), "单子上每一项原样抄进记号里，认回来都是它自己");
const mouseN = nb.list.find((e) => e.file === "uaaa1");
ok(memeLine(mouseN) === `${N1}-得意的测试老鼠｜图上文字：得意的测试老鼠｜适用情绪：得意、炫耀`, "翻回来一张一行：号-名字｜图上文字｜适用情绪");
const allN = lookBook({ memes: nb }, { book: "memes" });
ok(allN.out.startsWith(`表情包库，一共 ${usable(nb).length} 张（号-名字｜图上文字｜适用情绪）。要发就单独一行写 [MEME:号-名字]，照抄每行最前头那一截：\n`) && allN.out.includes(memeLine(mouseN)) && BOOK_TOOL.description.includes("一张一行（号-名字｜图上文字｜适用情绪）")
  && lookBook({ memes: nb }, { book: "memes", query: "得意 测试老鼠" }).out.startsWith("找到 1 张（号-名字｜图上文字｜适用情绪）。要发就单独一行写 [MEME:号-名字]，照抄每行最前头那一截：\n"),
  "翻库的抬头、工具的说明跟着改成“号-名字”，说明白照抄最前头那一截");

// ---- 寄给他的旧话：他发过的表情包写成眼下的“号-名字” ----
const himMsg = (raw, items) => ({ id: "h" + Math.random(), role: "him", ts: 1, raw, items });
const herMsg = (text) => ({ id: "s" + Math.random(), role: "her", ts: 1, text });
const lookN = (file) => lookupMeme(nb, file);
const sent = (msgs, ctx = {}) => buildMessages(msgs, {}, lookN, () => null, () => null, () => null, ctx).messages.filter((m) => m.role === "assistant").map((m) => m.content.map((b) => b.text).join(""));
const old1 = himMsg("给你\n[MEME:以前叫的旧名字]\n再来\n[MEME:得意的测试老鼠]", [{ type: "text", text: "给你" }, { type: "meme", file: MEME_DATA[0].file }, { type: "text", text: "再来" }, { type: "meme", file: "uaaa1" }]);
ok(eq(sent([herMsg("嗯"), old1]), [`给你\n[MEME:${NB0}-${MEME_DATA[0].name}]\n再来\n[MEME:${N1}-得意的测试老鼠]`]),
  "他当时照旧名字写的那张：寄回去的是眼下的号和名字（是哪一张照那一条存下的编号认，不看他当时写的字）");
const old2 = himMsg("[MEME:等信等到天荒]", [{ type: "meme", file: "等信等到天荒" }]);
const renamedBack = describeMeme(nb, "uaaa1", { name: "等信等到天荒", text: "", tone: "" }).book;
ok(eq(sent([herMsg("嗯"), old2]), ["[MEME:等信等到天荒]"]) && eq(buildMessages([herMsg("嗯"), old2], {}, (f) => lookupMeme(renamedBack, f), () => null, () => null, () => null, { memeFind: (t) => findMeme(renamedBack, t) }).messages.filter((m) => m.role === "assistant").map((m) => m.content[0].text), [`[MEME:${N1}-等信等到天荒]`]),
  "落地时没认出来的那一条（存着的是他写的名字）：库里没有就原样；后来库里有这个名字了，寄回去的也换成号和名字");
const cut = himMsg(`[MEME:uaaa1]\n[MEME:${MEME_DATA[3].file}]`, [{ type: "meme", file: "uaaa1" }]);
ok(eq(sent([herMsg("嗯"), cut]), [`[MEME:${N1}-得意的测试老鼠]\n[MEME:${NB3}-${MEME_DATA[3].name}]`]), "记号和存下的对不上数的（被掐断过的）：照记号里写的编号现认");
ok(eq(sent([herMsg("嗯"), himMsg("[MEME:uzzz没有]", [{ type: "meme", file: "uzzz没有" }])]), ["[MEME:uzzz没有]"]), "哪儿都认不出的：原样");
const noNos = (file) => lookupMeme(book, file);
ok(eq(buildMessages([herMsg("嗯"), old1], {}, noNos, () => null, () => null, () => null, {}).messages.filter((m) => m.role === "assistant").map((m) => m.content[0].text), [`给你\n[MEME:${MEME_DATA[0].name}]\n再来\n[MEME:得意的测试老鼠]`]), "还没对上号的一本：只写名字");

// ---- 画的时候再认一回 ----
setMemeFinder(null);
ok(resolveMeme(MEME_DATA[0].file) === MEME_DATA[0].file && resolveMeme("等信等到天荒") === "" && resolveMeme("") === "" && resolveMeme(null) === "", "没人帮着认的时候：只认包里的那批");
setMemeFinder((t) => findMeme(renamedBack, t));
setMemePic("uaaa1", PIC);
ok(resolveMeme("等信等到天荒") === "uaaa1" && resolveMeme(`${N1}-随便`) === "uaaa1" && resolveMeme("uaaa1") === "uaaa1" && resolveMeme("没有这一张") === "" && memeSrc(resolveMeme("等信等到天荒")) === PIC,
  "落地时没认出来的（旧名字、号加岔了的名字）：画的时候照眼下的库再认，认出来就是那一张的图；认不出的还是认不出");
setMemeFinder((t) => findMeme(viewOf(fresh, extras, {}).book, t));
ok(resolveMeme("new_one.png") === "new_one.png", "仓库里新认的那张（图在仓库、不在包里）：照编号认得");
setMemePic("uaaa1", null);
setMemeFinder(null);

// ---- 后补烤进来的那些（2026 年 12 月 20 日：仓库里的 101 张都烤进来了，原来只有头 49 张）----
{
  const first = MEME_DATA.filter((m) => !m.late);
  ok(first.length === 49 && MEME_DATA.slice(0, 49).every((m) => !m.late) && MEME_DATA.slice(49).every((m) => m.late === true), "头一批 49 张不带 late，排在前头；后补的都带");
  ok(LATE_MEMES.length === MEME_DATA.length - 49 && LATE_MEMES.length >= 52 && eq(LATE_MEMES.map((e) => e.file), MEME_DATA.slice(49).map((m) => m.file)) && LATE_MEMES.every((e) => e.name && !("b64" in e) && !("late" in e)), "LATE_MEMES：后补的那些，照先后，只带名字和描述");
  ok(MEME_DATA.every((m) => m.mime === "image/webp" && typeof m.b64 === "string" && m.b64.startsWith("UklGR") && m.b64.length > 1000), "每一张的图都在包里（webp）");
  ok(new Set(MEME_DATA.map((m) => m.file)).size === MEME_DATA.length && new Set(MEME_DATA.map((m) => m.name)).size === MEME_DATA.length && MEME_DATA.every((m) => !isOwnMeme(m.file)), "编号不重、名字不重，没有 u 开头冒充她添的");
  ok(newMemesFrom(MEME_DATA.map((m) => ({ file: m.file, name: m.name }))).length === 0, "仓库 README 里的这些都认得了：不再有“新添的”要去仓库取");
  const late = LATE_MEMES[0];
  ok(memeSrc(late.file).startsWith("data:image/webp;base64,") && memeSrc(MEME_DATA[0].file).startsWith("data:image/webp;base64,"), "后补的图也是包里现成的，不去仓库取");
  // 存过的单子里没有它、也没删过它：照旧接在后头（原来靠开机读仓库的 README，现在不用等）
  const savedFirstOnly = readMemeBook(JSON.stringify({ v: 1, list: first.slice(0, 3).map((m) => ({ file: m.file, name: m.name })), gone: [] }), BAKED);
  const v1 = viewOf(savedFirstOnly, LATE_MEMES, {}).book;
  ok(v1.list.length === 3 + LATE_MEMES.length && eq(v1.list.slice(3).map((e) => e.file), LATE_MEMES.map((e) => e.file)) && v1.list[3].name === late.name, "存过的单子里没有后补的那些：照旧接在单子后头，照原来的先后");
  ok(!v1.list.some((e) => e.file === first[5].file), "头一批不这样：存过的单子里没有的就是没有（规矩没变）");
  // 删过的不长回来；已经在单子里的不重添
  const savedGone = readMemeBook(JSON.stringify({ v: 1, list: [{ file: LATE_MEMES[1].file, name: "她改过的名字" }], gone: [{ file: late.file, name: late.name }] }), BAKED);
  const v2 = viewOf(savedGone, LATE_MEMES, {}).book;
  ok(!v2.list.some((e) => e.file === late.file) && v2.list.filter((e) => e.file === LATE_MEMES[1].file).length === 1 && v2.list[0].name === "她改过的名字" && v2.list.length === LATE_MEMES.length - 1, "删过的不长回来；已经在单子里的不重添，名字照她存的");
  // 没存过：就是整批，跟“头一批 + README 里新认的”原来排出来的一样；号也一样
  const before = viewOf(readMemeBook(null, BAKED.slice(0, 49)), LATE_MEMES, {});
  const now = viewOf(readMemeBook(null, BAKED), LATE_MEMES, {});
  ok(eq(now.book.list.map((e) => [e.file, e.no]), before.book.list.map((e) => [e.file, e.no])) && now.book.list.length === MEME_DATA.length, "没存过的：单子和号跟原来“头一批加上仓库里新认的”排出来的一模一样");
  // 她添的、图还没到这台设备：没有图可给（不去仓库取一个不存在的地址）；仓库里往后再添的照旧给仓库的地址
  ok(memeSrc("uzz9notyet") === null && memeSrc("") === null && memeSrc("later_added.jpg") === "https://raw.githubusercontent.com/Valerie9391120/meme-library/main/later_added.jpg", "她添的、图还没同步到的：不给地址；仓库里往后再添的：给仓库的地址");
  let rang = 0;
  const off = onMemePics(() => rang++);
  const v0 = memePicsVer();
  setMemePic("uzz9notyet", "data:image/jpeg;base64,AAAA");
  setMemePic("uzz9other", "data:image/jpeg;base64,BBBB");
  setMemePic("uzz9other", "data:image/jpeg;base64,BBBB");
  ok(memeSrc("uzz9notyet") === "data:image/jpeg;base64,AAAA" && rang === 0, "图到了：当场拿得到；叫一声先攒着");
  await new Promise((r) => setTimeout(r, 120));
  ok(rang === 1 && memePicsVer() === v0 + 1, "连着到了几张：只叫一声");
  setMemePic("uzz9notyet", null);
  await new Promise((r) => setTimeout(r, 120));
  ok(rang === 2 && memeSrc("uzz9notyet") === null, "图删了：再叫一声，又没有图可给");
  off();
  setMemePic("uzz9other", null);
  await new Promise((r) => setTimeout(r, 120));
  ok(rang === 2, "不听了以后不再叫");
}

console.log(`\n通过 ${pass}  失败 ${failN}`);
if (failN) process.exit(1);
