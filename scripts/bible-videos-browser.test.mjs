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
    if (url.hostname === "i.ytimg.com") {
      return route.fulfill({
        body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180"><rect width="320" height="180" fill="#1d3557"/><text x="160" y="96" text-anchor="middle" fill="#fff" font-family="system-ui" font-size="18">Thumbnail</text></svg>',
        contentType: "image/svg+xml",
      });
    }
    if (url.hostname === "www.youtube.com" || url.hostname === "bibleproject.com" || url.hostname === "www.spokengospel.com") return route.fulfill({ body: "External link test", contentType: "text/plain" });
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

async function checkMenu(page, name) {
  const menu = page.locator("#bvCategoryMenu");
  await menu.locator('[aria-selected=true]').waitFor();
  await menu.evaluate(el => Promise.all(el.getAnimations().map(animation => animation.finished)));
  assert.equal(await page.getAttribute("#bvCategoryToggle", "aria-expanded"), "true");
  assert.equal(await menu.getAttribute("role"), "listbox");
  assert.equal(await menu.getByRole("option").count(), 17);
  assert.ok(await menu.evaluate(el => {
    const rect = el.getBoundingClientRect();
    return rect.left >= 0 && rect.top >= 0 && rect.right <= innerWidth && rect.bottom <= innerHeight
      && el.scrollWidth <= el.clientWidth + 1 && getComputedStyle(el.querySelector("button")).display === "grid";
  }), name);
  await capture(page, name);
}

