import { createClient } from "npm:@supabase/supabase-js@2";
import { classify, validLabel } from "../../../src/adRules.ts";
const headers = {
  "Access-Control-Allow-Origin": "https://branchecho.github.io",
  "Access-Control-Allow-Headers":
    "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
};
const reply = (message: string, ok = false) =>
  Response.json({ ok, message }, { headers });
const shop = "https://qhazc0-sn.myshopify.com/admin/";
const query = `query($ids:[ID!]!){ nodes(ids:$ids){ ... on ProductVariant { id product{id status} metafield(namespace:"mm-google-shopping",key:"custom_label_0"){value compareDigest} } } }`;
const mutation = `mutation($fields:[MetafieldsSetInput!]!){metafieldsSet(metafields:$fields){userErrors{code}}}`;
type Entry = { offer: string; label: string; previous: string | null };
type Variant = {
  id: string;
  product: { id: string; status: string };
  metafield?: { value: string; compareDigest: string };
};
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers });
  if (req.method !== "POST") return new Response(null, { status: 405 });
  try {
    const authorization = req.headers.get("Authorization") || "";
    if (!authorization.startsWith("Bearer ")) return reply("请重新登录");
    const client = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      {
        global: { headers: { Authorization: authorization } },
        auth: { persistSession: false, autoRefreshToken: false },
      },
    );
    const {
      data: { user },
      error,
    } = await client.auth.getUser(authorization.slice(7));
    if (error || !user || user.is_anonymous) return reply("请重新登录");
    const { items, version, action } = (await req.json()) as {
      action?: string;
      items: Entry[];
      version: string;
    };
    const inspect = action === "inspect";
    if (action !== undefined && !inspect) return reply("无效操作");
    if (
      !Array.isArray(items) ||
      !items.length ||
      items.length > (inspect ? 50 : 25) ||
      new Set(items.map((x) => x.offer)).size !== items.length ||
      items.some(
        (x) =>
          !/^shopify_ZZ_\d+_\d+$/.test(x.offer) ||
          (!inspect && (typeof x.label !== "string" || !validLabel(x.label))),
      )
    )
      return reply("请选择 1–25 个有效变体");
    const load = async () =>
      (
        await client
          .from("ll_ads_plans")
          .select("version,plan")
          .eq("user_id", user.id)
          .eq("version", version)
          .single()
      ).data;
    const saved = await load();
    if (!saved) return reply("云端分组已更新或没有权限，请重新读取");
    const source = () =>
      client
        .from("ll_channel_data")
        .select("day,payload")
        .eq("source", "merchant")
        .eq("report", "products");
    const last = await source()
      .order("day", { ascending: false })
      .limit(1)
      .single();
    if (!last.data) return reply("未读取到商品快照");
    const offers = await source()
      .eq("day", last.data.day)
      .in(
        "payload->>offer",
        items.map((x) => x.offer),
      );
    if (
      !offers.data ||
      items.some((x) => {
        const p = offers.data.find((r) => r.payload.offer === x.offer)?.payload;
        return (
          !p ||
          !p.id?.startsWith("accounts/5920916704/") ||
          p.feedLabel !== "USD_106338910515" ||
          p.language !== "en" ||
          (!inspect &&
            (p.customLabels?.length !== 5 ||
              p.customLabels[0] !== x.previous ||
              (saved.plan.rules[x.offer] || classify(p)) !== x.label))
        );
      })
    )
      return reply("商品或标签已变化，请刷新快照和云端分组");
    const client_id = Deno.env.get("LL_LABEL_CLIENT_ID"),
      client_secret = Deno.env.get("LL_LABEL_CLIENT_SECRET");
    if (!client_id || !client_secret)
      return reply(
        "尚未配置 Shopify 写入应用，请在 Supabase 设置 LL_LABEL_CLIENT_ID 和 LL_LABEL_CLIENT_SECRET",
      );
    const token = await fetch(shop + "oauth/access_token", {
      method: "POST",
      redirect: "error",
      body: new URLSearchParams({
        grant_type: "client_credentials",
        client_id,
        client_secret,
      }),
    });
    if (!token.ok) return reply("Shopify 应用授权失败，请核对安装和凭据");
    const { access_token, scope } = await token.json();
    if (!access_token || !scope?.split(",").includes("write_products"))
      return reply("应用缺少 write_products 权限");
    async function gql(query: string, variables: unknown) {
      const r = await fetch(shop + "api/2026-10/graphql.json", {
        method: "POST",
        redirect: "error",
        headers: {
          "Content-Type": "application/json",
          "X-Shopify-Access-Token": access_token,
        },
        body: JSON.stringify({ query, variables }),
      });
      if (!r.ok) throw Error();
      const b = await r.json();
      if (b.errors?.length || !b.data) throw Error();
      return b.data;
    }
    const ids = items.map(
      (x) => "gid://shopify/ProductVariant/" + x.offer.split("_")[3],
    );
    const read = async (): Promise<Variant[]> =>
      (await gql(query, { ids })).nodes;
    const nodes = await read();
    if (inspect) {
      const states = items.map((x, i) => {
        const v = nodes[i];
        const exists =
          v?.id === ids[i] &&
          v.product.id === "gid://shopify/Product/" + x.offer.split("_")[2];
        return {
          offer: x.offer,
          active: exists && v.product.status === "ACTIVE",
          value: exists ? (v.metafield?.value ?? null) : null,
        };
      });
      return Response.json({ ok: true, states }, { headers });
    }
    const fields = [];
    for (const [i, x] of items.entries()) {
      const v = nodes[i];
      if (
        v?.id !== ids[i] ||
        v.product.status !== "ACTIVE" ||
        v.product.id !== "gid://shopify/Product/" + x.offer.split("_")[2]
      )
        return reply("存在下架或不匹配的商品，整批未提交");
      if (v.metafield?.value === x.label) continue;
      if ((v.metafield?.value ?? null) !== x.previous)
        return reply(
          "Shopify 的标签与 Google 快照不一致，请等待刷新后再操作。整批未写入",
        );
      fields.push({
        ownerId: v.id,
        namespace: "mm-google-shopping",
        key: "custom_label_0",
        value: x.label,
        compareDigest: v.metafield?.compareDigest ?? null,
      });
    }
    if (fields.length) {
      if (!(await load())) return reply("分组已变化，请重新读取");
      const result = await gql(mutation, { fields });
      if (result.metafieldsSet.userErrors.length)
        return reply("Shopify 拒绝本批写入，请检查字段权限或标签是否已变化");
    }
    const checked = await read();
    if (
      items.some(
        (x, i) =>
          checked[i]?.id !== ids[i] || checked[i]?.metafield?.value !== x.label,
      )
    )
      return reply("回读未全部匹配，请重新核验");
    return reply(
      `Shopify 已核验 ${items.length} 个变体，写入 ${fields.length} 个。Google 标签以之后的 Merchant Center 快照为准。`,
      true,
    );
  } catch {
    return reply("同步未能确认，请稍后重试。已匹配的标签会自动跳过。");
  }
});
