import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const source = readFileSync(new URL("../assets/bible-app.js", import.meta.url), "utf8");
const bind = source.slice(source.indexOf("function bindReadingHeader()"), source.indexOf("function bindFocusPanelSwipes()"));

for (const focusMode of [false, true]) {
  const state = { mode: "reader", focusMode, readerHeaderCollapsed: false, parallelHeaderCollapsed: true };
  let enabled = true;
  let reduced = true;
  let frame;
  const properties = new Map();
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
  const header = { ...surface(), getBoundingClientRect: () => ({ height: 109 }), contains: () => false, querySelector: () => null };
  const scripture = {
    scrollTop: 500, getBoundingClientRect: () => ({ top: 0 }),
    querySelector: () => ({ getBoundingClientRect: () => ({
      bottom: (toggle["aria-expanded"] === "false" ? 40 : 80) - scripture.scrollTop,
    }) }),
  };
  const shell = {
    isConnected: true,
    getBoundingClientRect: () => ({ bottom: 844 }),
    classList: { add() {}, remove() {} },
    style: {
      setProperty: (name, value) => properties.set(name, value),
      removeProperty: name => properties.delete(name),
    },
    querySelector: selector => selector === ".main-grid"
      ? { getBoundingClientRect: () => ({ bottom: 799 }) } : scripture,
  };
  const toggle = { ...surface(), closest: () => shell, setAttribute(name, value) { this[name] = value; } };
  vm.runInNewContext(bind + "\nbindReadingHeader()", {
    getComputedStyle: () => ({ getPropertyValue: () => "54px" }),
    performance: { now: () => 0 },
    requestAnimationFrame: callback => { frame = callback; },
    cancelAnimationFrame: () => { frame = null; },
    scheduleFocusPassageNotch() {},
    state, window: { innerHeight: 844, matchMedia: query => query.includes("reduced-motion") ? { get matches() { return reduced; } } : phone },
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

  phone.matches = true;
  reduced = false;
  const offset = () => parseFloat(properties.get("--reader-header-offset"));
  header.fire("pointerdown", 95);
  header.fire("pointermove", 75);
  assert.equal(offset(), 20);
  header.fire("pointermove", 45);
  const resisted = offset();
  assert.ok(resisted > 27.5 && resisted < 50);
  header.fire("pointercancel", 45);
  frame(120);
  assert.ok(offset() > 0 && offset() < resisted);
  frame(240);
  assert.equal(properties.size, 0);
  assert.equal(state.readerHeaderCollapsed, false);
  swipe(header, 95, 45);
  frame(120);
  assert.ok(offset() > resisted && offset() < 55);
  frame(240);
  assert.equal(state.readerHeaderCollapsed, true);
  toggle.fire("pointerdown", 70);
  toggle.fire("click");
  frame(120);
  assert.ok(offset() > 0 && offset() < 55);
  frame(240);
  assert.equal(properties.size, 0);
  assert.equal(state.readerHeaderCollapsed, false);
}
console.log("Reader and Focus header gestures, recovery, and passage position passed.");
