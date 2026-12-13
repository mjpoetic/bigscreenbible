import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const source = readFileSync(new URL("../assets/bible-app.js", import.meta.url), "utf8");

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

const context = {
  window: { innerWidth: 412, screen: { width: 412, height: 915 }, matchMedia: () => ({ matches: true }) },
  state: { textScale: 1 },
  document: { visibilityState: "visible" },
  presentationResizeTimer: null,
  pending: new Map(), nextId: 0, renders: 0,
};
context.deferViewportRefreshForActiveInput = () => false;
context.shouldPreserveReaderViewportScroll = () => false;
context.setTimeout = callback => { const id = ++context.nextId; context.pending.set(id, callback); return id; };
context.clearTimeout = id => context.pending.delete(id);
context.renderPreservingReaderScroll = options => { assert.equal(options.preferLastReaderAnchor, true); context.renders++; };
vm.createContext(context);
vm.runInContext(["clamp", "computedTextFonts", "renderAfterViewportChangePreservingReaderScroll"].map(extractFunction).join("\n"), context);
for (const shortSide of [360, 390, 412, 480]) {
  for (const scale of [0.8, 1, 1.6]) {
    context.state.textScale = scale;
    context.window.screen = { width: shortSide, height: 915 };
    context.window.innerWidth = shortSide;
    const portrait = JSON.stringify(context.computedTextFonts());
    context.window.screen = { width: 915, height: shortSide };
    context.window.innerWidth = 915;
    assert.equal(JSON.stringify(context.computedTextFonts()), portrait, `Rotation preserves Reader and Parallel at ${shortSide}, scale ${scale}`);
  }
}
context.window.matchMedia = () => ({ matches: false });
context.window.innerWidth = 1440;
context.state.textScale = 1;
assert.equal(context.computedTextFonts().verse, 26.8, "Desktop sizing is preserved");
for (let i = 0; i < 4; i++) context.renderAfterViewportChangePreservingReaderScroll();
assert.equal(context.pending.size, 1, "Rotation event burst schedules one render");
for (const callback of context.pending.values()) callback();
assert.equal(context.renders, 1);
context.pending.clear();
context.renderAfterViewportChangePreservingReaderScroll();
context.document.visibilityState = "hidden";
for (const callback of context.pending.values()) callback();
assert.equal(context.renders, 1, "Pending rotation cannot redraw a background app");
console.log("Phone rotation sizing and render coalescing tests passed.");

const chromeCalls = [];
const chromeContext = { window: { Capacitor: {
  getPlatform: () => "android", isPluginAvailable: () => true,
  Plugins: { BSBChrome: { sync: options => { chromeCalls.push(options); return Promise.resolve(); } } },
} } };
vm.createContext(chromeContext);
vm.runInContext('let lastAndroidChromeKey = "";\n' + extractFunction("syncAndroidChrome"), chromeContext);
chromeContext.syncAndroidChrome(true, "#07111f");
assert.equal(chromeCalls.at(-1).darkIcons, false, "Dark Big Screen requires white system icons even in light Reader mode");
chromeContext.syncAndroidChrome(true, "#07111f");
assert.equal(chromeCalls.length, 1, "Rerenders do not repeatedly change native insets");
chromeContext.syncAndroidChrome(true, "#fcf7ed");
assert.equal(chromeCalls.at(-1).darkIcons, true, "Light presentation requires dark icons");
chromeContext.syncAndroidChrome(false, "#fcf7ed");
assert.equal(chromeCalls.at(-1).presentation, false, "Leaving Big Screen restores the native safe viewport");
chromeContext.window.Capacitor.isPluginAvailable = () => false;
chromeContext.syncAndroidChrome(true, "#000000");
assert.equal(chromeCalls.length, 3, "Older Android binaries remain supported");
console.log("Android chrome contrast and mode handoff tests passed.");

