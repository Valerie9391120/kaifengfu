// 对话拆成小段存：切和拼的规矩（src/chatSegs.js）、手机那头接在 store 底下的一层（src/segStore.js）、
// 闹钟那头包在存档外头的一层（alarm/segs.js），再拿真的同步引擎两台设备对一遍。
// 里头的话都是编的。
import { deriveVault, newSalt } from "../src/vault.js";
import { createEngine, cmpTs } from "../src/engine.js";
import {
  CHAT_PREFIX, SEG_PREFIX, SEGS_FLAG, SEG_CAP, isChatKey, isSegKey, chatOfKey, chatKeyOf, segPrefixOf, segKey, parseSegKey,
  logicalKey, logicalKeys, segsOn, segsBack, mayTurnOn, SEGS_ALARM_VER, weigh, readList, joinSegs, legacyExtras, viewOf, planSave,
} from "../src/chatSegs.js";
import { segLayer } from "../src/segStore.js";
import { turnOnIfReady } from "../src/app/useSegsSwitch.js";
import { withChatSegs } from "../alarm/segs.js";
import { createStore } from "../alarm/store.js";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

let pass = 0, failN = 0;
const ok = (c, m) => { if (c) { pass++; console.log("ok:", m); } else { failN++; console.log("FAIL:", m); } };
const J = JSON.stringify;
const eq = (a, b) => J(a) === J(b);
const DAY = 86400000;
const D0 = Date.UTC(2026, 11, 1, 10, 0, 0);
// 一条消息：第 day 天、那天的第 n 条
const msg = (id, day = 0, n = 0, extra = {}) => ({ id, role: n % 2 ? "him" : "her", ts: D0 + day * DAY + n * 60000, text: "话" + id, ...extra });

// 照 planSave 回的把一摞小段改掉（Map：钥匙名 → 字），回写了哪几样、撤了哪几样
const segsIn = (kv, chat) =>
  [...kv.keys()].map((k) => ({ k, p: parseSegKey(k) })).filter((x) => x.p && x.p.chat === chat).sort((a, b) => a.p.no - b.p.no).map((x) => ({ no: x.p.no, text: kv.get(x.k) }));
function save(kv, chat, msgs, opt = {}) {
  const key = chatKeyOf(chat);
  const plan = planSave(chat, J(msgs), segsIn(kv, chat), { legacyText: kv.has(key) ? kv.get(key) : null, ...opt });
  if (!plan) { kv.set(key, J(msgs)); return { sets: [key], dels: [], legacy: true }; }
  for (const [k, t] of plan.sets) kv.set(k, t);
  for (const k of plan.dels) kv.delete(k);
  return { sets: plan.sets.map((x) => x[0]), dels: plan.dels, legacy: false };
}
const whole = (kv, chat) => joinSegs(segsIn(kv, chat).map((s) => s.text));

// ---- 钥匙名 ----
{
  ok(segKey("abc", 7) === "kfs2:cseg:abc:000007" && segKey("abc", 1234567) === "kfs2:cseg:abc:1234567", "段的钥匙名：对话加六位的段号（不够补零，超了照写）");
  ok(eq(parseSegKey("kfs2:cseg:abc:000007"), { chat: "abc", no: 7 }) && eq(parseSegKey(segKey("hyz", 42)), { chat: "hyz", no: 42 }), "钥匙名认回来：哪段对话、第几段");
  ok(parseSegKey("kfs2:chat:abc") === null && parseSegKey("kfs2:cseg:abc") === null && parseSegKey("kfs2:cseg:abc:x1") === null && parseSegKey("kfs2:cseg::000001") === null, "不是段的、没段号的、段号不是数的、没写哪段对话的：都不认");
  ok(isChatKey("kfs2:chat:abc") && !isChatKey("kfs2:chat:") && !isChatKey("kfs2:cseg:abc:000001") && isSegKey("kfs2:cseg:abc:000001") && !isSegKey("kfs2:chat:abc"), "对话的钥匙名和段的钥匙名分得开");
  ok(chatOfKey("kfs2:chat:abc") === "abc" && chatKeyOf("abc") === "kfs2:chat:abc" && segPrefixOf("abc") === "kfs2:cseg:abc:", "对话的编号和钥匙名来回换");
  ok(!segPrefixOf("abc").startsWith(CHAT_PREFIX) && !SEG_PREFIX.startsWith(CHAT_PREFIX), "段的钥匙名不落在 kfs2:chat: 底下（照前缀找对话的地方不会把段当成对话）");
  ok(logicalKey("kfs2:cseg:abc:000003") === "kfs2:chat:abc" && logicalKey("kfs2:index") === "kfs2:index", "段翻回它那段对话，别的原样");
  ok(eq(logicalKeys(["kfs2:cseg:a:000001", "kfs2:index", "kfs2:cseg:a:000002", "kfs2:chat:a", "kfs2:cseg:b:000001"]), ["kfs2:chat:a", "kfs2:index", "kfs2:chat:b"]), "一串钥匙名翻一遍：同一段对话只留一个");
  ok(segsOn("1") && !segsOn(null) && !segsOn("") && !segsOn("0"), "开关：只有 \"1\" 算开着");
  ok(weigh("abc") === 3 && weigh("开封府") === 9 && weigh("aé") === 3 && SEG_CAP === 200000, "称分量：字母一个、汉字三个；一段装到二十万算满");
}

// ---- 拼 ----
{
  ok(joinSegs(['[{"id":"1"}]', '[{"id":"2"},{"id":"3"}]']) === '[{"id":"1"},{"id":"2"},{"id":"3"}]', "几段接起来就是整段");
  ok(joinSegs(["[]", '[{"id":"1"}]', "[]"]) === '[{"id":"1"}]' && joinSegs([]) === "[]" && joinSegs(["[]"]) === "[]", "空的段不留逗号；一段都没有就是空的一串");
  ok(joinSegs(['[{"id":"1"}]', "坏的", null, '{"id":"9"}', '[{"id":"2"}]']) === '[{"id":"1"},{"id":"2"}]', "不成样子的那一段跳过，别的照接");
  ok(eq(readList("[1,2]"), [1, 2]) && readList("{}") === null && readList("坏的") === null && readList(null) === null, "读一段：是一串才给，不是、读不出来给 null");
}

// ---- 没开开关、还不是小段：照旧 ----
{
  ok(planSave("c", J([msg("a")]), [], {}) === null && planSave("c", J([msg("a")]), [], { on: false, legacyText: "[]" }) === null, "开关没开、这段对话也还不是小段：照旧写整行（回 null）");
}

