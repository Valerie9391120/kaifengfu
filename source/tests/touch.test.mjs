// 触感空间（src/touch/）：翻译规则、气泡里怎么认、历史对话那一行怎么写。
//   node 跑：npm run test:unit 里带着
import { describe, place, weight } from "../src/touch/translate.js";
import { splitTouch, touchBrief, touchOn, touchEffect, touchMap } from "../src/touch/parts.js";
import { makeTitle, makePreview } from "../src/chat/overview.js";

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
ok(place({ x: 180, y: 300 }, F, "lower") === "你的正中间", "只有屏幕、上半身两套：别的名字照屏幕那一套算");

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
ok(touchEffect({}) === "skin" && touchMap({}) === "screen" && touchEffect({ touch: { effect: "ripple" } }) === "ripple" && touchEffect({ touch: { effect: "none" } }) === "none" && touchMap({ touch: { map: "body" } }) === "body", "画面默认皮肤、说法默认屏幕；存了的照存的");
ok(touchEffect({ touch: { effect: "x" } }) === "skin" && touchMap({ touch: { map: "lower" } }) === "screen", "认不得的值：照默认");

console.log(`通过 ${passed}  失败 ${failed}`);
process.exit(failed ? 1 : 0);
