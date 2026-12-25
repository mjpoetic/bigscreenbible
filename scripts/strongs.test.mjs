import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const appSource = readFileSync(new URL("../assets/bible-app.js", import.meta.url), "utf8");
const bundleSource = readFileSync(new URL("../assets/bibles/BSB.js", import.meta.url), "utf8");

function extractFunction(name) {
  const start = appSource.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, `Missing ${name} in bible-app.js`);
  const bodyStart = appSource.indexOf(") {", start) + 2;
  assert.ok(bodyStart > 1, `Could not find ${name} body in bible-app.js`);
  let depth = 0;
  for (let index = bodyStart; index < appSource.length; index += 1) {
    if (appSource[index] === "{") depth += 1;
    if (appSource[index] === "}") depth -= 1;
    if (depth === 0) return appSource.slice(start, index + 1);
  }
  throw new Error(`Could not extract ${name} from bible-app.js`);
}

const renderContext = {
  sampleStrongRefs: {},
  state: { reference: "Genesis 1" },
  escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (character) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    }[character]));
  },
  hasStrongEntry() {
    return true;
  },
  renderScriptureText(value) {
    return renderContext.escapeHtml(value);
  },
};
vm.createContext(renderContext);
vm.runInContext(`
  ${extractFunction("normalizeStrongCode")}
  ${extractFunction("normalizeStrongCodes")}
  ${extractFunction("normalizeStrongEntry")}
  ${extractFunction("getStrongEntries")}
  ${extractFunction("renderTextWithStrongNumbers")}
  ${extractFunction("isStrongWordLookupClick")}
  globalThis.entriesFor = getStrongEntries;
  globalThis.renderStrong = renderTextWithStrongNumbers;
  globalThis.isLookupClick = isStrongWordLookupClick;
`, renderContext);

const normalizedEntries = renderContext.entriesFor({
  n: 11,
  strong: {
    BSB: [
      ["seed-bearing", ["H02232", "H2233", "H2233"]],
      { word: "plants", code: "H6212" },
    ],
  },
}, "BSB");
assert.deepEqual(
  normalizedEntries.map(({ word, codes }) => ({ word, codes: [...codes] })),
  [
    { word: "seed-bearing", codes: ["H2232", "H2233"] },
    { word: "plants", codes: ["H6212"] },
  ],
);

const rendered = renderContext.renderStrong(
  "seed-bearing plants",
  normalizedEntries,
);
assert.match(rendered, /data-strong="H2232"/);
assert.match(rendered, /data-strong-codes="H2232,H2233"/);
assert.match(rendered, />seed-bearing<\/span> <span[^>]+>plants<\/span>/);
assert.doesNotMatch(rendered, /<button|tabindex/);

const taggedClick = { target: { closest: () => ({}) }, detail: 1, altKey: false };
assert.equal(renderContext.isLookupClick(taggedClick), false);
assert.equal(renderContext.isLookupClick({ ...taggedClick, altKey: true }), true);
assert.equal(renderContext.isLookupClick({ ...taggedClick, altKey: true, detail: 0 }), false);
assert.equal(renderContext.isLookupClick({ ...taggedClick, altKey: true, target: { closest: () => null } }), false);

const bundleContext = { window: {} };
vm.createContext(bundleContext);
vm.runInContext(bundleSource, bundleContext);
const bible = bundleContext.window.BIGSCREEN_BIBLE_BSB;
assert.equal(bible.strongSource, "https://bereanbible.com/bsb_tables.tsv");
assert.equal(bible.strongSourceFormat, "Official BSB Translation Tables TSV");

for (const [chapter, number, text, phrase, code] of [
  ["Genesis 2", 14, /river is the Tigris;/, "is the Tigris", "H2313"],
  ["Matthew 8", 15, /began to serve Him\.$/, "Him", "G846"],
]) {
  const verse = bible.chapters[chapter].verses.find(({ n }) => n === number);
  assert.match(verse.text, text);
  assert.deepEqual(Array.from(verse.strong.find(([word]) => word === phrase)), [phrase, code]);
}

