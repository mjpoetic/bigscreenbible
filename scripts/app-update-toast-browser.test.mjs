// Run with the Playwright Chromium headless shell installed.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { appRelease } from "./app-release.mjs";

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ serviceWorkers: "block", viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.setDefaultTimeout(6000);
  let release = appRelease({}, "2099.1.1.1");
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.origin !== "http://localhost") return route.abort();
    if (url.pathname === "/app-version.json") return route.fulfill({ json: release });
    if (url.pathname === "/" && url.searchParams.get("appUpdate") === release.version) {
      const body = readFileSync("index.html", "utf8").replace(/<meta name="app-version" content="[^"]+"/, `<meta name="app-version" content="${release.version}"`);
      return route.fulfill({ contentType: "text/html", body });
    }
    const path = url.pathname === "/" ? "index.html" : "." + url.pathname;
    return existsSync(path) ? route.fulfill({ path }) : route.abort();
  });
  await page.addInitScript(() => {
    localStorage.setItem("lw_tutorial_seen", "true");
    localStorage.setItem("lw_start_verse_of_day", "false");
    localStorage.setItem("lw_show_streak_popup", "false");
  });
  const toast = page.locator("#appUpdateNotice");
  const dot = page.locator(".app-update-indicator:visible").first();
  const dotColor = () => dot.evaluate(async el => {
    // Theme changes can briefly interpolate the old background color.
    await Promise.allSettled(el.getAnimations().filter(a => a.transitionProperty === "background-color").map(a => a.finished));
    return getComputedStyle(el).backgroundColor;
  });
  const publish = async (version, priority) => {
    release = appRelease(release, version, priority);
    await page.evaluate(() => checkForAppUpdate());
    await page.waitForFunction(v => state.appUpdateVersion === v, version);
  };
  const capture = async name => {
    if (process.env.UPDATE_SCREENSHOTS) await page.screenshot({ path: process.env.UPDATE_SCREENSHOTS + "/" + name + ".png" });
  };
  await page.goto("http://localhost/?mode=reader");
  await page.waitForFunction(() => state.appUpdateAvailable);
  assert.equal(await toast.count(), 0);
  assert.equal(await dotColor(), "rgb(25, 173, 99)");
  await capture("routine");
  await page.evaluate(() => { state.focusMode = true; render(); });
  await publish("2099.1.1.2", "feature");
  assert.equal(await toast.count(), 0);
  await publish("2099.1.1.3");
  await page.evaluate(() => { state.focusMode = false; render(); });
  await toast.waitFor();
  assert.equal(await dotColor(), "rgb(54, 137, 255)");
  assert.match(await toast.innerText(), /2099.1.1.3/);
  await toast.locator("button").first().focus();
  await page.waitForTimeout(400);
  await capture("feature");
  for (const [width, height] of [[320, 640], [640, 320], [1440, 900], [390, 844]]) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(250);
    const bounds = await toast.boundingBox();
    assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= width && bounds.y >= 0);
    assert.ok(bounds.y + bounds.height <= (await page.locator(".footer-region").boundingBox()).y);
    await capture("expanded-" + width);
  }
  // Keyboard focus holds the full options open past the eight-second mark.
  await page.waitForTimeout(8200);
  assert.ok(await toast.getByRole("button", { name: "Later" }).isVisible());
  await toast.locator("[data-app-update-later]").click();
  await toast.waitFor({ state: "detached" });
  await page.mouse.move(0, 0);
  await page.reload();
  await page.waitForFunction(() => state.appUpdateAvailable);
  assert.equal(await toast.count(), 0, "Reload respects Later");
  await publish("2099.1.1.4", "feature");
  assert.equal(await toast.count(), 0, "A second feature waits");
  await page.evaluate(() => {
    const key = "lw_app_announcement_feature";
    const saved = JSON.parse(localStorage.getItem(key));
    saved.shownAt -= 86400000;
    localStorage.setItem(key, JSON.stringify(saved));
    syncAppUpdateNotification();
  });
  await toast.waitFor();
  await page.waitForTimeout(400);
  await capture("feature-rest");
  await page.evaluate(() => render());
  await page.locator("#appUpdateNotice.is-compact").waitFor({ timeout: 9500 });
  await page.waitForTimeout(450);
  await capture("compact");
  assert.equal(await toast.evaluate(el => el.offsetHeight), 50);
  await toast.hover();
  await page.waitForTimeout(5100);
  assert.ok(await toast.getByRole("button", { name: "Dismiss update" }).isVisible());
  await page.mouse.move(0, 0);
  await toast.waitFor({ state: "detached", timeout: 6000 });
  assert.ok(await dot.isVisible());
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await publish("2099.1.1.5", "critical");
  await toast.waitFor();
  assert.equal(await dotColor(), "rgb(240, 65, 72)");
  assert.equal(await toast.evaluate(el => el.getAnimations().length), 0);
  await capture("critical");
  await toast.getByRole("button", { name: "Later" }).click();
  await publish("2099.1.1.6");
  assert.equal(await toast.count(), 0, "A patch does not repeat the critical announcement");
  await dot.locator("..").click();
  await page.locator(".settings-update-dot:visible").waitFor();
  assert.equal(await page.locator(".settings-update-dot:visible").first().evaluate(el => getComputedStyle(el).backgroundColor), await dotColor());
  await page.locator('[data-settings-page="app"]:visible').first().scrollIntoViewIfNeeded();
  await capture("settings");
  await page.locator('[data-settings-page="app"]:visible').first().click();
  await page.locator(".app-update-button:visible").first().waitFor();
  assert.match(await page.locator(".app-update-settings:visible").first().innerText(), /Critical update available/);
  await capture("update-controls");
  const passage = await page.evaluate(() => state.reference);
  await page.locator(".app-update-button:visible").first().click();
  await page.waitForFunction(v => appVersion === v && state.appUpdateVersion === v, release.version, { timeout: 15000 });
  assert.equal(await page.evaluate(() => state.reference), passage);
  assert.equal(await page.locator(".app-update-indicator").count(), 0);
  assert.equal(await toast.count(), 0);
  await publish("2099.1.1.7", "critical");
  await toast.getByRole("button", { name: "Update now" }).click();
  await page.waitForFunction(v => appVersion === v && state.appUpdateVersion === v, release.version, { timeout: 15000 });
  assert.equal(await page.evaluate(() => state.reference), passage);
  assert.equal(await toast.count(), 0);
  // Moderator membership is covered by moderator-access.test.mjs.
  await page.route("**/admin-preview-access.js*", route => route.fulfill({
    contentType: "application/javascript", body: "window.openAdminPreview = open => open();",
  }));
  await page.goto("http://localhost/?mode=reader&update-preview=1");
  await page.waitForSelector(".reader");
  const history = () => page.evaluate(() => Object.entries(localStorage).filter(([k]) => k.startsWith("lw_app_announcement")));
  const before = await history();
  const panel = page.locator(".update-preview");
  const play = async kind => {
    if (!(await panel.evaluate(el => el.open))) await panel.locator("summary").click();
    await panel.getByText(kind, { exact: true }).click();
    assert.equal(await panel.evaluate(el => el.open), false, kind);
  };
  await panel.getByText("Reset", { exact: true }).click();
  assert.ok(await panel.evaluate(el => el.open));
  await play("Routine");
  assert.ok(await dot.isVisible());
  assert.equal(await toast.count(), 0);
  for (const kind of ["Feature", "Feature", "Critical"]) {
    await play(kind);
    await toast.waitFor();
    assert.match(await toast.innerText(), new RegExp(kind));
    await toast.getByText("Later").click();
    await toast.waitFor({ state: "detached" });
  }
  await page.evaluate(() => { state.focusMode = true; render(); });
  await play("Routine");
  assert.equal(await toast.count(), 0);
  for (const kind of ["Feature", "Critical"]) {
    await play(kind);
    await toast.waitFor();
    assert.equal(await toast.getAttribute("data-update-priority"), kind.toLowerCase());
    assert.ok(await page.evaluate(() => state.focusMode));
    await toast.getByText("Later").click();
    await toast.waitFor({ state: "detached" });
  }
  assert.equal(await panel.getByRole("button", { name: "Demo toast", includeHidden: true }).count(), 0);
  await play("Feature");
  await toast.waitFor();
  await page.mouse.move(0, 0);
  await page.locator("#appUpdateNotice.is-compact").waitFor({ timeout: 9500 });
  await toast.waitFor({ state: "detached", timeout: 6500 });
  await page.evaluate(() => { state.focusMode = false; render(); });
  await play("Critical");
  await toast.getByText("Update now").click();
  assert.ok(await panel.isVisible());
  assert.equal(await dot.count(), 0);
  assert.deepEqual(await history(), before);
  assert.deepEqual(errors, []);
  console.log("Routine dots, deferred feature, persisted dismissal, cooldown, two stages, critical bypass and Settings passed.");
} finally {
  await browser.close();
}
