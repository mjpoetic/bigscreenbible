import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const source = readFileSync(new URL('../assets/bible-app.js', import.meta.url), 'utf8');
const code = source.slice(source.indexOf('let focusReadingAutoElapsed = 0'), source.indexOf('function reader(chapterChange'));
const status = { textContent: '' };
const guide = { style: {}, children: Array.from({length:4},()=>({style:{}})) };
const rect = (top,left=10,right=290) => ({top,bottom:top+20,left,right,width:right-left,height:20});
const text = (left, lines, verse) => ({
  closest: selector => selector === '[data-verse]' ? { dataset: { verse } }
    : { dataset: { version: 'BSB' }, getBoundingClientRect: () => ({ left, right: left + 280 }) },
  getBoundingClientRect: () => ({ left, right: left + 280 }),
  lines, textContent: 'Scripture', parentElement: { closest: () => null },
});
// With just one translation, Parallel Study still follows individual lines.
const texts = [text(10,[rect(80),rect(80),rect(110)],'1'),text(10,[rect(150)],'2')];
const surface = {scrollTop:0,scrollHeight:1000,isConnected:true,matches:()=>false,querySelector:()=>null,clientHeight:200,getBoundingClientRect:()=>({top:50,left:0,width:600,height:200}),querySelectorAll:()=>texts};
let renders = 0;
const context = vm.createContext({state:{focusMode:true,focusReading:true,focusReadingLines:2,focusReadingStyle:'dim',mode:'parallel',reference:'John 3',versions:['BSB']},
 focusSearchPortrait:{matches:false}, activeVersions:()=>context.state.versions,
 document:{querySelector:s=>s==='.scripture'?surface:null,getElementById:id=>id==='focusReadingGuide'?guide:status,createTreeWalker:t=>({currentNode:t,done:false,nextNode(){if(this.done)return false;this.done=true;return true;}}),createRange:()=>({selectNodeContents(t){this.text=t;},getClientRects(){return this.text.lines;}})},
 window:{matchMedia:()=>({matches:true})},requestAnimationFrame:()=>0,cancelAnimationFrame:()=>{},activeAutoScrollSpeed:()=>({pixelsPerSecond:10}),pauseReaderAutoScroll:()=>{context.state.autoScrollActive=false;},showToast:()=>{},NodeFilter:{SHOW_TEXT:4},cancelFocusReadingTap:()=>{},localStorage:{setItem(){}},renderPreservingReaderScroll:()=>renders++});
vm.runInContext(code,context);
context.measureFocusReading();
assert.equal(status.textContent,'Reading line 1 of 3','Deduplicates inline rects in a single translation');
assert.equal(guide.children[0].style.height,'27px');
assert.equal(guide.children[1].style.top,'83px','Two rendered lines stay clear');
context.moveFocusReading(1);
assert.equal(status.textContent,'Reading line 2 of 3');
context.moveFocusReading(-100);
assert.equal(status.textContent,'Reading line 1 of 3','Previous clamps at first line');
context.moveFocusReading(100);
assert.equal(status.textContent,'Reading line 3 of 3','Next clamps at last line');
context.state.focusReadingLines=3;
context.moveFocusReading(-2);
assert.equal(guide.children[1].style.top,'123px','Three lines span the verse break');
surface.scrollTop=100;
context.moveFocusReading(-100);
assert.equal(surface.scrollTop,0,'Active line is scrolled back into view');
context.toggleFocusReading();
assert.equal(context.state.focusReading,false);
assert.equal(renders,1);
context.state.focusMode=false;
context.toggleFocusReading();
assert.equal(context.state.focusMode,true,'Shortcut can enter Focus Mode');
context.state.mode='big';
context.toggleFocusReading();
assert.equal(renders,2,'Other modes do not toggle reading guide');
console.log('Focus Reading: single translation, line grouping, windows, boundaries, scroll, and toggle passed.');
let toggles=0,steps=[];
const shortcutState={mode:'reader',focusMode:true,focusReading:true};
const shortcuts=vm.createContext({state:shortcutState, document:{getElementById:()=>null},
 handleCrosswordClueSizeShortcut:()=>false,gameChallengePopupIsVisible:()=>false,
 isTypingTarget:target=>target?.tagName==='INPUT',toggleFocusReading:()=>toggles++,moveFocusReading:d=>steps.push(d)});
