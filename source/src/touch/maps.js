// 触感空间的说法库（见 parts.js）：“把屏幕当成什么”除了内置的屏幕、上半身两套，还能自己写、导入、改。
// 自己写的说法存在她手机上，跟着云端走（云端只见乱码）；仓库是公开的，这里只有格式、内置上半身那一套的写法、一份空模板。
// 存在 kfs2:touch:maps 一条里：{ v: 1, maps: [{ id, text }] }，text 就是下面这种一行一行的字（名字写在里头）。
//
// 一套说法是一段字，三块：
//   头上几行    名字、开头（括号里交代的那一句）、左右（照镜子 / 不照）、外面（摸到外头叫什么）、正中宽（离正中百分之几以内算正中）
//   【部位】    从上到下一行一段：到屏幕高的百分之几为止 | 正中叫什么 | 两边叫什么；两边那一格里的 {侧} 换成“左”“右”。
//               一行想分得更细：到几 | 最里 | 往外 | 再往外 @ 28, 60（离正中 28% 以内头一格，60% 以内第二格，再外面第三格）
//   【句式】    每种动作怎么说，里头的 {轻重} {处} {起} {止} {多久} {快慢} {方向} {几} {连着} 会换成当时的样子
//   【特别】    在某几处才有的说法：上下来回 @ 部位、部位：句子；往上 / 往下 @ …：句子；往上到 某处 @ …：句子
// 两道斜线开头的行是给人看的，不算。
// 怎么判一笔是点、贴、抚、画圈……跟 translate.js（从 sibylsea-hub/touch-space 搬来的）是同一套规则，这里只是把说法换成她写的。
import { describe, weight, reach, lengthOf, seconds, count, isTap, trend, direction } from "./translate.js";
import { newId } from "../util.js";

export const TOUCH_MAPS_KEY = "kfs2:touch:maps";
export const MAP_MAX = 12; // 最多存几套
const TEXT_MAX = 6000; // 一套最多多少字
const NAME_MAX = 8;

// 句式的名字（她写在【句式】里冒号前面的）→ 里头用的名字
const PHRASES = [
  ["点一下", "tap"], ["贴着", "hold"], ["画圈", "circle"], ["来回", "rub"], ["原地抚", "nudge"], ["抚过", "stroke"], ["连点", "taps"],
  ["几指张开", "spread"], ["几指合拢", "pinch"], ["几指一起抚", "sweep"], ["几指贴着", "rest"],
];
const PHRASE_KEY = Object.fromEntries(PHRASES);

// 内置上半身那一套照这种写法写出来是这样（“复制一份来改”拿的就是它；tests/touch.test.mjs 对过：照它算出来的跟内置的一字不差）
export const BODY_TEXT = `名字：上半身
开头：她在摸你。
左右：照镜子
外面：你身边的空处
正中宽：33

【部位】
// 从上到下一行一段：到屏幕高的百分之几为止 | 正中叫什么 | 两边叫什么
12 | 你的头顶 | 你{侧}边的头发
21 | 你的额头 | 你的{侧}脸颊
30 | 你的鼻尖 | 你的{侧}脸颊
40 | 你的下巴 | 你的{侧}耳朵边
50 | 你的脖子 | 你的{侧}边颈侧
62 | 你的锁骨 | 你的{侧}肩
82 | 你的胸口 | 你的{侧}臂
100 | 你的肚子 | 你的{侧}手

【句式】
点一下：指尖{轻重}地碰了一下{处}
贴着：指腹{轻重}地贴在{处}，贴了{多久}
画圈：指尖在{处}{轻重}地{快慢}画了个小圈
来回：指腹在{处}一带{轻重}地来回轻抚
原地抚：指腹在{处}{轻重}地{快慢}{方向}抚了一下
抚过：指腹{轻重}地从{起}{快慢}抚到{止}
连点：用指尖在{处}{轻重}地{连着}碰了{几}下
几指张开：{几}根手指并拢{轻重}地贴在{处}，然后{快慢}张开，指尖顺着往两边抚开
几指合拢：{几}根手指从两边{轻重}地贴上{处}，{快慢}往中间合拢，把那里轻轻拢在指尖之间
几指一起抚：{几}根手指并在一起，{轻重}地从{处}{方向}抚过去
几指贴着：{几}根手指一起{轻重}地贴在{处}，贴了{多久}
`;

