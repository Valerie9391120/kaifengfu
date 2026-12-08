// 型号那张单子和跟着它的三张表（见 src/models.js）：单子上是哪十四个、怎么分文件夹、一个型号认到表里哪一行、Haiku 5.5 那两档价
import { DEFAULT_MODEL, LINES, MODELS, modelLabel, lineOf, windowOf, thinksFirst, costOf } from "../src/models.js";

let pass = 0, failN = 0;
const ok = (c, m) => { if (c) { pass++; console.log("ok:", m); } else { failN++; console.log("FAIL:", m); } };
const J = JSON.stringify;
const M = 1000000;

// ---- 单子、文件夹 ----
ok(J(LINES.map((l) => [l.key, l.label])) === J([["fable", "Fable"], ["opus", "Opus"], ["sonnet", "Sonnet"], ["haiku", "Haiku"]]), "四个小文件夹：Fable、Opus、Sonnet、Haiku，照这个次序");
const inLine = (k) => MODELS.filter((m) => m.line === k).map((m) => m.label).join("、");
ok(inLine("fable") === "Fable 5.2、Fable 5.1、Fable 5" && inLine("opus") === "Opus 5.5、Opus 5、Opus 4.8、Opus 4.7、Opus 4.6、Opus 4.5" && inLine("sonnet") === "Sonnet 5.5、Sonnet 5、Sonnet 4.6" && inLine("haiku") === "Haiku 5.5、Haiku 4.5",
  "每个文件夹里是哪几个，新的在上（Fable 三个、Opus 六个、Sonnet 三个、Haiku 两个）");
ok(MODELS.length === 14 && new Set(MODELS.map((m) => m.id)).size === 14 && new Set(MODELS.map((m) => m.label)).size === 14 && MODELS.every((m) => LINES.some((l) => l.key === m.line) && m.note && /^claude-[a-z0-9.-]+$/.test(m.id)),
  "一共十四个，型号、名字都不重样；个个有文件夹、有一句小字，型号是小后端和笔记本那扇门认的写法");
ok(MODELS.some((m) => m.id === DEFAULT_MODEL) && lineOf(DEFAULT_MODEL) === "sonnet" && modelLabel(DEFAULT_MODEL) === "Sonnet 4.6", "一上来用的那个（Sonnet 4.6）在单子上，在 Sonnet 那个文件夹里");
ok(MODELS.every((m) => !/mythos/i.test(m.id)), "要过资质审核才能用的 Mythos 不列");
ok(MODELS.every((m) => lineOf(m.id) === m.line && modelLabel(m.id) === m.label && m.id.startsWith("claude-" + m.line + "-")), "单子上每个型号都认得回它自己那一行，文件夹跟型号名里写的是同一个");
ok(lineOf("claude-不认识") === "" && lineOf("") === "" && lineOf(undefined) === "" && modelLabel("claude-new-9") === "claude-new-9" && modelLabel("") === "" && modelLabel(undefined) === "",
  "单子外的型号（自己填的）：不属于哪个文件夹，名字照型号原样写");

// ---- 一个型号认到哪一行：先找一字不差的，再找开头对得上、最长的 ----
ok(modelLabel("claude-opus-5") === "Opus 5" && modelLabel("claude-opus-5-5") === "Opus 5.5" && modelLabel("claude-fable-5") === "Fable 5" && modelLabel("claude-fable-5-2") === "Fable 5.2" && modelLabel("claude-fable-5-1") === "Fable 5.1" && modelLabel("claude-sonnet-5") === "Sonnet 5" && modelLabel("claude-sonnet-5-5") === "Sonnet 5.5",
  "型号名一个是另一个的开头的（Opus 5 和 Opus 5.5、Fable 5 和 Fable 5.2、Sonnet 5 和 Sonnet 5.5）：各认各的");
ok(modelLabel("claude-opus-5-20270101") === "Opus 5" && modelLabel("claude-opus-5-5-20270101") === "Opus 5.5" && modelLabel("claude-opus-4-5-20251101") === "Opus 4.5" && modelLabel("claude-haiku-4-5-20251001") === "Haiku 4.5" && modelLabel("claude-opus-55") === "claude-opus-55" && modelLabel("claude-opus-4-50") === "claude-opus-4-50",
  "后头带着日期的型号认到它那一行（挑开头对得上、最长的）；只是开头几个字一样、不是同一个型号的不认");
