import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const source = readFileSync(new URL("../assets/bible-app.js", import.meta.url), "utf8");
const styles = readFileSync(new URL("../assets/bible-app.css", import.meta.url), "utf8");
const glassStyles = readFileSync(new URL("../assets/liquid-glass.css", import.meta.url), "utf8");

// The base titlebar's negative margins would clip a rounded glass outline.
const glassTitlebar = glassStyles.match(/html\[data-control-material="glass"\] \.settings-page-titlebar\s*\{([^}]+)\}/)?.[1] || "";
assert.match(glassTitlebar, /margin-inline:\s*0\s*;/);
assert.match(glassTitlebar, /border:\s*1px solid var\(--glass-edge\)\s*;/);

function extractFunction(name) {
  const start = source.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, `Missing ${name} in bible-app.js`);
  const bodyStart = source.indexOf(") {", start) + 2;
  assert.ok(bodyStart > 1, `Could not find ${name} body in bible-app.js`);
  let depth = 0;
  for (let index = bodyStart; index < source.length; index += 1) {
    if (source[index] === "{") depth += 1;
    if (source[index] === "}") depth -= 1;
    if (depth === 0) return source.slice(start, index + 1);
  }
  throw new Error(`Could not extract ${name} from bible-app.js`);
}

const context = {};
vm.createContext(context);
vm.runInContext(`
  const settingsSectionKeys = ["sounds", "accessibility", "display", "reading", "sharing", "startup", "printing", "updates"];
  const defaultSettingsSectionsOpen = {
    sounds: false,
    accessibility: false,
    display: true,
    reading: true,
    sharing: false,
    startup: false,
    printing: false,
    updates: false,
  };
  function normalizedVersionsUpdatedAt(value) {
    const timestamp = Date.parse(value || "");
    return Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : "";
  }
  ${extractFunction("normalizedSettingsSectionsOpen")}
  ${extractFunction("latestSettingsSectionSettings")}
  globalThis.normalize = normalizedSettingsSectionsOpen;
  globalThis.latest = latestSettingsSectionSettings;
`, context);

assert.deepEqual(
  JSON.parse(JSON.stringify(context.normalize())),
  {
    sounds: false,
    accessibility: false,
    display: true,
    reading: true,
    sharing: false,
    startup: false,
    printing: false,
    updates: false,
  },
);
assert.deepEqual(
  JSON.parse(JSON.stringify(context.normalize({ display: false, reading: false, printing: true, unknown: true }))),
  {
    sounds: false,
    accessibility: false,
    display: false,
    reading: false,
    sharing: false,
    startup: false,
    printing: true,
    updates: false,
  },
);

const cloudNewer = context.latest(
  { settingsSectionsOpen: { display: false }, settingsSectionsOpenUpdatedAt: "2026-08-03T12:01:00.000Z" },
  { settingsSectionsOpen: { display: true }, settingsSectionsOpenUpdatedAt: "2026-08-03T12:00:00.000Z" },
);
assert.equal(cloudNewer.settingsSectionsOpen.display, false);
assert.equal(cloudNewer.settingsSectionsOpenUpdatedAt, "2026-08-03T12:01:00.000Z");

const localNewer = context.latest(
  { settingsSectionsOpen: { reading: true }, settingsSectionsOpenUpdatedAt: "2026-08-03T12:00:00.000Z" },
  { settingsSectionsOpen: { reading: false }, settingsSectionsOpenUpdatedAt: "2026-08-03T12:02:00.000Z" },
);
assert.equal(localNewer.settingsSectionsOpen.reading, false);
assert.equal(localNewer.settingsSectionsOpenUpdatedAt, "2026-08-03T12:02:00.000Z");

