import { useState } from "react";
import { db } from "./client";
import {
  bands,
  defaults,
  drafts,
  plan,
  type CopySource,
  type Bands,
} from "./opportunity";
import type { Entry, ProductInfo } from "./decision";
import { Table } from "./Table";

const key = "letletter:opportunity:v1";
export function preferences() {
  try {
    return bands(localStorage.getItem(key));
  } catch {
    return defaults;
  }
}
export function Thresholds({
  value,
  update,
}: {
  value: Bands;
  update: (v: Bands) => void;
}) {
  const [message, set] = useState("");
  return (
    <details className="ll-plan">
      <summary>曝光观察门槛 · {value.join(" / ")}</summary>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          const raw = value.map((_, i) => data.get("n" + i)).join(",");
          const next = bands(raw);
          if (next.join(",") !== raw) {
            set("请按从小到大输入三个正整数");
            return;
          }
          try {
            localStorage.setItem(key, raw);
            set("已在本浏览器保存");
          } catch {
            set("仅本页生效");
          }
          update(next);
        }}
      >
        {["初步观察", "重点观察", "正式分析"].map((name, i) => (
          <label key={name}>
            {name}{" "}
            <input
              type="number"
              min="1"
              name={"n" + i}
              defaultValue={value[i]}
              required
            />
          </label>
        ))}
        <button type="submit">应用</button> {message}
      </form>
      <small>
        低于正式分析门槛的搜索数据仅辅助排序。严重拒登不受上架天数限制。
      </small>
    </details>
  );
}
export function ActionPlan({ p }: { p: ProductInfo }) {
  const [data, set] = useState<CopySource>();
  const [state, status] = useState("");
  async function read() {
    if (!db) return;
    status("正在读取");
    try {
      const [a, b] = await Promise.all([
        db
          .from("ll_products")
          .select("title,description,seo_title,seo_description")
          .eq("id", p.id)
          .is("removed_at", null)
          .single(),
        db
          .from("ll_product_images")
          .select("alt,url")
          .eq("product_id", p.id)
          .is("removed_at", null)
          .order("position")
          .limit(1),
      ]);
      if (a.error || b.error || !a.data) throw Error();
      set({ ...a.data, alt: b.data[0]?.alt ?? null });
      status("");
    } catch {
      status("读取失败，请重试");
    }
  }
  return (
    <div className="ll-plan">
      {p.image?.startsWith("https://cdn.shopify.com/") && (
        <img
          src={p.image}
          loading="lazy"
          width="62"
          height="62"
          alt={p.title}
        />
      )}{" "}
      SKU · {p.sku || "未填写"}
      {!data && (
        <button type="button" disabled={state === "正在读取"} onClick={read}>
          查看原文及英文草稿
        </button>
      )}
      {data && (
        <>
          <p>
            基于已同步内容整理。描述为纯文本，保留原页面格式。主图 ALT
            请对照图片确认，价格问题须单独复核。
          </p>
          {drafts(data).map((d) => (
            <details key={d.field}>
              <summary>
                {d.field} · {d.changed ? "候选稿" : "建议保留"}
              </summary>
              <p>原文 · {d.before || "—"}</p>
              {d.changed && (
                <>
                  <p lang="en">{d.after}</p>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(d.after);
                        status("已复制 " + d.field);
                      } catch {
                        status("请选中英文手动复制");
                      }
                    }}
                  >
                    复制英文
                  </button>
                </>
              )}
            </details>
          ))}
        </>
      )}
      <output>{state}</output>
    </div>
  );
}
export function PinterestPlan({
  items,
  entries,
}: {
  items: ProductInfo[];
  entries: Entry[];
}) {
  const t = preferences(),
    a = plan(items, entries, t);
  const diy = new Set(a.diy.map((p) => p.id));
  return (
    <article>
      <h3>Pinterest 内容机会</h3>
      {Array.from(new Set(a.lines)).map((l) => (
        <p key={l}>{l}</p>
      ))}
      <details>
        <summary>
          高曝光、低站外点击 · ≥{t[1]} 次曝光且站外点击率 &lt;1%（
          {a.weak.length}）
        </summary>
        {a.weak.map((x) => (
          <p key={x.id}>
            {x.name} · {x.n} 曝光 / {x.out} 站外点击
          </p>
        ))}
      </details>
      <details>
        <summary>
          画板表现 · 按站外点击、收藏和曝光排序，仅计有完整指标的 Pin 日记录
        </summary>
        {a.best.map((x) => (
          <p key={x.id}>
            {x.name} · {x.n} 曝光 / {x.out} 站外点击 / {x.saves} 收藏
          </p>
        ))}
      </details>
      {!!a.missing.length && (
        <details>
          <summary>未匹配商品 · DIY 候选 {a.diy.length} 款</summary>
          <Table
            filter="内容方向"
            rows={a.missing.map((p) => ({
              商品: p.title,
              内容方向: diy.has(p.id) ? "DIY 场景" : "核实品类",
              ID: p.id.split("/").pop()!,
            }))}
            action={(r) => <a href={"#/1/0/" + r.ID}>商品详情</a>}
          />
        </details>
      )}
    </article>
  );
}
