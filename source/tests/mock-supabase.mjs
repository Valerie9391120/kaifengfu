// 假的 Supabase：登录、库房（kv 表，照 PostgREST 的规矩）、claude 函数、通知（登记簿 push_subs 表、信箱 mailbox 表、push 函数）、
// 念语音的 voice 函数（跑的是真的那一份，supabase/voice_function.ts；它要去敲的 ElevenLabs 是假的，见 voice-harness.mjs）
// node tests/mock-supabase.mjs  （端口 8787）
// push 函数跑的是真的那一份（supabase/push_function.ts，一个字不改）；它要去敲的推送服务、要去问的 Anthropic 是假的，见 push-harness.mjs
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { loadPushFunction, pushEnv, createFakePush, createLedgerTable, createMailTable, makeVapidKeys } from "./push-harness.mjs";
import { loadVoiceFunction, voiceEnv, createFakeEleven } from "./voice-harness.mjs";
import { loadDrawFunction, drawEnv, createFakeEleven as createFakeCanvas, createDrawTable } from "./draw-harness.mjs";
import { createFakeStt } from "./stt-harness.mjs";

const PORT = Number(process.env.MOCK_PORT || 8787);
const USERS = { "qing@example.com": { id: "11111111-1111-1111-1111-111111111111", password: "correct-horse" } };
const rows = new Map(); // user_id|key → row
const claudeLog = []; // 每一回问“Anthropic”：{ body, beta, via }。via 是从哪条路来的：claude 函数（老路），还是 push 函数（新路）；
// 压着没答的工夫里问的那头把线掐了（她按了停，push 函数不等了）的那一回：{ body, beta, via, cut: true }，没有回话
let claudeFail = null; // 测试用：下一次问 Anthropic 照它的样子报错（workspace：key 没绑工作区；overloaded：太挤）；
// 这三种一直管用、直到改回来：broken：回回都报 key 没绑工作区；mcp：带着工具的一律不行；
// recap：叫他抄前情提要的那一种一律报太挤（平常的话照回）；recap-cut：抄提要的那一种写到上限被截断；
// desc：叫他给头像写描述的那一种一律报太挤；desc-bad：那一种不照“画面”“氛围”两行写
let claudeFailTimes = 0; // overloaded 连着挤几回（不写就是一回）
// 库房往外发了多少（kv 表 GET 回的字节数，同 Supabase 后台的“PostgREST Egress”）：网页（浏览器）、闹钟（Node）各记各的，
// value：其中存档那几行（h_ 开头的）的内容占了多少（对暗号的 m_check 那一小行闹钟每拉一回都取，几十个字，不算）。/__debug/kv-egress 看，?reset=1 清零（11 月 21 日流量超了以后加的，见 src/engine.js 开头）
const kvEgress = { browser: 0, node: 0, value: 0, gets: 0 };
let kvFail = { times: 0, key: "" }; // 测试用：往后这么多回往库房里写都不成（库房一时出岔子，见 /__debug/kv-fail）
let claudeHold = 0; // 测试用：下一次问 Anthropic，压这么多毫秒再答（等的工夫里她切走、关掉）
let echoSeq = 0; // “原样回：”回过几回（回话里写 {回} 换成这是第几回：重新回答的那一版和原来那一版字不一样，分得清）
let claudeHoldKind = ""; // 只压哪一种：recap 是只压叫他抄前情提要的那一种（平常的话照常答）；不写就是下一回不管哪一种
let claudeRelease = null; // 正压着的那一回：叫它现在就答
// 测试用：排好的回话（tests/look.py 截图用）。平常的话按次序一句一句取，取完了照旧回“收到：…”；
// 写日记、抄提要那几种不取。/__debug/reply-queue?text=… 往后排一句，/__debug/reset 清空
const replyQueue = [];
// 他屋里能玩的那几样（园子 alarm/garden.js、妆台 alarm/dressing.js、拼豆板 alarm/pindou.js、床 alarm/luofu.js）：/__debug/tool-queue?name=play_garden&input={"action":"water"}&text=先去看看花 往后排一步调工具
// （name 写 play_dressing_room 就是去妆台，写 play_pindou 就是去桌上拼拼豆，写 luofu_nap 就是上床睡一觉）。带着那几样工具的那一回照排好的调；结果递回来以后，还有排着的接着调，没有了照 reply-queue 说
// （没排就说一句“（测试园子）结果的头一行”）。再写 &stop=max_tokens：这一步写到长度上限截断了（调的那一样开封府不该替他办）
const toolQueue = [];
const TOYS = new Set(["play_garden", "play_dressing_room", "play_pindou", "luofu_nap"]);
function fakeGarden(body) {
  const msgs = body.messages || [];
  const blocksOf = (m) => (typeof m.content === "string" ? [{ type: "text", text: m.content }] : m.content || []);
  const lastUser = msgs[msgs.length - 1];
  const results = lastUser && lastUser.role === "user" ? blocksOf(lastUser).filter((b) => b.type === "tool_result") : [];
  const usage = { input_tokens: 60, cache_creation_input_tokens: 0, cache_read_input_tokens: 9000, output_tokens: 50 };
  const step = (q) => ({ status: 200, json: { model: body.model, stop_reason: q.stop || "tool_use", content: (q.text ? [{ type: "text", text: q.text }] : []).concat([{ type: "tool_use", id: "toolu_garden_" + ++toolSeq, name: q.name, input: q.input }]), usage } });
  const say = (text) => ({ status: 200, json: { model: body.model, stop_reason: "end_turn", content: [{ type: "text", text }], usage } });
  if (results.length) {
    const prev = msgs[msgs.length - 2];
    const uses = prev ? blocksOf(prev).filter((b) => b.type === "tool_use") : [];
    if (!uses.some((u) => TOYS.has(u.name))) return null;
    if (toolQueue.length) return step(toolQueue.shift());
    if (replyQueue.length) return say(replyQueue.shift());
    const r = results[0];
    return say("（测试园子）" + String(typeof r.content === "string" ? r.content : JSON.stringify(r.content)).split("\n")[0].slice(0, 40));
  }
  if (toolQueue.length) return step(toolQueue.shift());
  return null;
}
// 是不是叫他抄前情提要的那两种（抄一段、并几段，见 src/prompt/recap.js）：跟在名帖后面的那段规矩是这两个标题开头的
const recapRuleOf = (body) => (Array.isArray(body.system) ? body.system.map((x) => x.text || "").find((t) => t.startsWith("【抄提要】") || t.startsWith("【并提要】")) : "") || "";

// 江湖棋局的假主持人（tests/e2e_jianghu.py 用）。照她最后说的那句话、和这一回合里已经调过几回：
//   “开局”：先说一句，再调 new_game（她是商贾、他是镖师：不用挑伪装，测试里走得稳）；“随机开局”：两个都随机；
//   “改名开局”（截图里写成“……我叫阿卿……”）：同“开局”，名字照她起的（她叫阿卿、他叫晋哥）
//   “帮我扔”“扔吧”：先说一句，再调 roll
//   “连扔两回”：调 roll，结果递回来以后再调一回 roll，再递回来才说完
//   “只调不说”：一个字不说，只调 game_info
//   “查棋盘”：调 game_info，再递回来照引擎回的字头一行说
//   “写到一半”：说“写着写着”、调了 roll，可回话停在 max_tokens 上（写到长度上限被截断了）：开封府不该替他调
//   结果递回来（最后一句最前面是 tool_result）：照头一样结果的头一行说一句，说完（排好了话的照排好的说，截图用）
//   打电话的时候（tool_choice 是 none）、别的话：不调，回 null（照平常的样子回）
// 5 字头的模型：和真的一样，前面先来一块“想的”（空的，带签名）——测寄回去的时候不带它
let toolSeq = 0;
function fakeHost(body) {
  if (body.tool_choice && body.tool_choice.type === "none") return null;
  const msgs = body.messages || [];
  const blocksOf = (m) => (typeof m.content === "string" ? [{ type: "text", text: m.content }] : m.content || []);
  const lastUser = msgs[msgs.length - 1];
  const results = lastUser && lastUser.role === "user" ? blocksOf(lastUser).filter((b) => b.type === "tool_result") : [];
  let herAt = -1;
  let herSay = "";
  for (let i = msgs.length - 1; i >= 0; i--) {
    if (msgs[i].role !== "user") continue;
    const t = blocksOf(msgs[i])
      .filter((b) => b.type === "text" && !b.text.startsWith("【") && !b.text.startsWith("[开封府提示"))
      .map((b) => b.text)
      .join(" / ");
    if (t.trim()) {
      herAt = i;
      herSay = t;
      break;
    }
  }
  const used = msgs.slice(herAt + 1).filter((m) => m.role === "assistant").flatMap((m) => blocksOf(m).filter((b) => b.type === "tool_use"));
  const think = /^claude-(fable|opus|sonnet)-5/.test(String(body.model)) ? [{ type: "thinking", thinking: "", signature: "测试用的签名" }] : [];
  const usage = { input_tokens: 60, cache_creation_input_tokens: 0, cache_read_input_tokens: 9000, output_tokens: 50 };
  const use = (name, input) => ({ type: "tool_use", id: "toolu_test_" + ++toolSeq, name, input });
  const step = (text, call) => ({ status: 200, json: { model: body.model, stop_reason: "tool_use", content: think.concat(text ? [{ type: "text", text }] : [], [call]), usage } });
  const say = (text) => ({ status: 200, json: { model: body.model, stop_reason: "end_turn", content: think.concat([{ type: "text", text }]), usage } });
  if (results.length) {
    // 结果递回来了
    if (/连扔两回/.test(herSay) && used.length < 2) return step("再扔一回。", use("roll", {}));
    // 排好了话的（截图用，见 /__debug/reply-queue）：照排好的说
    if (replyQueue.length) return say(replyQueue.shift());
    const first = String((results[0] && (typeof results[0].content === "string" ? results[0].content : JSON.stringify(results[0].content))) || "");
    return say(`（测试主持）${results[0].is_error ? "没成：" : ""}${first.split("\n")[0].slice(0, 40)}\n[SPLIT]\n轮到下一步了`);
  }
  // 写到长度上限被截断：回话里有他调的一样，可没停在 tool_use 上（那一样多半没写完整，开封府不该替他调）
  if (/写到一半/.test(herSay)) return { status: 200, json: { model: body.model, stop_reason: "max_tokens", content: think.concat([{ type: "text", text: "写着写着" }, use("roll", {})]), usage } };
  if (/随机开局/.test(herSay)) return step("好，随机开局。", use("new_game", { humanIdentityMode: "random", aiIdentityMode: "random" }));
  if (/改名开局|我叫阿卿/.test(herSay)) return step("好，这一局照你起的名字。", use("new_game", { humanName: "阿卿", aiName: "晋哥", humanIdentityMode: "select", humanIdentityId: "merchant", aiIdentityMode: "select", aiIdentityId: "escort" }));
  if (/开局/.test(herSay)) return step("好，开局。", use("new_game", { humanIdentityMode: "select", humanIdentityId: "merchant", aiIdentityMode: "select", aiIdentityId: "escort" }));
  if (/连扔两回/.test(herSay)) return step("先扔一回。", use("roll", {}));
  if (/帮我扔|扔吧/.test(herSay)) return step("我替你扔。", use("roll", {}));
  if (/只调不说/.test(herSay)) return step("", use("game_info", { view: "state" }));
  if (/查棋盘/.test(herSay)) return step("我看看。", use("game_info", { view: "state" }));
  return null;
}

