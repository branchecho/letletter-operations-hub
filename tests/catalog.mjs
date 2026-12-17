import { PGlite } from "@electric-sql/pglite";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const db = new PGlite();
try {
  await db.exec(`create role anon; create role authenticated; create schema auth;create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql as $$select current_setting('test.uid')::uuid$$;
create function auth.jwt() returns jsonb language sql as $$select '{"is_anonymous":false}'::jsonb$$;
grant usage on schema auth to authenticated;
set test.uid='00000000-0000-4000-8000-000000000001';insert into auth.users values(auth.uid());`);
  for (const p of ["v1.1/02-access", "v1.2/migration.DRAFT", "v1.2/catalog","v1.2/metafields"])
    await db.exec(readFileSync("docs/" + p + ".sql", "utf8"));
  await db.exec(
    "insert into ll_access(user_id,enabled) values(auth.uid(),true);set role ll_sync",
  );
  await db.exec(`insert into ll_fields(namespace,key,definition,total,filled,examples,unresolved,entries)
    values ('custom','test','{}',1,0,'[]',0,'{}');set role authenticated;
    update ll_fields set draft='{"weight":2}'`);
  assert.equal((await db.query("select draft from ll_fields")).rows[0].draft.weight,2);
  await assert.rejects(db.query("select entries from ll_fields"));
  await assert.rejects(db.query("update ll_fields set filled=1"));
  const publish="select ll_publish_rules(1,settings->'fields',0.2,10) from ll_optimization_rules where active";
  assert.equal((await db.query(publish)).rows[0].ll_publish_rules,2);
  await assert.rejects(db.query(publish));
  await db.exec("set role ll_sync");
  await db.exec("reset role")
  await db.exec(readFileSync("docs/unified/01-shopify.sql","utf8"))
  assert.equal((await db.query("select settings from ll_optimization_rules where active")).rows[0].settings.min_age_days,14)
  await db.exec("set role authenticated")
  await db.query("select ll_publish_rules(3,settings->'fields',0.1,10,21) from ll_optimization_rules where active")
  await db.exec("reset role;set role ll_sync")
  const sample = {
    id: "p",
    title: "Patch",
    handle: "patch",
    tags: [],
    status: "ACTIVE",
    publishedAt: "2020-01-01",
    updatedAt: "2026-01-01",
    collections: [],
    variants: [{ id: "v", sku: "LL-A", price: "12.5" }],
    media: [{ id: "i", image: { url: "https://cdn.shopify.com/test" } }],
    metafields: [{ namespace: "custom", key: "height", value: "10" }],
  };
  const put = (p) =>
    db.query("select ll_ingest($1::jsonb)", [JSON.stringify(p)]);
  await put({...sample,publishedAt:new Date(Date.now()-86400000).toISOString()});
  await put({...sample,publishedAt:new Date(Date.now()-86400000).toISOString()});
  await put({ ...sample, updatedAt: "2025-01-01", title: "old" });
  await db.exec(`insert into ll_sync_logs(run_key,shop_domain,kind,status) values('1','test','full','running');
insert into ll_product_health select 'p',id,1,45,'[{"code":"images"}]','[]','fp',now() from ll_sync_logs;
select ll_finish(id) from ll_sync_logs;select ll_finish(id) from ll_sync_logs;`);
  const rows = async (sql) => (await db.query(sql)).rows;
  assert.equal((await rows("select * from ll_product_variants")).length, 1);
  assert.equal(
    (await rows("select * from ll_optimization_tasks"))[0].baseline.title,
    "Patch",
  );
  await db.exec("reset role;set role authenticated");
  await assert.rejects(db.exec("update ll_products set title=null"), {
    code: "42501",
  });
  await assert.rejects(db.exec("select ll_ingest('{}')"), { code: "42501" });
  await db.exec(
    "update ll_optimization_tasks set state='review';reset role;set role ll_sync",
  );
  await put({ ...sample, title: "Improved", media: [] });
  await db.exec("select ll_finish(id) from ll_sync_logs");
  assert.equal(
    (await rows("select * from ll_product_images where removed_at is null"))
      .length,
    0,
  );
  assert.equal(
    (await rows("select * from ll_optimization_history"))[0].after_data.title,
    "Improved",
  );
  await db.exec(`update ll_optimization_tasks set state='done',week_start=week_start-7;
    select ll_finish(id) from ll_sync_logs`);
  assert.equal((await rows("select * from ll_optimization_tasks")).length,1);
  await db.exec(`insert into ll_sync_logs(run_key,shop_domain,kind,status) values('subset','test','full','running');
    insert into ll_product_health select 'p',id,2,100,'[]','[]','fixed',now() from ll_sync_logs where run_key='subset';
    select ll_finish(id) from ll_sync_logs where run_key='subset'`);
  assert.equal((await rows("select * from ll_optimization_tasks")).length,1);
  await db.exec(`insert into ll_sync_logs(run_key,shop_domain,kind,status) values('2','test','full','running');
    insert into ll_product_health select 'p',id,2,44,'[{"code":"seo_title"}]','[]','new',now() from ll_sync_logs where run_key='2';
    update ll_products set published_at=null;
    select ll_finish(id) from ll_sync_logs where run_key='2'`);
  assert.equal((await rows("select * from ll_optimization_tasks")).length,1);
  await db.exec("update ll_products set published_at='2020-01-01';select ll_finish(id) from ll_sync_logs where run_key='2'");
  assert.equal((await rows("select * from ll_optimization_tasks")).length,2);
  await db.exec("reset role;set test.uid='00000000-0000-4000-8000-000000000099'")
  const checks=await db.exec(readFileSync("docs/v1.2/03-denied.sql","utf8"))
  assert.deepEqual(Object.values(checks.find(r=>r.rows?.length)?.rows[0]),[true,true,true,true])
  await db.exec("reset role;set role authenticated;set test.uid='00000000-0000-4000-8000-000000000002'");
  await assert.rejects(db.query("select ll_publish_rules(2,'{}',0,10)"));
  for (const { tablename } of await rows(
    "select tablename from pg_tables where schemaname='public' and tablename like 'll_%' and tablename<>'ll_access'",
  )) {
    assert.equal((await rows("select "+(tablename==="ll_fields"?"key":"*")+" from " + tablename)).length, 0);
  }
  await db.exec("reset role;set role anon");
  await assert.rejects(db.exec("select * from ll_products"), { code: "42501" });
  console.log(
    "Catalog isolation, ingest, stale update, weekly selection, snapshots OK",
  );
} finally {
  await db.close();
}
