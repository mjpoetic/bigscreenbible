// Install the test browser once with npx playwright-core install chromium --only-shell.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { chromium } from "playwright-core";

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ serviceWorkers: "block", reducedMotion: "reduce" });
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
  await page.setViewportSize({width:390,height:780});
  await page.goto("http://localhost/?mode=reader");
  await page.waitForSelector(".reader");
  const toast = page.locator("#offlineReaderStatus");
  assert.equal(await toast.count(), 0, "Ordinary web readers have no offline notice");
  await page.evaluate(() => {
    dismissStreakPopup();
    setReferenceFromString("John 3:16");
    window.dispatchEvent(new Event("bsb-before-offline-navigation"));
  });
  await page.addInitScript(() => {
    window.bsbOffline = { active: true, ready() {}, reconnect() { window.returnRequested = true; } };
    window.messages = [];
    new MutationObserver(() => {
      const message = document.getElementById("toast")?.textContent;
      if (message) window.messages.push(message);
    }).observe(document, { subtree: true, childList: true });
  });
  await page.reload();
  await page.waitForSelector(".reader");

  assert.equal(await page.evaluate(() => state.reference), "John 3");
  const action = toast.getByRole("button", { name: "Return Online" });
  const toggle = toast.locator(".offline-toggle");
  await action.waitFor({ state: "visible" });
  const setReaderState = values => page.evaluate(values => {
    Object.assign(state, values);
    syncOfflineStatus();
  }, values);
  await setReaderState({ settingsOpen: true });
  assert.equal(await toast.isVisible(), false);
  await setReaderState({ settingsOpen: false, mode: "big", presentationControlsVisible: false });
  assert.equal(await toast.isVisible(), false);
  await setReaderState({ mode: "reader" });
  assert.ok(await action.isVisible());
  await action.waitFor({ state: "hidden", timeout: 8000 });
  assert.equal(await toggle.getAttribute("aria-expanded"), "false");
  assert.doesNotMatch(await page.evaluate(() => window.messages.join(" ")), /updated to version|refreshed/i);
  await toggle.focus();
  await page.keyboard.press("Enter");
  assert.equal(await toggle.getAttribute("aria-expanded"), "true");
  await action.waitFor({ state: "visible" });
  await page.keyboard.press("Tab");
  assert.ok(await action.evaluate(button => document.activeElement === button));
  await page.keyboard.press("Enter");
  assert.ok(await page.evaluate(() => window.returnRequested));
  const restore = () => page.evaluate(() => window.dispatchEvent(new Event("bsb-online-available")));
  await restore();
  const stay = toast.getByRole("button", { name: "Stay Offline" });
  await stay.waitFor({ state: "visible" });
  await page.setViewportSize({ width: 320, height: 640 });
  const bounds = await toast.boundingBox();
  assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= 320);
  await page.setViewportSize({ width: 640, height: 320 });
  await setReaderState({ settingsOpen: true });
  assert.equal(await stay.isVisible(), false);
  await setReaderState({ settingsOpen: false });
  const offer = await toast.boundingBox();
  assert.ok(offer.y >= 0 && offer.y + offer.height <= 320);
  await stay.click();
  await restore();
  assert.equal(await stay.isVisible(), false);
  assert.equal(await action.isVisible(), false);
  await toggle.click();
  assert.ok(await action.isVisible(), "Return Online is still available after staying offline");
  await page.evaluate(() => stageAppUpdatePositionRestore(null, appVersion));
  await page.waitForFunction(() => window.messages.some(message => message.includes("Updated to version")));
  // Reduced motion should finish immediately. With motion enabled, inspect
  // the actual midpoint without depending on the speed of the test machine.
  await toggle.click();
  assert.equal((await toast.boundingBox()).width, 50);
  assert.equal(await toast.evaluate(el => el.getAnimations().length), 0);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const widths = await toast.evaluate(el => {
    const start = el.offsetWidth;
    el.querySelector(".offline-toggle").click();
    const transition = el.getAnimations().find(a => a.transitionProperty === "width");
    transition.pause();
    transition.currentTime = transition.effect.getTiming().duration / 2;
    const middle = el.offsetWidth;
    transition.finish();
    return [start, middle, el.offsetWidth];
  });
  assert.ok(widths[0] < widths[1] && widths[1] < widths[2], widths.join(" → "));
  assert.deepEqual(errors, []);
  console.log("Offline toast collapse, reopen, reconnect and one-time offer passed.");
} finally {
  await browser.close();
}
