import { PinterestPlan, preferences } from "./ActionPlan";
import { lastView, rememberView, report as cacheReport } from "./reportCache";
import { Diagnostics } from "./Diagnostics";
import { Effects } from "./EffectPanel";
import type { Change } from "./effects";
import { Overview, type Context } from "./Overview";
import { useEffect, useState } from "react";
import { db } from "./client";
import { matcher, type Link, type SourceRow } from "./association";
import { hint, day } from "./period";

import { Table } from "./Table";
import { insights } from "./insights";

const sources = ["merchant", "search", "analytics", "pinterest"];
const labels = [
  "Merchant Center",
  "Search Console",
  "Google Analytics",
  "Pinterest",
];
const views = [
  ["products", "products", "free", "free"],
  ["daily", "query", "page", "inspection"],
  ["daily", "pagePath", "eventName"],
  ["pins", "boards", "pins", "daily"],
];
type Run = {
  source: string;
  started: string;
  finished: string;
  status: string;
  records: number;
  until_day: string;
};
type Item = {
  id: string;
  title: string;
  url: string | null;
  score?: number | null;
};
type Variant = { id: string; product_id: string; sku: string | null };
async function read<T>(
  table: string,
  columns: string,
  sort: string,
  days: number,
  source?: string,
  summary = false,
) {
  const out: T[] = [];
  while (true) {
    let q = db!
      .from(table)
      .select(columns)
      .order(sort)
      .range(out.length, out.length + 499);
    if (source) q = q.eq("source", source);
    else if (table !== "ll_product_variants") q = q.in("source", sources);
    if (table === "ll_product_variants") q = q.is("removed_at", null);
    if (table === "ll_channel_data") {
      q = q.gte("day", day(days * 2)).lt("day", day(0));
      if (summary) q = q.in("report", ["free", "daily", "eventName"]);
    }
    if (table === "ll_links") q = q.order("external_key");
    const { data, error } = await q;
    if (error || !data) throw error;
    out.push(...(data as unknown as T[]));
    if (data.length < 500) return out;
  }
}
async function loadEvents(pid?: string) {
  const events: Change[] = [];
  while (true) {
    let q = db!
      .from("ll_change_events")
      .select(
        "id,product_id,changed_on,field_name,old_content,new_content,reason,baseline",
      )
      .order("changed_on", { ascending: false })
      .order("id")
      .range(events.length, events.length + 499);
    q = pid
      ? q.eq("product_id", pid)
      : q.gte("changed_on", day(14)).lt("changed_on", day(7));
    const { data, error } = await q;
    if (error || !data) return null;
    events.push(...(data as Change[]));
    if (data.length < 500) return events;
  }
}
export function Channels({
  items,
  g,
  b,
  pid,
  ctx,
  catalogVersion,
  summary = [],
}: {
  items: Item[];
  g: number;
  b: number;
  pid?: string;
  ctx?: Context;
  catalogVersion?: string;
  summary?: string[];
}) {
  const source = sources[g - 2];
  const shopVersion = ctx?.shopOk ?? catalogVersion ?? "";
  const [report, R] = useState(views[g - 2]?.[b] ?? "daily");
  const [days, D] = useState(7);
  const [error, E] = useState("");
  type ReportView = {
    runs: Run[];
    rows: SourceRow[];
    links: Link[];
    variants: Variant[];
    events: Change[] | null;
  };
  const cacheKey = g === 0 ? "overview:" + days : "";
  const [result, S] = useState<ReportView | undefined>(() =>
    cacheKey ? lastView<ReportView>(cacheKey) : undefined,
  );
  useEffect(() => {
    let valid = true;
    E("");
    S(cacheKey ? lastView<ReportView>(cacheKey) : undefined);
    async function load() {
      const runs = (
        await read<Run>(
          "ll_channel_runs",
          "source,started,finished,status,records,until_day",
          "id",
          days,
          source,
        )
      ).sort((a, b) => b.started.localeCompare(a.started));
      const ready = runs.some((r) => r.status === "success");
      const detail = g === 0 || !!source || !!pid || g === 8 || g === 6;
      const span = pid || g === 6 ? Math.max(45, days) : days;
      const stamp = JSON.stringify([
        day(0),
        runs.map((r) => [r.source, r.finished, r.started, r.status]),
      ]);
      const [rows, links, variants, events] = await Promise.all([
        ready
          ? cacheReport(
              "rows:" + [source ?? "all", span, detail].join(":"),
              stamp,
              () =>
                read<SourceRow>(
                  "ll_channel_data",
                  "source,report,day,payload",
                  "id",
                  span,
                  source,
                  !detail,
                ),
            )
          : [],
        ready && detail
          ? read<Link>(
              "ll_links",
              "source,external_key,product_id",
              "source",
              days,
              source,
            )
          : [],
        ready && detail
          ? cacheReport("variants", shopVersion, () =>
              read<Variant>(
                "ll_product_variants",
                "id,product_id,sku",
                "id",
                days,
              ),
            )
          : [],
        pid || g === 6 ? loadEvents(pid) : null,
      ]);
      if (valid) {
        const snapshot = { runs, rows, links, variants, events };
        if (cacheKey) rememberView(cacheKey, snapshot);
        S(snapshot);
      }
    }
    load().catch((e) => {
      if (valid) {
        if (e?.code === "PGRST205")
          S({ runs: [], rows: [], links: [], variants: [], events: null });
        else E("渠道数据读取失败，请检查访问权限或重试");
      }
    });
    return () => {
      valid = false;
    };
  }, [days, source, pid, g, shopVersion, cacheKey]);
  if (!result) return <section>{error || "正在读取渠道数据…"}</section>;
  const { rows, links, variants, runs } = result;
  const match = matcher(items, variants, links);
  const current = rows.filter((r) => r.day >= day(days));
  const statuses = sources.map((s, i) => {
    const history = runs.filter((r) => r.source === s);
    const ok = history.find((r) => r.status === "success");
    const state =
      labels[i] +
      " · " +
      (!history.length
        ? "尚未连接"
        : (history[0].status === "failed"
            ? "同步失败"
            : history[0].status === "running"
              ? "同步中"
              : "同步成功") +
          (ok
            ? " · 最近成功 " + new Date(ok.finished).toLocaleString("zh-CN")
            : ""));
    return state;
  });
  const dateControl = (
    <header>
      {day(days)} 至 {day(1)} · 平台报表日期，近期数据可能延迟
      {g !== 6 && (
        <select value={days} onChange={(e) => D(+e.target.value)}>
          <option value={7}>近 7 天</option>
          <option value={28}>近 28 天</option>
          <option value={30}>近 30 天</option>
          <option value={90}>近 90 天</option>
        </select>
      )}
    </header>
  );
  const snapshots = new Set([
    "products",
    "pins",
    "boards",
    "inspection",
    "site",
    "account",
    "sitemaps",
  ]);
  const matched = current
    .filter(
      (r) =>
        !snapshots.has(r.report) ||
        runs.find((x) => x.source === r.source && x.status === "success")
          ?.until_day === r.day,
    )
    .map((row) => ({ row, ...match(row) }))
    .filter((x) => !pid || x.pid === pid);
  const all = rows
    .map((row) => ({ row, ...match(row) }))
    .filter((e) => !pid || e.pid === pid);
  if (ctx && (g === 0 || g === 6))
    return (
      <Overview
        ctx={ctx}
        entries={matched}
        all={all}
        items={items}
        runs={runs}
        days={days}
        range={D}
        summary={summary}
        weekly={g === 6}
        events={result.events}
      />
    );
  const byProduct = insights(matched, preferences());
  const focus = byProduct.filter((x) => x.advice.length);
  const names = new Map(items.map((p) => [p.id, p.title]));
  const scores = new Map(items.map((p) => [p.id, p.score]));
  const detailRows = (g === 8 || g === 6 ? focus : byProduct).map((p) => ({
    商品: names.get(p.id) ?? "—",
    优先级: p.urgent ? "高" : p.advice.length ? "复核" : "—",
    健康度: scores.get(p.id) ?? "—",
    建议: p.advice.join(" · ") || "—",
    "GMC Offer": p.offers ?? "—",
    "含拒登问题的 Offer": p.rejected ?? "—",
    "含未影响展示建议的 Offer": p.unaffected ?? "—",
    免费曝光: p.freeImpressions ?? "—",
    免费点击: p.freeClicks ?? "—",
    "GSC 曝光": p.impressions ?? "—",
    "GSC 点击": p.clicks ?? "—",
    "GSC CTR": p.ctr ?? "—",
    "GSC 平均排名": p.position ?? "—",
    "GA4 页面浏览": p.pageViews ?? "—",
    "GA4 商品浏览": p.views ?? "—",
    "GA4 加购件数": p.added ?? "—",
    "GA4 购买件数": p.purchased ?? "—",
    ...(runs.some((r) => r.source === "pinterest" && r.status === "success")
      ? {
          "Pin 曝光": p.pinImpressions ?? "—",
          "Pin 点击": p.pinClicks ?? "—",
          收藏: p.saves ?? "—",
          站外点击: p.outbound ?? "—",
        }
      : {}),
    ID: p.id.split("/").pop() ?? "",
  }));
  const rollup = detailRows.length > 0 && (
    <details open={!!pid}>
      <summary>
        按 Shopify 商品汇总 · {detailRows.length} 款
        {g === 6 || g === 8 ? "需复核" : ""}
      </summary>
      <p>
        按已匹配记录统计。相同问题按 Offer 去重，缺失指标显示为 —。GSC
        页面明细与站点汇总口径不同。
      </p>
      <div style={{ overflowX: "auto" }}>
        <Table
          rows={detailRows}
          filter="优先级"
          action={(r) => <a href={"#/1/0/" + r.ID}>详情</a>}
        />
      </div>
    </details>
  );
  if (g === 7)
    return (
      <section>
        {statuses.map((v) => (
          <p key={v}>{v}</p>
        ))}
        <Table
          filter="来源"
          rows={runs.map((r) => ({
            来源: r.source,
            时间: r.started,
            状态: r.status,
            记录: r.records ?? "—",
          }))}
        />
      </section>
    );
  const list = matched
    .filter((x) => g !== 8 || hint(x.row))
    .sort((a, b) => b.row.day.localeCompare(a.row.day));
  const tables = [...new Set(list.map((x) => x.row.report))];
  const dim = tables.includes(report) ? report : tables[0];
  const shown = list.filter((x) => x.row.report === dim);
  const keys = [...new Set(shown.flatMap((x) => Object.keys(x.row.payload)))];
  const data = shown.map(({ row, key, state, pid }, index) => ({
    序号: index + 1,
    来源: row.source,
    日期: row.day,
    匹配: key ? state : "—",
    商品: items.find((p) => p.id === pid)?.title ?? "—",
    建议: hint(row) || "—",
    ...Object.fromEntries(
      keys.map((k) => [
        k,
        row.payload[k] == null
          ? "—"
          : typeof row.payload[k] === "object"
            ? JSON.stringify(row.payload[k])
            : String(row.payload[k]),
      ]),
    ),
  }));
  async function link(index: number, product_id: string) {
    const { key, row } = shown[index];
    const q = db!.from("ll_links");
    const { error } = product_id
      ? await q.upsert({ source: row.source, external_key: key, product_id })
      : await q.delete().eq("source", row.source).eq("external_key", key);
    if (error) E("关联保存失败");
    else {
      E("");
      S((old) => {
        if (!old) return old;
        const next = old.links.filter(
          (l) => l.source !== row.source || l.external_key !== key,
        );
        if (product_id)
          next.push({ source: row.source, external_key: key, product_id });
        return { ...old, links: next };
      });
    }
  }
  return (
    <section>
      <h3>
        {pid ? "商品渠道表现" : g === 8 ? "渠道异常与机会" : statuses[g - 2]}
      </h3>
      {dateControl}
      {source && (
        <p>
          当前明细 {dim ?? "—"} · 覆盖{" "}
          {new Set(shown.map((x) => x.row.day)).size}/{days}天 · 最新记录{" "}
          {shown[0]?.row.day ?? "—"}
          {dim && snapshots.has(dim) ? "（单次快照）" : ""}
        </p>
      )}
      {g === 5 && b === 3 && !pid && (
        <PinterestPlan items={items} entries={matched} />
      )}
      {g === 2 && b === 2 && (
        <details>
          <summary>免费展示对账 · 按自然日核对商品明细与全店汇总</summary>
          {matched.some((e) => e.row.report === "organic_check") ? (
            <Table
              rows={matched
                .filter((e) => e.row.report === "organic_check")
                .map(({ row: r }) => ({
                  日期: r.day,
                  结果: String(r.payload.result),
                  汇总曝光: String(r.payload.totalImpressions ?? "—"),
                  明细曝光: String(r.payload.detailImpressions ?? "—"),
                  汇总点击: String(r.payload.totalClicks ?? "—"),
                  明细点击: String(r.payload.detailClicks ?? "—"),
                }))}
            />
          ) : (
            <p>此周期无对账快照。缺少明细不代表零曝光。</p>
          )}
        </details>
      )}
      {rollup}
      <Diagnostics
        keyword={g === 3 && b === 1}
        entries={[
          ...matched,
          ...all.filter(
            (e) => e.row.day < day(days) && e.row.source === "search",
          ),
        ]}
        items={items}
        days={days}
        g={g}
        pid={pid}
      />
      {pid && <Effects entries={all} events={result.events} pid={pid} />}
      {g === 3 && <p>索引检查仅覆盖抽样网址，关键词明细可能不完整。</p>}
      {g === 4 && (
        <p>
          {["view_item", "add_to_cart", "begin_checkout", "purchase"]
            .filter((k) => !current.some((r) => r.payload.eventName === k))
            .map((k) => k + " 未观测到，需核对埋点")
            .join(" · ")}
        </p>
      )}
      {error}
      {!tables.length ? (
        <p>暂无可用数据</p>
      ) : (
        <>
          <select value={dim} onChange={(e) => R(e.target.value)}>
            {tables.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
          <div style={{ overflowX: "auto" }}>
            <Table
              key={dim}
              rows={data}
              filter="匹配"
              action={(r) => {
                const x = shown[Number(r.序号) - 1];
                if (!x?.key || pid) return null;
                if (x.key.startsWith("url:"))
                  return <a href="#/1/0">在商品详情确认历史网址</a>;
                return (
                  <select
                    aria-label="手动关联"
                    value={x.state.startsWith("人工") ? x.pid : ""}
                    onChange={(e) => link(Number(r.序号) - 1, e.target.value)}
                  >
                    <option value="">自动匹配</option>
                    {items.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title}
                      </option>
                    ))}
                  </select>
                );
              }}
            />
          </div>
        </>
      )}
    </section>
  );
}
