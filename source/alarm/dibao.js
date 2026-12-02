// =====================================================
// 邸报：出门打捞的那一回（见 src/dibao.js 开头的说明；她 2026 年 11 月 30 日定的）。
// 闹钟自己去取网页（不借她的浏览器、不花 Tavily 的点数），把取回来的字交给小模型挑一篇、整篇译成中文；
// 小模型手里没有工具，它回的话只照 src/dibao.js 那几行格式认，去哪个网址只从闹钟自己抽的链接单子里按号取。
//
// 一回：先清过期的 → 照路书挑几站依次去敲 → 每站：取那一页、抽链接、叫小模型挑一篇 → 取那一篇、抽字抽图 →
//       头一段连题图交给小模型：是不是文章、起中文标题、图是不是这篇自己的配图、把这一段译出来 → 后面几段接着译 → 存。
//       捞够 DAILY_MAX 份就回家。取不到的、空手的站跳过，不算数。
// 一篇分段译：问那一头最多等一百五十秒，整篇一口气译不完（CHUNK 一段）。后面哪一段没译成，前面的照样留着，记 cut。
// =====================================================
import { newId } from "../src/util.js";
import { costOf, usageKey } from "../src/models.js";
import {
  CHUNK_JOIN, plainText, DIBAO_KEY, DIBAO_ITEM, itemKey, picKey, textKey, origKey, langOf, PAGE_TEXT_MAX, BODY_MIN, splitChunks, HEAD_SYSTEM, headUser, NEXT_SYSTEM, nextUser, parseHead, parseNext, DAILY_MAX, STOPS_MAX, dayOf, readIndex, packIndex, readItem, packItem, expired, prune, dueNow, pickStops, seenUrls,
  safeUrl, normUrl, pageMeta, articleText, pageLinks, scopeLinks, imageInfo, picOk, PIC_RAW_MAX, PICK_SYSTEM, pickUser, parsePick,
} from "../src/dibao.js";
import { ROAD } from "../src/dibaoRoad.js";

export const SMALL_MODEL = "claude-haiku-5-5"; // 出门的那个小模型（她 11 月 30 日问用哪个，定的先用 Haiku 5.5 跑几天看；想换就改设置里的 dibaoModel，比如 claude-sonnet-5-5）
const PAGE_MAX = 3 * 1024 * 1024; // 一页最多读这么多
const PIC_FETCH_MAX = 4 * 1024 * 1024;
const PAGE_WAIT = 25000;
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const FATAL = new Set(["badlogin", "secret", "store"]);

