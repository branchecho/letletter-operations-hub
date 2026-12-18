"""Read-only HTTP adapters. Atomic replacement of a source's rolling window."""
import http.client
import json
import os
import re
import time
from datetime import datetime, timedelta, timezone
from urllib.parse import urlencode, quote
from . import merchant, search, analytics, pinterest
from .transport import https

SOURCES={"merchant":(merchant,"merchantapi.googleapis.com"),"search":(search,"searchconsole.googleapis.com"),
         "analytics":(analytics,"analyticsdata.googleapis.com"),"pinterest":(pinterest,"api.pinterest.com")}


class API:
    def __init__(self, source, token, samples):
        self.host=SOURCES[source][1]
        self.token=token
        self.samples=samples

    def __call__(self,path,body=None):
        if self.host == SOURCES["pinterest"][1] and (body is not None or not re.fullmatch(
                r"v5/(?:user_account|boards|pins(?:/[0-9]+/analytics)?)(?:\?.*)?",path)):
            raise ValueError("PINTEREST_PATH")
        if self.host == SOURCES["merchant"][1]:
            allowed = (r"(?:accounts/v1/accounts/[0-9]+|products/v1/accounts/[0-9]+/products(?:\?.*)?)"
                       if body is None else r"reports/v1/accounts/[0-9]+/reports:search")
            if not re.fullmatch(allowed,path):
                raise ValueError("MERCHANT_PATH")
        if body is not None and not path.endswith((":search",":runReport","/searchAnalytics/query",":inspect")):
            raise ValueError("NOT_REPORT")
        for attempt in range(5):
            conn=https(self.host,timeout=55)
            delay=2**attempt
            try:
                conn.request("GET" if body is None else "POST","/"+path,None if body is None else json.dumps(body),
                    {"Authorization":"Bearer "+self.token,"Content-Type":"application/json"})
                response=conn.getresponse()
                if response.status==200:
                    return json.load(response)
                if response.status not in (429,500,502,503,504):
                    raise RuntimeError("SOURCE_DENIED")
                retry=response.getheader("Retry-After","")
                if retry.isdigit():
                    delay=max(delay,int(retry))
            except (OSError,http.client.HTTPException):
                pass
            finally:
                conn.close()
            if attempt<4 and delay<=120:
                time.sleep(delay)
            else:
                raise RuntimeError("SOURCE_UNAVAILABLE")

    def pages(self,path,key,body=None):
        seen=set()
        params={"pageSize":250} if key=="products" and path.startswith("products/v1/") else {}
        while True:
            if body is None:
                page=self(path+("?"+urlencode(params) if params else ""))
            else:
                page=self(path,dict(body,**params))
            yield from page.get(key,[])
            name="bookmark" if key=="items" else "pageToken"
            token=page.get("bookmark" if key=="items" else "nextPageToken")
            if not token:
                break
            if token in seen:
                raise RuntimeError("CURSOR")
            seen.add(token)
            params[name]=token


def reporting_end(now):
    return now.astimezone(timezone(timedelta(hours=8))).date()-timedelta(days=1)


def collected_this_morning(db, source, now):
    local = now.astimezone(timezone(timedelta(hours=8)))
    cutoff = local.replace(hour=7,minute=0,second=0,microsecond=0)
    if local < cutoff:
        cutoff -= timedelta(days=1)
    return db.execute(
        "select exists(select 1 from public.ll_channel_runs "
        "where source=%s and status='success' and finished >= %s and until_day >= %s)",
        (source,cutoff,reporting_end(now)),
    ).fetchone()[0]


