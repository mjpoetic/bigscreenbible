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

const context = { state: { customScriptureFont: "" }, encodeURIComponent };
vm.createContext(context);
vm.runInContext(`
  const genericCustomFontFamilies = new Set([
    "serif", "sans-serif", "monospace", "cursive", "fantasy", "system-ui",
    "ui-serif", "ui-sans-serif", "ui-monospace", "ui-rounded", "emoji", "math", "fangsong",
  ]);
  ${extractFunction("sanitizeFontName")}
  ${extractFunction("customScriptureFontNames")}
  ${extractFunction("quotedCssFontFamily")}
  ${extractFunction("cssFontFamily")}
  ${extractFunction("customScriptureFontStack")}
  ${extractFunction("customGoogleFontUrl")}
  ${extractFunction("normalizedCustomScriptureFontWeight")}
  globalThis.sanitize = sanitizeFontName;
  globalThis.names = customScriptureFontNames;
  globalThis.stack = customScriptureFontStack;
  globalThis.url = customGoogleFontUrl;
`, context);

assert.equal(context.sanitize("  Roboto Slab  "), "Roboto Slab");
assert.equal(context.sanitize("Roboto Slab; color: red"), "Roboto Slab color red");
assert.equal(context.sanitize("Georgia, Charter, Avenir, fourth"), "Georgia, Charter, Avenir");

context.state.customScriptureFont = "Roboto Slab";
assert.deepEqual(Array.from(context.names()), ["Roboto Slab"]);
assert.equal(context.stack(), '"Roboto Slab", "BSB Local Roboto Slab", Georgia, serif');
assert.equal(context.url("Roboto Slab"), "https://fonts.googleapis.com/css2?family=Roboto+Slab&display=swap");
assert.equal(context.url("Roboto Slab", 600), "https://fonts.googleapis.com/css2?family=Roboto+Slab:wght@600&display=swap");
assert.equal(context.normalizedCustomScriptureFontWeight(null), 400);
assert.equal(context.normalizedCustomScriptureFontWeight(undefined, true), 700);
assert.equal(context.normalizedCustomScriptureFontWeight("200"), 200);
assert.equal(context.normalizedCustomScriptureFontWeight(950), 400);

context.state.customScriptureFont = "Georgia, Charter";
assert.equal(context.stack(), '"Georgia", "BSB Local Georgia", "Charter", Georgia, serif');

context.state.customScriptureFont = "system-ui";
assert.equal(context.stack(), "system-ui, Georgia, serif");

