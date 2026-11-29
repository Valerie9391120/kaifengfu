// 表情包库（src/memeBook.js）和翻库那一样工具（src/bookTools.js）：纯算的那一部分
import {
  MEME_BOOK_KEY, memePicKey, MEME_NAME_MAX, MEME_DESC_MAX, isOwnMeme, memeName, memeDesc, readMemeBook, packMemeBook, withExtras, named, usable,
  lookupMeme, findMeme, settleMemes, addMeme, nameTaken, freeName, describeMeme, dropMemes, frontMemes,
  MEME_RULE, MEME_INDEX_HEAD, MEME_EMPTY, memeSection, MEME_DESC_RULE, memeDescRedo, memeDescDup, MEME_DESC_LEAD, parseMemeDesc, memeLine,
} from "../src/memeBook.js";
import { BOOK_TOOL, BOOK_TOOLS, BOOK_NAMES, isBookCall, BOOK_NOTE, lookBook, runBookCalls, cutBook } from "../src/bookTools.js";
import { MEME_DATA, memeSrc, memePic, setMemePic, RAW_BASE } from "../src/memes.js";
import { parseReply } from "../src/reply.js";
import { buildSystem } from "../src/prompt/system.js";
import { memeNote, memeLabel } from "../src/prompt/messages.js";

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
let r = describeMeme(book, "uaaa1", { name: " 得意的 开封老鼠 ", text: "得意的开封老鼠", tone: "得意、炫耀" });
ok(r.book && r.book.list[0].name === "得意的开封老鼠" && r.book.list[0].text === "得意的开封老鼠" && r.book.list[0].tone === "得意、炫耀" && usable(r.book)[0].file === "uaaa1", "写上三样：有了名字就进面板，排最前");
book = r.book;
ok(describeMeme(book, "uaaa1", { name: "得意的开封老鼠", text: "得意的开封老鼠", tone: "得意、炫耀" }) === null && describeMeme(book, "nope", { name: "x" }) === null, "没变的、没有这一张的：不用存");
ok(describeMeme(book, "uaaa1", { name: "  ", text: "x" }).why === "name" && describeMeme(book, "uaaa1", { name: MEME_DATA[0].name }).why === "dup", "没名字的不行；名字跟库里别的重了的不行");
ok(describeMeme(book, "uaaa1", { name: "得意的开封老鼠", text: "无", tone: "得意" }).book.list[0].text === "" && describeMeme(book, "uaaa1", { name: "得意的开封老鼠", text: "没有。", tone: "x" }).book.list[0].text === "", "图上文字写的是“无”“没有”：当没有字");
ok(describeMeme(book, MEME_DATA[1].file, { name: "改了名的老图", text: "", tone: "" }).book.list.find((e) => e.file === MEME_DATA[1].file).name === "改了名的老图", "原来那批也能改");
ok(nameTaken(book, "得意的 开封老鼠", "uzzz") && !nameTaken(book, "得意的开封老鼠", "uaaa1") && !nameTaken(book, "", "x"), "名字被没被占：比的时候空白不算，自己不算");
book = addMeme(book, "uaaa2");
ok(freeName(book, "得意的开封老鼠", "uaaa2") === "得意的开封老鼠2" && freeName(book, "没人用的", "uaaa2") === "没人用的" && freeName(book, "", "uaaa2") === "", "名字重了往后添个数");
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
ok(findMeme(book, "得意的开封老鼠").file === "uaaa1" && findMeme(book, "「得意的开封老鼠」").file === "uaaa1" && findMeme(book, MEME_DATA[2].file).file === MEME_DATA[2].file && findMeme(book, MEME_DATA[2].name).file === MEME_DATA[2].file,
  "照名字认（连书名号一起抄的也认）；原来那批文件名、名字都认");
ok(findMeme(book, "没有这一张") === null && findMeme(book, "") === null && findMeme(null, "x") === null, "库里没有的不认");
const parsed = parseReply(`给你一张\n[MEME:得意的开封老鼠]\n[SPLIT]\n[MEME:${MEME_DATA[3].file}]\n[MEME:瞎编的]`);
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
ok(lookupMeme(after, "uaaa1").name === "得意的开封老鼠" && findMeme(after, "uaaa1").file === "uaaa1" && findMeme(after, "得意的开封老鼠") === null && !usable(after).some((e) => e.file === "uaaa1"),
  "删掉的：旧聊天里照编号还叫得出名字；面板和他的单子里没有了，他照名字写也不认");
