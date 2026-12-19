// 主体里读写存档都走这里。解锁之后由门口接上同步引擎。
// 对话（kfs2:chat:…）在底下可以是一整行，也可以是一排小段：上头不用管，这里翻（见 segStore.js、chatSegs.js）。
import { segLayer } from "./segStore.js";

let engine = null;
let layer = null;

export function attachEngine(e) {
  engine = e;
  layer = e ? segLayer(e) : null;
}

export function currentEngine() {
  return engine;
}

export const store = {
  async get(key) {
    return layer ? layer.get(key) : null;
  },
  // 不等的那种取法（引擎手里本来就是现成的）：只给非得当场拿到的地方用，比如她点语音条的那一下（等一下 iPhone 就不许出声了）
  peek(key) {
    return layer ? layer.get(key) : null;
  },
  async set(key, value) {
    return layer ? layer.set(key, value) : false;
  },
  async del(key) {
    if (layer) await layer.del(key);
  },
  subscribe(fn) {
    return engine ? engine.subscribe((keys) => fn(layer ? layer.changed(keys) : keys)) : () => {};
  },
  onStatus(fn) {
    return engine ? engine.onStatus(fn) : () => {};
  },
  syncNow() {
    return engine ? engine.syncNow() : Promise.resolve(0);
  },
  exportAll() {
    return layer ? layer.exportAll() : {};
  },
  keys(prefix) {
    return layer ? layer.keys(prefix) : [];
  },
  // 切走之前：把还没传上去的改动马上推一遍（平时是攒一秒多再推）
  flush() {
    return engine ? engine.push() : Promise.resolve();
  },
  // 借钥匙用：封、拆、把名字打乱（见 engine.js）。还没进门就做不了
  seal(text) {
    return engine ? engine.seal(text) : Promise.reject(new Error("还没进门"));
  },
  unseal(sealed) {
    return engine ? engine.unseal(sealed) : Promise.reject(new Error("还没进门"));
  },
  nameFor(name) {
    return engine ? engine.nameFor(name) : Promise.reject(new Error("还没进门"));
  },
};
