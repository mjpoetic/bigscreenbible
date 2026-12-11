import { readFileSync, writeFileSync } from "node:fs";

const loadBible = (code) => {
  const path = new URL(`../assets/bibles/${code}.js`, import.meta.url);
  const prefix = `window.BIGSCREEN_BIBLE_${code}=`;
  const source = readFileSync(path, "utf8").trim();
  if (!source.startsWith(prefix)) throw new Error(`Unexpected bundle format for ${code}`);
  return { path, prefix, data: JSON.parse(source.slice(prefix.length).replace(/;$/, "")) };
};
const tokens = (text) => Array.from(text.matchAll(/[\p{L}\p{N}]+(?:[’'][\p{L}\p{N}]+)*/gu),
  (match) => ({ word: match[0].toLowerCase().replaceAll("’", "'"), start: match.index, end: match.index + match[0].length }));
const tokenKey = (words) => words.map(({ word }) => word).join(" ");
const codesFor = (value) => (Array.isArray(value) ? value : [value]).map((code) => code.replace(/^([HG])0+(?=\d)/, "$1"));
const verseIndex = (data) => new Map(Object.entries(data.chapters).flatMap(([chapter, { verses }]) =>
  verses.map((verse) => [`${chapter}:${verse.n}`, verse])));

function sourceSpans(verse) {
  let cursor = 0;
  return (verse?.strong || []).flatMap(([phrase, rawCodes]) => {
    const start = verse.text.indexOf(phrase, cursor);
    if (start < 0) return [];
    const end = start + phrase.length;
    cursor = end;
    return [{ start, end, key: tokenKey(tokens(phrase)), codes: codesFor(rawCodes) }];
  });
}

function matchingSpans(words, key) {
  if (!key) return [];
  const length = key.split(" ").length;
  return words.flatMap(({ start }, index) => tokenKey(words.slice(index, index + length)) === key
    ? [{ start, end: words[index + length - 1].end }]
    : []);
}

function projectSpans(verse, targetWords, sourceWords, identical) {
  return sourceSpans(verse).flatMap(({ start, end, key, codes }) => {
    const first = sourceWords.findIndex((word) => word.start === start);
    const last = sourceWords.findIndex((word) => word.end === end);
    if (first < 0 || last < first || tokenKey(sourceWords.slice(first, last + 1)) !== key) return [];
    if (identical) return [{ start: targetWords[first].start, end: targetWords[last].end, codes }];
    if (matchingSpans(sourceWords, key).length !== 1) return [];
    const candidates = matchingSpans(targetWords, key);
    return candidates.length === 1 ? [{ ...candidates[0], codes }] : [];
  });
}

function auditVerse(text, bsb, kjv) {
  if (!bsb) return [];
  const targetWords = tokens(text);
  const bsbWords = tokens(bsb.text);
  const identical = tokenKey(targetWords) === tokenKey(bsbWords);
  const bsbSpans = projectSpans(bsb, targetWords, bsbWords, identical);
  const kjvSpans = identical || !kjv ? [] : projectSpans(kjv, targetWords, tokens(kjv.text), false);
  // For differing verses, keep only IDs independently supported by both
  // reference editions at the same English word or phrase in the target.
  const supportedSpans = bsbSpans.flatMap(({ start, end, codes }) => {
    const supported = identical ? codes : codes.filter((code) => kjvSpans.some((span) =>
      start <= span.start && end >= span.end && span.codes.includes(code)));
    return supported.length ? [{ start, end, codes: supported }] : [];
  }).sort((left, right) => left.start - right.start);
  return supportedSpans.filter(({ start, end }, index) =>
    start >= (supportedSpans[index - 1]?.end ?? 0) && end <= (supportedSpans[index + 1]?.start ?? text.length))
    .map(({ start, end, codes }) => [text.slice(start, end), codes.length === 1 ? codes[0] : codes, start]);
}

const bsb = verseIndex(loadBible("BSB").data);
const kjv = verseIndex(loadBible("KJV").data);
for (const code of ["WEB", "ASV"]) {
  const { path, prefix, data } = loadBible(code);
  let taggedVerses = 0;
  let totalSpans = 0;
  for (const [reference, verse] of verseIndex(data)) {
    const audited = auditVerse(verse.text, bsb.get(reference), kjv.get(reference));
    delete verse.strong;
    if (!audited.length) continue;
    verse.strong = audited;
    taggedVerses += 1;
    totalSpans += audited.length;
  }
  data.strongSource = "Big Screen Bible audit against the official BSB Translation Tables and eBible.org KJV USFX";
  data.strongSourceFormat = "Same-verse English alignment with explicit text offsets and conservative cross-checks";
  const output = `${prefix}${JSON.stringify(data)};\n`;
  if (process.argv.includes("--check")) {
    if (readFileSync(path, "utf8") !== output) throw new Error(`${code} Strong’s audit is out of date`);
  } else {
    writeFileSync(path, output);
  }
  console.log(`${code} retained ${totalSpans} links across ${taggedVerses} verses`);
}