vm.runInContext(source.slice(source.indexOf('function handleGlobalShortcuts('),source.indexOf('function shortcutWorkspace(')),shortcuts);
function key(key,options={}) {let prevented=false; shortcuts.handleGlobalShortcuts({key,shiftKey:false,ctrlKey:false,metaKey:false,altKey:false,target:{},preventDefault(){prevented=true;},...options});return prevented;}
assert.equal(key('R',{shiftKey:true}),true);
assert.equal(toggles,1);
key('R',{shiftKey:true,repeat:true});
assert.equal(toggles,1,'Holding toggle does not flicker');
key('R',{shiftKey:true,ctrlKey:true});
key('R',{shiftKey:true,target:{tagName:'INPUT'}});
assert.equal(toggles,1,'Browser shortcuts and typing are left alone');
assert.equal(key('ArrowDown'),true);
assert.equal(key('ArrowUp'),true);
assert.deepEqual(steps,[1,-1]);
console.log('Focus Reading shortcuts: toggle, repeat, browser modifiers, typing, and line arrows passed.');

// Verse fragments start at different x positions in a flowing paragraph.
// The second visual line contains the end of verse 1 and the start of verse 2.
context.state.mode='reader';context.state.focusMode=true;context.state.focusReading=true;
context.state.reference='2 Thessalonians 3';context.state.focusReadingLines=1;
const paragraph={getBoundingClientRect:()=>({left:10,right:590})};
function fragment(left,lines){return {...text(left,lines),closest:selector=>selector==='.parallel-copy'?null:paragraph};}
texts.splice(0,texts.length,fragment(30,[rect(80),rect(110)]),fragment(220,[rect(110,220),rect(140,220)]),fragment(45,[rect(170)]));
context.measureFocusReading();
assert.equal(status.textContent,'Reading line 1 of 4','Shared paragraph line counted only once');
for(const top of ['57px','87px','117px']){
  context.moveFocusReading(1);
  assert.equal(parseFloat(guide.children[0].style.height)+surface.scrollTop,parseFloat(top),'Reading follows vertical order despite verse start offsets');
}
console.log('Flowing paragraph regression: shared lines merge and every visual line is visited in order.');

let now=1000, pending=new Map(), timerId=0, readingToggles=0, autoToggles=0;
const gestureContext=vm.createContext({state:{focusMode:true,mode:'reader',reference:'John 3'},Date:{now:()=>now},Math,
 setTimeout:fn=>{pending.set(++timerId,fn);return timerId;},clearTimeout:id=>pending.delete(id),
 toggleFocusReading:()=>readingToggles++,toggleReaderAutoScrollFromGesture:()=>autoToggles++});
vm.runInContext(source.slice(source.indexOf('const focusReadingDoubleTapMs ='),source.indexOf('function toggleReaderAutoScrollFromGesture()')),gestureContext);
const gesture={startPoints:new Map([[1,{x:100,y:100}],[2,{x:150,y:100}]])};
gestureContext.handleFocusReadingTwoFingerTap(gesture);now+=200;gestureContext.handleFocusReadingTwoFingerTap(gesture);
assert.equal(readingToggles,1);assert.equal(autoToggles,0);assert.equal(pending.size,0,'Double tap consumes pending auto-scroll tap');
now+=500;gestureContext.handleFocusReadingTwoFingerTap(gesture);[...pending.values()][0]();
assert.equal(autoToggles,1,'Single tap retains auto-scroll');
gestureContext.handleFocusReadingTwoFingerTap(gesture);gestureContext.cancelFocusReadingTap();
assert.equal(pending.size,0,'Pinch, movement, or touch cancellation clears delayed tap');
gestureContext.handleFocusReadingTwoFingerTap(gesture);gestureContext.state.reference='John 4';[...pending.values()][0]();
assert.equal(autoToggles,1,'Delayed tap never acts on a different chapter');
console.log('Two-finger gesture: double toggle, single auto-scroll, cancellation, and chapter changes passed.');

