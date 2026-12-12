import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const source = readFileSync(new URL('../assets/bible-app.js', import.meta.url), 'utf8');
const extract = name => source.match(new RegExp(`function ${name}\\([^]*?\\n\\}`))[0];
const names = ['bindReaderVerseHold', 'beginReaderVerseHold', 'startReaderVerseHoldSelection', 'interruptReaderVerseHold', 'updateReaderVerseHold', 'moveReaderVerseHold', 'hitTestReaderVerseHold', 'scrollReaderVerseHold', 'endReaderVerseHold', 'finishReaderVerseHold'];
let timer, renders = 0, haptics = [], hit = null, lookups = [];
const touchClasses = new Set();
const taggedWord = { isConnected: true, classList: {
  add: name => touchClasses.add(name), remove: name => touchClasses.delete(name),
} };
const classes = () => ({ add() {}, remove() {}, toggle() {} });
const rows = [1, 2, 3, 4, 5].map(n => ({ dataset: { verse: String(n) }, classList: classes() }));
const surface = { isConnected: true, classList: classes(), contains: row => rows.includes(row), querySelectorAll: () => rows,
  closest: () => ({ classList: classes() }), querySelector: () => null, insertAdjacentHTML() {}, scrollTop: 100,
  getBoundingClientRect: () => ({ top: 0, bottom: 600 }), addEventListener() {} };
const context = vm.createContext({ state: { mode: 'reader', reference: 'John 1', selectedVerses: [] },
  window: { innerHeight: 600, addEventListener() {}, removeEventListener() {} },
  document: { hidden: false, addEventListener() {}, removeEventListener() {}, elementFromPoint: () => ({ closest: () => hit }) },
  setTimeout: fn => { timer = fn; return 1; }, clearTimeout: () => { timer = null; }, requestAnimationFrame: () => 1, cancelAnimationFrame() {},
  canUseReaderChapterSwipe: () => true, pauseReaderAutoScroll() {}, cancelReaderChapterSwipe() {}, cancelReaderTouchGesture() {},
  highlightClassForVerse: () => '', selectionBar: () => '<div></div>', playNativeHaptic: kind => haptics.push(kind),
  selectionBarIsVisible: () => false, animateSelectionBarReveal() {},
  renderPreservingReaderScroll: () => renders++, openStrongPopup: word => lookups.push(word), surface,
});
vm.runInContext(`let readerVerseHold = null, suppressReaderVerseClickUntil = 0; const readerVerseHoldRowSelector = "[data-verse], [data-focused-reader-verse]"; ${names.map(extract).join('\n')}`, context);
const run = code => vm.runInContext(code, context);
function start(n = 3, word = null, text = null) {
  context.event = { currentTarget: surface, target: { closest: selector => selector === '[data-verse], [data-focused-reader-verse]' ? rows[n - 1] : selector === '[data-strong]' ? word : selector === '[data-passage-copy-text]' ? text : null },
    touches: [{ identifier: 7, clientX: 100, clientY: 200 }] };
  run('beginReaderVerseHold(event)');
}
function move(x, y) {
  context.event = { touches: [{ identifier: 7, clientX: x, clientY: y }], cancelable: true, preventDefault() { this.prevented = true; }, stopImmediatePropagation() {} };
  run('moveReaderVerseHold(event)');
}
start(); move(100, 220); assert.equal(timer, null); assert.equal(run('readerVerseHold'), null, 'Scrolling cancels the pending hold');
start(); run('endReaderVerseHold({type:"touchend"})'); assert.equal(renders, 0, 'Quick taps retain normal behavior');
start(); timer(); assert.deepEqual(Array.from(context.state.selectedVerses), [3]); assert.equal(haptics.length, 1);
hit = rows[4]; move(100, 250); assert.deepEqual(Array.from(context.state.selectedVerses), [3,4,5]);
hit = rows[3]; move(100, 230); assert.deepEqual(Array.from(context.state.selectedVerses), [3,4], 'Dragging back shrinks selection');
hit = rows[0]; move(100, 100); assert.deepEqual(Array.from(context.state.selectedVerses), [1,2,3], 'Reverse selection crosses anchor');
run('readerVerseHold.y = 595; scrollReaderVerseHold(16)'); assert.ok(surface.scrollTop > 100, 'Edge holding scrolls');
run('endReaderVerseHold({type:"touchend", cancelable:true, preventDefault(){}, stopImmediatePropagation(){}})');
assert.equal(renders, 1); assert.deepEqual(Array.from(context.state.selectedVerses), [1,2,3]);
assert.ok(run('suppressReaderVerseClickUntil > Date.now()'), 'Compatibility click cannot deselect');
start(); timer(); run('interruptReaderVerseHold({touches:[{},{}]})'); assert.equal(run('readerVerseHold.suspended'), true);
run('beginReaderVerseHold({touches:[{},{}]})'); assert.equal(run('readerVerseHold.suspended'), true, 'Surface bubbling preserves pinch handoff');
run('endReaderVerseHold({type:"touchend",touches:[{}]})'); assert.ok(run('readerVerseHold'), 'Wait for pinch to finish');
run('endReaderVerseHold({type:"touchend",touches:[]})'); timer(); assert.equal(renders, 2);
context.state.mode = 'parallel'; start(); timer(); hit = rows[4]; move(100, 250);
assert.deepEqual(Array.from(context.state.selectedVerses), [3,4,5]);
run('endReaderVerseHold({type:"touchcancel"})'); assert.equal(run('readerVerseHold'), null);
console.log('Verse hold: scroll cancellation, taps, ranges, reversal, edge scroll, release, pinch handoff and Parallel passed.');

