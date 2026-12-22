// Timings belong to a particular recording, never just to a translation.
// Compact track rows: [track number, verse 1 onset, ..., exclusive chapter end] in seconds.
window.BibleAudioSync = (() => {
  function chapter(recording, reference) {
    const row = recording?.chapters[reference];
    if (!row) return null;
    const [track, start] = row;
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
      if (segment && (finished || audio.currentTime >= segment.end)) clock.currentTime = 0;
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
    let words = 0;
    const starts = [];
    for (const verse of verses) {
      const text = verse[edition]?.trim();
      if (!text) continue;
      starts.push([verse.n, words]);
      words += text.split(/\s+/).length;
    }
    return starts.map(([n, start]) => [n, start * duration / words]);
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

  // iPhone WebKit can ignore HTMLMediaElement.volume. Use the bundled player
  // only on those devices, keeping the same chapter clock and event consumers.
  function narrationTransport(element) {
    const cap = window.Capacitor;
    if (cap?.getPlatform?.() !== "ios" || !cap.isPluginAvailable?.("BSBVoicePlayer")) return element;
    try {
      element.volume = 0.5;
      if (element.volume === 0.5) { element.volume = 1; return element; }
    } catch { /* Native volume required. */ }
    const plugin = cap.Plugins?.BSBVoicePlayer || cap.registerPlugin("BSBVoicePlayer");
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
        player.readyState = 0;
        player.duration = NaN;
        time = 0;
      },
      load() {}, // Setting src already loads metadata.
      play() {
        if (!url || player.error) return Promise.reject(new Error("Recording unavailable"));
        if (player.ended) player.currentTime = 0;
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
          if (token === id) send("load", { url, volume: muted ? 0 : volume });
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
    const subscription = plugin.addListener("transport", event => {
      if (event.id !== token) return;
      switch (event.type) {
        case "ready":
          player.duration = event.duration;
          player.readyState = 1;
          emit("loadedmetadata");
          if (!player.paused) send("play", { rate });
          break;
        case "playing": if (!player.paused) emit("playing"); break;
        case "pause": player.pause(); break;
        case "resume": player.play().catch(fail); break;
        case "error": fail(); break;
        case "ended":
          if (player.seeking) break;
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
    });
    return player;
  }

  return { chapter, createClock, estimate, presentationPosition, narrationTransport };
})();
