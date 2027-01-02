"""Merchant API v1 — list and report calls only."""
def read(api, account, start, end):
    base = "accounts/" + account
    info = api("accounts/v1/" + base)
    yield "account", end, {"name":info.get("accountName"),"id":account}
    links = {}
    for p in api.pages("products/v1/"+base+"/products", "products"):
        attrs = p.get("productAttributes", {})
        status = p.get("productStatus", {})
        links.setdefault(p["offerId"],set()).add(attrs.get("link"))
        yield "products",end,dict(id=p["name"],offer=p["offerId"],url=attrs.get("link"),
            price=attrs.get("price"),salePrice=attrs.get("salePrice"),imageLink=attrs.get("imageLink"),
            feedLabel=p.get("feedLabel"),language=p.get("contentLanguage"),
            customLabels=[attrs.get(f"customLabel{i}") for i in range(5)],
            title=attrs.get("title"),destinations=status.get("destinationStatuses",[]),
            issues=status.get("itemLevelIssues",[]))
    detail = list(organic(api, base, start, end, links))
    # This series is for reconciliation only. Never add it to the product totals.
    yield from reconcile(api, base, start, end, detail)
    yield from detail


def organic(api, base, start, end, links):
    query = ("SELECT date, marketing_method, offer_id, customer_country_code, impressions, clicks, click_through_rate "
             "FROM product_performance_view WHERE marketing_method = 'ORGANIC' "
             f"AND date BETWEEN '{start}' AND '{end}'")
    for row in api.pages("reports/v1/"+base+"/reports:search","results",{"query":query}):
        v = row["productPerformanceView"]
        if v.get("marketingMethod") != "ORGANIC":
            raise ValueError("UNEXPECTED_MARKETING_METHOD")
        d = v["date"]
        urls = links.get(v.get("offerId"),set())
        impressions, clicks = v.get("impressions"), v.get("clicks")
        ctr = None
        if impressions is not None and int(impressions) > 0 and clicks is not None:
            ctr = int(clicks) / int(impressions)
        yield "free","{year:04d}-{month:02d}-{day:02d}".format(**d),dict(
            offer=v.get("offerId"),country=v.get("customerCountryCode"),
            url=next(iter(urls)) if len(urls)==1 else None,
            impressions=impressions,clicks=clicks,ctr=ctr)


def reconcile(api, base, start, end, detail):
    from datetime import date, timedelta
    query = ("SELECT date, marketing_method, impressions, clicks FROM product_performance_view "
             f"WHERE marketing_method = 'ORGANIC' AND date BETWEEN '{start}' AND '{end}'")
    grouped = {}
    for row in api.pages("reports/v1/"+base+"/reports:search","results",{"query":query}):
        v = row["productPerformanceView"]
        if v.get("marketingMethod") != "ORGANIC":
            raise ValueError("UNEXPECTED_MARKETING_METHOD")
        key = "{year:04d}-{month:02d}-{day:02d}".format(**v["date"])
        grouped.setdefault(key, []).append(v)
    def total(rows, field):
        if rows and all(str(r.get(field)).isdigit() for r in rows):
            return sum(int(r[field]) for r in rows)
        return None
    day = date.fromisoformat(start)
    while day <= date.fromisoformat(end):
        key = day.isoformat()
        parts = [v for _, d, v in detail if d == key]
        summary = grouped.get(key, [])
        a,b,c,d = (total(rows,k) for rows in (summary,parts) for k in ("impressions","clicks"))
        status = ("两端均无记录" if not summary and not parts else "无汇总" if not summary
                  else "无商品明细" if not parts else "字段不足" if None in (a,b,c,d)
                  else "有点击无曝光" if (not a and b) or (not c and d)
                  else "汇总与明细不符" if (a,b)!=(c,d) else "一致")
        yield "organic_check", key, dict(result=status, totalImpressions=a, totalClicks=b,
                                          detailImpressions=c, detailClicks=d)
        day += timedelta(days=1)