let taggedVerses = 0;
let entryCount = 0;
let multiCodeEntries = 0;
Object.entries(bible.chapters).forEach(([chapterKey, chapter]) => {
  chapter.verses.forEach((verse) => {
    if (!Array.isArray(verse.strong)) return;
    taggedVerses += 1;
    let cursor = 0;
    verse.strong.forEach(([phrase, rawCodes]) => {
      assert.ok(phrase, `${chapterKey}:${verse.n} has an empty Strong's phrase`);
      const index = verse.text.indexOf(phrase, cursor);
      assert.notEqual(
        index,
        -1,
        `${chapterKey}:${verse.n} cannot find Strong's phrase after offset ${cursor}: ${phrase}`,
      );
      cursor = index + phrase.length;
      const codes = Array.isArray(rawCodes) ? rawCodes : [rawCodes];
      assert.ok(codes.length, `${chapterKey}:${verse.n} ${phrase} has no Strong's code`);
      assert.equal(new Set(codes).size, codes.length, `${chapterKey}:${verse.n} ${phrase} repeats a Strong's code`);
      codes.forEach((code) => {
        assert.match(code, /^[HG]\d+$/, `${chapterKey}:${verse.n} ${phrase} has invalid code ${code}`);
      });
      entryCount += 1;
      if (codes.length > 1) multiCodeEntries += 1;
    });
  });
});

assert.ok(taggedVerses >= 31_085, `Expected broad BSB verse coverage, received ${taggedVerses}`);
assert.ok(entryCount >= 380_000, `Expected broad BSB phrase coverage, received ${entryCount}`);
assert.ok(multiCodeEntries >= 19_000, `Expected multi-number phrase coverage, received ${multiCodeEntries}`);

function verse(chapterKey, number) {
  return bible.chapters[chapterKey].verses.find(({ n }) => n === number);
}

function codesFor(chapterKey, number, phrase) {
  const entry = verse(chapterKey, number).strong.find(([word]) => word === phrase);
  assert.ok(entry, `Missing ${chapterKey}:${number} ${phrase}`);
  return Array.isArray(entry[1]) ? [...entry[1]] : [entry[1]];
}

assert.deepEqual(codesFor("Genesis 1", 1, "God"), ["H430"]);
assert.deepEqual(codesFor("Genesis 1", 1, "the heavens"), ["H8064"]);
assert.deepEqual(codesFor("Genesis 1", 11, "seed-bearing"), ["H2232", "H2233"]);
assert.deepEqual(codesFor("Genesis 2", 11, "of Havilah"), ["H2341"]);
assert.deepEqual(codesFor("Daniel 1", 7, "Abednego"), ["H5664"]);
assert.deepEqual(codesFor("Song of Songs 1", 1, "Solomon’s"), ["H8010"]);
assert.ok(
  !verse("Genesis 1", 1).strong.some(([phrase, rawCodes]) =>
    phrase === "God" && (Array.isArray(rawCodes) ? rawCodes : [rawCodes]).includes("H8064")
  ),
  "Genesis 1:1 must not map God to the Hebrew word for heavens",
);

console.log("Strong's metadata and rendering tests passed");

