import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const context = vm.createContext({
  window: {},
  document: { addEventListener() {} },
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
