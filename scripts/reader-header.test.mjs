import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const source = readFileSync(new URL("../assets/bible-app.js", import.meta.url), "utf8");
const bind = source.slice(source.indexOf("function bindReadingHeader()"), source.indexOf("function bindFocusPanelSwipes()"));

for (const focusMode of [false, true]) {
  const state = { mode: "reader", focusMode, readerHeaderCollapsed: false, parallelHeaderCollapsed: true };
  let enabled = true;
  const phone = { matches: true };
  const surface = () => {
    const listeners = {};
    return {
      addEventListener(type, callback) { (listeners[type] ??= []).push(callback); },
      setPointerCapture() {},
      fire(type, y, x = 30) {
        const event = {
          isPrimary: true, pointerId: 1, pointerType: "touch", clientX: x, clientY: y,
          target: { closest: () => null }, detail: 1,
          preventDefault() {}, stopImmediatePropagation() { this.stopped = true; },
        };
        for (const fn of listeners[type]) {
          fn(event);
          if (event.stopped) break;
        }
      },
    };
  };
  const header = { ...surface(), contains: () => false, querySelector: () => null };
  const scripture = {
    scrollTop: 500, getBoundingClientRect: () => ({ top: 0 }),
    querySelector: () => ({ getBoundingClientRect: () => ({
      bottom: (toggle["aria-expanded"] === "false" ? 40 : 80) - scripture.scrollTop,
    }) }),
  };
  const shell = { classList: { remove() {} }, querySelector: () => scripture };
  const toggle = { ...surface(), closest: () => shell, setAttribute(name, value) { this[name] = value; } };
  vm.runInNewContext(bind + "\nbindReadingHeader()", {
    state, window: { innerHeight: 844, matchMedia: () => phone },
    document: { getElementById: id => id === "readerHeaderToggle" ? toggle : header },
    closePortraitNavigation() {}, updateFocusPassageNotch() {}, focusPanelSwipeEnabled: () => enabled,
  });
  function swipe(target, start, end, finish = "pointerup") {
    target.fire("pointerdown", start);
    target.fire("pointermove", end);
    target.fire(finish, end);
  }
  swipe(header, 90, 30, "pointercancel");
  assert.equal(state.readerHeaderCollapsed, false);
  swipe(header, 90, 30);
  assert.equal(toggle["aria-label"], "Show header");
  assert.equal(scripture.scrollTop, 460);
  swipe(toggle, 20, 90);
  toggle.fire("click");
  assert.equal(toggle["aria-expanded"], "true");
  assert.equal(scripture.scrollTop, 500);
  enabled = false;
  swipe(header, 90, 30);
  assert.equal(state.readerHeaderCollapsed, false);
  toggle.fire("pointerdown", 60);
  toggle.fire("click");
  assert.equal(state.readerHeaderCollapsed, true);
  toggle.fire("click");
  assert.equal(state.readerHeaderCollapsed, false);
  enabled = true;
  phone.matches = false;
  swipe(header, 90, 30);
  assert.equal(state.readerHeaderCollapsed, false);
  assert.equal(state.parallelHeaderCollapsed, true);
}
console.log("Reader and Focus header gestures, recovery, and passage position passed.");
