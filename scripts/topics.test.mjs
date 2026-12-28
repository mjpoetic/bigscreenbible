import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

let launchTopics;
const context = vm.createContext({
  window: {},
  document: { addEventListener(type, handler) { if (type === "click") launchTopics = handler; } },
  escapeHtml: value => value,
  localizedReference: ref => ref,
  referenceMatchesSearchScope: (ref, scope, chapter) => scope === "all" || ref.startsWith(chapter + ":"),
});
for (const file of ["topic-data", "topics"]) {
  vm.runInContext(readFileSync(new URL(`../assets/${file}.js`, import.meta.url), "utf8"), context);
}
const { bibleTopics, topicBrowser: { match, results } } = context.window;
assert.ok(Object.keys(bibleTopics).length >= 500);
assert.equal(match("verses about belonging"), "Belonging");
const approved = new Set(readFileSync(new URL("./topic-labels.txt", import.meta.url), "utf8").toLowerCase().split("\n"));
for (const [label, refs] of Object.entries(bibleTopics)) {
  assert.ok(approved.has(label.toLowerCase()), label);
  assert.equal(match(label), label);
  assert.ok(refs.length);
  assert.equal(new Set(refs).size, refs.length);
  for (const ref of refs) assert.match(ref, /^(?:[123] )?[A-Za-z ]+ [1-9]\d*:[1-9]\d*(?:-[1-9]\d*)?$/);
}
assert.equal(match("What does the Bible say about anxiety?"), "Anxiety");
assert.equal(match("verses about God's love"), "God’s love");
assert.equal(match("I feel alone"), "Feeling alone");
assert.equal(results('"love"', "all"), "");
assert.equal(results("anxiety", "chapter", "Genesis 1"), "");
const scoped = results("anxiety", "chapter", "Philippians 4");
assert.match(scoped, /Philippians 4:6-7/);
assert.doesNotMatch(scoped, /1 Peter/);
assert.equal(bibleTopics["Suicide"][0], "Psalm 34:17-18");
console.log("Topic labels, references, question matching and scope checks passed");

// Exercise the dialog and shared return action without an ordinary search query.
const app = readFileSync(new URL("../assets/bible-app.js", import.meta.url), "utf8");
vm.runInContext(app.slice(app.indexOf("function searchReturnAction()"), app.indexOf("function secondPresentationVersion()")), context);
let dialog, input, list, focused;
Object.assign(context, {
  icons: { arrowLeft: "" }, translationDisplayCode: code => code,
  state: { versions: ["BSB"] }, renderPreservingReaderScroll() {},
  switchMode(mode) { context.state.mode = mode; },
  gotoReference(ref, options) { context.state.topicReturn = options.topicReturn; },
});
Object.assign(context.document, {
  body: { append() {} }, querySelector() { return dialog; },
  createElement() {
    input = { focus() {} };
    list = { scrollTop: 0, querySelector(selector) { return { focus() { focused = selector; } }; } };
    const elements = { input, ".topic-list": list, ".topic-controls": {}, nav: { querySelector: () => input } };
    dialog = { setAttribute() {}, addEventListener() {}, showModal() {}, close() { dialog = null; },
      querySelector: selector => elements[selector] };
    return dialog;
  },
});
const click = dataset => {
  let stopped = false;
  dialog.onclick({ target: { closest: () => ({ dataset }) }, stopPropagation() { stopped = true; } });
  return stopped;
};
for (const [topicQuery, label] of [["afraid", "Being afraid"], ["verses about anxiety", "Anxiety"]]) {
  launchTopics({ target: { closest: () => ({ dataset: { topics: "", topicQuery } }) } });
  assert.equal(input.value, topicQuery);
  assert.ok(list.innerHTML.includes(`data-label="${label}"`));
  assert.doesNotMatch(list.innerHTML, /data-label="Hope"/);
  dialog.close();
}
for (const mode of ["reader", "big"]) {
  context.window.topicBrowser.open();
  if (mode === "reader") {
    input.value = "anx";
    input.oninput();
  } else click({ letter: "A" });
  list.scrollTop = 125;
  click({ label: "Anxiety" });
  list.scrollTop = 320;
  const ref = "Philippians 4:6-7";
  assert.ok(click({ ref, modeTarget: mode }), "Range navigation must not bubble to outside-click dismissal");
  assert.match(context.searchReturnAction(), /Back to results/);
  context.returnToSearchResults();
  assert.equal(context.searchReturnAction(), "");
  assert.match(list.innerHTML, /Anxiety/);
  assert.equal(list.scrollTop, 320);
  assert.equal(focused, `[data-ref="${ref}"][data-mode-target="${mode}"]`);
  click({ back: "" });
  assert.equal(list.scrollTop, 125);
  if (mode === "reader") assert.equal(input.value, "anx");
  else assert.doesNotMatch(list.innerHTML, /data-label="Hope"/);
  dialog.close();
}
console.log("Topical Bible returns to the selected passage and filtered list in Reader and Big Screen.");
