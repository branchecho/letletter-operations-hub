import { chromium } from "playwright-core";
import { preview } from "vite";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const server = await preview({
  base: "/letletter-operations-hub/",
  preview: { host: "127.0.0.1", port: 4178 },
});
let browser;
try {
  browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("response", (r) => {
    if (r.status() >= 400) errors.push(r.url());
  });
  page.setDefaultTimeout(5000);
  await page.goto(process.env.HUB_URL || server.resolvedUrls.local[0]);
  const login = () => page.locator(".login button").click();
  await login();
  await page.waitForSelector(".cards");
  for (const width of [1280, 1440, 1920, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForFunction(
      () => document.documentElement.scrollWidth === innerWidth,
    );
    const result = await page.evaluate(() => [
      getComputedStyle(
        document.querySelector(".cards"),
      ).gridTemplateColumns.split(" ").length,
      document.querySelector(".cards section").offsetHeight,
      document.documentElement.scrollWidth,
    ]);
    console.log(width, result);
    assert.deepEqual(result, [width < 850 ? 2 : 4, 110, width]);
  }
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.click(".toggle");
  assert.equal(await page.locator("aside").evaluate((x) => x.offsetWidth), 68);
  await page.click(".toggle");
  let count = 0;
  for (const [i, n] of [1, 4, 4, 4, 3, 4, 1, 5, 1].entries())
    for (let j = 0; j < n; j++) {
      const hash = "#/" + i + "/" + j;
      await page.evaluate((h) => (location.hash = h), hash);
      await page.waitForSelector('nav .on[href="' + hash + '"]');
      await page.waitForSelector("main section");
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth),
        1280,
        hash,
      );
      count++;
    }
  await page.locator("td button").first().click();
  await page.locator(".overlay button").first().click();
  await page.evaluate(() => (location.hash = "#/1/0/1/0"));
  await page.waitForSelector(".tabs");
  for (const a of await page.locator(".tabs a").all()) {
    await a.click();
    await page.waitForSelector(".tabs .on");
  }
  await page.reload();
  await login();
  await page.waitForSelector(".tabs");
  for (const f of ["Excel", "CSV", "JSON"]) {
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByText(f, { exact: true }).click(),
    ]);
    const buf = await readFile(await download.path());
    assert.ok(buf.length > 100);
    if (f === "Excel") assert.equal(buf.slice(0, 2).toString(), "PK");
  }
  console.log(count, "routes, 7 tabs, reload and downloads", errors);
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  server.httpServer.closeAllConnections();
  server.httpServer.close();
}
