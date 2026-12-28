// Local PostgreSQL runs the actual functions and grants. Never issue test
// invitations or write example discussion posts against a hosted project.
import { readFileSync, readdirSync } from "node:fs";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
export const readers = ["Maya", "José", "Grace", "Ben"].map((displayName, i) => ({
  userId: (i + 1).toString().repeat(8) + "-1111-4111-8111-111111111111",
  displayName, username: ["maya", "jose", "grace", "ben"][i] + "_reads", avatarKey: "initials",
}));

export async function groupFixture() {
  const db = new PGlite();
  const migrations = readdirSync(new URL("../supabase/migrations/", import.meta.url)).filter(name => /_(reading_plan_groups|reading_plan_group_access|plan_prayer_walls|community_prayer_wall|reading_group_capacity)\.sql$/.test(name));
  let schema = read("supabase/schema.sql");
  assert.equal(migrations.length, 5);
  for (const migration of migrations) assert.ok(schema.includes(read("supabase/migrations/" + migration)));
  // Exclude unrelated vector search and Cloud-only scheduler & publication setup.
  schema = schema.replace(/do \$\$[\s\S]*?\$\$;/g, block =>
    /pg_publication_tables|Protected scheduler configuration missing/.test(block) ? "" : block);
  schema = schema.slice(0, schema.indexOf("create extension if not exists vector")) +
    schema.slice(schema.indexOf("create table if not exists public.bsb_push_subscriptions"));
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create schema realtime; create schema extensions;
    create table auth.users(id uuid primary key, email text, created_at timestamptz, last_sign_in_at timestamptz, email_confirmed_at timestamptz);
    create table auth.identities(user_id uuid, provider text);
    create table auth.sessions(id uuid, user_id uuid, aal text, factor_id uuid, not_after timestamptz);
    create table auth.mfa_factors(id uuid, user_id uuid, status text, factor_type text);
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    grant usage on schema auth to authenticated;
    create table realtime.messages(topic text, extension text, private boolean);
    alter table realtime.messages enable row level security;
    create function realtime.topic() returns text language sql stable as $$select current_setting('realtime.topic',true)$$;
    ${schema}
  `);
  for (const { userId, username, displayName } of readers) {
    await db.query("insert into auth.users(id) values ($1)", [userId]);
    await db.query("insert into public.bsb_social_consents(user_id,terms_version) values($1,'2026-10-10')", [userId]);
    await db.query("insert into public.bsb_profiles(user_id,username,display_name,is_discoverable) values($1,$2,$3,false)", [userId, username, displayName]);
  }
  await db.query("insert into public.bsb_friendships(requester_id,addressee_id,status,responded_at) values($1,$2,'accepted',now())",
    readers.slice(0,2).map(person => person.userId));
  const asUser = (actor, sql, params = []) => db.transaction(async tx => {
    await tx.query("select set_config('request.jwt.claim.sub',$1,true)", [actor]);
    await tx.exec("set local role authenticated");
    return (await tx.query(sql, params)).rows;
  });
  const rpc = async (actor, op, props = {}) => (await asUser(actor, "select public.bsb_read_together($1::jsonb) result",
    [JSON.stringify({ actor, op, ...props })]))[0].result;
  const community = async (actor, op, props = {}) => (await asUser(actor, "select public.bsb_community_wall($1::jsonb) result",
    [JSON.stringify({ actor, op, ...props })]))[0].result;
  return { db, rpc, asUser, community };
}
