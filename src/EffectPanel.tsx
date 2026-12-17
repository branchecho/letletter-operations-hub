import { useState } from "react";
import { snapshot, changes, type Change } from "./effects";
import type { Entry } from "./decision";
import { db } from "./client";
import { Table } from "./Table";
import { day } from "./period";
export function Effects({
  pid,
  entries,
  events,
}: {
  pid: string;
  entries: Entry[];
  events: Change[] | null;
}) {
  const [error, E] = useState("");
  return (
    <details>
      <summary>优化记录与效果追踪 · 7 / 14 / 28 天</summary>
      <p>
        按修改日前后完整自然日比较，排除修改当天。少一天即标记数据不足，变化小于
        10% 视为暂无明显变化。仅为同期观察，不代表因果关系。
      </p>
      <p>Shopify 订单和销售额未授权。GA4 购买事件仅作分析。</p>
      {!events ? (
        <p>追踪记录暂不可用，请核对迁移和访问权限。</p>
      ) : (
        <>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget),
                changed_on = String(f.get("changed_on"));
              const { error } = await db!.from("ll_change_events").insert({
                product_id: pid,
                changed_on,
                field_name: f.get("field"),
                old_content: f.get("old"),
                new_content: f.get("new"),
                reason: f.get("reason"),
                baseline: snapshot(entries, changed_on),
              });
              if (error) E("保存失败，请检查修改内容和权限");
              else location.reload();
            }}
          >
            <input
              type="date"
              name="changed_on"
              required
              defaultValue={day(0)}
              max={day(0)}
            />
            <input required name="field" placeholder="修改字段" />
            <textarea name="old" placeholder="修改前" />
            <textarea name="new" placeholder="修改后" />
            <input required name="reason" placeholder="优化原因" />
            <button type="submit">记录修改及指标基线</button>
            {error}
          </form>
          {events.map((r) => (
            <details key={r.id}>
              <summary>
                {r.changed_on} · {r.field_name} · {r.reason}
              </summary>
              <p>
                {r.old_content} → {r.new_content}
              </p>
              <Table rows={changes(r, entries)} />
            </details>
          ))}
        </>
      )}
    </details>
  );
}
