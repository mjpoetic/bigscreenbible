import assert from "node:assert/strict";

export async function exercisePrayerWall({host,friend,visitor,readers,rpc,requests,click,capture,submit,visible,refresh,go,journal,together}) {
  const tap = (page, action, selector = "") => page.locator(`${selector} [data-wall="${action}"]`.trim()).first().click();
  const modal = (page,action) => tap(page,action,".pw-dialog");
  const note = ".pw-dialog [name=message], .pw-dialog [data-note-writing]";
  const [a,b,c] = readers.map(person => person.userId);
  const {id} = (await rpc(a,"list")).groups[0];
  const privateText = "I need time to listen before I speak.";
  await click(friend,"prayer");
  await visible(friend,".pw-blank");
  await capture(friend,"wall-empty");
  await tap(friend,"new");
  await friend.fill(note,"Please pray for my grandmother as she moves to a new place.");
  await friend.click('.pw-swatches [value="sage"]');
  await friend.check(".pw-day input");
  await capture(friend,"wall-new");
  await submit(friend);
  await visible(friend,".pw-sticky");
  const prayer = (await rpc(b,"wall",{id})).wall.items[0];
  assert.equal(prayer.shade,"sage");
  assert.equal(prayer.day,1);
  await click(host,"prayer");
  await tap(host,"pray");
  await visible(host,'[data-wall="pray"][aria-pressed=true]');
  await tap(host,"open");
  await host.fill(note,"I prayed that she’ll feel welcome from her first day.");
  await submit(host);
  assert.equal((await rpc(b,"prayer_detail",{id,prayer:prayer.id})).count,1);
  await refresh(friend);
  await tap(friend,"open");
  await visible(friend,".pw-thread article");
  await modal(friend,"status");
  await friend.fill(note,"Her new neighbors came by with supper!");
  await submit(friend);
  await visible(friend,".pw-ribbon");
  await friend.click(".pw-switch [data-id=open]");
  await visible(friend,".pw-blank");
  await tap(friend,"filter",".pw-blank");
  await visible(friend,".pw-ribbon");
  await refresh(host);
  await tap(host,"open");
  await visible(host,".pw-thread article");
  assert.match(await host.innerText(".pw-thread"), /neighbors/);
  await capture(host,"wall-detail");
  await modal(host,"close");

  const samples = [
    [a,"sky","Pray for peace in our home this week."],
    [b,"lilac","I’m meeting my new students tomorrow. Please pray I learn all their names!"],
    [c,"peach","Pray for my brother on his first day back at work."],
    [a,"sage","Help me make time for people who need a friend."],
    [b,"lemon","We’re grateful for a place to meet each week. Pray that our doors stay open to everyone."],
    [c,"sky","I start college this fall. Please pray I find good friends."],
    [a,"lemon","Please pray for the families we’ll visit this weekend."],
  ];
  for (const [actor,shade,text] of samples) await rpc(actor,"post_prayer",{id,text,shade});
  await refresh(host);
  const desktop = host.viewportSize();
  await host.setViewportSize({width:desktop.width,height:1240});
  await host.evaluate(async () => { await document.fonts.ready; });
  await capture(host,"wall-desktop");
  await host.setViewportSize(desktop);
  await refresh(friend);
  await capture(friend,"wall-phone");
  await click(visitor,"prayer");
  await visible(visitor,".pw-sticky");
  await visitor.setViewportSize({width:320,height:568});
  await capture(visitor,"wall-small");
  await visitor.setViewportSize({width:844,height:390});
  await capture(visitor,"wall-landscape");
  await visitor.setViewportSize({width:360,height:800});
  // Requests created together can sort in any order. Only another member’s
  // request offers the Pray and Report actions.
  await tap(visitor, "open", '.pw-sticky:has([data-wall="pray"])');
  await modal(visitor,"report");
  assert.match(await visitor.inputValue("#socialReportDetails"), /Prayer wall/);
  await visitor.click("[data-safety-cancel]");
  await visitor.waitForSelector("#socialSafetyDialog",{state:"detached"});
  await click(visitor,"reading");
  await click(friend,"reading");
  await click(host,"reading");
  await host.selectOption("[data-rt-day]","6");
  await click(host,"celebrate");
  await submit(host);
  await visible(host,".pw-celebration");
  await capture(host,"wall-milestone");
  await click(host,"next-plan");
  assert.notEqual(await host.inputValue(".rt-dialog [name=plan]"),"meet-jesus");
  await host.click(".rt-dialog .rp-controls button[type=button]");
  await host.selectOption("[data-rt-day]","0");
  await click(host,"people");

  await click(friend,"home");
  await friend.click('[data-id=journal]');
  await journal(friend,"wall");
  await tap(friend,"new");
  await friend.fill(note,privateText);
  await submit(friend);
  await visible(friend,".pw-sticky");
  await friend.locator(".pw-sticky").evaluate(el => Promise.all(el.getAnimations().map(animation => animation.finished)));
  await capture(friend,"wall-personal");
  await tap(friend,"open");
  await modal(friend,"share");
  assert.equal(await friend.innerText(note),privateText);
  await friend.fill(note,"Please pray that I’ll be quick to listen.");
  await capture(friend,"wall-share");
  await submit(friend);
  assert.match(await friend.innerText(".pw-sticky"), /I need time/);
  assert.doesNotMatch(JSON.stringify(requests), /I need time/);
  await tap(friend,"open");
  await modal(friend,"status");
  await visible(friend,".pw-ribbon");
  await tap(friend,"open");
  await modal(friend,"remove");
  await submit(friend);
  await visible(friend,".pw-blank");
  assert.equal((await rpc(a,"wall",{id})).wall.items[0].text,"Please pray that I’ll be quick to listen.");
  await friend.click('[data-plan=tab][data-id=journal]');
  await together(friend);
  await click(friend,"open");
  await visible(friend,".rt-chapter");
  console.log("Prayer wall posting, encouragement, counted prayers, answered status, permissions, private copies and milestone passed.");
}
