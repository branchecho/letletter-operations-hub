import {PGlite} from "@electric-sql/pglite"
import {readFileSync} from "node:fs"
import {createInterface} from "node:readline"
const db=new PGlite()
try{
await db.exec(`create role anon;create role authenticated;create schema auth;
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql as $$select null::uuid$$;
create function auth.jwt() returns jsonb language sql as $$select '{}'::jsonb$$;`)
for(const name of ["v1.1/02-access","v1.2/migration.DRAFT","v1.2/catalog","v1.2/metafields"])
 await db.exec(readFileSync("docs/"+name+".sql","utf8"))
for await(const line of createInterface({input:process.stdin})){
 const [query,params]=JSON.parse(line)
 let i=0
 try{
 const result=await db.query(query.replaceAll("%s",()=>"$"+(++i)),params,{rowMode:"array"})
 console.log(JSON.stringify(result.rows))
 }catch(e){console.log(JSON.stringify({error:e.message}))}
}
}finally{await db.close()}
