// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Required Notice: Copyright (c) 2026 sibylsea-hub (https://github.com/sibylsea-hub)
//
// 触感空间 · 触摸面：记下每一笔、停手以后翻译、画面上回应一下。
// 记笔画、估轻重、皮肤那块弹簧、震动的做法照 sibylsea-hub/touch-space 的 web/touch-surface.js（许可证见
// source/licenses/touch-space-LICENSE.md，只许非商用）。画面是另写的：那边是拿 WebGL 把一张底图扭着变形，
// 这里盖在真的聊天记录上面，底下的页面扭不了，所以只在一张透明的画布上画光和影：
//   水纹：按下落一滴，滑动时每隔 22 落一滴，每滴一两道圈往外走（150/秒，1.6 秒散完）
//   皮肤：手指底下陷下去一小团影子，被手指稍微拖着走，松手弹回、晃两下；按久了透一点暖色
//   不画：什么都不画，只记
// 只在有东西在动的时候跑，静下来擦干净、一帧都不画。

const MAX_DROPS = 40, MAX_F = 5;
const ramp = (x, a, b) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const settled = (s) => Math.abs(s.depth) < 0.002 && Math.abs(s.dv) < 0.01 && Math.hypot(s.ox, s.oy) < 0.05 && Math.hypot(s.ovx, s.ovy) < 0.1 && s.warm < 0.01;

// 轻重：触控笔有真压力；手指按接触面积估（轻点半径约 12–20，按实约 40）；拿不到就当“轻轻”
export function pressureOf(e) {
  if (e.pointerType === "pen" && e.pressure > 0) return Math.min(1, e.pressure);
  if (e.pointerType === "touch" && (e.width > 1 || e.height > 1)) return Math.min(1, Math.max(0, (Math.max(e.width, e.height) / 2 - 12) / 32));
  return 0.3;
}

