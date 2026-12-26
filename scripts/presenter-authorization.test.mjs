import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const migration = read("supabase/migrations/20261226220420_fix_presenter_authorization.sql");
assert.ok(read("supabase/schema.sql").includes(migration));
const owner = "11111111-1111-4111-8111-111111111111";
const other = "22222222-2222-4222-8222-222222222222";
const db = new PGlite();
try {
  // Supabase checks read and write access on join using the requested topic.
  await db.exec(`
    create role authenticated;
    create role anon;
    create schema auth;
    create schema realtime;
    create function auth.uid() returns uuid language sql stable as
      $$select current_setting('test.uid', true)::uuid$$;
    create function realtime.topic() returns text language sql stable as
      $$select current_setting('realtime.topic', true)$$;
    create table realtime.messages (topic text, extension text, private boolean default false);
    alter table realtime.messages enable row level security;
    grant usage on schema realtime, auth to authenticated, anon;
    grant select, insert on realtime.messages to authenticated, anon;
    ${migration}
    set role authenticated;
    set test.uid = '${owner}';
    set realtime.topic = 'bsb-presentation:${owner}';
  `);
  const write = (extension = "broadcast", topic = "bsb-presentation:" + owner) =>
    db.query("insert into realtime.messages (extension, topic) values ($1, $2)", [extension, topic]);
  const count = async () => (await db.query("select * from realtime.messages")).rows.length;
  await write();
  assert.equal(await count(), 1);
  await assert.rejects(write("presence"), { code: "42501" });
  await assert.rejects(write("broadcast", "bsb-presentation:" + other), { code: "42501" });
  for (const topic of ["bsb-presentation:" + other, "bsb-game-room:" + owner, "bsb-presentation:" + owner + ":fake"]) {
    await db.exec(`set realtime.topic = '${topic}'`);
    assert.equal(await count(), 0);
    await assert.rejects(write("broadcast", topic), { code: "42501" });
  }
  await db.exec(`set realtime.topic = 'bsb-presentation:${owner}'; set role anon`);
  assert.equal(await count(), 0);
  await assert.rejects(write(), { code: "42501" });
  console.log("Private presentation broadcasts allow only the owning account.");
} finally {
  await db.close();
}