const displaySource = extractFunction("displaySettings");
const readingSource = extractFunction("readingSettings");
const sharingSource = extractFunction("sharingSettings");
const soundsSource = extractFunction("soundsSettings");
const settingsSearchMarkupSource = extractFunction("settingsSearchMarkup");
const applySettingsSearchSource = extractFunction("applySettingsSearch");
const bindSettingsSearchSource = extractFunction("bindSettingsSearchControls");
const focusSettingsSearchTargetSource = extractFunction("focusSettingsSearchTarget");
const settingsTextSizeSource = extractFunction("settingsTextSizeMarkup");
const settingsScriptureFontSource = extractFunction("settingsScriptureFontMarkup");
const settingsDeepSearchResultsSource = extractFunction("settingsDeepSearchResultsMarkup");
const mainSettingsRootSource = extractFunction("mainSettingsRootMarkup");
const mainSettingsPanelSource = extractFunction("mainSettingsPanelMarkup");
const settingsDestinationRowSource = extractFunction("settingsDestinationRow");
const settingsChoiceMarkupSource = extractFunction("settingsChoiceMarkup");
const scriptureFontSettingsChoicesSource = extractFunction("scriptureFontSettingsChoices");
const openSettingsChoiceMenuSource = extractFunction("openSettingsChoiceMenu");
const bindSettingsChoiceMenusSource = extractFunction("bindSettingsChoiceMenus");
const closeSettingsChoiceMenuSource = extractFunction("closeSettingsChoiceMenu");
const closeSettingsChoiceMenuOnScrollSource = extractFunction("closeSettingsChoiceMenuOnScroll");
const rememberSource = extractFunction("rememberDisclosureState");
const captureSource = extractFunction("captureCloudSnapshot");
const applySource = extractFunction("applyCloudSnapshot");
const persistSource = extractFunction("persistCloudSnapshotLocally");
const outsidePointerDownSource = extractFunction("closeSettingsPopoverOnOutsidePointerDown");
const presentationOutsidePointerDownSource = extractFunction("closePresentationSettingsOnOutsidePointerDown");
const accountOutsidePointerDownSource = extractFunction("closeAccountPopoverOnOutsidePointerDown");
const openPopoversOutsidePointerDownSource = extractFunction("closeOpenPopoversOnOutsidePointerDown");
const closeSettingsSource = extractFunction("closeSettingsPopover");
const bindEventsSource = extractFunction("bindEvents");
const topBelowHeaderSource = extractFunction("settingsPopoverTopBelowHeader");
const settingsMaxHeightSource = extractFunction("settingsPopoverMaxHeight");
const positionSettingsSource = extractFunction("positionSettingsPopover");
const mobileFocusOverlayControlsSource = extractFunction("mobileFocusOverlayControls");
const revealMobileSettingsSource = extractFunction("revealMobileSettingsButton");
const bindMobileSettingsVisibilitySource = extractFunction("bindMobileSettingsVisibility");
const handleMobileControlsClickSource = extractFunction("handleMobileControlsClick");
const beginMobileControlsHoldSource = extractFunction("beginMobileControlsHold");
const updateMobileControlsHoldSource = extractFunction("updateMobileControlsHold");
const endMobileControlsHoldSource = extractFunction("endMobileControlsHold");
const cancelMobileControlsHoldSource = extractFunction("cancelMobileControlsHold");
const suppressMobileControlsContextMenuSource = extractFunction("suppressMobileControlsContextMenu");
const openSettingsFromMobileControlsSource = extractFunction("openSettingsFromMobileControls");
const mobileSettingsPanelSource = extractFunction("mobileSettingsPanel");
const topbarSource = extractFunction("topbar");
const presentationSource = extractFunction("presentation");