const release = 'endReaderVerseHold({type:"touchend", cancelable:true, preventDefault(){}, stopImmediatePropagation(){}})';
context.state.selectedVerses = [];
start(3, taggedWord);
assert.equal(touchClasses.size, 0, 'A touch does not spotlight before the hold registers');
timer();
assert.ok(touchClasses.has('strong-word-holding'), 'A touch hold spotlights before release');
assert.equal(lookups.length, 0, 'The popup waits for release');
assert.deepEqual(context.state.selectedVerses, [], 'Holding a tagged word waits for release or drag');
move(103, 203); run(release);
assert.equal(touchClasses.size, 0, 'Release clears the hold cue as the popup takes over');
assert.deepEqual(lookups, [taggedWord], 'Holding and releasing opens the lookup despite minor finger drift');
start(3, taggedWord); timer(); hit = rows[4]; move(100, 250);
assert.equal(touchClasses.size, 0, 'A verse drag clears the hold cue');
run(release);
assert.equal(lookups.length, 1, 'A drag never opens Strong’s');
assert.deepEqual(Array.from(context.state.selectedVerses), [3, 4, 5]);
start(3, taggedWord); timer(); run('endReaderVerseHold({type:"touchcancel"})');
assert.equal(touchClasses.size, 0, 'A canceled touch clears the hold cue');
assert.equal(lookups.length, 1, 'Cancellation never opens Strong’s');

// Both native platforms bind the gesture; browsers bind it when the passage has tags.
let bindings = 0;
const bindingSurface = { classList: classes(), querySelector: () => null, addEventListener() { bindings++; } };
context.bindingSurface = bindingSurface;
for (const platform of ['ios', 'android', 'web']) {
  context.window.Capacitor = { getPlatform: () => platform, isNativePlatform: () => platform !== 'web' };
  bindings = 0; run('bindReaderVerseHold(bindingSurface)');
  assert.equal(bindings, 5, platform);
}
context.window.Capacitor = { getPlatform: () => 'android', isNativePlatform: () => false };
bindings = 0; run('bindReaderVerseHold(bindingSurface)');
assert.equal(bindings, 5, 'Touch web binds both word drag and verse hold');
console.log('Verse hold binding and tagged touch lookup passed.');

const mouseEvents = new EventTarget();
let mouseTimer;
const mouseClasses = new Set();
const mouseWord = { isConnected: true, contains: () => true, classList: {
  add: name => mouseClasses.add(name), remove: name => mouseClasses.delete(name),
} };
const mouseContext = vm.createContext({
  document: mouseEvents, window: Object.assign(new EventTarget(), { getSelection: () => null }),
  setTimeout: fn => { mouseTimer = fn; }, clearTimeout: () => { mouseTimer = null; },
  AbortController, suppressReaderVerseClickUntil: 0,
  pauseReaderAutoScroll() {}, openStrongPopup: (word) => lookups.push(word),
});
vm.runInContext(extract('beginStrongMouseHold'), mouseContext);
const mouseDown = () => {
  mouseContext.beginStrongMouseHold({ pointerType: 'mouse', button: 0, pointerId: 1,
    currentTarget: mouseWord, clientX: 100, clientY: 200 });
};
const mouseEvent = (type, x = 100) => mouseEvents.dispatchEvent(Object.assign(new Event(type),
  { pointerId: 1, clientX: x, clientY: 200, buttons: 1 }));
const priorLookups = lookups.length;
mouseDown(); mouseEvent('pointerup');
assert.equal(mouseTimer, null, 'A quick click cancels the pending cue');
mouseDown(); mouseTimer(); mouseEvent('pointermove', 120); mouseEvent('pointerup');
assert.equal(mouseClasses.size, 0, 'A mouse drag clears the hold cue');
mouseDown(); mouseTimer(); mouseEvent('pointercancel'); mouseEvent('pointerup');
assert.equal(mouseClasses.size, 0, 'A canceled mouse hold clears the cue');
assert.equal(lookups.length, priorLookups, 'Quick clicks, drags and cancellations do not open Strong’s');
mouseDown(); mouseTimer();
assert.ok(mouseClasses.has('strong-word-holding'), 'A mouse hold spotlights before release');
assert.equal(lookups.length, priorLookups, 'The popup waits for mouse release');
mouseEvent('pointerup');
assert.equal(mouseClasses.size, 0, 'Mouse release clears the hold cue as the popup takes over');
assert.equal(lookups.length, priorLookups + 1);
assert.equal(lookups.at(-1), mouseWord, 'A mouse hold opens Strong’s for the pressed word');

