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
            title=attrs.get("title"),destinations=status.get("destinationStatuses",[]),
            issues=status.get("itemLevelIssues",[]))
    yield from organic(api, base, start, end, links)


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