// 取一页：只认 http(s)、公网上的；跟着跳转，跳到的地方也得是；只要网页。回 { url（跳完以后的）, html }
async function readBody(res, max) {
  const reader = res.body && res.body.getReader ? res.body.getReader() : null;
  if (!reader) return new Uint8Array(await res.arrayBuffer()).subarray(0, max);
  const chunks = [];
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    n += value.length;
    if (n > max) {
      try {
        await reader.cancel();
      } catch (e) {}
      break;
    }
  }
  const out = new Uint8Array(Math.min(n, max));
  let at = 0;
  for (const c of chunks) {
    if (at >= out.length) break;
    out.set(c.subarray(0, out.length - at), at);
    at += c.length;
  }
  return out;
}
export async function netGet(url, { kind = "page", fetchImpl = fetch } = {}) {
  let cur = safeUrl(url);
  if (!cur) throw Object.assign(new Error("这个网址不去"), { code: "url" });
  for (let hop = 0; hop < 6; hop++) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), PAGE_WAIT);
    let res;
    try {
      res = await fetchImpl(cur, {
        redirect: "manual",
        signal: ctl.signal,
        headers: { "User-Agent": UA, Accept: kind === "pic" ? "image/avif,image/webp,image/*,*/*;q=0.5" : "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5", "Accept-Language": "en,zh;q=0.8" },
      });
      if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
        let next = "";
        try {
          next = safeUrl(new URL(res.headers.get("location"), cur).href);
        } catch (e) {}
        if (!next) throw Object.assign(new Error("跳到了不去的地方"), { code: "url" });
        cur = next;
        continue;
      }
      if (!res.ok) throw Object.assign(new Error("那边回了 " + res.status), { code: "http" });
      const type = (res.headers.get("content-type") || "").toLowerCase();
      if (kind === "pic") {
        const bytes = await readBody(res, PIC_FETCH_MAX + 1);
        return { url: cur, bytes, type };
      }
      if (type && !/html|xml|text\/plain/.test(type)) throw Object.assign(new Error("不是网页（" + type.split(";")[0] + "）"), { code: "type" });
      const bytes = await readBody(res, PAGE_MAX);
      const cs = /charset=([\w-]+)/.exec(type);
      let html;
      try {
        html = new TextDecoder(cs ? cs[1] : "utf-8").decode(bytes);
      } catch (e) {
        html = new TextDecoder("utf-8").decode(bytes);
      }
      // 网页自己在 <meta> 里写了别的编码（老一点的中文站）：照它的再解一遍
      const mc = !cs && /<meta[^>]+charset=["']?\s*([\w-]+)/i.exec(html.slice(0, 3000));
      if (mc && !/^utf-?8$/i.test(mc[1])) {
        try {
          html = new TextDecoder(mc[1]).decode(bytes);
        } catch (e) {}
      }
      return { url: cur, html };
    } finally {
      clearTimeout(timer);
    }
  }
  throw Object.assign(new Error("跳来跳去没个完"), { code: "url" });
}

const b64 = (bytes) => Buffer.from(bytes).toString("base64");

