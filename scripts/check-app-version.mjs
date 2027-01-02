import { appRelease } from "./app-release.mjs";
import { isDeepStrictEqual } from "node:util";
import { checkReleaseNotes } from "./release-notes-check.mjs";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const versionPath = path.join(rootDir, "app-version.json");
const htmlFiles = ["404.html", "index.html", "about.html", "assets/video-player.html", "privacy/index.html", "terms/index.html", "moderation/index.html", "prototypes/game-music/index.html", "scripts/coloring-browser-tests.html"];
const releaseManagedFiles = [
  ...htmlFiles,
  "assets/bible-app.css",
  "assets/bible-app.js",
  "assets/video-loops.js",
  "assets/loops",
  "assets/presenter.js",
  "assets/presenter.css",
  "assets/reading-plans",
  "assets/crossrefs.js",
  "assets/search-query.js",
  "assets/topics.js",
  "assets/scripture-for-you-data.js",
  "assets/scripture-for-you.js",
  "assets/bible-videos.js",
  "assets/bible-videos.css",
  "assets/video-catalog.js",
  "assets/topic-data.js",
  "assets/search-answers.js",
  "assets/hebrew-occurrences.js",
  "assets/supabase-config.js",
  "assets/theme-catalog.js",
  "assets/trivia.js",
  "assets/verse-of-day.js",
];
const versionPattern = /^[a-z0-9._-]{1,80}$/i;
const assetVersionPattern = /(?:\.\.\/|\.\/|\/)assets\/[^"'?]+\.(?:css|js)\?v=([^"']+)/gi;

function readRelease(contents, source) {
  let release;
  try {
    release = JSON.parse(contents);
  } catch {
    throw new Error(`${source} is not valid JSON.`);
  }
  if (typeof release?.version !== "string" || !versionPattern.test(release.version)) throw new Error(`${source} has a missing or invalid version.`);
  return release;
}

function git(args) {
  return execFileSync("git", args, { cwd: rootDir, encoding: "utf8" }).trim();
}

const current = readRelease(readFileSync(versionPath, "utf8"), "app-version.json");
const currentVersion = current.version;
if (!current.priority || !isDeepStrictEqual(current, appRelease(current, currentVersion, current.priority))) {
  throw new Error("Invalid announcement metadata. Run npm run version:app with the release priority.");
}
checkReleaseNotes(currentVersion);
const indexHtml = readFileSync(path.join(rootDir, "index.html"), "utf8");
const metaVersion = indexHtml.match(/<meta name="app-version" content="([^"]*)" \/>/)?.[1] || "";
if (metaVersion !== currentVersion) {
  throw new Error(`index.html app-version (${metaVersion || "missing"}) must match ${currentVersion}.`);
}

for (const htmlFile of htmlFiles) {
  const html = readFileSync(path.join(rootDir, htmlFile), "utf8");
  const versions = [...html.matchAll(assetVersionPattern)].map((match) => match[1]);
  const mismatches = versions.filter((version) => version !== currentVersion);
  if (mismatches.length) {
    throw new Error(`${htmlFile} has first-party CSS/JavaScript URLs that do not match ${currentVersion}.`);
  }
}

let baseRevision = String(process.argv[2] || "HEAD").trim();
if (/^0+$/.test(baseRevision)) baseRevision = "HEAD^";

let previous;
try {
  previous = readRelease(git(["show", `${baseRevision}:app-version.json`]), `${baseRevision}:app-version.json`);
} catch (error) {
  if (baseRevision === "HEAD" && !git(["diff", "--name-only", "HEAD", "--", ...releaseManagedFiles])) {
    console.log(`App release files are consistently versioned as ${currentVersion}.`);
    process.exit(0);
  }
  throw error;
}

const previousVersion = previous.version;
for (const kind of ["feature", "critical"]) {
  const before = previous.announcements?.[kind];
  const after = current.announcements[kind];
  if (before && (!after || after.localeCompare(before, "en", { numeric: true }) < 0)) {
    throw new Error(`Release lost the latest ${kind} announcement (${before}).`);
  }
}
for (const [kind, id] of Object.entries(current.announcements)) {
  if (!["feature", "critical"].includes(kind) || typeof id !== "string" || !versionPattern.test(id)
      || id.localeCompare(currentVersion, "en", { numeric: true }) > 0
      || (id === currentVersion && current.priority !== kind)) {
    throw new Error(`Invalid ${kind} announcement in app-version.json.`);
  }
}

const changedFiles = git(["diff", "--name-only", baseRevision, "--", ...releaseManagedFiles])
  .split("\n")
  .filter(Boolean);

if (changedFiles.length && previousVersion === currentVersion) {
  throw new Error([
    `App-shell files changed without advancing app-version.json from ${currentVersion}:`,
    ...changedFiles.map((file) => `- ${file}`),
    "Run: npm run version:app -- <new-version>",
  ].join("\n"));
}

console.log(changedFiles.length
  ? `App release advanced from ${previousVersion} to ${currentVersion}.`
  : `App release files are consistently versioned as ${currentVersion}.`);
