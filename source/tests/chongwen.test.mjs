// 崇文院的零件：一份怎么存怎么读、怎么排怎么筛、一段对话里哪几份该收（见 src/chongwen.js）
import { CW_KEY, CW_TEXT, NAME_MAX, FILTERS, cleanName, docId, pageId, pageKeyOf, packEntry, packGone, readEntry, listEntries, filterBy, showName, worksIn, worksOf, toCollect, mayHaveWorks, cwSub, monthName, pad2, dayOf, byMonth, kindLine } from "../src/chongwen.js";
import { PAGE_KEY } from "../src/laptop.js";

let pass = 0, failN = 0;
const ok = (c, m) => { if (c) { pass++; console.log("ok:", m); } else { failN++; console.log("FAIL:", m); } };
const J = JSON.stringify;

// ---- 钥匙、编号 ----
ok(CW_KEY === "kfs2:cw:" && CW_TEXT === "kfs2:cwt:" && !CW_TEXT.startsWith(CW_KEY) && !CW_KEY.startsWith(CW_TEXT.slice(0, -1) + ":"), "两把钥匙不互相套着（数有几份的时候不会把字那一条也数进去）");
ok(docId("m1", 2) === "d.m1.2" && pageId("m1.0") === "p.m1.0", "编号：文书 d.回话.第几样，网页 p.那一页的编号");
ok(pageKeyOf("p.m1.0") === PAGE_KEY + "m1.0" && pageKeyOf("d.m1.2") === "" && pageKeyOf(null) === "", "网页那一份找得到整页存在哪；文书的没有");
ok(J(FILTERS.map((f) => f.t)) === J(["全部", "文书", "网页"]), "顶上三颗：全部、文书、网页");

// ---- 名字 ----
ok(cleanName("  冬至\n的信.md  ") === "冬至 的信.md" && cleanName(null) === "" && Array.from(cleanName("字".repeat(99))).length === NAME_MAX, "名字：换行成空格、去两头空白、最多四十个字");

// ---- 一份：存、读 ----
{
  const d = readEntry("d.m1.0", packEntry({ kind: "doc", chat: "c1", at: 1000, name: "信.md", title: "", size: 321, cut: true, edited: true, saved: 2000 }));
  ok(d && d.id === "d.m1.0" && d.kind === "doc" && d.chat === "c1" && d.at === 1000 && d.name === "信.md" && d.title === "" && d.size === 321 && d.cut === true && d.edited === false && d.saved === 2000, "文书存了读回来：一样不差（“改过的一版”是网页才有的，文书不记）");
  const p = readEntry("p.m1.0", packEntry({ kind: "page", chat: "c1", at: 1500, name: "接元宝", title: "我起的名", size: 999, cut: true, edited: true, saved: 2500 }));
  ok(p && p.kind === "page" && p.name === "接元宝" && p.title === "我起的名" && p.size === 0 && p.cut === false && p.edited === true, "网页存了读回来：不记字数、没有“没写完”");
  ok(J(readEntry("x", packGone(77))) === J({ id: "x", gone: true }), "删了的那一份：读出来只有一个记号");
  ok(readEntry("x", "坏的") === null && readEntry("x", J({ v: 2, kind: "doc" })) === null && readEntry("x", J({ v: 1, kind: "别的" })) === null && readEntry("x", "null") === null, "认不出来的（坏的、别的版本、别的种类、空的）：给 null");
  ok(readEntry("x", packEntry({ kind: "怪的", name: "a" })).kind === "doc", "存的时候种类不认得的当文书");
}

