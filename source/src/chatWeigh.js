// =====================================================
// 量一量对话在库房里占多少、哪样最占地方（账户面板里“量一量对话”那一颗用，界面在 panels/ChatWeigh.jsx）。
// 只算大小，不看内容：给出来的只有数、消息上那几样东西的名字、工具的名字。
// 这里不碰界面、不碰存档，好单独测（tests/chatweigh.test.mjs）。
// 2026 年 12 月添的：一段对话在云端长到了十兆，要知道是什么撑大的，才好定小段装多少算满、先瘦哪一样（见 chatSegs.js）。
// =====================================================

import { weigh, planSave, parseSegKey, SEG_CAP } from "./chatSegs.js";

const DAY_MS = 86400000;

// 消息上那几样东西叫什么（照是谁的话分开记）。没列在这里的照原名给
const LABELS = {
  "her.text": "她的话",
  "her.items": "她发的图、文档的记号",
  "her.alts": "她改过的话留下的旧版（连它们后头的回话）",
  "him.items": "他的话（拆好的一块块）",
  "him.raw": "他的原话（又存的一份）",
  "him.thinking": "他的心里话",
  "him.thoughts": "他的心里话（分段的那一份）",
  "him.calls": "他用过的工具，连翻到的结果",
  "him.alts": "重新回答留下的旧版",
  "him.tools": "他用过哪些连接的名字",
};
const SMALL = new Set(["id", "role", "ts", "kind", "job", "stop", "toolNote", "wake", "note", "hidden", "altIdx", "stopped"]);

// 字节数写成人看的：不到一千写“几百字节”，往上 KB、MB
export function fmtBytes(n) {
  if (!(n > 0)) return "0";
  if (n < 1000) return `${Math.round(n)} 字节`;
  if (n < 999500) return `${n < 9950 ? (n / 1000).toFixed(1) : Math.round(n / 1000)} KB`;
  return `${(n / 1e6).toFixed(n < 1.995e6 ? 2 : 1)} MB`;
}
const pct = (part, total) => (total > 0 ? Math.round((part / total) * 100) : 0);

// 一段对话：一共多少、她的他的各多少、哪几样最占地方、哪几样工具、哪天最多、最大的一条、照小段存会怎么切
export function weighChat(msgs, { cap = SEG_CAP } = {}) {
  const list = Array.isArray(msgs) ? msgs : [];
  const fields = new Map();
  const tools = new Map();
  const days = new Map();
  const who = { her: { n: 0, bytes: 0 }, him: { n: 0, bytes: 0 }, other: { n: 0, bytes: 0 } };
  let total = 1; // 外头那对方括号两个、消息之间的逗号比消息少一个：合起来是一加上每条各带一个
  let small = 0;
  let biggest = null;
  for (const m of list) {
    if (!m || typeof m !== "object") continue;
    const bytes = weigh(JSON.stringify(m)) + 1;
    total += bytes;
    const role = m.role === "her" || m.role === "him" ? m.role : "other";
    who[role].n++;
    who[role].bytes += bytes;
    for (const k of Object.keys(m)) {
      if (m[k] === undefined) continue;
      const b = weigh(JSON.stringify(m[k])) + k.length + 4;
      if (SMALL.has(k)) small += b;
      else fields.set(`${role}.${k}`, (fields.get(`${role}.${k}`) || 0) + b);
    }
    if (Array.isArray(m.calls)) {
      for (const c of m.calls) {
        const name = c && typeof c.name === "string" ? c.name : "（没名字）";
        tools.set(name, (tools.get(name) || 0) + weigh(JSON.stringify(c)));
      }
    }
    if (Number.isFinite(m.ts)) {
      const d = Math.floor(m.ts / DAY_MS);
      days.set(d, (days.get(d) || 0) + bytes);
    }
    if (!biggest || bytes > biggest.bytes) biggest = { bytes, role, ts: Number.isFinite(m.ts) ? m.ts : null };
  }
  if (total < 2) total = 2;
  const rank = (map, label) =>
    [...map.entries()]
      .map(([name, bytes]) => ({ name, label: label ? label(name) : name, bytes, share: pct(bytes, total) }))
      .sort((a, b) => b.bytes - a.bytes);
  const dayList = [...days.entries()].sort((a, b) => b[1] - a[1]);
  const dayBytes = dayList.reduce((n, x) => n + x[1], 0);

  // 照小段存会切成几段、最大的一段多大（照 chatSegs.js 眼下的规矩空切一遍，什么都不写）
  let segs = null;
  const plan = list.length ? planSave("量", JSON.stringify(list), [], { on: true, cap }) : null;
  if (plan) {
    const sizes = plan.sets.filter((x) => parseSegKey(x[0])).map((x) => weigh(x[1]));
    segs = { n: sizes.length, max: Math.max(0, ...sizes), last: sizes.length ? sizes[sizes.length - 1] : 0 };
  }

  return {
    count: list.length,
    total,
    sealed: Math.round((total * 4) / 3), // 锁好、转成能传的字以后大约多大
    her: who.her,
    him: who.him,
    other: who.other,
    fields: rank(fields, (name) => LABELS[name] || name),
    small,
    tools: rank(tools),
    days: { n: dayList.length, max: dayList.length ? dayList[0][1] : 0, maxDay: dayList.length ? dayList[0][0] * DAY_MS : null, avg: dayList.length ? Math.round(dayBytes / dayList.length) : 0 },
    biggest,
    segs,
  };
}