// 出一回门。回 { ran, why, items, notes, cost, asks }：
//   ran 是 false 的时候 why 说为什么没出（"early"、"done"、"wait"、"spent"）；force 是手敲的那一回（不看钟点、不看今天出过没有，捞到的添在今天的后面，满了三份就不捞）
// get 是取网页的那一手（测试里换成假的）；ask 是问小模型的那一手
// dry 是试着玩的那一回（node kfs-alarm.mjs dibao try）：照样出门、照样问小模型，可什么都不存、不算今天的、不记去过哪儿，只把捞到的印出来（调那两段话的时候用）
export async function runDibao({ store, cloud, settings = {}, now = Date.now(), log = () => {}, force = false, dry = false, get = netGet, road = ROAD }) {
  let ix = readIndex(await store.get(DIBAO_KEY));
  const today = dayOf(now);
  const why = dueNow(ix, now);
  const have = (ix.days[today] && ix.days[today].ids) || [];
  if (!force && !dry && why) return { ran: false, why, items: [], notes: [] };
  if (!dry && have.length >= DAILY_MAX) return { ran: false, why: "done", items: [], notes: [] };

  // 先清过期的：单子里过了三天的那几天去掉；那几天的、还有散在外头的，没收藏的连图一起删
  const pr = prune(ix, today);
  ix = pr.index;
  let cleared = 0;
  for (const key of dry ? [] : store.keys(DIBAO_ITEM)) {
    const id = key.slice(DIBAO_ITEM.length);
    const it = readItem(await store.get(key));
    const listed = Object.values(ix.days).some((d) => d.ids.includes(id));
    if (it && (it.keep || listed)) continue;
    if (it && !expired(it, today)) continue;
    await store.del(key);
    if (store.has(picKey(id))) await store.del(picKey(id));
    if (store.has(textKey(id))) await store.del(textKey(id));
    if (store.has(origKey(id))) await store.del(origKey(id));
    cleared++;
  }
  if (cleared) log(`邸报：清了 ${cleared} 份过了三天、没收藏的`);

  const model = settings.dibaoModel || SMALL_MODEL;
  let cost = 0;
  let asks = 0;
  let cc = 0;
  const ask = async (system, content) => {
    // 上限放宽：新的小模型会先想一阵再写，想的那些字也算在里头（同 src/models.js 的 thinksFirst 那一说）
    const body = { model, max_tokens: 8000, system: [{ type: "text", text: system }], messages: [{ role: "user", content }] };
    asks++;
    let data;
    if (settings.route === "laptop") {
      // 传话拨到了笔记本：同他自己醒的那几回，走这台电脑上的 Claude Code；走不了这一回就不出门（不改走 API）
      if (!cloud.laptop) throw Object.assign(new Error("传话拨到了笔记本，可这台电脑上的门没开（node kfs-alarm.mjs door）"), { code: "laptop" });
      data = await cloud.laptop(body);
      cc++;
    } else {
      data = await cloud.callClaude(body);
      const c = data && data.usage ? costOf(data.model || model, data.usage) : null;
      if (c != null) cost += c;
    }
    return ((data && data.content) || []).filter((b) => b.type === "text").map((b) => b.text).join("\n");
  };

  const rec = ix.days[today] || { at: 0, ids: [], tries: 0, last: 0 };
  const stops = pickStops(ix, today, dry ? 1000 + (Math.floor(now / 60000) % 100000) : rec.tries, road, STOPS_MAX);
  const seen = seenUrls(ix);
  const items = [];
  const notes = [];
  const room = dry ? DAILY_MAX : DAILY_MAX - have.length;
  let stopErr = null;
  for (const stop of stops) {
    if (items.length >= room) break;
    const note = (s) => notes.push(`${stop.name}：${s}`);
    try {
      // 从这一页上挑一篇、读、写。那一篇要是个栏目页（里面还是一堆链接），再往里走一层，只走一层
      let page = await get(stop.url);
      let done = false;
      for (let depth = 0; depth < 2 && !done; depth++) {
        // 只在这一站自己那一块里挑（见 src/dibao.js 的 scopeLinks）；往里走一层也照这一站的那一块
        const links = scopeLinks(pageLinks(page.html, page.url).filter((l) => !seen.has(normUrl(l.url))), stop.url);
        let link = null;
        let art = null;
        // 这一站本身是不是一篇：路书上“专题”那一类多半是；链接没几条的也是。先读它自己
        const self = { url: page.url, text: stop.name };
        const selfOk = !depth && !seen.has(normUrl(page.url));
        // （“专题”写在路书的 kind 上，比如“官方建筑专题”；原来比的是 cat，从来没对上过，12 月 2 日改的）
        if (selfOk && (/专题/.test(stop.kind || "") || links.length < 4)) {
          link = self;
          art = page;
        } else if (links.length >= 4) {
          const i = parsePick(await ask(PICK_SYSTEM, [{ type: "text", text: pickUser(stop, links) }]), links.length);
          if (i >= 0) {
            link = links[i];
            art = await get(link.url);
          } else if (selfOk && Array.from(articleText(page.html, 1300)).length >= 1200) {
            // 链接里没挑中哪篇，可这一页自己字不少：多半它自己就是一篇（路书上直接给了文章网址的那种），读它
            link = self;
            art = page;
          } else {
            note(depth ? "往里走了一层，还是没挑中哪篇" : "这一页上没挑中哪篇");
            break;
          }
        } else {
          note(depth ? "往里走了一层，没有可看的" : "去过了，这一页上也没有别的可看");
          break;
        }
        seen.add(normUrl(art.url));
        ix.seen.push({ u: art.url, s: stop.url, d: today });
        const full = articleText(art.html, PAGE_TEXT_MAX + 1);
        if (Array.from(full).length < 600) {
          note("取回来的字太少（多半是要跑脚本才出内容的页）");
          break;
        }
        // 太长的只译前面（记 cut）；切成几段，一段一段交给小模型
        let cut = Array.from(full).length > PAGE_TEXT_MAX;
        const parts = splitChunks(cut ? Array.from(full).slice(0, PAGE_TEXT_MAX).join("") : full);
        const meta = pageMeta(art.html, art.url);
        // 题图：先取下来量一量，像样的才交给小模型看。没配上的记一句为什么（手敲试的时候印给她看）
        let pic = null;
        let picWhy = "这一页没写题图";
        const picUrl = meta.og || meta.first;
        if (picUrl) {
          try {
            const got = await get(picUrl, { kind: "pic" });
            const info = imageInfo(got.bytes);
            if (picOk(info, got.bytes.length)) pic = { mime: info.mime, data: b64(got.bytes) };
            else picWhy = !info ? "题图认不出是哪种图" : got.bytes.length > PIC_RAW_MAX ? `题图太大（${Math.round(got.bytes.length / 1024)}K）` : `题图太小或者是细长条（${info.w}×${info.h}）`;
          } catch (e) {
            picWhy = "题图没取到（" + String((e && e.message) || e).slice(0, 40) + "）";
          }
        }
        const content = [{ type: "text", text: headUser(stop, link, meta.title, parts[0], parts.length) }];
        if (pic) content.push({ type: "image", source: { type: "base64", media_type: pic.mime, data: pic.data } });
        let head;
        try {
          head = parseHead(await ask(HEAD_SYSTEM, content));
        } catch (e) {
          if (!pic || FATAL.has(e.code) || e.code === "laptop" || e.code === "unreachable" || e.code === "auth") throw e;
          // 带着图问没成（那一头不收这张图）：不带图再问一回，这一份就不配图
          pic = null;
          picWhy = "带着图问小模型没成";
          head = parseHead(await ask(HEAD_SYSTEM, [content[0]]));
        }
        if (!head) {
          note("小模型没照格式写");
          break;
        }
        if (head.skip) {
          // 挑中的是个栏目页：从它上面再挑一回（只多走这一层）
          if (!depth && scopeLinks(pageLinks(art.html, art.url).filter((l) => !seen.has(normUrl(l.url))), stop.url).length >= 4) {
            note("挑中的不是文章（" + head.skip + "），往里再走一层");
            page = art;
            continue;
          }
          note("不是文章（" + head.skip + "）");
          break;
        }
        // 后面几段接着译。哪一段没译成：前面的留着，到这儿为止（那一头整个不通的照旧往外抛，这一站算没去成）
        const bodies = [head.body];
        for (let k = 1; k < parts.length; k++) {
          let more = "";
          try {
            more = parseNext(await ask(NEXT_SYSTEM, [{ type: "text", text: nextUser(head.title, k + 1, parts.length, parts[k]) }]));
          } catch (e) {
            if (FATAL.has(e.code) || e.code === "laptop" || e.code === "unreachable" || e.code === "auth") throw e;
          }
          if (!more) {
            cut = true;
            break;
          }
          bodies.push(more);
        }
        // 一段一段译的，段和段之间夹一个分页符（\f，原文那边在同样的地方夹）：她在界面上译文、原文换着看的时候，照它对到同一处（见 src/dibao.js 的 CHUNK_MARK）
        const text = bodies.join(CHUNK_JOIN);
        const n = Array.from(plainText(text)).length;
        if (n < BODY_MIN) {
          note("译出来的字太少，不算一篇");
          break;
        }
        const id = newId();
        // 原文留一份（译了几段留几段），界面上切着看用；原文本来就是中文的，译文就是它，不另存
        const lang = langOf(full);
        const orig = lang === "zh" ? "" : parts.slice(0, bodies.length).join(CHUNK_JOIN);
        const withPic = !!(pic && head.pic);
        if (pic && !head.pic) picWhy = "小模型看了说不是这篇的配图";
        const item = { id, day: today, at: Date.now(), title: head.title, site: stop.name, org: stop.org, cat: stop.cat, url: art.url, pic: withPic ? "raw" : 0, n, ...(cut ? { cut: true } : {}), ...(withPic && head.cap ? { cap: head.cap } : {}), ...(head.by ? { by: head.by } : {}), lang };
        if (!dry) {
          if (withPic) await store.set(picKey(id), `data:${pic.mime};base64,${pic.data}`);
          await store.set(textKey(id), text);
          if (orig) await store.set(origKey(id), orig);
          await store.set(itemKey(id), packItem(item));
        }
        items.push({ ...item, body: plainText(text), origN: orig ? Array.from(plainText(orig)).length : 0 });
        note(`捞到一份《${item.title}》，译了 ${n} 个字${parts.length > 1 ? `（分 ${bodies.length} 段${cut ? "，没译完" : ""}）` : ""}${withPic ? "，有图" : `，没配图：${picWhy}`}`);
        done = true;
      }
    } catch (e) {
      if (FATAL.has(e.code)) throw e;
      note("没去成（" + String((e && e.message) || e).slice(0, 80) + "）");
      // 问小模型的那一头整个不通：后面几站也不用去了
      if (e.code === "laptop" || e.code === "unreachable" || e.code === "auth" || e.code === "api") {
        stopErr = e;
        break;
      }
    }
  }

  if (!dry) {
    ix.days[today] = { at: rec.at || now, ids: have.concat(items.map((x) => x.id)), tries: rec.tries + 1, last: now };
    await store.set(DIBAO_KEY, packIndex(ix));
  }
  // 用量：花了钱的记进这个月的账（同他自己醒的那几回）；走笔记本的另记几回
  if (cost > 0 || cc > 0) {
    try {
      const key = usageKey(new Date(now));
      let was = null;
      try {
        was = JSON.parse((await store.get(key)) || "null");
      } catch (e) {}
      const base = was && was.month === key ? was : { month: key, cost: 0, replies: 0 };
      await store.set(key, JSON.stringify({ ...base, ...(cost > 0 ? { cost: base.cost + cost } : {}), ...(cc ? { cc: (base.cc || 0) + cc } : {}) }));
    } catch (e) {
      if (FATAL.has(e.code)) throw e;
    }
  }
  log(`邸报：${dry ? "试着" : ""}出了一回门，敲了 ${notes.length} 站，捞回 ${items.length} 份${cost > 0 ? `，花了 $${cost.toFixed(4)}` : ""}${stopErr ? "（问小模型的那一头不通，提前回来了）" : ""}`);
  return { ran: true, why: "", dry, items, notes, cost, asks, err: stopErr ? String(stopErr.message || stopErr) : "" };
}

