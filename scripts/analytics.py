"""GA4 aggregate reports. Keep user, item and event scopes separate."""
HOSTS = ("letletter.com", "www.letletter.com")


def verify_site(api, resource, end):
    result = api("v1beta/properties/"+resource+":runReport", dict(
        dateRanges=[dict(startDate="90daysAgo",endDate=end)],
        dimensions=[dict(name="hostName")],metrics=[dict(name="screenPageViews")],
        limit="1000"))
    if not any(row["dimensionValues"][0]["value"].lower() in HOSTS
               and int(row["metricValues"][0]["value"]) > 0 for row in result.get("rows",[])):
        raise ValueError("SITE_NOT_VERIFIED")


def read(api, resource, start, end):
    verify_site(api,resource,end)
    traffic="totalUsers sessions screenPageViews engagedSessions engagementRate"
    reports={"":traffic+" ecommercePurchases purchaseRevenue","country":traffic,
        "deviceCategory":traffic,"landingPage":traffic,"pagePath":"screenPageViews",
        "sessionSourceMedium":traffic,"eventName":"eventCount",
        "itemId":"itemsViewed itemsAddedToCart itemsCheckedOut itemsPurchased itemRevenue"}
    for dim,metrics in reports.items():
        dims=["date"]+([dim] if dim else [])
        names=metrics.split()
        offset=0
        while True:
            params=dict(dateRanges=[dict(startDate=start,endDate=end)],
                dimensions=[dict(name=k) for k in dims],metrics=[dict(name=k) for k in names],
                orderBys=[dict(dimension=dict(dimensionName=k)) for k in dims],
                offset=str(offset),limit="10000",returnPropertyQuota=True)
            site=dict(filter=dict(fieldName="hostName",inListFilter=dict(values=list(HOSTS))))
            params["dimensionFilter"]=site
            if dim=="eventName":
                events=dict(filter=dict(fieldName=dim,inListFilter=dict(
                    values=["view_item","add_to_cart","begin_checkout","purchase"])))
                params["dimensionFilter"]=dict(andGroup=dict(expressions=[site,events]))
            result=api("v1beta/properties/"+resource+":runReport",params)
            rows=result.get("rows",[])
            for row in rows:
                keys=[v["value"] for v in row["dimensionValues"]]
                day=keys[0]
                values=dict(zip(names,[v["value"] for v in row["metricValues"]],strict=True))
                if dim:
                    values[dim]=keys[1]
                meta=result.get("metadata",{})
                values.update(currency=meta.get("currencyCode"),timezone=meta.get("timeZone"),
                    thresholded=meta.get("subjectToThresholding",False))
                yield dim or "daily",day[:4]+"-"+day[4:6]+"-"+day[6:],values
            offset+=len(rows)
            if offset>=result.get("rowCount",0):
                break
            if not rows:
                raise RuntimeError("TRUNCATED")

