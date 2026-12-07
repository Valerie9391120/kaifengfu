// =====================================================
// 崇文院的接线（规矩见 ../chongwen.js，那一页见 ../panels/ChongwenPage.jsx，来由见开发说明“崇文院”那一节）：
// 收着的那几份、那一页开着没有，自动收、翻一遍补收、点开、改名字、删。
// 2026 年 12 月 6 日夜里盖的。新盖的东西不再往 App.jsx 里堆（“蚂蚁搬家”），接线直接住在这里；
// App 那头只在几个路口叫一声：开机和别的设备改了（refresh、rearm）、点开南衙和这一页（sweep）、删对话以前（collect）、
// 她按停没蹦出来的那几样（unsay）。
//
// 用到 App 的：眼前这段对话（messages、chatId）、三个 ref（所有对话的单子、眼前是哪段、眼前这段的话）、
// 点开用的两样现成的东西（setDocView 那张阅读页、openPage 全屏的网页）、冒一句话（setToast）。
// =====================================================

import { useEffect, useRef, useState } from "react";
import { store } from "../store.js";
import { safeParse } from "../util.js";
import { FOX_CHAT } from "../fox.js";
import { CW_KEY, CW_TEXT, packEntry, packGone, readEntry, listEntries, toCollect, mayHaveWorks, showName } from "../chongwen.js";

export function useChongwen({ messages, chatId, indexRef, chatIdRef, messagesRef, setDocView, setToast, openPage }) {
  const [open, setOpen] = useState(false);
  const [list, setList] = useState([]);
  // 所有对话翻过一遍没有（翻过就不再翻；别的设备同步来新的对话、新的网页，rearm 一下，下回再翻）
  const swept = useRef(false);
  const scan = useRef(0);

  const refresh = () => {
    const next = listEntries(store.keys(CW_KEY).map((k) => [k, store.peek(k)]));
    setList(next);
    return next;
  };

  // 一段对话里他写的文书、做的网页，还没收的收进来：记一条；文书的字拷一份（kfs2:cwt:，删了对话这里照样看得见）。
  // 网页不另拷：整页本来就单独存着（kfs2:page:），删对话的时候不跟着删
  const collect = async (msgs, chat) => {
    const todo = toCollect(msgs, (k) => store.peek(k) != null);
    if (!todo.length) return;
    for (const x of todo) {
      if (store.peek(CW_KEY + x.id) != null) continue; // 拷字的工夫里别处收了、删了
      if (x.kind === "doc") await store.set(CW_TEXT + x.id, x.text);
      await store.set(CW_KEY + x.id, packEntry({ kind: x.kind, chat, at: x.m.ts || Date.now(), name: x.name, title: "", size: x.kind === "doc" ? x.text.length : 0, edited: x.edited, cut: x.cut, saved: Date.now() }));
    }
    refresh();
  };

  // 眼前这段对话里他刚写的、刚做的：自己收进来。只看最后几条——前头的早收过了；有崇文院以前写的、
  // 不在眼前的对话里写的、别的设备上写的，等翻一遍的时候补（sweep）
  useEffect(() => {
    if (messages.length) collect(messages.slice(-8), chatId);
  }, [messages]);

  // 所有对话翻一遍，没收的收进来。这次打开以后翻过就不再翻。
  // 存着的对话是一整段字：里头没有这两样的不拆（绝大多数对话没有）；隔几段歇一下，别卡住画面。翻到一半又叫了一回的，前一回作废
  const sweep = async () => {
    if (swept.current) return;
    swept.current = true;
    const mine = ++scan.current;
    const ids = Array.from(new Set(indexRef.current.map((c) => c.id).concat([FOX_CHAT])));
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i];
      let msgs = null;
      if (id === chatIdRef.current) msgs = messagesRef.current;
      else {
        const raw = store.peek("kfs2:chat:" + id);
        if (mayHaveWorks(raw)) msgs = safeParse(raw, []) || [];
      }
      if (msgs && msgs.length) await collect(msgs, id);
      if (i % 8 === 7) await new Promise((done) => setTimeout(done, 0));
      if (mine !== scan.current) return;
    }
  };
  const rearm = () => {
    swept.current = false;
  };

  // 点开一份：文书进聊天里那张阅读页，网页全屏打开（都是现成的）
  const openOne = async (e) => {
    if (e.kind === "page") return openPage({ page: e.id.slice(2), title: showName(e) });
    const text = await store.get(CW_TEXT + e.id);
    if (typeof text !== "string" || !text) return setToast("这一份的字找不到了");
    setDocView({ name: showName(e), fmt: "md", text, images: 0, cut: !!e.cut, mine: false });
  };

  // 长按“改名字”：改成空的就是回到他起的那个名字
  const rename = async (id, title) => {
    const e = readEntry(id, store.peek(CW_KEY + id));
    if (!e || e.gone) return;
    await store.set(CW_KEY + id, packEntry({ ...e, title }));
    refresh();
  };

  // 长按“删掉这份”：这一条留个记号（别的设备、往后翻的时候认得出是她删的，不再收回来），拷过来的字删掉。
  // 聊天里那一张卡片不动（对话还在的话照旧摆着、照旧点得开）；网页整页也不删（聊天里那张卡片还要用）
  const drop = async (id) => {
    await store.set(CW_KEY + id, packGone(Date.now()));
    if (store.peek(CW_TEXT + id) != null) await store.del(CW_TEXT + id);
    refresh();
  };

  // 她按停、没蹦出来的那几样里的文书、网页：一落地就收进来了的，拿掉（她没看见他说出来的，不算他写的；
  // 不留记号——重新回答的时候他再写一份，编号是新的）。ids：那几样的编号（chongwen.js 的 docId、pageId）
  const unsay = (ids) => {
    if (!ids || !ids.length) return;
    ids.forEach((k) => {
      if (store.peek(CW_KEY + k) != null) store.del(CW_KEY + k);
      if (store.peek(CW_TEXT + k) != null) store.del(CW_TEXT + k);
    });
    refresh();
  };

  return { open, setOpen, list, refresh, collect, sweep, rearm, openOne, rename, drop, unsay };
}
