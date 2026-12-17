// Local operator tool. Pass a public storefront URL, never an admin URL.
import { chromium } from "playwright-core";
const links = process.argv.slice(2).map((raw) => {
  const u = new URL(raw);
  if (
    u.origin !== "https://letletter.com" ||
    u.username ||
    u.password ||
    !/^[/]products[/][a-z0-9-]+$/.test(u.pathname) ||
    !/^\?variant=\d+$/.test(u.search) ||
    u.hash
  )
    throw new Error(
      "Expected a public LetLetter product URL with one numeric variant",
    );
  return u;
});
if (!links.length) throw new Error("Missing variant URL");
const browser = await chromium.launch({ channel: "chrome" });
try {
  for (const link of links) {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 900 },
      serviceWorkers: "block",
    });
    try {
      await page.route("**/*", (route) => {
        const req = route.request(),
          u = new URL(req.url());
        return req.method() === "GET" &&
          u.protocol === "https:" &&
          ["letletter.com", "www.letletter.com", "cdn.shopify.com"].includes(
            u.hostname,
          )
          ? route.continue()
          : route.abort();
      });
      const res = await page.goto(link.href, {
        waitUntil: "domcontentloaded",
        timeout: 35000,
      });
      if (!res.ok()) throw new Error("HTTP");
      await page.waitForTimeout(1800);
      const result = await page.evaluate((variant) => {
        const ld = [];
        function visit(o) {
          if (!o || typeof o !== "object") return;
          if (
            o["@type"] === "Offer" &&
            o.url &&
            new URL(o.url, location.href).searchParams.get("variant") ===
              variant
          )
            ld.push([o.price, o.priceCurrency]);
          Object.values(o).forEach(visit);
        }
        for (const el of document.querySelectorAll(
          'script[type="application/ld+json"]',
        )) {
          try {
            visit(JSON.parse(el.textContent));
          } catch {
            continue;
          }
        }
        const prices = [
          ...document.querySelectorAll(
            'main [class*="price"],main [data-product-price]',
          ),
        ]
          .filter((e) => {
            const r = e.getBoundingClientRect();
            return (
              r.width &&
              r.height &&
              r.y >= 0 &&
              r.bottom <= innerHeight &&
              e.checkVisibility({
                checkOpacity: true,
                checkVisibilityCSS: true,
              })
            );
          })
          .flatMap(
            (e) => e.innerText?.match(/(?:USD|[$])\s*\d+(?:[.]\d+)?/g) ?? [],
          );
        return {
          variant,
          parameterRetained:
            new URL(location.href).searchParams.get("variant") === variant,
          visible: [...new Set(prices)],
          ld,
          og:
            document.querySelector('meta[property="og:price:amount"]')
              ?.content ?? null,
          currency:
            document.querySelector('meta[property="og:price:currency"]')
              ?.content ?? null,
        };
      }, link.searchParams.get("variant"));
      console.log(
        JSON.stringify({ observed: new Date().toISOString(), ...result }),
      );
    } catch {
      console.error("Incomplete storefront observation");
      process.exitCode = 1;
    } finally {
      await page.close();
    }
  }
} finally {
  await browser.close();
}
