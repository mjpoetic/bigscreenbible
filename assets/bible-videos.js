// Only load the YouTube embed after a video is selected. The catalog and all personal controls work locally.
window.BSBVideos = (() => {
  const { videos, forChapter, forDay, isOverview, embedUrl } = window.BSBVideoCatalog;
  const icon = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="9.5"/><path d="M10 7.5v9l7-4.5z" fill="currentColor" stroke="none"/></svg>';
  const watchedIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="12" r="9.5"/><path d="m7.5 12 3 3 6-6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const categories = [...new Set(videos.map(video => video.category))];
  const categoryChoices = [{ value: "", label: "All types" }, ...categories.map(label => ({ value: label, label }))];
  const suggestions = () => localStorage.getItem("lw_video_suggestions") !== "off";
  const storageKey = (owner = accountDataOwner() || guestDataOwner) => "lw_bible_videos:" + owner;
  const forget = owner => localStorage.removeItem(storageKey(owner));
  const close = () => document.querySelector(".bv-dialog")?.close();
  const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const youtubeOrigin = "https://www.youtube-nocookie.com";

  function preferences() {
    try {
      const data = JSON.parse(localStorage.getItem(storageKey()));
      if (data && typeof data === "object" && !Array.isArray(data)) return data;
    } catch {}
    return {};
  }

  function toggle(id, key) {
    const data = preferences();
    if (!data[id] || typeof data[id] !== "object") data[id] = {};
    const flags = data[id];
    if (flags[key]) delete flags[key];
    else flags[key] = true;
    if (!Object.keys(flags).length) delete data[id];
    try {
      localStorage.setItem(storageKey(), JSON.stringify(data));
      return true;
    } catch {
      return false;
    }
  }

  function chapterButton(ref = state.reference) {
    const [video] = forChapter(ref);
    if (!video) return "";
    const label = "Watch the BibleProject overview of " + escapeHtml(video.title);
    return `<button type="button" class="bv-open" data-videos="${escapeHtml(ref)}" aria-label="${label}" title="${label}" aria-haspopup="dialog">${icon}</button>`;
  }

  function bigScreenButton(ref = state.reference) {
    if (!suggestions() || navigator.onLine === false) return "";
    return chapterButton(ref);
  }

  function tool(className = "", index = null) {
    return `<button type="button" class="${className}" data-videos aria-label="Videos" aria-haspopup="dialog" data-tooltip="Videos"${index === null ? "" : ` style="--focus-tool-index: ${index}"`}>${icon}</button>`;
  }

  function picker(ref) {
    const overview = forChapter(ref).find(isOverview);
    if (!overview) return "";
    return `<button type="button" class="bv-picker" data-videos="${escapeHtml(ref)}" aria-haspopup="dialog">
      ${icon}<span>Book overview · ${escapeHtml(overview.title)}</span></button>`;
  }

  function dayButton(plan, index) {
    if (!suggestions()) return "";
    const list = forDay(plan, index);
    if (!list.length) return "";
    const [first] = list;
    return `<button type="button" class="bv-day" data-videos data-video-plan="${plan.id}" data-video-day="${index}" aria-haspopup="dialog">
      ${icon}<span>${escapeHtml(first.title)} · ${first.episode ? "Full episode" : first.duration}${list.length > 1 ? ` · +${list.length - 1} more` : ""}</span></button>`;
  }

  function suggestion() {
    if (!suggestions() || state.focusMode || state.mode !== "reader") return "";
    const session = window.BSBPlansView?.reading();
    if (session) {
      const plan = window.BSBPlanCatalog().find(item => item.id === session.id);
      if (!plan || plan.days[session.index].chapters[0] !== session.ref) return "";
      const button = dayButton(plan, session.index);
      return button ? `<div class="bv-suggestion"><span>Day ${session.index + 1} · Optional videos</span>${button}</div>` : "";
    }
    if (!state.reference.endsWith(" 1")) return "";
    const video = forChapter(state.reference).find(isOverview);
    if (!video) return "";
    const flags = preferences()[video.id];
    if (flags?.dismissed || flags?.watched) return "";
    return `<div class="bv-suggestion">
      <button type="button" class="bv-intro" data-videos aria-haspopup="dialog">${icon}<span>Overview · ${escapeHtml(video.title)} · ${video.duration}</span></button>
      <button type="button" data-dismiss-video="${video.id}" aria-label="Dismiss book overview">${icons.clear}</button>
    </div>`;
  }

  function group(video) {
    if (isOverview(video)) return "Book overview";
    if (video.category === "Themes") return "Related themes";
    if (video.category === "How to Read the Bible") return video.category;
    return "Explore the passage";
  }

  function row(video, flags) {
    const { title, id, duration, category, passages } = video;
    const detail = category === "Luke–Acts" || (category === "Visual Commentaries" && passages !== title)
      ? passages.replace("-", "–") : category;
    const button = (key, label, glyph) => `<button type="button" data-video-flag="${key}" aria-pressed="${!!flags?.[key]}"
      aria-label="${label} · ${escapeHtml(title)}" title="${label}">${glyph}</button>`;
    return `<article class="bv-row" data-video-id="${id}">
      <button type="button" class="bv-watch" aria-label="Watch ${escapeHtml(title)} here with YouTube">
        <span class="bv-play">${icons.play}</span><span><strong>${escapeHtml(title)}</strong>
        <small>${escapeHtml(detail)} · ${video.episode ? "Full episode" : duration}</small></span>
      </button>
      ${button("saved", "Save video", icons.bookmark)}
      ${button("watched", "Watched", watchedIcon)}
    </article>`;
  }

  function open(trigger) {
    if (document.querySelector(".bv-dialog")) return;
    const { videos: target, videoPlan, videoDay } = trigger.dataset;
    const plan = videoPlan && window.BSBPlanCatalog().find(item => item.id === videoPlan);
    const ref = target && target !== "library" ? target : state.reference;
    const list = plan ? forDay(plan, Number(videoDay)) : forChapter(ref);
    const context = plan ? "Day " + (Number(videoDay) + 1) : ref;
    const owner = storageKey();
    const big = state.mode === "big";
    let tab = target === "library" || !list.length ? "Library" : "Suggested";
    if (trigger.closest("#headerModeNavigation")) closePortraitNavigation(true);
    if (state.autoScrollActive) pauseReaderAutoScroll();
    const dialog = document.createElement("dialog");
    dialog.className = big ? "bv-dialog bv-big bv-controls-visible" : "bv-dialog";
    dialog.setAttribute("aria-labelledby", "bv-title");
    if (big) {
      dialog.dataset.presentationTheme = state.presentationTheme;
      const pres = document.getElementById("presentation");
      if (pres) {
        const ps = getComputedStyle(pres);
        const bgImage = ps.backgroundImage;
        const bgColor = ps.backgroundColor;
        dialog.style.setProperty("--bv-stage-bg-color", bgColor);
        dialog.style.setProperty("--bv-stage-bg-image", bgImage && bgImage !== "none" ? bgImage : "none");
        dialog.style.setProperty("--bv-stage-ink", ps.color);
        const accent = ps.getPropertyValue("--presentation-accent").trim();
        const btnBg = ps.getPropertyValue("--presentation-button-bg").trim();
        const btnBorder = ps.getPropertyValue("--presentation-button-border").trim();
        const muted = ps.getPropertyValue("--presentation-muted").trim();
        if (accent) dialog.style.setProperty("--bv-stage-accent", accent);
        if (btnBg) dialog.style.setProperty("--bv-stage-btn-bg", btnBg);
        if (btnBorder) dialog.style.setProperty("--bv-stage-btn-border", btnBorder);
        if (muted) dialog.style.setProperty("--bv-stage-muted", muted);
      }
    }
    dialog.innerHTML = `<header><h2 id="bv-title">${icon} Videos</h2>
      ${tab === "Suggested" ? `<button type="button" data-video-return title="Return to ${escapeHtml(list[0].title)}">${icons.arrowLeft} Back to player</button>` : ""}
      <button type="button" class="glass-close-control" data-video-close aria-label="Close Videos" autofocus>${icons.clear}</button></header>
      <div class="bv-player" hidden></div>
      <div class="bv-credit">Videos created and owned by <a href="https://bibleproject.com/" target="_blank" rel="noopener noreferrer">BibleProject ↗</a>
        <small>Videos play here from <a href="https://www.youtube.com/@bibleproject" target="_blank" rel="noopener noreferrer">BibleProject’s YouTube channel&nbsp;↗</a>.</small>
        <small>AI helped match videos to passages. BibleProject did not create, review or endorse these recommendations.</small>
      </div>
      <nav aria-label="Video collections">${[...(list.length ? ["Suggested"] : []), "Library", "Saved", "Watched"].map(key =>
        `<button type="button" data-collection="${key}">${key}</button>`).join("")}</nav>
      <div class="bv-filter"><label>${icons.search}<input type="search" placeholder="Find videos" aria-label="Search all videos"></label>
        ${settingsChoiceMarkup("bvCategory", "", categoryChoices, { ariaLabel: "Filter by video category", wide: true })}</div>
      <div class="bv-results" tabindex="0" aria-label="Videos" role="region"></div>
      <div class="bv-status" role="status"></div>`;
    const results = dialog.querySelector(".bv-results");
    const status = dialog.querySelector(".bv-status");
    const input = dialog.querySelector("input");
    const category = dialog.querySelector("#bvCategory");
    const categoryToggle = dialog.querySelector("#bvCategoryToggle");
    bindSettingsChoiceTrigger(categoryToggle);
    const player = dialog.querySelector(".bv-player");
    const heading = dialog.querySelector("h2");
    let returnTo;
    let controlsTimer = 0;
    let closeTimer = 0;
    let closing = false;
    let isPlaying = false;
    let activeFrame = null;
    function revealControls(delay = 3200) {
      if (!big) return;
      clearTimeout(controlsTimer);
      dialog.classList.add("bv-controls-visible");
      if (!dialog.classList.contains("bv-playing") || !isPlaying) return;
      controlsTimer = setTimeout(() => {
        if (!dialog.open || !dialog.classList.contains("bv-playing") || !isPlaying) return;
        if (dialog.matches(":has(header :focus-visible, .bv-info :focus-visible)")) return;
        dialog.classList.remove("bv-controls-visible");
      }, delay);
    }
    function onYouTubeMessage(event) {
      if (!activeFrame || event.source !== activeFrame.contentWindow || event.origin !== youtubeOrigin) return;
      let payload = event.data;
      if (typeof payload === "string") {
        try { payload = JSON.parse(payload); } catch { return; }
      }
      if (!payload || typeof payload !== "object") return;
      const stateCode = payload.event === "onStateChange" ? payload.data
        : payload.event === "infoDelivery" ? payload.info?.playerState ?? payload.data?.playerState
        : undefined;
      if (stateCode === 0 && big) {
        isPlaying = false;
        dismiss();
      } else if (stateCode === 1) {
        isPlaying = true;
        revealControls();
      } else if (stateCode === 2) {
        isPlaying = false;
        clearTimeout(controlsTimer);
        dialog.classList.add("bv-controls-visible");
      }
    }
    function stopPlayback() {
      window.removeEventListener("message", onYouTubeMessage);
      activeFrame = null;
      isPlaying = false;
      clearTimeout(controlsTimer);
      dialog.classList.add("bv-controls-visible");
      player.replaceChildren();
      player.hidden = true;
    }
    function dismiss() {
      if (closing || !dialog.open) return;
      clearTimeout(controlsTimer);
      if (!big || !dialog.classList.contains("bv-playing") || reducedMotion()) {
        dialog.close();
        return;
      }
      closing = true;
      dialog.classList.add("bv-leaving");
      closeTimer = setTimeout(() => {
        if (dialog.open) dialog.close();
      }, 160);
    }
    function watch(video, button) {
      if (!video) return;
      document.getElementById("audioBible")?.pauseForVideo?.();
      window.removeEventListener("message", onYouTubeMessage);
      activeFrame = null;
      isPlaying = false;
      returnTo = { button, listTop: results.scrollTop, dialogTop: dialog.scrollTop };
      dialog.classList.add("bv-playing", "bv-controls-visible");
      dialog.setAttribute("aria-labelledby", "bv-video-title");
      heading.innerHTML = button
        ? `<button type="button" data-video-back>${icons.arrowLeft} Back to videos</button>`
        : `<button type="button" data-video-library>${icon} Video library</button>
           ${list.length > 1 ? `<button type="button" data-video-back>Related (${list.length - 1})</button>` : ""}`;
      player.hidden = false;
      if (big && navigator.onLine === false) {
        player.innerHTML = `<div class="bv-offline">
            <h3 id="bv-video-title">${escapeHtml(video.title)}</h3>
            <p>Connect to the internet to play BibleProject videos on the big screen.</p>
            <button type="button" data-video-close>Back to passage</button>
          </div>`;
        dialog.scrollTop = 0;
        player.querySelector("button")?.focus({ preventScroll: true });
        return;
      }
      // A file URL cannot supply YouTube's required HTTP referrer. Let our
      // HTTPS page embed this catalog entry without sending the local path.
      const online = /^https?:$/.test(location.protocol);
      let src = online ? embedUrl(video)
        : `https://bigscreenbible.com/assets/video-player.html?v=${encodeURIComponent(appVersion)}#${video.id}`;
      if (big && online) {
        src += `&autoplay=1&enablejsapi=1&origin=${encodeURIComponent(location.origin)}`;
      }
      player.innerHTML = `<div class="bv-screen">
          <iframe title="${escapeHtml(video.title)} by BibleProject on YouTube"
            referrerpolicy="strict-origin-when-cross-origin" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen
            src="${escapeHtml(src)}"></iframe>
          ${big ? `<a class="bv-big-credit" href="https://bibleproject.com/" target="_blank" rel="noopener noreferrer">Video by BibleProject ↗</a>` : ""}
        </div>
        <div class="bv-info">
          <h3 id="bv-video-title">${escapeHtml(video.title)}</h3>
          ${video.episode ? `<p>Included in the full episode “${escapeHtml(video.episode)}”</p>` : ""}
          <p>Created and owned by <a href="https://bibleproject.com/" target="_blank" rel="noopener noreferrer">BibleProject ↗</a></p>
          <div class="bv-links">
            <a href="https://www.youtube.com/watch?v=${video.youtube}" target="_blank" rel="noopener noreferrer">Watch on YouTube ↗</a>
            <a href="https://bibleproject.com/videos/${video.id}/" target="_blank" rel="noopener noreferrer">${video.episode ? "Original study" : "BibleProject page"} ↗</a>
          </div>
        </div>`;
      if (big) {
        activeFrame = player.querySelector("iframe");
        window.addEventListener("message", onYouTubeMessage);
        activeFrame.addEventListener("load", () => {
          try {
            activeFrame?.contentWindow?.postMessage(JSON.stringify({ event: "listening", id: "bsb-video", channel: "widget" }), youtubeOrigin);
          } catch {}
        }, { once: true });
      }
      dialog.scrollTop = 0;
      heading.querySelector("button").focus({ preventScroll: true });
    }
    function back(collection) {
      // Removing the iframe stops playback even if the browser kept it buffered.
      stopPlayback();
      dialog.classList.remove("bv-playing");
      dialog.setAttribute("aria-labelledby", "bv-title");
      heading.innerHTML = icon + " Videos";
      if (!returnTo.button) {
        tab = collection;
        renderList();
      }
      results.scrollTop = returnTo.listTop;
      dialog.scrollTop = returnTo.dialogTop;
      (returnTo.button || dialog.querySelector("nav [aria-pressed=true]")).focus({ preventScroll: true });
      returnTo = null;
    }
    function renderList() {
      const prefs = preferences();
      const suggested = tab === "Suggested";
      // Collection changes also reset this filter without firing a change event.
      const label = category.selectedOptions[0].textContent;
      categoryToggle.querySelector(".settings-choice-option-label").textContent = label;
      categoryToggle.setAttribute("aria-label", category.getAttribute("aria-label") + ", " + label);
      const query = input.value.trim().toLowerCase().replaceAll("–", "-");
      const chapter = forChapterBySearch(query);
      const matches = suggested ? list : videos.filter(v => {
        if (tab !== "Library" && !prefs[v.id]?.[tab.toLowerCase()]) return false;
        if (category.value && v.category !== category.value) return false;
        if (chapter) return chapter.includes(v);
        return !query || [v.title, v.category, v.passages, v.id].some(text =>
          text.toLowerCase().replaceAll("–", "-").includes(query));
      });
      for (const button of dialog.querySelectorAll("[data-collection]")) {
        button.setAttribute("aria-pressed", String(button.dataset.collection === tab));
      }
      const groups = suggested ? ["Book overview", "Explore the passage", "Related themes", "How to Read the Bible"] : categories;
      results.innerHTML = (suggested ? `<p class="bv-context">${escapeHtml(plan ? plan.title + " · " + context : context)}</p>` : "") +
        groups.map(label => {
          const items = matches.filter(v => (suggested ? group(v) : v.category) === label);
          if (!items.length) return "";
          return `<section><h3>${label}</h3>${items.map(v => row(v, prefs[v.id])).join("")}</section>`;
        }).join("");
      if (!matches.length) results.innerHTML = `<p class="bv-empty">${query || category.value ? "No videos found. Try another title or book." :
        tab === "Saved" ? "Use the bookmark beside a video to save it here." : "Use the checkmark beside a video to mark it as watched."}</p>`;
      status.textContent = navigator.onLine === false ? "Connect to the internet to watch on BibleProject." :
        `${matches.length} video${matches.length === 1 ? "" : "s"} · Saved and watched on this device`;
    }
    function forChapterBySearch(query) {
      const match = /^(.+) (\d+)(?::\d+)?$/.exec(query);
      if (!match) return null;
      const book = books.find(name => name.toLowerCase() === match[1].replace(/^psalms$/, "psalm"));
      return book ? forChapter(book + " " + match[2]) : null;
    }
    function filter() {
      tab = "Library";
      renderList();
      results.scrollTop = 0;
    }
    input.oninput = filter;
    category.onchange = filter;
    if (big) {
      for (const type of ["pointermove", "pointerdown", "focusin"]) {
        dialog.addEventListener(type, () => revealControls(), { passive: true });
      }
    }
    dialog.addEventListener("keydown", event => {
      event.stopPropagation();
      if (big) revealControls();
      if (event.key === "Escape") {
        event.preventDefault();
        if (activeSettingsChoiceMenu?.trigger === categoryToggle) closeSettingsChoiceMenu({ restoreFocus: true });
        else if (returnTo?.button) back();
        else dismiss();
        return;
      }
      if (!big || dialog.classList.contains("bv-playing") || activeSettingsChoiceMenu?.trigger === categoryToggle) return;
      const targetEl = event.target;
      if (targetEl.matches("[data-collection]") && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
        const tabs = [...dialog.querySelectorAll("[data-collection]")];
        const idx = tabs.indexOf(targetEl);
        const nextIdx = (idx + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
        event.preventDefault();
        tabs[nextIdx].focus({ preventScroll: true });
        tabs[nextIdx].click();
        return;
      }
      if (event.key === "ArrowDown" || event.key === "ArrowUp" || event.key === "PageDown" || event.key === "PageUp") {
        const rows = [...results.querySelectorAll(".bv-row .bv-watch")];
        if (!rows.length) return;
        const down = event.key === "ArrowDown" || event.key === "PageDown";
        const currentRow = targetEl.closest?.(".bv-row")?.querySelector(".bv-watch");
        if (targetEl === input && down) {
          event.preventDefault();
          rows[0].focus({ preventScroll: false });
          return;
        }
        if (currentRow) {
          event.preventDefault();
          const idx = rows.indexOf(currentRow);
          if (!down && idx === 0) {
            input.focus({ preventScroll: true });
          } else {
            const nextIdx = Math.max(0, Math.min(rows.length - 1, idx + (down ? 1 : -1)));
            rows[nextIdx].focus({ preventScroll: false });
          }
        }
      }
    });
    dialog.addEventListener("click", event => {
      event.stopPropagation();
      if (owner !== storageKey()) return dialog.close();
      const button = event.target.closest("button");
      if (!button) return;
      if (button.matches("[data-video-return]")) return watch(list[0], button);
      if (button.matches(".bv-watch")) return watch(videos.find(item => item.id === button.closest("article").dataset.videoId), button);
      if (button.matches("[data-video-library]")) return back("Library");
      if (button.matches("[data-video-back]")) return back("Suggested");
      const { collection, videoFlag } = button.dataset;
      if (collection) {
        tab = collection;
        input.value = category.value = "";
        renderList();
        results.scrollTop = 0;
      } else if (videoFlag) {
        const id = button.closest("article").dataset.videoId;
        const buttons = () => [...results.querySelectorAll(`[data-video-flag="${videoFlag}"]`)];
        const index = buttons().indexOf(button);
        if (!toggle(id, videoFlag)) {
          status.textContent = "Could not save this change on your device.";
          return;
        }
        if (tab.toLowerCase() !== videoFlag) {
          button.setAttribute("aria-pressed", String(button.getAttribute("aria-pressed") !== "true"));
          return;
        }
        renderList();
        const next = buttons();
        (next[Math.min(index, next.length - 1)] || dialog.querySelector("nav [aria-pressed=true]")).focus({ preventScroll: true });
      } else if (button.matches("[data-video-close]")) dismiss();
    });
    dialog.addEventListener("close", () => {
      clearTimeout(controlsTimer);
      clearTimeout(closeTimer);
      window.removeEventListener("message", onYouTubeMessage);
      activeFrame = null;
      if (activeSettingsChoiceMenu?.trigger === categoryToggle) closeSettingsChoiceMenu();
      dialog.remove();
      if (big) {
        if (trigger.isConnected) trigger.focus({ preventScroll: true });
        else document.getElementById("presentation")?.focus({ preventScroll: true });
      }
    }, { once: true });
    document.body.append(dialog);
    dialog.showModal();
    if (tab === "Suggested") watch(list[0]);
    else renderList();
  }

  document.addEventListener("click", event => {
    const trigger = event.target.closest("[data-videos]");
    if (trigger) open(trigger);
    const dismiss = event.target.closest("[data-dismiss-video]");
    if (dismiss) {
      if (!toggle(dismiss.dataset.dismissVideo, "dismissed")) showToast("Could not remember this choice");
      dismiss.closest(".bv-suggestion").remove();
      document.querySelector(".bv-open")?.focus({ preventScroll: true });
    }
  });
  return { icon, chapterButton, bigScreenButton, tool, suggestions, suggestion, dayButton, picker, close, forget };
})();
