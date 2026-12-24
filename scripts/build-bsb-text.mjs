import { bsbVerseText } from "./bsb-superscriptions.mjs";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const [textPath, tablePath] = process.argv.slice(2);
if (!textPath || !tablePath) {
  throw new Error("Usage: node scripts/build-bsb-text.mjs path/to/bsb.txt path/to/bsb_tables.tsv");
}

const bundlePath = new URL("../assets/bibles/BSB.js", import.meta.url);
const readBundle = (source) => JSON.parse(source.slice(source.indexOf("=") + 1).replace(/;\s*$/, ""));
const bible = readBundle(readFileSync(bundlePath, "utf8"));
const publisherFile = readFileSync(textPath);
const publisherVerses = new Map();

for (const line of publisherFile.toString("utf8").split(/\r?\n/)) {
  const match = line.match(/^(.+ \d+:\d+)\t(.*)$/);
  if (!match) continue;
  const reference = match[1].replace(/^Song of Solomon /, "Song of Songs ");
  if (publisherVerses.has(reference)) throw new Error(`Duplicate verse: ${reference}`);
  publisherVerses.set(reference, match[2].trim());
}

let changed = 0;
let count = 0;
for (const [chapterName, chapter] of Object.entries(bible.chapters)) {
  for (const verse of chapter.verses) {
    const reference = `${chapterName}:${verse.n}`;
    const text = publisherVerses.get(reference);
    if (!text) throw new Error(`Publisher text missing: ${reference}`);
    publisherVerses.delete(reference);
    const body = bsbVerseText(reference, text);
    if (verse.text !== body) changed++;
    verse.text = body;
    count++;
  }
}
for (const [reference, text] of publisherVerses) {
  if (text) throw new Error(`Publisher verse is absent from the bundle: ${reference}`);
}

bible.source = "https://bereanbible.com/bsb.txt";
bible.sourceFormat = "Official BSB third-printing text";
bible.sourceSha256 = createHash("sha256").update(publisherFile).digest("hex");

const temp = mkdtempSync(join(tmpdir(), "bsb-text-"));
try {
  const candidate = join(temp, "BSB.js");
  writeFileSync(candidate, `window.BIGSCREEN_BIBLE_BSB=${JSON.stringify(bible)};\n`);
  const builder = fileURLToPath(new URL("./build-bsb-strong-metadata.mjs", import.meta.url));
  const result = spawnSync(process.execPath, [builder, tablePath, candidate], { stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error("Publisher text and Strong’s data failed validation.");
  writeFileSync(bundlePath, readFileSync(candidate));
} finally {
  rmSync(temp, { recursive: true, force: true });
}
console.log(`Compared ${count} verses. Updated ${changed} verse strings and skipped ${publisherVerses.size} blank rows.`);
