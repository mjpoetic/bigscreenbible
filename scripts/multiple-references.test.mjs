import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const source = readFileSync(new URL("../assets/bible-app.js", import.meta.url), "utf8");
const chapter = (...numbers) => ({ verses: numbers.map(n => ({ n })) });
const context = vm.createContext({
  translations: ["BSB", "NIV", "KJV"].map(code => ({ code })),
  books: ["Matthew", "Proverbs", "1 John"],
  bookAliases: {},
  bibleData: { "Matthew 25": chapter(40, 41), "Proverbs 22": chapter(9), "1 John 3": chapter(16, 17, 18) },
});
for (const name of ["escapeRegExp", "normalizeBookName", "parseVerseList", "parsePassageReference", "passageSearchInput", "parseReference"]) {
  const start = source.indexOf("function " + name + "(");
  assert.ok(start >= 0, name);
  vm.runInContext(source.slice(start, source.indexOf("\n}", start) + 2), context);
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
console.log("Ordered passage searches and per-passage translations passed");