context.measureFocusReading();context.state.autoScrollActive=true;
context.moveFocusReading(-100,{automatic:true});
context.advanceFocusReadingAutoScroll(1999);
assert.equal(status.textContent,'Reading line 1 of 4','Guide holds the line at selected speed');
context.advanceFocusReadingAutoScroll(1);
assert.equal(status.textContent,'Reading line 2 of 4','Playback advances one visual line');
context.advanceFocusReadingAutoScroll(2000);context.advanceFocusReadingAutoScroll(2000);
assert.equal(status.textContent,'Reading line 4 of 4');
context.advanceFocusReadingAutoScroll(2000);
assert.equal(context.state.autoScrollActive,false,'Playback stops after reading the final line');
context.state.autoScrollActive=true;context.moveFocusReading(-1);
assert.equal(context.state.autoScrollActive,false,'Manual navigation pauses automatic reading');
console.log('Focus Reading playback: pacing, ordered progress, final line, and manual pause passed.');

// Sample the actual animation at start, midpoint, and completion.
context.state.autoScrollActive=false;context.moveFocusReading(-100);
const frames=new Map();let frameId=0;
context.requestAnimationFrame=fn=>{frames.set(++frameId,fn);return frameId;};
context.cancelAnimationFrame=id=>frames.delete(id);
context.window.matchMedia=()=>({matches:false});
const sample=time=>{const [id,fn]=frames.entries().next().value;frames.delete(id);fn(time);};
const contentTop=()=>parseFloat(guide.children[0].style.height)+surface.scrollTop;
const before=contentTop();context.moveFocusReading(1);sample(0);sample(210);
assert.ok(contentTop()>before && contentTop()<before+30,'Ruler passes through an intermediate position');
context.advanceFocusReadingAutoScroll(10000);
assert.equal(status.textContent,'Reading line 2 of 4','Playback lets the current glide finish before advancing');
sample(420);assert.equal(contentTop(),before+30,'Ruler settles exactly on next line');
context.moveFocusReading(1);sample(500);sample(600);
context.moveFocusReading(-1);assert.equal(frames.size,1,'Rapid input replaces the old animation');
context.cancelFocusReadingMotion();assert.equal(frames.size,0,'Manual interaction cancels animation');
context.window.matchMedia=()=>({matches:true});context.moveFocusReading(1);
assert.equal(frames.size,0,'Reduced motion uses immediate placement');
console.log('Focus Reading motion: interpolation, final alignment, interruption, and reduced-motion fallback passed.');

context.document.createRange = () => ({ selectNodeContents(t) { this.text = t; }, getClientRects() { return this.text.lines.map(r => ({ ...r, top: r.top - surface.scrollTop, bottom: r.bottom - surface.scrollTop })); } });
context.state.focusReading = false; context.state.mode = 'reader'; surface.scrollTop = 0;
context.toggleFocusReading();
assert.equal(frames.size, 1, 'Opening defers positioning until scroll restoration');
sample(1000); surface.scrollTop = 70;
sample(1016); sample(1032);
assert.equal(status.textContent, 'Reading line 2 of 4', 'Opening chooses the line in the restored viewport');
assert.equal(surface.scrollTop, 0, 'Opening centers that line without starting playback');
assert.equal(context.state.autoScrollActive, false);
console.log('Focus Reading opening: restored viewport, immediate positioning, and paused playback passed.');

