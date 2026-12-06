// =====================================================
// 账户面板里“备份”那一小节的接线：那行小字、藏着的选文件框、导出和导入两颗按钮要办的事。
// 2026 年 12 月 6 日从 App.jsx 搬出来的（“蚂蚁搬家”的头一块）：只是换了住处，行为一个字没改。
// 字和存档的规矩在 ../backup.js；这里是碰界面和浏览器的那一半（分享、下载、读文件、刷新）。
// =====================================================

import { useRef, useState } from "react";
import { store } from "../store.js";
import { dayKeyOf } from "../diary.js";
import { packBackup, readBackup, mergeBackup } from "../backup.js";

export function useBackup() {
  const [backupNote, setBackupNote] = useState("");
  const importRef = useRef(null);

  const exportBackup = async () => {
    const json = packBackup(store.exportAll());
    const name = `开封府备份-${dayKeyOf(new Date())}.json`;
    const blob = new Blob([json], { type: "application/json" });
    try {
      const file = new File([blob], name, { type: "application/json" });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: "开封府备份" });
        setBackupNote("备份交给你了，存进 iCloud 或 Dropbox。");
        return;
      }
    } catch (e) {
      if (e && e.name === "AbortError") return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    setBackupNote(`备份已下载：${name}`);
  };

  // 导入：聊天目录、记忆库目录、日记按天合并，不覆盖眼下的设置（规矩见 ../backup.js 的 mergeBackup）
  const importBackup = async (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!f) return;
    try {
      const data = readBackup(await f.text());
      const n = await mergeBackup(data, store);
      setBackupNote(`导入了 ${n} 条记录，马上刷新。`);
      setTimeout(() => window.location.reload(), 900);
    } catch (x) {
      setBackupNote("导入没成功：" + ((x && x.message) || x));
    }
  };

  return { backupNote, setBackupNote, importRef, exportBackup, importBackup };
}
