import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const source = readFileSync(new URL("../assets/bible-app.js", import.meta.url), "utf8");

function extractFunction(name) {
  const start = source.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, `Missing ${name} in bible-app.js`);
  const bodyStart = source.indexOf(") {", start) + 2;
  assert.ok(bodyStart > 1, `Could not find ${name} body in bible-app.js`);
  let depth = 0;
  for (let index = bodyStart; index < source.length; index += 1) {
    if (source[index] === "{") depth += 1;
    if (source[index] === "}") depth -= 1;
    if (depth === 0) return source.slice(start, index + 1);
  }
  throw new Error(`Could not extract ${name} from bible-app.js`);
}

const context = {};
vm.createContext(context);
vm.runInContext(`
  const state = { redLetters: false };
  const escapeHtml = (value) => String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
  ${extractFunction("groupSectionHeadings")}
  ${extractFunction("lineBreaksForVerse")}
  ${extractFunction("renderRedLetterText")}
  globalThis.group = groupSectionHeadings;
  globalThis.breaks = lineBreaksForVerse;
  globalThis.renderText = renderRedLetterText;
`, context);

const group = (headings) => [...context.group(headings)].map((items) => [...items]);
const heading = (text, level) => ({ text, level });

assert.deepEqual(
  group([
    heading("Thirty Sayings of the Wise", 1),
    heading("Saying 1", 2),
  ]),
  [
    [heading("Thirty Sayings of the Wise", 1)],
    [heading("Saying 1", 2)],
  ],
);

assert.deepEqual(
  group([
    heading("True Riches", 1),
    heading("(1 Timothy 6:17–19; James 5:1–6)", 2),
    heading("Saying 7", 2),
  ]),
  [
    [
      heading("True Riches", 1),
      heading("(1 Timothy 6:17–19; James 5:1–6)", 2),
    ],
    [heading("Saying 7", 2)],
  ],
);

assert.deepEqual(
  group([
    heading("Do Not Envy", 1),
    heading("Saying 20", 2),
  ]),
  [
    [heading("Do Not Envy", 1)],
    [heading("Saying 20", 2)],
  ],
);

assert.deepEqual(
  group([heading("Saying 21", 2)]),
  [[heading("Saying 21", 2)]],
);

assert.deepEqual(
  group([
    heading("The Beginning of Knowledge", 1),
    heading("(Proverbs 9:1–12)", 2),
  ]),
  [[
    heading("The Beginning of Knowledge", 1),
    heading("(Proverbs 9:1–12)", 2),
  ]],
);

const nirvText = "A deer longs for streams of water. God, I long for you in the same way.";
const nirvBreak = nirvText.indexOf("God,");
assert.deepEqual(
  [...context.breaks({ lineBreaks: { NIRV: [nirvBreak, nirvBreak, -1, 2.5] } }, "NIRV")],
  [nirvBreak],
);
assert.equal(
  context.renderText(nirvText, [], 0, [], [nirvBreak]),
  'A deer longs for streams of water. <br class="scripture-line-break" />God, I long for you in the same way.',
);
assert.match(
  extractFunction("mergeRemoteVersionChapter"),
  /verse\.lineBreaks\[version\] = lineBreaks/,
);
assert.match(
  extractFunction("presentation"),
  /lineBreaksForVerse\(verseOfDayItem \? currentVerse\(\) : verse, version\)/,
);

console.log("Section heading grouping tests passed");

