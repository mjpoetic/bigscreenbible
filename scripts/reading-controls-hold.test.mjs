import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../assets/bible-app.js', import.meta.url), 'utf8');
const handlers = new Map();
const timers = new Map();
let timerId = 0, fades = 0, haptics = 0;
const storage = new Map();
const button = { isConnected: true, addEventListener(name, handler) { handlers.set(name, handler); } };
const context = vm.createContext({
  setTimeout(fn, delay) { assert.equal(delay, 250); timers.set(++timerId, fn); return timerId; },
  clearTimeout(id) { timers.delete(id); },
  state: {},
  localStorage: { setItem: (key, value) => storage.set(key, value) },
  scheduleCloudSync() {},
  updateReaderControlsFadePopover() {},
  revealMobileSettingsButton(event, options) {
    assert.equal(event, undefined);
    assert.equal(options.fadeNow, true);
    fades++;
  },
  playControlHaptic() { haptics++; },
});
vm.runInContext(source.slice(source.indexOf('function savedShowControlsFadeToggle('), source.indexOf('function savedRedLetters(')), context);
context.localStorage.getItem = key => storage.get(key) ?? null;
context.window = {};
assert.equal(context.savedShowControlsFadeToggle(), false, 'The website hides the button for visitors without a saved preference');
storage.set('lw_show_controls_fade_toggle', 'true');
assert.equal(context.savedShowControlsFadeToggle(), true);
context.window.Capacitor = { isNativePlatform: () => true };
storage.set('lw_show_controls_fade_toggle', 'false');
assert.equal(context.savedShowControlsFadeToggle(), false);
storage.delete('lw_show_controls_fade_toggle');
assert.equal(context.savedShowControlsFadeToggle(), true, 'Native apps retain their existing default');
vm.runInContext(source.slice(source.indexOf('const floatingControlsStorageKeys ='), source.indexOf('function bindReaderControlsFadeToggle(')), context);
context.bindReaderControlsFadeHold(button);
function fire(name, overrides = {}) {
  const event = { pointerId: 1, button: 0, clientX: 0, clientY: 0, detail: 1,
    prevented: false, stopped: false, preventDefault() { this.prevented = true; },
    stopImmediatePropagation() { this.stopped = true; }, ...overrides };
  handlers.get(name)(event);
  return event;
}
function hold() { for (const fn of [...timers.values()]) fn(); }
fire('pointerdown'); fire('pointerup'); hold();
assert.equal(fades, 0, 'A short tap leaves the native popover action intact');
assert.equal(fire('click').prevented, false);
fire('pointerdown'); hold(); hold(); fire('pointerup');
assert.equal(fades, 1, 'A hold fades once');
assert.equal(haptics, 1);
assert.equal(storage.get('lw_focus_controls_fade'), 'true');
assert.equal(storage.get('lw_focus_controls_touch_reveal'), 'true');
assert.equal(fire('click').prevented, true, 'Release does not open the popover after holding');
assert.equal(fire('click').prevented, false, 'Following clicks work normally');
for (const name of ['pointercancel', 'pointerleave', 'lostpointercapture']) {
  fire('pointerdown'); fire(name); hold();
}
fire('pointerdown'); fire('pointermove', { clientX: 13 }); hold();
assert.equal(fades, 1, 'Cancelled or dragged gestures do not fade');
fire('pointerdown', { button: 2 }); hold();
assert.equal(fades, 1, 'Secondary clicks do not fade');
fire('pointerdown'); hold(); fire('pointerup');
assert.equal(fire('click', { detail: 0 }).prevented, false, 'Keyboard activation still opens the popover');
vm.runInContext(source.slice(source.indexOf('function readerControlsFadeInRail('), source.indexOf('function updateReaderControlsFadePopover(')), context);
context.icons = { moon: '', sun: '' };
context.focusSearchPortrait = { matches: false };
context.state.showControlsFadeToggle = true;
assert.match(context.readerControlsFadeButton(), /id="readerControlsFadeToggle"/);
assert.match(context.readerControlsFadePopover(), /data-hide-reader-controls-fade-toggle>Hide this button/);
context.state.showControlsFadeToggle = false;
assert.doesNotMatch(context.readerControlsFadeButton(), /id="readerControlsFadeToggle"/);
assert.match(context.readerControlsFadePopover(), /id="readerControlsFadePopover"/);
assert.doesNotMatch(context.readerControlsFadePopover(), /data-hide-reader-controls-fade-toggle/);
Object.assign(context, {
  effectiveSideToolbarPosition: () => 'left',
  isSideToolbarAutoPositioned: () => false,
  isSideToolbarToggleEnabled: () => false,
});
vm.runInContext(source.slice(source.indexOf('function rail()'), source.indexOf('function library()')), context);
context.state.showControlsFadeToggle = true;
for (const mode of ['reader', 'parallel']) {
  context.state.mode = mode;
  context.focusSearchPortrait.matches = false;
  assert.doesNotMatch(context.rail(), /id="readerControlsFadeToggle"/);
  assert.match(context.readerControlsFadeButton(), /class="reader-controls-fade-toggle"/);
  context.focusSearchPortrait.matches = true;
  if (mode === 'reader') {
    assert.doesNotMatch(context.rail(), /id="readerControlsFadeToggle"/);
    assert.match(context.readerControlsFadeButton(), /class="reader-controls-fade-toggle"/);
  } else {
    assert.match(context.rail(), /class="portrait-rail-actions">\s*<button[^>]*id="readerControlsFadeToggle"[^>]*>.*?<\/button>\s*<button id="railSettingsToggle"/);
  }
}
context.state.focusMode = true;
assert.match(context.readerControlsFadeButton(), /class="reader-controls-fade-toggle"/);

