// 量一量对话占多少（src/chatWeigh.js）：只算大小。里头的话都是编的。
import { weighChat, weighAll, weighLines, fmtBytes } from "../src/chatWeigh.js";
import { weigh } from "../src/chatSegs.js";

let pass = 0, failN = 0;
const ok = (c, m) => { if (c) { pass++; console.log("ok:", m); } else { failN++; console.log("FAIL:", m); } };
const J = JSON.stringify;
const DAY = 86400000;
const D0 = Date.UTC(2026, 11, 1, 10, 0, 0);

ok(fmtBytes(0) === "0" && fmtBytes(512) === "512 字节" && fmtBytes(1500) === "1.5 KB" && fmtBytes(38200) === "38 KB" && fmtBytes(1234567) === "1.23 MB" && fmtBytes(9912000) === "9.9 MB" && fmtBytes(20500000) === "20.5 MB", "大小写成人看的：字节、KB、MB");

const her = (id, d, text, extra = {}) => ({ id, role: "her", ts: D0 + d * DAY, text, ...extra });
const him = (id, d, raw, extra = {}) => ({ id, role: "him", ts: D0 + d * DAY + 60000, items: [{ type: "text", text: raw }], raw, thinking: "", tools: [], toolNote: "", ...extra });
const msgs = [
  her("h1", 0, "早"),
  him("m1", 0, "早上好。".repeat(50)),
  her("h2", 0, "看这张", { items: [{ kind: "photo", imgId: "p1" }] }),
  him("m2", 0, "看到了", { thinking: "想了一会儿。".repeat(100), calls: [{ id: "c1", name: "book_look", input: {}, out: "库里的东西。".repeat(400) }, { id: "c2", name: "diary_read", input: {}, out: "日记。".repeat(50) }] }),
  her("h3", 2, "改过的一句", { alts: [{ node: { text: "原来那句" }, tail: [{ id: "x", role: "him", raw: "旧的回话。".repeat(200) }] }], altIdx: 1 }),
  him("m3", 2, "好"),
  { id: "s1", role: "sys", text: "别的一行" },
];
const w = weighChat(msgs);
const whole = weigh(J(msgs));
ok(w.count === 7 && w.total === whole && w.sealed === Math.round((whole * 4) / 3), "一共几条、整段多重（跟整段的字称出来一样）、锁好以后大约多重");
ok(w.her.n === 3 && w.him.n === 3 && w.other.n === 1 && w.her.bytes + w.him.bytes + w.other.bytes + 1 === w.total, "她的、他的、别的各几条各多重，加起来对得上");
const f = (name) => w.fields.find((x) => x.name === name);
ok(w.fields[0].name === "him.calls" && f("him.calls").label === "他用过的工具，连翻到的结果" && f("him.calls").bytes > weigh("库里的东西。".repeat(400)), "最占地方的排最前：这里是他用过的工具连结果");
ok(f("him.raw").label === "他的原话（又存的一份）" && f("him.items").label === "他的话（拆好的一块块）" && f("him.raw").bytes > 500 && f("him.items").bytes > f("him.raw").bytes, "他的话存了两份，各算各的");
ok(f("him.thinking").bytes > weigh("想了一会儿。".repeat(100)) && f("her.alts").label.startsWith("她改过的话留下的旧版") && f("her.alts").bytes > weigh("旧的回话。".repeat(200)), "心里话、改过的话留下的旧版都数得出来");
ok(f("her.text").label === "她的话" && f("her.items").label === "她发的图、文档的记号" && f("other.text").label === "other.text" && !f("her.id") && !f("him.ts") && w.small > 0, "她的话、图的记号各一样；不认得的照原名；编号钟点这些归到零头里");
ok(w.fields.every((x, i) => i === 0 || w.fields[i - 1].bytes >= x.bytes) && w.fields.every((x) => x.share >= 0 && x.share <= 100), "照大小排，占比在零到一百之间");
ok(w.tools.length === 2 && w.tools[0].name === "book_look" && w.tools[1].name === "diary_read" && w.tools[0].bytes > w.tools[1].bytes, "工具里头哪一样占得多");
ok(w.days.n === 2 && w.days.max > w.days.avg && new Date(w.days.maxDay).getUTCDate() === 1, "聊了几天、最多的一天是哪天、平均一天多少");
ok(w.biggest.role === "him" && w.biggest.bytes > 7000 && w.segs.n === 2 && w.segs.max > w.segs.last, "最大的一条是谁的；照小段存会切成两段（两天）");
const w2 = weighChat(msgs, { cap: 3000 });
ok(w2.segs.n > 2, "封顶小一点：切得更多");
ok(weighChat([]).count === 0 && weighChat(null).total === 2 && weighChat([]).segs === null, "空的对话、不是一串的：都是零");

const all = weighAll([["a", J(msgs)], ["b", "[]"], ["c", J(msgs.slice(0, 2))], ["d", null]]);
ok(all.n === 3 && all.top.id === "a" && all.total === weigh(J(msgs)) + 2 + weigh(J(msgs.slice(0, 2))) && all.sizes[0] === weigh(J(msgs)) && all.sizes.length === 3, "所有对话：几段、合起来多少、最大的是哪一段");
const lines = weighLines(all, w);
const text = lines.join("\n");
ok(lines[0].startsWith("一共 3 段对话") && text.includes("最大的那一段：7 条") && text.includes("哪样占地方：") && text.includes("book_look") && text.includes("照小段存：切成 2 段") && text.includes("12 月 1 日"), "写成一行一行的字：总数、最大那段、哪样占地方、工具、切成几段");
ok(!text.includes("早上好") && !text.includes("库里的东西") && !text.includes("原来那句") && !text.includes("想了一会儿") && !text.includes("看这张"), "那几行字里一句对话的内容都没有");
ok(weighLines(weighAll([]), null).length === 1 && weighLines(weighAll([]), null)[0].includes("一共 0 段对话"), "一段对话都没有：只有头一行");

console.log(`\n${pass} 通过, ${failN} 失败`);
process.exit(failN ? 1 : 0);