// 日记共读的假的那边的我（tests/e2e_diary.py 用；带着翻日记那三样的时候，见 src/diaryTools.js）。照她最后说的那句话：
//   “翻日记 2026-10-18”：先说“我翻翻。”，再调 diary_read 读那一天
//   “翻日记目录”：一个字不说，只调 diary_list（不给月份）
//   “搜日记 某某”：先说“我找找。”，再调 diary_search
//   “翻两回 2026-10-18”：先调 diary_list，结果递回来以后再调 diary_read 读那一天，再递回来才说完
//   “翻到一半”：说“翻着翻着”、调了 diary_read，可回话停在 max_tokens 上（写到长度上限被截断）：开封府不该替他翻
//   结果递回来（最后一句最前面是翻日记的 tool_result）：说“（测试翻日记）”加结果的头一行，再一条“翻完了”
//   “留批注 2026-10-18 某某”：先说“我留一句。”，再调 diary_note（贴在主照片旁边）
//   打电话的时候（tool_choice 是 none）、别的话、递回来的是棋局的结果：回 null（交给别人）
function fakeDiary(body) {
  if (body.tool_choice && body.tool_choice.type === "none") return null;
  const msgs = body.messages || [];
  const blocksOf = (m) => (typeof m.content === "string" ? [{ type: "text", text: m.content }] : m.content || []);
  const lastUser = msgs[msgs.length - 1];
  const results = lastUser && lastUser.role === "user" ? blocksOf(lastUser).filter((b) => b.type === "tool_result") : [];
  let herAt = -1;
  let herSay = "";
  for (let i = msgs.length - 1; i >= 0; i--) {
    if (msgs[i].role !== "user") continue;
    const t = blocksOf(msgs[i])
      .filter((b) => b.type === "text" && !b.text.startsWith("【") && !b.text.startsWith("[开封府提示"))
      .map((b) => b.text)
      .join(" / ");
    if (t.trim()) {
      herAt = i;
      herSay = t;
      break;
    }
  }
  const used = msgs.slice(herAt + 1).filter((m) => m.role === "assistant").flatMap((m) => blocksOf(m).filter((b) => b.type === "tool_use"));
  const think = /^claude-(fable|opus|sonnet)-5/.test(String(body.model)) ? [{ type: "thinking", thinking: "", signature: "测试用的签名" }] : [];
  const usage = { input_tokens: 60, cache_creation_input_tokens: 0, cache_read_input_tokens: 9000, output_tokens: 50 };
  const use = (name, input) => ({ type: "tool_use", id: "toolu_diary_" + ++toolSeq, name, input });
  const step = (text, call) => ({ status: 200, json: { model: body.model, stop_reason: "tool_use", content: think.concat(text ? [{ type: "text", text }] : [], [call]), usage } });
  const say = (text) => ({ status: 200, json: { model: body.model, stop_reason: "end_turn", content: think.concat([{ type: "text", text }]), usage } });
  const text = (r) => String((r && (typeof r.content === "string" ? r.content : JSON.stringify(r.content))) || "");
  if (results.length) {
    const ids = new Set(used.filter((u) => /^diary_/.test(u.name)).map((u) => u.id));
    if (!results.some((r) => ids.has(r.tool_use_id))) return null; // 递回来的是棋局的结果
    if (/翻两回/.test(herSay) && used.length < 2) {
      const day = (/(\d{4}-\d{2}-\d{2})/.exec(herSay) || [])[1] || "2026-10-01";
      return step("再看看那天。", use("diary_read", { dates: [day] }));
    }
    if (replyQueue.length) return say(replyQueue.shift());
    return say(`（测试翻日记）${results[0].is_error ? "没翻成：" : ""}${text(results[0]).split("\n")[0].slice(0, 40)}\n[SPLIT]\n翻完了`);
  }
  const day = /翻日记\s*(\d{4}-\d{2}-\d{2})/.exec(herSay);
  if (/翻到一半/.test(herSay)) return { status: 200, json: { model: body.model, stop_reason: "max_tokens", content: think.concat([{ type: "text", text: "翻着翻着" }, use("diary_read", { dates: ["2026-10-01"] })]), usage } };
  if (/翻两回/.test(herSay)) return step("先看看目录。", use("diary_list", {}));
  if (/翻日记目录/.test(herSay)) return step("", use("diary_list", {}));
  if (day) return step("我翻翻。", use("diary_read", { dates: [day[1]] }));
  const q = /搜日记\s*(\S+)/.exec(herSay);
  if (q) return step("我找找。", use("diary_search", { query: q[1] }));
  const nt = /留批注\s*(\d{4}-\d{2}-\d{2})\s+(.+)$/.exec(herSay);
  if (nt) return step("我留一句。", use("diary_note", { date: nt[1], text: nt[2], part: "hero" }));
  return null;
}

// 秘戏钱匣里他自己抽签的假的那边的我（tests/e2e_qx.py 用；带着 qx_draw 的时候，见 src/qx/pool.js）。照她最后说的那句话：
//   “抽一签”：先说“我抽一签。”，再调 qx_draw（每个维度都抽）
//   “只抽 某某”：调 qx_draw，dims 只写那一样
//   “连抽两签”：抽一回，结果递回来再抽一回，再递回来才说完
//   “抽到一半”：说“抽着抽着”、调了 qx_draw，可回话停在 max_tokens 上（写到长度上限被截断）：开封府不该替他抽
//   结果递回来：说“（测试抽签）”加结果的头两行
//   打电话的时候（tool_choice 是 none）、别的话、递回来的不是抽签的结果：回 null（交给别人）
function fakeQx(body) {
  if (body.tool_choice && body.tool_choice.type === "none") return null;
  const msgs = body.messages || [];
  const blocksOf = (m) => (typeof m.content === "string" ? [{ type: "text", text: m.content }] : m.content || []);
  const lastUser = msgs[msgs.length - 1];
  const results = lastUser && lastUser.role === "user" ? blocksOf(lastUser).filter((b) => b.type === "tool_result") : [];
  let herAt = -1;
  let herSay = "";
  for (let i = msgs.length - 1; i >= 0; i--) {
    if (msgs[i].role !== "user") continue;
    const t = blocksOf(msgs[i])
      .filter((b) => b.type === "text" && !b.text.startsWith("【") && !b.text.startsWith("[开封府提示"))
      .map((b) => b.text)
      .join(" / ");
    if (t.trim()) {
      herAt = i;
      herSay = t;
      break;
    }
  }
  const used = msgs.slice(herAt + 1).filter((m) => m.role === "assistant").flatMap((m) => blocksOf(m).filter((b) => b.type === "tool_use"));
  const usage = { input_tokens: 60, cache_creation_input_tokens: 0, cache_read_input_tokens: 9000, output_tokens: 50 };
  const use = (input) => ({ type: "tool_use", id: "toolu_qx_" + ++toolSeq, name: "qx_draw", input });
  const step = (text, call) => ({ status: 200, json: { model: body.model, stop_reason: "tool_use", content: (text ? [{ type: "text", text }] : []).concat([call]), usage } });
  const say = (text) => ({ status: 200, json: { model: body.model, stop_reason: "end_turn", content: [{ type: "text", text }], usage } });
  const text = (r) => String((r && (typeof r.content === "string" ? r.content : JSON.stringify(r.content))) || "");
  if (results.length) {
    const ids = new Set(used.filter((u) => u.name === "qx_draw").map((u) => u.id));
    if (!results.some((r) => ids.has(r.tool_use_id))) return null;
    if (/连抽两签/.test(herSay) && used.length < 2) return step("再抽一签。", use({}));
    if (replyQueue.length) return say(replyQueue.shift());
    return say(`（测试抽签）${results[0].is_error ? "没抽成：" : ""}${text(results[0]).split("\n").slice(0, 2).join(" ")}`);
  }
  if (/抽到一半/.test(herSay)) return { status: 200, json: { model: body.model, stop_reason: "max_tokens", content: [{ type: "text", text: "抽着抽着" }, use({})], usage } };
  if (/连抽两签/.test(herSay)) return step("先抽一签。", use({}));
  const only = /只抽\s*(\S+)/.exec(herSay);
  if (only) return step("我只抽这一样。", use({ dims: [only[1]] }));
  if (/抽一签/.test(herSay)) return step("我抽一签。", use({}));
  return null;
}

// 回屋看一眼、留换装便签的假的那边的我（tests/e2e_room.py 用；带着 room_look、room_memo 的时候，见 src/room.js）。照她最后说的那句话：
//   “回屋看看园子”“回屋看看妆台”“回屋翻翻衣柜”“回屋看看拼豆”：先说“我回屋看看。”，再调 room_look
//   “记得下次穿 某某”：先说“好，记下了。”，再调 room_memo（便签上写“答应了卿卿下次穿某某”）
//   “看到一半”：说“看着看着”、调了 room_look，可回话停在 max_tokens 上（写到长度上限被截断）：开封府不该替他办
//   结果递回来：说“（测试回屋）”加结果的头一行（便签那一样说“（测试回屋）记好了”，不把便签上写的念出来：测她的页面上看不到便签上写的）
//   打电话的时候（tool_choice 是 none）、别的话、递回来的不是这两样的结果：回 null（交给别人）
function fakeRoom(body) {
  if (body.tool_choice && body.tool_choice.type === "none") return null;
  const msgs = body.messages || [];
  const blocksOf = (m) => (typeof m.content === "string" ? [{ type: "text", text: m.content }] : m.content || []);
  const lastUser = msgs[msgs.length - 1];
  const results = lastUser && lastUser.role === "user" ? blocksOf(lastUser).filter((b) => b.type === "tool_result") : [];
  let herAt = -1;
  let herSay = "";
  for (let i = msgs.length - 1; i >= 0; i--) {
    if (msgs[i].role !== "user") continue;
    const t = blocksOf(msgs[i])
      .filter((b) => b.type === "text" && !b.text.startsWith("【") && !b.text.startsWith("[开封府提示"))
      .map((b) => b.text)
      .join(" / ");
    if (t.trim()) {
      herAt = i;
      herSay = t;
      break;
    }
  }
  const used = msgs.slice(herAt + 1).filter((m) => m.role === "assistant").flatMap((m) => blocksOf(m).filter((b) => b.type === "tool_use"));
  const usage = { input_tokens: 60, cache_creation_input_tokens: 0, cache_read_input_tokens: 9000, output_tokens: 50 };
  const use = (name, input) => ({ type: "tool_use", id: "toolu_room_" + ++toolSeq, name, input });
  const step = (text, call) => ({ status: 200, json: { model: body.model, stop_reason: "tool_use", content: (text ? [{ type: "text", text }] : []).concat([call]), usage } });
  const say = (text) => ({ status: 200, json: { model: body.model, stop_reason: "end_turn", content: [{ type: "text", text }], usage } });
  const text = (r) => String((r && (typeof r.content === "string" ? r.content : JSON.stringify(r.content))) || "");
  if (results.length) {
    const ids = new Set(used.filter((u) => /^room_/.test(u.name)).map((u) => u.id));
    if (results.some((r) => ids.has(r.tool_use_id))) {
      if (replyQueue.length) return say(replyQueue.shift());
      const memo = used.some((u) => u.name === "room_memo" && u.id === results[0].tool_use_id);
      return say(`（测试回屋）${results[0].is_error ? "没成：" : ""}${memo ? "记好了" : text(results[0]).split("\n")[0].slice(0, 40)}`);
    }
    // 递回来的不是这两样的结果：交给别人。上一步截断了、没替他办的那一样的结果跟她的新话挤在同一句里（她又说了话）：照她的新话来
    if (herAt !== msgs.length - 1) return null;
  }
  if (/看到一半/.test(herSay)) return { status: 200, json: { model: body.model, stop_reason: "max_tokens", content: [{ type: "text", text: "看着看着" }, use("room_look", { what: "garden" })], usage } };
  const what = /回屋看看园子/.test(herSay) ? "garden" : /回屋看看妆台/.test(herSay) ? "dressing" : /回屋翻翻衣柜/.test(herSay) ? "wardrobe" : /回屋看看拼豆/.test(herSay) ? "pindou" : "";
  if (what) return step("我回屋看看。", use("room_look", { what }));
  const wear = /记得下次穿\s*(\S+)/.exec(herSay);
  if (wear) return step("好，记下了。", use("room_memo", { text: `答应了卿卿下次穿${wear[1]}` }));
  return null;
}

