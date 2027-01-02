import { AdGroups } from "./AdGroups";
import { Ads } from "./Ads";
import { Live } from "./Live";
import { Metafields } from "./Metafields";
const live = import.meta.env.VITE_DATA_MODE === "live";
import { useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { Auth } from "./Auth";
import {
  LayoutDashboard,
  Package,
  Store,
  Search,
  ChartColumn,
  Pin,
  FileText,
  Settings,
  CircleAlert,
  ChevronDown,
} from "lucide-react";
import { Hub } from "./Hub";
import { type Flags, sources, windows } from "./operations";

import { Menu } from "lucide-react";
import { score, labels } from "./model";
import { menu, products, defaults, platforms, type Task } from "./model";
import { Table } from "./Table";
import "./style.css";
import "./compact.css";
const icons = [
  LayoutDashboard,
  Package,
  Store,
  Search,
  ChartColumn,
  Pin,
  FileText,
  Settings,
  CircleAlert,
  ChartColumn,
];
const now = new Date().toLocaleString("zh-CN");
function useSaved<T>(k: string, initial: T): [T, (v: T) => void] {
  const [v, set] = useState<T>(
    () => JSON.parse(localStorage.getItem(k) ?? "null") ?? initial,
  );
  return [
    v,
    (x) => {
      localStorage.setItem(k, JSON.stringify(x));
      set(x);
    },
  ];
}
function App({ user, logout }: { user: string; logout: () => void }) {
  const [route, R] = useState(location.hash),
    [open, O] = useState(false),
    [days, Y] = useState(30);
  useEffect(() => {
    function change() {
      R(location.hash);
      O(false);
      window.scrollTo(0, 0);
    }
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, []);
  const [, a, b, c] = route.split("/"),
    group = Object.keys(menu)[+a] || "运营总览",
    title = c
      ? "商品详情"
      : !live && b === "preview"
        ? a === "8"
          ? "异常与优化机会"
          : "每周推荐"
        : menu[group][+b] || menu[group][0] || group;
  const [weights, W] = useSaved(user + "weights", defaults),
    [draftWeights, V] = useState(weights);
  const [tasks, T] = useSaved<Task[]>(user + "tasks", []),
    [history, H] = useSaved<Task[]>(user + "history", []);
  const [draft, E] = useState<Task | null>(null),
    [settings, S] = useSaved<Record<string, string>>(user + "settings", {});
  const [fold, F] = useSaved(user + "fold", false),
    [flags, setFlags] = useSaved<Flags>(user + "issues", {});
  const list = live ? [] : products.map((p) => ({ ...p, value: score(p, weights) }));

  const recommended = list
    .filter(
      (p) => p.age >= 90 && p.value < 80 && !tasks.some((t) => t.id === p.id),
    )
    .sort((a, b) => a.value - b.value);
  function edit(id: number) {
    const before = list[id - 1].value;
    E(
      tasks
        .filter((t) => t.id === id)
        .map((t) => ({ ...t, before: t.after }))[0] || {
        id,
        before,
        after: before,
        status: "待优化",
        priority: before < 65 ? "高" : "中",
        note: "",
        time: "",
      },
    );
  }
  const rows = (items: typeof list) =>
    items.map((p) => ({
      商品: p.name,
      SKU: p.sku,
      状态: p.active ? "在售" : "草稿",
      上架天数: p.age,
      健康度: p.value,
    }));
  const catalog = (items: typeof list) => (
    <Table
      rows={rows(items)}
      filter="状态"
      action={(r) => {
        const id = list.find((p) => p.sku === r.SKU)!.id;
        return (
          <>
            <a href={"#/1/0/" + id}>详情</a>　
            <button type="button" onClick={() => edit(id)}>
              {tasks.some((t) => t.id === id) ? "编辑任务" : "+ 添加任务"}
            </button>
          </>
        );
      }}
    />
  );

  const taskTable = (records: Task[]) => (
    <Table
      filter="状态"
      rows={records.map((t) => ({
        商品: list[t.id - 1].name,
        SKU: list[t.id - 1].sku,
        优先级: t.priority,
        状态: t.status,
        优化内容: t.note,
        优化前: t.before,
        优化后: t.after,
        记录时间: t.time,
      }))}
      action={
        records === tasks
          ? (r) => (
              <button
                type="button"
                onClick={() => edit(list.find((p) => p.sku === r.SKU)!.id)}
              >
                编辑
              </button>
            )
          : undefined
      }
    />
  );
  function page() {
    if (!a || (+a !== 1 && +a !== 7) || c || title === "运行日志")
      return (
        <Hub
          key={route}
          {...{
            list,
            tasks,
            history,
            days,
            settings,
            flags,
            setFlags,
            edit,
            route,
            weights,
          }}
        />
      );

    switch (title) {
      case "全站商品":
        return catalog(list);
      case "商品健康度":
        return (
          <>
            <a href="#/7/2">配置评分规则 →</a>
            {catalog([...list].sort((a, b) => a.value - b.value))}
          </>
        );
      case "老商品优化清单":
        return (
          <>
            <header>
              <h3>优化任务</h3>
              <a href="#/1/0">＋ 手动选择商品</a>
            </header>
            {taskTable(tasks)}
            <h3>自动推荐 · 上架 ≥ 90 天，评分低于 80</h3>
            {catalog(recommended)}
          </>
        );
      case "优化历史":
        return taskTable(history);
      case "商品评分规则": {
        const sum = draftWeights.reduce((a, b) => a + b, 0);
        return (
          <section>
            {labels.map((l, i) => (
              <label key={l}>
                {l}
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={draftWeights[i]}
                  onChange={(e) =>
                    V(
                      draftWeights.map((v, j) =>
                        i === j ? +e.target.value : v,
                      ),
                    )
                  }
                />
              </label>
            ))}
            <button
              type="button"
              className="primary"
              disabled={
                sum !== 100 ||
                draftWeights.some((x) => x < 0 || !Number.isInteger(x))
              }
              onClick={() => W(draftWeights)}
            >
              保存规则 · {sum}/100
            </button>{" "}
            <button type="button" onClick={() => V(defaults)}>
              恢复默认草稿
            </button>{" "}
            {weights.join() === draftWeights.join() ? "已保存" : "未保存"}
          </section>
        );
      }

      case "API 连接管理":
      case "数据同步设置":
      case "SKU 规则":
        return (
          <section>
            仅保存演示配置，未启用真实同步或校验。
            {(title === "SKU 规则" ? ["SKU 前缀"] : platforms).map((l) => {
              const k = title === "API 连接管理" ? l : title + l;
              return (
                <label key={l} htmlFor={k}>
                  {l}
                  {title === "SKU 规则" ? (
                    <input
                      id={k}
                      value={settings[k] ?? "LL-"}
                      onChange={(e) => S({ ...settings, [k]: e.target.value })}
                    />
                  ) : (
                    <select
                      id={k}
                      value={
                        settings[k] ??
                        (k === l
                          ? sources(settings)[platforms.indexOf(l)].状态
                          : "关闭")
                      }
                      onChange={(e) =>
                        S({
                          ...settings,
                          [k]: e.target.value,
                          ...(["模拟正常", "暂无数据"].includes(e.target.value)
                            ? {
                                [k + "成功"]: new Date().toLocaleString(
                                  "zh-CN",
                                ),
                              }
                            : {}),
                        })
                      }
                    >
                      {(k === l
                        ? ["未连接", "模拟正常", "模拟异常", "暂无数据"]
                        : ["关闭", "每日", "每周"]
                      ).map((x) => (
                        <option key={x}>{x}</option>
                      ))}
                    </select>
                  )}
                </label>
              );
            })}
          </section>
        );
    }
  }
  return (
    <>
      <aside className={(open ? "show " : "") + (fold ? "fold" : "")}>
        <button
          type="button"
          className="toggle"
          onClick={() => F(!fold)}
          aria-label="折叠导航"
        >
          <Menu size={17} />
        </button>
        <h2>✉ LetLetter</h2>
        <small>OPERATIONS HUB</small>
        <nav>
          {[
            {label:"运营总览", ids:[0,8]},
            {label:"商品运营", ids:[1,2]},
            {label:"Google Ads", ids:[9]},
            {label:"流量分析", ids:[3,4,5]},
            {label:"每周报告", ids:[6]},
            {label:"系统设置", ids:[7]},
          ].map(({label,ids})=>{
            const Icon=icons[ids[0]];
            const active=ids.some(i=>Object.keys(menu)[i]===group);
            return <div key={label}>
              <a title={label} onClick={()=>F(false)} className={active?"on":""} href={"#/"+ids[0]+"/0"}>
                <Icon size={18}/>{label}
                {(ids.length>1||ids[0]===7||ids[0]===9)&&<ChevronDown size={14} style={{transform:active?"rotate(180deg)":undefined}}/>}
              </a>
              {active&&ids.map(i=>{
                const name=Object.keys(menu)[i];
                const current=name===group;
                const children=i===9?["广告系列与商品","搜索词报告","Shopify 标签"]:menu[name];
                const channel=[2,3,4,5].includes(i);
                return <div key={name}>
                  {(channel||i===8)&&<a href={"#/"+i+"/0"} className={current?"child on":"child"} style={{fontWeight:600}}>{name}</a>}
                  {(!channel||current)&&children.map((x,j)=>
                    <a key={x} href={"#/"+i+"/"+j} style={channel?{paddingLeft:44}:undefined} className={current&&(+b||0)===j?"child on":"child"}>{x}</a>)}
                </div>
              })}
            </div>
          })}
        </nav>
        <button type="button" onClick={logout}>
          退出登录
        </button>
      </aside>
      <main key={route}>
        <header>
          <button type="button" className="mobile" onClick={() => O(!open)}>
            <Menu />
          </button>
          <h2>{a==="9"&&b==="2"?"Google Ads · Shopify 标签":a==="9"&&b==="1"?"Google Ads · 搜索词报告":title}</h2>
          <em>{live ? "真实数据" : "演示数据"}</em>
          {!live && (
            <>
              <small>数据更新 {now}</small>
              <select value={days} onChange={(e) => Y(+e.target.value)}>
                {[7, 30, 90].map((n) => (
                  <option key={n} value={n}>
                    近 {n} 天
                  </option>
                ))}
              </select>
            </>
          )}
        </header>
        {a === "7" && (b === "5" || (live && b==="2")) ? (
          <Metafields live={live} />
        ) : live ? (
          a === "9" && b === "2" ? <AdGroups /> : a === "9" ? <Ads search={b==="1"} /> : <Live route={route} />
        ) : (import.meta.env.DEV || import.meta.env.MODE==="local-preview") &&
          b === "preview" &&
          (a === "8" || a === "1") ? (
          <Live route={route} preview />
        ) : (
          page()
        )}
      </main>
      {draft && (
        <div className="overlay">
          <section>
            <h3>{list[draft.id - 1].name}</h3>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const t = {
                  ...draft,
                  eventId: crypto.randomUUID(),
                  snapshot: windows,
                  time: new Date().toLocaleString("zh-CN"),
                };
                T([t, ...tasks.filter((x) => x.id !== t.id)]);
                H([t, ...history]);
                E(null);
              }}
            >
              <label>
                优先级
                <select
                  value={draft.priority}
                  onChange={(e) => E({ ...draft, priority: e.target.value })}
                >
                  {["高", "中", "低"].map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </label>
              <label>
                状态
                <select
                  value={draft.status}
                  onChange={(e) => E({ ...draft, status: e.target.value })}
                >
                  {["待优化", "进行中", "已完成"].map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </label>
              <textarea
                placeholder="优化内容"
                value={draft.note}
                onChange={(e) => E({ ...draft, note: e.target.value })}
              />
              <label>
                优化前 {draft.before} → 优化后
                <input
                  type="number"
                  required
                  min="0"
                  max="100"
                  value={draft.after}
                  onChange={(e) => E({ ...draft, after: +e.target.value })}
                />
              </label>
              <button type="submit" className="primary">
                保存并记录历史
              </button>
              <button type="button" onClick={() => E(null)}>
                取消
              </button>
            </form>
          </section>
        </div>
      )}
    </>
  );
}
createRoot(document.getElementById("root")!).render(
  <Auth>
    {(id, logout) => (
      <App key={id} user={"ll:v1:demo:" + id + ":"} logout={logout} />
    )}
  </Auth>,
);
