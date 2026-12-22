import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const read = file => readFileSync(new URL("../assets/" + file, import.meta.url), "utf8");
const app = read("bible-app.js");
const source = read("annotation-files.js").replace("return { open };",
  "return { records, scoped, exportData, restorePlan, persist };");
const state = { bookmarks: ["John 3:16", "Psalm 1:1"], notes: { "John 3:16-17": "=1+2\n<test>" },
  highlights: { "John 3:17": "yellow" }, annotationDates: { notes: { "John 3:16-17": "2026-01-01T00:00:00.000Z" } },
  wordMarks: {} };
const storage = new Map();
let fail = "", syncs = 0;
const context = vm.createContext({
  state, document: { addEventListener() {} }, Blob, TextEncoder, structuredClone,
  localStorage: {
    getItem(key) { return storage.get(key) ?? null; },
    setItem(key, value) { if (key === fail) throw Error(); storage.set(key, value); },
    removeItem(key) { storage.delete(key); }
  },
  activePassageLabel: () => "John 3:16",
  scheduleCloudSync() { syncs++; }, render() {},
  highlightColors: ["yellow"], normalizeBookName: value => ["John","Psalm"].includes(value) ? value : "",
  normalizePassageNumbers: value => value, bookDefinitions: [["John",21],["Psalm",150]],
  bibleData: { "John 3": { verses: [{n:16},{n:17}] }, "Psalm 1": { verses: [{n:1}] } }
});
for (const name of ["parsePassageReference","parseVerseList","formatReferenceLabel","normalizeHighlightColor",
  "isHighlightColor","wordMarkKey","escapeHtml"]) {
  const start = app.indexOf("function " + name + "(");
  vm.runInContext(app.slice(start, app.indexOf("\n}", start) + 2), context);
}
const api = vm.runInContext(source + "\nannotationFiles", context);
for (const kind of ["underline","circle","highlight"]) {
  const mark = { verse: JSON.stringify(["KJV","John 3","16"]), start: 1, end: 6, kind, color: "#888888", time: 12345 };
  state.wordMarks[context.wordMarkKey(mark,kind)] = mark;
}
const rows = api.records();
assert.equal(rows.length, 7);
assert.equal(api.scoped(rows,"selection").length, 5);
assert.equal(api.scoped(rows,"book").length, 6);
assert.match(api.exportData(rows,"csv"), /"'=1\+2/);
assert.match(api.exportData(rows,"md"), /KJV, characters 2–6/);
assert.match(await api.exportData(rows,"docx").text(), /&lt;test&gt;/);
const file = JSON.parse(api.exportData(rows,"json"));
assert.equal(api.restorePlan(file,false).duplicates,7);
const saved = structuredClone(state);
Object.assign(state,{ notes: {"John 3:16-17":"local"}, highlights:{}, bookmarks:[], wordMarks:{}, annotationDates:{} });
const keep = api.restorePlan(file,false);
assert.equal(keep.conflicts,1);
assert.equal(keep.next.notes["John 3:16-17"],"local");
const replace = api.restorePlan(file,true);
assert.deepEqual(JSON.parse(JSON.stringify(replace.next)),saved);
fail = "lw_word_marks";
assert.throws(() => api.persist(replace.next),/storage/);
assert.equal(storage.size,0);
assert.equal(syncs,0);
assert.equal(state.notes["John 3:16-17"],"local");
fail = "";
api.persist(replace.next);
assert.equal(syncs,1);
assert.equal(api.restorePlan(file,false).changes.length,0);
for (const row of [{ref:"John 3:99",kind:"Note",note:"bad",date:""}, {...rows.at(-1), end:-1},
  {...rows.at(-1),color:"bad"}, {...rows[0],ref:"__proto__"}]) {
  assert.throws(() => api.restorePlan({...file,rows:[row]},true),/Invalid/);
}
console.log("Annotation files, ranges, backups, conflicts, validation and rollback passed.");