// 罗浮梦（他屋里的一张床，见 src/luofu/parts.js、alarm/luofu.js）的假的那边的我（tests/e2e_luofu.py、tests/e2e_alarm.mjs 用；带着 luofu_nap 的时候，就是醒在屋里那一回）。
// 屋里没人跟他说话：照她最后一回在便签纸上留的那一句（“[开封府提示：她来你屋里转了一圈，在便签纸上留了一句：……]”）：
//   “睡一觉”：先说“困了，睡一会儿。”，再调 luofu_nap（action: nap，不挑睡多久）；“睡一觉 酣眠”（小憩、短休也行）：挑了睡多久
//   “睡两觉”：睡一觉，结果递回来再睡一觉，再递回来才说完
//   “翻梦廊”：调 luofu_nap（action: gallery）
//   “读一场 某某”：调 luofu_nap（action: read，which 写某某）
//   “睡到一半”：说“困着困着”、调了 luofu_nap，可回话停在 max_tokens 上（写到长度上限截断）：开封府不该替他睡
//   结果递回来：说“（测试罗浮梦）”加结果的头一行（排好了话的照排好的说）
//   她那一句后面他已经调过 luofu_nap 了（上一回醒来睡过了）、排着别的要他调的（tool-queue）、没留过这几句：回 null（交给别人）
function fakeLuofu(body) {
  if (toolQueue.length) return null;
  const msgs = body.messages || [];
  const blocksOf = (m) => (typeof m.content === "string" ? [{ type: "text", text: m.content }] : m.content || []);
  let at = -1;
  let note = "";
  for (let i = msgs.length - 1; i >= 0 && at < 0; i--) {
    if (msgs[i].role !== "user") continue;
    for (const b of blocksOf(msgs[i])) {
      const m = b.type === "text" && /在便签纸上留了一句：([^\]]*)\]/.exec(b.text || "");
      if (m) {
        at = i;
        note = m[1].trim();
      }
    }
  }
  if (at < 0) return null;
  const used = msgs.slice(at + 1).filter((m) => m.role === "assistant").flatMap((m) => blocksOf(m).filter((b) => b.type === "tool_use" && b.name === "luofu_nap"));
  const lastUser = msgs[msgs.length - 1];
  const results = lastUser && lastUser.role === "user" ? blocksOf(lastUser).filter((b) => b.type === "tool_result") : [];
  const usage = { input_tokens: 60, cache_creation_input_tokens: 0, cache_read_input_tokens: 9000, output_tokens: 50 };
  const use = (input) => ({ type: "tool_use", id: "toolu_luofu_" + ++toolSeq, name: "luofu_nap", input });
  const step = (text, call) => ({ status: 200, json: { model: body.model, stop_reason: "tool_use", content: (text ? [{ type: "text", text }] : []).concat([call]), usage } });
  const say = (text) => ({ status: 200, json: { model: body.model, stop_reason: "end_turn", content: [{ type: "text", text }], usage } });
  const text = (r) => String((r && (typeof r.content === "string" ? r.content : JSON.stringify(r.content))) || "");
  if (results.length) {
    const ids = new Set(used.map((u) => u.id));
    if (!results.some((r) => ids.has(r.tool_use_id))) return null;
    if (/睡两觉/.test(note) && used.length < 2) return step("再睡一会儿。", use({ action: "nap" }));
    if (replyQueue.length) return say(replyQueue.shift());
    return say(`（测试罗浮梦）${results[0].is_error ? "没成：" : ""}${text(results[0]).split("\n")[0].slice(0, 40)}`);
  }
  if (used.length) return null;
  if (/睡到一半/.test(note)) return { status: 200, json: { model: body.model, stop_reason: "max_tokens", content: [{ type: "text", text: "困着困着" }, use({ action: "nap" })], usage } };
  const long = /(小憩|短休|酣眠)/.exec(note);
  if (/睡一觉|睡两觉/.test(note)) return step("困了，睡一会儿。", use(long ? { action: "nap", duration: long[1] } : { action: "nap" }));
  if (/翻梦廊/.test(note)) return step("翻翻梦廊。", use({ action: "gallery" }));
  const one = /读一场\s*(\S.*)$/.exec(note);
  if (one) return step("翻出来看看。", use({ action: "read", which: one[1] }));
  return null;
}

// 从屋里回到她最后说话的那一段（[回去]，见 alarm/wake.js 的 splitGo）的假的那边的我（tests/e2e_alarm.mjs、tests/e2e_fox.py 用）。醒在屋里那一回（最后一句里附着【醒来】）：
//   她最后一回在便签纸上留的那一句里有“回去找我”：屋里写一句“（测试回去）屋里留一句”，单独一行 [回去]，后面照【醒来】里那一条写着的名字说
//     “（测试回去）回《名字》来找你了”“在吗”，最后一行 [WAKE:+3h]（管的是他下回几点醒）；
//     【醒来】里没有那一条（回不去）也照写 [回去]，后面说“（测试回去）回不去”：开封府该把那一行摘掉，字留在屋里
//   她那一句后面他已经回去过了（狐宇宙里有“回到《…》那段对话里找她”那一行）、排着别的要他说的（reply-queue）、要他调的（tool-queue）：回 null（交给别人）
function fakeBack(body) {
  if (toolQueue.length || replyQueue.length) return null;
  const msgs = body.messages || [];
  const blocksOf = (m) => (typeof m.content === "string" ? [{ type: "text", text: m.content }] : m.content || []);
  const lastUser = msgs[msgs.length - 1];
  const woke = lastUser && lastUser.role === "user" ? blocksOf(lastUser).filter((b) => b.type === "text").map((b) => b.text || "").join("\n") : "";
  if (!woke.includes("【醒来】") || !woke.includes("你醒在“狐宇宙”里")) return null;
  // 一句一句排开（同一条里挨着的几句也分得清先后），找她最后留的那张便签
  const flat = msgs.flatMap((m) => (m.role === "user" ? blocksOf(m).filter((b) => b.type === "text").map((b) => b.text || "") : []));
  let at = -1;
  let note = "";
  flat.forEach((t, i) => {
    const m = /在便签纸上留了一句：([^\]]*)\]/.exec(t);
    if (m) {
      at = i;
      note = m[1].trim();
    }
  });
  if (at < 0 || !/回去找我/.test(note)) return null;
  if (flat.slice(at + 1).some((t) => /回到《[^》]*》那段对话里找她/.test(t))) return null;
  const title = (/回到她最后说话的那一段《([^》]*)》/.exec(woke) || [])[1];
  const text = title != null ? `（测试回去）屋里留一句\n[回去]\n（测试回去）回《${title}》来找你了\n[SPLIT]\n在吗\n[WAKE:+3h]` : "（测试回去）屋里留一句\n[回去]\n（测试回去）回不去";
  return { status: 200, json: { model: body.model, stop_reason: "end_turn", content: [{ type: "text", text }], usage: { input_tokens: 60, cache_creation_input_tokens: 0, cache_read_input_tokens: 9000, output_tokens: 50 } } };
}

// 平常聊天里翻梦廊的假的那边的我（罗浮梦，带着 luofu_gallery 的时候，见 src/luofu/parts.js；tests/e2e_luofu.py 用）。照她最后说的那句话：
//   “翻翻梦廊”：先说“我翻翻梦廊。”，再调 luofu_gallery（action: list）
//   “读梦廊 某某”：先说“翻出来看看。”，再调 luofu_gallery（action: read，which 写某某）
//   “梦廊读一半”：说“翻着翻着”、调了 luofu_gallery，可回话停在 max_tokens 上（写到长度上限截断）：开封府不该替他翻
//   结果递回来：说“（测试梦廊）”加结果的头一行（排好了话的照排好的说）
//   打电话的时候（tool_choice 是 none）、别的话、递回来的不是这一样的结果：回 null（交给别人）
function fakeLuofuLook(body) {
  if (body.tool_choice && body.tool_choice.type === "none") return null;
  const msgs = body.messages || [];
  const blocksOf = (m) => (typeof m.content === "string" ? [{ type: "text", text: m.content }] : m.content || []);
  const lastUser = msgs[msgs.length - 1];
  const results = lastUser && lastUser.role === "user" ? blocksOf(lastUser).filter((b) => b.type === "tool_result") : [];
  let herAt = -1;
  let herSay = "";
  for (let i = msgs.length - 1; i >= 0; i--) {
    if (msgs[i].role !== "user") continue;
    const t = blocksOf(msgs[i])
      .filter((b) => b.type === "text" && !b.text.startsWith("【") && !b.text.startsWith("[开封府提示"))
      .map((b) => b.text)
      .join(" / ");
    if (t.trim()) {
      herAt = i;
      herSay = t;
      break;
    }
  }
  const used = msgs.slice(herAt + 1).filter((m) => m.role === "assistant").flatMap((m) => blocksOf(m).filter((b) => b.type === "tool_use" && b.name === "luofu_gallery"));
  const usage = { input_tokens: 60, cache_creation_input_tokens: 0, cache_read_input_tokens: 9000, output_tokens: 50 };
  const use = (input) => ({ type: "tool_use", id: "toolu_lfg_" + ++toolSeq, name: "luofu_gallery", input });
  const step = (text, call) => ({ status: 200, json: { model: body.model, stop_reason: "tool_use", content: (text ? [{ type: "text", text }] : []).concat([call]), usage } });
  const say = (text) => ({ status: 200, json: { model: body.model, stop_reason: "end_turn", content: [{ type: "text", text }], usage } });
  const text = (r) => String((r && (typeof r.content === "string" ? r.content : JSON.stringify(r.content))) || "");
  if (results.length) {
    const ids = new Set(used.map((u) => u.id));
    if (results.some((r) => ids.has(r.tool_use_id))) {
      if (replyQueue.length) return say(replyQueue.shift());
      return say(`（测试梦廊）${results[0].is_error ? "没成：" : ""}${text(results[0]).split("\n")[0].slice(0, 40)}`);
    }
    // 递回来的不是这一样的结果：交给别人。上一步截断了、没替他翻的那一样的结果跟她的新话挤在同一句里（她又说了话）：照她的新话来
    if (herAt !== msgs.length - 1) return null;
  }
  if (/梦廊读一半/.test(herSay)) return { status: 200, json: { model: body.model, stop_reason: "max_tokens", content: [{ type: "text", text: "翻着翻着" }, use({ action: "list" })], usage } };
  if (/翻翻梦廊/.test(herSay)) return step("我翻翻梦廊。", use({ action: "list" }));
  const one = /读梦廊\s+(\S.*)$/.exec(herSay);
  if (one) return step("翻出来看看。", use({ action: "read", which: one[1].trim() }));
  return null;
}

// 闲笔集里的手帐（同页那一本）：她在「交给光义」那一屏点了发送（tests/e2e_tongye.py 用，见 src/tongye/host.js 的 tyArrangeAsk）。
// 跟在名帖后面的那段规矩是【排手帐】开头的。照寄来的编号排：原话挑头两句（再编一个不存在的，开封府该认不出），
// 头一张照片当主照片、第二三张当双联照（有的话），再编一张不存在的当截图；留一条批注贴在主照片旁边。她说的“想要”抄进正文（看得出带过来了）。
// 她说想要“排坏”：回一段没有 [JZ] 的话；“排空”：[JZ] 里是 {}（两样都该“没排成”）；“尖括号”：标题里夹一段 <b>…</b>（开封府该换成全角的）
function fakeArrange(body) {
  const rule = Array.isArray(body.system) ? body.system.map((x) => x.text || "").find((t) => t.startsWith("【排手帐】")) : "";
  if (!rule) return null;
  const blocks = (body.messages[0] && body.messages[0].content) || [];
  const all = blocks.filter((b) => b.type === "text").map((b) => b.text).join("\n");
  const usage = { input_tokens: 3000, cache_creation_input_tokens: 0, cache_read_input_tokens: 8000, output_tokens: 300 };
  const wish = (/她说想要：(.+)/.exec(all) || [])[1] || "";
  if (/排坏/.test(wish)) return { status: 200, json: { model: body.model, stop_reason: "end_turn", content: [{ type: "text", text: "我想了想，不排了。" }], usage } };
  if (/排空/.test(wish)) return { status: 200, json: { model: body.model, stop_reason: "end_turn", content: [{ type: "text", text: "[JZ]\n{}\n[/JZ]" }], usage } };
  // 她说想要“便签”：原话挑头一句、狐宇宙里的便签挑头一句（tests/e2e_quote.py 用）
  const cut = all.indexOf("这天狐宇宙里的便签");
  const idsIn = (t) => [...t.matchAll(/^(\S+)｜\d\d:\d\d｜/gm)].map((m) => m[1]);
  const qids = /便签/.test(wish) && cut >= 0 ? idsIn(all.slice(0, cut)).slice(0, 1).concat(idsIn(all.slice(cut)).slice(0, 1)) : idsIn(all);
  const tags = [...new Set([...all.matchAll(/照片(\d+)（/g)].map((m) => "照片" + m[1]))];
  const o = {
    layout: "bento",
    style: "film",
    title: /尖括号/.test(wish) ? "（测试排的）<b>泡桐花</b>" : "（测试排的）泡桐花",
    p1: `她说看到了，我也想看。${wish ? `她要的：${wish}` : ""}`,
    cap: "运河边",
    pen: { text: "[[紫色]]的，一串一串", margin: "记得" },
    quotes: qids.slice(0, 2).concat(["编的编号"]),
    photos: [tags[0] ? { id: tags[0], role: "hero", note: "运河" } : null, tags[1] ? { id: tags[1], role: "pair" } : null, tags[2] ? { id: tags[2], role: "pair" } : null, { id: "照片99", role: "sh" }].filter(Boolean),
    note: { text: "（测试批注）这张我最喜欢", b: "he" },
  };
  const think = /^claude-(fable|opus|sonnet)-5/.test(String(body.model)) ? [{ type: "thinking", thinking: "", signature: "测试用的签名" }] : [];
  return { status: 200, json: { model: body.model, stop_reason: "end_turn", content: think.concat([{ type: "text", text: `排好了。\n[JZ]\n${JSON.stringify(o)}\n[/JZ]` }]), usage } };
}

