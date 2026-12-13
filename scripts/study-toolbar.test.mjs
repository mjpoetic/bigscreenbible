import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const source = readFileSync(new URL('../assets/bible-app.js', import.meta.url), 'utf8');
const extract = name => source.match(new RegExp(`function ${name}\\([^]*?\\n\\}`))[0];
let saved = null;
const state = { bookmarks: [] };
let syncs = 0;
const context = vm.createContext({ state, localStorage: { getItem: () => saved, setItem: (_, value) => { saved = value; } }, accountDataOwner: () => "test", renderPreservingReaderScroll() {}, showToast(_, options) { context.toast = options; }, recordAnnotationDate() {}, scheduleCloudSync() { syncs++; } });
vm.runInContext(source.match(/const studyToolbarColors = \{[^]*?\n\};/)[0], context);
vm.runInContext(['normalizedVersionsUpdatedAt', 'normalizeStudyToolbarColor', 'normalizeStudyToolbarLayout', 'normalizeStudyToolbarPreference', 'readStudyToolbarLayout', 'studyToolbarLayout', 'toggleStudyBookmark', 'saveBookmarkChanges', 'deleteBookmark'].map(extract).join('\n'), context);
const layout = () => JSON.parse(vm.runInContext('JSON.stringify(studyToolbarLayout("verse", ["copy", "note", "bookmark"]))', context));
assert.deepEqual(layout(), [{ id: 'copy', visible: true }, { id: 'note', visible: true }, { id: 'bookmark', visible: true }]);
saved = JSON.stringify([{ id: 'note', visible: false }, { id: 'note' }, { id: 'obsolete' }, { id: 'copy', visible: true }]);
assert.deepEqual(layout(), [{ id: 'note', visible: false }, { id: 'copy', visible: true }, { id: 'bookmark', visible: true }]);
saved = JSON.stringify({ controls: [{ id: 'note', color: 'purple' }, { id: 'copy', color: 'inherit' }] });
assert.deepEqual(layout(), [{ id: 'note', visible: true, color: 'purple' }, { id: 'copy', visible: true }, { id: 'bookmark', visible: true }]);
saved = '{broken';
assert.equal(layout().length, 3);
vm.runInContext('toggleStudyBookmark("John 3:16")', context);
assert.deepEqual(state.bookmarks, ['John 3:16']);
assert.equal(saved, '["John 3:16"]');
vm.runInContext('toggleStudyBookmark("John 3:16")', context);
assert.deepEqual(state.bookmarks, ['John 3:16']);
assert.equal(syncs, 1);
assert.equal(context.toast.dismissible, true);
context.toast.action();
assert.deepEqual(state.bookmarks, []);
context.toast.undo();
assert.deepEqual(state.bookmarks, ['John 3:16']);
assert.equal(syncs, 3);
const selection = extract('selectionBar');
assert.ok(selection.indexOf('id="noteSelection"') < selection.indexOf('id="crossRefSelection"'));
console.log('Toolbar preference recovery, ordering, new controls, and bookmark toggling passed.');
// Newly available optional controls must not change default or saved toolbars.
saved = null;
assert.equal(vm.runInContext('studyToolbarLayout("selection", ["note", "bookmark"], ["bookmark"])[1].visible', context), false);
saved = JSON.stringify([{ id: 'note', visible: true }]);
assert.equal(vm.runInContext('studyToolbarLayout("selection", ["note", "bookmark"], ["bookmark"])[1].visible', context), false);
saved = JSON.stringify([{ id: 'bookmark', visible: true }, { id: 'note', visible: false }]);
assert.equal(vm.runInContext('studyToolbarLayout("selection", ["note", "bookmark"], ["bookmark"])[0].visible', context), true);
console.log('Optional controls preserve defaults and saved visibility.');
// Ignore a retired Highlight control while retaining the other saved choices.
saved = JSON.stringify([{ id: 'data-menu-highlight', visible: true }, { id: 'bookmark', visible: true }, { id: 'note', visible: false }]);
assert.equal(vm.runInContext('JSON.stringify(studyToolbarLayout("selection", ["note", "bookmark"], ["bookmark"]))', context), '[{"id":"bookmark","visible":true},{"id":"note","visible":false}]');
console.log('Retired highlighter action is discarded without resetting other preferences.');
vm.runInContext(extract('toolbarScrollEdges'), context);
const edges = (width, viewport, left) => JSON.parse(vm.runInContext(`JSON.stringify(toolbarScrollEdges(${width}, ${viewport}, ${left}))`, context));
assert.deepEqual(edges(300, 300, 0), { previous: false, next: false });
assert.deepEqual(edges(500, 300, 0), { previous: false, next: true });
assert.deepEqual(edges(500, 300, 100), { previous: true, next: true });
assert.deepEqual(edges(500, 300, 200), { previous: true, next: false });
assert.deepEqual(edges(500, 300, -20), { previous: false, next: true });
assert.deepEqual(edges(500, 300, 220), { previous: true, next: false });
assert.deepEqual(edges(300.5, 300, 0), { previous: false, next: false });
assert.match(source, /data-menu-highlight data-default-hidden="true"/);
assert.match(selection, /id="memorizeSelection" data-default-hidden="true"/);
console.log('Overflow cues cover both ends, middle, fractional layout and overscroll; revised defaults passed.');
// Full-width menus are positioned back inside the viewport for edge verse numbers.
const menu = { style: {}, offsetWidth: 155, offsetHeight: 44 };
const anchor = { getBoundingClientRect: () => ({ left: 375, width: 12, top: 200, bottom: 216 }) };
const positioning = vm.createContext({ window: { innerWidth: 390, innerHeight: 844 }, menu, anchor,
  document: { documentElement: {} }, getComputedStyle: () => ({ getPropertyValue: key => insets[key] }) });
