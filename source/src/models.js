import { pad } from "./days.js";

export const DEFAULT_MODEL = "claude-sonnet-4-6";

// 单子上列的是官方文档上眼下 Claude API 还能用的全部型号（2026 年 12 月 8 日照 Models overview、Model deprecations 两页对的），
// 照名字分成四个小文件夹（line）：Fable、Opus、Sonnet、Haiku，每个文件夹里新的在上。
// Mythos 那几个要过资质审核才能用，不列；想用单子外的（往后出的新型号），在“自己填”那一格里填型号。
// 官方的型号接口（Models API）里每个型号也带着同样的 line，这里是照它的分法手写的。
// 添一个型号要添四处：这张单子、屋子（WINDOWS）、会不会自己先想（PLAIN_WRITERS）、价钱（PRICES）。
export const LINES = [
  { key: "fable", label: "Fable" },
  { key: "opus", label: "Opus" },
  { key: "sonnet", label: "Sonnet" },
  { key: "haiku", label: "Haiku" },
];
export const MODELS = [
  // Fable 5.2 是 2026 年 11 月 9 日出的，比 5.1 便宜两成
  { id: "claude-fable-5-2", line: "fable", label: "Fable 5.2", note: "最强，也最贵" },
  { id: "claude-fable-5-1", line: "fable", label: "Fable 5.1", note: "上一版，比 5.2 贵" },
  { id: "claude-fable-5", line: "fable", label: "Fable 5", note: "头一版，价同 5.1，接着聊时更费" },
  { id: "claude-opus-5-5", line: "opus", label: "Opus 5.5", note: "最新的 Opus，也是 Opus 里最省的" },
  { id: "claude-opus-5", line: "opus", label: "Opus 5", note: "上一版" },
  { id: "claude-opus-4-8", line: "opus", label: "Opus 4.8", note: "再往前，不先想就写" },
  { id: "claude-opus-4-7", line: "opus", label: "Opus 4.7", note: "再往前，不先想就写" },
  { id: "claude-opus-4-6", line: "opus", label: "Opus 4.6", note: "再往前，不先想就写" },
  // Opus 4.5：屋子只有二十万（别的 Opus 都是一百万），聊长了会早一点抄提要。
  // 官方 2026 年 11 月 23 日宣布停用，2027 年 1 月 22 日起不能用：到了那天把这一行拿掉（底下屋子、价钱两张表里留着，旧账照它的价算）
  { id: "claude-opus-4-5-20251101", line: "opus", label: "Opus 4.5", note: "记得短些；2027 年 1 月 22 日停用", ends: "2027-01-22" },
  { id: "claude-sonnet-5-5", line: "sonnet", label: "Sonnet 5.5", note: "新一代 Sonnet，比 4.6 还省" },
  { id: "claude-sonnet-5", line: "sonnet", label: "Sonnet 5", note: "上一版，价同 5.5，接着聊时略费" },
  { id: "claude-sonnet-4-6", line: "sonnet", label: "Sonnet 4.6", note: "一直陪你聊的这个" },
  // Haiku 5.5：一回寄过去的超过十万 token，单价是五倍（见下面价钱那张表）
  { id: "claude-haiku-5-5", line: "haiku", label: "Haiku 5.5", note: "最快最省；聊得很长时单价翻五倍" },
  { id: "claude-haiku-4-5-20251001", line: "haiku", label: "Haiku 4.5", note: "上一代，记得短些" },
];
// 一个型号在表里是哪一行：先找一字不差的；找不到（型号后头带着日期的那种）找开头对得上、最长的那一个。
// 不能见着开头对上就算：claude-opus-5 是 claude-opus-5-5 的开头，claude-fable-5 是 claude-fable-5-2 的开头，认错了屋子和价钱就都错了
const keyOf = (keys, model) => {
  const id = String(model || "");
  if (keys.includes(id)) return id;
  return keys.filter((k) => id.startsWith(k + "-")).sort((a, b) => b.length - a.length)[0] || null;
};
const modelOf = (id) => {
  const k = keyOf(MODELS.map((m) => m.id), id);
  return k ? MODELS.find((m) => m.id === k) : null;
};
export const modelLabel = (id) => {
  const m = modelOf(id);
  return m ? m.label : id || "";
};
// 哪个文件夹的；单子外的型号回 ""
export const lineOf = (id) => {
  const m = modelOf(id);
  return m ? m.line : "";
};