const searchContext = {
  strongLexicon: {
    G26: { lemma: "ἀγάπη", translit: "agápē", strongs_def: "love, affection", kjv_def: "charity, love" },
    H430: { lemma: "אֱלֹהִים", xlit: "ʼĕlôhîym", strongs_def: "God; gods", kjv_def: "God" },
    G99: { lemma: "example", strongs_def: "beloved" },
    G100: { lemma: "another", strongs_def: "an example of love" },
  },
  strongs: { H1: ["אָב", "father"] },
  state: { searchResults: [], searchPending: false },
  strongLexiconStatus: "ready",
};
vm.createContext(searchContext);
vm.runInContext([
  "normalizeStrongCode", "cleanStrongCopy", "formatOpenScripturesStrongEntry", "strongEntry",
  "normalizeStrongCodes", "normalizeStrongEntry", "strongSearchCode", "findStrongVerses", "strongVerseResultsMarkup",
  "normalizeStrongSearchText", "searchStrongLexicon", "escapeHtml", "strongLookupCard", "strongSearchResultsMarkup",
].map((name) => {
  const start = appSource.indexOf(`function ${name}(`);
  return appSource.slice(start, appSource.indexOf("\n}\n", start) + 2);
}).join("\n"), searchContext);
const codes = (query) => [...searchContext.searchStrongLexicon(query)].map((entry) => entry.code);
assert.deepEqual(codes("love"), ["G26", "G100"]);
assert.deepEqual(codes("love affection"), ["G26"]);
assert.deepEqual(codes("agape"), ["G26"]);
assert.deepEqual(codes("αγαπη"), ["G26"]);
assert.deepEqual(codes("אלהים"), ["H430"]);
assert.deepEqual(codes("G00026"), ["G26"]);
assert.deepEqual(codes("Strong’s H 0430"), ["H430"]);
assert.deepEqual(codes("father"), ["H1"]);
assert.deepEqual(codes("G999999"), []);
assert.deepEqual(codes(" !!! "), []);
assert.match(searchContext.strongSearchResultsMarkup("<missing>"), /&lt;missing&gt;/);
searchContext.strongLexiconStatus = "partial";
assert.match(searchContext.strongSearchResultsMarkup("missing"), /available entries only/);
searchContext.state.searchPending = true;
assert.match(searchContext.strongSearchResultsMarkup("love"), /Searching Strong’s/);
console.log("Strong's word, transliteration, original-language, and number search tests passed");

let finishLexiconLoad;
Object.assign(searchContext, {
  searchSourceCodes: ["scripture", "notes", "strongs"], searchRequestId: 0,
  loadedVersionData: new Map([["BSB", bible]]),
  loadBibleVersion: async () => {},
  localStorage: { setItem() {} },
  normalizedSearchScope: (value) => value || "chapter",
  normalizedSearchChapter: (value) => value,
  clearInlineChapterSearchState() {}, render() {}, renderPreservingReaderScroll() {}, resetFocusToolSurfaces() {},
  rememberSearch() {},
  loadStrongLexicon: () => new Promise((resolve) => { finishLexiconLoad = resolve; }),
  ensureAllSearchVersionsLoaded() { throw new Error("Strong's search must not load Bible versions"); },
  runInlineChapterSearch() { throw new Error("Strong's search must bypass chapter highlighting"); },
});
for (const name of ["normalizedSearchSource", "noteSearchAvailable", "openSearchResults", "runPhraseSearch"]) {
  const start = appSource.indexOf(`${name === "runPhraseSearch" ? "async " : ""}function ${name}(`);
  vm.runInContext(appSource.slice(start, appSource.indexOf("\n}\n", start) + 2), searchContext);
}
Object.assign(searchContext.state, { searchSource: "strongs", searchScope: "chapter", reference: "John 3", mode: "reader" });
let pendingSearch = searchContext.runPhraseSearch("agape");
assert.equal(searchContext.state.searchPending, true);
finishLexiconLoad();
await pendingSearch;
assert.equal(searchContext.state.searchResultsSource, "strongs");
assert.equal(searchContext.state.searchResults[0].code, "G26");
assert.equal(searchContext.state.searchPending, false);
pendingSearch = searchContext.runPhraseSearch("father");
searchContext.searchRequestId += 1;
searchContext.state.searchResults = [{ code: "newer-result" }];
finishLexiconLoad();
await pendingSearch;
assert.equal(searchContext.state.searchResults[0].code, "newer-result");
searchContext.state.mode = "big";
pendingSearch = searchContext.runPhraseSearch("H430", { presentationResults: true });
finishLexiconLoad();
await pendingSearch;
assert.equal(searchContext.state.mode, "big");
assert.equal(searchContext.state.presentationSearchResultsOpen, true);
assert.equal(searchContext.state.searchResults[0].code, "H430");
console.log("Strong's search routing and stale-request tests passed");

