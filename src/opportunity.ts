import type { Entry, ProductInfo } from "./decision";
export type Bands = readonly [number, number, number];
export const defaults: Bands = [20, 50, 100];
export function bands(s: string | null): Bands {
  const [a, b, c] = s?.split(",").map(Number) ?? [];
  return [a, b, c].every(Number.isSafeInteger) && a > 0 && a < b && b < c
    ? [a, b, c]
    : defaults;
}
export function stage(n: number, t: Bands) {
  return n >= t[2] ? 3 : n >= t[1] ? 2 : n >= t[0] ? 1 : 0;
}
export function opportunity(
  n: number,
  clicks: number,
  rank: number | null,
  t: Bands,
) {
  const level = stage(n, t);
  const near = rank != null && rank >= 8 && rank <= 20;
  const weak = n > 0 && clicks / n < 0.02;
  return {
    level,
    near,
    weak,
    points:
      level && (near || weak)
        ? level * 3 +
          Math.min(4, Math.log2(1 + n / t[0])) +
          (weak ? 2 * (1 - clicks / n / 0.02) : 0) +
          (near ? 2 : 0)
        : 0,
  };
}
export function pinScore(
  n: number | null,
  saves: number | null,
  out: number | null,
  t: Bands,
) {
  if (!n || n < t[0]) return 0;
  return (
    stage(n, t) +
    Math.min(3, Math.log2(1 + (saves ?? 0))) +
    Math.min(3, Math.log2(1 + (out ?? 0))) +
    (out != null && out / n < 0.01 ? 1 : 0)
  );
}
export function plan(items: ProductInfo[], entries: Entry[], t: Bands) {
  const rows = entries.filter((e) => e.row.source === "pinterest");
  const pins = rows.filter((e) => e.row.report === "pins");
  const boardNames = new Map(
    rows
      .filter((e) => e.row.report === "boards")
      .map((e) => [String(e.row.payload.id), String(e.row.payload.name)]),
  );
  const linked = new Set(pins.map((e) => e.pid));
  const missing = pins.length
    ? items.filter(
        (p) =>
          p.status === "ACTIVE" &&
          p.published_at &&
          Date.parse(p.published_at) <= Date.now() &&
          !linked.has(p.id),
      )
    : [];
  const diy = missing
    .filter((p) =>
      /\b(patch(es)?|stickers?|charms?|iron[- ]on)\b/i.test(p.title),
    )
    .sort(
      (a, b) => (b.score ?? -1) - (a.score ?? -1) || a.id.localeCompare(b.id),
    );
  type Totals = {
    id: string;
    name: string;
    n: number;
    out: number;
    saves: number;
    count: number;
  };
  const boards = new Map<string, Totals>(),
    weak: Totals[] = [];
  const seen = new Set<string>();
  for (const e of pins) {
    const v = e.row.payload,
      id = String(v.pin),
      b = String(v.board);
    const points = rows.filter(
      (r) => r.row.report === "daily" && String(r.row.payload.pin) === id,
    );
    const total: Totals = {
      id,
      name: String(v.title || id),
      n: 0,
      out: 0,
      saves: 0,
      count: 0,
    };
    for (const { row: r } of points) {
      const k = id + "|" + r.day;
      const a = [
        r.payload.IMPRESSION,
        r.payload.OUTBOUND_CLICK,
        r.payload.SAVE,
      ];
      if (
        seen.has(k) ||
        r.payload.thresholded ||
        !a.every(
          (x) => /^\d+$/.test(String(x)) && Number.isSafeInteger(+String(x)),
        )
      )
        continue;
      seen.add(k);
      total.n += Number(a[0]);
      total.out += Number(a[1]);
      total.saves += Number(a[2]);
      total.count++;
    }
    if (!total.count) continue;
    if (total.n >= t[1] && total.out / total.n < 0.01) weak.push(total);
    if (!boardNames.has(b)) continue;
    const g = boards.get(b) ?? {
      id: b,
      name: boardNames.get(b)!,
      n: 0,
      out: 0,
      saves: 0,
      count: 0,
    };
    g.n += total.n;
    g.out += total.out;
    g.saves += total.saves;
    g.count++;
    boards.set(b, g);
  }
  const best = [...boards.values()].sort(
    (a, b) => b.out - a.out || b.saves - a.saves || b.n - a.n,
  );
  const lines = !pins.length
    ? ["无可用 Pin 快照，暂不判断商品覆盖。"]
    : [
        "已发布且未匹配 Pin 的商品 " +
          missing.length +
          " 款，未关联 Pin " +
          pins.filter((e) => !e.pid).length +
          " 条。先核对链接，再制作内容。",
        ...diy
          .slice(0, 3)
          .map(
            (p) =>
              "DIY · " +
              p.title +
              (/charms?/i.test(p.title)
                ? " — 拍摄挂件连接细节与成品，核实扣件类型。"
                : /stickers?/i.test(p.title)
                  ? " — 展示字母排版、贴附过程与完成效果，核实适用表面。"
                  : " — 拍摄布面字母排版与成品对比，按实际背胶类型展示操作。"),
          ),
        ...weak
          .sort((a, b) => b.n - a.n)
          .slice(0, 3)
          .map(
            (x) =>
              x.name +
              " · " +
              x.n +
              " 曝光 / " +
              x.out +
              " 站外点击，复核商品链接并测试展示成品的封面。",
          ),
        ...best
          .slice(0, 3)
          .map(
            (x) =>
              "画板 " +
              x.name +
              " · " +
              x.count +
              " 个有数据的 Pin，" +
              x.n +
              " 曝光 / " +
              x.out +
              " 站外点击 / " +
              x.saves +
              " 收藏",
          ),
        ...(best[0]?.out
          ? [
              "本周优先在 " +
                best[0].name +
                " 测试一条相关 DIY 内容，7 天后复核站外点击率。",
            ]
          : ["站外点击证据不足，暂不据此扩大投放。"]),
      ];
  return { lines, missing, diy, weak, best };
}
export type CopySource = {
  title: string;
  description: string | null;
  seo_title: string | null;
  seo_description: string | null;
  alt: string | null;
};
export function drafts(p: CopySource) {
  const clean = (s: string) => s.replace(/\s+/g, " ").trim();
  const title = clean(p.title)
    .replace(/\s+[|–—]\s+/g, " – ")
    .replace(/(\d)(cm|mm|inch)\b/gi, "$1 $2");
  const desc = clean(p.description || "");
  const short = desc.match(/^.{12,145}?[.!?](?=\s|$)/)?.[0];
  const first = title.split(/\s+(?:–|\|)\s+/)[0];
  const sections = desc.split(/(?<=[.!?])\s+(?=[A-Z])/);
  const body = sections
    .map((s, i) => (i && i % 2 === 0 ? "\n\n" + s : s))
    .join(" ")
    .replace(/ +\n/g, "\n");
  const candidate = title.includes(" – ") ? title.replace(" – ", ", ") : title;
  const meta =
    short && short.length >= 50
      ? short
      : "Explore " +
        title +
        " at LetLetter. View product details and available options before ordering.";
  const rows = [
    ["Product Title", p.title, candidate],
    [
      "SEO Title",
      p.seo_title,
      first.length <= 48 ? first + " | LetLetter" : first,
    ],
    ["Meta Description", p.seo_description, meta],
    [
      "Product Description",
      p.description,
      desc
        ? body
        : title +
          "\n\nReview the product details and select your preferred option before ordering.",
    ],
    ["Image Alt Text", p.alt, title],
  ];
  return rows.map(([field, before, after]) => ({
    field: field!,
    before,
    after: after!,
    changed: !!after && after !== before,
  }));
}