// ---- 头一回搬成小段 ----
{
  const msgs = [msg("a", 0, 0), msg("b", 0, 1), msg("c", 1, 0), msg("d", 1, 1), msg("e", 3, 0)];
  const kv = new Map([[chatKeyOf("c"), J(msgs)]]);
  const r = save(kv, "c", msgs, { on: true });
  ok(eq(r.sets, [segKey("c", 1), segKey("c", 2), segKey("c", 3)]) && eq(r.dels, [chatKeyOf("c")]), "开关开着：三天的话切成三段，旧的整行排在最后撤掉");
  ok(whole(kv, "c") === J(msgs), "搬完接起来，跟原来那一整段一个字不差");
  ok(eq(readList(kv.get(segKey("c", 1))).map((m) => m.id), ["a", "b"]) && eq(readList(kv.get(segKey("c", 3))).map((m) => m.id), ["e"]), "一天一段：头一天两条在第一段，隔了一天的那条在第三段");
  const kv2 = new Map();
  const r2 = save(kv2, "n", [msg("a")], { on: true });
  ok(eq(r2.sets, [segKey("n", 1)]) && eq(r2.dels, []), "开关开着的新对话：直接存成小段，没有整行可撤");
}

// ---- 装满了也切 ----
{
  const big = "字".repeat(1000); // 一条三千来个字节
  const msgs = Array.from({ length: 300 }, (_, i) => msg("m" + i, 0, i, { text: big }));
  const kv = new Map();
  save(kv, "c", msgs, { on: true });
  const segs = segsIn(kv, "c");
  ok(segs.length >= 4 && segs.every((s) => weigh(s.text) <= SEG_CAP + 3200), `同一天说了九十来万字节：切成 ${segs.length} 段，每段不过二十万出头（最后放进去的那一条可以冒一点）`);
  ok(whole(kv, "c") === J(msgs), "照量切的接起来也一个字不差");
  const r = save(kv, "c", msgs.concat([msg("z", 0, 300)]));
  ok(r.sets.length === 1 && r.dels.length === 0 && r.sets[0] === segKey("c", segs[segs.length - 1].no), "再说一句：只写最后那一段");
  // 小一点的封顶
  const kv3 = new Map();
  save(kv3, "c", msgs.slice(0, 10), { on: true, cap: 7000 });
  ok(segsIn(kv3, "c").length === 4 && eq(segsIn(kv3, "c").map((s) => readList(s.text).length), [3, 3, 3, 1]), "封顶七千：一条三千来，放到第三条过了线，第四条另起一段");
}

// ---- 往后添话 ----
{
  const kv = new Map();
  let msgs = [msg("a", 0, 0), msg("b", 0, 1), msg("c", 1, 0)];
  save(kv, "c", msgs, { on: true });
  const before = new Map(kv);
  msgs = msgs.concat([msg("d", 1, 1)]);
  let r = save(kv, "c", msgs);
  ok(eq(r.sets, [segKey("c", 2)]) && eq(r.dels, []) && kv.get(segKey("c", 1)) === before.get(segKey("c", 1)), "同一天接着说：只写最后一段，前头那一段一个字没动（开关关着也照小段写：已经是小段了）");
  msgs = msgs.concat([msg("e", 2, 0), msg("f", 2, 1)]);
  r = save(kv, "c", msgs);
  ok(eq(r.sets, [segKey("c", 3)]) && eq(r.dels, []), "换了日子的头一句和跟着的那一句：另起一段，原来的最后一段不动");
  ok(whole(kv, "c") === J(msgs), "接起来还是整段");
  r = save(kv, "c", msgs);
  ok(eq(r.sets, []) && eq(r.dels, []), "什么都没变再存一遍：一样都不写");
  // 没有钟点的消息不照日子切
  msgs = msgs.concat([{ id: "g", role: "her", text: "没钟点" }, msg("h", 9, 0)]);
  r = save(kv, "c", msgs);
  ok(eq(r.sets, [segKey("c", 3), segKey("c", 4)]) && eq(readList(kv.get(segKey("c", 3))).map((m) => m.id), ["e", "f", "g"]), "没带钟点的那一条跟着眼下这一段；它后头换了日子的照样另起");
}

// ---- 改、删以前的话 ----
{
  const kv = new Map();
  let msgs = [msg("a", 0, 0), msg("b", 0, 1), msg("c", 1, 0), msg("d", 1, 1), msg("e", 2, 0)];
  save(kv, "c", msgs, { on: true });
  msgs = msgs.map((m) => (m.id === "b" ? { ...m, text: "改过了" } : m));
  let r = save(kv, "c", msgs);
  ok(eq(r.sets, [segKey("c", 1)]) && eq(r.dels, []), "改头一天的一句：只写那一段");
  msgs = msgs.filter((m) => m.id !== "c");
  r = save(kv, "c", msgs);
  ok(eq(r.sets, [segKey("c", 2)]) && eq(r.dels, []) && eq(readList(kv.get(segKey("c", 2))).map((m) => m.id), ["d"]), "删第二天的一句：只写那一段");
  msgs = msgs.filter((m) => m.id !== "d");
  r = save(kv, "c", msgs);
  ok(eq(r.sets, []) && eq(r.dels, [segKey("c", 2)]) && whole(kv, "c") === J(msgs), "一段里的话删光了：撤掉那一段，别的不动");
  // 接着说：段号不回头用
  msgs = msgs.concat([msg("f", 5, 0)]);
  r = save(kv, "c", msgs);
  ok(eq(r.sets, [segKey("c", 4)]), "删空过一段以后新起的段：号接着最大的往后排，不回头用");
  // 重新回答：最后一条换成新的一条
  msgs = msgs.slice(0, -1).concat([msg("f2", 5, 1)]);
  r = save(kv, "c", msgs);
  ok(eq(r.sets, [segKey("c", 4)]) && eq(r.dels, []) && eq(readList(kv.get(segKey("c", 4))).map((m) => m.id), ["f2"]), "最后一条换成新的一条（重新回答）：还在最后那一段里换");
  // 全删光
  r = save(kv, "c", []);
  ok(whole(kv, "c") === "[]" && segsIn(kv, "c").length === 1 && kv.get(segKey("c", 1)) === "[]", "话全删光了：留一段空的（这段对话还在）");
  r = save(kv, "c", [msg("z", 6, 0)]);
  ok(eq(r.sets, [segKey("c", 1)]) && whole(kv, "c") === J([msg("z", 6, 0)]), "空的对话里再说话：放进留着的那一段");
}

