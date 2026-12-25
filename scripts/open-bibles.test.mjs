import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const read = name => readFileSync(new URL("../assets/" + name, import.meta.url), "utf8");
const app = read("bible-app.js");
const context = vm.createContext({ window: {}, navigator: { onLine: false }, state: { versions: ["BSB"] } });
const run = script => vm.runInContext(script, context);
run(read("bibles/index.js"));
run(app.slice(app.indexOf("const bibleProviders ="), app.indexOf("function translationOptionDetailsMarkup")));
const index = context.window.BIGSCREEN_BIBLE_INDEX;
const keys = Array.from(index.books).flatMap(({ name, chapters }) =>
  Array.from({ length: chapters }, (_, n) => name + " " + (n + 1)));
const credits = read("bibles/credits.html");
const cases = {
  NEN: ["sw-KE", "Mungu"], CUVS: ["zh-CN", "爱世人"], CUVT: ["zh-TW", "愛世人"],
  IRVHI: ["hi-IN", "परमेश्वर"], BMYO: ["yo-NG", "Ọlọ́run"], SRK: ["ha-NG", "Allah"],
  RUSV: ["ru-RU", "Бог"],
};
for (const [code, [locale, sample]] of Object.entries(cases)) {
  context.navigator.language = locale;
  assert.equal(run("initialBibleVersions()[0]"), code);
  assert.equal(run(`isBundledTranslation("${code}")`), true);
  run(read("bibles/" + code + ".js"));
  const data = context.window["BIGSCREEN_BIBLE_" + code];
  assert.equal(data.name, run(`translationLookup.${code}.name`));
  assert.ok(credits.includes('id="' + code + '"'));
  assert.deepEqual(Object.keys(data.chapters), keys, code);
  let positions = 0;
  for (const key of keys) {
    const rows = data.chapters[key].verses;
    assert.ok(rows.length, code + key);
    let last = 0;
    for (const { n, text, range } of rows) {
      assert.ok(n > last && text.trim() && !text.includes("�"), code + key + n);
      if (range) {
        assert.ok(range.start <= n && n <= range.end);
        assert.equal(rows.find(row => row.n === range.start)?.text, text);
      }
      last = n;
      positions++;
    }
  }
  assert.equal(positions, index.versions[code].verses);
  assert.ok(positions > 31000);
  assert.ok(data.chapters["John 3"].verses.find(v => v.n === 16).text.includes(sample), code);
}
const russian = context.window.BIGSCREEN_BIBLE_RUSV.chapters;
assert.match(russian["Psalm 23"].verses[0].text, /Пастырь мой/);
assert.match(russian["Psalm 119"].verses.at(-1).text, /овца/);
assert.match(russian["Isaiah 64"].verses[0].text, /расторг небеса/);
assert.equal(context.window.BIGSCREEN_BIBLE_CUVS.chapters["Genesis 24"].verses[28].range.end, 30);
console.log("Verified all chapters, ranges and offline locale defaults for seven open editions");
