import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const source = readFileSync(new URL('../assets/bible-app.js', import.meta.url), 'utf8');
const extract = name => source.slice(source.indexOf(`function ${name}(`), source.indexOf('\n}', source.indexOf(`function ${name}(`)) + 2);
let renders = 0;
const context = vm.createContext({
  window: { bsbIOSCameraSide: 'left' }, state: { sideToolbarPosition: 'left' },
  isSideToolbarToggleEnabled: () => true,
  currentSafeAreaInsets: () => ({ left: 47, right: 47 }),
  localStorage: { setItem() {} }, scheduleCloudSync() {},
  renderPreservingReaderScroll() { renders++; },
});
vm.runInContext(`let iosToolbarManualCameraSide = null; ${extract('effectiveSideToolbarPosition')} ${extract('setSideToolbarPosition')}`, context);
const effective = () => vm.runInContext('effectiveSideToolbarPosition()', context);
assert.equal(effective(), 'right', 'equal insets must still avoid the left camera edge');
vm.runInContext("setSideToolbarPosition('left')", context);
assert.equal(effective(), 'left', 'manual arrow overrides automatic placement even when saved preference is already left');
assert.equal(renders, 1);
vm.runInContext("window.bsbIOSCameraSide = 'right'; iosToolbarManualCameraSide = null", context);
assert.equal(effective(), 'left');
vm.runInContext("setSideToolbarPosition('right')", context);
assert.equal(effective(), 'right');
vm.runInContext("window.bsbIOSCameraSide = 'none'; iosToolbarManualCameraSide = null", context);
assert.equal(effective(), 'right', 'portrait retains manual preference');
vm.runInContext("window.bsbIOSCameraSide = 'left'", context);
assert.equal(effective(), 'right', 'next rotation resets override');
vm.runInContext("window.bsbIOSCameraSide = undefined", context);
assert.equal(effective(), 'right', 'web retains existing behavior');
console.log('iOS toolbar rotation and manual override checks passed');

Object.assign(context, {
  icons: { book: '<svg/>', bookmark: '<svg/>' }, escapeHtml: String,
  renderedSideToolbarPosition: () => 'left', activePassageLabel: () => 'John 3:16',
  searchHistoryStorageKey: () => '', readSearchHistory: () => [],
  readerControlsFadeInRail: () => false, isSideToolbarAutoPositioned: () => false,
});
context.state.mode = 'parallel';
Object.assign(context.state, { reference: 'John 3', bookmarks: ['John 3:16'], notes: {}, history: [] });
vm.runInContext(source.slice(source.indexOf('const sidebarTools ='), source.indexOf('function updateSidebar('))
  + extract('sidebarButtons') + '\n' + extract('rail'), context);
assert.match(context.rail(), /data-sidebar-tool="Bookmarks"[^>]*data-marked/);
vm.runInContext("sidebar.expanded = true; sidebar.hidden.push('Bookmarks')", context);
assert.doesNotMatch(context.rail(), /data-sidebar-tool="Bookmarks"/);
assert.match(context.rail(), /data-sidebar-edit/);
for (const native of [true, false]) {
  context.window.Capacitor = { isNativePlatform: () => native };
  const markup = context.rail();
  assert.equal(markup.includes('rail-position-toggle'), !native);
  assert.ok(markup.includes('data-rail="Verse"'));
}

// The footer swipe reads the rendered shell side. Portrait always draws the rail on the left.
vm.runInContext(extract('isShortLandscapeScreen') + '\n' + extract('renderedSideToolbarPosition'), context);
context.window.bsbIOSCameraSide = 'none';
for (const [width, height, side] of [[440, 956, 'left'], [956, 440, 'right'], [800, 600, 'right'], [440, 956, 'left']]) {
  context.window.matchMedia = query => ({
    matches: width > height && width <= Number(query.match(/max-width: (\d+)/)[1])
      && height <= Number(query.match(/max-height: (\d+)/)?.[1] ?? Infinity),
  });
  assert.equal(context.renderedSideToolbarPosition(), side);
  assert.equal(context.state.sideToolbarPosition, 'right');
}
assert.match(source, /const sideToolbarPosition = renderedSideToolbarPosition\(\)/);
assert.match(extract('focusPanelHandles'), /renderedSideToolbarPosition\(\)/);
assert.match(extract('bindFocusPanelSwipes'), /shell.dataset.sideToolbarPosition/);