const insets = {};
vm.runInContext(extract('safeOverlayViewport'), positioning);
vm.runInContext(extract('positionVerseActionMenu'), positioning);
vm.runInContext('positionVerseActionMenu(anchor, menu)', positioning);
assert.equal(menu.style.left, '227px');
assert.equal(menu.style.top, '149px');
anchor.getBoundingClientRect = () => ({ left: 2, width: 12, top: 200, bottom: 216 });
vm.runInContext('positionVerseActionMenu(anchor, menu)', positioning);
assert.equal(menu.style.left, '8px');
menu.offsetWidth = 374;
vm.runInContext('positionVerseActionMenu(anchor, menu)', positioning);
assert.equal(menu.style.left, '8px');
Object.assign(positioning.window, {innerWidth: 956, innerHeight: 440});
insets['--overlay-safe-left'] = '62px';
insets['--overlay-safe-right'] = '62px';
positioning.positionVerseActionMenu(anchor, menu);
assert.equal(menu.style.left, '70px');
assert.equal(menu.style.maxWidth, '816px');
anchor.getBoundingClientRect = () => ({ left: 940, width: 12, top: 20, bottom: 40 });
positioning.positionVerseActionMenu(anchor, menu);
assert.equal(menu.style.left, '512px');
assert.equal(menu.style.top, '47px');
console.log('Verse toolbar positioning keeps left/right edge and viewport-wide menus in bounds.');

// Horizontal trackpad gestures belong to the toolbar even when its row cannot scroll.
vm.runInContext(extract('scrollToolbarWithWheel'), context);
const scrollRequests = [];
const viewport = { clientWidth: 240, scrollBy: ({ left }) => scrollRequests.push(left) };
context.viewport = viewport;
const wheel = overrides => {
  let prevented = false;
  context.wheelEvent = {
    cancelable: true, ctrlKey: false, deltaMode: 0, deltaX: -30, deltaY: 2,
    preventDefault: () => { prevented = true; },
    ...overrides,
  };
  vm.runInContext('scrollToolbarWithWheel(wheelEvent, viewport)', context);
  return prevented;
};
assert.equal(wheel(), true);
assert.equal(wheel({ deltaMode: 1, deltaX: 3, deltaY: 0 }), true);
assert.equal(wheel({ deltaMode: 2, deltaX: 1, deltaY: 0 }), true);
assert.equal(wheel({ deltaX: 2, deltaY: 30 }), false);
assert.equal(wheel({ ctrlKey: true }), false);
assert.equal(wheel({ cancelable: false }), false);
assert.deepEqual(scrollRequests, [-30, 48, 240]);
console.log('Toolbar wheel handling consumes sideways motion and preserves vertical scrolling and pinch zoom.');
