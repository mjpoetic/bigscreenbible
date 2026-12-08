import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../assets/bible-app.js", import.meta.url), "utf8");
const styles = readFileSync(new URL("../assets/bible-app.css", import.meta.url), "utf8");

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

assert.match(source, /gamesDrawerOpen: ""/);
assert.match(source, /state\.mode === "trivia" \? "trivia-shell" : ""/);
assert.match(source, /\["trivia", "Games", icons\.games\]/);
const pickerMarkup=vm.runInNewContext(`(${extractFunction("gamesModePickerMarkup")})()`,{state:{triviaGameType:"trivia"},coloringBookSelected:false,icons:{trivia:"trivia-icon"}});
assert.match(pickerMarkup,/data-trivia-mode="trivia"[^>]*>trivia-icon/);
assert.match(source, /id="gameSocialToggle"[\s\S]*?aria-controls="\$\{friendRequestCount \? "gameFriendRequestsDialog" : "gamesSocialDrawer"\}"/);
assert.match(source, /id="gameOptionsToggle"[\s\S]*?aria-controls="gamesOptionsDrawer"/);
assert.match(source, /id="gameControlsToggle"[\s\S]*?aria-controls="gamesControlsDrawer"/);
assert.match(source, /id="gameControlsToggle"[\s\S]{0,450}?\$\{icons\.controls\}/);
assert.match(source, /controls: '<svg[\s\S]*?<circle cx="15" cy="12" r="2"\/>/);
assert.match(source, /returnBack: '<svg[\s\S]*?M4 12h9a7 7 0 0 1 7 7/);
assert.match(source, /id="gameHintsToggle"[\s\S]*?aria-controls="gamesHintsDrawer"/);
assert.match(source, /class="trivia-start-dock"[\s\S]*?id="startTriviaGame"/);
// The desktop help disclosure cannot cover the second button in the start dock.
assert.match(styles, /grid-template-rows: auto minmax\(66px, auto\) 32px auto auto auto;/);
assert.match(styles, /\.trivia-reader\.is-setup \.games-setup-help-menu \{[^}]*grid-column: 1 \/ 5;/);
assert.match(styles, /\.trivia-reader\.is-setup \.games-setup-help-menu > summary \{ width: fit-content; \}/);
assert.match(source, /class="games-drawer games-options-drawer"[\s\S]*?role="dialog"/);
assert.match(source, /class="games-drawer games-social-drawer"[^>]*?role="dialog" aria-modal="true"/);
assert.match(source, /class="games-drawer games-controls-drawer"[\s\S]*?role="dialog"/);
assert.match(source, /class="games-drawer games-hints-drawer"[\s\S]*?role="dialog"/);
assert.match(source, /gamesUseDrawers \? 'role="dialog" aria-modal="true"' : 'role="region"'/);
assert.equal(source.match(/\$\{gameChallengeSetupCard\(\)\}/g)?.length, 1);
assert.match(source, /id="gamesSocialDrawer"[\s\S]*?role="tablist"[\s\S]*?id="socialGamePanel-friends"[\s\S]*?id="socialGamePanel-results"/);
assert.match(styles, /\.social-game-friend-picker \.challenge-setup-actions \{[^}]*position: sticky;[^}]*bottom: 0;/);
assert.match(source, /id="gameResultsMenu"/);
assert.match(styles, /\.games-drawer-shell\.open\.games-drawer-restored > \.games-drawer \{\s*animation: none;/);
assert.match(extractFunction("setGamesDrawer"), /renderPreservingReaderScroll\(\)/);
assert.match(extractFunction("setGamesDrawer"), /focus\(\{ preventScroll: true \}\)/);
assert.match(extractFunction("trapGamesDrawerFocus"), /event\.key === "Escape"/);
assert.match(extractFunction("trapGamesDrawerFocus"), /event\.key !== "Tab"/);
assert.match(extractFunction("centerActiveTriviaMode"), /tabs\.scrollLeft/);
assert.doesNotMatch(extractFunction("centerActiveTriviaMode"), /isGamesResponsiveScreen/);
assert.match(extractFunction("mountMobileGameControls"), /gamesActiveControlsBody/);
assert.match(extractFunction("mountMobileGameControls"), /gamesAnswerDialogBody/);
assert.match(extractFunction("mountMobileGameControls"), /gamesHintDrawerBody/);
assert.match(extractFunction("mountMobileGameControls"), /hintDestination\.append\(hints\)/);
assert.match(extractFunction("mountMobileGameControls"), /book-sprint-sound-toggle/);
assert.match(extractFunction("mountMobileGameControls"), /destination\.append\(bookSprintSound\)/);
assert.match(extractFunction("mountMobileGameControls"), /#checkBookSprint, #checkVerseOrder/);
assert.match(extractFunction("mountMobileGameControls"), /checkDock\.append\(orderingCheck\)/);
assert.match(extractFunction("mountMobileGameControls"), /game\.after\(checkDock\)/);
assert.match(extractFunction("mountMobileGameControls"), /querySelectorAll\(":scope > \.trivia-actions"\)/);
assert.match(extractFunction("mountMobileGameControls"), /\.trivia-feedback:not\(\.book-sprint-retry\)/);
assert.match(extractFunction("openGamesHints"), /hintMenuOpen = true/);
assert.match(extractFunction("updateTriviaModeScrollControls"), /canScrollNext/);
assert.match(extractFunction("scrollTriviaModes"), /tabs\.scrollBy/);
assert.match(source, /data-trivia-mode-scroll="1"[\s\S]*?aria-label="Show more games"/);
assert.match(source, /class="reference-rush-stage"/);
assert.match(source, /class="trivia-results-summary"/);
assert.match(source, /data-fragment-count="\$\{puzzle\.segments\.length\}" data-order-bank-drop/);
assert.match(source, /class="book-sprint-sound-icon"[\s\S]*?icons\.timer/);
assert.match(source, /class="book-sprint-sound-copy"[\s\S]*?Audible countdown/);
assert.match(extractFunction("startTriviaGame"), /state\.gamesDrawerOpen = ""/);
assert.match(extractFunction("switchMode"), /nextMode !== "trivia"[\s\S]*?state\.gamesDrawerOpen = ""/);
assert.match(extractFunction("triviaExitControl"), /games-menu-control[\s\S]*?icons\.returnBack[\s\S]*?Games menu/);
assert.match(extractFunction("crosswordGameView"), /games-menu-control crossword-menu-control[\s\S]*?icons\.returnBack[\s\S]*?Games menu/);

assert.match(styles, /\.games-drawer-shell,[\s\S]*?\.games-drawer-scroll \{[\s\S]*?display: contents;/);
assert.match(styles, /\.games-menu-control \{[\s\S]*?display: inline-flex;[\s\S]*?gap: 7px;/);
assert.match(styles, /\.games-menu-control svg \{[\s\S]*?width: 18px;[\s\S]*?height: 18px;/);
assert.match(styles, /#gameSocialToggle,\s*#gameControlsToggle \{[\s\S]*?display: inline-flex;/);
assert.match(styles, /\.games-drawer-shell:is\(\[data-games-drawer="social"\], \[data-games-drawer="controls"\]\) \{[\s\S]*?display: none;/);
assert.match(styles, /\.games-drawer-shell:is\(\[data-games-drawer="social"\], \[data-games-drawer="controls"\]\)\.open \{[\s\S]*?position: fixed;[\s\S]*?display: block;/);
assert.match(styles, /\.games-drawer-shell:is\(\[data-games-drawer="social"\], \[data-games-drawer="controls"\]\) \.games-drawer \{[\s\S]*?position: fixed;[\s\S]*?animation: gamesDrawerInRight/);
assert.match(styles, /\.trivia-reader\.is-setup \{[\s\S]*?overflow: hidden;/);
assert.match(source, /state\.focusMode \? `[\s\S]*?mobile-floating-settings \$\{state\.settingsOpen \? "active" : ""\}[\s\S]*?mobileFloatingSettings/);
assert.doesNotMatch(styles, /\.app-shell\.trivia-shell \.mobile-floating-settings\s*\{[^}]*display:\s*(?:inline-)?flex;/);
assert.match(styles, /\.app-shell\.trivia-shell \.footer-collapse-toggle \{[\s\S]*?left: 0;[\s\S]*?right: 0;/);
assert.match(styles, /\.trivia-setup \{[\s\S]*?grid-template-rows: auto minmax\(0, 1fr\) auto;/);
assert.match(styles, /\.trivia-mode-tabs \{[\s\S]*?grid-auto-flow: column;[\s\S]*?overflow-x: auto;/);
assert.match(styles, /\/\* Games keeps options inline on desktop[\s\S]*?\.trivia-mode-picker \{[\s\S]*?display: block;[\s\S]*?width: min\(900px, 100%\);/);
assert.match(styles, /\.trivia-mode-scroll-next \{[\s\S]*?right: 0;[\s\S]*?border-radius: 12px 0 0 12px;/);
assert.match(styles, /\.trivia-mode-scroll-previous \{[\s\S]*?left: 0;[\s\S]*?border-radius: 0 12px 12px 0;/);
assert.match(styles, /\.trivia-mode-scroll \{[\s\S]*?width: 34px;[\s\S]*?height: 44px;[\s\S]*?opacity: 0\.56;/);
assert.match(styles, /\.trivia-mode-scroll:hover,[\s\S]*?opacity: 1;/);
assert.match(styles, /\.trivia-mode-picker\.can-scroll-next::after \{[\s\S]*?right: 0;/);
assert.match(styles, /\.games-answer-overlay:not\(\[hidden\]\) \{[\s\S]*?place-items: center;/);
assert.match(styles, /\.games-answer-dialog-body #nextTriviaQuestion \{[\s\S]*?grid-row: 1;/);
assert.match(styles, /\.trivia-result-ring:not\(\.book-sprint-time-ring\) \{[\s\S]*?height: 128px;[\s\S]*?aspect-ratio: 1;/);
assert.match(styles, /\.trivia-start-dock \{[\s\S]*?display: grid;/);
assert.match(styles, /\.games-drawer-shell\.open \{[\s\S]*?position: fixed;/);
assert.match(styles, /@media \(max-width: 840px\) and \(orientation: portrait\) \{[\s\S]*?\.games-options-drawer,\s*\.games-hints-drawer \{[\s\S]*?top: auto;[\s\S]*?left: 0;[\s\S]*?animation-name: gamesDrawerInBottom;/);
assert.doesNotMatch(styles, /\.games-options-drawer,\s*\.games-controls-drawer,\s*\.games-hints-drawer/);
assert.match(styles, /\.games-drawer-shell:is\(\[data-games-drawer="social"\], \[data-games-drawer="controls"\]\) \.games-drawer \{[\s\S]*?right: 0;[\s\S]*?animation: gamesDrawerInRight/);
assert.match(styles, /@media \(orientation: landscape\) and \(max-width: 1366px\) and \(max-height: 720px\) \{[\s\S]*?\.trivia-start-dock \{[\s\S]*?grid-column: 2;/);
assert.match(styles, /@media \(orientation: landscape\) and \(max-width: 1366px\) and \(max-height: 720px\) \{[\s\S]*?\.app-shell\.trivia-shell \{[\s\S]*?height: 100dvh;[\s\S]*?overflow: hidden;/);
assert.match(styles, /@media \(orientation: landscape\) and \(max-width: 1366px\) and \(max-height: 720px\) \{[\s\S]*?\.app-shell > \.main-grid\.trivia-grid \{[\s\S]*?height: auto;[\s\S]*?align-self: stretch;[\s\S]*?overflow: hidden;/);
assert.match(styles, /@media \(orientation: landscape\) and \(max-width: 1366px\) and \(max-height: 720px\) \{[\s\S]*?\.trivia-grid \.trivia-reader\.is-playing \{[\s\S]*?height: auto;[\s\S]*?overflow: hidden;/);
assert.match(styles, /@media \(orientation: landscape\) and \(max-width: 1366px\) and \(max-height: 720px\) \{[\s\S]*?\.games-answer-dialog \{[\s\S]*?width: min\(900px, 100%\);[\s\S]*?max-height: calc\(100dvh - 24px\);/);
assert.match(styles, /@media \(orientation: landscape\) and \(max-width: 1366px\) and \(max-height: 720px\) \{[\s\S]*?\.games-answer-dialog-body \{[\s\S]*?grid-template-columns: minmax\(0, 1fr\) minmax\(210px, 0\.38fr\);/);
assert.match(styles, /\.games-answer-dialog-body #nextTriviaQuestion \{[\s\S]*?grid-column: 1;[\s\S]*?grid-row: 1;/);
assert.match(styles, /\.reference-rush-stage \{[\s\S]*?grid-template-columns: minmax\(0, 1\.25fr\) minmax\(260px, 0\.75fr\);/);
assert.match(styles, /\.reference-rush-timer-meter \{[\s\S]*?grid-column: 2;[\s\S]*?grid-row: 1;/);
assert.match(styles, /\.trivia-reader\.is-playing \.trivia-results \{[\s\S]*?align-content: start;/);
assert.match(styles, /\.book-sprint-game \.book-sprint-meter \{[\s\S]*?grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);/);
assert.match(styles, /\.games-active-controls \.book-sprint-sound-toggle \{[\s\S]*?grid-template-columns: 40px minmax\(0, 1fr\) auto;/);
assert.match(styles, /\.games-active-controls \.book-sprint-sound-toggle \{[\s\S]*?width: 100%;/);
assert.match(styles, /\.games-active-controls \.book-sprint-sound-icon \{[\s\S]*?background: var\(--teal\);/);
assert.match(styles, /\.games-active-controls \.book-sprint-sound-toggle\[aria-pressed="true"\] \.book-sprint-sound-state/);
assert.match(styles, /\.ordering-check-dock \{[\s\S]*?flex: 0 0 auto;[\s\S]*?width: 100%;/);
assert.match(styles, /\.ordering-check-dock :is\(#checkBookSprint, #checkVerseOrder\) \{[\s\S]*?min-height: 48px;/);
assert.match(styles, /\.verse-order-game \{[\s\S]*?align-content: start;[\s\S]*?gap: 10px;/);
assert.match(styles, /\.verse-order-game h2 \{[\s\S]*?font-size: clamp\(21px, 5vw, 28px\);[\s\S]*?text-align: center;/);
assert.match(styles, /\.verse-order-game \.book-sprint-instructions \{[\s\S]*?font-size: clamp\(12px, 3\.2vw, 14px\);/);
assert.match(styles, /\.verse-order-game \.verse-fragment-bank:is\(\[data-fragment-count="5"\],[\s\S]*?grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);/);
assert.match(styles, /\.games-controls-drawer \{[\s\S]*?width: min\(300px, 76vw\);/);
assert.match(styles, /\.trivia-reader\.is-playing \.trivia-results-summary \{[\s\S]*?display: grid;/);
assert.match(styles, /--games-overlay-tint: rgba\(0, 0, 0, 0\.58\);/);
assert.match(styles, /@media \(prefers-reduced-motion: reduce\) \{[\s\S]*?animation-duration: 1ms !important;/);

console.log("Games mobile layout tests passed");

// Exercise the keyboard behavior without relying on browser default activation.
let advances = 0;
const nextAction = { click() { advances += 1; }, focus() {} };
const otherAction = { focus() {} };
const keyboardContext = vm.createContext({
  isTypingTarget: target => Boolean(target.typing),
  document: { activeElement: nextAction },
});
vm.runInContext(extractFunction("handleGamesAnswerKeydown"), keyboardContext);
function answerKey(overrides = {}, action = nextAction) {
  const event = {
    key: "Enter", target: { closest: () => action },
    currentTarget: { querySelector: () => nextAction, querySelectorAll: () => [nextAction, otherAction] },
    preventDefault() { this.prevented = true; }, stopPropagation() {}, ...overrides,
  };
  keyboardContext.handleGamesAnswerKeydown(event);
  return event;
}
assert.equal(answerKey().prevented, true);
assert.equal(advances, 1);
assert.equal(answerKey({ repeat: true }).prevented, true);
assert.equal(advances, 1, "Holding Enter must not advance repeatedly");
for (const flag of ["isComposing", "metaKey", "ctrlKey", "altKey"]) answerKey({ [flag]: true });
answerKey({}, otherAction);
answerKey({ target: { typing: true } });
assert.equal(advances, 1, "Other controls, typing and modified Enter keep their own behavior");
answerKey({}, null);
assert.equal(advances, 2, "Enter from popup content activates Next");
assert.equal(answerKey({ key: "Tab", shiftKey: true }).prevented, true);
keyboardContext.document.activeElement = otherAction;
assert.equal(answerKey({ key: "Tab" }).prevented, true);
console.log("Game answer popup keyboard checks passed");

// Number keys use the same buttons as pointer input, including disabled hints.
let chosen = [];
let visibleModal = false;
const choiceButtons = Array.from({ length: 4 }, (_, index) => ({
  disabled: false,
  getClientRects: () => [1],
  click() { chosen.push(index); },
}));
const choiceState = { mode: "trivia", triviaGame: { type: "trivia" } };
const choiceContext = vm.createContext({
  state: choiceState,
  isTypingTarget: target => Boolean(target?.typing),
  document: {
    querySelectorAll(selector) {
      if (selector.startsWith("dialog")) return [{ getClientRects: () => visibleModal ? [1] : [] }];
      const expected = { trivia: "[data-trivia-answer]", "who-said-it": "[data-who-answer]", "reference-rush": "[data-reference-answer]" };
      assert.equal(selector, expected[choiceState.triviaGame.type || "trivia"]);
      return choiceButtons;
    },
  },
});
vm.runInContext(extractFunction("handleGamesChoiceKeydown"), choiceContext);
assert.match(extractFunction("handleGlobalShortcuts"), /handleGamesChoiceKeydown\(event\)/);
function choiceKey(overrides = {}) {
  const event = { key: "1", target: {}, preventDefault() { this.prevented = true; }, ...overrides };
  choiceContext.handleGamesChoiceKeydown(event);
  return event;
}
for (const type of ["trivia", "who-said-it", "reference-rush", undefined]) {
  choiceState.triviaGame.type = type;
  chosen = [];
  for (const key of ["1", "2", "3", "4"]) assert.equal(choiceKey({ key }).prevented, true);
  assert.deepEqual(chosen, [0, 1, 2, 3]);
}
chosen = [];
for (const flag of ["repeat", "isComposing", "metaKey", "ctrlKey", "altKey", "shiftKey", "defaultPrevented"]) choiceKey({ [flag]: true });
choiceKey({ target: { typing: true } });
for (const key of ["0", "5", "Enter", "ArrowDown"]) choiceKey({ key });
visibleModal = true;
choiceKey();
visibleModal = false;
for (const flag of ["gamesDrawerOpen", "settingsOpen", "accountOpen"]) {
  choiceState[flag] = true;
  choiceKey();
  choiceState[flag] = false;
}
choiceState.mode = "reader";
choiceKey();
choiceState.mode = "trivia";
choiceState.triviaGame.complete = true;
choiceKey();
choiceState.triviaGame.complete = false;
for (const type of ["crossword", "hidden-word", "book-sprint", "verse-order", "word-search"]) {
  choiceState.triviaGame.type = type;
  choiceKey();
}
choiceState.triviaGame.type = "trivia";
choiceButtons[0].disabled = true;
choiceKey();
assert.deepEqual(chosen, [], "Typing, modifiers, held keys, overlays, other games, and disabled answers are ignored");
choiceKey({ key: "2", code: "Numpad2" });
assert.deepEqual(chosen, [1], "Eliminating answer 1 does not remap answer 2, including numpad input");
console.log("Game number-key answer checks passed");

for (const responsive of [false, true]) {
  for (const type of ["trivia", "who-said-it", "reference-rush", "verse-order", "book-sprint", "hidden-word"]) {
    const feedback = {};
    const actions = {};
    const overlay = { hidden: true };
    let mounted = [];
    const nodes = {
      gamesActiveControlsBody: {}, gamesHintDrawerBody: {}, gamesAnswerOverlay: overlay,
      gamesAnswerDialogBody: { append(...items) { mounted = items; } },
    };
    const context = vm.createContext({
      state: { mode: "trivia", triviaGame: { type, complete: false } },
      isGamesResponsiveScreen: () => responsive,
      requestAnimationFrame() {},
      document: {
        getElementById: id => nodes[id],
        querySelector: () => ({ querySelector: selector => selector.includes("trivia-feedback") ? feedback : actions }),
      },
    });
    vm.runInContext(extractFunction("mountMobileGameControls"), context);
    context.mountMobileGameControls();
    assert.equal(overlay.hidden, false, `${type} answer popup on responsive=${responsive}`);
    assert.deepEqual(mounted, [feedback, actions]);
  }
}
console.log("All six games mount answer popups on desktop and responsive layouts");

// Switching games preserves the rail unless the selected tab needs revealing.
{
  const tabs = {
    scrollLeft: 0,
    getBoundingClientRect: () => ({ left: 50, right: 350 }),
    querySelector: () => active,
  };
  let left = 160;
  const active = { getBoundingClientRect: () => ({ left: left - tabs.scrollLeft, right: left + 100 - tabs.scrollLeft }) };
  const context = vm.createContext({ document: { querySelector: () => tabs }, updateTriviaModeScrollControls() {} });
  vm.runInContext(extractFunction("centerActiveTriviaMode"), context);
  context.centerActiveTriviaMode(80);
  assert.equal(tabs.scrollLeft, 80, "A visible selection must not recenter the rail");
  left = 400;
  context.centerActiveTriviaMode(80);
  assert.equal(tabs.scrollLeft, 150, "Reveal only the obscured right edge");
  left = 90;
  context.centerActiveTriviaMode(80);
  assert.equal(tabs.scrollLeft, 40, "Reveal only the obscured left edge");
}

// Responsive mounting preserves the actual exit control (including live locks),
// and leaves the primary ordering action outside the secondary Controls drawer.
for (const type of ["trivia", "who-said-it", "reference-rush", "hidden-word", "word-search", "book-sprint", "verse-order"]) {
  for (const menuKind of ["menu", "end-challenge", "live-lock"]) {
    const menu = { kind: menuKind };
    const check = ["book-sprint", "verse-order"].includes(type) ? {} : null;
    const countdown = type === "reference-rush" ? {} : null;
    const score = {};
    const progressChildren = [];
    const menuChildren = [];
    const drawerChildren = [];
    let dock = null;
    const controls = { append: (...items) => drawerChildren.push(...items) };
    const nodes = {
      gamesActiveControlsBody: controls, gamesHintDrawerBody: { append() {} },
      gamesAnswerDialogBody: { append() {} }, gamesAnswerOverlay: { hidden: true },
      gamesPlayMenu: { append: item => menuChildren.push(item) },
    };
    const game = {
      querySelector(selector) {
        if (selector.includes(".games-menu-control")) return menu;
        if (selector === ".trivia-progress") return { append: item => progressChildren.push(item) };
        if (selector === ".reference-rush-timer-meter") return countdown;
        if (selector === "#checkBookSprint, #checkVerseOrder") return check;
        return null;
      },
      querySelectorAll: () => [], after: node => { dock = node; },
    };
    const viewportProperties = {};
    const context = vm.createContext({
      state: { mode: "trivia", triviaGame: { type, complete: false } },
      window: { visualViewport: { height: 410, offsetTop: 12 } },
      isGamesResponsiveScreen: () => true,
      document: {
        getElementById: id => nodes[id],
        querySelector(selector) {
          if (selector === ".trivia-reader.is-playing") return { style: { setProperty: (key, value) => { viewportProperties[key] = value; } } };
          if (selector.includes("trivia-score-chip")) return score;
          return game;
        },
        createElement: () => ({ append: item => { assert.equal(item, check); } }),
      },
    });
    vm.runInContext(extractFunction("updateGamesPlayViewport"), context);
    vm.runInContext(extractFunction("mountMobileGameControls"), context);
    context.mountMobileGameControls();
    assert.deepEqual(menuChildren, [menu], `${type} preserves ${menuKind} in the visible menu slot`);
    assert.equal(Boolean(dock), Boolean(check));
    assert.equal(drawerChildren.includes(check), false);
    assert.equal(progressChildren.includes(countdown), Boolean(countdown));
    assert.equal(progressChildren.includes(score), ["trivia", "who-said-it", "hidden-word"].includes(type));
    assert.equal(viewportProperties["--games-viewport-height"], "410px");
    assert.equal(viewportProperties["--games-viewport-top"], "12px");
  }
}
console.log("Expanded play navigation, live locks, ordering dock and keyboard viewport checks passed");

// iOS keyboard resizing and panning must reveal the passage field inside
// the options scroller without moving focus or rebuilding the setup.
{
  const properties = {};
  const scroller = {
    scrollTop: 0,
    getBoundingClientRect: () => ({ top: 70, bottom: 470 }),
  };
  let field = { top: 580, bottom: 624 };
  const input = {
    isConnected: true,
    closest: () => scroller,
    getBoundingClientRect: () => field,
  };
  const viewport = { height: 400, offsetTop: 70 };
  const document = {
    activeElement: input,
    querySelector: () => ({ style: { setProperty: (key, value) => { properties[key] = value; } } }),
    getElementById: () => input,
  };
  const context = vm.createContext({
    document, window: { visualViewport: viewport },
    requestAnimationFrame: callback => callback(),
    getComputedStyle: () => ({ overflowY: "auto" }),
  });
  vm.runInContext(extractFunction("updateGamesOptionsViewport"), context);
  context.updateGamesOptionsViewport();
  assert.equal(properties["--games-options-height"], "400px");
  assert.equal(properties["--games-options-top"], "70px");
  assert.equal(scroller.scrollTop, 166);
  field = { top: 50, bottom: 94 };
  context.updateGamesOptionsViewport();
  assert.equal(scroller.scrollTop, 134);
  document.activeElement = null;
  viewport.height = 844;
  viewport.offsetTop = 0;
  context.updateGamesOptionsViewport();
  assert.equal(properties["--games-options-height"], "844px");
  assert.equal(scroller.scrollTop, 134);
}
console.log("Game passage keyboard resize, pan and dismissal checks passed");
