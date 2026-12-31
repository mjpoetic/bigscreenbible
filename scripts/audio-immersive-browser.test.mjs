// Install the test browser once with npx playwright-core install chromium --only-shell.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { chromium } from "playwright-core";

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ serviceWorkers: "block" });
  page.setDefaultTimeout(7000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    const path = url.pathname === "/" ? "index.html" : "." + url.pathname;
    return url.origin === "http://localhost" && existsSync(path) ? route.fulfill({ path }) : route.abort();
  });
  await page.addInitScript(() => {
    localStorage.setItem("lw_tutorial_seen", "true");
    localStorage.setItem("lw_start_verse_of_day", "false");
  });
  await page.goto("http://localhost/?mode=big");
  await page.waitForSelector(".presentation.open .presentation-copy");
  await page.evaluate(async () => {
    await loadBibleVersion("WEB");
    rebuildBibleData();
    setReferenceFromString("John 3:1");
    state.versions = ["WEB"];
    state.presentationBackgroundMotion = "off";
    render();
    // Drive the actual player UI and timeupdate loop without a network recording.
    const media = HTMLMediaElement.prototype;
    Object.defineProperties(media, {
      paused: { get() { return !this.running; } },
      duration: { get() { return 322.4; } },
      currentTime: { get() { return this.seconds || 0; }, set(n) { this.seconds = n; } },
      readyState: { get() { return 4; } },
      src: { set(url) { this.recording = url; queueMicrotask(() => this.dispatchEvent(new Event("loadedmetadata"))); }, get() { return this.recording; } },
    });
    media.play = async function () { this.running = true; this.dispatchEvent(new Event("play")); };
    media.pause = function () { this.running = false; this.dispatchEvent(new Event("pause")); };
    openAudioBible();
  });
  const player = page.locator("#audioBible");
  const tick = seconds => page.evaluate(seconds => {
    const audio = document.querySelector("#audioBible audio");
    audio.currentTime = seconds;
    audio.dispatchEvent(new Event("timeupdate"));
    return [state.verse, state.presentationPart];
  }, seconds);
  const select = async mode => {
    await player.locator("[data-expand]").click();
    await player.locator('[data-listen="' + mode + '"]').click();
  };
  // The estimate advances before the recording at this boundary. Exercise
  // both sides, including seeking backwards, so a fallback cannot pass.
  assert.equal(await player.locator('[data-listen="follow"]').textContent(), "Follow audio");
  assert.equal(await player.locator("[data-adjust]").evaluate(el => el.hidden), true);
  assert.equal((await tick(70.5))[0], 7);
  const target = await tick(72);
  assert.equal(target[0], 8);
  await page.evaluate(() => { state.verse = 2; render(); });
  assert.deepEqual(await tick(72), target, "Follow recovers from a stale display");
  await select("immersive");
  assert.equal((await tick(70.5))[0], 7);
  assert.deepEqual(await tick(72), target);
  await player.evaluate(el => el.playFromVerse(16));
  assert.equal(await player.locator("audio").evaluate(el => el.currentTime), 133.53);
  const idle = async () => {
    await page.waitForFunction(() => {
      const player = document.querySelector("#audioBible");
      const hidden = selector => getComputedStyle(document.querySelector(selector)).opacity === "0";
      return player.classList.contains("audio-dim") &&
        ["#audioBible", ".presentation-actions", ".presentation-search-slot", ".presentation-media-actions",
          ".presentation-bottom"].every(hidden);
    }, null, { timeout: 6500 });
    assert.ok(await page.locator(".listening-light").isVisible());
    assert.equal(await page.locator(".presentation-copy").count(), 1);
  };
  await idle();
  await tick(120);
  await idle();
  await page.mouse.move(310, 360);
  await player.locator("[data-expand]").click();
  await player.locator('[data-listen="manual"]').click();
  assert.ok(await page.locator(".listening-light").isHidden());
  const manual = await tick(120);
  assert.deepEqual(await tick(160), manual);
  await player.locator('[data-listen="follow"]').click();
  assert.notDeepEqual(await tick(160), manual);
  await player.locator("[data-stop]").click();

  // Reader and Parallel should use the same recording clock as Big Screen.
  for (const mode of ["reader", "parallel"]) {
    await page.evaluate(mode => {
      state.mode = mode;
      state.versions = ["WEB", "BSB"];
      render();
      openAudioBible(true);
    }, mode);
    for (const [seconds, verse] of [[70.5, "7"], [71, "8"], [133.6, "16"]]) {
      await tick(seconds);
      assert.equal(await page.locator(".audio-follow-row").getAttribute("data-verse"), verse, mode);
    }
    await player.locator("[data-stop]").click();
  }

  // Exercise the remote ESV path with synthetic text and no timing metadata.
  await page.route("**/bible-audio?**", route => route.fulfill({
    json: { url: "https://example.org/recording.mp3", timings: [] },
  }));
  await page.setViewportSize({width:390,height:844});
  await page.emulateMedia({reducedMotion:"reduce"});
  await page.evaluate(() => {
    state.mode = "big";
    state.verse = 1;
    state.versions = ["ESV"];
    state.presentationTheme = "paper";
    state.presentationBackgroundMotion = "aurora";
    const verses = Array.from({length:36}, (_, i) => ({
      n: i + 1, text: "A short sample for testing the playback clock.",
    }));
    cacheRemoteVersionChapter("ESV", state.reference, { verses });
    render();
    openAudioBible();
  });
  await page.waitForSelector("#audioBible.audio-playing");
  assert.equal(await player.locator('[data-listen="follow"]').textContent(), "Follow (estimated)");
  const remote = await tick(110);
  assert.equal(remote[0], 13);
  await select("immersive");
  assert.deepEqual(await tick(110), remote);
  await idle();
  assert.equal(await page.locator(".listening-light").evaluate(el =>
    getComputedStyle(el, "::before").animationName), "none");
  assert.ok(await page.locator(".presentation-motion").isVisible());
  await page.dispatchEvent(".presentation-copy", "pointerdown", {pointerType:"touch"});
  assert.equal(await player.evaluate(el=>el.classList.contains("audio-dim")),false);
  await player.locator("[data-mini-play]").click();
  assert.equal(await player.evaluate(el=>el.classList.contains("audio-playing")),false);
  assert.deepEqual(errors, []);
  console.log("WEB and simulated ESV follow, manual browsing, immersive idle, wake and reduced motion passed.");
} finally { await browser.close(); }
