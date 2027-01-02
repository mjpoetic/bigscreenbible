(() => {
  "use strict";

  const store = window.BSBPlanJournal;
  const filters = { all: "All entries", reflection: "Reflections", prayer: "Prayers", open: "Prayer requests", answered: "Answered prayers" };
  const lock = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3"/></svg>';
  const art = plan => window.BSBPlansView.art(plan);
  const date = at => new Date(at).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
  let current, search, kind, planFilter, count, focus, libraryOwner;

  const motionKey = "lw_quiet_motion";
  const motions = [
    { value: "flow", label: "Flowing Light" },
    { value: "mist", label: "Morning Mist" },
    { value: "stars", label: "Starlight" },
    { value: "off", label: "Off" },
  ];
  function quietMotion() {
    try {
      const saved = localStorage.getItem(motionKey);
      if (motions.some(choice => choice.value === saved)) return saved;
    } catch {}
    return state.presentationBackgroundMotion === "off" ? "off" : "flow";
  }

  let paper, verseObserver;
  function stopQuiet() {
    if (current?.startedAudio && window.bsbAmbient?.active()) window.bsbAmbient.pause("Quiet time ended", .9);
    if (current) current.startedAudio = current.quiet = current.listening = false;
  }

  function reset() {
    verseObserver?.disconnect();
    stopQuiet();
    paper?.destroy();
    paper = null;
    current = focus = libraryOwner = null;
    search = planFilter = "";
    kind = "all";
    count = 24;
  }
  reset();

  function entries() {
    try { return store.owner() ? store.capture() : null; }
    catch { return null; }
  }

  function privacy(compact = false) {
    const guest = store.owner() === "guest";
    const message = guest
      ? "Guest journal · Visible to other guests on this device." + (compact ? "" : " Sign in before writing to sync privately.")
      : window.bsbOffline?.active
        ? "Private · Saved on this device until you reconnect."
        : "Private · Entries save on this device and sync with your account.";
    return `<p class="rp-privacy ${guest ? "rp-guest" : ""}">${guest ? icons.info : lock} <span>${message}</span></p>`;
  }

  function rememberFocus() {
    if (paper) {
      const {view} = paper;
      const sheet = view.dom.closest(".rp-paper");
      if (current && sheet?.dataset.key === current.key) {
        const field = sheet.dataset.field;
        current.editors ??= {};
        current.editors[field] = {state:view.state,open:sheet.querySelector(".paper-tools").open};
        current.restore = field === current.field && view.hasFocus() ? view.dom.scrollTop : null;
      }
      paper.destroy();
      paper = null;
    }
    const el = document.activeElement;
    focus = el?.matches("[data-journal-search]")
      ? { id: el.id, start: el.selectionStart, end: el.selectionEnd, top: el.scrollTop } : null;
  }

  function library() {
    rememberFocus();
    if (libraryOwner && libraryOwner !== store.owner()) reset();
    libraryOwner = store.owner();
    const data = entries();
    if (!data) return '<p role="alert">Your journal couldn’t be opened. Check your account and device storage.</p>';
    const wallButton = `<button type="button" class="rp-button pw-open" data-journal="wall">${icons.dove} My Prayer Wall</button>`;
    const plans = new Set(Object.keys(data).filter(key => !store.standalone(key) && store.hasText(data[key])).map(key => store.context(key).plan));
    const active = Object.values(window.BSBReadingPlans.capture()).some(record => !record.removed);
    if (!plans.size) return `<section class="rp-glass rp-empty rp-journal-empty">${icons.book}
      <h2>Your journal</h2><p>Choose <strong>Reflect &amp; pray</strong> at the end of a plan reading to save your first entry.</p>
      <button type="button" class="rp-button rp-primary" data-plan="tab" data-id="${active ? "mine" : "discover"}">${active ? "My Plans" : "Discover plans"} ${icons.chevron}</button>
      ${wallButton}${privacy()}</section>`;
    if (![...plans].some(plan => plan.id === planFilter)) planFilter = "";
    return `<section class="rp-library" aria-label="Your journal">
      <div class="rp-row"><h2>Your journal</h2>${wallButton}</div>${privacy()}
      <div class="rp-filters">
        <label>${icons.search}<input type="search" id="rpJournalSearch" data-journal-search autocomplete="off"
          placeholder="Search your journal" aria-label="Search your journal"></label>
        <select data-journal-kind aria-label="Entry type">${Object.entries(filters).map(([key, label]) =>
          `<option value="${key}" ${key === kind ? "selected" : ""}>${label}</option>`).join("")}</select>
        <select data-journal-plan aria-label="Filter by plan"><option value="">All plans</option>${[...plans].map(plan =>
          `<option value="${plan.id}" ${plan.id === planFilter ? "selected" : ""}>${plan.title}</option>`).join("")}</select>
      </div>
      <div data-journal-results>${results(data)}</div>
    </section>`;
  }

  function results(data) {
    const query = search.trim().toLocaleLowerCase();
    const matches = [];
    for (const [key, entry] of Object.entries(data)) {
      if (store.standalone(key) || !store.hasText(entry)) continue;
      const { plan, ref, index } = store.context(key);
      if (planFilter && plan.id !== planFilter) continue;
      const prayer = entry.prayer?.value.trim() || "";
      const reflection = entry.reflection?.value.trim() || "";
      const status = prayer && entry.request?.value;
      if ((kind === "reflection" && !reflection) || (kind === "prayer" && !prayer)
        || (["open", "answered"].includes(kind) && status !== kind)) continue;
      const at = store.latest(entry);
      const meta = `${plan.title} · Day ${index + 1}`;
      const label = status === "answered" ? "Answered" : status === "open" ? "Prayer request" : "";
      const guide = window.BSBPlanGuide(plan.id, ref);
      if (query && ![meta, plan.days[index].title, ref, guide.chapter + ":" + guide.from, date(at), label, reflection, prayer]
        .some(value => value?.toLocaleLowerCase().includes(query))) continue;
      const pray = !reflection || !["all", "reflection"].includes(kind)
        || (kind === "all" && query && prayer.toLocaleLowerCase().includes(query));
      matches.push({ key, plan, ref, meta, at, label, pray, excerpt: pray ? prayer : reflection });
    }
    matches.sort((a, b) => b.at - a.at);
    if (!matches.length) return `<div class="rp-empty rp-glass"><p role="status">No entries match these filters.</p>
      <button type="button" class="rp-button" data-journal="clear">Clear filters</button></div>`;
    return `<p class="rp-result-count" role="status">${matches.length} ${matches.length === 1 ? "entry" : "entries"}</p>
      <div class="rp-entries">${matches.slice(0, count).map(({ key, plan, ref, meta, at, label, pray, excerpt }) =>
        `<button type="button" data-journal="edit" data-entry="${key}" data-field="${pray ? "prayer" : "reflection"}" class="rp-entry rp-glass">
          <span class="rp-cover">${art(plan)}</span>
          <span><small>${meta}</small><strong>${ref}</strong>
          <span class="rp-excerpt paper-excerpt" dir="auto">${escapeHtml(excerpt.slice(0, 200))}</span>
          <small>${date(at)}${label ? ` · <b>${label}</b>` : ""}</small></span>${icons.chevron}
        </button>`).join("")}</div>
      ${matches.length > count ? '<button type="button" class="rp-button rp-more" data-journal="more">More entries</button>' : ""}`;
  }

  function open(plan, run, index, ref, origin, scroll = 0, field = "reflection", groupId = null) {
    const data = entries();
    if (!data) return showToast("Your journal couldn’t be opened. Check your account and device storage.");
    const { chapters } = plan.days[index];
    const keys = chapters.map((_, slot) => store.keyFor(plan, run, index, slot));
    const slot = ref ? chapters.indexOf(ref) : Math.max(0, keys.findIndex(key => store.hasText(data[key])));
    const context = store.context(keys[slot]);
    if (!context) return;
    const entry = data[context.key];
    if (!entry?.reflection?.value.trim() && entry?.prayer?.value.trim()) field = "prayer";
    current = { ...context, owner: store.owner(), origin, scroll, field, entry, guided: true, groupId };
    if (state.mode === "plans") render();
    else switchMode("plans", { immediate: true });
    const root = document.querySelector(".rp-reader");
    root.scrollTop = 0;
    root.querySelector("h1")?.focus({ preventScroll: true });
  }

  // Display Scripture from Reader. Neither the text nor a publisher's response
  // is copied into the journal record. Never label a fallback with the preferred version.
  function scripture({ chapter, from, to = from }) {
    const preferred = state.versions[0] || "BSB";
    const verses = bibleData[chapter]?.verses.filter(v => v.n >= from && v.n <= to) || [];
    const available = code => verses.length === to - from + 1 && verses.every(v => v[code]?.trim());
    const version = available(preferred) ? preferred : "BSB";
    const numbers = expandedVersionVerseNumbers(chapter, verses.map(v => v.n), version);
    const start = numbers[0] || from;
    const end = numbers.at(-1) || to;
    const ref = chapter + ":" + start + (end > start ? "–" + end : "");
    const text = available(version) ? uniqueVersionVerses(verses, version)
      .map(v => getVerseText(v, version, chapter)).join(" ") : "";
    const citation = escapeHtml(localizedReference(ref, version));
    return `<blockquote dir="auto">${escapeHtml(text || "Scripture unavailable for this passage.")}</blockquote>
      <p class="rp-citation">${citation} · ${escapeHtml(translationDisplayCode(version))}</p>
      ${apiBibleAttributionMarkup([version], "rp-credit", chapter)}`;
  }

  function editor() {
    if (!current) return "";
    if (current.owner !== store.owner()) { reset(); return ""; }
    rememberFocus();
    const { key, plan, run, index, slot, ref, origin, field, entry, guided, confirming, owner } = current;
    const { title, chapters } = plan.days[index];
    const pray = field === "prayer";
    const guide = window.BSBPlanGuide(plan.id, ref);
    const verse = scripture(guide);
    const motion = quietMotion();
    const saved = entries();
    const progress = window.BSBReadingPlans;
    const p = progress.status(plan, progress.capture()[plan.id]);
    const mark = origin === "reader" && p?.record.run === run && !p.future && !p.record.paused && !(p.record.marks[ref] > 0);
    const more = mark && chapters.some(ch => ref !== ch && !(p.record.marks[ch] > 0));
    const backLabel = { reader: "Back to reading", schedule: "Back to plan", journal: window.BSBPlansView.wallActive() ? "Prayer Wall" : "Journal", group: "Back to group" }[origin];
    const buttons = (origin === "schedule" || origin === "group") && chapters.length > 1
      ? `<nav class="rp-slots" aria-label="Reading for this entry">${chapters.map((ch, i) =>
        `<button type="button" data-journal="chapter" data-slot="${i}" aria-pressed="${slot === i}">
          ${ch}${store.hasText(saved?.[store.keyFor(plan, run, index, i)]) ? icons.noteSaved : ""}</button>`).join("")}</nav>` : "";
    return `<div class="rp-row rp-writing-header"><button class="rp-back" type="button" data-journal="back">${icons.arrowLeft} ${backLabel}</button>
        <span class="rp-writing-plan">${plan.title} · Day ${index + 1}</span></div>
      <div class="rp-writing-grid">
        <section class="rp-scripture-panel">
          <div class="rp-panel-art">${art(plan)}</div>
          <div class="rp-panel-heading"><span class="rp-eyebrow">${title ? ref : "Reflect &amp; pray"}</span>
            <h1 tabindex="-1">${title || ref}</h1></div>
          <div class="rp-passage">${guide.chapter === ref ? "" : '<span class="rp-eyebrow">A companion passage</span>'}${verse}</div>
          <button type="button" class="rp-button rp-quiet" data-journal="quiet">${icons.leaf} Quiet time</button>
        </section>
        <section class="rp-glass rp-paper" aria-label="Reflect and pray" data-key="${key}" data-field="${field}">
          ${buttons}
          <div class="rp-steps">
            <button type="button" data-journal="reflection" aria-pressed="${!pray}">${icons.note} Reflect</button>
            <button type="button" data-journal="prayer" aria-pressed="${pray}">${icons.dove} Pray</button>
          </div>
          ${guided ? `<p class="rp-prompt">${escapeHtml(pray ? guide.prayer : guide.question)}</p>` : ""}
          <div class="rp-row rp-field"><span>${pray ? "My prayer" : "My reflection"} · ${date(entry?.[field]?.at || Date.now())}</span>
            <button type="button" data-journal="guide">${guided ? "Write freely" : "Show guide"}</button></div>
          ${owner === "guest" ? privacy(true) : ""}
          ${window.BSBPaper.markup(pray ? "My prayer" : "My reflection",pray ? "Talk to God in your own words…" : "Write what’s on your mind…")}
          <div class="rp-row rp-writing-status">
            ${pray ? `<select data-request aria-label="Prayer status">${[["", "Prayer"], ["open", "Prayer request"], ["answered", "Answered prayer"]]
              .map(([value, label]) => `<option value="${value}" ${entry?.request?.value === value ? "selected" : ""}>${label}</option>`).join("")}</select>` : ""}
            <span role="status" data-save-status></span>
          </div>
          <div data-save-error role="alert"></div>
          ${pray ? `<p class="pw-privacy">Choose Prayer request or Answered prayer to add a private note. Nothing is shared automatically.</p>
            <button type="button" class="rp-back" data-journal="open-wall">${icons.dove} My Prayer Wall ${icons.chevron}</button>` : ""}
          <div class="rp-controls">
            ${!pray ? `<button type="button" data-journal="prayer" class="rp-button rp-primary">Continue to prayer ${icons.chevron}</button>` : ""}
            <button type="button" data-journal="${mark ? "mark" : "done"}" class="rp-button ${pray ? "rp-primary" : ""}">
              ${mark ? (more ? "Mark read &amp; continue" : "Mark as read") : "Done"} ${icons.done}
            </button>
          </div>
          ${!pray && owner !== "guest" && window.BSBPlanGroups?.canShare(plan.id, current.groupId)
            ? `<button type="button" class="rp-back" data-journal="share" disabled>${icons.people} Share reflection…</button>` : ""}
          ${owner === "guest" ? "" : privacy()}
          ${origin === "journal" ? (confirming ? `<div class="rp-controls rp-delete"><p>Delete this reflection and prayer for ${ref}? Copies posted to groups or the community will stay.</p>
            <button type="button" class="rp-button" data-journal="cancel">Cancel</button>
            <button type="button" class="rp-button" data-journal="delete">Delete entry</button></div>`
            : '<button type="button" class="rp-remove" data-journal="confirm">Delete entry</button>') : ""}
        </section>
      </div>
      <dialog class="rp-silence" data-motion="${motion}" aria-label="Quiet time">
        <div class="rp-quiet-content">
          <div class="rp-quiet-text">${icons.leaf}${verse}
            ${pray && guided ? `<p class="rp-quiet-prayer">${escapeHtml(guide.prayer)}</p>` : ""}
          </div>
          <div class="rp-quiet-tools">
            ${window.bsbAmbient ? `<div class="rp-sounds">
              <div class="rp-sound-bar">
                <button type="button" data-ambient-play data-quiet-play aria-label="Play ambient sounds">
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4v16l13-8z"/><path d="M6 5h4v14H6zm8 0h4v14h-4z"/><path d="M6 6h12v12H6z"/></svg>
                </button>
                <button type="button" aria-expanded="${!!current.sounds}" aria-controls="rpQuietOptions" title="Sound settings"><span>${escapeHtml(window.bsbAmbient.selected().name)}</span>${icons.chevron}</button>
              </div>
              <div data-quiet-status role="status"></div>
              <div id="rpQuietOptions" ${current.sounds ? "" : "inert"}><div>${ambientSoundsMarkup("rpQuiet")}</div></div>
            </div>` : ""}
            <div class="rp-quiet-extra"><div>
              <div class="rp-motion-choice"><span>Motion</span>
                ${settingsChoiceMarkup("rpQuietMotion", motion, motions, { label: "Quiet Time motion", wide: true })}
              </div>
              <button type="button" class="rp-button" data-journal="exit">Return ${icons.returnBack}</button>
            </div></div>
          </div>
        </div>
        <span class="rp-sky" aria-hidden="true"><i class="rp-flow"></i><i class="rp-mist"></i><i class="rp-stars"></i></span>
      </dialog>`;
  }

  function updateStatus(root) {
    const { entry, field, failure, draft } = current;
    const status = root.querySelector("[data-save-status]");
    const message = failure ? "" : entry?.[field]?.value.trim() ? "Saved on device" : "Optional";
    if (message !== status.textContent) status.textContent = message;
    const request = root.querySelector("[data-request]");
    const share = root.querySelector('[data-journal="share"]');
    if (share) share.disabled = !!failure || !entry?.reflection?.value.trim();
    if (request) {
      request.disabled = !(draft ?? entry?.prayer?.value)?.trim();
      if (request.disabled) request.value = "";
      request.syncChoice?.();
    }
    root.querySelector("[data-save-error]").innerHTML = failure
      ? `${escapeHtml(failure.error)} <button type="button" data-journal="reload">Discard edit</button>
          <button type="button" data-journal="retry">${failure.conflict ? "Keep my edit" : "Retry"}</button>` : "";
  }

  function save(field, value, format) {
    const { key, owner, entry } = current;
    const result = store.save(owner, key, field, value, entry, format);
    if (result.error) {
      current.failure = { ...result, field, value, format };
      if (field === current.field) current.draft = value;
    } else {
      current.entry = result.entry;
      current.failure = current.draft = null;
    }
    updateStatus(document.querySelector(".rp-writing"));
    return !result.error;
  }

  function refresh() {
    if (state.mode !== "plans") return;
    if (current) {
      if (store.owner() !== current.owner) { reset(); render(); return; }
      const next = entries()?.[current.key];
      if (current.failure || JSON.stringify(next) === JSON.stringify(current.entry)) return;
      const input = document.querySelector("[data-writing]");
      // A concurrent edit must not replace a focused draft underneath the cursor.
      if (input && !store.equalField(current.entry?.[current.field],next?.[current.field]) && document.activeElement === input) {
        current.draft = current.entry?.[current.field]?.value || "";
        current.failure = { field: current.field, value: current.draft, format:current.entry?.[current.field]?.format, conflict: true,
          error: "This entry changed elsewhere. Choose which edit to keep." };
        updateStatus(document.querySelector(".rp-writing"));
        return;
      }
      current.entry = next;
      render();
    } else if (document.querySelector(".rp-library, .rp-journal-empty, .rp-schedule, .pw-personal")) render();
  }

  function finish(mark = false) {
    const context = current;
    paper?.destroy();
    paper = null;
    current = null;
    window.BSBPlansView.returnFromJournal(context, mark);
  }

  function back() {
    if (!current) return false;
    if (current.quiet) document.querySelector(".rp-silence")?.close();
    else if (current.confirming) { current.confirming = false; render(); }
    else if (current.failure) document.querySelector("[data-save-error] button")?.focus();
    else finish();
    return true;
  }

  function action(event) {
    const button = event.target.closest("[data-journal]");
    if (!button) return;
    const { journal, entry, field, slot } = button.dataset;
    if (journal === "wall") return window.BSBPlansView.showWall();
    if (journal === "clear") { reset(); render(); return; }
    if (journal === "more") {
      count += 24;
      render();
      document.querySelectorAll(".rp-entry")[count - 24]?.focus();
      return;
    }
    if (journal === "edit") {
      const item = store.context(entry);
      return open(item.plan, item.run, item.index, item.ref, "journal", 0, field);
    }
    if (!current || current.owner !== store.owner()) return;
    if (journal === "reload" || journal === "retry") {
      const { failure } = current;
      const data = entries();
      if (!data) return;
      current.entry = data[current.key];
      current.failure = current.draft = null;
      if (journal === "retry" && save(failure.field, failure.value, failure.format) && failure.field === "delete") return finish();
      return render();
    }
    if (current.failure) return document.querySelector("[data-save-error] button")?.focus();
    if (journal === "share" && current.field === "reflection") {
      const { plan, index, groupId, entry } = current;
      return window.BSBPlanGroups.share(plan, index, groupId, entry.reflection.value);
    }
    if (journal === "back" || journal === "cancel") return back();
    if (journal === "done" || journal === "mark") return finish(journal === "mark");
    if (journal === "chapter") {
      const { plan, run, index, origin } = current;
      return open(plan, run, index, plan.days[index].chapters[+slot], origin, 0, "reflection", current.groupId);
    }
    if (journal === "open-wall") {
      if (window.BSBPlansView.wallActive()) return finish();
      return window.BSBPlansView.showWall(current);
    }
    if (journal === "quiet") {
      document.dispatchEvent(new Event("bsb-quiet-start"));
      if (window.bsbAmbient?.active()) window.bsbAmbient.pause("Paused", 0);
      current.quiet = true;
      const quiet = document.querySelector(".rp-silence");
      quiet.showModal();
      if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
        quiet.querySelector(".rp-quiet-content").animate([{opacity:0}, {opacity:1}], {duration:400});
      }
      return window.bsbAmbient?.prepareQuiet();
    }
    if (journal === "exit") return document.querySelector(".rp-silence").close();
    if (journal === "delete") {
      if (save("delete")) {
        finish();
        showToast("Journal entry deleted");
      }
      return;
    }
    current.confirming = journal === "confirm";
    if (journal === "guide") current.guided = !current.guided;
    if (journal === "reflection" || journal === "prayer") current.field = journal;
    render();
    document.querySelector(`[data-journal="${current.confirming ? "cancel" : journal}"]`)?.focus();
  }

  function bind(root) {
    verseObserver?.disconnect();
    root.addEventListener("click", action);
    window.BSBPaper.applyFont();
    if (current && root.querySelector("[data-paper-mount]")) {
      const session = current;
      const prev = current.editors?.[current.field];
      const record = current.draft != null ? {value:current.draft, format:current.failure.format} : current.entry?.[current.field];
      paper = window.BSBPaper.mount(root, record, ({value,format}) => {
        if (current === session) save(session.field, value, format);
      },prev?.state);
      root.querySelector(".paper-tools").open = !!prev?.open;
      if (session.restore != null && !session.quiet) {
        paper.view.focus();
        paper.view.dom.scrollTop = session.restore;
      }
      root.querySelector("[data-request]")?.addEventListener("change", e => {
        if (current === session) save("request", e.target.value);
      });
      updateStatus(root);
      const quiet = root.querySelector(".rp-silence");
      // Scale the existing lines without rewrapping words during the fade.
      // The citation needs exactly the extra height, even after rotation.
      verseObserver = new ResizeObserver(([entry]) => {
        quiet.style.setProperty("--verse-height", entry.contentRect.height + "px");
      });
      verseObserver.observe(quiet.querySelector("blockquote"));
      quiet.addEventListener("keydown", e => e.stopPropagation());
      quiet.addEventListener("close", () => {
        if (session !== current || !quiet.isConnected || quiet.open) return;
        stopQuiet();
        setListening(false);
        resumeViewportRefreshAfterInput();
      });
      quiet.querySelector("#rpQuietMotion").addEventListener("change", e => {
        quiet.dataset.motion = e.target.value;
        const toggle = quiet.querySelector("#rpQuietMotionToggle");
        const label = e.target.selectedOptions[0].textContent;
        toggle.querySelector(".settings-choice-selected").textContent = label;
        toggle.setAttribute("aria-label", `Quiet Time motion, ${label}`);
        try { localStorage.setItem(motionKey, e.target.value); } catch {}
      });
      const options = quiet.querySelector("#rpQuietOptions");
      const picker = quiet.querySelector("[aria-controls=rpQuietOptions]");
      const play = quiet.querySelector("[data-quiet-play]");
      function showMixer(open) {
        if (!options) return;
        session.sounds = open;
        options.inert = !open;
        picker.setAttribute("aria-expanded", String(open));
      }
      function setListening(listening) {
        session.listening = listening;
        quiet.classList.toggle("rp-listening", listening);
        if (listening) showMixer(false);
        if (picker) picker.inert = listening;
        quiet.querySelector(".rp-quiet-extra").inert = listening;
      }
      picker?.addEventListener("click", () => showMixer(!session.sounds));
      quiet.addEventListener("click", event => {
        if (play?.dataset.action !== "Pause" || event.target.closest("button, a, input, select, details, #rpQuietOptions, .settings-choice-menu")) return;
        setListening(!session.listening);
      });
      quiet.addEventListener("keydown", event => {
        if (session.listening && event.key === "Tab") setListening(false);
      });
      play?.addEventListener("click", () => {
        session.startedAudio = !window.bsbAmbient.active();
        session.pendingPlay = session.startedAudio;
        if (session.startedAudio && !window.bsbAmbient.preferences.volume) {
          session.pendingPlay = false;
          showMixer(true);
        }
      });
      // Only enter listening mode once the sound actually starts. Changing
      // tracks while adjusting the mixer should leave the controls in place.
      play?.addEventListener("quiet-playback", () => {
        if (!quiet.open) return;
        if (play.dataset.action === "Play") setListening(false);
        else if (play.dataset.action === "Pause" && session.pendingPlay) setListening(true);
        if (play.dataset.action !== "Cancel") session.pendingPlay = false;
      });
      window.bsbAmbient?.syncControls();
      if (current.quiet) {
        setListening(!!session.listening);
        quiet.showModal();
      }
      const version = state.versions[0];
      const { chapter } = window.BSBPlanGuide(current.plan.id, current.ref);
      if (isRemoteTranslation(version) && !remoteVersionData.has(remoteVersionLoadKey(version, chapter))) {
        void ensureRemoteBibleVersion(version, chapter);
      }
    }
    const find = root.querySelector("[data-journal-search]");
    if (find) {
      find.value = search;
      const filter = () => {
        search = find.value;
        kind = root.querySelector("[data-journal-kind]").value;
        planFilter = root.querySelector("[data-journal-plan]").value;
        count = 24;
        root.querySelector("[data-journal-results]").innerHTML = results(entries() || {});
      };
      find.addEventListener("input", filter);
      root.querySelectorAll(".rp-filters select").forEach(select => select.addEventListener("change", filter));
    }
    if (focus) {
      const el = root.querySelector("#" + focus.id);
      if (el) {
        el.focus({ preventScroll: true });
        el.setSelectionRange(focus.start, focus.end);
        el.scrollTop = focus.top;
      }
      focus = null;
    }
  }

  window.addEventListener("storage", event => {
    if (event.key === "lw_account_data_owner" || event.key === null) {
      window.BSBPlansView.reset();
      if (state.mode === "plans") render();
    } else if (event.key.startsWith("lw_plan_journal:")) refresh();
  });
  window.BSBJournalView = { reset, entries, privacy, library, editor, open, back, bind, refresh };
})();
