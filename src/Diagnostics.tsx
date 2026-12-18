import { preferences } from "./ActionPlan";
import { useEffect, useState } from "react";
import { db } from "./client";
import { Table } from "./Table";
import { day } from "./period";
import {
  imageGroups,
  searchGroups,
  type Entry,
  type ProductInfo,
} from "./decision";
import { canonical } from "./association";
function price(v: unknown) {
  const x = v as { amountMicros?: string; currencyCode?: string } | null;
  return x?.amountMicros != null
    ? Number(x.amountMicros) / 1e6 + " " + x.currencyCode
    : "—";
}
function Picture({ url }: { url: string }) {
  const [size, S] = useState("待加载");
  if (
    !/^https:\/\/(cdn\.shopify\.com|letletter\.com|www\.letletter\.com)\//i.test(
      url,
    )
  )
    return <>待核对图片来源</>;
  return (
    <div>
      <img
        src={url}
        loading="lazy"
        alt="商品图"
        width="90"
        style={{ maxHeight: 100, objectFit: "contain" }}
        referrerPolicy="no-referrer"
        onLoad={(e) =>
          S(
            e.currentTarget.naturalWidth +
              " × " +
              e.currentTarget.naturalHeight,
          )
        }
        onError={() => S("加载失败")}
      />
      <small>{size}</small>
    </div>
  );
}
export function Diagnostics({
  entries,
  items,
  days,
  g,
  pid,
  keyword,
}: {
  entries: Entry[];
  items: ProductInfo[];
  days: number;
  g: number;
  pid?: string;
  keyword?: boolean;
}) {
  const [dim, D] = useState(pid ? "queryPage" : keyword ? "query" : "page");
  const [status, E] = useState("");
  const [past, P] = useState<
    {
      old_url: string;
      current_url: string;
      evidence: string;
      confirmed: boolean;
      source: string;
      recorded_at: string;
    }[]
  >([]);
  const [variantPrices, V] = useState(new Map<string, string>());
  const catalog = new Map(items.map((p) => [p.id, p]));
  const current = entries.filter((e) => e.row.day >= day(days));
  const images = imageGroups(current);
  const prices = current.filter(
    ({ row: r }) =>
      r.report === "products" &&
      Array.isArray(r.payload.issues) &&
      r.payload.issues.some((i) => /price/.test(i.code)),
  );
  const ids = prices
    .map((e) => String(e.row.payload.offer).match(/_(\d+)$/)?.[1])
    .filter(Boolean)
    .map((n) => "gid://shopify/ProductVariant/" + n);
  const lookup = JSON.stringify(ids);
  useEffect(() => {
    if (lookup === "[]") return;
    let valid = true;
    void db!
      .from("ll_product_variants")
      .select("id,price,currency")
      .in("id", JSON.parse(lookup))
      .then((r) => {
        if (valid && r.data)
          V(new Map(r.data.map((v) => [v.id, v.price + " " + v.currency])));
      });
    return () => {
      valid = false;
    };
  }, [lookup]);
  useEffect(() => {
    if (!pid) return;
    void db!
      .from("ll_url_reviews")
      .select("old_url,current_url,evidence,confirmed,source,recorded_at")
      .eq("product_id", pid)
      .order("recorded_at", { ascending: false })
      .then((r) => {
        if (r.error)
          E(r.error.code === "PGRST205" ? "等待数据库迁移" : "读取失败");
        else P(r.data);
      });
  }, [pid]);
  const search = searchGroups(
    entries.map((e) => e.row),
    dim,
    day(days),
    day(days * 2),
    preferences(),
  );
  function product(id: string) {
    return (
      <span key={id}>
        <a href={"#/1/0/" + id.split("/").pop()}>
          {catalog.get(id)?.title ?? id}
        </a>{" "}
        ·{" "}
        <a
          target="_blank"
          rel="noreferrer"
          href={
            "https://admin.shopify.com/store/qhazc0-sn/products/" +
            id.split("/").pop()
          }
        >
          后台编辑
        </a>{" "}
      </span>
    );
  }
  return (
    <>
      {(g === 2 || pid) && (
        <details open={g === 2}>
          <summary>Merchant 价格与图片诊断</summary>
          <p>
            价格异常 {prices.length} 条 · Google 抓取时间及抓取价需在 Merchant
            商品详情核实。处理后 Feed 价不等于 Google 抓取价。
          </p>
          <p>
            原始 Feed 报价、Google
            抓取价与抓取时间未采集。点击变体链接核对首屏、JSON-LD 和 Open Graph
            的币种及金额。
          </p>
          {prices.map(({ pid: id, row: { payload: p } }) => {
            const issues = (
              p.issues as {
                code: string;
                severity: string;
                applicableCountries: string[];
                reportingContext: string;
              }[]
            ).filter((i) => /price/.test(i.code));
            const variant = String(p.offer).match(/_(\d+)$/)?.[1];
            return (
              <section key={String(p.id)}>
                {id && product(id)}
                <p>
                  {String(p.offer)} ·{" "}
                  {[
                    ...new Set(issues.map((i) => i.code + " · " + i.severity)),
                  ].join(" / ")}
                </p>
                <p>
                  处理后报价 {price(p.price)} · 促销 {price(p.salePrice)} ·
                  Shopify{" "}
                  {variantPrices.get(
                    "gid://shopify/ProductVariant/" + variant,
                  ) ?? "—"}{" "}
                  ·{" "}
                  {variant &&
                    canonical(String(p.url)) &&
                    new URL(
                      String(p.url),
                      "https://letletter.com",
                    ).searchParams.get("variant") !== variant &&
                    "变体参数缺失或不匹配 · "}
                  {canonical(String(p.url)) && (
                    <a href={String(p.url)} target="_blank" rel="noreferrer">
                      检查变体落地页
                    </a>
                  )}
                </p>
                <p>
                  {[
                    ...new Set(issues.flatMap((i) => i.applicableCountries)),
                  ].join(" / ")}{" "}
                  ·{" "}
                  {[...new Set(issues.map((i) => i.reportingContext))].join(
                    " / ",
                  )}
                </p>
              </section>
            );
          })}
          <p>
            图片异常 · {new Set(images.flatMap((i) => [...i.offers])).size} 个
            Offer · {new Set(images.flatMap((i) => [...i.products])).size}{" "}
            款已匹配商品 · 明确指向主图的唯一链接{" "}
            {images.filter((i) => i.confirmed).length ||
              (images.length ? "—" : 0)}{" "}
            · 候选主图 {images.filter((i) => i.url && !i.confirmed).length} ·
            缺链接 {images.filter((i) => !i.url).length} 组
          </p>
          <p>
            按 Feed 主图 URL
            去重，未指明异常图片时仅供排查。商品预览图不作为异常图片证据。
          </p>
          {images.length > 0 && (
            <Table
              rows={images.map((x, index) => ({
                序号: index + 1,
                图片证据: x.confirmed
                  ? "主图字段"
                  : x.url
                    ? "候选主图"
                    : "待核实",
                类型: [...x.codes].join(", "),
                影响: [...x.severity].join(", "),
                国家: [...x.countries].join(", "),
                渠道: [...x.channels].join(", "),
                Offer数: x.offers.size,
              }))}
              filter="类型"
              action={(r) => {
                const x = images[Number(r.序号) - 1];
                const fallback = catalog.get([...x.products][0])?.image;
                return (
                  <div
                    style={{
                      minWidth: 190,
                      maxWidth: 320,
                      whiteSpace: "normal",
                      overflowWrap: "anywhere",
                    }}
                  >
                    {!x.url && "商品预览 · 待核实"}
                    <Picture url={x.url || fallback || ""} />
                    {[...x.products].map(product)}
                    <details>
                      <summary>标识和图片链接</summary>
                      {[...x.products, ...x.variants, ...x.offers, x.url].join(
                        " · ",
                      )}
                    </details>
                  </div>
                );
              }}
            />
          )}
        </details>
      )}
      {(g === 3 || pid) && (
        <section>
          <h3>搜索机会</h3>
          <select
            value={dim}
            aria-label="分析维度"
            onChange={(e) => D(e.target.value)}
          >
            <option value="page">商品及页面</option>
            {!pid && <option value="query">搜索词</option>}
            <option value="queryPage">搜索词与页面</option>
          </select>
          {search.length ? (
            <Table
              filter="机会"
              rows={search.map((x) => ({
                关键词: dim === "page" ? "—" : x.name,
                页面: x.url || "—",
                曝光: x.now?.n ?? "—",
                点击: x.now?.c ?? "—",
                CTR: x.now?.n
                  ? ((100 * x.now.c) / x.now.n).toFixed(2) + "%"
                  : "—",
                排名: x.now?.position?.toFixed(1) ?? "—",
                覆盖: (x.now?.days ?? 0) + "/" + days + "天",
                上期点击: x.prev?.c ?? "—",
                上期CTR: x.prev?.n
                  ? ((100 * x.prev.c) / x.prev.n).toFixed(2) + "%"
                  : "—",
                上期曝光: x.prev?.n ?? "—",
                上期排名: x.prev?.position?.toFixed(1) ?? "—",
                对比: x.comparable ? "完整" : "不可比",
                机会: x.reason,
                建议: x.tip,
              }))}
            />
          ) : (
            <p>
              {dim === "queryPage"
                ? "暂无关键词与页面联合明细，不能由两份独立报表推断。"
                : "暂无数据"}
            </p>
          )}
        </section>
      )}
      {pid && (
        <details>
          <summary>历史网址与人工确认</summary>
          <p>
            当前网址 {catalog.get(pid)?.url} ·
            仅确认后加入对应来源的映射。原始记录保持不变。
          </p>
          {past.map((r) => (
            <p key={r.recorded_at}>
              {r.source} · {r.old_url} → {r.current_url} · {r.evidence} ·{" "}
              {r.confirmed ? "已确认" : "未关联"}
            </p>
          ))}
          {status}
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              const { error } = await db!.rpc("ll_review_url", {
                pid,
                platform: f.get("source"),
                old_path: f.get("url"),
                new_path: catalog.get(pid)?.url,
                proof: f.get("proof"),
                approved: f.has("confirmed"),
              });
              if (error) E("未能保存，请核对网址及权限");
              else location.reload();
            }}
          >
            <select name="source">
              <option value="search">GSC</option>
              <option value="analytics">GA4</option>
            </select>
            <input
              name="url"
              placeholder="旧商品完整网址"
              required
              type="url"
            />
            <input name="proof" placeholder="重定向证据、核实日期" required />
            <label>
              <input type="checkbox" name="confirmed" />
              确认属于此商品，未勾选将撤销对应人工关联
            </label>
            <button type="submit" disabled={!!status}>
              保存核对结果
            </button>
          </form>
        </details>
      )}
    </>
  );
}
