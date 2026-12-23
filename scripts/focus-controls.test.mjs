import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const source = readFileSync(new URL('../assets/bible-app.js', import.meta.url), 'utf8');
const initialPicker = source.match(/^  keepVersePickerVisible: (.+),$/m)[1];
const restoredPicker = source.match(/^  state.keepVersePickerVisible = (.+);$/m)[1];
for (const stored of [null, 'true', 'false']) {
  const localStorage = { getItem: key => key === 'lw_keep_verse_picker_visible' ? stored : null };
  assert.equal(vm.runInNewContext(initialPicker, { localStorage }), stored !== 'false');
  for (const keepVersePickerVisible of [undefined, true, false]) {
    assert.equal(vm.runInNewContext(restoredPicker, { localStorage, settings: { keepVersePickerVisible } }),
      keepVersePickerVisible ?? (stored !== 'false'));
  }
}
assert.doesNotMatch(source.slice(source.indexOf('function focusFloatingControls'), source.indexOf('function focusControlsInUse')), /#desktopFocusToolsToggle/, 'The search field icon stays visible');
const functions = source.slice(source.indexOf('function normalizedFocusControlsHideSeconds('), source.indexOf('function resetFocusToolSurfaces('));
let timers = new Map(), nextId = 0;
const controls = ['mobileFloatingSettings', 'readerAutoScrollButton', 'mobileFocusToolsToggle', 'pageDown', 'focusReadingControls', 'scriptureReaderLauncher', 'readerReturnButton', 'readerForwardButton', 'scrollSpeedToggle', 'focusPassageNotch', 'mobileFocusPassageToggle'].map(id => ({
  id, focused: false, classes: new Set(),
  classList: { add(...names) { names.forEach(n => this.owner.classes.add(n)); }, remove(...names) { names.forEach(n => this.owner.classes.delete(n)); } },
  matches() { return this.focused; },
  contains(target) { return target === this; },
}));
controls.forEach(b => b.classList.owner = b);
const context = vm.createContext({
  activeSettingsChoiceMenu: null,
  state: { focusMode: true, focusControlsFade: true, focusControlsFadeSeconds: 1.5, focusControlsHide: false, focusControlsHideSeconds: 10, mode: 'reader' },
  document: { documentElement: { style: { setProperty() {} } }, querySelector: selector => controls.find(b => b.classes.has(selector.slice(1))) ?? null, querySelectorAll: selector => selector.startsWith(".reader-page-button")
    ? controls.filter(b => b.id === "readerAutoScrollButton" || (b.id === "scrollSpeedToggle" && selector.includes(".beside-auto-scroll .scroll-speed-toggle")) || (b.id === "pageDown" && !selector.includes(".available")) || (selector.includes(".reader-return-button") && ['readerReturnButton', 'readerForwardButton'].includes(b.id)) || (selector.includes(".scripture-reader-launcher") && b.id === "scriptureReaderLauncher"))
    : selector.startsWith("#mobileFloatingSettings")
      ? controls.filter(b => (b.id !== "mobileFocusToolsToggle" || selector.includes("#mobileFocusToolsToggle")) && (b.id !== "scriptureReaderLauncher" || selector.includes(".scripture-reader-launcher")))
      : controls, getElementById: id => controls.find(b => b.id === id) },
  setTimeout: (fn, delay) => { timers.set(++nextId, { fn, delay }); return nextId; },
  clearTimeout: id => timers.delete(id),
  scheduleReadingControlDimming: () => {},
  isCompactScreen: () => false,
});
vm.runInContext(`let mobileSettingsIdleTimer = 0, focusControlsHideTimer = 0; ${functions}`, context);
const wake = () => context.revealMobileSettingsButton();
const run = delay => [...timers.values()].filter(t => t.delay === delay).forEach(t => t.fn());
wake(); run(1500);
assert.ok(controls.every(b => b.classes.has('focus-control-faded')), 'All controls fade on desktop, including auto-scroll');
assert.equal(timers.size, 1, 'Default never schedules hiding');
wake(); assert.ok(controls.every(b => b.classes.size === 0), 'Interaction restores visibility');
const scriptureTarget = { closest: selector => selector === '.scripture' ? scriptureTarget : null };
const scrollEvents = [
  { type: 'pointerdown', pointerType: 'touch' },
  { type: 'pointermove', pointerType: 'touch' },
  { type: 'touchmove' },
  { type: 'wheel' },
  { type: 'scroll' },
];
for (const brightenOnlyWhenUsed of [false, true]) {
  context.state.focusControlsTouchReveal = brightenOnlyWhenUsed;
  wake();
  const fadeTimer = nextId;
  for (const event of scrollEvents) context.revealMobileSettingsButton({ ...event, target: scriptureTarget });
  assert.equal(nextId, fadeTimer, 'Scrolling Scripture keeps the original fade deadline');
  run(1500);
  for (const event of scrollEvents) context.revealMobileSettingsButton({ ...event, target: scriptureTarget });
  assert.ok(controls.every(b => b.classes.has('focus-control-faded')), 'Continued scrolling keeps controls faded');
}
wake();

context.state.focusControlsTouchReveal = true;
context.revealMobileSettingsButton(undefined, { fadeNow: true });
assert.ok(controls.every(b => b.classes.has('focus-control-faded') && b.classes.has('focus-control-fade-now')), 'Holding fades controls immediately with the shorter transition');
assert.equal(timers.size, 0, 'The immediate fade skips the idle delay');
const fadedTarget = { closest: selector => context.document.querySelector(selector), matches: () => true };
for (const type of ['pointermove', 'scroll', 'wheel', 'touchmove', 'keydown']) {
  context.revealMobileSettingsButton({ type, target: fadedTarget });
}
context.revealMobileSettingsButton({ type: 'pointerdown', target: { closest: () => null } });
assert.ok(controls.every(b => b.classes.has('focus-control-faded')), 'Other activity leaves controls faded');
context.revealMobileSettingsButton({ type: 'pointerdown', target: fadedTarget });
assert.ok(controls.every(b => b.classes.size === 0), 'Pressing a faded control brightens all controls');
run(1500);
context.revealMobileSettingsButton({ type: 'focusin', target: fadedTarget });
assert.ok(controls.every(b => b.classes.size === 0), 'Keyboard focus brightens all controls');
context.state.focusControlsHide = true;
wake(); run(1500); run(10000);
context.revealMobileSettingsButton({ type: 'pointermove' });
assert.ok(controls.every(b => b.classes.size === 0), 'Fully hidden controls can still be recovered');
wake(); run(1500); run(10000);
context.revealMobileSettingsButton({ type: 'scroll' });
assert.ok(controls.every(b => b.classes.has('focus-control-hidden')), 'Scroll events leave hidden controls hidden');
context.revealMobileSettingsButton({ type: 'pointermove' });
assert.ok(controls.every(b => b.classes.size === 0), 'Pointer activity can still recover hidden controls');
context.state.focusControlsFadeSeconds = 4;
wake(); run(1500);
assert.ok(controls.every(b => b.classes.size === 0), 'A custom fade delay replaces the default');
run(4000);
assert.ok(controls.every(b => b.classes.has('focus-control-faded')), 'Controls fade after the custom delay');
context.state.focusControlsFadeSeconds = 1.5;
context.state.focusControlsTouchReveal = false;
context.state.focusControlsHide = true;
wake(); run(10000);
assert.ok(controls.every(b => b.classes.has('focus-control-hidden')));
context.state.settingsOpen = true;
wake(); assert.equal(timers.size, 0, 'Open settings suppress idle timers');
context.state.settingsOpen = false;
controls[1].focused = true;
wake(); run(1500); run(10000);
assert.equal(controls[1].classes.size, 0, 'Keyboard-focused auto-scroll stays visible');
controls[1].focused = false;
controls[5].focused = true;
wake(); run(1500); run(10000);
assert.equal(controls[5].classes.size, 0, 'Keyboard-focused Scripture reader launcher stays visible');
controls[5].focused = false;
context.activeSettingsChoiceMenu = { trigger: { closest: () => controls[4] } };
wake(); assert.equal(timers.size, 0, 'An open Focus Reading dropdown keeps controls visible');
context.activeSettingsChoiceMenu = null;
controls[4].focused = true;
wake(); run(1500); run(10000);
assert.equal(controls[4].classes.size, 0, 'Focus within the reading controls prevents fading');
controls[4].focused = false;
context.state.autoScrollActive = true;
const oldTimer = nextId;
context.revealMobileSettingsButton({ type: 'scroll' });
assert.equal(nextId, oldTimer, 'Automatic scroll does not restart idle timing');
context.state.autoScrollActive = false;
context.state.focusControlsFade = false;
wake(); assert.equal(timers.size, 0, 'Original desktop behavior stays visible');
assert.equal(context.normalizedFocusControlsFadeSeconds(null), 1.5);
assert.equal(context.normalizedFocusControlsFadeSeconds('bad'), 1.5);
assert.equal(context.normalizedFocusControlsFadeSeconds(0.1), 0.5);
assert.equal(context.normalizedFocusControlsFadeSeconds(2.4), 2.5);
assert.equal(context.normalizedFocusControlsFadeSeconds(10), 4);
assert.equal(context.normalizedFocusControlsHideSeconds(null), 10);
assert.equal(context.normalizedFocusControlsHideSeconds('bad'), 10);
assert.equal(context.normalizedFocusControlsHideSeconds(1), 5);
assert.equal(context.normalizedFocusControlsHideSeconds(1000), 300);
context.state.focusMode = false;
context.state.focusControlsFade = true;
for (const mode of ['reader', 'parallel']) {
  context.state.mode = mode;
  wake(); run(1500);
  assert.ok(controls[1].classes.has('focus-control-faded'), `${mode}: auto-scroll fades outside Focus`);
  assert.ok(controls[3].classes.has('focus-control-faded'), `${mode}: desktop boundary arrow fades outside Focus`);
  for (const index of [5, 6, 7]) {
    assert.ok(controls[index].classes.has('focus-control-faded'), `${mode}: Scripture reader and history controls fade outside Focus`);
  }
  assert.equal(controls[0].classes.size, 0, `${mode}: other controls stay unchanged`);
  run(10000);
  assert.ok(controls[1].classes.has('focus-control-hidden'), `${mode}: optional hiding works`);
  assert.ok([5, 6, 7].every(index => controls[index].classes.has('focus-control-hidden')), `${mode}: optional hiding includes Scripture reader and history controls`);
  wake();
  assert.ok(controls.every(b => b.classes.size === 0), `${mode}: interaction restores controls`);
  controls[5].focused = true;
  controls[6].focused = true;
  wake(); run(1500); run(10000);
  assert.ok([5, 6].every(index => controls[index].classes.size === 0), `${mode}: keyboard-focused Scripture reader and Go Back stay visible`);
  controls[5].focused = false;
  controls[6].focused = false;
  context.state.autoScrollActive = true;
  const timerBeforeScroll = nextId;
  context.revealMobileSettingsButton({ type: 'scroll' });
  assert.equal(nextId, timerBeforeScroll, `${mode}: automatic scrolling does not wake controls`);
  context.state.autoScrollActive = false;
}
context.state.mode = 'big';
assert.equal(context.floatingControlsFadeEnabled(), false);
console.log('Focus and reading control inactivity tests passed.');

// The fallback speed button shares the playback button's idle lifecycle.
context.state.mode = "reader";
for (const focusMode of [false, true]) {
  context.state.focusMode = focusMode;
  context.state.focusControlsFade = true;
  context.state.focusControlsHide = true;
  wake(); run(1500);
  assert.ok(controls.find(b => b.id === 'scrollSpeedToggle').classes.has('focus-control-faded'));
  run(10000);
  assert.ok(controls.find(b => b.id === 'scrollSpeedToggle').classes.has('focus-control-hidden'));
  wake();
  assert.equal(controls.find(b => b.id === 'scrollSpeedToggle').classes.size, 0);
}

context.state.keepVersePickerVisible = true;
wake(); run(1500); run(10000);
assert.equal(controls.find(b => b.id === 'focusPassageNotch').classes.size, 0);
assert.ok(controls.find(b => b.id === 'mobileFocusPassageToggle').classes.has('focus-control-hidden'));
context.state.keepVersePickerVisible = false;
wake(); run(1500);
assert.ok(controls.find(b => b.id === 'focusPassageNotch').classes.has('focus-control-faded'));