const rotation = {
  state: { mode: 'big' },
  document: {
    visibilityState: 'visible', documentElement: { dataset: { presentationRotating: 'true' } },
    getElementById: () => ({ dataset: { textBudget: '120' } }),
  },
  presentationTextBudget: () => 200,
  deferViewportRefreshForActiveInput: () => false,
  positionPresentationBibleMenus() {},
  centerOpenBibleMenus() {},
  presentationResizeTimer: 0, pending: new Map(), fits: 0, renders: 0,
};
let nextRotationTimer = 0;
rotation.setTimeout = callback => { const id = ++nextRotationTimer; rotation.pending.set(id, callback); return id; };
rotation.clearTimeout = id => rotation.pending.delete(id);
rotation.fitPresentationText = () => { rotation.fits++; };
rotation.render = () => { rotation.renders++; assert.equal(rotation.document.documentElement.dataset.presentationRotating, undefined, 'Keep Scripture visible during rotation'); };
vm.createContext(rotation);
vm.runInContext(extractFunction('schedulePresentationViewportFit'), rotation);
rotation.schedulePresentationViewportFit();
assert.equal(rotation.document.documentElement.dataset.presentationRotating, undefined, 'Keep Scripture visible during rotation');
assert.equal(rotation.fits, 1, 'Fits immediately rather than leaving the old font for 120ms');
rotation.schedulePresentationViewportFit();
rotation.schedulePresentationViewportFit();
assert.equal(rotation.renders, 0, 'Intermediate viewports must not rebuild the passage');
assert.equal(rotation.pending.size, 1);
for (const callback of rotation.pending.values()) callback();
assert.equal(rotation.renders, 1, 'Settled viewport updates pagination once');
assert.equal(rotation.fits, 4, 'Refit the repaginated verse');
assert.equal(rotation.document.documentElement.dataset.presentationRotating, undefined);
rotation.pending.clear();
rotation.presentationTextBudget = () => 120;
rotation.schedulePresentationViewportFit();
assert.equal(rotation.pending.size, 1, 'Recheck after the final rotation insets arrive');
assert.equal(rotation.fits, 5);
for (const callback of rotation.pending.values()) callback();
assert.equal(rotation.fits, 6, 'Refit even when both orientations share the same budget');
assert.equal(rotation.renders, 1, 'Keep the existing passage when pagination is unchanged');
rotation.pending.clear();
rotation.presentationTextBudget = () => 180;
rotation.schedulePresentationViewportFit();
assert.equal(rotation.pending.size, 1);
rotation.state.mode = 'reader';
for (const callback of rotation.pending.values()) callback();
assert.equal(rotation.renders, 1, 'A pending rotation cannot rebuild a different mode');
assert.equal(rotation.document.documentElement.dataset.presentationRotating, undefined);
rotation.pending.clear();
rotation.state.mode = 'big';
rotation.presentationTextBudget = () => 120;
rotation.presentationPinchGesture = { active: true, maxScale: 0.8 };
rotation.presentationTouchStart = null;
rotation.state.presentationTextScale = 1.04;
rotation.persistPresentationTextScale = () => {};
rotation.showPresentationTextScaleFeedback = options => assert.equal(options.atMaximum, true);
vm.runInContext(extractFunction('finishPresentationPinch'), rotation);
const beforeRelease = rotation.fits;
rotation.finishPresentationPinch();
assert.equal(rotation.fits, beforeRelease + 1);
assert.equal(rotation.pending.size, 1);
for (const callback of rotation.pending.values()) callback();
assert.equal(rotation.fits, beforeRelease + 2, 'Verify late line breaks after releasing a pinch');
assert.equal(rotation.renders, 1, 'Pinch release leaves the passage in place');
console.log('Big Screen rotation fitting and visibility tests passed.');

assert.equal(chromeCalls[0].edgeToEdge, true, "Inset-aware pages explicitly opt in to the new native layout");
const activity = readFileSync(new URL("../android/app/src/main/java/com/bigscreenbible/app/MainActivity.java", import.meta.url), "utf8");
const bridge = readFileSync(new URL("../android/app/src/main/java/com/bigscreenbible/app/BSBChromePlugin.java", import.meta.url), "utf8");
assert.match(bridge, /getBoolean\("edgeToEdge", false\)/, "Older live pages keep their native padded viewport");
for (const type of ["tappableElement", "displayCutout", "mandatorySystemGestures", "ime"]) {
  assert.ok(activity.includes(`WindowInsetsCompat.Type.${type}()`));
}
for (const side of ["left", "right", "top", "bottom"]) assert.ok(activity.includes(`--app-safe-area-${side}`));
assert.match(activity, /int keyboardPadding = presentationEdgeToEdge \? 0 : keyboard\.bottom;/);
assert.match(activity, /view\.setPadding\(0, 0, 0, keyboardPadding\)/);
assert.match(activity, /keyboardPadding > 0 \? 0/, "Keyboard viewport must not also reserve a bottom navigation inset");
console.log("Android edge-to-edge handoff and inset contract checks passed.");
