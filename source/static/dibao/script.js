
(() => {
"use strict";

// ===== 能调的数 =====
let N = 1;                  // 一共 N+1 折：0 是封面。里面几折跟着这一册的内容变（见 loadBook）
// 开封府那头（src/dibao/DibaoPage.jsx）把这一页装在一个隔开的框里，一问一答（postMessage）：
//   递进来：setup（桌上这几册、只在收藏里的几册、顶上底下让开多高、今天哪天）、keeps（别处收藏、取消了的）
//   递出去：hello / ready、keep（她收藏、不留了）、pos（读到哪儿；读到出处那一折是 done）、open（去看原文）、back（回南衙）
// 暗号放在框的名字里带进来，读完就清掉；递出去的每一句都带着它，那头只认带暗号的
const TK = (() => { const t = String(window.name || ""); try { window.name = ""; } catch (_) {} return t; })();
const say = (m) => { try { parent.postMessage({ ...m, tk: TK }, "*"); } catch (_) {} };
let HOST = { safeT: 0, safeB: 0 };
let READY = false;
const RATIO0 = 1.8;         // 她原来札子的 高:宽
// 札子的高宽比：她 12 月 1 日 02:57 在截图上框了翻开以后想要多大，比 1.8 瘦高，要撑满就得整本（连封面）都改成瘦高的。
// fill：照她框的撑满（手机上约 2.2～2.3，定了用这个）；orig 是原来的 1.8
let RMODE = "fill"; // 04:04 她定了：照她的框，整本瘦高
let RATIO = RATIO0;
const GL = /*GL_META*/;     // 剑兰：viewBox、外轮廓、花心、茎的底端
const GLYPHS = /*GLYPHS*/;  // 题签和页码的字（刻本体，转成了轮廓）

// 剑兰在封面上的摆法（以札子的宽高为单位）
const GL_LEN = 0.93;        // 从茎底到最高的苞，约等于札子高的多少
const GL_BASE = [0.865, 1.062]; // 茎底落在哪儿：右下角，略出底边
const GL_ROT = 13.5;        // 往右斜多少度
// 翻开以后：往右一点、往下一点、顺时针一点点
const OPEN_DX = 0.026, OPEN_DY = 0.042, OPEN_DR = 1.6;

const $ = (id) => document.getElementById(id);
const stage = $("stage"), scene = $("scene"), panelsEl = $("panels"), glEl = $("gl");
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

// ===== 几种颜色的札子（她 12 月 1 日要的：添几本不同色的，随机用）=====
// 每种：封面、里面的折页。都是旧纸的颜色，只在冷暖上差一点
const TONES = [
  { name: "象牙", cover: "#f1ebdf", leaf: "#f4f0e7" },   // 她原来那一册
  { name: "藕荷", cover: "#ebe1e6", leaf: "#f3ecef" },
  { name: "月白", cover: "#e1e7e8", leaf: "#edf1f0" },
  { name: "秋香", cover: "#e8e7d2", leaf: "#f1f0e2" },
  { name: "浅檀", cover: "#efe0cf", leaf: "#f5ebdf" },
];
const hashStr = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
// 一册照它的编号定颜色（同一册回回是同一个颜色）；同一天的三册尽量不撞色
function tonesFor(items) {
  const used = new Set();
  return items.map((it) => { let k = hashStr(it.id) % TONES.length; for (let n = 0; used.has(k) && n < TONES.length; n++) k = (k + 1) % TONES.length; used.add(k); return k; });
}
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const lerp = (a, b, t) => a + (b - a) * t;

// ===== 纸 =====
function rnd(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

function paperTile(size, o) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const px = Math.round(size * dpr);
  const c = document.createElement("canvas"); c.width = c.height = px;
  const x = c.getContext("2d");
  const r = rnd(o.seed);
  x.scale(dpr, dpr);
  const wrap = (fn) => { for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) { x.save(); x.translate(ox, oy); fn(); x.restore(); } };
  // 大块的、很淡的深浅
  for (let i = 0; i < o.blobs; i++) {
    const cx = r() * size, cy = r() * size, rad = 10 + r() * 38, dark = r() < 0.55;
    wrap(() => {
      const g = x.createRadialGradient(cx, cy, 0, cx, cy, rad);
      g.addColorStop(0, dark ? `rgba(120,104,92,${o.blobA})` : `rgba(255,255,255,${o.blobA * 2.2})`);
      g.addColorStop(1, "rgba(0,0,0,0)");
      x.fillStyle = g; x.beginPath(); x.arc(cx, cy, rad, 0, 6.283); x.fill();
    });
  }
  // 纸纤维
  x.lineCap = "round";
  for (let i = 0; i < o.fibers; i++) {
    const sx = r() * size, sy = r() * size, a = r() * 6.283, L = 3 + r() * o.fiberLen;
    const bend = (r() - 0.5) * L * 0.6;
    const ex = sx + Math.cos(a) * L, ey = sy + Math.sin(a) * L;
    const mx = (sx + ex) / 2 - Math.sin(a) * bend, my = (sy + ey) / 2 + Math.cos(a) * bend;
    const light = r() < o.lightFrac;
    const alpha = light ? 0.16 + r() * 0.2 : o.fiberA * (0.5 + r());
    const col = light ? `rgba(255,253,248,${alpha})` : `rgba(${o.fiberRGB},${alpha})`;
    const lw = 0.3 + r() * 0.55;
    wrap(() => { x.strokeStyle = col; x.lineWidth = lw; x.beginPath(); x.moveTo(sx, sy); x.quadraticCurveTo(mx, my, ex, ey); x.stroke(); });
  }
  // 颗粒
  const id = x.getImageData(0, 0, px, px), d = id.data;
  for (let i = 0; i < d.length; i += 4) {
    const v = r();
    if (v < o.grain) { d[i] = 96; d[i + 1] = 84; d[i + 2] = 80; d[i + 3] = Math.min(255, d[i + 3] + 10 + r() * o.grainA); }
    else if (v > 1 - o.grain * 0.7) { d[i] = 255; d[i + 1] = 255; d[i + 2] = 250; d[i + 3] = Math.min(255, d[i + 3] + 8 + r() * o.grainA); }
  }
  x.putImageData(id, 0, 0);
  return `url(${c.toDataURL("image/png")})`;
}

const TEX = {
  bg: paperTile(240, { seed: 11, blobs: 30, blobA: 0.007, fibers: 170, fiberLen: 16, fiberA: 0.05, fiberRGB: "112,100,104", lightFrac: 0.45, grain: 0.05, grainA: 22 }),
  paper: paperTile(240, { seed: 23, blobs: 40, blobA: 0.009, fibers: 260, fiberLen: 22, fiberA: 0.07, fiberRGB: "128,108,86", lightFrac: 0.4, grain: 0.06, grainA: 26 }),
  slip: paperTile(200, { seed: 37, blobs: 12, blobA: 0.006, fibers: 120, fiberLen: 14, fiberA: 0.05, fiberRGB: "120,110,96", lightFrac: 0.5, grain: 0.04, grainA: 18 }),
};
// 背景：一块纯米色（12 月 1 日她定的：拟物的一页，重点在札子的纸上，背景越素越好）

// ===== 字 =====
function glyphSVG(chars, size, gap) {
  // 竖排：一个字一格
  const cell = 1000, pitch = cell * (1 + gap);
  const h = cell + pitch * (chars.length - 1);
  let body = "";
  chars.forEach((ch, i) => {
    const g = GLYPHS[ch]; if (!g) return;
    const dx = (cell - g.adv) / 2;
    body += `<path transform="translate(${dx} ${i * pitch + 880}) scale(1 -1)" d="${g.d}"/>`;
  });
  return { svg: `<svg viewBox="0 0 ${cell} ${h}" width="${size}" height="${size * h / cell}">${body}</svg>`, h: size * h / cell };
}
const NUM = ["", "一", "二", "三", "四", "五", "六", "七", "八", "九", "十"];
// 页码的字：十一、二十三、一百零二（只有一到十这十个字的轮廓，拼着用；过百的少见，写成“百”用不了，就只写后两位）
function numChars(n) {
  n = n % 100;
  if (n <= 10) return [NUM[n] || ""];
  const t = Math.floor(n / 10), u = n % 10;
  return [...(t > 1 ? [NUM[t]] : []), "十", ...(u ? [NUM[u]] : [])];
}

// ===== 札子：每一折（照这一册的内容搭，见 loadBook）=====
let panels = [];
const stackL = $("stackL"), stackR = $("stackR");
stackL.style.backgroundImage = stackR.style.backgroundImage = TEX.paper;
stackL.style.backgroundPosition = "37px 11px"; stackR.style.backgroundPosition = "151px 83px";
for (const s of [stackL, stackR]) { s._plies = []; for (let i = 0; i < 4; i++) { const d = document.createElement("div"); d.className = "ply"; s.appendChild(d); s._plies.push(d); } }

// 山折、谷折：第 j 道折痕在第 j 折和第 j+1 折之间。奇数折左谷右山，偶数折左山右谷
// => 第 j 道：j 为奇数是山折，偶数是谷折
const isMountain = (j) => j % 2 === 1;

// ===== 量尺寸 =====
let W = 240, H = 432, g = 1;   // W、H：翻开读的时候札子多大（所有东西都照这个大小搭）
// 合着的时候整个缩到 S0，摆在 (Xc, Yc)；翻开挪到正中 (Xr, Yr)、放大到 1（她 12 月 1 日要的：像小说阅读器，占屏幕七成五到八成五）
let S0 = 1, Xc = 0, Yc = 0, Xr = 0, Yr = 0, SR = 0, SB = 0;
const READ_FRAC = 0.965;      // 翻开以后札子连两边纸边占屏幕宽的多少（她框的是 0.925，04:04 她说左右再宽一点）
const BOT_ROOM = 22;          // 底下留多少
const PEEK_DX = 0.12, PEEK_DY = 0.03, PEEK_R = 1.7; // 后面两册错开多少（原来 0.085、0.026、1.1，她说太紧了）
// 合着到翻开：纸翻到八成五的时候已经挪好、放大好了
function view() { const t = clamp(pos / 0.85, 0, 1); return { s: lerp(S0, 1, t), x: lerp(Xc, Xr, t), y: lerp(Yc, Yr, t), t }; }
let glT = { x: 0, y: 0 }; // 封面摆法下的平移
const GO = { x: GL.pivot[0], y: GL.pivot[1] }; // 花心（viewBox 里）

function glPoint(q, pose) {
  // viewBox 里的点 -> 札子坐标
  const th = (GL_ROT + pose.r) * Math.PI / 180, c = Math.cos(th), s = Math.sin(th);
  const ox = GO.x * g, oy = GO.y * g;
  const z = pose.z == null ? 1 : pose.z;
  const qx = (q[0] * g - ox) * z, qy = (q[1] * g - oy) * z;
  return { x: glT.x + pose.x + ox + c * qx - s * qy, y: glT.y + pose.y + oy + s * qx + c * qy };
}
function placeGL(w, h) {
  // 剑兰多大照札子的宽算（宽的 1.8 倍当高），札子改瘦高了剑兰不跟着变长，还是她原来的样子
  g = GL_LEN * (w * RATIO0) / (GL.base[1] - GL.top);
  // 让茎底在封面摆法下落在 GL_BASE
  const th = GL_ROT * Math.PI / 180, c = Math.cos(th), s = Math.sin(th);
  const ox = GO.x * g, oy = GO.y * g;
  const bx = GL.base[0] * g - ox, by = GL.base[1] * g - oy;
  glT = { x: GL_BASE[0] * w - (ox + c * bx - s * by), y: GL_BASE[1] * h - (oy + s * bx + c * by) };
}
function extent(pose) {
  let a = { x0: 1e9, x1: -1e9, y0: 1e9, y1: -1e9 };
  for (const q of GL.hull) { const p = glPoint(q, pose); a.x0 = Math.min(a.x0, p.x); a.x1 = Math.max(a.x1, p.x); a.y0 = Math.min(a.y0, p.y); a.y1 = Math.max(a.y1, p.y); }
  return a;
}

let safe = { t: 0, r: 0, b: 0, l: 0 };
const BAR_H = 52;
// 框里的 env(safe-area-inset-*) 是 0：顶上、底下让开多高由开封府量好了递进来（HOST）
const Z = 1;
const cx = (e) => e.clientX / Z, cy = (e) => e.clientY / Z;
// 后面两册在札子左边、上边多占的地方（札子坐标）
const peekL = (w, h) => 2 * PEEK_DX * w + h * 0.5 * Math.sin(2 * PEEK_R * Math.PI / 180) + 4;
const peekU = (w, h) => 2 * PEEK_DY * h + w * 0.5 * Math.sin(2 * PEEK_R * Math.PI / 180) + 4;
function layout() {
  safe = { t: HOST.safeT || 0, r: 0, b: HOST.safeB || 0, l: 0 };
  document.documentElement.style.setProperty("--st", safe.t + "px");
  document.documentElement.style.setProperty("--sb", safe.b + "px");
  const vw = window.innerWidth, vh = window.innerHeight;
  const availH = vh - safe.t - safe.b - 24;
  // 翻开读的时候多大（她框的：从顶上那一条底下到屏幕底下，左右各留一点，连两边的纸边约占屏宽的九成二）
  const rTop = safe.t + BAR_H + 4, rBot = vh - safe.b - BOT_ROOM, room = rBot - rTop;
  let Wr = Math.min((vw - safe.l - safe.r) * READ_FRAC - 2 * 13, 560);
  if (RMODE === "fill") {
    RATIO = clamp(room / Wr, RATIO0, 2.35);
    if (room / Wr < RATIO0) Wr = room / RATIO0;         // 电脑那种横屏：高度不够，照 1.8 来
  } else {
    RATIO = RATIO0;
    Wr = Math.min(Wr, room / RATIO0);
  }
  // 合着的时候：找一个最大的宽，封面、后面两册、剑兰都不出屏幕（剑兰摆法照她原来的）
  let lo = 120, hi = Math.min(vw * 0.72, 380), best = lo;
  for (let it = 0; it < 22; it++) {
    const w = (lo + hi) / 2, h = w * RATIO;
    placeGL(w, h);
    const e = extent(home(0, w, h));
    const right = Math.max(e.x1, w), left = peekL(w, h), top = Math.min(e.y0, -peekU(w, h), 0), bottom = Math.max(e.y1, h);
    const ok = right + left <= vw - safe.l - safe.r - 12 && (bottom - top) <= availH;
    if (ok) { best = w; lo = w; } else hi = w;
  }
  const Wc = best;
  Wr = Math.max(Wr, Wc);
  W = Math.round(Wr); H = Math.round(W * RATIO);
  S0 = Wc / W;
  placeGL(W, H);
  // 合着的摆法：连着后面两册和剑兰，整组在屏幕上居中
  const e0 = extent(home(0));
  const right = Math.max(e0.x1, W) * S0, left = peekL(W, H) * S0, top = Math.min(e0.y0, -peekU(W, H), 0) * S0, bottom = Math.max(e0.y1, H) * S0;
  Xc = Math.round(safe.l + (vw - safe.l - safe.r - (right + left)) / 2 + left);
  Yc = Math.round(safe.t + 12 + (availH - (bottom - top)) * 0.46 - top);
  // 翻开的摆法：正中，略靠上一点点
  Xr = Math.round((vw - W) / 2);
  Yr = Math.round(rTop + Math.max(0, room - H) * 0.45);
  SR = vw - safe.r - Xr; SB = vh - safe.b - Yr;   // 屏幕右边、底边，在翻开的札子坐标里
  scene.style.left = "0px"; scene.style.top = "0px";
  scene.style.width = W + "px"; scene.style.height = H + "px";
  glEl.style.width = (GL.vb[0] * g) + "px"; glEl.style.height = (GL.vb[1] * g) + "px";
  glEl.style.transformOrigin = `${GO.x * g}px ${GO.y * g}px`;
  readPoses();

  // 量好了大小：每一册的字照这个大小重新分折，再把眼下这一册搭出来
  geomChanged();
  // 折痕一侧的那条浅影
  setEdgeStyles();
  render(true);
}

// 一折里放字的那一块、字多大（都照札子的宽来）
// 排字参照手机上的阅读器，取得松一点（12 月 1 日定的）。
// 那边手机上大约 16 号字、1.6 倍行距、一行二十字；这里取在中间：字小一点、行距紧一点、两边留白窄一点
const LH_ZH = 1.64, LH_EN = 1.46, EN_K = 0.94;
// 剑兰在一折字里占的那块：照它翻开以后的外轮廓（札子坐标）换成字框里的坐标，四周再让出一点
let NOOK = null;
function nookFor(box) {
  if (GLMODE !== "nook" || !RP.nook) return null;
  const pts = GL.hull.map((q) => glPoint(q, RP.nook)).map((p) => [p.x - box.x, p.y - box.y]);
  const xmin = Math.min(...pts.map((p) => p[0])), ymin = Math.min(...pts.map((p) => p[1])), ymax = Math.max(...pts.map((p) => p[1]));
  const fw = Math.ceil(Math.max(0, box.w - (xmin - 10)));
  if (fw <= 0 || ymin >= box.h) return null;
  const ox = box.w - fw; // 这块的左边在字框里的位置
  // 剑兰外轮廓的左边沿：每隔 4 像素量一次，再往左让 7 像素
  const leftAt = (y) => {
    let x = Infinity;
    for (let i = 0, k = pts.length - 1; i < pts.length; k = i++) {
      const [x1, y1] = pts[i], [x2, y2] = pts[k];
      if ((y1 <= y && y <= y2) || (y2 <= y && y <= y1)) x = Math.min(x, y1 === y2 ? Math.min(x1, x2) : x1 + (x2 - x1) * (y - y1) / (y2 - y1));
    }
    return x;
  };
  const top = Math.max(0, ymin - 6), bot = Math.min(box.h, ymax);
  const poly = [[fw, 0], [fw, top]];
  for (let y = top; y <= bot; y += 4) { const x = leftAt(Math.min(Math.max(y, ymin + 0.01), ymax - 0.01)); if (isFinite(x)) poly.push([Math.max(0, x - 7 - ox), y]); }
  poly.push([Math.max(0, leftAt(ymax - 0.01) - 7 - ox), box.h], [fw, box.h]);
  const s = poly.map((p) => `${p[0].toFixed(1)}px ${p[1].toFixed(1)}px`).join(",");
  // 一整条从顶到底的浮动块，上面那段形状是零宽（字照常排满），到剑兰那儿才把字挤开。
  // 这样它从最顶上开始，后面头一个字的放大（也是浮动）才不会被它压到底下去
  return { html: `<div class="nk" style="width:${fw}px;height:${Math.floor(box.h)}px;shape-outside:polygon(${s});-webkit-shape-outside:polygon(${s})"></div>` };
}
function textBox() {
  // 03:10 她在截图上用蓝框框了字该排到哪儿：左右几乎贴着纸边（约札子宽的 2.5%），上面约 4.6%，下面留到页码上头
  // 03:27 页码改小以后，整块字往下沉一点
  const mx = Math.round(W * 0.025), mt = Math.round(H * 0.058), mb = Math.round(H * 0.05);
  const fs = Math.max(14, Math.min(16, W * 0.047));
  return { x: mx, y: mt, w: W - mx * 2, h: H - mt - mb, fs };
}
function slipInto(el, w, h) {
  const slip = el.querySelector(".slip");
  const hr = w * RATIO0; // 题签也照原来的比例，札子瘦高了它不跟着拉长
  const sw = Math.round(w * 0.148), sh = Math.round(hr * 0.36);
  slip.style.width = sw + "px"; slip.style.height = sh + "px";
  slip.style.left = Math.round(w * 0.642) + "px"; slip.style.top = Math.round(hr * 0.072) + "px";
  slip.style.backgroundImage = TEX.slip;
  const t = glyphSVG(["邸", "報"], Math.round(sw * 0.56), 0.34);
  slip.querySelectorAll("svg").forEach((n) => n.remove());
  slip.insertAdjacentHTML("beforeend", t.svg);
  slip.querySelector("svg").style.top = Math.round(sh * 0.13) + "px";
}

function deckle(w, h, seed, R = 0) {
  // 纸边：不完全齐，但不破。R：四个角磨圆多少（12 月 1 日她说封面是很锋利的直角，真的本子角是圆钝一点的；里面的折页不磨，折痕那一边是连着的）
  const r = rnd(seed), pts = [], A = 0.5;
  const jit = (i) => (r() - 0.5) * 2 * A + Math.sin(i * 0.9 + seed) * A * 0.35;
  const P = (x, y) => pts.push(`${x.toFixed(1)}px ${y.toFixed(1)}px`);
  const arc = (cx, cy, a0) => { for (let k = 1; k < 7; k++) { const a = (a0 + (k / 7) * 90) * Math.PI / 180; P(cx + Math.cos(a) * R, cy + Math.sin(a) * R); } };
  const side = (n, x0, y0, x1, y1, nx, ny) => { for (let i = 0; i <= n; i++) { const t = i / n, j = jit(i) - A * 0.6; P(x0 + (x1 - x0) * t + nx * j, y0 + (y1 - y0) * t + ny * j); } };
  side(26, R, 0, w - R, 0, 0, -1);
  if (R) arc(w - R, R, -90);
  side(48, w, R, w, h - R, 1, 0);
  if (R) arc(w - R, h - R, 0);
  side(26, w - R, h, R, h, 0, 1);
  if (R) arc(R, h - R, 90);
  side(48, 0, h - R, 0, R, -1, 0);
  if (R) arc(R, R, 180);
  return `polygon(${pts.join(",")})`;
}
const cornerR = () => Math.max(3, W * 0.017); // 角磨圆多少（翻开读的那个大小上约六个像素；合着缩小了约四个）

const S = "var(--shade)";
function setEdgeStyles() {
  // 山折：折线上一道亮，往里淡开；谷折：折线里一道影，往里淡开
  const M = (dir) => `linear-gradient(${dir}, rgba(255,255,255,.55) 0, rgba(255,255,255,.18) 1.5px, rgba(255,255,255,0) 10px)`;
  const V = (dir) => `linear-gradient(${dir}, rgba(${S},.16) 0, rgba(${S},.06) 2px, rgba(${S},0) 10px)`;
  const set = (id, side, bg) => { const s = $(id).style; s.left = side === "l" ? "0px" : "auto"; s.right = side === "r" ? "0px" : "auto"; s.background = bg; s.height = H + "px"; };
  set("edgeLm", "l", M("to right")); set("edgeLv", "l", V("to right"));
  set("edgeRm", "r", M("to left")); set("edgeRv", "r", V("to left"));
  $("seam").style.height = H + "px";
}

// ===== 剑兰的摆法 =====
const JIT = [[0, 0, 0], [0, 0, 0], [1.4, 2.0, 0.32], [-1.1, -1.4, -0.22], [1.8, 1.1, 0.28], [-0.6, -2.2, -0.36], [0.9, 0.8, 0.14], [-1.6, 1.8, -0.28]];
// 翻开以后札子放大了、挪到正中，剑兰照她原来的比例跟着放大会出屏。样子里做了三种给她挑（底下那一排小字换着看）：
//   peek   露一截：剑兰往右让到屏幕外头，只在屏幕右边露几朵花
//   corner 搭角：剑兰缩小一些，斜搭在札子右下角
//   fade   淡出：翻开的时候剑兰淡下去，合上再回来
// 03:46 她定了：剑兰缩小，占札子右下角一小块，那一块不排字（nook）。前面三种留着不用
let GLMODE = "nook";
let RP = {};
function fitPose(r, z, place) {
  const p = { x: 0, y: 0, r, z };
  const e = extent(p), bw = e.x1 - e.x0, bh = e.y1 - e.y0;
  const [dx, dy] = place(e, bw, bh);
  p.x = dx; p.y = dy;
  return p;
}
function readPoses() {
  RP = {
    peek: fitPose(OPEN_DR + 9, 0.92, (e, bw, bh) => [SR - bw * 0.17 - e.x0, SB + bh * 0.1 - e.y1]), // 字排宽到纸边了，叶子别搭到字上
    corner: fitPose(OPEN_DR + 34, 0.5, (e, bw, bh) => [W + (SR - W) * 0.55 + bw * 0.12 - e.x1, SB - 8 - e.y1]),
    fade: fitPose(OPEN_DR + 6, 0.92, (e, bw, bh) => [SR - bw * 0.5 - e.x0, SB + bh * 0.02 - e.y1]),
    // 她圈的：从札子右下角往右上斜，下面那头在纸底略下、上面那头略出纸的右边，长约札子高的五分之一
    nook: fitPose(11, 0.28, (e, bw, bh) => [W + Math.round(W * 0.035) - e.x1, H + Math.round(H * 0.01) - e.y1]),
  };
}
function home(k, w = W, h = H) {
  if (k <= 0) return { x: 0, y: 0, r: 0, z: 1 };
  const j = GLMODE === "nook" ? [0, 0, 0] : JIT[k % JIT.length], u = w / 240, p = RP[GLMODE] || RP.peek;
  return { x: p.x + j[0] * u, y: p.y + j[1] * u, r: p.r + j[2], z: p.z };
}
const glPose = { x: 0, y: 0, r: 0, z: 1 };
let glTween = null;        // 松手以后那一段
let glFollow = null;       // 拖着的时候它往哪儿去
let wiggle = null;

function setGL() {
  let x = glPose.x, y = glPose.y, r = glPose.r;
  if (wiggle) { const w = wiggle.v; if (wiggle.kind === "shiver") { r += 1.5 * w; x += 0.5 * w; } else { x += 1.4 * w; y -= 0.4 * w; r += 0.7 * w; } }
  glEl.style.transform = `translate(${(glT.x + x).toFixed(2)}px, ${(glT.y + y).toFixed(2)}px) rotate(${(GL_ROT + r).toFixed(3)}deg) scale(${(glPose.z == null ? 1 : glPose.z).toFixed(4)})`;
  glEl.style.opacity = GLMODE === "fade" ? (1 - clamp(pos / 0.6, 0, 1)).toFixed(3) : "1";
}

// ===== 画一帧 =====
let pos = 0;               // 翻到哪儿了：整数是停在那一折，小数是正在合上一折、展开下一折
let bump = 0;              // 翻到头了往外拽的那一点
const sliverW = (n) => n <= 0 ? 0 : n < 1 ? 8.5 * n : Math.min(17, 5.5 + 3 * n);
let shown = [];

function render() {
  const P = clamp(pos, 0, N);
  let j = Math.floor(P), f = P - j;
  if (j >= N) { j = N - 1; f = 1; }
  const vis = clamp(P * 1.4, 0, 1); // 合着的时候两边不露纸边

  // 只摆出看得见的两折
  const want = new Set();
  const L = panels[j], R = panels[j + 1];
  const wl = W * (1 - f), wr = W * f;
  if (wl > 0.3) want.add(j);
  if (wr > 0.3) want.add(j + 1);
  for (const i of shown) if (!want.has(i)) panels[i].el.style.visibility = "hidden";
  shown = [...want];

  const m = isMountain(j);
  const thL = Math.acos(clamp(1 - f, 0, 1)), thR = Math.acos(clamp(f, 0, 1));
  if (want.has(j)) {
    L.el.style.visibility = "visible";
    L.el.style.transform = `translateX(0px) scaleX(${(1 - f).toFixed(5)})`;
    // 左边这折往左合：山折的时候它朝光，亮一点；谷折背光，暗一点
    const s = Math.sin(thL);
    L.tint.style.opacity = (m ? 0.42 * s : 0.95 * s).toFixed(3);
    L.tint.style.background = m
      ? `linear-gradient(to right, rgba(255,255,255,.10), rgba(255,255,255,.42))`
      : `linear-gradient(to right, rgba(${S},.05), rgba(${S},.17))`;
  }
  if (want.has(j + 1)) {
    R.el.style.visibility = "visible";
    R.el.style.transform = `translateX(${(W * (1 - f) - (f < 1 ? 0.6 : 0)).toFixed(2)}px) scaleX(${(f + (f < 1 ? 0.6 / W : 0)).toFixed(5)})`;
    const s = Math.sin(thR);
    R.tint.style.opacity = (m ? 0.95 * s : 0.42 * s).toFixed(3);
    R.tint.style.background = m
      ? `linear-gradient(to left, rgba(${S},.05), rgba(${S},.17))`
      : `linear-gradient(to left, rgba(255,255,255,.10), rgba(255,255,255,.42))`;
  }
  // 折到一半的那道折痕
  const seam = $("seam");
  if (f > 0 && f < 1) {
    const o = Math.min(1, f * 10, (1 - f) * 10);
    seam.style.left = (W * (1 - f)) + "px";
    seam.style.opacity = o.toFixed(3);
    seam.style.background = m
      ? `linear-gradient(to right, rgba(255,255,255,0) 0, rgba(255,255,255,.55) 7.5px, rgba(${S},.12) 8.5px, rgba(${S},.04) 11px, rgba(${S},0) 16px)`
      : `linear-gradient(to right, rgba(${S},0) 2px, rgba(${S},.07) 6.5px, rgba(${S},.2) 8px, rgba(${S},.07) 9.5px, rgba(${S},0) 14px)`;
  } else seam.style.opacity = 0;

  // 札子左右两条边：哪道折痕，山还是谷
  const typeL = (k) => (k < 0 ? null : isMountain(k));
  const typeR = (k) => (k > N - 1 ? null : isMountain(k));
  const mixEdge = (a, b, t) => { // a、b：true 山 / false 谷 / null 没有折痕
    let mm = 0, vv = 0;
    if (a === true) mm += 1 - t; else if (a === false) vv += 1 - t;
    if (b === true) mm += t; else if (b === false) vv += t;
    return [mm, vv];
  };
  const [lm, lv] = mixEdge(typeL(j - 1), typeL(j), f);
  const [rm, rv] = mixEdge(typeR(j), typeR(j + 1), f);
  $("edgeLm").style.opacity = (lm * vis).toFixed(3); $("edgeLv").style.opacity = (lv * vis).toFixed(3);
  $("edgeRm").style.opacity = (rm * vis).toFixed(3); $("edgeRv").style.opacity = (rv * vis).toFixed(3);

  // 两边露出来的纸边：左边叠着前面几折，右边叠着后面几折
  const nL = j + f, nR = N - j - f;
  const sL = sliverW(nL) * vis, sR = sliverW(nR) * vis;
  stackL.style.left = (-sL) + "px"; stackL.style.width = sL + "px"; stackL.style.height = H + "px";
  stackR.style.left = W + "px"; stackR.style.width = sR + "px"; stackR.style.height = H + "px";
  styleStack(stackL, nL, sL, lm, lv, "left");
  styleStack(stackR, nR, sR, rm, rv, "right");
  const sh = $("shadow");
  sh.style.left = (-sL) + "px"; sh.style.width = (W + sL + sR) + "px"; sh.style.height = H + "px";

  const v = view();
  scene.style.transform = `translate(${(v.x + bump).toFixed(2)}px, ${v.y.toFixed(2)}px) scale(${v.s.toFixed(5)})`;
  setGL();
  // 后面露着的另外两册：合着的时候看得见，一翻开就淡掉
  const closed = 1 - clamp(P * 2.2, 0, 1);
  for (const pk of peekEls) { pk.style.opacity = closed.toFixed(3); pk.style.pointerEvents = closed > 0.5 ? "auto" : "none"; }
  $("thick").style.opacity = closed.toFixed(3);
  syncBar();
}

function styleStack(el, n, w, mm, vv, side) {
  const dir = side === "left" ? "to left" : "to right"; // 从折痕往外
  const tone = el.firstChild;
  // 山折：外面那截背光，暗；谷折：外面那截朝上，亮一点、往外慢慢暗
  const a1 = (0.13 * mm + 0.03 * vv).toFixed(3), a2 = (0.06 * mm + 0.08 * vv).toFixed(3);
  tone.style.background = `linear-gradient(${dir}, rgba(${S},${a1}) 0, rgba(${S},${a2}) 100%)`;
  const plies = el._plies;
  const k = Math.min(4, Math.ceil(n));
  plies.forEach((p, i) => {
    const on = i < k ? clamp(n - i, 0, 1) : 0;
    const x = w * ((i + 1) / (k + 1)) * (0.75 + 0.25 * (i % 2));
    p.style.opacity = (on * 0.9).toFixed(3);
    p.style[side === "left" ? "right" : "left"] = x.toFixed(2) + "px";
    p.style[side === "left" ? "left" : "right"] = "auto";
    p.style.top = (0.6 * (i + 1)) + "px"; p.style.bottom = (0.6 * (i + 1)) + "px";
  });
}

// ===== 动 =====
function bezier(x1, y1, x2, y2) {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const sx = (t) => ((ax * t + bx) * t + cx) * t, sy = (t) => ((ay * t + by) * t + cy) * t;
  const dx = (t) => (3 * ax * t + 2 * bx) * t + cx;
  return (x) => {
    let t = x;
    for (let i = 0; i < 6; i++) { const e = sx(t) - x, d = dx(t); if (Math.abs(e) < 1e-5 || Math.abs(d) < 1e-6) break; t -= e / d; }
    t = clamp(t, 0, 1);
    return sy(t);
  };
}
const EASE_OUT = bezier(0.22, 0.61, 0.36, 1);       // 松手以后：干净的减速
const EASE_PAPER = bezier(0.42, 0.04, 0.26, 1);     // 点开的时候纸：慢起慢停
const EASE_GL_OPEN = bezier(0.3, 0.12, 0.24, 1);    // 剑兰让开：先动，最后才停
const EASE_GL = bezier(0.45, 0.0, 0.3, 1);          // 剑兰跟上：先赖一会儿，再慢慢过去

let paperTween = null;
function tweenPaper(to, dur, ease, delay = 0, done) {
  paperTween = { from: pos, to, dur, ease, t0: performance.now() + delay, done };
  kick();
}
function tweenGL(to, dur, ease, delay = 0) {
  glFollow = null;
  glTween = { from: { ...glPose }, to, dur, ease, t0: performance.now() + delay };
  kick();
}

let raf = 0, lastT = 0;
function kick() { if (!raf) { lastT = performance.now(); raf = requestAnimationFrame(frame); } }
function frame(now) {
  raf = 0;
  const dt = Math.min(64, now - lastT); lastT = now;
  let busy = false;
  if (paperTween) {
    const tw = paperTween, u = clamp((now - tw.t0) / tw.dur, 0, 1);
    if (now >= tw.t0) pos = lerp(tw.from, tw.to, tw.ease(u));
    if (u >= 1) { pos = tw.to; paperTween = null; tw.done && tw.done(); if (!paperTween) landed(); } else busy = true;
  }
  if (bumpBack) {
    bump *= Math.exp(-dt / 70);
    if (Math.abs(bump) < 0.05) { bump = 0; bumpBack = false; } else busy = true;
  }
  if (glTween) {
    const tw = glTween, u = clamp((now - tw.t0) / tw.dur, 0, 1), e = now >= tw.t0 ? tw.ease(u) : 0;
    glPose.x = lerp(tw.from.x, tw.to.x, e); glPose.y = lerp(tw.from.y, tw.to.y, e); glPose.r = lerp(tw.from.r, tw.to.r, e); glPose.z = lerp(tw.from.z, tw.to.z, e);
    if (u >= 1) glTween = null; else busy = true;
  } else if (glFollow) {
    const k = 1 - Math.exp(-dt / 125); // 慢半拍
    glPose.x += (glFollow.x - glPose.x) * k; glPose.y += (glFollow.y - glPose.y) * k; glPose.r += (glFollow.r - glPose.r) * k; glPose.z += (glFollow.z - glPose.z) * k;
    if (Math.abs(glFollow.x - glPose.x) + Math.abs(glFollow.y - glPose.y) + Math.abs(glFollow.r - glPose.r) + Math.abs(glFollow.z - glPose.z) * 100 > 0.01) busy = true;
  }
  if (wiggle) {
    const u = (now - wiggle.t0) / wiggle.dur;
    if (u >= 1) wiggle = null;
    else if (wiggle.kind === "shiver") { wiggle.v = u < 0 ? 0 : Math.sin(Math.PI * 9 * u) * Math.pow(1 - u, 1.7); busy = true; } // 被碰了一下：抖几下、越抖越轻
    else { wiggle.v = u < 0 ? 0 : Math.sin(Math.PI * u) * (1 - 0.25 * u); busy = true; }
  }
  if (dragging) busy = true;
  render();
  if (busy) kick();
}

// 拖着的时候，剑兰该往哪儿
function followTarget(p0, p) {
  const k = Math.round(p0);
  if (k === 0 || (k === 1 && p < 1)) {
    // 封面和第一折之间：跟着打开了多少走；从封面拖开的时候它先让一步
    const o = clamp(p, 0, 1);
    const lead = k === 0 && o > 0.002 ? 0.22 + 0.78 * o : o;
    const a = home(0), b = home(1), t = EASE_PAPER(clamp(lead, 0, 1));
    return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), r: lerp(a.r, b.r, t), z: lerp(a.z, b.z, t) };
  }
  const h = home(k), d = clamp(p - k, -1, 1);
  // 纸从它底下往左走（往后翻）/往右走（往前翻），它被带着挪一点点
  if (d > 0) return { x: h.x - 0.05 * W * d, y: h.y + 0.006 * H * d, r: h.r - 0.7 * d, z: h.z };
  return { x: h.x - 0.034 * W * d, y: h.y + 0.003 * H * d, r: h.r - 0.45 * d, z: h.z };
}

