// A display owns navigation, fitting and pagination. Controllers send intentions
// to one short-lived display id. No commands are persisted or replayed.
window.BSBPresenter = (() => {
  const event = "presentation-v1";
  const heartbeat = 5000;
  const fresh = time => Date.now() - time < heartbeat * 3;
  const displays = new Map();
  const id = () => crypto.randomUUID();
  // The fragment identifies a display, never an account or a credential.
  let launchDisplay = /^#presenter-remote=([a-f0-9-]{36})$/i.exec(location.hash)?.[1];
  const storageKey = owner => "lw_presentation_queues:" + owner;
  let owner, channel, connected = false, retry, timer, host, dialog, controller;
  let wake, requesting = false;
  const $ = selector => dialog?.querySelector(selector);
  const escaped = value => escapeHtml(value ?? "");
  const current = () => owner && owner === state.authUser?.id;
  const active = session => session && session === host && current() && state.mode === "big" && state.presentationNoButtons;

  function send(kind, data = {}) {
    if (!connected || !current()) return;
    channel.send({ type: "broadcast", event, payload: { kind, ...data } })
      .catch(() => { /* reconnect requests a new snapshot */ });
  }

  async function connect() {
    const client = createSupabaseClient();
    if (!client || !current() || channel) return;
    const user = owner;
    try {
      await client.realtime.setAuth();
    } catch {
      if (current() && owner === user) {
        clearTimeout(retry);
        retry = setTimeout(connect, 10000);
      }
      return;
    }
    if (!current() || user !== owner || channel) return;
    const socket = client.channel("bsb-presentation:" + owner, {
      config: { private: true, broadcast: { self: false, ack: true } },
    });
    channel = socket;
    socket.on("broadcast", { event }, ({ payload }) => {
      if (channel === socket && current() && payload) receive(payload);
    });
    socket.subscribe(status => {
      if (channel !== socket || !current()) return;
      connected = status === "SUBSCRIBED";
      if (connected) {
        clearTimeout(retry);
        if (host) announce();
        else send("discover");
        if (controller?.display) requestFrame();
      } else {
        displays.clear();
        if (controller) controller.seen = 0;
        // Realtime retries transient failures. Recreate a closed channel too.
        clearTimeout(retry);
        retry = setTimeout(() => {
          if (socket !== channel || connected) return;
          channel = null;
          client.removeChannel(socket).then(connect, connect);
        }, 10000);
      }
      refresh();
    });
  }

  function sync() {
    const user = state.authUser?.id;
    if (host && !active(host)) {
      stopHost();
      state.presentationNoButtons = false;
      state.presentationControlsVisible = true;
    }
    if (user !== owner) {
      if (dialog) close();
      clearTimeout(retry);
      const previous = channel;
      channel = null;
      connected = false;
      displays.clear();
      owner = user;
      if (previous) state.authClient?.removeChannel(previous).catch(() => {});
      // Let the auth callback finish before the socket requests its token.
      if (owner) queueMicrotask(connect);
    }
    if (launchDisplay && owner && !dialog && !host) {
      const target = launchDisplay;
      launchDisplay = null;
      history.replaceState(history.state, "", location.pathname + location.search);
      queueMicrotask(() => { if (current() && owner === user) open(target); });
    }
    if (host) scheduleFrame();
  }

  function tick() {
    if (host) announce();
    if (controller?.display && !fresh(controller.seen)) requestFrame();
    for (const [key, item] of displays) if (!fresh(item.seen)) displays.delete(key);
    if (dialog && !controller && (!displays.size || dialog.dataset.target)) send("discover");
    refresh();
  }

  async function keepAwake() {
    const needed = Boolean(host || (controller && controller.awake)) && !document.hidden;
    if (!needed) {
      wake?.release().catch(() => {});
      wake = null;
    } else if (!wake && !requesting && navigator.wakeLock) {
      requesting = true;
      try {
        const lock = await navigator.wakeLock.request("screen");
        wake = lock;
        lock.addEventListener("release", () => { if (wake === lock) wake = null; });
        void keepAwake();
      } catch {
        if (controller) message("Keep awake is unavailable. Check your device’s sleep settings.");
      } finally { requesting = false; }
    }
  }

  document.addEventListener("visibilitychange", () => {
    if (!owner) return;
    void keepAwake();
    if (!document.hidden) {
      if (controller?.display) requestFrame();
      if (host) scheduleFrame();
      tick();
    }
  });
  window.addEventListener("resize", () => { if (host) scheduleFrame(); });

  function announce() {
    if (active(host)) send("available", { display: host.id, name: host.name, revision: host.revision });
  }

  // Start is a local gesture. Reuse the same element for later WebKit playback.
  // The short silent WAV expires by itself and never replaces a playing chapter.
  function primeMedia() {
    const media = new Audio("data:audio/wav;base64,UklGRnQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YVAAAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgA==");
    media.play().catch(() => {});
    return media;
  }

  const speeds = [0.75, 1, 1.25, 1.5, 2];
  function player() {
    const panel = document.getElementById("audioBible");
    return panel?.presenterStatus ? panel : null;
  }

  function stopAudio() {
    if (host) player()?.dismiss();
  }

  function audioState(session) {
    const currentPlayer = player();
    if (currentPlayer) return currentPlayer.presenterStatus();
    const version = state.versions[0];
    const numbers = state.sharedPassage?.verses;
    if (numbers?.some((n, i) => n !== numbers[0] + i)) return { status: "unavailable", error: "Choose a continuous verse range for audio." };
    if (!audioBibleAvailable(state.isVerseOfDayActive ? undefined : state.verse, true)) {
      return { status: "unavailable", error: "No recording for this passage." };
    }
    const choices = version === "BSB" ? bsbNarrators : mappedNarrators(version, state.reference, state.verse) || [];
    const voices = choices.map(({ value, label }) => ({ value, label }));
    const preferred = session.voices.get(version) || localStorage.getItem("bsbNarrator:" + version);
    const voice = voices.find(item => item.value === preferred)?.value || voices[0]?.value || session.voices.get(version);
    return { status: "idle", speed: session.speed, voices, voice };
  }

  function controlAudio(session, action, value) {
    const info = audioState(session);
    if (info.status === "unavailable") throw Error(info.error);
    if (action === "speed") {
      if (!speeds.includes(value)) throw Error("Choose an available speed.");
      session.speed = value;
    }
    if (action === "voice") {
      if (!info.voices.some(item => item.value === value)) throw Error("Choose an available narrator.");
      session.voices.set(state.versions[0], value);
    }
    if (action !== "play") return player()?.presenterControl(action, value);
    stopAudio();
    const selection = state.sharedPassage?.verses.filter(n => n >= state.verse);
    openAudioBible(false, {
      media: session.media, speed: session.speed, voice: info.voice,
      range: selection?.length ? { reference: formatReferenceLabel(state.reference, selection), presenterRange: true } : null,
      changed() {
        clearTimeout(session.audioUpdate);
        session.audioUpdate = setTimeout(() => {
          if (active(session) && !session.busy) publish(session);
        }, 90);
      },
    });
  }

  // If the browser still requires permission, a tap grants it without adding
  // controls or an error message to the audience screen.
  document.addEventListener("click", () => {
    if (!host || player()?.presenterStatus().status !== "error") return;
    stopAudio();
    host.media = primeMedia();
    publish(host);
  });

  function startHost(name, fullscreen, display) {
    if (!connected || !current() || state.mode !== "big") return;
    close();
    document.getElementById("audioBible")?.dismiss();
    host = { id: display, name, revision: 0, mask: "live", frozen: false, fullscreen,
      media: primeMedia(), speed: 1, voices: new Map() };
    timer = setInterval(tick, heartbeat);
    document.documentElement.dataset.presenting = "live";
    setPresentationNoButtons(true);
    if (fullscreen) void enterFullscreen();
    void keepAwake();
    announce();
  }

  function stopHost() {
    stopAudio();
    clearTimeout(host.audioUpdate);
    host.media.pause();
    send("ended", { display: host.id });
    if (host.fullscreen && isFullscreenActive()) void exitFullscreen();
    host = null;
    clearInterval(timer);
    delete document.documentElement.dataset.presenting;
    void keepAwake();
  }

  function receive(packet) {
    const { kind, display, revision, name } = packet;
    if (active(host)) {
      if (kind === "discover") announce();
      if (host.id !== display) return;
      if (kind === "watch") publish(host, true);
      if (kind === "command") void applyCommand(host, packet);
      return;
    }
    if (typeof display !== "string" || display.length > 80) return;
    if (kind === "ended") {
      displays.delete(display);
      if (controller?.display === display) lobby("Presentation ended.");
    } else if (kind === "available" && typeof name === "string") {
      const notify = !displays.has(display) && !dialog && ["reader", "parallel"].includes(state.mode);
      displays.set(display, { name: name.slice(0, 48), seen: Date.now() });
      if (dialog?.dataset.target === display && !controller) return desk(display);
      if (notify && !document.querySelector("#toast.show") && !state.tutorialActive) {
        showToast(name.slice(0, 48) + " is presenting.", {
          dismissible: true, actionLabel: "Open remote", action: () => open(display),
        });
      }
      if (controller?.display === display) {
        if (controller.frame?.revision !== revision) requestFrame();
        else controller.seen = Date.now();
      }
    } else if (kind === "frame" && controller?.display === display && validFrame(packet)) {
      if (revision < (controller.frame?.revision || 0)) return;
      controller.frame = packet;
      controller.seen = Date.now();
      if (controller.pending && packet.ack === controller.pending) {
        clearTimeout(controller.timeout);
        controller.pending = null;
        if (!packet.error && controller.requested !== undefined) controller.playing = controller.requested;
        controller.requested = undefined;
        message(packet.error || "");
      }
      drawPreview(packet);
    } else return;
    refresh();
  }

  // Capture only the visible Scripture and labels as text runs. Use the
  // display's measured lines even on a phone with a different font or aspect.
  function measure(screen) {
    const runs = [];
    const origin = screen.getBoundingClientRect();
    const range = document.createRange();
    const passage = screen.querySelector(".presentation-passage");
    const shift = new DOMMatrixReadOnly(getComputedStyle(passage).transform).m41;
    for (const element of screen.querySelectorAll(".presentation-copy, .presentation-reference-label, .presentation-version-label, .presentation-part-position")) {
      const offset = passage.contains(element) ? shift : 0;
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
      for (let node; (node = walker.nextNode());) {
        const style = getComputedStyle(node.parentElement);
        const text = node.data;
        // Find each line end by bisecting the remaining text.
        for (let start = 0; start < text.length;) {
          range.setStart(node, start);
          let end = start + 1, high = text.length;
          while (end < high) {
            const mid = Math.ceil((high + end) / 2);
            range.setEnd(node, mid);
            if (range.getClientRects().length > 1) high = mid - 1;
            else end = mid;
          }
          range.setEnd(node, end);
          const box = range.getBoundingClientRect();
          if (box.width && box.height) runs.push({
            text: text.slice(start, end), x: box.x - origin.x - offset, y: box.y - origin.y + box.height / 2,
            width: box.width, size: parseFloat(style.fontSize), color: style.color,
            family: style.fontFamily, weight: style.fontWeight,
          });
          start = end;
        }
      }
    }
    const style = getComputedStyle(screen);
    return { runs, width: origin.width, height: origin.height, background: style.backgroundImage, color: style.backgroundColor };
  }

  function snapshot(session) {
    const screen = document.querySelector(".presentation.open.no-buttons");
    if (!screen) return null;
    const page = state.presentationPart || 0;
    const reference = screen.querySelector(".presentation-reference-label")?.textContent || referenceLabel();
    const next = screen.querySelector(".presentation-swipe-preview-next");
    return {
      display: session.id, reference, page, pages: currentPresentationParts().length,
      version: state.versions[0], scale: state.presentationTextScale, theme: state.presentationTheme,
      key: state.reference, verse: state.verse, frozen: session.frozen, mask: session.mask,
      back: !screen.querySelector("#presentationPrev").disabled,
      next: next && { reference: next.querySelector("strong").textContent, text: next.querySelector("p").textContent },
      audio: audioState(session), preview: measure(screen),
    };
  }

  function scheduleFrame() {
    const session = host;
    clearTimeout(session.settle);
    // Renders replace the display node. Sample again after fitting/entrance.
    session.settle = setTimeout(() => { if (active(session)) publish(session); }, 420);
  }

  function publish(session, force = false, ack, error) {
    const frame = snapshot(session);
    if (!frame) return;
    const signature = JSON.stringify(frame);
    if (signature === session.last && !force) return;
    session.last = signature;
    // Layout settling can refine the thumbnail without invalidating a tap.
    const { preview, ...controls } = frame;
    const navigation = JSON.stringify(controls);
    if (navigation !== session.navigation || ack) session.revision++;
    session.navigation = navigation;
    session.position = position();
    send("frame", { ...frame, revision: session.revision, ack, error });
  }

  async function passage(ref, version) {
    if (!translationCodes.includes(version) || typeof ref !== "string" || ref.length > 160) throw Error("Check the passage and translation.");
    const parsed = parsePassageReference(ref, true);
    if (parsed?.error) throw Error(parsed.error);
    if (!parsed || !bibleData[parsed.key]?.verses.length) throw Error("Enter a passage such as John 3:16–18.");
    const { key } = parsed;
    const verses = parsed.hasExplicitVerses ? parsed.verses : bibleData[key].verses.map(verse => verse.n);
    if (isRemoteTranslation(version)) {
      remoteVersionErrors.delete(remoteVersionLoadKey(version, key));
      await ensureRemoteBibleVersion(version, key, { rerender: false });
    } else if (!loadedVersionData.has(version) || !bibleData[key].verses.some(item => item[version])) {
      await loadBibleVersion(version);
      rebuildBibleData();
    }
    const lines = verses.map(n => bibleData[key].verses.find(item => item.n === n)?.[version]);
    if (lines.some(text => !text?.trim())) throw Error("Passage unavailable. Check the connection or try another translation.");
    return { ref: formatReferenceLabel(key, verses), version, key, verses, lines };
  }

  function position() {
    return [state.reference, state.verse, state.presentationPart, state.versions[0]].join("/");
  }

  const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Background tabs can suspend both Web Animations and animation frames.
  // Never make a command acknowledgement depend on the display being painted.
  function waitForDisplay(paint) {
    if (document.hidden) return Promise.resolve();
    return new Promise(resolve => {
      const finish = () => {
        clearTimeout(timeout);
        document.removeEventListener("visibilitychange", finish);
        resolve();
      };
      const timeout = setTimeout(finish, 350);
      document.addEventListener("visibilitychange", finish);
      paint(finish);
    });
  }

  async function leaveSlide(session, direction) {
    const old = document.querySelector(".presentation.open .presentation-passage");
    if (!old || document.hidden || reduced()) return;
    const before = position();
    const exit = old.animate([{ opacity: 1 }, { opacity: 0, transform: "translateX(" + (-direction * 16) + "vw)" }],
      { duration: 155, easing: "ease-in", fill: "forwards" });
    await waitForDisplay(done => exit.finished.then(done, done));
    exit.cancel();
    if (!active(session) || before !== position()) throw Error("The display moved. Try again.");
    if (!document.hidden) presentationEnterDirection = direction;
  }

  async function applyCommand(session, { action, value, request, revision }) {
    if (typeof request !== "string" || !request || request === session.busy) return;
    if (action === "end") return setPresentationNoButtons(false);
    // Audio follow can advance between a tap and delivery. Stopping the current
    // player should still work even when the operator saw the previous verse.
    const stopping = ["stop", "pause"].includes(action) && player() && revision === session.revision;
    if (session.busy || (!stopping && (revision !== session.revision || session.position !== position()))) {
      publish(session, true, request, "The display changed. Check the preview and try again.");
      return;
    }
    session.busy = request;
    let error;
    try {
      if (action === "freeze") {
        session.frozen = !session.frozen;
        if (session.frozen) player()?.presenterControl("pause");
      } else if (action === "mask" && ["live", "black", "blur", "clear"].includes(value)) {
        session.mask = value;
        document.documentElement.dataset.presenting = value;
      } else if (action === "stop") stopAudio();
      else if (session.frozen) throw Error("Unfreeze to change the passage.");
      else if (["play", "pause", "resume", "speed", "voice"].includes(action)) controlAudio(session, action, value);
      else if (action === "next" || action === "previous") {
        const direction = action === "next" ? 1 : -1;
        if (adjacentPresentationContent(direction)) {
          stopAudio();
          await leaveSlide(session, direction);
          moveVerse(direction);
        }
      } else if (action === "larger" || action === "smaller") {
        adjustPresentationTextScale(action === "larger" ? 0.1 : -0.1);
      } else if (action === "theme" && presentationThemeCodes.includes(value)) setPresentationTheme(value);
      else if (action === "present" || action === "version") {
        const changeVersion = action === "version";
        const ref = changeVersion ? state.reference + ":" + state.verse : value?.ref;
        const version = changeVersion ? value : value?.version;
        const before = position();
        // Never commit a late provider response after a timeout or session exit.
        let deadline;
        const item = await Promise.race([
          passage(ref, version),
          new Promise((_, reject) => {
            deadline = setTimeout(() => reject(Error("Passage took too long to load. Try again.")), 7000);
          }),
        ]).finally(() => clearTimeout(deadline));
        if (!active(session)) return;
        if (!connected || before !== position()) {
          throw Error("The display moved. Try again.");
        }
        stopAudio();
        await leaveSlide(session, 1);
        if (!changeVersion) {
          state.reference = item.key;
          state.verse = item.verses[0];
          state.sharedPassage = item.verses.length > 1 ? { verses: item.verses } : null;
          state.isVerseOfDayActive = false;
          state.selectedVerses = [];
          state.keyboardSelectionAnchor = null;
        }
        if (state.versions[0] !== version) {
          clearSharedVersionOverride({ restoreVersions: true });
          state.versions = [version, ...state.versions.filter(code => code !== version)];
          rememberBibleVersion(version);
          persistVersions({ changed: true });
          scheduleCloudSync();
        }
        state.presentationPart = 0;
        recordHistory();
        render();
      } else throw Error("Unknown display action.");
      // The normal presentation render measures the verse on the next frame.
      await waitForDisplay(done => requestAnimationFrame(() => requestAnimationFrame(done)));
      if (active(session) && document.hidden) fitPresentationText();
    } catch (reason) {
      error = reason.message;
    } finally {
      session.busy = null;
      if (active(session)) publish(session, true, request, error);
    }
  }

  function settingsRow() {
    const base = "presentation-settings-destination";
    return `<button type="button" class="${base}" data-presenter-open data-settings-search-item
      data-settings-search-text="presenter remote control start presentation big screen queue" aria-haspopup="dialog">
      <span class="${base}-icon" aria-hidden="true">${icons.remote}</span>
      <span class="${base}-copy"><strong>Presenter Remote</strong><small>Start presentation · Open remote</small></span>
      <span class="${base}-chevron" aria-hidden="true"></span>
    </button>`;
  }

  document.addEventListener("click", e => {
    if (e.target.closest?.("[data-presenter-open]")) open();
  });

  function open(display) {
    if (dialog || host) return;
    sync();
    state.settingsOpen = state.presentationSettingsOpen = false;
    state.settingsSearchQuery = "";
    renderPreservingReaderScroll();
    dialog = document.createElement("dialog");
    dialog.id = "presenter";
    dialog.setAttribute("aria-label", "Presenter Remote");
    document.body.append(dialog);
    dialog.addEventListener("cancel", e => {
      e.preventDefault();
      if ($(".settings-choice-menu")) closeSettingsChoiceMenu({ restoreFocus: true });
      else close();
    });
    dialog.addEventListener("click", handleClick);
    dialog.addEventListener("keydown", e => {
      if (!["remote", "minimal"].includes(dialog.dataset.view) || !controller?.display || e.target.closest("input,select,textarea,.settings-choice-menu") || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        e.preventDefault();
        command(e.key === "ArrowRight" ? "next" : "previous");
      }
    });
    timer = setInterval(tick, heartbeat);
    lobby("", display);
    if (displays.has(display)) desk(display);
    dialog.showModal();
  }

  function close() {
    closeSettingsChoiceMenu();
    clearInterval(timer);
    clearTimeout(controller?.timeout);
    controller = null;
    dialog.close();
    dialog.remove();
    dialog = null;
    void keepAwake();
  }

  function lobby(notice = "", target = "") {
    closeSettingsChoiceMenu();
    dialog.dataset.target = target;
    dialog.dataset.session = id();
    clearTimeout(controller?.timeout);
    controller = null;
    void keepAwake();
    dialog.className = "pr-lobby";
    const offline = window.bsbOffline?.active;
    const big = state.mode === "big" && !target;
    const device = /iPhone|iPad|Android|Windows|Macintosh/.exec(navigator.userAgent)?.[0] || "Browser";
    dialog.innerHTML = `
      <header><h2>Presenter Remote</h2><button data-do="close" aria-label="Close">${icons.clear}</button></header>
      <p role="status">${escaped(notice)}</p>
      ${!owner || offline ? `
        <p>${offline ? "Open Big Screen Bible online to use Presenter Remote." : "Sign in on both devices with the same account to present and control Scripture."}</p>
        ${offline ? "" : '<button class="pr-main" data-do="signin">Sign in</button>'}` : `
        ${big ? `
          <h3>Present on this screen</h3>
          <input aria-label="Display name" maxlength="48" id="pr-name" value="${device} · ${id().slice(0, 4).toUpperCase()}">
          <p>Controls will disappear. Double-tap or double-click Scripture, or press Escape, to end the session.</p>
          ${document.getElementById("audioBible") ? "<p>Starting will close Audio Bible.</p>" : ""}
          ${showsBrowserFullscreenControls() && !isFullscreenActive() ? '<label><input type="checkbox" id="pr-fullscreen" checked> Enter fullscreen</label>' : ""}
          ${window.Capacitor?.isNativePlatform?.() ? "" : `<div class="pr-tabs">
            <a href="./#presenter-remote=${dialog.dataset.session}" target="_blank" rel="noopener">Open remote in new tab ↗</a>
            <p>Move the tab to your other monitor, then start the presentation here.</p>
          </div>`}
          <button class="pr-main" data-do="start" disabled>Start presentation</button>` : ""}
        <h3>Control another screen</h3>
        <p id="pr-connection" role="status"></p>
        <div id="pr-displays"></div>
        <p>${target ? "Start the presentation in the original tab to connect automatically." : "Open Presenter Remote in another tab, browser or device signed in to the same account. Start the presentation from Big Screen → Settings → Presenter Remote."}</p>
        <button data-do="prepare">Prepare a queue</button>`}
    `;
    if (owner) {
      connect();
      tick();
    }
  }

  // The remote stays mounted while the display sends new frames. Update the
  // site's choice buttons in place so a live update doesn't discard a search.
  function syncChoice(select) {
    const trigger = $("#" + select.id + "Toggle");
    const option = select.selectedOptions[0];
    trigger.disabled = select.disabled;
    if (trigger.disabled && trigger.getAttribute("aria-expanded") === "true") closeSettingsChoiceMenu();
    if (!option || trigger.dataset.selection === option.textContent) return;
    trigger.dataset.selection = option.textContent;
    trigger.setAttribute("aria-label", select.getAttribute("aria-label") + ", " + option.textContent);
    trigger.querySelector(".settings-choice-selected").innerHTML =
      settingsChoiceOptionContent(settingsChoiceFromOption(option), { compact: true });
  }

  function setEdition(version) {
    const edition = $("#pr-edition");
    edition.value = version;
    syncChoice(edition);
  }

  function readQueues(user) {
    const lists = JSON.parse(localStorage.getItem(storageKey(user)));
    if (lists === null || (Array.isArray(lists) && !lists.length)) return [{ name: "My queue", items: [] }];
    if (!Array.isArray(lists) || !Array.isArray(lists[0]?.items)) throw Error("Invalid queue");
    return lists;
  }

  function enqueue(ref, version) {
    const user = state.authUser?.id;
    if (!user) return showToast("Sign in to save passages to a presentation queue.");
    if (ref.length > 160) return showToast("Select a shorter passage to queue.");
    try {
      const lists = readQueues(user);
      lists[0].items.push({ ref, version });
      localStorage.setItem(storageKey(user), JSON.stringify(lists));
      showToast(ref + " added to " + lists[0].name);
    } catch {
      showToast("Unable to save this queue on this device.");
    }
  }

  function desk(display = "") {
    const name = displays.get(display)?.name;
    if (display && !name) return;
    delete dialog.dataset.target;
    let lists;
    try { lists = readQueues(owner); }
    catch { return showToast("Unable to read presentation queues on this device."); }
    controller = { display, lists, seen: 0, awake: false, searchId: 0, shown: new Set() };
    const versionPicker = (key, ariaLabel) => settingsChoiceMarkup(key, state.versions[0],
      bibleVersionSettingsChoices(), { ariaLabel, wide: true });
    dialog.className = "pr-desk";
    dialog.innerHTML = `
      <header>
        <button data-do="lobby" aria-label="Back to displays">‹</button>
        <div><strong>${escaped(name || "Prepare a queue")}</strong><small id="pr-link" role="status"></small></div>
        ${display ? '<button data-do="end" class="pr-danger">End session</button>' : ""}
        <button data-do="close" aria-label="Close remote">${icons.clear}</button>
      </header>
      <div id="pr-alert" role="status"></div>
      <div class="pr-body">
        ${display ? `
        <section class="pr-live" aria-label="Remote">
          <div class="pr-row"><b id="pr-state">Connecting</b><strong id="pr-ref" aria-live="polite"></strong><small id="pr-page"></small></div>
          <div id="pr-preview"><div id="pr-image"></div></div>
          <div id="pr-next"></div>
          <div class="pr-nav">
            <button data-command="previous">‹ &nbsp; Previous</button>
            <button class="pr-main" data-command="next">Next &nbsp; ›</button>
          </div>
          <div class="pr-controls">
            <button data-command="black">Blackout</button>
            <button data-command="blur">Blur</button>
            <button data-command="clear">Clear</button>
            <button data-command="freeze">Freeze</button>
          </div>
          <div class="pr-audio" role="group" aria-label="Audio Bible">
            <div class="pr-row">
              <div><strong>Audio Bible</strong><small id="pr-audio-state" role="status"></small></div>
              <button class="pr-main" id="pr-play" data-command="play">Play</button>
              <button data-command="stop">Stop</button>
            </div>
            <div class="pr-row" id="pr-recording">
              ${settingsChoiceMarkup("pr-voice", "", [], { ariaLabel: "Narrator" })}
              ${settingsChoiceMarkup("pr-speed", 1, speeds.map(rate => ({ value: String(rate), label: rate + "×" })), { ariaLabel: "Playback speed" })}
            </div>
          </div>
          <div class="pr-format">
            <div><small>Translation</small>${versionPicker("pr-version", "Translation")}</div>
            <div><small>Theme</small>${settingsChoiceMarkup("pr-theme", state.presentationTheme, presentationThemeSettingsChoices(), { ariaLabel: "Theme", wide: true })}</div>
            <div class="pr-row"><button data-command="smaller" aria-label="Smaller text">A−</button><small id="pr-size"></small><button data-command="larger" aria-label="Larger text">A+</button></div>
          </div>
          ${navigator.wakeLock ? '<label><input type="checkbox" id="pr-awake"> Keep screen awake</label>' : ""}
        </section>` : ""}
        <section class="pr-search" aria-label="Private Scripture search">
          <h3>Private preview</h3>
          <form>
            ${versionPicker("pr-edition", "Preview translation")}
            <div class="pr-row"><input type="search" placeholder="John 3:16–18 or love" required maxlength="160" aria-label="Search Scripture" autocomplete="off"><button type="submit">Search</button></div>
          </form>
          ${state.bookmarks.length ? settingsChoiceMarkup("pr-bookmark", "", [
            { value: "", label: "Bookmarks" }, ...state.bookmarks.map(ref => ({ value: ref, label: ref })),
          ], { ariaLabel: "Preview bookmark" }) : ""}
          <div id="pr-results" aria-live="polite">Only you can see this preview.</div>
        </section>
        <section class="pr-queue" aria-label="Presentation queue">
          <div class="pr-row"><h3>Queue</h3><button data-do="new">＋ New</button></div>
          <div class="pr-row">${settingsChoiceMarkup("pr-list", "", [], { ariaLabel: "Saved queues" })}<button data-do="delete" aria-label="Delete queue">${icons.trash || "Delete"}</button></div>
          <small>Saved on this device · Tap a reference to preview</small>
          <div id="pr-items"></div>
          <button data-do="search">＋ Add Scripture</button>
        </section>
      </div>
      <nav aria-label="Remote views">
        ${display ? '<button data-do="remote">Remote</button>' : ""}
        <button data-do="search">Search</button>
        <button data-do="queue">Queue</button>
        ${display ? '<button data-do="minimal">Minimal</button>' : ""}
      </nav>`;
    dialog.querySelectorAll("[data-settings-choice-toggle]").forEach(bindSettingsChoiceTrigger);
    $("form").onsubmit = e => { e.preventDefault(); void search(); };
    $("input[type=search]").oninput = invalidateSearch;
    $("#pr-edition").onchange = e => {
      syncChoice(e.target);
      rememberBibleVersion(e.target.value);
      invalidateSearch();
      if ($("input[type=search]").value) void search();
    };
    if ($("#pr-bookmark")) $("#pr-bookmark").onchange = e => {
      if (e.target.value) preview(e.target.value, $("#pr-edition").value);
      e.target.value = "";
    };
    $("#pr-list").onchange = e => {
      controller.playing = null;
      lists.unshift(...lists.splice(Number(e.target.value), 1));
      save();
    };
    if (display) {
      $("#pr-speed").onchange = e => command("speed", Number(e.target.value));
      $("#pr-voice").onchange = e => command("voice", e.target.value);
      $("#pr-version").onchange = e => {
        rememberBibleVersion(e.target.value);
        command("version", e.target.value);
      };
      $("#pr-theme").onchange = e => command("theme", e.target.value);
      if ($("#pr-awake")) $("#pr-awake").onchange = e => {
        controller.awake = e.target.checked;
        void keepAwake();
      };
      let start;
      $(".pr-live").addEventListener("touchstart", e => {
        start = e.touches.length === 1 && !e.target.closest("button,select,input") ? e.touches[0] : null;
      }, { passive: true });
      $(".pr-live").addEventListener("touchend", e => {
        if (!start) return;
        const dx = e.changedTouches[0].clientX - start.clientX;
        const dy = e.changedTouches[0].clientY - start.clientY;
        if (Math.abs(dx) > Math.max(55, Math.abs(dy) * 1.5)) command(dx < 0 ? "next" : "previous");
        start = null;
      });
      requestFrame();
    }
    view(display ? "remote" : "queue");
    drawQueue();
    refresh();
  }

  function view(tab) {
    dialog.dataset.view = tab;
    for (const button of dialog.querySelectorAll("nav button")) button.setAttribute("aria-pressed", button.dataset.do === tab);
    $(".pr-body").scrollTop = 0;
  }

  function message(text) {
    if ($("#pr-alert")) $("#pr-alert").textContent = text;
  }

  function requestFrame() {
    if (controller.display) send("watch", { display: controller.display });
  }

  function ready() {
    return Boolean(connected && controller?.frame && fresh(controller.seen) && !controller.pending);
  }

  function command(action, value) {
    if (!ready()) return;
    const c = controller, frame = c.frame;
    if (["black", "blur", "clear"].includes(action)) {
      value = frame.mask === action ? "live" : action;
      action = "mask";
    }
    if (frame.frozen && !["mask", "freeze", "stop", "end"].includes(action)) return message("Unfreeze to change the passage.");
    if (action === "next" && c.upNext) {
      value = c.upNext;
      action = "present";
    }
    if ((action === "next" && !frame.next) || (action === "previous" && !frame.back)) return;
    // Follow a queue only after the operator explicitly presents one of its entries.
    if (action === "present") c.requested = c.lists[0].items.includes(value) ? value : null;
    c.pending = id();
    send("command", { display: c.display, revision: frame.revision, request: c.pending, action, value });
    playNativeHaptic();
    message("");
    refresh();
    c.timeout = setTimeout(() => {
      if (controller !== c) return;
      c.pending = null;
      c.requested = undefined;
      c.seen = 0;
      message("No confirmation. Check the display before trying again.");
      requestFrame();
      refresh();
    }, 8500);
  }

  function refresh() {
    if (!dialog) return;
    if (!controller) {
      if (!$("#pr-displays")) return;
      if ($('[data-do="start"]')) $('[data-do="start"]').disabled = !connected;
      $("#pr-connection").textContent = !connected ? "Connecting… Check your internet connection if this continues." :
        displays.size ? "Choose a display" : "Looking for presentations…";
      const buttons = Array.from(displays, ([key, item]) =>
        `<button data-display="${escaped(key)}">${escaped(item.name)} <span>Open remote ›</span></button>`).join("");
      if ($("#pr-displays").innerHTML !== buttons) $("#pr-displays").innerHTML = buttons;
      return;
    }
    const { display, frame, pending, playing, lists } = controller;
    // Keep Next on the host's pages until the queued selection is exhausted.
    const index = lists[0].items.indexOf(playing);
    const parsed = index >= 0 && parsePassageReference(playing.ref);
    const inSelection = frame && parsed && frame.key === parsed.key && frame.version === playing.version
      && parsed.verses.includes(frame.verse);
    if (playing && !inSelection) controller.playing = null;
    controller.upNext = inSelection && frame.verse === parsed.verses.at(-1) && frame.page + 1 === frame.pages
      ? lists[0].items[index + 1] : null;
    const online = connected && fresh(controller.seen);
    $("#pr-link").textContent = !display ? "Private on this device" : !online ? "Waiting for display…" : pending ? "Sending…" : "Connected";
    $("#pr-link").classList.toggle("pr-connected", Boolean(display && online));
    for (const button of dialog.querySelectorAll("[data-command], [data-do=end], [data-do=present], [data-play], #pr-version, #pr-theme")) {
      const action = button.dataset.command;
      button.disabled = !ready() || (frame.frozen && !["freeze", "black", "blur", "clear", "stop"].includes(action) && button.dataset.do !== "end")
        || (action === "previous" && !frame.back) || (action === "next" && !frame.next && !controller.upNext)
        || (action === "smaller" && frame.scale <= 0.6) || (action === "larger" && frame.scale >= 1.6);
    }
    if (!frame) {
      if (display) {
        $(".pr-audio").hidden = true;
        syncChoice($("#pr-version"));
        syncChoice($("#pr-theme"));
      }
      return;
    }
    refreshAudio(frame);
    $("#pr-state").textContent = !online ? "Offline" : frame.mask === "black" ? "Blackout" : frame.mask === "blur" ? "Blurred" : frame.mask === "clear" ? "Clear" : frame.frozen ? "Frozen" : "Live";
    $("#pr-ref").textContent = frame.reference + " · " + translationDisplayCode(frame.version);
    $("#pr-page").textContent = frame.page + 1 + " / " + frame.pages;
    $("#pr-size").textContent = Math.round(frame.scale * 100) + "%";
    $("#pr-version").value = frame.version;
    $("#pr-theme").value = frame.theme;
    syncChoice($("#pr-version"));
    syncChoice($("#pr-theme"));
    for (const action of ["black", "blur", "clear", "freeze"]) {
      const button = $('[data-command="' + action + '"]');
      const pressed = action === "freeze" ? frame.frozen : action === frame.mask;
      button.setAttribute("aria-pressed", pressed);
      button.textContent = pressed ? action === "freeze" ? "Unfreeze" : "Restore" :
        { black: "Blackout", blur: "Blur", clear: "Clear", freeze: "Freeze" }[action];
    }
    $("#pr-next").innerHTML = controller.upNext
      ? `<strong>Next in queue</strong><p>${escaped(controller.upNext.ref)} · ${escaped(translationDisplayCode(controller.upNext.version))}</p>`
      : frame.next ? `<strong>Up next · ${escaped(frame.next.reference)}</strong><p>${escaped(frame.next.text)}</p>` : "End of passage";
  }

  function refreshAudio(frame) {
    const info = frame.audio;
    const panel = $(".pr-audio");
    panel.hidden = !info;
    $('[data-command="blur"]').hidden = !info;
    if (!info) return;
    const { status, voices = [] } = info;
    const disabled = !ready() || frame.frozen || status === "unavailable" || status === "loading";
    const play = $("#pr-play");
    play.disabled = disabled;
    play.dataset.command = status === "playing" ? "pause" : status === "paused" ? "resume" : "play";
    play.textContent = { pause: "Pause", resume: "Resume", play: status === "error" ? "Retry" : "Play" }[play.dataset.command];
    $('[data-command="stop"]').disabled = !ready() || ["idle", "unavailable"].includes(status);
    $("#pr-audio-state").textContent = info.error || ({
      playing: "Playing on display", paused: "Paused", loading: "Loading…", ended: "Finished", idle: "Play on display",
    })[status];
    const voice = $("#pr-voice");
    const options = voices.map(v => `<option value="${escaped(v.value)}">${escaped(v.label)}</option>`).join("");
    if (voice.innerHTML !== options) voice.innerHTML = options;
    voice.value = info.voice || "";
    voice.parentElement.hidden = !voices.length;
    voice.disabled = disabled || voices.length < 2;
    $("#pr-recording").hidden = status === "unavailable";
    $("#pr-speed").value = info.speed;
    $("#pr-speed").disabled = disabled;
    syncChoice(voice);
    syncChoice($("#pr-speed"));
  }

  function validFrame(frame) {
    return Number.isInteger(frame.revision) && translationCodes.includes(frame.version)
      && Number.isFinite(frame.preview?.width) && Number.isFinite(frame.preview.height)
      && Array.isArray(frame.preview.runs) && frame.preview.runs.every(run => run && typeof run.text === "string");
  }

  function drawPreview(frame) {
    const { preview, mask } = frame;
    const area = $("#pr-preview");
    const image = $("#pr-image");
    const previous = controller.lastSlide;
    controller.lastSlide = frame;
    area.dataset.mask = mask;
    image.setAttribute("aria-hidden", String(mask !== "live"));
    const moved = previous && (frame.key !== previous.key || frame.verse !== previous.verse ||
      frame.page !== previous.page || frame.version !== previous.version);
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", `0 0 ${preview.width} ${preview.height}`);
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", preview.runs.map(run => run.text).join(" "));
    svg.style.backgroundColor = preview.color;
    // Only allow the gradient functions used by the built-in themes.
    if (/^([\d.,% ()-]|radial-gradient|linear-gradient|rgba?|circle|at|deg|px)+$/.test(preview.background)) {
      svg.style.backgroundImage = preview.background;
    }
    const group = document.createElementNS(svg.namespaceURI, "g");
    svg.append(group);
    for (const run of preview.runs) {
      const text = document.createElementNS(svg.namespaceURI, "text");
      text.textContent = run.text;
      text.setAttribute("x", Number(run.x));
      text.setAttribute("y", Number(run.y));
      text.setAttribute("textLength", Number(run.width));
      text.setAttribute("lengthAdjust", "spacingAndGlyphs");
      text.setAttribute("dominant-baseline", "central");
      text.style.fontFamily = run.family;
      text.style.fontSize = Number(run.size) + "px";
      text.style.fontWeight = run.weight;
      text.style.color = run.color;
      text.style.fill = "currentColor";
      group.append(text);
    }
    // Retain the layer while changing masks so a fade can be reversed mid-flight.
    if (moved || !previous || JSON.stringify(previous.preview) !== JSON.stringify(preview)) image.replaceChildren(svg);
    if (moved && mask === "live" && !reduced()) {
      const back = frame.key === previous.key && (frame.verse < previous.verse ||
        (frame.verse === previous.verse && frame.page < previous.page));
      image.animate([{ opacity: 0, transform: "translateX(" + (back ? -16 : 16) + "%)" },
        { opacity: 1, transform: "none" }], { duration: 320, easing: "ease-out" });
    }
    if (!controller.searchId) setEdition(frame.version);
    drawQueue();
  }

  function invalidateSearch() {
    controller.searchId++;
    controller.item = null;
    $("#pr-results").textContent = "Only you can see this preview.";
  }

  function preview(ref, version) {
    view("search");
    $("input[type=search]").value = ref;
    setEdition(version);
    void search();
  }

  async function search() {
    invalidateSearch();
    const c = controller, token = c.searchId;
    const valid = () => controller === c && token === c.searchId && current();
    const result = $("#pr-results");
    result.textContent = "Loading…";
    try {
      const input = passageSearchInput($("input[type=search]").value);
      const version = input.version || $("#pr-edition").value;
      setEdition(version);
      $("input[type=search]").value = input.reference;
      if (!parsePassageReference(input.reference, true)) {
        const matches = await searchScriptureTranslation(version, {
          query: input.reference, criteria: parseSearchQuery(input.reference), scope: "all", chapter: state.reference,
        });
        if (!valid()) return;
        result.innerHTML = matches.length ? matches.slice(0, 30).map(match =>
          `<button data-result="${escaped(match.ref)}"><strong>${escaped(match.ref)}</strong>${escaped(match.text)}</button>`
        ).join("") + apiBibleAttributionMarkup([version], "pr-credit") :
          "No results. Try a reference like Romans 8:28 or another translation.";
        return;
      }
      const item = await passage(input.reference, version);
      if (!valid()) return;
      c.item = { ref: item.ref, version };
      result.innerHTML = `
        <strong>${escaped(item.ref)} · ${escaped(translationDisplayCode(version))}</strong>
        <div class="pr-row">
          ${c.display ? '<button class="pr-main" data-do="present">Present now</button>' : ""}
          <button data-do="add">＋ Queue</button>
        </div>
        ${item.lines.map((line, i) => `<p><sup>${item.verses[i]}</sup> ${escaped(line)}</p>`).join("")}
        ${apiBibleAttributionMarkup([version], "pr-credit", item.key)}`;
      refresh();
    } catch (error) {
      if (valid()) result.textContent = error.message || "Could not load this passage.";
    }
  }

  function save() {
    if (!current()) return;
    try { localStorage.setItem(storageKey(owner), JSON.stringify(controller.lists)); }
    catch { message("Unable to save this queue on this device."); }
    drawQueue();
    refresh();
  }

  function drawQueue() {
    const { lists, frame, display, shown } = controller;
    const options = lists.map((list, i) => `<option value="${i}">${escaped(list.name)}</option>`).join("");
    if ($("#pr-list").innerHTML !== options) $("#pr-list").innerHTML = options;
    $("#pr-list").selectedIndex = 0;
    syncChoice($("#pr-list"));
    const { items } = lists[0];
    const live = frame ? items.findIndex(item => {
      const parsed = parsePassageReference(item.ref);
      return frame.version === item.version && frame.key === parsed?.key && parsed.verses.includes(frame.verse);
    }) : -1;
    if (live >= 0 && frame.mask === "live") shown.add(items[live]);
    $("#pr-items").innerHTML = items.map((item, i) => `
      <div class="pr-item" data-index="${i}">
        <button data-do="preview" draggable="true">${escaped(item.ref)}<small>${escaped(translationDisplayCode(item.version))}
          ${live === i ? frame.mask === "live" ? " · Live" : " · Selected" : shown.has(item) ? " · Shown" : ""}</small></button>
        ${display ? '<button data-play class="pr-main">Present</button>' : ""}
        <button data-do="up" aria-label="Move up" ${!i ? "disabled" : ""}>↑</button>
        <button data-do="down" aria-label="Move down" ${i === items.length - 1 ? "disabled" : ""}>↓</button>
        <button data-do="remove" aria-label="Remove passage">×</button>
      </div>`).join("") || "<p>Add a passage from Search or your bookmarks.</p>";
    const box = $("#pr-items");
    let from;
    box.ondragstart = e => {
      from = Number(e.target.closest("[data-index]").dataset.index);
      e.dataTransfer.setData("text/plain", items[from].ref);
    };
    box.ondragover = e => e.preventDefault();
    box.ondrop = e => {
      e.preventDefault();
      const row = e.target.closest("[data-index]");
      if (row && from !== undefined) {
        items.splice(Number(row.dataset.index), 0, ...items.splice(from, 1));
        save();
      }
    };
    box.ondragend = () => { from = undefined; };
  }

  function ask(title, label, action, apply, input = false) {
    const prompt = document.createElement("dialog");
    prompt.className = "pr-ask";
    prompt.setAttribute("aria-label", title);
    prompt.innerHTML = `<h3>${escaped(title)}</h3>
      <form><label>${escaped(label)}${input ? '<input required maxlength="64" autofocus>' : ""}</label>
      <div class="pr-row"><button type="button">Cancel</button><button class="pr-main" type="submit">${escaped(action)}</button></div></form>`;
    dialog.append(prompt);
    prompt.onclick = event => event.stopPropagation();
    prompt.onkeydown = event => event.stopPropagation();
    prompt.querySelector("button").onclick = () => prompt.close();
    prompt.onclose = () => prompt.remove();
    prompt.querySelector("form").onsubmit = event => {
      event.preventDefault();
      const value = prompt.querySelector("input")?.value.trim();
      if (input && !value) return;
      prompt.close();
      if (current()) apply(value);
    };
    prompt.showModal();
  }

  function handleClick(e) {
    const button = e.target.closest("button");
    if (!button || button.disabled) return;
    const { do: action, display, command: operation, result } = button.dataset;
    if (action === "close") return close();
    if (action === "signin") { close(); return toggleAccountMenu(true); }
    if (!current()) return;
    if (action === "start") {
      const name = $("#pr-name").value.trim();
      if (!name) return $("#pr-name").focus();
      return startHost(name, Boolean($("#pr-fullscreen")?.checked), dialog.dataset.session);
    }
    if (action === "lobby") return lobby();
    if (display || action === "prepare") return desk(display);
    if (!controller) return;
    if (operation) return command(operation);
    if (action === "end") return ask("End presentation?", "Controls will return on the display.", "End session", () => command("end"));
    if (["search", "queue", "remote", "minimal"].includes(action)) return view(action);
    if (result) return preview(result, $("#pr-edition").value);
    const { lists, item } = controller;
    const { items } = lists[0];
    const index = Number(button.closest("[data-index]")?.dataset.index);
    if (action === "preview") return preview(items[index].ref, items[index].version);
    if (action === "present" || button.hasAttribute("data-play")) {
      command("present", action === "present" ? item : items[index]);
      return view("remote");
    }
    if (action === "add" && item) {
      items.push({ ...item });
      view("queue");
    } else if (action === "new") {
      return ask("New queue", "Name this queue", "Create", name => {
        lists.unshift({ name, items: [] });
        save();
      }, true);
    } else if (action === "delete") {
      return ask("Delete queue?", "Remove “" + lists[0].name + "” from this device.", "Delete", () => {
        lists.shift();
        if (!lists.length) lists.push({ name: "My queue", items: [] });
        save();
      });
    } else if (action === "remove") items.splice(index, 1);
    else if (action === "up" || action === "down") items.splice(index + (action === "up" ? -1 : 1), 0, ...items.splice(index, 1));
    else return;
    save();
  }

  return {
    settingsRow, enqueue, sync, stopAudio, forget(user) { localStorage.removeItem(storageKey(user)); },
    get active() { return Boolean(host || controller); },
    get open() { return Boolean(dialog); },
    get frozen() { return Boolean(host?.frozen); },
  };
})();
