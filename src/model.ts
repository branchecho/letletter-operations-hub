export const menu: Record<string, string[]> = {
  运营总览: [],
  商品运营: ["全站商品", "商品健康度", "老商品优化清单", "优化历史"],
  "Merchant Center": ["商品状态", "商品异常", "免费展示分析", "商品表现"],
  "Search Console": ["搜索表现", "关键词分析", "页面分析", "索引检查"],
  "Google Analytics": ["流量分析", "用户行为", "转化分析"],
  Pinterest: ["Pin 管理", "Board 管理", "商品关联", "数据分析"],
  每周运营报告: [],
  系统设置: [
    "API 连接管理",
    "数据同步设置",
    "商品评分规则",
    "SKU 规则",
    "运行日志",
    "Shopify 元字段管理",
  ],
  异常与优化机会: [],
  "Google Ads": [],
};
export const platforms = [
  "Shopify",
  "Google Merchant Center",
  "Google Search Console",
  "Google Analytics",
  "Pinterest",
];
export const labels = [
  "商品标题",
  "SEO 信息",
  "商品描述及 GEO",
  "商品图片",
  "SKU 及变体",
  "Metafields",
  "Collection",
  "购买信息",
];
export const defaults = [15, 15, 20, 15, 10, 10, 5, 10];
export const products = Array.from({ length: 48 }, (_, i) => ({
  id: i + 1,
  name:
    [
      "Custom Letter Necklace",
      "Birthstone Ring",
      "Initial Bracelet",
      "Engraved Pendant",
      "Monogram Earrings",
      "Name Necklace",
    ][i % 6] +
    " · " +
    ["Gold", "Silver", "Rose Gold", "Pearl"][Math.floor(i / 6) % 4] +
    (i >= 24 ? " II" : ""),
  sku: "LL-" + (1024 + i),
  age: i < 3 ? i : 24 + i * 9,
  active: i % 7 !== 5,
  checks: defaults.map((_, j) => (i * 7 + j * 3 + i * j) % 13 > 2),
  shopifyId: "",
}));
export type Task = {
  id: number;
  priority: string;
  status: string;
  note: string;
  before: number;
  after: number;
  time: string;
  eventId?: string;
  snapshot?: {
    区间: string;
    GMC点击: string;
    GSC点击: string;
    GA4会话: string;
    订单: string;
  }[];
};
export function score(p: (typeof products)[number], weights: number[]) {
  return weights.reduce((n, w, i) => n + (p.checks[i] ? w : 0), 0);
}
export function series(days: number) {
  return Array.from({ length: days }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() + i - days + 1);
    const n = 90 - days + i;
    return {
      date: d.getMonth() + 1 + "/" + d.getDate(),
      访问量: Math.round(
        920 + n * 9 + 255 * Math.sin(n * 0.81) + 120 * Math.cos(n * 2),
      ),
      搜索点击: Math.round(320 + n * 5 + 128 * Math.sin(n * 0.81 - 1)),
      订单: 18 + (n % 17),
    };
  });
}
