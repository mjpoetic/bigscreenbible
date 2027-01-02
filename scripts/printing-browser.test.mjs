// Install the test browser once with npx playwright-core install chromium --only-shell.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { chromium } from "playwright-core";

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ serviceWorkers: "block", hasTouch: true, viewport: { width: 440, height: 956 } });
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
  await page.waitForFunction(() => typeof annotationFiles !== "undefined" && currentChapter()?.verses?.length);

  async function printPages() {
    const pdf = await page.pdf({ format: "Letter" });
    return pdf.toString("latin1").match(/\/Type\s*\/Page\b/g)?.length ?? 0;
  }

  async function choose(field, option) {
    const trigger = page.getByRole("button", { name: new RegExp("^" + field + ",") });
    await trigger.tap();
    const menu = page.getByRole("listbox", { name: field });
    await menu.evaluate(el => Promise.allSettled(el.getAnimations().map(animation => animation.finished)));
    const item = menu.getByRole("option", { name: option, exact: true });
    const box = await item.boundingBox();
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    assert.equal(await trigger.getAttribute("aria-label"), field + ", " + option);
    assert.equal(await trigger.getAttribute("aria-expanded"), "false");
    assert.equal(await menu.count(), 0);
  }

  for (const layout of ["standard", "paragraph", "big-screen"]) {
    for (const passage of ["Joshua 1:9", "Psalm 119:1-50"]) {
      const single = passage === "Joshua 1:9";
      await page.evaluate(({ layout, passage }) => {
        setReferenceFromString(passage);
        state.notes["Joshua 1:9"] = "Test note";
        state.printLayout = layout;
        state.printVerseNumbers = true;
        render();
      }, { layout, passage });
      const checkPages = count => assert.ok(single ? count === 1 : count > 1,
        `${layout} ${passage} printed ${count} pages`);
      checkPages(await printPages());
      await page.evaluate(() => annotationFiles.open("print"));
      assert.equal(await page.locator(".af-print-output").isVisible(), false);
      await page.emulateMedia({ media: "print" });
      const sheet = page.locator(".print-sheet:visible");
      assert.equal(await sheet.count(), 1);
      assert.equal(await sheet.locator("h1").innerText(), passage);
      assert.ok(await sheet.evaluate((node, layout) => node.classList.contains("print-layout-" + layout), layout));
      await page.emulateMedia({ media: null });
      checkPages(await printPages());
      if (single) {
        assert.equal(await page.locator("#afPositionToggle").isVisible(), false);
        await page.check(".af-dialog [name=notes]");
        await choose("Note placement", "Margin");
        assert.equal(await page.locator(".af-print-output.af-margin").count(), 1);
        await choose("Note placement", "Separate page");
        assert.match(await page.locator(".af-print-output").textContent(), /Test note/);
        assert.equal(await printPages(), 2, "Honor the separate notes page");
        await page.click('.af-dialog [data-view="export"]');
        assert.equal(await page.locator(".af-print-output").count(), 0);
        await choose("Include", "Joshua 1:9");
        await choose("Format", "Word (.docx)");
        assert.equal(await page.locator("#afFormat").inputValue(), "docx");
        await page.locator("#afFormatToggle").press("ArrowDown");
        await page.waitForSelector(".settings-choice-option:focus");
        await page.keyboard.press("Escape");
        assert.equal(await page.locator("#afFormatToggle:focus").count(), 1);
        await page.click('.af-dialog [data-view="restore"]');
        assert.equal(await page.locator(".af-dialog input[type=file]").isVisible(), true);
      }
      await page.evaluate(() => document.querySelector(".af-dialog").close());
      await page.waitForSelector(".af-dialog", { state: "detached" });
      assert.equal(await page.locator(".af-print-output").count(), 0);
    }
  }
  // Older browsers position the list inside the scrolling dialog.
  await page.setViewportSize({ width: 320, height: 568 });
  await page.reload();
  await page.waitForFunction(() => typeof annotationFiles !== "undefined" && currentChapter()?.verses?.length);
  await page.evaluate(() => {
    HTMLElement.prototype.showPopover = undefined;
    annotationFiles.open("export");
  });
  await choose("Include", "Current chapter");
  await choose("Format", "Spreadsheet (.csv)");
  await page.locator("#afFormatToggle").tap();
  await page.waitForSelector(".af-dialog > .settings-choice-menu-contained");
  await page.evaluate(() => document.querySelector(".af-dialog").close());
  await page.waitForSelector(".af-dialog", { state: "detached" });
  assert.equal(await page.evaluate(() => activeSettingsChoiceMenu === null), true);
  assert.deepEqual(errors, []);
  console.log("Print pagination, note placement and export menus passed.");
} finally {
  await browser.close();
}
