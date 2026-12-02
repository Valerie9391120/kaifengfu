// 他翻邸报、收邸报（src/dibaoTools.js）、名帖里那一段和【此刻】那一行（src/prompt/system.js）
import { DIBAO_TOOLS, DIBAO_NAMES, isDibaoCall, runDibaoCalls, cutDibao, dibaoIo, unreadDibao, partsOf, PART_MAX, seenSay } from "../src/dibaoTools.js";
import { itemKey, textKey, origKey, readItem, CHUNK_JOIN } from "../src/dibao.js";
import { buildSystem, DIBAO_SECTION, dibaoLine } from "../src/prompt/system.js";
import { apiBlocks } from "../src/game/jianghu.js";
import { buildMessages } from "../src/prompt/messages.js";

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log("ok:", m); } else { fail++; console.log("FAIL:", m); } };

const TODAY = "2026-12-01";
const mkStore = () => {
  const m = new Map();
  return { m, keys: (p) => [...m.keys()].filter((k) => k.startsWith(p)), get: async (k) => (m.has(k) ? m.get(k) : null), peek: (k) => (m.has(k) ? m.get(k) : null), set: async (k, v) => (m.set(k, v), true) };
};
const put = (st, it, zh, orig) => {
  st.m.set(itemKey(it.id), JSON.stringify({ v: 1, site: "某某馆", org: "编的", cat: "历史考古", url: `https://example.org/${it.id}`, lang: "latin", pic: 0, n: Array.from(zh).length, ...it }));
  st.m.set(textKey(it.id), zh);
  if (orig) st.m.set(origKey(it.id), orig);
};
const para = (s, n) => Array.from({ length: n }, (_, i) => `${s}第${i + 1}节。` + "刻痕一道一道数过去。".repeat(40)).join("\n\n");
const call = (name, input) => ({ id: "t" + Math.random(), name, input });

ok(DIBAO_TOOLS.map((t) => t.name).join() === "dibao_read,dibao_keep" && isDibaoCall({ name: "dibao_keep" }) && !isDibaoCall({ name: "book_look" }) && DIBAO_NAMES.size === 2, "两样工具：dibao_read、dibao_keep");
ok(DIBAO_TOOLS[0].description.includes("你看了没") && DIBAO_TOOLS[1].description.includes("她收的那几份你取消不了"), "说明里写着单子上标看没看过；她收的他取消不了");

// 分几回读
const long = [para("甲", 30), para("乙", 30), para("丙", 30)].join(CHUNK_JOIN);
const parts = partsOf(long);
ok(parts.length >= 3 && parts.every((p) => p.length <= PART_MAX) && !parts.join("").includes("\f") && parts[0].startsWith("甲第1节"), `长的分几回读（${parts.length} 回，每回不过 ${PART_MAX} 字，分页符拿掉了）`);
ok(partsOf("短的一篇。\n\n第二段。").length === 1 && partsOf("").length === 0, "短的一回读完；空的没有");

