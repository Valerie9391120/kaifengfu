// 触感空间（src/touch/）：翻译规则、气泡里怎么认、历史对话那一行怎么写。
//   node 跑：npm run test:unit 里带着
import { describe, place, weight } from "../src/touch/translate.js";
import { splitTouch, touchBrief, touchOn, touchEffect, touchMap } from "../src/touch/parts.js";
import { POSES, pickPose, drawCrab } from "../src/touch/crab.js";
import { FOXES } from "../src/touch/fox.js";
import { makeTitle, makePreview } from "../src/chat/overview.js";
import { BODY_TEXT, TEMPLATE_TEXT, MAP_MAX, parseMap, placeIn, describeWith, readMaps, packMaps, putMap, dropMap, mapName, describerOf, emptyMaps } from "../src/touch/maps.js";
import { touchMapList } from "../src/touch/parts.js";

let passed = 0, failed = 0;
const ok = (c, m) => { if (c) passed++; else { failed++; console.log("FAIL:", m); } };
const F = { w: 360, h: 600 };
const st = (pts, t0 = 0, dt = 0.05, p = 0.3) => ({ samples: pts.map(([x, y], i) => ({ x, y, t: t0 + i * dt, p })), start: t0, end: t0 + (pts.length - 1) * dt, ended: true });
const line = (a, b, n = 20) => Array.from({ length: n }, (_, i) => [a[0] + ((b[0] - a[0]) * i) / (n - 1), a[1] + ((b[1] - a[1]) * i) / (n - 1)]);
const body = (t) => t.split("\n")[2];

// ---------- 位置 ----------
ok(place({ x: 180, y: 300 }, F, "screen") === "你的正中间" && place({ x: 330, y: 60 }, F, "screen") === "你的右上边缘" && place({ x: 270, y: 160 }, F, "screen") === "你偏右上的地方" && place({ x: 250, y: 220 }, F, "screen") === "你偏右的地方", "屏幕那一套：正中间、边缘、偏哪边");
ok(place({ x: 340, y: 40 }, F, "screen") === "你外面靠右上的空处", "屏幕那一套：最角上算外面（那边的规则就是这样，没改）");
ok(place({ x: 180, y: 100 }, F, "body") === "你的额头" && place({ x: 40, y: 150 }, F, "body") === "你的右脸颊" && place({ x: 320, y: 340 }, F, "body") === "你的左肩" && place({ x: 180, y: 420 }, F, "body") === "你的胸口", "上半身那一套：从上到下，左右照镜子");
ok(weight(0.1) === "很轻" && weight(0.3) === "轻轻" && weight(0.6) === "稍稍用力" && weight(0.9) === "用力", "轻重四档");
ok(place({ x: 180, y: 300 }, F, "lower") === "你的正中间", "translate 引擎里认不得的名字照屏幕那一套算（选项里屏幕已删，这一步到不了；引擎原样留着）");

// ---------- 一批触摸翻成一段话 ----------
let t = describe([st([[180, 100]])], F, "body");
ok(/^<touch strokes="1" span="0\.0s">\n（她在摸你。）\n/.test(t) && t.endsWith("\n</touch>") && body(t) === "指尖轻轻地碰了一下你的额头。", "点一下：包在 <touch> 里，开头交代一句");
t = describe([st([[180, 100]]), st([[300, 150], [300, 151]], 3, 1.2), st(line([60, 330], [300, 330]), 6)], F, "body");
ok(body(t) === "指尖轻轻地碰了一下你的额头；停了一会儿，指腹轻轻地贴在你的左脸颊，贴了一两秒；停了一会儿，指腹轻轻地从你的右肩抚到你的左肩。" && t.includes('strokes="3"'), "三笔：碰、贴、抚，隔得久的前面加“停了一会儿”");
t = describe([st([[50, 50]]), st([[52, 51]], 0.3), st([[51, 52]], 0.6)], F, "screen");
ok(body(t) === "指尖在你的左上边缘轻轻地连着落了三下。", "同一处连点：并成一句");
t = describe([st(Array.from({ length: 40 }, (_, i) => [180 + 60 * Math.cos((i / 39) * 6.283), 300 + 60 * Math.sin((i / 39) * 6.283)]), 0, 0.03)], F, "screen");
ok(body(t).includes("绕了个小圈"), "画圈");
t = describe([st(line([100, 300], [260, 300])), st(line([100, 360], [260, 420]), 0.1)], F, "screen");
ok(body(t).startsWith("两根手指"), "两根手指同时：算在一句里");
t = describe([st(line([60, 300], [300, 300], 20), 0, 0.05, 0.9)], F, "screen");
ok(body(t).includes("用力地") && body(t).includes("滑到"), "按得重、从一处滑到另一处");
ok(describe([], F, "screen") === "", "一笔都没有：空的");

