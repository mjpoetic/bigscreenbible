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
  await page.goto("http://localhost/?mode=reader");
  await page.waitForSelector(".reader");
  await page.addStyleTag({ content: "* { transition: none !important; animation: none !important; }" });
  const themes = await page.evaluate(async () => {
    state.mode = "big";
    await runPhraseSearch("love", { presentationResults: true });
    return presentationThemes;
  });

  for (const material of ["glass", "classic"]) {
    for (const { code, mode } of themes) {
      await page.evaluate(async ({ material, code, mode }) => {
        const reader = mode === "light" ? "dark" : "light";
        localStorage.setItem("lw_control_material", material);
        applyResolvedAppearance(updateAppearance(state.appearance, { colorScheme: reader }));
        // Recreate the first five seconds of Big Screen for each theme.
        state.bibleReturnMessageStartedAt = null;
        state.bibleReturnMessageHidden = false;
        setPresentationTheme(code);
        const root = document.documentElement.dataset;
        function check(ok, message) {
          if (!ok) throw new Error(material + " / " + code + ": " + message);
        }
        check(root.theme === reader && root.presentationTheme === code && root.controlMaterial === material,
          "Failed to apply opposing Reader and Big Screen preferences");

        // Normalize rgb(), color-mix() and translucent CSS colors to sRGB.
        const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
        function checkColor(color, expected, label) {
          ctx.clearRect(0, 0, 1, 1);
          ctx.fillStyle = color;
          ctx.fillRect(0, 0, 1, 1);
          const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
          const light = 0.213 * r + 0.715 * g + 0.072 * b > 128;
          check(a > 0 && light === (expected === "light"), label + " expected " + expected + ", got " + color);
        }
        function surface(selector, content) {
          const element = document.querySelector(selector);
          check(element, "Missing " + selector);
          const style = getComputedStyle(element);
          check(style.colorScheme === mode, selector + " inherited " + style.colorScheme);
          checkColor(style.backgroundColor, mode, selector + " background");
          const text = content ? element.querySelector(content) : element;
          checkColor(getComputedStyle(text).color, reader, selector + " text");
          return element;
        }

        const stage = getComputedStyle(document.querySelector(".presentation.open"));
        check(stage.colorScheme === mode, "Incorrect presentation color scheme");
        checkColor(stage.color, reader, "Scripture text");
        if (material === "glass") {
          checkColor(stage.getPropertyValue("--glass-solid"), mode, "Glass controls");
        }
        surface("#bibleReturnHint", "p");
        surface("#bibleReturnHint", "button");
        surface("#bibleReturnHint", ".bible-return-hint-eyebrow");
        const panel = surface(".presentation-search-results");
        for (const button of ["[data-open-search-history]", "[data-clear-search-results]", "[data-search-done]",
          "[data-search-scope-trigger]", ".topic-suggestions", ".search-result"]) {
          surface(".presentation-search-results " + button);
        }
        panel.querySelector("[data-search-scope-trigger]").click();
        surface(".search-scope-popover", "[data-search-scope-option=book]");
        closeSearchScopeMenu();
        for (const [trigger, selector] of [
          ["[data-open-search-history]", ".search-history-dialog"],
          ["[data-search-tips]", ".search-tips-popup"],
          ['[data-topics="Love"]', ".topic-dialog"],
        ]) {
          panel.querySelector(trigger).click();
          const dialog = surface(selector + "[open]");
          if (selector === ".topic-dialog") {
            surface(".topic-ref [data-mode-target=reader]");
            surface(".topic-ref [data-mode-target=big]");
          }
          const closed = new Promise(resolve => dialog.addEventListener("close", resolve, { once: true }));
          dialog.close();
          await closed;
        }
        document.querySelector("#presentationSearchResultsClose").click();
        const back = document.querySelector(".presentation [data-search-return]");
        check(back, "Missing Back to results");
        const button = getComputedStyle(back);
        const currentStage = getComputedStyle(document.querySelector(".presentation.open"));
        check(button.color === currentStage.color, "Return button text differs from the stage");
        check(button.backgroundColor === currentStage.getPropertyValue("--presentation-button-bg").trim(),
          "Return button background differs from the stage");
        back.click();
        surface(".presentation-search-results");
      }, { material, code, mode });
    }
  }
  // The same body-mounted dialog must switch back to Reader colors on exit.
  const readerScheme = await page.evaluate(() => {
    switchMode("reader", { immediate: true });
    openSearchHistory();
    const dialog = getComputedStyle(document.querySelector(".search-history-dialog[open]"));
    const body = getComputedStyle(document.body);
    return dialog.colorScheme === body.colorScheme && dialog.getPropertyValue("--paper") === body.getPropertyValue("--paper");
  });
  assert.ok(readerScheme, "Big Screen palette leaked into Reader history");
  assert.deepEqual(errors, []);
  console.log("Big Screen search and topic colors passed for " + themes.length + " themes in Glass and Classic.");
} finally {
  await browser.close();
}
