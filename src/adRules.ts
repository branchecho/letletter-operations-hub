export const groups = [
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
