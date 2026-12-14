"""Server-only sync. Caller supplies a dedicated PostgreSQL account."""
import json
import os
from datetime import datetime, timezone
from .catalog import collect
from .health import assess
from .classification import evidence
from .metafields import discover, save
from .shopify_check import connect, DOMAIN, require, Failure


def sync(db, query_factory=None):
    db.execute("set role ll_sync")
    db.execute("set search_path=pg_catalog,public")
    require(db.execute("select pg_try_advisory_lock(7312051)").fetchone()[0], "BUSY")
    until = datetime.now(timezone.utc)
    since, full = db.execute("""select max(watermark),max(watermark) filter(where kind='full')
        from public.ll_sync_logs where status='success'""").fetchone()
    if not full or (until-full).days>=7 or os.getenv("FULL_SYNC")=="true":
        since=None
    key=os.environ["GITHUB_RUN_ID"]+"-"+os.environ["GITHUB_RUN_ATTEMPT"]
    batch=db.execute("""insert into public.ll_sync_logs(run_key,shop_domain,kind,status)
        values(%s,%s,%s,'running') returning id""",(key,DOMAIN,'delta' if since else 'full')).fetchone()[0]
    try:
        version,cfg=db.execute("select version,settings from public.ll_optimization_rules where active").fetchone()
        query=query_factory() if query_factory else connect(require_objects=True)
        scanned={}
        inventory=discover(query,scanned)
        rows={}
        keys={k.split(".",1)[1] for k in cfg["fields"] if k.startswith("custom.")}
        for item in collect(query,since,until,keys):
            require(item["id"] not in rows,"DUPLICATE_PRODUCT")
            rows[item["id"]]=item
        totals=query("""query Census { productsCount(limit:null){count precision}
            productVariantsCount(limit:null){count precision} }""",{})
        require(all(totals[k]["precision"]=="EXACT" for k in ("productsCount","productVariantsCount"))
                and len(scanned)==totals["productsCount"]["count"],"CENSUS_MISMATCH")
        # A missing ID alone cannot confirm deletion. Check again outside the transaction.
        retired=[]
        for pid, in db.execute("select id from public.ll_products where removed_at is null").fetchall():
            if pid not in scanned:
                result=query('query Check($id:ID!){product(id:$id){id}}',{'id':pid})
                require(result["product"] is None,"CHANGED_DURING_READ")
                retired.append(pid)
        with db.transaction():
            save(db,inventory)
            require(db.execute("""select count(*)=5 and bool_and(unresolved=0)
                from public.ll_fields where active and namespace='custom'
                and key in ('letter_size','letter_height','letter_type','letter_style','backing_type')""").fetchone()[0],"REFERENCES")
            for item in rows.values():
                db.execute("select public.ll_ingest(%s::jsonb)",(json.dumps(item),))
            for pid in retired:
                db.execute("update public.ll_products set removed_at=now() where id=%s",(pid,))
                for table in ("ll_product_variants","ll_product_images","ll_product_metafields"):
                    db.execute("update public."+table+" set removed_at=now() where product_id=%s and removed_at is null",(pid,))
            count=db.execute("select count(*)::int from public.ll_product_variants where removed_at is null").fetchone()[0]
            require(count==totals["productVariantsCount"]["count"],"VARIANT_COUNT_MISMATCH")
            catalog=db.execute("select id,snapshot from public.ll_products where removed_at is null").fetchall()
            require({pid:p["updatedAt"] for pid,p in catalog}==scanned,"CHANGED_DURING_READ")
            dup={r[0] for r in db.execute("""select upper(trim(v.sku)) from public.ll_product_variants v
                join public.ll_products p on p.id=v.product_id where p.removed_at is null and v.removed_at is null
                group by 1 having count(*)>1""")}
            for pid,p in catalog:
                p["field_values"]=evidence(inventory,pid,cfg["fields"],scanned.get(pid)==p["updatedAt"])
                h=assess(p,cfg,dup)
                db.execute("""insert into public.ll_product_health(product_id,run_id,version,score,issues,inventory_alerts,fingerprint,checks)
                    values(%s,%s,%s,%s,%s::jsonb,%s::jsonb,%s,%s::jsonb)""",
                    (pid,batch,version,h['score'],json.dumps(h['issues']),json.dumps(h['inventory_alerts']),h['fingerprint'],json.dumps(h['checks'])))
            db.execute("select public.ll_finish(%s)",(batch,))
            db.execute("""update public.ll_sync_logs set status='success',finished_at=now(),watermark=%s,
                total=%s,succeeded=%s,failed=0 where id=%s""",(until,len(rows),len(rows),batch))
    except Exception as exc:
        known={"CENSUS_MISMATCH","VARIANT_COUNT_MISMATCH","CHANGED_DURING_READ","MISSING_READ_METAOBJECTS","ACCESS_DENIED","VERSION_MISMATCH","RETRY_LIMIT"}
        code=str(exc) if isinstance(exc,Failure) and str(exc) in known else ("API_READ_FAILED" if isinstance(exc,Failure) else "SYNC_ABORTED")
        db.execute("""update public.ll_sync_logs set status='failed',finished_at=now(),
            error_code=%s,succeeded=0 where id=%s""",(code,batch))
        raise


if __name__=="__main__":
    stage="CONFIG"
    try:
        import psycopg
        from psycopg.conninfo import conninfo_to_dict
        import re
        if not os.environ.get("LL_SYNC_DATABASE_URL"):
            print("MISSING_URL")
            raise SystemExit(1)
        args=conninfo_to_dict(os.environ["LL_SYNC_DATABASE_URL"].strip())
        require(set(args)<={"host","port","dbname","user","password"} and
                args.get("user")=="ll_collector.yqdmbgfmjzlwvkvxkqev" and
                re.fullmatch(r"aws-\d+-[a-z0-9-]+\.pooler\.supabase\.com",args.get("host","")) and
                args.get("port")=="5432" and args.get("dbname")=="postgres" and args.get("password"),"INVALID_CONNECTION")
        stage="CONNECTION"
        with psycopg.connect(**args,autocommit=True,
                              sslrootcert=os.path.join(os.environ["RUNNER_TEMP"],"supabase.crt"),
                              sslmode="verify-full",connect_timeout=15) as db:
            require(db.info.user.split('.')[0]=='ll_collector','INVALID_ROLE')
            stage="PERMISSIONS"
            db.execute("set role ll_sync")
            require(db.execute("select current_user='ll_sync' and not has_table_privilege(current_user,'public.ll_access','UPDATE')").fetchone()[0],"INVALID_ROLE")
            stage="SHOPIFY"
            transport=connect(require_objects=True)
            stage="CATALOG"
            sync(db,lambda:transport)
        print("VERIFIED")
    except Exception as exc:
        if stage=="CONNECTION":
            if "password authentication failed" in str(exc).lower():
                stage="AUTH_FAILED"
            elif "certificate" in str(exc).lower():
                stage="TLS_FAILED"
        elif stage=="CATALOG" and isinstance(exc,psycopg.Error):
            stage="DATABASE"
        print(stage)
        raise SystemExit(1) from None
