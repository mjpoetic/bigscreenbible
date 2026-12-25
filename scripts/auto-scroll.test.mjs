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

const settings = { autoScrollEnabled: true, sharedPassage: {}, passageAutoScrollEnabled: false };
const controlsEnabled = vm.runInNewContext(`
  ${extractFunction("readerAutoScrollEnabled")}
  ${extractFunction("readerAutoScrollControlsEnabled")}
  readerAutoScrollControlsEnabled
`, { state: settings });
assert.equal(controlsEnabled(), false);
settings.passageAutoScrollEnabled = true;
settings.autoScrollEnabled = false;
assert.equal(controlsEnabled(), true);
settings.sharedPassage = null;
assert.equal(Boolean(controlsEnabled()), false);

const normalizeContext = {};
vm.createContext(normalizeContext);
vm.runInContext(`
  const defaultAutoScrollSpeed = "normal";
  const autoScrollSpeedCodes = ["slow", "normal", "fast"];
  ${extractFunction("normalizedAutoScrollSpeed")}
  globalThis.normalize = normalizedAutoScrollSpeed;
`, normalizeContext);

assert.equal(normalizeContext.normalize("slow"), "slow");
assert.equal(normalizeContext.normalize("normal"), "normal");
assert.equal(normalizeContext.normalize("fast"), "fast");
assert.equal(normalizeContext.normalize("unexpected"), "normal");
assert.equal(normalizeContext.normalize(null), "normal");
assert.equal(normalizeContext.normalize("0.25"), "0.25");
assert.equal(normalizeContext.normalize("1.35"), "1.35");
assert.equal(normalizeContext.normalize("3"), "3");
assert.equal(normalizeContext.normalize("0"), "normal");
assert.equal(normalizeContext.normalize("4"), "normal");

const stepContext = {};
vm.createContext(stepContext);
vm.runInContext(`
  const state = { autoScrollActive: true };
  let roundedScrollTop = 100;
  const surface = {
    get scrollTop() { return roundedScrollTop; },
    set scrollTop(value) { roundedScrollTop = Math.floor(value); },
    scrollHeight: 2000,
    clientHeight: 500,
  };
  const document = { visibilityState: "visible" };
  let readerAutoScrollLastTime = 1000;
  let readerAutoScrollPosition = 100;
  let readerAutoScrollFrame = 0;
  let paused = 0;
  let toast = "";
  const readerAutoScrollSurface = () => surface;
  const activeAutoScrollSpeed = () => ({ pixelsPerSecond: 24 });
  const pauseReaderAutoScroll = () => {
    state.autoScrollActive = false;
    paused += 1;
  };
  const showToast = (message) => { toast = message; };
  const requestAnimationFrame = () => 17;
  ${extractFunction("readerAutoScrollStep")}
  for (let timestamp = 1016; timestamp <= 1160; timestamp += 16) {
    readerAutoScrollStep(timestamp);
  }
  globalThis.first = {
    top: surface.scrollTop,
    position: readerAutoScrollPosition,
    frame: readerAutoScrollFrame,
    active: state.autoScrollActive,
  };
  surface.scrollTop = 1500;
  readerAutoScrollPosition = 1500;
  state.autoScrollActive = true;
  readerAutoScrollStep(1200);
  globalThis.end = { paused, toast, active: state.autoScrollActive };
`, stepContext);

assert.equal(stepContext.first.top, 103);
assert.ok(Math.abs(stepContext.first.position - 103.84) < 0.0001);
assert.equal(stepContext.first.frame, 17);
assert.equal(stepContext.first.active, true);
assert.equal(stepContext.end.paused, 1);
assert.equal(stepContext.end.toast, "End of chapter");
assert.equal(stepContext.end.active, false);

