import { useState } from "react";
type Row = Record<string, string | number>;
export function Table({
  rows,
  action,
  filter,
}: {
  rows: Row[];
  action?: (r: Row) => React.ReactNode;
  filter?: string;
}) {
  const [q, Q] = useState(""),
    [f, F] = useState(""),
    [key, K] = useState(""),
    [dir, D] = useState(1),
    [page, P] = useState(0);
  const data = rows
    .filter(
      (r) =>
        (!filter || !f || String(r[filter]) === f) &&
        Object.values(r).join(" ").toLowerCase().includes(q.toLowerCase()),
    )
    .sort(
      (a, b) =>
        String(a[key]).localeCompare(String(b[key]), "zh", { numeric: true }) *
        dir,
    );
  const pages = Math.max(1, Math.ceil(data.length / 8)),
    p = Math.min(page, pages - 1);
  return (
    <section>
      <header>
        <input
          placeholder="搜索表格…"
          value={q}
          onChange={(e) => {
            Q(e.target.value);
            P(0);
          }}
        />
        {filter && (
          <select
            value={f}
            onChange={(e) => {
              F(e.target.value);
              P(0);
            }}
          >
            <option value="">全部{filter}</option>
            {Array.from(new Set(rows.map((r) => r[filter]))).map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        )}
      </header>
      <div style={{ overflowX: "auto" }}>
        <table>
          <thead>
            <tr>
              {Object.keys(rows[0] || {}).map((k) => (
                <th
                  key={k}
                  onClick={() => {
                    K(k);
                    D(key === k ? -dir : 1);
                  }}
                >
                  {k} {key === k ? (dir === 1 ? "↑" : "↓") : "↕"}
                </th>
              ))}
              {action && <th>操作</th>}
            </tr>
          </thead>
          <tbody>
            {data.slice(p * 8, p * 8 + 8).map((r) => (
              <tr key={JSON.stringify(r)}>
                {Object.entries(r).map(([k, v]) => (
                  <td
                    key={k}
                    data-state={["状态", "优先级"].includes(k) ? v : undefined}
                  >
                    {k === "健康度" && typeof v === "number" ? (
                      <strong
                        style={{ color: +v < 80 ? "#b96118" : "#12856d" }}
                      >
                        {v} 分
                      </strong>
                    ) : (
                      v
                    )}
                  </td>
                ))}
                {action && <td>{action(r)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <header>
        共 {data.length} 条
        <button type="button" disabled={!p} onClick={() => P(p - 1)}>
          上一页
        </button>
        {p + 1} / {pages}
        <button
          type="button"
          disabled={p + 1 >= pages}
          onClick={() => P(p + 1)}
        >
          下一页
        </button>
      </header>
    </section>
  );
}
