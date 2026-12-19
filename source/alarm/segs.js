// =====================================================
// 闹钟这头：对话拆成小段存，包在闹钟的存档（store.js）外头（规矩在 ../src/chatSegs.js，见那边开头）。
// 里头（wake.js、main.js……）照旧只认 kfs2:chat:<对话>，拿到的、交下来的照旧是整段的字；
// 这里把它翻成底下那一排小段（kfs2:cseg:…），或者照旧的那一整行。
//
// 跟手机那头（src/segStore.js）不一样的只是存档的脾气：这里取东西要等（大的现从磁盘上解）、
// 写一样推一样、推不上去就抛错；有、却读不出来的也抛错，不当它没有（见 store.js 开头）。
// =====================================================

import { CHAT_PREFIX, SEG_PREFIX, SEGS_FLAG, isChatKey, isSegKey, chatOfKey, chatKeyOf, segPrefixOf, parseSegKey, logicalKeys, segsOn, viewOf, planSave } from "../src/chatSegs.js";

export function withChatSegs(base) {
  // 这段对话眼下的小段（只有钥匙名和段号），照段号从小到大
  const segKeysOf = (chat) =>
    base
      .keys(segPrefixOf(chat))
      .map((k) => ({ key: k, p: parseSegKey(k) }))
      .filter((x) => x.p && x.p.chat === chat)
      .sort((a, b) => a.p.no - b.p.no)
      .map((x) => ({ no: x.p.no, key: x.key }));

  // 连字一起取。有一段读不出来就抛错（base.get 抛的）；钥匙名在、取到的却是空（不该有），也照读不出来算
  async function segsOf(chat) {
    const out = [];
    for (const s of segKeysOf(chat)) {
      const text = await base.get(s.key);
      if (typeof text !== "string") throw Object.assign(new Error("存档里有这一段对话，可有一段读不出来"), { code: "store" });
      out.push({ ...s, text });
    }
    return out;
  }

  const on = async () => segsOn(await base.get(SEGS_FLAG));
  const legacyOf = async (key) => (base.has(key) ? base.get(key) : null);

  async function getChat(key) {
    const chat = chatOfKey(key);
    const segs = await segsOf(chat);
    const legacy = await legacyOf(key);
    if (!segs.length) return legacy;
    return viewOf(segs.map((s) => s.text), legacy);
  }

  // 同步取：每一段都在内存里（不大）才给，不然回 null（同 base.peek 的脾气）
  function peekChat(key) {
    const chat = chatOfKey(key);
    const list = segKeysOf(chat);
    if (!list.length) return base.peek(key);
    const texts = list.map((s) => base.peek(s.key));
    if (texts.some((t) => typeof t !== "string")) return null;
    if (base.has(key)) {
      const legacy = base.peek(key);
      if (typeof legacy !== "string") return null;
      return viewOf(texts, legacy);
    }
    return viewOf(texts, null);
  }

  async function setChat(key, value) {
    const chat = chatOfKey(key);
    const text = typeof value === "string" ? value : String(value);
    const plan = planSave(chat, text, await segsOf(chat), { on: await on(), legacyText: await legacyOf(key) });
    if (!plan) return base.set(key, text);
    for (const [k, t] of plan.sets) await base.set(k, t);
    for (const k of plan.dels) await base.del(k);
    return true;
  }

  async function delChat(key) {
    const list = segKeysOf(chatOfKey(key));
    if (!list.length || base.has(key)) await base.del(key);
    for (const s of list) await base.del(s.key);
    return true;
  }

  const hasChat = (key) => base.has(key) || segKeysOf(chatOfKey(key)).length > 0;

  function keys(prefix = "") {
    const out = base.keys(prefix).filter((k) => !isSegKey(k));
    if (!(CHAT_PREFIX.startsWith(prefix) || prefix.startsWith(CHAT_PREFIX))) return out;
    const seen = new Set(out);
    for (const k of base.keys(SEG_PREFIX)) {
      const p = parseSegKey(k);
      if (!p) continue;
      const ck = chatKeyOf(p.chat);
      if (!ck.startsWith(prefix) || seen.has(ck)) continue;
      seen.add(ck);
      out.push(ck);
    }
    return out;
  }

  // 这段对话眼下在云端是哪一串密文（main.js 拿它的指纹认“还是不是闹钟自己写的那一份”）：
  // 存成小段的，把每一段的密文照次序接起来；哪一段变了、多了、少了，指纹都跟着变
  async function sealedOfChat(key) {
    const list = segKeysOf(chatOfKey(key));
    if (!list.length) return base.sealedOfKey(key);
    const parts = [];
    for (const s of list) parts.push(await base.sealedOfKey(s.key));
    if (base.has(key)) parts.push(await base.sealedOfKey(key));
    return parts.join("|");
  }

  return {
    ...base,
    get: (k) => (isChatKey(k) ? getChat(k) : base.get(k)),
    peek: (k) => (isChatKey(k) ? peekChat(k) : base.peek(k)),
    set: (k, v) => (isChatKey(k) ? setChat(k, v) : base.set(k, v)),
    del: (k) => (isChatKey(k) ? delChat(k) : base.del(k)),
    has: (k) => (isChatKey(k) ? hasChat(k) : base.has(k)),
    keys,
    sealedOfKey: (k) => (isChatKey(k) ? sealedOfChat(k) : base.sealedOfKey(k)),
    // 往下拉：回这一回变了的那几样，小段翻回它那段对话
    pull: async (onPage) => logicalKeys(await base.pull(onPage)),
  };
}