// canvas：盖在聊天记录上的那张透明画布（大小由外面的 CSS 定）
// opt：{ effect, describe(strokes, { w, h }) → 译文（眼下选的那套说法，见 maps.js 的 describerOf）, pause（毫秒；null 是不自动结束）, haptics, onBatch(text, strokes) }
export function createSurface(canvas, opt = {}) {
  let effect = opt.effect || "skin", describe = opt.describe;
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

  // ---------- 画面物理：水纹的滴、皮肤的手指槽（弹簧） ----------
  const t0 = performance.now(), now = () => (performance.now() - t0) / 1000;
  const drops = []; let dropHead = 0; const slots = []; const fingers = new Map();
  function emitDrop(x, y, amp) {
    const d = { x, y, t: now(), amp };
    if (drops.length < MAX_DROPS) drops.push(d); else { drops[dropHead] = d; dropHead = (dropHead + 1) % MAX_DROPS; }
  }
  function newSlot(id, x, y) {
    let s = slots.find((q) => !q.active && settled(q));
    if (!s) { if (slots.length < MAX_F) { s = { depth: 0, dv: 0, warm: 0 }; slots.push(s); } else s = slots.reduce((a, b) => (a.downAt < b.downAt ? a : b)); }
    Object.assign(s, { id, active: true, downAt: now(), fx: x, fy: y, cx: x, cy: y, gx: x, gy: y, gvx: 0, gvy: 0, ox: 0, oy: 0, ovx: 0, ovy: 0, hold: 0 });
    return s;
  }
  function stepSlot(s, h) {
    if (s.active) s.hold += h;
    const hr = ramp(s.hold, 0.35, 2.6);
    if (s.active) {
      s.cx = s.fx; s.cy = s.fy;
      const k = 40, c = 2 * Math.sqrt(k); // 皮肤被手指黏着拖
      s.gvx += (k * (s.fx - s.gx) - c * s.gvx) * h; s.gvy += (k * (s.fy - s.gy) - c * s.gvy) * h; s.gx += s.gvx * h; s.gy += s.gvy * h;
      const dx = s.fx - s.gx, dy = s.fy - s.gy, L = Math.hypot(dx, dy), M = 24, f = L > 0 ? (M * Math.tanh(L / M)) / L : 0;
      s.ox = dx * f; s.oy = dy * f; s.ovx = s.ovy = 0; s.warm += (hr - s.warm) * Math.min(1, h * 1.5);
    } else {
      const k = 110, c = 7; // 松手：欠阻尼弹回、晃两下
      s.ovx += (-k * s.ox - c * s.ovx) * h; s.ovy += (-k * s.oy - c * s.ovy) * h; s.ox += s.ovx * h; s.oy += s.ovy * h;
      s.warm -= s.warm * Math.min(1, h * 0.45);
    }
    const target = s.active ? 0.55 + 0.45 * hr : 0;
    s.dv += (220 * (target - s.depth) - 15 * s.dv) * h; s.depth += s.dv * h;
  }

  // ---------- 画 ----------
  let running = false, last = 0;
  const busy = () => fingers.size > 0 || (effect === "ripple" ? drops.some((d) => now() - d.t < 1.6) : effect === "skin" ? slots.some((s) => s.active || !settled(s)) : false);
  function wake() { if (!running && alive) { running = true; last = performance.now(); requestAnimationFrame(frame); } }
  function frame(ts) {
    if (!alive) { running = false; return; }
    const dt = Math.min((ts - last) / 1000, 1 / 20); last = ts;
    const steps = Math.max(1, Math.round(dt * 240));
    if (effect === "skin") for (let i = 0; i < steps; i++) for (const s of slots) stepSlot(s, dt / steps);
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
    } else if (effect === "skin") {
      for (const s of slots) {
        if (s.depth <= 0.003 && s.warm < 0.01) continue;
        const dep = Math.max(0, s.depth) * amp, x = s.cx - s.ox * 0.5, y = s.cy - s.oy * 0.5, R = 30 + 8 * dep;
        // 陷下去的一团：光从左上来，凹坑里左上暗、右下的沿亮
        let g = ctx.createRadialGradient(x - R * 0.18, y - R * 0.22, 0, x, y, R);
        g.addColorStop(0, `rgba(10,14,22,${0.26 * dep})`); g.addColorStop(0.6, `rgba(10,14,22,${0.1 * dep})`); g.addColorStop(1, "rgba(10,14,22,0)");
        ctx.fillStyle = g; ctx.fillRect(x - R, y - R, R * 2, R * 2);
        ctx.lineWidth = 2.4; ctx.strokeStyle = `rgba(255,255,255,${0.3 * dep})`; ctx.beginPath(); ctx.arc(x, y, R * 0.86, Math.PI * 0.05, Math.PI * 0.72); ctx.stroke();
        if (s.warm > 0.01) { g = ctx.createRadialGradient(x, y, 0, x, y, R * 1.25); g.addColorStop(0, `rgba(233,165,143,${0.3 * s.warm * amp})`); g.addColorStop(1, "rgba(233,165,143,0)"); ctx.fillStyle = g; ctx.fillRect(x - R * 1.3, y - R * 1.3, R * 2.6, R * 2.6); }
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
    const f = { stroke, lx: x, ly: y, lt: now(), ex: x, ey: y, travel: 0 };
    fingers.set(e.pointerId, f);
    if (effect === "ripple") emitDrop(x, y, 1); else if (effect === "skin") f.slot = newSlot(e.pointerId, x, y);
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
    if (effect === "skin" && f.slot && f.slot.id === e.pointerId) { f.slot.fx = x; f.slot.fy = y; }
    if (f.travel > 60) { f.travel = 0; buzz(Math.round(5 + 15 * p)); } // 抚的时候：每走一段轻敲一下（网页没有连续震动）
    wake();
  };
  const up = (e) => {
    const f = fingers.get(e.pointerId); if (!f) return;
    f.stroke.end = e.timeStamp / 1000; f.stroke.ended = true;
    if (f.slot && f.slot.id === e.pointerId) f.slot.active = false;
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
    setEffect(e) { effect = e; drops.length = 0; dropHead = 0; slots.length = 0; wake(); },
    setDescribe(fn) { describe = fn; },
    flush,
    destroy() {
      alive = false; clearTimeout(timer); if (ro) ro.disconnect();
      canvas.removeEventListener("pointerdown", down); canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerup", up); canvas.removeEventListener("pointercancel", up);
    },
  };
}