const godVerses = searchContext.findStrongVerses("H00430", bible.chapters);
assert.ok(godVerses.some(({ ref }) => ref === "Genesis 1:1"));
assert.equal(new Set(godVerses.map(({ ref }) => ref)).size, godVerses.length);
assert.ok(!searchContext.findStrongVerses("H43", { "Genesis 1": { verses: [verse("Genesis 1", 1)] } }).length);
assert.ok(searchContext.findStrongVerses("H2233", bible.chapters).some(({ ref }) => ref === "Genesis 1:11"));
const loveVerses = searchContext.findStrongVerses("G26", bible.chapters);
assert.ok(loveVerses.some(({ ref }) => ref === "1 Corinthians 13:4"));
assert.ok(!loveVerses.some(({ ref }) => ref === "John 3:16"), "G25 in John 3:16 must not match G26 merely because both mean love");
assert.ok(searchContext.state.strongVerseResults.some(({ ref }) => ref === "Genesis 1:1"));
searchContext.state.strongVerseLimit = 50;
let verseMarkup = searchContext.strongVerseResultsMarkup("H430");
assert.equal((verseMarkup.match(/data-search-result=/g) || []).length, 50);
assert.match(verseMarkup, /data-goto="Genesis 1:1"/);
assert.match(verseMarkup, /data-strong-verses-more/);
searchContext.state.strongVerseLimit = 100;
assert.equal((searchContext.strongVerseResultsMarkup("H430").match(/data-search-result=/g) || []).length, 100);
searchContext.state.strongVerseResults = null;
assert.match(searchContext.strongVerseResultsMarkup("H430"), /could not load/);
searchContext.state.strongVerseResults = [];
assert.match(searchContext.strongVerseResultsMarkup("G999999"), /No verses/);
console.log("Strong's connected verse precision, navigation, pagination, and missing-data tests passed");

searchContext.window = {};
vm.runInContext(readFileSync(new URL("../assets/search-query.js", import.meta.url), "utf8"), searchContext);
searchContext.parseReference = (text) => /^John 3:16$/i.test(text);
for (const name of ["strongSearchShortcutMarkup", "openStrongSearchShortcut", "returnToBibleSearchResults", "searchResultsMarkup"]) {
  const start = appSource.indexOf(`function ${name}(`);
  vm.runInContext(appSource.slice(start, appSource.indexOf("\n}\n", start) + 2), searchContext);
}
for (const query of ["love", "love one another", "agape", "ἀγάπη", "אלהים"]) {
  assert.match(searchContext.strongSearchShortcutMarkup(query), /data-strong-search-shortcut/);
}
assert.match(searchContext.strongSearchShortcutMarkup("G00026"), /View G26 in Strong’s/);
for (const query of ["", "!!!", "John 3:16", "Who is Jesus", "What is love?", "Can God forgive", "these are more than four words"]) {
  assert.equal(searchContext.strongSearchShortcutMarkup(query), "", query);
}
assert.match(searchContext.strongSearchShortcutMarkup("<love>"), /&lt;love&gt;/);
let routedSearch;
searchContext.runPhraseSearch = (query, options) => { routedSearch = { query, options }; };
Object.assign(searchContext.state, {
  searchResultsQuery: "love", searchResultsScope: "nt", searchResultsChapter: "John 3", mode: "reader", focusMode: true,
});
searchContext.openStrongSearchShortcut();
assert.equal(routedSearch.query, "love");
assert.equal(routedSearch.options.source, "strongs");
assert.equal(routedSearch.options.preserveStrongReturn, true);
assert.equal(routedSearch.options.focusResults, true);
searchContext.state.searchResultsQuery = "G26";
searchContext.returnToBibleSearchResults();
assert.equal(routedSearch.query, "love");
assert.equal(routedSearch.options.source, "scripture");
assert.equal(routedSearch.options.scope, "nt");
assert.equal(routedSearch.options.chapter, "John 3");
searchContext.searchScopeLabel = () => "New Testament";
searchContext.searchGuidanceMarkup = () => "";
searchContext.referenceMatchesSearchScope = () => true;
Object.assign(searchContext.state, { searchResultsQuery: "love", searchResultsSource: "scripture", searchResults: [], searchPending: false });
searchContext.icons = { book: "", layers: "" };
searchContext.activeSearchSourceLabel = () => "All Bible";
vm.runInContext(extractFunction("searchScopeControls"), searchContext);
assert.match(searchContext.searchScopeControls(), /data-strong-search-shortcut.*Word Study/);
assert.doesNotMatch(searchContext.searchScopeControls(), /data-open-search-history/);
assert.doesNotMatch(searchContext.searchResultsMarkup(), /data-strong-search-shortcut/);
assert.match(searchContext.searchResultsMarkup(), /No matches found/);
searchContext.state.searchResultsSource = "strongs";
assert.match(searchContext.searchResultsMarkup(), /Back to Bible results/);
console.log("Strong's discovery shortcut, query filtering, and return-navigation tests passed");

