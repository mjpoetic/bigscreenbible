import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const source = readFileSync(new URL("../assets/bible-app.js", import.meta.url), "utf8");
const styles = readFileSync(new URL("../assets/bible-app.css", import.meta.url), "utf8");

function extractFunction(name) {
  const start = source.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, `Missing ${name} in bible-app.js`);
  const bodyStart = source.indexOf(") {", start) + 2;
  assert.ok(bodyStart > 1, `Could not find ${name} body in bible-app.js`);
  let depth = 0;
  for (let index = bodyStart; index < source.length; index += 1) {
    if (source[index] === "{") depth += 1;
    if (source[index] === "}") depth -= 1;
    if (depth === 0) return source.slice(start, index + 1);
  }
  throw new Error(`Could not extract ${name} from bible-app.js`);
}

const referencePosition = vm.runInNewContext(`(${extractFunction("normalizePresentationReferencePosition")})`);
for (const value of [null, undefined, "", "invalid", "below"]) {
  assert.equal(referencePosition(value), "below");
}
assert.equal(referencePosition("above"), "above");

const scaleContext = {};
vm.createContext(scaleContext);
vm.runInContext(`
  const defaultPresentationTextScale = 1;
  ${extractFunction("clampPresentationTextScale")}
  globalThis.clampScale = clampPresentationTextScale;
`, scaleContext);

assert.equal(scaleContext.clampScale(0.2), 0.6);
assert.equal(scaleContext.clampScale(0.85), 0.85);
assert.equal(scaleContext.clampScale(1.243), 1.243);
assert.equal(scaleContext.clampScale(2), 1.6);
assert.equal(scaleContext.clampScale(null), 1);

