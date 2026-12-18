import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const source = readFileSync(new URL("../assets/bible-app.js", import.meta.url), "utf8");
const chapter = (...numbers) => ({ verses: numbers.map(n => ({ n })) });
const context = vm.createContext({
  translations: ["BSB", "NIV", "KJV"].map(code => ({ code, name: code === "NIV" ? "New International Version" : code })),
  bookDefinitions: [["Matthew", 28], ["Proverbs", 31], ["1 John", 5]],
  books: ["Matthew", "Proverbs", "1 John", "Song of Songs"],
  bookAliases: {},
  bibleData: { "Matthew 6": chapter(33, 34), "Song of Songs 2": chapter(1), "Matthew 25": chapter(40, 41), "Proverbs 22": chapter(9), "1 John 3": chapter(16, 17, 18) },
});
for (const name of ["escapeRegExp", "normalizeBookName", "parseVerseList", "normalizePassageNumbers", "parsePassageReference", "passageSearchInput", "parseReference", "setReferenceFromString", "gotoReference",
  "searchHistoryStorageKey", "readSearchHistory", "searchHistoryIdentity", "rememberSearch",
  "deleteSearchHistoryEntry", "resolveSearchHistoryEntry", "recentSearchEntries", "replaySearchHistoryEntry"]) {
  const start = source.indexOf("function " + name + "(");
  assert.ok(start >= 0, name);
  vm.runInContext(source.slice(start, source.indexOf("\n}", start) + 2), context);
}

Object.assign(context, {
  state: { mode: "reader" }, searchRequestId: 0,
  currentChapter: () => context.bibleData[context.state.reference],
  clearInlineChapterSearchState() {}, recordHistory() {}, updateShareUrl() {}, render() {},
  document: { querySelector: () => null },
});
for (const [query, expected] of [
  ["Matthew six verse 33", [33]], ["Matthew 6 verse thirty three.", [33]], ["Matthew six", [33, 34]],
]) {
  assert.ok(context.gotoReference(query, { focusedPassage: true, returnNavigation: false }));
  assert.deepEqual([...context.state.sharedPassage.verses], expected, query);
}

function list(query) {
  const result = context.parseReference(query);
  return result?.passages && Array.from(result.passages, item => [item.key, [...item.verses], item.version]);
}
assert.deepEqual(list("Mat 25:40, Pro 22:9"), [["Matthew 25", [40], null], ["Proverbs 22", [9], null]]);
assert.deepEqual(list("Mat 25:40 NIV, Pro 22:9 BSB"), [["Matthew 25", [40], "NIV"], ["Proverbs 22", [9], "BSB"]]);
assert.deepEqual(list("1 John 3:16,18,Mat 25:40-41 KJV, 1 John 3:16 NIV"), [
  ["1 John 3", [16, 18], null], ["Matthew 25", [40, 41], "KJV"], ["1 John 3", [16], "NIV"],
]);
assert.equal(context.parseReference("Mat 25:40,41").verse, 40);
assert.equal(context.parseReference("Matthew 25, verse 40").verse, 40);
assert.equal(context.parseReference("Mat 25:40, Pro 99:1"), null);
assert.equal(context.parseReference("faith, hope, love"), null);
for (const separator of [" ", "   ", "\n", "\t", "; ", ";", " / ", "|", "+", " & ", " and ", " • ", "；", "，"]) {
  assert.deepEqual(list("Mat 25:40 NIV" + separator + "Pro 22:9 BSB"),
    [["Matthew 25", [40], "NIV"], ["Proverbs 22", [9], "BSB"]], JSON.stringify(separator));
}
assert.deepEqual(list("Mat 25:40 Pro 22:9; 1 John 3:16,18 KJV | Song of Songs 2:1"), [
  ["Matthew 25", [40], null], ["Proverbs 22", [9], null], ["1 John 3", [16, 18], "KJV"], ["Song of Songs 2", [1], null],
]);
assert.deepEqual(list("Mat 25:40-41 New International Version 1 John 3:16 BSB"),
  [["Matthew 25", [40, 41], "NIV"], ["1 John 3", [16], "BSB"]]);
