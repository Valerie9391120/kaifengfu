// 备份：装成文件的那串字、认不认得出是开封府的备份、合回存档的规矩（见 src/backup.js）
// 2026 年 12 月 6 日把这一节从 App.jsx 搬出来的时候补的：搬之前这些规矩没有一条有测试看着
import { packBackup, readBackup, mergeBackup } from "../src/backup.js";
import { safeParse } from "../src/util.js";

let pass = 0, failN = 0;
const ok = (c, m) => { if (c) { pass++; console.log("ok:", m); } else { failN++; console.log("FAIL:", m); } };

// 假的存档：只有 get、set，顺手记下写过哪些键
function fakeStore(init = {}) {
  const kv = new Map(Object.entries(init));
  const wrote = [];
  return { kv, wrote, get: async (k) => (kv.has(k) ? kv.get(k) : null), set: async (k, v) => { kv.set(k, v); wrote.push(k); } };
}
const J = JSON.stringify;
const grab = async (f) => { try { await f(); return null; } catch (e) { return e; } };

// ---- safeParse（搬到 util.js 的） ----
ok(safeParse('{"a":1}', null).a === 1 && safeParse("坏的", "给这个") === "给这个" && safeParse("", 7) === 7 && safeParse("null", 7) === null,
  "safeParse：读得出来给读出来的（null 也算读出来了），读不出来给 fallback");

// ---- 装成文件 ----
{
  const s = packBackup({ "kfs2:index": "[]", "kfs2:chat:a": "[1]" }, new Date("2026-12-06T10:00:00.000Z"));
  const o = JSON.parse(s);
  ok(o.app === "kaifengfu" && o.v === 1 && o.exportedAt === "2026-12-06T10:00:00.000Z", "导出：记着是开封府的、第 1 版、几时导的");
  ok(o.data["kfs2:index"] === "[]" && o.data["kfs2:chat:a"] === "[1]" && Object.keys(o.data).length === 2, "导出：存档里的每一条原样装进去");
  ok(J(readBackup(s)) === J(o.data), "导出的再认回来：还是那些记录");
}

// ---- 认文件 ----
{
  ok(J(readBackup(J({ app: "kaifengfu", data: { a: "1" } }))) === J({ a: "1" }), "认文件：是开封府的，把里头的记录给出来");
  const e1 = await grab(() => readBackup(J({ app: "别家", data: { a: "1" } })));
  const e2 = await grab(() => readBackup(J({ app: "kaifengfu" })));
  const e3 = await grab(() => readBackup(J({ app: "kaifengfu", data: "不是一摞记录" })));
  const e4 = await grab(() => readBackup("null"));
  ok([e1, e2, e3, e4].every((e) => e && e.message === "这不是开封府的备份"), "认文件：别家的、没带记录的、记录不成样子的、空的：都说“这不是开封府的备份”");
  const e5 = await grab(() => readBackup("{坏的"));
  ok(e5 instanceof SyntaxError, "认文件：字是坏的，原样把 JSON 的错抛出去（界面上接着说“导入没成功”）");
}

// ---- 合回存档：哪些导、哪些不导 ----
{
  const st = fakeStore({ "kfs2:chat:old": "眼下的", "kfs2:settings": "眼下的设置", "kfs2:avatar:her": "旧头像" });
  const n = await mergeBackup({
    "kfs2:chat:new": "备份带来的",
    "kfs2:chat:old": "备份里的旧样子",
    "kfs2:settings": "备份里的设置",
    "kfs2:lastChat": "new",
    "kfs2:usage:2026-12": "备份里的用量",
    "kfs2:avatar:her": "备份里的头像",
    "kfs2:avatar:him": "他的头像",
    "别的东西": "不是开封府的键",
    "kfs2:odd": 123,
    "kfs2:nul": null,
  }, st);
  ok(st.kv.get("kfs2:chat:new") === "备份带来的", "眼下没有的记录：导进来");
  ok(st.kv.get("kfs2:chat:old") === "眼下的", "眼下已经有的记录：不盖");
  ok(st.kv.get("kfs2:settings") === "眼下的设置" && !st.kv.has("kfs2:lastChat") && !st.kv.has("kfs2:usage:2026-12"), "设置、眼下开着哪一段、用量：不跟着备份走");
  ok(st.kv.get("kfs2:avatar:her") === "备份里的头像" && st.kv.get("kfs2:avatar:him") === "他的头像", "头像：眼下有也照备份里的换上");
  ok(!st.kv.has("别的东西") && !st.kv.has("kfs2:odd") && !st.kv.has("kfs2:nul"), "不是开封府的键、不是字串的：不导");
  ok(n === 3 && J(st.wrote.slice().sort()) === J(["kfs2:avatar:her", "kfs2:avatar:him", "kfs2:chat:new"]), `回的数是真写进去的那几条（${n}）`);
}

