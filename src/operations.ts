import { labels, platforms, type products, series } from "./model";
export type Product = (typeof products)[number] & { value: number };
export type Flags = Record<string, { state: string; time: string }>;
export const stamp = new Date();
export const missing = "暂无数据";
export function delta(n: number, base?: number) {
  return !base
    ? "无可比基期"
    : (n - base >= 0 ? "+" : "") + (((n - base) * 100) / base).toFixed(1) + "%";
}
export function links(p: Product) {
  return {
    商品: p.name,
    SKU: p.sku,
    Shopify: p.shopifyId || "demo-" + p.id,
    变体: "variant-" + p.sku,
    GMC: "offer-" + p.sku,
    页面: "/products/" + p.sku.toLowerCase(),
    Pin: "pin-" + p.id,
    健康度: p.value,
  };
}
export function sources(settings: Record<string, string>) {
  return platforms.map((平台, i) => {
    const status =
      settings[平台] ||
      ["模拟正常", "模拟正常", "模拟正常", "模拟正常", "未连接"][i];
    const bad = status === "模拟异常",
      off = status === "未连接";
    return {
      平台,
      状态: off ? "未连接" : bad ? "同步失败" : "模拟正常",
      最后成功同步: off
        ? "—"
        : (settings[平台 + "成功"] ??
          new Date(
            +stamp - (i + 1) * 900000 - (bad ? 86400000 : 0),
          ).toLocaleString("zh-CN")),
      同步结果: off
        ? "待接入"
        : bad
          ? "失败"
          : status === "暂无数据"
            ? missing
            : "成功",
      失败原因: bad ? "模拟请求超时" : "—",
    };
  });
}
export function detect(
  list: Product[],
  settings: Record<string, string>,
  flags: Flags,
) {
  const issues = list.flatMap((p) =>
    p.checks.flatMap((ok, i) =>
      ok
        ? []
        : [
            {
              ID: "P" + p.id + "-" + i,
              来源: "Shopify",
              影响范围: p.sku,
              类型: labels[i],
              描述: p.name + " 未通过" + labels[i] + "检查",
              建议: "在 Shopify 核对并完善" + labels[i],
              优先级: p.value < 65 ? "高" : p.value < 80 ? "中" : "低",
            },
          ],
    ),
  );
  for (const s of sources(settings))
    if (s.状态 === "同步失败")
      issues.unshift({
        ID: "S" + platforms.indexOf(s.平台),
        来源: s.平台,
        影响范围: "整个数据源",
        类型: "同步失败",
        描述: s.失败原因,
        建议: "检查连接配置并重试同步",
        优先级: "高",
      });
  return issues
    .map((x) => ({
      ...x,
      检测时间: stamp.toLocaleString("zh-CN"),
      状态: flags[x.ID]?.state || "待处理",
      完成时间: flags[x.ID]?.state === "已完成" ? flags[x.ID].time : "—",
    }))
    .sort((a, b) => "高中低".indexOf(a.优先级) - "高中低".indexOf(b.优先级));
}
export function daily(days: number) {
  return series(days).map((d, i) => {
    const orders = 18 + ((180 - days + i) % 17);
    return {
      日期: d.date,
      会话: d.访问量,
      搜索点击: d.搜索点击,
      搜索曝光: d.搜索点击 * 24,
      免费点击: Math.round(d.访问量 * 0.13),
      免费曝光: d.访问量 * 6,
      加购: orders * 4,
      订单: orders,
      销售额: orders * 49,
    };
  });
}
export function safeCell(v: string | number) {
  return typeof v === "string" && /^[\s]*[=+@-]/.test(v) ? "'" + v : v;
}
export const windows = [7, 14, 30].flatMap((n) =>
  ["前", "后"].map((k) => ({
    区间: "优化" + k + n + "天",
    GMC点击: missing,
    GSC点击: missing,
    GA4会话: missing,
    订单: missing,
  })),
);
