import { useState } from "react";
import { db } from "./client";
import {
  classify,
  groups,
  feed,
  status,
  pilot,
  type Group,
  type Offer,
} from "./adRules";
const scope = "USD_106338910515";
const key = "ll.ads.groups.5920916704." + scope;
function draft(): Record<string, Group> {
  try {
    const raw = JSON.parse(localStorage.getItem(key) || "{}");
    return Object.fromEntries(
      Object.entries(raw).filter(([, v]) => groups.includes(v as Group)),
    ) as Record<string, Group>;
  } catch {
    return {};
  }
}
export function AdGroups() {
  const [rows, set] = useState<Offer[]>([]);
  const [msg, info] = useState("");
  const [busy, loading] = useState(false);
  const [q, query] = useState("");
  const [filter, choose] = useState("pilot");
  const [rules, change] = useState(draft);
  const [pick, select] = useState(new Set<string>());
  const [limit, more] = useState(50);
  const [target, assign] = useState<Group>("Priority");
  async function read() {
    const client = db;
    if (!client) return info("请使用已登录的在线工作台");
    loading(true);
    info("正在读取 Merchant Center 快照…");
    set([]);
    select(new Set());
    try {
      const source = () =>
        client
          .from("ll_channel_data")
          .select("id,day,payload")
          .eq("source", "merchant")
          .eq("report", "products");
      const latest = await source().order("day", { ascending: false }).limit(1);
      const day = latest.data?.[0]?.day;
      if (latest.error || !day) throw Error();
      const list: Offer[] = [];
      for (let start = 0; ; start += 500) {
        const { data, error } = await source()
          .eq("day", day)
          .order("id")
          .range(start, start + 499);
        if (error || !data) throw Error();
        for (const { payload: p } of data) {
          if (
            p.feedLabel === scope &&
            p.language === "en" &&
            typeof p.offer === "string" &&
            p.id?.startsWith("accounts/5920916704/")
          )
            list.push(p);
        }
        if (data.length < 500) break;
      }
      if (new Set(list.map((p) => p.offer.toLowerCase())).size !== list.length)
        throw Error();
      set(list);
      info(
        day +
          " · 英文 USD · " +
          list.length +
          " 个变体 · 测试商品 " +
          list.filter((p) => pilot.has(p.offer.toLowerCase())).length +
          "/3",
      );
    } catch {
      info("读取失败或快照不完整，请重新采集后再试。");
    } finally {
      loading(false);
    }
  }
  const group = (p: Offer) => rules[p.offer] || classify(p);
  const matching = rows.filter(
    (p) =>
      (!filter ||
        (filter === "pilot"
          ? pilot.has(p.offer.toLowerCase())
          : group(p) === filter)) &&
      ((p.title || "") + " " + p.offer)
        .toLowerCase()
        .includes(q.trim().toLowerCase()),
  );
  const selected = rows.filter((p) => pick.has(p.offer));
  function update(reset = false) {
    const next = { ...rules };
    for (const p of selected) {
      if (reset) delete next[p.offer];
      else next[p.offer] = target;
    }
    try {
      localStorage.setItem(key, JSON.stringify(next));
      change(next);
      select(new Set());
    } catch {
      info("本机保存失败");
    }
  }
  function download() {
    try {
      const url = URL.createObjectURL(
        new Blob([feed(selected, group)], {
          type: "text/tab-separated-values;charset=utf-8",
        }),
      );
      const a = document.createElement("a");
      a.href = url;
      a.download = "letletter-labels.txt";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch {
      info("请取消勾选冲突或无效的商品后再导出");
    }
  }
  return (
    <details style={{ marginBlock: 18 }}>
      <summary>商品自动分组 · Merchant Center 标签核对</summary>
      <p>
        按商品标题和测试清单自动分组。手动调整仅保存在当前浏览器。导出仅包含勾选项，不会修改广告或直接上传。
      </p>
      <button type="button" disabled={busy} onClick={read}>
        读取最新快照
      </button>{" "}
      <span role="status">{msg}</span>
      {rows.length > 0 && (
        <>
          <p>
            <input
              placeholder="搜索商品或变体 ID"
              value={q}
              onChange={(e) => {
                query(e.target.value);
                select(new Set());
                more(50);
              }}
            />{" "}
            <select
              aria-label="筛选分组"
              value={filter}
              onChange={(e) => {
                choose(e.target.value);
                select(new Set());
                more(50);
              }}
            >
              <option value="pilot">本次测试</option>
              <option value="">所有商品</option>
              {groups.map((g) => (
                <option key={g} value={g}>
                  {g} ({rows.filter((p) => group(p) === g).length})
                </option>
              ))}
            </select>
          </p>
          <p>
            匹配 {matching.length} · 已选 {pick.size}　
            <button
              type="button"
              onClick={() => select(new Set(matching.map((p) => p.offer)))}
            >
              全选匹配项
            </button>{" "}
            <button type="button" onClick={() => select(new Set())}>
              清空选择
            </button>
          </p>
          <select
            aria-label="目标组"
            value={target}
            onChange={(e) => assign(e.target.value as Group)}
          >
            {groups.map((g) => (
              <option key={g}>{g}</option>
            ))}
          </select>{" "}
          <button type="button" disabled={!pick.size} onClick={() => update()}>
            批量分组
          </button>{" "}
          <button
            type="button"
            disabled={!pick.size}
            onClick={() => update(true)}
          >
            恢复自动
          </button>{" "}
          <button type="button" disabled={!pick.size} onClick={download}>
            导出补充数据源
          </button>
          <p>
            仅使用 Custom Label
            0。未采集表示快照不含标签，上传前请核对原值。已有不同标签的商品禁止导出。
          </p>
          <div style={{ overflowX: "auto" }}>
            <table style={{ minWidth: 720 }}>
              <thead>
                <tr>
                  <th>选择</th>
                  <th>商品 / 变体</th>
                  <th>计划分组</th>
                  <th>Google 标签 0</th>
                  <th>核对结果</th>
                </tr>
              </thead>
              <tbody>
                {matching.slice(0, limit).map((p) => (
                  <tr key={p.offer}>
                    <td>
                      <input
                        type="checkbox"
                        aria-label={p.offer}
                        checked={pick.has(p.offer)}
                        onChange={() => {
                          const next = new Set(pick);
                          if (!next.delete(p.offer)) next.add(p.offer);
                          select(next);
                        }}
                      />
                    </td>
                    <td>
                      {p.title}
                      <br />
                      <small>{p.offer}</small>
                    </td>
                    <td>
                      {group(p)}
                      {rules[p.offer] ? " · 手动" : ""}
                    </td>
                    <td>{p.customLabels?.[0] || "—"}</td>
                    <td>{status(p, group(p))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {matching.length > limit && (
            <button type="button" onClick={() => more(limit + 50)}>
              显示更多
            </button>
          )}
        </>
      )}
    </details>
  );
}
