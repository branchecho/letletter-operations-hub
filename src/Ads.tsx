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
type Day = {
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
export function Ads() {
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
      <button type="button" onClick={refresh}>刷新数据</button>　{msg}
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
          <h3>广告系列</h3>
          <Report total rows={view.flatMap((d) => d.campaigns)} />
          <h3>购物商品</h3>
          <p>商品展示与广告展示口径不同，请分开查看。</p>
          <Report rows={view.flatMap((d) => d.products)} />
        </>
      )}
      <details open={!last}>
        <summary>设置每日同步</summary>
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
              新建，替换全部代码，授权、运行并设为每天。
            </p>
            <textarea
              readOnly
              rows={8}
              style={{ width: "100%" }}
              value={script}
              onFocus={(e) => e.target.select()}
            />
            <button type="button"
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