ok(dropMemes(book, ["nope"]) === null && !nameTaken(after, "得意的开封老鼠", "x"), "没有的不用存；删掉的名字腾出来了");
ok(withExtras(dropMemes(withX, ["new_one.png"]).book, extras).list.every((e) => e.file !== "new_one.png"), "仓库里新认的那张删了以后，README 里还有也不再长回来");
const afterBack = readMemeBook(packMemeBook(after), BAKED);
ok(eq(afterBack.gone, after.gone) && afterBack.gone[0].pic === true, "删掉的也存着（连是不是她添的）");

// ---- 图从哪拿 ----
setMemePic("uaaa1", PIC);
ok(memeSrc("uaaa1") === PIC && memePic("uaaa1") === PIC && memeSrc(MEME_DATA[0].file).startsWith("data:") && memeSrc("github_only.jpg") === RAW_BASE + "github_only.jpg", "图：她添的从存档里那一张拿，烤进来的在包里，别的去仓库");
setMemePic("uaaa1", null);
ok(memePic("uaaa1") === null, "图删了就没了");

// ---- 名帖 ----
ok(MEME_RULE === "想发表情包就单独一行写 [MEME:名字]，它会单独显示成一条。只能用表情包库里有的名字，宁缺毋滥，不是每次都要发。", "【回复格式】里发表情包那一条");
ok(MEME_INDEX_HEAD === "表情包库（这里只列名字。每张图上写了什么、适合什么心情没抄在这里：光看名字拿不准，或者想照心情找一张的时候，用 book_look 翻，book 写 memes，query 写要找的词，不写就是整本）：" && MEME_EMPTY === "表情包库眼下是空的，先不发表情包。", "名帖最后那一段的抬头；库空着时的那一句");
const sec = memeSection(book.list);
ok(sec === `${MEME_INDEX_HEAD}\n${usable(book).map((e) => e.name).join("、")}` && sec.split("\n").length === 2 && !sec.includes(".jpg") && !sec.includes("图上文字：") && !sec.includes("｜"), "那一段：抬头，下面一行名字，顿号隔开；没有文件名、图上文字、情绪");
ok(memeSection([]) === MEME_EMPTY && memeSection([{ file: "ux1", name: "", pic: true }]) === MEME_EMPTY, "库空着、只有没名字的：那一句");
const sys = buildSystem({ now: new Date(2026, 10, 29, 20, 0), memeList: book.list, hisAvatarName: "", memDocs: [{ name: "名帖", content: "x" }] });
ok(sys.staticText.endsWith(sec) && sys.staticText.includes(MEME_RULE) && !sys.staticText.includes("表情包索引（文件名") && !sys.staticText.includes("[MEME:文件名]") && !sys.staticText.includes(MEME_DATA[0].file),
  "名帖：最后是只列名字的那一段，【回复格式】里是照名字发；一个文件名都没有");
const sysBig = buildSystem({ now: new Date(2026, 10, 29, 20, 0), memeList: Array.from({ length: 200 }, (_, i) => ({ file: "u" + i.toString(36) + "x", name: "表情包" + i, text: "图上的一句话写在这里", tone: "开心、得意、炫耀、撒娇", pic: true })), hisAvatarName: "", memDocs: [] });
const secBig = sysBig.staticText.slice(sysBig.staticText.indexOf("表情包库（"));
ok(secBig.length < 2200, `两百张的那一段不到两千二百字（${secBig.length}）`);
// 她发的那一句
ok(memeNote(lookupMeme(book, "uaaa1")) === "[她发了一张表情包：得意的开封老鼠，图上写着“得意的开封老鼠”]" && memeNote({ name: "抱抱", text: "" }) === "[她发了一张表情包：抱抱]" && memeNote(null) === "[她发了一张表情包]" && memeLabel(null) === "一张表情包",
  "她发的那一句：名字，图上写着什么；没字的只有名字；库里查不到的只说发了一张");