try {
  for (const width of [390, 1280, 1760, 1920]) {
    const page = await device(width, width === 390 ? 844 : 900, width === 390 ? "dark" : "light");
    await capture(page, "reader-" + width);
    assert.ok(await page.locator("#accountQuickButton").evaluate(el => el.getBoundingClientRect().right <= innerWidth));
    assert.ok(await page.locator(".section-title [data-audio-bible] + .bv-open").isVisible());
    await page.click(".bv-open");
    await capture(page, "carousel-" + width);
    assert.match(await page.locator("#app").evaluate(el => getComputedStyle(el).filter), /blur/);
    assert.match(await page.locator(".bv-dialog").evaluate(el => getComputedStyle(el).backdropFilter), /blur/);
    assert.equal(await page.locator("[data-video-close]").evaluate(el => getComputedStyle(el).borderRadius), "50%");
    const frame = page.locator(".bv-dialog iframe");
    // Carousel-first: no iframe until the user explicitly chooses a video.
    assert.equal(await frame.count(), 0);
    assert.ok(await page.locator('.bv-card[data-video-id="genesis-1-11"]').isVisible());
    assert.ok(await page.locator('.bv-card[data-video-id="sg-genesis"]').isVisible());
    if (width >= 1280) {
      assert.ok(await page.locator(".bv-credit small").evaluateAll(notes =>
        notes.length === 2 && notes.every(note => note.offsetHeight <= Math.ceil(parseFloat(getComputedStyle(note).lineHeight)))));
    }
    const creditText = await page.innerText(".bv-credit");
    assert.ok(!/AI helped/i.test(creditText), "Header credit must not advertise AI matching");
    assert.ok(!/BibleProject|Spoken Gospel/.test(creditText), "Header credit must be provider-agnostic");
    assert.equal(await page.locator('.bv-card[data-video-id="genesis-1-11"] .bv-creator-link').getAttribute("href"), "https://bibleproject.com/");
    assert.equal(await page.locator('.bv-card[data-video-id="sg-genesis"] .bv-creator-link').getAttribute("href"), "https://www.spokengospel.com/");
    await page.click('.bv-card[data-video-id="genesis-1-11"] .bv-watch');
    await capture(page, "player-" + width);
    assert.equal(await frame.getAttribute("src"), "https://www.youtube-nocookie.com/embed/GQI72THyO5I?playsinline=1&rel=0");
    assert.equal(await frame.getAttribute("referrerpolicy"), "strict-origin-when-cross-origin");
    assert.ok(await frame.evaluate(el => el.clientHeight >= 200 && el.clientWidth >= 200));
    assert.equal(await page.locator(".bv-links a").last().getAttribute("href"), "https://bibleproject.com/videos/genesis-1-11/");
    // Up Next carousel lets viewers jump straight to Spoken Gospel.
    await page.click('.bv-upnext .bv-card[data-video-id="sg-genesis"] .bv-watch');
    assert.equal(await frame.getAttribute("src"), "https://www.youtube-nocookie.com/embed/zIJBhEAIzj4?playsinline=1&rel=0");
    assert.equal(await page.locator(".bv-links a").last().getAttribute("href"), "https://www.spokengospel.com/books/genesis");
    await page.click("[data-video-back]");
    await capture(page, "video-" + width);
    assert.equal(await frame.count(), 0);
    assert.ok(await page.locator('[data-video-id="genesis-1"]').isVisible());
    const first = page.locator(".bv-card").first();
    await first.locator("[data-video-flag=saved]").click();
    await page.click("[data-collection=Saved]");
    assert.equal(await page.locator(".bv-row").count(), 1);
    await page.click("[data-video-flag=watched]");
    await page.fill(".bv-filter input", "John 3:16");
    assert.ok(await page.locator('[data-video-id="john-1-12"]').isVisible());
    assert.ok(await page.locator('[data-video-id="sg-john"]').isVisible());
    await page.locator(".bv-watch").last().scrollIntoViewIfNeeded();
    const originalTop = await page.locator(".bv-results").evaluate(el => el.scrollTop);
    await page.locator(".bv-watch").last().click();
    await page.keyboard.press("Escape");
    assert.equal(await page.inputValue(".bv-filter input"), "John 3:16");
    assert.equal(await page.locator(".bv-results").evaluate(el => el.scrollTop), originalTop);
    assert.equal(await frame.count(), 0);
    await page.keyboard.press("Escape");
    await page.waitForSelector(".bv-dialog", {state: "detached"});
    assert.equal(await page.locator("#app").evaluate(el => getComputedStyle(el).filter), "none");
    if (await page.isVisible("#portraitNavigationToggle")) await page.click("#portraitNavigationToggle");
    const menu = page.locator('[data-videos="library"]');
    assert.equal(await menu.innerText(), "Videos");
    assert.equal(await menu.getAttribute("aria-label"), "Videos");
    await menu.click();
    assert.equal(await page.locator("[data-video-return]").isVisible(), false);
    assert.equal((await page.innerText("#bv-title")).trim(), "Videos");
    assert.equal(await frame.count(), 0);
    assert.equal(await page.getAttribute("[data-collection=Library]", "aria-pressed"), "true");
    assert.equal(await page.locator(".bv-row").count(), 345);
    await page.click('[data-source="spokengospel"]');
    const selectedSource = page.locator('.bv-sources [data-source="spokengospel"]');
    await selectedSource.focus();
    const selectedColors = el => [getComputedStyle(el).backgroundColor, getComputedStyle(el).color];
    assert.deepEqual(await selectedSource.evaluate(selectedColors), await page.locator("[data-collection=Library]").evaluate(selectedColors));
    assert.equal(await page.locator(".bv-row").count(), 58);
    assert.equal(await page.locator(".bv-row .bv-creator-link").first().getAttribute("href"), "https://www.spokengospel.com/");
    await page.click('[data-source=""]');
    assert.equal(await page.locator(".bv-row").count(), 345);
    const category = page.locator("#bvCategoryToggle");
    await category.press("ArrowDown");
    await checkMenu(page, "types-" + width);
    assert.match(await page.locator("#bvCategoryMenu").evaluate(el => getComputedStyle(el).backdropFilter), /blur/);
    await page.waitForSelector("#bvCategoryMenu [aria-selected=true]:focus");
    await page.keyboard.press("End");
    await page.keyboard.press("Enter");
    assert.equal(await category.getAttribute("aria-label"), "Filter by video category, Streetlights Remix");
    assert.equal(await page.textContent(".bv-results h3"), "Streetlights Remix");
    await category.click();
    await page.waitForSelector("#bvCategoryMenu [aria-selected=true]:focus");
    await page.keyboard.press("Escape");
    assert.ok(await category.evaluate(el => document.activeElement === el));
    assert.equal(await category.getAttribute("aria-expanded"), "false");
    await page.click("[data-collection=Watched]");
    assert.equal(await category.getAttribute("aria-label"), "Filter by video category, All types");
    assert.equal(await page.locator(".bv-row").count(), 1);
    await page.evaluate(() => {
      const key = "lw_bible_videos:guest";
      localStorage.setItem(key, JSON.stringify({
        ...JSON.parse(localStorage.getItem(key)),
        "matthew-7-6-pearls-pigs": { saved: true },
        "matthew-7-12-golden-rule": { watched: true },
      }));
    });
    await page.click("[data-collection=Library]");
    await page.fill(".bv-filter input", "Pearls Before Pigs");
    const episode = page.locator('.bv-row[data-video-id="wisdom-in-relationships"]');
    assert.equal(await episode.count(), 1);
    assert.equal(await episode.locator('[data-video-flag="watched"]').getAttribute("aria-pressed"), "true");
    await page.click("[data-collection=Saved]");
    assert.equal(await episode.count(), 1);
    await episode.locator('[data-video-flag="saved"]').click();
    assert.equal(await episode.count(), 0);
    await page.click("[data-collection=Watched]");
    assert.equal(await episode.count(), 1);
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
    assert.equal(await frame.count(), 0);
    await page.locator('.bv-card[data-video-id="genesis-1-11"] .bv-watch').click();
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
  await page.click("[data-dismiss-videos]");
  await page.evaluate(() => render());
  assert.equal(await page.locator(".bv-intro").count(), 0);
  await page.click(".passage-picker-trigger");
  await page.selectOption("#focusMiniChapterSelect", {value:"12"});
  await page.click("#bvPicker button");
  await page.click('.bv-card[data-video-id="genesis-12-50"] .bv-watch');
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
  await page.click('.bv-card[data-video-id="matthew-1-13"] .bv-watch');
  assert.equal(await page.innerText(".bv-info h3"), "Matthew 1–13");
  await page.click("[data-video-close]");
  await page.evaluate(() => switchMode("parallel", {immediate:true}));
  await page.click(".bv-open");
  await page.click("[data-video-close]");
  // Big Screen exposes videos next to the reference when suggestions are on.
  await page.evaluate(() => {
    localStorage.removeItem("lw_video_suggestions");
    switchMode("big", { immediate: true });
    revealPresentationControls();
  });
  await page.click(".presentation-reference-controls .bv-open");
  await page.click('.bv-card[data-video-id="matthew-1-13"] .bv-watch');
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
  await reader.click('.bv-card[data-video-id="genesis-1-11"] .bv-watch');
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
  const touch = await phone.context().newCDPSession(phone);
  for (const selector of [".audio-bible-open", ".bv-open"]) {
    const glyph = phone.locator(".section-title " + selector + " svg");
    const box = await glyph.boundingBox();
    await touch.send("Input.dispatchTouchEvent", { type: "touchStart",
      touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }] });
    await phone.waitForFunction(el => getComputedStyle(el).scale === "1.12" && getComputedStyle(el).filter.includes("drop-shadow"), await glyph.elementHandle());
    await touch.send("Input.dispatchTouchEvent", { type: "touchCancel", touchPoints: [] });
    await phone.waitForFunction(el => getComputedStyle(el).filter === "none", await glyph.elementHandle());
  }
  await phone.goto("http://localhost/?mode=reader&ref=Genesis%201");
  await phone.click(".shared-passage-reader .bv-open");
  await capture(phone, "small-direct");
  await phone.click("[data-collection=Library]");
  assert.equal(await phone.locator(".bv-row").count(), 345);
  assert.equal(await phone.locator(".bv-dialog iframe").count(), 0);
  await capture(phone, "small-video");
  // A tap can leave hover active until the next scroll on touch screens.
  for (const source of ["spokengospel", "bibleproject", ""]) {
    const filter = phone.locator(`.bv-sources [data-source="${source}"]`);
    await filter.tap();
    await filter.focus();
    const colors = el => [getComputedStyle(el).backgroundColor, getComputedStyle(el).color];
    assert.deepEqual(await filter.evaluate(colors), await phone.locator("[data-collection=Library]").evaluate(colors));
  }
  await phone.tap("#bvCategoryToggle");
  await checkMenu(phone, "small-types");
  await phone.tap('[data-settings-choice-value="Themes"]');
  assert.equal(await phone.locator(".bv-row").count(), 32);
  await phone.fill(".bv-filter input", "image of god");
  assert.equal(await phone.locator(".bv-row").count(), 1);
  await phone.click(".bv-watch");
  await capture(phone, "player-small");
  await phone.click("[data-video-back]");
  assert.equal(await phone.inputValue(".bv-filter select"), "Themes");
  assert.equal((await phone.innerText("#bvCategoryToggle")).trim(), "Themes");
  assert.equal(await phone.inputValue(".bv-filter input"), "image of god");
  assert.equal((await phone.locator("[data-video-return]").boundingBox()).height,
    (await phone.locator("[data-video-close]").boundingBox()).height);
  await phone.tap("[data-video-return]");
  assert.equal(await phone.innerText("#bv-video-title"), "Image of God");
  await phone.tap("[data-video-back]");
  assert.equal(await phone.inputValue(".bv-filter input"), "image of god");
  await phone.click("[data-video-close]");
  await phone.click(".verse-of-day-read-button");
  await phone.setViewportSize({width: 812, height: 375});
  await capture(phone, "landscape-reader");
  await phone.click(".rail [data-videos]");
  await phone.click("[data-video-close]");
  await phone.click(".bv-open");
  await phone.click('.bv-card[data-video-id="genesis-1-11"] .bv-watch');
  await capture(phone, "landscape-player");
  assert.ok(await phone.locator(".bv-screen iframe").evaluate(el => el.getBoundingClientRect().bottom <= innerHeight));
  await phone.click("[data-video-back]");
  await phone.click("[data-collection=Library]");
  await phone.tap("#bvCategoryToggle");
  await checkMenu(phone, "landscape-types");
  await phone.tap('[data-settings-choice-value="New Testament"]');
  assert.equal(await phone.textContent(".bv-results h3"), "New Testament");
  await phone.click("[data-video-close]");
  await phone.close();

  const classic = await device(1000, 720);
  await classic.evaluate(() => localStorage.setItem("lw_control_material", "classic"));
  await classic.reload();
  // Browsers without popovers keep the menu inside the dialog's scrollport.
  await classic.evaluate(() => { HTMLElement.prototype.showPopover = undefined; });
  await classic.click(".bv-open");
  const sheet = classic.locator(".bv-dialog");
  assert.equal(await sheet.evaluate(el => getComputedStyle(el).backdropFilter), "none");
  assert.equal(await classic.locator("#app").evaluate(el => getComputedStyle(el).filter), "none");
  await classic.click("[data-collection=Library]");
  await classic.click("#bvCategoryToggle");
  await checkMenu(classic, "classic-types");
  assert.ok(await classic.isVisible(".settings-choice-menu-contained"));
  await classic.evaluate(() => window.BSBVideos.close());
  await sheet.waitFor({ state: "detached" });
  assert.equal(await classic.evaluate(() => activeSettingsChoiceMenu), null);
  await classic.close();

  const reduced = await device(390, 844);
  await reduced.emulateMedia({ contrast: "more" });
  await reduced.click(".bv-open");
  await reduced.click("[data-collection=Library]");
  await reduced.click("#bvCategoryToggle");
  assert.equal(await reduced.locator("#app").evaluate(el => getComputedStyle(el).filter), "none");
  for (const selector of [".bv-dialog", "#bvCategoryMenu"]) {
    const [blur, fill] = await reduced.locator(selector).evaluate(el => {
      const style = getComputedStyle(el);
      return [style.backdropFilter, style.backgroundColor];
    });
    assert.equal(blur, "none");
    assert.match(fill, /^rgb\(/, "High-contrast video surfaces must be opaque");
  }
  await checkMenu(reduced, "contrast-types");
  await reduced.close();

  const local = await device(1280, 800, "light", true);
  await local.evaluate(() => gotoReference("2 Thessalonians 1"));
  const embed = local.waitForRequest("https://www.youtube-nocookie.com/embed/**");
  await local.click(".bv-open");
  await local.click('.bv-card[data-video-id="2-thessalonians"] .bv-watch');
  const request = await embed;
  assert.equal(request.headers().referer, "https://bigscreenbible.com/");
  assert.equal(new URL(request.url()).pathname, "/embed/kbPBDKOn1cc");
  assert.equal(await local.innerText(".bv-info h3"), "2 Thessalonians");
  await local.keyboard.press("Escape");
  assert.equal(await local.locator(".bv-dialog iframe").count(), 0);
  await local.keyboard.press("Escape");
  await local.waitForSelector(".bv-dialog", { state: "detached" });
  await local.goto("https://bigscreenbible.com/assets/video-player.html#unknown");
  assert.equal(await local.locator("iframe").count(), 0);
  await local.close();

  // Phases 1 & 2: Big Screen full-screen player, themed library, dropdown, clicker keys, auto-fade, end return, offline.
  for (const theme of ["warm", "paper"]) {
    const big = await device(1280, 720, theme === "paper" ? "light" : "dark");
    await big.evaluate(t => {
      switchMode("big", { immediate: true });
      setPresentationTheme(t);
      revealPresentationControls();
    }, theme);
    await big.waitForSelector(".presentation.open.controls-visible .presentation-reference-controls .bv-open");
    await capture(big, "big-ref-" + theme);

    // Both audio and video icons remain visible when other Big Screen controls fade out.
    const fadedState = await big.evaluate(() => {
      const pres = document.querySelector(".presentation");
      pres.classList.remove("controls-visible");
      const audio = getComputedStyle(document.querySelector(".presentation-reference-controls .audio-bible-open"));
      const video = getComputedStyle(document.querySelector(".presentation-reference-controls .bv-open"));
      pres.classList.add("controls-visible");
      return {
        audioOpacity: audio.opacity,
        videoOpacity: video.opacity,
        videoPointerEvents: video.pointerEvents,
      };
    });
    assert.deepEqual(fadedState, { audioOpacity: "1", videoOpacity: "1", videoPointerEvents: "auto" });

    // Remember exact Big Screen passage & verse.
    const beforeBig = await big.evaluate(() => ({
      ref: state.reference, verse: state.verse, part: state.presentationPart,
    }));

    // Open the themed Big Screen carousel first, then launch the full-screen player.
    await big.click(".presentation-reference-controls .bv-open");
    await big.waitForSelector(".bv-dialog.bv-big:not(.bv-playing) .bv-carousel .bv-card");
    assert.equal(await big.locator(".bv-dialog iframe").count(), 0);
    await capture(big, "big-carousel-" + theme);
    await big.locator('.bv-card[data-video-id="genesis-1-11"] .bv-watch').focus();
    await big.keyboard.press("ArrowRight");
    assert.ok(await big.evaluate(() => document.activeElement?.closest(".bv-card")?.dataset.videoId === "sg-genesis"));
    await big.keyboard.press("ArrowLeft");
    assert.ok(await big.evaluate(() => document.activeElement?.closest(".bv-card")?.dataset.videoId === "genesis-1-11"));
    await big.click('.bv-card[data-video-id="genesis-1-11"] .bv-watch');
    await big.waitForSelector(".bv-dialog.bv-big.bv-playing iframe");
    await big.locator(".bv-dialog.bv-big.bv-playing").evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)));
    await capture(big, "big-player-" + theme);
    const bigDialog = big.locator(".bv-dialog.bv-big.bv-playing");
    assert.equal(await bigDialog.getAttribute("data-presentation-theme"), theme);
    assert.equal(await big.locator("#app").evaluate(el => getComputedStyle(el).filter), "none");
    const [stageBg, presBg] = await big.evaluate(() => [
      getComputedStyle(document.querySelector(".bv-dialog.bv-big.bv-playing")).backgroundColor,
      getComputedStyle(document.getElementById("presentation")).backgroundColor,
    ]);
    assert.equal(stageBg, presBg, "Big Screen video background must match presentation theme");
    const bigRect = await bigDialog.evaluate(el => {
      const r = el.getBoundingClientRect();
      return { w: r.width, h: r.height };
    });
    assert.ok(bigRect.w >= 1279 && bigRect.h >= 719, "Big Screen player must fill viewport");
    const bigSrc = await big.locator(".bv-dialog iframe").getAttribute("src");
    assert.equal(bigSrc, "https://www.youtube-nocookie.com/embed/GQI72THyO5I?playsinline=1&rel=0&autoplay=1&enablejsapi=1&origin=http%3A%2F%2Flocalhost");
    assert.ok(await big.locator(".bv-big-credit").isVisible());

    // Open the themed Big Screen library & verify Liquid Glass + site dropdown.
    await big.click("[data-video-back]");
    await big.click("[data-collection=Library]");
    await big.waitForSelector(".bv-dialog.bv-big:not(.bv-playing) .bv-row");
    assert.match(await big.locator(".bv-dialog.bv-big").evaluate(el => getComputedStyle(el).backdropFilter), /blur/);
    await capture(big, "big-library-" + theme);

    // Keyboard / clicker navigation must work inside library without advancing Scripture.
    await big.locator(".bv-filter input").focus();
    await big.keyboard.press("ArrowDown");
    assert.ok(await big.evaluate(() => document.activeElement?.classList.contains("bv-watch")));
    const firstTitle = await big.evaluate(() => document.activeElement.querySelector("strong").textContent);
    await big.keyboard.press("PageDown");
    const secondTitle = await big.evaluate(() => document.activeElement.querySelector("strong").textContent);
    assert.notEqual(secondTitle, firstTitle);
    await big.keyboard.press("PageUp");
    assert.equal(await big.evaluate(() => document.activeElement.querySelector("strong").textContent), firstTitle);
    assert.deepEqual(await big.evaluate(() => ({
      ref: state.reference, verse: state.verse, part: state.presentationPart,
    })), beforeBig);

    // ArrowLeft/ArrowRight switches collection tabs.
    await big.locator("[data-collection=Library]").focus();
    await big.keyboard.press("ArrowRight");
    assert.equal(await big.getAttribute("[data-collection=Saved]", "aria-pressed"), "true");
    await big.keyboard.press("ArrowLeft");
    assert.equal(await big.getAttribute("[data-collection=Library]", "aria-pressed"), "true");

    // Site dropdown menu matches Big Screen theme with Liquid Glass.
    await big.click("#bvCategoryToggle");
    await checkMenu(big, "big-types-" + theme);
    assert.ok(await big.locator("#bvCategoryMenu").evaluate(el => el.classList.contains("presentation-settings-choice-menu")));
    assert.match(await big.locator("#bvCategoryMenu").evaluate(el => getComputedStyle(el).backdropFilter), /blur/);
    const expectedScheme = theme === "paper" ? "light" : "dark";
    assert.equal(await big.locator("#bvCategoryMenu").evaluate(el => getComputedStyle(el).colorScheme), expectedScheme);
    await big.keyboard.press("Escape");

    // Return to player and test YouTube ended message closes player to exact verse/page.
    await big.click("[data-video-return]");
    await big.waitForSelector(".bv-dialog.bv-big.bv-playing iframe");
    if (theme === "warm") {
      // Simulate YouTube postMessage from the embedded iframe.
      await big.evaluate(() => {
        const frame = document.querySelector(".bv-dialog iframe");
        const fakeEvent = new MessageEvent("message", {
          data: JSON.stringify({ event: "onStateChange", data: 0 }),
          origin: "https://www.youtube-nocookie.com",
          source: frame.contentWindow,
        });
        window.dispatchEvent(fakeEvent);
      });
      await big.waitForSelector(".bv-dialog", { state: "detached" });
      assert.deepEqual(await big.evaluate(() => ({
        ref: state.reference, verse: state.verse, part: state.presentationPart,
      })), beforeBig);
    } else {
      await big.click("[data-video-close]");
      await big.waitForSelector(".bv-dialog", { state: "detached" });
    }

    // No-buttons mode hides the reference play button.
    await big.evaluate(() => setPresentationNoButtons(true));
    assert.equal(await big.locator(".presentation-reference-controls .bv-open").count(), 0);
    await big.evaluate(() => setPresentationNoButtons(false));
    await big.close();
  }

  // Big Screen mobile viewport check.
  const bigPhone = await device(390, 844, "dark");
  await bigPhone.evaluate(() => {
    switchMode("big", { immediate: true });
    setPresentationTheme("nocturne");
    revealPresentationControls();
  });
  await bigPhone.waitForSelector(".presentation-reference-controls .bv-open");
  await bigPhone.click(".presentation-reference-controls .bv-open");
  await bigPhone.click('.bv-card[data-video-id="genesis-1-11"] .bv-watch');
  await bigPhone.waitForSelector(".bv-dialog.bv-big.bv-playing iframe");
  await bigPhone.locator(".bv-dialog.bv-big.bv-playing").evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)));
  await capture(bigPhone, "big-player-mobile");
  assert.ok(await bigPhone.evaluate(() => {
    const info = document.querySelector(".bv-info h3").getBoundingClientRect();
    const credit = document.querySelector(".bv-big-credit").getBoundingClientRect();
    return info.bottom <= credit.top + 1;
  }), "Mobile title and corner credit must not overlap");
  await bigPhone.click("[data-video-close]");
  await bigPhone.waitForSelector(".bv-dialog", { state: "detached" });
  // The connection can drop after opening the picker but before pressing Play.
  await bigPhone.click(".presentation-reference-controls .bv-open");
  await bigPhone.evaluate(() => {
    Object.defineProperty(navigator, "onLine", { value: false, configurable: true });
  });
  await bigPhone.click('.bv-card[data-video-id="genesis-1-11"] .bv-watch');
  await bigPhone.waitForSelector(".bv-offline");
  assert.equal(await bigPhone.locator(".bv-dialog iframe").count(), 0);
  await bigPhone.click(".bv-offline button");
  await bigPhone.waitForSelector(".bv-dialog", { state: "detached" });
  await bigPhone.evaluate(() => render());
  assert.equal(await bigPhone.locator(".presentation-reference-controls .bv-open").count(), 0);
  await bigPhone.close();

  assert.deepEqual(errors, []);
  console.log("Video entry points, glass and classic finishes, category menu, preferences, plan progress, audio pause and reader position passed.");
} finally {
  await browser.close();
}