// ===== 手 =====
let dragging = false, pending = null, bumpBack = false, touched = false;
let samples = [];
stage.addEventListener("pointerdown", (e) => {
  if (pending || dragging) return;
  if (e.target.closest && e.target.closest(".peek")) return; // 后面露着的那两册自己管
  touched = true; if (!(wiggle && wiggle.kind === "shiver")) wiggle = null;
  pending = { id: e.pointerId, x: cx(e), y: cy(e), t: performance.now(), p0: pos };
  samples = [{ x: cx(e), t: performance.now() }];
});
stage.addEventListener("pointermove", (e) => {
  if (!pending || e.pointerId !== pending.id) return;
  const dx = cx(e) - pending.x, dy = cy(e) - pending.y;
  if (!dragging) {
    if (Math.abs(dx) > 7 && Math.abs(dx) > Math.abs(dy) * 1.1) {
      dragging = true;
      // 正在动的那一下，从当前的样子接着拖
      paperTween = null; glTween = null;
      pending.p0 = pos; pending.x = cx(e); pending.sw = W * view().s; // 拖的时候按屏幕上札子有多宽来算
      try { stage.setPointerCapture(e.pointerId); } catch (_) {}
    } else if (Math.abs(dy) > 12) { pending = null; return; }
    else return;
  }
  samples.push({ x: cx(e), t: performance.now() }); if (samples.length > 12) samples.shift();
  const p0 = pending.p0;
  const lo = Math.max(0, Math.ceil(p0 - 1e-6) - 1), hi = Math.min(N, Math.floor(p0 + 1e-6) + 1);
  let p = p0 - (cx(e) - pending.x) / (pending.sw || W);
  // 翻到头：纸不动，整册往外让一点点就停
  if (p < 0) { bump = 9 * (1 - Math.exp(-(-p) * 2.6)); p = 0; }
  else if (p > N) { bump = -9 * (1 - Math.exp(-(p - N) * 2.6)); p = N; }
  else bump = 0;
  pos = clamp(p, lo, hi);
  glFollow = followTarget(p0, pos);
  kick();
});
function endPointer(e) {
  if (!pending || e.pointerId !== pending.id) return;
  const pd = pending; pending = null;
  if (!dragging) {
    const moved = Math.hypot(cx(e) - pd.x, cy(e) - pd.y);
    if (moved < 9 && performance.now() - pd.t < 600) tap(cx(e), cy(e), e.target);
    return;
  }
  dragging = false;
  if (bump) bumpBack = true;
  // 手速
  // 手速：只看最后一百毫秒
  let v = 0;
  const now = performance.now();
  samples.push({ x: cx(e), t: now });
  const recent = samples.filter((s) => now - s.t <= 100);
  if (recent.length > 1) { const a = recent[0], b = recent[recent.length - 1]; if (b.t - a.t > 8) v = (b.x - a.x) / (b.t - a.t); }
  const p0 = pd.p0;
  let to;
  if (Math.abs(p0 - Math.round(p0)) < 1e-3) {
    const k = Math.round(p0), d = pos - k;
    if (d > 0) to = (d > 0.3 || (v < -0.25 && d > 0.025)) ? k + 1 : k;
    else if (d < 0) to = (-d > 0.3 || (v > 0.25 && -d > 0.025)) ? k - 1 : k;
    else to = k;
  } else {
    to = v < -0.25 ? Math.ceil(pos) : v > 0.25 ? Math.floor(pos) : Math.round(pos);
  }
  to = clamp(to, 0, N);
  settle(to);
}
stage.addEventListener("pointerup", endPointer);
stage.addEventListener("pointercancel", endPointer);