// 是不是叫他给表情包起名字、写描述的那一种（见 src/memeBook.js 的 MEME_DESC_RULE）
const memeRuleOf = (body) => (Array.isArray(body.system) ? body.system.map((x) => x.text || "").find((t) => t.startsWith("【给表情包起名字、写描述】")) : "") || "";
// 一张图一个不重的名字：照图的内容算一个四位的数（同一张图回回是同一个名字）
const picTag = (data) => {
  let h = 7;
  for (let i = 0; i < data.length; i += 37) h = (h * 31 + data.charCodeAt(i)) % 9973;
  return String(h).padStart(4, "0");
};
// 翻库的假的那边的我（tests/e2e_memebook.py 用；带着 book_look 的时候，见 src/bookTools.js）。照她最后说的那句话：
//   “翻表情包”：先说“我翻翻。”，再调 book_look 翻整本表情包库；“翻表情包 某词”：带着 query
//   “翻头像册”：调 book_look 翻他的头像册
//   “翻到一半的库”：说“翻着翻着”、调了，可回话停在 max_tokens 上：开封府不该替他翻
//   结果递回来：说“（测试翻库）”加结果的头一行；翻的是表情包库、翻到了的，再照翻到的头一张的名字发一张（[MEME:名字]）
function fakeBook(body) {
  if (body.tool_choice && body.tool_choice.type === "none") return null;
  const msgs = body.messages || [];
  const blocksOf = (m) => (typeof m.content === "string" ? [{ type: "text", text: m.content }] : m.content || []);
  const lastUser = msgs[msgs.length - 1];
  const results = lastUser && lastUser.role === "user" ? blocksOf(lastUser).filter((b) => b.type === "tool_result") : [];
  let herAt = -1;
  let herSay = "";
  for (let i = msgs.length - 1; i >= 0; i--) {
    if (msgs[i].role !== "user") continue;
    const t = blocksOf(msgs[i])
      .filter((b) => b.type === "text" && !b.text.startsWith("【") && !b.text.startsWith("[开封府提示"))
      .map((b) => b.text)
      .join(" / ");
    if (t.trim()) {
      herAt = i;
      herSay = t;
      break;
    }
  }
  const used = msgs.slice(herAt + 1).filter((m) => m.role === "assistant").flatMap((m) => blocksOf(m).filter((b) => b.type === "tool_use"));
  const usage = { input_tokens: 60, cache_creation_input_tokens: 0, cache_read_input_tokens: 9000, output_tokens: 50 };
  const use = (input) => ({ type: "tool_use", id: "toolu_book_" + ++toolSeq, name: "book_look", input });
  const step = (text, call) => ({ status: 200, json: { model: body.model, stop_reason: "tool_use", content: (text ? [{ type: "text", text }] : []).concat([call]), usage } });
  const say = (text) => ({ status: 200, json: { model: body.model, stop_reason: "end_turn", content: [{ type: "text", text }], usage } });
  const text = (r) => String((r && (typeof r.content === "string" ? r.content : (r.content || []).map((b) => b.text || "").join("\n"))) || "");
  if (results.length) {
    const mine = used.filter((u) => u.name === "book_look");
    const ids = new Set(mine.map((u) => u.id));
    const r = results.find((x) => ids.has(x.tool_use_id));
    if (!r) return null;
    const lines = text(r).split("\n");
    const memes = (mine.find((u) => u.id === r.tool_use_id) || {}).input.book === "memes";
    const first = lines[1] && lines[1].includes("｜") ? lines[1].split("｜")[0] : "";
    return say(`（测试翻库）${r.is_error ? "没翻成：" : ""}${lines[0].slice(0, 60)}${memes && first ? `\n[SPLIT]\n[MEME:${first}]` : ""}`);
  }
  if (/翻到一半的库/.test(herSay)) return { status: 200, json: { model: body.model, stop_reason: "max_tokens", content: [{ type: "text", text: "翻着翻着" }, use({ book: "memes" })], usage } };
  if (/翻头像册/.test(herSay)) return step("我翻翻头像册。", use({ book: "avatars" }));
  const q = /翻表情包\s*(\S.*)?$/.exec(herSay);
  if (q) return step("我翻翻。", use(q[1] ? { book: "memes", query: q[1].trim() } : { book: "memes" }));
  return null;
}

// 翻邸报的假的那边的我（tests/e2e_dibao.py 用；带着 dibao_read、dibao_keep 的时候，见 src/dibaoTools.js）。照她最后说的那句话：
//   “翻邸报”：调 dibao_read 列单子；“读邸报 编号 [第几回] [原文]”：读那一份；“收邸报 编号”／“不收邸报 编号”：dibao_keep
//   结果递回来：说“（测试邸报）”加结果的头一行（读的话再加上是第几回那一行）
function fakeDibao(body) {
  if (body.tool_choice && body.tool_choice.type === "none") return null;
  const msgs = body.messages || [];
  const blocksOf = (m) => (typeof m.content === "string" ? [{ type: "text", text: m.content }] : m.content || []);
  const lastUser = msgs[msgs.length - 1];
  const results = lastUser && lastUser.role === "user" ? blocksOf(lastUser).filter((b) => b.type === "tool_result") : [];
  let herAt = -1;
  let herSay = "";
  for (let i = msgs.length - 1; i >= 0; i--) {
    if (msgs[i].role !== "user") continue;
    const t = blocksOf(msgs[i]).filter((b) => b.type === "text" && !b.text.startsWith("【") && !b.text.startsWith("[开封府提示")).map((b) => b.text).join(" / ");
    if (t.trim()) { herAt = i; herSay = t; break; }
  }
  const used = msgs.slice(herAt + 1).filter((m) => m.role === "assistant").flatMap((m) => blocksOf(m).filter((b) => b.type === "tool_use"));
  const usage = { input_tokens: 60, cache_creation_input_tokens: 0, cache_read_input_tokens: 9000, output_tokens: 50 };
  const use = (name, input) => ({ type: "tool_use", id: "toolu_dibao_" + ++toolSeq, name, input });
  const step = (call) => ({ status: 200, json: { model: body.model, stop_reason: "tool_use", content: [call], usage } });
  const say = (text) => ({ status: 200, json: { model: body.model, stop_reason: "end_turn", content: [{ type: "text", text }], usage } });
  const text = (r) => String((r && (typeof r.content === "string" ? r.content : (r.content || []).map((b) => b.text || "").join("\n"))) || "");
  if (results.length) {
    const ids = new Set(used.filter((u) => u.name === "dibao_read" || u.name === "dibao_keep").map((u) => u.id));
    const r = results.find((x) => ids.has(x.tool_use_id));
    if (!r) return null;
    const lines = text(r).split("\n");
    const part = lines.find((l) => l.startsWith("—— 第")) || "";
    return say(`（测试邸报）${r.is_error ? "没办成：" : ""}${lines[0].slice(0, 60)}${part ? " " + part : ""}`);
  }
  if (/(^|[\s/])翻邸报\s*$/.test(herSay)) return step(use("dibao_read", {})); // 头一句前面还夹着头像那几行
  const rd = /读邸报\s+(\S+)(?:\s+第(\d+)回)?(\s+原文)?/.exec(herSay);
  if (rd) return step(use("dibao_read", { id: rd[1], ...(rd[2] ? { part: Number(rd[2]) } : {}), ...(rd[3] ? { lang: "orig" } : {}) }));
  const kp = /(不)?收邸报\s+(\S+)/.exec(herSay);
  if (kp) return step(use("dibao_keep", { id: kp[2], keep: !kp[1] }));
  return null;
}

// 是不是叫他给头像写描述的那一种（见 src/hisBook.js 的 descRule）：跟在名帖后面的那段要求是这个标题开头的
const descRuleOf = (body) => (Array.isArray(body.system) ? body.system.map((x) => x.text || "").find((t) => t.startsWith("【给头像写描述】")) : "") || "";

