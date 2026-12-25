import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const source = readFileSync(new URL("../assets/bible-app.js", import.meta.url), "utf8");

function extractFunction(name) {
  const start = source.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, `Missing ${name} in bible-app.js`);
  const bodyStart = source.indexOf("{", start);
  let depth = 0;
  for (let index = bodyStart; index < source.length; index += 1) {
    if (source[index] === "{") depth += 1;
    if (source[index] === "}") depth -= 1;
    if (depth === 0) return source.slice(start, index + 1);
  }
  throw new Error(`Could not extract ${name} from bible-app.js`);
}

const definitionsStart = source.indexOf("const bookDefinitions =");
const definitionsEnd = source.indexOf("\n\nconst books", definitionsStart);
assert.notEqual(definitionsStart, -1, "Missing bookDefinitions in bible-app.js");
assert.notEqual(definitionsEnd, -1, "Could not extract bookDefinitions from bible-app.js");

const context = {};
vm.createContext(context);
vm.runInContext(`
  ${source.slice(definitionsStart, definitionsEnd)}
  const books = bookDefinitions.map(([book]) => book);
  ${extractFunction("normalizeAliasKey")}
  ${extractFunction("buildBookAliases")}
  ${source.slice(source.indexOf("const localizedBooks ="), source.indexOf("const footnoteBookPattern ="))}
  ${extractFunction("normalizeBookName")}
  const bibleData = {
    "Philippians 4": { verses: Array.from({ length: 23 }, (_, index) => ({ n: index + 1 })) },
    "Philemon 1": { verses: Array.from({ length: 25 }, (_, index) => ({ n: index + 1 })) },
    "Deuteronomy 6": { verses: Array.from({ length: 25 }, (_, index) => ({ n: index + 1 })) },
    "1 Corinthians 13": { verses: Array.from({ length: 13 }, (_, index) => ({ n: index + 1 })) },
  };
  ${extractFunction("parseVerseList")}
  ${extractFunction("normalizePassageNumbers")}
  ${extractFunction("parsePassageReference")}
  globalThis.resolveBook = normalizeBookName;
  globalThis.parsePassage = parsePassageReference;
`, context);

vm.runInContext(`
  for (const names of Object.values(localizedBooks)) {
    if (names.length !== 66 || names.some((name, i) => normalizeBookName(name) !== books[i])) throw Error("Localized book mismatch");
  }
`, context);
for (const book of ["Juan", "João", "Joao", "Jean", "Johannes", "Yohanes", "Yohana", "约翰福音", "約翰福音", "यूहन्ना", "Johanu", "Yohanna", "Иоанна"]) {
  assert.equal(context.parsePassage(book + " 3:16").key, "John 3");
}
for (const [input, expected] of [
  ["约翰福音3：16", "John 3"], ["यूहन्ना ३:१६", "John 3"], ["От Иоанна 3:16", "John 3"],
  ["Mga Awit 23:1", "Psalm 23"], ["1 Juan 3:1", "1 John 3"],
  ["5. Mose 6:4", "Deuteronomy 6"], ["Römer 8:28", "Romans 8"],
  ["Hakim-hakim 1:1", "Judges 1"], ["2 Raja-raja 2:1", "2 Kings 2"],
]) assert.equal(context.parsePassage(input).key, expected);
assert.equal(context.parsePassage("Johannes 3,16").verse, 16);
const resolveBook = context.resolveBook;
const parsePassage = context.parsePassage;

assert.equal(resolveBook("Philippians"), "Philippians");
assert.equal(resolveBook("Phil"), "Philippians");
assert.equal(resolveBook("Phi"), "Philippians");
assert.equal(resolveBook("Phile"), "Philemon");
assert.equal(resolveBook("Deuter"), "Deuteronomy");
assert.equal(resolveBook("Zephani"), "Zephaniah");
assert.equal(resolveBook("1 Corin"), "1 Corinthians");
assert.equal(resolveBook("1Corin"), "1 Corinthians");
assert.equal(resolveBook("Jo"), null);
assert.equal(resolveBook("1 C"), null);

assert.equal(parsePassage("Phi 4:13").key, "Philippians 4");
assert.equal(parsePassage("Phi 4:13").verse, 13);
assert.equal(parsePassage("Phile 1:4").key, "Philemon 1");
assert.equal(parsePassage("Deuter 6:4-5").key, "Deuteronomy 6");
assert.equal(parsePassage("Deuter 6:4-5").verses.join(","), "4,5");
assert.equal(parsePassage("1Corin 13:4").key, "1 Corinthians 13");
assert.equal(parsePassage("Jo 3:16"), null);

console.log("Book name resolution tests passed");

for (const phrase of ["Matthew 28 verse 19", "Matthew chapter 28, verse 19", "Matthew chapter twenty-eight verse nineteen"]) {
  assert.equal(parsePassage(phrase).key, "Matthew 28", phrase);
  assert.equal(parsePassage(phrase).verse, 19, phrase);
}
assert.equal(parsePassage("First Timothy").key, "1 Timothy 1");
assert.equal(parsePassage("Second Timothy chapter two verse three").key, "2 Timothy 2");
assert.equal(parsePassage("Third John 1:4").key, "3 John 1");
assert.equal(parsePassage("Psalm one hundred and nineteen verse one hundred and five").verse, 105);
assert.equal(parsePassage("Deuteronomy chapter six verses four through five and seven").verses.join(","), "4,5,7");
assert.equal(parsePassage("Matthew chapter banana verse 19"), null);

