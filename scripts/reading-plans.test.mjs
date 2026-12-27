import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync, readdirSync } from "node:fs";

const read = name => readFileSync(new URL("../assets/" + name, import.meta.url), "utf8");
const app = read("bible-app.js");
const data = new Map();
const ctx = vm.createContext({
  window: { addEventListener() {} }, document: { querySelector: () => null }, icons: {},
  state: { mode: "plans" }, accountDataOwner: () => "guest",
  localStorage: { getItem: key => data.get(key), setItem: (key, value) => data.set(key, value), removeItem: key => data.delete(key) },
  scheduleCloudSync() {}, showToast() {}, renderPreservingReaderScroll() {},
});
vm.runInContext(app.slice(app.indexOf("const bookDefinitions"), app.indexOf("const books =")), ctx);
vm.runInContext(app.slice(app.indexOf("function localDateKey("), app.indexOf("function nativeWidgetBackground(")), ctx);
for (const file of ["bibles/index.js", "audio-chapters.js", "reading-plans/catalog.js", "reading-plans/progress.js",
  "reading-plans/guides.js", "reading-plans/journal.js", "reading-plans/journal-view.js", "reading-plans/view.js"]) {
  vm.runInContext(read(file), ctx);
}
const catalog = ctx.window.BSBPlanCatalog();
const plans = ctx.window.BSBReadingPlans;
const view = ctx.window.BSBPlansView;
const find = id => catalog.find(plan => plan.id === id);
const refs = id => Array.from(find(id).days).flatMap(day => [...day.chapters]);
const chapters = Array.from(ctx.window.BIGSCREEN_BIBLE_INDEX.books).flatMap(({ name, chapters }) =>
  Array.from({ length: chapters }, (_, i) => name + " " + (i + 1)));
const available = new Set(chapters);
const guides = new Map();
const journal = ctx.window.BSBPlanJournal;
const home = view.view();
assert.equal(catalog.length, 15);
assert.equal(new Set(catalog.map(plan => plan.art)).size, catalog.length);
assert.equal(new Set(catalog.map(plan => plan.id)).size, catalog.length);
for (const plan of catalog) {
  assert.ok(home.includes('data-id="' + plan.id + '"'), plan.id);
  assert.ok(plan.days.every(day => day.chapters.length > 0));
  const keys = refs(plan.id);
  assert.equal(new Set(keys).size, keys.length, "Chapter completion must be unambiguous within " + plan.id);
  for (const ref of keys) {
    assert.ok(available.has(ref), ref);
    assert.ok(ctx.window.bibleAudioFiles[ref], ref);
    const guide = ctx.window.BSBPlanGuide(plan.id, ref);
    assert.ok(available.has(guide.chapter), ref);
    assert.match(guide.question, /\?/);
    assert.ok(guide.prayer.length > 15);
    assert.ok(Number.isInteger(guide.from) && guide.from > 0 && (guide.to ?? guide.from) >= guide.from);
    if (!["whole-bible","chronological"].includes(plan.id)) assert.equal(guide.chapter, ref);
    guides.set(guide.chapter + ":" + guide.from + "-" + (guide.to ?? guide.from), guide);
  }
  for (const [index, day] of plan.days.entries()) {
    for (const [slot, ref] of day.chapters.entries()) {
      const key = journal.keyFor(plan, 123, index, slot);
      assert.equal(journal.context(key).ref, ref);
    }
  }
}
assert.match(home, /data-id="journal"/);
assert.notEqual(ctx.window.BSBPlanGuide("life", "John 4").question, ctx.window.BSBPlanGuide("meet-jesus", "John 4").question);
assert.equal(chapters.length, 1189);
assert.deepEqual(refs("whole-bible"), chapters);
const timeline = refs("chronological");
assert.deepEqual([...timeline].sort(), [...chapters].sort());
for (const [before, companion, after] of [["Genesis 11","Job 1","Genesis 12"],["2 Samuel 12","Psalm 51","2 Samuel 13"],
  ["2 Kings 17","Isaiah 1","2 Kings 18"],["Mark 15","Luke 23","Matthew 28"],["Acts 18","1 Thessalonians 1","Acts 19"]]) {
  assert.ok(timeline.indexOf(before) < timeline.indexOf(companion) && timeline.indexOf(companion) < timeline.indexOf(after));
}
assert.deepEqual(refs("new-testament"), chapters.slice(chapters.indexOf("Matthew 1")));
assert.deepEqual(refs("gospels"), chapters.slice(chapters.indexOf("Matthew 1"), chapters.indexOf("Acts 1")));
for (const [id, length, min, max] of [["chronological", 365, 3, 4], ["whole-bible", 365, 3, 4], ["new-testament", 90, 2, 3],
  ["gospels", 60, 1, 2], ["psalms", 150, 1, 1], ["wisdom", 31, 1, 1]]) {
  assert.equal(find(id).days.length, length);
  assert.ok(find(id).days.every(day => day.chapters.length >= min && day.chapters.length <= max));
}
console.log("All 15 plans are discoverable. Chapter keys, narration catalog and complete book sequences verified.");

