import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const source = readFileSync(new URL('../assets/bible-app.js', import.meta.url), 'utf8');
const extract = name => source.match(new RegExp(`function ${name}\\([^]*?\\n\\}`))[0];
const state = { mode: 'reader', reference: 'John 3', bookmarks: ['Psalm 23:1', 'John 3:16-18', 'invalid', 'John 3:2'] };
const context = vm.createContext({ state, icons: { bookmark: '<svg></svg>', bookmarkSaved: 'filled-ribbon', noteSaved: 'filled-note' }, escapeHtml: value => value.replaceAll('&', '&amp;').replaceAll('"', '&quot;'), parseReference(ref) {
  const match = ref.match(/^(.*) :(\d+)/) || ref.match(/^(.*):(\d+)/);
  return match ? { key: match[1], verse: Number(match[2]) } : null;
} });
vm.runInContext(['chapterBookmarkStarts', 'verseNoteIndicatorsMarkup', 'readerChapterBookmarks', 'readerBookmarkMarker'].map(extract).join('\n'), context);
const run = code => vm.runInContext(code, context);
assert.equal(run('readerChapterBookmarks().map(item => item.ref).join("|")'), 'John 3:2|John 3:16-18');
assert.match(run('readerBookmarkMarker()'), /<details/);
assert.match(run('readerBookmarkMarker()'), /data-goto="John 3:16-18"/);
context.noteReferencesStartingAtVerse = n => n === 16 ? ['John 3:16'] : [];
const indicators = n => run(`verseNoteIndicatorsMarkup(${n})`);
assert.match(indicators(16), /data-remove-bookmark="John 3:16-18"/);
assert.match(indicators(16), /data-note-reference="John 3:16"/);
assert.match(indicators(16), /filled-ribbon[\s\S]*filled-note/);
assert.equal(indicators(17), '');
assert.equal(indicators(1), '');
assert.match(indicators(2), /verse-bookmark-indicator/);
state.bookmarks = ['John 3:16'];
assert.equal(indicators(2), '');
assert.match(run('readerBookmarkMarker()'), /aria-label="Go to bookmark: John 3:16"/);
assert.doesNotMatch(run('readerBookmarkMarker()'), /<details/);
state.mode = 'parallel';
assert.match(run('readerBookmarkMarker()'), /data-goto="John 3:16"/);
state.reference = 'John 4';
assert.equal(run('readerBookmarkMarker()'), '');
state.reference = 'John 3'; state.mode = 'big';
assert.equal(run('readerBookmarkMarker()'), '');
console.log('Chapter bookmark filtering, ordering, range links and Reader/Parallel markers passed.');

const workspaceState = { activeRail: 'Verse', libraryOpen: true };
const scroller = {
  scrollTop: 150,
  scrollTo({ top }) { this.scrollTop = top; },
  classList: { add(name) { assert.equal(name, 'library-switching'); switches += 1; } },
};
let switches = 0;
const workspace = vm.createContext({
  state: workspaceState,
  document: {
    querySelector(selector) {
      if (selector === '.library') return scroller;
      assert.equal(selector, '#bookmarksSection');
      return { closest: () => scroller };
    },
  },
  rememberOpenLibraryState() {},
  persistLibraryScrollByRail() {},
  localStorage: { setItem() {} },
  scheduleCloudSync() {},
  isCompactScreen: () => false,
  isShortLandscapeScreen: () => false,
  savedLibraryScroll: () => ({ top: 150 }),
  renderPreservingReaderScroll() {},
});
vm.runInContext(`let pendingLibraryEnter = false;
  ${['activateWorkspace', 'libraryStateKey', 'focusWorkspaceTarget'].map(extract).join('\n')}
  activateWorkspace('Bookmarks');
  focusWorkspaceTarget('Bookmarks');
`, workspace);
assert.equal(workspaceState.pendingLibraryScrollRestore, false, 'Ignore previously saved Bookmarks offsets');
assert.equal(scroller.scrollTop, 0, 'Keep the Bookmarks heading and close button in view');
assert.equal(switches, 1, 'Animate a switch between open workspace panels');
vm.runInContext("activateWorkspace('Bookmarks'); activateWorkspace('History');", workspace);
assert.equal(switches, 2, 'Selecting the active panel does not replay the transition');
assert.equal(workspaceState.pendingLibraryScrollRestore, true, 'Other workspace panels retain scroll restoration');
