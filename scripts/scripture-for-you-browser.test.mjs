import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { chromium } from "playwright-core";

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ serviceWorkers: "block", reducedMotion: "reduce" });
  page.setDefaultTimeout(4500);
  const errors = [], requests = [];
  page.on("pageerror", error => { errors.push(error.message); console.error(error.message); });
  await page.route("**/*", route => {
    const req = route.request();
    requests.push(decodeURIComponent(req.url()) + (req.postData() || ""));
    const url = new URL(req.url());
    const path = url.pathname === "/" ? "index.html" : "." + url.pathname;
    return url.origin === "http://localhost" && existsSync(path) ? route.fulfill({ path }) : route.abort();
  });
  await page.addInitScript(() => {
    localStorage.setItem("lw_tutorial_seen", "true");
    localStorage.setItem("lw_start_verse_of_day", "false");
  });
  await page.goto("http://localhost/?mode=reader");
  await page.waitForSelector(".reader");
  const query = "What should I do? I’m feeling depressed";
  await page.fill("#referenceInput", query);
  await page.press("#referenceInput", "Enter");
  await page.waitForSelector(".care-reading blockquote");
  const card = page.locator(".care-card:visible").first();
  assert.match(await card.innerText(), /Psalm 34:18/);
  await card.locator("summary").first().click();
  assert.match(await card.innerText(), /Amen/);
  await card.locator("[data-goto]:not([data-care-listen])").first().click();
  await page.locator("[data-search-return]:visible").first().click();
  await page.waitForSelector(".care-reading blockquote");
  await page.evaluate(() => clearSearchResults());
  await page.setViewportSize({ width: 375, height: 760 });
  await page.evaluate(() => window.topicBrowser.open());
  const dialog = page.locator(".topic-dialog[open]");
  await dialog.locator("[data-care-start]").click();
  await dialog.locator("textarea").fill("I don’t feel worthy");
  await dialog.locator('[type="submit"]').click();
  await dialog.locator("blockquote").first().waitFor();
  assert.match(await dialog.innerText(), /Luke 12:6-7/);
  assert.ok(await dialog.locator(".topic-list").evaluate(el => el.scrollWidth <= el.clientWidth));
  await dialog.locator("[data-care-ref]:not([data-care-listen])").first().click();
  await page.locator("[data-search-return]:visible").first().click();
  await dialog.locator("blockquote").first().waitFor();
  await dialog.locator("[data-label]").first().click();
  await dialog.locator("[data-back]").click();
  assert.match(await dialog.innerText(), /question your worth/);
  await dialog.locator("[data-care-start]").click();
  await dialog.locator("textarea").fill("I feel anxious and alone");
  await dialog.locator("textarea").press("Enter");
  await dialog.locator('[data-care-pick="Anxiety"]').click();
  await dialog.locator("[data-close]").click();
  await page.waitForSelector(".topic-dialog", { state: "detached" });

  // Browsers without an explicit local setting must not start recognition.
  await page.evaluate(() => {
    window.SpeechRecognition = class { constructor() { throw Error("unexpected remote speech"); } };
    window.topicBrowser.open("", null, "", {});
  });
  assert.equal(await dialog.locator("[data-care-speak]").count(), 0);
  await dialog.locator("[data-close]").click();
  await page.waitForSelector(".topic-dialog", { state: "detached" });
  await page.evaluate(() => {
    window.SpeechRecognition = class {
      get processLocally() { return this.local; }
      set processLocally(value) { this.local = value; }
      start() {
        if (!this.processLocally || this.lang !== "en-US") throw Error("expected local English");
        this.onstart();
        this.onresult({ results: [[{ transcript: "I need help" }]] });
      }
      stop() { this.onend(); }
      abort() { this.onend(); }
    };
    window.topicBrowser.open("", null, "", {});
  });
  await dialog.locator("[data-care-speak]").click();
  await dialog.locator("[data-care-speak]").click();
  assert.equal(await dialog.locator("textarea").inputValue(), "I need help");
  await dialog.locator("[data-care-exit]").click();
  await dialog.locator('input[type="search"]').fill("I need help right now, I want to die");
  assert.match(await dialog.innerText(), /988/);
  await dialog.locator('input[type="search"]').fill("I'm depressed");
  await dialog.locator('input[type="search"]').press("Enter");
  await dialog.locator("[data-care-listen]").first().waitFor();
  // Verify the handoff, without making an audio request.
  await page.evaluate(() => {
    window.originalPlayer = openAudioBible;
    openAudioBible = () => ({ playFromVerse(n) { window.played = [state.reference, n]; } });
  });
  await dialog.locator("[data-care-listen]").first().click();
  assert.deepEqual(await page.evaluate(() => { openAudioBible = window.originalPlayer; return window.played; }), ["Psalm 34", 18]);
  await page.waitForSelector(".topic-dialog", { state: "detached" });

  // Mock the native bridge, including unfinished sessions and late results.
  await page.evaluate(() => {
    window.Capacitor = {
      isPluginAvailable: name => name === "BSBVoiceRecall",
      Plugins: { BSBVoiceRecall: {
        addListener: async (_, accept) => { window.partial = accept; return { remove() {} }; },
        start: () => new Promise(resolve => { window.complete = resolve; }),
        finish: async () => window.complete({ text: "I feel lonely" }),
        cancel: async () => { window.canceled = true; window.complete({ text: "late" }); },
      } },
    };
    window.topicBrowser.open("", null, "", {});
  });
  const speak = dialog.locator("[data-care-speak]");
  await dialog.locator("textarea").fill("Today");
  await speak.click();
  await page.evaluate(() => window.partial({ text: "I feel" }));
  assert.equal(await dialog.locator("textarea").inputValue(), "Today I feel");
  assert.ok(await dialog.locator('[type="submit"]').isDisabled());
  await speak.click();
  assert.equal(await dialog.locator("textarea").inputValue(), "Today I feel lonely");
  await dialog.locator("textarea").fill("I feel lonely");
  await dialog.locator('[type="submit"]').click();
  assert.match(await dialog.innerText(), /When you feel alone/);
  await dialog.locator("[data-care-start]").click();
  await speak.click();
  await dialog.locator("[data-close]").click();
  await page.waitForFunction(() => window.canceled);
  await page.setViewportSize({ width: 1200, height: 800 });
  await page.evaluate(async () => {
    await setPrimaryVersion("KJV");
    await runPhraseSearch("I don't feel worthy");
  });
  await page.waitForSelector(".care-card blockquote");
  assert.match(await card.innerText(), /KJV/);
  assert.match(await card.innerText(), /farthings/i);
  await page.evaluate(async () => {
    state.mode = "big";
    state.versions[0] = "ESV";
    await runPhraseSearch("I feel worthless", { presentationResults: true });
    await expandScriptureSearch();
  });
  await page.waitForSelector(".presentation-search-results .care-card");
  assert.match(await card.innerText(), /Load verse online/);
  await page.evaluate(() => runPhraseSearch("I want to kill myself", { presentationResults: true }));
  assert.match(await card.innerText(), /988/);
  assert.equal(await page.locator(".care-card a[href='tel:988']").count(), 1);
  assert.equal(await page.locator(".presentation-search-results .search-result").count(), 0);
  await page.evaluate(async () => {
    state.mode = "reader";
    state.focusMode = true;
    state.versions[0] = "BSB";
    await runPhraseSearch("I feel anxious", { focusResults: true });
  });
  await page.waitForSelector("#mobileFocusSearchResults .care-card blockquote");
  const stored = await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]));
  for (const where of [stored, ...requests]) {
    assert.doesNotMatch(where, /feeling depressed|feel worthy|feel lonely|feel worthless|kill myself/i);
  }
  assert.deepEqual(errors, []);
  console.log("Personal search, translation, passage return, mic bridge, crisis and privacy checks passed.");
} finally { await browser.close(); }
