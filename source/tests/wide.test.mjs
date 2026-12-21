// 电脑上的宽窗口（src/wide.js）：算不算宽、侧栏多宽、对话那一块多宽；样式表里写的那两个数跟这边对不对得上。
// 只验规矩。真浏览器里的那一遍在 tests/e2e_wide.py。
import fs from "node:fs";
import { WIDE_MIN, SIDE_W, CHAT_COL, SHEET_W, NARROW_SIDE, isWide, sideWidth, chatWidth } from "../src/wide.js";

let pass = 0, failN = 0;
const ok = (c, m) => { if (c) { pass++; console.log("ok:", m); } else { failN++; console.log("FAIL:", m); } };

ok(WIDE_MIN === 900 && SIDE_W === 380 && CHAT_COL === 800 && SHEET_W === 560 && NARROW_SIDE === 0.82, "说好的几个数：九百起算宽，侧栏 380，对话那一列最宽 800，面板最宽 560；不宽的时候侧栏还是八成二");
ok(isWide(900) && isWide(1440) && isWide(2560), "九百、一千四百四、两千五百六：宽");
ok(!isWide(899) && !isWide(393) && !isWide(820) && !isWide(0), "八百九十九、手机的三百九十三、八百二：不宽");
ok(!isWide(NaN) && !isWide(undefined) && !isWide(null) && !isWide("1200") && !isWide(Infinity), "量不出来的（不是数）：不算宽，照手机的排");
ok(sideWidth(1440) === 380 && sideWidth(900) === 380, "宽窗口：侧栏 380，不跟着窗口变");
ok(sideWidth(393) === 322 && sideWidth(390) === 320 && sideWidth(820) === 672, "不宽：侧栏还是窗口的八成二（393 → 322，跟原来一个算法）");
ok(sideWidth(NaN) === 0 && sideWidth(undefined) === 0, "量不出来：0，不出事");
ok(chatWidth(1440) === 1060 && chatWidth(900) === 520 && chatWidth(393) === 393, "对话那一块：宽窗口是窗口减掉侧栏（最窄也有 520，一部手机那么宽）；不宽就是整个窗口");
ok(WIDE_MIN - SIDE_W >= 480, "刚够宽的时候，右边剩下的不比一部手机窄");
// 从不宽到宽，侧栏不会一下子变宽很多再缩回去：899 的八成二是 737，900 是 380（窗口拉过这道线，侧栏收窄，对话露出来）
ok(sideWidth(899) === 737 && sideWidth(900) === 380, "过线的那一下：八成二的 737 → 380");

// 样式表里也写着这两个数（[data-kfs-wide] 那一段），改的时候两头要一起改
const css = fs.readFileSync(new URL("../src/input.css", import.meta.url), "utf8");
const block = css.slice(css.indexOf("电脑上的宽窗口"));
const rule = (sel) => { const i = block.indexOf(sel + " {"); return i < 0 ? "" : block.slice(i, block.indexOf("}", i)); };
ok(css.includes("电脑上的宽窗口") && block.length > 200, "样式表里有“电脑上的宽窗口”那一段");
ok(rule("[data-kfs-wide] .kfs-chat-rows").includes(`max-width: ${CHAT_COL}px`), `对话那一列：样式表里写的也是 ${CHAT_COL}`);
ok(rule("[data-kfs-wide] .kfs-sheet-box").includes(`max-width: ${SHEET_W}px`), `面板：样式表里写的也是 ${SHEET_W}`);
ok(/\[data-kfs-wide\] \.kfs-composer \{[^}]*max-width: (\d+)px/.test(block) && Number(RegExp.$1) >= CHAT_COL && Number(RegExp.$1) <= CHAT_COL + 40, "输入框那块托盘：比那一列宽出两边的垫，不多");
// 每一条都挂在 [data-kfs-wide] 底下：手机上碰不着
const sels = block.split("}").map((x) => x.slice(x.lastIndexOf("*/") + 2).split("{")[0].trim()).filter(Boolean);
ok(sels.length >= 5 && sels.every((x) => x.startsWith("[data-kfs-wide] ")), `这一段的 ${sels.length} 条样式都挂在 [data-kfs-wide] 底下（手机、窄窗口碰不着）`);

console.log(`\n通过 ${pass}  失败 ${failN}`);
process.exit(failN ? 1 : 0);
