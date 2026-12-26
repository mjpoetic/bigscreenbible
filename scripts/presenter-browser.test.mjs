// Run npx playwright-core install chromium --only-shell once before this test.
// Local pages, real app and Bible data. Only auth and transport are simulated.
// PostgreSQL channel authorization is covered in presenter-authorization.test.mjs.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { chromium } from "playwright-core";

const browser = await chromium.launch();
const context = await browser.newContext({ hasTouch: true, isMobile: true });
const errors = [];
await context.route("**/*", route => {
  const url = new URL(route.request().url());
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
  await command("next");
  await waitRef("John 3:17");
  assert.deepEqual(await position(), ["John 3", 17, "BSB", 0]);
  // Replay a stale packet. It must not move forward a second time.
  await remote.evaluate(() => transport.bus.postMessage(transport.lastCommand));
  await command("black");
  await screen.waitForFunction(() => getComputedStyle(document.body, "::after").opacity === "1");
  assert.equal(await screen.evaluate(() => getComputedStyle(document.body, "::after").backgroundColor), "rgb(0, 0, 0)");
  await command("clear");
  await screen.waitForFunction(() => getComputedStyle(document.querySelector(".presentation-text")).opacity === "0");
  await command("clear");
  await command("freeze");
  await screen.waitForFunction(() => BSBPresenter.frozen);
  await screen.keyboard.press("ArrowRight");
  await command("freeze");
  await search("Romans 8:28-29 KJV");
  await remote.click("[data-do=add]");
  await search("Esther 8:9 BSB");
  await remote.click("[data-do=add]");
  assert.deepEqual(await position(), ["John 3", 17, "BSB", 0]);
  await remote.locator("[data-play]").first().click();
  await waitRef("Romans 8:28");
  assert.deepEqual(await position(), ["Romans 8", 28, "KJV", 0]);
  await remote.selectOption("#pr-theme", "paper");
  await command("larger");
  await screen.waitForFunction(() => state.presentationTheme === "paper" && state.presentationTextScale > 1);
  await remote.click("nav [data-do=minimal]");
  await command("next");
  await waitRef("Romans 8:29");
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
  await start();
  await command("black");
  await screen.waitForFunction(() => document.documentElement.dataset.presenting === "black");
  await screen.mouse.dblclick(600, 380);
  await remote.waitForSelector(".pr-lobby");
  assert.equal(await screen.evaluate(() => document.documentElement.hasAttribute("data-presenting")), false);
  await remote.click("[data-do=prepare]");
  assert.equal(await remote.locator(".pr-item").count(), 2);
  await remote.evaluate(() => { state.authUser = null; render(); });
  assert.equal(await remote.locator("#presenter").count(), 0);
  assert.deepEqual(errors, []);
  console.log("Presenter discovery, No buttons, masks, freeze, queue, pagination, reconnect and recovery passed.");
} finally {
  await browser.close();
}
