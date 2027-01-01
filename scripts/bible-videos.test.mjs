import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const read = file => readFileSync(new URL("../assets/" + file, import.meta.url), "utf8");
const app = read("bible-app.js");
const ctx = vm.createContext({window: {}});
vm.runInContext(app.slice(app.indexOf("const bookDefinitions"), app.indexOf("const books =")), ctx);
vm.runInContext(read("reading-plans/catalog.js"), ctx);
vm.runInContext(read("video-catalog.js"), ctx);

const { videos, providerFor, thumbnailUrl, isOverview, forChapter, forDay } = ctx.window.BSBVideoCatalog;
const slugs = new Set();
const used = new Set();
for (const video of videos) {
  assert.match(video.id, /^[a-z0-9-]+$/);
  assert.match(video.youtube, /^[A-Za-z0-9_-]{11}$/);
  assert.match(video.duration, /^\d+:[0-5]\d$/);
  assert.ok(video.title && video.category && video.provider);
  const provider = providerFor(video);
  assert.equal(provider.id, video.provider);
  const pageUrl = provider.pageUrl(video);
  assert.match(pageUrl, /^https:\/\//, video.id);
  assert.ok(!pageUrl.includes("undefined"), pageUrl);
  assert.equal(thumbnailUrl(video), `https://i.ytimg.com/vi/${video.youtube}/mqdefault.jpg`);
  assert.ok(!slugs.has(video.id), video.id);
  slugs.add(video.id);
}
assert.equal(videos.length, 345);
assert.equal(new Set(videos.map(item => item.youtube)).size, 345);
assert.equal(videos.flatMap(v => Object.keys(v.formerStudies || {})).length, 10);
assert.equal(videos.find(v => v.youtube === "rkqsQpck8YU").duration, "6:07");
assert.ok(forChapter("2 Kings 25").some(v => v.youtube === "w10qjwNOUes"));
assert.ok(forChapter("Psalm 2").some(v => v.youtube === "AutIC8HIdI0"));
const remix = videos.find(v => v.youtube === "5UkAKeshVZw");
assert.equal(providerFor(remix).pageUrl(remix), "https://www.youtube.com/@StreetlightsBible");
assert.equal(videos.find(item => item.id === "gospel-acts-1").youtube, "JQhkWmFJKnA");
assert.equal(videos.find(item => item.id === "generosity").youtube, "62CliEkRCso");
assert.equal(videos.find(item => item.id === "matthew-5-3-16-beatitudes").youtube, "W9fR7sHw9Y8");
assert.equal(videos.find(item => item.id === "matthew-5-17-20-righteousness-and-jesus-bible").youtube, "Bpk-sI4MY58");
assert.equal(videos.find(item => item.id === "matthew-6-9-13-prayer-jesus").youtube, "n_vEB11XKSE");
assert.equal(videos.find(item => item.id === "chaos-dragon").duration, "6:36");
assert.equal(videos.find(item => item.id === "holy-spirit").duration, "7:33");
assert.equal(videos.find(item => item.id === "looking-back-on-the-10-commandments").youtube, "O1nDieIu8Xc");
assert.equal(videos.filter(item => item.category === "Streetlights Remix").length, 62);
assert.ok(videos.filter(item => item.category === "Streetlights Remix").every(item => item.coCreator?.name === "STREETLIGHTS"));
assert.equal(providerFor(videos.find(item => item.id === "how-to-read-the-bible-overview")).pageUrl(videos.find(item => item.id === "how-to-read-the-bible-overview")), "https://www.youtube.com/playlist?list=PLH0Szn1yYNedn4FbBMMtOlGN-BPLQ54IH");
assert.equal(providerFor(videos.find(item => item.id === "matthew-5-9-12-peacemaking")).pageUrl(videos.find(item => item.id === "matthew-5-9-12-peacemaking")), "https://www.youtube.com/@bibleproject");
assert.equal(forChapter("Genesis 1")[0].youtube, "GQI72THyO5I");
assert.ok(forChapter("Genesis 1").some(item => item.id === "sg-genesis" && item.youtube === "zIJBhEAIzj4"));
const revSg = forChapter("Revelation 1").find(item => item.id === "sg-revelation");
assert.ok(revSg);
assert.equal(revSg.youtube, "yb8IBvdFC2Y");
assert.equal(providerFor(revSg).pageUrl(revSg), "https://www.spokengospel.com/books/revelation");
const cor1Sg = forChapter("1 Corinthians 1").find(item => item.id === "sg-1-corinthians");
assert.equal(providerFor(cor1Sg).pageUrl(cor1Sg), "https://www.spokengospel.com/books/1corinthians");
const definitions = vm.runInContext("bookDefinitions", ctx);
let count = 0;
for (const [book, length] of definitions) {
  for (let n = 1; n <= length; n++) {
    const ref = book + " " + n;
    const matches = forChapter(ref);
    const overviews = matches.filter(isOverview);
    assert.equal(overviews.length, 2, ref);
    assert.deepEqual(new Set(overviews.map(item => item.provider)), new Set(["bibleproject", "spokengospel"]), ref);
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