// ---- 合回存档：聊天目录、记忆库目录 ----
{
  const mine = [{ id: "a", title: "眼下的甲", updatedAt: 300 }, { id: "b", title: "眼下的乙", updatedAt: 100 }];
  const theirs = [{ id: "a", title: "备份里的甲", updatedAt: 999 }, { id: "c", title: "备份带来的丙", updatedAt: 200 }, null, { id: "d", title: "没记时辰的丁" }];
  const st = fakeStore({ "kfs2:index": J(mine), "kfs2:memindex": J([{ id: "m1", updatedAt: 1 }, { id: "m2", updatedAt: 9 }]) });
  const n = await mergeBackup({ "kfs2:index": J(theirs), "kfs2:memindex": J([{ id: "m3", updatedAt: 5 }, { id: "m1", updatedAt: 7 }]) }, st);
  const idx = JSON.parse(st.kv.get("kfs2:index"));
  ok(J(idx.map((c) => c.id)) === J(["a", "c", "b", "d"]), `聊天目录：两边并起来，照最近动过的排，没记时辰的垫底（${idx.map((c) => c.id).join("、")}）`);
  ok(idx.find((c) => c.id === "a").title === "眼下的甲", "聊天目录：两边都有的那一段，留眼下的");
  const mem = JSON.parse(st.kv.get("kfs2:memindex"));
  ok(J(mem.map((c) => c.id)) === J(["m1", "m2", "m3"]), "记忆库目录：两边并起来，眼下的在前、备份多出来的接在后头，不重排");
  ok(n === 2, "目录两本各算一条");
  // 眼下没有目录、备份里的目录是坏的
  const st2 = fakeStore({});
  const n2 = await mergeBackup({ "kfs2:index": J([{ id: "x", updatedAt: 1 }]), "kfs2:memindex": "坏的" }, st2);
  ok(J(JSON.parse(st2.kv.get("kfs2:index")).map((c) => c.id)) === J(["x"]) && st2.kv.get("kfs2:memindex") === "[]" && n2 === 2, "眼下没有目录的照备份的来；备份里的目录读不出来的当空的");
}

// ---- 合回存档：日记按天合 ----
{
  const st = fakeStore({ "kfs2:diary:2026-11": J({ "2026-11-01": "眼下写的一号", "2026-11-03": "眼下写的三号" }) });
  const n = await mergeBackup({
    "kfs2:diary:2026-11": J({ "2026-11-01": "备份里的一号", "2026-11-02": "备份里的二号" }),
    "kfs2:diary:2026-10": J({ "2026-10-31": "备份里上个月的" }),
  }, st);
  const nov = JSON.parse(st.kv.get("kfs2:diary:2026-11"));
  ok(nov["2026-11-01"] === "眼下写的一号" && nov["2026-11-02"] === "备份里的二号" && nov["2026-11-03"] === "眼下写的三号", "日记：同一本里按天合，两边都有的那天留眼下写的");
  ok(JSON.parse(st.kv.get("kfs2:diary:2026-10"))["2026-10-31"] === "备份里上个月的" && n === 2, "日记：眼下没有的那一本整本带进来");
}

// ---- 空的备份 ----
{
  const st = fakeStore({ "kfs2:index": "[]" });
  ok((await mergeBackup({}, st)) === 0 && st.wrote.length === 0, "备份里什么都没有：一条不写，回 0");
}

console.log(`\n通过 ${pass}  失败 ${failN}`);
process.exit(failN ? 1 : 0);
