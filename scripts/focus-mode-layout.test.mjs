import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const styles = readFileSync(path.join(root, "assets", "bible-app.css"), "utf8");

const focusScriptureRule = styles.match(/\.focus-mode \.scripture \{(?<body>[^}]*)\}/)?.groups?.body || "";
const phoneLandscapeStart = styles.indexOf("@media (orientation: landscape) and (max-width: 1024px) and (max-height: 560px)");
const phoneLandscapeEnd = styles.indexOf("@media (max-width: 840px)", phoneLandscapeStart);
const phoneLandscapeStyles = styles.slice(phoneLandscapeStart, phoneLandscapeEnd);
const phoneLandscapeFocusScriptureRule = phoneLandscapeStyles.match(/\.focus-mode \.scripture \{(?<body>[^}]*)\}/)?.groups?.body || "";

assert.match(focusScriptureRule, /max-width:\s*none;/);
assert.doesNotMatch(focusScriptureRule, /calc\(100vw\s*-\s*48px\)/);
assert.ok(phoneLandscapeStart >= 0 && phoneLandscapeEnd > phoneLandscapeStart);
assert.match(
  phoneLandscapeFocusScriptureRule,
  /padding-left:\s*max\(18px,\s*calc\(var\(--app-safe-area-left, env\(safe-area-inset-left,\s*0px\)\)\s*\+\s*18px\)\);/,
);
assert.match(
  phoneLandscapeFocusScriptureRule,
  /padding-right:\s*max\(18px,\s*calc\(var\(--app-safe-area-right, env\(safe-area-inset-right,\s*0px\)\)\s*\+\s*18px\)\);/,
);

// Collapsing the grid row alone leaves the reader's explicit height unchanged.
// Its shared header-height input must also shrink so the scroll area grows.
const collapsedParallelRule = styles.match(/\[data-view="parallel"\]\.parallel-header-collapsed \{([^}]*)\}/)?.[1] || "";
assert.match(collapsedParallelRule, /--parallel-header-offset:\s*var\(--parallel-header-drag-offset, var\(--parallel-header-full-height\)\)/);
assert.match(styles, /--topbar-height:\s*calc\(var\(--parallel-header-full-height\) - var\(--parallel-header-offset\)\)/);
assert.match(styles, /\.main-grid\s*\{[^}]*height:\s*calc\(100vh - var\(--topbar-height\) - var\(--reader-chrome-height\)\)/);
assert.match(styles, /\.main-grid\.focus-mode,[^}]*height:\s*calc\(100vh - var\(--topbar-height\)\)/);

// The safe area belongs inside the tab, so its surface reaches the screen edge.
const headerTabRule = styles.match(/\.app-shell \.parallel-header-toggle \{([^}]*)\}/)?.[1] || "";
assert.match(headerTabRule, /right:\s*0;/);
assert.match(headerTabRule, /width:\s*calc\(112px \+ var\(--header-tab-safe-right\)\)/);
assert.match(headerTabRule, /padding-right:\s*calc\(12px \+ var\(--header-tab-safe-right\)\)/);

// Android supplies its own pressed feedback. Keep WebKit on iPhone and
// the shared passage reader on their existing styles.
assert.match(styles, /html\[data-reader-platform="android"\]\s*\{[^}]*-webkit-tap-highlight-color:\s*transparent;/);
assert.match(styles, /button:not\(:disabled\):not\(\[aria-disabled="true"\]\):active\s*\{[^}]*box-shadow:/);
const dailyRule = styles.match(/html\[data-reader-platform="android"\] \.verse-of-day-reader:not\(\.shared-passage-reader\) \.verse-of-day-copy\s*\{([^}]*)\}/);
assert.ok(dailyRule, "Compact daily reading is scoped to Android and excludes shared passages");
assert.match(dailyRule[1], /font-size:\s*calc\(clamp\([^)]*vw[^)]*\)\s*\*\s*var\(--text-scale, 1\)\)/, "Daily reading respects the user's text scale");
assert.match(styles.slice(0, dailyRule.index).split("@media").at(-1), /max-width:\s*440px/);

console.log("Focus Mode layout regression checks passed.");
