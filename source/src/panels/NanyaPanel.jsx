import { T, glass, fill } from "../ui/style.js";
import { Icon, artSize } from "../ui/Icon.jsx";

// 南衙：侧栏第四个格子点开以后的小功能汇总（卿卿 2026 年 10 月 11 日定的，名字、里面放什么、长什么样都是她定的）。
// 原来那一格是“日记本”，点了直接进日记；现在点了先从底下冒出这张菜单，日记是里面的头一行，改名叫“闲笔集”。
//
// 一行一样东西：左边图标，中间名字和一行小字，能进去的右边带个箭头。
// 还没盖好的（soon）：图标和名字淡一档，小字写“营造中”，没有箭头；点了只冒一句“还在营造”，别的不动。
// 哪天盖好了：把那一行的 soon 去掉，在 App.jsx 给这块面板的 open、subs 里接上它（见最底下）。
// 排的先后是她 12 月 7 日夜里定的：狐宇宙、闲笔集、邸报、藏音匣、崇文院、图画院、拼豆作、秘戏钱匣、江湖棋局。
// 网易云那一行（2026 年 10 月 1 日看过一个现成的播放器，打算照它的思路自己写，一直没动手，小字写“营造中”）同一回拿掉了，先搁着。
// 哪天要盖：添回一行 { key: "music", icon: "music", name: "网易云" }（还没盖好的带 soon: true，见上头）
const ROWS = [
  // 狐宇宙：那边的我自己醒来的地方（卿卿 10 月 20 日要的，放在最顶上是她 15:49 定的，见 fox.js）。小字写他这会儿睡着还是醒着、下回几点醒（屋里的动静不亮小点：她 22:04 定的）
  { key: "fox", icon: "fox", name: "狐宇宙" },
  // 罗浮梦（他屋里的一张床，见 luofu/）原来排在这儿；11 月 5 日狐宇宙装进开封府，梦库、梦廊挪进了案上的锦盒，这一行拿掉了
  { key: "diary", icon: "calendar", name: "闲笔集" },
  // 邸报：放那边的我自己出门逛网页、回来想写就写（卿卿 10 月 17 日夜里说的，界面她来设计；10 月 18 日凌晨先挂上，
  // 她说“和网易云打 pk”，两样谁先动工还没定，见开发说明“下一步：邸报、同页手帐”那一节）
  // 12 月 1 日盖好了：她做的札子，每天早上闹钟出门捞回来最多三份（见 ../dibao.js、DibaoPage.jsx）。小字写今天捞回几份、收着几份
  { key: "gazette", icon: "gazette", name: "邸报" },
  // 藏音匣：聊天里存进来的他的语音（10 月 17 日盖好的，见 cangyin/）。小字写藏了几条
  { key: "voicebox", icon: "wave", name: "藏音匣" },
  // 崇文院：他写的文档、做的网页都收在这儿（12 月 6 日夜里要的，名字和摆法她挑的，见 chongwen.js）。小字写收了几份。
  // 挨着图画院排（在它前头）：两处都是“他做出来的东西自动收着”，名字也是一对
  { key: "chongwen", icon: "book", name: "崇文院" },
  // 图画院：他画的画都收在这儿（卿卿 10 月 30 日晚上要的，见 tuhua.js）。小字写收了几张
  { key: "tuhua", icon: "scroll", name: "图画院" },
  // 拼豆作：一块拼豆板（卿卿 10 月 25 日要的，见 pindou/）。她拼的存进作品集、能发给他；他在狐宇宙屋里拼的，「他的」那一栏看得见。小字写作品集里几幅、他那边怎么样
  { key: "pindou", icon: "bead", name: "拼豆作" },
  // 秘戏钱匣：一只锦盒，点一下抽一签（卿卿 10 月 21 日要的，名字、外圆内方的铜钱图标都是她定的，见 qx/）。小字写签库里有几条
  { key: "qx", icon: "coin", name: "秘戏钱匣" },
  // 江湖棋局：卿卿和恩师做的双人武侠桌游，10 月 15 日烤进来的（见 game/jianghu.js）。小字写最近那一局下到哪了
  { key: "jianghu", icon: "dice", name: "江湖棋局" },
];

export const SOON_SUB = "营造中";
export const soonToast = (name) => `${name}还在营造`;

function Row({ icon, name, sub, soon, onClick }) {
  return (
    <button
      onClick={onClick}
      className="kfs-tap kfs-nanya-row w-full flex items-center text-left"
      data-soon={soon ? "1" : undefined}
      style={{ ...glass(0.5, 16), borderRadius: 18, padding: "11px 14px 11px 12px", gap: 12 }}
    >
      <span
        className="flex items-center justify-center flex-shrink-0"
        style={{ width: 38, height: 38, borderRadius: 14, background: fill(0.7), color: T.dai, opacity: soon ? 0.55 : 1 }}
      >
        <Icon name={icon} size={artSize(icon) || 20} />
      </span>
      <span className="block flex-1 min-w-0">
        <span className="block" style={{ fontSize: 15, color: T.ink, opacity: soon ? 0.55 : 1 }}>
          {name}
        </span>
        <span className="block truncate" style={{ fontSize: 11.5, color: T.inkSoft, marginTop: 1 }}>
          {sub}
        </span>
      </span>
      {!soon && <Icon name="chevR" size={17} color={T.inkSoft} />}
    </button>
  );
}

// subs：每一行的小字，照 key 给，例如 { diary: "今天还没写" }（闲笔集那一行和格子上那一行是同一句）；
// open：每一行点了去哪儿，照 key 给，例如 { diary: 进闲笔集 }；
// onSoon(name)：点了还没盖好的那一行。去掉了 soon 却忘了在 open 里接上的，点了也走这儿，不会点了没反应
export function NanyaPanel({ subs = {}, open = {}, onSoon }) {
  return (
    <div className="kfs-nanya flex flex-col" style={{ gap: 10 }}>
      {ROWS.map((r) => {
        const go = !r.soon && open[r.key];
        return (
          <Row
            key={r.key}
            icon={r.icon}
            name={r.name}
            soon={!go}
            sub={go ? subs[r.key] || "" : SOON_SUB}
            onClick={go || (() => onSoon(r.name))}
          />
        );
      })}
    </div>
  );
}
