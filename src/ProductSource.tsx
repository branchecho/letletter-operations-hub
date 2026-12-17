import { useEffect, useState } from "react";
import { db } from "./client";
import { Table } from "./Table";
type Variant = {
  title: string;
  sku: string | null;
  price: string | number | null;
  currency: string;
  inventory_quantity: number | null;
};
type ImageRow = { url: string; alt: string | null };
type Data = {
  seo_title: string | null;
  seo_description: string | null;
  collections: { title: string }[];
  variants: Variant[];
  images: ImageRow[];
};
async function children<T>(
  table: string,
  columns: string,
  order: string,
  pid: string,
) {
  if (!db) throw Error();
  const rows: T[] = [];
  for (;;) {
    const result = await db
      .from(table)
      .select(columns)
      .eq("product_id", pid)
      .is("removed_at", null)
      .order(order)
      .range(rows.length, rows.length + 199);
    if (result.error || !result.data) throw Error();
    rows.push(...(result.data as unknown as T[]));
    if (result.data.length < 200) return rows;
  }
}
export function ProductSource({ pid }: { pid: string }) {
  const [data, set] = useState<Data>(),
    [failed, fail] = useState(false);
  useEffect(() => {
    if (!db) return;
    let active = true;
    Promise.all([
      db
        .from("ll_products")
        .select("seo_title,seo_description,collections")
        .eq("id", pid)
        .single(),
      children<Variant>(
        "ll_product_variants",
        "title,sku,price,currency,inventory_quantity",
        "id",
        pid,
      ),
      children<ImageRow>("ll_product_images", "url,alt", "position", pid),
    ])
      .then(([r, variants, images]) => {
        if (r.error || !r.data) throw Error();
        if (active) set({ ...r.data, images, variants });
      })
      .catch(() => {
        if (active) fail(true);
      });
    return () => {
      active = false;
    };
  }, [pid]);
  if (failed) return <p>商品明细读取失败，未判定字段缺失。</p>;
  if (!data) return <p>正在读取商品明细…</p>;
  return (
    <>
      <h3>Shopify 商品信息</h3>
      <p>SEO Title · {data.seo_title || "未单独设置"}</p>
      <p>SEO Description · {data.seo_description || "未单独设置"}</p>
      <p>
        Collections ·{" "}
        {data.collections.map((c) => c.title).join(" / ") || "暂无"}
      </p>
      <details>
        <summary>变体及库存（{data.variants.length}）</summary>
        <Table
          rows={data.variants.map((v, i) => ({
            序号: i + 1,
            变体: v.title,
            SKU: v.sku || "未填写",
            价格: v.price ?? "未知",
            币种: v.currency,
            库存: v.inventory_quantity ?? "未知",
          }))}
        />
      </details>
      <details>
        <summary>图片与 ALT（{data.images.length}）</summary>
        <Table
          rows={data.images.map((im, i) => ({
            序号: i + 1,
            ALT: im.alt || "未填写",
          }))}
          action={(r) => {
            const src = data.images[Number(r.序号) - 1].url;
            return src.startsWith("https://cdn.shopify.com/") ? (
              <a href={src} target="_blank" rel="noreferrer">
                查看原图
              </a>
            ) : null;
          }}
        />
      </details>
    </>
  );
}