// 假的那边的我：照寄来的话编一条回复。两条路问的都是它
function fakeAnthropic(body, beta, via) {
  claudeLog.push({ body, beta, via });
  if (claudeFail === "workspace" || claudeFail === "broken") {
    if (claudeFail === "workspace") claudeFail = null;
    return { status: 400, json: { type: "error", error: { type: "invalid_request_error", message: "This API key is not scoped to a workspace, so this request must include the anthropic-workspace-id header with the ID of the workspace to use." } } };
  }
  if (claudeFail === "overloaded") {
    if (--claudeFailTimes <= 0) claudeFail = null;
    return { status: 529, json: { type: "error", error: { type: "overloaded_error", message: "Overloaded" } } };
  }
  if (claudeFail === "mcp" && Array.isArray(body.mcp_servers) && body.mcp_servers.length) {
    return { status: 400, json: { type: "error", error: { type: "invalid_request_error", message: "mcp_servers.0: failed to connect to MCP server" } } };
  }
  if (body.ping) {
    return { status: 200, json: { model: "claude-haiku-4-5-20251001", content: [{ type: "text", text: "在" }], usage: { input_tokens: 12, output_tokens: 1 } } };
  }
  // 叫他给表情包起名字、写描述的那一种：照格式回三行，名字照图的内容编一个不重的；desc 一律报太挤，desc-bad 不照格式写；
  // meme-dup：名字一律起成“高调路过”（库里本来就有），叫他换一个的那一回才换；meme-dup2：叫他换他也不换
  const memeRule = memeRuleOf(body);
  if (memeRule) {
    if (claudeFail === "desc") return { status: 529, json: { type: "error", error: { type: "overloaded_error", message: "Overloaded" } } };
    const blocks = (body.messages[0] && body.messages[0].content) || [];
    const img = blocks.find((b) => b.type === "image");
    const tag = picTag((img && img.source && img.source.data) || "");
    const redo = memeRule.includes("重新写一遍");
    const again = memeRule.includes("换一个不重的名字");
    const name = claudeFail === "meme-dup2" || (claudeFail === "meme-dup" && !again) ? "高调路过" : `测试图${tag}${redo ? "改" : ""}${again ? "换" : ""}`;
    const text = claudeFail === "desc-bad" ? "这张图挺好看的，我很喜欢。" : `<心声>看了看图</心声>\n名字：${name}\n图上文字：${redo ? "重写的字" : "（测试）图上的字" + tag}\n适用情绪：${redo ? "重写的情绪" : "开心、测试"}`;
    return { status: 200, json: { model: body.model, stop_reason: "end_turn", content: [{ type: "text", text }], usage: { input_tokens: 900, cache_creation_input_tokens: 0, cache_read_input_tokens: 8000, output_tokens: 60 } } };
  }
  // 叫他给头像写描述的那一种：照格式回两行，写明是哪张、带了几张图、是不是重写；desc 一律报太挤，desc-bad 不照格式写
  const descRule = descRuleOf(body);
  if (descRule) {
    if (claudeFail === "desc") return { status: 529, json: { type: "error", error: { type: "overloaded_error", message: "Overloaded" } } };
    const blocks = (body.messages[0] && body.messages[0].content) || [];
    const name = (/名字叫「([^」]*)」/.exec(descRule) || [])[1] || "?";
    const n = blocks.filter((b) => b.type === "image").length;
    const redo = descRule.includes("重新写一遍");
    const text = claudeFail === "desc-bad" ? "这张图挺好看的，我很喜欢。" : `<thinking>看了看图</thinking>\n画面：（测试）「${name}」这张图${redo ? "重写的" : ""}画面，带着 ${n} 张图。\n氛围：（测试）${redo ? "重写的氛围" : "安静"}`;
    return { status: 200, json: { model: body.model, stop_reason: "end_turn", content: [{ type: "text", text }], usage: { input_tokens: 900, cache_creation_input_tokens: 0, cache_read_input_tokens: 8000, output_tokens: 60 } } };
  }
  // 叫他抄前情提要的那两种：照寄来的东西编一段，写明抄了几条、前面有没有提要、带了几张图
  const recapRule = recapRuleOf(body);
  if (recapRule) {
    if (claudeFail === "recap") return { status: 529, json: { type: "error", error: { type: "overloaded_error", message: "Overloaded" } } };
    const blocks = (body.messages[0] && body.messages[0].content) || [];
    const all = blocks.filter((b) => b.type === "text").map((b) => b.text).join("\n");
    let text;
    if (recapRule.startsWith("【并提要】")) {
      const k = (/把最早的 (\d+) 段并成一段/.exec(recapRule) || [])[1] || "?";
      text = `（测试并提要）把最早的 ${k} 段并成了一段。她说要试试新门，我说好，后来聊到周末的打算，说定周末去看灯，这件事还没了结。别的话头都收了尾，没有落下的。`;
    } else {
      const rows = (/〔要抄的原话，一共 (\d+) 条/.exec(all) || [])[1] || "?";
      text = `<thinking>顺手写的心里话</thinking>\n（测试提要）这一段一共抄了 ${rows} 条。${all.includes("〔前面已经抄好的提要") ? "前面已经有提要了。" : "这是头一段。"}带着 ${blocks.filter((b) => b.type === "image").length} 张图。她说要试试新门，我说好，后来聊到周末的打算。她还问灯会几点开始，我说七点。\n[SPLIT]\n说定的事：周末去看灯。`;
    }
    // 自己会先想一阵的模型（5 字头的那几个）：和真的一样，正文前面先来一块“想的”，里头的字不给看（空的），只带一个签名
    const thought = /^claude-(fable|opus|sonnet)-5/.test(String(body.model)) ? [{ type: "thinking", thinking: "", signature: "测试用的签名" }] : [];
    return {
      status: 200,
      json: { model: body.model, stop_reason: claudeFail === "recap-cut" ? "max_tokens" : "end_turn", content: thought.concat([{ type: "text", text }]), usage: { input_tokens: 5000, cache_creation_input_tokens: 0, cache_read_input_tokens: 8000, output_tokens: 400 } },
    };
  }
  // 排手帐（不带工具，跟在名帖后面的是【排手帐】那段规矩）
  const jz = fakeArrange(body);
  if (jz) return jz;
  // 醒在屋里、她在便签纸上留了“回去找我”：单独一行 [回去]，回到她最后说话的那一段（见 alarm/wake.js 的 splitGo）
  const bk = fakeBack(body);
  if (bk) return bk;
  // 他屋里的床（带着 luofu_nap，见 alarm/luofu.js）：照她最后在便签纸上留的那一句睡一觉、翻梦廊、读一场
  if (Array.isArray(body.tools) && body.tools.some((t) => t && t.name === "luofu_nap")) {
    const l = fakeLuofu(body);
    if (l) return l;
  }
  // 翻邸报、收邸报（带着 dibao_read，见 src/dibaoTools.js）
  if (Array.isArray(body.tools) && body.tools.some((t) => t && t.name === "dibao_read")) {
    const d = fakeDibao(body);
    if (d) return d;
  }
  // 翻表情包库、翻头像册（带着 book_look，见 src/bookTools.js）
  if (Array.isArray(body.tools) && body.tools.some((t) => t && t.name === "book_look")) {
    const b = fakeBook(body);
    if (b) return b;
  }
  // 平常聊天里翻梦廊（带着 luofu_gallery，见 src/luofu/parts.js）：照她最后说的那句翻梦廊、读一场
  if (Array.isArray(body.tools) && body.tools.some((t) => t && t.name === "luofu_gallery")) {
    const l = fakeLuofuLook(body);
    if (l) return l;
  }
  // 他屋里的园子、妆台（带着 play_garden、play_dressing_room，见 alarm/garden.js、alarm/dressing.js）：排好了要他调的，照排好的调
  if (Array.isArray(body.tools) && body.tools.some((t) => t && TOYS.has(t.name))) {
    const g = fakeGarden(body);
    if (g) return g;
  }
  // 回屋看一眼、留换装便签（带着 room_look，见 src/room.js）
  if (Array.isArray(body.tools) && body.tools.some((t) => t && t.name === "room_look")) {
    const r = fakeRoom(body);
    if (r) return r;
  }
  // 秘戏钱匣里他自己抽签（带着 qx_draw，见 src/qx/pool.js）
  if (Array.isArray(body.tools) && body.tools.some((t) => t && t.name === "qx_draw")) {
    const q = fakeQx(body);
    if (q) return q;
  }
  // 翻日记（带着那几样工具，见 src/diaryTools.js）：假的那边的我翻日记
  if (Array.isArray(body.tools) && body.tools.some((t) => t && t.name === "diary_read")) {
    const d = fakeDiary(body);
    if (d) return d;
  }
  // 江湖棋局那一段（带着四样工具，见 src/game/jianghu.js）：假的主持人
  if (Array.isArray(body.tools) && body.tools.some((t) => t && t.name === "roll")) {
    const game = fakeHost(body);
    if (game) return game;
  }
  const last = (body.messages || []).filter((m) => m.role === "user").pop();
  let blocks = last ? last.content : [];
  if (typeof blocks === "string") blocks = [{ type: "text", text: blocks }]; // 写日记那次寄来的是一整段字
  const endNote = blocks.findIndex((b) => b.type === "text" && b.text.startsWith("【附注结束"));
  if (endNote >= 0) blocks = blocks.slice(endNote + 1);
  const herText = blocks
    .filter((b) => b.type === "text" && !b.text.startsWith("【此刻】"))
    .map((b) => b.text)
    .join(" / ");
  const isDiary = Array.isArray(body.system) && body.system.some((b) => b.text && b.text.startsWith("【写日记】"));
  // 她说“改名叫某某”：假的那边的我就照做，在回复里写 [NAME:某某]（测他给自己改名字）
  const wish = /改名叫(\S+)/.exec(herText);
  // 她说“原样回：……”：冒号后面的字原样当成回复（测回复里的表情包、换头像这些标记）
  const echo = /原样回：([\s\S]+)$/.exec(herText);
  const queued = !isDiary && replyQueue.length ? replyQueue.shift() : null;
  const text = isDiary
    ? "心情：甜、累\n今天她第一次从开封府的新门进来。我看着她在门口站了一会儿。"
    : queued !== null
    ? queued
    : echo
    ? `<thinking>（测试心声）照着说</thinking>\n${echo[1].replace(/\{回\}/g, String(++echoSeq))}`
    : wish
    ? `<thinking>（测试心声）改就改</thinking>\n行，改了。\n[NAME:${wish[1]}]\n[SPLIT]\n抬头看`
    : `<心声>（测试心声）卿卿说：${herText}</心声>\n收到：${herText}\n[SPLIT]\n第二条`;
  return {
    status: 200,
    json: {
      model: body.model,
      content: [{ type: "text", text }],
      usage: { input_tokens: 60, cache_creation_input_tokens: 9000, cache_read_input_tokens: 0, output_tokens: 90, cache_creation: { ephemeral_1h_input_tokens: 8000, ephemeral_5m_input_tokens: 1000 } },
    },
  };
}
// signal：问的那头带来的“不等了”的线（push 函数带着；claude 函数那条老路不带）。压着的工夫里线被掐了：这一回到此为止，不答
async function heldAnthropic(body, beta, via, signal) {
  // kind 是 cont 的：只压江湖棋局里“结果递回去、等他接着说”的那一种（最后一句最前面是 tool_result）
  const cont = () => {
    const m = (body.messages || [])[(body.messages || []).length - 1];
    return !!m && Array.isArray(m.content) && m.content.some((b) => b && b.type === "tool_result");
  };
  if (claudeHold && (claudeHoldKind === "recap" ? recapRuleOf(body) : claudeHoldKind === "desc" ? descRuleOf(body) || memeRuleOf(body) : claudeHoldKind === "cont" ? cont() : true)) {
    const ms = claudeHold;
    claudeHold = 0;
    claudeHoldKind = "";
    let cut = false;
    await new Promise((r) => {
      const t = setTimeout(r, ms);
      const release = () => {
        clearTimeout(t);
        r();
      };
      claudeRelease = release;
      if (signal) {
        const stop = () => {
          cut = true;
          release();
        };
        if (signal.aborted) stop();
        else signal.addEventListener("abort", stop, { once: true });
      }
    });
    claudeRelease = null;
    if (cut) {
      claudeLog.push({ body, beta, via, cut: true });
      throw signal.reason instanceof Error ? signal.reason : new DOMException("aborted", "AbortError");
    }
  }
  return fakeAnthropic(body, beta, via);
}
let clock = Date.UTC(2026, 9, 1, 14, 0, 0) * 1000;

// ---- 通知 ----
const ledger = createLedgerTable();
const mail = createMailTable();
const fakePush = createFakePush();
// push 函数替她等回话的时候去问的 Anthropic：接到上面那个假的
fakePush.install(null, {
  async receive(url, init = {}) {
    // 敲门之前那根“不等了”的线就已经拉了：和真的 fetch 一样，当场报错，门都不敲（不算问过一回）
    if (init.signal && init.signal.aborted) throw init.signal.reason instanceof Error ? init.signal.reason : new DOMException("The operation was aborted.", "AbortError");
    const headers = Object.fromEntries(Object.entries(init.headers || {}).map(([k, v]) => [k.toLowerCase(), String(v)]));
    const out = await heldAnthropic(JSON.parse(init.body), headers["anthropic-beta"] || "", "push", init.signal);
    return new Response(JSON.stringify(out.json), { status: out.status, headers: { "content-type": "application/json" } });
  },
});
const pushFn = await loadPushFunction();

// ---- 念语音 ----
// voice 函数去敲的 ElevenLabs：接到假的那个上（别的照旧往下走）
const fakeEleven = createFakeEleven();
// 打电话的实时听写：网页拿着 voice 函数给的通行证连过来（地址换成这里的 /__stt，见下面 voice 函数那一段）
const fakeStt = createFakeStt();
// 他画画（draw 函数）去敲的 ElevenLabs：登录的几道门、MCP、放图的地方是另一个假的（见 draw-harness.mjs）；
// 它读写的 draw_link 那张表也是假的（只认 service_role 的钥匙）
const fakeCanvas = createFakeCanvas();
const DRAW_SERVICE = "service-role-key-for-mock";
const drawTable = createDrawTable(DRAW_SERVICE);
{
  const prev = globalThis.fetch;
  globalThis.fetch = (input, init) => {
    const url = typeof input === "string" ? input : input.url;
    let u = null;
    try {
      u = new URL(url);
    } catch (e) {}
    const host = u ? u.hostname : "";
    if (host === "api.elevenlabs.io" && /^\/(v1\/mcp|\.well-known\/|oauth\/)/.test(u.pathname)) return fakeCanvas.receive(url, init);
    if (host === "storage.googleapis.com") return fakeCanvas.receive(url, init);
    if (host === "api.elevenlabs.io") return fakeEleven.receive(url, init);
    if (u && u.host === `127.0.0.1:${PORT}` && u.pathname === "/rest/v1/draw_link") return drawTable.receive(url, init);
    return prev(input, init);
  };
}
const voiceFn = await loadVoiceFunction();
const drawFn = await loadDrawFunction();
let drawFnState = "ok"; // ok 部署了；missing 还没建这个函数（网关回 404，不带跨域的头）
let drawHold = 0; // 往后每一回问 draw 函数都压这么多毫秒再回（截“他在画”那一下的图用）
function drawReset() {
  for (const k of Object.keys(drawEnv)) delete drawEnv[k];
  Object.assign(drawEnv, { SUPABASE_URL: `http://127.0.0.1:${PORT}`, SUPABASE_ANON_KEY: "sb_publishable_test", SUPABASE_SERVICE_ROLE_KEY: DRAW_SERVICE, ALLOWED_EMAIL: "qing@example.com" });
  Object.assign(fakeCanvas.state, { cimd: true, sse: false, life: 3600, polls: 1, fail: null, always: false, art: null });
  fakeCanvas.log.length = 0;
  drawTable.rows.clear();
  drawTable.state.missing = false;
  drawFnState = "ok";
  drawHold = 0;
}
drawReset();
const ELEVEN_KEY = "sk_test_eleven_key_1234567890";
const ELEVEN_VOICE = "TestVoiceAbcdefghij1"; // 编的（真的声音编号不进仓库）
let voiceFnState = "ok"; // ok 部署了；missing 还没建这个函数（网关回 404，不带跨域的头）；template 里面还是 Supabase 的样板
function voiceReset() {
  for (const k of Object.keys(voiceEnv)) delete voiceEnv[k];
  Object.assign(voiceEnv, { SUPABASE_URL: `http://127.0.0.1:${PORT}`, SUPABASE_ANON_KEY: "sb_publishable_test", ALLOWED_EMAIL: "qing@example.com", ELEVENLABS_API_KEY: ELEVEN_KEY, ELEVENLABS_VOICE_ID: ELEVEN_VOICE });
  Object.assign(fakeEleven.state, { key: ELEVEN_KEY, voice: ELEVEN_VOICE, fail: null, failTimes: 0, always: false, hold: 0, ttsModels: null, stabilities: null, stt: "ok", tokens: 0 });
  fakeStt.reset();
  fakeEleven.log.length = 0;
  voiceFnState = "ok";
}
voiceReset();
let pushHold = 0; // 下一次敲 push 函数的门：答案照常算好，压这么多毫秒再回（测“先问的后到”）
let pushFnState = "ok"; // ok 部署了；missing 还没建这个函数（照 Supabase 网关那样回 404，不带跨域的头）；missing-cors 同上但带着头；
// old 部署的还是第一步那份代码（不认识“替她等回话”）；template 建了函数、里面还是 Supabase 给的样板；
// prev 部署的是上一版（会替她等回话；还不会一个气泡敲一条、不会她按了停就不等。这里只管它答“会什么”的那一句，办事的还是眼下这份）
let replyDrop = 0; // 往后这么多回“替她等回话”：小后端照常办完，回话却没送回网页（连接断了）
let pushAge = 0; // 下一回“替她等回话”敲门的时候，这份代码已经活了这么多毫秒（测“这一趟快到点了，剩下的横幅并成一条”）
const pushOps = []; // 每一回敲 push 函数的门，是来做什么的（key、test、reply）
let pushNotFound = 0; // 函数还没建的时候，有人来敲过几回门（浏览器先来打招呼的那一下也算）
function pushSecrets(text) {
  // 她在 Supabase 的 Secrets 里一次贴好几行“名字=值”，这里照着收
  for (const k of ["VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY", "VAPID_SUBJECT"]) delete pushEnv[k];
  for (const line of String(text || "").split(/\r?\n/)) {
    const m = /^\s*([A-Z_][A-Z0-9_]*)\s*=(.*)$/.exec(line);
    if (m) pushEnv[m[1]] = m[2];
  }
}
function pushReset() {
  ledger.rows.clear();
  Object.assign(ledger.state, { missing: false, failGet: 0 });
  claudeFailTimes = 0;
  mail.rows.clear();
  mail.log.length = 0;
  Object.assign(mail.state, { missing: false, down: false, failPatch: 0 });
  fakePush.reset();
  pushFnState = "ok";
  pushHold = 0;
  replyDrop = 0;
  pushAge = 0;
  pushFn.worker.closing = false;
  pushOps.length = 0;
  pushNotFound = 0;
  claudeHold = 0;
  claudeHoldKind = "";
  for (const k of Object.keys(pushEnv)) delete pushEnv[k];
  Object.assign(pushEnv, { SUPABASE_URL: `http://127.0.0.1:${PORT}`, SUPABASE_ANON_KEY: "sb_publishable_test", ALLOWED_EMAIL: "qing@example.com", ANTHROPIC_API_KEY: "sk-ant-test" });
}
pushReset();

