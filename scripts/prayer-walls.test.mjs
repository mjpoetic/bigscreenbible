import assert from "node:assert/strict";
import { readers, groupFixture } from "./reading-group-fixture.mjs";

const [a,b,c,d] = readers.map(p => p.userId);
const { db, rpc, asUser } = await groupFixture();
const denied = promise => assert.rejects(promise, { code: "42501" });
try {
  for (const name of ["prayers","prayed","prayer_notes"]) {
    await denied(asUser(a, "select * from private.bsb_plan_" + name));
    await denied(asUser(a, "delete from private.bsb_plan_" + name));
  }
  await denied(asUser(a,"select public.bsb_plan_push_allowed(null)"));
  await denied(asUser(a,"select private.bsb_prayer_page(null,$1,'all',0,null)",[a]));
  const {id} = await rpc(a,"create",{plan:"peace",text:"Study group"});
  const group = (actor,op,params) => rpc(actor,op,{ id, ...params });
  const events = async () => (await db.query("select * from public.bsb_push_events where plan_group_id=$1 order by created_at", [id])).rows;
  const actionable = async event => {
    await db.query("update public.bsb_push_events set status='processing' where id=$1",[event.id]);
    return db.transaction(async tx => {
      await tx.exec("set local role service_role");
      return (await tx.query("select public.bsb_plan_push_allowed($1) ok",[event.id])).rows[0].ok;
    });
  };
  await group(a,"invite",{target:b});
  assert.deepEqual(await events(), [], "no alerts without opt-in");
  await group(b,"decline");
  for (const [i, reader] of [a,b,c].entries()) {
    await db.query(`insert into public.bsb_push_subscriptions(user_id,endpoint,p256dh,auth,device_token_hash,plan_alerts)
      values($1,$2,repeat('a',22),repeat('b',20),$3,$4)`, [reader,"https://local.invalid/" + i,String(i).repeat(64),
      i===2 ? ["plan_answer"] : ["plan_invite","plan_reflection","plan_reply","plan_prayer","plan_answer","plan_encouragement"]]);
  }
  await group(a,"invite",{target:b});
  const invite=(await events())[0];
  assert.equal(invite.kind,"plan_invite");
  assert.equal(await actionable(invite),true);
  await denied(group(b,"wall"));
  await group(b,"join");
  assert.equal(await actionable(invite),false);
  await group(a,"link");
  await group(c,"join",{token:(await group(a,"room")).token});
  await denied(group(d,"wall"));
  await denied(group(a,"wall",{actor:b}));
  await denied(group(d,"post_prayer",{text:"Test"}));
  await denied(group(b,"celebrate"));
  await group(a,"celebrate");
  const celebration=(await group(c,"room")).celebrated;
  assert.ok(celebration);
  await group(a,"celebrate");
  assert.equal((await group(a,"room")).celebrated,celebration);
  for(const props of [{text:" "},{text:"x".repeat(6001)},{text:"Text",shade:"invalid"},{text:"Text",day:8}]) {
    await assert.rejects(group(a,"post_prayer",props));
  }
  const prayerText = "Remember my sister";
  const {id:prayer}=await group(b,"post_prayer",{text:prayerText,shade:"sage",day:2});
  const act = (reader,op,fields) => group(reader,op,{prayer,...fields});
  const read = actor => act(actor,"prayer_detail");
  const wall = async (actor,filter="all") => (await group(actor,"wall",{filter})).wall;
  assert.equal((await wall(a)).open,1);
  assert.equal((await wall(a)).items[0].shade,"sage");
  assert.equal((await wall(c,"answered")).items.length,0);
  assert.equal((await read(c)).text,prayerText);
  assert.ok(!JSON.stringify(await group(a,"room")).includes(prayerText));
  assert.equal((await events()).filter(e=>e.kind==="plan_prayer").length,1);
  assert.ok(!JSON.stringify(await events()).includes(prayerText));
  const alert=(await events()).find(e=>e.kind==="plan_prayer");
  assert.equal(alert.recipient_id,a);
  assert.equal(await actionable(alert),true);
  const other=await rpc(a,"create",{text:"Family",plan:"peace"});
  await denied(rpc(a,"prayer_detail",{id:other.id,prayer}));
  await denied(rpc(a,"remove_prayer",{id:other.id,prayer}));
  await denied(act(d,"prayed"));
  await denied(act(b,"prayed"));
  await denied(act(a,"answer_prayer"));
  await denied(act(c,"remove_prayer"));
  await act(a,"prayed");
  await act(a,"prayed");
  assert.equal((await read(b)).count,1);
  assert.equal((await read(a)).prayed,true);
  assert.equal((await read(c)).prayed,false);
  await act(a,"unpray");
  assert.equal((await read(b)).count,0);
  await act(c,"prayed");
  await act(c,"prayer_note",{text:"Praying for you."});
  const encouragement=(await events()).find(e=>e.kind==="plan_encouragement");
  assert.equal(encouragement.recipient_id,b);
  assert.equal(await actionable(encouragement),true);
  const note=(await read(b)).notes[0].id;
  await denied(act(b,"remove_prayer_note",{note}));
  await act(a,"remove_prayer_note",{note});
  assert.equal(await actionable(encouragement),false);
  await act(b,"prayer_note",{text:"We’re waiting for news."});
  await act(b,"answer_prayer",{text:"She’s home!"});
  assert.equal((await wall(b,"open")).items.length,0);
  assert.equal((await wall(b,"answered")).answered,1);
  assert.equal((await read(c)).notes.length,2);
  assert.equal(await actionable(alert),false);
  const answer=(await events()).find(e=>e.kind==="plan_answer"&&e.recipient_id===c);
  assert.ok(await actionable(answer));
  await denied(act(c,"reopen_prayer"));
  await act(b,"reopen_prayer");
  assert.equal(await actionable(answer),false);
  assert.equal((await wall(a)).open,1);
  console.log("Private access, independent requests, counts, updates, answers and opt-in alerts passed.");

  await group(b,"publish",{day:1,text:"A reflection."});
  const post=(await group(a,"room")).posts[0].id;
  await group(a,"publish",{day:1,post,text:"A reply."});
  for(const kind of ["plan_reflection","plan_reply"]) {
    const event=(await events()).find(e=>e.kind===kind);
    assert.equal(await actionable(event),true);
  }
  await group(b,"publish",{day:1,text:"Another reflection."});
  await group(b,"post_prayer",{text:"Another request."});
  for (const kind of ["plan_reflection","plan_prayer"]) {
    assert.equal((await events()).filter(e=>e.kind===kind && e.recipient_id===a).length,1);
  }
  await db.query("update public.bsb_push_events set created_at=now()-interval '16 minutes' where plan_group_id=$1",[id]);
  await group(b,"publish",{day:1,text:"After the quiet interval."});
  assert.equal((await events()).filter(e=>e.kind==="plan_reflection").length,2);
  await group(a,"delete",{post});
  assert.equal(await actionable((await events()).find(e=>e.kind==="plan_reply")),false);
  await asUser(c,"insert into public.bsb_user_blocks(blocker_id,blocked_id) values($1,$2)",[c,b]);
  await denied(read(c));
  assert.equal((await wall(c)).open,0);
  assert.equal((await read(b)).count,0);
  await denied(act(c,"prayer_note",{text:"Blocked"}));
  await db.query("insert into private.bsb_social_suspensions(user_id,reason) values($1,'Safety')",[b]);
  await denied(read(b));
  assert.equal((await wall(a)).open,0);
  assert.equal(await actionable(alert),false);
  await db.query("delete from private.bsb_social_suspensions where user_id=$1",[b]);
  await act(a,"remove_prayer");
  await denied(read(b));
  assert.equal(await actionable(alert),false);
  await group(b,"post_prayer",{text:"Another request"});
  await group(b,"leave");
  assert.deepEqual((await wall(a)).items,[]);
  for (let i=1;i<=25;i++) {
    if(i%10===1) await db.query("update private.bsb_plan_prayers set created_at=now()-interval '2 minutes'");
    await group(a,"post_prayer",{text:"Prayer " + i});
  }
  assert.equal((await wall(a)).items.length,24);
  assert.equal((await group(a,"wall",{wallPage:1})).wall.items.length,1);
  await assert.rejects(group(a,"wall",{filter:"bad"}));
  await group(a,"end");
  assert.deepEqual(await events(),[]);
  assert.equal((await db.query("select * from private.bsb_plan_prayers")).rows.length,0);
  console.log("Block, suspension, stale notification checks, cascades, pagination and milestone permissions passed.");
} finally {
  await db.close();
}
