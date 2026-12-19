// =====================================================
// 手机这头：对话拆成小段存，接在 store.js 底下（规矩在 chatSegs.js，见那边开头）。
// 上头照旧 store.get / peek / set / del / keys("kfs2:chat:…")，拿到的、交下来的照旧是整段的字；
// 这里把它翻成底下那一排小段（kfs2:cseg:…），或者照旧的那一整行。
//
// base 是同步引擎（engine.js）：get、keys 是现成的（都在内存里），set、del 记下来过一会儿推。
// =====================================================

import { CHAT_PREFIX, SEG_PREFIX, SEGS_FLAG, isChatKey, isSegKey, chatOfKey, chatKeyOf, segPrefixOf, parseSegKey, logicalKeys, segsOn, segsBack, viewOf, planSave } from "./chatSegs.js";

export function segLayer(base) {
  // 拼好的整段留着：底下哪一段都没变（同一串字），就不重拼。上头翻一段对话常常连着取好几回
  const views = new Map(); // 对话 → { texts, legacy, view }

  // 这段对话眼下的小段，照段号从小到大
  const segsOf = (chat) =>
    base
      .keys(segPrefixOf(chat))
      .map((k) => ({ key: k, p: parseSegKey(k) }))
      .filter((x) => x.p && x.p.chat === chat)
      .sort((a, b) => a.p.no - b.p.no)
      .map((x) => ({ no: x.p.no, key: x.key, text: base.get(x.key) }));

  const on = () => segsOn(base.get(SEGS_FLAG));
  const back = () => segsBack(base.get(SEGS_FLAG));

  function getChat(key) {
    const chat = chatOfKey(key);
    const segs = segsOf(chat);
    const legacy = base.get(key);
    if (!segs.length) {
      views.delete(chat);
      return legacy;
    }
    const texts = segs.map((s) => s.text);
    const c = views.get(chat);
    if (c && c.legacy === legacy && c.texts.length === texts.length && c.texts.every((t, i) => t === texts[i])) return c.view;
    const view = viewOf(texts, legacy);
    views.set(chat, { texts, legacy, view });
    return view;
  }

  async function setChat(key, value) {
    const chat = chatOfKey(key);
    const text = typeof value === "string" ? value : String(value);
    const legacy = base.get(key);
    const plan = planSave(chat, text, segsOf(chat), { on: on(), back: back(), legacyText: legacy });
    if (!plan) return base.set(key, text);
    let ok = true;
    for (const [k, t] of plan.sets) if ((await base.set(k, t)) === false) ok = false;
    for (const k of plan.dels) await base.del(k);
    return ok;
  }

  async function delChat(key) {
    const chat = chatOfKey(key);
    const segs = segsOf(chat);
    views.delete(chat);
    if (!segs.length || base.get(key) != null) await base.del(key);
    for (const s of segs) await base.del(s.key);
  }

  // 上头照前缀问“有哪些”：小段不往上露；存成小段的对话照 kfs2:chat:<对话> 露一回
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

  return {
    get: (key) => (isChatKey(key) ? getChat(key) : base.get(key)),
    set: (key, value) => (isChatKey(key) ? setChat(key, value) : base.set(key, value)),
    del: (key) => (isChatKey(key) ? delChat(key) : base.del(key)),
    keys,
    // 别的设备改了哪几样（引擎报上来的钥匙名）：小段翻回它那段对话
    changed: (list) => logicalKeys(list),
    // 整份存档（导出备份用）：对话照整段给，小段和开关不往外带——备份里的样子跟原来一样，哪一版都读得了
    exportAll() {
      const data = {};
      const raw = base.exportAll();
      for (const k of Object.keys(raw)) if (!isSegKey(k) && k !== SEGS_FLAG) data[k] = raw[k];
      for (const k of keys(CHAT_PREFIX)) {
        const v = getChat(k);
        if (v != null) data[k] = v;
      }
      return data;
    },
  };
}
