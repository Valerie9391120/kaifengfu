// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Required Notice: Copyright (c) 2026 sibylsea-hub (https://github.com/sibylsea-hub)
//
// 触感空间 · 触摸面：记下每一笔、停手以后翻译、画面上回应一下。
// 记笔画、估轻重、震动的做法照 sibylsea-hub/touch-space 的 web/touch-surface.js（许可证见
// source/licenses/touch-space-LICENSE.md，只许非商用）。画面是另写的：那边是拿 WebGL 把一张底图扭着变形，
// 这里盖在真的聊天记录上面，底下的页面扭不了，只在一张透明的画布上画：
//   水纹：按下落一滴，滑动时每隔 22 落一滴，每滴一两道圈往外走（150/秒，1.6 秒散完）
//   小螃蟹：按下原地蹦出来一只瞪圆眼的；滑动时沿着轨迹隔一小段蹦一只（蹦出点照滑速往前预判补事件延迟），
//     随机表情，落地压扁弹起，站一会儿顺着滑的方向抛落；按住不动是喷泉，从指尖上方持续往外喷小蟹
//     （偶尔爱心眼、偶尔一颗小爱心），松手就停（见 crab.js）
//   狐狐：蹦法、喷泉、抛落全同小螃蟹，蹦出来的换成她拼的十件 OOTD 小人随机换装（见 fox.js；12 月 4 日 05:04 她要的）
//   （皮肤、不画两种 12 月 3 日她定了删掉，只留水纹，另加小螃蟹）
// 只在有东西在动的时候跑，静下来擦干净、一帧都不画。

import { drawCrab, drawHeart, drawSpark, pickPose, CRAB_W, CRAB_H } from "./crab.js";
import { FOXES, foxSprite } from "./fox.js";

const MAX_DROPS = 40, MAX_CRABS = 40, MAX_HEARTS = 18;
// 蹦出 0.1s、活 0.58s（站稳只有 0.3s 就抛落）：12 月 3 日晚她一轮一轮调快的（黏糊 → 滞留略久 → 还要 biubiubiu 的连珠感），
// 头一版是 0.3/1.6/0.35、间隔 52–92
const POP = 0.07, CRAB_LIFE = 0.58, CRAB_FADE = 0.28, HEART_LIFE = 0.9;
const rand = (a, b) => a + Math.random() * (b - a);

// 轻重：触控笔有真压力；手指按接触面积估（轻点半径约 12–20，按实约 40）；拿不到就当“轻轻”
export function pressureOf(e) {
  if (e.pointerType === "pen" && e.pressure > 0) return Math.min(1, e.pressure);
  if (e.pointerType === "touch" && (e.width > 1 || e.height > 1)) return Math.min(1, Math.max(0, (Math.max(e.width, e.height) / 2 - 12) / 32));
  return 0.3;
}

