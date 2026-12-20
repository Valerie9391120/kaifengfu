// 聊天记录只画最近的一截（src/chat/window.js）：从哪一行画起、往上接一截、这一列变了以后还认不认得画起的那一行、收回去。
// 只验规矩，不碰浏览器。真浏览器里的那一遍在 tests/e2e_window.py。
// 行是拿真的 buildRows（src/chat/rows.js）排出来的：这里的规矩靠它两样——除了钟点那一行，每一行都带着它那条话；钟点那一行紧挨着它后头那条话。
import { WIN_FIRST, WIN_STEP, WIN_NEAR, alignStart, firstStart, moreStart, resolveStart, shouldGrow, shouldTrim } from "../src/chat/window.js";
import { buildRows } from "../src/chat/rows.js";

let pass = 0, failN = 0;
const ok = (c, m) => { if (c) { pass++; console.log("ok:", m); } else { failN++; console.log("FAIL:", m); } };

// 编的对话：n 个来回。gap 分钟一条（超过十五分钟就另起一行钟点）；他那一条带心里话，隔几条有两个气泡、用了工具、几个版本
const T0 = Date.UTC(2026, 10, 1, 9, 0, 0);
function talk(n, { gap = 1, tag = "t" } = {}) {
  const out = [];
  let ts = T0;
  for (let i = 0; i < n; i++) {
    ts += gap * 60000;
    const her = { id: `${tag}${i}h`, role: "her", ts, text: "问" + i };
    if (i % 7 === 3) { her.alts = [{ node: { text: "旧问" }, tail: [] }, { node: { text: "问" + i }, tail: [] }]; her.altIdx = 1; }
    out.push(her);
    ts += gap * 60000;
    const items = [{ type: "text", text: "答" + i }];
    if (i % 3 === 0) items.push({ type: "text", text: "再答" + i });
    const him = { id: `${tag}${i}m`, role: "him", ts, raw: "答" + i, items, thinking: "想" };
    if (i % 5 === 0) { him.tools = ["tavily"]; }
    if (i % 11 === 0) { him.alts = [{ node: { items, raw: "旧" }, tail: [] }, { node: { items, raw: "新" }, tail: [] }]; him.altIdx = 1; }
    out.push(him);
  }
  return out;
}
const rowsOf = (msgs) => buildRows(msgs, null, "", null, "");
const idOfRow = (r) => (r.msg ? r.msg.id : r.key.slice(4));
// 这一行是不是一条话的头一行（前头那行不是同一条话的；它前头的钟点行算它的）
const isHead = (rows, i) => i === 0 || i >= rows.length || (idOfRow(rows[i - 1]) !== idOfRow(rows[i]));

ok(WIN_FIRST === 240 && WIN_STEP === 240 && WIN_NEAR === 1500, "说好的三个数：先画二百四十行，一回再接二百四十行，离顶不到一千五百像素就接");

// ---------- 靠着的两样 ----------
{
  const rows = rowsOf(talk(120, { gap: 20 })); // 二十分钟一条：每一条前头都另起一行钟点
  ok(rows.every((r) => r.type === "sep" || (r.msg && r.msg.id != null)), "真排出来的行：除了钟点那一行，每一行都带着它那条话");
  ok(rows.every((r, i) => r.type !== "sep" || (i + 1 < rows.length && rows[i + 1].msg && r.key === "sep-" + rows[i + 1].msg.id)), "钟点那一行紧挨着它后头那条话，记号里带着那条话的号");
  ok(new Set(rows.map((r) => r.key)).size === rows.length, "每一行的记号都不一样");
  ok(rows.filter((r) => r.type === "sep").length > 50, "（这一份里钟点行很多，下面拿它验“钟点行跟着它那条话”）");
}

// ---------- 从哪一行画起 ----------
{
  const rows = rowsOf(talk(40));
  ok(rows.length < WIN_FIRST && firstStart(rows) === 0, `短的对话（${rows.length} 行）：从头画起，跟原来一样`);
  ok(firstStart([]) === 0 && alignStart([], 5) === 0 && moreStart([], 0) === 0 && resolveStart([], 0, null) === 0, "空的对话：都是 0");
}
{
  const rows = rowsOf(talk(600));
  const s = firstStart(rows);
  ok(rows.length - s >= WIN_FIRST && rows.length - s <= WIN_FIRST + 6, `很长的对话（${rows.length} 行）：画最后二百四十行上下（实际 ${rows.length - s} 行）`);
  ok(isHead(rows, s), "画起的那一行是一条话的头一行，不从半条中间起");
  // 每一个落点都试一遍
  let all = true, back = true;
  for (let i = 0; i <= rows.length; i++) {
    const k = alignStart(rows, i);
    if (!(k <= i && k >= 0 && isHead(rows, k))) all = false;
    if (i - k > 8) back = false;
  }
  ok(all, "不管从哪一行起，都挪到那条话的头一行（只往前挪，不往后）");
  ok(back, "往前挪不过几行（一条话的行数）");
  ok(alignStart(rows, -5) === 0 && alignStart(rows, rows.length + 9) === rows.length && alignStart(rows, 3.7) === alignStart(rows, 3), "落点出了界、不是整数：收到里头");
}
{
  const rows = rowsOf(talk(300, { gap: 20 }));
  let fine = true;
  for (let i = 0; i < rows.length; i++) {
    const k = alignStart(rows, i);
    if (k > 0 && rows[k - 1].type === "sep") fine = false; // 钟点行被落在了外头
    if (rows[k].type !== "sep" && k > 0 && idOfRow(rows[k - 1]) === idOfRow(rows[k])) fine = false;
  }
  ok(fine, "那条话前头有钟点行的：从钟点行画起，不把它落在外头");
}