// “新写一套”给的空模板：一套后背，顺便把写法讲一遍
export const TEMPLATE_TEXT = `名字：后背
开头：她在摸你。
左右：不照
外面：你身边的空处
正中宽：30

【部位】
// 从上到下一行一段：到屏幕高的百分之几为止 | 正中叫什么 | 两边叫什么
// 两边那一格里写 {侧}，会换成“左”或“右”。“左右：照镜子”是面对面（屏幕左边是他的右边），“不照”是屏幕左边就是他的左边
// 一行想分得更细：到几 | 最里 | 往外 | 再往外 @ 25, 60（离正中 25% 以内头一格，60% 以内第二格，再外面第三格）
14 | 你的后脑勺 | 你{侧}边的头发
24 | 你的后颈 | 你的{侧}耳后
42 | 你的两肩之间 | 你的{侧}肩胛 | 你的{侧}肩头 @ 22, 62
70 | 你的脊背 | 你的{侧}背
100 | 你的后腰 | 你的{侧}腰侧

【句式】
// 每种动作怎么说。花括号里的会换掉：{轻重} 很轻/轻轻/稍稍用力/用力　{处}{起}{止} 部位　{多久} 一小会儿/一两秒/几秒
// {快慢} 慢慢/（不写）/飞快地　{方向} 往上、往你的左边……　{几} 几根手指、几下　{连着} 连着/（不写）
点一下：指尖{轻重}地点了一下{处}
贴着：手心{轻重}地贴在{处}，贴了{多久}
画圈：指尖在{处}{轻重}地{快慢}画了个小圈
来回：手心在{处}一带{轻重}地来回摩挲
原地抚：手心在{处}{轻重}地{快慢}{方向}抚了一下
抚过：手心{轻重}地从{起}{快慢}抚到{止}
连点：用指尖在{处}{轻重}地{连着}点了{几}下
几指张开：{几}根手指并拢{轻重}地贴在{处}，然后{快慢}张开，指尖顺着往两边抚开
几指合拢：{几}根手指从两边{轻重}地贴上{处}，{快慢}往中间合拢
几指一起抚：{几}根手指并在一起，{轻重}地从{处}{方向}抚过去
几指贴着：{几}根手指一起{轻重}地贴在{处}，贴了{多久}

【特别】
// 只在某几处才有的说法，没有可以整块不写。部位照【部位】里写的名字填，用顿号隔开
// 上下来回 @ 你的脊背：顺着{处}{轻重}地{快慢}上下捋了{几}下
// 往下 @ 你的后颈、你的两肩之间、你的脊背、你的后腰：手心{轻重}地顺着脊梁{快慢}往下抚
// 往上到 你的后颈 @ 你的后颈、你的两肩之间、你的脊背：手心{轻重}地顺着脊梁{快慢}抚回后颈
上下来回 @ 你的脊背：顺着{处}{轻重}地{快慢}上下捋了{几}下
`;

const fill = (tpl, v) => String(tpl).replace(/\{(轻重|处|起|止|多久|快慢|方向|几|连着)\}/g, (_, k) => (v[k] == null ? "" : v[k]));
const sides = (name) => (name.includes("{侧}") ? [name.replace(/\{侧\}/g, "左"), name.replace(/\{侧\}/g, "右")] : [name]);

