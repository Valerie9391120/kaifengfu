// =====================================================
// 备份：导出一份没上锁的完整记录，把一份备份合回眼下的存档。
// 账户面板里“导出备份”“导入备份”那两颗用的（界面上的接线见 app/useBackup.js）。
// 2026 年 12 月 6 日从 App.jsx 搬出来的：只是换了住处，办事的规矩一个字没改。
// 这里只管字和存档，不碰界面，好单独测（tests/backup.test.mjs）。
// =====================================================

import { safeParse } from "./util.js";

// 导出：整份存档（store.exportAll() 给的）装成备份文件里的那一串字
export function packBackup(data, now = new Date()) {
  return JSON.stringify({ app: "kaifengfu", v: 1, exportedAt: now.toISOString(), data });
}

// 认一份备份文件里的字：是开封府的就把里头的记录给出来；不是、或者字是坏的，抛出去
export function readBackup(text) {
  const obj = JSON.parse(text);
  const data = obj && obj.app === "kaifengfu" ? obj.data : null;
  if (!data || typeof data !== "object") throw new Error("这不是开封府的备份");
  return data;
}

// 导入：聊天目录、记忆库目录、日记按天合并，不覆盖眼下的设置。回的是导进去几条。
// store 只用到 get、set 两样（测试里拿一个假的来）
export async function mergeBackup(data, store) {
  let n = 0;
  for (const [k, v] of Object.entries(data)) {
    if (typeof v !== "string" || !k.startsWith("kfs2:")) continue;
    if (k === "kfs2:settings" || k === "kfs2:lastChat" || k.startsWith("kfs2:usage:")) continue;
    if (k === "kfs2:index" || k === "kfs2:memindex") {
      const mine = safeParse(await store.get(k), []) || [];
      const ids = new Set(mine.map((c) => c.id));
      const merged = mine.concat((safeParse(v, []) || []).filter((c) => c && !ids.has(c.id)));
      if (k === "kfs2:index") merged.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      await store.set(k, JSON.stringify(merged));
    } else if (k.startsWith("kfs2:diary:")) {
      const mine = safeParse(await store.get(k), {}) || {};
      await store.set(k, JSON.stringify({ ...(safeParse(v, {}) || {}), ...mine }));
    } else if ((await store.get(k)) == null || k.startsWith("kfs2:avatar:")) {
      await store.set(k, v);
    } else continue;
    n++;
  }
  return n;
}
