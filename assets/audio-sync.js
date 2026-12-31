// Timings belong to a particular recording, never just to a translation.
// Compact track rows: [track number, verse 1 onset, ..., exclusive chapter end] in seconds.
window.BibleAudioSync = (() => {
  function chapter(recording, reference) {
    const row = recording?.chapters[reference];
    if (!row) return null;
    const track = row[0];
    const start = row.slice(1, -1).find(time => time != null);
    if (start == null) return null;
    const end = row.at(-1);
    return {
      url: recording.trackUrl(track), start, end,
      supplement: recording.supplements?.[track],
      timings: row.slice(1, -1).flatMap((time, index) => time == null ? [] : [[index + 1, time - start]]),
      missing: row.slice(1, -1).flatMap((time, index) => time == null ? [index + 1] : []),
    };
  }

  // Give the transport one chapter-relative clock for both whole MP3s and
  // slices of longer tracks. Keep the same media element and audio session.
  function createClock(audio, onChapterEnd) {
    let segment = null;
    let timer;
    let positioned = false;
    let finished = false;
    function cancel() {
      clearTimeout(timer);
    }
    function checkBoundary() {
      cancel();
      if (!segment || !positioned || finished || audio.paused || audio.seeking) return;
      const remaining = segment.end - audio.currentTime;
      if (remaining > 0) {
        // Recheck the media clock after buffering, seeking, or rate changes.
        timer = setTimeout(checkBoundary, Math.max(25, remaining * 1000 / audio.playbackRate));
        return;
      }
      finished = true;
      audio.pause();
      onChapterEnd();
    }
    function position() {
      if (!segment || positioned || !audio.readyState) return;
      positioned = true;
      audio.currentTime = segment.start;
    }
    function replay() {
      if (segment && (finished || audio.currentTime < segment.start || audio.currentTime >= segment.end)) clock.currentTime = 0;
      checkBoundary();
    }
    const listeners = {
      loadedmetadata: position, play: replay, playing: checkBoundary,
      ratechange: checkBoundary, seeked: checkBoundary, timeupdate: checkBoundary,
      pause: cancel, seeking: cancel,
    };
    for (const [name, fn] of Object.entries(listeners)) audio.addEventListener(name, fn);
    const clock = {
      setSegment(value) {
        cancel();
        segment = value;
        positioned = finished = false;
      },
      get duration() { return segment ? segment.end - segment.start : audio.duration; },
      get currentTime() {
        if (!segment) return audio.currentTime;
        return positioned ? Math.min(clock.duration, Math.max(0, audio.currentTime - segment.start)) : 0;
      },
      set currentTime(seconds) {
        finished = false;
        positioned = true;
        audio.currentTime = (segment?.start || 0) + seconds;
      },
      dispose() {
        cancel();
        for (const [name, fn] of Object.entries(listeners)) audio.removeEventListener(name, fn);
      },
    };
    return clock;
  }

  function estimate(verses, edition, duration) {
    // Relative speaking time, normalized to the actual recording duration.
    // Henson leaves longer pauses than conversational English narration.
    const web = edition === "WEB";
    let total = 0;
    const starts = [];
    for (const verse of verses) {
      const text = verse[edition]?.trim();
      if (!text) continue;
      starts.push([verse.n, total]);
      const words = text.split(/\s+/).length;
      if (web || edition === "ESV") {
        const letters = text.replace(/[^a-z]/gi, "").length;
        const breaks = (text.match(/[,;:—]/g) || []).length;
        const stops = (text.match(/[.?!]+/g) || []).length;
        total += web
          ? 6 * words + letters + 10 * breaks + 20 * stops + 10
          : 5 * words + letters + 6 * breaks + 10 * stops + 5;
      } else {
        total += words;
      }
    }
    // Keep verse one visible through WEB's spoken chapter announcement.
    // Never skip that introduction on a normal chapter start.
    const intro = web ? Math.min(5.5, duration * .15) : 0;
    const tail = web ? Math.min(1, duration * .03) : 0;
    return starts.map(([n, start]) => [n, start ? intro + start * (duration - intro - tail) / total : 0]);
  }

  // Recordings mark verses. Estimate page breaks within a verse by word count.
  function presentationPosition(starts, seconds, duration, pagesFor) {
    const index = starts.findLastIndex(([, start]) => start <= seconds);
    if (index < 0) return null;
    const [verse, start] = starts[index];
    const end = starts[index + 1]?.[1] ?? duration;
    const weights = pagesFor(verse).map(text => text.trim().split(/\s+/).length);
    let remaining = weights.reduce((sum, count) => sum + count, 0) * (seconds - start);
    let part = 0;
    while (part + 1 < weights.length && remaining >= weights[part] * (end - start)) {
      remaining -= weights[part++] * (end - start);
    }
    return { verse, part };
  }

  // The bundled iOS player owns volume and the sleep clock even when WebKit
  // suspends its timers. Regular browsers retain their media element.
  function narrationTransport(element) {
    const cap = window.Capacitor;
    if (cap?.getPlatform?.() !== "ios" || !cap.isPluginAvailable?.("BSBVoicePlayer")) return element;
    const plugin = cap.Plugins?.BSBVoicePlayer || cap.registerPlugin("BSBVoicePlayer");
    let chapter = {};
    let timedSleep = false;
    let token, url = "", time = 0, rate = 1, volume = 1, muted = false, revision = 0;
    function emit(name) {
      const event = new Event(name);
      player.dispatchEvent(event);
      player["on" + name]?.(event);
    }
    function fail() {
      if (player.error) return;
      player.error = true;
      player.pause();
      emit("error");
    }
    function send(action, data = {}) {
      if (!token) return;
      const id = token;
      plugin.control({ id, action, ...data }).catch(() => { if (token === id) fail(); });
    }
    function levels() { send("volume", { volume: muted ? 0 : volume }); }
    const player = Object.assign(new EventTarget(), {
      paused: true, ended: false, seeking: false, readyState: 0, duration: NaN, error: null,
      hasAttribute: name => name === "src" && !!url,
      removeAttribute() {
        player.pause();
        send("close");
        url = "";
        token = null;
        timedSleep = false;
        player.readyState = 0;
        player.duration = NaN;
        time = 0;
      },
      load() {}, // Setting src already loads metadata.
      play() {
        if (!url || player.error) return Promise.reject(new Error("Recording unavailable"));
        if (player.ended) player.currentTime = chapter.start || 0;
        if (player.paused) {
          player.paused = false;
          emit("play");
          if (player.readyState) send("play", { rate });
        }
        return Promise.resolve();
      },
      pause() {
        if (player.paused) return;
        player.paused = true;
        send("pause");
        emit("pause");
      },
      setChapter(reference, edition, segment) {
        chapter = { reference, edition, start: segment?.start ?? 0, end: segment?.end ?? 0 };
        if (player.readyState) send("chapter", chapter);
      },
      setSleep(deadline, verses) {
        timedSleep = true;
        send("sleep", { deadline, end: 0, verses });
      },
      setBoundary(end) {
        // Older iOS builds fade for 15 seconds on any nonzero sleep end,
        // even with fadeSeconds: 0. They ignore this new command and the
        // existing JS media clock still enforces the boundary while active.
        if (timedSleep) send("sleep", { deadline: 0, end: 0, verses: [] });
        timedSleep = false;
        send("boundary", { end });
      },
      dispose() { subscription.then(handle => handle.remove()).catch(() => {}); },
    });
    Object.defineProperties(player, {
      src: { get: () => url, set(value) {
        player.removeAttribute("src");
        player.error = null;
        player.ended = player.seeking = false;
        revision = 0;
        url = value;
        token = crypto.randomUUID();
        const id = token;
        subscription.then(() => {
          if (token === id) send("load", { url, ...chapter, volume: muted ? 0 : volume });
        }).catch(() => { if (token === id) fail(); });
      } },
      currentTime: { get: () => time, set(value) {
        time = value;
        player.seeking = true;
        player.ended = false;
        emit("seeking");
        send("seek", { time, revision: ++revision });
      } },
      playbackRate: { get: () => rate, set(value) {
        rate = value;
        if (!player.paused && player.readyState) send("play", { rate });
        emit("ratechange");
      } },
      volume: { get: () => volume, set(value) { volume = value; levels(); } },
      muted: { get: () => muted, set(value) { if (value !== muted) { muted = value; levels(); } } },
    });
    // Capacitor's injected iOS bridge returns a handle directly, while the
    // registered plugin proxy returns a promise. Both must load after setChapter.
    const subscription = Promise.resolve(plugin.addListener("transport", event => {
      if (event.id !== token) return;
      switch (event.type) {
        case "ready":
          player.duration = event.duration;
          player.readyState = 1;
          emit("loadedmetadata");
          if (!player.paused) send("play", { rate });
          break;
        case "playing": if (!player.paused) emit("playing"); break;
        case "sleepstop":
          time = event.time;
          player.paused = true;
          emit("sleepstop");
          emit("pause");
          break;
        case "pause": player.pause(); break;
        case "resume": player.play().catch(fail); break;
        case "error": fail(); break;
        case "ended":
          if (player.seeking) break;
          if (Number.isFinite(event.time)) time = event.time;
          player.ended = player.paused = true;
          emit("pause");
          emit("ended");
          break;
        case "seeked":
        case "timeupdate":
          if (event.revision !== revision || (player.seeking && event.type !== "seeked")) break;
          player.seeking = false;
          time = event.time;
          emit(event.type);
          break;
      }
    }));
    return player;
  }

  // Only wall-clock timers fade before expiry. Media boundaries preserve the last words.
  function sleepPlan({ deadline, boundary, finish, position, duration, rate, starts, now, paused }) {
    const remaining = deadline ? (deadline - now) / 1000 : Infinity;
    let end = boundary ? duration : 0;
    if (deadline && finish && !paused && remaining <= 15 && duration > 0) {
      const at = position + Math.max(0, remaining) * rate;
      if (at < duration) end = starts.find(([, t]) => t >= at - 0.001)?.[1] ?? duration;
    }
    const left = end > 0 ? (end - position) / rate : remaining;
    return { end, left, gain: boundary ? 1 : Math.max(0, Math.min(1, left / 15)) };
  }

  function sleepMarkup() {
    return `<button type="button" data-sleep-toggle aria-expanded="false" aria-controls="sleep-options" aria-label="Sleep timer" title="Sleep timer">
      <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M21 14A9 9 0 0 1 10 3a9 9 0 1 0 11 11Z"/></svg>
    </button>`;
  }

  function sleepOptions() {
    return `<button type="button" data-sleep-display hidden></button>
    <section id="sleep-options" aria-label="Sleep timer" hidden>
      <b>Sleep timer</b>
      <div class="sleep-presets">
        ${[5,10,15,30,45,60,90].map(n => `<button type="button" data-sleep="${n}">${n} min</button>`).join("")}
        <button type="button" data-custom>Custom</button>
      </div>
      <form hidden><input type="number" aria-label="Custom minutes" placeholder="Minutes" min="1" max="1440" step="1" required><button type="submit">Set timer</button></form>
      <div class="sleep-stops"><button type="button" data-sleep="chapter">End of chapter</button><button type="button" data-sleep="book">End of book</button></div>
      <label><input type="checkbox" data-finish-verse> Finish current verse</label>
      <small>Timed stops use estimated verse boundaries when exact timings are unavailable.</small>
      <div class="sleep-stops" data-sleep-actions hidden><button type="button" data-extend>+15 min</button><button type="button" data-cancel>Cancel timer</button></div>
    </section>
    <button type="button" data-sleep-resume hidden></button>`;
  }

  function bindSleep(panel, audio, clock, options) {
    const get = selector => panel.querySelector(selector);
    const toggle = get("[data-sleep-toggle]"), menu = get("#sleep-options");
    const display = get("[data-sleep-display]"), resume = get("[data-sleep-resume]");
    const finish = get("[data-finish-verse]"), form = menu.querySelector("form");
    let mode = "", deadline = 0, verseEnd = 0, ticker, lastSave = 0, nativePlan = "";
    let saved, suspended = false;
    const key = () => "bsbSleepResume:" + options.info().edition;
    try { finish.checked = localStorage.getItem("bsbFinishVerse") === "on"; } catch {}
    function show(open) {
      menu.hidden = !open;
      toggle.setAttribute("aria-expanded", String(open));
      if (open) toggle.scrollIntoView({ block: "nearest" });
    }
    toggle.onclick = display.onclick = () => show(menu.hidden);
    function time(seconds) {
      const value = Math.max(0, Math.ceil(seconds));
      return Math.floor(value / 60) + ":" + String(value % 60).padStart(2, "0");
    }
    function readSaved() {
      saved = null;
      try { saved = JSON.parse(localStorage.getItem(key())); } catch {}
      resume.hidden = !saved || !audio.paused || !!mode || !options.valid(saved);
      if (!resume.hidden) resume.textContent = "Resume " + saved.reference + " · " + time(saved.seconds);
    }
    function save(next = false) {
      if (suspended || !audio.readyState) return;
      const { reference, recording, nextChapter } = options.info();
      if (next && !nextChapter) { try { localStorage.removeItem(key()); } catch {} return; }
      const mark = { reference: next && nextChapter || reference, recording, seconds: next ? 0 : clock.currentTime };
      try { localStorage.setItem(key(), JSON.stringify(mark)); } catch {}
      lastSave = Date.now();
    }
    resume.onclick = () => {
      if (!saved || !options.valid(saved)) return;
      resume.hidden = true;
      options.resume(saved);
    };
    function schedule(gain, end, left) {
      const mediaEnd = end ? Math.round((audio.currentTime - clock.currentTime + end) * 1000) / 1000 : 0;
      const signature = [deadline, deadline ? 0 : mediaEnd, finish.checked, audio.readyState > 0].join("/");
      if (audio.readyState && signature !== nativePlan && audio.setSleep) {
        nativePlan = signature;
        const offset = audio.currentTime - clock.currentTime;
        const verses = deadline && finish.checked ? [...options.timings().map(([, t]) => t + offset), clock.duration + offset] : [];
        if (deadline) audio.setSleep(deadline, verses);
        else audio.setBoundary(mediaEnd);
      }
      options.fade(audio.setSleep ? 1 : gain, gain, deadline && Number.isFinite(left) && !audio.paused ? Date.now() + left * 1000 : 0, !!mode);
    }
    function cancel() {
      clearInterval(ticker);
      mode = "";
      deadline = verseEnd = 0;
      panel.classList.remove("sleep-active");
      display.hidden = get("[data-sleep-actions]").hidden = true;
      schedule(1, 0, Infinity);
      show(false);
      readSaved();
    }
    function expire(next = false) {
      if (!mode) return;
      save(next);
      const boundary = mode === "chapter" || mode === "book";
      mode = "";
      options.stop(boundary);
      cancel();
      options.notice();
    }
    function tick() {
      if (!mode) return;
      const now = Date.now();
      if (suspended) {
        if (deadline && now >= deadline) expire();
        return;
      }
      const { lastInBook } = options.info();
      const boundary = mode === "chapter" || (mode === "book" && lastInBook);
      const remaining = deadline - now;
      const plan = sleepPlan({
        deadline, boundary, finish: finish.checked, position: clock.currentTime,
        duration: clock.duration, rate: audio.playbackRate, now, paused: audio.paused,
        starts: deadline && finish.checked && remaining <= 15000 && audio.readyState ? options.timings() : [],
      });
      if (deadline && remaining <= 0 && !verseEnd) verseEnd = plan.end;
      const end = verseEnd || plan.end;
      const left = end ? (end - clock.currentTime) / audio.playbackRate : plan.left;
      if (left <= 0) return expire(!!end && end >= clock.duration);
      if (now - lastSave >= 5000 && !audio.paused) save();
      const label = mode === "book" ? "End of book" : mode === "chapter" ? "End of chapter" : verseEnd ? "Finishing verse" : "Sleep";
      const text = label + (Number.isFinite(left) ? " · " + time(left) : "");
      if (display.textContent !== text) display.textContent = text;
      schedule(verseEnd ? Math.min(1, left / 15) : plan.gain, end, left);
    }
    function arm(value) {
      clearInterval(ticker);
      mode = Number(value) ? "time" : value;
      deadline = mode === "time" ? Date.now() + Number(value) * 60000 : 0;
      verseEnd = lastSave = 0;
      panel.classList.add("sleep-active");
      display.hidden = get("[data-sleep-actions]").hidden = false;
      resume.hidden = true;
      get("[data-extend]").hidden = mode !== "time";
      form.hidden = true;
      show(false);
      ticker = setInterval(tick, 200);
      tick();
    }
    for (const button of menu.querySelectorAll("[data-sleep]")) button.onclick = () => arm(button.dataset.sleep);
    get("[data-custom]").onclick = () => { form.hidden = false; form.querySelector("input").focus(); };
    form.onsubmit = event => { event.preventDefault(); arm(form.querySelector("input").value); };
    get("[data-extend]").onclick = () => {
      deadline = Math.max(Date.now(), deadline) + 900000;
      verseEnd = 0;
      tick();
    };
    get("[data-cancel]").onclick = () => {
      if (lastSave) try { localStorage.removeItem(key()); } catch {}
      cancel();
    };
    finish.onchange = () => {
      try { localStorage.setItem("bsbFinishVerse", finish.checked ? "on" : "off"); } catch {}
      verseEnd = 0;
      tick();
    };
    function nativeStop() { expire(clock.duration - clock.currentTime < 0.3); }
    function onPlayback() {
      readSaved();
      if (!audio.ended) tick();
    }
    const events = ["playing", "pause", "ratechange", "seeked", "loadedmetadata"];
    for (const name of events) audio.addEventListener(name, onPlayback);
    audio.addEventListener("sleepstop", nativeStop);
    document.addEventListener("visibilitychange", tick);
    return {
      collapse() { show(false); },
      beforeLoad() { suspended = true; nativePlan = ""; verseEnd = 0; },
      loaded() {
        suspended = false;
        readSaved();
        const armed = !!mode;
        tick();
        return !armed || !!mode;
      },
      chapterEnded() {
        if (!mode) return false;
        if (mode === "chapter" || (mode === "book" && options.info().lastInBook) || (deadline && Date.now() >= deadline - 200)) {
          expire(true);
          return true;
        }
        return false;
      },
      get atBoundary() { return mode === "chapter" || (mode === "book" && options.info().lastInBook); },
      get continueBook() { return mode === "book"; },
      dispose() {
        if (mode) save();
        clearInterval(ticker);
        for (const name of events) audio.removeEventListener(name, onPlayback);
        audio.removeEventListener("sleepstop", nativeStop);
        document.removeEventListener("visibilitychange", tick);
      },
    };
  }

  return { chapter, createClock, estimate, presentationPosition, narrationTransport, sleepPlan, sleepMarkup, sleepOptions, bindSleep };
})();
