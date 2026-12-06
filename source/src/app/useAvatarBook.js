// =====================================================
// 她的头像册的接线：册子里那几张，从存档里读出来、添一张、删一张、改名字（规矩见 ../avatarBook.js）。
// 2026 年 12 月 6 日从 App.jsx 搬出来的（“蚂蚁搬家”的第二批）：只是换了住处，行为一个字没改。
// 开机、别的设备改了以后 App 那头叫 loadBook 重读一遍。
// markStorageFail：存不上的时候叫一声（App 里亮“存档出问题了”那条横幅）。
// =====================================================

import { useRef, useState } from "react";
import { store } from "../store.js";
import { newId } from "../util.js";
import { BOOK_KEY, picKey, readBook, packBook, addEntry, dropEntry, renameEntry } from "../avatarBook.js";

export function useAvatarBook({ markStorageFail }) {
  const [book, setBook] = useState([]);
  const bookRef = useRef([]);

  const loadBook = async () => {
    const idx = readBook(await store.get(BOOK_KEY));
    const list = await Promise.all(
      idx.map(async (e) => {
        if (!e.pic) return e;
        const data = await store.get(picKey(e.id));
        return typeof data === "string" && data.startsWith("data:image/") ? { ...e, av: { type: "upload", data } } : e;
      })
    );
    bookRef.current = list;
    setBook(list);
  };
  const saveBook = (list) => {
    bookRef.current = list;
    setBook(list);
    store.set(BOOK_KEY, packBook(list)).then((ok) => {
      if (!ok) markStorageFail();
    });
  };
  // 存进册子：相册选的图先单独存一条，再存单子
  const addToBook = (av, label) => {
    const r = addEntry(bookRef.current, av, label, newId());
    if (!r) return false;
    if (r.entry.pic) {
      store.set(picKey(r.entry.id), r.entry.av.data).then((ok) => {
        if (!ok) markStorageFail();
      });
    }
    saveBook(r.list);
    return true;
  };
  // 从册子里删掉：只是册子里没有它了，正用着的头像不动
  const dropFromBook = (id) => {
    const e = bookRef.current.find((x) => x.id === id);
    if (!e) return;
    saveBook(dropEntry(bookRef.current, id));
    if (e.pic) store.del(picKey(id));
  };

  const renameInBook = (id, label) => {
    const next = renameEntry(bookRef.current, id, label);
    if (next) saveBook(next);
  };

  return { book, loadBook, addToBook, dropFromBook, renameInBook };
}
