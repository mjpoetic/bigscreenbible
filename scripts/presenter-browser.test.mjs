// Run npx playwright-core install chromium --only-shell once before this test.
// Local pages, real app and Bible data. Simulate auth and transport and serve a silent recording.
// PostgreSQL channel authorization is covered in presenter-authorization.test.mjs.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { chromium } from "playwright-core";

const browser = await chromium.launch();
const context = await browser.newContext({ hasTouch: true, isMobile: true });
const errors = [];
// Exercise actual HTMLMediaElement play, seek, rate and pause without network audio.
const silence = Buffer.alloc(44 + 8000 * 2200, 128);
silence.write("RIFF");
silence.writeUInt32LE(silence.length - 8, 4);
silence.write("WAVEfmt ", 8);
silence.writeUInt32LE(16, 16);
silence.writeUInt16LE(1, 20);
silence.writeUInt16LE(1, 22);
silence.writeUInt32LE(8000, 24);
silence.writeUInt32LE(8000, 28);
silence.writeUInt16LE(1, 32);
silence.writeUInt16LE(8, 34);
silence.write("data", 36);
silence.writeUInt32LE(silence.length - 44, 40);
await context.route("**/*", route => {
  const url = new URL(route.request().url());
  if (url.pathname.endsWith("/bible-audio")) return route.fulfill({
    json: { url: "https://localhost/alternate.wav", selected: "hays", timings: [[16, 25], [17, 40], [18, 65]] },
    headers: { "access-control-allow-origin": "*" },
  });
  if (route.request().resourceType() === "media" && url.protocol === "https:") {
    const start = Number(route.request().headers().range?.match(/bytes=(\d+)/)?.[1] || 0);
    return route.fulfill({ status: 206, contentType: "audio/wav", body: silence.subarray(start),
      headers: { "accept-ranges": "bytes", "content-range": `bytes ${start}-${silence.length - 1}/${silence.length}` } });
  }
  const path = url.pathname === "/" ? "index.html" : "." + url.pathname;
  return url.host === "localhost" && existsSync(path) ? route.fulfill({ path }) : route.abort();
});