assert.match(displaySource, /settingsDisclosure\("display", "Scripture display"/);
assert.match(displaySource, /Paragraph layout when available/);
assert.doesNotMatch(displaySource, /Pull or scroll past chapter edges/);
assert.match(readingSource, /settingsDisclosure\("reading", "Reading & navigation"/);
assert.match(readingSource, /Pull or scroll past chapter edges/);
assert.match(readingSource, /Enable auto-scroll controls/);
assert.doesNotMatch(readingSource, /Paragraph layout when available/);
assert.match(sharingSource, /settingsDisclosure\("sharing", "Copy & sharing"/);
assert.match(sharingSource, /Copied and shared Bible text format/);
assert.match(soundsSource, /settingsDisclosure\("sounds", "Sounds"/);
assert.match(soundsSource, /Mode transition sounds/);
assert.match(soundsSource, /Game music and result sounds/);
assert.match(settingsSearchMarkupSource, /placeholder="Search settings"/);
assert.match(applySettingsSearchSource, /settings-search-empty/);
assert.match(applySettingsSearchSource, /data-settings-search-item/);
assert.match(applySettingsSearchSource, /data-settings-search-group/);
assert.match(bindSettingsSearchSource, /addEventListener\("input"/);
assert.match(applySettingsSearchSource, /data-settings-search-only/);
assert.match(applySettingsSearchSource, /data-settings-browse-only/);
assert.match(focusSettingsSearchTargetSource, /scrollIntoView/);
assert.match(focusSettingsSearchTargetSource, /settings-search-target-focus/);
assert.match(bindEventsSource, /bindSettingsSearchControls\(\)/);
assert.match(bindEventsSource, /bindSettingsChoiceMenus\(\)/);
assert.match(settingsChoiceMarkupSource, /data-settings-choice-toggle/);
assert.match(settingsChoiceMarkupSource, /data-settings-choice-select/);
assert.match(settingsChoiceMarkupSource, /data-choice-font-preview/);
assert.match(scriptureFontSettingsChoicesSource, /fontPreview:\s*font\.code/);
assert.match(openSettingsChoiceMenuSource, /role", "listbox"/);
assert.match(openSettingsChoiceMenuSource, /new Event\("change", \{ bubbles: true \}\)/);
assert.match(openSettingsChoiceMenuSource, /ArrowDown/);
assert.match(openSettingsChoiceMenuSource, /ArrowUp/);
assert.match(openSettingsChoiceMenuSource, /Escape/);
assert.match(openSettingsChoiceMenuSource, /event\.stopPropagation\(\)/);
assert.match(openSettingsChoiceMenuSource, /window\.addEventListener\("scroll", closeSettingsChoiceMenuOnScroll, true\)/);
assert.match(closeSettingsChoiceMenuSource, /window\.removeEventListener\("scroll", closeSettingsChoiceMenuOnScroll, true\)/);
assert.match(closeSettingsChoiceMenuOnScrollSource, /event\.target === activeSettingsChoiceMenu\.menu/);
assert.match(closeSettingsChoiceMenuOnScrollSource, /activeSettingsChoiceMenu\.menu\.contains\(event\.target\)/);
assert.match(bindSettingsChoiceMenusSource, /data-settings-choice-toggle/);
assert.match(mainSettingsRootSource, /settingsSearchMarkup\(prefix\)[\s\S]*?Bible version[\s\S]*?settingsTextSizeMarkup[\s\S]*?settingsScriptureFontMarkup/);
assert.match(mainSettingsRootSource, /settingsDeepSearchResultsMarkup\(prefix\)/);
assert.match(settingsTextSizeSource, /settings-quick-text-actions/);
assert.match(settingsTextSizeSource, /FullscreenButton/);
assert.match(settingsScriptureFontSource, /Scripture font/);
assert.match(settingsDeepSearchResultsSource, /GameVolume/);
assert.match(settingsDeepSearchResultsSource, /AutoScrollSpeedLabel/);
assert.match(settingsDeepSearchResultsSource, /AppUpdateButton/);
assert.match(mainSettingsRootSource, /Appearance & Text[\s\S]*?Scripture & Reading[\s\S]*?Sounds[\s\S]*?Sharing & Printing[\s\S]*?Startup & Notifications[\s\S]*?App, Help & Legal/);
assert.match(mainSettingsPanelSource, /data-settings-back/);
assert.match(settingsDestinationRowSource, /data-settings-page/);
assert.match(mobileSettingsPanelSource, /mainSettingsPanelMarkup\("mobile"\)/);
assert.match(topbarSource, /mainSettingsPanelMarkup\(\)/);
assert.match(presentationSource, /presentationSettingsPanelMarkup\(version, customFontField\)/);
assert.match(styles, /\.settings-choice-option-content\[data-font-preview\] \.settings-choice-option-label \{[\s\S]*?font-family:\s*var\(--settings-choice-preview-font\)/);
assert.match(styles, /\.presentation-settings-popover \.settings-choice-option-content\[data-font-preview\] \.settings-choice-option-label \{\s*font-size:\s*12px/);
for (const font of ["montserrat", "jost", "literata", "libre", "lora", "crimson", "noto-sans", "figtree", "source-sans", "manrope", "opendyslexic", "lexend", "custom"]) {
  assert.ok(styles.includes(`data-font-preview="${font}"`), `Missing ${font} settings preview font`);
}
assert.match(styles, /\.settings-color-preview \{[\s\S]*?border-radius:\s*7px;[\s\S]*?overflow:\s*hidden/);
assert.match(
  styles,
  /\[data-theme="light"\] \.settings-color-preview-2 \{[\s\S]*?border-color:[\s\S]*?var\(--settings-preview-1\) 46%[\s\S]*?var\(--settings-preview-2\) 100%/,
);
assert.match(
  styles,
  /\[data-theme="dark"\] \.settings-color-preview-2 \{[\s\S]*?border-color:[\s\S]*?var\(--settings-preview-2\) 56%[\s\S]*?var\(--settings-preview-2\) 100%/,
);
assert.match(styles, /\.settings-choice-menu \{[\s\S]*?touch-action:\s*pan-y/);
assert.match(styles, /\.settings-choice-menu \{[\s\S]*?position:\s*fixed/);
assert.match(mainSettingsPanelSource, /settings-page-enter-\$\{settingsPageTransition\}/);
assert.match(source, /settingsPageTransition = "back"/);
assert.match(styles, /\.settings-destination-row/);
assert.match(styles, /@keyframes settingsDrillForward/);

const menuDescendant = {};
const choiceMenu = {
  contains(target) {
    return target === menuDescendant;
  },
};
let choiceMenuCloseCalls = 0;
const choiceMenuScrollContext = {
  choiceMenu,
  menuDescendant,
  closeSettingsChoiceMenu() {
    choiceMenuCloseCalls += 1;
  },
};
vm.createContext(choiceMenuScrollContext);
vm.runInContext(`
  let activeSettingsChoiceMenu = {
    menu: choiceMenu,
  };
  ${closeSettingsChoiceMenuOnScrollSource}
  globalThis.handleChoiceMenuScroll = closeSettingsChoiceMenuOnScroll;
`, choiceMenuScrollContext);

choiceMenuScrollContext.handleChoiceMenuScroll({ target: choiceMenuScrollContext.choiceMenu });
assert.equal(choiceMenuCloseCalls, 0, "Scrolling the choice menu itself keeps it open");
choiceMenuScrollContext.handleChoiceMenuScroll({ target: choiceMenuScrollContext.menuDescendant });
assert.equal(choiceMenuCloseCalls, 0, "Scrolling a descendant inside the choice menu keeps it open");
choiceMenuScrollContext.handleChoiceMenuScroll({ target: {} });
assert.equal(choiceMenuCloseCalls, 1, "Scrolling outside the choice menu closes it");

assert.match(rememberSource, /settingsSectionsOpenUpdatedAt = new Date\(\)\.toISOString\(\)/);
assert.match(rememberSource, /settingsSectionsOpenStorageKey/);
assert.match(rememberSource, /settingsSectionsOpenUpdatedAtStorageKey/);
assert.match(rememberSource, /scheduleCloudSync\(\)/);
assert.match(captureSource, /settingsSectionsOpen/);
assert.match(captureSource, /settingsSectionsOpenUpdatedAt/);
assert.match(applySource, /settingsSectionsOpen/);
assert.match(persistSource, /settingsSectionsOpenStorageKey/);

let settingsOpen = true;
let closeCalls = 0;
const outsidePointerDownContext = {
  state: {
    get settingsOpen() {
      return settingsOpen;
    },
  },
  closeSettingsPopover() {
    closeCalls += 1;
  },
};
vm.createContext(outsidePointerDownContext);
vm.runInContext(`${outsidePointerDownSource}; globalThis.handleOutsidePointerDown = closeSettingsPopoverOnOutsidePointerDown;`, outsidePointerDownContext);

const pointerDownOn = (closestMatch) => outsidePointerDownContext.handleOutsidePointerDown({
  target: {
    closest: () => closestMatch,
  },
});

pointerDownOn({ className: "settings-popover open" });
pointerDownOn({ id: "mobileSettingsPopover" });
pointerDownOn({ id: "settingsToggle" });
pointerDownOn({ id: "mobileFloatingSettings" });
pointerDownOn({ className: "settings-choice-menu" });
assert.equal(closeCalls, 0, "Settings stays open for pointer presses inside the popup or on its toggles");

pointerDownOn(null);
assert.equal(closeCalls, 1, "An outside pointer press closes Settings");

settingsOpen = false;
pointerDownOn(null);
assert.equal(closeCalls, 1, "Outside pointer presses do nothing when Settings is closed");

let presentationSettingsOpen = true;
let presentationCloseCalls = 0;
const presentationOutsidePointerDownContext = {
  state: {
    get presentationSettingsOpen() {
      return presentationSettingsOpen;
    },
  },
  closePresentationSettings() {
    presentationCloseCalls += 1;
  },
};
vm.createContext(presentationOutsidePointerDownContext);
vm.runInContext(`${presentationOutsidePointerDownSource}; globalThis.handleOutsidePointerDown = closePresentationSettingsOnOutsidePointerDown;`, presentationOutsidePointerDownContext);

const presentationPointerDownOn = (closestMatch) => presentationOutsidePointerDownContext.handleOutsidePointerDown({
  target: {
    closest: () => closestMatch,
  },
});

presentationPointerDownOn({ className: "presentation-settings-popover open" });
presentationPointerDownOn({ id: "presentationSettingsToggle" });
presentationPointerDownOn({ className: "settings-choice-menu" });
assert.equal(presentationCloseCalls, 0, "Big Screen Settings stays open for pointer presses inside the popup or on its toggle");

presentationPointerDownOn(null);
assert.equal(presentationCloseCalls, 1, "An outside pointer press closes Big Screen Settings");

presentationSettingsOpen = false;
presentationPointerDownOn(null);
assert.equal(presentationCloseCalls, 1, "Outside pointer presses do nothing when Big Screen Settings is closed");

let accountOpen = true;
let accountCloseCalls = 0;
const accountOutsidePointerDownContext = {
  state: {
    get accountOpen() {
      return accountOpen;
    },
  },
  toggleAccountMenu(forceOpen) {
    assert.equal(forceOpen, false);
    accountCloseCalls += 1;
  },
};
vm.createContext(accountOutsidePointerDownContext);
vm.runInContext(`${accountOutsidePointerDownSource}; globalThis.handleOutsidePointerDown = closeAccountPopoverOnOutsidePointerDown;`, accountOutsidePointerDownContext);

const accountPointerDownOn = (closestMatch) => accountOutsidePointerDownContext.handleOutsidePointerDown({
  target: {
    closest: () => closestMatch,
  },
});

accountPointerDownOn({ className: "account-popover open" });
accountPointerDownOn({ id: "accountQuickButton" });
accountPointerDownOn({ id: "presentationAccountButton" });
assert.equal(accountCloseCalls, 0, "Account stays open for pointer presses inside the popup or on either site-wide toggle");

// Dropdown menus are mounted outside the account panel. Match the real selector
// so a missing menu exemption fails this regression.
for (const control of ["menu surface", "option", "option label"]) {
  accountOutsidePointerDownContext.handleOutsidePointerDown({
    target: {
      closest(selector) {
        return selector.split(",").map(part => part.trim()).includes(".settings-choice-menu")
          ? { className: "settings-choice-menu" } : null;
      },
    },
  });
  assert.equal(accountCloseCalls, 0, `Account stays open when pressing a dropdown ${control}`);
}

accountPointerDownOn(null);
assert.equal(accountCloseCalls, 1, "An outside pointer press closes Account");

accountOpen = false;
accountPointerDownOn(null);
assert.equal(accountCloseCalls, 1, "Outside pointer presses do nothing when Account is closed");

assert.match(openPopoversOutsidePointerDownSource, /closeSettingsPopoverOnOutsidePointerDown\(event\)/);
assert.match(openPopoversOutsidePointerDownSource, /closePresentationSettingsOnOutsidePointerDown\(event\)/);
assert.match(openPopoversOutsidePointerDownSource, /closeAccountPopoverOnOutsidePointerDown\(event\)/);
assert.match(source, /document\.addEventListener\("pointerdown", closeOpenPopoversOnOutsidePointerDown\)/);
assert.doesNotMatch(closeSettingsSource, /settingsPopupPosition/, "Closing Settings preserves a user-moved position");
assert.doesNotMatch(bindEventsSource, /state\.settingsPopupPosition\s*=\s*null/, "Opening or replacing Settings preserves a user-moved position");
assert.match(positionSettingsSource, /settingsPopoverTopBelowHeader\(\)/);
assert.match(positionSettingsSource, /topOverride: top/);
assert.match(positionSettingsSource, /settingsPopoverMaxHeight\(top\)/);
assert.match(bindEventsSource, /mobileControlsToggle\?\.addEventListener\("click", handleMobileControlsClick\)/);
assert.match(bindEventsSource, /mobileControlsToggle\?\.addEventListener\("pointerdown", beginMobileControlsHold\)/);
assert.match(bindEventsSource, /mobileControlsToggle\?\.addEventListener\("pointermove", updateMobileControlsHold\)/);
assert.match(bindEventsSource, /mobileControlsToggle\?\.addEventListener\("pointerup", endMobileControlsHold\)/);
assert.match(bindEventsSource, /mobileControlsToggle\?\.addEventListener\("contextmenu", suppressMobileControlsContextMenu\)/);
assert.doesNotMatch(source, /double-tap for Settings|handleMobileControlsToggle|mobileControlsDoubleTapWindowMs/);
assert.doesNotMatch(mobileFocusOverlayControlsSource, /state\.focusMode && !state\.settingsOpen/);
assert.match(mobileFocusOverlayControlsSource, /state\.settingsOpen \? "Close Settings" : "Open Settings"/);
assert.match(bindEventsSource, /mobileFloatingSettings/);
assert.match(revealMobileSettingsSource, /mobileFloatingSettings"\)\?\.classList\.add\("mobile-settings-idle"\)/);
assert.match(bindMobileSettingsVisibilitySource, /\.scripture, \.trivia-reader, \.trivia-setup-main/);
assert.match(styles, /\.app-shell\.focus-shell \.mobile-floating-settings \{[\s\S]*?bottom: calc\(var\(--mobile-portrait-footer-height\) \+ 14px/);
assert.match(styles, /\.app-shell\.focus-shell \.settings-menu \{[\s\S]*?display: none;/);
assert.match(styles, /\.mobile-controls-toggle\.settings-hold-pending::before/);
assert.match(styles, /animation:\s*mobileSettingsHoldProgress 350ms linear forwards/);
assert.match(styles, /touch-action:\s*manipulation/);
assert.match(styles, /-webkit-user-select:\s*none/);

let holdHaptics = 0;
let scheduledHold = null;
let now = 1000;
let toggles = 0;
let renders = 0;
let positioned = 0;
const holdContext = {
  playControlHaptic() { holdHaptics++; },
  state: {
    focusReferenceOpen: true,
    focusSearchResultsOpen: true,
    focusToolsOpen: true,
    focusWorkspacePanel: "History",
    settingsOpen: false,
    settingsAnchor: "",
    accountOpen: true,
  },
  Date: { now: () => now },
  setTimeout(callback, delay) {
    scheduledHold = { callback, delay };
    return 7;
  },
  clearTimeout() {
    scheduledHold = null;
  },
  toggleMobileControls() {
    toggles += 1;
  },
  resetFocusToolSurfaces() {
    holdContext.state.focusToolsOpen = false;
    holdContext.state.focusWorkspacePanel = "";
  },
  renderPreservingReaderScroll() {
    renders += 1;
  },
  requestAnimationFrame(callback) {
    callback();
  },
  positionSettingsPopover(anchor) {
    assert.equal(anchor, "header");
    positioned += 1;
  },
};
vm.createContext(holdContext);
vm.runInContext(`
  let mobileControlsHoldTimer = 0;
  let mobileControlsHoldGesture = null;
  let suppressMobileControlsClickUntil = 0;
  const mobileControlsHoldMs = 350;
  const mobileControlsHoldMoveTolerancePx = 12;
  ${handleMobileControlsClickSource}
  ${beginMobileControlsHoldSource}
  ${updateMobileControlsHoldSource}
  ${endMobileControlsHoldSource}
  ${cancelMobileControlsHoldSource}
  ${suppressMobileControlsContextMenuSource}
  ${openSettingsFromMobileControlsSource}
  globalThis.handleClick = handleMobileControlsClick;
  globalThis.beginHold = beginMobileControlsHold;
  globalThis.moveHold = updateMobileControlsHold;
  globalThis.endHold = endMobileControlsHold;
  globalThis.suppressContextMenu = suppressMobileControlsContextMenu;
`, holdContext);

const pendingClasses = new Set();
const holdButton = {
  classList: {
    add: (name) => pendingClasses.add(name),
    remove: (name) => pendingClasses.delete(name),
  },
};
const pointerEvent = (overrides = {}) => ({
  currentTarget: holdButton,
  isPrimary: true,
  pointerType: "touch",
  pointerId: 4,
  clientX: 40,
  clientY: 20,
  ...overrides,
});

holdContext.beginHold(pointerEvent());
assert.equal(scheduledHold.delay, 350, "Settings opens before iOS text selection can take over");
assert.equal(pendingClasses.has("settings-hold-pending"), true, "Hold feedback appears while the timer is pending");
holdContext.moveHold(pointerEvent({ clientX: 53 }));
assert.equal(scheduledHold, null, "Moving beyond the gesture tolerance cancels the hold");
assert.equal(pendingClasses.has("settings-hold-pending"), false, "Canceled holds remove their feedback");

holdContext.beginHold(pointerEvent());
assert.equal(holdHaptics, 0, "No haptic before hold activation");
scheduledHold.callback();
assert.equal(holdHaptics, 1, "Completed hold produces one haptic");
assert.equal(holdContext.state.settingsOpen, true, "A completed hold opens Settings");
assert.equal(holdContext.state.settingsAnchor, "header");
assert.equal(holdContext.state.accountOpen, false);
assert.equal(renders, 1);
assert.equal(positioned, 1);

let prevented = 0;
const clickEvent = {
  preventDefault: () => { prevented += 1; },
  stopPropagation: () => {},
};
holdContext.handleClick(clickEvent);
assert.equal(prevented, 1, "The click generated by a completed hold is suppressed");
assert.equal(toggles, 0, "A completed hold does not also toggle More");
now = 2000;
holdContext.handleClick(clickEvent);
assert.equal(toggles, 1, "An ordinary click keeps the original More behavior");

holdContext.beginHold(pointerEvent());
holdContext.endHold(pointerEvent());
assert.equal(scheduledHold, null, "Releasing before the threshold cancels the hold timer");
let contextMenuPrevented = false;
holdContext.suppressContextMenu({ preventDefault: () => { contextMenuPrevented = true; } });
assert.equal(contextMenuPrevented, true, "The button suppresses the native long-press context menu");

const topBelowHeaderContext = {
  fixedPopoverViewport: () => ({ offsetTop: 0, width: 390, height: 844 }),
  document: {
    querySelector: () => ({
      getBoundingClientRect: () => ({ bottom: 118 }),
    }),
  },
};
vm.createContext(topBelowHeaderContext);
vm.runInContext(`${topBelowHeaderSource}; globalThis.topBelowHeader = settingsPopoverTopBelowHeader;`, topBelowHeaderContext);
assert.equal(topBelowHeaderContext.topBelowHeader(), 126, "The default Settings top sits eight pixels below the rendered header");

const popupBlocker = (top, height) => ({
  getBoundingClientRect: () => ({ top, height, width: 390 }),
});
const popupBlockers = [popupBlocker(855, 77)];
const maxHeightContext = {
  fixedPopoverViewport: () => ({ offsetTop: 0, width: 430, height: 932 }),
  document: {
    querySelectorAll: () => popupBlockers,
  },
  getComputedStyle: () => ({ display: "grid", visibility: "visible" }),
};
vm.createContext(maxHeightContext);
vm.runInContext(`${settingsMaxHeightSource}; globalThis.maxHeight = settingsPopoverMaxHeight;`, maxHeightContext);
assert.equal(maxHeightContext.maxHeight(233), 614, "Mobile Settings stays tall and stops above the footer");
assert.doesNotMatch(settingsMaxHeightSource, /trivia-start-dock/, "The game action dock does not shorten Settings");

console.log("Settings disclosure tests passed");

// Hold-to-update must not turn a scroll, tap, or canceled gesture into a reload.
{
const holdListeners = {};
let holdCallback = null;
let appliedUpdates = 0;
const holdState = { appUpdateAvailable: true, appUpdateBusy: false };
const holdButton = {
  isConnected: true,
  classList: { add() {}, remove() {} },
  addEventListener(type, callback) { holdListeners[type] = callback; },
};
const holdContext = {
  state: holdState,
  window: {
    setTimeout(callback) { holdCallback = callback; return 1; },
    clearTimeout() { holdCallback = null; },
  },
  applyAppUpdate() { appliedUpdates += 1; },
};
vm.createContext(holdContext);
vm.runInContext(extractFunction("bindSettingsUpdateHold"), holdContext);
const consumeHold = holdContext.bindSettingsUpdateHold(holdButton);
const pointer = { button: 0, isPrimary: true, clientX: 20, clientY: 20 };
holdListeners.pointerdown(pointer);
holdListeners.pointerup();
assert.equal(holdCallback, null);
assert.equal(consumeHold(), false);
holdListeners.pointerdown(pointer);
holdListeners.pointermove({ clientX: 20, clientY: 45 });
assert.equal(holdCallback, null);
holdListeners.pointerdown(pointer);
holdListeners.pointercancel();
assert.equal(holdCallback, null);
holdListeners.pointerdown(pointer);
holdCallback();
assert.equal(appliedUpdates, 1);
holdListeners.pointerup();
assert.equal(consumeHold(), true, "Completed hold suppresses drill-down click");
assert.equal(consumeHold(), false);
holdState.appUpdateAvailable = false;
holdListeners.pointerdown(pointer);
assert.equal(holdCallback, null);
holdState.appUpdateAvailable = true;
holdState.appUpdateBusy = true;
holdListeners.pointerdown(pointer);
assert.equal(holdCallback, null);
holdState.appUpdateBusy = false;
holdListeners.pointerdown(pointer);
holdButton.isConnected = false;
holdCallback();
assert.equal(appliedUpdates, 1, "Rerendered rows cannot trigger stale holds");
console.log("Settings update hold tests passed");

}

// A Settings drag may scroll a descendant or the panel, never the Reader behind it.
{
  const listeners = {};
  const panel = {
    dataset: {}, scrollTop: 0, scrollHeight: 200, clientHeight: 200, overflowY: 'auto',
    contains(element) { return element === this || element === child; },
    addEventListener(type, handler, options) { listeners[type] = { handler, options }; },
  };
  const child = { parentElement: panel, scrollTop: 0, scrollHeight: 100, clientHeight: 100, overflowY: 'visible', closest() { return null; } };
  const sandbox = { document: { querySelectorAll() { return [panel]; } }, getComputedStyle: (element) => element };
  vm.createContext(sandbox);
  vm.runInContext(`${extractFunction('bindSettingsScrollContainment')}\nbindSettingsScrollContainment();`, sandbox);
  const emit = (type, y, count = 1, x = 50) => {
    const event = { target: child, touches: Array.from({ length: count }, () => ({ clientX: x, clientY: y })), cancelable: true, prevented: false, stopped: false,
      preventDefault() { this.prevented = true; }, stopPropagation() { this.stopped = true; } };
    listeners[type].handler(event);
    assert.equal(event.stopped, true, `${type} stays inside Settings`);
    return event.prevented;
  };
  const drag = (start, end) => { emit('touchstart', start); return emit('touchmove', end); };
  assert.equal(listeners.touchmove.options.passive, false);
  assert.equal(drag(100, 50), true, 'short panel blocks upward drag');
  assert.equal(drag(100, 150), true, 'short panel blocks downward drag');
  panel.scrollHeight = 500;
  assert.equal(drag(100, 50), false, 'long panel can scroll down');
  assert.equal(drag(100, 150), true, 'top edge blocks scroll escape');
  panel.scrollTop = 300;
  assert.equal(drag(100, 50), true, 'bottom edge blocks scroll escape');
  assert.equal(drag(100, 150), false, 'long panel can scroll back up');
  child.overflowY = 'auto'; child.scrollHeight = 300;
  assert.equal(drag(100, 50), false, 'nested choices can scroll even at panel bottom');
  child.scrollTop = 200;
  assert.equal(drag(100, 50), true, 'nested and panel bottom cannot leak');
  emit('touchstart', 100, 2);
  assert.equal(emit('touchmove', 50, 2), false, 'pinch remains native');
  emit('touchstart', 100);
  emit('touchmove', 90, 2);
  assert.equal(emit('touchmove', 50), false, 'pinch ending with one finger is not a new drag');
  child.closest = () => ({});
  emit('touchstart', 100);
  assert.equal(emit('touchmove', 102, 1, 100), false, 'horizontal range adjustment remains native');
  emit('touchcancel', 100, 0);
  assert.equal(emit('touchmove', 50), false, 'cancel clears tracking');
  assert.match(styles, /\.mobile-settings-popover\s*\{[^}]*overscroll-behavior:\s*contain/);
  console.log('Settings touch scroll containment tests passed.');
}

// App choice controls must honor the live-game setup lock on both surfaces.
const lockedChoiceContext = vm.createContext({
  escapeHtml: value => String(value),
  settingsChoiceOptionContent: choice => choice.label,
});
vm.runInContext(settingsChoiceMarkupSource, lockedChoiceContext);
const lockedMarkup = lockedChoiceContext.settingsChoiceMarkup('triviaDifficultySelect', 'Hard', [
  { value: 'Easy', label: 'Easy' }, { value: 'Hard', label: 'Hard' },
], { ariaLabel: 'Difficulty', disabled: true });
assert.match(lockedMarkup, /<select[^>]*disabled aria-disabled="true"/);
assert.match(lockedMarkup, /<button[^>]*disabled aria-disabled="true"/);
const blockedMenuContext = vm.createContext({});
vm.runInContext(openSettingsChoiceMenuSource, blockedMenuContext);
blockedMenuContext.openSettingsChoiceMenu({
  disabled: true,
  closest: () => ({ querySelector: () => ({ disabled: true }) }),
});
console.log('Disabled app choice controls preserve the game setup lock.');
