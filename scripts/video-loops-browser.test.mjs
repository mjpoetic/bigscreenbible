import assert from "node:assert/strict";
import { existsSync, statSync } from "node:fs";
import { chromium } from "playwright-core";

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ serviceWorkers: "block" });
  const errors = [];
  let offline = false;
  const requests = [];
  page.setDefaultTimeout(6000);
  page.on("pageerror", error => { errors.push(error.message); console.error(error); });
  const origin = process.env.LOOP_ORIGIN || "http://localhost";
  // Supply an offline, silent chapter for actual Audio Bible play/pause events.
  const chapter = Buffer.alloc(44 + 8000 * 360, 128);
  chapter.write("RIFF");
  chapter.writeUInt32LE(chapter.length - 8, 4);
  chapter.write("WAVEfmt ", 8);
  chapter.writeUInt32LE(16, 16);
  chapter.writeUInt16LE(1, 20);
  chapter.writeUInt16LE(1, 22);
  chapter.writeUInt32LE(8000, 24);
  chapter.writeUInt32LE(8000, 28);
  chapter.writeUInt16LE(1, 32);
  chapter.writeUInt16LE(8, 34);
  chapter.write("data", 36);
  chapter.writeUInt32LE(chapter.length - 44, 40);
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    const path = url.pathname === "/" ? "index.html" : "." + url.pathname;
    if (url.pathname.endsWith(".mp4")) {
      requests.push(path);
      if (offline) return route.abort();
    }
    if (url.href === "https://media.example.org/loop.mp4") {
      // The host allows simple media playback but rejects anonymous CORS.
      if (route.request().headers().origin) return route.abort();
      return route.fulfill({ path: "assets/loops/gentle-ocean.mp4" });
    }
    if (url.protocol === "https:" && route.request().resourceType() === "media") {
      const start = Number(route.request().headers().range?.match(/bytes=(\d+)/)?.[1] || 0);
      return route.fulfill({ status: 206, contentType: "audio/wav", body: chapter.subarray(start),
        headers: { "accept-ranges": "bytes", "content-range": `bytes ${start}-${chapter.length - 1}/${chapter.length}` } });
    }
    if (url.origin !== origin || !existsSync(path)) return route.abort();
    return process.env.LOOP_ORIGIN ? route.continue() : route.fulfill({ path });
  });
  await page.addInitScript(() => {
    localStorage.setItem("bsb_ambient_preferences_v1", JSON.stringify({ sound: "pink", narration: false }));
    localStorage.setItem("lw_tutorial_seen", "true");
    localStorage.setItem("lw_start_verse_of_day", "false");
  });
  await page.goto(origin + "/?mode=big");
  const panel = page.locator(".presentation-video-settings");
  const play = async expected => page.waitForFunction(expected => {
    const video = document.querySelector(".presentation-background-video");
    return video?.src.includes(expected) && video.currentTime > 0 && video.loop && video.muted && !video.paused;
  }, expected);
  const open = async () => {
    await page.evaluate(() => {state.presentationControlsVisible = true;render();});
    await page.click("#presentationMotionToggle");
  };
  await open();
  assert.equal(requests.length, 0);
  await page.click("[data-motion-choice=video]");
  await play("northern-lights.mp4");
  const items = await page.evaluate(() => videoLoops.catalog);
  assert.equal(items.length, 6);
  assert.equal(await panel.locator("#loopAudio").count(), 0);
  assert(requests.every(path => path.endsWith("northern-lights.mp4")));
  for (const item of items) {
    assert.equal(statSync(item.src).size, item.bytes);
    await page.click('[data-loop="' + item.id + '"]');
    await play(item.id + ".mp4");
  }
  console.log("All six on-demand backgrounds play.");
  for (const width of [1280, 320, 390, 844]) {
    await page.setViewportSize({width, height: width === 844 ? 390 : 800});
    await page.waitForTimeout(320);
    await page.locator('[data-loop="northern-lights"]').scrollIntoViewIfNeeded();
    const popover = page.locator("#presentationSettingsPopover");
    if (process.env.LOOP_SHOTS) await page.screenshot({path:'/private/tmp/loop'+width+'.png'});
    assert(await popover.evaluate(el => el.scrollWidth <= el.clientWidth + 1 && el.getBoundingClientRect().left >= 0 && el.getBoundingClientRect().right <= innerWidth+1), "popover fits " + width);
  }
  await page.setViewportSize({width: 1100, height: 820});
  await page.waitForTimeout(400);
  const upload = page.locator("#loopFile");
  await upload.setInputFiles({name:"broken.mp4",mimeType:"video/mp4",buffer: Buffer.from("no video")});
  await panel.getByText(/Choose a playable/).waitFor();
  await play("blue-waves.mp4");
  const picker = page.waitForEvent("filechooser");
  await page.click("#chooseLoop");
  await (await picker).setFiles(process.env.LOOP_AUDIO_FILE || "assets/loops/gentle-ocean.mp4");
  await play("blob:");
  await panel.getByText("Temporary").waitFor();
  const audioToggle = panel.locator("#loopAudio");
  const video = page.locator(".presentation-background-video");
  assert.equal(await panel.locator("#loopVolume").inputValue(), "25");
  assert(await panel.locator("#loopDuck").isChecked());
  if (process.env.LOOP_SHOTS) {
    await panel.locator(".loop-audio").evaluate(el => el.scrollIntoView({block: "center"}));
    await page.waitForTimeout(250);
    await page.screenshot({path: "/private/tmp/loop-audio.png"});
  }
  await audioToggle.check();
  await page.evaluate(() => render());
  assert(await audioToggle.isChecked());
  assert(await video.evaluate(el => !el.muted && el.volume === .25 && el.loop && !el.paused));
  if (process.env.LOOP_AUDIO_FILE) await page.waitForFunction(() => document.querySelector(".presentation-background-video").webkitAudioDecodedByteCount > 0);
  await video.evaluate(el => { el.currentTime = el.duration - .15; });
  await page.waitForFunction(() => document.querySelector(".presentation-background-video").currentTime < 1);
  assert(await video.evaluate(el => !el.muted && !el.paused));
  await panel.locator("#loopVolume").fill("40");
  assert.equal(await video.evaluate(el => el.volume), .4);
  await page.evaluate(() => window.bsbAmbient.play());
  assert(await page.evaluate(() => bsbAmbient.active()));
  assert(await video.evaluate(el => el.muted && !el.paused));
  await page.evaluate(() => window.bsbAmbient.pause());
  assert(await video.evaluate(el => !el.muted && el.volume === .4));
  await page.evaluate(() => openAudioBible() && true);
  await page.waitForSelector("#audioBible.audio-playing");
  assert(await video.evaluate(el => !el.muted && Math.abs(el.volume - .08) < .001));
  await page.evaluate(() => document.querySelector("#audioBible audio").pause());
  await page.waitForFunction(() => document.querySelector(".presentation-background-video").volume === .4);
  await page.evaluate(() => document.querySelector("#audioBible audio").play());
  await page.waitForSelector("#audioBible.audio-playing");
  await panel.locator("#loopDuck").uncheck();
  assert.equal(await video.evaluate(el => el.volume), .4);
  await page.evaluate(() => document.querySelector("#audioBible").dismiss());
  assert(!/bsb-video-|loopVolume|loopDuck|loopAudio/.test(await page.evaluate(() => JSON.stringify(captureCloudSnapshot()))));
  console.log("Audio opt-in, volume, ambient priority and narration levels passed.");

  await page.reload();
  await play("blue-waves.mp4");
  await open();
  await page.check("#saveLoop");
  await upload.setInputFiles("assets/loops/peaceful-forest.mp4");
  await play("blob:");
  assert(!/peaceful-forest|blob:/.test(await page.evaluate(() => JSON.stringify(captureCloudSnapshot()))));
  await page.reload();
  await play("blob:");
  await open();
  await panel.getByText(/peaceful-forest.mp4/).waitFor();
  assert.equal(await panel.locator("#loopVolume").inputValue(), "40");
  assert(!await panel.locator("#loopDuck").isChecked());
  assert(!await audioToggle.isChecked());
  // Reproduce mobile browsers whose HTML video volume is read-only.
  const lockVolume = () => video.evaluate(el => {
    Object.defineProperty(el, "volume", { get: () => 1, set() {} });
    const context = ensureGameAudioContext();
    const original = context.createMediaElementSource.bind(context);
    context.createMediaElementSource = element => {
      const source = original(element);
      const connect = source.connect.bind(source);
      source.connect = gain => {
        element.testGain = gain.gain;
        return connect(gain);
      };
      context.createMediaElementSource = original;
      return source;
    };
  });
  await lockVolume();
  await audioToggle.check();
  assert(await video.evaluate(el => !el.muted && Math.abs(el.testGain.value - .4) < .001));
  await panel.locator("#loopVolume").fill("0");
  assert(await video.evaluate(el => el.muted && el.testGain.value === 0));
  await panel.locator("#loopVolume").fill("40");
  await audioToggle.uncheck();
  assert(await video.evaluate(el => el.muted && el.testGain.value === 0));
  await audioToggle.check();
  await page.evaluate(() => { state.authUser = {id: "different-profile"}; render(); });
  await play("blue-waves.mp4");
  assert(!/peaceful-forest.mp4/.test(await panel.innerText()));
  await page.evaluate(() => { state.authUser = null; render(); });
  await play("blob:");
  page.on("dialog", dialog => dialog.accept());
  await panel.locator("[data-remove-loop]").click();
  await play("blue-waves.mp4");
  console.log("Temporary, saved, invalid and account-isolated videos passed.");
  await page.click('[data-download-loop="blue-waves"]');
  await panel.getByText(/saved for offline playback/).waitFor();
  await play("blob:");
  offline = true;
  requests.length = 0;
  await page.reload();
  await play("blob:");
  assert.deepEqual(requests, []);
  offline = false;
  await open();
  await page.click("#loopStorage summary");
  await page.click("#clearLoops");
  await play("blue-waves.mp4");
  await page.click("#loopExternal summary");
  await page.fill("#presentationVideoUrl","https://youtube.com/watch?v=x");
  await page.click("#presentationVideoApply");
  await panel.getByText(/Enter a direct HTTPS/).waitFor();
  await page.fill("#presentationVideoUrl", "https://media.example.org/loop.mp4");
  await page.click("#presentationVideoApply");
  await play("media.example.org/loop.mp4");
  await audioToggle.check();
  assert(await video.evaluate(el => !el.muted && el.volume === .4));
  const old = await video.elementHandle();
  await page.evaluate(() => { state.mode = "reader"; state.presentationSettingsOpen = false; render(); });
  assert(await old.evaluate(el => el.paused && el.muted));
  await page.evaluate(() => { state.mode = "big"; render(); });
  await play("media.example.org/loop.mp4");
  await open();
  await lockVolume();
  await audioToggle.click();
  await panel.getByText(/host doesn’t allow audio/).waitFor();
  await play("media.example.org/loop.mp4");
  console.log("Mobile volume fallback and blocked cross-origin mixing passed.");
  await page.click('[data-loop="blue-waves"]');
  await play("blue-waves.mp4");
  assert.equal(await page.evaluate(() => captureCloudSnapshot().settings.presentationLoop), "blue-waves");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.waitForFunction(() => !document.querySelector(".presentation-background-video"));
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await play("blue-waves.mp4");
  console.log("Offline playback, download management, link validation and reduced motion passed.");
  assert.deepEqual(errors, []);
} finally { await browser.close(); }
