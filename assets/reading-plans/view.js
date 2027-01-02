(() => {
  "use strict";
  const progress = window.BSBReadingPlans;
  const journal = window.BSBJournalView;
  const groups = window.BSBPlanGroups;
  const pageSize = 14;
  const collections = [
    ["Start with a week", ["peace", "parables", "storms", "prayer", "gratitude"]],
    ["Growing in faith", ["fruit", "rooted", "life", "wisdom"]],
    ["Journey through Scripture", ["gospels", "new-testament", "psalms", "whole-bible", "chronological"]],
  ];
  const tabs = { discover: "Discover", mine: "My Plans", together: "Together", completed: "Completed", journal: "Journal" };
  const glyphs = { discover: "compass", mine: "book", together: "people", completed: "done", journal: "noteAdd" };
  const catalog = window.BSBPlanCatalog;
  const find = id => catalog().find(plan => plan.id === id);
  const status = plan => progress.status(plan, progress.capture()[plan.id]);
  const dateLabel = (key, year = false) => dateFromKey(key).toLocaleDateString(undefined,
    { month: "short", day: "numeric", ...(year ? { year: "numeric" } : {}) });

  let tab, detail, session, confirmAction, startDate, page, wallReturn;
  const positions = new Map();
  let displayedDate;

  function reset() {
    tab = detail = session = confirmAction = startDate = page = wallReturn = null;
    positions.clear();
    journal?.reset();
    window.BSBPrayerWall?.reset();
    groups?.reset();
  }

  function art(plan) {
    if (typeof plan.art === "string") return `<span class="rp-art rp-${plan.art}" aria-hidden="true"></span>`;
    return `<span class="rp-art" aria-hidden="true" style="--col:${plan.art % 3};--row:${Math.floor(plan.art / 3)}"></span>`;
  }

  function summary(plan, p) {
    if (!p) return plan.days.length + " days";
    if (p.complete) return "Completed";
    if (p.record.paused) return "Paused · Day " + (p.next.index + 1);
    if (p.future) return "Starts " + dateLabel(p.record.start, true);
    return `Day ${p.next.index + 1} of ${plan.days.length}`;
  }

  function meter(p) {
    return `<progress max="${p.total}" value="${p.done}" aria-label="${p.done} of ${p.total} chapters read"></progress>`;
  }

  function feature(plan, p) {
    return `<button type="button" class="rp-feature" data-plan="details" data-id="${plan.id}">
      ${art(plan)}
      <span class="rp-eyebrow">Featured plan <span>·</span> ${summary(plan, p)}</span>
      <strong>${plan.title}</strong>
      <span class="rp-intro">${plan.description}</span>
      <span class="rp-feature-link">${p ? "View schedule" : "Explore plan"} ${icons.chevron}</span>
    </button>`;
  }

  function tile(plan, p) {
    return `<button type="button" class="rp-tile" data-plan="details" data-id="${plan.id}">
      ${art(plan)}
      <span class="rp-badge">${p?.complete ? icons.done : icons.plans} ${summary(plan, p)}</span>
      <strong>${plan.title}</strong>
      ${p ? meter(p) : ""}
    </button>`;
  }

  function shelf([label, ids], statuses) {
    return `<section class="rp-collection" aria-label="${label}">
      <div class="rp-row"><h2>${label}</h2>
        <div class="rp-arrows" hidden>
          <button type="button" data-plan="scroll" data-step="-1" aria-label="Previous plans in ${label}">${icons.chevronLeft}</button>
          <button type="button" data-plan="scroll" data-step="1" aria-label="More plans in ${label}">${icons.chevron}</button>
        </div>
      </div>
      <div class="rp-shelf">${ids.map(id => tile(find(id), statuses[id])).join("")}</div>
    </section>`;
  }

  function nextLabel(p) {
    if (p.record.paused) return "Resume plan";
    if (p.future) return "Start today";
    if (p.behind) return "Catch up";
    if (p.next.index > p.dayIndex) return "Read ahead";
    return p.done ? "Continue" : "Read now";
  }

  function myPlan(plan, p) {
    return `<section class="rp-current rp-glass" aria-label="${plan.title}" data-run="${p.record.run}">
      <button type="button" class="rp-overview" data-plan="details" data-id="${plan.id}">
        <span class="rp-cover">${art(plan)}</span>
        <span><small>${summary(plan, p)} · ${p.next.ref}</small><strong>${plan.title}</strong>${meter(p)}
        <span>${p.daysDone} of ${plan.days.length} days complete</span></span>
      </button>
      <div class="rp-row">
        <button type="button" class="rp-button" data-plan="details" data-id="${plan.id}">Schedule</button>
        <button type="button" class="rp-button rp-primary" data-plan="continue" data-id="${plan.id}">
          ${nextLabel(p)} ${icons.chevron}
        </button>
      </div>
    </section>`;
  }

  function wallActive() { return tab === "wall"; }

  function showWall(entry) {
    if (state.mode !== "plans" || !wallActive()) playModeTransitionSound("prayer-wall");
    reset();
    // Keep only the route back to a reading. Never cache private writing here.
    if (entry) {
      const {key, origin, scroll, groupId, owner} = entry;
      wallReturn = {key, origin, scroll, groupId, owner};
    }
    tab = "wall";
    if (state.mode === "plans") render();
    else switchMode("plans", { immediate: true });
  }

  function resumeEntry() {
    const target = wallReturn;
    wallReturn = null;
    const reading = target && window.BSBPlanJournal.context(target.key);
    if (!reading || target.owner !== window.BSBPlanJournal.owner()) return showWall();
    const {plan, run, index, ref} = reading;
    tab = target.origin === "journal" ? "journal" : "mine";
    journal.open(plan, run, index, ref, target.origin, target.scroll, "prayer", target.groupId);
  }

  function landing() {
    if (wallActive()) return window.BSBPrayerWall.hub(journal.entries(), journal.privacy(), wallReturn && window.BSBPlanJournal.context(wallReturn.key)?.ref);
    const records = progress.capture();
    const statuses = Object.fromEntries(catalog().map(plan => [plan.id, progress.status(plan, records[plan.id])]));
    const latest = (a, b) => statuses[b.id].latest - statuses[a.id].latest;
    const active = catalog().filter(({ id }) => statuses[id]?.next).sort(latest);
    const completed = catalog().filter(({ id }) => statuses[id]?.complete).sort(latest);
    const selected = tab || (groups?.pending() ? "together" : active.length ? "mine" : "discover");
    let body;
    if (selected === "together") {
      body = groups.library();
    } else if (selected === "journal") {
      body = journal.library();
    } else if (selected === "discover") {
      body = feature(catalog()[0], statuses[catalog()[0].id]) + collections.map(row => shelf(row, statuses)).join("");
    } else if (selected === "mine" && active.length) {
      body = `<h2>Continue reading</h2><div class="rp-cards">${active.map(plan => myPlan(plan, statuses[plan.id])).join("")}</div>`;
      if (!state.authUser && !window.bsbOffline?.active) {
        body += '<p class="rp-hint">Progress is saved on this device. Sign in to sync your plans across devices.</p>';
      }
      const suggestions = collections.flatMap(([, ids]) => ids.filter(id => !statuses[id]).slice(0, 2));
      if (suggestions.length) body += shelf(["More to explore", suggestions], statuses);
    } else if (selected === "completed" && completed.length) {
      body = `<div class="rp-finished">${completed.map(plan => tile(plan, statuses[plan.id])).join("")}</div>`;
    } else {
      body = `<section class="rp-empty rp-glass">${icons.plans}
        <h2>${selected === "mine" ? "Choose your first plan" : "Completed plans will appear here"}</h2>
        <p>${selected === "mine" ? "Start with a week or read the whole Bible in a year." : "Revisit the readings or start a plan again."}</p>
        <button type="button" class="rp-button rp-primary" data-plan="tab" data-id="discover">Discover plans</button>
      </section>`;
    }
    return `<div class="rp-heading rp-row"><div class="rp-brand"><h1 tabindex="-1">Reading Plans <span class="rp-beta">Beta</span></h1>
        <button type="button" class="rp-button rp-wall-shortcut" data-plan="wall">${icons.dove} Prayer Wall</button></div>
      <nav class="rp-tabs rp-glass" aria-label="Reading plans">
        ${Object.entries(tabs).map(([id, label]) => `<button type="button" data-plan="tab" data-id="${id}" aria-pressed="${selected === id}">${icons[glyphs[id]]}<span>${label}</span>${id === "together" ? groups?.badge() || "" : ""}</button>`).join("")}
      </nav></div>${body}`;
  }

  function actions(plan, p) {
    const together = `<button type="button" class="rp-button" data-together="new" data-id="${plan.id}">${icons.people} Read together</button>`;
    if (!p || confirmAction === "restart") {
      return `<form class="rp-start" data-plan-start>
        ${p ? "<p>Restarting clears progress and keeps your journal entries. Start over?</p>" : ""}
        <label>Start date <input type="date" required min="1000-01-01" max="9998-12-31" value="${startDate || localDateKey()}"></label>
        <button type="submit" class="rp-button rp-primary">${p ? "Restart plan" : "Start plan"} ${icons.chevron}</button>
        ${p ? '<button type="button" class="rp-button" data-plan="cancel">Cancel</button>' : together}
      </form>`;
    }
    if (confirmAction === "remove") {
      return `<div class="rp-controls"><p>Remove this plan and clear progress? Your journal entries will stay.</p>
        <button type="button" class="rp-button" data-plan="cancel">Cancel</button>
        <button type="button" class="rp-button rp-primary" data-plan="remove">Remove plan</button></div>`;
    }
    const { record, complete, next, dayIndex } = p;
    const date = next && dateKeyOffset(record.start, next.index);
    const note = complete ? "Plan complete" : record.paused ? "Schedule paused"
      : next.index === dayIndex ? "Today" : dateLabel(date, true);
    return `<div class="rp-progress">
        <strong>${note}${next ? ` · Day ${next.index + 1} · ${next.ref}` : ""}</strong>
        ${meter(p)}
        <span>${p.daysDone} of ${plan.days.length} days complete · ${p.done} of ${p.total} chapters read</span>
      </div>
      <div class="rp-controls">
        ${complete ? "" : `<button type="button" class="rp-button rp-primary" data-plan="continue">${nextLabel(p)} ${icons.chevron}</button>`}
        ${p.behind && !record.paused ? '<button type="button" class="rp-button" data-plan="today">Move next reading to today</button>' : ""}
        ${!complete && !record.paused && !p.future ? '<button type="button" class="rp-button" data-plan="pause">Pause</button>' : ""}
        ${together}
        <span class="rp-manage">
          <button type="button" class="rp-minor" data-plan="ask-restart">${complete ? "Read again" : "Restart"}</button>
          <button type="button" class="rp-minor" data-plan="ask-remove">Remove</button>
        </span>
      </div>`;
  }

  function schedule(plan, p) {
    const pages = Math.ceil(plan.days.length / pageSize);
    const start = page * pageSize;
    const saved = p && journal?.entries();
    const rows = plan.days.slice(start, start + pageSize).map(({ title, chapters }, i) => {
      const index = i + start;
      const today = p && !p.record.paused && index === p.dayIndex;
      const date = p && !p.record.paused ? dateKeyOffset(p.record.start, index) : "";
      const links = chapters.map(ref => {
        const read = p?.record.marks[ref] > 0;
        const canMark = p && !p.record.paused && !p.future;
        const mark = canMark ? `<button type="button" class="rp-toggle" data-plan="${read ? "undo" : "read"}"
          data-ref="${ref}" data-index="${index}" aria-label="Mark ${ref} ${read ? "unread" : "as read"}">
          <span class="rp-check ${read ? "is-read" : ""}">${read ? icons.done : ""}</span></button>` : "";
        return `<span class="rp-link">${mark}<button type="button" class="rp-chapter" data-plan="open" data-ref="${ref}" data-index="${index}">
          ${!canMark && read ? icons.done : ""}${ref}${canMark ? "" : icons.chevron}
        </button></span>`;
      }).join("");
      const written = saved && chapters.some((_, slot) => window.BSBPlanJournal.hasText(
        saved[window.BSBPlanJournal.keyFor(plan, p.record.run, index, slot)]));
      const reflect = saved && (!p.future || written)
        ? `<button type="button" data-plan="reflect" data-index="${index}" class="rp-day-journal"
            aria-label="${written ? "Open journal" : "Reflect and pray"} for day ${index + 1}">
            ${written ? icons.noteSaved : icons.noteAdd} ${written ? "View entry" : "Reflect &amp; pray"}
          </button>` : "";
      return `<li ${today ? 'aria-current="date"' : ""}>
        <span class="rp-day">Day ${index + 1}${date ? `<small>${today ? "Today" : dateLabel(date)}</small>` : ""}</span>
        <div>${title ? `<strong>${title}</strong>` : ""}${window.BSBVideos?.dayButton(plan, index) || ""}<div class="rp-links">${links}</div></div>${reflect}
      </li>`;
    }).join("");
    return `<section class="rp-schedule" data-run="${p?.record.run || ""}" aria-label="Reading schedule">
      <div class="rp-row"><h2 tabindex="-1">Daily readings</h2>
      ${pages > 1 ? `<div class="rp-pager">
        <button type="button" data-plan="page" data-step="-1" aria-label="Previous days" ${!page ? "disabled" : ""}>${icons.chevronLeft}</button>
        <select aria-label="Choose days" data-plan-page>${Array.from({ length: pages }, (_, i) => {
          const from = i * pageSize + 1, to = Math.min(plan.days.length, (i + 1) * pageSize);
          const label = from === to ? `Day ${from}` : `Days ${from}–${to}`;
          return `<option value="${i}" ${i === page ? "selected" : ""}>${label}</option>`;
        }).join("")}</select>
        <button type="button" data-plan="page" data-step="1" aria-label="Next days" ${page === pages - 1 ? "disabled" : ""}>${icons.chevron}</button>
      </div>` : ""}</div>
      <ol class="rp-glass" start="${start + 1}">${rows}</ol>
    </section>`;
  }

  function completion(plan, group, hosting) {
    const days = plan.days.length;
    const chapters = plan.days.reduce((total, day) => total + day.chapters.length, 0);
    return `<section class="pw-celebration" aria-label="Plan completed">
      ${art(plan)}<span class="rp-eyebrow">${icons.star} ${group ? "Completed together" : "Plan complete"}</span>
      <h2>${plan.title}</h2>
      <p>${days} days · ${chapters} chapters${group ? " · " + dateLabel(localDateKey(new Date(group.celebrated)), true) : ""}</p>
      <p>Which passage will you carry with you?</p>
      <div class="rp-controls">
        ${group ? `<button type="button" class="rp-button" data-together="final-reflection">Share a reflection</button>
          ${hosting ? '<button type="button" class="rp-button" data-together="next-plan">Choose the next plan</button>' : ""}` :
          `<button type="button" class="rp-button" data-plan="reflect" data-index="${days - 1}">Reflect &amp; pray</button>
          <button type="button" class="rp-button" data-plan="discover-more">Choose another plan</button>`}
      </div>
    </section>`;
  }

  function details(plan) {
    const p = status(plan);
    page ??= Math.floor((p?.next?.index || 0) / pageSize);
    return `<button type="button" class="rp-back" data-plan="back">${icons.arrowLeft} Reading Plans</button>
      ${p?.complete ? `<div data-run="${p.record.run}">${completion(plan)}</div>` : ""}
      <div class="rp-detail rp-glass" data-run="${p?.record.run || ""}">
        <span class="rp-cover">${art(plan)}</span>
        <div class="rp-info">
          <span class="rp-eyebrow">${plan.days.length} days · Big Screen Bible</span>
          <h1 tabindex="-1">${plan.title}</h1>
          <p>${plan.description}</p>
          ${actions(plan, p)}
        </div>
      </div>
      ${!p ? '<p class="rp-hint">Choose a chapter to preview it in Reader. Use the headphones beside the chapter title to listen where audio is available.</p>' : ""}
      ${schedule(plan, p)}`;
  }

  function view() {
    displayedDate = localDateKey();
    const old = document.querySelector(".rp-reader");
    if (old) positions.set(old.dataset.location, {
      top: old.scrollTop, left: [...old.querySelectorAll(".rp-shelf")].map(el => el.scrollLeft),
    });
    const editor = journal?.editor();
    const content = editor || (detail ? details(detail) : landing());
    const location = editor ? "entry" : detail?.id || (tab === "together" || (!tab && groups?.pending()) ? groups.location()
      : tab || "home");
    // Account and viewport refreshes can rebuild the current page several
    // times on app resume. Only animate an actual change of destination.
    const entering = old?.dataset.location !== location;
    return `<section class="rp-reader" ${entering ? "data-enter" : ""} aria-label="${wallActive() && !editor ? "Prayer Wall" : "Reading Plans"}" data-location="${location}">
      <div class="rp-wrap ${editor ? "rp-writing" : detail ? "rp-inside" : ""}">${content}</div></section>`;
  }

  function refreshDate() {
    if (state.mode === "plans" && displayedDate && displayedDate !== localDateKey()) render();
  }

  function showDetails(plan, index, returning = false) {
    detail = plan;
    confirmAction = startDate = null;
    page = index == null ? null : Math.floor(index / pageSize);
    if (!returning) positions.delete(plan.id);
    if (state.mode === "plans") render();
    else switchMode("plans", { immediate: true });
    const focus = returning && positions.has(plan.id)
      ? document.querySelector(`.rp-chapter[data-index="${index}"]`) : null;
    (focus || document.querySelector(".rp-wrap h1"))?.focus({ preventScroll: true });
  }

  function back() {
    if (journal?.back()) return;
    if (wallActive() && wallReturn) return resumeEntry();
    if (wallActive()) { reset(); render(); return; }
    if (!detail && tab === "together" && groups.back()) return;
    if (confirmAction) {
      confirmAction = startDate = null;
      render();
      return;
    }
    if (!detail) return;
    const id = detail.id;
    detail = null;
    render();
    const target = document.querySelector(`[data-plan="details"][data-id="${id}"]`) || document.querySelector(".rp-wrap h1");
    target?.focus({ preventScroll: true });
  }

  function showTogether() {
    detail = confirmAction = startDate = session = null;
    tab = "together";
    if (state.mode === "plans") render();
    else switchMode("plans", { immediate: true });
  }

  function openReading(plan, index, ref, groupId = null) {
    if (!plan.days[index]?.chapters.includes(ref) || !setReferenceFromString(ref)) return;
    const root = document.querySelector(".rp-reader");
    if (root && root.dataset.location === plan.id) positions.set(plan.id, { top: root.scrollTop });
    else positions.delete(plan.id);
    session = { id: plan.id, index, ref, run: status(plan)?.record.run, owner: accountDataOwner(), groupId };
    state.mode = "reader";
    state.libraryOpen = false;
    state.selectedVerses = [];
    state.keyboardSelectionAnchor = null;
    state.pendingVerseFocus = false;
    state.searchQuery = "";
    state.focusSearchResultsOpen = false;
    state.focusReferenceOpen = false;
    resetFocusToolSurfaces();
    // A link used to enter the site should not reopen its old verse on a plan reload.
    const url = new URL(window.location.href);
    for (const key of ["ref", "reference", "verses"]) url.searchParams.delete(key);
    window.history.replaceState(null, "", url);
    localStorage.setItem("lw_last_used_mode", "reader");
    recordHistory();
    render();
    document.getElementById("scriptureReadingRegion")?.focus({ preventScroll: true });
  }

  // Once a reader leaves the assigned chapter the normal Reader owns navigation again.
  function reading() {
    if (!session) return null;
    if (session.owner !== accountDataOwner() || state.mode !== "reader" || session.ref !== state.reference
      || state.sharedPassage || state.isVerseOfDayActive || window.BSBImportedReader?.isActive()) session = null;
    return session;
  }

  function restore(saved) {
    if (Number.isInteger(saved?.index) && find(saved.id)?.days[saved.index]?.chapters.includes(saved.ref)) {
      session = saved;
      reading();
    }
  }

  function readerBars() {
    const current = reading();
    if (!current) return null;
    const { id, index, ref, run } = current;
    const plan = find(id);
    const p = status(plan);
    const { chapters, title } = plan.days[index];
    const read = p?.record.marks[ref] > 0;
    const canMark = run && p?.record.run === run && !p.record.paused && !p.future;
    const more = chapters.some(key => key !== ref && !(p?.record.marks[key] > 0));
    const chapterLabel = chapters.length > 1 ? ` · Reading ${chapters.indexOf(ref) + 1} of ${chapters.length}` : "";
    const label = `${canMark ? "" : "Preview · "}Day ${index + 1} of ${plan.days.length}${chapterLabel}`;
    const action = canMark ? `<button type="button" class="rp-button rp-primary" data-plan="${read ? "undo" : "read"}">
      ${read ? "Mark unread" : more ? "Mark read & continue" : "Mark as read"} ${read ? "" : icons.done}</button>` : "";
    return {
      top: `<div class="rp-context rp-glass">
        <button type="button" class="rp-return" data-plan="return">${icons.arrowLeft}
          <span><strong>${plan.title}</strong><small>${label}${read ? " · Read" : ""}</small></span>
        </button>
        <button type="button" class="rp-dismiss" data-plan="dismiss" aria-label="Hide reading plan controls">${icons.clear}</button>
      </div>`,
      bottom: `<div class="rp-context rp-end rp-glass">
        <span><strong>${title || ref}</strong><small>${label}</small></span>
        <button type="button" class="rp-button" data-plan="return">Back to ${current.groupId ? "group" : "plan"}</button>
        ${canMark ? `<button type="button" class="rp-button rp-reflect" data-plan="reflect">${icons.noteAdd} Reflect &amp; pray</button>` : ""}
        ${action}
      </div>`,
    };
  }

  function readerAction(action) {
    const current = reading();
    if (!current) return;
    const { id, ref, index, run, groupId } = current;
    const plan = find(id);
    if (action === "dismiss") {
      session = null;
      renderPreservingReaderScroll();
      return;
    }
    if (action === "return") return groupId ? groups.enter(groupId, index) : showDetails(plan, index, true);
    if (action === "reflect") {
      const scroll = document.querySelector(".scripture")?.scrollTop || 0;
      return journal.open(plan, run, index, ref, "reader", scroll, "reflection", groupId);
    }
    markReading(plan, run, index, ref, action, groupId);
  }

  function markReading(plan, run, index, ref, action, groupId) {
    if (!progress.save(plan, run, action, ref)) return false;
    const p = status(plan);
    const next = plan.days[index].chapters.find(key => !(p.record.marks[key] > 0));
    if (action === "read" && next) return openReading(plan, index, next, groupId);
    if (groupId) groups.enter(groupId, index);
    else {
      tab = p.complete ? "completed" : "mine";
      showDetails(plan, p.next?.index);
      if (action === "read") window.BSBReleaseUI?.milestone();
    }
    showToast(action === "undo" ? "Marked unread" : p.complete ? "Plan complete · " + plan.title : `Day ${index + 1} complete`);
  }

  function returnFromJournal({ plan, run, index, ref, origin, scroll, key, groupId }, mark) {
    if (origin === "journal") {
      render();
      (document.querySelector(`[data-entry="${key}"]`) || document.querySelector(".rp-wrap h1"))?.focus({ preventScroll: true });
    } else if (origin === "group") {
      groups.enter(groupId, index);
    } else if (status(plan)?.record.run !== run) {
      showDetails(plan);
    } else if (mark) {
      if (markReading(plan, run, index, ref, "read", groupId) === false) showDetails(plan, index);
    } else if (origin === "reader") {
      const saved = positions.get(plan.id);
      openReading(plan, index, ref, groupId);
      if (saved) positions.set(plan.id, saved);
      const scripture = document.querySelector(".scripture");
      if (scripture) scripture.scrollTop = scroll;
    } else {
      showDetails(plan, index, true);
    }
  }

  function setPage(number) {
    page = number;
    render();
    const heading = document.querySelector(".rp-schedule h2");
    heading.focus({ preventScroll: true });
    heading.closest(".rp-row").scrollIntoView({ block: "start" });
  }

  function start(event) {
    event.preventDefault();
    const input = event.target.querySelector("input");
    if (!progress.validDate(input.value)) return input.reportValidity();
    const run = Number(document.querySelector(".rp-detail").dataset.run) || undefined;
    if (!progress.save(detail, run, "start", input.value)) return;
    confirmAction = startDate = null;
    tab = "mine";
    const p = status(detail);
    if (!p.future) return openReading(detail, 0, p.next.ref);
    showDetails(detail, 0);
    showToast("Plan scheduled for " + dateLabel(p.record.start, true));
  }

  function handleClick(event) {
    const button = event.target.closest("[data-plan]");
    if (!button || button.disabled) return;
    const { plan: action, id, index, ref, step } = button.dataset;
    if (state.mode === "reader") return readerAction(action);
    if (action === "scroll") {
      const shelf = button.closest(".rp-collection").querySelector(".rp-shelf");
      shelf.scrollBy({ left: Number(step) * shelf.clientWidth * 0.8,
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
      return;
    }
    if (action === "wall") return showWall();
    if (action === "resume-entry") return resumeEntry();
    if (action === "tab") {
      wallReturn = null;
      groups?.home(id === "together");
      if (id === "journal") journal.reset();
      tab = id;
      render();
      document.querySelector('.rp-tabs [aria-pressed="true"]').focus({ preventScroll: true });
      return;
    }
    if (action === "details") return showDetails(find(id));
    if (action === "discover-more") {
      detail = null;
      tab = "discover";
      groups?.home();
      return render();
    }
    if (action === "back" || action === "cancel") return back();
    if (action === "page") return setPage(page + Number(step));
    if (action === "open") return openReading(detail, Number(index), ref);
    if (action === "ask-restart" || action === "ask-remove") {
      confirmAction = action.slice(4);
      render();
      document.querySelector('.rp-info input, .rp-info [data-plan="cancel"]')?.focus();
      return;
    }
    const plan = id ? find(id) : detail;
    const p = status(plan);
    if (!p) return render();
    const run = Number(button.closest("[data-run]").dataset.run);
    if (action === "reflect") return journal.open(plan, run, Number(index), null, "schedule");
    if (action === "read" || action === "undo") {
      if (!progress.save(plan, run, action, ref)) return;
      const updated = status(plan);
      if (updated.complete || p.complete) tab = updated.complete ? "completed" : "mine";
      render();
      document.querySelector(`.rp-toggle[data-ref="${ref}"]`)?.focus({ preventScroll: true });
      if (action === "read" && plan.days[Number(index)]?.chapters.every(key => updated.record.marks[key] > 0)) window.BSBReleaseUI?.milestone();
      showToast(updated.complete ? "Plan complete · " + plan.title : ref + (action === "read" ? " marked as read" : " marked unread"));
      return;
    }
    if (action === "continue") {
      if (p.record.paused || p.future) {
        if (!progress.save(plan, run, p.record.paused ? "resume" : "today")) return;
        if (p.record.paused) return showDetails(plan);
      }
      if (p.next) return openReading(plan, p.next.index, p.next.ref);
      return showDetails(plan);
    }
    if (progress.save(plan, run, action)) {
      if (action === "remove") {
        confirmAction = null;
        back();
        showToast("Plan removed");
      } else {
        showDetails(plan);
        showToast(action === "pause" ? "Schedule paused" : "Your next reading is scheduled for today");
      }
    }
  }

  let observer;
  function bind() {
    observer?.disconnect();
    if (state.mode === "reader" && session) {
      document.querySelectorAll(".rp-context").forEach(bar => bar.addEventListener("click", handleClick));
      return;
    }
    const root = document.querySelector(".rp-reader");
    if (!root) return;
    root.addEventListener("click", handleClick);
    root.querySelector("[data-plan-start]")?.addEventListener("submit", start);
    root.querySelector("[data-plan-start] input[type=date]")?.addEventListener("input", e => { startDate = e.target.value; });
    root.querySelector("[data-plan-page]")?.addEventListener("change", e => setPage(Number(e.target.value)));
    const saved = positions.get(root.dataset.location);
    root.scrollTop = saved?.top || 0;
    enhanceChoices(root);
    if (matchMedia("(hover:hover) and (prefers-reduced-motion:no-preference)").matches) {
      root.addEventListener("pointermove", e => {
        const tile = e.target.closest("button.rp-tile, button.rp-feature");
        if (!tile) return;
        const box = tile.getBoundingClientRect();
        tile.style.setProperty("--light-x", (e.clientX - box.left) + "px");
        tile.style.setProperty("--light-y", (e.clientY - box.top) + "px");
      });
    }
    journal?.bind(root);
    groups?.bind(root);
    window.BSBPrayerWall?.bind(root);
    observer = new ResizeObserver(entries => entries.forEach(({ target }) => syncShelf(target)));
    root.querySelectorAll(".rp-shelf").forEach((shelf, i) => {
      shelf.scrollLeft = saved?.left?.[i] || 0;
      shelf.addEventListener("scroll", () => syncShelf(shelf), { passive: true });
      observer.observe(shelf);
      syncShelf(shelf);
    });
  }

  function syncShelf(shelf) {
    const controls = shelf.previousElementSibling.querySelector(".rp-arrows");
    const max = shelf.scrollWidth - shelf.clientWidth;
    controls.hidden = max <= 1;
    controls.firstElementChild.disabled = shelf.scrollLeft < 1;
    controls.lastElementChild.disabled = shelf.scrollLeft >= max - 1;
  }

  // Use the site's listbox and positioner. Keep the form control so validation,
  // native FormData, and existing change handlers all see the same selection.
  function enhanceChoices(root) {
    root.querySelectorAll("select:not([data-settings-choice-select])").forEach((select, i) => {
      const id = select.id || "rpChoice" + (root.closest("dialog") ? "Dialog" : "Page") + i;
      const label = select.getAttribute("aria-label") || select.labels?.[0]?.firstChild?.textContent.trim() || "Choose";
      const choices = Array.from(select.options, option => ({
        label: option.textContent.trim(), value: option.value, disabled: option.disabled
      }));
      const holder = document.createElement("template");
      holder.innerHTML = settingsChoiceMarkup(id, select.value, choices, {label, disabled: select.disabled});
      const wrap = holder.content.firstElementChild;
      const toggle = wrap.querySelector("button");
      select.replaceWith(wrap);
      wrap.querySelector("select").replaceWith(select);
      select.id = id;
      select.classList.add("settings-native-choice");
      select.setAttribute("data-settings-choice-select", "");
      select.setAttribute("aria-label",label);
      select.setAttribute("aria-hidden","true");
      select.tabIndex = -1;
      const sync = () => {
        const text = select.selectedOptions[0]?.textContent.trim() || label;
        toggle.querySelector(".settings-choice-selected").textContent = text;
        toggle.setAttribute("aria-label", label + ", " + text);
        toggle.disabled = select.disabled;
        toggle.setAttribute("aria-disabled",String(select.disabled));
      };
      select.addEventListener("change",sync);
      select.addEventListener("invalid",event => {
        event.preventDefault();
        toggle.focus();
        if (!toggle.disabled) openSettingsChoiceMenu(toggle);
      });
      select.syncChoice = sync;
      bindSettingsChoiceTrigger(toggle);
    });
    root.querySelectorAll("[data-settings-choice-toggle]").forEach(bindSettingsChoiceTrigger);
  }

  window.BSBPlansView = { view, showWall, wallActive, enhanceChoices, bind, reset, back, reading, restore, readerBars, refreshDate, art, returnFromJournal,
    showTogether, openReading, showDetails, completion };
})();
