// Uses the same Playwright headless shell as daily-reader-browser.test.mjs.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { chromium } from "playwright-core";

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ isMobile: true, hasTouch: true, serviceWorkers: "block" });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    const path = url.pathname === "/" ? "index.html" : "." + url.pathname;
    return url.origin === "http://localhost" && existsSync(path) ? route.fulfill({ path }) : route.abort();
  });
  await page.addInitScript(() => {
    localStorage.setItem("lw_tutorial_seen", "true");
    localStorage.setItem("lw_bible_return_learned", "true");
    localStorage.setItem("lw_show_streak_popup", "false");
    localStorage.setItem("lw_start_verse_of_day", "false");
    localStorage.setItem("lw_versions", '["BSB","KJV","WEB"]');
  });
  for (const [width, height, platform] of [
    [731, 411, "android"], [568, 320, "android"], [411, 731, "android"],
    [812, 375, "ios"], [390, 844, "ios"], [915, 412, "android"],
    [960, 600, "android"], [1280, 800, "android"], [1440, 900, "web"],
  ]) {
    await page.setViewportSize({ width, height });
    await page.goto("http://localhost/?mode=parallel");
    await page.waitForSelector(".parallel-row[data-verse] .parallel-copy");
    await page.evaluate(async platform => {
      const root = document.documentElement;
      root.dataset.readerPlatform = platform;
      if (platform === "android") root.dataset.androidEdgeToEdge = "true";
      if (innerWidth > innerHeight && innerWidth < 1000) {
        root.style.setProperty("--app-safe-area-left", "39px");
        root.style.setProperty("--app-safe-area-right", "20px");
      }
      await document.fonts.ready;
    }, platform);
    for (const size of ["", "34px"]) {
      const metrics = await page.evaluate(async size => {
        const table = document.querySelector(".parallel-table");
        if (size) table.style.setProperty("--parallel-font", size);
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const region = document.querySelector(".scripture");
        const row = document.querySelector(".parallel-row[data-verse]");
        const boxes = [...row.querySelectorAll(".parallel-copy")].map(cell => cell.getBoundingClientRect());
        const targets = [region, table, ...table.querySelectorAll(".parallel-row, .parallel-copy, .parallel-head")];
        return {
          overflow: Math.max(...targets.map(el => el.scrollWidth - el.clientWidth)),
          count: boxes.length,
          stacked: boxes[1].top >= boxes[0].bottom - 1,
          clipped: boxes.at(-1).right > region.getBoundingClientRect().right + 1,
        };
      }, size);
      const label = JSON.stringify({ width, height, platform, size, metrics });
      assert.ok(metrics.overflow <= 1 && !metrics.clipped, label);
      assert.equal(metrics.count, width <= 840 || (width <= 1024 && height <= 560) ? 2 : 3, label);
      assert.equal(metrics.stacked, width <= 840 && height > width, label);
    }
    console.log(platform, width, height, "normal and large type passed");
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
