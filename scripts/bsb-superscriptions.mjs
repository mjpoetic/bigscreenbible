import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../assets/bibles/headings.js", import.meta.url), "utf8");
const chapters = JSON.parse(source.slice(source.indexOf("=") + 1).replace(/;\s*$/, "")).versions.BSB;
const prefixes = new Map();
for (const [chapter, headings] of Object.entries(chapters)) {
  const title = headings[1]?.find(item => item.superscription);
  if (title) prefixes.set(`${chapter}:1`, title.text + " ");
}
if (prefixes.size !== 116) throw new Error("Regenerate BSB section headings from third-printing USFM first.");

export function bsbPrefix(reference) {
  return prefixes.get(reference) || "";
}

export function bsbVerseText(reference, text) {
  const prefix = bsbPrefix(reference);
  if (!text.startsWith(prefix) || text.length === prefix.length) {
    throw new Error(`Check BSB superscription against publisher text at ${reference}`);
  }
  return text.slice(prefix.length);
}