let hideButtonClick, undo, closed = false, reflows = 0;
const popover = {
  querySelector: () => ({ addEventListener: (_, listener) => { hideButtonClick = listener; } }),
  querySelectorAll: () => [],
  addEventListener() {},
  hidePopover() { closed = true; },
};
Object.assign(context, {
  document: { getElementById: id => id === 'readerControlsFadePopover' ? popover : null },
  revealMobileSettingsButton() {},
  renderPreservingReaderScroll() { reflows++; },
  showToast(message, options) {
    if (message === 'Fade button hidden') undo = options.undo;
  },
});
vm.runInContext(source.slice(source.indexOf('function bindReaderControlsFadeToggle('), source.indexOf('function readerAutoScrollButton(')), context);
context.bindReaderControlsFadeToggle();
hideButtonClick({ detail: 1 });
assert.equal(closed, true);
assert.equal(context.state.showControlsFadeToggle, false);
assert.equal(storage.get('lw_show_controls_fade_toggle'), 'false');
assert.equal(context.state.focusControlsFade, true);
assert.equal(context.state.focusControlsTouchReveal, true);
undo();
assert.equal(context.state.showControlsFadeToggle, true);
assert.equal(storage.get('lw_show_controls_fade_toggle'), 'true');
assert.equal(reflows, 2);
console.log('Reading controls hold: tap, hold, click suppression, cancellation, drag, and keyboard passed.');

vm.runInContext(source.slice(source.indexOf('function normalizedFocusControlsFadeOpacity('), source.indexOf('function savedShowControlsFadeToggle(')), context);
for (const [input, expected] of [[null, 18], ['', 18], ['bad', 18], ['0', 1], ['105', 100], ['42', 42]]) {
  assert.equal(context.normalizedFocusControlsFadeOpacity(input), expected);
}
context.revealMobileSettingsButton = () => {};
context.setQuickReadingControlsSettings({ focusControlsFadeOpacity: '42' });
assert.equal(storage.get('lw_focus_controls_fade_opacity'), '42');
assert.equal(context.state.focusControlsFadeOpacity, 42);
const styles = new Map();
context.document = { documentElement: { style: { setProperty: (key, value) => styles.set(key, value) } } };
context.focusControlsInUse = () => false;
context.focusFloatingControls = () => [];
context.scheduleReadingControlDimming = () => {};
const dimStart = source.indexOf('function dimFloatingControls(');
vm.runInContext(source.slice(dimStart, source.indexOf('\n}', dimStart) + 2), context);
context.dimFloatingControls('focus-control-faded');
assert.equal(styles.get('--reading-faded-opacity'), '0.42');
console.log('Faded opacity defaults, bounds, storage and CSS value passed.');