// ---------- 气泡里、历史对话里 ----------
const block = describe([st([[180, 100]]), st([[180, 420]], 1)], F, "body");
let s = splitTouch(block + "\n\n摸到了吗");
ok(s.strokes === 2 && s.rest === "摸到了吗" && s.touch.startsWith("（她在摸你。）") && !s.touch.includes("<touch"), "开头是一段触摸的：拆出几笔、译文、后面她打的字");
s = splitTouch(block);
ok(s.strokes === 2 && s.rest === "", "只有触摸：后面是空的");
s = splitTouch("前面有字 " + block);
ok(s.touch === null && s.rest.startsWith("前面有字"), "不在开头的不认");
ok(touchBrief(block + "\n\n摸到了吗") === "[触摸] 摸到了吗" && touchBrief(block) === "[触摸]" && touchBrief("平常的话") === "平常的话", "历史对话那一行：写“[触摸]”，不摆译文");
ok(makePreview([{ role: "her", kind: "text", text: block }]) === "[触摸]" && makeTitle([{ role: "her", kind: "text", text: block + "\n\n在吗" }], () => null) === "[触摸] 在吗", "对话的名字、最后一句的预览跟着这么写");

// ---------- 设置 ----------
ok(!touchOn({}) && !touchOn({ touch: { on: false } }) && touchOn({ touch: { on: true } }), "开没开");
ok(touchEffect({}) === "ripple" && touchMap({}) === "body" && touchEffect({ touch: { effect: "crab" } }) === "crab" && touchEffect({ touch: { effect: "fox" } }) === "fox" && touchMap({ touch: { map: "body" } }) === "body", "画面默认水纹、说法默认上半身；存了的照存的（水纹、小螃蟹、狐狐三种）");
ok(touchEffect({ touch: { effect: "x" } }) === "ripple" && touchEffect({ touch: { effect: "skin" } }) === "ripple" && touchEffect({ touch: { effect: "none" } }) === "ripple" && touchMap({ touch: { map: "lower" } }) === "body" && touchMap({ touch: { map: "screen" } }) === "body", "认不得的值（删掉的皮肤、不画、屏幕也算）：照默认");

// ---- 小螃蟹（crab.js）：表情都画得出来，不往画布外越格 ----
{
  const calls = [];
  const stub = new Proxy({ globalAlpha: 1, canvas: {} }, { get: (t, k) => (k in t ? t[k] : (...a) => calls.push([k, a])), set: (t, k, v) => ((t[k] = v), true) });
  for (const p of POSES) drawCrab(stub, { pose: p, blush: 1, blink: 0.5 });
  ok(POSES.length === 9 && calls.some(([k]) => k === "fillRect"), "九种表情都画得出来（方块拼的，画布上直接画）");
  const bag = new Set(Array.from({ length: 200 }, (_, i) => pickPose(i / 200)));
  ok([...bag].every((x) => POSES.includes(x) && x !== "love"), "随机蹦出来的表情都在册子上；爱心眼不在随机袋里（按住的喷泉里才偶尔喷）");
}

