import { useState } from "react";
import { store } from "../store.js";
import { CHAT_PREFIX, readList } from "../chatSegs.js";
import { weighChat, weighAll, weighLines } from "../chatWeigh.js";
import { T, glass, chip } from "../ui/style.js";

// 账户面板里“云端同步”底下的“量一量对话”：对话在库房里占多少、哪样最占地方。
// 只在这台手机上算，只算大小、不看内容；量出来的那几行字截图给开发的人看（规矩在 ../chatWeigh.js）。
// 量的是所有对话里最大的那一段：它是每说一句往云端搬得最多的那一段。
export function ChatWeigh() {
  const [lines, setLines] = useState(null);
  const [busy, setBusy] = useState(false);

  const run = () => {
    if (busy) return;
    setBusy(true);
    // 让“正在量”先画出来再算（大的对话要算一会儿）
    setTimeout(() => {
      try {
        const chats = store.keys(CHAT_PREFIX).map((k) => [k.slice(CHAT_PREFIX.length), store.peek(k)]);
        const all = weighAll(chats);
        const top = all.top ? chats.find((c) => c[0] === all.top.id) : null;
        setLines(weighLines(all, top ? weighChat(readList(top[1]) || []) : null));
      } catch (e) {
        setLines(["没量成：" + ((e && e.message) || e)]);
      }
      setBusy(false);
    }, 60);
  };

  return (
    <div className="kfs-weigh" style={{ marginBottom: 22 }}>
      <p style={{ fontSize: 12, color: T.inkSoft, lineHeight: 1.6, marginBottom: 10 }}>对话在库房里占多少、哪样最占地方，量一量就知道。只在这台手机上算，只算大小，不看内容。量完截个图给我。</p>
      <button onClick={run} className="kfs-tap kfs-weigh-run" style={{ ...chip, opacity: busy ? 0.5 : 1 }}>
        {busy ? "正在量…" : "量一量对话"}
      </button>
      {lines && (
        <div className="kfs-weigh-out" style={{ ...glass(0.5, 16), borderRadius: 16, padding: "12px 14px", marginTop: 10, fontSize: 12.5, lineHeight: 1.75, color: T.ink, fontVariantNumeric: "tabular-nums" }}>
          {lines.map((l, i) => (
            <div key={i} style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
              {l.replace(/ (KB|MB|字节)/g, "\u00a0$1")}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
