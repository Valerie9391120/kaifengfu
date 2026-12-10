import { wrapDocForModel, missingDocNote } from "../docs.js";
import { MEME_MAP } from "../memes.js";
import { tierOf, planWindow, staleImages, stamp, rowFloor } from "../recap.js";
import { drawsIn, drawNote } from "../draw.js";
import { isCallMark, markNote } from "../call/marks.js";
import { apiBlocks } from "../game/jianghu.js";
import { isWakeMark, wakeNote } from "../fox.js";
import { lotText } from "../qx/pool.js";
import { pdText } from "../pindou/parts.js";
import { pageNote } from "../laptop.js";
import { avOfItem } from "../hisBook.js";

// picLookup(id)：他头像册里那一张的图（data URL）。册子里的头像自己带着图的用自己的；不带的（记“换之前那张”的那一份）从册子里取，取不到就附不上
function avatarBlock(av, thumbLookup = () => null, picLookup = () => null) {
  if (!av) return null;
  if (av.type === "upload" || av.type === "book") {
    const m = /^data:([^;]+);base64,(.+)$/.exec((av.type === "book" ? av.data || picLookup(av.id) : av.data) || "");
    if (!m) return null;
    return {
      type: "image",
      source: { type: "base64", media_type: m[1], data: m[2] },
    };
  }
  if (av.type === "meme" && MEME_MAP[av.file]) {
    const mm = MEME_MAP[av.file];
    return {
      type: "image",
      source: { type: "base64", media_type: mm.mime, data: mm.b64 },
    };
  }
  if (av.type === "meme") {
    const t = thumbLookup(av.file);
    return t ? dataUrlBlock(t) : null;
  }
  return null;
}

export function dataUrlBlock(dataUrl) {
  const m = /^data:([^;]+);base64,(.+)$/.exec(dataUrl || "");
  if (!m) return null;
  return { type: "image", source: { type: "base64", media_type: m[1], data: m[2] } };
}

// 他自己说过的话里的 [MEME:……]：写成眼下库里的 [MEME:号-名字]（同他眼前那张单子上的写法），认不出的原样。
// 他当时写的是什么不作数（照名字写的，那张后来可能改了名；号也可能抄错过）：是哪一张，照这一条存下的那几样（items）里
// 第几个表情包的编号认——落地的时候认好的；对不上数的（被掐断过的、他写岔了的）才照他写的那几个字现认。
// memeFind：照他写的字认一张（memeBook.js 的 findMeme）；没给就只照编号认
function memeMarks(text, memeLookup, items, memeFind) {
  if (text.indexOf("[MEME") < 0) return text;
  const sent = (items || []).filter((it) => it && it.type === "meme");
  const marks = text.match(/\[MEME[:：]\s*([^\]\s]{1,200})\s*\]/g) || [];
  const paired = marks.length === sent.length;
  let k = 0;
  return text.replace(/\[MEME[:：]\s*([^\]\s]{1,200})\s*\]/g, (all, token) => {
    const it = paired ? sent[k++] : null;
    const e = (it && memeLookup(it.file)) || memeLookup(token) || (memeFind ? memeFind(token) : null);
    const name = e && e.name ? String(e.name).replace(/\s+/g, "") : "";
    return name ? `[MEME:${e.no ? e.no + "-" : ""}${name}]` : all;
  });
}

export function memeLabel(m) {
  if (!m) return "一张表情包";
  const t = m.text && m.text !== "无" ? `，图上写着“${m.text}”` : "";
  return `${m.name}${t}`;
}

// 她发的表情包，图后面跟着的那一句：名字，图上写着什么。
// 10 月 13 日到 11 月 29 日是“名字（表情包库里的 文件名）”：那时候名帖后面的索引按文件名排，他对着文件名查图上的字。
// 11 月 29 日表情包库搬进开封府、名帖里只列名字（见 ../memeBook.js），文件名他眼前没有了，她新添的也没有文件名：
// 这一句换回“名字，图上写着……”，图有点糊的时候他照这一句就知道上面写的什么。库里查不到的，只说发了一张
export function memeNote(m) {
  return m && m.name ? `[她发了一张表情包：${memeLabel(m)}]` : "[她发了一张表情包]";
}