// Run the actual loader so the BBE's plural psalm keys use the Reader's normalization.
ctx.isRemoteTranslation = () => false;
ctx.loadedVersionData = new Map();
ctx.loadingVersions = new Set();
ctx.loadBibleBundleScript = code => {
  const bundle = read("bibles/" + code + ".js");
  ctx.window["BIGSCREEN_BIBLE_" + code] = JSON.parse(bundle.slice(bundle.indexOf("{"), bundle.lastIndexOf("}") + 1));
};
vm.runInContext(app.slice(app.indexOf("async function loadBibleVersion("), app.indexOf("function loadBibleVersionInline(")), ctx);
const bundles = readdirSync(new URL("../assets/bibles/", import.meta.url)).filter(file => /^[A-Z]+\.js$/.test(file));
assert.ok(bundles.includes("BSB.js") && bundles.includes("BBE.js"));
const missing = [];
for (const file of bundles) {
  const code = file.slice(0, -3);
  await ctx.loadBibleVersion(code);
  const loaded = ctx.loadedVersionData.get(code);
  for (const key of chapters) assert.ok(loaded.chapters[key]?.verses?.length, code + " " + key);
  for (const { chapter, from, to = from } of guides.values()) {
    for (let n = from; n <= to; n++) {
      if (!loaded.chapters[chapter].verses.some(v => v.n === n && v.text?.trim())) missing.push(code + " " + chapter + ":" + n);
    }
  }
  ctx.loadedVersionData.clear();
  delete ctx.window["BIGSCREEN_BIBLE_" + code];
}
console.log("All 1,189 plan chapters are available in each of the " + bundles.length + " bundled translations.");
assert.deepEqual(missing.filter(key => key.startsWith("BSB ")), [], "Every guided passage must have text in the fallback Bible");
console.log(guides.size + " guided passages checked in all bundles. Verses requiring fallback:", missing);

const plan = find("whole-bible");
const start = "2028-02-28";
const change = (record, action, value, day = start, clock = 100) => plans.change(plan, record, action, value, day, clock);
let record = change(null, "start", start);
assert.equal(change(null, "start", "2027-02-29"), null);
assert.equal(change(null, "start", "invalid"), null);
assert.equal(plans.status(plan, record, "2028-02-27").future, true);
assert.equal(change(record, "read", "Genesis 1", "2028-02-27"), null);
record = change(record, "read", "Genesis 1");
record = change(record, "read", "Genesis 3");
assert.equal(plans.status(plan, record, start).next.ref, "Genesis 2");
assert.equal(plans.status(plan, record, start).daysDone, 0);
record = change(record, "read", "Genesis 2");
assert.equal(plans.status(plan, record, "2028-02-29").daysDone, 1);
assert.equal(plans.status(plan, record, "2028-02-29").behind, false);
assert.equal(plans.status(plan, record, "2028-03-01").behind, true);
record = change(record, "today", "", "2028-03-10");
assert.equal(record.start, "2028-03-09");
record = change(record, "pause", "", "2028-03-10");
assert.equal(plans.status(plan, record, "2028-03-15").dayIndex, 1);
assert.equal(change(record, "read", "Genesis 4", "2028-03-15"), null);
record = change(record, "resume", "", "2028-03-15");
assert.equal(record.start, "2028-03-14");
assert.equal(plans.status(plan, record, "2028-03-15").next.ref, "Genesis 4");
assert.equal(plans.status(plan, record, "2028-03-15").behind, false);
console.log("Start dates, partial days, leap day, catch-up and pause/resume passed.");

const small = find("meet-jesus");
const key = small.id;
assert.ok(plans.save(small, undefined, "start", "2020-01-01"));
const run = plans.capture()[key].run;
assert.match(view.view(), /Continue reading/);
for (const ref of refs(key)) assert.ok(plans.save(small, run, "read", ref));
assert.equal(plans.status(small, plans.capture()[key]).complete, true);
const complete = plans.capture();
assert.ok(plans.save(small, run, "undo", "Luke 5"));
plans.receive(complete);
assert.equal(plans.status(small, plans.capture()[key]).next.ref, "Luke 5");
assert.ok(plans.save(small, run, "start", "2020-01-01"));
plans.receive(complete);
assert.equal(plans.status(small, plans.capture()[key]).done, 0);
assert.equal(plans.save(small, run, "read", "Luke 5"), false, "Stale reader cannot modify a new run");
assert.ok(plans.save(small, plans.capture()[key].run, "remove"));
plans.receive(complete);
assert.equal(plans.status(small, plans.capture()[key]), null);
assert.deepEqual(Object.keys(plans.merge({ bogus: {}, [key]: { run: 1, start: "<script>" } })), []);
plans.apply({});
assert.equal(Object.keys(plans.capture()).length, 0);
ctx.state.mode = "reader";
ctx.state.reference = "Luke 5";
view.restore({ id: key, index: 0, ref: "Luke 5", owner: "guest" });
assert.match(view.readerBars().top, /Day 1 of 7/);
assert.doesNotMatch(view.readerBars().bottom, /Mark as read/);
assert.doesNotMatch(view.readerBars().bottom, /data-plan="reflect"/);
assert.ok(plans.save(small, undefined, "start", "2020-01-01"));
view.restore({ id: key, run: plans.capture()[key].run, index: 0, ref: "Luke 5", owner: "guest" });
assert.match(view.readerBars().bottom, /data-plan="reflect"/);
ctx.state.reference = "Luke 6";
assert.equal(view.readerBars(), null);
ctx.state.reference = "Luke 5";
assert.equal(view.readerBars(), null);
console.log("Completion, undo, restart, removal, preview and normal navigation passed.");