async function device(mode, width, height) {
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.on("pageerror", error => errors.push(error.message));
  await page.setViewportSize({ width, height });
  await page.goto("http://localhost/", { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => !dataLoading);
  await page.evaluate(mode => {
    const authClient = {
      realtime: { async setAuth() {} },
      channel(name, { config }) {
        if (!config.private || name !== "bsb-presentation:" + state.authUser.id) throw Error("Incorrect channel");
        const bus = new BroadcastChannel(name);
        window.transport = {
          bus,
          on(type, filter, handler) {
            bus.onmessage = e => {
              if (e.data.type === type && e.data.event === filter.event) handler(e.data);
            };
            return this;
          },
          subscribe(status) { this.status = status; status("SUBSCRIBED"); },
          async send(message) {
            if (message.payload.kind === "command") this.lastCommand = message;
            bus.postMessage(message);
          },
        };
        return window.transport;
      },
      async removeChannel(socket) { socket.bus.close(); },
    };
    Object.assign(state, {
      mode, authClient, authUser: { id: "account" }, versions: ["BSB"], reference: "John 3", verse: 16,
      presentationPart: 0, sharedPassage: null, isVerseOfDayActive: false, tutorialIntroVisible: false,
      tutorialActive: false, presentationControlsVisible: true, presentationSettingsOpen: mode === "big",
      settingsOpen: mode !== "big", focusMode: false,
    });
    render();
  }, mode);
  await page.locator("[data-presenter-open]:visible").first().click();
  return page;
}

try {
  const screen = await device("big", 1366, 768);
  const remote = await device("reader", 390, 844);
  const command = action => remote.click(`[data-command="${action}"]`);
  const waitRef = ref => remote.waitForFunction(value => document.querySelector("#pr-ref")?.textContent.includes(value), ref);
  const position = () => screen.evaluate(() => [state.reference, state.verse, state.versions[0], state.presentationPart]);
  const search = async text => {
    await remote.click("nav [data-do=search]");
    await remote.fill("#presenter input[type=search]", text);
    await remote.click("#presenter [type=submit]");
  };
  const start = async () => {
    if (await screen.locator("#pr-fullscreen").count()) await screen.uncheck("#pr-fullscreen");
    await screen.click("[data-do=start]");
    await remote.click("[data-display]");
    await remote.waitForSelector("#pr-preview svg");
    assert.equal(await screen.locator("button:visible").count(), 0);
  };

  await start();
  await waitRef("John 3:16");
  await command("blur");
  await screen.waitForFunction(() => {
    const filter = getComputedStyle(document.querySelector(".presentation-text")).filter;
    return filter.startsWith("blur") && parseFloat(filter.slice(5)) > 0 && parseFloat(filter.slice(5)) < 20;
  });
  await remote.waitForSelector('#pr-preview[data-mask="blur"]');
  await remote.waitForFunction(() => getComputedStyle(document.querySelector("#pr-image")).filter === "blur(6px)");
  await command("blur");
  await screen.waitForFunction(() => getComputedStyle(document.querySelector(".presentation-text")).filter === "none");
  await remote.evaluate(() => {
    const preview = document.querySelector("#pr-preview");
    const touch = x => new Touch({ identifier: 0, target: preview, clientX: x, clientY: 170 });
    preview.dispatchEvent(new TouchEvent("touchstart", { bubbles: true, touches: [touch(285)] }));
    preview.dispatchEvent(new TouchEvent("touchend", { bubbles: true, changedTouches: [touch(80)] }));
  });
  await screen.waitForSelector(".presentation-enter-next");
  await waitRef("John 3:17");
  assert.deepEqual(await position(), ["John 3", 17, "BSB", 0]);
  // Replay a stale packet. It must not move forward a second time.
  await remote.evaluate(() => transport.bus.postMessage(transport.lastCommand));
  await command("black");
  await screen.waitForFunction(() => {
    const opacity = Number(getComputedStyle(document.body, "::after").opacity);
    return opacity > 0 && opacity < 1;
  });
  await screen.waitForFunction(() => getComputedStyle(document.body, "::after").opacity === "1");
  assert.equal(await screen.evaluate(() => getComputedStyle(document.body, "::after").backgroundColor), "rgb(0, 0, 0)");
  await command("clear");
  await screen.waitForFunction(() => getComputedStyle(document.querySelector(".presentation-text")).opacity === "0");
  await command("clear");
  await command("freeze");
  await screen.waitForFunction(() => BSBPresenter.frozen);
  await screen.keyboard.press("ArrowRight");
  await command("freeze");
  await command("play");
  await screen.waitForFunction(() => {
    const audio = document.querySelector("#audioBible audio");
    return audio && !audio.paused && audio.currentTime >= 116.28;
  });
  assert.equal(await screen.locator("button:visible").count(), 0);
  assert.equal(await remote.locator("#audioBible").count(), 0);
  await command("pause");
  await screen.waitForFunction(() => document.querySelector("#audioBible audio").paused);
  await remote.selectOption("#pr-speed", "1.5");
  await screen.waitForFunction(() => document.querySelector("#audioBible audio").playbackRate === 1.5);
  await remote.selectOption("#pr-voice", "hays");
  await screen.waitForFunction(() => document.querySelector("#audioBible audio").currentSrc.endsWith("alternate.wav"));
  await command("resume");
  await screen.waitForFunction(() => !document.querySelector("#audioBible audio").paused);
  await screen.evaluate(() => { document.querySelector("#audioBible audio").currentTime = 66; });
  await waitRef("John 3:18");
  await command("stop");
  await screen.waitForSelector("#audioBible", { state: "detached" });
  await command("previous");
  await screen.waitForSelector(".presentation-enter-previous");
  await waitRef("John 3:17");
  await search("Romans 8:28-29 KJV");
  await remote.click("[data-do=add]");
  await search("Esther 8:9 BSB");
  await remote.click("[data-do=add]");
  assert.deepEqual(await position(), ["John 3", 17, "BSB", 0]);
  await remote.locator("[data-play]").first().click();
  await waitRef("Romans 8:28");
  assert.deepEqual(await position(), ["Romans 8", 28, "KJV", 0]);
  await command("play");
  await screen.waitForFunction(() => {
    const audio = document.querySelector("#audioBible audio");
    return audio && !audio.paused && audio.currentTime >= 2024.4 && audio.currentTime < 2034.05;
  });
  await command("freeze");
  await screen.waitForFunction(() => document.querySelector("#audioBible audio").paused);
  await command("freeze");
  await remote.selectOption("#pr-theme", "paper");
  await command("larger");
  await screen.waitForFunction(() => state.presentationTheme === "paper" && state.presentationTextScale > 1);
  await remote.click("nav [data-do=minimal]");
  await command("next");
  await waitRef("Romans 8:29");
  assert.equal(await screen.locator("#audioBible").count(), 0);
  await command("next");
  await waitRef("Esther 8:9");
  await command("next");
  await remote.waitForFunction(() => document.querySelector("#pr-page").textContent.startsWith("2 /"));
  assert.deepEqual(await position(), ["Esther 8", 9, "BSB", 1]);
  await remote.evaluate(() => transport.status("CHANNEL_ERROR"));
  assert.equal(await remote.locator("[data-command=next]").isDisabled(), true);
  await screen.evaluate(() => moveVerse(-1));
  await remote.evaluate(() => transport.status("SUBSCRIBED"));
  await remote.waitForFunction(() => document.querySelector("#pr-page").textContent.startsWith("1 /"));
  await remote.setViewportSize({ width: 1100, height: 750 });
  await remote.click("nav [data-do=remote]");
  assert.ok(await remote.isVisible(".pr-live") && await remote.isVisible(".pr-search"));
  await remote.click("[data-do=end]");
  await remote.click(".pr-ask [type=submit]");
  await remote.waitForSelector(".pr-lobby");
  assert.equal(await screen.evaluate(() => state.presentationNoButtons), false);

  await screen.click("#presentationSettingsToggle");
  await screen.click("[data-presenter-open]");
  await screen.emulateMedia({ reducedMotion: "reduce" });
  await start();
  await command("play");
  await screen.waitForFunction(() => document.querySelector("#audioBible audio")?.paused === false);
  await command("black");
  await screen.waitForFunction(() => document.documentElement.dataset.presenting === "black");
  assert.ok(await screen.evaluate(() => parseFloat(getComputedStyle(document.body, "::after").transitionDuration) <= 0.001));
  await screen.mouse.dblclick(600, 380);
  assert.equal(await screen.locator("#audioBible").count(), 0);
  await remote.waitForSelector(".pr-lobby");
  assert.equal(await screen.evaluate(() => document.documentElement.hasAttribute("data-presenting")), false);
  await remote.click("[data-do=prepare]");
  assert.equal(await remote.locator(".pr-item").count(), 2);
  await remote.evaluate(() => { state.authUser = null; render(); });
  assert.equal(await remote.locator("#presenter").count(), 0);
  assert.deepEqual(errors, []);
  console.log("Presenter discovery, No buttons, fades, blur, Audio Bible, freeze, queue, pagination, reconnect and recovery passed.");
} finally {
  await browser.close();
}