// ---- 插在中间、挪到后头 ----
{
  const kv = new Map();
  let msgs = [msg("a", 0, 0), msg("b", 0, 1), msg("c", 1, 0), msg("d", 1, 1)];
  save(kv, "c", msgs, { on: true });
  let next = [msgs[0], msg("x", 5, 0), msgs[1], msgs[2], msgs[3]];
  let r = save(kv, "c", next);
  ok(eq(r.sets, [segKey("c", 1)]) && eq(readList(kv.get(segKey("c", 1))).map((m) => m.id), ["a", "x", "b"]), "中间插进来一条新的：跟前一条一段（不照它的日子另起）");
  next = [msg("y", 0, 0)].concat(next);
  r = save(kv, "c", next);
  ok(eq(r.sets, [segKey("c", 1)]) && readList(kv.get(segKey("c", 1)))[0].id === "y", "最前头插进来一条新的：跟后头头一条认得的一段");
  // a 挪到最后
  next = next.filter((m) => m.id !== "a").concat([msgs[0]]);
  r = save(kv, "c", next);
  ok(eq(r.sets, [segKey("c", 1), segKey("c", 2)]) && whole(kv, "c") === J(next), "一条老的被挪到最后头：从原来那一段出来，进眼下这一段，次序对");
}

// ---- 读不出来的那一段不碰 ----
{
  const kv = new Map();
  let msgs = [msg("a", 0, 0), msg("b", 1, 0), msg("c", 2, 0)];
  save(kv, "c", msgs, { on: true });
  kv.set(segKey("c", 2), "坏掉的一段");
  const seen = readList(whole(kv, "c"));
  ok(eq(seen.map((m) => m.id), ["a", "c"]), "有一段坏了：别的段照样看得见");
  const r = save(kv, "c", seen.concat([msg("d", 2, 1), msg("e", 3, 0)]));
  ok(!r.sets.includes(segKey("c", 2)) && !r.dels.includes(segKey("c", 2)) && kv.get(segKey("c", 2)) === "坏掉的一段", "照看得见的那些接着存：坏的那一段不改、不撤");
  ok(eq(r.sets, [segKey("c", 3), segKey("c", 4)]), "新起的段排在它后头，不占它的号");
}

// ---- 要存的不是一串消息 ----
{
  const kv = new Map();
  save(kv, "c", [msg("a")], { on: true });
  const plan = planSave("c", "不是一串", segsIn(kv, "c"), {});
  ok(eq(plan, { sets: [[chatKeyOf("c"), "不是一串"]], dels: [segKey("c", 1)] }), "已经是小段的对话，要存的却不是一串消息（不该有）：照整行存，小段撤掉");
  ok(planSave("c", "不是一串", [], { on: true }) === null, "不是小段的：照旧整行存");
}

// ---- 小段和旧的整行同时在 ----
{
  const a = msg("a", 0, 0), b = msg("b", 0, 1), c = msg("c", 1, 0), x = msg("x", 1, 1), y = msg("y", 1, 2);
  ok(eq(legacyExtras([a, b, c], [a, b, c, x, y]).map((m) => m.id), ["x", "y"]), "整行比小段多出来、排在最后头的那几条：捡回来");
  ok(eq(legacyExtras([a, c], [a, b, c, x]).map((m) => m.id), ["x"]), "排在前头、小段里没有的（这边删掉的）不捡");
  ok(eq(legacyExtras([a, b, c], [a, b]), []) && eq(legacyExtras([a, b], [a, b]), []), "整行里没有多出来的：不捡");
  ok(eq(legacyExtras([a, b], [x, y]), []) && eq(legacyExtras([], [x, y]), []), "两边一条对得上的都没有：不捡");
  ok(viewOf([J([a, b]), J([c])], J([a, b, c, x])) === J([a, b, c, x]) && viewOf([J([a, b]), J([c])], null) === J([a, b, c]) && viewOf([J([a])], "坏的") === J([a]), "上头看见的：小段接起来，整行里新添的接在后头；整行读不出来就只看小段");

  // 搬到一半断了：只写了头两段，整行还在
  const kv = new Map([[chatKeyOf("c"), J([a, b, c, x, y])], [segKey("c", 1), J([a, b])]]);
  ok(viewOf(segsIn(kv, "c").map((s) => s.text), kv.get(chatKeyOf("c"))) === J([a, b, c, x, y]), "搬到一半断了（只写了第一段，整行还在）：看见的还是整段");
  const r = save(kv, "c", [a, b, c, x, y]);
  ok(eq(r.dels, [chatKeyOf("c")]) && !kv.has(chatKeyOf("c")) && whole(kv, "c") === J([a, b, c, x, y]) && eq(r.sets, [segKey("c", 2)]), "下一回存：把剩下的补成小段，整行撤掉");

  // 有一头照着旧整行又添了一条，这一头存的时候手上那份没有它
  const kv2 = new Map();
  save(kv2, "c", [a, b, c], { on: true });
  kv2.set(chatKeyOf("c"), J([a, b, c, x]));
  const mine = [a, b, c, msg("m", 1, 5)];
  const r2 = save(kv2, "c", mine);
  ok(eq(readList(whole(kv2, "c")).map((m) => m.id), ["a", "b", "c", "m", "x"]) && !kv2.has(chatKeyOf("c")) && r2.dels.includes(chatKeyOf("c")), "旧的整行又冒出来、里头多一条：存的时候捡进来，整行撤掉");
  // 这一回存的正好是删掉一条：整行里还留着它，不捡回来
  const kv3 = new Map();
  save(kv3, "c", [a, b, c], { on: true });
  kv3.set(chatKeyOf("c"), J([a, b, c]));
  save(kv3, "c", [a, b]);
  ok(eq(readList(whole(kv3, "c")).map((m) => m.id), ["a", "b"]), "这一回删掉的那一条，旧整行里还留着：不捡回来");
}

// ---- 放开关之前看闹钟的心跳 ----
{
  const now = Date.UTC(2026, 11, 19, 12, 0, 0);
  const beat = (o) => J({ v: 1, at: now - 60000, ...o });
  ok(SEGS_ALARM_VER === "2026-12-19" && mayTurnOn(null, now) && mayTurnOn("", now) && mayTurnOn("坏的", now) && mayTurnOn("[]", now) === true, "没有心跳（没装过闹钟）、心跳读不出来：可以开");
  ok(mayTurnOn(beat({ ver: "2026-12-19" }), now) && mayTurnOn(beat({ ver: "2027-01-05" }), now), "闹钟是认得小段的那一版、或者更新的：可以开");
  ok(!mayTurnOn(beat({ ver: "2026-12-02" }), now) && !mayTurnOn(beat({ ver: "2026-11-21" }), now) && !mayTurnOn(beat({}), now) && !mayTurnOn(beat({ ver: 20261219 }), now), "闹钟是旧的、没写版本、版本不是字：不开");
  ok(mayTurnOn(J({ v: 1, at: now - 31 * DAY, ver: "2026-11-21" }), now) && !mayTurnOn(J({ v: 1, at: now - 29 * DAY, ver: "2026-11-21" }), now) && !mayTurnOn(J({ v: 1, ver: "2026-11-21" }), now), "旧闹钟的心跳是一个月以前的（早不跑了）：不为它等；不到一个月、没写钟点的：照旧不开");
  ok(segsBack("0") && !segsBack("1") && !segsBack(null) && !segsOn("0"), "开关写成 \"0\" 是往回搬，不算开着");
}