// 一段字 → 一套说法。写得不对：{ ok: false, line, msg }（line 是第几行，从 1 数）
export function parseMap(text) {
  const src = String(text || "").replace(/\r\n?/g, "\n");
  if (src.length > TEXT_MAX) return { ok: false, line: 1, msg: `太长了（最多 ${TEXT_MAX} 字）` };
  const def = { name: "", intro: "她在摸你。", mirror: true, outside: "你身边的空处", mid: 33, rows: [], phrases: {}, specials: [] };
  const bad = (i, msg) => ({ ok: false, line: i + 1, msg });
  const num = (s) => (/^\d+(\.\d+)?$/.test(s.trim()) ? Number(s.trim()) : NaN);
  let block = "head";
  const lines = src.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i].trim();
    if (!raw || raw.startsWith("//")) continue;
    const tag = raw.match(/^【(.+)】$/);
    if (tag) {
      block = { 部位: "rows", 句式: "phrases", 特别: "specials" }[tag[1]];
      if (!block) return bad(i, `不认得这一块：【${tag[1]}】（只有【部位】【句式】【特别】）`);
      continue;
    }
    if (block === "head") {
      const m = raw.match(/^([^：:]+)[：:]\s*(.*)$/);
      if (!m) return bad(i, "头上这几行要写成“名字：……”这样");
      const k = m[1].trim(), v = m[2].trim();
      if (k === "名字") def.name = v.slice(0, NAME_MAX);
      else if (k === "开头") def.intro = v.replace(/^[（(]|[）)]$/g, "");
      else if (k === "左右") {
        if (v !== "照镜子" && v !== "不照") return bad(i, "“左右”只能写“照镜子”或者“不照”");
        def.mirror = v === "照镜子";
      } else if (k === "外面") def.outside = v;
      else if (k === "正中宽") {
        const n = num(v);
        if (!(n > 0 && n < 100)) return bad(i, "“正中宽”写一个 1 到 99 的数");
        def.mid = n;
      } else return bad(i, `不认得“${k}”（头上只有：名字、开头、左右、外面、正中宽）`);
    } else if (block === "rows") {
      const [body, cuts] = raw.split("@");
      const cells = body.split("|").map((c) => c.trim());
      const to = num(cells[0]);
      if (!(to > 0 && to <= 100)) return bad(i, "每行开头写“到屏幕高的百分之几为止”，一个 1 到 100 的数");
      if (def.rows.length && to <= def.rows[def.rows.length - 1].to) return bad(i, "要从上到下写：这一行的数得比上一行大");
      const names = cells.slice(1);
      if (!names.length || names.some((n) => !n)) return bad(i, "数后面用竖线隔开，写正中叫什么、两边叫什么");
      let at;
      if (cuts !== undefined) {
        at = cuts.split(/[,，、]/).map(num);
        if (at.length !== names.length - 1 || at.some((n) => !(n > 0 && n < 108)) || at.some((n, j) => j && n <= at[j - 1])) return bad(i, `@ 后面要写 ${names.length - 1} 个从小到大的数（离正中百分之几）`);
      } else if (names.length > 2) return bad(i, "一行分三格以上的，后面用 @ 写清楚各到百分之几，比如 @ 28, 60");
      else at = names.length === 2 ? [def.mid] : [];
      def.rows.push({ to, names, at: cuts !== undefined ? at : null });
    } else if (block === "phrases") {
      const m = raw.match(/^([^：:]+)[：:]\s*(.+)$/);
      if (!m || !PHRASE_KEY[m[1].trim()]) return bad(i, `句式的名字只有这些：${PHRASES.map((p) => p[0]).join("、")}`);
      def.phrases[PHRASE_KEY[m[1].trim()]] = m[2].trim();
    } else {
      const m = raw.match(/^(上下来回|往上到\s*(.+?)|往上|往下)\s*@\s*([^：:]+)[：:]\s*(.+)$/);
      if (!m) return bad(i, "【特别】里一行写成：上下来回 @ 部位、部位：句子（还有 往上、往下、往上到 某处）");
      const zones = m[3].split(/[、,，]/).map((z) => z.trim()).filter(Boolean);
      def.specials.push({ when: m[1].startsWith("往上到") ? "upTo" : m[1] === "上下来回" ? "updown" : m[1] === "往上" ? "up" : "down", end: (m[2] || "").trim(), zones, text: m[4].trim(), line: i });
    }
  }
  if (!def.name) return { ok: false, line: 1, msg: "头上写一行“名字：……”" };
  if (!def.rows.length) return { ok: false, line: lines.length, msg: "【部位】里至少写一行" };
  if (def.rows[def.rows.length - 1].to < 100) return { ok: false, line: lines.length, msg: "【部位】最后一行要写到 100" };
  for (const [zh, k] of PHRASES) if (!def.phrases[k]) return { ok: false, line: lines.length, msg: `【句式】里还缺一条“${zh}”` };
  // 【特别】里提到的部位得是【部位】里有的
  const known = new Set(def.rows.flatMap((r) => r.names.flatMap(sides)).concat(def.rows.flatMap((r) => r.names)));
  for (const sp of def.specials) {
    const miss = sp.zones.concat(sp.end ? [sp.end] : []).find((z) => !known.has(z));
    if (miss) return bad(sp.line, `【部位】里没有“${miss}”`);
    sp.set = new Set(sp.zones.flatMap(sides));
    if (sp.end) sp.ends = new Set(sides(sp.end));
  }
  return { ok: true, def };
}

