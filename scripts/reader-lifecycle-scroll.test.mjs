import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const source = readFileSync(new URL("../assets/bible-app.js", import.meta.url), "utf8");

function extractFunction(name) {
  const declaration = source.indexOf(`function ${name}(`);
  assert.notEqual(declaration, -1, `Missing ${name} in bible-app.js`);
  const start = source.slice(declaration - 6, declaration) === "async " ? declaration - 6 : declaration;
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

const currentAnchorSource = extractFunction("currentReaderScrollAnchor");
assert.match(
  currentAnchorSource,
  /document\.visibilityState === "hidden"/,
  "Hidden documents must not replace the last good reader anchor with unusable layout geometry",
);

const viewportRenderSource = extractFunction("renderAfterViewportChangePreservingReaderScroll");
assert.match(
  viewportRenderSource,
  /document\.visibilityState === "hidden"/,
  "Background viewport changes must not rerender the reader",
);

const viewportRestoreSource = extractFunction("preserveReaderScrollAfterViewportChange");
assert.match(
  viewportRestoreSource,
  /document\.visibilityState === "hidden"/,
  "Background viewport changes must not schedule a reader restore from hidden geometry",
);

const rememberSource = extractFunction("rememberReaderScrollBeforeAppSwitch");
assert.match(rememberSource, /flushReaderPositionPersistence\(\)/);
assert.match(rememberSource, /preferredViewportReaderScrollAnchor\(\)/);
assert.match(rememberSource, /clearTimeout\(readerViewportRestoreTimer\)/);

const restoreSource = extractFunction("restoreReaderScrollAfterAppSwitch");
assert.match(restoreSource, /scrollState\.mode !== state\.mode/);
assert.match(restoreSource, /scrollState\.reference !== state\.reference/);
assert.match(restoreSource, /requestAnimationFrame/);
assert.match(restoreSource, /setTimeout/);
assert.match(restoreSource, /readerAppResumeRestoreWindowMs/);

const context = {};
vm.createContext(context);
vm.runInContext(`
  ${extractFunction("normalizedStoredReaderPosition")}
  globalThis.normalize = normalizedStoredReaderPosition;
`, context);
const normalized = context.normalize({
  mode: "reader",
  reference: "James 1",
  scriptureTop: 812,
  activeVerse: 22,
  savedAt: 123,
  readerAnchor: { mode: "reader", reference: "James 1", verse: "22", offset: 48 },
});
assert.equal(normalized.mode, "reader");
assert.equal(normalized.reference, "James 1");
assert.equal(normalized.scriptureTop, 812);
assert.equal(normalized.activeVerse, 22);
assert.equal(normalized.readerAnchor.verse, "22");
assert.equal(context.normalize({ mode: "big", reference: "James 1" }), null);
assert.equal(context.normalize({ mode: "reader", reference: "James 1", scriptureTop: 10 }), null);

const startup = vm.createContext({
  URLSearchParams,
  window: { location: { search: "" }, bsbOffline: { active: false } },
  state: {},
  bibleData: { "James 1": {} },
  sharedReferenceFromUrl: () => "",
  requestedModeFromUrl: () => "",
  refreshModeFromSession: () => null,
  savedReaderPosition: () => normalized,
  setReferenceFromString(ref) {
    startup.state.reference = ref;
    return true;
  },
  resolvedVerseOfDay: async () => ({ reference: "John 3:16" }),
});
vm.runInContext(extractFunction("applyStartupExperience"), startup);
for (const active of [false, true]) {
  startup.window.bsbOffline.active = active;
  startup.state = { startupMode: "parallel", startVerseOfDay: true };
  const position = await vm.runInContext("applyStartupExperience()", startup);
  assert.equal(startup.state.reference, "James 1:22");
  assert.equal(position.scriptureTop, 812);
  assert.equal(position.readerAnchor.mode, "parallel");
}
startup.window = { location: { search: "" }, Capacitor: { isNativePlatform: () => true, getPlatform: () => "android" } };
startup.state = { startupMode: "reader", startVerseOfDay: false, reference: "John 3" };
const androidPosition = await vm.runInContext("applyStartupExperience()", startup);
assert.equal(startup.state.reference, "James 1:22");
assert.equal(androidPosition.readerAnchor.verse, "22");
assert.equal(androidPosition.scriptureTop, 812);

startup.state = { startupMode: "reader", startVerseOfDay: true };
startup.requestedModeFromUrl = () => "vod";
assert.equal(await vm.runInContext("applyStartupExperience()", startup), undefined);
assert.equal(startup.state.reference, "John 3:16");

assert.match(
  source,
  /document\.visibilityState === "hidden"[\s\S]*?rememberReaderScrollBeforeAppSwitch\(\)[\s\S]*?restoreReaderScrollAfterAppSwitch\(\)/,
);
assert.match(source, /window\.addEventListener\("pagehide", rememberReaderScrollBeforeAppSwitch\)/);
assert.match(source, /window\.addEventListener\("pageshow", \(\) => \{[\s\S]*?restoreReaderScrollAfterAppSwitch\(\{ allowStored: isStandaloneWebApp\(\) \}\)/);
assert.match(source, /window\.addEventListener\("blur", \(\) => \{[\s\S]*?isStandaloneWebApp\(\)[\s\S]*?rememberReaderScrollBeforeAppSwitch\(\)/);
assert.match(source, /window\.addEventListener\("focus", \(\) => \{[\s\S]*?isStandaloneWebApp\(\)[\s\S]*?allowStored: true/);
assert.match(source, /window\.setInterval\(readerLifecycleHeartbeatTick, readerLifecycleHeartbeatIntervalMs\)/);
assert.match(extractFunction("readerLifecycleHeartbeatTick"), /elapsed > readerLifecycleResumeGapMs/);
assert.match(extractFunction("handleReaderScrollPositionChange"), /unexpectedTopReset/);
assert.match(extractFunction("scheduleReaderPositionPersistence"), /captureReaderScroll\(\{ preferLastReaderAnchor: true \}\)/);

const heartbeatContext = {};
vm.createContext(heartbeatContext);
vm.runInContext(`
  const Date = { now: () => 2600 };
  let readerLifecycleHeartbeatAt = 1000;
  const readerLifecycleResumeGapMs = 1200;
  const readerUserScrollIntentUntil = 0;
  const dataLoading = false;
  const dataError = "";
  const state = { mode: "reader" };
  const isStandaloneWebApp = () => true;
  let restores = 0;
  const restoreReaderScrollAfterAppSwitch = (options) => {
    if (options.allowStored) restores += 1;
  };
  ${extractFunction("readerLifecycleHeartbeatTick")}
  readerLifecycleHeartbeatTick();
  globalThis.result = { restores, heartbeat: readerLifecycleHeartbeatAt };
`, heartbeatContext);
assert.equal(heartbeatContext.result.restores, 1);
assert.equal(heartbeatContext.result.heartbeat, 2600);

const resetContext = {};
vm.createContext(resetContext);
vm.runInContext(`
  const Date = { now: () => 5000 };
  const window = {};
  const state = { mode: "reader" };
  const lastReaderViewportSize = null;
  let readerTopReset = null;
  const lastReaderScrollAnchor = null;
  const document = { visibilityState: "visible", querySelector: () => ({ scrollTop: 0 }) };
  let readerViewportScrollState = null;
  const protectedPosition = {
    mode: "reader",
    reference: "James 1",
    scriptureTop: 812,
  };
  const protectedReaderPosition = () => protectedPosition;
  let readerAppVisibilityScrollState = null;
  let readerUserScrollIntentUntil = 0;
  let restores = 0;
  let refreshes = 0;
  let persists = 0;
  const restoreReaderScrollAfterAppSwitch = () => { restores += 1; };
  const refreshLastReaderScrollAnchor = () => { refreshes += 1; };
  const scheduleReaderPositionPersistence = () => { persists += 1; };
  ${extractFunction("androidReaderViewport")}
  ${extractFunction("readerViewportOrientationChanged")}
  ${extractFunction("handleReaderScrollPositionChange")}
  handleReaderScrollPositionChange();
  globalThis.result = { restores, refreshes, persists, restoredState: readerAppVisibilityScrollState };
`, resetContext);
assert.equal(resetContext.result.restores, 1);
assert.equal(resetContext.result.refreshes, 0);
assert.equal(resetContext.result.persists, 0);
assert.equal(resetContext.result.restoredState.scriptureTop, 812);

console.log("Reader lifecycle scroll tests passed");

// Exercise queued animation frames as well as timers: clearing a timeout alone
// does not cancel the two frames already scheduled before a touch gesture.
function lifecycleHarness() {
  const sandbox = {};
  vm.createContext(sandbox);
  vm.runInContext(`
    let now = 5000;
    const Date = { now: () => now };
    const document = { visibilityState: "visible", querySelector: () => ({}) };
    const window = {};
    const state = { mode: "reader", reference: "Hebrews 10" };
    let readerScrollRestoreGeneration = 0;
    let readerViewportRestoreTimer = 0;
    let readerViewportScrollState = null;
    let readerTopReset = null;
    let readerAppVisibilityRestoreTimer = 0;
    let readerAppResumeRestoreDeadline = 0;
    let readerUserScrollIntentUntil = 0;
    const readerAppResumeRestoreWindowMs = 1600;
    let readerAppVisibilityScrollState = {
      mode: "reader", reference: "Hebrews 10", scriptureTop: 0,
    };
    const frames = [];
    const timers = [];
    const requestAnimationFrame = fn => frames.push(fn);
    const setTimeout = fn => { timers.push(fn); return timers.length; };
    const clearTimeout = () => {};
    let restores = 0;
    const restoreReaderScroll = () => { restores++; };
    const updateReaderTopButton = () => {};
    const cancelScrollPositionAnimation = () => {};
    const savedReaderPosition = () => ({ mode: "reader", reference: "Hebrews 10", scriptureTop: 900 });
    ${extractFunction("restoreReaderScrollAfterAppSwitch")}
    ${extractFunction("cancelReaderAppResumeRestore")}
    ${extractFunction("noteReaderScrollIntent")}
    ${extractFunction("protectedReaderPosition")}
    globalThis.run = code => eval(code);
  `, sandbox);
  return sandbox;
}
const interrupted = lifecycleHarness();
interrupted.run('restoreReaderScrollAfterAppSwitch(); noteReaderScrollIntent(); frames.splice(0).forEach(fn => fn()); timers.splice(0).forEach(fn => fn()); frames.splice(0).forEach(fn => fn());');
assert.equal(interrupted.run('restores'), 0, 'A gesture invalidates every queued resume correction');
assert.equal(interrupted.run('protectedReaderPosition()'), null, 'Old storage must not fight an ordinary scroll to the top');
const changedChapter = lifecycleHarness();
changedChapter.run('restoreReaderScrollAfterAppSwitch(); state.reference = "Hebrews 11"; frames.splice(0).forEach(fn => fn()); timers.splice(0).forEach(fn => fn());');
assert.equal(changedChapter.run('restores'), 0, 'Queued corrections cannot jump into another chapter');
const normalResume = lifecycleHarness();
normalResume.run('restoreReaderScrollAfterAppSwitch(); frames.splice(0).forEach(fn => fn());');
assert.equal(normalResume.run('restores'), 1, 'Uninterrupted resume still restores');

const geometry = {};
vm.createContext(geometry);
vm.runInContext(`
  const state = { mode: "reader", reference: "Hebrews 10" };
  const window = {};
  const scripture = {
    scrollTop: 0, scrollLeft: 0,
    getBoundingClientRect: () => ({ top: 0 }),
    querySelectorAll: () => [{ dataset: { verse: "1" }, getBoundingClientRect: () => ({ top: 220 - scripture.scrollTop }) }],
  };
  const document = { querySelector: selector => selector === ".scripture" ? scripture : null };
  const lastReaderScrollAnchor = null;
  const refreshLastReaderScrollAnchor = () => {};
  const restoreScrollPosition = (target, left, top) => { target.scrollTop = top; };
  ${extractFunction("restoreReaderScroll")}
  ${extractFunction("viewportAdjustedReaderAnchor")}
  ${extractFunction("normalizedStoredReaderPosition")}
  globalThis.run = code => eval(code);
`, geometry);
geometry.run('restoreReaderScroll({ scriptureTop: 0, readerAnchor: { ...state, verse: "1", offset: 96 } });');
assert.equal(geometry.run('scripture.scrollTop'), 0, 'Chapter top must retain its title and heading');
assert.equal(geometry.run('viewportAdjustedReaderAnchor({ offset: 220 }).offset'), 220);
assert.equal(geometry.run('viewportAdjustedReaderAnchor({ offset: -350 }).offset'), -350);
assert.equal(geometry.run('normalizedStoredReaderPosition({ ...state, scriptureTop: 600, readerAnchor: { verse: "1", offset: -350 } }).readerAnchor.offset'), -350, 'Tall partially visible verses keep their exact persisted offset');

const rotation = vm.createContext({});
vm.runInContext(`
  const state = { mode: "parallel", reference: "1 Corinthians 11" };
  const window = { innerWidth: 852, innerHeight: 393 };
  const document = { visibilityState: "visible", querySelector: selector => selector === ".scripture" ? scripture : null };
  const scripture = {
    scrollTop: 0,
    getBoundingClientRect: () => ({ top: 60 }),
    querySelectorAll: () => [
      { dataset: { verse: "6" }, getBoundingClientRect: () => ({ top: 360 - scripture.scrollTop }) },
    ],
  };
  let lastReaderViewportSize = { width: 393, height: 852 };
  let lastReaderScrollAnchor = { ...state, verse: "6", offset: 32, scrollTop: 780 };
  let lastReaderNonTopScrollAnchor = lastReaderScrollAnchor;
  let readerUserScrollIntentUntil = 0;
  let readerViewportScrollState = null;
  let readerTopReset = null;
  const scheduleReaderPositionPersistence = () => {};
  const protectedReaderPosition = () => null;
  let readerViewportRestoreTimer = 0;
  let presentationResizeTimer = 0;
  const cancelReaderAppResumeRestore = () => {};
  const deferViewportRefreshForActiveInput = () => false;
  const scriptureSearchOwnsViewport = () => false;
  const renderPreservingReaderScroll = ({ scrollState }) => {
    scripture.scrollTop = 0;
    restoreReaderScroll(scrollState);
  };
  const frames = [];
  const timers = new Map();
  let timerId = 0;
  const requestAnimationFrame = callback => frames.push(callback);
  const setTimeout = callback => { timers.set(++timerId, callback); return timerId; };
  const clearTimeout = id => timers.delete(id);
  const updateReaderTopButton = () => {};
  const refreshLastReaderScrollAnchor = () => {
    lastReaderScrollAnchor = { ...state, verse: "1", offset: 0, scrollTop: scripture.scrollTop };
    lastReaderNonTopScrollAnchor = null;
  };
  const restoreScrollPosition = (target, left, top) => { target.scrollTop = top; };
  ${extractFunction("androidReaderViewport")}
  ${extractFunction("readerViewportOrientationChanged")}
  ${extractFunction("handleReaderScrollPositionChange")}
  ${extractFunction("isMatchingReaderAnchor")}
  ${extractFunction("preferredViewportReaderScrollAnchor")}
  ${extractFunction("viewportAdjustedReaderAnchor")}
  ${extractFunction("captureReaderScroll")}
  ${extractFunction("restoreReaderScroll")}
  ${extractFunction("shouldPreserveReaderViewportScroll")}
  ${extractFunction("preserveReaderViewportScroll")}
  ${extractFunction("preserveReaderScrollAfterViewportChange")}
  ${extractFunction("renderAfterViewportChangePreservingReaderScroll")}
  globalThis.run = code => eval(code);
`, rotation);
rotation.run("handleReaderScrollPositionChange(); restoreReaderScroll(captureReaderScroll({ preferLastReaderAnchor: true }));");
assert.equal(rotation.run("scripture.scrollTop"), 268, "Landscape restores verse 6 after reflow resets scrollTop");
rotation.run(`
  scripture.scrollTop = 0;
  lastReaderScrollAnchor = { ...state, verse: "6", offset: 32, scrollTop: 0 };
  restoreReaderScroll(captureReaderScroll({ preferLastReaderAnchor: true }));
`);
assert.equal(rotation.run("scripture.scrollTop"), 0, "Rotating at chapter top retains the heading");
rotation.run(`
  lastReaderScrollAnchor = { ...state, verse: "6", offset: 32, scrollTop: 780 };
  lastReaderNonTopScrollAnchor = lastReaderScrollAnchor;
  preserveReaderViewportScroll();
  frames.splice(0).forEach(callback => callback());
  // The toolbar render and a later WebKit layout reset both see the new size.
  lastReaderViewportSize = { width: window.innerWidth, height: window.innerHeight };
  scripture.scrollTop = 0;
  refreshLastReaderScrollAnchor();
  handleReaderScrollPositionChange();
  preserveReaderViewportScroll();
  timers.forEach(callback => callback());
`);
assert.equal(rotation.run("scripture.scrollTop"), 268, "Late iPhone reflow restores the original verse across renders");
assert.equal(rotation.run("readerViewportScrollState"), null, "The saved rotation position is released after settling");
rotation.run(`
  frames.length = 0;
  timers.clear();
  window.innerWidth = 393;
  window.innerHeight = 852;
  lastReaderViewportSize = { width: 393, height: 852 };
  lastReaderScrollAnchor = { ...state, verse: "6", offset: 32, scrollTop: 780 };
  lastReaderNonTopScrollAnchor = lastReaderScrollAnchor;
  scripture.scrollTop = 0;
  handleReaderScrollPositionChange();
`);
assert.equal(rotation.run("lastReaderScrollAnchor.verse"), "1", "WebKit fires the reset while the old viewport is still reported");
assert.equal(rotation.run("scripture.scrollTop"), 0, "A top scroll alone does not trigger a restore");
rotation.run(`
  window.innerWidth = 852;
  window.innerHeight = 393;
  preserveReaderViewportScroll();
  timers.forEach(callback => callback());
`);
assert.equal(rotation.run("scripture.scrollTop"), 268, "A subsequent orientation flip restores the verse before the early reset");
// Android multi-window keyboards can resize the Reader without rotating it.
for (const [width, height, nextWidth, nextHeight, android] of [
  [393, 852, 393, 490, true],
  [393, 490, 393, 852, true],
  [393, 852, 852, 393, false],
  [852, 393, 393, 852, false],
]) {
  rotation.run(`window.navigator = { userAgent: "${android ? 'Android' : 'iOS'}" };`);
  rotation.run(`
    state.mode = "reader";
    frames.length = 0;
    timers.clear();
    readerViewportScrollState = null;
    window.innerWidth = ${width};
    window.innerHeight = ${height};
    lastReaderViewportSize = { width: window.innerWidth, height: window.innerHeight };
    lastReaderScrollAnchor = { ...state, verse: "6", offset: 32, scrollTop: 780 };
    lastReaderNonTopScrollAnchor = lastReaderScrollAnchor;
    scripture.scrollTop = 0;
    // A reset can be delivered as part of the preceding touch scroll.
    readerUserScrollIntentUntil = Date.now() + 2400;
    handleReaderScrollPositionChange();
    window.innerWidth = ${nextWidth};
    window.innerHeight = ${nextHeight};
    preserveReaderScrollAfterViewportChange();
    renderAfterViewportChangePreservingReaderScroll();
    frames.splice(0).forEach(callback => callback());
    // Simulate another reset between the first frame and the toolbar render.
    scripture.scrollTop = 0;
    handleReaderScrollPositionChange();
    [...timers.values()].reverse().forEach(callback => callback());
  `);
  assert.equal(rotation.run("scripture.scrollTop"), 268,
    "Reader restores the same verse across viewport changes despite early and late resets");
}

rotation.run(`
  readerViewportScrollState = null;
  readerTopReset = null;
  lastReaderScrollAnchor = { ...state, verse: "1", offset: 96, scrollTop: 0 };
  lastReaderNonTopScrollAnchor = null;
  scripture.scrollTop = 0;
  frames.length = 0;
  timers.clear();
  window.innerWidth = 852;
  window.innerHeight = 393;
  preserveReaderScrollAfterViewportChange();
  frames.splice(0).forEach(callback => callback());
`);
assert.equal(rotation.run("scripture.scrollTop"), 0, "Rotating at the start of Reader keeps the chapter heading visible");

console.log("Reader lifecycle interruption and rotation regressions passed");

// A panel swipe owns its snapshot independently of resize/rotation work.
for (const mode of ["reader", "parallel"]) {
  const state = { mode, reference: "John 3", verse: 5 };
  const scrollState = { ...state, scriptureTop: 740 };
  let top = 740;
  const frames = [];
  const context = vm.createContext({
    state, scrollState, readerViewportScrollState: null,
    render() { top = 0; },
    requestAnimationFrame(callback) { frames.push(callback); },
    restoreReaderScroll(snapshot) { top = snapshot.scriptureTop; },
    activeInlineSearchQuery: () => "",
    document: { documentElement: { dataset: {} } },
    localStorage: { setItem() {} },
    resetFocusToolSurfaces() {}, scheduleCloudSync() {}, showFocusModeNotice() {},
  });
  vm.runInContext(["toggleFocusMode", "renderPreservingReaderScroll"].map(extractFunction).join("\n"), context);
  for (const focus of [true, false]) {
    vm.runInContext("toggleFocusMode({ animate: false, scrollState })", context);
    assert.equal(state.focusMode, focus);
    assert.equal(top, 740);
    while (frames.length) {
      top = 0;
      frames.shift()();
      assert.equal(top, 740);
    }
  }
  vm.runInContext("renderPreservingReaderScroll({ scrollState, viewportRestore: true })", context);
  while (frames.length) frames.shift()();
  assert.equal(top, 0, "Obsolete viewport snapshots should still be ignored");
}
