import {PGlite} from '@electric-sql/pglite'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const sql=p=>readFileSync("docs/"+p+".sql","utf8")
const db=new PGlite()
try{
 await db.exec(`create role anon; create role authenticated; create schema auth;
 create table auth.users(id uuid primary key);
 create function auth.uid() returns uuid language sql as $$select current_setting('test.uid')::uuid$$;
 create function auth.jwt() returns jsonb language sql as $$select '{"is_anonymous":false}'::jsonb$$;
 grant usage on schema auth to authenticated;
 create table public.wp_access(dummy int);
 create table public.wp_workspaces(dummy int);
 set test.uid='00000000-0000-4000-8000-000000000001';insert into auth.users values(auth.uid());`)
 await db.exec(sql("v1.1/02-access"))
 await db.exec("insert into ll_access(user_id,enabled) values(auth.uid(),true)")
 await db.exec(sql("v1.2/01-v12-install"))
 const check=await db.exec(sql("v1.2/02-verify"))
 assert.deepEqual(Object.values(check[1].rows[0]).slice(0,6),Array(6).fill(true))
 await db.exec(sql("unified/01-shopify"))
 await db.exec(sql("unified/02-channels"))
 await db.exec("insert into ll_channel_data(source,day,report,payload) values('analytics',current_date,'daily','{}')")
 await db.exec(sql("unified/03-quarantine"))
 assert.equal((await db.query("select * from ll_channel_data where source='quarantine_analytics_initial'")).rows.length,1)
 await db.exec("set role ll_merchant;insert into ll_channel_data(source,day,report,payload) values('merchant',current_date,'daily','{}')")
 await assert.rejects(db.query("insert into ll_channel_data(source,day,report,payload) values('search',current_date,'daily','{}')"))
 await db.exec("reset role;set role ll_search")
 assert.equal((await db.query("select * from ll_channel_data")).rows.length,0)
 await assert.rejects(db.query("select * from ll_products"))
 await db.exec("reset role;set role ll_collector")
 await assert.rejects(db.query("select * from ll_products"))
 assert.equal((await db.query("select pg_has_role(current_user,'ll_sync','MEMBER') as member")).rows[0].member,true)
 await db.exec("reset role;set role ll_sync")
 await db.query("select * from ll_products")
 for(const t of ["ll_access","wp_access","wp_workspaces"]) await assert.rejects(db.query("select * from "+t))
 await db.exec("reset role;set role anon")
 for(const t of ["ll_catalog","ll_products","ll_fields","ll_sync_logs"])await assert.rejects(db.query("select * from "+t))
 await db.exec("reset role;set role authenticated")
 assert.equal((await db.query("select * from ll_optimization_rules")).rows.length,2)
 assert.equal((await db.query("select settings->>'min_age_days' as days from ll_optimization_rules where active")).rows[0].days,"14")
 assert.equal((await db.query("select * from ll_channel_data")).rows.length,1)
 await db.exec("set test.uid='00000000-0000-4000-8000-000000000002'")
 assert.equal((await db.query("select * from ll_optimization_rules")).rows.length,0)
 assert.equal((await db.query("select * from ll_channel_data")).rows.length,0)
 console.log("Installation, NOINHERIT, planner isolation, anon, enabled and denied OK")
}catch(e){console.error(e.code,e.message.slice(0,125));process.exitCode=1}finally{await db.close()}

