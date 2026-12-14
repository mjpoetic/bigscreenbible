import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../assets/bible-app.js', import.meta.url), 'utf8');
function extract(name) {
  const start = source.indexOf('function ' + name + '(');
  return source.slice(start, source.indexOf('\n}', start) + 2);
}

for (const [width, height] of [[440, 956], [956, 440]]) {
  const state = { mode: 'parallel', focusMode: false, footerCollapsed: false };
  const handlers = {};
  const target = {
    dataset: {}, classList: { add() {}, remove() {} }, setPointerCapture() {},
    addEventListener(type, handler) { handlers[type] = handler; },
    closest() { return null; },
  };
  const footer = { querySelector: () => target };
  const grid = { querySelector: selector => selector.endsWith('.reader') ? { querySelector() {} } : null };
  const shell = {
    isConnected: true, dataset: { sideToolbarPosition: width > height ? 'right' : 'left' },
    querySelector: selector => selector === '.main-grid' ? grid : footer,
    querySelectorAll: () => [target],
  };
  const context = vm.createContext({
    state, window: { innerWidth: width, innerHeight: height, matchMedia: () => ({ matches: true }) },
    document: { documentElement: { dataset: {} }, querySelector: () => shell },
    localStorage: { getItem: () => null }, icons: {}, rail: () => '',
    renderedSideToolbarPosition: () => shell.dataset.sideToolbarPosition,
    captureReaderScroll: () => ({}), restoreReaderScroll() {},
    toggleFocusMode() { state.focusMode = !state.focusMode; },
  });
  vm.runInContext(['focusPanelSwipeEnabled', 'focusPanelHandles', 'bindFocusPanelSwipes'].map(extract).join('\n'), context);
  function swipe(y, delta) {
    const event = { target, pointerId: 1, isPrimary: true, pointerType: 'touch', clientX: width / 2, clientY: y };
    handlers.pointerdown(event);
    handlers.pointermove({ ...event, clientY: y + delta });
    handlers.pointerup(event);
  }
  context.bindFocusPanelSwipes();
  swipe(height - 50, 12);
  assert.equal(state.focusMode, false);
  swipe(height - 50, 48);
  assert.equal(state.focusMode, true);
  assert.match(context.focusPanelHandles(), /data-focus-handle="bottom"/);
  state.footerCollapsed = true;
  assert.doesNotMatch(context.focusPanelHandles(), /data-focus-handle="bottom"/);
  state.footerCollapsed = false;
  target.dataset.focusHandle = 'bottom';
  context.bindFocusPanelSwipes();
  swipe(height - 5, -60);
  assert.equal(state.focusMode, false);
}