assert.match(source, /new FontFace\(`BSB Local \$/);
assert.match(source, /loadGoogleFontStylesheet\(font, request\)/);
assert.match(source, /Loaded \$\{font\} from Google Fonts/);
assert.match(source, /bindCustomScriptureFontInput\("presentationCustomScriptureFontInput"\)/);
assert.match(source, /retryFailedFont/);
assert.match(source, /Custom device or Google font/);
assert.match(source, /document\.documentElement\.style\.setProperty\("--custom-scripture-font", fontStack\)/);
assert.match(styles, /\.custom-font-status\[data-font-status="google"\]/);
assert.match(styles, /\.custom-font-status\[data-font-status="error"\]/);

console.log("Custom scripture font tests passed");

// Both surfaces retain independent selections, custom stacks, and loading status.
const saved = new Map();
Object.assign(context, {
  localStorage: { setItem: (key, value) => saved.set(key, value) },
  scheduleCloudSync() {},
  renderPreservingReaderScroll() {},
  window: { clearTimeout() {} },
  document: { querySelectorAll: () => [], getElementById: () => null },
});
vm.runInContext(`
  const scriptureFontCodes = ["lora", "figtree", "custom"];
  const customFontInputTimers = {};
  ${extractFunction("scriptureFontWeightKey")}
  ${extractFunction("normalizedScriptureFontWeights")}
  ${extractFunction("mergeScriptureFontWeights")}
  ${extractFunction("restoreScriptureFontWeight")}
  ${extractFunction("setScriptureFont")}
  ${extractFunction("createCustomFontLoader")}
  globalThis.readerLoader = createCustomFontLoader(false);
  globalThis.bigLoader = createCustomFontLoader(true);
  globalThis.setFont = setScriptureFont;
`, context);
context.state.scriptureFontWeights = {};
context.state.presentationScriptureFontWeights = {};
context.state.scriptureFont = "lora";
context.setFont("figtree", true);
assert.equal(context.state.scriptureFont, "lora");
assert.equal(context.state.presentationScriptureFont, "figtree");
assert.equal(saved.get("lw_presentation_scripture_font"), "figtree");
context.setFont("custom");
context.setFont("custom", true);
context.state.customScriptureFont = "serif";
context.state.presentationCustomScriptureFont = "monospace";
await context.readerLoader.load();
await context.bigLoader.load();
assert.equal(context.readerLoader.state.family, "serif");
assert.equal(context.bigLoader.state.family, "monospace");
assert.equal(context.stack(true), "monospace, Georgia, serif");
context.setFont("lora");
await context.readerLoader.load();
assert.equal(context.readerLoader.state.status, "idle");
assert.equal(context.bigLoader.state.status, "ready");
assert.equal(context.state.presentationScriptureFont, "custom");
console.log("Independent Big Screen font settings and loaders passed");

// A drag previews each step, and committing saves only the active surface.
function mockWeightSlider(value) {
  const readout = {};
  const handlers = {};
  return {
    value, readout, handlers,
    labels: [{ querySelector: () => readout }],
    addEventListener: (name, handler) => { handlers[name] = handler; },
  };
}
const desktopSlider = mockWeightSlider(400);
const mobileSlider = mockWeightSlider(400);
const presentationSlider = mockWeightSlider(700);
const hapticKinds = [];
const appliedWeights = {};
const styleFor = (surface) => ({ setProperty: (property, value) => { appliedWeights[surface] = [property, value]; } });
let syncs = 0;
let fitsForWeight = 0;
Object.assign(context, {
  document: {
    documentElement: { style: styleFor("reader") },
    querySelector: () => ({ style: styleFor("presentation") }),
    querySelectorAll: (selector) => {
      if (selector.includes('="reader"]') && selector.startsWith("[data-custom-font-weight")) return [desktopSlider, mobileSlider];
      if (selector.includes('="presentation"]') && selector.startsWith("[data-custom-font-weight")) return [presentationSlider];
      return [];
    },
    getElementById: () => null,
  },
  fitPresentationText: () => { fitsForWeight++; },
  playNativeHaptic: (kind) => hapticKinds.push(kind),
  scheduleCloudSync: () => { syncs++; },
  scriptureFontLoaders: [context.readerLoader, context.bigLoader],
});
context.state.customScriptureFontWeight = 400;
context.state.presentationCustomScriptureFontWeight = 700;
vm.runInContext(extractFunction("bindCustomScriptureFontWeight"), context);
context.bindCustomScriptureFontWeight(false);
context.bindCustomScriptureFontWeight(true);

desktopSlider.value = "500";
desktopSlider.handlers.input({ isTrusted: true });
assert.deepEqual(appliedWeights.reader, ["--custom-scripture-font-weight", 500]);
assert.equal(mobileSlider.value, 500);
assert.equal(mobileSlider.readout.textContent, 500);
assert.equal(context.state.customScriptureFontWeight, 400, "Dragging previews before committing");
desktopSlider.handlers.change();
assert.equal(saved.get("lw_custom_scripture_font_weight"), 500);
assert.equal(context.state.presentationCustomScriptureFontWeight, 700);

presentationSlider.value = "800";
presentationSlider.handlers.input({ isTrusted: false });
presentationSlider.handlers.change();
assert.deepEqual(appliedWeights.presentation, ["--custom-scripture-font-weight", 800]);
assert.equal(saved.get("lw_presentation_custom_scripture_font_weight"), 800);
assert.equal(fitsForWeight, 1);
assert.equal(syncs, 2);
assert.deepEqual(hapticKinds, ["tick"], "Only trusted slider input triggers a haptic tick");

// Keyboard viewport/inset changes must never replace a focused font field.
let pendingResize;
let renders = 0;
let fits = 0;
const listeners = {};
const fontInput = {
  value: 'Roboto Slab',
  matches: (selector) => selector.split(', ').includes('.custom-font-input'),
  addEventListener: (name, listener) => { listeners[name] = listener; },
};
const viewportDocument = {
  visibilityState: 'visible', activeElement: fontInput,
  documentElement: { dataset: {} },
  getElementById: (id) => id === "presentation" ? { dataset: { textBudget: 150 } } : fontInput,
};
const viewportContext = vm.createContext({
  state: { mode: 'reader' }, document: viewportDocument,
  window: { innerWidth: 1200, innerHeight: 800 },
  clearTimeout: () => { pendingResize = null; },
  setTimeout: (callback) => { pendingResize = callback; return 1; },
  render: () => { renders++; },
  renderPreservingReaderScroll: () => { renders++; },
  fitPresentationText: () => { fits++; },
  positionPresentationBibleMenus() {},
  centerOpenBibleMenus() {},
  shouldPreserveReaderViewportScroll: () => false,
  queueCustomScriptureFont() {},
  commitCustomScriptureFont: (value) => { assert.equal(value, fontInput.value); },
});
vm.runInContext(`
  let presentationResizeTimer;
  let inputViewportRefreshPending = false;
  function scriptureSearchOwnsViewport() { return false; }
  ${extractFunction('deferViewportRefreshForActiveInput')}
  ${extractFunction('resumeViewportRefreshAfterInput')}
  ${extractFunction('renderAfterViewportChangePreservingReaderScroll')}
  ${extractFunction('presentationTextBudget')}
  ${extractFunction('schedulePresentationViewportFit')}
  ${extractFunction('bindCustomScriptureFontInput')}
`, viewportContext);
for (const mode of ['reader', 'parallel', 'big']) {
  viewportContext.state.mode = mode;
  viewportContext.bindCustomScriptureFontInput(mode === 'big' ? 'presentationCustomScriptureFontInput' : 'customScriptureFontInput');
  viewportDocument.activeElement = fontInput;
  for (let i = 0; i < 3; i++) viewportContext.renderAfterViewportChangePreservingReaderScroll();
  assert.equal(pendingResize, null, `${mode}: keyboard events do not schedule destructive rendering`);
  viewportDocument.activeElement = null;
  listeners.blur({ currentTarget: fontInput });
  assert.equal(typeof pendingResize, 'function', `${mode}: editing completion resumes layout`);
  const before = renders;
  pendingResize();
  assert.equal(renders, before + 1);
  // A resize queued before focus must also leave the newly focused input intact.
  viewportContext.renderAfterViewportChangePreservingReaderScroll();
  viewportDocument.activeElement = fontInput;
  pendingResize();
  assert.equal(renders, before + 1, `${mode}: delayed resize rechecks focus`);
}
viewportContext.schedulePresentationViewportFit(true);
assert.equal(viewportDocument.documentElement.dataset.presentationRotating, undefined, 'Editing during rotation cannot leave the screen hidden');
assert.ok(fits > 0, 'Presentation fitting resumes after editing');
for (const name of ['compactWidthQuery', 'shortLandscapeQuery']) {
  assert.ok(source.includes(`${name}?.addEventListener("change", () => {\n  if (deferViewportRefreshForActiveInput()) return;`), 'Keyboard-driven breakpoints preserve open settings');
}
console.log('Custom font keyboard resize, native insets, delayed render, and blur recovery passed');

// Big Screen search shares the same keyboard protection as custom fonts.
const searchInput = { value: 'John 3:16', matches: (selector) => selector.split(', ').includes('#presentationSearchInput') };
viewportContext.state.mode = 'big';
viewportDocument.activeElement = searchInput;
const beforeSearch = renders;
for (let i = 0; i < 4; i++) {
  viewportContext.schedulePresentationViewportFit(); // iOS visualViewport and web resize
  viewportContext.renderAfterViewportChangePreservingReaderScroll(); // Android insets
}
assert.equal(pendingResize, null);
assert.equal(renders, beforeSearch);
assert.equal(viewportDocument.activeElement, searchInput);
assert.equal(searchInput.value, 'John 3:16');
viewportDocument.activeElement = null;
viewportContext.resumeViewportRefreshAfterInput();
pendingResize();
assert.equal(renders, beforeSearch + 1, 'Search blur resumes presentation pagination');
viewportContext.schedulePresentationViewportFit();
viewportDocument.activeElement = searchInput;
pendingResize();
assert.equal(renders, beforeSearch + 1, 'Search focus also cancels a previously queued fit');
assert.ok(source.includes('document.getElementById("presentationSearchInput")?.addEventListener("blur", resumeViewportRefreshAfterInput)'));
console.log('Big Screen search keyboard resize, native insets, queued fit, and blur recovery passed');

const videoUrlInput = { matches: (selector) => selector.includes("#presentationVideoUrl") };
viewportContext.state.mode = 'big';
viewportDocument.activeElement = videoUrlInput;
pendingResize = null;
viewportContext.renderAfterViewportChangePreservingReaderScroll();
assert.equal(pendingResize, null, 'Video URL editing defers keyboard viewport rerenders');
viewportDocument.activeElement = null;
viewportContext.renderAfterViewportChangePreservingReaderScroll();
const beforeVideoResize = renders;
viewportDocument.activeElement = videoUrlInput;
pendingResize();
assert.equal(renders, beforeVideoResize, 'Queued viewport refresh preserves a newly focused video URL');
assert.match(source, /presentationVideoUrlDraft = event.target.value/);
assert.match(source, /presentationVideoUrlDraft \?\? state.presentationVideoUrl/);

// Games passage editing must survive Android IME inset and breakpoint refreshes.
const puzzleInput = {
  value: 'Psalm 23:1-6',
  matches: (selector) => selector.split(', ').includes('#puzzleCustomReferenceInput'),
};
viewportContext.state.mode = 'trivia';
viewportDocument.activeElement = null;
viewportContext.renderAfterViewportChangePreservingReaderScroll();
const queuedPuzzleRefresh = pendingResize;
viewportDocument.activeElement = puzzleInput;
const beforePuzzleResize = renders;
queuedPuzzleRefresh();
for (let i = 0; i < 4; i++) viewportContext.renderAfterViewportChangePreservingReaderScroll();
assert.equal(pendingResize, null, 'Keyboard insets must not schedule a Games rebuild');
assert.equal(renders, beforePuzzleResize, 'Queued refresh must retain the focused passage field');
assert.equal(viewportDocument.activeElement, puzzleInput);
assert.equal(puzzleInput.value, 'Psalm 23:1-6');
viewportDocument.activeElement = null;
viewportContext.resumeViewportRefreshAfterInput();
assert.equal(typeof pendingResize, 'function');
pendingResize();
assert.equal(renders, beforePuzzleResize + 1, 'Passage blur resumes deferred Games layout');
assert.ok(source.includes('puzzleReferenceInput?.addEventListener("blur", resumeViewportRefreshAfterInput)'));
console.log('Games passage keyboard insets, queued refresh, and blur recovery passed');

// Every built-in Scripture font must expose the same saved weight control.
const fontSettingsContext = vm.createContext({
  state: { customScriptureFontWeight: 500, presentationCustomScriptureFontWeight: 800 },
  settingsChoiceMarkup: () => "<select></select>",
  scriptureFontSettingsChoices: () => [],
  customScriptureFontField: () => '<input class="custom-font-input" />',
});
vm.runInContext(`
  ${extractFunction("scriptureFontWeightMarkup")}
  ${extractFunction("settingsScriptureFontMarkup")}
`, fontSettingsContext);
for (const font of ["montserrat", "jost", "lora", "libre", "literata", "crimson", "noto-sans", "figtree", "source-sans", "manrope", "opendyslexic", "lexend", "custom"]) {
  fontSettingsContext.state.scriptureFont = font;
  for (const prefix of ["", "mobile"]) {
    const markup = fontSettingsContext.settingsScriptureFontMarkup(prefix);
    assert.equal((markup.match(/data-custom-font-weight="/g) || []).length, 1, font);
    assert.match(markup, /value="500"/);
    assert.equal(markup.includes('class="custom-font-input"'), font === "custom");
  }
}
assert.match(fontSettingsContext.scriptureFontWeightMarkup(true), /value="800"/);
console.log("All Scripture font choices expose the saved weight slider");

// Returning to built-in and custom families restores each weight independently.
context.setFont("lora");
desktopSlider.value = "600";
desktopSlider.handlers.input({ isTrusted: false });
desktopSlider.handlers.change();
context.setFont("figtree");
assert.equal(context.state.customScriptureFontWeight, 400);
desktopSlider.value = "300";
desktopSlider.handlers.change();
context.setFont("lora");
assert.equal(context.state.customScriptureFontWeight, 600);
assert.equal(desktopSlider.value, 600);
context.setFont("figtree");
assert.equal(context.state.customScriptureFontWeight, 300);

vm.runInContext(`
  ${extractFunction("setCustomScriptureFont")}
`, context);
context.applyCustomScriptureFont = () => {};
context.setFont("custom");
context.setCustomScriptureFont("Roboto Slab", { rerender: false });
desktopSlider.value = "500";
desktopSlider.handlers.change();
context.setCustomScriptureFont("Georgia", { rerender: false });
assert.equal(context.state.customScriptureFontWeight, 400);
desktopSlider.value = "800";
desktopSlider.handlers.change();
context.setCustomScriptureFont("  roboto   slab ", { rerender: false });
assert.equal(context.state.customScriptureFontWeight, 500);
assert.equal(desktopSlider.value, 500, "Custom field changes update the visible slider without rerendering");
context.setCustomScriptureFont("Georgia", { rerender: false });
assert.equal(context.state.customScriptureFontWeight, 800);
context.setFont("lora", true);
assert.equal(context.state.presentationCustomScriptureFontWeight, 700);
context.setFont("custom", true);
assert.equal(context.state.presentationCustomScriptureFontWeight, 800, "Big Screen has its own saved weights");

const reloadedWeights = context.normalizedScriptureFontWeights(saved.get("lw_scripture_font_weights"));
context.state.scriptureFontWeights = reloadedWeights;
context.setFont("figtree");
assert.equal(context.state.customScriptureFontWeight, 300, "Saved maps survive reload");
context.state.scriptureFontWeights = {};
context.restoreScriptureFontWeight(false, 600);
assert.equal(context.state.scriptureFontWeights["font:figtree"].weight, 600, "Legacy weight migrates to the selected font");
context.setFont("lora");
assert.equal(context.state.customScriptureFontWeight, 400, "Unvisited fonts start with the surface default");

const mergedWeights = context.mergeScriptureFontWeights(
  { "font:lora": { weight: 300, updatedAt: 20 } },
  { "font:lora": { weight: 600, updatedAt: 10 }, "custom:georgia": { weight: 800, updatedAt: 30 } },
);
assert.equal(mergedWeights["font:lora"].weight, 300);
assert.equal(mergedWeights["custom:georgia"].weight, 800);
assert.equal(context.mergeScriptureFontWeights(
  { "font:lora": { weight: 300, updatedAt: 20 } },
  { "font:lora": { weight: 600, updatedAt: 40 } },
)["font:lora"].weight, 600);
assert.equal(Object.keys(context.normalizedScriptureFontWeights("bad json")).length, 0);
assert.equal(Object.keys(context.normalizedScriptureFontWeights({ "font:lora": { weight: 999 } })).length, 0);
console.log("Per-font weights restore, migrate, persist and merge across surfaces");

viewportContext.state.mode = "big";
viewportDocument.getElementById = (id) => id === "presentation" ? { dataset: { textBudget: 185 } } : fontInput;
viewportDocument.activeElement = null;
const beforeSameBudget = { fits, renders };
viewportContext.schedulePresentationViewportFit();
assert.equal(typeof pendingResize, 'function');
pendingResize();
assert.equal(fits, beforeSameBudget.fits + 2, 'Check the immediate and settled font layout');
assert.equal(renders, beforeSameBudget.renders, 'An unchanged pagination budget preserves the existing stage');
