import { lastView, rememberView, clearReports, report } from "./reportCache";
import { Channels } from "./Channels";
import { useState, useEffect } from "react";
import { db } from "./client";
import { Table } from "./Table";
import { ProductSource } from "./ProductSource";
type Check = {
  code: string;
  reason: string;
  fix: string;
  points: number;
  status: string;
  current: unknown;
};
function display(v: unknown) {
  if (v == null || v === "") return "—";
  if (typeof v === "object" && "unit" in v && "value" in v)
    return String(v.value) + " " + String(v.unit);
  return typeof v === "string" ? v : JSON.stringify(v);
}
type Product = {
  fingerprint?: string;
  checks: Check[] | null;
  checked_at: string | null;
  version: number | null;
  published_at: string | null;
  id: string;
  title: string;
  image: string | null;
  sku: string | null;
  product_type: string;
  status: string;
  url: string | null;
  score: number | null;
  last_edit: string | null;
  issues: Check[] | null;
  inventory_alerts: { sku: string; quantity: number | null }[] | null;
};
type Job = {
  completed_at?: string | null;
  id: string;
  fingerprint?: string;
  product_id: string;
  state: string;
  note: string | null;
  priority: number;
  week_start: string;
  source: string;
};
type Log = {
  id: string;
  shop_domain: string;
  status: string;
  started_at: string;
  finished_at: string;
  total: number | null;
  succeeded: number | null;
  failed: number | null;
  error_code: string | null;
};
type RecordItem = {
  id: string;
  task_id: string;
  before_score: number | null;
  after_score: number | null;
  change_note: string | null;
  recorded_at: string;
};
const states: Record<string, string> = {
  pending: "待优化",
  working: "优化中",
  review: "待复查",
  done: "已完成",
  removed: "已移除",
};
const missing = "暂无数据";
const date = (s: string | null) =>
  s ? new Date(s).toLocaleString("zh-CN") : missing;
async function pages<T>(
  table: string,
  fields: string,
  order: string,
  limit = Infinity,
) {
  const data: T[] = [];
  if (!db) throw Error();
  while (data.length < limit) {
    const size = Math.min(250, limit - data.length);
    const r = await db
      .from(table)
      .select(fields)
      .order(order, { ascending: false })
      .range(data.length, data.length + size - 1);
    if (r.error) throw Error();
    data.push(...(r.data as unknown as T[]));
    if (r.data.length < size) break;
  }
  return data;
}
function monday() {
  const d = new Date(Date.now() + 28800000);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}