context.measureFocusReading();
for (const scroll of [100, 110, 120, 150]) {
  surface.scrollTop = scroll;
  const ruler = context.manualFocusReadingWindowRect(surface);
  assert.equal((ruler.top + ruler.bottom) / 2 - scroll, surface.clientHeight / 2, 'Manual ruler stays centered while the text moves');
}
const manualTop = surface.scrollTop;
context.manualFocusReadingWindowRect(surface);
assert.equal(surface.scrollTop, manualTop, 'Manual tracking never fights the user scroll position');
surface.scrollTop = 100;
vm.runInContext('focusReadingManualScroll = true;', context);
context.paintFocusReading();
assert.equal((parseFloat(guide.children[0].style.height) + parseFloat(guide.children[1].style.top)) / 2, surface.clientHeight / 2, 'Painted masks leave the manual window at viewport center');
vm.runInContext('focusReadingManualScroll = false;', context);
console.log('Focus Reading manual ruler: stationary center and free scrolling passed.');

// The verse number and all its translations share a row. A longer translation
// makes a wide row taller, and stacking translations increases its height again.
const readerSurface = { ...surface };
function parallelLayout(width, height, rows) {
  const clip = { top: 50, bottom: 50 + height, left: 24, width, height };
  surface.clientHeight = height;
  surface.scrollHeight = Math.max(height, rows.at(-1)[1] + 20);
  surface.getBoundingClientRect = () => clip;
  const verseRows = rows.map(([top, bottom], index) => ({
    dataset: { verse: String(index + 1) },
    getBoundingClientRect: () => ({
      top: clip.top + top - surface.scrollTop, bottom: clip.top + bottom - surface.scrollTop,
      left: clip.left + 10, right: clip.left + width - 10, width: width - 20, height: bottom - top,
    }),
  }));
  surface.querySelectorAll = selector => selector === '.parallel-row[data-verse]' ? verseRows : [];
}
function assertVerseWindow(verse, top, bottom) {
  assert.equal(status.textContent, `Reading verse ${verse} of 3`);
  const area = context.focusReadingWindowRect();
  assert.deepEqual([area.left, area.right, area.top, area.bottom], [10, surface.getBoundingClientRect().width - 10, top, bottom]);
}
context.state.mode = 'parallel';
context.state.reference = 'Psalm 119';
context.state.versions = ['BSB', 'AMP', 'KJV'];
context.state.focusReadingLines = 1;
surface.scrollTop = 0;
parallelLayout(1200, 360, [[40, 148], [148, 212], [212, 292]]);
context.measureFocusReading();
assertVerseWindow(1, 40, 148);
assert.equal(guide.children[2].style.width, '6px', 'The verse number is visible');
assert.equal(guide.children[3].style.left, '1194px', 'The rightmost translation is visible');
assert.equal(guide.children[1].style.top, '151px', 'The longest translation stays fully visible');
context.state.focusReadingLines = 3;
context.moveFocusReading(0);
assertVerseWindow(1, 40, 292);
context.state.focusReadingLines = 2;
context.moveFocusReading(1);
assertVerseWindow(2, 148, 292);
context.moveFocusReading(1);
assertVerseWindow(3, 212, 292);
context.moveFocusReading(-1);

// The active verse survives reflow from three columns to two stacked copies.
context.state.versions = ['BSB', 'AMP'];
context.focusSearchPortrait.matches = true;
parallelLayout(360, 420, [[40, 274], [292, 452], [470, 666]]);
context.measureFocusReading();
assertVerseWindow(2, 292, 452);
assert.equal(context.state.focusReadingLines, 2, 'Portrait preserves the saved count');
context.focusSearchPortrait.matches = false;
context.measureFocusReading();
assertVerseWindow(2, 292, 666);
context.focusSearchPortrait.matches = true;
surface.scrollTop = 0;
vm.runInContext('focusReadingManualScroll = true;', context);
context.paintFocusReading();
assertVerseWindow(1, 40, 274);
assert.equal(guide.children[1].style.top, '277px', 'The guide includes the second stacked translation at the top');
assert.equal(surface.scrollTop, 0);
surface.scrollTop = surface.scrollHeight - surface.clientHeight;
context.paintFocusReading();
assertVerseWindow(3, 470, 666);
assert.equal(guide.children[0].style.height, '201px', 'The final stacked verse starts at its first translation');
assert.equal(guide.children[1].style.top, '403px', 'The final stacked verse includes its last translation');
assert.equal(surface.scrollTop, 266, 'The guide leaves the reader at the native scroll limit');
vm.runInContext('focusReadingManualScroll = false;', context);

