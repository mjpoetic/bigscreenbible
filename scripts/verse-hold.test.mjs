import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const source = readFileSync(new URL('../assets/bible-app.js', import.meta.url), 'utf8');
const extract = name => source.match(new RegExp(`function ${name}\\([^]*?\\n\\}`))[0];
const names = ['beginReaderVerseTap', 'showCurrentVerse', 'verseStateClasses', 'selectReaderVerse', 'toggleVerseSelection', 'bindReaderVerseHold', 'beginReaderVerseHold', 'startReaderVerseHoldSelection', 'interruptReaderVerseHold', 'updateReaderVerseHold', 'moveReaderVerseHold', 'hitTestReaderVerseHold', 'scrollReaderVerseHold', 'endReaderVerseHold', 'finishReaderVerseHold'];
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
  assert.equal(bindings, 6, platform);
}
context.window.Capacitor = { getPlatform: () => 'android', isNativePlatform: () => false };
bindings = 0; run('bindReaderVerseHold(bindingSurface)');
assert.equal(bindings, 6, 'Touch web binds both word drag and verse hold');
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
assert.equal(wordUpdates, 2, 'Double-tap drag works with single drag disabled');
run(release);
listeners.get('dblclick')({ target: tap.target, preventDefault() {}, stopImmediatePropagation() {} });
assert.deepEqual(selectedRanges, [range, range]);
console.log('Touch text drag opt-in and default double-tap/click selection passed.');

// A phone tap previews the verse without replacing the double-tap target.
run('suppressReaderVerseClickUntil = 0');
context.matchMedia = () => ({ matches: true });
context.MouseEvent = class { constructor(type, init) { Object.assign(this, init); } };
context.window.getSelection = () => ({ toString: () => '', removeAllRanges() {} });
context.canUpdateReaderSelection = () => false;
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

// Ordinary chapter taps update the real selection before any timer fires.
context.canUpdateReaderSelection = () => true;
context.updateReaderSelection = () => true;
context.state.selectedVerses = [2];
context.state.verse = 2;
context.state.keyboardSelectionAnchor = 2;
const mouseRow = { isConnected: true, dataset: {verse: '4'}, classList: classes() };
const mouseTarget = { isConnected: true, closest: selector => selector === '[data-verse]' ? mouseRow : text,
  dispatchEvent: () => assert.fail('No delayed synthetic click in ordinary chapters') };
const mouseClick = { target: mouseTarget, pointerType: 'mouse', detail: 1, stopImmediatePropagation() {} };
listeners.get('click')(mouseClick);
assert.deepEqual([...context.state.selectedVerses], [2, 4]);
assert.equal(context.state.verse, 4);
listeners.get('click')({ ...mouseClick, detail: 2 });
listeners.get('dblclick')({ target: mouseTarget, preventDefault() {}, stopImmediatePropagation() {} });
assert.equal(timer, null);
assert.deepEqual([...context.state.selectedVerses], [2]);
assert.equal(context.state.verse, 2);
assert.equal(context.state.keyboardSelectionAnchor, 2);
assert.equal(selectedRanges.at(-1), range);
listeners.get('click')({ ...mouseClick, pointerType: 'touch' });
assert.deepEqual([...context.state.selectedVerses], [2, 4]);
timer();
assert.deepEqual([...context.state.selectedVerses], [2, 4]);
listeners.get('click')(mouseClick);
assert.deepEqual([...context.state.selectedVerses], [2]);
timer();
console.log('Immediate mouse and touch selection, deselection and double-click rollback passed.');