export function Live({
  route,
  preview = false,
}: {
  route: string;
  preview?: boolean;
}) {
  const [, g = "0", b = "0", id] = route.split("/");
  const [target, setTarget] = useState(10);
  const [age, setAge] = useState(14);
  type CatalogView = {
    items: Product[];
    jobs: Job[];
    logs: Log[];
    history: RecordItem[];
  };
  const [data, set] = useState<CatalogView | undefined>(() =>
      preview ? undefined : lastView<CatalogView>("catalog"),
    ),
    [error, E] = useState(""),
    [version, V] = useState(0);
  useEffect(() => {
    if (
      (import.meta.env.DEV || import.meta.env.MODE === "local-preview") &&
      preview
    ) {
      const issue = {
        code: "custom.letter_size",
        status: "字段值相互冲突",
        current: "Mini",
        reason: "4 cm 与 Mini 分组不一致",
        fix: "核对字母高度及 Medium 分组",
        points: 2,
      };
      const pass = { points: 0, reason: "", fix: "", status: "通过" };
      const product: Product = {
        id: "demo/example",
        title: "Demo Letter Patch · 4 cm",
        sku: "LL-DEMO",
        score: 98,
        version: 1,
        image: null,
        url: null,
        last_edit: null,
        checked_at: new Date().toISOString(),
        published_at: "2020-01-01",
        product_type: "Letter Patches",
        status: "ACTIVE",
        issues: [issue],
        inventory_alerts: [],
        checks: [
          issue,
          ...Object.entries({
            "custom.letter_height": "4 cm",
            "custom.letter_type": "Chenille",
            "custom.letter_style": "Classic",
            "custom.backing_type": "Iron-On",
            productType: "Letter Patches",
            collections: "Demo",
          }).map(([code, current]) => ({ ...pass, code, current })),
        ],
      };
      set({
        items: [product],
        logs: [],
        history: [],
        jobs: [
          {
            id: "example",
            product_id: product.id,
            state: "pending",
            source: "weekly",
            week_start: monday(),
            note: null,
            priority: 2,
          },
        ],
      });
      return;
    }
    if (version > 0) set(undefined);
    let active = true;
    if (db)
      void db
        .from("ll_optimization_rules")
        .select("settings,weekly_target")
        .eq("active", true)
        .single()
        .then((r) => {
          if (active && r.data) setTarget(r.data.weekly_target ?? 10);
          if (active && r.data) setAge(r.data.settings.min_age_days ?? 14);
        });
    const logsRequest = pages<Log>("ll_sync_logs", "*", "started_at", 50);
    const stamp = logsRequest.then((logs) =>
      JSON.stringify(logs.map((l) => [l.id, l.status, l.finished_at])),
    );
    Promise.all([
      stamp.then((v) =>
        report("catalog", v, () => pages<Product>("ll_catalog", "*", "id")),
      ),
      stamp.then((v) =>
        report(
          "tasks",
          v,
          () =>
            pages<Job>(
              "ll_optimization_tasks",
              "id,product_id,state,note,priority,week_start,source,completed_at,fingerprint",
              "id",
            ),
          false,
        ),
      ),
      logsRequest,
      stamp.then((v) =>
        report(
          "history",
          v,
          () =>
            pages<RecordItem>(
              "ll_optimization_history",
              "id,task_id,before_score,after_score,change_note,recorded_at",
              "recorded_at",
              200,
            ),
          false,
        ),
      ),
    ])
      .then(([items, jobs, logs, history]) => {
        if (active) {
          const snapshot = { items, jobs, logs, history };
          rememberView("catalog", snapshot);
          set(snapshot);
        }
      })
      .catch(() => {
        if (active) E("读取失败，请检查网络、数据库配置及授权。");
      });
    return () => {
      active = false;
    };
  }, [version, preview]);
  useEffect(() => {
    if (g !== "0" || preview || !db || !data) return;
    const client = db;
    let active = true,
      previous = "";
    let pending = false;
    async function poll() {
      if (document.hidden || pending) return;
      pending = true;
      try {
        const [shop, channels] = await Promise.all([
          client
            .from("ll_sync_logs")
            .select("id,finished_at,status")
            .order("started_at", { ascending: false })
            .limit(2),
          client
            .from("ll_channel_runs")
            .select("source,status,started,finished")
            .order("started", { ascending: false })
            .limit(12),
        ]);
        if (!active || shop.error || channels.error) return;
        const current = JSON.stringify([
          shop.data,
          channels.data,
          new Date(Date.now() + 28800000).toISOString().slice(0, 10),
        ]);
        if (previous && current !== previous) {
          clearReports();
          V((n) => n + 1);
        }
        previous = current;
      } finally {
        pending = false;
      }
    }
    void poll();
    const timer = window.setInterval(poll, 300000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [g, preview, data]);
  function refresh() {
    clearReports();
    E("");
    set(undefined);
    V((v) => v + 1);
  }
  async function change(job?: Job, patch?: Partial<Job>) {
    if (preview || !db || !patch) return;
    const r = await (
      job
        ? db
            .from("ll_optimization_tasks")
            .update(patch ?? {})
            .eq("id", job.id)
        : db.from("ll_optimization_tasks").insert(patch)
    )
      .select("id")
      .single();
    if (r.error) E("保存失败，请检查权限或是否已有任务。");
    else refresh();
  }
  if (error)
    return (
      <section>
        {error}{" "}
        <button type="button" onClick={refresh}>
          重新读取
        </button>
      </section>
    );
  if (!data) return <section>正在读取 Shopify 同步记录…</section>;
  const { items, jobs, logs, history } = data,
    last = logs[0];
  const synced = items.length > 0 || logs.some((l) => l.status === "success");
  const published = items.filter(
    (p) =>
      p.status === "ACTIVE" &&
      p.published_at &&
      Date.parse(p.published_at) <= Date.now(),
  );
  const eligible = published.filter(
    (p) =>
      Date.parse(p.published_at!) <= Date.now() - age * 86400000 ||
      p.issues?.some((x) => ["title", "images", "variants"].includes(x.code)),
  );
  const weekly = jobs.filter(
    (j) =>
      j.week_start === monday() &&
      j.source === "weekly" &&
      j.state !== "removed" &&
      published.some((p) => p.id === j.product_id),
  );
  const emptyWeek = !synced
    ? "等待首次同步"
    : !eligible.length
      ? `尚无发布满 ${age} 天的在售商品或严重异常`
      : "本周暂无符合条件的新推荐";
  const name = (pid: string) => items.find((p) => p.id === pid)?.title ?? pid;
  const status = last
    ? (
        {
          success: "同步成功",
          failed: "同步失败",
          partial: "部分失败",
          running: "同步中",
        } as Record<string, string>
      )[last.status]
    : "未连接";
  const admin = import.meta.env.VITE_SHOP_HANDLE || "qhazc0-sn";
  const detail = (pid: string) =>
    (preview ? "#/1/preview/" : "#/1/0/") + pid.split("/").pop();
  const findings = (p: Product) => [
    ...(p.issues ?? []),
    ...(p.checks ?? []).filter((x) => x.status === "待复核"),
  ];
  const rows = (p: Product, all = false) => {
    const checks = all
      ? [
          ...(p.checks ?? []),
          ...(p.issues ?? []).filter(
            (i) => !p.checks?.some((c) => c.code === i.code),
          ),
        ]
      : findings(p);
    return checks.map((i) => ({
      商品: p.title,
      字段: i.code,
      结果: i.status,
      当前值: display(i.current),
      扣分: i.points,
      原因: i.reason || "—",
      修改建议: i.fix || "—",
      ID: p.id.split("/").pop() ?? "",
    }));
  };
  const head = preview ? (
    <header>
      <strong>只读演示 · 示例商品</strong>
      <a href="#/8/preview">异常中心</a>
      <a href="#/1/preview">每周推荐</a>
      <a href="#/7/5">评分配置</a>
    </header>
  ) : (
    <header>
      <strong>Shopify · {status}</strong>
      {last?.status === "failed" && (
        <span>
          {last.error_code === "API_READ_FAILED" ? "API读取失败" : "同步失败"} ·
          保留上次成功结果
        </span>
      )}
      <small>
        最近成功{" "}
        {date(logs.find((l) => l.status === "success")?.finished_at ?? null)}
      </small>
      <button type="button" onClick={refresh}>
        刷新
      </button>
    </header>
  );
  const channels = preview ? null : (
    <Channels
      key={route + ":" + version}
      ctx={{
        jobs,
        weekly: jobs.filter(
          (j) => j.week_start === monday() && j.state !== "removed",
        ),
        target,
        age,
        shop: last,
        failures: logs.filter(
          (l) =>
            l.status === "failed" &&
            l.started_at >
              (logs.find((x) => x.status === "success")?.started_at ?? ""),
        ).length,
        shopOk: logs.find((l) => l.status === "success")?.finished_at,
        refresh,
        add: (product_id, priority, note) => {
          const previous = jobs.find(
            (j) =>
              j.product_id === product_id &&
              j.week_start === monday() &&
              ["done", "removed"].includes(j.state) &&
              j.fingerprint ===
                items.find((p) => p.id === product_id)?.fingerprint,
          );
          if (previous)
            return void change(previous, { state: "review", priority });
          void change(undefined, {
            product_id,
            week_start: monday(),
            priority,
            note,
          });
        },
      }}
      items={items}
      g={+g}
      b={+b}
      summary={
        synced
          ? [
              "Shopify 最新快照 " + items.length + " 款",
              "待复核或异常 " +
                items.filter((p) => findings(p).length).length +
                " 款",
              "本周推荐已完成 " +
                weekly.filter((j) => j.state === "done").length +
                "/" +
                weekly.length,
              ...weekly
                .filter((j) => j.state === "done")
                .map((j) => "已完成 " + name(j.product_id)),
              ...history
                .filter(
                  (h) => Date.parse(h.recorded_at) >= Date.now() - 7 * 86400000,
                )
                .map(
                  (h) =>
                    "优化记录 " +
                    name(
                      jobs.find((j) => j.id === h.task_id)?.product_id ??
                        "未知商品",
                    ) +
                    " · 健康度 " +
                    (h.before_score ?? "—") +
                    " → " +
                    (h.after_score ?? "—"),
                ),
              ...weekly
                .filter((j) => j.state !== "done")
                .map((j) => "待跟进 " + name(j.product_id)),
            ]
          : ["Shopify 尚未同步"]
      }
    />
  );
  if (+g === 0) return channels;
  if (+g === 8)
    return (
      <>
        {head}
        {channels}
        <IssueSummary items={items} findings={findings} detail={detail} />
      </>
    );
  if (+g === 7)
    return (
      <>
        {head}
        {channels}
        <section>
          {last?.shop_domain ?? "未连接"} · 计划每天北京时间 07:00 · 以 GitHub
          Actions 实际调度为准
        </section>
        <Table
          filter="结果"
          rows={logs.map((l) => ({
            开始: date(l.started_at),
            结果: l.status,
            商品: l.total ?? missing,
            成功: l.succeeded ?? missing,
            失败: l.failed ?? missing,
            异常: l.error_code ?? "—",
          }))}
        />
      </>
    );
  if (+g >= 2 && +g <= 6)
    return channels ?? <section>尚未连接 · 暂无渠道数据</section>;
  if (id) {
    const p = items.find((x) => x.id.endsWith("/" + id));
    if (!p) return <section>商品不存在或已下架</section>;
    return (
      <>
        {head}
        <section>
          <a href="#/1/0">← 商品列表</a>
          <h2>{p.title}</h2>
          <p>
            {p.sku} · 健康度 {p.score ?? missing}
          </p>
          {admin && /^\d+$/.test(id) && (
            <a
              href={
                "https://admin.shopify.com/store/" +
                encodeURIComponent(admin) +
                "/products/" +
                id
              }
            >
              后台编辑 ↗　
            </a>
          )}
          {p.url &&
            /^https:\/\/(www\.)?(letletter\.com|qhazc0-sn\.myshopify\.com)\//.test(
              p.url,
            ) && <a href={p.url}>前台查看 ↗</a>}
          <h3>
            检测明细 · 规则 v{p.version ?? "—"} · {date(p.checked_at)}
          </h3>
          {p.score == null && <p>检测不完整，暂不出分</p>}
          <Table
            filter="结果"
            rows={rows(p, true)}
            action={
              preview
                ? undefined
                : () => (
                    <a
                      href={
                        "https://admin.shopify.com/store/" +
                        encodeURIComponent(admin) +
                        "/products/" +
                        encodeURIComponent(id)
                      }
                      target="_blank"
                      rel="noreferrer"
                    >
                      Shopify 编辑 ↗
                    </a>
                  )
            }
          />
          {!preview && <ProductSource key={"source" + p.id} pid={p.id} />}
          {!preview && <Scores key={p.id} pid={p.id} />}
          {!preview && (
            <Channels
              key={p.id}
              catalogVersion={
                logs.find((l) => l.status === "success")?.finished_at ?? ""
              }
              items={items}
              pid={p.id}
              g={1}
              b={0}
            />
          )}
          {!preview && (
            <details>
              <summary>该商品优化历史</summary>
              {history.some((h) =>
                jobs.some((j) => j.id === h.task_id && j.product_id === p.id),
              ) ? (
                history
                  .filter((h) =>
                    jobs.some(
                      (j) => j.id === h.task_id && j.product_id === p.id,
                    ),
                  )
                  .map((h) => (
                    <p key={h.id}>
                      {date(h.recorded_at)} · 健康度 {h.before_score ?? "—"} →{" "}
                      {h.after_score ?? "—"} · {h.change_note || "暂无备注"}
                    </p>
                  ))
              ) : (
                <p>近期暂无优化记录</p>
              )}
            </details>
          )}
          <h3>库存提醒</h3>
          {p.inventory_alerts?.map((a) => (
            <p key={a.sku}>
              {a.sku} · {a.quantity ?? "未知"}
            </p>
          )) ?? missing}
          <button
            disabled={preview}
            type="button"
            onClick={() =>
              void change(undefined, {
                product_id: p.id,
                week_start: monday(),
                priority: 2,
              })
            }
          >
            添加优化任务
          </button>
        </section>
      </>
    );
  }
  if (+g === 1 && +b === 3)
    return (
      <Table
        rows={history.map((h) => ({
          商品: name(jobs.find((j) => j.id === h.task_id)?.product_id ?? ""),
          优化前: h.before_score ?? missing,
          优化后: h.after_score ?? missing,
          记录: h.change_note ?? "",
          时间: date(h.recorded_at),
        }))}
      />
    );
  if (+g === 1 && (+b === 2 || preview))
    return (
      <>
        {head}
        <h3>本周优先优化及未完成任务</h3>
        {!weekly.length && <section>{emptyWeek}</section>}
        {jobs
          .filter(
            (j) =>
              j.state !== "removed" &&
              (j.source !== "weekly" ||
                items.some(
                  (p) =>
                    p.id === j.product_id &&
                    p.status === "ACTIVE" &&
                    p.published_at &&
                    Date.parse(p.published_at) <= Date.now(),
                )) &&
              (j.week_start === monday() || j.state !== "done"),
          )
          .sort((a, b) => a.priority - b.priority)
          .map((j) => (
            <section key={j.id}>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget);
                  void change(j, {
                    state: String(f.get("state")),
                    priority: Number(f.get("priority")),
                    note: String(f.get("note")),
                  });
                }}
              >
                <a href={detail(j.product_id)}>{name(j.product_id)}</a>
                {items
                  .find((p) => p.id === j.product_id)
                  ?.issues?.map((i) => (
                    <p key={i.code}>
                      {i.reason} · {i.fix}
                    </p>
                  ))}
                {!preview && (
                  <header>
                    {j.source === "weekly" ? "每周推荐" : "手动添加"} ·{" "}
                    {j.week_start}
                    <select name="state" defaultValue={j.state}>
                      {Object.entries(states).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                    <select name="priority" defaultValue={j.priority}>
                      <option value="1">高</option>
                      <option value="2">中</option>
                      <option value="3">低</option>
                    </select>
                    <input
                      name="note"
                      placeholder="修改内容"
                      defaultValue={j.note ?? ""}
                    />
                    <button type="submit">保存</button>
                  </header>
                )}
              </form>
            </section>
          ))}
      </>
    );
  return (
    <>
      {head}
      {!items.length ? (
        <section>{last ? missing : "未连接"}</section>
      ) : (
        <Table
          filter="状态"
          rows={items.map((p) => ({
            商品: p.title,
            SKU: p.sku ?? "—",
            分类: p.product_type,
            状态: p.status,
            健康度: p.score ?? missing,
            问题: p.issues?.length ?? missing,
            最近优化: date(p.last_edit),
            ID: p.id.split("/").pop() ?? "",
          }))}
          action={(r) => {
            const img = items.find((p) => p.id.endsWith("/" + r.ID))?.image;
            return (
              <a href={"#/1/0/" + r.ID}>
                {img?.startsWith("https://cdn.shopify.com/") && (
                  <img src={img} alt="" width={36} loading="lazy" />
                )}{" "}
                详情
              </a>
            );
          }}
        />
      )}
    </>
  );
}

