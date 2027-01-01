/* =========================================================================
   Mockup-only overlay script for previewing the proposed update notice
   toaster directly inside the real, unmodified Big Screen Bible app.
   Production JS/CSS/HTML files are never edited.
   ========================================================================= */
(() => {
  "use strict";

  const INITIAL_PUBLISHED = "2026.12.30.3";
  const model = {
    variant: "single",        // single | twin | offer
    surface: "offline",       // offline | adaptive
    position: "center",       // center | right
    motion: "normal",         // normal | slow | reduce
    publishedVersion: INITIAL_PUBLISHED,
    dismissedVersion: "",
    updateAvailable: true,
    compact: false,
    optionsExpanded: false,
    updating: false,
    timerDuration: 6000,      // 6s demo default (production is 90s)
    compareCurrent: false,
    showOfflineSample: false,
    panelOpen: window.innerWidth >= 1100,
  };

  let idleTimer = 0;
  let idleRaf = 0;
  let idleStartedAt = 0;
  let updateSimTimer = 0;
  let exitTimer = 0;
  let isExiting = false;
  let syncInterval = 0;

  let toastEl = null;
  let toggleBtn = null;
  let titleEl = null;
  let subEl = null;
  let actionBtn = null;
  let laterBtn = null;
  let offlineSampleEl = null;
  let stateBadge = null;
  let timerStatus = null;
  let timerFill = null;

  // Keep manual/background version checks inside this local mockup session
  // pinned to the simulated published version without touching app-version.json.
  const nativeFetch = window.fetch?.bind(window);
  if (nativeFetch) {
    window.fetch = async (input, init) => {
      try {
        const rawUrl = typeof input === "string" ? input : input?.url || "";
        const url = new URL(rawUrl, window.location.href);
        if (url.origin === window.location.origin && url.pathname.endsWith("/app-version.json")) {
          return new Response(JSON.stringify({ version: model.publishedVersion }), {
            status: 200,
            headers: { "content-type": "application/json" },
          });
        }
      } catch {}
      return nativeFetch(input, init);
    };
  }

  function bumpPatchVersion(version) {
    const parts = String(version || INITIAL_PUBLISHED).split(".").map((n) => Number(n) || 0);
    parts[parts.length - 1] += 1;
    return parts.join(".");
  }

  function animScale() {
    return model.motion === "slow" ? 3 : model.motion === "reduce" ? 0 : 1;
  }

  function appState() {
    try {
      return typeof state !== "undefined" && state ? state : null;
    } catch {
      return null;
    }
  }

  function pushRealAppState() {
    const s = appState();
    if (!s) return;
    s.appUpdateAvailable = model.updateAvailable;
    s.appUpdateVersion = model.publishedVersion;
    s.appUpdateBusy = model.updating;
    s.appUpdateRefreshing = model.updating;
    try {
      if (typeof syncAppUpdateNotification === "function") syncAppUpdateNotification();
    } catch {}
  }

  function isMobilePortraitSettingsOpen() {
    return window.matchMedia("(max-width: 840px) and (orientation: portrait)").matches
      && Boolean(document.querySelector(".app-shell .mobile-settings-popover"));
  }

  function appAllowsNotice() {
    if (!document.querySelector(".app-shell")) return false;
    const s = appState();
    if (!s) return true;
    return document.visibilityState === "visible"
      && s.mode !== "big"
      && !(s.mode === "trivia" && s.triviaGame && !s.triviaGame.complete)
      && !s.tutorialActive
      && !s.tutorialIntroVisible
      && !s.streakPopupVisible
      && !isMobilePortraitSettingsOpen();
  }

  function shouldShowNewToast() {
    return !model.compareCurrent
      && model.updateAvailable
      && model.publishedVersion !== model.dismissedVersion
      && appAllowsNotice();
  }

  function clearIdleTimer() {
    window.clearTimeout(idleTimer);
    window.cancelAnimationFrame(idleRaf);
    idleTimer = 0;
    idleRaf = 0;
    idleStartedAt = 0;
  }

  function isPointerOrFocusInside() {
    if (!toastEl) return false;
    const canHover = window.matchMedia("(hover: hover)").matches;
    return (canHover && toastEl.matches(":hover")) || toastEl.contains(document.activeElement);
  }

  function updateTimerUi() {
    if (!timerStatus || !timerFill) return;
    if (!shouldShowNewToast() || model.compact || model.updating || model.timerDuration === 0) {
      timerFill.style.width = "0%";
      timerStatus.textContent = model.updating ? "Busy (paused)"
        : model.compact ? "Collapsed"
        : model.timerDuration === 0 ? "Off"
        : model.compareCurrent ? "Comparing old"
        : "Hidden";
      return;
    }
    if (!idleStartedAt) {
      timerStatus.textContent = "Paused";
      return;
    }
    const elapsed = performance.now() - idleStartedAt;
    const pct = Math.max(0, Math.min(100, (elapsed / model.timerDuration) * 100));
    timerFill.style.width = `${pct}%`;
    const remaining = Math.max(0, (model.timerDuration - elapsed) / 1000);
    timerStatus.textContent = `${remaining.toFixed(1)}s`;
    if (elapsed < model.timerDuration) {
      idleRaf = window.requestAnimationFrame(updateTimerUi);
    }
  }

  function scheduleIdleCollapse(reset = false) {
    if (reset) clearIdleTimer();
    if (!shouldShowNewToast() || model.compact || model.updating || model.timerDuration === 0) {
      clearIdleTimer();
      updateTimerUi();
      return;
    }
    if (isPointerOrFocusInside()) {
      clearIdleTimer();
      if (timerFill) timerFill.style.width = "0%";
      if (timerStatus) timerStatus.textContent = "Paused";
      return;
    }
    if (idleTimer) return;
    idleStartedAt = performance.now();
    idleTimer = window.setTimeout(() => {
      clearIdleTimer();
      if (!shouldShowNewToast() || model.compact || model.updating) return;
      if (isPointerOrFocusInside()) {
        scheduleIdleCollapse(true);
        return;
      }
      model.compact = true;
      model.optionsExpanded = false;
      renderMockup();
    }, model.timerDuration);
    updateTimerUi();
  }

  function positionAboveAppChrome() {
    if (!toastEl) return;
    const footer = document.querySelector(".footer-region");
    const footerRect = footer?.getBoundingClientRect();
    const s = appState() || {};
    const footerVisible = Boolean(
      footerRect
      && footerRect.height > 0
      && footerRect.top < window.innerHeight - 2
      && !footer.classList.contains("collapsed")
      && !s.focusMode
      && !s.footerCollapsed,
    );
    const baseBottom = footerVisible
      ? Math.ceil(window.innerHeight - footerRect.top) + 8
      : Math.max(12, 0);

    // Position the sample offline pill using the exact same formula as syncOfflineStatus().
    if (offlineSampleEl) {
      offlineSampleEl.hidden = !model.showOfflineSample || !appAllowsNotice();
      offlineSampleEl.style.bottom = `${baseBottom}px`;
    }

    // Stack above whichever offline pill is visible (real or simulated sample).
    let targetBottom = baseBottom;
    if (model.position === "center") {
      const activeOffline = [
        document.getElementById("offlineReaderStatus"),
        offlineSampleEl,
      ].find((el) => el && !el.hidden && el.getBoundingClientRect().height > 0);
      if (activeOffline) {
        const offlineRect = activeOffline.getBoundingClientRect();
        targetBottom = Math.ceil(window.innerHeight - offlineRect.top) + 8;
      }
    }

    // In the right-corner slot, lift slightly above the app's scroll-down button if present.
    if (model.position === "right") {
      const jumpBtn = document.querySelector(".reader-page-button.next, .scroll-bottom-btn, [data-scroll-bottom]");
      const jumpRect = jumpBtn?.getBoundingClientRect();
      if (jumpRect && jumpRect.height > 0 && jumpRect.right > window.innerWidth - 96 && jumpRect.bottom > window.innerHeight - 130) {
        targetBottom = Math.max(targetBottom, Math.ceil(window.innerHeight - jumpRect.top) + 8);
      }
    }

    toastEl.style.bottom = `${targetBottom}px`;
  }

  function renderMockup() {
    if (!toastEl) return;
    document.documentElement.dataset.utMockupActive = model.compareCurrent ? "false" : "true";
    document.documentElement.dataset.utMotion = model.motion;
    toastEl.style.setProperty("--ut-scale", String(animScale() || 1));

    const visible = shouldShowNewToast();
    toastEl.hidden = !visible && !isExiting;
    toastEl.dataset.variant = model.variant;
    toastEl.dataset.surface = model.surface;
    toastEl.dataset.position = model.position;
    toastEl.classList.toggle("is-compact", model.compact && !model.updating);
    toastEl.classList.toggle("is-options", model.variant === "twin" && model.optionsExpanded && !model.compact && !model.updating);
    toastEl.classList.toggle("is-updating", model.updating);

    const showLater = !model.updating && (
      model.variant === "single"
      || model.variant === "offer"
      || (model.variant === "twin" && model.optionsExpanded)
    );
    laterBtn.hidden = !showLater;

    if (model.updating) {
      titleEl.textContent = "Updating…";
      actionBtn.hidden = true;
      toggleBtn.setAttribute("aria-label", "Updating app");
      toggleBtn.setAttribute("aria-expanded", "true");
    } else {
      actionBtn.hidden = false;
      actionBtn.disabled = false;
      if (model.variant === "offer" || (model.variant === "twin" && model.optionsExpanded)) {
        titleEl.textContent = "An update is ready";
        actionBtn.textContent = "Update now";
      } else {
        titleEl.textContent = "Update ready";
        actionBtn.textContent = "Update";
      }
      subEl.textContent = `Version ${model.publishedVersion}`;
      toggleBtn.setAttribute("aria-expanded", String(!model.compact));
      toggleBtn.setAttribute(
        "aria-label",
        model.compact ? "Update available. Show update options" : "Collapse update notice",
      );
    }

    positionAboveAppChrome();

    if (stateBadge) {
      stateBadge.textContent = model.updating ? "updating"
        : model.compareCurrent ? "comparing old"
        : !model.updateAvailable ? "up to date"
        : model.publishedVersion === model.dismissedVersion ? "dismissed"
        : !visible ? "deferred"
        : model.compact ? "bubble"
        : model.variant === "twin" && model.optionsExpanded ? "options"
        : "expanded";
    }

    if (visible && !model.compact && !model.updating) {
      scheduleIdleCollapse();
    } else {
      clearIdleTimer();
      updateTimerUi();
    }
  }

  function replayArrival() {
    window.clearTimeout(exitTimer);
    window.clearTimeout(updateSimTimer);
    isExiting = false;
    model.compareCurrent = false;
    const compareChk = document.getElementById("utCompareChk");
    if (compareChk) compareChk.checked = false;
    model.updateAvailable = true;
    model.dismissedVersion = "";
    model.compact = false;
    model.optionsExpanded = false;
    model.updating = false;
    pushRealAppState();
    toastEl.classList.remove("is-arriving", "is-exiting");
    renderMockup();
    void toastEl.offsetWidth;
    toastEl.classList.add("is-arriving");
    scheduleIdleCollapse(true);
  }

  function dismissWithLater() {
    if (!shouldShowNewToast() || model.updating || isExiting) return;
    clearIdleTimer();
    isExiting = true;
    model.dismissedVersion = model.publishedVersion;
    const exitMs = model.motion === "reduce" ? 0 : 220 * animScale();
    toastEl.classList.remove("is-arriving");
    toastEl.classList.add("is-exiting");
    exitTimer = window.setTimeout(() => {
      isExiting = false;
      toastEl.classList.remove("is-exiting");
      renderMockup();
      const settings = [...document.querySelectorAll(".app-shell :is(#settingsToggle, #mobileFloatingSettings, #mobileControlsToggle)")]
        .find((btn) => btn.getClientRects().length);
      settings?.focus({ preventScroll: true });
    }, exitMs);
  }

  function simulateUpdate() {
    if (!model.updateAvailable || model.updating) return;
    clearIdleTimer();
    model.compact = false;
    model.optionsExpanded = false;
    model.updating = true;
    pushRealAppState();
    renderMockup();

    updateSimTimer = window.setTimeout(() => {
      const targetVersion = model.publishedVersion;
      model.updateAvailable = false;
      model.dismissedVersion = "";
      isExiting = true;
      toastEl.classList.remove("is-arriving");
      toastEl.classList.add("is-exiting");
      const exitMs = model.motion === "reduce" ? 0 : 220 * animScale();
      exitTimer = window.setTimeout(() => {
        isExiting = false;
        model.updating = false;
        toastEl.classList.remove("is-exiting");
        pushRealAppState();
        renderMockup();
        try {
          if (typeof showToast === "function") {
            showToast(`Updated to version ${targetVersion}`);
          }
        } catch {}
      }, exitMs);
    }, 1600);
  }

  function publishNewVersion() {
    model.publishedVersion = bumpPatchVersion(model.publishedVersion);
    model.updateAvailable = true;
    model.dismissedVersion = "";
    model.updating = false;
    model.compact = false;
    model.optionsExpanded = false;
    replayArrival();
  }

  function buildToastAndPanel() {
    // 1. Sample offline pill (uses exact production .offline-reader-status classes)
    offlineSampleEl = document.createElement("div");
    offlineSampleEl.id = "utMockupOfflineSample";
    offlineSampleEl.className = "offline-reader-status";
    offlineSampleEl.hidden = true;
    offlineSampleEl.innerHTML = `<button class="offline-toggle" type="button" aria-label="Offline reader (sample)" aria-expanded="true">
      <svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M2 2l20 20M2 8q2-2 4-2M10 5q7-1 12 3M5 12q2-2 5-2M15 10l4 2M8.5 16q3.5-3 7 0M12 20h.1"/></svg>
      </button><span role="status">Offline reader</span>
      <button type="button" data-offline-sample-noop>Return Online</button>`;
    offlineSampleEl.querySelector(".offline-toggle").addEventListener("click", () => {
      const compact = offlineSampleEl.classList.toggle("is-compact");
      offlineSampleEl.querySelector(".offline-toggle").setAttribute("aria-expanded", String(!compact));
      positionAboveAppChrome();
    });
    document.body.appendChild(offlineSampleEl);

    // 2. Proposed update toaster (placed in body, matching #offlineReaderStatus)
    toastEl = document.createElement("section");
    toastEl.id = "utMockupToast";
    toastEl.className = "is-arriving";
    toastEl.setAttribute("aria-label", "App update");
    toastEl.innerHTML = `
      <button class="ut-toggle" type="button" aria-label="Collapse update notice" aria-expanded="true">
        <svg class="ut-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M21 12a9 9 0 0 1-15.4 6.4L3 16"/>
          <path d="M3 12a9 9 0 0 1 15.4-6.4L21 8"/>
          <path d="M21 3v5h-5"/>
          <path d="M3 21v-5h5"/>
        </svg>
        <span class="ut-dot" aria-hidden="true"></span>
      </button>
      <span class="ut-label" role="status" aria-live="polite">
        <span class="ut-title">Update ready</span>
        <span class="ut-sub">Version ${INITIAL_PUBLISHED}</span>
      </span>
      <button class="ut-action" type="button">Update</button>
      <button class="ut-later" type="button" aria-label="Later — hide until next update">
        <span class="ut-later-text">Later</span>
        <svg class="ut-later-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">
          <path d="M18 6L6 18M6 6l12 12"/>
        </svg>
      </button>
      <div class="ut-progress" aria-hidden="true"></div>
    `;
    toggleBtn = toastEl.querySelector(".ut-toggle");
    titleEl = toastEl.querySelector(".ut-title");
    subEl = toastEl.querySelector(".ut-sub");
    actionBtn = toastEl.querySelector(".ut-action");
    laterBtn = toastEl.querySelector(".ut-later");

    toggleBtn.addEventListener("click", () => {
      if (model.updating) return;
      if (model.compact) {
        model.compact = false;
        if (model.variant === "twin") model.optionsExpanded = true;
        renderMockup();
        scheduleIdleCollapse(true);
        window.setTimeout(() => {
          if (!model.compact && !model.updating) actionBtn.focus({ preventScroll: true });
        }, model.motion === "reduce" ? 0 : 120);
      } else {
        model.compact = true;
        model.optionsExpanded = false;
        renderMockup();
      }
    });
    actionBtn.addEventListener("click", simulateUpdate);
    laterBtn.addEventListener("click", dismissWithLater);
    toastEl.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && !model.compact && !model.updating) {
        model.compact = true;
        model.optionsExpanded = false;
        renderMockup();
        toggleBtn.focus({ preventScroll: true });
      }
    });
    for (const evt of ["pointerenter", "pointermove", "focusin"]) {
      toastEl.addEventListener(evt, () => scheduleIdleCollapse(true));
    }
    for (const evt of ["pointerleave", "focusout"]) {
      toastEl.addEventListener(evt, () => window.setTimeout(() => scheduleIdleCollapse(true), 20));
    }
    document.body.appendChild(toastEl);

    // 3. Minimal floating Mockup toggle + control popover
    const wrap = document.createElement("div");
    wrap.id = "utMockupPanelWrap";
    wrap.innerHTML = `
      <button id="utMockupPanelToggle" type="button" aria-expanded="${model.panelOpen}" aria-controls="utMockupPanel">
        <span class="ut-chip-dot" aria-hidden="true"></span>
        <span>Toast Mockup</span>
      </button>
      <div id="utMockupPanel" ${model.panelOpen ? "" : "hidden"}>
        <div class="utp-head">
          <strong>Update Toast Mockup</strong>
          <span class="utp-state" id="utStateBadge">expanded</span>
        </div>

        <div class="utp-group">
          <div class="utp-label"><span>Variant</span></div>
          <div class="utp-row" data-ut-group="variant">
            <button class="utp-btn active" type="button" data-ut-variant="single">Single-Row</button>
            <button class="utp-btn" type="button" data-ut-variant="twin">Offline Twin</button>
            <button class="utp-btn" type="button" data-ut-variant="offer">Two-Row</button>
          </div>
        </div>

        <div class="utp-group">
          <div class="utp-label"><span>Actions</span></div>
          <div class="utp-grid">
            <button class="utp-btn primary" type="button" id="utReplayBtn">Replay</button>
            <button class="utp-btn" type="button" id="utCompactBtn">Bubble / Open</button>
            <button class="utp-btn" type="button" id="utRunUpdateBtn">Run Update…</button>
            <button class="utp-btn" type="button" id="utLaterBtn">Tap Later</button>
          </div>
          <button class="utp-btn" type="button" id="utBumpBtn">Publish Newer Version</button>
        </div>

        <div class="utp-group">
          <div class="utp-label"><span>Auto-collapse</span><span id="utTimerStatus">Idle</span></div>
          <div class="utp-timer-track"><div class="utp-timer-fill" id="utTimerFill"></div></div>
          <div class="utp-row" data-ut-group="timer">
            <button class="utp-btn active" type="button" data-ut-timer="6000">6s demo</button>
            <button class="utp-btn" type="button" data-ut-timer="12000">12s</button>
            <button class="utp-btn" type="button" data-ut-timer="90000">90s prod</button>
            <button class="utp-btn" type="button" data-ut-timer="0">Off</button>
          </div>
        </div>

        <div class="utp-group">
          <div class="utp-label"><span>Surface</span></div>
          <div class="utp-row" data-ut-group="surface">
            <button class="utp-btn active" type="button" data-ut-surface="offline">Offline Pill</button>
            <button class="utp-btn" type="button" data-ut-surface="adaptive">Adaptive Glass</button>
          </div>
        </div>

        <div class="utp-group">
          <div class="utp-label"><span>Position</span></div>
          <div class="utp-row" data-ut-group="position">
            <button class="utp-btn active" type="button" data-ut-position="center">Bottom Center</button>
            <button class="utp-btn" type="button" data-ut-position="right">Bottom Right</button>
          </div>
        </div>

        <div class="utp-group">
          <div class="utp-label"><span>Motion</span></div>
          <div class="utp-row" data-ut-group="motion">
            <button class="utp-btn active" type="button" data-ut-motion="normal">Normal</button>
            <button class="utp-btn" type="button" data-ut-motion="slow">Slow 3×</button>
            <button class="utp-btn" type="button" data-ut-motion="reduce">Reduce</button>
          </div>
        </div>

        <div class="utp-group">
          <label class="utp-toggle"><span>Show current notice</span><input type="checkbox" id="utCompareChk" /></label>
          <label class="utp-toggle"><span>Show sample offline pill</span><input type="checkbox" id="utOfflineChk" /></label>
        </div>

        <p class="utp-note">Running on the unmodified app. Use the app’s own Settings, themes, Focus mode, Big Screen, and Games to test real coexistence.</p>
      </div>
    `;
    document.body.appendChild(wrap);

    stateBadge = wrap.querySelector("#utStateBadge");
    timerStatus = wrap.querySelector("#utTimerStatus");
    timerFill = wrap.querySelector("#utTimerFill");

    const panel = wrap.querySelector("#utMockupPanel");
    const panelToggle = wrap.querySelector("#utMockupPanelToggle");
    panelToggle.addEventListener("click", () => {
      model.panelOpen = !model.panelOpen;
      panel.hidden = !model.panelOpen;
      panelToggle.setAttribute("aria-expanded", String(model.panelOpen));
    });

    function markActive(group, btn) {
      wrap.querySelectorAll(`[data-ut-group="${group}"] .utp-btn`).forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
    }

    wrap.querySelectorAll("[data-ut-variant]").forEach((btn) => {
      btn.addEventListener("click", () => {
        model.variant = btn.dataset.utVariant;
        model.compact = false;
        model.optionsExpanded = false;
        markActive("variant", btn);
        replayArrival();
      });
    });
    wrap.querySelectorAll("[data-ut-timer]").forEach((btn) => {
      btn.addEventListener("click", () => {
        model.timerDuration = Number(btn.dataset.utTimer);
        markActive("timer", btn);
        scheduleIdleCollapse(true);
      });
    });
    wrap.querySelectorAll("[data-ut-surface]").forEach((btn) => {
      btn.addEventListener("click", () => {
        model.surface = btn.dataset.utSurface;
        markActive("surface", btn);
        renderMockup();
      });
    });
    wrap.querySelectorAll("[data-ut-position]").forEach((btn) => {
      btn.addEventListener("click", () => {
        model.position = btn.dataset.utPosition;
        markActive("position", btn);
        replayArrival();
      });
    });
    wrap.querySelectorAll("[data-ut-motion]").forEach((btn) => {
      btn.addEventListener("click", () => {
        model.motion = btn.dataset.utMotion;
        markActive("motion", btn);
        renderMockup();
      });
    });

    wrap.querySelector("#utReplayBtn").addEventListener("click", replayArrival);
    wrap.querySelector("#utCompactBtn").addEventListener("click", () => {
      if (!shouldShowNewToast() || model.updating) return;
      model.compact = !model.compact;
      model.optionsExpanded = !model.compact && model.variant === "twin";
      renderMockup();
      if (!model.compact) scheduleIdleCollapse(true);
    });
    wrap.querySelector("#utRunUpdateBtn").addEventListener("click", simulateUpdate);
    wrap.querySelector("#utLaterBtn").addEventListener("click", dismissWithLater);
    wrap.querySelector("#utBumpBtn").addEventListener("click", publishNewVersion);

    wrap.querySelector("#utCompareChk").addEventListener("change", (e) => {
      model.compareCurrent = e.target.checked;
      pushRealAppState();
      renderMockup();
    });
    wrap.querySelector("#utOfflineChk").addEventListener("change", (e) => {
      model.showOfflineSample = e.target.checked;
      offlineSampleEl.classList.remove("is-compact");
      offlineSampleEl.querySelector(".offline-toggle").setAttribute("aria-expanded", "true");
      renderMockup();
    });
  }

  function start() {
    if (document.getElementById("utMockupToast")) return;
    buildToastAndPanel();
    pushRealAppState();
    renderMockup();
    window.addEventListener("resize", positionAboveAppChrome, { passive: true });
    window.addEventListener("scroll", positionAboveAppChrome, { passive: true, capture: true });
    document.addEventListener("visibilitychange", renderMockup);
    // Lightweight sync so switching real app modes, footer collapse, Focus mode,
    // or portrait Settings automatically updates the mockup's visibility & offset.
    syncInterval = window.setInterval(() => {
      if (model.updateAvailable && !document.querySelector(".app-shell :is(#settingsToggle, #mobileFloatingSettings, #presentationSettingsToggle, #mobileControlsToggle).has-app-update")) {
        pushRealAppState();
      }
      positionAboveAppChrome();
      const shouldBeShown = shouldShowNewToast();
      if ((shouldBeShown && toastEl.hidden && !isExiting) || (!shouldBeShown && !toastEl.hidden && !isExiting)) {
        renderMockup();
      }
    }, 250);
  }

  function waitForApp() {
    const ready = () => Boolean(document.querySelector(".app-shell") && !document.querySelector(".initial-loading-shell"));
    if (ready()) {
      start();
      return;
    }
    const observer = new MutationObserver(() => {
      if (ready()) {
        observer.disconnect();
        start();
      }
    });
    observer.observe(document.documentElement, { childList: true, subtree: true });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", waitForApp, { once: true });
  } else {
    waitForApp();
  }

  window.addEventListener("beforeunload", () => {
    window.clearInterval(syncInterval);
    clearIdleTimer();
  });
})();