context.moveFocusReading(-100);
context.state.autoScrollActive = true;
context.advanceFocusReadingAutoScroll(60000, surface);
assertVerseWindow(2, 292, 452);
context.advanceFocusReadingAutoScroll(60000, surface);
assertVerseWindow(3, 470, 666);
context.advanceFocusReadingAutoScroll(60000, surface);
assert.equal(context.state.autoScrollActive, false, 'Playback ends after the final verse without replaying another translation');
surface.scrollTop = 0;
context.focusSearchPortrait.matches = false;
context.state.focusReadingLines = 1;
parallelLayout(820, 360, [[40, 148], [148, 212], [212, 292]]);
context.measureFocusReading();
assertVerseWindow(3, 212, 292);

// On rotation, a short wide row can become much taller than the phone.
context.moveFocusReading(-1);
parallelLayout(320, 400, [[40, 140], [158, 918], [936, 1000]]);
context.restoreFocusReadingAfterViewportChange(surface);
assertVerseWindow(2, 158, 918);
assert.equal(surface.scrollTop, 118, 'A tall stacked verse opens below the passage picker');
context.state.autoScrollActive = true;
context.advanceFocusReadingAutoScroll(38000, surface);
assert.equal(surface.scrollTop, 318, 'Playback pans through the verse while keeping both versions in focus');
context.advanceFocusReadingAutoScroll(30000, surface);
assert.equal(surface.scrollTop + surface.clientHeight, 918, 'Playback leaves time to read the last lines');
assertVerseWindow(2, 158, 918);
context.advanceFocusReadingAutoScroll(8000, surface);
assertVerseWindow(3, 936, 1000);
context.state.autoScrollActive = false;
surface.scrollTop = 509;
const nearEnd = context.manualFocusReadingWindowRect(surface);
assert.equal(nearEnd.top, 158, 'A point near the bottom of a tall verse still belongs to that verse');
// The guide leaves room for playback, but the dim/blur mask extends behind it.
const query = context.document.querySelector;
context.document.querySelector = selector => selector === '#readerAutoScrollButton'
  ? { getBoundingClientRect: () => ({ top: 320, height: 48 }) } : query(selector);
context.measureFocusReading();
context.moveFocusReading(0);
assert.equal(context.focusReadingHeight(surface), 260);
assert.equal(guide.children[1].style.top, '260px');
assert.equal(guide.children[1].style.height, '140px', 'Scripture remains masked down to the viewport edge');
assert.equal(guide.style.height, '400px');
context.document.querySelector = query;
Object.assign(surface, readerSurface);
console.log('Parallel Focus Reading: synchronized rows, stacked translations, reflow, scrolling and playback passed.');

function verseFragment(verse, lines) {
  return { ...text(30, lines), closest: selector => {
    if (selector === '[data-verse]') return { dataset: { verse } };
    return selector === '.parallel-copy' ? null : paragraph;
  } };
}
context.state.mode = 'reader';
surface.querySelectorAll = () => texts;
context.state.focusMode = true;
context.state.focusReading = true;
context.state.reference = 'John 4';
surface.scrollTop = 0;
texts.splice(0, texts.length, verseFragment('1', [rect(80), rect(110)]), verseFragment('2', [rect(140)]));
context.measureFocusReading();
context.moveFocusReading(1);
context.moveFocusReading(1);
assert.equal(status.textContent, 'Reading line 3 of 3');
texts.splice(0, texts.length, verseFragment('1', [rect(80)]), verseFragment('2', [rect(110)]));
context.measureFocusReading();
assert.equal(status.textContent, 'Reading line 2 of 2', 'Reflow follows the active verse');
texts.splice(0, texts.length, verseFragment('1', [rect(80), rect(110)]), verseFragment('2', [rect(140)]));
context.measureFocusReading();
assert.equal(status.textContent, 'Reading line 3 of 3', 'Reflow back still follows the active verse');