// ---- 手机放开关（app/useSegsSwitch.js 的 turnOnIfReady） ----
{
  const now = Date.UTC(2026, 11, 19, 12, 0, 0);
  // 假的存档：手上有什么、同步一遍会拉下来什么、连没连上
  const fake = (init = {}, { pulls = {}, offline = false, never = false } = {}) => {
    const kv = new Map(Object.entries(init));
    const log = [];
    let status = { offline: false, lastSync: 0 };
    return {
      kv, log,
      peek: (k) => (kv.has(k) ? kv.get(k) : null),
      syncNow: async () => { log.push("sync"); for (const [k, v] of Object.entries(pulls)) kv.set(k, v); status = { offline, lastSync: never || offline ? 0 : now }; return 0; },
      onStatus: (fn) => { fn(status); return () => {}; },
      set: async (k, v) => { kv.set(k, v); log.push("set " + k + "=" + v); return true; },
    };
  };
  const old = J({ v: 1, at: now - 60000, ver: "2026-12-02" });
  const fresh = J({ v: 1, at: now - 60000, ver: "2026-12-19" });
  let s1 = fake();
  ok((await turnOnIfReady(s1, now)) === "on" && eq(s1.log, ["sync", "set kfs2:segs=1"]), "没装闹钟：先跟云端对一遍，再把开关放上");
  s1 = fake({ [SEGS_FLAG]: "1" });
  ok((await turnOnIfReady(s1, now)) === "has" && eq(s1.log, []), "开关已经在了：不对云端、不再放");
  s1 = fake({ [SEGS_FLAG]: "0" });
  ok((await turnOnIfReady(s1, now)) === "has" && eq(s1.log, []) && s1.kv.get(SEGS_FLAG) === "0", "开关写成 \"0\"（正往回搬）：不把它改回去");
  s1 = fake({}, { offline: true });
  ok((await turnOnIfReady(s1, now)) === "offline" && eq(s1.log, ["sync"]), "没连上：不放（云上是什么样还不知道）");
  s1 = fake({}, { never: true });
  ok((await turnOnIfReady(s1, now)) === "offline" && eq(s1.log, ["sync"]), "这一回一遍都没对成：不放");
  s1 = fake({}, { pulls: { [SEGS_FLAG]: "1" } });
  ok((await turnOnIfReady(s1, now)) === "has" && eq(s1.log, ["sync"]), "对云端的时候发现别的设备放过了：不再放一遍");
  s1 = fake({ "kfs2:fox:state": old });
  ok((await turnOnIfReady(s1, now)) === "alarm" && eq(s1.log, ["sync"]) && !s1.kv.has(SEGS_FLAG), "家里的闹钟还是旧的：不放");
  s1 = fake({}, { pulls: { "kfs2:fox:state": old } });
  ok((await turnOnIfReady(s1, now)) === "alarm" && !s1.kv.has(SEGS_FLAG), "手上没有心跳、对云端才拉到旧闹钟的心跳（刚登录的新设备）：不放");
  s1 = fake({ "kfs2:fox:state": old }, { pulls: { "kfs2:fox:state": fresh } });
  ok((await turnOnIfReady(s1, now)) === "on" && s1.kv.get(SEGS_FLAG) === "1", "闹钟换成新的了（新的心跳拉下来了）：放上");
}

// ---- 往回搬（开关写成 "0"） ----
{
  const msgs = [msg("a", 0, 0), msg("b", 1, 0), msg("c", 2, 0)];
  const kv = new Map();
  save(kv, "c", msgs, { on: true });
  const more = msgs.concat([msg("d", 2, 1)]);
  const plan = planSave("c", J(more), segsIn(kv, "c"), { back: true });
  ok(eq(plan, { sets: [[chatKeyOf("c"), J(more)]], dels: [segKey("c", 1), segKey("c", 2), segKey("c", 3)] }), "往回搬：存成小段的对话，这一回整段写回一行（先写整行），小段都撤");
  ok(planSave("c", J(more), [], { back: true }) === null && planSave("c", J(more), [], { back: true, on: true }) === null, "往回搬的时候，本来就是整行的照旧写整行");
  const r = save(kv, "c", more, { back: true });
  ok(kv.get(chatKeyOf("c")) === J(more) && segsIn(kv, "c").length === 0 && eq(r.sets, [chatKeyOf("c")]), "搬回去以后：只剩那一整行");
}

// ---- 乱改一气，每一步接起来都对 ----
{
  let seed = 20261218;
  const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  const kv = new Map();
  let msgs = [];
  let n = 0, day = 0, good = true, appends = 0, appendSets = 0;
  for (let step = 0; step < 400 && good; step++) {
    const r = rnd();
    let isAppend = false;
    if (r < 0.6 || msgs.length < 3) {
      if (rnd() < 0.15) day++;
      msgs = msgs.concat([msg("r" + n++, day, n, { text: "话".repeat(Math.floor(rnd() * 400)) })]);
      isAppend = true;
    } else if (r < 0.75) {
      const i = Math.floor(rnd() * msgs.length);
      msgs = msgs.map((m, j) => (j === i ? { ...m, text: m.text + "改" } : m));
    } else if (r < 0.9) {
      const i = Math.floor(rnd() * msgs.length);
      msgs = msgs.filter((_, j) => j !== i);
    } else {
      const i = Math.floor(rnd() * msgs.length);
      msgs = msgs.slice(0, i).concat([msg("i" + n++, day, n)], msgs.slice(i));
    }
    const res = save(kv, "c", msgs, { on: true, cap: 6000 });
    if (isAppend) { appends++; appendSets += res.sets.length; }
    if (whole(kv, "c") !== J(msgs)) good = false;
    if (isAppend && res.sets.length > 1) good = false;
  }
  ok(good, "添、改、删、插乱来四百步：每一步接起来都跟整段一个字不差，添一句从不多写第二段");
  ok(appends > 150 && appendSets === appends && segsIn(kv, "c").length > 10, `添的那 ${appends} 句，每句正好写一段；最后一共 ${segsIn(kv, "c").length} 段`);
}