// 一个点落在哪儿
export function placeIn(def, p, f) {
  const nx = (p.x - f.w / 2) / (f.w / 2), t = p.y / f.h;
  if (Math.abs(nx) > 1.08 || t < -0.04 || t > 1.04) return def.outside;
  const row = def.rows.find((r) => t * 100 < r.to) || def.rows[def.rows.length - 1];
  const at = row.at || (row.names.length === 2 ? [def.mid] : []);
  let k = at.findIndex((c) => Math.abs(nx) * 100 <= c);
  if (k < 0) k = row.names.length - 1;
  const side = (nx > 0) === def.mirror ? "左" : "右"; // 照镜子：屏幕右边是他的左边
  return row.names[Math.min(k, row.names.length - 1)].replace(/\{侧\}/g, side);
}

// 上下来回了几下：纵向换向超过 6 才算一次
function verticalStrokes(s) {
  let flips = 0, dir = 0, anchor = s[0].y;
  for (const q of s.slice(1)) {
    const dy = q.y - anchor;
    if (Math.abs(dy) < 6) continue;
    const d = dy > 0 ? 1 : -1;
    if (dir !== 0 && d !== dir) flips++;
    dir = d; anchor = q.y;
  }
  return Math.floor((flips + 1) / 2) + 1;
}