// ---- 狐狐（fox.js）：她拼的十件 OOTD，抠出来的格子对得上 ----
{
  const chars = "0123456789abcdefghijklmnopqrstuvwxyz";
  ok(FOXES.length === 10 && FOXES.map((f) => f.n).join("、") === "白袍金额带、粉鼠、官服、官服狐尾、紫袍披发、白袍红带、蟑螂、蓝镜狐耳、灰衣黄镜、紫裙", "十件打扮都在，顺序照她发来的");
  ok(FOXES.every((f) => f.g.length === f.h && f.g.every((r) => r.length === f.w && [...r].every((ch) => ch === "." || chars.indexOf(ch) < f.p.length))), "每只的格子数、用的颜色都对得上");
  ok(FOXES.every((f) => f.g.some((r) => r.includes("0"))) && FOXES.every((f) => f.p.every((c) => /^#[0-9a-f]{6}$/.test(c))), "每只都画了东西，调色板都是正经颜色");
}

// ---------- 说法库：自己写的那几套（maps.js） ----------
const B = parseMap(BODY_TEXT);
ok(B.ok && B.def.name === "上半身" && B.def.mirror && B.def.rows.length === 8, "内置上半身照说法库的写法写出来：读得进来");
{
  // 照它算出来的跟内置的一字不差：一批编的触摸（点、贴、划、画圈、来回、几指）挨个比
  let seed = 11, same = 0, n = 0;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const pt = () => [rnd() * 400 - 20, rnd() * 640 - 20];
  for (let c = 0; c < 600; c++) {
    const list = []; let t0 = 0;
    for (let j = 0, k = 1 + Math.floor(rnd() * 4); j < k; j++) {
      const kind = Math.floor(rnd() * 5), dt = 0.01 + rnd() * 0.08, p = rnd(); let pts;
      if (kind === 0) pts = [pt()];
      else if (kind === 1) { const a = pt(); pts = Array.from({ length: 3 + Math.floor(rnd() * 30) }, () => [a[0] + rnd() * 3, a[1] + rnd() * 3]); }
      else if (kind === 2) pts = line(pt(), pt(), 4 + Math.floor(rnd() * 30));
      else if (kind === 3) { const a = pt(), R = 20 + rnd() * 80; pts = Array.from({ length: 30 }, (_, i) => [a[0] + R * Math.cos((i / 29) * 6.283), a[1] + R * Math.sin((i / 29) * 6.283)]); }
      else { const a = pt(), b = pt(); pts = [...line(a, b, 10), ...line(b, a, 10), ...line(a, b, 10)]; }
      list.push(st(pts, t0, dt, p)); t0 = Math.max(0, t0 + (rnd() < 0.3 ? -0.2 : rnd() * 3) + (pts.length - 1) * dt);
    }
    n++; if (describe(list, F, "body") === describeWith(B.def, list, F)) same++;
  }
  ok(same === n, `照这种写法写的上半身，算出来的跟内置的一字不差（${same}/${n}）`);
}
const TPL = parseMap(TEMPLATE_TEXT);
ok(TPL.ok && TPL.def.name === "后背" && !TPL.def.mirror && TPL.def.specials.length === 1, "“新写一套”给的空模板：读得进来");
ok(placeIn(TPL.def, { x: 180, y: 200 }, F) === "你的两肩之间" && placeIn(TPL.def, { x: 100, y: 200 }, F) === "你的左肩胛" && placeIn(TPL.def, { x: 20, y: 200 }, F) === "你的左肩头" && placeIn(TPL.def, { x: 340, y: 200 }, F) === "你的右肩头", "一行分三格（@ 22, 62）；不照镜子：屏幕左边就是左");
ok(placeIn(B.def, { x: 40, y: 150 }, F) === "你的右脸颊" && placeIn(TPL.def, { x: 600, y: 200 }, F) === "你身边的空处", "照镜子：屏幕左边是右；摸到外头");
t = describeWith(TPL.def, [st([[180, 300], [181, 301]], 0, 1.2)], F);
ok(body(t) === "手心轻轻地贴在你的脊背，贴了一两秒。" && t.split("\n")[1] === "（她在摸你。）", "照模板的句式说：手心贴在脊背");
t = describeWith(TPL.def, [st([...line([180, 300], [182, 400], 10), ...line([182, 400], [180, 300], 10), ...line([180, 300], [182, 400], 10)], 0, 0.05)], F);
ok(body(t) === "顺着你的脊背轻轻地慢慢上下捋了两下。", `【特别】上下来回：带着次数、快慢（${body(t)}）`);
t = describeWith(TPL.def, [st([...line([60, 500], [300, 502], 10), ...line([300, 502], [60, 500], 10), ...line([60, 500], [300, 502], 10)], 0, 0.05)], F);
ok(body(t).includes("来回摩挲"), "横着来回的、不在那几处的：照平常的“来回”");
{
  const withUp = TEMPLATE_TEXT + "往下 @ 你的后颈、你的两肩之间、你的脊背、你的后腰：手心{轻重}地顺着脊梁{快慢}往下抚\n往上到 你的后颈 @ 你的后颈、你的两肩之间、你的脊背：手心{轻重}地顺着脊梁{快慢}抚回后颈\n往上 @ 你的两肩之间、你的脊背、你的后腰：手心{轻重}地顺着脊梁{快慢}往上抚\n";
  const U = parseMap(withUp);
  ok(U.ok && U.def.specials.length === 4, "【特别】里的往上、往下、往上到：读得进来");
  ok(body(describeWith(U.def, [st(line([180, 130], [182, 520]))], F)) === "手心轻轻地顺着脊梁往下抚。" && body(describeWith(U.def, [st(line([180, 400], [182, 130]))], F)) === "手心轻轻地顺着脊梁抚回后颈。" && body(describeWith(U.def, [st(line([180, 520], [182, 300]))], F)) === "手心轻轻地顺着脊梁慢慢往上抚。", "竖着从一处划到另一处：往下、往上到某处（先认这一条）、往上");
  ok(body(describeWith(U.def, [st(line([60, 300], [300, 300]))], F)) === "手心轻轻地从你的左背抚到你的右背。", "横着划的不算：照平常的“抚过”");
}
// 写得不对：说第几行、哪里不对
const errOf = (text) => { const r = parseMap(text); return r.ok ? "" : `${r.line}:${r.msg}`; };
ok(errOf("开头：x\n【部位】\n100 | a | b\n").startsWith("1:头上写一行“名字"), "没写名字");
ok(errOf(BODY_TEXT.replace("21 | 你的额头", "9 | 你的额头")).startsWith("10:要从上到下写"), "部位的数没从小到大：说第几行");
ok(errOf(BODY_TEXT.replace("100 | 你的肚子", "95 | 你的肚子")).includes("最后一行要写到 100"), "最后一行没到 100");
ok(errOf(BODY_TEXT.replace("点一下：", "戳一下：")).startsWith("19:句式的名字只有这些"), "句式的名字写错了");
ok(errOf(BODY_TEXT.replace(/连点：.*\n/, "")).includes("还缺一条“连点”"), "句式缺一条");
ok(errOf(BODY_TEXT + "【特别】\n上下来回 @ 你的后背：x{几}\n").includes("【部位】里没有“你的后背”"), "【特别】里提到的部位得是有的");
ok(errOf(BODY_TEXT.replace("12 | 你的头顶 | 你{侧}边的头发", "12 | a | b | c")).includes("用 @ 写清楚"), "分三格没写 @");
ok(errOf(BODY_TEXT.replace("左右：照镜子", "左右：随便")).startsWith("3:“左右”只能写"), "左右写错了");
ok(errOf("x".repeat(7000)).includes("太长了"), "太长");
// 存、读、删
let lib = emptyMaps;
let r1 = putMap(lib, "", TEMPLATE_TEXT);
ok(r1.ok && r1.name === "后背" && r1.lib.maps.length === 1 && /^m/.test(r1.id), "新添一套");
lib = r1.lib;
const r2 = putMap(lib, r1.id, TEMPLATE_TEXT.replace("名字：后背", "名字：背"));
ok(r2.ok && r2.lib.maps.length === 1 && r2.id === r1.id && mapName(r2.lib.maps[0]) === "背", "改一套：还是那一套，名字照里头写的");
ok(!putMap(lib, "", "乱写").ok && putMap(lib, "", "乱写").line === 1, "写得不对的不存");
ok(JSON.stringify(readMaps(packMaps(lib))) === JSON.stringify(lib) && readMaps("坏的").maps.length === 0 && readMaps(null).maps.length === 0, "存进去、读出来是同一份；读不出来的当空的");
{ let big = emptyMaps; for (let i = 0; i < MAP_MAX; i++) big = putMap(big, "", TEMPLATE_TEXT).lib; ok(!putMap(big, "", TEMPLATE_TEXT).ok && big.maps.length === MAP_MAX, `最多 ${MAP_MAX} 套`); }
ok(touchMap({ touch: { map: r1.id } }, lib) === r1.id && touchMap({ touch: { map: r1.id } }, dropMap(lib, r1.id)) === "body" && touchMap({ touch: { map: r1.id } }) === "body", "设置里选着自己写的那一套；那一套删了：照上半身");
ok(touchMapList(lib, mapName).map((o) => o.t).join("、") === "上半身、后背", "能选的：内置只剩上半身（屏幕 12 月 4 日删了），后面跟着自己写的");
const one = [st([[180, 300], [181, 301]], 0, 1.2)];
ok(describerOf(r1.id, lib)(one, F).includes("手心轻轻地贴在你的脊背") && describerOf("body", lib)(one, F) === describe(one, F, "body") && describerOf("没有的", lib)(one, F) === describe(one, F, "body") && describerOf(r1.id, { v: 1, maps: [{ id: r1.id, text: "坏了" }] })(one, F) === describe(one, F, "body"), "翻译用哪一套：自己写的、内置的；没了、写坏了的照上半身");

console.log(`通过 ${passed}  失败 ${failed}`);
process.exit(failed ? 1 : 0);