// ---- 十兆的对话：说一句要多久、写多少 ----
{
  const body = "这是一段编出来凑字数的话，".repeat(60); // 一条七百来个字、两千多个字节
  const msgs = [];
  for (let d = 0; d < 24; d++) for (let i = 0; i < 180; i++) msgs.push(msg(`b${d}_${i}`, d, i, { text: body, raw: body }));
  const text = J(msgs);
  const kv = new Map();
  let t = Date.now();
  const r0 = save(kv, "big", msgs, { on: true });
  const tMove = Date.now() - t;
  const segs = segsIn(kv, "big");
  const next = msgs.concat([msg("new", 23, 181)]);
  t = Date.now();
  const r1 = save(kv, "big", next);
  const tSay = Date.now() - t;
  const wrote = r1.sets.reduce((n, k) => n + weigh(kv.get(k)), 0);
  console.log(`（整段 ${(weigh(text) / 1e6).toFixed(1)} 兆，切成 ${segs.length} 段；搬一回 ${tMove} 毫秒，往后说一句 ${tSay} 毫秒、写 ${(wrote / 1000).toFixed(0)} KB）`);
  ok(weigh(text) > 9e6 && r0.sets.length === segs.length && segs.every((s) => weigh(s.text) < SEG_CAP + 6000), "二十兆的一段对话搬成小段：每段不过二十万出头");
  ok(r1.sets.length === 1 && wrote > 10000 && wrote < SEG_CAP + 6000 && whole(kv, "big") === J(next), "搬完以后同一天再说一句：只写最后那一段，不到整段的百分之一");
  ok(tSay < 3000, "二十兆的对话里说一句，切这一下三秒以内（这台机器上）");
}

// ============ 手机那头：接在 store 底下的那一层 ============
// 假的引擎：只有手上那份（get、keys 现成的，set、del 记下动过哪几样）
function fakeEngine(init = {}) {
  const kv = new Map(Object.entries(init));
  const log = [];
  return {
    kv, log,
    get: (k) => (kv.has(k) ? kv.get(k) : null),
    keys: (p = "") => [...kv.keys()].filter((k) => k.startsWith(p)),
    set: async (k, v) => { kv.set(k, v); log.push("set " + k); return true; },
    del: async (k) => { kv.delete(k); log.push("del " + k); },
    exportAll: () => Object.fromEntries(kv),
  };
}
{
  const a = msg("a", 0, 0), b = msg("b", 0, 1), c = msg("c", 1, 0);
  // 开关没开：跟原来一模一样
  const e = fakeEngine({ "kfs2:chat:c1": J([a, b]), "kfs2:index": "[]" });
  const L = segLayer(e);
  ok(L.get("kfs2:chat:c1") === J([a, b]) && L.get("kfs2:chat:没有") === null && L.get("kfs2:index") === "[]", "开关没开：取对话就是那一整行，别的原样，没有的给 null");
  ok((await L.set("kfs2:chat:c1", J([a, b, c]))) === true && eq(e.log, ["set kfs2:chat:c1"]) && e.kv.get("kfs2:chat:c1") === J([a, b, c]), "开关没开：存对话照旧写那一整行，一段小的都不写");
  await L.set("kfs2:index", "[1]");
  ok(e.kv.get("kfs2:index") === "[1]" && eq(L.keys("kfs2:chat:c1"), ["kfs2:chat:c1"]) && eq(L.keys("kfs2:chat:").sort(), ["kfs2:chat:c1"]), "别的照旧存；照前缀问对话：有");
  await L.del("kfs2:chat:c1");
  ok(!e.kv.has("kfs2:chat:c1") && eq(L.keys("kfs2:chat:c1"), []), "删对话：那一行没了");

  // 开关开着：头一回存就搬
  const e2 = fakeEngine({ "kfs2:chat:c1": J([a, b]), "kfs2:chat:c2": J([a]), [SEGS_FLAG]: "1", "kfs2:index": "[]" });
  const L2 = segLayer(e2);
  await L2.set("kfs2:chat:c1", J([a, b, c]));
  ok(eq(e2.log, ["set " + segKey("c1", 1), "set " + segKey("c1", 2), "del kfs2:chat:c1"]), "开关开着：存的时候切成小段写下去，写完才撤旧的整行");
  ok(L2.get("kfs2:chat:c1") === J([a, b, c]) && L2.get("kfs2:chat:c2") === J([a]), "搬过的取出来是整段；没动过的那一段还是整行，照样取得到");
  ok(L2.get("kfs2:chat:c1") === L2.get("kfs2:chat:c1"), "连着取两回：给的是同一串字（没重拼）");
  ok(eq(L2.keys("kfs2:chat:c1"), ["kfs2:chat:c1"]) && eq(L2.keys("kfs2:chat:").sort(), ["kfs2:chat:c1", "kfs2:chat:c2"]) && eq(L2.keys("kfs2:chat:没有"), []), "照前缀问对话：存成小段的照 kfs2:chat: 露一回，不多不少");
  ok(L2.keys("").every((k) => !isSegKey(k)) && L2.keys("kfs2:c").every((k) => !isSegKey(k)) && L2.keys("").includes("kfs2:chat:c1") && L2.keys("kfs2:index").length === 1, "小段的钥匙名不往上露；别的前缀照旧");
  e2.log.length = 0;
  const d = msg("d", 1, 1);
  await L2.set("kfs2:chat:c1", J([a, b, c, d]));
  ok(eq(e2.log, ["set " + segKey("c1", 2)]) && L2.get("kfs2:chat:c1") === J([a, b, c, d]), "再说一句：只动最后一段；取出来是新的整段");
  ok(eq(L2.changed([segKey("c1", 2), "kfs2:index", segKey("c1", 1), "kfs2:chat:c2"]), ["kfs2:chat:c1", "kfs2:index", "kfs2:chat:c2"]), "别的设备改了哪几样：小段翻回它那段对话");
  const out = L2.exportAll();
  ok(out["kfs2:chat:c1"] === J([a, b, c, d]) && out["kfs2:chat:c2"] === J([a]) && out["kfs2:index"] === "[]" && !(SEGS_FLAG in out) && Object.keys(out).every((k) => !isSegKey(k)), "导出备份：对话照整段给，小段和开关不往外带");
  // 另一头照着旧整行又添了话
  const x = msg("x", 1, 2);
  e2.kv.set("kfs2:chat:c1", J([a, b, c, x]));
  ok(eq(readList(L2.get("kfs2:chat:c1")).map((m) => m.id), ["a", "b", "c", "d", "x"]), "旧的整行又冒出来：取的时候那一条接在后头");
  e2.log.length = 0;
  await L2.set("kfs2:chat:c1", L2.get("kfs2:chat:c1"));
  ok(e2.log.includes("del kfs2:chat:c1") && !e2.kv.has("kfs2:chat:c1") && eq(readList(L2.get("kfs2:chat:c1")).map((m) => m.id), ["a", "b", "c", "d", "x"]), "存一回：那一条落进小段，整行撤掉");
  e2.log.length = 0;
  await L2.del("kfs2:chat:c1");
  ok(eq(e2.log, ["del " + segKey("c1", 1), "del " + segKey("c1", 2)]) && L2.get("kfs2:chat:c1") === null && eq(L2.keys("kfs2:chat:c1"), []), "删存成小段的对话：每一段都撤，不去撤本来就没有的整行");
  // 开着开关的新对话
  await L2.set("kfs2:chat:new1", J([a]));
  ok(e2.kv.has(segKey("new1", 1)) && !e2.kv.has("kfs2:chat:new1") && L2.get("kfs2:chat:new1") === J([a]), "开关开着的新对话：直接是小段");
  // 开关写成 "0"：往回搬
  const e4 = fakeEngine({ [SEGS_FLAG]: "1" });
  const L4 = segLayer(e4);
  await L4.set("kfs2:chat:r1", J([a, b, c]));
  e4.kv.set(SEGS_FLAG, "0");
  e4.log.length = 0;
  ok(L4.get("kfs2:chat:r1") === J([a, b, c]), "开关写成 \"0\"：还没存过的那段对话照样取得到整段");
  await L4.set("kfs2:chat:r1", J([a, b, c, d]));
  ok(eq(e4.log, ["set kfs2:chat:r1", "del " + segKey("r1", 1), "del " + segKey("r1", 2)]) && L4.get("kfs2:chat:r1") === J([a, b, c, d]) && e4.keys(SEG_PREFIX).length === 0, "开关写成 \"0\"：存一回就搬回一整行，小段撤掉");
  e4.log.length = 0;
  await L4.set("kfs2:chat:r2", J([a]));
  ok(eq(e4.log, ["set kfs2:chat:r2"]), "开关写成 \"0\"：新对话照整行存");
  // 存不进去的那一回照实回
  const e3 = fakeEngine({ [SEGS_FLAG]: "1" });
  e3.set = async () => false;
  ok((await segLayer(e3).set("kfs2:chat:c9", J([a]))) === false, "底下没存进去：照实回没存上");
}