{ // 列单子、读、记看过了、收、不收
  const st = mkStore();
  put(st, { id: "a1", day: TODAY, at: 1, title: "一只会记账的陶罐", by: "编的作者", cap: "陶罐", pic: 1 }, long, [para("A", 30), para("B", 30), para("C", 30)].join(CHUNK_JOIN));
  put(st, { id: "b2", day: TODAY, at: 2, title: "礁石上的钟", keep: { who: "her", at: 5 } }, para("礁", 3));
  put(st, { id: "c3", day: "2026-11-29", at: 1, title: "前天的", lang: "zh" }, para("前", 3));
  put(st, { id: "x5", day: "2026-11-25", at: 1, title: "过期的" }, para("过", 3));
  put(st, { id: "k9", day: "2026-11-10", at: 1, title: "早先他收的", keep: { who: "him", at: 3 } }, para("收", 3));
  const io = () => dibaoIo(st, TODAY, 1234);
  const items = await io().items();
  ok(unreadDibao(items, TODAY) === 3, `【此刻】那一行要的数：这三天的里头一眼没看过的（${unreadDibao(items, TODAY)}）`);

  let r = await runDibaoCalls([call("dibao_read", {})], io());
  const out = r[0].out;
  ok(out.startsWith("邸报：这三天的 3 份、早先收着的 1 份") && out.includes("a1｜一只会记账的陶罐｜某某馆｜2026-12-01｜") && out.includes("｜没收｜没看过") && out.includes("b2｜礁石上的钟") && out.includes("她收着") && out.includes("k9｜早先他收的") && out.includes("你收着") && !out.includes("x5") && r[0].note === "翻了邸报" && !r[0].err,
    "不写编号：列单子（这三天的、早先收着的；过期没收的不列），一份一行带着谁收着、看没看过");
  ok(out.indexOf("a1｜") < out.indexOf("b2｜") && out.indexOf("b2｜") < out.indexOf("c3｜"), "新的一天在前，同一天的照捞回来的先后");

  r = await runDibaoCalls([call("dibao_read", { id: "a1" })], io());
  const n = partsOf(long).length;
  ok(r[0].out.startsWith("《一只会记账的陶罐》\n出处：某某馆（编的）　历史考古　2026-12-01\n作者：编的作者\n配图附在这一回最后（图注：陶罐）。\n原文链接：https://example.org/a1") && r[0].out.includes(`—— 第 1 回，一共 ${n} 回 ——`) && r[0].out.includes("甲第1节") && r[0].out.endsWith(`part 写 2 接着读。）`) && r[0].note === "读了邸报：《一只会记账的陶罐》",
    "写编号：读那一份（标题、出处、作者、配图、原文链接、第几回；后面还有说一声）");
  ok(r[0].pic === "a1", "读第 1 回：记下要附哪一份的配图（只记编号，图不进对话）");
  ok(JSON.stringify(readItem(st.m.get(itemKey("a1"))).seen) === JSON.stringify({ at: 1234, zh: 1 }), "读过的记一笔：译文读到第 1 回");
  const r2 = await runDibaoCalls([call("dibao_read", { id: "a1", part: 2 })], io());
  ok(!r2[0].pic && r2[0].out.includes("配了一张图（图注：陶罐），读第 1 回的时候附过。"), "读后面几回：不再附图，只说一句");
  r = await runDibaoCalls([call("dibao_read", { id: "a1", part: 99 })], io());
  ok(r[0].out.includes(`—— 第 ${n} 回，一共 ${n} 回 ——`) && r[0].out.endsWith("（完。）") && readItem(st.m.get(itemKey("a1"))).seen.zh === n, "part 写多了读最后一回；读完了记着");
  r = await runDibaoCalls([call("dibao_read", { id: "a1", part: 1 })], io());
  ok(readItem(st.m.get(itemKey("a1"))).seen.zh === n, "回头重读前面的：记号不往回记");
  r = await runDibaoCalls([call("dibao_read", { id: "a1", lang: "orig" })], io());
  ok(r[0].out.startsWith("《一只会记账的陶罐》（原文）") && r[0].out.includes("A第1节") && readItem(st.m.get(itemKey("a1"))).seen.orig === 1, "lang 写 orig：读原文，原文另记");
  r = await runDibaoCalls([call("dibao_read", { id: "c3", lang: "orig" })], io());
  ok(r[0].err && r[0].out.includes("原文本来就是中文的"), "原文本来就是中文的：说一声，读译文就是");
  r = await runDibaoCalls([call("dibao_read", { id: "x5" })], io());
  ok(r[0].err && r[0].out.includes("没有编号是“x5”"), "过期没收的读不到");
  const after = await io().items();
  ok(unreadDibao(after, TODAY) === 2 && dibaoLine(2) === "邸报：有 2 份你还没看过。" && dibaoLine(0) === "", "读过一份：【此刻】那一行的数少一；全看过了不附");
  r = await runDibaoCalls([call("dibao_read", {})], io());
  ok(r[0].out.includes("a1｜一只会记账的陶罐") && r[0].out.split("\n").find((l) => l.startsWith("a1｜")).endsWith("｜看过了"), "单子上：读完的写“看过了”");
  ok(seenSay({ seen: { zh: 2 } }, 5, 0) === "译文读到第 2 回（一共 5 回）" && seenSay({}, 1, 0) === "没看过" && seenSay({ seen: { orig: 3 } }, 4, 3) === "看过了", "看了没：没看过、读到第几回、看过了");

  // 收、不收
  r = await runDibaoCalls([call("dibao_keep", { id: "a1", keep: true })], io());
  const kept = readItem(st.m.get(itemKey("a1")));
  ok(kept.keep.who === "him" && kept.keep.at === 1234 && kept.seen.zh === n && r[0].note === "收了一份邸报", "收起来：记成他收的（时间是他这一条的），读过的记号还在");
  r = await runDibaoCalls([call("dibao_keep", { id: "a1", keep: true })], io());
  ok(r[0].out.includes("本来就收着（你收的）") && r[0].note === "", "收过的再收：说一声，不另记");
  r = await runDibaoCalls([call("dibao_keep", { id: "b2", keep: false })], io());
  ok(r[0].err && r[0].out.includes("是她收的，你取消不了") && readItem(st.m.get(itemKey("b2"))).keep.who === "her", "她收的：他取消不了");
  r = await runDibaoCalls([call("dibao_keep", { id: "k9", keep: false })], io());
  ok(!readItem(st.m.get(itemKey("k9"))).keep && r[0].out.includes("这就清掉了") && r[0].note === "不留一份邸报了", "他自己收的：能取消");
  r = await runDibaoCalls([call("dibao_keep", { id: "zz", keep: true })], io());
  ok(r[0].err && r[0].note === "想翻邸报，没翻成", "没有这个编号：说一声");
  // 一步里调了两样：小字各一行；办过的不再办
  const done = await runDibaoCalls([call("dibao_read", {}), call("dibao_read", {}), { ...call("dibao_read", {}), out: "别处办过了" }], io());
  ok(done[0].note === "翻了邸报" && done[1].note === "" && done[2].out === "别处办过了", "一步里一样的小字只留一行；别处办过的不再办");
  ok(cutDibao(call("dibao_read", {})).err && cutDibao(call("dibao_read", {})).note === "想翻邸报，没翻成", "写到一半截断的不替他办");
}

