import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { chromium } from "playwright-core";

const browser = await chromium.launch();
const errors = [];
async function device(width, height, colorScheme = "light", localFile = false) {
  const mobile = width < 700;
  const page = await browser.newPage({ serviceWorkers: "block", viewport: { width, height },
    hasTouch: mobile, isMobile: mobile, colorScheme });
  page.setDefaultTimeout(6000);
  page.on("pageerror", err => { errors.push(err.message); console.error(err.message.slice(0, 120)); });
  await page.context().route("**/*", route => {
    const url = new URL(route.request().url());
    const path = url.pathname === "/" ? "index.html" : "." + url.pathname;
    if (url.protocol === "file:") return route.continue();
    if (url.origin === "https://bigscreenbible.com" && ["/assets/video-player.html", "/assets/video-catalog.js"].includes(url.pathname)) {
      return route.fulfill({ path });
    }
    if (url.hostname === "www.youtube-nocookie.com") return route.fulfill({ body: "Player", contentType: "text/html" });
    if (url.hostname === "www.youtube.com" || url.hostname === "bibleproject.com") return route.fulfill({ body: "External link test", contentType: "text/plain" });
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
  await page.goto(localFile ? new URL("../index.html?mode=reader", import.meta.url).href : "http://localhost/?mode=reader");
  await page.waitForSelector(".reader");
  await page.evaluate(() => gotoReference("Genesis 1"));
  await page.waitForSelector(".bv-open");
  return page;
}

async function capture(page, name) {
  if (process.env.BSB_VIDEO_CAPTURE) await page.screenshot({ path: process.env.BSB_VIDEO_CAPTURE + "/" + name + ".png" });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), name);
  for (const locator of await page.locator(".bv-dialog,.bv-results,.rp-reader").all()) {
    assert.ok(await locator.evaluate(el => el.scrollWidth <= el.clientWidth + 1), name);
  }
}

