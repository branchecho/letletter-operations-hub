import { AdGroups } from "./AdGroups";
import { useCallback, useEffect, useState } from "react";
import { db } from "./client";
import template from "./ads-script.txt?raw";
type Row = {
  id: string;
  name: string;
  cost: number;
  clicks: number;
  impressions: number;
  orders: number;
  revenue: number;
};
type Term = Row & { campaign: string; adGroup: string };
type Day = {
  terms?: Term[] | null;
  terms_synced_at?: string | null;
  customer: string;
  day: string;
  zone: string;
  currency: string;
  campaigns: Row[];
  products: Row[];
  synced_at: string;
};
function sum(rows: Row[], all = false) {
  const result = new Map<string, Row>();
  for (const row of rows) {
    const key = all ? "合计" : row.id;
    let item = result.get(key);
    if (!item) {
      item = { ...row };
      result.set(key, item);
    } else
      for (const k of [
        "cost",
        "clicks",
        "impressions",
        "orders",
        "revenue",
      ] as const)
        item[k] += row[k];
  }
  return [...result.values()].sort((a, b) => b.cost - a.cost);
}
const fmt = (n: number) =>
  n.toLocaleString("zh-CN", { maximumFractionDigits: 2 });
function Report({ rows, total = false }: { rows: Row[]; total?: boolean }) {
  return (
    <div style={{ overflowX: "auto" }}>
      <table style={{ minWidth: 850 }}>
        <thead>
          <tr>
            {[
              "名称 / ID",
              "展示",
              "点击",
              "CTR",
              "费用",
              "CPC",
              "转化",
              "转化价值",
              "ROAS",
            ].map((x) => (
              <th key={x}>{x}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {[
            ...(total
              ? sum(rows, true).map((x) => ({ ...x, id: "", name: "账号合计" }))
              : []),
            ...sum(rows),
          ].map((x) => (
            <tr key={x.id}>
              <td style={{ whiteSpace: "normal" }}>
                {x.name}
                <br />
                <small>{x.id}</small>
              </td>
              <td>{fmt(x.impressions)}</td>
              <td>{fmt(x.clicks)}</td>
              <td>
                {x.impressions
                  ? fmt((100 * x.clicks) / x.impressions) + "%"
                  : "—"}
              </td>
              <td>{fmt(x.cost)}</td>
              <td>{x.clicks ? fmt(x.cost / x.clicks) : "—"}</td>
              <td>{fmt(x.orders)}</td>
              <td>{fmt(x.revenue)}</td>
              <td>{x.cost ? fmt(x.revenue / x.cost) + "×" : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {!rows.length && <p>所选期间没有报告行。</p>}
    </div>
  );
}
function Terms({ view }: { view: Day[] }) {
  const [word, W] = useState(""),
    [clicked, C] = useState(false),
    [sort, T] = useState<"cost" | "clicks" | "impressions">("clicks");
  const synced = view.filter((d) => Array.isArray(d.terms));
  if (!synced.length)
    return (
      <p>
        搜索词尚未同步。请在下方生成新版脚本，替换 Google Ads
        原有脚本并运行一次。
      </p>
    );
  const rows = synced.flatMap((d) => d.terms ?? []);
  const matches = (sum(rows) as Term[])
    .filter(
      (r) =>
        (!clicked || r.clicks > 0) &&
        [r.name, r.campaign, r.adGroup].some((v) =>
          v.toLowerCase().includes(word.trim().toLowerCase()),
        ),
    )
    .sort((a, b) => b[sort] - a[sort] || b.cost - a.cost);
  const total = sum(matches, true)[0];
  return (
    <>
      <p>
        搜索词已覆盖 {synced.length}/{view.length} 天 · 截至 {synced[0].day} ·
        最近更新{" "}
        {new Date(synced[0].terms_synced_at ?? "").toLocaleString("zh-CN")}
      </p>
      {synced.some((d) => d.synced_at !== d.terms_synced_at) && (
        <p>部分搜索词数据早于广告系列数据，请确认已使用新版脚本。</p>
      )}
      <p>
        仅含 Google
        披露的标准购物广告搜索词。按广告系列和广告组统计，无法直接归因到单款商品。合计可能低于广告系列总计。
      </p>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: 12,
          alignItems: "center",
        }}
      >
        <input
          type="search"
          placeholder="搜索词、广告系列或广告组"
          value={word}
          onChange={(e) => W(e.target.value)}
        />
        <label>
          <input
            type="checkbox"
            checked={clicked}
            onChange={(e) => C(e.target.checked)}
          />{" "}
          仅有点击
        </label>
        <select
          aria-label="降序排列"
          value={sort}
          onChange={(e) => T(e.target.value as typeof sort)}
        >
          <option value="clicks">点击最多</option>
          <option value="cost">费用最高</option>
          <option value="impressions">展示最多</option>
        </select>
      </div>
      {!rows.length ? (
        <p>已同步，所选日期没有可报告的搜索词。</p>
      ) : !total ? (
        <p>没有匹配的搜索词，请调整筛选条件。</p>
      ) : (
        <>
          <p>
            筛选结果 · {matches.length} 条 · 展示 {fmt(total.impressions)} ·
            点击 {fmt(total.clicks)} · 费用 {fmt(total.cost)} {view[0].currency}{" "}
            · 转化 {fmt(total.orders)}
          </p>
          <div style={{ overflow: "auto", maxHeight: "60vh" }}>
            <table style={{ minWidth: 850 }}>
              <thead>
                <tr>
                  {[
                    "搜索词",
                    "广告系列 / 广告组",
                    "展示",
                    "点击",
                    "CTR",
                    "费用",
                    "CPC",
                    "转化",
                    "转化价值",
                    "ROAS",
                  ].map((h) => (
                    <th key={h}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {matches.map((r) => (
                  <tr key={r.id}>
                    <td style={{ whiteSpace: "normal", minWidth: 160 }}>
                      {r.name}
                    </td>
                    <td>
                      {r.campaign}
                      <br />
                      <small>{r.adGroup}</small>
                    </td>
                    <td>{fmt(r.impressions)}</td>
                    <td>{fmt(r.clicks)}</td>
                    <td>
                      {r.impressions
                        ? fmt((r.clicks * 100) / r.impressions) + "%"
                        : "—"}
                    </td>
                    <td>{fmt(r.cost)}</td>
                    <td>{r.clicks ? fmt(r.cost / r.clicks) : "—"}</td>
                    <td>{fmt(r.orders)}</td>
                    <td>{fmt(r.revenue)}</td>
                    <td>{r.cost ? fmt(r.revenue / r.cost) + "×" : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}
export function Ads({ search = false }: { search?: boolean }) {
  const [days, set] = useState<Day[]>([]),
    [account, A] = useState(""),
    [input, I] = useState(""),
    [period, P] = useState(7),
    [script, S] = useState(""),
    [msg, M] = useState("加载中…"),
    [busy, B] = useState(false);
  const refresh = useCallback(async () => {
    if (!db) {
      M("请先连接 Hub 数据库");
      return;
    }
    const { data, error } = await db
      .from("ll_ads_daily")
      .select("*")
      .order("day", { ascending: false })
      .limit(180);
    if (error) {
      M("读取失败，请检查数据库迁移和权限");
      return;
    }
    const list: Day[] = data ?? [];
    set(list);
    I((old) => old || list[0]?.customer || "");
    A((old) => old || list[0]?.customer || "");
    M(list.length ? "" : "等待首次同步");
  }, []);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  async function issue(revoke: boolean) {
    if (!db) return;
    const id = input.replace(/[- ]/g, "");
    if (!revoke && !/^\d{10}$/.test(id)) {
      M("请填写 10 位客户 ID");
      return;
    }
    if (!confirm("此操作会使你之前生成的同步脚本失效。继续吗？")) return;
    B(true);
    S("");
    try {
      const token = Array.from(
        crypto.getRandomValues(new Uint8Array(32)),
        (b) => b.toString(16).padStart(2, "0"),
      ).join("");
      const { error } = await db.rpc("ll_ads_rotate", {
        p_customer: id,
        p_token: revoke ? null : token,
      });
      if (error) throw error;
      if (!revoke)
        S(
          template
            .replace("__CUSTOMER__", id)
            .replace("__TOKEN__", token)
            .replace(
              "__PUBLIC__",
              import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
            ),
        );
      M(revoke ? "已停用你的同步密钥" : "请复制完整脚本，关闭页面后不再显示");
    } catch {
      M("操作失败，请检查登录与数据库权限");
    } finally {
      B(false);
    }
  }
  const filtered = days.filter((x) => x.customer === account),
    last = filtered[0];
  const view = filtered.filter(
    (x) => Date.parse(last.day) - Date.parse(x.day) < period * 86400000,
  );
  return (
    <section
      style={{
        background: "white",
        padding: 20,
        borderRadius: 14,
        minWidth: 0,
      }}
    >
      <button type="button" onClick={refresh}>
        刷新数据
      </button>
      　{msg}
      {!search && <AdGroups />}
      {last && (
        <>
          <p>
            <select value={account} onChange={(e) => A(e.target.value)}>
              {[...new Set(days.map((x) => x.customer))].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
            　
            <select value={period} onChange={(e) => P(Number(e.target.value))}>
              {[1, 7, 14, 30].map((n) => (
                <option key={n} value={n}>
                  近 {n} 天
                </option>
              ))}
            </select>
            　截至 {last.day} · {last.zone} · {last.currency} · 已同步{" "}
            {view.length} 天
          </p>
          <p>
            上次同步 {new Date(last.synced_at).toLocaleString("zh-CN")} · 转化按
            Google Ads 主要转化统计
          </p>
          {search ? (
            <Terms key={account} view={view} />
          ) : (
            <>
              <h3>广告系列</h3>
              <Report total rows={view.flatMap((d) => d.campaigns)} />
              <h3>购物商品</h3>
              <p>商品展示与广告展示口径不同，请分开查看。</p>
              <Report rows={view.flatMap((d) => d.products)} />
            </>
          )}
        </>
      )}
      <details open={!last || (search && !view.some((d) => d.terms))}>
        <summary>设置每日同步 · 含搜索词</summary>
        <p>
          在 LetLetter 广告系列所在的 Google Ads 账号核对客户 ID。每天覆盖最近
          30 个完整自然日，所有授权 Hub 成员可查看。
        </p>
        <input
          placeholder="xxx-xxx-xxxx"
          value={input}
          onChange={(e) => I(e.target.value)}
        />{" "}
        <button type="button" disabled={busy} onClick={() => issue(false)}>
          生成脚本
        </button>{" "}
        <button type="button" disabled={busy} onClick={() => issue(true)}>
          停用我的密钥
        </button>
        {script && (
          <>
            <p>
              脚本含写入密钥，请勿分享。Google Ads → 工具 → 批量操作 → 脚本 →
              打开原同步脚本，替换全部代码，保存并运行，确认每天执行。
            </p>
            <textarea
              readOnly
              rows={8}
              style={{ width: "100%" }}
              value={script}
              onFocus={(e) => e.target.select()}
            />
            <button
              type="button"
              onClick={() =>
                navigator.clipboard.writeText(script).then(
                  () => M("已复制"),
                  () => M("请在文本框中全选复制"),
                )
              }
            >
              复制脚本
            </button>
          </>
        )}
      </details>
    </section>
  );
}