// 所有对话：一共几段、合起来多少、最大的是哪一段（只给编号，名字不往外带）。chats：[[对话的编号, 整段的字], …]
export function weighAll(chats) {
  let total = 0;
  let top = null;
  const sizes = [];
  for (const [id, text] of chats || []) {
    if (typeof text !== "string") continue;
    const bytes = weigh(text);
    total += bytes;
    sizes.push(bytes);
    if (!top || bytes > top.bytes) top = { id, bytes };
  }
  sizes.sort((a, b) => b - a);
  return { n: sizes.length, total, top, sizes: sizes.slice(0, 5) };
}

const dateOf = (ts) => {
  if (ts == null) return "";
  const d = new Date(ts);
  return `${d.getMonth() + 1} 月 ${d.getDate()} 日`;
};

// 量出来的写成一行一行的字（界面照样摆；截图给开发的人看的就是这些）
export function weighLines(all, w) {
  const out = [];
  out.push(`一共 ${all.n} 段对话，合起来 ${fmtBytes(all.total)}；最大的五段：${all.sizes.map(fmtBytes).join("、") || "没有"}`);
  if (!w || !w.count) return out;
  out.push(`最大的那一段：${w.count} 条，${fmtBytes(w.total)}（锁好传上去约 ${fmtBytes(w.sealed)}）`);
  out.push(`她 ${w.her.n} 条 ${fmtBytes(w.her.bytes)}，他 ${w.him.n} 条 ${fmtBytes(w.him.bytes)}${w.other.n ? `，别的 ${w.other.n} 条 ${fmtBytes(w.other.bytes)}` : ""}`);
  out.push("哪样占地方：");
  for (const f of w.fields.slice(0, 8)) out.push(`　${f.label}　${fmtBytes(f.bytes)}　${f.share}%`);
  out.push(`　编号、钟点这些零头　${fmtBytes(w.small)}　${pct(w.small, w.total)}%`);
  if (w.tools.length) {
    out.push("工具里头：");
    for (const t of w.tools.slice(0, 6)) out.push(`　${t.name}　${fmtBytes(t.bytes)}`);
  }
  if (w.days.n) out.push(`聊了 ${w.days.n} 天，平均一天 ${fmtBytes(w.days.avg)}，最多的一天 ${fmtBytes(w.days.max)}（${dateOf(w.days.maxDay)}）`);
  if (w.biggest) out.push(`最大的一条 ${fmtBytes(w.biggest.bytes)}（${w.biggest.role === "her" ? "她的" : w.biggest.role === "him" ? "他的" : "别的"}${w.biggest.ts ? "，" + dateOf(w.biggest.ts) : ""}）`);
  if (w.segs) out.push(`照小段存：切成 ${w.segs.n} 段，最大的一段 ${fmtBytes(w.segs.max)}，眼下最后一段 ${fmtBytes(w.segs.last)}`);
  return out;
}
