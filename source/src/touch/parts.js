// 触感空间（照 sibylsea-hub/touch-space 的路子接的，见 translate.js、surface.js 头上的话）：设置里的那几样、气泡里怎么认。
// 设置存在 kfs2:settings 的 touch 里：{ on, effect, map }，跟着云端走。
//   on      开没开。开着：对话页中间那一片聊天记录盖一层透明的，手指在上面是“摸”不是“滑”，停手两秒这一批自己发出去
//   effect  画面：ripple 水纹（一圈圈往外散的淡光）、crab 小螃蟹（沿着手指蹦出来带表情的小蟹，见 crab.js）、
//           fox 狐狐（她拼的十件 OOTD 小人随机换装蹦，见 fox.js；蹦法同小螃蟹）
//           （原来还有 skin 皮肤、none 不画：12 月 3 日她定了删掉；存着旧值的落回水纹）
//   map     说法：body（上半身：屏幕当成面对面的半身像），或者说法库里自己写的那一套的编号（见 maps.js）
//           （原来还有 screen 整块屏幕就是他：12 月 4 日她定了删掉；存着它的落回上半身）
export const TOUCH_EFFECTS = [
  { v: "ripple", t: "水纹" },
  { v: "crab", t: "小螃蟹" },
  { v: "fox", t: "狐狐" },
];
export const TOUCH_MAPS = [
  { v: "body", t: "上半身" },
];
const one = (list, v, d) => (list.some((o) => o.v === v) ? v : d);
// 能选的说法：内置两套，后面跟着说法库里的（lib：maps.js 的那一份；names：编号 → 名字）
export const touchMapList = (lib, nameOf) => TOUCH_MAPS.concat(((lib && lib.maps) || []).map((m) => ({ v: m.id, t: nameOf(m) })));
export const touchOn = (st) => !!(st && st.touch && st.touch.on);
export const touchEffect = (st) => one(TOUCH_EFFECTS, st && st.touch && st.touch.effect, "ripple");
// 选的是说法库里的一套、那一套后来删了：照上半身
export const touchMap = (st, lib) => one(TOUCH_MAPS.concat(((lib && lib.maps) || []).map((m) => ({ v: m.id }))), st && st.touch && st.touch.map, "body");
// 停手多久算这一批摸完了（毫秒）
export const TOUCH_PAUSE = 2000;

// 她那一句开头是不是一段触摸：是的话拆成 { touch: 里头那几行, strokes: 几笔, rest: 后面她打的字 }
export function splitTouch(text) {
  const m = String(text || "").match(/^<touch strokes="(\d+)"[^>]*>\n([\s\S]*?)\n<\/touch>\s*/);
  if (!m) return { touch: null, strokes: 0, rest: String(text || "") };
  return { touch: m[2], strokes: Number(m[1]), rest: String(text || "").slice(m[0].length) };
}
// 历史对话那一行、对话的名字里：不摆整段译文，写一句“[触摸]”
export function touchBrief(text) {
  const s = splitTouch(text);
  return s.touch ? ("[触摸] " + s.rest).trim() : s.rest;
}
