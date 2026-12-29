import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const source = readFileSync(new URL("../assets/ios-release.js", import.meta.url), "utf8");

function boot(platform = "ios", available = true, search = "") {
  const calls = [], events = {}, timers = new Set();
  const plugin = {
    async highlights(options) { calls.push(["highlights", options.automatic, options.firstVisit]); },
    async review(options) { calls.push(["review", options.manual]); },
  };
  const state = { mode: "reader", streak: { totalDays: 5 } };
  const window = {
    Capacitor: { getPlatform: () => platform, isPluginAvailable: () => available, Plugins: { BSBRelease: plugin } },
    addEventListener(name, fn) { events[name] = fn; },
  };
  const document = {
    addEventListener(name, fn) { events[name] = fn; },
    querySelector: selector => selector === ".rp-inside .rp-schedule",
  };
  vm.runInNewContext(source, {
    window, document, state, location: { search, pathname: "/" }, narrationSessionActive: false,
    setTimeout(fn) { timers.add(fn); return fn; }, clearTimeout(fn) { timers.delete(fn); },
    icons: { star: "", info: "" },
  });
  function flush() { for (const fn of timers) fn(); timers.clear(); }
  return { ui: window.BSBReleaseUI, state, events, calls, flush, window, document };
}
assert.equal(boot("android").ui, undefined);
assert.equal(boot("web").ui, undefined);
assert.equal(boot("ios", false).ui, undefined);
for (const [mode, search, firstVisit, expected] of [
  ["big", "", false, []], ["reader", "?ref=John", false, []],
  ["parallel", "", false, [["highlights", true, undefined]]],
  ["reader", "", true, [["highlights", true, true]]],
]) {
  const app = boot("ios", true, search);
  Object.assign(app.state, { mode, tutorialIntroVisible: firstVisit });
  app.ui.startup();
  app.flush();
  assert.deepEqual(app.calls, expected);
}
const app = boot();
app.ui.startup();
app.events.pointerdown();
app.flush();
assert.equal(app.calls.length, 0);
for (const mode of ["big", "reader", "parallel", "memorize"]) {
  app.state.mode = mode;
  app.ui.milestone();
  app.flush();
}
app.state.mode = "trivia";
app.ui.milestone();
app.events.visibilitychange();
app.flush();
app.state.triviaGame = {};
app.ui.milestone();
app.flush();
app.state.triviaGame = null;
app.state.streak.totalDays = 4;
app.ui.milestone();
app.flush();
app.state.streak.totalDays = 5;
app.window.bsbAmbient = { active: () => true };
app.ui.milestone();
app.flush();
delete app.window.bsbAmbient;
assert.equal(app.calls.length, 0);
app.ui.milestone();
app.flush();
app.state.mode = "plans";
app.ui.milestone();
app.flush();
app.window.BSBPlansView = { wallActive: () => true };
app.ui.milestone();
app.flush();
assert.deepEqual(app.calls, [["review", false], ["review", false]]);
assert.match(app.ui.actions(), /Rate Big Screen Bible/);
for (const selector of ["[data-ios-review]", "[data-ios-highlights]"]) {
  app.events.click({ target: { closest: value => selector === value } });
}
assert.deepEqual(app.calls.slice(2), [["review", true], ["highlights", false, undefined]]);
console.log("iOS release sheet, manual links, milestone eligibility and interruption guards passed.");