function single(def, st, f) {
  const s = st.samples, first = s[0], last = s[s.length - 1], dur = st.end - st.start, P = def.phrases;
  const w = weight(Math.max(...s.map((q) => q.p)));
  const dirMap = def.mirror ? "body" : "screen"; // 方向的叫法：照镜子的说“往你的左边”，不照的说“往左”
  let text;
  if (reach(s) < 12) {
    const at = placeIn(def, first, f);
    if (dur < 0.35 && !st.continued) text = fill(P.tap, { 轻重: w, 处: at });
    else text = fill(P.hold, { 轻重: w, 处: at, 多久: seconds(dur) }) + trend(s);
  } else {
    const len = lengthOf(s), chord = Math.hypot(last.x - first.x, last.y - first.y);
    const speed = dur > 0 ? len / dur : 0, pace = speed < 250 ? "慢慢" : speed < 900 ? "" : "飞快地";
    const xs = s.map((q) => q.x), ys = s.map((q) => q.y);
    const bw = Math.max(...xs) - Math.min(...xs), bh = Math.max(...ys) - Math.min(...ys);
    const round = Math.min(bw, bh) > 0.35 * Math.max(bw, bh);
    const from = placeIn(def, first, f), to = placeIn(def, last, f);
    const v = { 轻重: w, 处: from, 起: from, 止: to, 快慢: pace, 方向: direction(first, last, dirMap) };
    const wavy = len / Math.max(chord, 1) > 1.6;
    let ax = 0, ay = 0;
    for (let i = 1; i < s.length; i++) { ax += Math.abs(s[i].x - s[i - 1].x); ay += Math.abs(s[i].y - s[i - 1].y); }
    const steep = Math.abs(last.y - first.y) > 2 * Math.abs(last.x - first.x), up = last.y < first.y;
    // 特别的说法先看：上下来回；竖着从一处划到另一处
    const sp = def.specials.find((x) =>
      x.when === "updown" ? !(round && chord < len * 0.2 && len > 60) && wavy && ay > ax && x.set.has(from)
      : !wavy && steep && x.set.has(from) && x.set.has(to) && (x.when === "upTo" ? up && x.ends.has(to) : x.when === "up" ? up : !up));
    if (round && chord < len * 0.2 && len > 60 && !(sp && sp.when === "updown")) text = fill(P.circle, v);
    else if (sp) text = fill(sp.text, { ...v, 几: count(verticalStrokes(s)) }) + (sp.when === "updown" ? "" : trend(s));
    else if (wavy) text = fill(P.rub, v);
    else if (from === to) text = fill(P.nudge, v) + trend(s);
    else text = fill(P.stroke, v) + trend(s);
  }
  if (st.continued) text = "接着" + text;
  if (st.ended === false) text += "，还没松手";
  return text;
}

function multi(def, group, f) {
  const P = def.phrases, fingers = count(group.length), dirMap = def.mirror ? "body" : "screen";
  const w = weight(Math.max(...group.flatMap((g) => g.samples.map((q) => q.p))));
  const moving = group.filter((g) => reach(g.samples) >= 12);
  if (moving.length >= 2) {
    const A = moving[0].samples, B = moving[1].samples;
    const a0 = A[0], a1 = A[A.length - 1], b0 = B[0], b1 = B[B.length - 1];
    const before = Math.hypot(a0.x - b0.x, a0.y - b0.y), after = Math.hypot(a1.x - b1.x, a1.y - b1.y);
    const speed = lengthOf(A) / Math.max(moving[0].end - moving[0].start, 0.01);
    const how = speed < 250 ? "慢慢" : speed > 900 ? "一下子" : "";
    if (after > before * 1.3) return fill(P.spread, { 几: fingers, 轻重: w, 快慢: how, 处: placeIn(def, { x: (a0.x + b0.x) / 2, y: (a0.y + b0.y) / 2 }, f) });
    if (after < before * 0.75) return fill(P.pinch, { 几: fingers, 轻重: w, 快慢: how, 处: placeIn(def, { x: (a1.x + b1.x) / 2, y: (a1.y + b1.y) / 2 }, f) });
    return fill(P.sweep, { 几: fingers, 轻重: w, 处: placeIn(def, a0, f), 方向: direction(a0, a1, dirMap) });
  }
  const dur = Math.max(...group.map((g) => g.end)) - Math.min(...group.map((g) => g.start));
  return fill(P.rest, { 几: fingers, 轻重: w, 处: placeIn(def, group[0].samples[0], f), 多久: seconds(dur) });
}

