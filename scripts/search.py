"""Search Console web results. Separate site totals from truncated dimension tables."""
from urllib.parse import quote


def read(api, site, start, end):
    root="webmasters/v3/sites/"+quote(site,safe="")
    yield "site",end,api(root)
    for s in api(root+"/sitemaps").get("sitemap",[]):
        yield "sitemaps",end,{k:s.get(k) for k in ("path","lastSubmitted","lastDownloaded","errors","warnings","isPending")}
    for dim in ("","page","query","country","device","queryPage"):
        offset=0
        while True:
            dims=["query","page"] if dim=="queryPage" else ([dim] if dim else [])
            body=dict(startDate=start,endDate=end,dimensions=["date"]+dims,
                      type="web",dataState="final",rowLimit=25000,startRow=offset)
            rows=api(root+"/searchAnalytics/query",body).get("rows",[])
            for r in rows:
                keys=r["keys"]
                r={k:v for k,v in r.items() if k!="keys"}
                for name,value in zip(dims,keys[1:],strict=True):
                    r["url" if name=="page" else name]=value
                yield dim or "daily",keys[0],r
            if len(rows)<25000:
                break
            offset+=len(rows)
    for url in api.samples[:10]:
        try:
            result=api("v1/urlInspection/index:inspect",dict(siteUrl=site,inspectionUrl=url))
            status=result["inspectionResult"]["indexStatusResult"]
            yield "inspection",end,dict(url=url,verdict=status.get("verdict"),
                coverage=status.get("coverageState"),lastCrawl=status.get("lastCrawlTime"))
        except (KeyError,RuntimeError):
            yield "inspection",end,dict(url=url,verdict="抽查读取失败")