// Exercise actual parsing through shortcut/native-link startup, not just parsing alone.
vm.runInContext(extractFunction("applyPassageModeDestination"), context);
vm.runInContext(source.slice(source.indexOf("async function applyStartupExperience("), source.indexOf("function requestedVersionFromUrl(")), context);
for (const reference of ["Matthew 28:19", "Matthew 28 verse 19", "Matthew chapter 28, verse 19", "Matthew chapter twenty-eight verse nineteen", "Matthew 28", "First Timothy"]) {
  for (const mode of ["reader", "parallel"]) {
    const chapterVerses = Array.from({ length: 20 }, (_, index) => ({ n: index + 1 }));
    Object.assign(context, {
      state: { startupApplied: false },
      sharedReferenceFromUrl: () => reference,
      requestedModeFromUrl: () => mode,
      refreshModeFromSession: () => null,
      setReferenceFromString: () => true,
      sharedVersesFromUrl: () => [],
      currentChapter: () => ({ verses: chapterVerses }),
      applySharedVersionFromUrl: async () => {},
    });
    await context.applyStartupExperience();
    const expected = reference === "Matthew 28" || reference === "First Timothy" ? chapterVerses.map(v => v.n) : [19];
    assert.deepEqual(Array.from(mode === "parallel" ? context.state.selectedVerses : context.state.sharedPassage.verses), expected, `${mode}: ${reference}`);
  }
}
console.log("Spoken shortcut startup preserves verse selection; chapter links retain full chapters");

vm.runInContext(`
  ${source.slice(source.indexOf("const translations = ["), source.indexOf("const translationCodes ="))}
  ${extractFunction("escapeRegExp")}
  ${extractFunction("passageSearchInput")}
  ${extractFunction("sharedReferenceFromUrl")}
  ${extractFunction("requestedVersionFromUrl")}
  globalThis.testTranslations = translations;
`, context);
context.requestedModeFromUrl = () => "reader";
context.URLSearchParams = URLSearchParams;
context.window = { location: { search: "" } };
for (const translation of context.testTranslations) {
  for (const alias of [translation.code, translation.displayCode, translation.name].filter(Boolean)) {
    for (const phrase of [`Matthew chapter twenty-eight verse nineteen in the ${alias}`, `${alias} Matthew 28 verse 19`, `Matthew 28:19 (${alias})`]) {
      const input = context.passageSearchInput(phrase);
      assert.equal(input.version, translation.code, phrase);
      assert.equal(parsePassage(input.reference).verse, 19, phrase);
      context.window.location.search = `?${new URLSearchParams({ref: phrase, mode: "reader", nativeLink: "1"})}`;
      assert.equal(context.requestedVersionFromUrl(), translation.code, phrase);
      context.state = { startupApplied: false };
      let loadedVersion;
      context.applySharedVersionFromUrl = async () => { loadedVersion = context.requestedVersionFromUrl(); };
      await context.applyStartupExperience();
      assert.equal(loadedVersion, translation.code, phrase);
      assert.deepEqual(Array.from(context.state.sharedPassage.verses), [19], phrase);
    }
    context.window.location.search = `?${new URLSearchParams({ref: "Matthew 28:19", version: alias})}`;
    assert.equal(context.requestedVersionFromUrl(), translation.code, alias);
  }
}
for (const [alias, version] of [["N. I. V.", "NIV"], ["New American Standard Bible", "NASB2020"], ["Young’s Literal Translation", "YLT"], ["New International Readers Version", "NIRV"]]) {
  assert.equal(context.passageSearchInput(`Matthew 28 verse 19 in the ${alias}`).version, version, alias);
}
context.window.location.search = "?ref=Matthew+28+verse+19+NIV&version=KJV";
assert.equal(context.requestedVersionFromUrl(), "KJV", "Explicit version takes precedence over spoken version");
assert.equal(context.passageSearchInput("Matthew 28 verse 19 in the Unknown Bible").version, null);
console.log("All translation names and codes work through spoken shortcut startup and version URLs");

// Publisher headings mix prose, abbreviated books, continuations and verse lists.
vm.runInContext(`
  ${source.slice(source.indexOf("const footnoteBookPattern ="), source.indexOf("const bibleProviders ="))}
  ${source.slice(source.indexOf("const headingBookAliases ="), source.indexOf("function verseCopyButton("))}
  const translationLookup = { LSG: { language: "fr" }, HFA: { language: "de" } };
  const escapeHtml = value => value.replaceAll("<", "&lt;");
  globalThis.heading = scriptureHeadingTextMarkup;
`, context);
context.state.reference = "2 Thessalonians 3";
const french = "V. 1-5: cf. (Col 4:3, 4. Ro 15:30-32.) 1 Co 1:8, 9. Ja 5:7, 8.";
const links = (text, version = "LSG") => [...context.heading(text, { version }).matchAll(/data-heading-reference="([^"]+)"/g)].map(m => m[1]);
assert.deepEqual(links(french), ["2 Thessalonians 3:1-5", "Colossians 4:3, 4", "Romans 15:30-32", "1 Corinthians 1:8, 9", "James 5:7, 8"]);
assert.deepEqual(links("1 Th 2:9, 10; 4:1, 11, 12."), ["1 Thessalonians 2:9, 10", "1 Thessalonians 4:1, 11, 12"]);
assert.deepEqual(links("vgl. 1. Kor 1,8", "HFA"), ["1 Corinthians 1:8"]);
assert.deepEqual(links("(Psalm 23)", "BSB"), ["Psalm 23"]);
assert.deepEqual(links("Saying 20"), []);
assert.equal(context.heading(french, { linkReferences: false }), french);