assert.match(source, /id="readerAutoScrollButton"/);
assert.match(source, /\{ code: "slow", name: "Slow", pixelsPerSecond: 10 \}/);
assert.match(source, /\{ code: "normal", name: "Normal", pixelsPerSecond: 24 \}/);
assert.match(source, /\{ code: "fast", name: "Fast", pixelsPerSecond: 48 \}/);
assert.match(extractFunction("readerAutoScrollButton"), /if \(!readerAutoScrollControlsEnabled\(\)\)/);
assert.match(source, /aria-pressed="\$\{active \? "true" : "false"\}"/);
assert.match(source, /\["A", "Start or pause Reader \/ Parallel auto-scroll"\]/);
assert.match(
  extractFunction("handleGlobalShortcuts"),
  /!event\.shiftKey && key === "a" && canUseReaderKeyboardNavigation\(\)/,
);
assert.match(extractFunction("handleReaderGestureEnd"), /toggleReaderAutoScrollFromGesture\(\)/);
assert.match(extractFunction("finishReaderBlankTap"), /toggleReaderFocusFromGesture\(\)/);
assert.doesNotMatch(extractFunction("readerAutoScrollStep"), /moveChapter/);
assert.match(extractFunction("startReaderAutoScroll"), /if \(!readerAutoScrollControlsEnabled\(\)\)/);
assert.match(source, /autoScrollEnabled: state\.autoScrollEnabled/);
assert.match(source, /localStorage\.setItem\("lw_auto_scroll_enabled", String\(state\.autoScrollEnabled\)\)/);
assert.match(source, /autoScrollSpeed: state\.autoScrollSpeed/);
assert.match(source, /localStorage\.setItem\("lw_auto_scroll_speed", state\.autoScrollSpeed\)/);
assert.match(source, /id="\$\{controlId\("AutoScrollEnabledToggle"\)\}"/);
assert.match(source, /data-auto-scroll-speed="\$\{speed\.code\}"/);
assert.match(source, /When auto-scroll is enabled in Settings, two-finger tap starts or pauses it/);
assert.match(source, /<span>Start or pause auto-scroll when enabled\. In Focus Mode, double tap with two fingers to toggle Focus Reading\.<\/span>/);
assert.match(source, /toggleReaderAutoScroll\(\{ announce: false \}\)/);

