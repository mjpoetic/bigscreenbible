window.scriptureForYou = (() => {
  const entries = window.scriptureReflections;
  const normalize = value => value.toLowerCase().replace(/['’]/g, "").replace(/[^a-z0-9]+/g, " ").trim()
    .replace(/\bi m\b/g, "im").replace(/\bdon t\b/g, "dont").replace(/\bcan t\b/g, "cant");
  const patterns = entries.map(item => new RegExp("\\b(?:" + item.pattern.source + ")\\b"));
  // Check before ordinary topics, even when a disclosure is quoted or about
  // someone else. Offer support without inferring a diagnosis or location.
  const danger = [
    /\b(?:suicid\w*|self ?(?:harm\w*|injur\w*)|overdos\w*|took too many pills)\b/,
    /\b(?:kill|harm|hurt|cut|hang|shoot|poison|killing|harming|hurting|cutting) (?:my ?self|my kids|someone|others|himself|herself|themselves)\b/,
    /\b(?:(?:take|taking|end|ending) (?:my|his|her|their) (?:own )?life|end it all|better off (?:dead|without me))\b/,
    /\b(?:(?:want|wants|wanna|wish|ready|going|plan|need|deserve) (?:to )?(?:die|be dead|disappear|end it)|wish i (?:was|were) dead)\b/,
    /\b(?:no (?:reason|point) (?:to live|in living)|(?:dont|do not|no longer) (?:want|wanna) (?:to )?(?:live|be alive|be here|wake up|go on))\b/,
    /\b(?:(?:cant|cannot|can not) (?:go on|do this any ?more|keep living|stay safe|keep myself safe)|tired of living|give up on life|life (?:isnt|is not) worth living)\b/,
    /\b(?:in (?:immediate )?danger|(?:not|dont feel|isnt) safe|unsafe|abused|abusing me|domestic violence|being attacked|need (?:urgent|immediate) help)\b/,
    /\b(?:might|want to|going to|about to|plan to) (?:hurt|harm|kill) (?:him|her|them|people|my \w+)\b/,
    /\b(?:hit|hits|beats|hitting|beating|threatening|threatened to kill|trying to kill|going to kill|wants to kill) me\b/,
  ];
  const personal = /\b(?:im|ive|id|i|my|myself|me|feeling|struggling|need help|help with|going through|depressed|worthless|unworthy|hopeless|lonely|overwhelmed|cant sleep|no one cares|nobody cares)\b/;
  const disclosure = /\b(?:i feel|im feeling|im struggling|i am struggling|i need help|i dont feel|ive been feeling|my mental health|im hurting|im not ok(?:ay)?|what should i do|help me please)\b/;

  // Dedicated input stays local even without a match. Ordinary quoted searches
  // retain exact matching, but never forward a sensitive phrase to a provider.
  function analyze(query, dedicated = false) {
    const text = normalize(query);
    if (danger.some(pattern => pattern.test(text))) return { urgent: true, choices: [] };
    const exact = !dedicated && /["“”]/.test(query);
    if (!dedicated && !personal.test(text)) return null;
    const choices = [];
    let sensitive = disclosure.test(text);
    entries.forEach(({ topic }, i) => {
      const hit = patterns[i].exec(text);
      if (!hit && !(dedicated && text === normalize(topic))) return;
      sensitive = true;
      if (exact) return;
      if (hit && /\b(?:not|no longer|never|dont feel|do not feel|not feeling) (?:so |very |really )?$/.test(text.slice(0, hit.index))) return;
      choices.push(topic);
    });
    if (!dedicated && !sensitive) return null;
    if (choices.includes("Grief") && choices.includes("Parenting") && /lost my (?:child|son|daughter)|my (?:child|son|daughter) (?:died|passed away)/.test(text)) {
      choices.splice(choices.indexOf("Parenting"), 1);
    }
    return { choices, exact };
  }

  function invitation(hasMatch = false) {
    return `<button type="button" class="care-invite" data-care-start aria-haspopup="dialog">
      ${icons.heart}<span>Scripture for You<small>${hasMatch ? "See encouragement for your question" : "What’s on your heart?"}</small></span>${icons.chevron}</button>`;
  }

  // Browser recognition may use a cloud service by default. Require explicit
  // local-only support. Never retry a failed local session in online mode.
  function localBrowserVoice() {
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition?.prototype || !("processLocally" in Recognition.prototype)) return null;
    let engine;
    try {
      engine = new Recognition();
      engine.processLocally = true;
    } catch { return null; }
    if (engine.processLocally !== true) return null;
    engine.lang = "en-US";
    engine.interimResults = true;
    return {
      start(progress) {
        return new Promise((resolve, reject) => {
          let text = "";
          engine.onstart = () => progress({ text });
          engine.onresult = event => {
            text = Array.from(event.results, result => result[0].transcript).join(" ");
            progress({ text });
          };
          engine.onend = () => text ? resolve({ text }) : reject(new Error("No speech recognized."));
          engine.onerror = event => reject(new Error(event.error === "not-allowed"
            ? "Microphone permission is required." : "On-device English recognition is unavailable."));
          engine.start();
        });
      },
      async finish() { engine.stop(); },
      async cancel() { engine.abort(); },
    };
  }

  function bindVoice(form) {
    const button = form.querySelector("[data-care-speak]");
    const field = form.querySelector("textarea");
    const status = form.querySelector('[role="status"]');
    const plugin = memoryVoicePlugin();
    const browser = !plugin && localBrowserVoice();
    if (!plugin && !browser) {
      button.remove();
      status.textContent = "You can also dictate with your keyboard mic. Your keyboard’s privacy settings apply.";
      return;
    }
    const voice = plugin || browser;
    let active;
    function update(message) {
      field.readOnly = !!active;
      form.querySelector('[type="submit"]').disabled = !!active;
      button.setAttribute("aria-pressed", String(!!active));
      button.disabled = !!active?.finishing;
      button.querySelector("span").textContent = active ? "Finish" : "Speak";
      status.textContent = message;
    }
    function cancel() {
      if (!active) return;
      active = null;
      voice.cancel().catch(() => {});
      update("Microphone stopped.");
    }
    window.addEventListener("pagehide", cancel);
    button.onclick = async () => {
      if (active) {
        active.finishing = true;
        update("Finishing…");
        await voice.finish().catch(cancel);
        return;
      }
      if (plugin && memoryListening) return update("Finish speaking in Memorize first.");
      const session = active = {};
      const prefix = field.value.trimEnd();
      const progress = ({ text }) => {
        if (active !== session || !form.isConnected) return;
        if (text) field.value = [prefix, text].filter(Boolean).join(" ").slice(0, field.maxLength);
        if (!session.finishing) update("Listening on this device…");
      };
      update("Starting microphone…");
      let listener, message;
      try {
        if (plugin) listener = await plugin.addListener("progress", progress);
        if (active !== session || !form.isConnected) return;
        progress(await (plugin ? plugin.start() : browser.start(progress)));
        message = "Review or edit your words before submitting.";
      } catch (error) {
        message = (error.message || "Speech recognition unavailable.") + " You can still type.";
      } finally {
        listener?.remove();
        if (active === session) {
          active = null;
          update(message);
        }
      }
    };
    return () => {
      window.removeEventListener("pagehide", cancel);
      cancel();
    };
  }

  function prompt() {
    return `<form class="care-form" autocomplete="off">
      <label for="careQuery">What’s on your heart?</label>
      <textarea rows="2" id="careQuery" required maxlength="1500" autocomplete="off" autocorrect="off" spellcheck="false" placeholder="I don’t feel worthy" aria-describedby="carePrivacy"></textarea>
      <small id="carePrivacy">Write in English. Your words stay on this device and out of search history. Online Bibles and audio request passages by reference.</small>
      <div class="care-actions">
        <button type="button" class="search-filter-chip" data-care-speak aria-pressed="false"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3M9 22h6"/></svg><span>Speak</span></button>
        <button type="submit" class="search-filter-chip">Find encouragement</button>
      </div><small role="status">Tap Speak for on-device English dictation.</small></form>`;
  }

  function support() {
    return `<div class="care-support">
      <strong>Reach someone who can help now</strong>
      <p>If you or someone else is in immediate danger, has taken an overdose or may act on thoughts of harm, call local emergency services now.</p>
      <p>If you can do so safely, move away from anything that could cause harm. Ask someone you trust to stay with you while you get help.</p>
      <p>For suicide or emotional crisis support in the US or Canada, <a href="tel:988">call 988</a> or <a href="sms:988">text 988</a>.</p>
      <a href="https://findahelpline.com/" target="_blank" rel="noreferrer">Find a helpline in your country ↗</a>
      </div>`;
  }

  function pick(topic) {
    return `<button type="button" class="search-filter-chip" data-care-pick="${escapeHtml(topic)}">${escapeHtml(topic)}</button>`;
  }
  function chooser() {
    return `<details class="care-directory"><summary>Browse all ${entries.length} reflections</summary>
      <div class="care-links">${entries.map(x => x.topic).sort().map(pick).join("")}</div></details>`;
  }
  function introduction() {
    return `<p>Choose a starting point or share a few words to find a written reflection, a prayer and Bible passages.</p>
      <div class="care-links">${["Self worth", "Depression", "Anxiety", "Grief", "Prayer", "Decisions"].map(pick).join("")}</div>${chooser()}<details class="care-directory"><summary>Need urgent help?</summary>${support()}</details>`;
  }

  function card(result, inDialog = false) {
    if (!result) return "";
    if (result.exact) return '<small class="muted">Only on-device matches are shown for this personal phrase.</small>';
    const { choices, urgent } = result;
    const item = choices.length === 1 && entries.find(entry => entry.topic === choices[0]);
    const topicLink = (topic, label = topic) => `<button type="button" class="search-filter-chip" ${inDialog ? "data-label" : "data-topics"}="${escapeHtml(topic)}">${escapeHtml(label)}</button>`;
    const version = state.versions[0];
    function passage([ref, caption], story = false) {
      const label = escapeHtml(localizedReference(ref));
      const nav = inDialog ? `data-care-ref="${ref}"` : `data-goto="${ref}" data-search-result="true"`;
      const [chapter, range] = ref.split(":");
      const narrators = mappedNarrators(version, chapter, parseInt(range, 10));
      const audio = !story && !window.bsbOffline?.active && window.bibleAudioFiles?.[chapter]
        && (narrators ? narrators.length > 0 : versionHasAudio(version));
      return `<div class="care-reading">
        <strong>${escapeHtml(caption)}</strong>
        ${story ? "" : `<care-verse data-passage="${ref}" data-version="${escapeHtml(version)}"></care-verse>`}
        <div class="care-links">
          <button type="button" class="search-filter-chip" ${nav}>${label} · ${escapeHtml(translationDisplayCode(version))} →</button>
          ${audio ? `<button type="button" class="search-filter-chip" ${nav} data-care-listen aria-label="Listen from ${label}">${audioHeadphonesIcon()} Listen</button>` : ""}
        </div></div>`;
    }
    let body;
    if (urgent) {
      body = `<h3>You deserve support right now</h3>${support()}
        <details><summary>Scripture for comfort</summary>${passage(["Psalm 34:18", "God draws near to the brokenhearted."])}</details>`;
    } else if (!item) {
      body = choices.length ? `<h3>Where would you like to start?</h3><div class="care-links">${choices.map(pick).join("")}</div>`
        : `<h3>What feels closest?</h3><p>There isn’t a clear match yet. Try a shorter phrase or choose a reflection.</p>${chooser()}`;
    } else {
      body = `<h3>${escapeHtml(item.title)}</h3><p>${escapeHtml(item.reflection)}</p>
        ${item.readings.map(reading => passage(reading)).join("")}
        <h4>One step for today</h4><p>${escapeHtml(item.step)}</p>
        <details><summary>How could I pray?</summary><p>${escapeHtml(item.prayer)}</p></details>
        <details><summary>A story from the Bible</summary>${passage(item.story, true)}</details>
        <div class="care-links">${topicLink(item.topic, "More on " + item.topic + " →")}${item.related.map(name => topicLink(name)).join("")}</div>`;
    }
    const acrossBible = !inDialog && state.searchResultsScope !== "all" && !urgent;
    return `<article class="care-card" aria-label="Scripture for You">
      ${inDialog ? "" : `<div class="care-brand">${icons.heart} Scripture for You</div>`}
      ${acrossBible ? "<small>Reflections draw from the whole Bible.</small>" : ""}
      ${body}
      ${urgent ? "" : `<details><summary>Need urgent help?</summary>${support()}</details>`}
      <small>Written guidance · No live responder${inDialog ? "" : " · Local search only"}</small>
      </article>`;
  }

  // Read the requested edition directly so an unavailable verse can never
  // silently fall back to text from another Bible. Online previews are opt-in.
  customElements.define("care-verse", class extends HTMLElement {
    connectedCallback() {
      if (this.childNodes.length) return;
      if (isRemoteTranslation(this.dataset.version)) {
        const button = document.createElement("button");
        button.className = "search-filter-chip";
        button.type = "button";
        button.textContent = "Load verse online";
        button.onclick = () => this.load();
        this.append(button);
      } else void this.load();
    }
    async load() {
      const { passage, version } = this.dataset;
      const [key, range] = passage.split(":");
      const [start, end = start] = range.split("-").map(Number);
      this.textContent = "Loading…";
      let chapter;
      if (isRemoteTranslation(version)) {
        chapter = await ensureRemoteBibleVersion(version, key, { rerender: false });
      } else {
        await loadBibleVersion(version);
        chapter = loadedVersionData.get(version)?.chapters[key];
      }
      if (!this.isConnected) return;
      const verses = chapter?.verses.filter(v => v.n <= end && (v.verseEnd || v.n) >= start);
      const used = new Set();
      const lines = [];
      for (let n = start; n <= end; n++) {
        const verse = verses?.find(v => v.n <= n && (v.verseEnd || v.n) >= n);
        if (!verse?.text) {
          this.textContent = "Preview unavailable in this translation.";
          return;
        }
        const id = verse.range?.start || verse.n;
        if (!used.has(id)) lines.push(verse.text);
        used.add(id);
      }
      const quote = document.createElement("blockquote");
      quote.textContent = lines.join(" ");
      this.replaceChildren(quote);
    }
  });

  function listen() {
    if (!audioBibleAvailable(state.verse)) return showToast("Audio isn’t available for this passage.");
    const player = document.getElementById("audioBible");
    if (!player && state.mode === "big") openAudioBible();
    else (player || openAudioBible()).playFromVerse(state.verse);
  }
  document.addEventListener("click", event => {
    const button = event.target.closest("[data-care-start], [data-care-pick]");
    if (!button || button.closest(".topic-dialog")) return;
    const topic = button.dataset.carePick;
    window.topicBrowser.open("", null, "", topic ? { choices: [topic] } : {});
  });
  return { analyze, invitation, prompt, introduction, card, listen, bindVoice, support };
})();