// ---------- 往上接 ----------
{
  const rows = rowsOf(talk(600));
  let s = firstStart(rows);
  const seen = [s];
  let n = 0;
  while (s > 0 && n < 50) { const t = moreStart(rows, s); if (!(t < s)) break; s = t; seen.push(s); n++; }
  ok(s === 0, `一截一截往上接，接得到头（接了 ${n} 回）`);
  ok(n <= Math.ceil(rows.length / WIN_STEP), "回数不多于“整段行数 ÷ 一截”");
  ok(seen.every((x, i) => i === 0 || (seen[i - 1] - x >= WIN_STEP && seen[i - 1] - x <= WIN_STEP + 8) || x === 0), "每一回多画二百四十行上下（最后一回到头为止）");
  ok(seen.every((x) => isHead(rows, x)), "每一回画起的那一行都是一条话的头一行");
  ok(moreStart(rows, 0) === 0, "已经从头画起的：再接还是 0");
  ok(moreStart(rows, rows.length + 50) <= rows.length - WIN_STEP, "画起的位置出了界：照这一列的末尾往上数");
}

// ---------- 这一列变了：还认得画起的那一行 ----------
{
  const msgs = talk(600);
  const rows = rowsOf(msgs);
  const s = firstStart(rows);
  const key = rows[s].key;
  ok(resolveStart(rows, s, key) === s, "没变：还在原地");
  // 底下来了新话
  const more = rowsOf(msgs.concat(talk(3, { tag: "n" }).map((m) => ({ ...m, ts: m.ts + 90 * 86400000 }))));
  ok(more.length > rows.length && resolveStart(more, s, key) === s, "底下来了新话：画起的那一行不动（这一截跟着长，不往下滑）");
  // 上头少了几行（没画出来的地方删了两条话）
  const fewer = rowsOf(msgs.slice(0, 10).concat(msgs.slice(14)));
  const s2 = resolveStart(fewer, s, key);
  ok(fewer[s2].key === key && s2 < s, "上头少了几行：照记号找到它（位置往前挪了）");
  // 上头多了几行
  const extra = rowsOf(talk(4, { tag: "e" }).map((m) => ({ ...m, ts: m.ts - 86400000 })).concat(msgs));
  const s3 = resolveStart(extra, s, key);
  ok(extra[s3].key === key && s3 > s, "上头多了几行：照记号找到它（位置往后挪了）");
  // 画起的那条话没了
  const i = msgs.findIndex((m) => m.id === rows[s].msg.id);
  const gone = rowsOf(msgs.slice(0, i).concat(msgs.slice(i + 1)));
  const s4 = resolveStart(gone, s, key);
  ok(s4 <= s && s4 > s - 8 && isHead(gone, s4), "画起的那条话删了：照原来的位置，落在一条话的头一行上");
  // 整段换成了很短的
  const short = rowsOf(talk(5));
  ok(resolveStart(short, s, key) === short.length, "整段换成了很短的（原来的位置出了界）：收到末尾，不出事");
  ok(resolveStart(rows, 0, rows[0].key) === 0 && resolveStart(more, 0, "没有这个记号") === 0, "从头画起的：怎么变都还是从头");
}