// 手敲的那一回印给她看的
export function dibaoReport(r) {
  if (!r.ran) return { early: "还没到早上八点。", done: "今天的三份已经捞齐了。", wait: "刚出过一回门没捞着，过一个钟头再去。", spent: "今天出了三回门都空手，明天再去。" }[r.why] || "这一回没出门。";
  const lines = [`${r.dry ? "试着出了一回门（什么都没存）" : "出了一回门"}：捞回 ${r.items.length} 份，问了小模型 ${r.asks} 回${r.cost > 0 ? `，花了 $${r.cost.toFixed(4)}` : ""}。`];
  for (const n of r.notes) lines.push("  · " + n);
  // 印给她看的只有开头一小段（看看译得怎么样）；整篇存在存档里，等界面接上了在邸报里读
  for (const it of r.items) {
    const head = Array.from(it.body || it.gist || "");
    lines.push("", `【${it.cat}】${it.title}`, `  ${it.site}（${it.org}）${it.by ? `　作者：${it.by}` : ""}`, `  ${it.url}`, `  一共 ${it.n || head.length} 个字${it.cut ? "（原文太长或者后面没译成，只译了前面）" : ""}，${it.pic ? `配了图${it.cap ? `（图注：${it.cap}）` : ""}` : "没配图"}${it.lang === "zh" ? "，原文就是中文" : it.origN ? `，原文留了 ${it.origN} 个字` : "，原文没留下"}。开头：`, "  " + head.slice(0, 280).join("").replace(/\n+/g, "\n  ") + (head.length > 280 ? "……" : ""));
  }
  if (r.err) lines.push("", "问小模型的那一头不通：" + r.err);
  return lines.join("\n");
}
