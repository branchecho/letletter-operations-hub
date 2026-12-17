import type { SourceRow } from "./association";
import { insights } from "./insights";
export type Entry = {
  row: SourceRow;
  pid?: string;
  key: string;
  state: string;
};
export type ProductInfo = {
  id: string;
  title: string;
  url: string | null;
  image?: string | null;
  score?: number | null;
  status?: string;
  published_at?: string | null;
  fingerprint?: string;
  last_edit?: string | null;
  issues?: { code: string; reason: string; fix: string }[] | null;
  checks?: { status: string }[] | null;
};
export type TaskInfo = {
  id: string;
  product_id: string;
  state: string;
  week_start: string;
  note: string | null;
  fingerprint?: string;
  completed_at?: string | null;
};
export function searchGroups(
  rows: SourceRow[],
  dim: string,
  start: string,
  previous: string,
) {
  const groups = new Map<
    string,
    { name: string; url: string; now: SourceRow[]; prev: SourceRow[] }
  >();
  for (const r of rows) {
    if (r.source !== "search" || r.report !== dim || r.day < previous) continue;
    const name = String(r.payload.query ?? r.payload.url ?? ""),
      url = String(r.payload.url ?? "");
    const key = JSON.stringify([name, url]);
    const g = groups.get(key) ?? { name, url, now: [], prev: [] };
    (r.day >= start ? g.now : g.prev).push(r);
    groups.set(key, g);
  }
  function total(list: SourceRow[]) {
    let n = 0,
      c = 0,
      pos = 0,
      ranked = 0;
    for (const { payload: v } of list) {
      if (
        v.thresholded ||
        [v.impressions, v.clicks].some(
          (x) =>
            !["string", "number"].includes(typeof x) ||
            !String(x).trim() ||
            !Number.isSafeInteger(Number(x)) ||
            Number(x) < 0,
        ) ||
        !Number.isFinite(Number(v.impressions) + Number(v.clicks))
      )
        return null;
      n += Number(v.impressions);
      c += Number(v.clicks);
      if (Number(v.position) > 0) {
        pos += Number(v.position) * Number(v.impressions);
        ranked += Number(v.impressions);
      }
    }
    return list.length
      ? {
          n,
          c,
          position: n && ranked === n ? pos / n : null,
          days: new Set(list.map((r) => r.day)).size,
        }
      : null;
  }
  const days = Math.round(
    (Date.parse(start) - Date.parse(previous)) / 86400000,
  );
  return [...groups.values()]
    .map((g) => {
      const now = total(g.now),
        prev = total(g.prev),
        comparable = days > 0 && now?.days === days && prev?.days === days;
      const flags: string[] = [],
        tips: string[] = [];
      if (now && now.n >= 100) {
        if (now.c === 0) flags.push("有曝光无点击");
        if (now.c / now.n < 0.02) {
          flags.push("高曝光低点击");
          tips.push(
            (dim === "page"
              ? "核对该页面的高曝光搜索词"
              : "核对「" + g.name + "」与商品的相关性") +
              "，SEO Title 前置匹配的词和品类，Meta Description 写明已核实的尺寸与使用场景",
          );
        }
        if (now.position != null && now.position >= 8 && now.position <= 20) {
          flags.push("接近首页");
          tips.push("商品描述补充使用场景、材质与选择指南，检查分类内链");
        }
        if (comparable && prev.n >= 100) {
          if (now.n <= prev.n * 0.7) flags.push("曝光下降 ≥30%");
          if (
            now.position &&
            prev.position &&
            now.position - prev.position >= 3
          )
            flags.push("排名下降 ≥3 位");
          const sorted = [...g.now].sort((a, b) => a.day.localeCompare(b.day));
          const parts = [0, 1, 2].map((i) =>
            sorted.slice(
              Math.floor((i * days) / 3),
              Math.floor(((i + 1) * days) / 3),
            ),
          );
          const avg = parts.map(
            (p) =>
              p.reduce((s, r) => s + Number(r.payload.impressions), 0) /
              p.length,
          );
          if (now.n > prev.n && avg[0] < avg[1] && avg[1] < avg[2]) {
            flags.push("分段日均曝光持续增长");
            tips.push("保留现有标题，补充与增长搜索词相关的商品描述和分类内链");
          }
          if (flags.some((f) => f.includes("下降")))
            tips.push("排查索引、历史网址和搜索意图变化，核对近期标题修改");
        }
      }
      return {
        ...g,
        now,
        prev,
        comparable,
        reason:
          flags.join(" · ") ||
          (!now || now.n < 100 ? "待观察" : "暂无明显机会"),
        tip: tips.join("；") || "—",
      };
    })
    .sort((a, b) => (b.now?.n ?? -1) - (a.now?.n ?? -1));
}
export function imageGroups(entries: Entry[]) {
  type Group = {
    url: string;
    confirmed: boolean;
    offers: Set<string>;
    products: Set<string>;
    variants: Set<string>;
    countries: Set<string>;
    codes: Set<string>;
    severity: Set<string>;
    channels: Set<string>;
  };
  const groups = new Map<string, Group>();
  for (const { row: r, pid } of entries) {
    if (r.source !== "merchant" || r.report !== "products") continue;
    const p = r.payload;
    for (const i of Array.isArray(p.issues) ? p.issues : []) {
      if (!/image/i.test(i.code)) continue;
      const confirmed =
        i.attribute === "image_link" || i.attribute === "imageLink";
      const url = String(i.attribute && !confirmed ? "" : (p.imageLink ?? ""))
        .trim()
        .split("#")[0];
      const key = url || "unknown:" + String(p.offer);
      const g: Group = groups.get(key) ?? {
        url,
        confirmed: false,
        offers: new Set(),
        products: new Set(),
        variants: new Set(),
        countries: new Set(),
        codes: new Set(),
        severity: new Set(),
        channels: new Set(),
      };
      if (confirmed && url) g.confirmed = true;
      g.offers.add(String(p.offer));
      if (pid) g.products.add(pid);
      const v = String(p.offer).match(/^shopify_[a-z]{2}_\d+_(\d+)$/i)?.[1];
      if (v) g.variants.add(v);
      for (const c of i.applicableCountries ?? []) g.countries.add(c);
      g.codes.add(i.code);
      g.severity.add(i.severity ?? "未知");
      g.channels.add(i.reportingContext ?? "未知");
      groups.set(key, g);
    }
  }
  return [...groups.values()];
}
export function recommend(
  items: ProductInfo[],
  entries: Entry[],
  jobs: TaskInfo[],
  limit: number,
  minAge: number,
  days = 7,
) {
  const per = new Map(insights(entries).map((x) => [x.id, x]));
  const dates = entries
    .filter((e) => e.row.report === "queryPage" && e.pid)
    .map((e) => e.row.day)
    .sort();
  const paired = dates.length
    ? searchGroups(
        entries.filter((e) => e.pid).map((e) => e.row),
        "queryPage",
        dates[0],
        dates[0],
      )
    : [];
  const byUrl = new Map<string, string>();
  const coverage = new Map<string, Set<string>>();
  for (const { pid, row } of entries) {
    if (!pid || row.source !== "search") continue;
    if (row.report === "queryPage") byUrl.set(String(row.payload.url), pid);
    if (row.report === "page") {
      const observed = coverage.get(pid) ?? new Set<string>();
      observed.add(row.day);
      coverage.set(pid, observed);
    }
  }
  const queries = new Map<string, string>();
  for (const q of paired) {
    const id = byUrl.get(q.url);
    if (id && q.now && q.now.n >= 100 && q.tip !== "—" && !queries.has(id))
      queries.set(
        id,
        q.name + " · " + q.now.n + " 次曝光 / " + q.now.c + " 次点击。" + q.tip,
      );
  }
  const used = new Set<string>();
  const assigned = new Set(jobs.map((j) => j.product_id));
  const pictures = imageGroups(entries);
  for (const g of pictures)
    if (g.url && [...g.products].some((id) => assigned.has(id)))
      used.add(g.url);
  const list = items
    .flatMap((p) => {
      if (
        p.status !== "ACTIVE" ||
        !p.published_at ||
        !(Date.parse(p.published_at) <= Date.now())
      )
        return [];
      const m = per.get(p.id);
      const tasks = jobs.filter((j) => j.product_id === p.id);
      const closed = tasks.filter(
        (t) => t.state === "done" || t.state === "removed",
      );
      const active = tasks.some((t) => !closed.includes(t));
      if (
        !active &&
        closed.length &&
        (!p.fingerprint ||
          closed.some((t) => !t.fingerprint || t.fingerprint === p.fingerprint))
      )
        return [];
      const query = queries.get(p.id);
      const covered = coverage.get(p.id)?.size ?? 0;
      if (
        !m?.urgent &&
        Date.now() - Date.parse(p.published_at) < minAge * 86400000 &&
        !p.issues?.some((i) => ["title", "images", "variants"].includes(i.code))
      )
        return [];
      const content = p.issues?.filter((i) => i.reason && i.fix) ?? [];
      const tips = [
        ...new Set([
          ...(m?.advice ?? []),
          ...(query ? [query] : []),
          ...content
            .filter((i) => !/^(alt|sku)_/.test(i.code))
            .map((i) => i.reason + " · " + i.fix),
          ...(content.some((i) => i.code.startsWith("sku_"))
            ? [
                "按 LL- 规范核实 " +
                  content.filter((i) => i.code.startsWith("sku_")).length +
                  " 个缺失或前缀异常的 SKU",
              ]
            : []),
          ...(content.some((i) => i.code.startsWith("alt_"))
            ? [
                "为 " +
                  content.filter((i) => i.code.startsWith("alt_")).length +
                  " 张缺少 ALT 的图片补写款式、颜色和用途",
              ]
            : []),
        ]),
      ];
      if (!tips.length) return [];
      const severe = !!m?.urgent,
        seo =
          !!query ||
          ((m?.impressions ?? 0) >= 100 &&
            ((m?.clicks ?? 0) / (m?.impressions || 1) < 0.02 ||
              (Number(m?.position) >= 8 && Number(m?.position) <= 20)));
      const views = (m?.views ?? 0) >= 100 && m?.purchased === 0;
      const photos = pictures
        .filter((g) => g.products.has(p.id) && g.url)
        .map((g) => g.url);
      const evidence = [
        "健康度 " + (p.score ?? "—"),
        m?.rejected ? "拒登 " + m.rejected + " 个 Offer" : "",
        covered ? "页面明细 " + covered + "/" + days + "天" : "",
        m?.position != null ? "平均排名 " + m.position : "",
        m?.impressions != null
          ? "搜索曝光 " + m.impressions + " / 点击 " + m.clicks
          : "",
        m?.views != null ? "浏览 " + m.views + " / 购买 " + m.purchased : "",
        content.length ? "内容问题 " + content.length + " 项" : "",
      ]
        .filter(Boolean)
        .join(" · ");
      return [
        {
          p,
          photos,
          tips,
          imageAdvice: (m?.advice ?? []).filter((t) =>
            /主图|商品图|image_/.test(t),
          ),
          evidence,
          severe,
          seo,
          views,
          active,
          covered,
          goal: severe
            ? "恢复展示资格"
            : seo
              ? "自然点击率与排名"
              : views
                ? "核实购买漏斗"
                : photos.length
                  ? "减少图片问题"
                  : "减少内容缺失与数据异常",
          priority: severe ? "高" : seo || views ? "中" : "常规",
        },
      ];
    })
    .sort(
      (a, b) =>
        Number(b.severe) - Number(a.severe) ||
        Number(b.seo) - Number(a.seo) ||
        Number(b.views) - Number(a.views) ||
        (a.seo && b.seo ? b.covered - a.covered : 0) ||
        (a.p.score ?? 101) - (b.p.score ?? 101) ||
        (a.p.last_edit ?? "").localeCompare(b.p.last_edit ?? "") ||
        a.p.id.localeCompare(b.p.id),
    );
  return list
    .filter((x) => {
      if (x.photos.length && x.photos.every((u) => used.has(u)) && !x.active) {
        x.tips = x.tips.filter((t) => !x.imageAdvice.includes(t));
        if (!x.tips.length) return false;
        if (x.goal === "减少图片问题") x.goal = "减少内容缺失与数据异常";
      }
      for (const u of x.photos) used.add(u);
      return true;
    })
    .slice(0, limit);
}
export function impact(before: number | null, after: number | null) {
  if (before === null || after === null) return "数据不足";
  if (after === before || Math.abs(after - before) < Math.abs(before) * 0.1)
    return "暂无明显变化";
  return after > before ? "有效改善" : "表现下降";
}
