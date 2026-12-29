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
    localStorage.setItem("lw_tutorial_seen", "true");
    localStorage.setItem("lw_bible_return_learned", "true");
    localStorage.setItem("lw_start_verse_of_day", "false");
  });
  await page.goto("http://localhost/?mode=big");
  await page.waitForSelector(".presentation.open .presentation-copy");
  await page.evaluate(async () => {
    setReferenceFromString("Matthew 11:28");
    state.verseOfDayItem = {
      reference: "Matthew 11:28",
      sourceUrl: "https://www.verseoftheday.com/en/12282026/",
    };
    render();
    await document.fonts.ready;
  });

  for (const [width, height] of [[320, 568], [390, 844], [480, 320], [568, 320], [667, 375], [844, 390], [1280, 720]]) {
    await page.setViewportSize({ width, height });
    for (const position of ["above", "below"]) {
      for (const alignment of ["center", "left"]) {
        await page.evaluate(({ position, alignment }) => {
          state.presentationReferencePosition = position;
          state.presentationTextAlignment = alignment;
          const geometry = daily => {
            state.isVerseOfDayActive = daily;
            state.presentationControlsVisible = true;
            render();
            fitPresentationText();
            const copy = document.querySelector("#presentation .presentation-copy");
            return [copy.getBoundingClientRect().top, getComputedStyle(copy).fontSize];
          };
          const normal = geometry(false);
          const daily = geometry(true);
          function check(ok, message) {
            if (!ok) throw new Error([innerWidth, position, alignment, message].join(" / "));
          }
          check(normal[0] === daily[0] && normal[1] === daily[1], "Verse moved or changed size");
          const stage = document.getElementById("presentation");
          const link = stage.querySelector(".verse-of-day-attribution a");
          check(link.href === state.verseOfDayItem.sourceUrl && link.title.includes("Heartlight"), "Credit");
          const group = stage.querySelector(".presentation-media-actions");
          const reference = stage.querySelector(".presentation-reference-details").getBoundingClientRect();
          const version = stage.querySelector(".presentation-title-version-control").getBoundingClientRect();
          const controls = group.getBoundingClientRect();
          check(reference.bottom <= controls.top && version.right <= controls.left, "Reference and translation layout");
          check(getComputedStyle(group, "::before").content === "none", "Unexpected capsule");
          check(link.getBoundingClientRect().bottom <= stage.querySelector(".presentation-copy").getBoundingClientRect().top, "Daily heading below verse");
          const icons = [...group.querySelectorAll("svg")].map(icon => icon.getBoundingClientRect());
          check(icons.length === 3 && icons.every(icon => icon.y === icons[0].y), "Icon alignment");
          for (const item of [group, link]) {
            const a = item.getBoundingClientRect();
            check(a.left >= 0 && a.right <= innerWidth && a.top >= 0 && a.bottom <= innerHeight, "Clipping");
            for (const selector of [".presentation-copy", ".presentation-reference-details", "#closePresentation",
              ".presentation-account-toggle", "#presentationMotionToggle", ".presentation-nav-button"]) {
              const b = stage.querySelector(selector)?.getBoundingClientRect();
              if (!b?.width) continue;
              check(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top,
                "Overlap with " + selector);
            }
          }
        }, { position, alignment });
      }
    }
  }

  // Sample the actual opacity transition rather than just the CSS declaration.
  await page.evaluate(() => revealPresentationControls(60000));
  await page.waitForFunction(() => getComputedStyle(document.getElementById("presentationShare")).opacity === "1");
  await page.hover("#presentationShare");
  await page.waitForFunction(() => getComputedStyle(document.querySelector("#presentationShare svg")).filter.includes("drop-shadow"));
  await page.mouse.move(0, 0);
  const fade = await page.evaluate(() => {
    const stage = document.getElementById("presentation");
    const group = stage.querySelector(".presentation-media-actions");
    const share = group.querySelector("[data-presentation-share]");
    const footer = stage.querySelector(".presentation-bottom");
    const centers = () => stage.querySelector(".presentation-reference-details").getBoundingClientRect().x;
    const before = centers();
    stage.classList.remove("controls-visible");
    const transitions = stage.getAnimations({ subtree: true }).filter(a => a.transitionProperty === "opacity");
    for (const transition of transitions) {
      transition.pause();
      transition.currentTime = 220;
    }
    const halfway = [getComputedStyle(share).opacity, getComputedStyle(footer).opacity];
    for (const transition of transitions) transition.finish();
    const media = [...group.querySelectorAll(".audio-bible-open, .bv-open")];
    return { before, after: centers(), halfway, hidden: getComputedStyle(share).opacity,
      interactive: media.every(el => {
        const b = el.getBoundingClientRect();
        return getComputedStyle(el).opacity === "1" && el.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2));
      }) };
  });
  assert.deepEqual(fade.before, fade.after);
  assert.ok(fade.halfway.every(x => x > 0 && x < 1 && x === fade.halfway[0]), JSON.stringify(fade));
  assert.equal(fade.hidden, "0");
  assert.ok(fade.interactive);
  assert.deepEqual(errors, []);
  console.log("Big Screen reference layout, daily credit, idle media controls and synchronized fade passed.");
} finally {
  await browser.close();
}
