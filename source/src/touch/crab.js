// 触感空间“小螃蟹”画面的那一只蟹（12 月 3 日她定的：删掉皮肤、不画，水纹之外另做一种——
// 手指滑过，沿着轨迹蹦出来小螃蟹，带表情）。样子照 CC 给她做的“戳戳 Clawd”网页里那一只
// （几块方块拼的小橙蟹，眼睛有六种），在画布上重画；表情这边自己补。没有搬任何外面项目的素材。
//
// 坐标都在“蟹格”里：一只蟹宽 12.3 格、高 8.8 格，脚底在 y=8.8（身子原来 7.6 高，
// 12 月 3 日 20:13 她说略长，压扁到 6.6）。外面先把画布 translate 到脚底中点、按大小 scale 好再喊 drawCrab，这里只管画。
// 12 月 4 日 04:41 她说全是侧着身子的：原来眼睛偏右、左钳大右钳小、左边一道侧影，像斜着站。
// 摆正成正面——都对称于 x=6.15，两只钳子一样大，侧影改成身子底边一道阴影。

export const CRAB_W = 12.3, CRAB_H = 8.8;
const BODY = "#D97757", EDGE = "#C2664A", INK = "#1f1a17", PINK = "#ff8fa3";

// 表情：normal 普通（会眨）、happy 眯眼笑、wide 瞪圆、closed 闭眼、wink 单边眨、
// angry 生气、x 泪眼、cool 戴墨镜（12 月 3 日她点名要的）、love 爱心眼（随机袋里不出；按住的喷泉里偶尔喷一只）
export const POSES = ["normal", "happy", "wide", "closed", "wink", "angry", "x", "cool", "love"];
// 随机蹦出来的一只用哪个表情：笑和普通多些，生气、泪眼、墨镜偶尔（爱心眼不在袋里）
const BAG = ["happy", "happy", "happy", "normal", "normal", "closed", "wide", "wink", "angry", "x", "cool"];
export const pickPose = (r = Math.random()) => BAG[Math.min(BAG.length - 1, Math.floor(r * BAG.length))];

// 像素小饰物：爱心（爱心眼、摸摸时飘的）、四角星芒、小月牙（12 月 4 日 05:13 她要的气氛组，
// 不然“蹦出来一堆小人好荒谬”）。都是一张小格子图，中心对着 (cx, cy)
const SPARKS = {
  heart: { m: ["0110110", "1111111", "1111111", "0111110", "0011100", "0001000"], c: PINK },
  star: { m: ["0001000", "0001000", "0011100", "1111111", "0011100", "0001000", "0001000"], c: "#ffd97a" },
  moon: { m: ["0011100", "0110000", "1100000", "1100000", "1100000", "0110000", "0011100"], c: "#ffe9a8" },
};
export const SPARK_KINDS = Object.keys(SPARKS);
export function drawSpark(ctx, kind, cx, cy, cell, color) {
  const s = SPARKS[kind] || SPARKS.heart, m = s.m, w = m[0].length, h = m.length;
  ctx.fillStyle = color || s.c;
  for (let r = 0; r < h; r++)
    for (let c = 0; c < w; c++)
      if (m[r][c] === "1") ctx.fillRect(cx + (c - w / 2) * cell, cy + (r - h / 2) * cell, cell + 0.02, cell + 0.02);
}
export const drawHeart = (ctx, cx, cy, cell, color) => drawSpark(ctx, "heart", cx, cy, cell, color);

function eye(ctx, pose, blink) {
  // 一只眼睛，画在自己的 (0,0) 上；线宽照原来的 0.35 格
  ctx.lineWidth = 0.35;
  ctx.strokeStyle = INK;
  ctx.fillStyle = INK;
  ctx.lineCap = "square";
  ctx.beginPath();
  switch (pose) {
    case "wide":
      ctx.fillRect(-0.65, -0.75, 1.3, 1.5);
      break;
    case "happy":
      ctx.moveTo(-0.7, 0.35); ctx.lineTo(0, -0.35); ctx.lineTo(0.7, 0.35); ctx.stroke();
      break;
    case "x":
      ctx.moveTo(-0.55, -0.55); ctx.lineTo(0.55, 0.55); ctx.moveTo(0.55, -0.55); ctx.lineTo(-0.55, 0.55); ctx.stroke();
      break;
    case "closed":
      ctx.moveTo(-0.6, 0.2); ctx.lineTo(0.6, 0.2); ctx.stroke();
      break;
    case "angryL":
      ctx.moveTo(-0.55, -0.55); ctx.lineTo(0.45, 0); ctx.lineTo(-0.55, 0.55); ctx.stroke();
      break;
    case "angryR":
      ctx.moveTo(0.55, -0.55); ctx.lineTo(-0.45, 0); ctx.lineTo(0.55, 0.55); ctx.stroke();
      break;
    case "love":
      drawHeart(ctx, 0, 0.1, 0.22);
      break;
    default: {
      // normal：1×1 的方块，眨眼的时候压扁（blink 是 0..1，1 全闭）
      const sy = 1 - 0.9 * (blink || 0);
      ctx.fillRect(-0.5, -0.5 * sy, 1, 1 * sy);
    }
  }
}

// o：{ pose, blush（0..1）, blink（0..1，只对 normal 那种眼睛）}
export function drawCrab(ctx, o = {}) {
  const pose = o.pose || "normal";
  ctx.fillStyle = BODY;
  // 四条腿、两只一样大的钳子、身子（都是方块，左右对称）
  ctx.fillRect(2.8, 6.2, 0.8, 2.6); ctx.fillRect(4.8, 6.2, 0.8, 2.6);
  ctx.fillRect(6.7, 6.2, 0.8, 2.6); ctx.fillRect(8.7, 6.2, 0.8, 2.6);
  ctx.fillRect(0, 2.4, 2.2, 2.1); ctx.fillRect(10.1, 2.4, 2.2, 2.1);
  ctx.fillRect(2.15, 0, 8, 6.6);
  ctx.fillStyle = EDGE;
  ctx.fillRect(2.15, 6.1, 8, 0.5);
  if (o.blush) {
    ctx.globalAlpha *= Math.min(1, o.blush);
    ctx.fillStyle = PINK;
    ctx.fillRect(2.9, 3, 1.4, 0.55); ctx.fillRect(8.0, 3, 1.4, 0.55);
    ctx.globalAlpha /= Math.min(1, o.blush);
  }
  if (pose === "cool") {
    // 墨镜：厚横梁加两片往下坠的镜片（头一版画成一条细带，她说像强盗蒙面，12 月 3 日 20:11），
    // 两头伸出脑袋一点算镜腿，每片镜片上一粒白的反光
    ctx.fillStyle = INK;
    ctx.fillRect(1.6, 1.0, 9.1, 1.6);
    ctx.fillRect(3.25, 2.6, 2.0, 0.8); ctx.fillRect(7.05, 2.6, 2.0, 0.8);
    ctx.fillStyle = "#f4efe8";
    ctx.fillRect(3.75, 1.3, 0.55, 0.55); ctx.fillRect(7.55, 1.3, 0.55, 0.55);
    return;
  }
  const L = pose === "angry" ? "angryL" : pose === "wink" ? "happy" : pose;
  const R = pose === "angry" ? "angryR" : pose === "wink" ? "normal" : pose;
  ctx.save(); ctx.translate(4.25, 1.8); eye(ctx, L, o.blink); ctx.restore();
  ctx.save(); ctx.translate(8.05, 1.8); eye(ctx, R, o.blink); ctx.restore();
}