const scope = { window: {} };
for (const file of ["headings", "BSB"]) {
  vm.runInNewContext(readFileSync(new URL(`../assets/bibles/${file}.js`, import.meta.url), "utf8"), scope);
}
const bsbHeadings = scope.window.BIGSCREEN_BIBLE_HEADINGS.versions.BSB;
const chapters = scope.window.BIGSCREEN_BIBLE_BSB.chapters;
let superscriptions = 0;
for (const [chapter, groups] of Object.entries(bsbHeadings)) {
  for (const [number, group] of Object.entries(groups)) {
    for (const heading of group) {
      assert.doesNotMatch(heading.text, /^1 /, chapter);
      if (!heading.superscription) continue;
      superscriptions++;
      assert.match(chapter, /^Psalm /);
      assert.equal(number, "1");
      assert.ok(!chapters[chapter].verses[0].text.startsWith(heading.text), chapter);
    }
  }
}
assert.equal(superscriptions, 116);
assert.equal(bsbHeadings["Psalm 22"][1][0].text, "The Psalm of the Cross");
assert.match(bsbHeadings["Psalm 22"][1][1].text, /Matthew 27:32/);
assert.match(bsbHeadings["Psalm 22"][1][2].text, /^For the choirmaster/);
assert.match(chapters["Psalm 22"].verses[0].text, /^My God, my God, why have You forsaken me\?/);
assert.equal(chapters["Psalm 22"].verses[0].strong[0][0], "My God");
assert.match(chapters["Psalm 23"].verses[0].text, /^The LORD is my shepherd/);
assert.match(chapters["Psalm 24"].verses[0].text, /^The earth is the LORD’s/);
assert.match(chapters["Zechariah 12"].verses[0].text, /^This is the burden/);
assert.equal(bsbHeadings["Zechariah 12"][1].length, 1);
console.log("BSB Psalm superscriptions and chapter openings passed");

// Exercise the bundled metadata through the shared Reader/Focus and Parallel renderers.
const merged = Object.fromEntries(Object.keys(bsbHeadings).map(key => [
  key, { verses: [{ n: 1, BSB: chapters[key].verses[0].text }] },
]));
Object.assign(context, {
  bibleSectionHeadings: { versions: { BSB: bsbHeadings } },
  window: {},
  scriptureHeadingTextMarkup: text => text,
  translationProvider: () => ({}),
  uniqueVersionVerses: verses => verses,
  versionVerseLabel: verse => verse.n,
  expandedVersionVerseNumbers: (_, numbers) => numbers,
  formatReferenceLabel: key => key + ":1",
  translationDisplayCode: code => code,
  currentChapter: () => merged[context.settings.reference],
});
vm.runInContext([
  "applySectionHeadingMetadata", "mergeSectionHeadings", "sectionHeadingsForVerse",
  "sectionHeadingsMarkup", "parallelSectionHeadingsMarkup", "getVerseText",
  "passageLines", "passageVersion", "formatCitedScripture", "formattedPassageText", "passageText",
].map(extractFunction).join("\n") + "\nglobalThis.settings = state;", context);
context.applySectionHeadingMetadata(merged);
Object.assign(context.settings, { versions: ["BSB"], passageShareFormat: "plain" });
const titles = Object.keys(bsbHeadings).filter(key => bsbHeadings[key][1]?.some(h => h.superscription));
assert.equal(titles.length, 116);
for (const key of ["Psalm 23", "Psalm 80", "Psalm 121"]) assert.ok(titles.includes(key));
for (const key of [...titles, "Psalm 1", "Genesis 1"]) {
  context.settings.reference = key;
  const verse = merged[key].verses[0];
  const headings = bsbHeadings[key][1];
  for (const enabled of [false, true]) {
    context.settings.sectionHeadings = enabled;
    const expected = headings.filter(h => enabled || h.superscription);
    if (!enabled && !titles.includes(key)) assert.equal(expected.length, 0);
    for (const markup of [
      context.sectionHeadingsMarkup(verse, "BSB"),
      context.sectionHeadingsMarkup(verse, "BSB", "scripture-heading-group-paragraph"),
      context.parallelSectionHeadingsMarkup(verse, ["BSB", "KJV"]),
    ]) {
      if (!expected.length) assert.equal(markup, "", key);
      assert.deepEqual([...markup.matchAll(/<h2 class="scripture-heading scripture-heading-level-(\d)">(.*?)<\/h2>/g)]
        .map(([, level, text]) => [Number(level), text]), Array.from(expected, h => [h.level, h.text]), key);
    }
    assert.equal(context.passageText([1]), chapters[key].verses[0].text + "\n" + key + ":1 (BSB)", key);
  }
}
console.log("BSB superscription visibility and verse copying passed");
