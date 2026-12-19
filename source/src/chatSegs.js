// =====================================================
// 对话拆成小段存（2026 年 12 月）
//
// 原来一段对话存成一行（kfs2:chat:<对话>，整段消息的 JSON）：说一句，整段重新封、重新传一遍。
// 对话聊长了一行能到十兆，每一句都搬十兆：云端那台小机器的内存、硬盘、流量都吃不消。
//
// 现在一段对话可以存成一排小段（kfs2:cseg:<对话>:<段号>，一段是一串消息的 JSON）：
// 老消息待在原来那一段不动；新消息接在最后一段后头，换了日子、或者最后一段装满了，就另起一段。
// 说一句只重写最后那一小段；改、删以前的话只重写那一条所在的那一段。
//
// 不另设目录：段自己带着号，照号从小到大接起来就是整段，哪一段先到都拼得出来。
// 段的边一旦定了不再挪（不然前头改一个字，后头每一段都得重写）。
//
// 上头（App.jsx 那几十处、闹钟）照旧只认 kfs2:chat:<对话>，拿到的照旧是整段的字：
// 拆和拼都在存取那一层底下办（手机：segStore.js 接在 store.js 上；闹钟：alarm/segs.js）。
// 这里只放两头共用的规矩，不碰存档、不碰界面，好单独测（tests/chatsegs.test.mjs）。
//
// 分两回上线：
//   头一回：手机和闹钟都认得两种存法。已经是小段的照小段写，还是整行的照旧写整行，谁也不动手搬。
//   第二回：云端放上开关（kfs2:segs）。看见开关的才把整行搬成小段，新对话直接存成小段。
// 旧版不认得小段：整行一撤，它看见的是“这段对话没了”。所以要等每一头都换上头一回的，再开开关。
// 开关是手机放的（app/useSegsSwitch.js）：放之前先看家里那台闹钟的心跳是哪一版（mayTurnOn）。
// 要退回去：把开关写成 "0"，手机再存哪段对话，就把它的小段拼回一整行（planSave 的 back）。
// =====================================================

export const CHAT_PREFIX = "kfs2:chat:";
export const SEG_PREFIX = "kfs2:cseg:";
export const SEGS_FLAG = "kfs2:segs"; // 云端的开关：值是 "1" 照小段存；"0" 往回搬（小段拼回整行）；没有就是还没开
export const SEGS_ALARM_VER = "2026-12-19"; // 闹钟从这一版起认得小段（alarm/main.js 的 VERSION）
export const SEG_CAP = 200000; // 一段装到多少算满（照传上去的分量估，字节）。封好再传大约是它的一又三分之一
const DAY_MS = 86400000;
const NO_WIDTH = 6;

export const isChatKey = (k) => typeof k === "string" && k.startsWith(CHAT_PREFIX) && k.length > CHAT_PREFIX.length;
export const isSegKey = (k) => typeof k === "string" && k.startsWith(SEG_PREFIX);
export const chatOfKey = (k) => k.slice(CHAT_PREFIX.length);
export const chatKeyOf = (chat) => CHAT_PREFIX + chat;
export const segPrefixOf = (chat) => SEG_PREFIX + chat + ":";
export const segKey = (chat, no) => segPrefixOf(chat) + String(no).padStart(NO_WIDTH, "0");
export const segsOn = (flag) => flag === "1";
export const segsBack = (flag) => flag === "0";

// 手机放开关之前看一眼：家里那台闹钟认不认得小段。foxState 是闹钟写进存档的心跳（kfs2:fox:state，见 fox.js）。
//   没有心跳（没装过闹钟）：可以开；
//   心跳里的版本够新：可以开；
//   版本旧（或者没写版本）：不开，等她把闹钟换了、新的心跳到了再说。
//   只有一样例外：那份旧心跳是一个月以前的了（闹钟早就不跑了），不为它一直等。
export function mayTurnOn(foxState, now, { minVer = SEGS_ALARM_VER, stale = 30 * DAY_MS } = {}) {
  let s = null;
  try {
    s = typeof foxState === "string" ? JSON.parse(foxState) : null;
  } catch (e) {}
  if (!s || typeof s !== "object" || Array.isArray(s)) return true;
  if (typeof s.ver === "string" && s.ver >= minVer) return true;
  if (Number.isFinite(s.at) && now - s.at > stale) return true;
  return false;
}

// 一段的钥匙名 → 哪段对话、第几段；不是段的回 null
export function parseSegKey(k) {
  if (!isSegKey(k)) return null;
  const rest = k.slice(SEG_PREFIX.length);
  const i = rest.lastIndexOf(":");
  if (i <= 0) return null;
  const tail = rest.slice(i + 1);
  if (!/^\d{1,9}$/.test(tail)) return null;
  return { chat: rest.slice(0, i), no: Number(tail) };
}