assert.equal(context.parseReference("1 John 3:16 and 18").verse, 16);
assert.equal(context.parseReference("Mat 25:40 faith and love"), null);
for (const phrase of [
  "Matthew 6 verse 33", "Matthew six verse thirty three", "Matthew chapter six, verse thirty-three",
  "Matthew six verse 33", "Matthew 6 verse thirty three", "Matthew chapter six, verse 33",
  "Matthew six verse 33.", "Matthew 6 verse thirty three.", "Matthew six : 33",
  "Matthew six:33", "Matthew 6:thirty-three",
]) {
  assert.equal(context.parseReference(phrase).key, "Matthew 6");
  assert.equal(context.parseReference(phrase).verse, 33);
  assert.deepEqual(list(phrase + " NIV and Proverbs twenty two verse nine BSB"),
    [["Matthew 6", [33], "NIV"], ["Proverbs 22", [9], "BSB"]]);
}
assert.deepEqual(list("Matthew six verse 33 and Proverbs 22 verse nine."),
  [["Matthew 6", [33], null], ["Proverbs 22", [9], null]]);
assert.deepEqual(list("Matthew 6 verses thirty three through 34; First John three verse 16"),
  [["Matthew 6", [33, 34], null], ["1 John 3", [16], null]]);
assert.deepEqual(list("Matthew six verses thirty three through thirty four First John chapter three verse sixteen"),
  [["Matthew 6", [33, 34], null], ["1 John 3", [16], null]]);
assert.deepEqual(list("Pro 22:9; Matthew six verse thirty three, 1 John 3:16"),
  [["Proverbs 22", [9], null], ["Matthew 6", [33], null], ["1 John 3", [16], null]]);
console.log("Ordered passage searches and per-passage translations passed");

// A legacy All Bible result can sit directly above the same Passage result.
const query = "mat 25:40, pro 22:9";
const legacy = { query, source: "scripture", scope: "all" };
let saved = JSON.stringify([legacy, { query, source: "passage" }, { query, source: "notes" },
  { query, source: "strongs" }, { ...legacy, query: "faith and love" }]);
Object.assign(context, {
  searchSourceCodes: ["scripture", "notes", "strongs"], searchHistoryLimit: 30,
  localStorage: { getItem: () => saved, setItem: (_, value) => { saved = value; } },
  captureReaderReturnTarget: () => null,
});
const recent = context.recentSearchEntries(context.searchHistoryStorageKey());
assert.deepEqual(Array.from(recent, item => item.source), ["passage", "notes", "strongs", "scripture"]);
const originalHistory = saved;
context.deleteSearchHistoryEntry(context.searchHistoryStorageKey(), recent[0]);
assert.deepEqual(JSON.parse(saved), JSON.parse(originalHistory).slice(2));
saved = originalHistory;
context.replaySearchHistoryEntry(legacy);
assert.deepEqual(Array.from(context.state.sharedPassage.passages, item => [item.key, item.verse]),
  [["Matthew 25", 40], ["Proverbs 22", 9]]);
assert.deepEqual(JSON.parse(saved).map(item => item.source), ["passage", "notes", "strongs", "scripture"]);
console.log("Legacy Scripture history opens ordered passages and preserves other sources");

for (const query of [
  "Matthew 6 verse 36", "Matthew six verse thirty six", "Mat 6:36 NIV",
  "Matthew 6:33-36", "Matthew 6:33,36", "Matthew 6:36; Proverbs 22:9",
  "Pro 22:9 KJV and Matthew six verse 36 BSB",
]) {
  assert.match(context.parseReference(query, true).error, /Matthew 6 has no verse 36.*1 to 34/, query);
}
assert.match(context.parseReference("Matthew 29:1", true).error, /Matthew has 28 chapters/);
assert.match(context.parseReference("Matthew 6:0", true).error, /no verse 0/);
assert.equal(context.parseReference("Matthew 6:34", true).verse, 34);
assert.equal(context.parseReference("faith and love", true), null);
console.log("Invalid chapters, verses, ranges and lists provide correction guidance");