// ---- 叫他起名字写描述 ----
ok(MEME_DESC_RULE.startsWith("【给表情包起名字、写描述】\n") && ["名字：", "图上文字：", "适用情绪：", "只写这三行", "不写 <心声>"].every((w) => MEME_DESC_RULE.includes(w)) && MEME_DESC_LEAD === "〔表情包库里的新图〕", "写给他的那段要求：三行的格式、别的规矩这一回不作数；图前面那一行记号");
ok(memeDescRedo({ name: "抱抱", text: "", tone: "撒娇" }) === "上一回你写的是：\n名字：抱抱\n图上文字：无\n适用情绪：撒娇\n她想让你重新写一遍，换个写法，别照抄上一回的。" && memeDescDup("抱抱").includes("「抱抱」这个名字库里已经有一张在用了"), "重写、名字重了再问的那两句");
ok(eq(parseMemeDesc("名字：得意的开封老鼠\n图上文字：得意的开封老鼠\n适用情绪：得意、炫耀、小人得志"), { name: "得意的开封老鼠", text: "得意的开封老鼠", tone: "得意、炫耀、小人得志" }), "他写回来的三行");
ok(eq(parseMemeDesc("好的，写好了：\n\n**名字**: 「温馨夜晚」。\n- 适用情绪：晚安、哄睡\n- 图上文字：“温馨夜晚 做个好梦 晚安”\n就这些"), { name: "温馨夜晚", text: "温馨夜晚 做个好梦 晚安", tone: "晚安、哄睡 就这些" }) ||
  eq(parseMemeDesc("好的，写好了：\n\n**名字**: 「温馨夜晚」。\n- 适用情绪：晚安、哄睡\n- 图上文字：“温馨夜晚 做个好梦 晚安”"), { name: "温馨夜晚", text: "温馨夜晚 做个好梦 晚安", tone: "晚安、哄睡" }),
  "半角冒号、加了粗、带小横线、倒着写、名字套了书名号、前面多说了话：都认");
ok(parseMemeDesc("名字：裹毯子小猪\n图上文字：无\n适用情绪：冷、困").text === "" && parseMemeDesc("图上文字：没名字\n适用情绪：x") === null && parseMemeDesc("") === null && parseMemeDesc("名字：  \n图上文字：x") === null, "图上没字写“无”的是空的；没写出名字的不算");

// ---- 翻库 ----
ok(BOOK_TOOLS.length === 1 && BOOK_TOOL.name === "book_look" && eq(BOOK_TOOL.input_schema.properties.book.enum, ["memes", "avatars"]) && eq(BOOK_TOOL.input_schema.required, ["book"]) && BOOK_NAMES.has("book_look") && isBookCall({ name: "book_look" }) && !isBookCall({ name: "diary_read" }) && !isBookCall(null),
  "翻库那一样叫 book_look：翻表情包库（memes）、翻头像册（avatars）");
const mouse = book.list.find((e) => e.file === "uaaa1");
ok(memeLine(mouse) === "得意的开封老鼠｜图上文字：得意的开封老鼠｜适用情绪：得意、炫耀", "翻回来一张一行：名字｜图上文字｜适用情绪");
const all = lookBook({ memes: book }, { book: "memes" });
ok(!all.err && all.note === BOOK_NOTE.memes && all.note === "翻了表情包库" && all.out.includes(`一共 ${usable(book).length} 张`) && all.out.split("\n").length === usable(book).length + 1 && all.out.includes(memeLine(mouse)) && !all.out.includes(".jpg｜") && !all.out.includes("uaaa1"),
  "不写 query：整本，一张一行，没有编号");
const hit = lookBook({ memes: book }, { book: "memes", query: "得意 炫耀" });
ok(hit.out.includes("找到") && hit.out.includes("得意的开封老鼠｜") && hit.out.split("\n").length < usable(book).length, "写了词：几个词都得有");
ok(lookBook({ memes: book }, { book: "memes", query: "得意的开封老鼠 根本没有这个词xyz" }).out.includes("几个词都有的没找到，有其中一个的") && lookBook({ memes: book }, { book: "memes", query: "根本没有这个词xyz" }).out.includes("没找到"), "几个词凑不齐：有一个对得上的也列；一个都没有的照实说");
ok(!lookBook({ memes: after }, { book: "memes" }).out.includes("得意的开封老鼠") && lookBook({ memes: readMemeBook(JSON.stringify({ v: 1, list: [] }), BAKED) }, { book: "memes" }).out === "表情包库眼下是空的。", "删掉的、没名字的翻不到；空着的照实说");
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

console.log(`\n通过 ${pass}  失败 ${failN}`);
if (failN) process.exit(1);