// ---------- 打包送信 ----------
// 寄哪些：前面抄过提要的不再寄原话，提要放在第一条里；提要之后的原话照寄（见 ../recap.js 的 planWindow）。
// 没有提要、对话又不厚，就是从头全寄。两回抄提要之间，前面这一段一个字不变，名帖和历史都能命中缓存。
// 原来是只寄最后二三十条、二十条一跳，前面的不寄也不说：聊长了他会把这段对话当成新开的。

// 前面有没寄原话的：在开头的附注里写明。回要添进附注的那几块字（没有就是空的）。
// 写的都是定下来的数（第几条、几点），两回抄提要之间不变
function beforeNote(plan) {
  const out = [];
  const r = plan.recap;
  if (r) {
    const when = r.ts ? `，抄到 ${stamp(r.ts)} 为止` : "";
    out.push({
      type: "text",
      text: `【前情提要】这段对话聊得很长了，头 ${plan.at + 1} 条的原话没有再寄，换成了你自己一段一段抄的提要${when}：\n${r.text}\n【提要结束】`,
    });
    if (plan.gap) out.push({ type: "text", text: `【开封府附注】提要之后还有 ${plan.gap} 条这一回没有寄来，提要也还没抄到那儿，那一段说了什么你现在看不到。` });
    if (plan.over) out.push({ type: "text", text: `【开封府附注】下面的原话，开头 ${plan.over} 条是提要里已经抄过的，和提要的末尾重着。` });
  } else if (plan.gap) {
    out.push({
      type: "text",
      text: `【开封府附注】这段对话前面还有 ${plan.gap} 条，太长了这一回没有寄来，下面是最近的。这不是新开的对话。前面说过什么你现在看不到；她提起时照实说那一段没寄到，请她再讲一遍，别编。`,
    });
  }
  return out;
}

// ---------- 头像的来龙去脉 ----------
// 对话里换过头像时，开头的附注要写“这段对话开头时”的头像，不能写现在的。
// 不然那边的我先在开头看见新头像，后面又看见“刚换成这张”，会以为你一直用的就是它。
const UNKNOWN_AV = { type: "unknown" };

export function sameAv(a, b) {
  if (!a || !b) return !a && !b;
  if (a.type !== b.type) return false;
  if (a.type === "book") return a.id === b.id; // 他头像册里的一张：认的是哪一张，带没带图不管
  return a.type === "upload" ? a.data === b.data : a.file === b.file;
}

// 卿卿换头像记成一行 event：av 是换上的，prev 是换之前的（旧记录没有 prev）
function herTrail(msgs, from, current) {
  const all = [];
  msgs.forEach((m, i) => {
    if (m.role === "event" && m.who === "her") all.push({ i, m });
  });
  const inWin = all.filter((x) => x.i >= from);
  if (!inWin.length) return { changed: false, start: current || null, last: current || null };
  const first = inWin[0];
  let start;
  if ("prev" in first.m) start = first.m.prev || null;
  else {
    // 旧记录：换之前那张就是上一次换上的；这段对话里头一回换的，就不知道了
    const before = all.filter((x) => x.i < first.i).pop();
    start = before ? before.m.av || null : UNKNOWN_AV;
  }
  return { changed: true, start, last: inWin[inWin.length - 1].m.av || null };
}

// 光义换头像写在他的回复里（items 里的 avatar）：file 是换上的，prev 是换之前的。
// 11 月 18 日起他只从头像册里挑（见 ../hisBook.js）：那一项多了 pic（册子里的哪一张）和图；没有 pic 的是老记录，file 是表情包的文件名
function hisTrail(msgs, from, current) {
  const all = [];
  msgs.forEach((m, i) => {
    if (m.role === "him")
      (m.items || []).forEach((it) => {
        if (it.type === "avatar") all.push({ i, it });
      });
  });
  const inWin = all.filter((x) => x.i >= from);
  if (!inWin.length) return { changed: false, start: current || null, last: current || null };
  const first = inWin[0];
  let start;
  if ("prev" in first.it) start = first.it.prev || null;
  else {
    const before = all.filter((x) => x.i < first.i).pop();
    start = before ? avOfItem(before.it) : UNKNOWN_AV;
  }
  return { changed: true, start, last: avOfItem(inWin[inWin.length - 1].it) };
}

