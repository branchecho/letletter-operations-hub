import { createClient } from "npm:@supabase/supabase-js@2";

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

    const access = await client
      .from("ll_access")
      .select("user_id,enabled")
      .eq("user_id", user.id)
      .eq("enabled", true)
      .maybeSingle();
    if (access.error || access.data?.user_id !== user.id)
      return reply("需要工作台访问权限");
    const { cursor = null } = await req.json();
    if (cursor !== null && (typeof cursor !== "string" || cursor.length > 2048))
      return reply("分页参数无效");
    const client_id = Deno.env.get("LL_LABEL_CLIENT_ID"),
      client_secret = Deno.env.get("LL_LABEL_CLIENT_SECRET");
    if (!client_id || !client_secret)
      return reply(
        "尚未配置 Shopify 应用，请在 Supabase 设置 LL_LABEL_CLIENT_ID 和 LL_LABEL_CLIENT_SECRET",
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
    if (
      !access_token ||
      !scope
        ?.split(",")
        .some((v: string) =>
          ["read_products", "write_products"].includes(v.trim()),
        )
    )
      return reply("应用缺少商品读取权限");

    const query = `query Labels($cursor:String){
 productVariants(first:100,after:$cursor,sortKey:ID){
 pageInfo{endCursor hasNextPage}
 nodes{id title sku product{id title status featuredMedia{preview{image{url(transform:{maxWidth:96})}}}} metafield(namespace:"mm-google-shopping",key:"custom_label_0"){value}}
 }}`;
    for (let attempt = 0; attempt < 5; attempt++) {
      const r = await fetch(shop + "api/2026-10/graphql.json", {
        method: "POST",
        redirect: "error",
        headers: {
          "Content-Type": "application/json",
          "X-Shopify-Access-Token": access_token,
        },
        body: JSON.stringify({ query, variables: { cursor } }),
      });
      const b = r.status === 429 ? null : await r.json();
      if (
        r.status === 429 ||
        b?.errors?.[0]?.extensions?.code === "THROTTLED"
      ) {
        await new Promise((resolve) =>
          setTimeout(resolve, 1500 * (attempt + 1)),
        );
        continue;
      }
      if (!r.ok || b.errors?.length || !b.data?.productVariants) throw Error();
      const { nodes, pageInfo } = b.data.productVariants;
      if (pageInfo.hasNextPage && !pageInfo.endCursor) throw Error();
      return Response.json(
        {
          ok: true,
          nodes,
          cursor: pageInfo.hasNextPage ? pageInfo.endCursor : null,
        },
        { headers },
      );
    }
    return reply("Shopify 请求繁忙，请稍后刷新");
  } catch {
    return reply("Shopify 商品读取失败，请刷新重试");
  }
});
