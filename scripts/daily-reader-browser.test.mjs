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
  await page.addInitScript(() => {
    localStorage.setItem("lw_theme","dark");
    localStorage.setItem("lw_tutorial_seen", "true");
    localStorage.setItem("lw_bible_return_learned", "true");
    localStorage.setItem("lw_start_verse_of_day", "false");
  });
  await page.goto("http://localhost/?mode=reader");
  await page.waitForSelector("#app");
  await page.evaluate(async () => {
    setReferenceFromString("John 14:1-3");
    state.verseOfDayItem = {
      reference: "John 14:1-3",
      sourceUrl: "https://www.verseoftheday.com/en/12282026/",
    };
    state.selectedVerses = [];
    state.isVerseOfDayActive = true;
    render();
    await document.fonts.ready;
  });

  for (const [width, height] of [[390, 720], [1440, 720], [1280, 720], [800, 440]]) {
    await page.setViewportSize({ width, height });
    await page.waitForFunction(() => document.querySelector(".daily-fitted"));
    // Allow the responsive side toolbar and Reader width transitions to finish.
    await page.waitForTimeout(600);
    const layout = await page.evaluate(() => {
      const daily = document.querySelector(".verse-of-day-reader");
      const credit = daily.querySelector(".reader-attribution strong").getBoundingClientRect();
      const reference = daily.querySelector("h1").getBoundingClientRect();
      const copy = daily.querySelector(".verse-of-day-copy");
      return {
        above: credit.bottom <= reference.top,
        left: Math.abs(credit.left - copy.getBoundingClientRect().left) < 1,
        larger: parseFloat(getComputedStyle(copy).fontSize) > computedTextFonts().verse,
        fits: daily.getBoundingClientRect().bottom <= daily.parentElement.getBoundingClientRect().bottom,
      };
    });
    assert.ok(layout.above && layout.left && layout.larger, JSON.stringify(layout));
    if (height >= 720) assert.ok(layout.fits, String(width));
  }
  assert.deepEqual(errors, []);
  console.log("Daily Reader credit, passage sizing and resize checks passed.");
} finally {
  await browser.close();
}