// ---------- 该不该接、该不该收 ----------
{
  const base = { start: 500, top: 900, stick: false, gliding: false };
  ok(shouldGrow(base) === true, "上头还有没画的、她翻上去了、离顶九百像素：接");
  ok(shouldGrow({ ...base, top: WIN_NEAR }) === true && shouldGrow({ ...base, top: WIN_NEAR + 1 }) === false, "正好一千五百像素接，多一个像素不接");
  ok(shouldGrow({ ...base, top: -40 }) === true, "顶上回弹（位置是负的）：接");
  ok(shouldGrow({ ...base, start: 0 }) === false, "已经从头画起：不接");
  ok(shouldGrow({ ...base, stick: true }) === false, "她在最底下跟着（刚点开、刚发了话的那一下）：不接");
  ok(shouldGrow({ ...base, gliding: true }) === false, "页面正自己滑着（点了上面、点了圆钮）：不接，不然滑到顶的工夫里会一截接一截把整段都画出来");
  const rows = rowsOf(talk(600));
  const s = firstStart(rows);
  ok(shouldTrim(rows, s) === false, "只画着最后一截：没什么可收的");
  ok(shouldTrim(rows, moreStart(rows, s)) === true && shouldTrim(rows, 0) === true, "往上接过一回（画着两截了）：收");
  // 底下新来的话把这一截撑长：只多几行不收，攒够一截才收
  const few = rowsOf(talk(600).concat(talk(3, { tag: "n" }).map((m) => ({ ...m, ts: m.ts + 90 * 86400000 }))));
  ok(few.length - s > WIN_FIRST && shouldTrim(few, s) === false, "底下来了两三句：这一截只多出几行，不收（不为几行在上头拆来拆去）");
  const grown = rowsOf(talk(600).concat(talk(90, { tag: "n" }).map((m) => ({ ...m, ts: m.ts + 90 * 86400000 }))));
  ok(grown.length - s >= WIN_FIRST + WIN_STEP && shouldTrim(grown, s) === true && firstStart(grown) > s, "一直在底下聊、新话攒够了一截：收回最后二百四十行");
  ok(shouldTrim(rowsOf(talk(40)), 0) === false, "短的对话：从头画着，没什么可收的");
  const mid = rowsOf(talk(100)); // 三百多行：点开画最后一截，她往上翻到了头，整段都画着
  ok(mid.length > WIN_FIRST && mid.length < WIN_FIRST + WIN_STEP && firstStart(mid) > 0 && shouldTrim(mid, 0) === false, `不到两截的对话（${mid.length} 行）整段画着：不收`);
}

// ---------- 乱来一通 ----------
{
  let seed = 20261219;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  let bad = "";
  let steps = 0;
  for (let run = 0; run < 60 && !bad; run++) {
    let msgs = talk(int(0, 700), { gap: int(1, 20) });
    let rows = rowsOf(msgs);
    let start = firstStart(rows);
    let key = start < rows.length ? rows[start].key : null;
    let n = 0;
    for (let step = 0; step < 120 && !bad; step++) {
      steps++;
      const r = rnd();
      const before = { start, key, len: rows.length };
      if (r < 0.3) {
        // 底下来新话
        const add = talk(int(1, 3), { tag: "a" + run + "_" + n++ }).map((m) => ({ ...m, ts: T0 + 400 * 86400000 + steps * 60000 }));
        msgs = msgs.concat(add); rows = rowsOf(msgs);
        if (key == null && rows.length) start = firstStart(rows);
        else start = resolveStart(rows, start, key);
        if (before.key != null && rows[start] && rows[start].key !== before.key) bad = "底下来了新话，画起的那一行变了";
      } else if (r < 0.45 && msgs.length > 4) {
        // 随便删一条
        const i = int(0, msgs.length - 1);
        const hit = rows[start] && rows[start].msg && rows[start].msg.id === msgs[i].id;
        msgs = msgs.slice(0, i).concat(msgs.slice(i + 1)); rows = rowsOf(msgs);
        start = resolveStart(rows, start, key);
        // 认出来的要么还是那一行，要么是新冒出来、紧挨在它前头的那行钟点
        const at = rows.findIndex((x) => x.key === before.key);
        if (!hit && before.key != null && at >= 0 && !(start === at || (start === at - 1 && rows[start].type === "sep"))) bad = "删了别的话，画起的那一行还在却没认出来";
      } else if (r < 0.8) {
        // 往上接
        const t = moreStart(rows, start);
        if (t > start) bad = "往上接，反倒少画了";
        if (start > 0 && t === start) bad = "上头还有，却接不动";
        start = t;
      } else {
        // 在最底下：该收就收
        const was = rows.length - start;
        if (shouldTrim(rows, start)) {
          start = firstStart(rows);
          if (rows.length - start > WIN_FIRST + 8) bad = "收了以后画的还比一截多";
        } else if (was >= WIN_FIRST + WIN_STEP + 8) bad = "画着两截多了却不收";
      }
      key = start < rows.length ? rows[start].key : null;
      if (!(start >= 0 && start <= rows.length)) bad = "画起的位置出了界";
      else if (start < rows.length && !isHead(rows, start)) bad = "画起的那一行不是一条话的头一行";
      else if (start > 0 && rows[start - 1].type === "sep") bad = "钟点行被落在了外头";
    }
  }
  ok(!bad, `乱来 60 趟、${steps} 步（来新话、删话、往上接、回到底下收）：${bad || "规矩一条没破"}`);
}

console.log(`\n通过 ${pass}  失败 ${failN}`);
process.exit(failN ? 1 : 0);