// ---- 她的笔记本（传话走笔记本上的 Claude Code，见 alarm/door.js、src/cloud.js 的那扇门） ----
// 起一扇真的门（alarm/door.js），里面的 Claude Code 换成假的：照上面那个假的 Anthropic 回（同 claude 函数），回话上带 via: "claude-code"。
// 门替她等回话的时候读写信箱、敲手机，用的是闹钟真的 cloud.js（拿她的账号登录，连回这里）。
// 网页那头的门牌写 http://127.0.0.1:8788（MOCK_DOOR_PORT），暗记 DOOR_TOKEN；CORS 只认测试网页（http://127.0.0.1:8080）。
//   /__debug/door?down=1    门关了（笔记本睡着了：敲不到）；down=0 再开
//   /__debug/door?fail=x    往后每一回 Claude Code 都出这个岔子（cc_auth 没登录、cc_quota 额度用完、cc 别的）；fail= 清掉
//   /__debug/door           看门这会儿什么样、Claude Code 收到过几回（seen）
const DOOR_PORT = Number(process.env.MOCK_DOOR_PORT || PORT + 1);
const DOOR_TOKEN = "KFSDO-ORTES-TKEY2-34567";
globalThis.__KFS_SUPABASE_URL__ = `http://127.0.0.1:${PORT}`;
globalThis.__KFS_SUPABASE_KEY__ = "sb_publishable_test";
const { createCloud: alarmCloudOf } = await import("../alarm/cloud.js");
const { createDoor } = await import("../alarm/door.js");
const DOOR_FAILS = {
  cc_auth: { status: 401, message: "这台电脑上的 Claude Code 没登录（或者登录过期了）" },
  cc_quota: { status: 429, message: "订阅的额度用完了" },
  cc: { status: 500, message: "Claude Code 那一条停了" },
};
const doorState = { down: false, fail: "", seen: 0, last: null };
const fakeLaptop = {
  async handle(body, { signal } = {}) {
    doorState.seen++;
    // 最近那一包：带没带上网查（kfs_web、名帖后面那段【上网】）、是不是电话里不许调工具的那种
    doorState.last = {
      web: body.kfs_web === true,
      note: JSON.stringify(body.system || "").includes("【上网】"),
      call: !!(body.tool_choice && body.tool_choice.type === "none"),
      pages: typeof body.kfs_pages === "string" && body.kfs_pages.length > 3 && JSON.stringify(body.system || "").includes("【做网页】"),
      told: JSON.stringify(body.messages || "").includes("[开封府提示：你做的网页"),
    };
    const f = DOOR_FAILS[doorState.fail];
    if (f) throw Object.assign(new Error(f.message), { status: f.status });
    const { kfs_web, kfs_pages, ...ask } = body;
    const out = await heldAnthropic(ask, "", "door", signal);
    if (out.status !== 200) throw Object.assign(new Error((out.json && out.json.error && out.json.error.message) || `出错了（${out.status}）`), { status: out.status });
    // 上网查开着、她叫他“上网查一下”：Claude Code 自带的搜索用了一下（真的门照 MCP 那样写，见 alarm/bridge.js）
    const lastText = JSON.stringify((ask.messages || []).slice(-1));
    const searched = kfs_web && lastText.includes("上网查一下")
      ? [
          { type: "mcp_tool_use", id: "srvtoolu_web1", name: "WebSearch", server_name: "上网查", input: { query: "明天天气" } },
          { type: "mcp_tool_result", tool_use_id: "srvtoolu_web1", is_error: false, content: [{ type: "text", text: "明天多云" }] },
        ]
      : [];
    // 查完了末尾列一串来源（真的 Claude Code 照它那个搜索工具的规矩写：[名字](网址)，网址一长串没空格；手机上撑破过屏幕）
    const sources = searched.length
      ? [{ type: "text", text: "来源：[某某指南](https://www.example.com/tripcanvas/restaurant/some-very-long-restaurant-name-AA12642?page=9&utm_source=search_results_listing_page) [另一家](https://another-example-site.example.org/restaurant/some-very-long-restaurant-name/85468?page=9)" }]
      : [];
    // 做网页（真的门照 alarm/bridge.js 的 pagesOf 带回来）：她说“做个网页”写一页（脚本把字换掉：看得出脚本在框里跑了），“改一下网页”改过的一版，“做个大网页”太大了
    const made = !kfs_pages
      ? []
      : lastText.includes("做个大网页")
      ? [{ type: "kfs_page", file: "big.html", title: "大网页", toobig: 3 * 1024 * 1024, edited: false }]
      : lastText.includes("做个网页")
      ? [{ type: "kfs_page", file: "moon.html", title: "小月亮", edited: false, html: '<!doctype html><html><head><title>小月亮</title></head><body><p id="m">🌕</p><script>document.getElementById("m").textContent = "🌕 转起来了"; try { localStorage.setItem("x", "1"); document.body.dataset.ls = "可以"; } catch (e) { document.body.dataset.ls = "不行"; } try { document.body.dataset.top = String(window.top.location.href); } catch (e) { document.body.dataset.top = "碰不到"; }</script></body></html>' }]
      : lastText.includes("改一下网页")
      ? [{ type: "kfs_page", file: "moon.html", title: "小月亮", edited: true, html: '<!doctype html><html><head><title>小月亮</title></head><body><p id="m">🌖</p></body></html>' }]
      : [];
    return { ...out.json, content: [...searched, ...(out.json.content || []), ...sources, ...made], via: "claude-code" };
  },
  runs: () => 0,
  spawned: () => 0,
  close() {},
  async mcp() {
    return null;
  },
};
let laptop = null;
async function laptopUp() {
  if (laptop) return;
  laptop = createDoor({
    token: DOOR_TOKEN,
    cloud: alarmCloudOf({ email: "qing@example.com", password: USERS["qing@example.com"].password }),
    origin: "http://127.0.0.1:8080",
    port: DOOR_PORT,
    bridge: fakeLaptop,
    version: "test",
    timing: { beat: 2000, grace: 1500 },
  });
  await laptop.listen();
  laptop.setClaudeVersion("2.1.319 (Claude Code)");
}
function laptopDown() {
  if (!laptop) return;
  laptop.close();
  laptop = null;
}

const b64url = (s) => Buffer.from(s).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
function jwt(user) {
  const now = Math.floor(Date.now() / 1000);
  return [
    b64url(JSON.stringify({ alg: "HS256", typ: "JWT" })),
    b64url(JSON.stringify({ sub: user.id, email: user.email, role: "authenticated", aud: "authenticated", iat: now, exp: now + 3600 })),
    "mocksig",
  ].join(".");
}
function userFromAuth(req) {
  const m = /^Bearer (.+)$/.exec(req.headers.authorization || "");
  if (!m) return null;
  try {
    const p = JSON.parse(Buffer.from(m[1].split(".")[1].replace(/-/g, "+").replace(/_/g, "/"), "base64").toString());
    return p.role === "authenticated" ? { id: p.sub, email: p.email } : null;
  } catch (e) {
    return null;
  }
}
function session(user) {
  return {
    access_token: jwt(user),
    token_type: "bearer",
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    refresh_token: "refresh-" + user.id,
    user: { id: user.id, aud: "authenticated", role: "authenticated", email: user.email, app_metadata: { provider: "email" }, user_metadata: {}, created_at: "2026-10-01T00:00:00Z" },
  };
}
function stamp() {
  clock += 1700;
  const ms = Math.floor(clock / 1000);
  const us = clock % 1000;
  const iso = new Date(ms).toISOString().replace("Z", "");
  let frac = (iso.split(".")[1] + String(us).padStart(3, "0")).replace(/0+$/, "");
  return iso.split(".")[0] + (frac ? "." + frac : "") + "+00:00";
}
const tsNum = (s) => {
  const m = /^(.+?)(?:\.(\d+))?([+-]\d\d:\d\d|Z)$/.exec(s);
  const frac = (m[2] || "").padEnd(6, "0").slice(0, 6);
  return Date.parse(m[1] + (m[3] === "Z" ? "Z" : m[3])) * 1000 + Number(frac);
};

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, prefer, range, accept-profile, content-profile, x-kfs-beta, x-supabase-api-version",
  "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
  "Access-Control-Expose-Headers": "content-range",
};
function send(res, status, body) {
  res.writeHead(status, { ...cors, "Content-Type": "application/json" });
  res.end(body === undefined ? "" : JSON.stringify(body));
}
// 一块一块收齐了再转成字：一块一块转的话，一个汉字正好被劈在两块之间就成了乱码（长对话里碰上过）
const readBody = (req) =>
  new Promise((resolve) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
  });

