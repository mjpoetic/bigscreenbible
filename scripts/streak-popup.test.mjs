import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const source = readFileSync(new URL("../assets/bible-app.js", import.meta.url), "utf8");
const styles = readFileSync(new URL("../assets/bible-app.css", import.meta.url), "utf8");

function extractFunction(name) {
  const start = source.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, `Missing ${name} in bible-app.js`);
  const bodyStart = source.indexOf(") {", start) + 2;
  assert.ok(bodyStart > 1, `Could not find ${name} body in bible-app.js`);
  let depth = 0;
  for (let index = bodyStart; index < source.length; index += 1) {
    if (source[index] === "{") depth += 1;
    if (source[index] === "}") depth -= 1;
    if (depth === 0) return source.slice(start, index + 1);
  }
  throw new Error(`Could not extract ${name} from bible-app.js`);
}

const popupContext = {
  state: {
    streakPopupVisible: true,
    streak: { current: 72, best: 72, totalDays: 72, lastVisit: "2026-08-15", days: [] },
  },
  document: { getElementById: () => null },
  icons: { flame: "flame" },
};
vm.createContext(popupContext);
vm.runInContext(`
  const normalizeReadingStreak = (streak) => streak;
  const escapeHtml = (value) => String(value);
  ${extractFunction("streakPopup")}
  globalThis.popupMarkup = () => streakPopup();
`, popupContext);

const initialMarkup = popupContext.popupMarkup();
assert.match(initialMarkup, /class="streak-popup "/);
assert.match(initialMarkup, /data-popup-continuing="false"/);
assert.doesNotMatch(initialMarkup, /class="streak-popup continuing"/);

popupContext.document.getElementById = () => ({ id: "streakPopup" });
const continuingMarkup = popupContext.popupMarkup();
assert.match(continuingMarkup, /class="streak-popup continuing"/);
assert.match(continuingMarkup, /data-popup-continuing="true"/);

const timerCallbacks = [];
const timerContext = {
  state: { streakPopupVisible: true },
  setTimeout(callback, delay) {
    timerCallbacks.push({ callback, delay });
    return timerCallbacks.length;
  },
  dismissCalls: 0,
};
vm.createContext(timerContext);
vm.runInContext(`
  let streakPopupTimer = 0;
  const dismissStreakPopup = () => { globalThis.dismissCalls += 1; };
  ${extractFunction("scheduleStreakPopupDismiss")}
  globalThis.schedule = scheduleStreakPopupDismiss;
  globalThis.activeTimer = () => streakPopupTimer;
`, timerContext);

timerContext.schedule();
timerContext.schedule();
assert.equal(timerCallbacks.length, 1, "Rerenders must not restart the streak dismissal timer");
assert.equal(timerCallbacks[0].delay, 4200);
assert.equal(timerContext.activeTimer(), 1);

timerCallbacks[0].callback();
assert.equal(timerContext.dismissCalls, 1);
assert.equal(timerContext.activeTimer(), 0, "The timer must clear before dismissal begins");

timerContext.schedule();
assert.equal(timerCallbacks.length, 2, "A new streak popup can schedule a fresh dismissal timer");

assert.match(styles, /\.streak-popup\.continuing\s*\{[^}]*animation:\s*none;/);
assert.match(styles, /\.streak-popup\.motion-exit\s*\{[^}]*animation:\s*streakPopupOut/);

console.log("Streak popup tests passed");

const navigation = {
  state: {}, captureReaderReturnTarget: () => null,
  setReferenceFromString(reference) {
    navigation.state.reference = "John 3";
    navigation.state.verse = 16;
    navigation.state.selectedVerses = reference.endsWith("-17") ? [16, 17] : [];
    return true;
  },
  showToast() {}, recordHistory() {}, render() {},
};
vm.createContext(navigation);
vm.runInContext(`${extractFunction("openStreakEncouragement")}; globalThis.openReference = openStreakEncouragement;`, navigation);
for (const mode of ["reader", "parallel", "trivia", "big"]) {
  for (const reference of ["John 3:16", "John 3:16-17"]) {
    navigation.state = { mode, streakPopoverOpen: true, accountOpen: true };
    navigation.openReference(reference);
    assert.equal(navigation.state.pendingVerseFocus, true);
    assert.equal(navigation.state.pendingVerseHalo, mode !== "big");
    assert.equal(navigation.state.mode, mode === "trivia" ? "reader" : mode);
    assert.equal(navigation.state.streakPopoverOpen, false);
    assert.equal(navigation.state.accountOpen, false);
    assert.deepEqual(navigation.state.selectedVerses, reference.endsWith("-17") ? [16, 17] : []);
  }
}
console.log("Daily Streak verse and passage spotlight navigation passed");

const handlers = {};
let dismissals = 0;
const popup = {
  style: {},
  setPointerCapture(id) { assert.equal(id, 1); },
  addEventListener(type, handler) { handlers[type] = handler; },
};
vm.runInNewContext(source.slice(source.indexOf('  const streakPopupElement = document'),
  source.indexOf('  document.getElementById("decreaseText")?.addEventListener', source.indexOf('  const streakPopupElement = document'))), {
  document: { getElementById: () => popup },
  dismissStreakPopup() { dismissals++; },
});
function send(type, clientX = 0, clientY = 0, pointerId = 1) {
  handlers[type]({ type, pointerId, isPrimary: true, button: 0, clientX, clientY, detail: 1 });
}
for (const [x, y] of [[80, 0], [-80, 0], [0, 80], [0, -80], [25, 25]]) {
  send("pointerdown");
  send("pointermove", x, y);
  assert.equal(popup.style.translate, `${x}px ${y}px`);
  send("pointerup", x, y);
  send("click");
}
assert.equal(dismissals, 5);
for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
  send("pointerdown");
  send("pointermove", 15);
  send("pointerup", 100, 0, 2);
  send(type, type === "pointerup" ? 15 : 100);
  assert.equal(popup.style.translate, "");
  send("click");
}
assert.equal(dismissals, 5);
send("pointerdown");
send("pointerup");
send("click");
assert.equal(dismissals, 6);
console.log("Streak swipe, cancellation and tap tests passed");
