import { ActionPlan, Thresholds, preferences } from "./ActionPlan";
import { plan } from "./opportunity";
import {
  Box,
  CircleCheck,
  Activity,
  CircleAlert,
  ChartNoAxesColumnIncreasing,
  Search,
  Store,
  Pin,
  RefreshCw,
} from "lucide-react";
import { changes, type Change } from "./effects";
import { lazy, Suspense, useState } from "react";
import { day, trend } from "./period";
import {
  recommend,
  searchGroups,
  imageGroups,
  type ProductInfo,
  type Entry,
  type TaskInfo,
} from "./decision";
import "./overview.css";
const Chart = lazy(() => import("./ChannelTrend"));
type Run = {
  source: string;
  status: string;
  finished: string;
  until_day: string;
  started: string;
};
export type Context = {
  jobs: TaskInfo[];
  weekly: TaskInfo[];
  target: number;
  age: number;
  shop?: { status: string; finished_at: string | null };
  failures?: number;
  shopOk?: string | null;
  refresh: () => void;
  add: (id: string, priority: number, note: string) => void;
};
const sources = ["merchant", "search", "analytics", "pinterest"];
const names = [
  "Google Merchant Center",
  "Google Search Console",
  "Google Analytics",
  "Pinterest",
];
const detail = (id: string) => "#/1/0/" + id.split("/").pop();
function download(text: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([text.replaceAll("<", "&lt;").replaceAll("[", "&#91;")], {
      type: "text/markdown;charset=utf-8",
    }),
  );
  a.download = "LetLetter-" + day(1) + ".md";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
