import {PGlite} from "@electric-sql/pglite"
import {readFileSync} from "node:fs"
import assert from "node:assert/strict"
const db=new PGlite()
try{
 await db.exec("create role anon;create role authenticated;create role service_role;create role ll_pinterest;create role ll_search;")
 await db.exec(readFileSync("supabase/migrations/202612170002_pinterest_auth.sql","utf8"))
 for(const role of ["anon","authenticated","service_role","ll_search"]){
   await db.exec("set role "+role)
   await assert.rejects(db.exec("select * from ll_private.ll_pinterest_auth"))
   await db.exec("reset role")
 }
 await db.exec("set role ll_pinterest")
 const seed="insert into ll_private.ll_pinterest_auth(ciphertext) values(repeat('a',120))"
 await db.exec(seed)
 await assert.rejects(db.exec(seed))
 await db.exec("select ciphertext from ll_private.ll_pinterest_auth where singleton for update")
 await db.exec("update ll_private.ll_pinterest_auth set ciphertext=repeat('b',120),updated_at=now() where singleton")
 await assert.rejects(db.exec("delete from ll_private.ll_pinterest_auth"))
 console.log("Private Pinterest role, rotation and isolation OK")
}finally{await db.close()}
