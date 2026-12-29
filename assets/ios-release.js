// Only iOS builds with the native release sheet and StoreKit bridge participate.
(() => {
  const cap = window.Capacitor;
  if (cap?.getPlatform?.() !== "ios" || !cap.isPluginAvailable?.("BSBRelease")) return;
  const plugin = cap.Plugins?.BSBRelease || cap.registerPlugin("BSBRelease");
  const ordinaryLaunch = !location.search && !location.hash && ["/", "/index.html", "/offline.html"].includes(location.pathname);
  let timer;
  function cancel() { clearTimeout(timer); }
  for (const event of ["pointerdown", "keydown", "touchstart", "visibilitychange", "pagehide"]) {
    window.addEventListener(event, cancel, { capture: true, passive: true });
  }
  function idle() {
    return !document.hidden && !state.accountOpen && !state.settingsOpen && !state.tutorialActive
      && !state.tutorialIntroVisible && !state.pushPromptVisible && !state.passwordRecoveryMode
      && !state.sharedPassage && !window.BSBImportedReader?.isActive() && !window.BSBPresenter?.open
      && !window.bsbAmbient?.active() && !narrationSessionActive
      && !document.querySelector('dialog[open], [aria-modal="true"].open, .game-challenge-popup, #audioBible, input:focus, textarea:focus, [contenteditable=true]:focus');
  }
  function startup() {
    if (!ordinaryLaunch) return;
    if (state.tutorialIntroVisible) {
      plugin.highlights({ automatic: true, firstVisit: true }).catch(() => {});
      return;
    }
    // Leave time for a cold-launch shortcut or incoming share to take precedence.
    timer = setTimeout(() => {
      if (idle() && ["reader", "parallel"].includes(state.mode)) {
        plugin.highlights({ automatic: true }).catch(() => {});
      }
    }, 650);
  }
  function milestone() {
    cancel();
    if (!(state.streak?.totalDays >= 5) || window.bsbOffline?.active) return;
    const mode = state.mode;
    timer = setTimeout(() => {
      if (state.mode !== mode || !idle()) return;
      const plans = mode === "plans" && document.querySelector(".rp-inside .rp-schedule") && !window.BSBPlansView?.wallActive();
      const games = mode === "trivia" && !state.triviaGame && !state.gamesDrawerOpen;
      if (plans || games) plugin.review({ manual: false }).catch(() => {});
    }, 2500);
  }
  function actions() {
    return `<div class="settings-page-actions">
      <button class="ghost-btn" type="button" data-ios-highlights aria-haspopup="dialog">${icons.info}<span>What’s New</span></button>
      <button class="ghost-btn" type="button" data-ios-review>${icons.star}<span>Rate Big Screen Bible</span></button>
    </div>`;
  }
  document.addEventListener("click", event => {
    if (event.target.closest("[data-ios-highlights]")) plugin.highlights({ automatic: false }).catch(() => showToast("Couldn’t open What’s New."));
    if (event.target.closest("[data-ios-review]")) plugin.review({ manual: true }).catch(() => showToast("Couldn’t open the App Store."));
  });
  window.BSBReleaseUI = { startup, cancel, milestone, actions };
})();