def run(db,source,resource,api):
    if os.getenv("SCHEDULED_SYNC")=="true" and collected_this_morning(db,source,datetime.now(timezone.utc)):
        return
    last=db.execute("select max(until_day) from public.ll_channel_runs where source=%s and status='success'",(source,)).fetchone()[0]
    end=reporting_end(datetime.now(timezone.utc))
    start=end-timedelta(days=89)
    if last and os.getenv("FULL_SYNC")!="true":
        start=max(start,min(last,end)-timedelta(days=6))
    run_id=db.execute("insert into public.ll_channel_runs(source,until_day,status) values(%s,%s,'running') returning id",(source,end)).fetchone()[0]
    try:
        if api is None:
            api=authorized_api(source,db=db)
        rows=list(SOURCES[source][0].read(api,resource,start.isoformat(),end.isoformat()))
        if any(not start.isoformat()<=d<=end.isoformat() for _,d,_ in rows):
            raise ValueError("DATE")
        with db.transaction():
            db.execute("delete from public.ll_channel_data where source=%s and day between %s and %s",(source,start,end))
            with db.cursor() as cur:
                cur.executemany("insert into public.ll_channel_data(source,day,report,payload) values(%s,%s,%s,%s::jsonb)",
                    [(source,d,k,json.dumps(v)) for k,d,v in rows])
            db.execute("update public.ll_channel_runs set status='success',finished=now(),records=%s where id=%s",(len(rows),run_id))
    except Exception:
        db.execute("update public.ll_channel_runs set status='failed',finished=now() where id=%s",(run_id,))
        raise


def authorized_api(source, *, verify=False, db=None):
    samples=[s for s in os.getenv("INSPECT_URLS","").splitlines() if s.startswith("https://letletter.com/products/")]
    token=os.environ.get("CHANNEL_TOKEN")
    mode=os.getenv("GOOGLE_AUTH_MODE")
    if source=="merchant" and mode!="wif":
        raise ValueError("MERCHANT_WIF_REQUIRED")
    if source=="pinterest":
        from .pinterest_store import access
        token=access(db,json.loads(os.environ["PINTEREST_OAUTH_JSON"]))
    elif mode=="oauth":
        from .google_readonly import refresh
        token=refresh(source,json.loads(os.environ["GOOGLE_OAUTH_JSON"]),require_long_term=verify)
    elif source!="pinterest" and mode!="wif":
        raise ValueError("AUTH_MODE")
    if not token:
        raise ValueError()
    return API(source,token,samples)


def verify_access(source, resource, api):
    day=(datetime.now(timezone.utc).date()-timedelta(days=3)).isoformat()
    if source=="analytics":
        analytics.verify_site(api,resource,"yesterday")
    elif source=="search":
        path="webmasters/v3/sites/"+quote(resource,safe="")
        if api(path).get("permissionLevel") not in ("siteOwner","siteFullUser","siteRestrictedUser"):
            raise ValueError("SITE_ACCESS")
        api(path+"/searchAnalytics/query",dict(startDate=day,endDate=day,rowLimit=1))
    elif source=="merchant":
        base="accounts/"+resource
        if api("accounts/v1/"+base).get("name")!=base:
            raise ValueError("ACCOUNT")
        api("products/v1/"+base+"/products?pageSize=1")
        next(merchant.organic(api,base,day,day,{}),None)
    elif source=="pinterest":
        if not api("v5/user_account").get("username"):
            raise ValueError("ACCOUNT")
        for kind in ("boards","pins"):
            if not isinstance(api("v5/"+kind+"?page_size=1").get("items"),list):
                raise ValueError("ACCESS")
    else:
        raise ValueError("SOURCE")


def main():
    source=os.environ["CHANNEL"]
    resource=os.environ.get("RESOURCE_ID","")
    if source not in SOURCES or (source in ("merchant","analytics") and not resource.isdigit()):
        raise ValueError()
    verify=os.getenv("VERIFY_ONLY")=="true"
    if verify and source!="pinterest":
        verify_access(source,resource,authorized_api(source,verify=True))
        return
    import psycopg
    from psycopg.conninfo import conninfo_to_dict
    args=conninfo_to_dict(os.environ["CHANNEL_DB_URL"])
    if (set(args)!={"host","user","port","dbname","password"} or args["user"]!="ll_"+source+".yqdmbgfmjzlwvkvxkqev"
        or args["port"]!="5432" or args["dbname"]!="postgres"
        or not re.fullmatch(r"aws-\d+-[a-z0-9-]+\.pooler\.supabase\.com",args["host"])):
        raise ValueError()
    with psycopg.connect(**args,autocommit=True,connect_timeout=20,sslmode="verify-full",
        sslrootcert=os.path.join(os.environ["RUNNER_TEMP"],"supabase.crt")) as db:
        if verify:
            verify_access(source,resource,authorized_api(source,verify=True,db=db))
        else:
            run(db,source,resource,None)


if __name__=="__main__":
    try:
        main()
    except Exception:
        raise SystemExit("CHANNEL_FAILED") from None