// 名帖、【此刻】
{
  const base = { now: new Date("2026-12-01T09:00:00Z"), memeList: [], hisAvatarName: "" };
  const a = buildSystem({ ...base });
  const b = buildSystem({ ...base, dibao: 2 });
  ok(a.staticText.includes(DIBAO_SECTION) && a.staticText.indexOf("【邸报】") < a.staticText.indexOf("【回复格式】") && a.staticText === b.staticText, "名帖里一直挂着【邸报】那一段，在【回复格式】前面；没看过几份不动名帖");
  ok(DIBAO_SECTION === "【邸报】\n南衙里有一份每日邸报。想看就看，不是作业，也不用写读后感。想翻的时候用 dibao_read：不写编号就列出眼下有哪几份，写编号就读那一份。读到喜欢的，可以用 dibao_keep 收起来，她那边会看到这一份是你收的。",
    "那一段一字不改照她的稿子");
  ok(b.nowNote.includes("\n邸报：有 2 份你还没看过。") && !a.nowNote.includes("邸报"), "【此刻】：有没看过的附一行，没有的不附");
}

// ---- 12 月 2 日：单子上的字数、读第 1 回附配图 ----
{
  const st = mkStore();
  put(st, { id: "old1", day: TODAY, at: 1, title: "早先存的一份", n: 0 }, "七个字的译文。");
  const r = await runDibaoCalls([call("dibao_read", {})], dibaoIo(st, TODAY, 1));
  ok(r[0].out.includes("old1｜早先存的一份｜某某馆｜2026-12-01｜7 字｜"), "早先存的没记字数：单子上现数译文，不写问号");

  const pic = "data:image/png;base64,iVBORw0KGgo=";
  const m = { role: "him", calls: [{ id: "u1", name: "dibao_read", input: { id: "a1" }, out: "《陶罐》\n配图附在这一回最后。", pic: "a1" }] };
  const withPic = apiBlocks(m, () => ({ type: "image", source: { type: "base64", media_type: "image/png", data: "iVBORw0KGgo=" } })).results[0];
  const noPic = apiBlocks(m, () => null).results[0];
  ok(Array.isArray(withPic.content) && withPic.content[0].text.startsWith("《陶罐》") && withPic.content[1].type === "image" && !withPic.is_error, "读第 1 回：配图跟着字一起递给他");
  ok(Array.isArray(noPic.content) && noPic.content.length === 1 && noPic.content[0].text.endsWith("（配图这一回没带上：读得早了，或者已经清掉了。）"), "图取不到（清掉了）：说一声没带上");
  ok(typeof apiBlocks({ role: "him", calls: [{ id: "u2", name: "dibao_read", input: {}, out: "单子" }] }).results[0].content === "string", "不带图的照旧是一串字");
  const msgs = [{ role: "her", id: "h1", text: "翻翻邸报", ts: 1 }, { ...m, id: "m1", raw: "我看看。", ts: 2 }, { role: "her", id: "h2", text: "好看吗", ts: 3 }];
  const built = buildMessages(msgs, {}, () => null, () => null, () => null, () => null, { dibaoPic: (id) => (id === "a1" ? pic : null) }).messages;
  const tr = built.flatMap((x) => (Array.isArray(x.content) ? x.content : [])).find((b) => b.type === "tool_result");
  ok(tr && Array.isArray(tr.content) && tr.content.some((b) => b.type === "image" && b.source.data === "iVBORw0KGgo="), "寄给他的那一整段里：最近读的那一回带着图（照编号去存档取）");
}

console.log(`\n通过 ${pass}  失败 ${fail}`);
if (fail) process.exit(1);