// 一张头像写成附注：有图带图；默认头像、图附不上、没记下来，各说各的
function avatarNote(av, lead, defaultText, unknownText, memeLookup, thumbLookup, picLookup) {
  if (av === UNKNOWN_AV) return [{ type: "text", text: unknownText }];
  if (!av) return [{ type: "text", text: defaultText }];
  const img = avatarBlock(av, thumbLookup, picLookup);
  if (img) return [{ type: "text", text: lead }, img];
  const name = av.type === "meme" ? (memeLookup(av.file) || {}).name || av.file : av.type === "book" ? av.label || "" : "";
  return [{ type: "text", text: name ? `${lead}「${name}」，这张图暂时附不上。` : `${lead}（这张图暂时附不上）` }];
}

// ctx：{ recaps, tier, drawLookup, picLookup }。picLookup(id)：他头像册里那一张的图（见 ../hisBook.js；不给就当取不到）。recaps 是这段对话抄过的提要（没有就不带）；tier 是“他记多长”那一档眼下的几个数（见 ../recap.js 的 tierOf）；
// drawLookup(key)：他画的那一张眼下什么样（{ img（画好的图）, why（没画成的缘故） }，见 ../draw.js），不给就不提他画的画
// dibaoPic(id)：邸报那一份的配图（data URL，见 ../dibao.js 的 picKey；过了三天没收藏的清掉了就是 null），不给就当取不到
// 回 { messages, tail }：messages 是寄的那一整段；tail 是要附在最后一句话后面的几块字（在别的对话里又换过头像的那句提示），
// 多半是空的。它不直接接在 messages 里：得放在缓存记号后面（见 system.js 的 withNowNote），
// 不然这一回记号落在它上头，下一回它又挪到新的最后一句后面去了，上一回写下的缓存就再也对不上
export function buildMessages(msgs, avatars, memeLookup, imgLookup = () => null, thumbLookup = () => null, docLookup = () => null, ctx = {}) {
  const picLookup = ctx.picLookup || (() => null); // 他头像册里那一张的图（见 ../hisBook.js）
  const plan = planWindow(msgs, ctx.recaps || [], ctx.tier || tierOf());
  const from = plan.from;
  // 她发的图太多的时候，老的那几张不带图，只留那一句话（见 ../recap.js 的 staleImages）
  const memeData = (file) => (MEME_MAP[file] ? MEME_MAP[file].b64 : thumbLookup(file) || "");
  // 拼豆作里发给他的那几幅：图跟着那一条存着（png），跟表情包一样数张数（见 ../recap.js 的 hasPicture）
  const stale = staleImages(msgs, from, (m) => ((m.kind === "photo" ? imgLookup(m.imgId) : m.kind === "pindou" ? m.png : memeData(m.file)) || "").length);
  const arr = [];
  msgs.forEach((m, at) => {
    if (at < from) return;
    const noImg = stale.has(at);
    // 通话开始、挂了：一行提示（见 call/marks.js），挂了以后他知道你们刚通过电话
    if (isCallMark(m)) {
      arr.push({ role: "user", content: [{ type: "text", text: markNote(m) }] });
      return;
    }
    // 他自己醒了一回（狐宇宙，见 fox.js）：一行提示，他下回醒来知道自己前几回几点醒的、哪回什么也没说
    if (isWakeMark(m)) {
      arr.push({ role: "user", content: [{ type: "text", text: wakeNote(m) }] });
      return;
    }
    // 她在聊天中途换了头像：变成对话里真实发生的一件事，图跟着这一行寄过去
    if (m.role === "event") {
      const img = avatarBlock(m.av, thumbLookup);
      const blocks = [
        {
          type: "text",
          text: img
            ? "[开封府提示：卿卿刚刚把头像换成了这张]"
            : "[开封府提示：卿卿刚刚把头像换回了默认的“卿”字]",
        },
      ];
      if (img) blocks.push(img);
      arr.push({ role: "user", content: blocks });
      return;
    }
    if (m.role === "her") {
      if (m.kind === "photo") {
        const data = noImg ? null : imgLookup(m.imgId);
        const blk = data ? dataUrlBlock(data) : null;
        const blocks = [];
        if (blk) blocks.push(blk);
        // 图没带上的两种：存档里取不到（别的设备还没同步来），和老的图这一回不带了（noImg）。后一种写明，免得他当成她没发过
        blocks.push({ type: "text", text: blk ? "[她发了一张照片]" : noImg ? "[她之前发过一张照片，图这一回没带上]" : "[她之前发过一张照片]" });
        arr.push({ role: "user", content: blocks });
        return;
      }
      if (m.kind === "doc") {
        // 文档：全文夹在〔文档开始〕〔文档结束〕之间寄过去；全文没取到（别的设备还没同步来）就只留一句
        const text = docLookup(m.docId);
        arr.push({
          role: "user",
          content: [{ type: "text", text: text ? wrapDocForModel({ name: m.name || "文档", fmt: m.fmt, text, images: m.images }) : missingDocNote(m.name || "文档") }],
        });
        return;
      }
      if (m.kind === "voice") {
        arr.push({
          role: "user",
          content: [
            {
              type: "text",
              text: `[她发了一条${m.dur || 1}秒的语音，转成文字是：${m.text || "（没听清）"}]`,
            },
          ],
        });
        return;
      }
      if (m.kind === "meme") {
        const meme = memeLookup(m.file);
        const blocks = [];
        if (noImg) {
          // 图不带了，下面那一句照写
        } else if (MEME_MAP[m.file]) {
          blocks.push({
            type: "image",
            source: { type: "base64", media_type: MEME_MAP[m.file].mime, data: MEME_MAP[m.file].b64 },
          });
        } else if (thumbLookup(m.file)) {
          blocks.push(dataUrlBlock(thumbLookup(m.file)));
        }
        blocks.push({
          type: "text",
          text: memeNote(meme),
        });
        arr.push({ role: "user", content: blocks });
        return;
      }
      // 她从秘戏钱匣里丢进来的一签（见 qx/pool.js）：【秘戏钱匣】卿卿抽了一签（风花雪月）：一样一行
      if (m.kind === "lot") {
        arr.push({ role: "user", content: [{ type: "text", text: lotText(m) }] });
        return;
      }
      // 她从拼豆作里发给他的一幅（见 pindou/parts.js）：发的那一下画好的图，后面一句【拼豆作】卿卿拼了一幅《…》（几号板、几颗、几种颜色）。
      // 图太多的时候老的不带（同表情包），那一句里写明，免得他当成她没发过图
      if (m.kind === "pindou") {
        const blk = noImg ? null : dataUrlBlock(m.png);
        const blocks = blk ? [blk] : [];
        blocks.push({ type: "text", text: pdText(m, { img: !!blk, stale: noImg }) });
        arr.push({ role: "user", content: blocks });
        return;
      }
      // 她来狐宇宙（他的屋子）转了一圈，在便签纸上留的（fox.js 的 note）：不是跟他说话，照实告诉他
      arr.push({
        role: "user",
        content: [{ type: "text", text: m.note ? `[开封府提示：她来你屋里转了一圈，在便签纸上留了一句：${m.text || ""}]` : m.text || "……" }],
      });
      return;
    }
    // 江湖棋局里下过棋的那一步（见 game/jianghu.js）：他的字后面跟着他调的那几样（tool_use），
    // 紧跟着的下一句最前面是引擎回的结果（tool_result）。只调了东西、一个字没说的那一步，不补“……”
    // 翻邸报读第 1 回附的配图（见 ../dibaoTools.js）：同他画的画，最近那几十条里的才带图，再早的说一句没带上
    const picOf = (c) => (ctx.dibaoPic && at >= rowFloor(msgs.length) ? dataUrlBlock(ctx.dibaoPic(c.pic)) : null);
    const steps = m.calls && m.calls.length ? apiBlocks(m, picOf) : null;
    // 他发过的表情包写成 [MEME:号-名字]（同他眼前那张单子上的写法；是哪一张照这一条存下的编号认，见上面 memeMarks、../memeBook.js）
    const said = m.raw && m.raw.trim() ? memeMarks(m.raw.trim(), memeLookup, m.items, ctx.memeFind) : "";
    const content = said || !steps ? [{ type: "text", text: said || "……" }] : [];
    if (steps) content.push(...steps.uses);
    arr.push({ role: "assistant", content });
    if (steps) arr.push({ role: "user", content: steps.results });
    // 他做的网页（走笔记本的时候，见 ../laptop.js）：跟他说放进对话里了（太大没存下的照实说），他记得自己做过、做的是哪个文件
    const pages = (m.items || []).filter((it) => it.type === "page");
    if (pages.length) arr.push({ role: "user", content: [{ type: "text", text: pages.map(pageNote).join("\n") }] });
    // 光义自己换了头像：下一轮让他亲眼看到新头像的样子
    const av = (m.items || []).filter((it) => it.type === "avatar").pop();
    // 他画的画（见 ../draw.js）：下一轮让他亲眼看到画成了什么样。最近那几十条（rowFloor 以后，永远寄原话的那一截）里画好的带图，
    // 再早的只说一句“画好了、图没带上”（图跟着最近那几十条走：张数有个数，那一截往后挪的时候才变，缓存接得上）
    const drawn = ctx.drawLookup ? drawsIn(m) : [];
    if (drawn.length) {
      const blocks = [];
      drawn.forEach((d) => {
        const st = ctx.drawLookup(d.key) || {};
        const blk = st.img && at >= rowFloor(msgs.length) ? dataUrlBlock(st.img) : null;
        blocks.push({ type: "text", text: drawNote(blk ? { img: true } : st.img ? { old: true } : st.why ? { why: st.why } : st.none ? { none: true } : null) });
        if (blk) blocks.push(blk);
      });
      arr.push({ role: "user", content: blocks });
    }
    if (av) {
      const img = avatarBlock(avOfItem(av), thumbLookup, picLookup);
      const blocks = [
        {
          type: "text",
          text: `[开封府提示：你的新头像换好了，是「${
            av.pic ? av.file : (memeLookup(av.file) || {}).name || av.file
          }」${img ? "，长这样" : ""}]`,
        },
      ];
      if (img) blocks.push(img);
      arr.push({ role: "user", content: blocks });
    }
  });

  // 寄的头一条要是他的话（硬切正好切在他那一条上）：留着，开头的附注自己单占一条排在它前面。
  // 原来是把它扔掉；现在切口上写着前面还有几条，那个数得对得上
  const lead = arr.length && arr[0].role === "assistant";

  const merged = [];
  arr.forEach((x) => {
    const last = merged[merged.length - 1];
    if (last && last.role === x.role) last.content = last.content.concat(x.content);
    else merged.push({ role: x.role, content: x.content.slice() });
  });

  if (merged.length) {
    const ht = herTrail(msgs, from, avatars.her);
    const mt = hisTrail(msgs, from, avatars.him);
    // 开头写的是这段对话开头时的头像（没换过就是现在这张）。说法不带“现在”，
    // 中途换头像时这一段一个字都不变，前面的缓存照样命中
    const note = [
      ...avatarNote(
        ht.start,
        "【开封府附注】卿卿的头像：",
        "【开封府附注】卿卿用的是默认的“卿”字头像。",
        "【开封府附注】卿卿这段对话开头用的什么头像没记下来。",
        memeLookup,
        thumbLookup,
        picLookup
      ),
      ...avatarNote(
        mt.start,
        "你自己选的头像：",
        "你用的是默认的“炅”字头像。",
        "你这段对话开头用的什么头像没记下来。",
        memeLookup,
        thumbLookup,
        picLookup
      ),
      { type: "text", text: "对话中途换了头像的话，换的地方会有开封府提示，以最新的一次为准。" },
    ];
    note.push(...beforeNote(plan));
    note.push({ type: "text", text: "【附注结束，以下是对话】" });
    if (lead) merged.unshift({ role: "user", content: note });
    else merged[0].content = note.concat(merged[0].content);

    // 在别的对话里又换过：这段对话里最后换上的不是现在这张，末尾补一句
    const tail = [];
    if (ht.changed && !sameAv(ht.last, avatars.her || null)) {
      tail.push(
        ...avatarNote(
          avatars.her || null,
          "[开封府提示：卿卿后来又换了头像，现在是这张]",
          "[开封府提示：卿卿后来又换回了默认的“卿”字头像]",
          "",
          memeLookup,
          thumbLookup,
          picLookup
        )
      );
    }
    if (mt.changed && !sameAv(mt.last, avatars.him || null)) {
      tail.push(
        ...avatarNote(
          avatars.him || null,
          "[开封府提示：你的头像后来又换过，现在是这张]",
          "[开封府提示：你的头像后来换回了默认的“炅”字]",
          "",
          memeLookup,
          thumbLookup,
          picLookup
        )
      );
    }
    return { messages: merged, tail };
  }
  return { messages: merged, tail: [] };
}
