import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const read = file => readFileSync(new URL("../assets/" + file, import.meta.url), "utf8");
const context = { window: {} };
vm.runInNewContext(read("audio-chapters.js"), context);
const catalog = context.window.bibleAudioFiles;
const definitions = JSON.parse(read("bible-app.js").match(/const bookDefinitions = (\[[\s\S]*?\]);/)[1].replace(/,\s*\]$/, "]"));
const files = new Set();
for (const [index, [name, count]] of definitions.entries()) {
  const book = String(index + 1).padStart(2, "0");
  for (let chapter = 1; chapter <= count; chapter++) {
    const [bsb, web] = catalog[name + " " + chapter];
    assert.ok(bsb.startsWith("BSB_" + book + "_") && bsb.endsWith("_" + String(chapter).padStart(3, "0") + ".mp3"));
    assert.ok(web.startsWith(book + "_") && web.endsWith(".mp3"));
    files.add(bsb);
    files.add(web);
  }
}
assert.equal(files.size, 2378);
assert.match(catalog["Isaiah 16"][1], /Sixteen/);
assert.match(catalog["2 Thessalonians 3"][1], /Three/);
console.log("Both audio catalogs cover 1,189 chapters.");

const source = read("bible-app.js");
const button = source.slice(source.indexOf("function audioBibleButton()"), source.indexOf("function openAudioBible()"));
context.state = { reference: "John 3", focusMode: true };
vm.runInNewContext(button, context);
assert.match(context.audioBibleButton(), /aria-label="Audio Bible \(Beta\)"/);
assert.equal((source.match(/\$\{audioBibleButton\(\)\}<\/h1>/g) || []).length, 2);
context.state.sharedPassage = true;
assert.equal(context.audioBibleButton(), "");
console.log("Audio glyph available in Focus Mode and both chapter headings.");
