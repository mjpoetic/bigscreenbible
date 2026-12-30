// Run npx playwright-core install chromium --only-shell once. Three independent
// browser contexts use the real app and SQL with simulated credentials and RPC transport.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { chromium } from "playwright-core";
import { groupFixture, readers } from "./reading-group-fixture.mjs";
import { exercisePrayerWall } from "./prayer-wall-browser.mjs";

import { exerciseCommunity, exerciseJournal, checkContrast, choose } from "./reading-plans-experience-browser.mjs";

const browser = await chromium.launch();
const { db, rpc, community } = await groupFixture();
const errors = [], requests = [];
const capture = async (page, name) => {
  const path = process.env.BSB_GROUP_CAPTURE;
  if (path) {
    await page.waitForFunction(() => !document.querySelector("#toast")?.textContent);
    await page.screenshot({ path: `${path}/bsb-together-${name}.png` });
  }
  const overflow = await page.locator(".rp-reader").evaluate(el => el.scrollWidth - el.clientWidth);
  assert.ok(overflow <= 1, `${name} overflows by ${overflow}px`);
};

async function device(reader, width, hash = "") {
  const mobile = width < 700;
  const page = await browser.newPage({ serviceWorkers: "block", viewport: { width, height: mobile ? 844 : 960 },
    hasTouch: mobile, isMobile: mobile, colorScheme: mobile ? "dark" : "light" });
  page.setDefaultTimeout(7000);
  page.on("pageerror", error => { errors.push(error.message); console.error(error.message.slice(0,160)); });
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.hostname === "www.youtube-nocookie.com") return route.fulfill({ body: "Player", contentType: "text/html" });
    const path = url.pathname === "/" ? "index.html" : "." + url.pathname;
    return url.host === "localhost" && existsSync(path) ? route.fulfill({ path }) : route.abort();
  });
  await page.addInitScript(() => {
    if (window !== window.top) return;
    localStorage.setItem("lw_tutorial_seen", "true");
    localStorage.setItem("lw_start_verse_of_day", "false");
    localStorage.setItem("lw_start_big_screen", "false");
    localStorage.setItem("lw_reading_streak", JSON.stringify({ current: 1, best: 1, totalDays: 1,
      lastVisit: new Date().toLocaleDateString("sv-SE"), days: [new Date().toLocaleDateString("sv-SE")] }));
  });
  await page.exposeFunction("localGroupRpc", async (request,wall) => {
    requests.push(request);
    try {
      return { data: await (wall ? community : rpc)(reader.userId, request.op, request) };
    } catch (e) {
      return { error: { message: e.message, code: e.code } };
    }
  });
  await page.goto("http://localhost/?mode=plans" + hash);
  await page.waitForSelector(".rp-reader");
  if (hash.startsWith("#join=")) {
    await page.locator("[data-together=account]").waitFor();
    assert.equal(new URL(page.url()).hash, "");
    assert.equal(requests.filter(r => r.actor === reader.userId).length, 0);
  }
  await page.evaluate(({ reader, friend }) => {
    scheduleCloudSync = () => {};
    queueSocialPushDelivery = () => {};
    window.BSBReadingPlans.refresh = async () => {};
    state.authUser = { id: reader.userId, email: "local@example.invalid" };
    setAccountDataOwner(reader.userId);
    state.socialProfile = reader;
    state.socialProfileStatus = "ready";
    state.socialConsent = state.socialSafetyReady = state.socialAccessAllowed = true;
    state.friendships = friend ? [{ requesterId: reader.userId, addresseeId: friend.userId, status: "accepted" }] : [];
    state.friendshipProfiles = friend ? { [friend.userId]: friend } : {};
    state.authClient = { rpc: (name, { request }) => {
      if (name !== "bsb_read_together" && name !== "bsb_community_wall") throw Error("Unexpected RPC " + name);
      return window.localGroupRpc(request,name === "bsb_community_wall");
    } };
    render();
  }, { reader, friend: reader === readers[0] ? readers[1] : null });
  return page;
}