// ---- 排、筛、叫什么 ----
{
  const pairs = [
    [CW_KEY + "d.a.0", packEntry({ kind: "doc", at: 100, name: "早的.md", saved: 1 })],
    [CW_KEY + "p.b.0", packEntry({ kind: "page", at: 300, name: "晚的网页", saved: 1 })],
    [CW_KEY + "d.c.0", packEntry({ kind: "doc", at: 200, name: "中间的.md", saved: 5 })],
    [CW_KEY + "d.c.1", packEntry({ kind: "doc", at: 200, name: "同一刻后收的.md", saved: 9 })],
    [CW_KEY + "d.gone.0", packGone(3)],
    [CW_KEY + "d.bad.0", "坏的"],
    [CW_KEY + "d.nul.0", null],
    ["kfs2:cwt:d.a.0", "这是字，不是一份"],
    ["别的钥匙", packEntry({ kind: "doc", at: 999, name: "不相干" })],
  ];
  const list = listEntries(pairs);
  ok(J(list.map((e) => e.id)) === J(["p.b.0", "d.c.1", "d.c.0", "d.a.0"]), `从新到旧排；同一刻的后收的在前；删了的、坏的、字那一条、别的钥匙都不摆（${list.map((e) => e.id).join("、")}）`);
  ok(filterBy(list, "all").length === 4 && J(filterBy(list, "doc").map((e) => e.id)) === J(["d.c.1", "d.c.0", "d.a.0"]) && J(filterBy(list, "page").map((e) => e.id)) === J(["p.b.0"]) && filterBy(list, "别的").length === 4 && filterBy(null, "doc").length === 0, "筛：全部、只看文书、只看网页；不认得的当全部");
  ok(showName({ kind: "doc", name: "他起的.md", title: "她改的" }) === "她改的" && showName({ kind: "doc", name: "他起的.md", title: "" }) === "他起的.md" && showName({ kind: "doc", name: "", title: "" }) === "文档" && showName({ kind: "page", name: "", title: "" }) === "网页", "叫什么：她改的在先，没改过用他起的，都没有照种类叫");
  ok(cwSub(0) === "还空着" && cwSub(3) === "收了 3 份", "南衙那一行的小字");
  const ch = (n) => `${n} 字`;
  ok(kindLine({ kind: "doc", size: 120, cut: false }, ch) === "文书 · 120 字" && kindLine({ kind: "doc", size: 120, cut: true }, ch) === "文书 · 120 字 · 没写完" && kindLine({ kind: "page", edited: false }, ch) === "网页" && kindLine({ kind: "page", edited: true }, ch) === "网页 · 改过的一版", "每份名字底下的小字：文书写多少字（没写完的说一声），网页写“网页”（改过的一版说一声），不带日期");
  ok(monthName(1) === "一月" && monthName(10) === "十月" && monthName(11) === "十一月" && monthName(12) === "十二月" && monthName(0) === "月", "月份那一行的大字：汉字月份");
  ok(pad2(0) === "00" && pad2(7) === "07" && pad2(15) === "15" && pad2(120) === "120" && pad2(undefined) === "00" && pad2(-3) === "00", "序号、份数补成两位；过了九十九照原样");
  const at = (y, m, d, h = 12) => new Date(y, m - 1, d, h).getTime();
  ok(dayOf(at(2026, 12, 6)) === "12.06" && dayOf(at(2026, 1, 31)) === "01.31", "每行最右的日期：月.日，各两位");
  const ms = [{ id: "a", at: at(2026, 12, 6) }, { id: "b", at: at(2026, 12, 1, 0) }, { id: "c", at: at(2026, 11, 30, 23) }, { id: "d", at: at(2025, 12, 31) }, { id: "e", at: at(2025, 12, 2) }];
  const gs = byMonth(ms);
  ok(J(gs.map((g) => [g.key, g.year, g.month, g.items.map((e) => e.id).join("")])) === J([["2026-12", 2026, 12, "ab"], ["2026-11", 2026, 11, "c"], ["2025-12", 2025, 12, "de"]]) && byMonth([]).length === 0,
    `照月份分段：同年同月的挨着算一段，去年十二月和今年十二月是两段，段里段外都还是新的在前（${gs.map((g) => g.key).join("、")}）`);
}

