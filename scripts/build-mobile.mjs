import { execFileSync, spawnSync } from "node:child_process";
import "./build-widget-catalog.mjs";
import "./build-passage-import-catalog.mjs";

import { cpSync, readdirSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const outDir = path.join(rootDir, "www");

const entries = [
  "index.html",
  "404.html",
  "app-version.json",
  "about.html",
  "privacy",
  "terms",
  "moderation",
  "scripts/coloring-browser-tests.html",
  "favicon.ico",
  "site.webmanifest",
  "push-sw.js",
  "assets",
];

rmSync(outDir, { force: true, recursive: true });
mkdirSync(outDir, { recursive: true });

// The live site retains the original WAVs. Only the local fallback is transcoded.
const appSource = readFileSync(path.join(rootDir, "assets/bible-app.js"), "utf8");
const loops = new Set(Array.from(appSource.matchAll(/assets\/audio\/game-music\/[\w-]+\.wav/g), match => match[0]));
const excluded = new Set(["assets/brand-mark-source.png"]);
// Keep thumbnails in the shell. Full videos are on-demand downloads.
for (const file of readdirSync(path.join(rootDir, "assets/loops"))) {
  if (file.endsWith(".mp4")) excluded.add("assets/loops/" + file);
}
for (const wav of loops) {
  const legacy = wav.replace(/\.wav$/, ".mp3");
  if (!appSource.includes(legacy)) excluded.add(legacy);
}

for (const entry of entries) {
  const source = path.join(rootDir, entry);
  if (!existsSync(source)) {
    throw new Error(`Missing required mobile build entry: ${entry}`);
  }

  cpSync(source, path.join(outDir, entry), {
    filter: (sourcePath) => path.basename(sourcePath) !== ".DS_Store" && !excluded.has(path.relative(rootDir, sourcePath).split(path.sep).join("/")),
    recursive: true,
  });
}

if (spawnSync("ffmpeg", ["-version"]).status === 0) {
  let bundled = appSource;
  const pcm = file => execFileSync("ffmpeg", ["-v", "error", "-i", file, "-f", "s16le", "-"], { maxBuffer: 32 * 1024 * 1024 });
  for (const wav of loops) {
    const flac = wav.replace(/\.wav$/, ".flac");
    const input = path.join(outDir, wav);
    const output = path.join(outDir, flac);
    execFileSync("ffmpeg", ["-v", "error", "-i", input, "-compression_level", "12", output]);
    if (!pcm(input).equals(pcm(output))) throw new Error("Lossless check failed for " + wav);
    bundled = bundled.replaceAll(wav, flac);
    rmSync(input);
  }
  writeFileSync(path.join(outDir, "assets/bible-app.js"), bundled);
  console.log("Verified lossless mobile game loops:", loops.size);
} else {
  console.warn("Install ffmpeg for smaller native builds. Keeping WAV game loops.");
}

for (const htmlFile of ["index.html", "about.html"]) {
  const htmlPath = path.join(outDir, htmlFile);
  const html = readFileSync(htmlPath, "utf8");
  writeFileSync(
    htmlPath,
    html.replace(
      /content="width=device-width,\s*initial-scale=1(?:\.0)?,\s*viewport-fit=cover"/,
      'content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover"',
    ),
  );
}

// The fallback must not wait for CDN scripts or font stylesheets to time out.
// Account authentication stays on the live origin; the offline reader preserves
// account-owned local data without loading an auth client or copying tokens.
const offlineHTML = readFileSync(path.join(outDir, "index.html"), "utf8")
  .replace(/<script\b[^>]*\bsrc="https:\/\/[^\"]*"[^>]*><\/script>/g, "")
  .replace(/<link\b[^>]*\bhref="https:\/\/fonts\.[^\"]*"[^>]*>/g, "")
  .replace("</head>", '<link rel="stylesheet" href="./assets/fonts/offline.css" />\n</head>');
writeFileSync(path.join(outDir, "offline.html"), offlineHTML);
const versions = ["BSB", "KJV", "WEB", "ASV", "BBE", "YLT", "NEN", "CUVS", "CUVT", "IRVHI", "BMYO", "SRK", "RUSV"].map(code => {
  const data = readFileSync(path.join(outDir, "assets/bibles", `${code}.js`));
  return { code, bytes: data.length, sha256: createHash("sha256").update(data).digest("hex") };
});
writeFileSync(path.join(outDir, "offline-bibles.json"), JSON.stringify({
  version: JSON.parse(readFileSync(path.join(rootDir, "app-version.json"), "utf8")).version,
  versions,
}));

console.log(`Mobile web assets copied to ${path.relative(rootDir, outDir)}/`);