const price = (id) => [costOf(id, { input_tokens: M }), costOf(id, { cache_creation_input_tokens: M }), costOf(id, { cache_creation_input_tokens: M, cache_creation: { ephemeral_1h_input_tokens: M } }), costOf(id, { cache_read_input_tokens: M }), costOf(id, { output_tokens: M })].join("/");
ok(price("claude-opus-5") === "5/6.25/10/0.5/25" && price("claude-opus-5-5") === "4/5/8/0.2/20" && price("claude-opus-5-20270101") === "5/6.25/10/0.5/25" && price("claude-fable-5") === "10/12.5/20/1/50" && price("claude-fable-5-2") === "8/10/16/0.2/40" && price("claude-sonnet-5") === "2/2.5/4/0.2/10" && price("claude-sonnet-5-5") === "2/2.5/4/0.1/10",
  "价钱也各算各的：Opus 5 不照 Opus 5.5 算，Fable 5 不照 Fable 5.2 算，Sonnet 5 读缓存比 5.5 贵一倍");

// ---- 三张表都补齐了 ----
ok(MODELS.every((m) => costOf(m.id, { input_tokens: 1000, output_tokens: 1000 }) > 0), "单子上每个型号都算得出账");
ok(price("claude-fable-5-1") === "10/12.5/20/0.25/50" && price("claude-opus-4-8") === "5/6.25/10/0.5/25" && price("claude-opus-4-7") === "5/6.25/10/0.5/25" && price("claude-opus-4-6") === "5/6.25/10/0.5/25" && price("claude-opus-4-5-20251101") === "5/6.25/10/0.5/25" && price("claude-sonnet-4-6") === "3/3.75/6/0.3/15" && price("claude-haiku-4-5-20251001") === "1/1.25/2/0.1/5",
  "别的几个的价（每百万 token：新读、写五分钟的缓存、写一小时的缓存、读缓存、写出）照官方价目页（2026 年 12 月 8 日对的）");
ok(MODELS.filter((m) => windowOf(m.id) === 200000).map((m) => m.label).join("、") === "Opus 4.5、Haiku 4.5" && MODELS.filter((m) => windowOf(m.id) === 1000000).length === 12 && windowOf("claude-opus-5-20270101") === 1000000 && windowOf("claude-不认识") === 200000,
  "屋子：Opus 4.5、Haiku 4.5 二十万，别的十二个一百万；不认识的按二十万");
ok(MODELS.filter((m) => !thinksFirst(m.id)).map((m) => m.label).join("、") === "Opus 4.8、Opus 4.7、Opus 4.6、Opus 4.5、Sonnet 4.6、Haiku 4.5" && thinksFirst("claude-opus-5") && thinksFirst("claude-sonnet-5") && thinksFirst("claude-fable-5") && thinksFirst("claude-haiku-5-5") && !thinksFirst("claude-opus-4-8") && thinksFirst("claude-不认识"),
  "不写明要就不想的是这六个（4.8 及以前的）；Opus 5、Sonnet 5、Fable 5、Haiku 5.5 自己会先想；不认识的当它会想");
ok(J(MODELS.filter((m) => m.ends).map((m) => [m.label, m.ends])) === J([["Opus 4.5", "2027-01-22"]]) && MODELS.find((m) => m.ends).note.includes("2027 年 1 月 22 日"), "快停用的只有 Opus 4.5：记着哪天停，小字里也写着");

// ---- Haiku 5.5 分两档 ----
const h = "claude-haiku-5-5";
const near = (a, b) => Math.abs(a - b) < 1e-9;
ok(near(costOf(h, { input_tokens: 100000 }), 0.01) && near(costOf(h, { input_tokens: 100001 }), 0.0500005) && near(costOf(h, { input_tokens: 50000, output_tokens: 1000 }), 0.0055),
  "Haiku 5.5：一回寄过去的正好十万 token 还照低的那一档，多一个就整回照高的那一档（五倍）");
ok(near(costOf(h, { input_tokens: 1000, cache_read_input_tokens: 99500, output_tokens: 1000 }), (1000 * 0.5 + 99500 * 0.05 + 1000 * 2.5) / M) && near(costOf(h, { input_tokens: 1000, cache_read_input_tokens: 98000, output_tokens: 1000 }), (1000 * 0.1 + 98000 * 0.01 + 1000 * 0.5) / M)
  && near(costOf(h, { input_tokens: 500, cache_creation_input_tokens: 100000, cache_creation: { ephemeral_1h_input_tokens: 100000 }, output_tokens: 0 }), (500 * 0.5 + 100000 * 1) / M),
  "寄过去的多少，是新读的、写缓存的、读缓存的加在一起算（写出的不算）；过了线，连读缓存、写缓存也照高的那一档");
ok(near(costOf("claude-haiku-4-5-20251001", { input_tokens: 500000 }), 0.5) && near(costOf("claude-sonnet-5-5", { input_tokens: 500000 }), 1) && near(costOf("claude-opus-5-5", { input_tokens: 900000 }), 3.6), "别的型号不分档：寄得再多也是一个价");
ok(costOf(h, null) === null && costOf("claude-不认识", { input_tokens: M }) === null, "没有用量、不认识的型号：算不出，不瞎估");

console.log(`\n通过 ${pass}  失败 ${failN}`);
process.exit(failN ? 1 : 0);
