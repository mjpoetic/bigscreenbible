window.topicBrowser = (() => {
  const topics = window.bibleTopics;
  const labels = Object.keys(topics);
  const normalize = text => text.toLowerCase().replace(/['’]/g, "").replace(/[-?!.,]+/g, " ").trim().replace(/\s+/g, " ");
  const index = new Map(labels.map(label => [normalize(label), label]));
  const aliases = { "i feel alone": "Feeling alone", "i am lonely": "Loneliness", "im lonely": "Loneliness",
    "being anxious": "Anxiety", "feeling anxious": "Anxiety", "i am anxious": "Anxiety", "im anxious": "Anxiety" };
  function match(query) {
    if (/["“”]/.test(query)) return;
    const key = normalize(query).replace(/^(?:what (?:does (?:the bible|scripture|god|jesus) say|the bible says) about|(?:bible )?(?:verses|scriptures|passages) (?:about|on|for)|topic:) /, "");
    return index.get(key) || (Object.hasOwn(aliases, key) ? aliases[key] : undefined);
  }

  const credit = '<a href="https://www.openbible.info/topics/" target="_blank" rel="noopener">OpenBible.info</a> · <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>';
  function results(query, scope, chapter) {
    const label = match(query);
    if (!label) return "";
    const refs = topics[label].filter(ref => referenceMatchesSearchScope(ref, scope, chapter));
    if (!refs.length) return "";
    return `<section class="topic-suggestions">
      <div class="topic-heading"><strong>Suggested passages</strong>
      <button type="button" data-topics="${escapeHtml(label)}">More on ${escapeHtml(label)} →</button></div>
      <div>${refs.slice(0,3).map(ref => `<button type="button" class="search-filter-chip" data-search-result="true" data-goto="${ref}">${escapeHtml(localizedReference(ref))}</button>`).join("")}</div>
      <small>Adapted from ${credit}</small></section>`;
  }

  function open(initial = "", saved = null, searchQuery = "") {
    if (document.querySelector(".topic-dialog")) return;
    const dialog = document.createElement("dialog");
    dialog.className = "topic-dialog";
    dialog.setAttribute("aria-labelledby", "topicTitle");
    dialog.innerHTML = `<header><h2 id="topicTitle">Topical Bible</h2>
      <button aria-label="Close Topical Bible" class="search-filter-chip" data-close>✕</button></header>
      <div class="topic-controls"><input type="search" placeholder="Find a topic in English" aria-label="Find a topic in English" autocomplete="off">
      <nav aria-label="Topic initials"></nav></div>
      <div class="topic-list"></div>
      <footer>Community suggestions adapted from ${credit}. Read each passage in context.</footer>`;
    document.body.append(dialog);
    const input = dialog.querySelector("input");
    const controls = dialog.querySelector(".topic-controls");
    const list = dialog.querySelector(".topic-list");
    const nav = dialog.querySelector("nav");
    let letter = saved?.letter || "";
    let scroll = saved?.browseScroll || 0;
    let currentLabel = "";
    input.value = saved?.query ?? searchQuery;
    const chip = name => `<button class="search-filter-chip" data-label="${escapeHtml(name)}">${escapeHtml(name)}</button>`;
    function browse() {
      controls.hidden = false;
      const query = normalize(input.value);
      const exact = match(input.value);
      const matches = labels.filter(name => name.startsWith(letter) && (name === exact || normalize(name).includes(query)));
      nav.innerHTML = ["", ...new Set(labels.map(name => name[0]))].map(c =>
        `<button aria-pressed="${c === letter}" data-letter="${c}">${c || "All"}</button>`).join("");
      list.innerHTML = (!letter && !query ? `<h3>Start here</h3><div class="topic-links">${["Anxiety","Faith","Feeling alone","Forgiveness","Hope","Love"].map(chip).join("")}</div>` : "")
        + `<h3 role="status">${matches.length ? matches.length + (matches.length === 1 ? " topic" : " topics") : "No topics found. Try a shorter phrase."}</h3>
          <div class="topic-grid">${matches.map(chip).join("")}</div>`;
      list.scrollTop = 0;
    }
    function detail(label, browsePosition = controls.hidden ? scroll : list.scrollTop) {
      scroll = browsePosition;
      currentLabel = label;
      controls.hidden = true;
      const refs = topics[label];
      // Keep crisis topics available through deliberate lookup only.
      const related = labels.filter(name => name !== label && !/suicide|self harm/i.test(name)
        && topics[name].some(ref => refs.slice(0, 5).includes(ref))).slice(0, 5);
      list.innerHTML = `<button class="search-filter-chip" data-back>← Topics</button>
        <h2 tabindex="-1">${escapeHtml(label)}</h2>
        <p>Suggested passages · ${escapeHtml(translationDisplayCode(state.versions[0]))}</p>
        ${refs.map(ref => `<div class="topic-ref"><strong>${escapeHtml(localizedReference(ref))}</strong>
          <button class="search-filter-chip" data-mode-target="reader" data-ref="${ref}">Reader</button>
          <button class="search-filter-chip" data-mode-target="big" data-ref="${ref}">Big Screen</button></div>`).join("")}
        ${related.length ? '<h3>Shared passages with</h3><div class="topic-links">' + related.map(chip).join("") + '</div>' : ""}`;
      list.scrollTop = 0;
      list.querySelector("h2").focus({preventScroll:true});
    }
    input.oninput = () => { letter = ""; browse(); };
    dialog.addEventListener("close", () => dialog.remove(), {once:true});
    dialog.addEventListener("keydown", event => event.stopPropagation());
    dialog.onclick = event => {
      const button = event.target.closest("button");
      if (!button) return;
      const data = button.dataset;
      if ("close" in data) dialog.close();
      if ("letter" in data) {
        input.value = "";
        letter = data.letter;
        browse();
        nav.querySelector('[aria-pressed="true"]').focus();
      }
      if ("back" in data) {
        browse();
        list.scrollTop = scroll;
        input.focus({preventScroll:true});
      }
      if (data.label) detail(data.label);
      if (data.ref) {
        // Keep the document's outside-click handler from clearing the new range.
        event.stopPropagation();
        const topicReturn = {
          label: currentLabel, query: input.value, letter, browseScroll: scroll,
          detailScroll: list.scrollTop, ref: data.ref, mode: data.modeTarget,
        };
        dialog.close();
        state.presentationSearchOpen = state.presentationSearchResultsOpen = false;
        state.focusReferenceOpen = state.focusSearchResultsOpen = false;
        switchMode(data.modeTarget, {immediate:true});
        gotoReference(data.ref, {closeLibrary:true, topicReturn});
      }
    };
    dialog.showModal();
    if (initial) {
      detail(initial, scroll);
      if (saved) {
        list.scrollTop = saved.detailScroll;
        list.querySelector(`[data-ref="${saved.ref}"][data-mode-target="${saved.mode}"]`)?.focus({preventScroll:true});
      }
    } else browse();
  }
  document.addEventListener("click", event => {
    const trigger = event.target.closest("[data-topics]");
    if (trigger) open(trigger.dataset.topics, null, trigger.dataset.topicQuery);
  });
  return {open, results, match};
})();