// A swipe starting over Scripture only starts a word range when opted in.
const text = {};
const caret = { node: {}, offset: 0 };
let wordUpdates = 0;
context.readerWordCaret = () => caret;
context.updateReaderWordDrag = () => wordUpdates++;
start(3, null, text);
move(130, 200);
assert.equal(run('readerVerseHold'), null);
assert.equal(context.event.prevented, undefined, 'Default swipe is available to chapter navigation');

context.state.touchTextDragEnabled = true;
start(3, null, text);
move(130, 200);
assert.equal(run('readerVerseHold.wordAnchor'), caret);
assert.equal(context.event.prevented, true);
assert.equal(wordUpdates, 1);
run('finishReaderVerseHold()');

// Double-tapping and double-clicking still select a word with drag off.
context.state.touchTextDragEnabled = false;
const listeners = new Map();
surface.addEventListener = (name, handler) => listeners.set(name, handler);
context.document.getElementById = () => null;
context.window.getSelection = () => ({ removeAllRanges() {} });
context.readerDoubleTapMaxMs = 300;
const range = { startContainer: caret.node, startOffset: 0 };
context.readerWordAtPoint = () => range;
context.closeStudyPopup = () => {};
context.paintReaderWordRange = () => {};
const selectedRanges = [];
context.endReaderWordDrag = (gesture, released) => {
  if (released) selectedRanges.push(gesture.wordRange);
};
run('bindReaderVerseHold(surface)');
start(3, null, text);
const tap = context.event;
tap.changedTouches = tap.touches;
tap.cancelable = true;
tap.preventDefault = () => {};
run('finishReaderVerseHold()');
listeners.get('touchstart')(tap);
listeners.get('touchend')(tap);
listeners.get('touchstart')(tap);
assert.equal(run('readerVerseHold.wordRange'), range);
move(130, 200);
assert.equal(wordUpdates, 1, 'Dragging after a double tap is disabled');
run(release);
listeners.get('dblclick')({ target: tap.target, preventDefault() {}, stopImmediatePropagation() {} });
assert.deepEqual(selectedRanges, [range, range]);
console.log('Touch text drag opt-in and default double-tap/click selection passed.');

// A phone tap previews the verse without replacing the double-tap target.
run('suppressReaderVerseClickUntil = 0');
context.matchMedia = () => ({ matches: true });
context.MouseEvent = class { constructor(type, init) { Object.assign(this, init); } };
context.window.getSelection = () => ({ toString: () => '', removeAllRanges() {} });
const previews = new Set(), committed = [];
const clickVerse = number => {
  const row = { classList: { add: () => previews.add(number), remove: () => previews.delete(number) } };
  const target = { isConnected: true, closest: selector => selector === '[data-verse]' ? row : text,
    dispatchEvent: () => committed.push(number) };
  listeners.get('click')({ target, detail: 1, stopImmediatePropagation() {} });
};
clickVerse(1);
assert.deepEqual([...previews], [1]);
assert.deepEqual(committed, []);
clickVerse(2);
assert.deepEqual([...previews], [2]);
assert.deepEqual(committed, [1]);
timer();
assert.deepEqual(committed, [1, 2]);
assert.equal(previews.size, 0);
clickVerse(3);
listeners.get('dblclick')({ target: tap.target, preventDefault() {}, stopImmediatePropagation() {} });
assert.equal(previews.size, 0);
assert.equal(timer, null);
assert.deepEqual(committed, [1, 2]);

// Mouse clicks reach the row immediately, even on a touch-capable laptop.
context.canUpdateReaderSelection = () => true;
const mouseRow = { isConnected: true, dataset: { verse: '4' } };
const mouseTarget = { closest: selector => selector === '[data-verse]' ? mouseRow : text };
const mouseClick = { target: mouseTarget, pointerType: 'mouse', detail: 1,
  stopImmediatePropagation() { assert.fail('The first mouse click should reach the row'); } };
context.state.verse = 2;
context.state.selectedVerses = [2];
context.state.keyboardSelectionAnchor = 2;
listeners.get('click')(mouseClick);
assert.equal(timer, null);
context.state.verse = 4;
context.state.selectedVerses = [2, 4];
context.state.keyboardSelectionAnchor = null;
let suppressed = false;
listeners.get('click')({ ...mouseClick, detail: 2, stopImmediatePropagation() { suppressed = true; } });
assert.equal(suppressed, true);
let restored;
context.updateReaderSelection = row => { restored = row; };
listeners.get('dblclick')({ target: mouseTarget, preventDefault() {}, stopImmediatePropagation() {} });
assert.equal(restored, mouseRow);
assert.deepEqual(context.state.selectedVerses, [2]);
assert.equal(context.state.verse, 2);
assert.equal(context.state.keyboardSelectionAnchor, 2);
assert.equal(selectedRanges.at(-1), range);
console.log('Immediate Reader mouse selection and double-click restoration passed.');