// ============ 闹钟那头：包在存档外头的那一层 ============
// 假的存档：照 alarm/store.js 的脾气（取要等、写一样是一样、有却读不出来就抛错）
function fakeAlarmStore(init = {}) {
  const kv = new Map(Object.entries(init));
  const log = [];
  const broken = new Set();
  let pulled = [];
  return {
    kv, log, broken,
    setPulled: (list) => (pulled = list),
    get: async (k) => { if (broken.has(k)) throw Object.assign(new Error("读不出来"), { code: "store" }); return kv.has(k) ? kv.get(k) : null; },
    peek: (k) => (kv.has(k) && kv.get(k).length < 50 ? kv.get(k) : null),
    keys: (p = "") => [...kv.keys()].filter((k) => k.startsWith(p)),
    has: (k) => kv.has(k),
    set: async (k, v) => { kv.set(k, v); log.push("set " + k); return true; },
    del: async (k) => { kv.delete(k); log.push("del " + k); return true; },
    pull: async () => pulled,
    sealedOfKey: async (k) => (kv.has(k) ? "封(" + kv.get(k).length + ":" + k + ")" : ""),
    open: async () => 0,
    size: () => kv.size,
  };
}
{
  const a = msg("a", 0, 0), b = msg("b", 0, 1), c = msg("c", 1, 0);
  const base = fakeAlarmStore({ "kfs2:chat:hyz": J([a, b]), "kfs2:settings": "{}" });
  const S = withChatSegs(base);
  ok((await S.get("kfs2:chat:hyz")) === J([a, b]) && (await S.get("kfs2:settings")) === "{}" && (await S.get("kfs2:chat:没有")) === null && S.has("kfs2:chat:hyz") && !S.has("kfs2:chat:没有"), "闹钟，开关没开：取对话就是那一整行，别的原样");
  await S.set("kfs2:chat:hyz", J([a, b, c]));
  ok(eq(base.log, ["set kfs2:chat:hyz"]), "闹钟，开关没开：存对话照旧写那一整行");
  ok((await S.sealedOfKey("kfs2:chat:hyz")) === (await base.sealedOfKey("kfs2:chat:hyz")), "闹钟：整行的指纹照旧");
  ok(typeof S.open === "function" && S.size() === 2, "闹钟：别的本事原样带着");

  // 手机那头把它搬成了小段
  base.kv.delete("kfs2:chat:hyz");
  base.kv.set(segKey("hyz", 1), J([a, b]));
  base.kv.set(segKey("hyz", 2), J([c]));
  ok((await S.get("kfs2:chat:hyz")) === J([a, b, c]) && S.has("kfs2:chat:hyz") && eq(S.keys("kfs2:chat:"), ["kfs2:chat:hyz"]) && S.keys("").every((k) => !isSegKey(k)), "闹钟：手机搬成小段以后，取出来照样是整段，问有没有、问有哪些都对");
  const f1 = await S.sealedOfKey("kfs2:chat:hyz");
  base.log.length = 0;
  const d = msg("d", 1, 1);
  await S.set("kfs2:chat:hyz", J([a, b, c, d]));
  ok(eq(base.log, ["set " + segKey("hyz", 2)]) && (await S.get("kfs2:chat:hyz")) === J([a, b, c, d]), "闹钟往存成小段的对话里添一条（开关没开也一样）：只写最后一段，不写回整行");
  const f2 = await S.sealedOfKey("kfs2:chat:hyz");
  ok(f1 && f2 && f1 !== f2 && f2 === (await S.sealedOfKey("kfs2:chat:hyz")), "闹钟：小段的指纹，哪一段变了它跟着变，没变就不变");
  base.setPulled([segKey("hyz", 2), "kfs2:settings", segKey("hyz", 1)]);
  ok(eq(await S.pull(), ["kfs2:chat:hyz", "kfs2:settings"]), "闹钟往下拉：变了的小段翻回它那段对话");
  // 有一段读不出来：抛错，不当它没有
  base.broken.add(segKey("hyz", 1));
  let threw = null;
  try { await S.get("kfs2:chat:hyz"); } catch (e) { threw = e; }
  let threw2 = null;
  try { await S.set("kfs2:chat:hyz", J([d])); } catch (e) { threw2 = e; }
  ok(threw && threw.code === "store" && threw2 && threw2.code === "store" && base.kv.get(segKey("hyz", 2)) === J([c, d]), "闹钟：有一段读不出来，取和存都抛错，不拿残的那份去盖");
  base.broken.clear();
  // 同步取：每一段都不大才给
  ok(S.peek("kfs2:settings") === "{}" && S.peek("kfs2:chat:没有") === null, "闹钟同步取：别的照旧");
  base.kv.set(segKey("p", 1), "[1]");
  base.kv.set(segKey("p", 2), "[2]");
  ok(S.peek("kfs2:chat:p") === "[1,2]", "闹钟同步取对话：每一段都在手上就接起来给");
  base.kv.set(segKey("p", 3), J(Array.from({ length: 30 }, (_, i) => i)));
  ok(S.peek("kfs2:chat:p") === null, "闹钟同步取对话：有一段不在手上（大的），给 null，不给半截");
  // 开关开着：闹钟自己存的也照小段
  base.kv.set(SEGS_FLAG, "1");
  base.kv.set("kfs2:chat:old", J([a]));
  base.log.length = 0;
  await S.set("kfs2:chat:old", J([a, c]));
  ok(eq(base.log, ["set " + segKey("old", 1), "set " + segKey("old", 2), "del kfs2:chat:old"]), "闹钟，开关开着：存的时候搬成小段，写完才撤整行");
  base.log.length = 0;
  await S.del("kfs2:chat:old");
  ok(eq(base.log, ["del " + segKey("old", 1), "del " + segKey("old", 2)]) && !S.has("kfs2:chat:old"), "闹钟删存成小段的对话：每一段都撤");
}

