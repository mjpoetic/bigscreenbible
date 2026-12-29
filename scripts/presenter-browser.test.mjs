// Run npx playwright-core install chromium --only-shell once before this test.
// Local pages, real app and Bible data. Simulate auth and transport and serve a silent recording.
// PostgreSQL channel authorization is covered in presenter-authorization.test.mjs.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { chromium } from "playwright-core";

const browser = await chromium.launch();
let secondBrowser;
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
const serve = route => {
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
};
await context.route("**/*", serve);

// Route by account topic across isolated browser profiles, like Realtime.
const clients = new Set();
async function device(mode, width, height, { tab, profile = context, account = "account" } = {}) {
  const page = tab || await profile.newPage();
  clients.add(page);
  page.on("close", () => clients.delete(page));
  await page.exposeFunction("broadcast", (name, message) => Promise.all(
    [...clients].filter(client => client !== page).map(client => client.evaluate(([topic, packet]) => {
      if (window.transport?.name === topic) transport.receive(packet);
    }, [name, message]))));
  page.setDefaultTimeout(8000);
  page.on("pageerror", error => errors.push(error.message));
  await page.setViewportSize({ width, height });
  if (!tab) await page.goto("http://localhost/", { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => typeof dataLoading !== "undefined" && !dataLoading);
  await page.evaluate(({ mode, account }) => {
    const authClient = {
      realtime: { async setAuth() {} },
      channel(name, { config }) {
        if (!config.private || name !== "bsb-presentation:" + state.authUser.id) throw Error("Incorrect channel");
        window.transport = {
          name,
          on(type, filter, handler) {
            this.receive = packet => {
              if (packet.type === type && packet.event === filter.event) handler(packet);
            };
            return this;
          },
          subscribe(status) { this.status = status; status("SUBSCRIBED"); },
          async send(message) {
            if (message.payload.kind === "command") this.lastCommand = message;
            await window.broadcast(name, message);
          },
        };
        return window.transport;
      },
      async removeChannel(socket) { if (socket === window.transport) delete window.transport; },
    };
    Object.assign(state, {
      mode, authClient, authUser: { id: account }, versions: ["BSB"], reference: "John 3", verse: 16,
      bookmarks: ["John 3:16"],
      presentationPart: 0, sharedPassage: null, isVerseOfDayActive: false, tutorialIntroVisible: false,
      tutorialActive: false, presentationControlsVisible: true, presentationSettingsOpen: mode === "big",
      settingsOpen: mode !== "big", focusMode: false,
    });
    render();
  }, { mode, account });
  if (!tab && mode === "big") await page.locator("[data-presenter-open]:visible").first().click();
  return page;
}

try {
  const study = await device("reader", 1200, 800, { account: "study" });
  for (const mode of ["reader", "parallel"]) {
    await study.evaluate(mode => {
      Object.assign(state, { mode, settingsOpen: true, paragraphLayout: true, versions: ["BSB", "KJV"], selectedVerses: [] });
      render();
    }, mode);
    assert.equal(await study.locator("[data-presenter-open]:visible").count(), 0);
    await study.evaluate(() => { state.settingsOpen = false; render(); });
    if (mode === "reader") await study.click('[data-verse-actions="16"]');
    else await study.evaluate(() => { state.selectedVerses = [16, 17, 19]; render(); });
    const toolbar = mode === "reader" ? ".verse-action-menu" : ".selection-bar";
    const queue = study.locator(toolbar + " [data-menu-queue]");
    await queue.waitFor({ state: "attached" });
    assert.equal(await queue.isVisible(), false);
    await study.click(toolbar + " [data-customize-toolbar]");
    await study.click("[data-row=data-menu-queue] [data-control]");
    await study.click(".toolbar-customizer [data-done]");
    await study.evaluate(() => { closeVerseActionMenu(true); render(); });
    if (mode === "reader") await study.click('[data-verse-actions="16"]');
    await queue.click();
  }
  await study.evaluate(() => {
    Object.assign(state, { mode: "big", presentationSettingsOpen: true, selectedVerses: [] });
    render();
  });
  await study.click("[data-presenter-open]");
  await study.click("[data-do=prepare]");
  assert.deepEqual(await study.locator(".pr-item [data-do=preview]").evaluateAll(items => items.map(item => item.firstChild.textContent)), ["John 3:16", "John 3:16-17, 19"]);
  await study.close();
  const screen = await device("big", 1366, 768);
  const remote = await device("big", 390, 844);
  const command = action => remote.click(`[data-command="${action}"]`);
  const choose = async (key, option) => {
    await remote.click(`#pr-${key}Toggle`);
    await remote.click(`#pr-${key}Menu [data-settings-choice-value="${option}"]`);
  };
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
  assert.equal(await remote.locator("#presenter select:visible").count(), 0);
  assert.equal(await remote.locator("#presenter .settings-choice-toggle").count(), 7);
  await remote.click("#pr-versionToggle");
  const versions = remote.locator("#pr-versionMenu");
  assert.ok(await versions.locator(".bible-version-group").count() > 1);
  assert.equal(await versions.locator("select").count(), 0);
  assert.ok(await versions.evaluate(menu => {
    const search = menu.querySelector("input");
    const recent = menu.querySelector(".recent-bible-versions");
    const list = menu.querySelector('[role="listbox"]');
    const top = element => element.getBoundingClientRect().top;
    const before = [top(search), top(recent)];
    list.scrollTop = 200;
    return list.scrollTop > 0 && top(search) === before[0] && top(recent) === before[1];
  }));
  await versions.locator(".bible-language-picker").click();
  await versions.getByText("Español", { exact: true }).first().click();
  assert.equal(await versions.locator(".bible-version-group:visible").count(), 1);
  await versions.locator(".bible-language-picker").click();
  await versions.getByText("All languages", { exact: true }).click();
  const versionSearch = versions.locator("input");
  await versionSearch.fill("King James Version");
  await remote.evaluate(() => render());
  assert.equal(await versionSearch.inputValue(), "King James Version");
  await versions.locator('[data-settings-choice-value="KJV"]').click();
  await waitRef("KJV");
  await choose("version", "BSB");
  await waitRef("BSB");
  await remote.click("nav [data-do=search]");
  await remote.click("#pr-editionToggle");
  await remote.fill("#pr-editionMenu input", "zzznomatch");
  await remote.waitForSelector("#pr-editionMenu [role=status]:visible");
  await remote.fill("#pr-editionMenu input", "kjv");
  await remote.keyboard.press("Enter");
  assert.equal(await remote.inputValue("#pr-edition"), "KJV");
  await choose("bookmark", "John 3:16");
  await remote.waitForSelector("#pr-results [data-do=add]");
  assert.deepEqual(await position(), ["John 3", 16, "BSB", 0]);
  await remote.click("nav [data-do=remote]");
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
  await remote.evaluate(() => transport.send(transport.lastCommand));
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
  await choose("speed", "1.5");
  await screen.waitForFunction(() => document.querySelector("#audioBible audio").playbackRate === 1.5);
  await choose("voice", "hays");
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
  await choose("theme", "paper");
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
  await remote.click("[data-do=new]");
  await remote.fill(".pr-ask input", "Evening");
  await remote.click(".pr-ask [type=submit]");
  assert.equal(await remote.locator("#pr-listToggle").innerText(), "Evening");
  await choose("list", "1");
  assert.equal(await remote.locator(".pr-item").count(), 2);
  await remote.evaluate(() => { state.authUser = null; render(); });
  assert.equal(await remote.locator("#presenter").count(), 0);

  await screen.click("#presentationSettingsToggle");
  await screen.click("[data-presenter-open]");
  const opened = context.waitForEvent("page");
  await screen.click(".pr-tabs a");
  const tab = await device("big", 1180, 800, { tab: await opened });
  await tab.waitForSelector("#pr-connection");
  assert.equal(await tab.locator("[data-do=start]").count(), 0);
  if (await screen.locator("#pr-fullscreen").count()) await screen.uncheck("#pr-fullscreen");
  await screen.click("[data-do=start]");
  await tab.waitForSelector("#pr-preview svg");
  assert.equal(await tab.evaluate(() => location.hash), "");
  assert.ok(await tab.isVisible(".pr-live") && await tab.isVisible(".pr-search"));
  // Simulate background tab throttling, including suspended animation frames.
  await screen.emulateMedia({ reducedMotion: "no-preference" });
  await screen.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    window.originalRAF = window.requestAnimationFrame;
    window.requestAnimationFrame = () => 0;
  });
  await tab.click("[data-command=previous]");
  await tab.waitForFunction(() => document.querySelector("#pr-page").textContent.startsWith("1 /")
    && document.querySelector("#pr-link").textContent === "Connected");
  await tab.click("[data-command=black]");
  await tab.waitForSelector('#pr-preview[data-mask="black"]');
  await screen.evaluate(() => { delete document.hidden; window.requestAnimationFrame = window.originalRAF; });
  secondBrowser = await chromium.launch();
  const other = await secondBrowser.newContext();
  await other.route("**/*", serve);
  const second = await device("big", 1024, 768, { profile: other });
  await second.click("[data-display]");
  await second.waitForSelector('#pr-preview[data-mask="black"]');
  await second.click("[data-command=black]");
  await tab.waitForSelector('#pr-preview[data-mask="live"]');
  assert.equal(await screen.evaluate(() => document.documentElement.dataset.presenting), "live");
  await second.evaluate(() => { state.authUser = { id: "different" }; render(); });
  await second.evaluate(() => { state.presentationSettingsOpen = true; render(); });
  await second.locator("[data-presenter-open]:visible").first().click();
  await second.waitForSelector("#pr-connection");
  await tab.click("[data-command=blur]");
  await tab.waitForSelector('#pr-preview[data-mask="blur"]');
  assert.equal(await second.locator("[data-display]").count(), 0);
  assert.deepEqual(errors, []);
  console.log("Presenter menus, version search, new tab pairing, background control, browser isolation, audio and display tests passed.");
} finally {
  await secondBrowser?.close();
  await browser.close();
}