assert.match(source, /presentationTextScale: Number\(localStorage\.getItem\("lw_presentation_text_scale"\)/);
assert.match(extractFunction("captureCloudSnapshot"), /presentationTextScale: state\.presentationTextScale/);
assert.match(extractFunction("applyCloudSnapshot"), /state\.presentationTextScale = clampPresentationTextScale/);
assert.match(extractFunction("persistCloudSnapshotLocally"), /lw_presentation_text_scale/);
assert.match(extractFunction("persistPresentationTextScale"), /scheduleCloudSync\(\)/);

const searchDismissContext = {
  state: {
    presentationSearchOpen: true,
    presentationSearchResultsOpen: false,
  },
  renderCalls: 0,
};
searchDismissContext.render = () => {
  searchDismissContext.renderCalls += 1;
};
vm.createContext(searchDismissContext);
vm.runInContext(`
  ${extractFunction("closePresentationSearchOnOutsideClick")}
  globalThis.dismissSearch = closePresentationSearchOnOutsideClick;
`, searchDismissContext);

const clickPresentationSearch = (closestMatch) => searchDismissContext.dismissSearch({
  target: {
    closest: () => closestMatch,
  },
});

clickPresentationSearch({ className: "presentation-search-slot" });
assert.equal(searchDismissContext.state.presentationSearchOpen, true, "Big Screen search stays open for clicks inside its controls");
assert.equal(searchDismissContext.renderCalls, 0);

clickPresentationSearch(null);
assert.equal(searchDismissContext.state.presentationSearchOpen, false, "An outside click closes the Big Screen search controls");
assert.equal(searchDismissContext.state.presentationSearchResultsOpen, false);
assert.equal(searchDismissContext.renderCalls, 1);

searchDismissContext.state.presentationSearchResultsOpen = true;
clickPresentationSearch({ className: "presentation-search-results" });
assert.equal(searchDismissContext.state.presentationSearchResultsOpen, true, "Big Screen results stay open for clicks inside the results panel");
assert.equal(searchDismissContext.renderCalls, 1);

clickPresentationSearch(null);
assert.equal(searchDismissContext.state.presentationSearchResultsOpen, false, "An outside click closes Big Screen search results");
assert.equal(searchDismissContext.renderCalls, 2);

clickPresentationSearch(null);
assert.equal(searchDismissContext.renderCalls, 2, "Outside clicks do nothing when Big Screen search is already closed");
assert.match(source, /document\.addEventListener\("click", closePresentationSearchOnOutsideClick\)/);

assert.match(source, /id="presentationDecreaseText"/);
assert.match(source, /id="presentationResetText"/);
assert.match(source, /id="presentationIncreaseText"/);
assert.match(source, /Big Screen text size controls/);
assert.match(source, /id="presentationAccountButton"/);
assert.match(source, /id="presentationAccountPopover"/);
assert.match(extractFunction("presentationReferencePicker"), /type\.charAt\(0\)\.toUpperCase\(\) \+ type\.slice\(1\)/);
assert.match(extractFunction("presentationReferencePicker"), /presentation-reference-toggle/);
assert.match(source, /settingsChoiceMarkup\("presentationVersionSelect"/);
assert.match(source, /presentationVersionPicker\("title", version\)/);
assert.match(extractFunction("presentation"), /presentationVersionPicker\("title", version\)/);
assert.match(extractFunction("verseOfDayReaderView"), /verseOfDayReferenceLabel\(item\)/);
assert.match(extractFunction("verseOfDayReferenceLabel"), /translationDisplayCode\(state.versions\[0\]\)/);
const presentationSettingsPanelSource = extractFunction("presentationSettingsPanelMarkup");
assert.match(presentationSettingsPanelSource, /appUpdateControls\("presentation"\)/);
assert.match(presentationSettingsPanelSource, /<h3>Keyboard<\/h3>/);
assert.match(presentationSettingsPanelSource, /Help & Tour/);
assert.match(presentationSettingsPanelSource, /About & Legal/);
assert.match(extractFunction("presentationSettingsDestinationRow"), /data-presentation-settings-page/);
assert.match(presentationSettingsPanelSource, /data-presentation-settings-back/);
assert.doesNotMatch(presentationSettingsPanelSource, /bv-picker|data-videos/);
assert.match(presentationSettingsPanelSource, /<span>Dual presentation<\/span>/);
assert.match(presentationSettingsPanelSource, /dual presentation dual version bilingual presentation/);
assert.match(presentationSettingsPanelSource, /presentationSettingsDeepSearchResultsMarkup\(\)/);
const presentationDeepSearchSource = extractFunction("presentationSettingsDeepSearchResultsMarkup");
assert.match(presentationDeepSearchSource, /presentationTextAlignmentSelect[\s\S]*?align alignment left center/);
assert.match(source, /const defaultScriptureFont = "literata";/);
assert.match(source, /const defaultPresentationScriptureFont = "montserrat";/);
assert.match(source, /const scriptureFonts = \[\s*\{ code: "literata", name: "Literata", group: "serif" \},[\s\S]*?\{ code: "montserrat", name: "Montserrat", group: "display" \},\s*\{ code: "jost", name: "Jost", group: "display" \},\s*\{ code: "custom", name: "Custom device or Google font", group: "custom" \},\s*\];/);
assert.match(source, /const presentationFontGroupOrder = \["display", "serif", "sans", "accessibility", "custom"\];/);
assert.match(source, /const readerFontGroupOrder = \["serif", "sans", "accessibility", "display", "custom"\];/);
assert.match(presentationSettingsPanelSource, /scriptureFontSettingsChoices\(true\)/);
assert.match(presentationSettingsPanelSource, /presentationStylePresetsMarkup\(\)/);
assert.match(extractFunction("presentationStylePresetsMarkup"), /presentationStylePresets\.map/);
assert.match(styles, /src: url\("\.\/fonts\/montserrat-latin\.woff2"\) format\("woff2"\);/);
assert.match(styles, /src: url\("\.\/fonts\/jost-latin\.woff2"\) format\("woff2"\);/);
assert.match(styles, /\[data-scripture-font="montserrat"\] \{[^}]*"Montserrat", "Inter", system-ui, -apple-system, Arial, sans-serif;/);
assert.match(styles, /\[data-scripture-font="jost"\] \{[^}]*"Jost", "Inter", system-ui, -apple-system, Arial, sans-serif;/);
assert.match(source, /presentationScriptureFont:\s*localStorage\.getItem\("lw_presentation_scripture_font"\) \|\| defaultPresentationScriptureFont,/);
assert.match(source, /remote:\s*'<svg[^>]*>[\s\S]*?<rect x="6\.5" y="6"/);
assert.match(readFileSync(new URL("../assets/presenter.js", import.meta.url), "utf8"), /\$\{icons\.remote\}/);
assert.match(styles, /\.presentation-settings-popover \.presentation-settings-page-titlebar > strong \{[^}]*font-size: 15px;/);
assert.match(styles, /\.presentation-settings-popover \.settings-search \{[^}]*border-color: var\(--presentation-button-border\);[\s\S]*?color: inherit;/);
assert.match(styles, /\[data-scripture-font="montserrat"\]/);
assert.match(styles, /\[data-scripture-font="jost"\]/);
assert.match(extractFunction("presentation"), /presentationSettingsPanelMarkup\(version, customFontField\)/);
assert.match(extractFunction("aboutMenuOverlay"), /About &amp; Legal/);
assert.doesNotMatch(extractFunction("presentation"), /id="presentationFullscreenButton"/);
assert.doesNotMatch(extractFunction("bindEvents"), /presentationFullscreenButton/);
assert.match(extractFunction("bindEvents"), /presentationFullscreenQuick/);
assert.match(extractFunction("bindEvents"), /presentationAppUpdateButton/);
assert.doesNotMatch(extractFunction("presentation"), /presentation-version-note/);
assert.match(extractFunction("bindEvents"), /data-presentation-version-option/);
assert.match(extractFunction("bindEvents"), /data-presentation-book-option/);
assert.match(extractFunction("bindEvents"), /data-presentation-chapter-option/);
assert.match(extractFunction("bindEvents"), /data-presentation-verse-option/);
assert.match(extractFunction("presentation"), /presentationReferencePicker\("book", availableBooks, presentationBook\)/);
assert.match(extractFunction("presentation"), /presentationReferencePicker\("chapter", chapters, presentationChapter\)/);
assert.match(source, /presentation-bottom-settings-menu/);
assert.match(source, /presentation-about-settings-btn/);
assert.doesNotMatch(extractFunction("presentation"), /class="presentation-about-link"/);
assert.match(extractFunction("bindEvents"), /presentationAccountButton/);
assert.match(extractFunction("toggleAccountMenu"), /state\.mode === "big"/);
assert.match(extractFunction("handleGlobalShortcuts"), /state\.mode === "big"\) return adjustPresentationTextScale\(0\.1/);
assert.match(extractFunction("handleGlobalShortcuts"), /state\.mode === "big"\) return resetPresentationTextScale/);

assert.match(source, /touchmove", handlePresentationTouchMove, \{ passive: false \}/);
assert.match(source, /touchend", handlePresentationTouchEnd, \{ passive: false \}/);
assert.match(source, /touchcancel", cancelPresentationTouch/);
assert.match(source, /pointerdown", handlePresentationPointerDown/);
assert.match(extractFunction("handlePresentationTouchMove"), /event\.preventDefault\(\)/);
assert.match(extractFunction("handlePresentationTouchMove"), /updatePresentationSwipeDrag/);
assert.match(extractFunction("handlePresentationPointerMove"), /updatePresentationSwipeDrag/);
assert.match(extractFunction("updatePresentationSwipeDrag"), /presentation-swipe-ready/);
assert.match(extractFunction("isPresentationPointerDragTarget"), /\.presentation-passage, \.bible-version-loading-indicator/);
assert.match(extractFunction("handlePresentationPointerDown"), /event\.pointerType === "mouse"/);
assert.match(extractFunction("handlePresentationPointerDown"), /event\.button === 0/);
assert.match(extractFunction("handlePresentationPointerDown"), /setPointerCapture/);
assert.match(extractFunction("handlePresentationPointerUp"), /commitPresentationSwipe\(direction\)/);
assert.match(extractFunction("cancelPresentationPointerDrag"), /resetPresentationDrag\(\)/);
assert.match(extractFunction("handlePresentationPinchMove"), /state\.presentationTextScale = clamp/);
assert.match(extractFunction("commitPresentationSwipe"), /prefers-reduced-motion: reduce/);
assert.match(extractFunction("commitPresentationSwipe"), /presentationEnterDirection = direction/);
assert.match(extractFunction("handlePresentationTouchStart"), /presentation-enter-next/);
assert.match(source, /presentation-swipe-preview-previous/);
assert.match(source, /presentation-swipe-preview-next/);

assert.match(styles, /width: min\(100%, 3400px\)/);
assert.match(styles, /clamp\(34px, 5\.8vw, 240px\)/);
assert.match(styles, /\.presentation-swipe-preview \{/);
assert.match(styles, /@media \(hover: hover\) and \(pointer: fine\) \{[\s\S]*?\.presentation-text \{[\s\S]*?cursor: grab;/);
assert.match(styles, /\.presentation\.presentation-pointer-dragging \.presentation-text \{[\s\S]*?cursor: grabbing;/);
assert.match(styles, /\.presentation\.presentation-pointer-dragging \{[\s\S]*?user-select: none;/);
assert.match(styles, /\.presentation\.presentation-enter-next \.presentation-passage/);
assert.match(styles, /@keyframes presentation-slide-in-next/);
assert.doesNotMatch(styles, /presentation-slide-in-next [^;]* both/);
const swipeDuration = Number(source.match(/const presentationSwipeCommitMs = (\d+);/)[1]);
assert.ok(styles.includes(`transition: opacity ${swipeDuration}ms ease, transform ${swipeDuration}ms var(--motion-ease)`));
assert.match(extractFunction("presentation"), /state.presentationSettingsOpen \? presentationSettingsPanelMarkup/);
assert.match(extractFunction("presentationReferencePicker"), /!open \? "" : values.map/);
assert.match(extractFunction("presentationVersionPicker"), /!open \? "" : translationCodes/);
assert.match(styles, /\.presentation-scale-feedback\.show/);
assert.match(styles, /\.presentation-settings-popover \{[\s\S]*?max-height: calc\(100dvh - 165px - var\(--app-safe-area-top, env\(safe-area-inset-top, 0px\)\) - var\(--app-safe-area-bottom, env\(safe-area-inset-bottom, 0px\)\)\)/);
assert.match(styles, /\.presentation-settings-popover \{[\s\S]*?overflow-y: auto/);
assert.match(styles, /\.presentation-bottom-settings-menu \.presentation-settings-popover \{[\s\S]*?bottom: calc\(100% \+ 10px\)/);
assert.match(styles, /\.presentation-account-popover \{[\s\S]*?background: var\(--panel\)/);
assert.match(styles, /\.presentation-account-toggle/);
assert.match(styles, /\.presentation-reference-controls \{/);
assert.match(styles, /\.presentation-reference-space \{/);
assert.match(styles, /\.presentation \.presentation-reference-toggle \{/);
assert.match(styles, /\.presentation-reference-picker\.open \.presentation-reference-menu/);
assert.match(styles, /\.presentation \.presentation-reference-option \{[^}]*color: var\(--ink\) !important;/);
assert.match(styles, /\[data-presentation-scheme="light"\] \.presentation :is\(\.presentation-version-menu, \.presentation-reference-menu\) \{[\s\S]*?--panel: rgba\(255, 255, 255, 0\.98\);/);
assert.match(styles, /\.presentation-version-control\.open \.presentation-version-menu/);
assert.match(styles, /\.presentation \.presentation-version-menu \.primary-version-option \{[\s\S]*?border: 0/);
assert.match(styles, /\.presentation-title-version-control \.presentation-version-picker-toggle/);
assert.match(styles, /\.presentation-settings-popover \.scripture-font-select,[\s\S]*?\.presentation-settings-popover \.custom-font-input \{[^}]*color: #fff;/);
assert.match(styles, /\.presentation-settings-disclosure > summary \{[^}]*color: #fff;/);
assert.match(styles, /\.presentation-settings-disclosure \.app-update-version \{[^}]*color: #fff;/);
assert.match(styles, /\.presentation-settings-popover \.presentation-text-size-reset span,[^}]*color: inherit;/);
for (const [theme, color] of [
  ["paper", "#201810"],
  ["dawn", "#201810"],
  ["meadow", "#142119"],
  ["blush", "#261722"],
  ["lavender", "#201a2c"],
  ["sapphire", "#07111f"],
]) {
  assert.match(styles, new RegExp(`\\.presentation\\[data-presentation-theme="${theme}"\\] \\.presentation-copy,[^}]*\\.presentation-settings-popover \\.scripture-font-select,[^}]*\\{[^}]*color: ${color};`));
}
assert.match(styles, /\[data-presentation-scheme="light"\] \.presentation :is\(\s*\.presentation-settings-disclosure > summary,[\s\S]*?\.presentation-settings-disclosure \.app-update-version[\s\S]*?\) \{[^}]*color: var\(--presentation-muted\);/);
assert.match(styles, /\.presentation-title-version-control \.presentation-version-picker-toggle \{[\s\S]*?min-height: 28px;[\s\S]*?font-size: 14px;/);
assert.match(styles, /\.presentation button:not\(:disabled\):hover,[\s\S]*?box-shadow: 0 0 16px color-mix\(in srgb, var\(--presentation-accent\) 28%, transparent\)/);
assert.match(styles, /\.presentation \.presentation-account-popover \.primary-btn:not\(:disabled\):hover/);
assert.match(styles, /button\.account-secondary-action:hover,[\s\S]*?color: var\(--presentation-accent\);/);
assert.match(styles, /\.presentation-brand:hover,[\s\S]*?drop-shadow/);
assert.match(styles, /\.presentation-settings-disclosure > summary/);
assert.match(styles, /\.presentation-top \{[\s\S]*?position: relative;[\s\S]*?z-index: 70;/);
assert.match(styles, /@media \(min-width: 841px\) \{[\s\S]*?\.presentation-settings-popover :is\([\s\S]*?\.presentation-theme-select,[\s\S]*?min-height: 36px;[\s\S]*?font-size: 12px;/);
assert.match(styles, /\.presentation-ref \{[\s\S]*?font-size: 20px;[\s\S]*?margin-top: 6px;/);
assert.match(styles, /\.presentation-ref\.paginated \{[\s\S]*?margin-top: 13px;/);

// Simulate stale geometry on the visible verse and independent, newly laid
// out trials. Advancing a frame delivers the previous paint's measurements.
function fitFixture(width, height, lines, text = "A verse with a part label") {
  const classes = new Set(["open"]);
  const observed = new Set();
  const frames = [];
  const writes = [];
  const layout = { lines, credits: 0, wordWidth: 0, trials: 0, lag: false, liveExtra: 0 };
  let resizeCallback;
  let painted = 64;
  const viewport = {
    isConnected: true, clientWidth: width, clientHeight: height,
    append(trial) {
      assert.ok(trial.scale, "Each trial has its final size before layout");
      trial.isConnected = true;
      layout.trials++;
    },
  };
  const rect = (height, width) => ({ top: 100, bottom: 100 + height, left: 24, right: 24 + width, height });
  function makePassage(live = false) {
    const node = {
      isConnected: live,
      style: {
        setProperty(key, value) {
          if (key !== "--presentation-fit-scale") return;
          assert.ok(live || !node.isConnected, "Never resize a mounted trial");
          node.scale = Number(value);
          if (live) writes.push(node.scale * 64);
        },
      },
      getBoundingClientRect: () => rect(read() * lines + layout.credits, viewport.clientWidth - 48),
      cloneNode: () => makePassage(),
      setAttribute() {},
      querySelectorAll: () => [],
      querySelector: () => node.copy,
      remove() { node.isConnected = false; },
    };
    const read = () => live && layout.lag ? painted : (node.scale || 1) * 64;
    node.copy = {
      textContent: text, style: { cssText: "" },
      bounds: () => rect(read() * (layout.lines + (live ? layout.liveExtra : 0)), read() * layout.wordWidth),
    };
    return node;
  }
  const passage = makePassage(true);
  const copy = passage.copy;
  const size = () => (passage.scale || 1) * 64;
  const presentation = {
    classList: {
      contains: key => classes.has(key), add: key => classes.add(key),
      toggle: (key, on) => on ? classes.add(key) : classes.delete(key),
    },
    querySelector: selector => ({ ".presentation-text": viewport, ".presentation-passage": passage, ".presentation-copy": copy })[selector],
  };
  const state = { presentationTextScale: 1 };
  const context = {
    presentationPinchGesture: null,
    window: { innerWidth: width, innerHeight: height },
    document: {
      getElementById: () => presentation,
      createRange: () => ({
        selectNodeContents(node) { this.copy = node; },
        getBoundingClientRect() { return this.copy.bounds(); },
      }),
    },
    getComputedStyle(element) {
      if (element === copy) return { fontWeight: 700 };
      assert.equal(element, viewport);
      return { paddingTop: "24px", paddingBottom: "24px", paddingLeft: "24px", paddingRight: "24px" };
    },
    ResizeObserver: class {
      constructor(callback) { resizeCallback = callback; }
      observe(element) { observed.add(element); }
      disconnect() {}
    },
    requestAnimationFrame: callback => frames.push(callback),
    state, clamp: (value, low, high) => Math.min(high, Math.max(low, value)),
  };
  const fit = vm.runInNewContext(source.slice(source.indexOf("let presentationStageObserver;"),
    source.indexOf("function schedulePresentationViewportFit(")) + "\nfitPresentationText;", context);
  const settle = () => {
    for (let i = 0; i < 16 && frames.length; i++) {
      painted = size();
      frames.splice(0).forEach(callback => callback());
    }
    assert.equal(frames.length, 0, "No self-triggered sizing loop");
  };
  return {
    state, classes, size, layout, fit, writes, settle,
    resize(height = viewport.clientHeight) {
      assert.deepEqual([...observed], [viewport], "Do not observe the fitter's own text changes");
      viewport.clientHeight = height;
      resizeCallback();
      resizeCallback();
      settle();
    },
    changeTypography() {
      copy.style.cssText += " ";
      fit();
      settle();
    },
  };
}

{
  const { state, fit, writes, size, layout, settle, resize } = fitFixture(375, 488, 8);
  layout.lag = true;
  layout.credits = 60;
  state.presentationTextScale = 1.45;
  fit();
  const trials = layout.trials;
  const maximum = size();
  for (let i = 0; i < 12; i++) {
    resize();
    fit(true);
    fit();
    settle();
  }
  assert.deepEqual(writes, [maximum], "145% must not alternate between the requested and minimum size");
  assert.ok(maximum > 40 && maximum < 44);
  for (const scale of [0.6, 0.64, 1.02, 1.45, 1.6]) {
    state.presentationTextScale = scale;
    fit();
    settle();
    assert.equal(size(), Math.min(scale * 64, maximum));
  }
  assert.equal(layout.trials, trials, "Pinching reuses the limit for this layout");
  resize(700);
  assert.ok(size() > maximum, "A larger stage releases the old limit");
}

{
  const { state, fit, layout, writes, size, settle, classes } = fitFixture(375, 488, 5);
  layout.liveExtra = 3;
  state.presentationTextScale = 1.6;
  fit();
  settle();
  assert.ok(writes.length > 1 && writes.length <= 5);
  assert.ok(writes.every((value, i) => !i || value < writes[i - 1]), "Live overflow can only reduce the cap");
  assert.ok(size() * 8 <= 440);
  assert.equal(classes.has("presentation-overflow"), false);
  assert.ok(Math.abs(fit(true) * 64 - size()) < 0.01);
}

for (const height of [220, 500]) {
  const { fit, state, size, classes } = fitFixture(844, height, 3);
  const expected = Math.min(1.6, ((height - 48) * 0.92 + 1) / (64 * 3));
  for (const scale of [1, 1.04, 1.58, 1.6, 1.6, 0.6, 1.6]) {
    state.presentationTextScale = scale;
    const before = size();
    assert.ok(Math.abs(fit(true) - expected) < 0.001);
    assert.equal(size(), before, "Checking the pinch limit preserves the displayed size");
    fit();
    assert.ok(Math.abs(size() / 64 - Math.min(expected, scale)) < 0.001);
    assert.ok(size() * 3 <= (height - 48) * 0.92 + 1, "Respect padding at every scale");
    assert.equal(classes.has("presentation-overflow"), false);
  }
}

{
  const { fit, size, state, changeTypography, layout } = fitFixture(375, 488, 5);
  state.presentationTextScale = 1.6;
  layout.credits = 68;
  fit();
  const initial = size();
  assert.ok(initial * 5 + layout.credits <= 440 * 0.92 + 1, "Reserve space for the attribution");
  layout.lines = 8;
  changeTypography();
  assert.ok(size() * 8 <= 440 * 0.92 + 1, "Late rewrap of visible text overrides stale block metrics");
  assert.ok(Math.abs(fit(true) * 64 - size()) < 0.05, "Pinch stops at the rendered limit");
  layout.lines = 5;
  layout.wordWidth = 8;
  changeTypography();
  assert.ok(size() * 8 <= 328, "Wide text must fit horizontally as well");
  layout.wordWidth = 0;
  changeTypography();
  assert.equal(size(), initial, "Recover the full requested size when space returns");
  assert.equal(state.presentationTextScale, 1.6, "Layout corrections do not overwrite the preference");
}

// Enlarged type in phone landscape may need less than 52% of the CSS
// base size even when the preferred zoom is 160%. It still fits at 20px.
{
  const { fit, size, classes, state } = fitFixture(812, 251, 9);
  state.presentationTextScale = 1.6;
  fit();
  assert.equal(classes.has("presentation-overflow"), false);
  assert.ok(size() >= 20 && size() * 9 <= 203 * 0.92 + 1);
  const enlarged = size();
  state.presentationTextScale = 0.6;
  fit();
  assert.ok(Math.abs(size() - enlarged) < 0.03, "The fit floor does not depend on saved zoom");
}
assert.match(styles, /max\(16px, var\(--presentation-base-size\) \* var\(--presentation-fit-scale, 1\)\)/);

// A very short research pane must expose overflow rather than crop the verse.
{
  const { fit, classes, resize, size } = fitFixture(300, 100, 12, "A long verse ".repeat(40));
  fit();
  assert.equal(classes.has("presentation-overflow"), true);
  fit(true);
  assert.equal(classes.has("presentation-overflow"), true, "Limit queries preserve scrolling");
  const before = size();
  resize(0);
  assert.equal(size(), before, "Skip transient empty layouts during rotation");
  resize(700);
  assert.equal(classes.has("presentation-overflow"), false, "Growing the pane refits and removes scrolling");
}
assert.match(styles, /\.presentation\.presentation-overflow \.presentation-text \{[^}]*touch-action: pan-y;/);
assert.doesNotMatch(source, /presentationVersionPicker\("search", version\)/);

console.log("Presentation display tests passed");

const motionContext = { motionClock: { time: 0, sampled: 0, rate: 1, target: 1, frame: 0 }, clamp: (value, min, max) => Math.min(max, Math.max(min, value)), state: { mode: "big", presentationBackgroundMotion: "off", presentationMotionIntensity: "subtle" }, performance: { now: () => 12500 } };
vm.createContext(motionContext);
vm.runInContext(`${source.match(/const auroraPalettes = .*;/)[0]}
${extractFunction("normalizeAuroraPalette")}`, motionContext);
vm.runInContext(`${extractFunction("normalizePresentationBackgroundMotion")}
${extractFunction("normalizePresentationStarCount")}
${extractFunction("normalizePresentationMotionIntensity")}
${extractFunction("presentationMotionSeconds")}
${extractFunction("syncPresentationMotion")}
${extractFunction("presentationBackgroundMotionMarkup")}
globalThis.normalizeMotion = normalizePresentationBackgroundMotion; globalThis.motionMarkup = presentationBackgroundMotionMarkup;`, motionContext);
for (const missing of [null, undefined]) assert.equal(motionContext.normalizeMotion(missing), "flow");
for (const saved of ["off", "flow", "stars", "vapor", "aurora", "video"]) assert.equal(motionContext.normalizeMotion(saved), saved);
for (const invalid of ["unknown", "<script>"]) assert.equal(motionContext.normalizeMotion(invalid), "off");
assert.equal(motionContext.motionMarkup(), "");
motionContext.state.presentationBackgroundMotion = "aurora";
for (const palette of ["northern", "heavenly", "gold", "twilight", "theme", "unknown"]) {
  motionContext.state.presentationAuroraPalette = palette;
  const curtains = motionContext.motionMarkup();
  assert.equal((curtains.match(/class="aurora-curtain"/g) || []).length, 3);
  assert.ok(curtains.includes(`data-palette="${palette === "unknown" ? "northern" : palette}"`));
}
motionContext.state.presentationBackgroundMotion = "stars";
const starMarkup = motionContext.motionMarkup();
assert.equal((starMarkup.match(/<i style=/g) || []).length, 120);
assert.equal(starMarkup.match(/class="presentation-sky"/g).length, 3);
assert.match(starMarkup, /aria-hidden="true"/);
assert.equal(motionContext.motionMarkup(), starMarkup, "Same animation clock preserves phase across rerenders");
motionContext.state.mode = "reader";
assert.equal(motionContext.motionMarkup(), "", "Reading modes do not animate presentation backgrounds");
assert.match(extractFunction("captureCloudSnapshot"), /presentationBackgroundMotion: state.presentationBackgroundMotion/);
assert.match(extractFunction("applyCloudSnapshot"), /normalizePresentationBackgroundMotion\(settings.presentationBackgroundMotion/);
assert.match(extractFunction("persistCloudSnapshotLocally"), /lw_presentation_background_motion/);
console.log("Presentation background motion tests passed");

motionContext.state.mode = "big";
for (const index of [0, 1, 2]) {
  const file = `vapor-${index}.png`;
  assert.ok(styles.includes(`url("./${file}")`));
  const texture = readFileSync(new URL(`../assets/${file}`, import.meta.url));
  assert.equal(texture.readUInt32BE(16), 400);
  assert.equal(texture.readUInt32BE(20), 185);
}
motionContext.state.presentationBackgroundMotion = "flow";
for (const [intensity, duration] of [["subtle", 32], ["medium", 22], ["strong", 16]]) {
  motionContext.state.presentationMotionIntensity = intensity;
  const flow = motionContext.motionMarkup();
  assert.equal(flow.match(/class="presentation-wave"/g).length, 3);
  assert.doesNotMatch(flow, /<svg|<path|filter:|blur\(/);
  assert.ok(flow.includes(`--period:${duration / 3}s`));
  motionContext.state.presentationBackgroundMotion = "vapor";
  const mist = motionContext.motionMarkup();
  assert.equal(mist.match(/class="presentation-mist"/g).length, 3);
  assert.doesNotMatch(mist, /<svg|<filter|<feTurbulence|<feDisplacementMap/);
  assert.ok(mist.includes(`--period:${duration}s`));
  motionContext.state.presentationBackgroundMotion = "flow";
}

const videoContext = { URL, clamp: (value, min, max) => Math.min(max, Math.max(min, value)) };
vm.createContext(videoContext);
vm.runInContext(`${extractFunction("normalizePresentationVideoUrl")}
${extractFunction("normalizePresentationVideoDim")}
${extractFunction("normalizePresentationVideoBlur")}
globalThis.url = normalizePresentationVideoUrl; globalThis.dim = normalizePresentationVideoDim; globalThis.blur = normalizePresentationVideoBlur;`, videoContext);
assert.equal(videoContext.url("https://example.com/loop.mp4?token=abc"), "https://example.com/loop.mp4?token=abc");
for (const value of ["javascript:alert(1)", "http://example.com/loop.mp4", "https://youtube.com/watch?v=abc", "https://example.com/page"]) assert.equal(videoContext.url(value), "");
assert.equal(videoContext.dim(null), 65);
assert.equal(videoContext.dim(0), 25);
assert.equal(videoContext.dim(100), 90);
assert.equal(videoContext.blur(null), 4);
assert.equal(videoContext.blur(100), 20);
assert.match(extractFunction("render"), /syncPresentationVideo\(previousVideo\)/);
console.log("Presentation video source and readability tests passed");

motionContext.state.presentationBackgroundMotion = "stars";
for (const [requested, expected] of [[8, 8], [80, 80], [160, 160], [999, 160], [0, 8]]) {
  motionContext.state.presentationStarCount = requested;
  assert.equal((motionContext.motionMarkup().match(/<i style=/g) || []).length, expected);
}
assert.match(extractFunction("captureCloudSnapshot"), /presentationStarCount: state.presentationStarCount/);
assert.match(extractFunction("applyCloudSnapshot"), /state.presentationStarCount = normalizePresentationStarCount/);
assert.match(extractFunction("persistCloudSnapshotLocally"), /lw_presentation_star_count/);

const chapterTitles = [];
const passageContext = {
  presentationEnterDirection: -1,
  localizedReference: reference => reference,
  matchMedia: () => ({ matches: false }),
  setTimeout() {},
  document: {
    createElement: () => ({ setAttribute() {} }),
    querySelector: () => ({
      querySelector: () => ({ animate: (_, timing) => assert.equal(timing.delay, 860) }),
      append: title => chapterTitles.push(title.textContent),
    }),
  },
  translations: [
    { code: "KJV", name: "King James Version" },
    { code: "NIV", name: "New International Version" },
    { code: "NASB2020", displayCode: "NASB", name: "New American Standard Bible 2020" },
  ],
  state: { mode: "big", verse: 16, presentationPart: 0, sharedPassage: { verses: [16, 17] } },
  currentChapter: () => ({ verses: [{ n: 15 }, { n: 16 }, { n: 17 }, { n: 18 }] }),
  currentPresentationParts: () => ["text"],
  recordHistory() {}, updateShareUrl() {}, render() {},
};
vm.createContext(passageContext);
vm.runInContext([
  "announcePresentationChapter", "escapeRegExp", "passageSearchInput", "presentationChapterVerses", "continuePresentationChapter", "presentationChapterEdge", "adjacentChapterReference", "moveVerse",
].map(extractFunction).join("\n"), passageContext);
for (const [input, version] of [
  ["NIV John 3:16-18", "NIV"], ["John 3:16 (KJV)", "KJV"],
  ["John 3:16 King James Version", "KJV"], ["NASB John 3:16", "NASB2020"],
]) {
  assert.equal(passageContext.passageSearchInput(input).version, version);
  assert.match(passageContext.passageSearchInput(input).reference, /^John 3:16/);
}
assert.equal(passageContext.passageSearchInput("love one another").version, null);
passageContext.moveVerse(-1);
assert.equal(passageContext.state.verse, 16, "Range cannot navigate before its first verse");
passageContext.state.verse = 17;
passageContext.moveVerse(1);
assert.equal(passageContext.state.verse, 17, "Range cannot navigate past its last verse");
passageContext.continuePresentationChapter();
assert.equal(passageContext.state.verse, 18);
assert.equal(passageContext.state.sharedPassage, null);
assert.equal(passageContext.presentationChapterVerses().length, 4);
passageContext.bibleData = {
  "Hebrews 10": { verses: [{ n: 38 }, { n: 39 }] },
  "Hebrews 11": { verses: [{ n: 1 }, { n: 2 }] },
};
Object.assign(passageContext.state, { reference: "Hebrews 11", verse: 1 });
passageContext.currentChapter = () => passageContext.bibleData[passageContext.state.reference];
passageContext.currentPresentationParts = () => passageContext.state.verse === 39 ? ["first", "last"] : ["one"];
passageContext.moveVerse(-1);
assert.equal(passageContext.state.reference, "Hebrews 10");
assert.equal(passageContext.state.verse, 39);
assert.equal(passageContext.state.presentationPart, 1);
passageContext.moveVerse(1);
assert.equal(passageContext.state.reference, "Hebrews 11");
assert.equal(passageContext.state.verse, 1);
assert.equal(passageContext.state.presentationPart, 0);
assert.equal(passageContext.presentationEnterDirection, 0);
passageContext.moveVerse(1);
assert.deepEqual(chapterTitles, ["Hebrews 10", "Hebrews 11"]);
console.log("Version reference inputs and Big Screen range boundaries passed");

// Exercise the explicit presentation state and gesture, including accidental drags.
const minimalContext = {
  discoverMotion() {},
  state: { mode: "big", presentationNoButtons: false, presentationSearchOpen: true, accountOpen: true },
  document: { getElementById: () => ({ focus() {}, classList: { add() {} } }) },
  clearTimeout() {}, setTimeout() {}, render() {},
  Date: { now: () => minimalContext.now }, now: 1000,
};
vm.createContext(minimalContext);
vm.runInContext(`
  let presentationTapStart = null;
  let presentationLastTap = null;
  let presentationControlsTimer = null;
  ${extractFunction("setPresentationNoButtons")}
  ${extractFunction("revealPresentationControls")}
  ${extractFunction("beginPresentationTap")}
  ${extractFunction("finishPresentationTap")}
`, minimalContext);
const tapEvent = (x = 10, interactive = false) => ({
  isPrimary: true, button: 0, pointerId: 1, clientX: x, clientY: 10,
  target: { closest: () => interactive ? {} : null }, preventDefault() {},
});
function tap(x = 10, interactive = false) {
  minimalContext.beginPresentationTap(tapEvent(x, interactive));
  minimalContext.now += 40;
  minimalContext.finishPresentationTap(tapEvent(x, interactive));
}
tap();
assert.equal(minimalContext.state.presentationNoButtons, false);
minimalContext.now += 100;
tap();
assert.equal(minimalContext.state.presentationNoButtons, true, "Double tap enters No buttons");
assert.equal(minimalContext.state.presentationSearchOpen, false);
assert.equal(minimalContext.state.accountOpen, false);
minimalContext.revealPresentationControls();
assert.equal(minimalContext.state.presentationControlsVisible, false, "Movement cannot reveal controls");
minimalContext.now += 500;
tap(); minimalContext.now += 100; tap();
assert.equal(minimalContext.state.presentationNoButtons, false, "Double tap exits No buttons");
tap(10, true); tap(10, true);
assert.equal(minimalContext.state.presentationNoButtons, false, "Control taps never toggle the mode");
minimalContext.beginPresentationTap(tapEvent());
minimalContext.now += 50;
minimalContext.finishPresentationTap(tapEvent(100));
tap();
assert.equal(minimalContext.state.presentationNoButtons, false, "A swipe cannot count as a first tap");
minimalContext.state.mode = "reader";
minimalContext.setPresentationNoButtons(true);
assert.equal(minimalContext.state.presentationNoButtons, false, "Mode is scoped to Big Screen");
console.log("No buttons state and double tap tests passed");
const shortcutContext = {
  state: { mode: "big", presentationNoButtons: false },
  isTypingTarget: (target) => Boolean(target?.typing),
  setPresentationNoButtons(enabled) { shortcutContext.state.presentationNoButtons = enabled; },
  document: { getElementById: () => null },
  handleCrosswordClueSizeShortcut: () => false,
  gameChallengePopupIsVisible: () => false,
  canUseVerseKeyboardNavigation: () => false,
  canUseReaderKeyboardNavigation: () => false,
  moveVerse(direction) { shortcutContext.direction = direction; },
};
vm.createContext(shortcutContext);
vm.runInContext(extractFunction("handleGlobalShortcuts"), shortcutContext);
const keyEvent = (key, extra = {}) => ({ key, shiftKey: false, target: {}, preventDefault() {}, ...extra });
shortcutContext.handleGlobalShortcuts(keyEvent("N", { shiftKey: true }));
assert.equal(shortcutContext.state.presentationNoButtons, true);
shortcutContext.handleGlobalShortcuts(keyEvent("N", { shiftKey: true, repeat: true }));
assert.equal(shortcutContext.state.presentationNoButtons, true, "Holding the shortcut never toggles repeatedly");
shortcutContext.handleGlobalShortcuts(keyEvent("?"));
assert.equal(shortcutContext.state.presentationNoButtons, true, "Help cannot appear until the mode is exited");
shortcutContext.handleGlobalShortcuts(keyEvent("ArrowRight"));
assert.equal(shortcutContext.direction, 1, "Passage navigation remains available");
shortcutContext.handleGlobalShortcuts(keyEvent("Escape"));
assert.equal(shortcutContext.state.presentationNoButtons, false, "Escape restores controls and stays in Big Screen");
assert.equal(shortcutContext.state.mode, "big");
console.log("No buttons keyboard tests passed");

// The lower reference lives inside a clipped, transformed Scripture stage.
// Floating lists must use the top layer and fit the visual viewport on phones.
const menuPlacementContext = { window: {}, document: {}, getComputedStyle: () => ({ getPropertyValue: () => "0" }) };
vm.createContext(menuPlacementContext);
vm.runInContext(`${extractFunction("positionPresentationBibleMenus")}; globalThis.positionMenus = positionPresentationBibleMenus;`, menuPlacementContext);
for (const sample of [
  { width: 1280, height: 720, left: 14, top: 490, bottom: 518, version: true },
  { width: 390, height: 844, left: 24, top: 470, bottom: 498, version: false },
  { width: 844, height: 390, left: 800, top: 240, bottom: 268, version: true },
  { width: 320, height: 480, left: 280, top: 18, bottom: 46, version: false },
  { width: 440, height: 956, left: 24, top: 650, bottom: 678, version: false, safeTop: 62, safeBottom: 34 },
  { width: 854, height: 384, left: 14, top: 72, bottom: 100, version: true, safeLeft: 32, safeRight: 24 },
]) {
  let shown = false;
  const attributes = {};
  const style = {};
  const trigger = { getBoundingClientRect: () => sample, closest: () => sample.top > 100 };
  const menu = {
    style,
    parentElement: { querySelector: () => trigger },
    closest: selector => selector === ".presentation-book-picker" && !sample.version,
    classList: { contains: () => sample.version },
    setAttribute: (name, value) => { attributes[name] = value; },
    matches: () => shown,
    showPopover: () => { shown = true; },
    getBoundingClientRect: () => ({ height: Math.min(650, parseFloat(style.maxHeight)) }),
  };
  menuPlacementContext.window = { innerWidth: sample.width, innerHeight: sample.height };
  menuPlacementContext.document = { documentElement: {}, querySelectorAll: () => [menu] };
  menuPlacementContext.getComputedStyle = () => ({ getPropertyValue: key => ({
    "--app-safe-area-top": sample.safeTop || 0,
    "--app-safe-area-bottom": sample.safeBottom || 0,
    "--app-safe-area-left": sample.safeLeft || 0,
    "--app-safe-area-right": sample.safeRight || 0,
  })[key] || "0" });
  menuPlacementContext.positionMenus();
  if (!sample.version) assert.ok(parseFloat(style.width) >= 250);
  assert.equal(attributes.popover, "manual");
  assert.equal(shown, true);
  assert.ok(parseFloat(style.left) >= 8);
  assert.ok(parseFloat(style.left) + parseFloat(style.width) <= sample.width - 8);
  assert.ok(parseFloat(style.top) >= 8);
  assert.ok(parseFloat(style.top) + Math.min(650, parseFloat(style.maxHeight)) <= sample.height - 8);
  assert.ok(parseFloat(style.top) >= (sample.safeTop || 0) + 8);
  assert.ok(parseFloat(style.left) >= (sample.safeLeft || 0) + 8);
  assert.ok(parseFloat(style.maxHeight) <= 420, "Long lists remain manageable");
  const firstPlacement = { ...style };
  menuPlacementContext.positionMenus();
  assert.deepEqual(style, firstPlacement, "Repeated fitting keeps menu direction and placement stable");
}
console.log("Big Screen floating menu viewport checks passed");

assert.doesNotMatch(extractFunction("schedulePresentationViewportFit"), /presentationRotating = "true"/, "Rotation must not hide the Scripture stage");
assert.match(source, /document\.fonts\?\.addEventListener\("loadingdone"/, "Refit when actual font metrics become available");

// Arrow navigation uses the same outgoing/incoming transition as a swipe.
const navigationSteps = [];
let finishTransition;
const classes = new Set();
const navigationContext = {
  state: { mode: "big", verse: 1, presentationPart: 0 },
  window: { matchMedia: () => ({ matches: false }) },
  currentPresentationParts: () => ["first", "second"],
  adjacentPresentationContent: () => ({ text: "adjacent" }),
  render: () => { navigationSteps.push("render"); classes.clear(); },
  playNativeHaptic() {},
  clearTimeout() {},
  setTimeout: (callback) => { finishTransition = callback; return 1; },
  presentationTransitionTimer: 0,
  presentationSwipeCommitMs: swipeDuration,
  presentationEnterDirection: 0,
  document: { getElementById: () => ({ classList: {
    contains: name => classes.has(name),
    remove: (...names) => names.forEach(name => classes.delete(name)),
    add: name => { classes.add(name); navigationSteps.push(name); },
  } }) },
};
vm.createContext(navigationContext);
vm.runInContext(["moveVerse", "commitPresentationSwipe"].map(extractFunction).join("\n"), navigationContext);
for (const direction of [1, -1]) {
  navigationSteps.length = 0;
  classes.add("presentation-enter-next");
  navigationContext.moveVerse(direction, { animate: true });
  assert.equal(navigationContext.state.presentationPart, direction > 0 ? 0 : 1,
    "The old passage remains until its exit finishes");
  assert.deepEqual(navigationSteps, [direction > 0 ? "presentation-swipe-commit-next" : "presentation-swipe-commit-previous"]);
  assert.ok(!classes.has("presentation-enter-next"), "Entrance cannot override the exit");
  navigationContext.moveVerse(direction, { animate: true });
  assert.equal(navigationSteps.length, 1, "Rapid taps do not overlap transitions");
  finishTransition();
  assert.equal(navigationContext.presentationEnterDirection, direction);
  assert.equal(navigationContext.state.presentationPart, direction > 0 ? 1 : 0);
  assert.equal(navigationSteps.at(-1), "render");
}
navigationSteps.length = 0;
navigationContext.window.matchMedia = () => ({ matches: true });
navigationContext.moveVerse(1, { animate: true });
assert.deepEqual(navigationSteps, ["render"], "Reduced motion navigates immediately");
navigationSteps.length = 0;
navigationContext.adjacentPresentationContent = () => null;
navigationContext.moveVerse(1, { animate: true });
assert.deepEqual(navigationSteps, [], "Boundary arrows leave the passage in place");
console.log("Verse arrow transition lifecycle checks passed");

const pair = vm.createContext({
  state: { reference: "John 3", versions: ["BSB"], secondVersion: "NVIES" },
  translationCodes: ["BSB", "NVIES"],
  translationLookup: { BSB: {}, NVIES: { language: "es" } },
  localizedReference: (_, code) => code === "NVIES" ? "Juan 3" : "John 3",
  getVerseText: (verse, code) => verse[code],
  translationDisplayCode: code => code === "NVIES" ? "NVI-ES" : code,
  versionVerseLabel: verse => verse.n,
  escapeHtml: s => s,
});
for (const name of ["presentationBreakPriority", "splitPairedVerse", "presentationTextPartsWithOffsets", "secondPresentationVersion", "matchingPresentationReferences", "bilingualCopy"]) {
  vm.runInContext(extractFunction(name), pair);
}
assert.equal(pair.secondPresentationVersion(), "NVIES");
const versePair = { n: 16, NVIES: "Uno dos tres cuatro cinco seis siete ocho nueve diez. Once doce trece catorce quince dieciséis." };
const pages = [{ text: "First part" }, { text: "Second part" }];
assert.equal(pair.matchingPresentationReferences(versePair, "BSB", "NVIES"), false);
assert.equal(pair.matchingPresentationReferences(versePair, "BSB", "KJV"), true);
const secondary = pages.map((page, index) => {
  const labels = ["First label", "Second label"];
  pair.state.presentationReferencePosition = index ? "below" : "above";
  const markup = pair.bilingualCopy(page.text, "BSB", "NVIES", versePair, pages, index, labels);
  assert.equal(markup.indexOf(labels[0]) < markup.indexOf(page.text), !index);
  assert.ok(markup.includes('lang="es"'));
  const text = markup.split('class="presentation-copy">')[2].split("</span>")[0];
  assert.equal(markup.indexOf(labels[1]) < markup.indexOf(text), !index);
  return text;
});
assert.equal(secondary.join(" "), versePair.NVIES);
for (const code of ["BSB", "", "UNKNOWN"]) {
  pair.state.secondVersion = code;
  assert.equal(pair.secondPresentationVersion(), "");
}

pair.presentationTextBudget = () => 100;
const longTranslation = "long translation ".repeat(22).trim();
const shortTranslation = "One short sentence with just enough words.";
const primaryPages = pair.presentationTextPartsWithOffsets(shortTranslation, longTranslation);
assert.equal(primaryPages.length, 4);
const hanText = "起初神创造天地。".repeat(30);
const hanPages = pair.presentationTextPartsWithOffsets(hanText, longTranslation);
assert.equal(hanPages.length, 4);
assert.equal(hanPages.map(part => part.text).join(""), hanText);
assert.ok(hanPages.every(part => hanText.slice(part.start, part.end) === part.text));
assert.equal(primaryPages.map(p => p.text).join(" "), shortTranslation);
assert.equal(pair.splitPairedVerse(longTranslation, primaryPages.length).join(" "), longTranslation);
assert.ok(primaryPages.every(p => shortTranslation.slice(p.start, p.end) === p.text));
assert.match(presentationSettingsPanelSource, /settingsChoiceMarkup\("presentationBilingualVersion"/);
assert.doesNotMatch(presentationSettingsPanelSource, /settingsChoiceMarkup\("presentationSecondVersion"/);

// A verse render replaces the layer, but must not restart the ramp or reset phase.
{
  let now = 12500, playing = true, frame;
  const makeLayer = () => ({ animation: {}, getAnimations() { return [this.animation]; } });
  let layer = makeLayer();
  Object.assign(motionContext, {
    performance: { now: () => now },
    document: { querySelector: selector => selector.startsWith("#audioBible") ? playing : layer },
    matchMedia: () => ({ matches: false }),
    requestAnimationFrame: callback => { frame = callback; return 1; },
    cancelAnimationFrame: () => { frame = null; },
  });
  motionContext.state.mode = "big";
  motionContext.syncPresentationMotion();
  assert.equal(layer.animation.playbackRate, 1);
  now += 800;
  frame();
  const midway = layer.animation.playbackRate;
  assert.ok(midway > 1 && midway < 1.55);
  const phase = motionContext.presentationMotionSeconds();
  layer = makeLayer();
  motionContext.syncPresentationMotion();
  assert.equal(layer.animation.playbackRate, midway);
  assert.equal(motionContext.presentationMotionSeconds(), phase);
  now += 800;
  frame();
  assert.equal(layer.animation.playbackRate, 1.55);
  now += 1000;
  assert.ok(Math.abs(motionContext.presentationMotionSeconds() - phase - .8 * midway - 1.55) < 1e-6);
  playing = false;
  motionContext.syncPresentationMotion();
  now += 800;
  frame();
  assert.equal(layer.animation.playbackRate, midway);
  now += 800;
  frame();
  assert.equal(layer.animation.playbackRate, 1);
  assert.equal(motionContext.motionClock.frame, 0);
}
