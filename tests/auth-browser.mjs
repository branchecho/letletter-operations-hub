import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
export async function authChecks(page, root, catalog=false) {
  let channelReady=false, layout=false, catalogReads=0, channelReads=0
  const yesterday=new Date(Date.now()-16*3600000).toISOString().slice(0,10)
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
    if(catalog && api.startsWith("ll_")){
      if(api==="ll_catalog")catalogReads++
      if(api==="ll_channel_data")channelReads++
      if(channelReady&&api==="ll_channel_runs")return reply(["merchant","search","analytics"].map(source=>({source,status:"success",started:yesterday,finished:layout?yesterday+"T09:00:00Z":yesterday+"T08:00:00Z",until_day:yesterday,records:2})))
      if(channelReady&&api==="ll_channel_data")return reply([
        ...(layout?[112,153,129,198,161,185].flatMap((impressions,i)=>{
          const day = new Date(Date.parse(yesterday)-(6-i)*86400000).toISOString().slice(0,10)
          return [{report:"daily",source:"search",day,payload:{impressions,clicks:i+1}},
                  {report:"daily",source:"analytics",day,payload:{sessions:[29,32,43,25,39,41][i],ecommercePurchases:0,purchaseRevenue:0,currency:"USD"}}]
        }):[]),
        ...["daily","page"].map(report=>({report,source:"search",day:yesterday,payload:{clicks:0,impressions:130,url:"https://letletter.com/products/sample"}})),
        {report:"free",source:"merchant",day:yesterday,payload:{clicks:3,impressions:111}},
        {report:"daily",source:"analytics",day:yesterday,payload:{sessions:48,ecommercePurchases:0,purchaseRevenue:0,currency:"USD"}},
      ])
      if(api==="ll_optimization_rules")return reply({version:1,weekly_target:10,settings:{fields:{},tolerance_cm:0.1}})
      if(api==="ll_publish_rules"){
        assert.equal(req.postDataJSON().expected,1)
        assert.deepEqual(req.postDataJSON().rules["fixture.sample"].types,["Patches"])
        return reply(2)
      }
      if(api==="ll_fields"){
        if(req.method()==="PATCH"){
          assert.deepEqual(req.postDataJSON(),{draft:{types:["Patches"],enabled:true,required:false,weight:0}})
          return reply({key:"sample"})
        }
        return reply([{namespace:"fixture",key:"sample",definition:{name:"Sample",type:"boolean",validations:[]},total:2,filled:1,examples:[false],checked_at:"2026-01-01",unresolved:0,draft:{}}])
      }
      assert.equal(req.method(),"GET")
      if(api==="ll_products")return reply({title:"Test Patch",description:"Test product description.",seo_title:null,seo_description:null,collections:[]})
      if(api==="ll_product_variants")return reply([{id:"gid://shopify/ProductVariant/2",product_id:"gid://shopify/Product/1",title:"A",sku:"LL-QA",price:0,currency:"USD",inventory_quantity:0}])
      if(layout && api==="ll_sync_logs") return reply([{status:"success",finished_at:new Date().toISOString()}])
      if(api==="ll_catalog"){
        const check={code:"custom.letter_height",status:"字段值不规范",current:{value:0,unit:"cm"},reason:"高度应为正数",fix:"核实字母高度",points:3}
        return reply([{id:"gid://shopify/Product/1",title:"Test Patch",sku:"LL-QA",score:layout?97:0,...(layout?{published_at:"2025-01-01"}:{}),status:"ACTIVE",issues:[check],checks:[check],version:1,inventory_alerts:[]}])
      }
      return reply([])
    }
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
  await page.waitForSelector(catalog?".ll-core":".cards");
  if(catalog){
    await page.getByText("尚未连接",{exact:true}).first().waitFor()
    assert.equal(await page.locator(".ll-core a").count(),4)
    channelReady=true
    await page.goto(root+"#/3/2")
    await page.getByText(/核对标题与搜索意图/).first().waitFor({timeout:7000})
    await page.goto(root+"#/0/0")
    await page.locator(".ll-values").getByText("130",{exact:true}).waitFor({timeout:7000})
    assert.deepEqual(await page.locator(".ll-values b").allInnerTexts(),["130","0","0.00%","111","3","—","48","—","0","USD 0"])
    const dashboard=await page.locator(".ll-core").elementHandle()
    await page.waitForTimeout(250)
    const initial=[catalogReads,channelReads]
    const accessCount=reads
    await page.getByLabel("趋势指标").selectOption({label:"自然点击"})
    await page.evaluate(()=>document.dispatchEvent(new Event("visibilitychange")))
    await page.waitForTimeout(400)
    assert.ok(reads>accessCount)
    assert.ok(await dashboard.evaluate(node=>node.isConnected))
    assert.equal(await page.getByLabel("趋势指标").inputValue(),"clicks")
    assert.deepEqual([catalogReads,channelReads],initial)
    await page.reload()
    await page.locator(".ll-values").getByText("130",{exact:true}).waitFor()
    assert.deepEqual([catalogReads,channelReads],initial)
    await page.getByRole("button",{name:"刷新",exact:true}).click()
    await page.locator(".ll-values").getByText("130",{exact:true}).waitFor()
    assert.deepEqual([catalogReads,channelReads],initial.map(n=>n+1))
    await page.waitForTimeout(300)
    mode="denied"
    await page.evaluate(()=>document.dispatchEvent(new Event("visibilitychange")))
    await page.getByText("未获授权",{exact:true}).waitFor({timeout:6000})
    assert.equal(await page.locator(".ll-core").count(),0)
    assert.equal(await page.evaluate(()=>Object.keys(sessionStorage).some(k=>k.startsWith("ll-report-"))),false)
    mode="ok"
    await page.reload()
    await page.locator(".ll-values").getByText("130",{exact:true}).waitFor()
    console.log("Silent permission check, reload cache, forced refresh and access revocation passed")
    layout=true
    await page.reload()
    await page.getByText(/7\/7天 · 空白/).first().waitFor({timeout:12000})
    for(const [width,height] of [[1280,800],[1440,900],[1920,1080],[390,844]]){
      await page.setViewportSize({width,height})
      await page.locator(".recharts-line-dot").first().waitFor({timeout:7000})
      assert.equal(await page.locator(".ll-core").evaluate(e=>getComputedStyle(e).gridTemplateColumns.split(" ").length),width>=1280?4:2)
      assert.equal(await page.locator(".ll-channels").evaluate(e=>getComputedStyle(e).gridTemplateColumns.split(" ").length),width>=1280?2:1)
      await page.evaluate(()=>new Promise(resolve=>setTimeout(resolve,350)))
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1))
      if(process.env.LL_SHOTS){
        await page.locator("main > header em").evaluate(e=>e.textContent="布局测试 · 测试数据")
        await page.screenshot({path:process.env.LL_SHOTS+"/overview-"+width+".png",fullPage:true})
      }
    }
    await page.setViewportSize({width:1440,height:900})
    await page.locator(".ll-recs > details > summary").first().click({timeout:5000})
    await page.getByText("查看原文及英文草稿").first().click()
    await page.locator(".ll-plan summary").filter({hasText:"SEO Title"}).first().click()
    await page.getByText("Test Patch | LetLetter",{exact:true}).first().waitFor({timeout:5000})
    await page.getByText("曝光观察门槛",{exact:false}).first().click()
    await page.locator('input[name=n0]').fill("15")
    await page.locator(".ll-plan form button").click()
    await page.getByText(/15 \/ 50 \/ 100/).first().waitFor({timeout:5000})
    console.log("Recommendation drafts and configurable observation bands OK")
    layout=false
    await page.reload()
    await page.getByLabel("趋势指标").selectOption({label:"自然点击"})
    await page.locator(".recharts-line-dot").first().waitFor({timeout:7000})
    await page.getByText(/1\/7天 · 空白/).first().waitFor({timeout:7000})
    await page.getByText("尚未连接",{exact:true}).first().waitFor()
    await page.goto(root+"#/6/0")
    await page.getByText(/自然点击 0/).first().waitFor({timeout:7000})
    const [file] = await Promise.all([page.waitForEvent("download"),page.getByText("导出近七天 Markdown").click()])
    const chunks=[]
    for await(const chunk of await file.createReadStream()) chunks.push(chunk)
    const content=Buffer.concat(chunks).toString("utf8")
    assert.match(content,/商品关联与优先复核/)
    assert.match(content,/Pinterest · 尚未连接/)
    assert.doesNotMatch(content,/access_token|refresh_token|client_secret/)
    console.log("Trend gaps, zero values and weekly download OK")
    channelReady=false
    await page.goto(root+"#/1/2")
    await page.getByText("尚无发布满 14 天的在售商品或严重异常").waitFor()
  }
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
    root==="http://127.0.0.1:5173/" ? root+"?recovery=1" :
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
  if(catalog){
    await page.locator("p").filter({hasText:/LL-QA/}).waitFor({timeout:5000})
    assert.equal(await page.locator(".tabs,.cards").count(),0)
    console.log("Authenticated catalog fixture OK")
    await page.getByText("0 cm",{exact:true}).waitFor()
    await page.getByText("变体及库存（1）",{exact:true}).click()
    await page.getByText("USD",{exact:true}).waitFor()
    await page.goto(root+"#/8/0")
    await page.getByText("核实字母高度").waitFor()
    await page.getByText("商品详情",{exact:true}).click()
    await page.getByText("Shopify 编辑 ↗").waitFor()
    await page.goto(root+"#/7/5")
    await page.getByText("50.00%").waitFor()
    await page.getByText("详情与规则").click()
    await page.getByLabel("Patches").check()
    await page.getByLabel("参与检测").check()
    await page.getByText("保存草稿").click()
    await page.getByText("草稿已保存，未计分").waitFor()
    await page.getByText("载入草稿").click()
    await page.getByText("保存为新规则版本").click()
    await page.getByText("已保存新版本，下次同步生效").waitFor()
    console.log("Metafield coverage and draft OK")
    return
  }
  await page.waitForSelector(".tabs");
  await page.goto(root + "#/0/0");
  console.log(
    "Auth contract OK: guarded routes, wrong password, denial, failure, local logout, expiry, PKCE, deep link",
  );
}
