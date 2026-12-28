import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const read = file => readFileSync(new URL("../assets/" + file, import.meta.url), "utf8");
const app = read("bible-app.js");
const ctx = vm.createContext({window: {}});
vm.runInContext(app.slice(app.indexOf("const bookDefinitions"), app.indexOf("const books =")), ctx);
vm.runInContext(read("reading-plans/catalog.js"), ctx);
vm.runInContext(read("video-catalog.js"), ctx);

const { videos, isOverview, forChapter, forDay } = ctx.window.BSBVideoCatalog;
const slugs = new Set();
const used = new Set();
for (const video of videos) {
  assert.match(video.id, /^[a-z0-9-]+$/);
  assert.match(video.youtube, /^[A-Za-z0-9_-]{11}$/);
  assert.match(video.duration, /^\d+:[0-5]\d$/);
  assert.ok(video.title && video.category);
  assert.ok(!slugs.has(video.id), video.id);
  slugs.add(video.id);
}
assert.equal(new Set(videos.map(item => item.youtube)).size, 145);
for (const video of videos) {
  const matches = videos.filter(item => item.youtube === video.youtube);
  if (matches.length > 1) assert.ok(video.episode && matches.every(item => item.episode === video.episode));
}
assert.equal(forChapter("Genesis 1")[0].youtube, "GQI72THyO5I");
const definitions = vm.runInContext("bookDefinitions", ctx);
let count = 0;
for (const [book, length] of definitions) {
  for (let n = 1; n <= length; n++) {
    const ref = book + " " + n;
    const matches = forChapter(ref);
    assert.equal(matches.filter(isOverview).length, 1, ref);
    assert.ok(isOverview(matches[0]), ref);
    assert.equal(matches.length, new Set(matches).size, ref);
    for (const video of matches) used.add(video.id);
    count++;
  }
}
assert.equal(count, 1189);
assert.deepEqual(used, slugs);
assert.equal(forChapter("Genesis 11")[0].id, "genesis-1-11");
assert.equal(forChapter("Genesis 12")[0].id, "genesis-12-50");
assert.equal(forChapter("Ezra 10")[0], forChapter("Nehemiah 1")[0]);
assert.equal(forChapter("1 John 3")[0].id, "1-3-john");
assert.ok(forChapter("Matthew 5").some(video => video.id.endsWith("beatitudes")));
assert.equal(forChapter("Unknown 1").length, 0);

const plans = ctx.window.BSBPlanCatalog();
const before = JSON.stringify(plans);
for (const plan of plans) {
  const seen = new Set();
  plan.days.forEach((day, index) => {
    const expected = new Set(day.chapters.flatMap(forChapter).filter(item => !seen.has(item)));
    const actual = forDay(plan, index);
    assert.ok(actual.every(item => expected.has(item)));
    assert.equal(actual.length, new Set(actual).size);
    assert.ok(actual.filter(item => !isOverview(item)).length <= 1);
    assert.deepEqual(Array.from(actual).filter(isOverview), [...expected].filter(isOverview));
    for (const item of actual) seen.add(item);
  });
  assert.ok(seen.size > 0);
}
assert.equal(JSON.stringify(plans), before);
console.log(videos.length, "video links,", videos.filter(isOverview).length, "overviews,", count, "chapters,", plans.length, "unchanged plans.");
