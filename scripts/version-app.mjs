import { appRelease } from "./app-release.mjs";
import { createHash } from "node:crypto";
import { checkReleaseNotes } from "./release-notes-check.mjs";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const version = String(process.argv[2] || "").trim();

if (!/^[a-z0-9._-]{1,80}$/i.test(version)) {
  throw new Error("Pass a release version containing only letters, numbers, dots, underscores, or hyphens.");
}

checkReleaseNotes(version);
const versionPath = path.join(rootDir, "app-version.json");
const previous = JSON.parse(readFileSync(versionPath, "utf8"));
const release = appRelease(previous, version, process.argv[3] ?? (previous.version === version ? previous.priority : undefined));

// The app compares content hashes, so unrelated releases never force a download.
const ambientPath = path.join(rootDir, "assets/ambient-audio.js");
const ambient = readFileSync(ambientPath, "utf8");
const hashes = Object.fromEntries(Array.from(ambient.matchAll(/assets\/audio\/ambient\/([a-z0-9-]+)\.mp3/g),
  ([file, key]) => [key, createHash("sha256").update(readFileSync(path.join(rootDir, file))).digest("hex")]));
const manifest = JSON.stringify(hashes, null, 2).replaceAll("\n", "\n  ");
writeFileSync(ambientPath, ambient.replace(/const hashes = \{[^}]*\};/, `const hashes = ${manifest};`));

writeFileSync(versionPath, `${JSON.stringify(release, null, 2)}\n`);

const htmlFiles = ["404.html", "index.html", "about.html", "assets/video-player.html", "privacy/index.html", "terms/index.html", "moderation/index.html", "prototypes/game-music/index.html", "scripts/coloring-browser-tests.html"];
const firstPartyAssetPattern = /((?:\.\.\/|\.\/|\/)assets\/[^"'?]+\.(?:css|js))\?v=[^"']+/gi;

for (const htmlFile of htmlFiles) {
  const htmlPath = path.join(rootDir, htmlFile);
  let html = readFileSync(htmlPath, "utf8");
  html = html.replace(firstPartyAssetPattern, `$1?v=${version}`);
  if (htmlFile === "index.html") {
    html = html.replace(
      /<meta name="app-version" content="[^"]*" \/>/,
      `<meta name="app-version" content="${version}" />`,
    );
  }
  writeFileSync(htmlPath, html);
}

console.log(`App release version set to ${version} (${release.priority})`);