function settle(to) {
  const dist = Math.abs(to - pos);
  // 一折一折翻照她原来的快慢；一下子隔了好多折（从里面合上）就哗啦一下翻过去，最多一秒出头，不一折一折等
  let dur = dist < 1e-4 ? 0 : (180 + 470 * Math.min(dist, 1) + 130 * Math.min(Math.max(dist - 1, 0), 4));
  if (to === 0 && dist > 0.3) dur += 160; // 回到封面要缩回去、挪回去，多给一点时间
  tweenPaper(to, dur || 1, EASE_OUT);
  // 剑兰：纸停稳了它才到，晚一点
  tweenGL(home(to), (dur || 1) + 90, EASE_GL);
}

function tap(x, y, target) {
  if (paperTween) return;
  const v = view(), rx = (x - v.x) / v.s, ry = (y - v.y) / v.s;
  // 点剑兰：花抖一下（她 03:27 改的：收藏夹放在剑兰上容易误触，挪到右上角）
  if ((GLMODE !== "fade" || pos < 0.3) && onGL(rx, ry)) { wiggle = { t0: performance.now(), dur: 900, v: 0, kind: "shiver" }; kick(); togglePop(); return; }
  const k = Math.round(pos);
  const onBook = rx >= 0 && rx <= W && ry >= 0 && ry <= H;
  if (k === 0) { if (onBook) { if (book().item.empty) showNote(EMPTY_SAY); else openCover(); } return; }
  if (!onBook) return;
  if (target && target.closest && target.closest("a,button")) return; // 链接和按钮自己管
  // 里面：点右边三分之一往后翻一折，点左边三分之一往前翻；点在图上（不靠右边）是放大看图
  if (rx > W * 0.64 && k < N) settle(k + 1);
  else if (target && target.closest && target.closest(".plate")) openZoom();
  else if (rx < W * 0.36 && k > 0) settle(k - 1);
}
function onGL(x, y) {
  // 点在剑兰外轮廓里头也算
  const pts = GL.hull.map((q) => glPoint(q, glPose));
  let inside = false;
  for (let i = 0, k = pts.length - 1; i < pts.length; k = i++) {
    const a = pts[i], b = pts[k];
    if ((a.y > y) !== (b.y > y) && x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}
function openCover() {
  if (book().item.empty) return;
  wiggle = null;
  // 剑兰先让开一点，纸再动；纸停了以后它再晚一点点停。上回读到一半的：翻开以后接着哗啦翻到那一折（她 12 月 1 日要的）
  tweenGL(home(1), 1000, EASE_GL_OPEN, 0);
  tweenPaper(1, 820, EASE_PAPER, 120, () => { const t = resumeFold(); if (t > 1) settle(t); });
}

// 键盘（电脑上试的时候）
window.addEventListener("keydown", (e) => {
  if (dragging) return;
  const k = Math.round(pos);
  if (!READY) return;
  if (e.key === "ArrowRight" || e.key === "PageDown") { if (k === 0) openCover(); else if (k < N) settle(k + 1); }
  else if (e.key === "ArrowLeft" || e.key === "PageUp") { if (k > 0) settle(k - 1); }
  else if ((e.key === "Enter" || e.key === " ") && k === 0) openCover();
});


// =====================================================
// 下面是这回添的：三册、分折、图那一折、出处那一折、译／原、收藏
// =====================================================
const peeksEl = $("peeks"), measure = $("measure");
let peekEls = [];
// 一册：item 是那一份（标题、出处、zh 译文、orig 原文、pic 图、keep 谁收的、rd 读到哪儿）；lang 眼下看的是译文还是原文
const mkBook = (it, tone) => ({ item: it, lang: it.rd && it.rd.l === "orig" && it.orig ? "orig" : "zh", tone, pages: {} });
let today = [], keptOnly = [];     // 桌上这几册（这三天捞回来的，新的在前）；只在收藏里的（三天以前收的）
let order = [];                    // 桌上的先后：头一个是最上面那一册
let guest = null;                  // 从收藏里拿出来看的那一册（不在桌上）
// 桌上一册都没有的时候摆一册空的：只有封面，点了说一句
const EMPTY = { item: { id: "", title: "", empty: true }, lang: "zh", tone: 0, pages: {} };
const book = () => guest || today[order[0]] || EMPTY;
function setBooks(d) {
  const desk = Array.isArray(d.desk) ? d.desk : [], kept = Array.isArray(d.kept) ? d.kept : [];
  const tones = tonesFor(desk);
  today = desk.map((it, i) => mkBook(it, tones[i]));
  keptOnly = kept.map((it) => mkBook(it, hashStr(it.id) % TONES.length));
  order = today.map((_, i) => i);
  guest = null;
}

// ---- 把一篇的字分成一折一折 ----
// 字里的 \f 是当初一段一段译的时候的分界（译文和原文在同样的地方断开），切换的时候照它对位置
function parasOf(text) {
  const out = []; let chunk = 0;
  for (const raw of String(text || "").split(/\n{2,}/)) {
    let t = raw;
    if (t.startsWith("\f")) { chunk++; t = t.slice(1); }
    t = t.replace(/\s*\n\s*/g, " ").trim();
    if (!t) continue;
    const short = Array.from(t).length <= 22 && !/[。！？.!?…:：,，；;]$/.test(t);
    out.push({ t, h: short && out.length > 0, chunk });
  }
  return out;
}
const CLOSERS = "，。、；：？！”’）》」』…,.;:?!)]";
function paginate(b, lang) {
  const it = b.item, en = lang === "orig" && it.lang === "latin";
  const box = textBox();
  measure.className = en ? "en" : ""; measure.lang = en ? "en" : "zh-Hans"; // 西文断词要知道是哪种文字
  Object.assign(measure.style, { width: box.w + "px", height: box.h + "px", fontSize: (en ? box.fs * EN_K : box.fs) + "px", lineHeight: String(en ? LH_EN : LH_ZH) });
  const paras = parasOf(lang === "orig" ? it.orig : it.zh);
  const firstBody = paras.findIndex((p) => !p.h); // 头一段正文：它的头一个字放大
  const fits = (parts) => { measure.innerHTML = parts.join(""); return measure.scrollHeight <= measure.clientHeight + 0.5; };
  const P = (t, cls) => `<p${cls ? ` class="${cls}"` : ""}>${esc(t)}</p>`;
  const meta = [it.by, it.site].filter(Boolean).join("　");
  const head = `<div class="head"><div class="t">${esc(it.title)}</div>${meta ? `<div class="m">${esc(meta)}</div>` : ""}<div class="rule"></div></div>`;
  const pages = [];
  const nk = nookFor(box), AV = nk ? nk.html : "";
  let cur = [AV, head], start = { p: 0, c: 0 };
  const flush = (np, nc) => { pages.push({ html: cur.join(""), p: start.p, c: start.c }); cur = [AV]; start = { p: np, c: nc }; };
  paras.forEach((para, pi) => {
    const chars = Array.from(para.t);
    let c = 0;
    while (c < chars.length) {
      const rest = chars.slice(c);
      const cls = (para.h ? "h" : "") + (c > 0 ? " cont" : "") + (pi === firstBody && c === 0 ? " first" : "");
      if (fits(cur.concat(P(rest.join(""), cls.trim())))) {
        // 小标题不落在一折的最底下（后面一行字都跟不上的话，挪到下一折去）
        if (para.h && cur.length > (AV ? 1 : 0) && !fits(cur.concat(P(rest.join(""), "h"), P("字字字字字字字字字字", "")))) { flush(pi, 0); continue; }
        cur.push(P(rest.join(""), cls.trim())); c = chars.length; break;
      }
      if (para.h) { if (cur.length > (AV ? 1 : 0)) { flush(pi, c); continue; } }
      // 这一折放不下整段：找最多能放几个字
      let lo = 0, hi = rest.length;
      while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (fits(cur.concat(P(rest.slice(0, mid).join(""), (cls + " cut").trim())))) lo = mid; else hi = mid - 1; }
      let k = lo;
      // 整段都放得下、只差段后那点空：整段放这一折（末行不撑开），下一段从下一折起
      if (k >= rest.length) { cur.push(P(rest.join(""), (cls + " last").trim())); flush(pi + 1, 0); break; }
      if (en) { let j = k; while (j > 0 && !/\s/.test(rest[j - 1])) j--; if (j > 0) k = j; } // 西文不从一个词中间断开
      else { while (k > 1 && CLOSERS.includes(rest[k])) k--; }                              // 句号逗号不放在下一折的开头
      if (k < (en ? 12 : 3) && cur.length > (AV ? 1 : 0)) { flush(pi, c); continue; }                       // 只塞得下两三个字：这一段整个挪到下一折
      if (k <= 0) k = Math.max(1, lo || 1);
      cur.push(P(rest.slice(0, k).join("").trimEnd(), (cls + " cut").trim()));
      c += k;
      flush(pi, c);
    }
  });
  if (cur.length > (AV ? 1 : 0)) pages.push({ html: cur.join(""), p: start.p, c: start.c });
  // 每一折开头在全文里是第几个字、落在哪一段译的分界里（切换的时候对位置用）
  const lens = paras.map((p) => Array.from(p.t).length);
  const before = []; let acc = 0; lens.forEach((n) => { before.push(acc); acc += n; });
  const chunkStart = []; paras.forEach((p, i) => { if (chunkStart[p.chunk] == null) chunkStart[p.chunk] = before[i]; });
  for (const pg of pages) { pg.off = (before[pg.p] || 0) + pg.c; pg.chunk = paras[pg.p] ? paras[pg.p].chunk : 0; }
  return { pages, total: acc, chunkStart, en };
}
function pagesOf(b, lang) { return b.pages[lang] || (b.pages[lang] = paginate(b, lang)); }

// 读到哪儿：记的不是第几折（换个屏幕折数就变），是“第几段译的分界里、走了几成”，换着看译文原文也照这个对
function rdOf(b, k) {
  const pg = pagesOf(b, b.lang), ti = k - firstText;
  if (ti < 0 || ti >= pg.pages.length) return null;
  const p = pg.pages[ti], s = pg.chunkStart[p.chunk] || 0, e = pg.chunkStart[p.chunk + 1] != null ? pg.chunkStart[p.chunk + 1] : pg.total;
  return { l: b.lang, c: p.chunk, f: e > s ? Math.round(((p.off - s) / (e - s)) * 10000) / 10000 : 0 };
}
function foldOf(b, rd) {
  const pg = pagesOf(b, b.lang);
  if (!rd || !pg.pages.length) return -1;
  const s = pg.chunkStart[rd.c] != null ? pg.chunkStart[rd.c] : pg.total, e = pg.chunkStart[rd.c + 1] != null ? pg.chunkStart[rd.c + 1] : pg.total;
  const want = s + clamp(rd.f, 0, 1) * (e - s);
  // 几成是取整过的（存四位），差个一两个字也算到了那一折
  const slack = Math.max(2, (e - s) * 0.0002);
  let idx = 0; pg.pages.forEach((p, i) => { if (p.off <= want + slack) idx = i; });
  return firstText + idx;
}
const resumeFold = () => { const b = book(); return b.item.rd ? foldOf(b, b.item.rd) : -1; };
let lastSaid = "";
function landed() {
  const b = book(), it = b.item, k = Math.round(pos);
  if (it.empty || Math.abs(pos - k) > 1e-3) return;
  let m = null;
  if (k === N && N > 1) { if (it.rd) { delete it.rd; m = { db: "pos", id: it.id, done: true }; } }
  else { const rd = rdOf(b, k); if (rd) { it.rd = rd; m = { db: "pos", id: it.id, ...rd }; } }
  if (!m) return;
  const key = JSON.stringify(m);
  if (key !== lastSaid) { lastSaid = key; say(m); }
}

// ---- 把眼下这一册搭出来：封面、图那一折（有图才有）、一折一折的字、出处那一折 ----
let firstText = 1;
function loadBook() {
  if ($("thick")) setTimeout(buildThick, 0);
  const b = book(), it = b.item, tone = TONES[b.tone];
  document.documentElement.style.setProperty("--cover", tone.cover);
  document.documentElement.style.setProperty("--leaf", tone.leaf);
  const pg = pagesOf(b, b.lang), box = textBox();
  const kinds = [{ k: "cover" }];
  if (it.pic) kinds.push({ k: "plate" });
  firstText = kinds.length;
  pg.pages.forEach((p) => kinds.push({ k: "text", html: p.html }));
  kinds.push({ k: "end" });
  N = kinds.length - 1;
  panelsEl.innerHTML = ""; panels = []; shown = [];
  kinds.forEach((kd, i) => {
    const p = document.createElement("div");
    p.className = "panel" + (i === 0 ? " cover" : "");
    p.style.backgroundImage = TEX.paper;
    const rr = rnd(100 + i);
    p.style.backgroundPosition = `${Math.round(rr() * 240)}px ${Math.round(rr() * 240)}px`;
    p.style.width = W + "px"; p.style.height = H + "px";
    p.style.clipPath = deckle(W, H, 300 + i, i === 0 ? cornerR() : 0);
    if (kd.k === "cover") {
      p.setAttribute("role", "button"); p.setAttribute("aria-label", "打开这一册：" + it.title);
      p.innerHTML = `<div class="slip"><div class="r1"></div><div class="r2"></div></div><div class="rim"></div>`;
      slipInto(p, W, H);
    } else if (kd.k === "plate") {
      // 头一折：图尽量大（撑满这一折的宽，只留窄窄一圈边；竖图撑到七成多高），紧跟着底下一行字：有图注写图注，没有写标题
      const nkTop = GLMODE === "nook" && RP.nook ? Math.min(...GL.hull.map((q) => glPoint(q, RP.nook).y)) : H * 0.9;
      const mx = Math.round(W * 0.055), top = Math.round(H * 0.05), bot = Math.round(Math.max(H * 0.1, H - nkTop + 10));
      p.innerHTML = `<div class="pl" style="left:${mx}px;right:${mx}px;top:${top}px;bottom:${bot}px">` +
        `<div class="plate"><img alt="" draggable="false" src="${it.pic}" data-mw="${W - mx * 2}" data-mh="${Math.round(H * 0.72)}" style="width:${W - mx * 2}px"></div>` +
        `<div class="cap" style="font-size:${(box.fs * 0.9).toFixed(1)}px">${esc(it.cap || it.title)}</div></div>`;
    } else if (kd.k === "text") {
      const en = pg.en;
      p.innerHTML = `<div class="txt${en ? " en" : ""}" lang="${en ? "en" : "zh-Hans"}" style="left:${box.x}px;top:${box.y}px;width:${box.w}px;height:${box.h}px;font-size:${(en ? box.fs * EN_K : box.fs).toFixed(2)}px;line-height:${en ? LH_EN : LH_ZH}">${kd.html}</div>`;
    } else {
      p.innerHTML = `<div class="colophon" style="left:${box.x}px;top:${Math.round(H * 0.2)}px;width:${box.w}px;font-size:${box.fs.toFixed(2)}px"></div>`;
    }
    // 页码：她 03:27 说拿掉或者改成小的阿拉伯数字。改成小的，带上一共几折
    if (i > 0) p.insertAdjacentHTML("beforeend", `<div class="folio num" style="bottom:${Math.round(H * 0.02)}px">${i} / ${kinds.length - 1}</div>`);
    p.insertAdjacentHTML("beforeend", `<div class="tint"></div>`);
    panelsEl.appendChild(p);
    panels.push({ el: p, tint: p.querySelector(".tint"), kind: kd.k });
  });
  fillColophon();
  // 图照它自己的宽高比放到最大：横图撑满这一折的宽，竖图撑到七成多高
  const im = panelsEl.querySelector(".plate img");
  if (im) {
    const fit = () => { const nw = im.naturalWidth || 2, nh = im.naturalHeight || 1, mw = +im.dataset.mw, mh = +im.dataset.mh, s = Math.min(mw / nw, mh / nh); im.style.width = Math.round(nw * s) + "px"; im.style.height = Math.round(nh * s) + "px"; };
    if (im.complete && im.naturalWidth) fit(); else im.addEventListener("load", fit);
  }
}
const WHO = { her: "她", him: "他" };
function fillColophon() {
  const it = book().item, el = panelsEl.querySelector(".colophon");
  if (!el) return;
  el.innerHTML = `<div class="k">出处</div><div class="v">${esc(it.site)}<br><span class="note">${esc(it.org)}</span></div>` +
    `<div class="k">原文</div><div class="v"><button data-act="src" class="lnk">去那边看原文</button></div>` +
    `<div class="k">哪天的</div><div class="v">${esc(it.day)}</div>` +
    `<div class="k">收藏</div><div class="v">${it.keep ? `收着了<span class="seal ${it.keep.who}">${WHO[it.keep.who]}</span>　<button data-act="unkeep">不留了</button>` : `<button data-act="keep">留下这一册</button><div class="note" style="margin-top:.5em">没收藏的，三天以后就没了</div>`}</div>`;
  el.querySelectorAll("button").forEach((bt) => bt.addEventListener("click", () => (bt.dataset.act === "src" ? say({ db: "open", id: it.id }) : toggleKeep(bt.dataset.act === "keep"))));
}

// ---- 后面露着的另外两册 ----
// 合着的一册底下那几层：封面右下错开一点点露出来的纸边，一层比一层暗一点，看得出这一册有厚度
const PLY_N = 4;
// 一层比一层暗一点：直接把颜色调暗（不用 filter: brightness，iPhone 上 filter 叠 clip-path 靠不住）
function dim(hex, k) {
  const n = parseInt(hex.slice(1), 16), f = (v) => Math.round(v * k);
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}
function plies(seed, leaf) {
  let s = "";
  for (let i = PLY_N; i >= 1; i--) {
    const dx = (0.9 * i).toFixed(2), dy = (1.25 * i).toFixed(2);
    s += `<div class="ply2" style="width:${W}px;height:${H}px;transform:translate(${dx}px,${dy}px);background-color:${dim(leaf, 1 - 0.028 * i)};clip-path:${deckle(W, H, seed + i * 7, cornerR())}"></div>`;
  }
  return s;
}
function buildThick() {
  const b = book(), t = TONES[b.tone] || TONES[0], th = $("thick");
  th.style.width = W + "px"; th.style.height = H + "px";
  th.innerHTML = plies(900, t.leaf);
}
function buildPeeks() {
  peeksEl.innerHTML = ""; peekEls = [];
  peeksEl.style.width = W + "px"; peeksEl.style.height = H + "px";
  buildThick();
  const rest = guest ? today.map((_, i) => i) : order.slice(1);
  // 从远到近画：越靠后的那一册露得越多、越往左上
  rest.slice(0, 2).reverse().forEach((bi, n, arr) => {
    const depth = arr.length - n; // 2 是最后面那一册，1 是紧挨着的
    // 一册：底下几层纸边，上面封面（封面自己带毛边、圆角；影子是 #peeks 上的 drop-shadow 给的，clip-path 会把 box-shadow 剪掉）
    const g = document.createElement("div");
    g.className = "pk";
    g.style.width = W + "px"; g.style.height = H + "px";
    g.style.transform = `translate(${-Math.round(W * PEEK_DX) * depth}px, ${-Math.round(H * PEEK_DY) * depth}px) rotate(${-PEEK_R * depth}deg)`;
    const tone = TONES[today[bi].tone];
    // 最底下垫影子（跟封面一样大、一样圆的角），上面几层纸边
    const R = cornerR().toFixed(1);
    g.innerHTML = `<div class="pksh" style="width:${W}px;height:${H}px;border-radius:${R}px"></div>` + plies(600 + bi * 31, tone.leaf);
    const d = document.createElement("div");
    d.className = "peek";
    d.style.width = W + "px"; d.style.height = H + "px";
    d.style.backgroundColor = tone.cover; d.style.backgroundImage = TEX.paper;
    d.style.clipPath = deckle(W, H, 500 + bi, cornerR());
    d.setAttribute("role", "button"); d.setAttribute("aria-label", "换这一册：" + today[bi].item.title);
    d.innerHTML = `<div class="slip"><div class="r1"></div><div class="r2"></div></div><div class="rim"></div>`;
    slipInto(d, W, H);
    d.addEventListener("click", () => bringFront(bi));
    g.appendChild(d);
    peeksEl.appendChild(g); peekEls.push(g);
  });
}
function bringFront(bi) {
  if (Math.round(pos) !== 0 || paperTween || dragging) return;
  guest = null;
  const top = order[0];
  order = [bi].concat(order.filter((x) => x !== bi && x !== top), top === bi ? [] : [top]);
  loadBook(); buildPeeks(); pos = 0; Object.assign(glPose, home(0)); render();
  // 换上来的那一册轻轻落一下
  for (const el of [panelsEl, $("shadow"), $("thick")]) el.animate([{ transform: `translate(${-Math.round(W * 0.05)}px,${-Math.round(H * 0.015)}px)` }, { transform: "translate(0,0)" }], { duration: 300, easing: "cubic-bezier(.22,.61,.36,1)" });
}
function geomChanged() {
  for (const b of today.concat(keptOnly)) b.pages = {};
  const at = pos;
  loadBook(); buildPeeks();
  pos = clamp(at, 0, N);
}

// ---- 顶上那一条：回去、译／原、收藏 ----
// （译／原、书签、收藏夹都挪进右上角那四个圆键了，见 syncBar）
let barKey = "";
// 03:40 她的主意：点一下剑兰，右上角 q 弹地弹出四个圆键（译、原、收藏、收藏夹），再点一下收回去。
// 合着的时候只有收藏夹；原文本来是中文的那一份没有译、原两个
const pop = $("pop");
let popOpen = false;
function syncBar() {
  const b = book(), it = b.item, open = pos > 0.5;
  tryEl.classList.toggle("off", !open);
  const key = [open, it.id, b.lang, !!it.keep, it.keep && it.keep.who, popOpen].join("|");
  if (key === barKey) return;
  barKey = key;
  const show = { zh: open && !!it.orig, orig: open && !!it.orig, keep: open, fav: true };
  const vis = [...pop.querySelectorAll(".pb")].filter((el) => { const s = show[el.dataset.act]; el.classList.toggle("hide", !s); return s; });
  const n = vis.length;
  // 每个键从右上角那一点弹出来：离角越远，弹得越晚；收的时候反过来，最远的先回
  vis.forEach((el, k) => { el.style.setProperty("--dx", ((n - 1 - k) * 46) + "px"); el.style.setProperty("--i", n - 1 - k); el.style.setProperty("--j", k); });
  pop.querySelector('[data-act="zh"]').classList.toggle("on", b.lang === "zh");
  pop.querySelector('[data-act="orig"]').classList.toggle("on", b.lang === "orig");
  const kb = pop.querySelector('[data-act="keep"]');
  kb.querySelector("path").setAttribute("fill", it.keep ? (it.keep.who === "him" ? "#5a6b86" : "#a5524a") : "none");
  kb.setAttribute("aria-label", it.keep ? "收着了（" + WHO[it.keep.who] + "收的），点了不留" : "收藏");
  pop.classList.toggle("on", popOpen);
}
function togglePop(on) { popOpen = on == null ? !popOpen : on; barKey = ""; syncBar(); }
pop.addEventListener("click", (e) => {
  const el = e.target.closest && e.target.closest(".pb");
  if (!el || !popOpen) return;
  const a = el.dataset.act;
  if (a === "fav") openFav();
  else if (a === "keep") toggleKeep(!book().item.keep);
  else switchLang(a);
});
// 译／原：整篇换，不回到开头。眼下这一折开头落在第几段译的分界里、在那一段里走了几成，换过去找同一个地方
function switchLang(want) {
  const b = book();
  if (!b.item.orig || paperTween || dragging || !want || want === b.lang) return;
  const k = Math.round(pos), from = pagesOf(b, b.lang), to = b.lang === "zh" ? "orig" : "zh";
  let target = k;
  const ti = k - firstText;
  if (ti >= 0 && ti < from.pages.length) {
    const pg = from.pages[ti], other = pagesOf(b, to);
    const s0 = from.chunkStart[pg.chunk] || 0, e0 = from.chunkStart[pg.chunk + 1] != null ? from.chunkStart[pg.chunk + 1] : from.total;
    const frac = e0 > s0 ? (pg.off - s0) / (e0 - s0) : 0;
    const s1 = other.chunkStart[pg.chunk] != null ? other.chunkStart[pg.chunk] : other.total, e1 = other.chunkStart[pg.chunk + 1] != null ? other.chunkStart[pg.chunk + 1] : other.total;
    const want = s1 + frac * (e1 - s1);
    let idx = 0; other.pages.forEach((p, i) => { if (p.off <= want + 0.5) idx = i; });
    target = firstText + idx;
  } else if (k > firstText) target = 1e9; // 在出处那一折：换过去还在出处那一折
  b.lang = to;
  loadBook();
  pos = clamp(target, 0, N); Object.assign(glPose, home(pos)); barKey = ""; render();
  panelsEl.animate([{ opacity: 0.25 }, { opacity: 1 }], { duration: 220, easing: "ease-out" });
  landed();
}
function toggleKeep(on) {
  const it = book().item;
  if (it.empty) return;
  if (on) it.keep = { who: "her", at: Date.now() }; else delete it.keep;
  say({ db: "keep", id: it.id, on: !!on });
  barKey = ""; syncBar(); fillColophon();
}

$("back").addEventListener("click", () => {
  if (pos > 0.5) { settle(0); return; }           // 翻开着：先合上
  if (guest) { guest = null; loadBook(); buildPeeks(); pos = 0; render(); return; } // 收藏里拿出来的那一册：放回去
  say({ db: "back" });                                                              // 合着的：回南衙
});

// ---- 一句小字 ----
const EMPTY_SAY = "邸报还没捞回来：家里笔记本开着的话，每天早上八点以后出门";
let noteT = 0;
function showNote(t) { const n = $("note"); n.textContent = t; n.classList.add("on"); clearTimeout(noteT); noteT = setTimeout(() => n.classList.remove("on"), 2600); }

// ---- 放大看图 ----
const zoom = $("zoom");
function openZoom() { const it = book().item; zoom.querySelector("img").src = it.pic; zoom.querySelector(".zc").textContent = it.cap || it.title; zoom.classList.add("on"); }
zoom.addEventListener("click", () => zoom.classList.remove("on"));

// ---- 收藏（点剑兰进来）----
const fav = $("fav"), favlist = $("favlist");
function openFav() {
  const all = today.concat(keptOnly).filter((b) => b.item.keep);

  favlist.innerHTML = all.length ? "" : `<div class="empty">还没有收着的</div>`;
  all.sort((a, b) => (a.item.day < b.item.day ? 1 : -1)).forEach((b) => {
    const it = b.item, r = document.createElement("div");
    r.className = "row";
    r.innerHTML = `<div class="spine" style="background-color:${TONES[b.tone].cover};background-image:${TEX.paper}"></div><div><div class="tt">${esc(it.title)}<span class="seal ${it.keep.who}">${WHO[it.keep.who]}</span></div><div class="mm">${esc(it.site)}　${esc(it.day)}</div></div>`;
    r.addEventListener("click", () => {
      fav.classList.remove("on");
      const ti = today.indexOf(b);
      if (ti >= 0) { guest = null; order = [ti].concat(order.filter((x) => x !== ti)); } else guest = b;
      loadBook(); buildPeeks(); pos = 0; Object.assign(glPose, home(0)); barKey = ""; render();
      setTimeout(openCover, 180);
    });
    favlist.appendChild(r);
  });
  fav.classList.add("on");
}
$("favclose").addEventListener("click", () => fav.classList.remove("on"));


const tryEl = $("try"); // 样子里换比例的那一排，这里不用（syncBar 里还碰它一下）

window.addEventListener("resize", () => { if (READY) layout(); });
const quiet = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
// 字：思源宋体是一块一块按字取的（开封府打包时挂上的那一张样式表）。分折是照字量出来的，字没到就量会量错：
// 头一回摆之前，把这几册要用的字先取来（最多等六秒，取不到就照手头的字排）；后来才到的字（比如翻收藏里的那几册）到了再重排一遍
const SERIF = '16px "Noto Serif SC"';
async function fontsFor(books) {
  try {
    if (!document.fonts || !document.fonts.load) return;
    const all = [...(books.desk || []), ...(books.kept || [])].map((it) => [it.title, it.site, it.org, it.by, it.cap, it.day, it.zh].join("")).join("") + EMPTY_SAY + "出处原文去那边看哪天的收藏收着了不留留下这一册没收藏的三天以后就没了合上她他还没有收着的0123456789/";
    const text = [...new Set(Array.from(all))].join("");
    await Promise.race([document.fonts.load(SERIF, text), new Promise((r) => setTimeout(r, 6000))]);
  } catch (_) {}
}
let refit = 0;
if (document.fonts && document.fonts.addEventListener)
  document.fonts.addEventListener("loadingdone", () => {
    clearTimeout(refit);
    refit = setTimeout(() => {
      if (!READY || dragging || paperTween) return;
      const k = Math.round(pos);
      layout();
      pos = Math.min(k, N); Object.assign(glPose, home(pos)); barKey = ""; render();
    }, 250);
  });
window.addEventListener("message", async (e) => {
  const m = e.data || {};
  if (e.source !== parent || m.tk !== TK || !TK) return;
  if (m.db === "setup") {
    const first = !READY;
    HOST = { safeT: Number(m.safeT) || 0, safeB: Number(m.safeB) || 0 };
    if (first || m.books) { setBooks(m.books || {}); await fontsFor(m.books || {}); }
    READY = true;
    const k = first ? 0 : Math.round(pos);
    layout();
    pos = Math.min(k, N); Object.assign(glPose, home(pos)); barKey = ""; render();
    if (first) {
      say({ db: "ready" });
      // 进门 0.8 秒，剑兰轻轻动一下，只一次
      if (!quiet) setTimeout(() => { if (!touched && pos === 0) { wiggle = { t0: performance.now(), dur: 1100, v: 0 }; kick(); } }, 800);
    }
  } else if (m.db === "keeps" && READY) {
    // 别处收了、不留了（他收的、另一台设备上收的）：只改记号，不重排
    const map = m.map || {};
    for (const b of today.concat(keptOnly)) if (b.item.id in map) { if (map[b.item.id]) b.item.keep = map[b.item.id]; else delete b.item.keep; }
    barKey = ""; syncBar(); fillColophon();
  }
});
say({ db: "hello" });

// 测试用：外面可以直接摆到某个位置看
window.__dibao = { get ready() { return READY; }, resumeFold, book, pagesOf, get N() { return N; }, get firstText() { return firstText; }, bringFront, openFav, set(p) { pos = p; const t = followTarget(Math.floor(p), p); Object.assign(glPose, Number.isInteger(p) ? home(p) : t); render(); }, get pos() { return pos; }, open: openCover, layout: () => ({ W, H, RATIO, S0, Xc, Yc, Xr, Yr, view: view() }), get mode() { return GLMODE; }, get popOpen() { return popOpen; }, togglePop, state: () => ({ pos, gl: { ...glPose }, w: wiggle ? wiggle.v : 0, wk: wiggle ? wiggle.kind || "hint" : "", t: performance.now() }) };
})();
