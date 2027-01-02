// Video thumbnails load from YouTube when the Videos dialog opens.
// The YouTube iframe embed only loads after a video is selected.
window.BSBVideos = (() => {
  const { videos, providers, providerFor, forChapter, forDay, isOverview, embedUrl, thumbnailUrl } = window.BSBVideoCatalog;
  const icon = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="9.5"/><path d="M10 7.5v9l7-4.5z" fill="currentColor" stroke="none"/></svg>';
  const watchedIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="12" r="9.5"/><path d="m7.5 12 3 3 6-6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const categories = [...new Set(videos.map(video => video.category))];
  const categoryChoices = [{ value: "", label: "All types" }, ...categories.map(label => ({ value: label, label }))];
  const providerList = Object.values(providers);
  const suggestions = () => localStorage.getItem("lw_video_suggestions") !== "off";
  const storageKey = (owner = accountDataOwner() || guestDataOwner) => "lw_bible_videos:" + owner;
  const forget = owner => localStorage.removeItem(storageKey(owner));
  const close = () => document.querySelector(".bv-dialog")?.close();
  const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const youtubeOrigin = "https://www.youtube-nocookie.com";
  const bookOf = ref => ref.replace(/\s+\d+(?::\d+)?$/, "");
  const chevron = dir => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${dir < 0 ? "m15 6-6 6 6 6" : "m9 6 6 6-6 6"}"/></svg>`;

  function preferences() {
    try {
      const data = JSON.parse(localStorage.getItem(storageKey()));
      if (data && typeof data === "object" && !Array.isArray(data)) {
        for (const video of videos) {
          if (!video.formerStudies) continue;
          for (const id of Object.keys(video.formerStudies)) {
            if (!data[id]) continue;
            data[video.id] = { ...data[id], ...data[video.id] };
            delete data[id];
          }
        }
        return data;
      }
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

  function setFlags(ids, key) {
    const data = preferences();
    for (const id of ids) {
      if (!data[id] || typeof data[id] !== "object") data[id] = {};
      data[id][key] = true;
    }
    try {
      localStorage.setItem(storageKey(), JSON.stringify(data));
      return true;
    } catch {
      return false;
    }
  }

  function chapterButton(ref = state.reference) {
    const list = forChapter(ref);
    if (!list.length) return "";
    const label = `Watch videos for ${escapeHtml(ref)}`;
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
    const intros = forChapter(ref).filter(isOverview);
    if (!intros.length) return "";
    const count = intros.length;
    const label = count > 1 ? `Book videos · ${bookOf(ref)} (${count})` : `Book video · ${intros[0].title}`;
    return `<button type="button" class="bv-picker" data-videos="${escapeHtml(ref)}" aria-haspopup="dialog">
      ${icon}<span>${escapeHtml(label)}</span></button>`;
  }

  function dayButton(plan, index) {
    if (!suggestions()) return "";
    const list = forDay(plan, index);
    if (!list.length) return "";
    const [first] = list;
    const label = list.length > 1
      ? `${list.length} videos`
      : `${first.title} · ${first.duration}`;
    return `<button type="button" class="bv-day" data-videos data-video-plan="${plan.id}" data-video-day="${index}" aria-haspopup="dialog">
      ${icon}<span>${escapeHtml(label)}</span></button>`;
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
    const intros = forChapter(state.reference).filter(isOverview);
    if (!intros.length) return "";
    const prefs = preferences();
    if (intros.every(video => prefs[video.id]?.dismissed || prefs[video.id]?.watched)) return "";
    const book = bookOf(state.reference);
    const label = intros.length > 1 ? `Book introductions · ${book} (${intros.length})` : `Overview · ${intros[0].title} · ${intros[0].duration}`;
    return `<div class="bv-suggestion">
      <button type="button" class="bv-intro" data-videos aria-haspopup="dialog">${icon}<span>${escapeHtml(label)}</span></button>
      <button type="button" data-dismiss-videos="${intros.map(video => video.id).join(",")}" aria-label="Dismiss book introductions">${icons.clear}</button>
    </div>`;
  }

  function group(video) {
    if (isOverview(video)) return "Book introductions";
    if (["Themes", "God and Spiritual Beings", "Character of God", "Word Studies"].includes(video.category)) return "Related themes";
    if (video.category === "Streetlights Remix") return "Streetlights remixes";
    if (video.category === "How to Read the Bible") return video.category;
    return "Explore the passage";
  }

  function detailText(video) {
    const { category, passages, title } = video;
    if (isOverview(video)) return providerFor(video).overviewLabel;
    if (category === "Luke–Acts" || (category === "Visual Commentaries" && passages !== title)) {
      return passages.replace("-", "–");
    }
    return category;
  }

  function flagButton(video, flags, key, label, glyph) {
    return `<button type="button" data-video-flag="${key}" aria-pressed="${!!flags?.[key]}"
      aria-label="${label} · ${escapeHtml(video.title)} (${escapeHtml(providerFor(video).name)})" title="${label}">${glyph}</button>`;
  }

  function thumbnailMarkup(video, compact = false) {
    return `<span class="bv-thumb${compact ? " bv-thumb-sm" : ""}">
      <img src="${escapeHtml(thumbnailUrl(video))}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">
      <span class="bv-thumb-play" aria-hidden="true">${icons.play}</span>
      ${compact ? "" : `<span class="bv-duration">${escapeHtml(video.duration)}</span>`}
    </span>`;
  }

  function creatorLink(video) {
    const provider = providerFor(video);
    return `<a class="bv-creator-link" href="${escapeHtml(provider.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(provider.name)}&nbsp;↗</a>`;
  }

  function card(video, flags, options = {}) {
    const provider = providerFor(video);
    const meta = options.compact
      ? video.duration
      : detailText(video);
    return `<article class="bv-card${options.compact ? " bv-card-compact" : ""}" data-video-id="${video.id}">
      <button type="button" class="bv-watch" aria-label="Watch ${escapeHtml(video.title)} by ${escapeHtml(provider.name)} here with YouTube">
        ${thumbnailMarkup(video)}
        <span class="bv-card-text">
          <strong>${escapeHtml(video.title)}</strong>
          <small>${escapeHtml(meta)}</small>
        </span>
      </button>
      <div class="bv-card-footer">
        ${creatorLink(video)}
        ${options.compact ? "" : `<div class="bv-card-actions">
          ${flagButton(video, flags, "saved", "Save video", icons.bookmark)}
          ${flagButton(video, flags, "watched", "Watched", watchedIcon)}
        </div>`}
      </div>
    </article>`;
  }

  function row(video, flags) {
    const { title, id, duration } = video;
    const provider = providerFor(video);
    const detail = detailText(video);
    return `<article class="bv-row" data-video-id="${id}">
      <button type="button" class="bv-thumb-button bv-watch" aria-label="Watch ${escapeHtml(title)} by ${escapeHtml(provider.name)} here with YouTube">
        ${thumbnailMarkup(video, true)}
      </button>
      <div class="bv-row-main">
        <button type="button" class="bv-row-title bv-watch" aria-label="Watch ${escapeHtml(title)} by ${escapeHtml(provider.name)} here with YouTube">
          <strong>${escapeHtml(title)}</strong>
        </button>
        <small class="bv-row-meta">${creatorLink(video)} · ${escapeHtml(detail)} · ${escapeHtml(duration)}</small>
      </div>
      ${flagButton(video, flags, "saved", "Save video", icons.bookmark)}
      ${flagButton(video, flags, "watched", "Watched", watchedIcon)}
    </article>`;
  }

  function carouselSection(label, items, prefs, options = {}) {
    return `<section class="bv-carousel-section">
      <div class="bv-section-head">
        <h3>${escapeHtml(label)}</h3>
        ${items.length > 1 ? `<div class="bv-carousel-controls" aria-hidden="false">
          <button type="button" data-carousel-dir="-1" aria-label="Previous ${escapeHtml(label.toLowerCase())}">${chevron(-1)}</button>
          <button type="button" data-carousel-dir="1" aria-label="Next ${escapeHtml(label.toLowerCase())}">${chevron(1)}</button>
        </div>` : ""}
      </div>
      <div class="bv-carousel" role="region" aria-label="${escapeHtml(label)}">
        ${items.map(video => card(video, prefs[video.id], options)).join("")}
      </div>
    </section>`;
  }

  function updateCarouselButtons(root) {
    for (const section of root.querySelectorAll(".bv-carousel-section")) {
      const track = section.querySelector(".bv-carousel");
      const prev = section.querySelector('[data-carousel-dir="-1"]');
      const next = section.querySelector('[data-carousel-dir="1"]');
      if (!track || !prev || !next) continue;
      const maxScroll = Math.max(0, track.scrollWidth - track.clientWidth);
      prev.disabled = track.scrollLeft <= 4;
      next.disabled = track.scrollLeft >= maxScroll - 4;
      section.querySelector(".bv-carousel-controls").hidden = maxScroll <= 4;
    }
  }

  function bindThumbnailErrors(root) {
    root.addEventListener("error", event => {
      const img = event.target;
      if (img instanceof HTMLImageElement && img.closest(".bv-thumb")) {
        img.closest(".bv-thumb").classList.add("bv-thumb-fallback");
        img.remove();
      }
    }, true);
  }

  function open(trigger, restoreFocus) {
    if (document.querySelector(".bv-dialog")) return;
    const { videos: target, videoPlan, videoDay } = trigger.dataset;
    const plan = videoPlan && window.BSBPlanCatalog().find(item => item.id === videoPlan);
    const ref = target && target !== "library" ? target : state.reference;
    const list = plan ? forDay(plan, Number(videoDay)) : forChapter(ref);
    const context = plan ? "Day " + (Number(videoDay) + 1) : ref;
    const owner = storageKey();
    const big = state.mode === "big";
    let tab = target === "library" || !list.length ? "Library" : "Suggested";
    let sourceFilter = "";
    let lastVideo = null;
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
      <button type="button" data-video-return hidden></button>
      <button type="button" class="glass-close-control" data-video-close aria-label="Close Videos" autofocus>${icons.clear}</button></header>
      <div class="bv-player" hidden></div>
      <div class="bv-credit">Curated video resources from independent creators
        <small>YouTube provides thumbnails and privacy-enhanced playback on demand.</small>
        <small>Creators own their videos and haven’t reviewed or endorsed our passage matches.</small>
      </div>
      <nav aria-label="Video collections">${[...(list.length ? ["Suggested"] : []), "Library", "Saved", "Watched"].map(key =>
        `<button type="button" data-collection="${key}">${key}</button>`).join("")}</nav>
      <div class="bv-filter"><label>${icons.search}<input type="search" placeholder="Find videos" aria-label="Search all videos"></label>
        ${settingsChoiceMarkup("bvCategory", "", categoryChoices, { ariaLabel: "Filter by video category", wide: true })}</div>
      <div class="bv-sources" role="group" aria-label="Filter by creator">
        <button type="button" data-source="" aria-label="All creators" aria-pressed="true">All</button>
        ${providerList.map(p => `<button type="button" data-source="${p.id}" aria-pressed="false">${escapeHtml(p.name)}</button>`).join("")}
      </div>
      <div class="bv-results" tabindex="0" aria-label="Videos" role="region"></div>
      <div class="bv-status" role="status"></div>`;
    bindThumbnailErrors(dialog);
    const results = dialog.querySelector(".bv-results");
    const status = dialog.querySelector(".bv-status");
    const input = dialog.querySelector("input");
    const category = dialog.querySelector("#bvCategory");
    const categoryToggle = dialog.querySelector("#bvCategoryToggle");
    const returnButton = dialog.querySelector("[data-video-return]");
    const sourcesBar = dialog.querySelector(".bv-sources");
    bindSettingsChoiceTrigger(categoryToggle);
    const player = dialog.querySelector(".bv-player");
    const heading = dialog.querySelector("h2");
    let returnTo;
    let controlsTimer = 0;
    let closeTimer = 0;
    let closing = false;
    let isPlaying = false;
    let activeFrame = null;

    function syncReturnButton() {
      if (!lastVideo) {
        returnButton.hidden = true;
        return;
      }
      returnButton.hidden = false;
      returnButton.title = `Return to ${lastVideo.title}`;
      returnButton.innerHTML = `${icons.arrowLeft} Back to player`;
    }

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
      const provider = providerFor(video);
      document.getElementById("audioBible")?.pauseForVideo?.();
      window.removeEventListener("message", onYouTubeMessage);
      activeFrame = null;
      isPlaying = false;
      lastVideo = video;
      syncReturnButton();
      if (!button?.closest(".bv-upnext")) {
        returnTo = { button: button || null, listTop: results.scrollTop, dialogTop: dialog.scrollTop };
      }
      dialog.classList.add("bv-playing", "bv-controls-visible");
      dialog.setAttribute("aria-labelledby", "bv-video-title");
      heading.innerHTML = button && !button.closest(".bv-upnext")
        ? `<button type="button" data-video-back>${icons.arrowLeft} Back to videos</button>`
        : `<button type="button" data-video-library>${icon} Video library</button>
           ${list.length > 1 ? `<button type="button" data-video-back>Related (${list.length - 1})</button>` : ""}`;
      player.hidden = false;
      if (big && navigator.onLine === false) {
        player.innerHTML = `<div class="bv-offline">
            <h3 id="bv-video-title">${escapeHtml(video.title)}</h3>
            <p>Connect to the internet to play videos on the big screen.</p>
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
      const others = !big
        ? list.filter(item => item.id !== video.id).sort((a, b) => Number(isOverview(b)) - Number(isOverview(a)))
        : [];
      const upNextLabel = plan ? `More for ${context}` : `More for ${bookOf(ref)}`;
      const upNext = others.length ? `<div class="bv-upnext">${carouselSection(upNextLabel, others, preferences(), { compact: true })}</div>` : "";
      player.innerHTML = `<div class="bv-screen">
          <iframe title="${escapeHtml(video.title)} by ${escapeHtml(provider.name)} on YouTube"
            referrerpolicy="strict-origin-when-cross-origin" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen
            src="${escapeHtml(src)}"></iframe>
          ${big ? `<a class="bv-big-credit" href="${escapeHtml(provider.url)}" target="_blank" rel="noopener noreferrer">Video by ${escapeHtml(provider.name)}${video.coCreator ? ` &amp; ${escapeHtml(video.coCreator.name)}` : ""} ↗</a>` : ""}
        </div>
        <div class="bv-info">
          <h3 id="bv-video-title">${escapeHtml(video.title)}</h3>
          <p>Created and owned by <a href="${escapeHtml(provider.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(provider.name)} ↗</a>${video.coCreator ? ` &amp; <a href="${escapeHtml(video.coCreator.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(video.coCreator.name)} ↗</a>` : ""}</p>
          <div class="bv-links">
            <a href="https://www.youtube.com/watch?v=${video.youtube}" target="_blank" rel="noopener noreferrer">Watch on YouTube ↗</a>
            <a href="${escapeHtml(provider.pageUrl(video))}" target="_blank" rel="noopener noreferrer">${escapeHtml(provider.pageLabel(video))} ↗</a>
          </div>
          ${upNext}
        </div>`;
      if (others.length) {
        const upNextEl = player.querySelector(".bv-upnext");
        for (const track of upNextEl.querySelectorAll(".bv-carousel")) {
          track.addEventListener("scroll", () => updateCarouselButtons(upNextEl), { passive: true });
        }
        requestAnimationFrame(() => updateCarouselButtons(upNextEl));
      }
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
      syncReturnButton();
      if (collection) {
        tab = collection;
        renderList();
      } else if (!returnTo?.button) {
        renderList();
      }
      if (returnTo) {
        results.scrollTop = returnTo.listTop;
        dialog.scrollTop = returnTo.dialogTop;
      }
      (returnTo?.button?.isConnected ? returnTo.button : dialog.querySelector("nav [aria-pressed=true]")).focus({ preventScroll: true });
      returnTo = null;
      requestAnimationFrame(() => updateCarouselButtons(results));
    }

    function renderList() {
      const prefs = preferences();
      const suggested = tab === "Suggested";
      // Collection changes also reset this filter without firing a change event.
      const label = category.selectedOptions[0].textContent;
      categoryToggle.querySelector(".settings-choice-option-label").textContent = label;
      categoryToggle.setAttribute("aria-label", category.getAttribute("aria-label") + ", " + label);
      sourcesBar.hidden = suggested;
      for (const button of sourcesBar.querySelectorAll("[data-source]")) {
        button.setAttribute("aria-pressed", String(button.dataset.source === sourceFilter));
      }
      const query = input.value.trim().toLowerCase().replaceAll("–", "-");
      const chapter = forChapterBySearch(query);
      const matches = suggested ? list : videos.filter(v => {
        if (tab !== "Library" && !prefs[v.id]?.[tab.toLowerCase()]) return false;
        if (sourceFilter && v.provider !== sourceFilter) return false;
        if (category.value && v.category !== category.value) return false;
        if (chapter) return chapter.includes(v);
        return !query || [v.title, ...Object.values(v.formerStudies || {}), v.category, v.passages, v.id, providerFor(v).name, v.coCreator?.name || ""].some(text =>
          text.toLowerCase().replaceAll("–", "-").includes(query));
      });
      for (const button of dialog.querySelectorAll("[data-collection]")) {
        button.setAttribute("aria-pressed", String(button.dataset.collection === tab));
      }
      const groups = suggested ? ["Book introductions", "Explore the passage", "Related themes", "Streetlights remixes", "How to Read the Bible"] : categories;
      results.classList.toggle("bv-results-suggested", suggested);
      if (suggested) {
        results.innerHTML = `<p class="bv-context">${escapeHtml(plan ? plan.title + " · " + context : context)}</p>` +
          groups.map(label => {
            const items = matches.filter(v => group(v) === label);
            return items.length ? carouselSection(label, items, prefs) : "";
          }).join("");
        for (const track of results.querySelectorAll(".bv-carousel")) {
          track.addEventListener("scroll", () => updateCarouselButtons(results), { passive: true });
        }
        requestAnimationFrame(() => updateCarouselButtons(results));
      } else {
        results.innerHTML = groups.map(label => {
          const items = matches.filter(v => v.category === label);
          if (!items.length) return "";
          return `<section><h3>${label}</h3>${items.map(v => row(v, prefs[v.id])).join("")}</section>`;
        }).join("");
      }
      if (!matches.length) results.innerHTML = `<p class="bv-empty">${query || category.value || sourceFilter ? "No videos found. Try another title, creator, or book." :
        tab === "Saved" ? "Use the bookmark beside a video to save it here." : "Use the checkmark beside a video to mark it as watched."}</p>`;
      status.textContent = navigator.onLine === false ? "Connect to the internet to watch videos." :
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
    const onResize = () => {
      updateCarouselButtons(results);
      if (!player.hidden) updateCarouselButtons(player);
    };
    window.addEventListener("resize", onResize, { passive: true });
    if (big) {
      dialog.addEventListener("pointerdown", () => { restoreFocus = false; }, true);
      for (const type of ["pointermove", "pointerdown", "focusin"]) {
        dialog.addEventListener(type, () => revealControls(), { passive: true });
      }
    }
    dialog.addEventListener("keydown", event => {
      event.stopPropagation();
      restoreFocus = true;
      if (big) revealControls();
      if (event.key === "Escape") {
        event.preventDefault();
        if (activeSettingsChoiceMenu?.trigger === categoryToggle) closeSettingsChoiceMenu({ restoreFocus: true });
        else if (dialog.classList.contains("bv-playing") && returnTo?.button) back();
        else dismiss();
        return;
      }
      if (dialog.classList.contains("bv-playing") || activeSettingsChoiceMenu?.trigger === categoryToggle) return;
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
      if (targetEl.closest?.(".bv-carousel") && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
        const cards = [...targetEl.closest(".bv-carousel").querySelectorAll(".bv-card .bv-watch")];
        const idx = cards.indexOf(targetEl);
        if (idx !== -1) {
          event.preventDefault();
          const next = cards[Math.max(0, Math.min(cards.length - 1, idx + (event.key === "ArrowRight" ? 1 : -1)))];
          next.focus({ preventScroll: false });
          next.scrollIntoView({ block: "nearest", inline: "nearest", behavior: reducedMotion() ? "auto" : "smooth" });
          return;
        }
      }
      if (!big) return;
      if (event.key === "ArrowDown" || event.key === "ArrowUp" || event.key === "PageDown" || event.key === "PageUp") {
        const watches = [...results.querySelectorAll("article .bv-watch:not(.bv-thumb-button)")];
        if (!watches.length) return;
        const down = event.key === "ArrowDown" || event.key === "PageDown";
        const currentWatch = targetEl.closest?.("article")?.querySelector(".bv-watch:not(.bv-thumb-button)");
        if (targetEl === input && down) {
          event.preventDefault();
          watches[0].focus({ preventScroll: false });
          return;
        }
        if (currentWatch) {
          event.preventDefault();
          const idx = watches.indexOf(currentWatch);
          if (!down && idx === 0) {
            input.focus({ preventScroll: true });
          } else {
            const nextIdx = Math.max(0, Math.min(watches.length - 1, idx + (down ? 1 : -1)));
            watches[nextIdx].focus({ preventScroll: false });
          }
        }
      }
    });
    dialog.addEventListener("click", event => {
      event.stopPropagation();
      if (owner !== storageKey()) return dialog.close();
      const button = event.target.closest("button");
      if (!button) return;
      if (button.matches("[data-carousel-dir]")) {
        const track = button.closest(".bv-carousel-section")?.querySelector(".bv-carousel");
        if (track) {
          const step = Math.max(220, Math.round(track.clientWidth * 0.8));
          track.scrollBy({
            left: Number(button.dataset.carouselDir) * step,
            behavior: reducedMotion() ? "auto" : "smooth",
          });
        }
        return;
      }
      if (button.matches("[data-video-return]")) return watch(lastVideo, button);
      if (button.matches(".bv-watch")) return watch(videos.find(item => item.id === button.closest("article").dataset.videoId), button);
      if (button.matches("[data-video-library]")) return back("Library");
      if (button.matches("[data-video-back]")) return back("Suggested");
      const { collection, videoFlag, source } = button.dataset;
      if (source !== undefined) {
        sourceFilter = source;
        renderList();
        results.scrollTop = 0;
      } else if (collection) {
        tab = collection;
        input.value = category.value = sourceFilter = "";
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
      window.removeEventListener("resize", onResize);
      activeFrame = null;
      if (activeSettingsChoiceMenu?.trigger === categoryToggle) closeSettingsChoiceMenu();
      dialog.remove();
      if (big && !restoreFocus) {
        // Native dialog closure can also restore focus to the opener.
        if (document.activeElement === trigger) trigger.blur();
      } else if (big) {
        if (trigger.isConnected) trigger.focus({ preventScroll: true });
        else document.getElementById("presentation")?.focus({ preventScroll: true });
      }
    }, { once: true });
    document.body.append(dialog);
    dialog.showModal();
    renderList();
  }

  document.addEventListener("click", event => {
    const trigger = event.target.closest("[data-videos]");
    if (trigger) open(trigger, event.detail === 0);
    const dismiss = event.target.closest("[data-dismiss-videos]");
    if (dismiss) {
      const ids = dismiss.dataset.dismissVideos.split(",").filter(Boolean);
      if (!setFlags(ids, "dismissed")) showToast("Could not remember this choice");
      dismiss.closest(".bv-suggestion").remove();
      document.querySelector(".bv-open")?.focus({ preventScroll: true });
    }
  });
  return { icon, chapterButton, bigScreenButton, tool, suggestions, suggestion, dayButton, picker, close, forget };
})();