assert.match(styles, /\.reader-auto-scroll-button \{[\s\S]*?position: fixed/);
assert.match(styles, /\.reader-auto-scroll-button\[data-tooltip\] \{[\s\S]*?position: fixed/);
assert.match(styles, /\.reader-auto-scroll-button \{[\s\S]*?left: 50%/);
assert.match(styles, /\.reader-auto-scroll-button\.active/);
assert.match(styles, /\.app-shell\.toast-visible \.reader-auto-scroll-button\[data-tooltip\]::after/);
assert.match(styles, /\.app-shell\.focus-shell \.reader-auto-scroll-button/);

// Exercise asynchronous wake-lock grants, refusal, release, and rapid restart.
const wakeContext = {
  state: { autoScrollActive: true },
  document: { visibilityState: "visible" },
  navigator: {},
};
vm.createContext(wakeContext);
vm.runInContext(`
  let readerAutoScrollWakeLock = null;
  let readerAutoScrollWakeLockRequest = null;
  ${extractFunction("releaseReaderAutoScrollWakeLock")}
  ${extractFunction("requestReaderAutoScrollWakeLock")}
  globalThis.acquire = requestReaderAutoScrollWakeLock;
  globalThis.release = releaseReaderAutoScrollWakeLock;
`, wakeContext);
const settle = () => new Promise((resolve) => setImmediate(resolve));
const grants = [];
let requests = 0;
wakeContext.acquire(); // Unsupported browsers remain usable.
wakeContext.navigator.wakeLock = {
  request(type) {
    assert.equal(type, "screen");
    requests += 1;
    return new Promise((resolve, reject) => grants.push({ resolve, reject }));
  },
};
function makeLock() {
  return {
    released: false,
    releases: 0,
    addEventListener(type, callback) {
      assert.equal(type, "release");
      this.onRelease = callback;
    },
    async release() {
      this.released = true;
      this.releases += 1;
      this.onRelease?.();
    },
  };
}
wakeContext.acquire();
wakeContext.acquire();
assert.equal(requests, 1, "Deduplicate pending requests");
const firstLock = makeLock();
grants.shift().resolve(firstLock);
await settle();
wakeContext.acquire();
assert.equal(requests, 1, "Reuse held lock");
wakeContext.state.autoScrollActive = false;
wakeContext.release();
assert.equal(firstLock.releases, 1);
wakeContext.acquire();
assert.equal(requests, 1, "Paused scrolling must not acquire a lock");

wakeContext.state.autoScrollActive = true;
wakeContext.acquire();
const staleGrant = grants.shift();
wakeContext.release();
wakeContext.acquire();
const currentGrant = grants.shift();
const currentLock = makeLock();
currentGrant.resolve(currentLock);
await settle();
const staleLock = makeLock();
staleGrant.resolve(staleLock);
await settle();
assert.equal(staleLock.releases, 1, "Release stale grants after rapid pause/restart");
assert.equal(currentLock.releases, 0, "Stale grants must not release the new lock");
wakeContext.release();
assert.equal(currentLock.releases, 1);

wakeContext.acquire();
grants.shift().reject(new Error("Battery policy denied wake lock"));
await settle();
assert.equal(wakeContext.state.autoScrollActive, true);
wakeContext.acquire();
const hiddenLock = makeLock();
wakeContext.document.visibilityState = "hidden";
grants.shift().resolve(hiddenLock);
await settle();
assert.equal(hiddenLock.releases, 1, "Release grants arriving after the page hides");
const beforeHiddenRequest = requests;
wakeContext.acquire();
assert.equal(requests, beforeHiddenRequest);
wakeContext.document.visibilityState = "visible";
wakeContext.acquire();
const systemLock = makeLock();
grants.shift().resolve(systemLock);
await settle();
await systemLock.release(); // The operating system can release locks independently.
wakeContext.acquire();
const replacementLock = makeLock();
grants.shift().resolve(replacementLock);
await settle();
wakeContext.release();
assert.equal(replacementLock.releases, 1);
assert.match(extractFunction("startReaderAutoScroll"), /requestReaderAutoScrollWakeLock\(\)/);
assert.match(extractFunction("pauseReaderAutoScroll"), /releaseReaderAutoScrollWakeLock\(\)/);
assert.match(source, /window.addEventListener\("pagehide", \(\) => pauseReaderAutoScroll/);

console.log("Auto-scroll and screen wake-lock tests passed");

const holdTimers = new Map(); let holdTimerId = 0, holdOpened = 0, holdPlayed = 0, holdRevealed = 0;
const holdContext = vm.createContext({
  state: { focusReading: false, focusMode: true },
  setTimeout: fn => { holdTimers.set(++holdTimerId, fn); return holdTimerId; },
  clearTimeout: id => holdTimers.delete(id),
  toggleFocusReading: () => { holdOpened++; holdContext.state.focusReading = true; },
  revealMobileSettingsButton: () => holdRevealed++, toggleReaderAutoScroll: () => holdPlayed++,
});
vm.runInContext(`let readerAutoScrollHoldConsumed = false; ${extractFunction("bindReaderAutoScrollButton")}`, holdContext);
const holdButton = () => {
  const listeners = new Map(); const button = { isConnected: true, addEventListener: (type, fn) => listeners.set(type, fn) };
  holdContext.bindReaderAutoScrollButton(button);
  return { button, fire: (type, extra = {}) => listeners.get(type)?.({ button: 0, isPrimary: true, clientX: 20, clientY: 20, preventDefault() {}, stopImmediatePropagation() {}, ...extra }) };
};
const firstHold = holdButton();
firstHold.fire('pointerdown'); firstHold.fire('pointerup'); firstHold.fire('click');
assert.equal(holdPlayed, 1, 'Short tap preserves playback'); assert.equal(holdTimers.size, 0);
firstHold.fire('pointerdown'); [...holdTimers.values()][0]();
assert.equal(holdOpened, 1, 'Hold opens Focus Reading');
const rebuiltHold = holdButton(); rebuiltHold.fire('click');
assert.equal(holdPlayed, 1, 'Release click after Reader rerender never toggles playback');
rebuiltHold.fire('pointerdown'); rebuiltHold.fire('pointerup'); rebuiltHold.fire('click');
assert.equal(holdPlayed, 2, 'Next deliberate tap still works');
rebuiltHold.fire('pointerdown'); [...holdTimers.values()][0](); rebuiltHold.fire('pointerup'); rebuiltHold.fire('click');
assert.equal(holdOpened, 1, 'Holding active Focus Reading keeps it open'); assert.equal(holdRevealed, 1);
for (const type of ['pointermove', 'pointercancel', 'pointerleave', 'blur']) {
  rebuiltHold.fire('pointerdown'); rebuiltHold.fire(type, { clientX: 40 });
  assert.equal(holdTimers.size, 0, `${type} cancels a pending hold`);
}
rebuiltHold.fire('pointerdown', { button: 2 }); assert.equal(holdTimers.size, 0, 'Secondary click never starts hold');
rebuiltHold.fire('pointerdown'); rebuiltHold.button.isConnected = false; [...holdTimers.values()][0]();
assert.equal(holdOpened, 1, 'Detached button cannot open Focus Reading');
console.log('Auto-scroll hold: tap, hold, release suppression, rerender, active mode, and cancellation passed.');

// Custom speeds use the same pacing engine as the legacy presets.
const speedContext = {
  state: { autoScrollSpeed: "1.35" },
  autoScrollSpeeds: [{ code: "slow", name: "Slow", pixelsPerSecond: 10 }, { code: "normal", name: "Normal", pixelsPerSecond: 24 }, { code: "fast", name: "Fast", pixelsPerSecond: 48 }],
  normalizedAutoScrollSpeed: normalizeContext.normalize,
};
vm.createContext(speedContext);
vm.runInContext(`${extractFunction("activeAutoScrollSpeed")}
${extractFunction("readerAutoScrollSpeedLabel")}
globalThis.speed = activeAutoScrollSpeed(); globalThis.label = readerAutoScrollSpeedLabel();`, speedContext);
assert.equal(speedContext.speed.pixelsPerSecond, 32.400000000000006);
assert.equal(speedContext.label, "1.35×");
speedContext.state.autoScrollSpeed = "normal";
assert.equal(vm.runInContext("readerAutoScrollSpeedLabel()", speedContext), "1×");
assert.doesNotMatch(extractFunction("readerAutoScrollButton"), /Hold for Focus Reading/);

vm.runInContext(`${extractFunction("nextReaderAutoScrollSpeed")}
globalThis.nextSpeed = nextReaderAutoScrollSpeed;`, speedContext);
for (const [current, expected] of [["0.25", 0.5], ["0.5", 1], ["1", 1.5], ["1.35", 1.5], ["1.5", 2], ["2", 2.5], ["2.5", 3], ["3", 0.5], ["slow", 0.5], ["normal", 1.5], ["fast", 2.5]]) {
  speedContext.state.autoScrollSpeed = current;
  assert.equal(speedContext.nextSpeed(), expected, `Cycle from ${current}`);
}

{
// Holding cycles repeatedly, while release suppresses the native popover click.
const holdHandlers = new Map();
const holdTimers = new Map();
let holdTimerId = 0;
let advances = 0;
const holdButton = {
  isConnected: true,
  addEventListener(type, handler) { holdHandlers.set(type, handler); },
};
const speedHoldContext = {
  document: { visibilityState: "visible" },
  setTimeout(callback, delay) { const id = ++holdTimerId; holdTimers.set(id, { callback, delay }); return id; },
  clearTimeout(id) { holdTimers.delete(id); },
};
vm.createContext(speedHoldContext);
vm.runInContext(`${extractFunction("bindReaderAutoScrollSpeedHold")}\nglobalThis.bind = bindReaderAutoScrollSpeedHold;`, speedHoldContext);
speedHoldContext.bind(holdButton, () => advances++);
const fire = (type, extra = {}) => {
  const event = { prevented: false, preventDefault() { this.prevented = true; }, ...extra };
  holdHandlers.get(type)(event);
  return event;
};
const tick = (delay) => {
  const [id, timer] = [...holdTimers].find(([, timer]) => timer.delay === delay);
  holdTimers.delete(id);
  timer.callback();
};
fire("pointerdown", { button: 0 });
fire("pointerup");
assert.equal(advances, 0);
assert.equal(fire("click").prevented, false, "Quick click opens slider normally");
fire("pointerdown", { button: 0 });
tick(500);
tick(650);
assert.equal(advances, 2, "Hold keeps advancing");
assert.equal(fire("contextmenu").prevented, true);
fire("pointerup");
assert.equal(holdTimers.size, 0);
assert.equal(fire("click").prevented, true, "Release does not open slider");
for (const type of ["pointercancel", "pointerleave", "lostpointercapture", "blur"]) {
  fire("pointerdown", { button: 0 });
  fire(type);
  assert.equal(holdTimers.size, 0, `${type} stops holding`);
}
fire("pointerdown", { button: 2 });
assert.equal(holdTimers.size, 0, "Secondary click never cycles");
fire("pointerdown", { button: 0 });
holdButton.isConnected = false;
tick(500);
assert.equal(holdTimers.size, 0, "Rerender stops stale timers");
assert.equal(advances, 2);
console.log("Speed hold: quick click, repeat, release suppression, cancellation, and rerender passed.");

}