export function Overview({
  ctx,
  entries,
  items,
  runs,
  days,
  range,
  summary,
  weekly,
  events,
  all,
}: {
  ctx: Context;
  entries: Entry[];
  all: Entry[];
  items: ProductInfo[];
  runs: Run[];
  days: number;
  range: (n: number) => void;
  summary: string[];
  weekly: boolean;
  events: Change[] | null;
}) {
  const [tab, setTab] = useState("impressions");
  const dates = Array.from({ length: days }, (_, i) => day(days - i));

  const last = (s: string) =>
    runs.find((r) => r.source === s && r.status === "success");
  const latest = (s: string) => runs.find((r) => r.source === s);
  const stats = sources.map((s, i) => {
    const ok = last(s),
      current = latest(s);
    const rows = all
      .map((e) => e.row)
      .filter(
        (r) => r.source === s && r.report === (i === 0 ? "free" : "daily"),
      );
    const observed = rows.filter((r) => r.day >= day(days));
    const n = new Set(observed.map((r) => r.day)).size;
    const end = rows
      .map((r) => r.day)
      .sort()
      .at(-1);
    const state = !current
      ? "尚未连接"
      : current.status === "failed"
        ? "同步失败"
        : current.status === "running"
          ? "同步中"
          : !end
            ? "暂无数据"
            : end < day(1)
              ? "数据延迟"
              : n < days
                ? "部分覆盖"
                : "同步成功";
    const keys = [
      [
        ["impressions", "免费曝光"],
        ["clicks", "免费点击"],
      ],
      [
        ["impressions", "自然曝光"],
        ["clicks", "自然点击"],
      ],
      [
        ["sessions", "会话"],
        ["eventCount", "加购事件"],
        ["ecommercePurchases", "购买事件"],
        ["purchaseRevenue", "购买收入"],
      ],
      [
        ["IMPRESSION", "Pin 曝光"],
        ["OUTBOUND_CLICK", "站外点击"],
      ],
    ][i];
    const metrics = keys.map(([key, title]) => {
      const data =
        key === "eventCount"
          ? all
              .map((x) => x.row)
              .filter(
                (r) =>
                  r.source === s &&
                  r.report === "eventName" &&
                  r.payload.eventName === "add_to_cart",
              )
          : rows;
      const now = trend(data, key, dates),
        prev = trend(
          data,
          key,
          dates.map((_, j) => day(2 * days - j)),
        );
      const count = now.filter((p) => p.value !== null).length;
      const sum = (ps: typeof now) =>
        ps.reduce((a, b) => a + (b.value ?? 0), 0);
      const value = sum(now),
        base = sum(prev);
      const unit = new Set(data.map((r) => r.payload.currency));
      const money = key === "purchaseRevenue";
      const valid =
        !money ||
        (unit.size === 1 &&
          /^[A-Z]{3}$/.test(String(data[0]?.payload.currency)));
      const change =
        count === days &&
        prev.every((p) => p.value !== null) &&
        base > 0 &&
        valid
          ? ((value / base - 1) * 100).toFixed(1) + "%"
          : null;
      return {
        key,
        title,
        now,
        prev,
        total: value,
        base,
        count,
        change,
        value:
          count && valid
            ? (money ? String(data[0].payload.currency) + " " : "") +
              value.toLocaleString("zh-CN", { maximumFractionDigits: 2 })
            : "—",
      };
    });
    return { s, ok, state, end, n, metrics, name: names[i] };
  });
  const [thresholds, configure] = useState(preferences);
  const scored = items.filter((p) => p.score != null);
  const score = scored.length
    ? (scored.reduce((n, p) => n + p.score!, 0) / scored.length).toFixed(1)
    : "—";
  const rejected = new Set(
    entries
      .filter(
        (e) =>
          e.row.report === "products" &&
          Array.isArray(e.row.payload.issues) &&
          e.row.payload.issues.some((i) => i.severity === "DISAPPROVED"),
      )
      .map((e) => e.pid || e.key),
  );
  const review = items.filter((p) =>
    p.checks?.some((c) => c.status === "待复核"),
  );
  const fixes = items.filter((p) => p.issues?.length);
  const done = ctx.weekly.filter((j) => j.state === "done").length;
  const images = imageGroups(entries);
  const seo = searchGroups(
    all.map((e) => e.row),
    "page",
    day(days),
    day(2 * days),
    thresholds,
  ).filter((r) => r.tip !== "—");
  const rising = new Set(
    seo.filter((q) => q.reason.includes("持续增长")).map((q) => q.url),
  );
  const growing = new Set(
    entries.flatMap((e) =>
      e.pid &&
      e.row.source === "search" &&
      e.row.report === "page" &&
      rising.has(String(e.row.payload.url))
        ? [e.pid]
        : [],
    ),
  );
  const rec = recommend(
    items,
    entries,
    ctx.jobs,
    ctx.target,
    ctx.age,
    days,
    thresholds,
    growing,
  );
  const offersSeen = entries.some(
    (e) => e.row.source === "merchant" && e.row.report === "products",
  );
  const searchSeen = entries.some(
    (e) => e.row.source === "search" && e.row.report === "page",
  );
  const ready = ctx.shopOk || items.length > 0;
  const alerts = [
    [
      "严重异常",
      offersSeen ? rejected.size : "—",
      "Merchant 拒登商品或未匹配 Offer",
      "2/1",
    ],
    [
      "待人工复核",
      ready ? review.length : "—",
      "Shopify 字段待复核商品",
      "8/0",
    ],
    ["优化建议", ready ? fixes.length : "—", "Shopify 内容需优化商品", "1/1"],
    [
      "图片问题",
      offersSeen ? new Set(images.flatMap((i) => [...i.offers])).size : "—",
      "存在图片建议的 Offer",
      "2/1",
    ],
    ["搜索机会", searchSeen ? seo.length : "—", "达到样本门槛的页面", "3/2"],
  ] as const;
  const sync = [
    {
      name: "Shopify",
      state:
        ctx.shop?.status === "success"
          ? "同步成功"
          : ctx.shop?.status === "running"
            ? "同步中"
            : ctx.shop
              ? "同步失败"
              : "尚未连接",
      time: ctx.shopOk,
      failures: ctx.failures,
    },
    ...stats.map((t) => ({
      name: t.name,
      state: t.state,
      time: t.ok?.finished,
      failures: runs.filter(
        (r) =>
          r.source === t.s &&
          r.status === "failed" &&
          (!t.ok || r.started > t.ok.started),
      ).length,
    })),
  ];
  const affected = new Set([...review, ...fixes].map((p) => p.id));
  const published = items.filter(
    (p) =>
      p.status === "ACTIVE" &&
      p.published_at &&
      Date.parse(p.published_at) <= Date.now(),
  );
  const core = [
    ["商品总数", items.length, "1/0", Box],
    ["已发布", published.length, "1/0", CircleCheck],
    ["平均健康度", score, "1/1", Activity],
    ["异常或待复核", affected.size, "8/0", CircleAlert],
  ] as const;
  const rejectedOffers = new Set(
    entries.flatMap(({ row: r }) =>
      r.source === "merchant" &&
      r.report === "products" &&
      r.payload.offer &&
      Array.isArray(r.payload.issues) &&
      r.payload.issues.some((i) => i.severity === "DISAPPROVED")
        ? [String(r.payload.offer)]
        : [],
    ),
  );
  const ctr = (points: "now" | "prev") => {
    const [imp, clicks] = stats[1].metrics;
    const n = points === "now" ? "total" : "base";
    return imp[n] > 0 &&
      imp[points].every(
        (p, i) => (p.value === null) === (clicks[points][i].value === null),
      )
      ? ((100 * clicks[n]) / imp[n]).toFixed(2) + "%"
      : "—";
  };
  const icons = [Store, Search, ChartNoAxesColumnIncreasing, Pin];
  const shop = sync[0];
  const recList = (
    <div className="ll-recs">
      {rec.length
        ? rec.map((r, i) => (
            <details key={r.p.id}>
              <summary>
                <span>{String(i + 1).padStart(2, "0")}</span>
                <strong>{r.p.title}</strong>
                <small className={r.severe ? "bad" : "warn"}>
                  {r.priority}优先级
                </small>
              </summary>
              <p>
                {r.evidence} · 预期改善 {r.goal}
              </p>
              {[...new Set(r.tips)].map((t) => (
                <p key={t}>{t}</p>
              ))}
              <ActionPlan p={r.p} />
              <footer>
                <a href={detail(r.p.id)}>查看商品</a>　
                <a
                  href={
                    "https://admin.shopify.com/store/qhazc0-sn/products/" +
                    r.p.id.split("/").pop()
                  }
                  target="_blank"
                  rel="noreferrer"
                >
                  Shopify 编辑 ↗
                </a>
                　
                {r.active ? (
                  "已有任务"
                ) : (
                  <button
                    type="button"
                    onClick={() =>
                      ctx.add(
                        r.p.id,
                        r.severe ? 1 : 2,
                        [...new Set(r.tips)].join("；").slice(0, 450),
                      )
                    }
                  >
                    {ctx.weekly.some(
                      (j) =>
                        j.product_id === r.p.id &&
                        j.state === "done" &&
                        j.fingerprint === r.p.fingerprint,
                    )
                      ? "重新复查任务"
                      : "添加优化任务"}
                  </button>
                )}
              </footer>
            </details>
          ))
        : "暂无符合条件的推荐"}
    </div>
  );
  if (weekly) {
    const terms = searchGroups(
      all.map((e) => e.row),
      "queryPage",
      day(7),
      day(14),
      thresholds,
    ).filter((q) => q.now);
    const lines = [
      "# LetLetter 每周运营报告 · " + day(7) + " 至 " + day(1),
      "## 1. 运营摘要",
      ...summary,
      "平均健康度 " + score,
      "## 2. 数据完整性",
      "Shopify · " +
        shop.state +
        " · 最近成功 " +
        (shop.time ? new Date(shop.time).toLocaleString("zh-CN") : "—"),
      ...stats.map(
        (t) =>
          t.name +
          " · " +
          t.state +
          " · " +
          t.n +
          "/7天 · 最新 " +
          (t.end ?? "—") +
          " · 最近成功 " +
          (t.ok?.finished
            ? new Date(t.ok.finished).toLocaleString("zh-CN")
            : "—"),
      ),
      "## 3. 渠道趋势",
      ...stats.flatMap((t) =>
        t.metrics.map(
          (m) =>
            t.name +
            " · " +
            m.title +
            " " +
            m.value +
            " · " +
            m.count +
            "/7天 · 环比 " +
            (m.change ?? "不可比"),
        ),
      ),
      "自然搜索 CTR " +
        ctr("now") +
        " · 上期 " +
        ctr("prev") +
        "，仅按有记录且曝光与点击日期一致的样本计算。",
      "## 4. 重点异常",
      ...(offersSeen
        ? [
            "拒登 Offer " +
              rejectedOffers.size +
              " · 确认主图 URL " +
              images.filter((g) => g.confirmed).length +
              " · 其余图片待核实 " +
              images.filter((g) => !g.confirmed).length +
              " 组。",
          ]
        : ["Merchant 商品快照暂无数据。"]),
      ...(stats[0].metrics[0].count &&
      stats[0].metrics[0].total === 0 &&
      stats[0].metrics[1].total > 0
        ? ["免费展示存在点击但曝光为零，请核实国家、日期和数据延迟。"]
        : []),
      ...alerts.map((a) => a[2] + " " + a[1]),
      ...[
        ...new Set(
          entries.flatMap((e) =>
            e.row.report === "products" && Array.isArray(e.row.payload.issues)
              ? e.row.payload.issues.map(
                  (i) => String(i.code) + " · " + String(i.severity),
                )
              : [],
          ),
        ),
      ],
      "## 5. 搜索机会",
      ...seo.slice(0, 10).map((x) => x.url + " · " + x.reason + " · " + x.tip),
      ...(!seo.length ? ["样本不足或未达到门槛"] : []),
      ...terms
        .slice(0, 5)
        .map(
          (q) =>
            q.name +
            " · " +
            q.url +
            " · 曝光 " +
            q.now?.n +
            "，点击 " +
            q.now?.c +
            " · " +
            q.reason +
            " · " +
            q.tip,
        ),
      ...(!terms.length ? ["暂无关键词与页面联合明细，保留页面分析。"] : []),
      "## 6. 本周优先优化",
      ...rec.map(
        (r, i) =>
          i + 1 + ". " + r.p.title + " · " + r.priority + " · " + r.evidence,
      ),
      "## 7. 具体修改建议",
      ...rec.map(
        (r) =>
          r.p.title +
          " · " +
          [...new Set(r.tips)].join("；") +
          " · 预期改善 " +
          r.goal,
      ),
      "### Pinterest 本周内容建议",
      ...plan(items, entries, thresholds).lines,
      "## 8. 上周任务效果",
      ...(!events
        ? ["追踪记录暂不可用，无法判断效果。"]
        : events.length === 0
          ? ["上周没有已记录的修改。"]
          : []),
      ...(events ?? [])
        .filter((e) => e.changed_on >= day(14) && e.changed_on < day(7))
        .map(
          (e) =>
            (items.find((p) => p.id === e.product_id)?.title ?? e.product_id) +
            " · " +
            e.field_name +
            " · " +
            e.changed_on +
            " · " +
            changes(e, all)
              .filter((x) => x.窗口.startsWith("7天"))
              .map(
                (x) =>
                  x.窗口 + " " + x.修改前 + " → " + x.修改后 + " · " + x.表现,
              )
              .join("，"),
        ),
      ...ctx.jobs
        .filter(
          (j) =>
            j.completed_at &&
            j.completed_at.slice(0, 10) >= day(14) &&
            j.completed_at.slice(0, 10) < day(7),
        )
        .map(
          (j) =>
            (items.find((p) => p.id === j.product_id)?.title ?? "—") +
            " · 查看商品效果追踪",
        ),
      "缺少完整基线或观察窗口时不评估改善。",
      "## 9. 其他运营任务",
      ...ctx.jobs
        .filter(
          (j) =>
            j.state !== "done" &&
            j.state !== "removed" &&
            !ctx.weekly.includes(j),
        )
        .map(
          (j) =>
            (items.find((p) => p.id === j.product_id)?.title ?? "—") +
            " · " +
            (j.note ?? "待处理"),
        ),
      "## 10. 待确认事项",
      "商品关联与优先复核",
      "未匹配或冲突的商品明细 " +
        entries.filter((e) => e.key && !e.pid).length +
        " 条。GA4 购买事件不代表 Shopify 订单。各平台数据按报表日期统计。",
    ];
    return (
      <section className="ll-report">
        <button type="button" onClick={() => download(lines.join("\n\n"))}>
          导出近七天 Markdown
        </button>
        {lines.map((l) =>
          l.startsWith("#") ? (
            <h3 key={l}>{l.replace(/^#+ /, "")}</h3>
          ) : (
            <p key={l}>{l}</p>
          ),
        )}
        <h3>商品关联与优先复核</h3>
        <Thresholds value={thresholds} update={configure} />
        {recList}
      </section>
    );
  }
  const graph = (i: number, k: string) => {
    const m = stats[i].metrics.find((v) => v.key === k)!;
    return (
      <article>
        <div className="ll-top">
          <h3>{i === 1 ? "自然搜索" : "网站访问"}</h3>
          {i === 1 ? (
            <select
              aria-label="趋势指标"
              value={tab}
              onChange={(e) => setTab(e.target.value)}
            >
              <option value="impressions">自然曝光</option>
              <option value="clicks">自然点击</option>
            </select>
          ) : (
            <small>GA4 · 会话</small>
          )}
        </div>
        <small>
          {m.count}/{days}天 · 空白表示无完整记录
        </small>
        {m.count ? (
          <Suspense fallback="加载中">
            <Chart points={m.now} selectedKey={m.title} />
          </Suspense>
        ) : (
          <p>{stats[i].state}</p>
        )}
      </article>
    );
  };
  return (
    <div className="ll-dash">
      <div className="ll-toolbar">
        <span>
          {day(days)} 至 {day(1)} · 平台报表日期
        </span>
        <select
          aria-label="渠道统计周期"
          value={days}
          onChange={(e) => range(Number(e.target.value))}
        >
          {[7, 28, 30, 90].map((n) => (
            <option key={n} value={n}>
              近 {n} 天
            </option>
          ))}
        </select>
        <button onClick={ctx.refresh} type="button">
          <RefreshCw size={14} /> 刷新
        </button>
      </div>
      <section className="ll-shop">
        <div className="ll-top">
          <h3>Shopify 商品概况</h3>
          <small
            className={
              shop.state === "同步成功"
                ? "good"
                : shop.state === "同步失败"
                  ? "bad"
                  : "warn"
            }
          >
            {shop.state === "同步成功" && <CircleCheck size={14} />}{" "}
            {shop.state}
          </small>
        </div>
        <div className="ll-core">
          {core.map(([label, value, href, Icon], i) => (
            <a key={label} href={"#/" + href}>
              <Icon
                size={19}
                color={i === 3 && affected.size ? "#a45700" : "#7836b4"}
              />
              <span>{label}</span>
              <b className={i === 3 && affected.size ? "warn" : ""}>
                {ready ? value : "—"}
              </b>
            </a>
          ))}
        </div>
        <div className="ll-summary">
          <small>
            最近同步成功{" "}
            {shop.time
              ? new Date(shop.time).toLocaleString("zh-CN", {
                  dateStyle: "short",
                  timeStyle: "short",
                })
              : "—"}
          </small>
          <a href="#/2/1" className={offersSeen && rejected.size ? "bad" : ""}>
            严重拒登 {offersSeen ? rejected.size : "—"}
          </a>
          <a href="#/8/0" className={review.length ? "warn" : ""}>
            待复核 {ready ? review.length : "—"}
          </a>
          <a href="#/1/1">优化建议 {ready ? fixes.length : "—"}</a>
          <a href="#/1/2">
            本周完成 {done} / {ctx.weekly.length}{" "}
            <progress value={done} max={ctx.weekly.length || 1} />
          </a>
        </div>
      </section>
      <div className="ll-grid">
        {graph(1, tab)}
        {graph(2, "sessions")}
      </div>
      <div className="ll-top">
        <h3>渠道表现</h3>
        <small>近 {days} 天</small>
      </div>
      <div className="ll-grid ll-channels">
        {[1, 0, 2, 3].map((i) => {
          const t = stats[i],
            Icon = icons[i];
          const mismatch =
            i === 0 &&
            t.metrics[0].count &&
            t.metrics[0].total === 0 &&
            t.metrics[1].total > 0;
          return (
            <article key={t.s}>
              <div className="ll-top">
                <a className="ll-channel-name" href={"#/" + (i + 2) + "/0"}>
                  <Icon
                    size={17}
                    color={["#2175b4", "#3873df", "#e7810b", "#d01936"][i]}
                  />
                  {t.name}
                </a>
                <small>
                  覆盖 {t.n}/{days}天
                </small>
              </div>
              {t.state !== "尚未连接" && (
                <div className={i < 2 ? "ll-values ll-three" : "ll-values"}>
                  {t.metrics.map((m) => (
                    <div key={m.key}>
                      <span>{m.title}</span>
                      <b>{m.value}</b>
                      <small>
                        {m.value === "—"
                          ? "暂无数据"
                          : m.change
                            ? "环比 " + m.change
                            : i === 1
                              ? "上期 " +
                                (m.prev.some((p) => p.value !== null)
                                  ? m.base.toLocaleString("zh-CN")
                                  : "—")
                              : m.count !== t.n
                                ? m.count + "/" + days + "天"
                                : ""}
                      </small>
                    </div>
                  ))}
                  {i === 1 && (
                    <div>
                      <span>CTR</span>
                      <b>{ctr("now")}</b>
                      <small>上期 {ctr("prev")}</small>
                    </div>
                  )}
                  {i === 0 && (
                    <div>
                      <span>拒登 Offer</span>
                      <b className={rejectedOffers.size ? "bad" : ""}>
                        {offersSeen ? rejectedOffers.size : "—"}
                      </b>
                    </div>
                  )}
                </div>
              )}
              {mismatch ? (
                <small className="warn">
                  有点击但曝光为零，请核对同期报表。
                </small>
              ) : i === 1 && t.n > 0 && t.n < days ? (
                <small>当前周期数据不完整，暂不计算环比。</small>
              ) : null}
              <div className="ll-bottom">
                <small
                  className={
                    t.state === "同步失败"
                      ? "bad"
                      : t.state === "同步成功"
                        ? "good"
                        : "warn"
                  }
                >
                  {t.state}
                </small>
                <small>最新 {t.end ?? "—"}</small>
                <a href={"#/" + (i + 2) + "/0"}>详情 ↗</a>
              </div>
            </article>
          );
        })}
      </div>
      <article>
        <div className="ll-top">
          <h3>本周优先优化 · TOP {ctx.target}</h3>
          <a href="#/1/2">管理任务 ↗</a>
        </div>
        <Thresholds value={thresholds} update={configure} />
        {recList}
      </article>
      <article>
        <h3>重点异常与优化机会</h3>
        {alerts.map(([label, n, desc, href], i) => (
          <a className="ll-row" key={label} href={"#/" + href}>
            <strong
              className={
                Number(n) > 0
                  ? i === 0
                    ? "bad"
                    : i === 1
                      ? "warn"
                      : ""
                  : n === 0
                    ? "good"
                    : ""
              }
            >
              {label}
            </strong>
            <span>{desc}</span>
            <b>{n} ↗</b>
          </a>
        ))}
      </article>
      <article>
        <h3>数据同步状态</h3>
        {sync.map((t, i) => (
          <a
            key={t.name}
            href={i ? "#/" + (i + 1) + "/0" : "#/7/0"}
            className="ll-row"
          >
            <strong>{t.name}</strong>
            <span>
              最近成功 {t.time ? new Date(t.time).toLocaleString("zh-CN") : "—"}
            </span>
            <small
              className={
                t.state === "同步成功"
                  ? "good"
                  : t.state === "同步失败"
                    ? "bad"
                    : "warn"
              }
            >
              {t.state}
              {t.failures ? " · 连续失败 " + t.failures + " 次" : ""}
            </small>
          </a>
        ))}
      </article>
    </div>
  );
}