// ============ 真的引擎，两台设备 ============
class FakeRemote {
  constructor() { this.rows = new Map(); this.clock = Date.UTC(2026, 11, 18, 22, 0, 0) * 1000; this.up = 0; this.upCalls = 0; this.down = 0; }
  stamp() {
    this.clock += 1234;
    const ms = Math.floor(this.clock / 1000), us = this.clock % 1000;
    const d = new Date(ms).toISOString().replace("Z", "");
    let frac = (d.split(".")[1] + String(us).padStart(3, "0")).replace(/0+$/, "");
    return d.split(".")[0] + (frac ? "." + frac : "") + "+00:00";
  }
  async upsert(rows) {
    this.upCalls++;
    const t = this.stamp();
    for (const r of rows) { this.up += r.value.length; this.rows.set(r.user_id + "|" + r.key, { ...r, updated_at: t }); }
    return rows.map((r) => ({ key: r.key, updated_at: t }));
  }
  async fetchStamps({ from, cursor, limit }) {
    let list = [...this.rows.values()];
    if (cursor) list = list.filter((r) => cmpTs(r.updated_at, cursor.t) > 0 || (cmpTs(r.updated_at, cursor.t) === 0 && r.key > cursor.k));
    else if (from) list = list.filter((r) => cmpTs(r.updated_at, from) >= 0);
    list.sort((a, b) => cmpTs(a.updated_at, b.updated_at) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
    return list.slice(0, limit).map(({ key, updated_at }) => ({ key, updated_at }));
  }
  async fetchRows(keys) {
    const out = [...this.rows.values()].filter((r) => keys.includes(r.key)).map(({ key, value, updated_at }) => ({ key, value, updated_at }));
    this.down += out.reduce((n, r) => n + r.value.length, 0);
    return out;
  }
}
class FakeLocal {
  constructor() { this.kv = new Map(); this.meta = new Map(); }
  async allKv() { return [...this.kv.values()].map((r) => ({ ...r })); }
  async putKv(r) { this.kv.set(r.k, { ...r }); }
  async putManyKv(rs) { rs.forEach((r) => this.kv.set(r.k, { ...r })); }
  async deleteKv(k) { this.kv.delete(k); }
  async getMeta(id) { return this.meta.get(id) ?? null; }
  async setMeta(id, v) { this.meta.set(id, v); }
}
{
  const vault = await deriveVault("编的暗号-123", newSalt());
  const remote = new FakeRemote();
  const mk = async () => { const e = createEngine({ local: new FakeLocal(), remote, vault, uid: "u1" }); await e.load(); return { e, L: segLayer(e) }; };
  const A = await mk(), B = await mk();
  const body = "编出来凑字数的一句话，".repeat(40);
  const msgs = [];
  for (let d = 0; d < 10; d++) for (let i = 0; i < 60; i++) msgs.push(msg(`m${d}_${i}`, d, i, { text: body }));
  const key = "kfs2:chat:talk1";

  // 头一回的样子：两头都认得小段，可开关没开，照旧写整行
  await A.L.set(key, J(msgs));
  await A.e.push();
  const upLegacy = remote.up;
  await B.e.pull();
  ok(B.L.get(key) === J(msgs) && remote.rows.size === 1, "两台设备，开关没开：整行传上去，另一台拉下来是整段，云上就这一行");
  remote.up = 0; remote.down = 0;
  const m1 = msgs.concat([msg("s1", 9, 100)]);
  await A.L.set(key, J(m1));
  await A.e.push();
  await B.e.pull();
  const upOld = remote.up, downOld = remote.down;
  ok(upOld > upLegacy * 0.9 && downOld > upLegacy * 0.9 && B.L.get(key) === J(m1), `开关没开的时候说一句：整段传一遍（${(upOld / 1000).toFixed(0)} KB）、另一台整段取一遍`);

  // 开关开了（第二回才会有）
  await A.e.set(SEGS_FLAG, "1");
  await A.e.push();
  await B.e.pull();
  remote.up = 0; remote.down = 0;
  const m2 = m1.concat([msg("s2", 9, 101)]);
  await A.L.set(key, J(m2));
  await A.e.push();
  const heard = [];
  B.e.subscribe((keys) => heard.push(B.L.changed(keys)));
  await B.e.pull();
  ok(B.L.get(key) === J(m2) && A.e.get(key) === null && B.e.get(key) === null && A.e.keys(SEG_PREFIX).length === 10, "开关开了以后说一句：这段对话搬成十段，旧的整行两头都撤了，另一台拉下来还是整段");
  ok(heard.length === 1 && eq(heard[0], [key]), "另一台听到的是“这段对话变了”，一回，不是一堆小段的名字");
  ok(eq(B.L.keys(key), [key]) && eq(A.L.keys(CHAT_PREFIX), [key]), "两头照前缀问：这段对话都在");

  remote.up = 0; remote.down = 0;
  const m3 = m2.concat([msg("s3", 9, 102)]);
  await A.L.set(key, J(m3));
  await A.e.push();
  await B.e.pull();
  ok(B.L.get(key) === J(m3) && remote.up < upOld / 8 && remote.down < downOld / 8, `搬完以后再说一句：传上去 ${(remote.up / 1000).toFixed(0)} KB、另一台取 ${(remote.down / 1000).toFixed(0)} KB，不到原来的八分之一`);

  // 另一台（比方闹钟）往里添一条：也只动最后一段
  remote.up = 0;
  const m4 = m3.concat([msg("w1", 9, 103)]);
  await B.L.set(key, J(m4));
  await B.e.push();
  await A.e.pull();
  ok(A.L.get(key) === J(m4) && remote.up < upOld / 8, "另一台往里添一条：也只传最后一段，这一台拉下来是整段");

  // 改最前头的一句
  remote.up = 0;
  const m5 = m4.map((m, i) => (i === 0 ? { ...m, text: "改了头一句" } : m));
  await A.L.set(key, J(m5));
  await A.e.push();
  await B.e.pull();
  ok(B.L.get(key) === J(m5) && remote.up < upOld / 8, "改最前头的一句：只传头一段");

  // 关掉重开（本地的数据库里读回来）
  const A2 = createEngine({ local: A.e._debug ? (() => { const l = new FakeLocal(); return l; })() : new FakeLocal(), remote, vault, uid: "u1" });
  await A2.load();
  await A2.pull();
  const L3 = segLayer(A2);
  ok(L3.get(key) === J(m5) && eq(L3.keys(CHAT_PREFIX), [key]), "一台新设备从头拉一遍：拿到的是整段");

  // 删对话
  await A.L.del(key);
  await A.e.push();
  await B.e.pull();
  ok(B.L.get(key) === null && eq(B.L.keys(key), []) && B.e.keys(SEG_PREFIX).length === 0, "一台删了这段对话：另一台拉下来也没了，小段一段不剩");
}

// ============ 手机（真的引擎）和闹钟（真的存档）对着同一个云端 ============
{
  const vault = await deriveVault("编的暗号-456", newSalt());
  const remote = new FakeRemote();
  // 闹钟那头的云端接口（alarm/cloud.js 的样子：传上去的行不带 user_id，照登录的人补）
  const cloud = {
    fetchStamps: (q) => remote.fetchStamps(q),
    fetchRows: (keys) => remote.fetchRows(keys),
    upsert: (rows) => remote.upsert(rows.map((r) => ({ user_id: "u1", ...r }))),
  };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kfs-segs-"));
  const phone = createEngine({ local: new FakeLocal(), remote, vault, uid: "u1" });
  await phone.load();
  const P = segLayer(phone);
  let alarm = withChatSegs(createStore({ dir, vault, cloud }));
  await alarm.open();
  const key = "kfs2:chat:hyz";
  const body = "编出来凑字数的一句话，".repeat(40);
  const msgs = [];
  for (let d = 0; d < 6; d++) for (let i = 0; i < 50; i++) msgs.push(msg(`f${d}_${i}`, d, i, { text: body }));

  // 开关没开：手机写整行，闹钟取到整段；闹钟添一条也写整行
  await P.set(key, J(msgs));
  await phone.push();
  await alarm.pull();
  ok((await alarm.get(key)) === J(msgs) && alarm.has(key), "手机写的整行，闹钟拉下来取到整段");
  const fp0 = await alarm.sealedOfKey(key);
  const m1 = msgs.concat([msg("w1", 5, 60)]);
  remote.up = 0;
  await alarm.set(key, J(m1));
  const upWhole = remote.up;
  await phone.pull();
  ok(P.get(key) === J(m1) && remote.rows.size === 1 && (await alarm.sealedOfKey(key)) !== fp0, "开关没开，闹钟添一条：照旧写那一整行，手机拉下来看得见，指纹变了");

  // 开关开了，手机说一句：搬成小段
  await phone.set(SEGS_FLAG, "1");
  const m2 = m1.concat([msg("s1", 5, 61)]);
  await P.set(key, J(m2));
  await phone.push();
  const changed = await alarm.pull();
  ok(changed.includes(key) && changed.every((k) => !isSegKey(k)) && (await alarm.get(key)) === J(m2) && alarm.has(key), "手机搬成小段以后，闹钟拉下来：听到的是这段对话变了，取到的是整段");
  ok(eq(alarm.keys(CHAT_PREFIX), [key]) && alarm.keys("").every((k) => !isSegKey(k)), "闹钟问有哪些对话：就这一段，小段不露");
  const fp1 = await alarm.sealedOfKey(key);
  ok(fp1 && fp1 !== fp0 && fp1.split("|").length === 6, "闹钟认的指纹：六段的密文接起来的");

  // 闹钟往里添一条：只传最后一段
  remote.up = 0;
  const m3 = m2.concat([msg("w2", 5, 62)]);
  await alarm.set(key, J(m3));
  ok(remote.up < upWhole / 4 && (await alarm.get(key)) === J(m3) && (await alarm.sealedOfKey(key)) !== fp1, `闹钟往小段的对话里添一条：传了 ${(remote.up / 1000).toFixed(0)} KB（原来整行 ${(upWhole / 1000).toFixed(0)} KB），指纹跟着变`);
  await phone.pull();
  ok(P.get(key) === J(m3) && phone.get(key) === null, "手机拉下来：闹钟添的那一条在，没有冒出整行来");

  // 闹钟关了再开：磁盘上读回来还是整段
  alarm = withChatSegs(createStore({ dir, vault, cloud }));
  await alarm.open();
  ok((await alarm.get(key)) === J(m3) && alarm.has(key), "闹钟关了再开（从这台电脑的磁盘上读回来）：还是整段");

  // 闹钟自己起的新对话：开关开着，直接是小段
  await alarm.pull();
  await alarm.set("kfs2:chat:n1", J([msg("n", 7, 0)]));
  await phone.pull();
  ok(P.get("kfs2:chat:n1") === J([msg("n", 7, 0)]) && phone.get("kfs2:chat:n1") === null && phone.keys(segPrefixOf("n1")).length === 1, "开关开着，闹钟自己起的新对话：直接存成小段，手机取得到");

  // 手机删了这段对话：闹钟那头也没了
  await P.del(key);
  await phone.push();
  await alarm.pull();
  ok(!alarm.has(key) && (await alarm.get(key)) === null, "手机删了这段对话：闹钟拉下来也没了");
  fs.rmSync(dir, { recursive: true, force: true });
}

console.log(`\n${pass} 通过, ${failN} 失败`);
process.exit(failN ? 1 : 0);