try {
  for (const width of [390, 1280, 1760, 1920]) {
    const page = await device(width, width === 390 ? 844 : 900, width === 390 ? "dark" : "light");
    await capture(page, "reader-" + width);
    assert.ok(await page.locator("#accountQuickButton").evaluate(el => el.getBoundingClientRect().right <= innerWidth));
    assert.ok(await page.locator(".section-title [data-audio-bible] + .bv-open").isVisible());
    await page.click(".bv-open");
    await capture(page, "player-" + width);
    const frame = page.locator(".bv-dialog iframe");
    assert.equal(await frame.getAttribute("src"), "https://www.youtube-nocookie.com/embed/GQI72THyO5I?playsinline=1&rel=0");
    assert.equal(await frame.getAttribute("referrerpolicy"), "strict-origin-when-cross-origin");
    assert.ok(await frame.evaluate(el => el.clientHeight >= 200 && el.clientWidth >= 200));
    assert.equal(await page.locator(".bv-links a").last().getAttribute("href"), "https://bibleproject.com/videos/genesis-1-11/");
    await page.click("[data-video-back]");
    await capture(page, "video-" + width);
    assert.equal(await frame.count(), 0);
    assert.ok(await page.locator('[data-video-id="genesis-1"]').isVisible());
    const first = page.locator(".bv-row").first();
    await first.locator("[data-video-flag=saved]").click();
    await page.click("[data-collection=Saved]");
    assert.equal(await page.locator(".bv-row").count(), 1);
    await page.click("[data-video-flag=watched]");
    await page.fill(".bv-filter input", "John 3:16");
    assert.ok(await page.locator('[data-video-id="john-1-12"]').isVisible());
    await page.locator(".bv-watch").last().scrollIntoViewIfNeeded();
    const originalTop = await page.locator(".bv-results").evaluate(el => el.scrollTop);
    await page.locator(".bv-watch").last().click();
    await page.keyboard.press("Escape");
    assert.equal(await page.inputValue(".bv-filter input"), "John 3:16");
    assert.equal(await page.locator(".bv-results").evaluate(el => el.scrollTop), originalTop);
    assert.equal(await frame.count(), 0);
    await page.keyboard.press("Escape");
    await page.waitForSelector(".bv-dialog", {state: "detached"});
    if (await page.isVisible("#portraitNavigationToggle")) await page.click("#portraitNavigationToggle");
    const menu = page.locator('[data-videos="library"]');
    assert.equal(await menu.innerText(), "Videos");
    assert.equal(await menu.getAttribute("aria-label"), "Videos");
    await menu.click();
    assert.equal((await page.innerText("#bv-title")).trim(), "Videos");
    assert.equal(await frame.count(), 0);
    assert.equal(await page.getAttribute("[data-collection=Library]", "aria-pressed"), "true");
    assert.equal(await page.locator(".bv-row").count(), 149);
    await page.click("[data-collection=Watched]");
    assert.equal(await page.locator(".bv-row").count(), 1);
    await page.click("[data-video-close]");
    if (await page.isVisible("#portraitNavigationToggle")) await page.click("#portraitNavigationToggle");
    await page.click("[data-mode=plans]");
    await page.click('[data-plan=details][data-id=whole-bible]');
    await page.click(".rp-start [type=submit]");
    await page.click(".rp-return");
    await page.waitForSelector(".rp-progress");
    const progress = await page.evaluate(() => window.BSBReadingPlans.capture());
    await page.locator(".bv-day").first().scrollIntoViewIfNeeded();
    await capture(page, "plan-" + width);
    await page.locator(".bv-day").first().click();
    await frame.waitFor();
    assert.equal(await page.innerText(".bv-info h3"), "Genesis 1–11");
    await page.click("[data-video-back]");
    assert.match(await page.innerText(".bv-context"), /Day 1/);
    await page.click("[data-video-close]");
    assert.deepEqual(await page.evaluate(() => window.BSBReadingPlans.capture()), progress);
    await page.locator('[data-plan=open]').first().click();
    await page.waitForSelector(".bv-suggestion .bv-day");
    await capture(page, "plan-reader-" + width);
    assert.equal(await page.evaluate(() => state.reference), "Genesis 1");
    await page.close();
  }
  const page = await device(1440, 900);
  await page.click("[data-dismiss-video]");
  await page.evaluate(() => render());
  assert.equal(await page.locator(".bv-intro").count(), 0);
  await page.click(".passage-picker-trigger");
  await page.selectOption("#focusMiniChapterSelect", {value:"12"});
  await page.click("#bvPicker button");
  assert.equal(await page.innerText(".bv-info h3"), "Genesis 12–50");
  assert.equal(await page.evaluate(() => state.reference), "Genesis 1");
  await page.click("[data-video-close]");
  await page.click("#focusMiniPickerGo");
  await page.waitForFunction(() => state.reference === "Genesis 12");
  await page.click("#settingsToggle");
  await page.click(".settings-destination-row[data-settings-page=reading]");
  await page.uncheck("[data-video-suggestions]:visible");
  await page.click("#settingsClose");
  await page.evaluate(() => gotoReference("Matthew 1"));
  assert.equal(await page.locator(".bv-intro").count(), 0);
  await page.click("#focusToggle");
  await page.click("#desktopFocusToolsToggle");
  await page.click(".desktop-focus-tool-option[data-videos]");
  assert.equal(await page.innerText(".bv-info h3"), "Matthew 1–13");
  await page.click("[data-video-close]");
  await page.evaluate(() => switchMode("parallel", {immediate:true}));
  await page.click(".bv-open");
  await page.click("[data-video-close]");
  await page.evaluate(() => switchMode("big", {immediate:true}));
  await page.click("#presentationSettingsToggle");
  await page.click("#presentationSettingsPopover [data-videos]");
  assert.equal(await page.innerText(".bv-info h3"), "Matthew 1–13");
  await page.click("[data-video-close]");
  await page.close();

  const reader = await device(1280, 900);
  await reader.evaluate(() => {
    // Do not stream audio. Exercise the real player with a local pause spy.
    HTMLMediaElement.prototype.play = async function() {};
    HTMLMediaElement.prototype.pause = function() { this.dataset.paused = "yes"; };
  });
  await reader.click(".section-title [data-audio-bible]");
  await reader.locator("#audioBible audio").evaluate(audio => delete audio.dataset.paused);
  await reader.locator(".scripture").evaluate(el => { el.scrollTop = 550; });
  await reader.click(".rail [data-videos]");
  const position = await reader.evaluate(() => captureReaderScroll().scriptureTop);
  assert.ok(position > 0);
  await reader.waitForSelector(".bv-screen iframe");
  assert.equal(reader.context().pages().length, 1);
  const outbound = reader.context().waitForEvent("page");
  await reader.locator(".bv-links a").first().click();
  const external = await outbound;
  await external.waitForURL("https://www.youtube.com/watch?v=GQI72THyO5I");
  await external.close();
  assert.equal(await reader.getAttribute("#audioBible audio", "data-paused"), "yes");
  await reader.click("[data-video-close]");
  assert.equal(await reader.evaluate(() => captureReaderScroll().scriptureTop), position);
  await reader.close();
  const phone = await device(320, 568);
  await phone.goto("http://localhost/?mode=reader&ref=Genesis%201");
  await phone.click(".shared-passage-reader .bv-open");
  await capture(phone, "small-direct");
  await phone.click("[data-video-library]");
  assert.equal(await phone.locator(".bv-row").count(), 149);
  assert.equal(await phone.locator(".bv-dialog iframe").count(), 0);
  await capture(phone, "small-video");
  await phone.selectOption(".bv-filter select", "Themes");
  assert.equal(await phone.locator(".bv-row").count(), 31);
  await phone.fill(".bv-filter input", "image of god");
  assert.equal(await phone.locator(".bv-row").count(), 1);
  await phone.click(".bv-watch");
  await capture(phone, "player-small");
  await phone.click("[data-video-back]");
  assert.equal(await phone.inputValue(".bv-filter select"), "Themes");
  assert.equal(await phone.inputValue(".bv-filter input"), "image of god");
  await phone.click("[data-video-close]");
  await phone.click(".verse-of-day-read-button");
  await phone.setViewportSize({width: 812, height: 375});
  await capture(phone, "landscape-reader");
  await phone.click(".rail [data-videos]");
  await phone.click("[data-video-close]");
  await phone.click(".bv-open");
  await capture(phone, "landscape-player");
  assert.ok(await phone.locator(".bv-screen iframe").evaluate(el => el.getBoundingClientRect().bottom <= innerHeight));
  await phone.click("[data-video-close]");
  await phone.close();

  const local = await device(1280, 800, "light", true);
  await local.evaluate(() => gotoReference("2 Thessalonians 1"));
  const embed = local.waitForRequest("https://www.youtube-nocookie.com/embed/**");
  await local.click(".bv-open");
  const request = await embed;
  assert.equal(request.headers().referer, "https://bigscreenbible.com/");
  assert.equal(new URL(request.url()).pathname, "/embed/kbPBDKOn1cc");
  assert.equal(await local.innerText(".bv-info h3"), "2 Thessalonians");
  await local.keyboard.press("Escape");
  await local.waitForSelector(".bv-dialog", { state: "detached" });
  await local.goto("https://bigscreenbible.com/assets/video-player.html#unknown");
  assert.equal(await local.locator("iframe").count(), 0);
  await local.close();
  assert.deepEqual(errors, []);
  console.log("Video entry points, filters, device preferences, plan progress, audio pause and reader position passed.");
} finally {
  await browser.close();
}