function Scores({ pid }: { pid: string }) {
  const [records, set] = useState<
    {
      checked_at: string;
      score: number | null;
      version: number;
      issues: Check[];
    }[]
  >([]);
  const [failed, fail] = useState(false);
  useEffect(() => {
    let active = true;
    if (db)
      void db
        .from("ll_product_health")
        .select("checked_at,score,version,issues")
        .eq("product_id", pid)
        .order("checked_at", { ascending: false })
        .limit(30)
        .then(({ data, error }) => {
          if (active) {
            fail(!!error);
            set(data ?? []);
          }
        });
    return () => {
      active = false;
    };
  }, [pid]);
  return (
    <>
      <h3>最近 30 次检测</h3>
      {failed ? (
        "读取失败"
      ) : (
        <Table
          rows={records.map((r) => ({
            时间: date(r.checked_at),
            规则: "v" + r.version,
            得分: r.score ?? "待复核",
            问题: r.issues.map((i) => i.code).join(", ") || "无",
          }))}
        />
      )}
    </>
  );
}

const issueNames: Record<string, string> = {
  alt: "图片 ALT",
  sku: "SKU 规范",
  unique: "SKU 重复",
  policy: "库存策略",
  seo_title: "SEO 标题",
  seo_description: "SEO 描述",
  images: "无图片",
  variants: "无变体",
  title: "无标题",
  keyword: "标题关键词",
  size: "标题尺寸",
  detail: "描述长度",
  usage: "使用说明",
  body: "商品描述",
  productType: "商品大类",
  collections: "Collection",
  iron: "Iron-On 标题",
};
function IssueSummary({
  items,
  findings,
  detail,
}: {
  items: Product[];
  findings: (p: Product) => Check[];
  detail: (pid: string) => string;
}) {
  const [picked, select] = useState<string[]>([]);
  const grouped = items.flatMap((p) => {
    const grouped = new Map<
      string,
      {
        商品: string;
        类型: string;
        结果: string;
        优先级: string;
        数量: number;
        扣分: number;
        建议: string;
        ID: string;
      }
    >();
    for (const i of findings(p)) {
      const code = i.code.replace(/^(alt|sku|unique|policy)_.+$/, "$1");
      const kind = issueNames[code] ?? code;
      const status =
        i.status === "API读取失败"
          ? "读取失败"
          : i.status === "待复核"
            ? "人工复核"
            : "异常";
      const key = kind + status;
      const row = grouped.get(key) ?? {
        商品: p.title,
        类型: kind,
        结果: status,
        优先级: ["title", "images", "variants"].includes(code)
          ? "高"
          : status === "异常"
            ? "中"
            : "复核",
        数量: 0,
        扣分: 0,
        建议: i.fix,
        ID: p.id,
      };
      row.数量++;
      row.扣分 = +(row.扣分 + i.points).toFixed(2);
      grouped.set(key, row);
    }
    return Array.from(grouped.values());
  });
  const counts = new Map<string, Set<string>>();
  for (const r of grouped) {
    const ids = counts.get(r.类型) ?? new Set<string>();
    ids.add(r.ID);
    counts.set(r.类型, ids);
  }
  const visible = grouped.filter(
    (r) => !picked.length || picked.includes(r.类型),
  );
  return (
    <>
      <section>
        <h3>Shopify · 按受影响商品去重</h3>
        <p>
          {["异常", "人工复核", "读取失败"]
            .map(
              (k) =>
                k +
                " " +
                new Set(visible.filter((r) => r.结果 === k).map((r) => r.ID))
                  .size +
                " 款",
            )
            .join(" · ")}
        </p>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {Array.from(counts)
            .sort((a, b) => b[1].size - a[1].size)
            .map(([k, v]) => (
              <label key={k}>
                <input
                  type="checkbox"
                  checked={picked.includes(k)}
                  onChange={(e) =>
                    select(
                      e.target.checked
                        ? [...picked, k]
                        : picked.filter((x) => x !== k),
                    )
                  }
                />
                {k} ({v.size})
              </label>
            ))}
          <button type="button" onClick={() => select([])}>
            清空筛选
          </button>
        </div>
      </section>
      <Table
        key={picked.join(",")}
        rows={visible}
        filter="结果"
        action={(r) => <a href={detail(String(r.ID))}>商品详情</a>}
      />
    </>
  );
}