// A portrait toolbar can grow when its overflow arrows finish measuring.
let height = 108, resize, activeBar;
const hidden = new Set();
const stickyBar = {
  classList: { add: name => hidden.add(name), remove: name => hidden.delete(name) },
  style: { removeProperty() { delete this.marginBottom; } },
  getBoundingClientRect: () => ({ top: 150, bottom: 150 + height, height }),
};
surface.querySelector = () => activeBar;
context.getComputedStyle = () => ({ position: 'sticky' });
context.ResizeObserver = class {
  constructor(callback) { resize = callback; }
  observe() {}
  disconnect() { resize = null; }
};
context.state.selectedVerses = [];
context.updateReaderSelection = () => {
  activeBar = context.state.selectedVerses.length ? stickyBar : null;
  return true;
};
listeners.get('click')({ ...mouseClick, clientY: 200 });
assert.ok(hidden.has('verse-tap-hidden'), 'The new toolbar cannot intercept the second click');
assert.equal(stickyBar.style.marginBottom, '-108px');
height = 114;
resize();
assert.equal(stickyBar.style.marginBottom, '-114px');
listeners.get('dblclick')({ target: mouseTarget, preventDefault() {}, stopImmediatePropagation() {} });
assert.equal(resize, null);
assert.equal(activeBar, null);
assert.equal(context.state.selectedVerses.length, 0);
console.log('Sticky toolbar hit target, overflow resize and double-click cleanup passed.');

// Opting into text drag must not turn a stationary double tap into edge scrolling.
context.state.touchTextDragEnabled = true;
tap.touches[0].clientY = 595;
listeners.get('touchstart')(tap);
listeners.get('touchend')(tap);
listeners.get('touchstart')(tap);
assert.equal(run('readerVerseHold.frame'), undefined);
move(101, 594);
assert.equal(run('readerVerseHold.frame'), undefined);
move(120, 595);
assert.equal(run('readerVerseHold.frame'), 1);
run(release);

// A transform, even translateX(0), moves the fixed highlighter bar on touchend.
const settling = new Set();
surface.classList.add = name => settling.add(name);
surface.classList.remove = name => settling.delete(name);
surface.style = { setProperty() {}, removeProperty() {} };
context.resetReaderChapterSwipeIndicators = context.resetReaderChapterPullIndicators = () => {};
vm.runInContext(`let readerChapterPull, readerChapterPullSettleTimer;
  ${extract('resetReaderChapterSwipe')}
  ${extract('settleReaderChapterPull')}`, context);
run('resetReaderChapterSwipe({swipe:{surface,active:false}}); settleReaderChapterPull({surface,active:false})');
assert.equal(settling.size, 0);
run('resetReaderChapterSwipe({swipe:{surface,active:true}}); settleReaderChapterPull({surface,active:true})');
assert.equal(settling.size, 2);
console.log('Edge drag threshold and tap versus chapter gesture settling passed.');

// A trailing dblclick must not replace the drag with the release word.
const mouseListeners = new Map();
context.document.addEventListener = (name, handler) => mouseListeners.set(name, handler);
context.document.removeEventListener = name => mouseListeners.delete(name);
surface.isConnected = true;
const press = { type: 'mousedown', button: 0, detail: 2, target: tap.target,
  clientX: 100, clientY: 200, preventDefault() {}, stopImmediatePropagation() {} };
const extended = {};
context.updateReaderWordDrag = gesture => {
  assert.equal(gesture.initialWordRange, range);
  if (gesture.x === 180) gesture.wordRange = extended;
};
listeners.get('mousedown')(press);
mouseListeners.get('mousemove')({ clientX: 180, clientY: 200 });
mouseListeners.get('mouseup')({ type: 'mouseup', clientX: 180, clientY: 200 });
listeners.get('dblclick')({ ...press, type: 'dblclick', clientX: 180 });
assert.equal(selectedRanges.at(-1), extended);
assert.equal(mouseListeners.size, 0);

context.state.mode = "reader";
context.highlightClassForVerse = () => 'highlight-yellow';
context.state.selectedVerses = [4];
run('selectReaderVerse({ dataset: { verse: "4" } }, false)');
assert.equal(context.state.verse, 4);
assert.equal(run('verseStateClasses(4)'), 'highlight-yellow', 'Deselecting retains only the saved highlight');
run('selectReaderVerse({ dataset: { verse: "4" } }, false)');
assert.match(run('verseStateClasses(4)'), /passage-selected/);