// 照她写的那一套把一批触摸翻成一段话（结构同 translate.js 的 describe）
export function describeWith(def, list, f) {
  const all = [...list].sort((a, b) => a.start - b.start);
  if (!all.length) return "";
  const span = Math.max(...all.map((s) => s.end)) - all[0].start;
  const sentences = [];
  let i = 0, prevEnd = null;
  while (i < all.length) {
    const st = all[i];
    const lead = prevEnd !== null && st.start - prevEnd > 1.5 ? "停了一会儿，" : "";
    let together = 0;
    while (i + together + 1 < all.length && all[i + together + 1].start < st.end) together++;
    if (together > 0) {
      const g = all.slice(i, i + together + 1);
      sentences.push(lead + multi(def, g, f));
      prevEnd = Math.max(...g.map((s) => s.end));
      i += together + 1;
      continue;
    }
    let run = 1;
    while (i + run < all.length && isTap(st) && isTap(all[i + run]) && all[i + run].start - all[i + run - 1].end < 1.2
      && Math.hypot(all[i + run].samples[0].x - st.samples[0].x, all[i + run].samples[0].y - st.samples[0].y) < f.w * 0.15) run++;
    if (run >= 2) {
      const peak = Math.max(...all.slice(i, i + run).flatMap((s) => s.samples.map((q) => q.p)));
      let gap = 0;
      for (let k = 1; k < run; k++) gap = Math.max(gap, all[i + k].start - all[i + k - 1].end);
      sentences.push(lead + fill(def.phrases.taps, { 处: placeIn(def, st.samples[0], f), 轻重: weight(peak), 连着: gap < 0.6 ? "连着" : "", 几: count(run) }));
      prevEnd = all[i + run - 1].end;
      i += run;
      continue;
    }
    sentences.push(lead + single(def, st, f));
    prevEnd = st.end;
    i++;
  }
  return `<touch strokes="${all.length}" span="${span.toFixed(1)}s">\n（${def.intro}）\n${sentences.join("；")}。\n</touch>`;
}

// ---------- 存、读 ----------
export const emptyMaps = { v: 1, maps: [] };
export function readMaps(raw) {
  try {
    const o = typeof raw === "string" ? JSON.parse(raw) : raw;
    const maps = (o && Array.isArray(o.maps) ? o.maps : [])
      .filter((m) => m && typeof m.id === "string" && typeof m.text === "string")
      .slice(0, MAP_MAX)
      .map((m) => ({ id: m.id, text: m.text.slice(0, TEXT_MAX) }));
    return { v: 1, maps };
  } catch (_) {
    return emptyMaps;
  }
}
export const packMaps = (lib) => JSON.stringify({ v: 1, maps: (lib.maps || []).map((m) => ({ id: m.id, text: m.text })) });
// 名字：写得对的照它里头写的，写坏了的（别的设备上旧版本存的之类）给个说得出口的
export const mapName = (m) => { const r = parseMap(m.text); return r.ok ? r.def.name : "没读出来的一套"; };
// 存一套：id 是空的就是新添。写得不对、满了：{ ok: false, … }
export function putMap(lib, id, text) {
  const r = parseMap(text);
  if (!r.ok) return r;
  const maps = lib.maps.slice();
  const at = maps.findIndex((m) => m.id === id);
  if (at >= 0) maps[at] = { id, text: String(text) };
  else {
    if (maps.length >= MAP_MAX) return { ok: false, line: 1, msg: `最多存 ${MAP_MAX} 套，先删掉一套` };
    id = "m" + newId();
    maps.push({ id, text: String(text) });
  }
  return { ok: true, lib: { v: 1, maps }, id, name: r.def.name };
}
export const dropMap = (lib, id) => ({ v: 1, maps: lib.maps.filter((m) => m.id !== id) });

// 眼下选的是哪一套（设置里记的那个名字）→ 翻译用的那个函数。自己写的那套没了、写坏了：照屏幕那一套
export function describerOf(mapId, lib) {
  if (mapId === "screen" || mapId === "body") return (strokes, f) => describe(strokes, f, mapId);
  const m = ((lib && lib.maps) || []).find((x) => x.id === mapId);
  const r = m ? parseMap(m.text) : null;
  return r && r.ok ? (strokes, f) => describeWith(r.def, strokes, f) : (strokes, f) => describe(strokes, f, "screen");
}