// The opening window includes the title and headings above the first verse.
context.state.focusReadingLines = 1;
surface.querySelector = () => ({ getBoundingClientRect: () => ({ top: 55 - surface.scrollTop }) });
surface.scrollTop = 0;
context.measureFocusReading();
context.moveFocusReading(-100);
const opening = context.manualFocusReadingWindowRect(surface);
assert.equal(opening.top, 5);
assert.equal(opening.bottom, 50, 'The first line remains clear along with the headings');

// An entering chapter waits for stable geometry before showing its guide.
surface.matches = () => true;
context.state.reference = 'John 5';
context.measureFocusReading();
context.paintFocusReading();
assert.equal(guide.hidden, true);
surface.matches = () => false;
context.measureFocusReading();
assert.equal(guide.hidden, false);
assert.equal(status.textContent, 'Reading line 1 of 3');

// Use the current, clipped window for both manual and animated overlap.
let barFaded = false;
context.scheduleReadingControlDimming = () => {};
const controls = {
  getBoundingClientRect: () => ({ top: 205, bottom: 245, left: 100, right: 500 }),
  classList: {
    contains: () => barFaded,
    toggle(name, value) { assert.equal(name, 'focus-reading-overlap'); barFaded = value; },
  },
};
context.document.querySelector = selector => selector === '.scripture' ? surface : selector === '.focus-reading-controls' ? controls : null;
surface.scrollTop = 800;
vm.runInContext(`
  focusReadingRects = [
    { top: 890, bottom: 910, left: 10, right: 590 },
    { top: 950, bottom: 970, left: 10, right: 590 },
  ];
  focusReadingIndex = 0;
  focusReadingManualScroll = true;
`, context);
context.paintFocusReading();
assert.equal(barFaded, true, 'At the bottom, manual scrolling fades the overlapping bar');
context.paintFocusReading({ top: 915, bottom: 935, left: 10, right: 590 });
assert.equal(barFaded, false, 'Moving the window away restores the bar');
context.paintFocusReading({ top: 940, bottom: 952, left: 10, right: 590 });
assert.equal(barFaded, true, 'An animated window fades the bar as soon as they meet');
console.log('Focus Reading regressions: opening headings, chapter entrance, and control overlap passed.');

// A chapter swipe can settle back onto the same passage. Neither phase
// should match the CSS rule that hides the guide during a committed exit.
const stylesheet = readFileSync(new URL('../assets/bible-app.css', import.meta.url), 'utf8');
const guideVisibilitySelector = stylesheet.match(/([^{}]+)> \.focus-reading-guide\s*\{\s*visibility: hidden;/)?.[1];
assert.ok(guideVisibilitySelector, 'Committed chapter exits still hide the old guide');
assert.match(guideVisibilitySelector, /\.reader-chapter-swipe-commit-forward\b/);
assert.doesNotMatch(guideVisibilitySelector, /\.reader-chapter-(?:swiping|swipe-settling)\b/);

const findActions = [];
Object.assign(shortcuts, {
  navigator: { platform: 'MacIntel' },
  canFindInChapter: (source, scope) => source === 'scripture' && scope === 'chapter' && ['reader','parallel'].includes(shortcutState.mode),
  setSearchScope: scope => findActions.push(scope),
  shortcutWorkspace: target => findActions.push(target),
});
shortcuts.document.querySelector = () => null;
Object.assign(shortcutState, { mode: 'reader', focusMode: true, settingsOpen: false });
assert.equal(key('f', { metaKey: true }), true);
assert.equal(key('f', { ctrlKey: true }), false);
shortcuts.navigator.platform = 'Win32';
shortcutState.mode = 'parallel';
assert.equal(key('F', { ctrlKey: true }), true);
assert.equal(key('f', { metaKey: true }), false);
assert.equal(key('f', { ctrlKey: true, shiftKey: true }), false);
assert.equal(key('f', { ctrlKey: true, target: { tagName: 'INPUT' } }), false);
shortcutState.mode = 'big';
assert.equal(key('f', { ctrlKey: true }), false);
assert.deepEqual(findActions, ['chapter', 'Search', 'chapter', 'Search']);