const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://x");
    // push 函数还没建：网关回 404，浏览器先来打招呼的那一下就过不去
    if (url.pathname === "/functions/v1/push" && (pushFnState === "missing" || pushFnState === "missing-cors")) {
      pushNotFound++;
      res.writeHead(404, { ...(pushFnState === "missing-cors" ? cors : {}), "Content-Type": "application/json" });
      return res.end(JSON.stringify({ code: "NOT_FOUND", message: "Requested function was not found" }));
    }
    // draw 函数还没建：一样回 404，不带跨域的头
    if (url.pathname === "/functions/v1/draw" && drawFnState === "missing") {
      res.writeHead(404, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ code: "NOT_FOUND", message: "Requested function was not found" }));
    }
    // voice 函数还没建：一样回 404，不带跨域的头
    if (url.pathname === "/functions/v1/voice" && voiceFnState === "missing") {
      res.writeHead(404, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ code: "NOT_FOUND", message: "Requested function was not found" }));
    }
    if (req.method === "OPTIONS") return send(res, 204);

    // ---- 调试用 ----
    if (url.pathname === "/__debug/rows") return send(res, 200, [...rows.values()]);
    if (url.pathname === "/__debug/kv-egress") {
      const now = { ...kvEgress };
      if (url.searchParams.get("reset")) Object.assign(kvEgress, { browser: 0, node: 0, value: 0, gets: 0, recent: [] });
      return send(res, 200, now);
    }
    if (url.pathname === "/__debug/claude") return send(res, 200, claudeLog);
    if (url.pathname === "/__debug/claude-fail") {
      claudeFail = url.searchParams.get("kind") || null;
      claudeFailTimes = Number(url.searchParams.get("times") || 1);
      return send(res, 200, { ok: true });
    }
    // 往后 times 回往库房里写（kv 表的 POST）都回 503：家里的闹钟问到了他的话、却一时放不进存档（tests/e2e_alarm.mjs）。
    // 带 key（云端的钥匙名 h_…）：只算写这一行的那几回
    if (url.pathname === "/__debug/kv-fail") {
      kvFail = { times: Number(url.searchParams.get("times") || 1), key: url.searchParams.get("key") || "" };
      return send(res, 200, { ok: true });
    }
    // 下一次问 Anthropic 压多少毫秒再答
    // 带 kind=recap：只压下一回叫他抄前情提要的（这之前平常的话照常答）
    if (url.pathname === "/__debug/claude-hold") {
      claudeHold = Number(url.searchParams.get("ms") || 0);
      claudeHoldKind = url.searchParams.get("kind") || "";
      return send(res, 200, { ok: true });
    }
    // 往后排一步调园子、妆台的工具（见上面 toolQueue）
    if (url.pathname === "/__debug/tool-queue") {
      let input = {};
      try {
        input = JSON.parse(url.searchParams.get("input") || "{}");
      } catch (e) {}
      toolQueue.push({ name: url.searchParams.get("name") || "play_garden", input, text: url.searchParams.get("text") || "", stop: url.searchParams.get("stop") || "" });
      return send(res, 200, { ok: true, queued: toolQueue.length });
    }
    // 往后排一句回话（截图用，见上面 replyQueue）
    if (url.pathname === "/__debug/reply-queue") {
      replyQueue.push(url.searchParams.get("text") || "");
      return send(res, 200, { ok: true, queued: replyQueue.length });
    }
    // 眼下有没有正压着的一回
    if (url.pathname === "/__debug/claude-held") return send(res, 200, { held: !!claudeRelease });
    // 正压着的那一回，现在就答
    if (url.pathname === "/__debug/claude-release") {
      const held = !!claudeRelease;
      if (claudeRelease) claudeRelease();
      return send(res, 200, { ok: held });
    }
    // ---- 念语音的调试口 ----
    // 看：每一回敲 ElevenLabs 的门（念的什么字、什么模型、稳不稳）
    if (url.pathname === "/__debug/eleven") {
      return send(res, 200, { log: fakeEleven.log.map((x) => ({ path: x.path, format: x.format, key: x.key, text: x.body.text || ((x.body.inputs || [])[0] || {}).text || "", model: x.body.model_id, settings: x.body.voice_settings || null, cut: !!x.cut })), state: { ...fakeEleven.state } });
    }
    // fail=quota|key|voice|busy|down|model|garbage|timeout|offline|broken（times=N 连着几回，always=1 一直这样）；hold=毫秒（下一回念得这么慢）；
    // models=只认哪几个模型（逗号隔开）；stab=只认哪几个“稳不稳”的数（逗号隔开，空的是都认）
    if (url.pathname === "/__debug/eleven-setup") {
      const q = url.searchParams;
      if (q.has("fail")) Object.assign(fakeEleven.state, { fail: q.get("fail") || null, failTimes: Number(q.get("times") || 1), always: q.get("always") === "1" });
      if (q.has("hold")) fakeEleven.state.hold = Number(q.get("hold") || 0);
      if (q.has("models")) fakeEleven.state.ttsModels = q.get("models") ? q.get("models").split(",") : null;
      if (q.has("stab")) fakeEleven.state.stabilities = q.get("stab") ? q.get("stab").split(",").map(Number) : null;
      // stt=perm：这把 key 没开 Speech to Text（要听写通行证的时候回 401）；stt=ok 开了
      if (q.has("stt")) fakeEleven.state.stt = q.get("stt") || "ok";
      return send(res, 200, { ok: true });
    }
    // ---- 打电话的实时听写（假的 Scribe）----
    // 看：连上来过的几条（带的参数、送了几块声音、收了几回 commit、断没断）
    if (url.pathname === "/__debug/stt") return send(res, 200, { conns: fakeStt.view(), tokens: fakeEleven.state.tokens });
    // 她说了这么一句：眼下连着的那一条回一句听到一半的字
    if (url.pathname === "/__debug/stt-say") return send(res, 200, { ok: fakeStt.say(url.searchParams.get("text") || "") });
    // kind=close 眼下这一条那边自己断了；kind=auth 下一回连上来不认通行证
    if (url.pathname === "/__debug/stt-fail") return send(res, 200, { ok: fakeStt.fail(url.searchParams.get("kind") || "") });
    // 她在 Supabase 做到哪一步了：fn=missing 还没建 voice 函数、fn=template 里面是样板；keys=missing 密钥柜里还没放 ElevenLabs 的两样；
    // model=… 密钥柜里写了 ELEVENLABS_MODEL
    if (url.pathname === "/__debug/voice-setup") {
      const q = url.searchParams;
      if (q.has("fn")) voiceFnState = q.get("fn") || "ok";
      if (q.get("keys") === "missing") {
        delete voiceEnv.ELEVENLABS_API_KEY;
        delete voiceEnv.ELEVENLABS_VOICE_ID;
      } else if (q.get("keys") === "ok") Object.assign(voiceEnv, { ELEVENLABS_API_KEY: ELEVEN_KEY, ELEVENLABS_VOICE_ID: ELEVEN_VOICE });
      if (q.has("model")) {
        if (q.get("model")) voiceEnv.ELEVENLABS_MODEL = q.get("model");
        else delete voiceEnv.ELEVENLABS_MODEL;
      }
      return send(res, 200, { ok: true });
    }
    // ---- 他画画的调试口 ----
    // 看：敲过 ElevenLabs 哪几道门、调过 MCP 的哪几样（画什么、横竖）、draw_link 里记着什么
    if (url.pathname === "/__debug/draw") {
      const link = drawTable.rows.get(USERS["qing@example.com"].id) || null;
      return send(res, 200, { log: fakeCanvas.log, link, linked: !!(link && link.tokens), state: { ...fakeCanvas.state, fn: drawFnState } });
    }
    // fail=quota|genfail|busy|down|badrefresh|deny|noimage|notpng|noflow（always=1 一直这样）；polls=N 画一张要被问几回才画好；
    // fn=missing|ok 函数建没建；table=missing|ok 表建没建；hold=毫秒（往后每一回问 draw 函数都压这么久再回）；
    // unlink=1 装成凭证丢了；expire=1 发出去的凭证都过期（续得上）；daily=N 一天最多画几张
    if (url.pathname === "/__debug/draw-setup") {
      const q = url.searchParams;
      if (q.has("fail")) Object.assign(fakeCanvas.state, { fail: q.get("fail") || null, always: q.get("always") === "1" });
      if (q.has("polls")) fakeCanvas.state.polls = Number(q.get("polls") || 0);
      if (q.has("fn")) drawFnState = q.get("fn") || "ok";
      if (q.has("table")) drawTable.state.missing = q.get("table") === "missing";
      if (q.has("hold")) drawHold = Number(q.get("hold") || 0);
      if (q.has("daily")) {
        if (q.get("daily")) drawEnv.DRAW_DAILY_MAX = q.get("daily");
        else delete drawEnv.DRAW_DAILY_MAX;
      }
      if (q.get("unlink") === "1") {
        const row = drawTable.rows.get(USERS["qing@example.com"].id);
        if (row) delete row.tokens;
      }
      if (q.get("expire") === "1") fakeCanvas.expireAll();
      // art=目录：截图用，画出来的是那个目录里的 1x1.png、3x4.png、4x3.png（照横竖挑），不是那张 48×64 的小图
      if (q.has("art")) {
        const dir = q.get("art");
        const pick = (f) => {
          try {
            return fs.readFileSync(path.join(dir, f));
          } catch (e) {
            return null;
          }
        };
        fakeCanvas.state.art = dir ? { "1:1": pick("1x1.png"), "3:4": pick("3x4.png"), "4:3": pick("4x3.png") } : null;
      }
      return send(res, 200, { ok: true });
    }
    // 她在 ElevenLabs 的登录页上点了授权：浏览器打开的那个地址交给假的 ElevenLabs，它把浏览器送回 draw 函数（302）
    if (url.pathname === "/__eleven/authorize") {
      const out = await fakeCanvas.receive(`https://api.elevenlabs.io/oauth/authorize${url.search}`, { method: "GET" });
      res.writeHead(out.status, { ...Object.fromEntries(out.headers), ...cors });
      return res.end(await out.text());
    }

    // ---- 信箱的调试口 ----
    // 看：信箱里现在有什么、每一回读写
    if (url.pathname === "/__debug/mail") return send(res, 200, { rows: mail.all(), log: mail.log, ops: pushOps, notFound: pushNotFound });
    // table=missing 还没建信箱那张表；drop=N 往后 N 回“替她等回话”办完了却送不回网页；rows=clear 把信箱清空；
    // failpatch=N 往后 N 回往信箱里“改”（摸一下、放信）都不成（库房一时出岔子）
    if (url.pathname === "/__debug/mail-setup") {
      if (url.searchParams.has("table")) mail.state.missing = url.searchParams.get("table") === "missing";
      if (url.searchParams.has("failpatch")) mail.state.failPatch = Number(url.searchParams.get("failpatch") || 0);
      if (url.searchParams.has("drop")) replyDrop = Number(url.searchParams.get("drop") || 0);
      if (url.searchParams.get("rows") === "clear") mail.rows.clear();
      return send(res, 200, { ok: true });
    }
    // 信箱里放好了的那几封，往前挪 ms 毫秒（装成放进去好一会儿了：江湖棋局里别的设备发的一步棋，过了先等发的那台的工夫）
    if (url.pathname === "/__debug/mail-age") {
      const ms = Number(url.searchParams.get("ms") || 0);
      let n = 0;
      for (const r of mail.rows.values()) {
        if (!r.done_at) continue;
        r.done_at = new Date(Date.parse(r.done_at) - ms).toISOString();
        n++;
      }
      return send(res, 200, { ok: true, aged: n });
    }
    if (url.pathname === "/__debug/door") {
      if (url.searchParams.has("down")) {
        doorState.down = url.searchParams.get("down") === "1";
        if (doorState.down) laptopDown();
        else await laptopUp();
      }
      if (url.searchParams.has("fail")) doorState.fail = url.searchParams.get("fail") || "";
      return send(res, 200, { down: doorState.down, fail: doorState.fail, seen: doorState.seen, last: doorState.last, port: DOOR_PORT, token: DOOR_TOKEN });
    }
    if (url.pathname === "/__debug/reset") {
      doorState.fail = "";
      doorState.seen = 0;
      doorState.last = null;
      if (doorState.down || !laptop) {
        doorState.down = false;
        await laptopUp();
      }
      rows.clear();
      Object.assign(kvEgress, { browser: 0, node: 0, value: 0, gets: 0, recent: [] });
      claudeLog.length = 0;
      claudeFail = null;
      kvFail = { times: 0, key: "" };
      replyQueue.length = 0;
      toolQueue.length = 0;
      pushReset();
      voiceReset();
      drawReset();
      return send(res, 200, { ok: true });
    }
    // ---- 通知的调试口 ----
    // 看：登记簿、送到设备上的通知（已经解开）、每一次敲推送服务的门
    if (url.pathname === "/__debug/push") {
      return send(res, 200, {
        rows: ledger.all(),
        delivered: fakePush.delivered.map((d) => ({ endpoint: d.endpoint, json: d.json, text: d.text, claims: d.claims, ttl: d.ttl, urgency: d.urgency, at: d.at })),
        log: fakePush.log.map((x) => ({ endpoint: x.endpoint, status: x.status, reason: x.reason, size: x.size })),
        secrets: ["VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY", "VAPID_SUBJECT"].filter((k) => pushEnv[k]),
        publicKey: pushEnv.VAPID_PUBLIC_KEY || "",
      });
    }
    // 领一台假设备（一个门牌号加两把公开钥匙）。key 是订阅时用的服务器公钥：真的推送服务会记着，换了钥匙就不收
    if (url.pathname === "/__debug/push-device") {
      const dev = fakePush.addDevice(url.searchParams.get("mode") || "ok");
      dev.serverKey = url.searchParams.get("key") || null;
      return send(res, 200, { endpoint: dev.endpoint, p256dh: dev.p256dh, auth: dev.auth });
    }
    // 改一台假设备的脾气：gone 是门牌号作废
    if (url.pathname === "/__debug/push-mode") {
      const dev = fakePush.devices.get(url.searchParams.get("endpoint"));
      if (dev) dev.mode = url.searchParams.get("mode") || "ok";
      return send(res, 200, { ok: !!dev });
    }
    // 她在 Supabase 做到哪一步了：table=missing 还没建表；fn=missing 还没建函数；都不写就是恢复。
    // age=N 下一回“替她等回话”敲门的时候，这份代码已经活了 N 毫秒；closing=1 运行环境已经说过“快要把这一趟收掉了”
    if (url.pathname === "/__debug/push-setup") {
      ledger.state.missing = url.searchParams.get("table") === "missing";
      pushFnState = url.searchParams.get("fn") || "ok";
      pushHold = Number(url.searchParams.get("hold") || 0);
      pushAge = Number(url.searchParams.get("age") || 0);
      pushFn.worker.closing = url.searchParams.get("closing") === "1";
      return send(res, 200, { ok: true });
    }
    // 往密钥柜里贴（正文是那几行“名字=值”）；make=1 是现生成一对贴进去
    if (url.pathname === "/__debug/push-secrets") {
      if (url.searchParams.get("make")) {
        const k = makeVapidKeys();
        pushSecrets(`VAPID_PUBLIC_KEY=${k.publicKey}\nVAPID_PRIVATE_KEY=${k.privateKey}\nVAPID_SUBJECT=mailto:qing@example.com`);
      } else pushSecrets(await readBody(req));
      return send(res, 200, { ok: true, publicKey: pushEnv.VAPID_PUBLIC_KEY || "" });
    }

    // ---- 登录 ----
    if (url.pathname === "/auth/v1/token" && req.method === "POST") {
      const body = JSON.parse((await readBody(req)) || "{}");
      if (url.searchParams.get("grant_type") === "password") {
        const u = USERS[body.email];
        if (!u || u.password !== body.password) return send(res, 400, { code: 400, error_code: "invalid_credentials", msg: "Invalid login credentials" });
        return send(res, 200, session({ id: u.id, email: body.email }));
      }
      if (url.searchParams.get("grant_type") === "refresh_token") {
        const id = String(body.refresh_token || "").replace("refresh-", "");
        const email = Object.keys(USERS).find((e) => USERS[e].id === id);
        if (!email) return send(res, 400, { code: 400, msg: "Invalid Refresh Token" });
        return send(res, 200, session({ id, email }));
      }
    }
    if (url.pathname === "/auth/v1/user") {
      const u = userFromAuth(req);
      return u ? send(res, 200, { id: u.id, email: u.email, aud: "authenticated", role: "authenticated" }) : send(res, 401, { msg: "invalid JWT" });
    }
    if (url.pathname === "/auth/v1/logout") return send(res, 204);

    // ---- 库房 ----
    if (url.pathname === "/rest/v1/kv") {
      const u = userFromAuth(req);
      if (!u) return send(res, 401, { message: "permission denied for table kv", code: "42501" });
      if (req.method === "GET") {
        let list = [...rows.values()].filter((r) => r.user_id === u.id);
        const inq = url.searchParams.get("key");
        if (inq && inq.startsWith("in.(")) {
          const keys = inq.slice(4, -1).split(",").map((k) => k.replace(/^"|"$/g, ""));
          list = list.filter((r) => keys.includes(r.key));
        }
        const upd = url.searchParams.get("updated_at");
        if (upd && upd.startsWith("gte.")) list = list.filter((r) => tsNum(r.updated_at) >= tsNum(upd.slice(4)));
        const or = url.searchParams.get("or");
        if (or) {
          const m = /^\(updated_at\.gt\."([^"]+)",and\(updated_at\.eq\."([^"]+)",key\.gt\."([^"]+)"\)\)$/.exec(or);
          if (!m) return send(res, 400, { message: "bad or filter: " + or });
          const t = tsNum(m[1]);
          list = list.filter((r) => tsNum(r.updated_at) > t || (tsNum(r.updated_at) === t && r.key > m[3]));
        }
        list.sort((a, b) => tsNum(a.updated_at) - tsNum(b.updated_at) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
        const limit = Number(url.searchParams.get("limit") || 1000);
        const sel = (url.searchParams.get("select") || "*").split(",");
        const out = list.slice(0, limit).map((r) => Object.fromEntries(sel.map((c) => [c, r[c]])));
        const bytes = Buffer.byteLength(JSON.stringify(out));
        kvEgress[/node/i.test(req.headers["user-agent"] || "") ? "node" : "browser"] += bytes;
        const archive = out.filter((r) => typeof r.value === "string" && String(r.key || "").startsWith("h_"));
        kvEgress.value += archive.reduce((n, r) => n + r.value.length, 0);
        kvEgress.gets++;
        // 最近几回取了内容的（看是谁在取、取的哪几行）
        if (archive.length) kvEgress.recent = [...(kvEgress.recent || []).slice(-19), { who: /node/i.test(req.headers["user-agent"] || "") ? "node" : "browser", q: url.search.slice(0, 160), rows: archive.length, value: archive.reduce((n, r) => n + r.value.length, 0) }];
        return send(res, 200, out);
      }
      if (req.method === "POST") {
        const body = JSON.parse((await readBody(req)) || "[]");
        const list = Array.isArray(body) ? body : [body];
        if (kvFail.times > 0 && (!kvFail.key || list.some((r) => r && r.key === kvFail.key))) {
          kvFail.times--;
          return send(res, 503, { message: "upstream connect error (test)", code: "PGRST000" });
        }
        const t = stamp();
        const done = [];
        for (const r of list) {
          if (r.user_id && r.user_id !== u.id) return send(res, 403, { message: 'new row violates row-level security policy for table "kv"', code: "42501" });
          const row = { user_id: u.id, key: r.key, value: r.value, updated_at: t };
          rows.set(u.id + "|" + r.key, row);
          done.push(row);
        }
        // Prefer: return=representation 的（照 select 那几栏回写进去的行，同 PostgREST）；不要的回空
        if (/return=representation/.test(req.headers.prefer || "")) {
          const sel = (url.searchParams.get("select") || "*").split(",");
          return send(res, 201, done.map((r) => (sel[0] === "*" ? r : Object.fromEntries(sel.map((c) => [c, r[c]])))));
        }
        return send(res, 201);
      }
    }

    // ---- 通知的登记簿 ----
    if (url.pathname === "/rest/v1/push_subs") {
      const u = userFromAuth(req);
      const r = ledger.handle(req.method, url.searchParams, u && u.id, await readBody(req));
      return send(res, r.status, r.status === 204 ? undefined : r.body);
    }

    // ---- 信箱 ----
    if (url.pathname === "/rest/v1/mailbox") {
      const u = userFromAuth(req);
      const r = mail.handle(req.method, url.searchParams, u && u.id, await readBody(req), req.headers.prefer || "");
      return send(res, r.status, r.status === 204 ? undefined : r.body);
    }

    // ---- push 函数：把这次敲门原样交给真的那份代码 ----
    if (url.pathname === "/functions/v1/push") {
      const headers = {};
      for (const k of ["authorization", "apikey", "content-type", "origin"]) if (req.headers[k]) headers[k] = req.headers[k];
      const body = req.method === "POST" ? await readBody(req) : undefined;
      const opOf = /^\s*\{\s*"op"\s*:\s*"([a-z]+)"/.exec(body || "");
      pushOps.push(opOf ? opOf[1] : "");
      // 建了函数、里面还是 Supabase 给的样板：不管问什么都答一句 Hello
      if (pushFnState === "template") return send(res, 200, { message: "Hello undefined!" });
      // 部署的还是第一步那份：不认识“替她等回话”，寄来的东西一长就嫌长
      if (pushFnState === "old") {
        if (body && body.length > 4000) return send(res, 413, { type: "error", error: { type: "kaifengfu", message: "寄来的东西太长" } });
        let op = "";
        try {
          op = JSON.parse(body).op;
        } catch (e) {}
        if (op === "reply") return send(res, 400, { type: "error", error: { type: "kaifengfu", message: "不认识这个动作" } });
      }
      // 真的那头，这份代码每被叫起来一趟最多活两分半；这里一直开着不关。每来一回“替她等回话”就当它是刚被叫起来的
      // （测试要它“已经活了多久”就用 push-setup 的 age 说）
      if (opOf && opOf[1] === "reply") {
        pushFn.worker.born = Date.now() - pushAge;
        pushAge = 0;
      }
      const drop = !!opOf && opOf[1] === "reply" && replyDrop > 0;
      if (drop) replyDrop--;
      // 连接断了：这头照常办（函数不知道网页那头没了），回话却送不回去
      if (drop) {
        pushFn.handler(new Request(`http://127.0.0.1:${PORT}${req.url}`, { method: req.method, headers, body })).catch(() => {});
        return setTimeout(() => res.destroy(), 300);
      }
      const out = await pushFn.handler(new Request(`http://127.0.0.1:${PORT}${req.url}`, { method: req.method, headers, body }));
      if (pushHold && req.method === "POST") {
        const ms = pushHold;
        pushHold = 0;
        await new Promise((r) => setTimeout(r, ms));
      }
      res.writeHead(out.status, Object.fromEntries(out.headers));
      let text = await out.text();
      // 第一步那份代码答“钥匙放好了没有”的时候，不会说自己会替她等回话
      if (pushFnState === "old" && opOf && opOf[1] === "key") {
        const d = JSON.parse(text);
        delete d.can;
        text = JSON.stringify(d);
      }
      // 上一版答的是：只会替她等回话
      if (pushFnState === "prev" && opOf && opOf[1] === "key") {
        const d = JSON.parse(text);
        d.can = ["reply"];
        text = JSON.stringify(d);
      }
      return res.end(text);
    }

    // ---- voice 函数：把这次敲门原样交给真的那份代码 ----
    if (url.pathname === "/functions/v1/voice") {
      if (voiceFnState === "template") return send(res, 200, { message: "Hello undefined!" });
      const headers = {};
      for (const k of ["authorization", "apikey", "content-type", "origin"]) if (req.headers[k]) headers[k] = req.headers[k];
      const body = req.method === "POST" ? await readBody(req) : undefined;
      // 网页那头把这一问掐了（连接断了）：和真的运行环境一样，交给函数的这一问的 signal 跟着拉
      const gone = new AbortController();
      res.on("close", () => {
        if (!res.writableEnded) gone.abort();
      });
      const out = await voiceFn.handler(new Request(`http://127.0.0.1:${PORT}${req.url}`, { method: req.method, headers, body, signal: gone.signal }));
      if (res.destroyed) return;
      res.writeHead(out.status, Object.fromEntries(out.headers));
      let text = await out.text();
      // 听写通行证：真的那份代码交回的是 ElevenLabs 的地址，换成这里假的那个
      if (out.status === 200 && /"type":"token"/.test(text)) {
        const d = JSON.parse(text);
        d.url = `ws://127.0.0.1:${PORT}/__stt`;
        text = JSON.stringify(d);
      }
      return res.end(text);
    }

    // ---- draw 函数：把这次敲门原样交给真的那份代码（ElevenLabs 把她送回来的那一下是 GET） ----
    if (url.pathname === "/functions/v1/draw") {
      const headers = {};
      for (const k of ["authorization", "apikey", "content-type", "origin"]) if (req.headers[k]) headers[k] = req.headers[k];
      const body = req.method === "POST" ? await readBody(req) : undefined;
      if (drawHold && req.method === "POST") await new Promise((done) => setTimeout(done, drawHold));
      const out = await drawFn.handler(new Request(`http://127.0.0.1:${PORT}${req.url}`, { method: req.method, headers, body }));
      if (res.destroyed) return;
      res.writeHead(out.status, Object.fromEntries(out.headers));
      return res.end(Buffer.from(await out.arrayBuffer()));
    }

    // ---- claude 函数 ----
    if (url.pathname === "/functions/v1/claude" && req.method === "POST") {
      const u = userFromAuth(req);
      if (!u) return send(res, 401, { type: "error", error: { type: "kaifengfu", message: "请先登录开封府" } });
      const body = JSON.parse((await readBody(req)) || "{}");
      const out = await heldAnthropic(body, req.headers["x-kfs-beta"] || "", "claude");
      return send(res, out.status, out.json);
    }

    send(res, 404, { message: "not found: " + url.pathname });
  });
// 实时听写的 WebSocket（假的 Scribe，见 stt-harness.mjs）
server.on("upgrade", (req, socket) => {
  if (new URL(req.url, "http://x").pathname === "/__stt") fakeStt.accept(req, socket);
  else socket.destroy();
});
server.listen(PORT, () => console.log("假 Supabase 在 " + PORT));
await laptopUp();
console.log("假的笔记本那扇门在 " + DOOR_PORT);
