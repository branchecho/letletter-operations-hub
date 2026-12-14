// Run only against an isolated in-memory engine. No credentials or network.
import { PGlite } from "@electric-sql/pglite";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
const db = new PGlite();
const sql = (name) => readFileSync("docs/v1.1/" + name + ".sql", "utf8");
const id = randomUUID(),
  other = randomUUID();
try {
  await db.exec(`create role anon;create role authenticated;create schema auth;
create table auth.users(id uuid primary key);
insert into auth.users values ('${id}'),('${other}');
create function auth.uid() returns uuid language sql as $$select current_setting('test.uid')::uuid$$;
create function auth.jwt() returns jsonb language sql as $$select current_setting('test.jwt')::jsonb$$;
grant usage on schema auth to authenticated;
set test.uid='${id}';set test.jwt='{"is_anonymous":false}';`);
  await db.exec(sql("02-access"));
  await db.exec(sql("03-authorize").replace(/<[^>]+>/, id));
  const result = (await db.query(sql("04-verify"))).rows;
  assert.equal(result.length, 2);
  for (const r of result) {
    assert.ok(r.rls && r.forced && r.select_rule);
    assert.equal(r.read_uid, r.rolname === "authenticated");
    assert.equal(r.read_enabled, r.read_uid);
    assert.ok(
      !r.read_time &&
        !r.can_insert &&
        !r.can_update &&
        !r.can_delete &&
        !r.can_truncate,
    );
  }
  const denied = (statement) =>
    assert.rejects(db.query(statement), { code: "42501" });
  const read = "select user_id,enabled from public.ll_access";
  await db.exec("set role anon");
  await denied(read);
  await db.exec("reset role;set role authenticated");
  assert.equal((await db.query(read)).rows[0].user_id, id);
  await denied("select * from public.ll_access");
  await db.exec(`set test.jwt='{"is_anonymous":true}'`);
  assert.equal((await db.query(read)).rows.length, 0);
  await db.exec(
    `set test.jwt='{"is_anonymous":false}';set test.uid='${other}'`,
  );
  assert.equal((await db.query(read)).rows.length, 0);
  await denied(
    `insert into public.ll_access(user_id,enabled) values ('${other}',true)`,
  );
  await denied("update public.ll_access set enabled=true");
  await denied("delete from public.ll_access");
  await db.exec(
    `reset role;update public.ll_access set enabled=false;set role authenticated;set test.uid='${id}'`,
  );
  assert.equal((await db.query(read)).rows.length, 0);
  console.log(
    "Local PostgreSQL: scripts 02-04, grants, RLS, anon, enabled, denied, disabled, writes OK",
  );
} finally {
  await db.close();
}
