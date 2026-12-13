import { useState } from "react";
import {
  AreaChart,
  Area,
  ResponsiveContainer,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
} from "recharts";
import { ArrowUpRight } from "lucide-react";
import { Table } from "./Table";
import { Export } from "./Export";
import { labels, platforms, type Task } from "./model";
import {
  daily,
  detect,
  delta,
  links,
  missing,
  sources,
  windows,
  type Product,
  type Flags,
} from "./operations";

type Props = {
  list: Product[];
  tasks: Task[];
  history: Task[];
  days: number;
  settings: Record<string, string>;
  flags: Flags;
  setFlags: (f: Flags) => void;
  edit: (id: number) => void;
  route: string;
  weights: number[];
};
export function Hub({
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
}: Props) {
  const [, g, b, c, tab] = route.split("/"),
    page = +g || 0;
  const [selected, select] = useState(""),
    [scope, setScope] = useState("全部"),
    [scan, rescan] = useState("");
  const sync = sources(settings),
    issues = detect(list, settings, flags);
  const ready = (i: number) => sync[i].同步结果 === "成功";
  const status = (i: number) =>
    ready(i) ? missing : sync[i].状态 === "模拟正常" ? missing : sync[i].状态;
  const connection = (
    <Table rows={sync} filter="状态" action={() => <a href="#/7/0">管理</a>} />
  );
  function center(short = false) {
    const item = issues.find((x) => x.ID === selected);
    const filtered = issues.filter((x) =>
      short ? x.状态 === "待处理" : scope === "全部" || x.来源 === scope,
    );
    return (
      <>
        {!short && (
          <header>
            <select value={scope} onChange={(e) => setScope(e.target.value)}>
              {["全部", ...platforms].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
            检测到 {issues.length} 项 · {scan || "自动检测"}
            <button
              type="button"
              onClick={() => rescan(new Date().toLocaleString("zh-CN"))}
            >
              重新检测全部
            </button>
          </header>
        )}
        <Table
          filter="状态"
          rows={(short ? filtered.slice(0, 5) : filtered).map(
            ({ ID, 来源, 类型, 影响范围, 优先级, 状态 }) => ({
              ID,
              来源,
              类型,
              影响范围,
              优先级,
              状态,
            }),
          )}
          action={(r) => (
            <button type="button" onClick={() => select(String(r.ID))}>
              详情
            </button>
          )}
        />
        {item && (
          <div className="overlay">
            <section>
              <h3>
                {item.ID} · {item.类型}
              </h3>
              <p>
                {item.来源} / {item.影响范围} · {item.优先级}优先级
              </p>
              <p>{item.描述}</p>
              <p>建议：{item.建议}</p>
              <p>检测于 {scan || item.检测时间}</p>
              <p>
                {item.状态} · 完成时间 {item.完成时间}
              </p>
              <a
                href={
                  item.ID.startsWith("P")
                    ? "#/1/0/" + item.ID.slice(1).split("-")[0]
                    : "#/7/0"
                }
              >
                查看关联对象 →
              </a>
              <header>
                {["已完成", "暂缓", "待处理"].map((state, i) => (
                  <button
                    type="button"
                    key={state}
                    onClick={() => {
                      const time = new Date().toLocaleString("zh-CN");
                      setFlags({ ...flags, [item.ID]: { state, time } });
                      if (i === 2) rescan(time);
                      select("");
                    }}
                  >
                    {["标记完成", "暂缓", "重新检测"][i]}
                  </button>
                ))}
                <button type="button" onClick={() => select("")}>
                  关闭
                </button>
              </header>
            </section>
          </div>
        )}
      </>
    );
  }
  if (page === 8) return center();
  if (page === 7) return connection;
  if (page === 1 && c) {
    const p = list.find((x) => x.id === +c);
    if (!p) return <a href="#/1/0">商品不存在，返回列表</a>;
    const rel = links(p),
      index = Number(tab) || 0,
      records = history.filter((t) => t.id === p.id);
    return (
      <>
        <a href="#/1/0">← 全站商品</a>
        <header>
          <h2>{p.name}</h2>
          {p.sku} · {p.value} 分
          <button type="button" className="primary" onClick={() => edit(p.id)}>
            优化任务
          </button>
        </header>
        <div className="tabs">
          {[
            "商品基本信息",
            "商品健康度",
            "GMC 表现",
            "GSC 表现",
            "GA4 表现",
            "Pinterest 关联",
            "优化历史",
          ].map((x, i) => (
            <a
              key={x}
              className={i === index ? "on" : ""}
              href={"#/1/0/" + c + "/" + i}
            >
              {x}
            </a>
          ))}
        </div>
        <section>
          {index === 0 ? (
            <>
              {Object.entries(rel).map(([k, v]) => (
                <header key={k}>
                  {k}
                  <strong>{v}</strong>
                </header>
              ))}
              {p.shopifyId ? (
                <a
                  href={
                    "https://admin.shopify.com/store/" +
                    encodeURIComponent(
                      import.meta.env.VITE_SHOP_HANDLE || "letletter",
                    ) +
                    "/products/" +
                    p.shopifyId
                  }
                >
                  Shopify 编辑 ↗
                </a>
              ) : (
                "仅演示关联标识 · Shopify 编辑待接入"
              )}
            </>
          ) : index === 1 ? (
            labels.map((l, i) => (
              <header key={l}>
                {l}
                <strong>
                  {p.checks[i] ? weights[i] : 0} / {weights[i]}
                </strong>
              </header>
            ))
          ) : index === 6 ? (
            <>
              {!records.length && missing}
              {records.map((t) => (
                <details key={t.eventId ?? JSON.stringify(t)}>
                  <summary>
                    {t.time} · {t.status} · {t.before} → {t.after} 分
                  </summary>
                  <p>{t.note || "无修改说明"}</p>
                  <Table rows={t.snapshot ?? windows} />
                </details>
              ))}
            </>
          ) : (
            <>
              <h3>
                {platforms[index - 1]} · {status(index - 1)}
              </h3>
              <p>
                关联标识　{[rel.GMC, rel.页面, rel.页面, rel.Pin][index - 2]}
              </p>
              商品级指标待接入 · 不使用全站数据推算
            </>
          )}
        </section>
        <Export
          name={p.sku}
          rows={[
            rel,
            ...records.map((t) => ({
              SKU: p.sku,
              优化前: t.before,
              优化后: t.after,
              日期: t.time,
              状态: t.status,
            })),
            ...records.flatMap((t) =>
              (t.snapshot ?? windows).map((w) => ({ ...w, 日期: t.time })),
            ),
          ]}
        />
      </>
    );
  }
  const all = daily(days * 2),
    current = all.slice(days);
  type Metric = Exclude<keyof (typeof current)[number], "日期">;
  function plot(i: number, title: string, keys: Metric[]) {
    return (
      <section>
        <header>
          <h3>{title}</h3>
          <small>{platforms[i]}</small>
        </header>
        {!ready(i) ? (
          status(i)
        ) : (
          <ResponsiveContainer width="100%" height={205}>
            <AreaChart data={current}>
              <CartesianGrid vertical={false} stroke="#eeeaf4" />
              <XAxis dataKey="日期" minTickGap={32} />
              <YAxis width={48} />
              <Tooltip />
              <Legend />
              {keys.map((key, j) => (
                <Area
                  isAnimationActive={false}
                  key={key}
                  dataKey={key}
                  type="monotone"
                  stroke={j ? "#1ca996" : "#7836b4"}
                  fill={j ? "#1ca996" : "#7836b4"}
                  fillOpacity={0.1}
                  strokeWidth={2}
                />
              ))}
            </AreaChart>
          </ResponsiveContainer>
        )}
      </section>
    );
  }
  function platform(i: number, range = days) {
    if (!ready(i)) return [{ 状态: status(i) }];
    if (!i) return list.map(links);
    if (i === 4) return list.map((p) => ({ SKU: p.sku, Pin: links(p).Pin }));
    return daily(range).map(
      ({
        日期,
        免费曝光,
        免费点击,
        搜索曝光,
        搜索点击,
        会话,
        加购,
      }): Record<string, string | number> =>
        i === 1
          ? { 日期, 免费曝光, 免费点击 }
          : i === 2
            ? { 日期, 搜索曝光, 搜索点击 }
            : { 日期, 会话, 加购 },
    );
  }
  if (page >= 2 && page <= 5) {
    const i = page - 1;
    return (
      <>
        <p>
          {platforms[i]} · {sync[i].状态} · 最后成功同步 {sync[i].最后成功同步}{" "}
          · 专项接口待接入
        </p>
        <h3>平台汇总 · 近 {days} 天</h3>
        <Export name={platforms[i]} rows={platform(i)} />
        <Table rows={platform(i)} />
      </>
    );
  }
  const low = list
    .filter((p) => p.value < 80)
    .sort((a, b) => a.value - b.value);
  const sum = (k: Metric, rows = current) => rows.reduce((n, r) => n + r[k], 0);
  const weekDay = ((new Date().getDay() + 6) % 7) + 1;
  const metrics: [string, number, number, string, number?][] = [
    ["商品总数", 0, list.length, "1/0"],
    [
      "本周新增商品",
      0,
      list.filter((p) => p.age < weekDay).length,
      "1/0",
      list.filter((p) => p.age >= 7 && p.age < 7 + weekDay).length,
    ],
    ["待优化商品", 0, low.length, "1/1"],
    [
      "平均健康度",
      0,
      +(list.reduce((s, p) => s + p.value, 0) / list.length).toFixed(1),
      "1/1",
    ],
  ];
  for (const [name, i, k, path] of [
    ["免费展示曝光", 1, "免费曝光", "2/2"],
    ["免费展示点击", 1, "免费点击", "2/2"],
    ["搜索曝光", 2, "搜索曝光", "3/0"],
    ["搜索点击", 2, "搜索点击", "3/0"],
    ["网站访问量", 3, "会话", "4/0"],
    ["加购次数", 3, "加购", "4/1"],
    ["订单数量", 0, "订单", "6/0"],
    ["销售金额 · USD", 0, "销售额", "6/0"],
  ] as const)
    metrics.push([name, i, sum(k), path, sum(k, all.slice(0, days))]);
  if (page === 6) {
    const pack = [
      ...sync,
      ...platforms.flatMap((来源, i) =>
        platform(i, 7).map((x) => ({ 来源, ...x })),
      ),
      ...issues,
      ...daily(7)
        .map(({ 日期, 订单, 销售额 }) => ({
          来源: "Shopify",
          日期,
          订单,
          销售额,
        }))
        .filter(() => ready(0)),
      ...history.map((t) => ({
        SKU: list[t.id - 1].sku,
        时间: t.time,
        优化前: t.before,
        优化后: t.after,
        状态: t.status,
      })),
    ];
    return (
      <>
        <section>
          <h3>近 7 天 · 运营分析数据包</h3>
          <p>每日指标、商品快照、异常、连接状态及优化记录 · 不含备注</p>
          <Export name="周报" rows={pack} />
          <select
            value={selected || "0"}
            onChange={(e) => select(e.target.value)}
          >
            {platforms.map((x, i) => (
              <option value={i} key={x}>
                {x}
              </option>
            ))}
          </select>
          <Export name={platforms[+selected]} rows={platform(+selected, 7)} />
        </section>
        <Table
          rows={daily(7).map(({ 日期, 订单, 销售额, 会话 }) => ({
            日期,
            订单: ready(0) ? 订单 : status(0),
            销售额: ready(0) ? 销售额 : status(0),
            会话: ready(3) ? 会话 : status(3),
          }))}
        />
      </>
    );
  }
  return (
    <>
      <div className="cards">
        {metrics.map(([name, i, n, path, prev]) => (
          <a key={name} href={"#/" + path}>
            <section>
              <header>
                {name}
                <ArrowUpRight size={15} />
              </header>
              <b>{ready(i) ? n.toLocaleString() : status(i)}</b>
              <footer>
                {["Shopify", "GMC", "GSC", "GA4"][i]}
                <small>
                  {!ready(i)
                    ? "—"
                    : prev === undefined
                      ? "当前快照"
                      : "环比 " + delta(n, prev)}
                </small>
              </footer>
            </section>
          </a>
        ))}
      </div>
      <header>
        <h3>本周需要关注的问题</h3>
        <a href="#/8/0">异常与优化机会 →</a>
      </header>
      {center(true)}
      <header>
        <h3>数据趋势 · 近 {days} 天</h3>
        <small>环比前一等长周期 · 本周新增自周一起 · 待优化低于 80 分</small>
      </header>
      <div className="split">
        {plot(3, "网站流量 · 会话数", ["会话"])}
        {plot(2, "自然搜索 · 网页", ["搜索曝光", "搜索点击"])}
        {plot(1, "免费商品展示", ["免费曝光", "免费点击"])}
        <section>
          <h3>商品健康度分布 · 当前</h3>
          {["优秀 ≥ 90", "良好 80–89", "待优化 60–79", "重点关注 < 60"].map(
            (l, i) => {
              const n = list.filter(
                (p) =>
                  p.value >= [90, 80, 60, 0][i] &&
                  p.value < [101, 90, 80, 60][i],
              ).length;
              return (
                <div key={l}>
                  <header>
                    {l}
                    <strong>{n} 件</strong>
                  </header>
                  <div className="bar">
                    <div
                      style={{
                        width: (n / list.length) * 100 + "%",
                        background: [
                          "#7836b4",
                          "#22ad97",
                          "#efae4f",
                          "#ec7788",
                        ][i],
                      }}
                    />
                  </div>
                </div>
              );
            },
          )}
        </section>
      </div>
      <header>
        <h3>本周优先优化商品</h3>
        <a href="#/1/2">优化清单 →</a>
      </header>
      <Table
        filter="状态"
        rows={low
          .filter(
            (p) =>
              p.age >= 90 &&
              !tasks.some((t) => t.id === p.id && t.status === "已完成"),
          )
          .slice(0, 8)
          .map((p) => {
            const t = tasks.find((t) => t.id === p.id);
            return {
              商品: p.name,
              SKU: p.sku,
              健康度: p.value,
              主要问题: labels.filter((_, i) => !p.checks[i]).join("、"),
              优先级: t?.priority ?? (p.value < 65 ? "高" : "中"),
              状态: t?.status || "待添加",
            };
          })}
        action={(r) => (
          <button
            type="button"
            onClick={() => edit(list.find((p) => p.sku === r.SKU)!.id)}
          >
            优化
          </button>
        )}
      />
      <header>
        <h3>数据源连接状态</h3>
        <small>仅模拟 · 所有真实 API 待接入</small>
      </header>
      {connection}
    </>
  );
}