const click = (page, action) => page.locator(`[data-together="${action}"]`).first().click();
const together = page => page.click('[data-plan="tab"][data-id="together"]');
const submit = async page => {
  await page.click(".rt-dialog [type=submit]");
  await page.waitForSelector(".rt-dialog", {state: "detached"});
};
const visible = (page, selector) => page.waitForSelector(selector);
const journal = (page, action) => page.locator(`[data-journal="${action}"]`).first().click();
const go = (page, action) => page.locator(`[data-plan="${action}"]`).first().click();
const refresh = page => page.evaluate(() => window.BSBPlanGroups.refresh());
const marks = page => page.evaluate(() => window.BSBReadingPlans.capture()["meet-jesus"]?.marks);
let host, friend, visitor;
try {
  host = await device(readers[0], 1280);
  await together(host);
  await visible(host, ".rt-welcome");
  await checkContrast(host,".rt-welcome .rp-button");
  await capture(host, "empty");
  await click(host, "browse");
  await host.click(".rp-feature");
  await click(host, "new");
  await host.fill("[name=group]", "Weekly Bible study");
  assert.equal(await host.inputValue("[name=capacity]"), "100");
  await host.fill("[name=capacity]", "3");
  await capture(host, "create");
  await submit(host);
  await visible(host, ".rt-friends");
  await visible(host, ".rt-meta:has-text('1 of 3 readers')");
  await click(host, "resize");
  await host.fill("[name=capacity]", "100");
  await submit(host);
  await visible(host, ".rt-meta:has-text('1 of 100 readers')");
  await host.fill("[data-rt-search]", "jose");
  assert.match(await host.innerText(".rt-friends"), /José[\s\S]+@jose_reads/);
  await click(host, "invite");
  await visible(host, ".rt-person:has-text('Invited')");
  assert.equal(await host.inputValue("[data-rt-search]"), "jose");
  await host.fill("[data-rt-search]", "");
  await click(host, "link");
  await visible(host, "[data-rt-qr]");
  const link = new URL(await host.inputValue(".rt-link input"));
  assert.ok(link.hash.startsWith("#join="));
  await capture(host, "invite");
  await host.setViewportSize({ width: 320, height: 568 });
  await capture(host, "invite-small");
  await host.setViewportSize({ width: 1280, height: 960 });
  friend = await device(readers[1], 390);
  await visible(friend, ".rt-badge");
  await together(friend);
  await capture(friend, "invitation");
  await click(friend, "join");
  await visible(friend, ".rt-blank");
  await capture(friend, "reading");
  await friend.click(".rt-reading .bv-day");
  await friend.locator(".bv-card .bv-watch:visible").first().click();
  await friend.waitForSelector(".bv-screen iframe");
  await friend.click("[data-video-close]");
  visitor = await device(readers[2], 360, link.hash);
  await click(visitor, "accept");
  await visible(visitor, ".rt-blank");
  assert.equal(await visitor.evaluate(() => sessionStorage.getItem("lw_plan_invitation")), null);
  await capture(visitor, "small");
  await visitor.setViewportSize({ width: 844, height: 390 });
  await capture(visitor, "landscape");
  await visitor.setViewportSize({ width: 360, height: 800 });
  const activeGroup = (await rpc(readers[0].userId, "list")).groups[0].id;
  const extra = (await db.query("insert into auth.users(id) select gen_random_uuid() from generate_series(1,97) returning id")).rows.map(row => row.id);
  await db.query("insert into public.bsb_social_consents(user_id,terms_version) select id,'2026-10-10' from unnest($1::uuid[]) id", [extra]);
  await db.query("insert into public.bsb_profiles(user_id,username) select id,'member_'||n from unnest($1::uuid[]) with ordinality x(id,n)", [extra]);
  await db.query("insert into private.bsb_plan_members(group_id,user_id,status) select $1,id,'joined' from unnest($2::uuid[]) id", [activeGroup,extra]);
  await refresh(host);
  await visible(host, ".rt-meta:has-text('100 of 100 readers')");
  assert.equal(await host.locator(".rt-members .rt-person").count(), 10);
  await click(host, "more-people");
  assert.equal(await host.locator(".rt-members .rt-person").count(), 20);
  await host.fill("[data-rt-members]", "jose");
  assert.equal(await host.locator(".rt-members .rt-person").count(), 1);
  assert.match(await host.innerText(".rt-members"), /José/);
  await click(friend, "people");
  await refresh(friend);
  assert.equal(await friend.locator("[data-together=resize]").count(), 0);
  await friend.fill("[data-rt-members]", "@member_97");
  await visible(friend, ".rt-members .rt-person:has-text('member_97')");
  await capture(friend, "full-group-search");
  await friend.fill("[data-rt-members]", "missing");
  await visible(friend, ".rt-members:has-text('No people match')");
  await friend.fill("[data-rt-members]", "");
  await click(friend, "reading");
  await visible(friend, ".rt-blank");
  await host.fill("[data-rt-members]", "");
  await db.query("delete from auth.users where id=any($1::uuid[])", [extra]);
  await refresh(host);
  await exercisePrayerWall({host,friend,visitor,readers,rpc,requests,click,capture,submit,visible,refresh,go,journal,together});
  await exerciseCommunity({device,readers,community,capture,submit});
  const groupId = (await rpc(readers[0].userId, "list")).groups[0].id;
  const notification = await device(readers[2], 390, "&section=prayer&group=" + groupId);
  await visible(notification, ".pw-sticky");
  assert.equal(new URL(notification.url()).searchParams.has("group"), false);
  await notification.close();
  await click(friend, "read");
  await go(friend, "reflect");
  await exerciseJournal({page:friend,capture,journal});
  await friend.fill("#rpWriting", "private draft");
  await journal(friend, "prayer");
  await friend.fill("#rpWriting", "private prayer");
  await choose(friend, ".rp-writing-status .settings-choice-toggle","open");
  await journal(friend,"open-wall");
  await visible(friend,".pw-sticky");
  assert.match(await friend.innerText(".pw-ink"),/private prayer/);
  await go(friend,"resume-entry");
  assert.equal(await friend.innerText("#rpWriting"),"private prayer");
  assert.equal(await friend.locator("[data-journal=share]").count(), 0);
  await journal(friend, "reflection");
  await journal(friend, "share");
  assert.equal(await friend.inputValue("[name=message]"), "private draft");
  const reflection = "Simon had already been out all night. What stayed with me was his willingness to put the nets down one more time.";
  await friend.fill("[name=message]", reflection);
  await capture(friend, "review");
  await submit(friend);
  assert.equal(await friend.innerText("#rpWriting"), "private draft");
  await friend.fill("#rpWriting", "revised draft");
  await journal(friend, "mark");
  await visible(friend, ".rt-thread");
  assert.equal((await friend.innerText(".rt-post p")).trim(), reflection);
  assert.equal(Object.keys(await marks(friend)).length, 1);
  assert.deepEqual(await marks(host), {});
  assert.doesNotMatch(JSON.stringify(requests), /private draft|private prayer|revised draft/);
  console.log("Invitations, group reading, private prayer, reviewed journal copy and per-reader progress passed.");
  await click(host, "reading");
  await refresh(host);
  await click(host, "heart");
  await visible(host, "[data-together=unheart]");
  await click(host, "reply");
  await host.fill("[name=message]", "I keep thinking about what they left behind.");
  await submit(host);
  await visible(host, ".rt-reply");
  await capture(host, "discussion");
  await refresh(friend);
  await friend.locator(".rt-thread").scrollIntoViewIfNeeded();
  await capture(friend, "discussion-phone");
  await friend.selectOption("[data-rt-day]", "1");
  await click(friend, "filter");
  await visible(friend, ".rt-blank");
  await click(friend, "all");
  await visible(friend, ".rt-thread");
  await click(friend, "passage");
  assert.equal(await friend.inputValue("[data-rt-day]"), "0");
  await friend.selectOption("[data-rt-day]", "1");
  await click(friend, "reflect");
  await journal(friend, "back");
  await visible(friend, ".rt-thread");
  assert.equal(await friend.inputValue("[data-rt-day]"), "1");
  await refresh(visitor);
  await visitor.locator(".rt-options summary").first().click();
  await click(visitor, "report");
  assert.match(await visitor.inputValue("#socialReportDetails"), /Simon had already/);
  await visitor.click("[data-safety-cancel]");
  await click(visitor, "people");
  await click(visitor, "leave");
  await submit(visitor);
  await visible(visitor, ".rt-welcome");
  await click(host, "people");
  await click(host, "revoke");
  await submit(host);
  await visible(host, "[data-together=link]");
  await click(host, "end");
  await submit(host);
  await visible(host, ".rt-welcome");
  await refresh(friend);
  await visible(friend, ".rt-issue");
  assert.equal(await friend.locator(".rt-post").count(), 0);
  assert.equal(Object.keys(await marks(friend)).length, 1);
  assert.match(await friend.evaluate(() => JSON.stringify(window.BSBPlanJournal.capture())), /private prayer/);
  console.log("Reactions, replies, filters, reports, leave, revoke and end passed in desktop and phone layouts.");

  await click(friend, "home");
  await click(friend, "new");
  await friend.fill("[name=group]", "Our study <img src=x>");
  await friend.selectOption("[name=pace]", "flexible");
  assert.ok(!await friend.locator("[data-rt-start]").isVisible());
  await submit(friend);
  await visible(friend, ".rt-head");
  assert.equal(await friend.locator(".rt-head img").count(), 0);
  await click(friend, "reading");
  assert.equal(await friend.inputValue("[data-rt-day]"), "1");
  assert.equal(Object.keys(await marks(friend)).length, 1);
  await click(friend, "read");
  await go(friend, "return");
  await visible(friend, ".rt-blank");
  assert.equal(await friend.inputValue("[data-rt-day]"), "1");
  await click(friend, "write");
  await friend.fill("[name=message]", "Stand alone <img src=x>");
  await submit(friend);
  await visible(friend, ".rt-thread");
  assert.match(await friend.innerText(".rt-post p"), /<img src=x>/);
  assert.equal(await friend.locator(".rt-post img").count(), 0);
  await friend.locator(".rt-options summary").first().click();
  await click(friend, "delete");
  await submit(friend);
  await visible(friend, ".rt-blank");
  await click(friend, "home");
  await visible(friend, ".rt-card");
  await friend.click('[data-id="journal"]');
  await journal(friend, "wall");
  assert.match(await friend.innerText(".pw-sticky"), /private prayer/);
  await friend.click('.pw-sticky [data-wall="open"]');
  await friend.click('.pw-dialog [data-wall="remove"]');
  await submit(friend);
  await visible(friend, ".pw-blank");
  const entries = await friend.evaluate(() => window.BSBPlanJournal.capture());
  assert.match(JSON.stringify(entries), /private prayer/);
  await friend.click('[data-plan=tab][data-id=journal]');
  await journal(friend, "edit");
  await journal(friend, "reflection");
  await journal(friend, "share");
  assert.equal(await friend.inputValue("[name=message]"), "revised draft");
  await friend.evaluate(() => {
    state.authUser = null;
    setAccountDataOwner();
    render();
  });
  await friend.waitForSelector(".rt-dialog", {state:"detached"});
  await together(friend);
  assert.doesNotMatch(await friend.innerText(".rp-reader"), /revised draft|private prayer|Our study/);
  assert.doesNotMatch(JSON.stringify(requests), /private draft|private prayer|revised draft/);
  assert.deepEqual(errors, []);
  console.log("Flexible schedules, preserved progress, plain text, post deletion and account isolation passed.");
} catch (err) {
  for (const page of [host, friend, visitor]) if (page) {
    console.error((await page.locator("body").innerText()).slice(-500));
    if (process.env.BSB_GROUP_CAPTURE) await page.screenshot({ path: `${process.env.BSB_GROUP_CAPTURE}/bsb-together-error-${page.viewportSize().width}.png` });
  }
  throw err;
} finally {
  await browser.close();
  await db.close();
}
