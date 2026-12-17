type Item = { id: string; url: string | null };
type Variant = { id: string; product_id: string; sku: string | null };
export type SourceRow = {
  source: string;
  day: string;
  report: string;
  payload: Record<string, unknown>;
};
export type Link = { source: string; external_key: string; product_id: string };
export function canonical(value: string) {
  try {
    const url = new URL(value, "https://letletter.com");
    if (
      !["https:", "http:"].includes(url.protocol) ||
      ![
        "www.letletter.com",
        "letletter.com",
        "qhazc0-sn.myshopify.com",
      ].includes(url.hostname) ||
      url.port
    )
      return "";
    const found = url.pathname.match(
      /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(?:collections\/[^/]+\/)?products\/([^/]+)\/?$/i,
    );
    return found ? decodeURIComponent(found[1]) : "";
  } catch {
    return "";
  }
}
export function matcher(items: Item[], variants: Variant[], links: Link[]) {
  const index = new Map<string, Set<string>>();
  const add = (k: string, p: string) => {
    if (!k) return;
    const ids = index.get(k) ?? new Set<string>();
    ids.add(p);
    index.set(k, ids);
  };
  const active = new Set(items.map((p) => p.id));
  for (const p of items) {
    add(p.id, p.id);
    add(p.id.split("/").pop()!, p.id);
    if (p.url && canonical(p.url)) add("url:" + canonical(p.url), p.id);
  }
  for (const v of variants) {
    if (active.has(v.product_id)) {
      add(v.id, v.product_id);
      add(v.id.split("/").pop()!, v.product_id);
      add(v.sku?.trim() ?? "", v.product_id);
    }
  }
  const overrides = new Map(
    links.map((l) => [l.source + "|" + l.external_key, l.product_id]),
  );
  return (row: SourceRow) => {
    const d = row.payload;
    const url = String(d.url ?? d.pagePath ?? d.landingPage ?? "");
    const slug = canonical(url);
    const key = String(
      d.offer ?? d.itemId ?? d.pin ?? (slug ? "url:" + slug : ""),
    );
    const manual = overrides.get(row.source + "|" + key);
    const ids = new Set<string>();
    const collect = (k: string) =>
      index.get(k)?.forEach((id) => {
        ids.add(id);
      });
    if (slug) {
      collect("url:" + slug);
      const variant = new URL(url, "https://letletter.com").searchParams.get(
        "variant",
      );
      if (variant) collect("gid://shopify/ProductVariant/" + variant);
    }
    // Pin IDs are only meaningful inside Pinterest. Match by destination or manual link.
    const external = row.source === "pinterest" ? "" : key;
    if (external && !external.startsWith("url:")) collect(external);
    const pair = external.match(/^shopify_[a-z]{2}_(\d+)_(\d+)$/i);
    if (pair) {
      const p = "gid://shopify/Product/" + pair[1],
        v = "gid://shopify/ProductVariant/" + pair[2];
      if (index.has(p) && index.has(v)) {
        collect(p);
        collect(v);
      }
    }
    const pid = manual
      ? active.has(manual)
        ? manual
        : undefined
      : ids.size === 1
        ? [...ids][0]
        : undefined;
    return {
      key,
      pid,
      state: manual
        ? pid
          ? "人工关联"
          : "关联失效"
        : ids.size > 1
          ? "冲突"
          : pid
            ? "已关联"
            : "未匹配",
    };
  };
}
