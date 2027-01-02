export const groups = [
  "Excluded",
  "Priority",
  "Old English",
  "Stickers",
  "Pearl & Rhinestone",
  "Chenille",
  "Embroidery",
  "Others",
] as const;
export type Group = string;
export const unassigned = "未分组";
export function validLabel(value: string) {
  return (
    /^[\p{L}\p{N}][\p{L}\p{N} &_.()-]{0,99}$/u.test(value) &&
    !["pilot", unassigned, "所有商品", "本次测试"].includes(value.toLowerCase())
  );
}
export function moveGroup(
  rules: Record<string, string>,
  from: string,
  to: string,
) {
  return Object.fromEntries(
    Object.entries(rules).map(([id, value]) => [
      id,
      value === from ? to : value,
    ]),
  );
}
export type Offer = {
  offer: string;
  title: string | null;
  customLabels?: (string | null)[];
};
export const pilot = new Map<string, Group>([
  ["shopify_zz_15502473298227_68065971536179", "Old English"],
  ["shopify_zz_15462739837235_67877604131123", "Priority"],
  ["shopify_zz_15516507996467_68134123471155", "Priority"],
]);
export function classify(p: Offer): Group {
  const fixed = pilot.get(p.offer.toLowerCase());
  if (fixed) return fixed;
  const title = p.title || "";
  if (/old[ -]+english/i.test(title)) return "Old English";
  if (/stickers?/i.test(title)) return "Stickers";
  if (/pearl|rhinestone/i.test(title)) return "Pearl & Rhinestone";
  if (/chenille/i.test(title)) return "Chenille";
  if (/embroider/i.test(title)) return "Embroidery";
  return "Others";
}
export function status(p: Offer, g: Group) {
  if (p.customLabels?.length !== 5) return "未采集";
  const actual = p.customLabels[0];
  return actual === g ? "已匹配" : actual ? "标签冲突" : "Google 未返回值";
}
export function feed(rows: Offer[], group: (row: Offer) => Group) {
  const ids = new Set<string>();
  return (
    [
      "id\tcustom_label_0",
      ...rows.map((row) => {
        const id = row.offer.toLowerCase();
        const g = group(row);
        if (
          !/^shopify_zz_\d+_\d+$/.test(id) ||
          ids.has(id) ||
          !validLabel(g) ||
          status(row, g) === "标签冲突"
        )
          throw Error("存在重复、冲突或无效 ID");
        ids.add(id);
        return row.offer + "\t" + g;
      }),
    ].join("\r\n") + "\r\n"
  );
}

export const productId = (p: Offer) =>
  /^shopify_zz_(\d+)_\d+$/i.exec(p.offer)?.[1] ?? p.offer;
export const single = (p: Offer) => /\/\s*[a-z]\s*$/i.test(p.title ?? "");
export function catalog<T extends Offer>(
  rows: T[],
  rules: Record<string, string>,
  choices: Record<string, string> = {},
) {
  const byProduct = new Map<string, T[]>();
  for (const p of rows) {
    const id = productId(p);
    if (!byProduct.has(id)) byProduct.set(id, []);
    byProduct.get(id)!.push(p);
  }
  const representatives: T[] = [];
  for (const [id, list] of byProduct) {
    function rank(p: T) {
      const g = rules[p.offer] || classify(p);
      return (
        (g === "Priority" ? 100 : 0) +
        (choices[id] === p.offer ? 50 : 0) +
        (rules[p.offer] &&
        g !== unassigned &&
        g !== "Excluded" &&
        g !== "Single Letters"
          ? 20
          : 0) +
        (/full alphabet set/i.test(p.title ?? "") ? 10 : single(p) ? 0 : 1)
      );
    }
    representatives.push(
      list.reduce((a, b) =>
        rank(b) > rank(a) || (rank(b) === rank(a) && b.offer < a.offer) ? b : a,
      ),
    );
  }
  return { byProduct, representatives };
}

export type Live = { offer: string; active: boolean; value: string | null };
export function difference(p: Offer, g: string, state?: Live) {
  if (!state || state.offer !== p.offer) return "未核验";
  if (!state.active) return "不可用";
  if (g === unassigned) return "未分组";
  if (state.value === g) return "已匹配";
  if (p.customLabels?.length !== 5) return "快照不完整";
  if (state.value !== p.customLabels[0]) return "两端不一致";
  return "待写入";
}
