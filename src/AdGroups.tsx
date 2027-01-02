import { useState, useEffect } from "react";
import { db } from "./client";

type Variant = {
  id: string;
  title: string;
  sku: string | null;
  product: {
    featuredMedia?: { preview?: { image?: { url: string } } };
    id: string;
    title: string;
    status: string;
  };
  metafield: { value: string } | null;
};
const id = (gid: string) => gid.split("/").pop();
const label = (p: Variant) => p.metafield?.value ?? "";
const short = (v: Variant) =>
  v.title === "Default Title" ? "默认规格" : v.title;
const productHref = (gid: string) =>
  "https://admin.shopify.com/store/qhazc0-sn/products/" + id(gid);
const href = (v: Variant) =>
  productHref(v.product.id) + "/variants/" + id(v.id);
function summarizeLabels(items: Variant[]) {
  const result = new Map<string, Map<string, string[]>>();
  for (const v of items) {
    const k = label(v);
    if (!k) continue;
    const tags = result.get(v.product.id) ?? new Map<string, string[]>();
    const specs = tags.get(k) ?? [];
    specs.push(/full alphabet set/i.test(v.title) ? "A–Z 套装" : short(v));
    tags.set(k, specs);
    result.set(v.product.id, tags);
  }
  return result;
}
function group(items: Variant[]) {
  const products = new Map<string, Variant[]>();
  for (const v of items) {
    const key = v.product.id;
    if (!products.has(key)) products.set(key, []);
    products.get(key)!.push(v);
  }
  return Array.from(products.values());
}
function VariantLink({ v }: { v: Variant }) {
  return (
    <div style={{ paddingBlock: 5 }}>
      <a href={href(v)} target="_blank" rel="noreferrer">
        {short(v)} ↗
      </a>{" "}
      <small>{v.sku || id(v.id)}</small>
    </div>
  );
}
export function AdGroups() {
  const [items, set] = useState<Variant[]>([]);
  const [filter, choose] = useState<string | null>(null);
  const [term, search] = useState("");
  const [revision, refresh] = useState(0);
  const [limit, more] = useState(40);
  const [loading, busy] = useState(true);
  const [message, info] = useState("");
  useEffect(() => {
    const client = db;
    if (!client) {
      busy(false);
      info("请先登录工作台");
      return;
    }
    let stopped = false;
    async function read() {
      busy(true);
      set([]);
      info(revision ? "正在刷新 Shopify…" : "正在读取 Shopify…");
      const rows = new Map<string, Variant>();
      let cursor: string | null = null;
      const seen = new Set<string>();
      try {
        do {
          const response = await client!.functions.invoke("shopify-labels", {
            body: { cursor },
          });
          if (stopped) return;
          const page: {
            ok: boolean;
            nodes: Variant[];
            cursor: string | null;
            message?: string;
          } = response.data;
          if (response.error || !page?.ok || !Array.isArray(page.nodes))
            throw Error(page?.message || "Shopify 暂时不可用");
          for (const v of page.nodes as Variant[]) {
            if (!v?.product?.id || !v.id || rows.has(v.id))
              throw Error("商品列表发生变化");
            rows.set(v.id, v);
          }
          cursor = page.cursor;
          if (cursor && seen.has(cursor)) throw Error("分页异常");
          if (cursor) seen.add(cursor);
          set([...rows.values()]);
          info("读取中 · 已读取 " + rows.size + " 个变体，数量尚未完整");
        } while (cursor);
        info("Shopify · " + new Date().toLocaleString() + " 读取完成");
      } catch (e) {
        if (!stopped) {
          set([]);
          info(
            (e instanceof Error ? e.message : "读取失败") + "，请重新刷新。",
          );
        }
      } finally {
        if (!stopped) busy(false);
      }
    }
    void read();
    return () => {
      stopped = true;
    };
  }, [revision]);
  const summaries = summarizeLabels(items);
  const counts = new Map<string, Set<string>>();
  for (const v of items) {
    const k = label(v);
    if (!counts.has(k)) counts.set(k, new Set());
    counts.get(k)!.add(v.product.id);
  }
  const labels = [...counts.keys()]
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b));
  const q = term.trim().toLowerCase();
  const list = items.filter(
    (v) =>
      (filter === null || label(v) === filter) &&
      [v.product.title, v.title, v.sku, id(v.id), id(v.product.id), label(v)]
        .join(" ")
        .toLowerCase()
        .includes(q),
  );
  const products = group(list);
  return (
    <section style={{ background: "white", padding: 20, borderRadius: 14 }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 14,
          flexWrap: "wrap",
        }}
      >
        <h3 style={{ margin: 0 }}>Google: Custom Label 0</h3>
        <button
          type="button"
          disabled={loading}
          onClick={() => refresh((n) => n + 1)}
        >
          刷新 Shopify
        </button>
        <output>{message}</output>
      </div>
      <p>
        在 Shopify
        编辑标签，回到这里刷新。每款商品只显示匹配的规格，点击规格可直接编辑。
      </p>
      <div
        style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 18 }}
      >
        {[null, ...labels, ""].map((k) => (
          <button
            key={JSON.stringify(k)}
            type="button"
            aria-pressed={filter === k}
            style={
              filter === k ? { background: "#7836b4", color: "white" } : {}
            }
            onClick={() => {
              choose(k);
              more(40);
              search("");
            }}
          >
            {k === null ? "全部商品" : k || "未设置"} ·{" "}
            {k === null ? group(items).length : (counts.get(k)?.size ?? 0)}
          </button>
        ))}
      </div>
      <input
        style={{ width: "min(420px,100%)" }}
        aria-label="搜索 Shopify 商品"
        placeholder="搜索商品名、规格、SKU、ID 或标签"
        value={term}
        onChange={(e) => {
          search(e.target.value);
          more(40);
        }}
      />
      　{products.length} 款商品 · {list.length} 个变体
      <p>
        <small>
          按商品去重计数。同款不同规格可出现在不同标签下。「未设置」包含尚未填写标签的规格。
        </small>
      </p>
      {!loading && filter !== null && !counts.has(filter) && (
        <button type="button" onClick={() => choose(null)}>
          当前标签已无商品，查看全部
        </button>
      )}
      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", minWidth: 620 }}>
          <thead>
            <tr>
              <th>商品</th>
              <th>匹配规格的标签</th>
              <th>匹配规格</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            {products.slice(0, limit).map((vs) => {
              const p = vs[0].product;
              const tags = summaries.get(p.id);
              return (
                <tr key={p.id}>
                  <td style={{ maxWidth: 320 }}>
                    {p.featuredMedia?.preview?.image?.url?.startsWith(
                      "https://cdn.shopify.com/",
                    ) && (
                      <img
                        width={46}
                        height={46}
                        loading="lazy"
                        style={{
                          float: "left",
                          objectFit: "contain",
                          marginRight: 10,
                        }}
                        src={p.featuredMedia.preview.image.url}
                        alt=""
                      />
                    )}
                    {p.title}
                    <br />
                    <small>
                      {id(p.id)} ·{" "}
                      {p.status === "ACTIVE"
                        ? "已发布"
                        : p.status === "DRAFT"
                          ? "草稿"
                          : p.status}
                    </small>
                    {tags && (
                      <div
                        style={{
                          clear: "both",
                          fontSize: 13,
                          color: "#69319c",
                          paddingTop: 6,
                        }}
                      >
                        同款已设置{loading ? "（读取中）" : ""}：
                        {Array.from(tags, ([name, specs]) => (
                          <span
                            key={name}
                            title={specs.join("、")}
                            style={{ display: "inline-block", marginRight: 8 }}
                          >
                            {name}（
                            {specs.length === 1
                              ? specs[0]
                              : specs.length + " 个规格"}
                            ）
                          </span>
                        ))}
                      </div>
                    )}
                  </td>
                  <td>
                    {[...new Set(vs.map((v) => label(v) || "未设置"))].join(
                      " / ",
                    )}
                  </td>
                  <td>
                    {vs.length === 1 ? (
                      <VariantLink v={vs[0]} />
                    ) : (
                      <details>
                        <summary
                          style={{ cursor: "pointer", color: "#7836b4" }}
                        >
                          查看 {vs.length} 个规格
                        </summary>
                        {vs.map((v) => (
                          <div key={v.id}>
                            <VariantLink v={v} />
                            <small>{label(v) || "未设置"}</small>
                          </div>
                        ))}
                      </details>
                    )}
                  </td>
                  <td style={{ whiteSpace: "nowrap" }}>
                    <a
                      href={productHref(p.id)}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`编辑商品 ${p.title}（新标签页）`}
                      style={{ color: "#7836b4" }}
                    >
                      编辑商品 ↗
                    </a>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {products.length > limit && (
        <button type="button" onClick={() => more((n) => n + 40)}>
          显示更多
        </button>
      )}
    </section>
  );
}
