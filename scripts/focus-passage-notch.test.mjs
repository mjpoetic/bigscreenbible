import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const source = readFileSync(new URL('../assets/bible-app.js', import.meta.url), 'utf8');
const label = {};
const version = { textContent: 'NIV' };
const notch = { closest: () => null, style: { setProperty(key, value) { this[key] = value; } }, offsetHeight: 44, querySelector: selector => ({
  '.focus-passage-notch-reference': label,
  '.focus-passage-notch-version': version,
})[selector], setAttribute(key, value) { this[key] = value; } };
const scripture = { scrollTop: 0, getBoundingClientRect: () => ({ top: 72 }), querySelectorAll: () => [
  { dataset: { verse: '1' }, getBoundingClientRect: () => ({ bottom: 90 - scripture.scrollTop }) },
  { dataset: { verse: '2' }, getBoundingClientRect: () => ({ bottom: 280 - scripture.scrollTop }) },
] };
scripture.style = {
  setProperty(key, value) { this[key] = value; },
  removeProperty(key) { delete this[key]; },
};
notch.getBoundingClientRect = () => ({
  bottom: parseFloat(notch.style.top) + notch.offsetHeight + parseFloat(notch.style['--notch-offset']),
});
const context = vm.createContext({
  state: { reference: 'John 3', focusWorkspacePanel: '', focusMode: true, mode: 'reader', versions: ['NIV'] },
  document: { getElementById: () => notch, querySelector: s => s === '.scripture' ? scripture : { getBoundingClientRect: () => ({ bottom: 72 }) } },
  window: {},
  icons: {},
  escapeHtml: value => value,
  translationDisplayCode: code => ({ NIV: 'NIV', NASB2020: 'NASB' })[code],
  activePassageLabel: () => 'John 3:1',
});
vm.runInContext(source.slice(source.indexOf('function focusPassageNotch()'), source.indexOf('let focusPassageNotchFrame')), context);
assert.match(context.focusPassageNotch(), /focus-passage-notch-version">NIV</);
context.state.versions = ['NASB2020'];
assert.match(context.focusPassageNotch(), /focus-passage-notch-version">NASB</);
context.state.versions = ['NIV'];
vm.runInContext(`let focusPassageNotchFrame = 0; ${source.slice(source.indexOf('function updateFocusPassageNotch()'), source.indexOf('function scheduleFocusPassageNotch()'))}`, context);
context.updateFocusPassageNotch();
assert.equal(notch.hidden, true, 'The chapter top needs no floating notch');
assert.equal(notch.inert, true, 'An invisible notch cannot receive focus or taps');
for (const keepVisible of [true, false]) {
  context.state.keepVersePickerVisible = keepVisible;
  for (const [scroll, expected] of [[30, 0.15625], [60, 0.5], [90, 0.84375], [120, 1], [60, 0.5], [0, 0]]) {
    scripture.scrollTop = scroll;
    context.updateFocusPassageNotch();
    assert.equal(Number(notch.style['--notch-reveal']), expected, 'Reveal tracks scroll in both directions');
    assert.equal(scripture.style['--focus-notch-clearance'],
      expected ? `${notch.getBoundingClientRect().bottom - 72}px` : undefined,
      'Sticky highlighter clearance follows the moving notch and resets when hidden');
    assert.equal(scripture.style['--focus-notch-bottom'],
      expected ? `${notch.getBoundingClientRect().bottom}px` : undefined,
      'Fixed highlighter clearance uses viewport coordinates and resets when hidden');
  }
  assert.equal(notch.hidden, true, 'Scrolling back to the chapter top hides the picker');
  assert.equal(notch.inert, true, 'The hidden picker cannot intercept taps');
}
scripture.scrollTop = 100;
context.updateFocusPassageNotch();
assert.equal(notch.hidden, false);
assert.equal(notch.style.top, '72px');
assert.equal(label.textContent, 'John 3:2', 'The reference follows the first unobscured verse');
assert.equal(version.textContent, 'NIV', 'Scrolling preserves the translation abbreviation');
assert.equal(notch['aria-label'], 'Choose passage, currently John 3:2 NIV');
scripture.scrollTop = 0;
context.state.focusWorkspacePanel = 'Verse';
context.updateFocusPassageNotch();
assert.equal(notch.hidden, false, 'An open picker keeps its anchor visible');
assert.equal(notch.style['--notch-reveal'], '1', 'An open picker fully reveals the anchor even at the top');
console.log('Focus passage notch visibility, placement, and reference checks passed.');

// Simulate grid resize notifications without dispatching a Scripture scroll.
{
  const originalDocument = context.document;
  let bottom = 72;
  let resize;
  let disconnected = false;
  const grid = {};
  context.state.mode = 'parallel';
  context.state.focusWorkspacePanel = '';
  scripture.scrollTop = 120;
  scripture.addEventListener = () => {};
  context.document = {
    getElementById: () => notch,
    querySelector: selector => selector === '.main-grid' ? grid : selector === '.scripture' ? scripture :
      { getBoundingClientRect: () => ({ bottom }) },
    querySelectorAll: () => [],
  };
  context.scheduleFocusPassageNotch = () => {};
  context.ResizeObserver = class {
    constructor(callback) { resize = callback; }
    observe(target) { assert.equal(target, grid); }
    disconnect() { disconnected = true; }
  };
  vm.runInContext(source.slice(source.indexOf('let parallelPickerObserver'), source.indexOf('function activeAutoScrollSpeed()')), context);
  context.bindMobileSettingsVisibility(true);
  for (bottom of [36, 0, 18, 72]) {
    resize();
    assert.equal(notch.style.top, `${bottom}px`);
    assert.equal(scripture.style['--focus-notch-bottom'], `${bottom + 44}px`);
  }
  context.state.mode = 'reader';
  context.bindMobileSettingsVisibility(true);
  assert.ok(disconnected);
  context.document = originalDocument;
}

const full = {}, compact = {};
const footer = {
  querySelector: selector => selector === '.footer-full-reference' ? full : compact,
  setAttribute(key, value) { this[key] = value; },
};
context.document.getElementById = id => id === 'footerReferencePicker' ? footer : null;
Object.assign(context.state, { focusMode: false, focusWorkspacePanel: '', reference: 'Revelation 21', verse: 4 });
context.expandedVersionVerseNumbers = (_, numbers) => numbers;
context.formatReferenceLabel = (chapter, [verse]) => chapter + ':' + verse;
vm.runInContext(source.slice(source.indexOf('function referenceLabel('), source.indexOf('function activePassageLabel('))
  + source.slice(source.indexOf('function compactFooterReference('), source.indexOf('function bottombar(')), context);
for (const [scroll, expected] of [[0, 1], [14, 2], [0, 1]]) {
  scripture.scrollTop = scroll;
  context.updateFocusPassageNotch();
  assert.equal(full.textContent, 'Revelation 21:' + expected);
  assert.equal(compact.textContent, 'Rev 21:' + expected);
  assert.equal(footer['aria-label'], 'Choose Bible book or chapter, currently ' + full.textContent);
  assert.equal(context.state.verse, 4);
}

context.state.mode = 'parallel';
footer.dataset = { versions: 'BSB · KJV' };
scripture.scrollTop = 14;
context.updateFocusPassageNotch();
assert.equal(footer.dataset.verseNumber, '2');
assert.equal(compact.textContent, 'Rev 21:2');
assert.equal(footer['aria-label'], 'Choose passage and versions, currently Revelation 21:2, BSB · KJV');
assert.equal(context.state.verse, 4);
context.state.mode = 'reader';
delete footer.dataset;

// At maximum scroll, verse 23 still crosses the top of the viewport.
Object.assign(scripture, {
  clientHeight: 500, scrollHeight: 1500,
  querySelectorAll: () => Array.from({ length: 10 }, (_, index) => ({
    dataset: { verse: String(18 + index) },
    getBoundingClientRect: () => ({ bottom: 672 + index * 90 - scripture.scrollTop }),
  })),
});
for (const focus of [false, true]) {
  context.state.focusMode = focus;
  context.document.getElementById = id => id === 'focusPassageNotch' ? (focus ? notch : null) : footer;
  const read = scroll => {
    scripture.scrollTop = scroll;
    context.updateFocusPassageNotch();
    return Number((focus ? label : full).textContent.split(':')[1]);
  };
  const positions = Array.from({ length: 501 }, (_, i) => read(500 + i));
  assert.deepEqual([...new Set(positions)].slice(-5), [23, 24, 25, 26, 27]);
  assert.deepEqual(positions, [...positions].sort((a, b) => a - b));
  assert.equal(read(1020), 27);
  assert.equal(read(900), positions[400]);
  assert.equal(read(999.5), 27);
}
scripture.scrollHeight = scripture.clientHeight;
context.document.getElementById = id => id === 'footerReferencePicker' ? footer : null;
context.state.focusMode = false;
scripture.scrollTop = 0;
context.updateFocusPassageNotch();
assert.equal(full.textContent, 'Revelation 21:18');
console.log('Reader and Focus chapter-end tracking checks passed.');

context.getComputedStyle = () => ({ getPropertyValue: () => '' });
// Keep the notch-centered picker below its anchor even on short landscape screens.
const panel = { style: { removeProperty(key) { delete this[key]; } }, classList: { remove() {} }, scrollHeight: 360 };
context.updateFocusPassageNotch = () => {};
context.isCompactScreen = () => false;
context.refreshFocusPickerBookLabel = () => {};
context.state.focusMode = true;
context.state.focusWorkspacePanel = "Verse";
context.state.focusVersePickerAnchor = '#focusPassageNotch';
let viewportWidth = 1024;
notch.getBoundingClientRect = () => ({ left: viewportWidth / 2 - 100, width: 200, top: 72, bottom: 116 });
context.document.getElementById = id => id === 'mobileFocusWorkspace' ? panel : notch;
context.document.documentElement = { clientWidth: viewportWidth, clientHeight: 768 };
context.window = { matchMedia: () => ({ matches: false }) };
vm.runInContext(source.slice(source.indexOf('function safeOverlayViewport('), source.indexOf('function pushReminderSettings(')), context);
for (const [width, height] of [[1024, 768], [390, 844], [844, 390], [667, 320]]) {
  context.window.innerWidth = width;
  context.window.innerHeight = height;
  viewportWidth = width;
  context.document.documentElement.clientWidth = width;
  context.document.documentElement.clientHeight = height;
  context.positionFocusWorkspacePanel();
  const pickerWidth = parseFloat(panel.style.width);
  assert.ok(Math.abs(parseFloat(panel.style.left) + pickerWidth / 2 - width / 2) <= 1, 'Picker is centered under the notch');
  assert.equal(panel.style.top, '124px', 'Picker stays below the notch in every orientation');
  assert.ok(parseFloat(panel.style.maxHeight) <= height - 124, 'Dialog fits the remaining viewport');
}
console.log('Focus picker portrait, landscape, and desktop positioning checks passed.');
