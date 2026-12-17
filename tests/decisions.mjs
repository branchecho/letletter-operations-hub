import {PGlite} from "@electric-sql/pglite"
import {readFileSync} from "node:fs"
import assert from "node:assert/strict"
const db=new PGlite()
try{
await db.exec(`create role anon;create role authenticated;create schema auth;
create function auth.uid() returns uuid language sql as $$select nullif(current_setting('request.test_uid',true),'')::uuid$$;
grant usage on schema auth to authenticated;
create table ll_access(user_id uuid,enabled boolean);
create table ll_products(id text primary key,url text,removed_at timestamptz);
create table ll_links(source text, external_key text,product_id text,primary key(source,external_key));
insert into ll_products values ('1','https://letletter.com/products/test',null);
insert into ll_access values ('00000000-0000-0000-0000-000000000001',true);
grant select on ll_access,ll_products to authenticated;
grant select,insert,update,delete on ll_links to authenticated;`)
await db.exec(readFileSync('supabase/migrations/202612170001_decisions.sql','utf8'))
await db.exec('set role anon')
await assert.rejects(db.query('select * from ll_url_reviews'))
await db.exec('reset role;set role authenticated')
const add="insert into ll_change_events(product_id,changed_on,field_name,old_content,new_content,reason,baseline) values('1',current_date,'title','a','b','seo','{}')"
await assert.rejects(db.exec(add))
await db.exec("set request.test_uid='00000000-0000-0000-0000-000000000001'")
await db.exec(add)
await assert.rejects(db.exec("delete from ll_change_events"))
const review="select ll_review_url('1','search','https://letletter.com/products/old','https://letletter.com/products/test','verified',"
await assert.rejects(db.exec(review.replace("letletter.com/products/old","untrusted.invalid/products/old")+"true)"))
await assert.rejects(db.exec(review.replace("products/test","products/wrong")+"true)"))
await db.exec(review+"true)")
assert.equal((await db.query("select * from ll_links")).rows.length,1)
await db.exec(review+"false)")
assert.equal((await db.query("select * from ll_links")).rows.length,0)
await db.exec("set request.test_uid='00000000-0000-0000-0000-000000000002'")
assert.equal((await db.query("select * from ll_change_events")).rows.length,0)
await assert.rejects(db.exec(review+"true)"))
console.log("Decision RLS and URL mapping verified")
}finally{await db.close()}