// canvas：盖在聊天记录上的那张透明画布（大小由外面的 CSS 定）
// opt：{ effect, describe(strokes, { w, h }) → 译文（眼下选的那套说法，见 maps.js 的 describerOf）, pause（毫秒；null 是不自动结束）, haptics, onBatch(text, strokes) }
export function createSurface(canvas, opt = {}) {
  let effect = opt.effect || "ripple", describe = opt.describe;
  const pause = opt.pause === undefined ? 2000 : opt.pause;
  const reduced = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  const buzz = (ms) => { if (opt.haptics === false) return; try { navigator.vibrate && navigator.vibrate(ms); } catch (_) {} };
  const ctx = canvas.getContext("2d");
  let W = 1, H = 1, dpr = 1, alive = true;
  function resize() {
    const r = canvas.getBoundingClientRect();
    dpr = Math.min(window.devicePixelRatio || 1, 2); W = Math.max(1, r.width); H = Math.max(1, r.height);
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    wake();
  }

  // ---------- 画面上的东西：水纹的滴、蹦出来的蟹、飘着的爱心 ----------
  const t0 = performance.now(), now = () => (performance.now() - t0) / 1000;
  const drops = []; let dropHead = 0;
  const crabs = []; let crabHead = 0;
  const hearts = []; let heartHead = 0;
  const fingers = new Map();
  function emitDrop(x, y, amp) {
    const d = { x, y, t: now(), amp };
    if (drops.length < MAX_DROPS) drops.push(d); else { drops[dropHead] = d; dropHead = (dropHead + 1) % MAX_DROPS; }
  }
  // 一只蟹：脚底站在 (x,y)，带一点歪头和随机朝向。
  // vx、vy：淡出的时候顺着手指滑动的方向抛出去、往下掉（12 月 3 日 20:40 她要的抛落感）
  function emitCrab(x, y, p, pose, vx, vy) {
    const c = {
      x, y: y + 4, t: now(), pose: pose || pickPose(), size: rand(26, 34) * (0.9 + 0.5 * p),
      tilt: rand(-0.16, 0.16), flip: Math.random() < 0.5 ? -1 : 1, blush: Math.random() < 0.35 ? 1 : 0,
      blinkAt: now() + rand(0.6, 1.2), vx: vx || 0, vy: vy || 0,
    };
    if (crabs.length < MAX_CRABS) crabs.push(c); else { crabs[crabHead] = c; crabHead = (crabHead + 1) % MAX_CRABS; }
    return c;
  }
  function emitHeart(x, y, kind) {
    const h = { x: x + rand(-14, 14), y, t: now(), drift: rand(-10, 10), cell: rand(1.8, 2.7), kind: kind || "heart" };
    if (hearts.length < MAX_HEARTS) hearts.push(h); else { hearts[heartHead] = h; heartHead = (heartHead + 1) % MAX_HEARTS; }
  }
  // 气氛组的一粒（爱心、四角星芒、小月牙）：跟小人同一套命——一起蹦出来、站一会儿、一起甩出去摔下来翻跟头
  // （12 月 4 日 05:20 她说清楚了：要一起蹦一起掉，不是在旁边飘）。爱心多、星芒次之、月牙少
  const SPARK_BAG = ["heart", "heart", "heart", "star", "star", "moon"];
  function emitSparkC(x, y, vx, vy) {
    const c = emitCrab(x, y - rand(6, 30), 0.3, null, vx, vy);
    c.spark = SPARK_BAG[Math.floor(Math.random() * SPARK_BAG.length)];
    c.size = rand(11, 17); c.tilt = rand(-0.3, 0.3);
    return c;
  }
  // 狐狐的一只：哪一件打扮随机，高取整到 4（一样高的共用一张画好的底图，见 fox.js）
  function emitFox(x, y, p, vx, vy) {
    const c = emitCrab(x, y, p, null, vx, vy);
    c.fox = Math.floor(Math.random() * FOXES.length);
    c.size = Math.round((rand(34, 46) * (0.9 + 0.3 * p)) / 4) * 4;
    c.tilt = rand(-0.1, 0.1);
    return c;
  }
  const emitOne = (x, y, p, vx, vy) => (effect === "fox" ? emitFox(x, y, p, vx, vy) : emitCrab(x, y, p, null, vx, vy));
  // 喷泉的一只（22:10 她要的：按住不动像喷泉一样持续蹦）：从指尖上方喷出去，整条命都在飞——
  // 往上一股劲（vy 往下为正，所以是负的）、重力拽回来，边转边走，最后淡掉
  function emitFount(x, y, p) {
    const c = effect === "fox" ? emitFox(x, y, p, rand(-150, 150), rand(-330, -190)) : emitCrab(x, y, p, Math.random() < 0.22 ? "love" : null, rand(-150, 150), rand(-330, -190));
    c.fly = true; c.life = rand(0.8, 1.05);
    if (c.pose === "love") c.blush = 1;
    return c;
  }
  const crabAlive = (c, t) => t - c.t < (c.life || CRAB_LIFE);

  // ---------- 画 ----------
  let running = false, last = 0;
  const busy = () => {
    if (fingers.size > 0) return true;
    const t = now();
    if (effect === "ripple") return drops.some((d) => t - d.t < 1.6);
    if (effect === "crab" || effect === "fox") return crabs.some((c) => crabAlive(c, t)) || hearts.some((h) => t - h.t < HEART_LIFE);
    return false;
  };
  function wake() { if (!running && alive) { running = true; last = performance.now(); requestAnimationFrame(frame); } }
  function frame(ts) {
    if (!alive) { running = false; return; }
    last = ts;
    // 按住不动：0.4 秒起喷泉——每隔一小会儿从指尖上方喷一只（喷口抬高 34，不被手指挡），偶尔一颗爱心
    if (effect === "crab" || effect === "fox") for (const f of fingers.values()) {
      if (!f.moved && now() - f.downT > 0.4 && now() - (f.lastF || 0) > (reduced ? 0.34 : 0.14)) {
        f.lastF = now(); emitFount(f.lx, f.ly - 34, f.p);
        // 气氛组跟着喷：狐狐那套密些（她说爱心多一点），小螃蟹照旧只飘爱心
        if (now() - (f.lastHeart || 0) > (effect === "fox" ? 0.2 : 0.5)) {
          f.lastHeart = now();
          if (effect === "fox") { const c = emitSparkC(f.lx + rand(-30, 30), f.ly - rand(22, 48), rand(-150, 150), rand(-320, -170)); c.fly = true; c.life = rand(0.8, 1.05); }
          else emitHeart(f.lx + rand(-26, 26), f.ly - rand(50, 86), "heart");
        }
      }
    }
    draw();
    if (busy()) requestAnimationFrame(frame); else { running = false; ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height); }
  }
  function draw() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
    const amp = reduced ? 0.5 : 1, t = now();
    if (effect === "ripple") {
      for (const d of drops) {
        const age = t - d.t; if (age < 0 || age > 1.6) continue;
        const fade = Math.exp(-age * 2.2) * d.amp * amp, lam = 22 + 18 * age;
        for (let k = 0; k < 2; k++) { // 一滴一两道圈：一道亮的，外面贴一道很淡的暗的（深色浅色的底上都看得见）
          const r = age * 150 - k * lam; if (r < 3) continue;
          const a = fade * (k ? 0.5 : 1);
          ctx.lineWidth = 2.2; ctx.strokeStyle = `rgba(255,255,255,${0.5 * a})`; ctx.beginPath(); ctx.arc(d.x, d.y, r, 0, Math.PI * 2); ctx.stroke();
          ctx.lineWidth = 1.2; ctx.strokeStyle = `rgba(20,28,40,${0.2 * a})`; ctx.beginPath(); ctx.arc(d.x, d.y, r + 2.4, 0, Math.PI * 2); ctx.stroke();
        }
      }
    } else if (effect === "crab" || effect === "fox") {
      for (const c of crabs) {
        const age = t - c.t; if (age < 0 || !crabAlive(c, t)) continue;
        let a = 1, py = 0, sx = 1, sy = 1, tx = 0, spin = 0;
        if (c.fly) { // 喷泉的：整条命都是抛物线
          if (age < 0.08) { sx = sy = Math.max(0.1, age / 0.08); }
          if (!reduced) { tx = c.vx * age; py = -(c.vy * age + 560 * age * age); spin = (c.vx >= 0 ? 1 : -1) * 1.6 * age; }
          if (age > c.life - 0.28) a = Math.max(0, (c.life - age) / 0.28);
        } else {
        if (age < POP && !reduced) { // 蹦出来：从脚底冒头，压扁一下再弹起
          const k = age / POP, u = k - 1;
          const f = 1 + 2.7 * u * u * u + 1.7 * u * u;
          sy = Math.max(0.05, f); sx = 0.7 + 0.3 * k + (1 - k) * 0.45; py = (1 - k) * 3;
        } else if (age < POP) a = Math.min(1, age / POP);
        const mid = age - POP;
        if (mid > 0 && !reduced) { sy *= 1 + 0.02 * Math.sin(mid * 2.6); sx *= 1 - 0.02 * Math.sin(mid * 2.6); }
        if (age > CRAB_LIFE - CRAB_FADE) { // 抛落：顺着滑的方向甩出去、重力往下坠，边掉边转、边淡
          const u = (age - (CRAB_LIFE - CRAB_FADE)) / CRAB_FADE, q = u * CRAB_FADE;
          a = 1 - u;
          if (!reduced) { tx = c.vx * q; py = -(c.vy * q + 560 * q * q); spin = (c.vx >= 0 ? 1 : -1) * 2.4 * q; }
        }
        }
        // 普通眼睛偶尔眨一下
        let blink = 0;
        if (c.pose === "normal" || c.pose === "wink") { const b = t - c.blinkAt; if (b > 0 && b < 0.18) blink = Math.sin((b / 0.18) * Math.PI); else if (b >= 0.18) c.blinkAt = t + rand(1.2, 2.4); }
        ctx.save();
        ctx.globalAlpha = a * (reduced ? 0.85 : 1);
        ctx.translate(c.x + tx, c.y - py);
        if (c.spark) { // 气氛组的一粒：跟小人一样蹦、一样摔，星芒还一闪一闪
          if (c.spark === "star") ctx.globalAlpha *= 0.7 + 0.3 * Math.sin(t * 16 + c.x);
          ctx.rotate(c.tilt + spin);
          ctx.scale(sx * c.flip, sy);
          drawSpark(ctx, c.spark, 0, -c.size / 2, c.size / 7);
        } else if (c.fox != null) { // 狐狐：贴画好的底图（c.size 是高）
          const fd = FOXES[c.fox], spr = foxSprite(c.fox, c.size, dpr), fw = (fd.w / fd.h) * c.size;
          ctx.fillStyle = "rgba(20,14,10,0.16)";
          ctx.beginPath(); ctx.ellipse(0, 1.5, fw * 0.4 * sx, 3.2, 0, 0, Math.PI * 2); ctx.fill();
          ctx.rotate(c.tilt + spin);
          ctx.scale(sx * c.flip, sy);
          if (spr) ctx.drawImage(spr, -fw / 2, -c.size, fw, c.size);
        } else {
          const s = (c.size / CRAB_W) * (0.9 + 0.2 * amp);
          // 脚底一小片影子，跟着压扁
          ctx.fillStyle = "rgba(20,14,10,0.16)";
          ctx.beginPath(); ctx.ellipse(0, 1.5, c.size * 0.34 * sx, 3.2, 0, 0, Math.PI * 2); ctx.fill();
          ctx.rotate(c.tilt + spin);
          ctx.scale(s * sx * c.flip, s * sy);
          ctx.translate(-CRAB_W / 2, -CRAB_H);
          drawCrab(ctx, c);
        }
        ctx.restore();
      }
      for (const h of hearts) {
        const age = t - h.t; if (age < 0 || age > HEART_LIFE) continue;
        const u = age / HEART_LIFE;
        ctx.save();
        // 星芒一闪一闪，别的匀着淡
        ctx.globalAlpha = (1 - u) * amp * (h.kind === "star" ? 0.65 + 0.35 * Math.sin(age * 16 + h.drift) : 1);
        drawSpark(ctx, h.kind, h.x + h.drift * u, h.y - 30 * u, h.cell * (0.7 + 0.4 * u));
        ctx.restore();
      }
    }
  }

  // ---------- 记下每一笔：一根手指从按下到抬起是一笔 ----------
  let strokes = [], timer = null;
  const at = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  // quiet：只把译文交回来，不叫 onBatch（她正好打完字按了发送：这一批排在她的话前面一起走，见 App.jsx 的 sendText）
  function flush(quiet) {
    clearTimeout(timer); timer = null;
    if (!strokes.length) return null;
    for (const f of fingers.values()) f.stroke.end = f.stroke.samples[f.stroke.samples.length - 1].t; // 还按着的那一笔截到这一刻
    const batch = strokes; strokes = [];
    const text = describe(batch, { w: W, h: H });
    if (!quiet && opt.onBatch) opt.onBatch(text, batch);
    return text;
  }
  const down = (e) => {
    try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
    clearTimeout(timer); timer = null;
    const [x, y] = at(e), p = pressureOf(e), t = e.timeStamp / 1000;
    const stroke = { samples: [{ x, y, t, p }], start: t, end: t, ended: false };
    strokes.push(stroke);
    const f = { stroke, lx: x, ly: y, lt: now(), ex: x, ey: y, travel: 0, downT: now(), moved: false, p };
    fingers.set(e.pointerId, f);
    if (effect === "ripple") emitDrop(x, y, 1);
    else if (effect === "crab") emitCrab(x, y, p, "wide"); // 点一下：原地蹦一只瞪圆眼的
    else if (effect === "fox") { emitFox(x, y, p); emitSparkC(x + rand(-24, 24), y - rand(6, 20), 0, 0); emitSparkC(x + rand(-24, 24), y - rand(2, 26), 0, 0); } // 点一下：原地蹦一只随机打扮的，带两粒气氛，一起蹦一起落
    buzz(Math.round(8 + 25 * p)); // 按下那一下：越重越长
    wake();
  };
  const move = (e) => {
    const f = fingers.get(e.pointerId); if (!f) return;
    const [x, y] = at(e), p = pressureOf(e), t = now(), dt = Math.max(t - f.lt, 1 / 240);
    const step = Math.hypot(x - f.lx, y - f.ly), sp = step / dt;
    f.lx = x; f.ly = y; f.lt = t; f.travel += step;
    const lastS = f.stroke.samples[f.stroke.samples.length - 1];
    if (Math.hypot(x - lastS.x, y - lastS.y) >= 1.5) { f.stroke.samples.push({ x, y, t: e.timeStamp / 1000, p }); f.stroke.end = e.timeStamp / 1000; }
    if (effect === "ripple" && Math.hypot(x - f.ex, y - f.ey) > 22) { emitDrop(x, y, 0.35 + Math.min(sp / 2200, 0.5)); f.ex = x; f.ey = y; }
    if (effect === "crab" || effect === "fox") { // ←狐狐刚接上那晚这里漏了 fox，滑动一只都不蹦（12 月 4 日 05:29 她发现的）
      if (Math.hypot(x - f.ex, y - f.ey) > 18) f.moved = true; // 挪开了就不算按住，喷泉停
      f.p = p;
      // 滑动：沿途每走一小段蹦一只（段长随机，免得排成等距的一排）；滑得快、两次事件之间跳过一大段的，
      // 中间也补上（一回至多补 6 只），快滑才有连珠的感觉。记下这一刻滑的方向，淡出的时候照它抛
      if (f.moved) {
        const v = Math.min(sp, 1400) * 0.22 + 40;
        // 预判：系统报坐标比真手指慢两三帧，蹦出点照滑速往前推一截（至多 40 毫秒那么远）补回来，
        // 不然蟹永远落在手指屁股后面（12 月 3 日 21:14 她说还有跟手的迟滞感）
        let n = 0;
        while (n < 6) {
          const dx = x - f.ex, dy = y - f.ey, L = Math.hypot(dx, dy), seg = f.seg || 24;
          if (L <= seg) break;
          f.ex += (dx / L) * seg; f.ey += (dy / L) * seg;
          const lead = Math.min(sp, 1600) * 0.04;
          emitOne(f.ex + (dx / L) * lead, f.ey + (dy / L) * lead, p, (dx / L) * v, (dy / L) * v); // vy 往下为正（屏幕坐标）
          if (effect === "fox") { // 狐狐的轨迹上撒气氛组：几乎每只跟一粒，偶尔两粒，跟着一起滑、一起掉
            emitSparkC(f.ex + rand(-26, 26), f.ey, (dx / L) * v, (dy / L) * v);
            if (Math.random() < 0.35) emitSparkC(f.ex + rand(-30, 30), f.ey - rand(10, 26), (dx / L) * v, (dy / L) * v);
          }
          f.seg = rand(22, reduced ? 110 : 40); n++; // 间隔 21:59 从 16–30 放宽：她说预判做好以后密度可以下调一点点
        }
      }
    }
    if (f.travel > 60) { f.travel = 0; buzz(Math.round(5 + 15 * p)); } // 抚的时候：每走一段轻敲一下（网页没有连续震动）
    wake();
  };
  const up = (e) => {
    const f = fingers.get(e.pointerId); if (!f) return;
    f.stroke.end = e.timeStamp / 1000; f.stroke.ended = true;
    fingers.delete(e.pointerId);
    if (!fingers.size && pause != null) timer = setTimeout(() => flush(), pause);
    wake();
  };
  canvas.style.touchAction = "none"; // 不让浏览器拿去滚动、缩放
  canvas.addEventListener("pointerdown", down); canvas.addEventListener("pointermove", move);
  canvas.addEventListener("pointerup", up); canvas.addEventListener("pointercancel", up);
  const ro = typeof ResizeObserver === "function" ? new ResizeObserver(() => resize()) : null;
  if (ro) ro.observe(canvas);
  resize();

  return {
    setEffect(e) { effect = e; drops.length = 0; dropHead = 0; crabs.length = 0; crabHead = 0; hearts.length = 0; heartHead = 0; wake(); },
    setDescribe(fn) { describe = fn; },
    flush,
    destroy() {
      alive = false; clearTimeout(timer); if (ro) ro.disconnect();
      canvas.removeEventListener("pointerdown", down); canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerup", up); canvas.removeEventListener("pointercancel", up);
    },
  };
}