// ---- 一条回话里的 ----
{
  const m = { id: "m1", role: "him", ts: 5, items: [
    { type: "text", text: "给你写了两样" },
    { type: "doc", name: "信.md", text: "见字如面" },
    { type: "doc", name: "空的.md", text: "" },
    { type: "page", page: "m1.0", title: "接元宝", file: "yuanbao.html", edited: false },
    { type: "page", page: "m1.1", title: "太大的", toobig: 2000000 },
    { type: "doc", name: "断了的.md", text: "写到一半", cut: true },
    { type: "page", page: "m1.2", title: "", file: "gai.html", edited: true },
    null,
  ] };
  const w = worksIn(m);
  ok(J(w.map((x) => x.id)) === J(["d.m1.1", "p.m1.0", "d.m1.5", "p.m1.2"]), `一条回话里：有字的文书、存下了的网页算；没字的文档块、太大没存下的网页不算（${w.map((x) => x.id).join("、")}）`);
  ok(w[0].kind === "doc" && w[0].name === "信.md" && w[0].text === "见字如面" && w[0].cut === false && w[2].cut === true, "文书带着名字、字、是不是没写完");
  ok(w[1].kind === "page" && w[1].name === "接元宝" && w[1].page === "m1.0" && w[1].edited === false && w[3].name === "gai.html" && w[3].edited === true, "网页带着名字（没有 title 的用文件名）、那一页的编号、是不是改过的一版");
  ok(worksIn({ id: "h1", role: "her", items: [{ type: "doc", name: "她发的.md", text: "她写的" }] }).length === 0 && worksIn(null).length === 0 && worksIn({ id: "x", role: "him" }).length === 0, "她发的文档不算；空的、没有东西的回话不出错");
}

// ---- 一段对话里的（连翻过去的版本） ----
{
  const old = { id: "m2old", role: "him", ts: 20, items: [{ type: "doc", name: "头一版.md", text: "头一版的字" }] };
  const msgs = [
    { id: "h1", role: "her", ts: 10, text: "写封信" },
    { id: "m2", role: "him", ts: 30, items: [{ type: "doc", name: "第二版.md", text: "第二版的字" }], alts: [{ node: old, after: [{ id: "m3old", role: "him", ts: 25, items: [{ type: "page", page: "m3old.0", title: "旧版本后头做的" }] }] }] },
    { id: "m4", role: "him", ts: 40, items: [{ type: "page", page: "m4.0", title: "新做的" }, { type: "page", page: "m4.1", title: "没存下的那页" }] },
  ];
  const all = worksOf(msgs);
  ok(J(all.map((x) => x.id)) === J(["d.m2.0", "d.m2old.0", "p.m3old.0", "p.m4.0", "p.m4.1"]) && all[1].m === old, "一段对话里：摆着的这一支、翻过去的版本里的、版本后头接着的，都算；每一样带着是哪条回话");
  ok(worksOf(msgs.concat(msgs)).length === 5, "同一份不算两回");
  const have = new Set([PAGE_KEY + "m3old.0", PAGE_KEY + "m4.0", CW_KEY + "d.m2old.0"]);
  const need = toCollect(msgs, (k) => have.has(k));
  ok(J(need.map((x) => x.id)) === J(["d.m2.0", "p.m3old.0", "p.m4.0"]), `还没收的：收过的（连删了留着记号的）不再收；网页得整页存着才收（${need.map((x) => x.id).join("、")}）`);
  ok(toCollect([], () => false).length === 0 && toCollect(null, () => false).length === 0, "空对话：没有要收的");
}

// ---- 要不要拆开看 ----
ok(mayHaveWorks('[{"type":"doc","name":"a"}]') && mayHaveWorks('[{"type":"page"}]') && !mayHaveWorks('[{"type":"text","text":"聊天"}]') && !mayHaveWorks(null), "一段对话的字里有没有这两样：没有的不用拆");

console.log(`\n通过 ${pass}  失败 ${failN}`);
process.exit(failN ? 1 : 0);
