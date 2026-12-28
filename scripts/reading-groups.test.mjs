import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { readers, groupFixture } from "./reading-group-fixture.mjs";

const [a,b,c,d] = readers.map(person => person.userId);
const { db, rpc, asUser } = await groupFixture();
const denied = promise => assert.rejects(promise, { code: "42501" });
try {
  await db.exec("set role anon");
  await denied(db.query("select public.bsb_read_together('{}')"));
  await db.exec("reset role");
  for (const table of ["groups","members","posts","hearts"]) {
    await denied(asUser(a, "select * from private.bsb_plan_" + table));
    await denied(asUser(a, "delete from private.bsb_plan_" + table));
  }
  // Test each protection independently of ordinary grant revocation.
  await db.exec("grant select on private.bsb_plan_groups to authenticated");
  const hidden = await rpc(a,"create",{plan:"peace",text:"Private"});
  assert.deepEqual(await asUser(a,"select * from private.bsb_plan_groups"),[]);
  await rpc(a,"end",hidden);
  await db.exec("revoke select on private.bsb_plan_groups from authenticated");
  await denied(rpc(a, "list", {actor:b}));
  await denied(asUser(a, "select private.bsb_plan_discussion(null,$1,null,0)", [b]));
  await db.query("delete from public.bsb_social_consents where user_id=$1", [d]);
  await denied(rpc(d,"list"));
  await db.query("insert into public.bsb_social_consents(user_id,terms_version) values ($1,'2026-10-10')",[d]);

  // Align server validation with every published plan.
  const read = name => readFileSync(new URL("../assets/" + name, import.meta.url), "utf8");
  const app = read("bible-app.js"), ctx = { window: {} };
  vm.runInNewContext(app.slice(app.indexOf("const bookDefinitions"), app.indexOf("const books =")) + read("reading-plans/catalog.js"), ctx);
  for (const plan of ctx.window.BSBPlanCatalog()) {
    const { id } = await rpc(a,"create",{plan:plan.id,text:"Friends"});
    assert.equal((await db.query("select days from private.bsb_plan_groups where id=$1",[id])).rows[0].days,plan.days.length);
    await rpc(a,"end",{id});
  }
  await assert.rejects(rpc(a,"create",{plan:"unknown",text:"Wrong"}));
  await assert.rejects(rpc(a,"create",{plan:"peace",text:"KILLALL"}),/Community Standards/);
  const {id} = await rpc(a,"create",{plan:"peace",text:"Morning readers",starts:"2026-12-26"});
  const call = (actor,op,extra) => rpc(actor, op, {id,...extra});
  const room = actor => call(actor, "room");
  assert.equal((await room(a)).starts, "2026-12-26");
  assert.equal((await room(a)).capacity,100);
  for (const capacity of [null, 0, 1, 2.5, 101, "10e1"]) {
    await assert.rejects(rpc(a,"create",{plan:"peace",text:"Friends",capacity}),/group size/);
    await assert.rejects(call(a,"resize",{capacity}),/group size/);
  }
  await denied(call(b,"resize",{capacity:10}));
  await denied(room(b));
  await denied(call(b,"join"));
  await denied(call(a,"invite",{target:c}));
  await call(a,"invite",{target:b});
  const invited = (await rpc(b,"list")).groups[0];
  assert.equal(invited.status,"invited");
  assert.ok(!invited.people && !invited.posts && !invited.token);
  await denied(room(b));
  await call(b,"decline");
  await denied(call(b,"join"));
  await call(a,"invite",{target:b});
  await call(b,"join");
  await call(a,"link");
  const old = (await room(a)).token;
  assert.ok(old);
  assert.ok(!(await room(b)).token);
  await call(a,"revoke");
  await denied(call(c,"join",{token:old}));
  await call(a,"link");
  const token = (await room(a)).token;
  assert.equal((await rpc(c,"list",{token})).preview.name, "Morning readers");
  await call(c,"join",{token});
  assert.equal((await room(c)).people.length,3);
  for (const op of ["end","link","revoke","invite","remove"]) await denied(call(c,op,{target:b}));
  await denied(call(a,"leave"));
  await denied(call(d,"publish",{text:"Uninvited",day:1}));
  await assert.rejects(call(a,"publish",{text:"Wrong",day:8}));
  await assert.rejects(call(a,"publish",{text:"   ",day:1}));
  await assert.rejects(call(a,"publish",{text:"x".repeat(6001),day:1}));
  await assert.rejects(call(a,"publish",{text:"Killall!",day:1}),/Community Standards/);
  await call(b,"publish",{text:"My reflection",day:1});
  const post=(await room(a)).posts[0].id;
  const other=await rpc(a,"create",{plan:"peace",text:"Family"});
  assert.equal((await rpc(a,"room",other)).starts,null);
  for (let i=0;i<10;i++) await rpc(a,"publish",{...other,day:1,text:"Day one, reflection " + i});
  await assert.rejects(rpc(a,"publish",{...other,day:1,text:"Too soon"}), /wait a minute/);
  await db.query("update private.bsb_plan_posts set created_at=now()-interval '2 minutes' where group_id=$1",[other.id]);
  await rpc(a,"publish",{...other,day:2,text:"Day two"});
  const firstPage = await rpc(a,"room",other);
  assert.equal(firstPage.posts.length,10);
  assert.equal(firstPage.more,true);
  const nextPage = await rpc(a,"room",{...other,page:1});
  assert.equal(nextPage.posts.length,1);
  assert.equal(nextPage.more,false);
  assert.ok(!firstPage.posts.some(post=>post.id===nextPage.posts[0].id));
  assert.equal((await rpc(a,"room",{...other,day:1})).more,false);
  await denied(rpc(a,"publish",{...other,day:1,text:"Wrong group",post}));
  await denied(call(c,"publish",{text:"Wrong day",day:2,post}));
  await call(c,"publish",{text:"Encouragement",day:1,post});
  await call(c,"heart",{post});
  await call(c,"heart",{post});
  const messages=(await room(c)).posts;
  assert.equal(messages.length,2);
  assert.equal(messages.find(m=>m.id===post).hearts,1);
  assert.ok(messages.find(m=>m.id===post).liked);
  assert.equal((await call(a,"room",{day:2})).posts.length,0);
  await denied(call(c,"delete",{post}));
  await denied(call(d,"heart",{post}));
  await call(c,"unheart",{post});
  assert.equal((await room(a)).posts.find(m=>m.id===post).hearts,0);
  console.log("Plan validation, invitation boundaries, link revocation, schedules, threads and hearts passed.");

  await asUser(c, "insert into public.bsb_social_reports(reporter_id,reported_id,reason,details) values($1,$2,'other','Group post')",[c,b]);
  assert.equal((await db.query("select profile_snapshot->>'username' name from public.bsb_social_reports")).rows[0].name,"jose_reads");
  await asUser(c,"insert into public.bsb_user_blocks(blocker_id,blocked_id) values($1,$2)",[c,b]);
  assert.equal((await room(c)).posts.length,0);
  assert.equal((await room(b)).posts.length,1);
  assert.equal((await room(b)).people.length,2);
  await denied(call(c,"heart",{post}));
  await denied(call(c,"publish",{post,day:1,text:"Blocked"}));
  await call(a,"delete",{post});
  assert.equal((await room(a)).posts.length,0);
  await call(a,"remove",{target:c});
  await denied(room(c));
  await denied(call(c,"join",{token}));
  await call(b,"publish",{text:"Leaving",day:1});
  await call(b,"leave");
  await denied(room(b));
  assert.deepEqual((await room(a)).posts,[]);
  await db.query("update private.bsb_plan_groups set expires_at=now()-interval '1 day' where id=$1",[id]);
  await denied(call(d,"join",{token}));
  assert.equal((await rpc(d,"list",{token})).preview,null);
  await call(a,"invite",{target:b});
  await db.query("update private.bsb_plan_members set changed_at=now()-interval '8 days' where group_id=$1 and user_id=$2",[id,b]);
  await denied(call(b,"join"));
  assert.deepEqual((await rpc(b,"list")).groups, []);
  await call(a,"invite",{target:b});
  await call(a,"link");
  const freshToken = (await room(a)).token;
  await call(a,"resize",{capacity:2});
  await assert.rejects(call(d,"join",{token:freshToken}), /2 places/);
  await call(a,"resize",{capacity:100});
  const seats = (await db.query("insert into auth.users(id) select gen_random_uuid() from generate_series(1,98) returning id")).rows;
  for (const [i, seat] of seats.entries()) {
    await db.query("insert into public.bsb_social_consents(user_id,terms_version) values($1,'2026-10-10')",[seat.id]);
    await db.query("insert into public.bsb_profiles(user_id,username) values($1,$2)",[seat.id,"reader_" + i]);
    await call(seat.id,"join",{token:freshToken});
  }
  await assert.rejects(call(a,"resize",{capacity:99}), /reserved invitations/);
  await assert.rejects(call(d,"join",{token:freshToken}), /100 places/);
  await call(b,"join");
  assert.equal((await room(a)).people.length,100);
  await denied(call(b,"resize",{capacity:100}));
  await assert.rejects(call(a,"resize",{capacity:99}), /reserved invitations/);
  // One busy group can reach all 99 other readers, once per category.
  await db.query(`insert into public.bsb_push_subscriptions(user_id,endpoint,p256dh,auth,device_token_hash,plan_alerts)
    select user_id,'https://local.invalid/'||user_id,repeat('a',22),repeat('b',20),
      repeat(md5(user_id::text),2),array['plan_reflection','plan_prayer']
    from private.bsb_plan_members where group_id=$1`, [id]);
  await call(b,"publish",{day:1,text:"Test large group"});
  await call(b,"post_prayer",{text:"Remember our group"});
  await call(b,"post_prayer",{text:"Another request"});
  const queued = await db.query(`select kind,count(*)::int as total,count(distinct recipient_id)::int as readers
    from public.bsb_push_events where plan_group_id=$1 group by kind order by kind`,[id]);
  assert.deepEqual(queued.rows, [
    {kind:"plan_prayer",total:99,readers:99},
    {kind:"plan_reflection",total:99,readers:99}
  ]);
  assert.equal((await call(a,"room",{rosterOnly:true})).posts.length,0);
  const wall = await call(a,"wall",{rosterOnly:true});
  assert.equal(wall.people.length,100);
  assert.equal(wall.wall.items.length,2);
  assert.equal(wall.posts.length,0);
  assert.equal((await room(a)).posts.length,1);
  console.log("100 seats, reserved invitations, host limits and lightweight group views passed.");
  for (const seat of seats) await call(seat.id,"leave");
  await asUser(b,"insert into public.bsb_user_blocks(blocker_id,blocked_id) values($1,$2)",[b,a]);
  assert.equal((await room(a)).people.length,1);
  await denied(room(b));
  await db.query("insert into private.bsb_social_suspensions(user_id,reason) values($1,'Safety')",[a]);
  await denied(room(a));
  await db.query("delete from private.bsb_social_suspensions where user_id=$1",[a]);
  await call(a,"end");
  await denied(room(a));
  await db.query("delete from auth.users where id=$1",[a]);
  assert.equal((await db.query("select * from private.bsb_plan_groups")).rows.length,0);
  console.log("Reports, peer & host blocks, removal, expired links, suspensions, group and account deletion passed.");
} finally {
  await db.close();
}
