// =====================================================
// 放“对话照小段存”的开关（kfs2:segs，规矩见 ../chatSegs.js 开头）。
// 开关在云端、只放一回：哪台设备看见它，往后就把对话照小段存（整行的那几段，下一回存的时候自己搬）。
// 放之前要有把握每一头都认得小段：
//   先跟云端对一遍（别的设备放没放过、家里那台闹钟的心跳是哪一版，都照云上最新的认）；没连上就不放，下回再说；
//   闹钟的版本旧就不放（mayTurnOn），等新闹钟的心跳到了再看一遍。
// 这里只管什么时候放；放了以后怎么存，在 segStore.js。
// =====================================================

import { useEffect } from "react";
import { store } from "../store.js";
import { FOX_STATE } from "../fox.js";
import { SEGS_FLAG, mayTurnOn } from "../chatSegs.js";

// 看一遍、该放就放。回这一遍怎么了（测试看这个）：
//   "has" 已经有了（"1" 放过了，"0" 正往回搬：都不碰）、"offline" 没连上、"alarm" 闹钟还是旧的、"on" 这一遍放上了
// store 只用到 peek、syncNow、onStatus、set 四样（测试里拿一个假的来）
export async function turnOnIfReady(st0 = store, now = Date.now()) {
  if (st0.peek(SEGS_FLAG) != null) return "has";
  await st0.syncNow();
  let st = null;
  st0.onStatus((s) => (st = s))();
  if (!st || st.offline || !st.lastSync) return "offline";
  if (st0.peek(SEGS_FLAG) != null) return "has"; // 这一遍从别的设备拉下来了
  if (!mayTurnOn(st0.peek(FOX_STATE), now)) return "alarm";
  await st0.set(SEGS_FLAG, "1");
  return "on";
}

// ready：进了门、存档接上了
export function useSegsSwitch(ready) {
  useEffect(() => {
    if (!ready) return undefined;
    let dead = false;
    let busy = false;
    const tryOn = async () => {
      if (dead || busy) return;
      busy = true;
      try {
        await turnOnIfReady();
      } catch (e) {}
      busy = false;
    };
    tryOn();
    // 闹钟的心跳变了（换了新闹钟）、回到眼前、连上网了：再看一遍
    const off = store.subscribe((keys) => {
      if (keys.includes(FOX_STATE)) tryOn();
    });
    const again = () => {
      if (document.visibilityState === "visible") tryOn();
    };
    document.addEventListener("visibilitychange", again);
    window.addEventListener("online", again);
    return () => {
      dead = true;
      off();
      document.removeEventListener("visibilitychange", again);
      window.removeEventListener("online", again);
    };
  }, [ready]);
}