// 屋子多大：一回最多装得下多少 token（上下文窗口，2026年10月官方文档上的数；Fable 5.2、Opus 4.5 是 11月10日查的，别的是 12月8日查的）。
// “他记多长”要看它：屋子小的模型，对话攒不到那一档写的那么厚就得抄提要（见 recap.js 的 roomFor）。
// 这里没写的模型按二十万算（往小里算，不会撑破）
const WINDOWS = {
  "claude-sonnet-4-6": 1000000,
  "claude-opus-4-6": 1000000,
  "claude-opus-4-7": 1000000,
  "claude-opus-4-8": 1000000,
  "claude-opus-4-5": 200000,
  "claude-fable-5-2": 1000000,
  "claude-fable-5-1": 1000000,
  "claude-fable-5": 1000000,
  "claude-opus-5-5": 1000000,
  "claude-opus-5": 1000000,
  "claude-sonnet-5-5": 1000000,
  "claude-sonnet-5": 1000000,
  "claude-haiku-5-5": 1000000,
  "claude-haiku-4-5": 200000,
};
export function windowOf(model) {
  const id = keyOf(Object.keys(WINDOWS), model);
  return id ? WINDOWS[id] : 200000;
}

// 哪些模型自己会先想一阵再写（2026年10月官方文档“Thinking”那一页的表）。
// Fable 5.2（同 5.1）、Opus 5.5、Sonnet 5.5 的思考不用开、也关不掉：想的那些字不回给这头看，可照样算在 max_tokens 里、按写出的价收钱。
// 下面这六个不写明要就不想（4.8 及以前的；12月8日照那一页的表对的：这头寄的时候不带 thinking 那一项，
// Fable 三个、Opus 5.5、Opus 5、Sonnet 5.5、Sonnet 5、Haiku 5.5 自己会先想，Opus 4.8、4.7、4.6、4.5、Sonnet 4.6、Haiku 4.5 不想）。
// 这里没写的模型当它会先想：新出的都这样；上限放宽一点不碍事，放窄了正文会被想的挤掉。
// 眼下只有抄前情提要的那一回看它（App.jsx 的 RECAP_ROOM_THINK）
const PLAIN_WRITERS = ["claude-sonnet-4-6", "claude-opus-4-8", "claude-opus-4-7", "claude-opus-4-6", "claude-opus-4-5", "claude-haiku-4-5"];
export const thinksFirst = (model) => !keyOf(PLAIN_WRITERS, model);

// 每百万 token 的美元价：[新读, 5分钟缓存写, 1小时缓存写, 缓存读, 写出]（2026年10月官方价；Fable 5.2、Opus 4.5 是 11月10日查的，别的是 12月8日照 Pricing 那一页对的）
const PRICES = {
  "claude-sonnet-4-6": [3, 3.75, 6, 0.3, 15],
  "claude-opus-4-6": [5, 6.25, 10, 0.5, 25],
  "claude-opus-4-7": [5, 6.25, 10, 0.5, 25],
  "claude-opus-4-8": [5, 6.25, 10, 0.5, 25],
  "claude-opus-4-5": [5, 6.25, 10, 0.5, 25],
  "claude-fable-5-2": [8, 10, 16, 0.2, 40],
  "claude-fable-5-1": [10, 12.5, 20, 0.25, 50],
  "claude-fable-5": [10, 12.5, 20, 1, 50],
  "claude-opus-5-5": [4, 5, 8, 0.2, 20],
  "claude-opus-5": [5, 6.25, 10, 0.5, 25],
  "claude-sonnet-5-5": [2, 2.5, 4, 0.1, 10],
  "claude-sonnet-5": [2, 2.5, 4, 0.2, 10],
  "claude-haiku-4-5": [1, 1.25, 2, 0.1, 5],
  // Haiku 5.5：一回寄过去的不超过十万 token 的那一档（邸报出门的小模型用它，一回几千字，到不了上面那一档；见 alarm/dibao.js）。2026-11-30 照官方价目填的
  "claude-haiku-5-5": [0.1, 0.125, 0.2, 0.01, 0.5],
};
// Haiku 5.5 分两档：一回寄过去的（新读的、写缓存的、读缓存的都算）超过十万 token，这一回整个照上面那一档算，五倍的价。
// 一回算一回的，不跟前后搭着（12月8日照 Pricing 那一页对的）
const HAIKU55_OVER = 100000;
const HAIKU55_HIGH = [0.5, 0.625, 1, 0.05, 2.5];

export function costOf(model, u) {
  const id = keyOf(Object.keys(PRICES), model);
  if (!id || !u) return null;
  const sent = (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0);
  const p = id === "claude-haiku-5-5" && sent > HAIKU55_OVER ? HAIKU55_HIGH : PRICES[id];
  const w1 = (u.cache_creation && u.cache_creation.ephemeral_1h_input_tokens) || 0;
  const w5 = Math.max(0, (u.cache_creation_input_tokens || 0) - w1);
  return (
    ((u.input_tokens || 0) * p[0] + w5 * p[1] + w1 * p[2] + (u.cache_read_input_tokens || 0) * p[3] + (u.output_tokens || 0) * p[4]) /
    1e6
  );
}

export function money(x) {
  if (x == null) return "";
  if (x < 0.01) return "$" + x.toFixed(4);
  return "$" + x.toFixed(x < 1 ? 3 : 2);
}

export const usageKey = (d = new Date()) => `kfs2:usage:${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