// 存档里的钥匙名 → 上头认得的那个：小段翻回它那段对话，别的原样
export const logicalKey = (k) => {
  const p = parseSegKey(k);
  return p ? chatKeyOf(p.chat) : k;
};
// 一串钥匙名照上面翻一遍，重的只留一个（次序照头一回出现的）
export function logicalKeys(list) {
  const out = [];
  const seen = new Set();
  for (const k of list || []) {
    const x = logicalKey(k);
    if (seen.has(x)) continue;
    seen.add(x);
    out.push(x);
  }
  return out;
}

// 一串字传上去大约多重（字节）：一个汉字算三个
export function weigh(s) {
  let n = s.length;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c > 0x7ff) n += 2;
    else if (c > 0x7f) n += 1;
  }
  return n;
}

const dayOf = (m) => (m && Number.isFinite(m.ts) ? Math.floor(m.ts / DAY_MS) : null);
const idOf = (m) => (m && (typeof m.id === "string" || typeof m.id === "number") ? String(m.id) : null);

// 一段（或者整段）的字 → 里头那几条消息；读不出来、不是一串的回 null
export function readList(text) {
  if (typeof text !== "string") return null;
  try {
    const a = JSON.parse(text);
    return Array.isArray(a) ? a : null;
  } catch (e) {
    return null;
  }
}

// 每一段里是哪几条（只记 id）：一段的字没变就不重读
const idCache = new Map(); // 段的钥匙名 → { text, ids }
function idsOfSeg(key, text) {
  const c = idCache.get(key);
  if (c && c.text === text) return c.ids;
  const list = readList(text);
  const ids = list ? list.map(idOf) : null;
  idCache.set(key, { text, ids });
  if (idCache.size > 5000) idCache.delete(idCache.keys().next().value);
  return ids;
}

// 几段的字（照段号从小到大）接成整段的字。不用拆开再拼：每一段去掉外头那对方括号，中间加逗号。
// 不成样子的那一段跳过（不该有；有的话别的段照样看得见，存的时候也不去碰它，见 planSave）
export function joinSegs(texts) {
  const parts = [];
  for (const t of texts || []) {
    if (typeof t !== "string" || t.length < 2 || t[0] !== "[" || t[t.length - 1] !== "]") continue;
    if (t.length > 2) parts.push(t.slice(1, -1));
  }
  return "[" + parts.join(",") + "]";
}

// 小段和旧的整行同时在的时候（搬到一半、或者有一头照着旧整行又添了话）：
// 整行里排在“两边都有的最后一条”后头、小段这边又没有的那几条，是照着旧整行新添的，捡回来。
// 排在前头的不捡（那是小段这边删掉的）；两边一条对得上的都没有，也不捡（没法断定谁新谁旧）。
// known：算“这边有”的那些 id（不给就照 msgs 算）
export function legacyExtras(msgs, legacyMsgs, known = null) {
  const have = known || new Set((msgs || []).map(idOf).filter((x) => x != null));
  let last = -1;
  for (let i = 0; i < legacyMsgs.length; i++) {
    const id = idOf(legacyMsgs[i]);
    if (id != null && have.has(id)) last = i;
  }
  if (last < 0) return [];
  const out = [];
  for (let i = last + 1; i < legacyMsgs.length; i++) {
    const id = idOf(legacyMsgs[i]);
    if (id != null && !have.has(id)) out.push(legacyMsgs[i]);
  }
  return out;
}

// 上头看见的整段：小段接起来；旧的整行还在的话，把照着它新添的那几条接在后头
export function viewOf(segTexts, legacyText = null) {
  const joined = joinSegs(segTexts);
  if (legacyText == null) return joined;
  const legacy = readList(legacyText);
  if (!legacy || !legacy.length) return joined;
  const msgs = readList(joined);
  if (!msgs) return joined;
  const extra = legacyExtras(msgs, legacy);
  return extra.length ? JSON.stringify(msgs.concat(extra)) : joined;
}