const linkedCard = searchContext.strongLookupCard({ code: 'H3478', lemma: 'יִשְׂרָאֵל', source: 'Test' }, 'O Israel · ', true);
assert.match(linkedCard, /data-strong-popup-verses="H3478"/);
assert.match(linkedCard, /aria-label="Find verses for Strong’s H3478"/);
assert.match(linkedCard, />H3478<\/button>/);
assert.doesNotMatch(searchContext.strongLookupCard({ code: 'G26', lemma: 'love' }, ''), /data-strong-popup-verses/);

renderContext.loadedVersionData = new Map([["BSB", bible]]);
vm.runInContext(`
  ${extractFunction("originalLanguagesMarkup")}
  globalThis.originalLanguages = originalLanguagesMarkup;
`, renderContext);

const originalLanguages = renderContext.originalLanguages("Genesis 1", [1, 2]);
assert.match(originalLanguages, /Berean Standard Bible \(BSB\)/);
assert.match(originalLanguages, /Genesis 1:1/);
assert.match(originalLanguages, /Genesis 1:2/);
assert.match(originalLanguages, /<summary><span>the heavens<\/span><span class="strong-meta">H8064<\/span>/);
assert.match(renderContext.originalLanguages("Genesis 1", [99]), /No BSB word links/);

for (const code of ["WEB", "ASV"]) {
  const source = readFileSync(new URL(`../assets/bibles/${code}.js`, import.meta.url), "utf8");
  vm.runInContext(source, bundleContext);
  const audited = bundleContext.window[`BIGSCREEN_BIBLE_${code}`];
  const verse = audited.chapters["Genesis 1"].verses[0];
  assert.equal(verse.strong.find(([, id]) => id === "H8064")?.[0], "the heavens");
  assert.equal(verse.strong.find(([, id]) => id === "H430")?.[0], "God");
  assert.equal(verse.strong.find(([, id]) => id === "H776")?.[0], "the earth");
  for (const { verses } of Object.values(audited.chapters)) {
    for (const { text, strong = [] } of verses) {
      let cursor = 0;
      for (const [phrase, , offset] of strong) {
        assert.ok(Number.isInteger(offset) && offset >= cursor && text.startsWith(phrase, offset));
        cursor = offset + phrase.length;
      }
    }
  }
}
const offsetEntries = renderContext.entriesFor({ n: 1, strong: { WEB: [["God", "H430", 8]] } }, "WEB");
assert.match(renderContext.renderStrong("God and God", offsetEntries), /^God and <span[^>]+>God<\/span>$/);
console.log("Original Languages and audited Strong’s text offsets passed");
