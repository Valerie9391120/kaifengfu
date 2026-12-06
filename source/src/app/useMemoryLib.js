// =====================================================
// 万岁殿（记忆库）的接线：文档的单子、各份的字、面板上那行小字，上传、在面板里改、开关、删。
// 2026 年 12 月 6 日从 App.jsx 搬出来的（“蚂蚁搬家”的第二批）：只是换了住处，行为一个字没改。
// 单子和字各有一份状态、一份 ref：状态给界面画，ref 给不等重画就要用的地方（寄名帖的几处从 ref 里取）。
// 开机、别的设备改了以后，App 那头读了存档往里灌（setMemFiles、setMemTexts 连同两个 ref）。
// markStorageFail：存不上的时候叫一声（App 里亮“存档出问题了”那条横幅）。
// =====================================================

import { useRef, useState } from "react";
import { store } from "../store.js";
import { newId } from "../util.js";

export function useMemoryLib({ markStorageFail }) {
  const [memFiles, setMemFiles] = useState([]);
  const memFilesRef = useRef([]);
  const [memTexts, setMemTexts] = useState({});
  const memTextsRef = useRef({});
  const [memNote, setMemNote] = useState("");

  const uploadDocs = async (fileList) => {
    let added = 0;
    let updated = 0;
    let failed = 0;
    let files = memFilesRef.current.slice();
    const texts = { ...memTextsRef.current };
    for (const f of fileList) {
      try {
        if (f.size > 3 * 1024 * 1024) {
          failed++;
          continue;
        }
        const text = await f.text();
        const head = text.slice(0, 4000);
        if (!text.trim() || head.includes("\u0000") || (head.match(/\uFFFD/g) || []).length > 20) {
          failed++;
          continue;
        }
        const existing = files.find((x) => x.name === f.name);
        const id = existing ? existing.id : newId();
        const ok = await store.set("kfs2:mem:" + id, text);
        if (!ok) markStorageFail();
        texts[id] = text;
        if (existing) {
          files = files.map((x) => (x.id === id ? { ...x, size: text.length, updatedAt: Date.now() } : x));
          updated++;
        } else {
          files = files.concat([{ id, name: f.name, size: text.length, enabled: true, addedAt: Date.now() }]);
          added++;
        }
      } catch (e) {
        failed++;
      }
    }
    memFilesRef.current = files;
    memTextsRef.current = texts;
    setMemFiles(files);
    setMemTexts(texts);
    store.set("kfs2:memindex", JSON.stringify(files));
    setMemNote(
      [added ? `新增 ${added} 份` : "", updated ? `更新 ${updated} 份` : "", failed ? `${failed} 份读不出文字` : ""]
        .filter(Boolean)
        .join("，")
    );
  };

  // 在面板里直接改一份文档的字（点开以后右上角的“改”）：存回原来那一条，名字不变，单子上的字数、改的时间跟着记。
  // 存法同上面重传同名文件覆盖的那一路
  const saveDocText = async (id, text) => {
    if (typeof text !== "string" || !text.trim() || !memFilesRef.current.some((f) => f.id === id)) return false;
    const ok = await store.set("kfs2:mem:" + id, text);
    if (!ok) markStorageFail();
    const texts = { ...memTextsRef.current, [id]: text };
    const files = memFilesRef.current.map((x) => (x.id === id ? { ...x, size: text.length, updatedAt: Date.now() } : x));
    memFilesRef.current = files;
    memTextsRef.current = texts;
    setMemFiles(files);
    setMemTexts(texts);
    store.set("kfs2:memindex", JSON.stringify(files));
    setMemNote("改好了");
    return true;
  };

  const toggleDoc = (id, on) => {
    const files = memFilesRef.current.map((f) => (f.id === id ? { ...f, enabled: on } : f));
    memFilesRef.current = files;
    setMemFiles(files);
    store.set("kfs2:memindex", JSON.stringify(files));
  };

  const deleteDoc = (id) => {
    const files = memFilesRef.current.filter((f) => f.id !== id);
    const texts = { ...memTextsRef.current };
    delete texts[id];
    memFilesRef.current = files;
    memTextsRef.current = texts;
    setMemFiles(files);
    setMemTexts(texts);
    store.set("kfs2:memindex", JSON.stringify(files));
    store.del("kfs2:mem:" + id);
  };

  return { memFiles, setMemFiles, memFilesRef, memTexts, setMemTexts, memTextsRef, memNote, setMemNote, uploadDocs, saveDocText, toggleDoc, deleteDoc };
}