// 上头要存整段（wholeText）：底下该写哪几段、撤哪几样。
//   segs：这段对话眼下的小段 [{ no, text }]；
//   on：开关开着没有；legacyText：旧的整行还在的话是它的字（没有给 null）；cap：一段装到多少算满；
//   back：往回搬（开关写成了 "0"）——已经是小段的，这一回拼回一整行存，小段撤掉。
// 回 null：照旧写整行（这段对话还不是小段，开关也没开）。
// 不然回 { sets: [[钥匙名, 字], …], dels: [钥匙名, …] }：先照 sets 的次序写，再撤 dels（旧的整行排在最后撤：
// 写到一半断了，整行还在，读的时候照 viewOf 捡得回来）。没变的段不在 sets 里。
export function planSave(chat, wholeText, segs, { on = false, back = false, legacyText = null, cap = SEG_CAP } = {}) {
  const have = (segs || []).slice().sort((a, b) => a.no - b.no);
  if (!have.length && (!on || back)) return null;
  // 往回搬：整段照旧写成一行，小段都撤掉（先写整行、后撤小段：写到一半断了，两样都在，照 viewOf 看得见整段）。
  // 上头交下来的整段是照小段拼出来的（连旧整行里捡回来的），所以直接存它
  if (back) return { sets: [[chatKeyOf(chat), wholeText]], dels: have.map((s) => segKey(chat, s.no)) };
  let msgs = readList(wholeText);
  if (!msgs) {
    // 要存的不是一串消息（不该有）：照旧整行存；已经有小段的话一并撤掉，免得两样对不上
    return have.length ? { sets: [[chatKeyOf(chat), wholeText]], dels: have.map((s) => segKey(chat, s.no)) } : null;
  }

  // 眼下每一条在哪一段。读不出来的那一段（不该有）不碰：不改、不撤、也不往里放
  const where = new Map();
  const locked = new Set();
  const oldText = new Map();
  for (const s of have) {
    oldText.set(s.no, s.text);
    const ids = idsOfSeg(segKey(chat, s.no), s.text);
    if (!ids) {
      locked.add(s.no);
      continue;
    }
    for (const id of ids) if (id != null) where.set(id, s.no);
  }

  // 旧的整行又冒出来了（有一头照着它添了话）：那几条捡进来一起存，存完把整行撤掉
  if (legacyText != null && have.length) {
    const legacy = readList(legacyText);
    if (legacy && legacy.length) {
      const known = new Set(where.keys());
      for (const m of msgs) {
        const id = idOf(m);
        if (id != null) known.add(id);
      }
      const extra = legacyExtras(msgs, legacy, known);
      if (extra.length) msgs = msgs.concat(extra);
    }
  }

  const strs = msgs.map((m) => JSON.stringify(m));
  let lastKnown = -1;
  let firstKnownNo = null;
  const segOf = msgs.map((m, i) => {
    const id = idOf(m);
    const no = id != null && where.has(id) ? where.get(id) : null;
    if (no != null) {
      lastKnown = i;
      if (firstKnownNo == null) firstKnownNo = no;
    }
    return no;
  });

  let nextNo = (have.length ? have[have.length - 1].no : 0) + 1;
  const out = new Map(); // 段号 → { strs, day, bytes }（bytes 用到才称）
  const groupOf = (no) => {
    let g = out.get(no);
    if (!g) out.set(no, (g = { strs: [], day: null, bytes: -1 }));
    return g;
  };
  const put = (no, i) => {
    const g = groupOf(no);
    g.strs.push(strs[i]);
    if (g.bytes >= 0) g.bytes += weigh(strs[i]) + 1;
    const d = dayOf(msgs[i]);
    if (d != null) g.day = d;
  };
  const bytesOf = (g) => {
    if (g.bytes < 0) g.bytes = 2 + g.strs.reduce((n, s) => n + weigh(s) + 1, 0);
    return g.bytes;
  };

  // 另起一段用哪个号：排在眼下这一段后头、原来就有、这一回又没话了的那一段先用（不然它要撤掉、另写一段新的，白多一行）；
  // 没有这样的，接着最大的号往后排
  const readable = have.filter((s) => !locked.has(s.no)).map((s) => s.no);
  const freshNo = (after) => {
    const reuse = readable.find((no) => no > after && !out.has(no));
    return reuse != null ? reuse : nextNo++;
  };

  let cur = null;
  for (let i = 0; i < msgs.length; i++) {
    const no = segOf[i];
    if (no != null) {
      // 老消息：待在原来那一段。次序只往后走：被挪到后头去的那一条，跟着眼下这一段
      if (cur == null || no > cur) cur = no;
      put(cur, i);
    } else if (i > lastKnown) {
      // 接在最后头的新消息：换了日子、或者眼下这一段装满了，另起一段
      if (cur == null) cur = freshNo(0);
      else {
        const g = out.get(cur);
        const d = dayOf(msgs[i]);
        if (g && g.strs.length && ((d != null && g.day != null && d !== g.day) || bytesOf(g) >= cap)) cur = freshNo(cur);
      }
      put(cur, i);
    } else {
      // 插在中间的新消息：跟前一条一段；前头没有认得的，跟后头头一条认得的一段
      if (cur == null) cur = firstKnownNo;
      put(cur, i);
    }
  }

  // 一条都没有的对话：留一段空的（“有这段对话、里头没话”跟“没有这段对话”不是一回事）
  if (!out.size) {
    const keep = have.find((s) => !locked.has(s.no));
    groupOf(keep ? keep.no : nextNo++);
  }

  const sets = [];
  const dels = [];
  for (const no of [...out.keys()].sort((a, b) => a - b)) {
    const text = "[" + out.get(no).strs.join(",") + "]";
    if (oldText.get(no) !== text) sets.push([segKey(chat, no), text]);
  }
  for (const s of have) if (!locked.has(s.no) && !out.has(s.no)) dels.push(segKey(chat, s.no));
  if (legacyText != null) dels.push(chatKeyOf(chat));
  return { sets, dels };
}
