// Install the test browser once with npx playwright-core install chromium --only-shell.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { chromium } from "playwright-core";

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ serviceWorkers: "block" });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    const path = url.pathname === "/" ? "index.html" : "." + url.pathname;
    return url.origin === "http://localhost" && existsSync(path) ? route.fulfill({ path }) : route.abort();
  });
  page.setDefaultTimeout(6000);
  await page.setViewportSize({ width: 375, height: 667 });
  await page.addInitScript(() => {
    Object.defineProperty(Notification, "permission", { get: () => "default" });
    window.requests = 0;
    Notification.requestPermission = async () => { window.requests++; return "denied"; };
  });
  for (const accept of [false, true]) {
    await page.goto("http://localhost/");
    await page.click("#dismissTutorialPrompt");
    await page.waitForSelector("#enablePushPrompt");
    const prompt = await page.innerText(".push-consent-card");
    assert.match(prompt, /No account required/);
    assert.doesNotMatch(prompt, /Friend activity/);
    assert.equal(await page.evaluate(() => window.requests), 0);
    await page.click(accept ? "#enablePushPrompt" : "#dismissPushPrompt");
    await page.waitForSelector(".push-consent-card", { state: "detached" });
    assert.equal(await page.evaluate(() => window.requests), Number(accept));
    await page.reload();
    await page.waitForFunction(() => state.pushInitialized && !dataLoading);
    assert.equal(await page.locator(".push-consent-card").count(), 0);
    await page.evaluate(() => localStorage.clear());
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
