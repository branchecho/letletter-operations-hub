import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
export async function authChecks(page, root) {
  const user = {
    id: randomUUID(),
    email: "fixture@example.invalid",
    is_anonymous: false,
    role: "authenticated",
    app_metadata: {},
    user_metadata: {},
  };
  let mode = "bad",
    reads = 0,
    localLogout = false,
    resetTarget = "",
    updated = false;
  const session = () => ({
    access_token: randomUUID(),
    refresh_token: randomUUID(),
    expires_in: 3600,
    token_type: "bearer",
    user,
  });
  await page.route("**/*", async (route) => {
    const req = route.request(),
      u = new URL(req.url());
    if (u.origin === new URL(root).origin) return route.continue();
    assert.equal(u.host, "yqdmbgfmjzlwvkvxkqev.supabase.co");
    const reply = (json, status = 200) => route.fulfill({ json, status });
    if (req.method() === "OPTIONS") return reply({});
    if (u.pathname === "/rest/v1/ll_access") {
      reads++;
      assert.equal(req.method(), "GET");
      assert.equal(u.searchParams.get("user_id"), "eq." + user.id);
      assert.equal(u.searchParams.get("select"), "user_id,enabled");
      if (mode === "failure") return route.abort();
      return reply(
        mode === "denied" ? [] : [{ user_id: user.id, enabled: true }],
      );
    }
    const api = u.pathname.split("/").pop();
    if (api === "token") {
      if (mode === "bad")
        return reply(
          { error: "invalid_grant", error_description: "invalid credentials" },
          400,
        );
      if (u.searchParams.get("grant_type") === "refresh_token")
        return reply(
          { code: "refresh_token_not_found", message: "expired" },
          400,
        );
      return reply(session());
    }
    if (api === "user") {
      if (req.method() === "PUT") updated = true;
      return reply(user);
    }
    if (api === "logout") {
      localLogout = u.searchParams.get("scope") === "local";
      return reply({});
    }
    if (api === "recover") {
      resetTarget = u.searchParams.get("redirect_to");
      return reply({});
    }
    throw new Error("Unexpected endpoint " + u.pathname);
  });
  const btn = (name) => page.getByRole("button", { name, exact: true }).click();
  async function login() {
    await page.fill("input[type=email]", user.email);
    await page.fill("[name=password]", randomUUID());
    await btn("登录");
  }
  await page.goto(root);
  await page.waitForSelector("input[type=email]");
  assert.equal(await page.locator("main").count(), 0);
  await page.evaluate(() => {
    localStorage.setItem("wp-v2-auth", "sentinel");
    localStorage.setItem("loggedIn", "true");
  });
  await page.goto(root + "#/1/0/1/0");
  await page.reload();
  await page.waitForSelector("input[type=email]");
  assert.equal(reads, 0);
  await btn("显示密码");
  assert.equal(
    await page.locator("[name=password]").getAttribute("type"),
    "text",
  );
  await btn("隐藏密码");
  await login();
  await page.getByText(/登录失败/).waitFor();
  assert.equal(reads, 0);
  mode = "denied";
  await login();
  await page.getByText("未获授权").waitFor();
  assert.equal(await page.locator("main").count(), 0);
  await btn("退出登录");
  await page.waitForSelector("input[type=email]");
  assert.ok(localLogout);
  assert.equal(
    await page.evaluate(() => localStorage.getItem("wp-v2-auth")),
    "sentinel",
  );
  mode = "failure";
  await login();
  await page.getByText("连接异常").waitFor();
  assert.equal(await page.locator("main").count(), 0);
  mode = "ok";
  await btn("重新验证");
  await page.waitForSelector(".cards");
  await page.evaluate(() => {
    const k = "ll-v1-auth",
      s = JSON.parse(localStorage.getItem(k));
    s.expires_at = 1;
    localStorage.setItem(k, JSON.stringify(s));
  });
  await page.reload();
  await page.waitForSelector("input[type=email]");
  await btn("忘记密码？");
  await page.fill("input[type=email]", user.email);
  await btn("发送重置邮件");
  await page.waitForSelector("[name=password]");
  assert.equal(
    resetTarget,
    "https://branchecho.github.io/letletter-operations-hub/?recovery=1",
  );
  await page.goto(root + "?recovery=1&code=fixture");
  await page.waitForSelector("[name=confirm]");
  assert.equal(await page.locator("main").count(), 0);
  const pw = randomUUID();
  await page.fill("[name=password]", pw);
  await page.fill("[name=confirm]", pw);
  await btn("保存新密码");
  await page.waitForSelector("input[type=email]");
  assert.ok(updated);
  await page.goto(root + "#/1/0/1/0");
  await login();
  await page.waitForSelector(".tabs");
  await page.goto(root + "#/0/0");
  console.log(
    "Auth contract OK: guarded routes, wrong password, denial, failure, local logout, expiry, PKCE, deep link",
  );
}
