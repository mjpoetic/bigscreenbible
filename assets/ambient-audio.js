/* Ambient playback starts with a user action and survives Scripture rerenders. */
(() => {
  "use strict";
  const catalog = Object.freeze([
    { key: "rain", name: "Gentle rain", src: "./assets/audio/ambient/rain.mp3", seconds: 23, credit: "Rain recording by Ylmir · CC0" },
    { key: "ocean", name: "Ocean waves", src: "./assets/audio/ambient/ocean.mp3", seconds: 56, credit: "Ocean recording by SamsterBirdies · CC0" },
    { key: "brown", name: "Brown noise", credit: "A deep, soft noise generated on your device" },
    { key: "pink", name: "Pink noise", credit: "A balanced noise generated on your device" },
    { key: "white", name: "White noise", credit: "A brighter noise generated on your device" },
    { key: "still-waters", name: "Still Waters", src: "./assets/audio/ambient/still-waters.mp3", seconds: 64, music: true, credit: "Original soundscape for Big Screen Bible" },
    { key: "first-light", name: "First Light", src: "./assets/audio/ambient/first-light.mp3", seconds: 64, music: true, credit: "Original soundscape for Big Screen Bible" },
    { key: "evening-stars", name: "Evening Stars", src: "./assets/audio/ambient/evening-stars.mp3", seconds: 64, music: true, credit: "Original soundscape for Big Screen Bible" },
    { key: "piano", name: "Peaceful Piano", nativeKey: "peaceful-piano-leberch", src: "./assets/audio/ambient/peaceful-piano-leberch.mp3", seconds: 128, lead: 0.25, music: true, credit: "Peaceful Piano by leberch · Pixabay" },
    { key: "grace", name: "Amazing Grace · Piano", nativeKey: "amazing-grace-quendel", src: "./assets/audio/ambient/amazing-grace-quendel.mp3", seconds: 120, lead: 0.25, music: true, credit: "Amazing Grace · Piano arrangement by GregorQuendel · Pixabay" },
    { key: "lofi-cafe", name: "Café · Lo-fi", src: "./assets/audio/ambient/lofi-cafe.mp3", seconds: 88.025, lead: 0.25, music: true, credit: "Lofi Restaurant by alex-morgan · Pixabay" },
    { key: "lofi-daybreak", name: "Daybreak · Lo-fi", src: "./assets/audio/ambient/lofi-daybreak.mp3", seconds: 108, lead: 0.25, music: true, credit: "Lofi Background by BLESKSOUND · Pixabay" },
    { key: "lofi-unwind", name: "Unwind · Lo-fi", src: "./assets/audio/ambient/lofi-unwind.mp3", seconds: 87.697, lead: 0.25, music: true, credit: "Lofi Relaxing by VelarioMusic · Pixabay" },
    { key: "lofi-glow", name: "Glow · Lo-fi", src: "./assets/audio/ambient/lofi-glow.mp3", seconds: 101.829, lead: 0.25, music: true, credit: "Beautiful Lofi by ZephiraMusic · Pixabay" },
    { key: "lofi-focus", name: "Focus · Lo-fi", src: "./assets/audio/ambient/lofi-focus.mp3", seconds: 86.155, lead: 0.25, music: true, credit: "Lofi Focus by ZephiraMusic · Pixabay" },
  ]);
  const storageKey = "bsb_ambient_preferences_v1";
  const percent = (v, fallback) => Number.isFinite(Number(v)) ? Math.max(0, Math.min(100, Number(v))) : fallback;
  let stored = {};
  try { stored = JSON.parse(localStorage.getItem(storageKey) || "{}") || {}; } catch { /* Use defaults. */ }
  const preferences = {
    sound: catalog.some(s => s.key === stored.sound) ? stored.sound : "piano",
    volume: percent(stored.volume ?? 30, 30),
    rain: percent(stored.rain ?? 15, 15),
    narration: stored.narration !== false,
    minutes: [0, 15, 30, 60].includes(stored.minutes) ? stored.minutes : 0,
  };
  let context = null, getContext = null, master = null;
  let playing = false, loading = false, request = 0, deadline = 0, ticker = 0;
  let message = "Ready when you are";
  let linkedAudio = null, nativeMix = null, usingNative = false;
  const canPlay = () => !document.hidden || (linkedAudio && !linkedAudio.paused && !linkedAudio.ended);
  const mixLevels = () => ({ volume: preferences.volume / 100, rain: preferences.rain / 100, deadline });
  function narrationMixer() {
    const cap = window.Capacitor;
    if (!nativeMix && cap?.getPlatform?.() === "ios" && cap.isPluginAvailable?.("BSBNarrationMix")) {
      nativeMix = cap.Plugins?.BSBNarrationMix || cap.registerPlugin?.("BSBNarrationMix");
      nativeMix?.addListener("expired", () => {
        if (usingNative && deadline && Date.now() >= deadline) pause("Sleep timer finished");
      });
      nativeMix?.addListener("interrupted", () => {
        if (usingNative) pause("Audio interrupted · press Play to resume");
      });
    }
    return nativeMix;
  }
  const buffers = new Map();
  const voices = [];
  const selected = () => catalog.find(s => s.key === preferences.sound);
  const save = () => { try { localStorage.setItem(storageKey, JSON.stringify(preferences)); } catch { /* Playback still works. */ } };
  const active = () => playing || loading;
  function publish() {
    syncControls();
    document.dispatchEvent(new CustomEvent("bsb-ambient-change"));
  }
  function syncControls() {
    for (const [attribute, value] of [["sound", preferences.sound], ["timer", String(preferences.minutes)]]) {
      document.querySelectorAll(`[data-ambient-${attribute}]`).forEach(select => {
        select.value = value;
        const label = select.selectedOptions[0]?.textContent.trim() || "";
        const trigger = select.closest("[data-settings-choice]")?.querySelector("[data-settings-choice-toggle]");
        if (trigger) {
          trigger.querySelector(".settings-choice-selected").textContent = label;
          trigger.setAttribute("aria-label", `${select.getAttribute("aria-label")}, ${label}`);
        }
      });
    }
    document.querySelectorAll("[data-ambient-play]").forEach(button => {
      button.textContent = active() ? (loading ? "Cancel" : "Pause") : "Play";
      button.setAttribute("aria-label", `${active() ? "Pause" : "Play"} ambient sounds`);
      button.setAttribute("aria-pressed", String(active()));
    });
    const remaining = deadline ? Math.max(0, Math.ceil((deadline - Date.now()) / 60000)) : 0;
    const status = loading ? "Loading sound…" : playing
      ? `Playing ${selected().name}${deadline ? ` · ${remaining} min left` : ""}` : message;
    document.querySelectorAll("[data-ambient-status]").forEach(node => { if (node.textContent !== status) node.textContent = status; });
    document.querySelectorAll("[data-ambient-now]").forEach(node => {
      node.textContent = active() ? selected().name : "";
      node.hidden = !active();
    });
    document.querySelectorAll("[data-ambient-quick-pause]").forEach(node => { node.hidden = !active(); });
    document.querySelectorAll("[data-ambient-rain-group]").forEach(node => { node.hidden = !selected().music; });
    document.querySelectorAll("[data-ambient-credit]").forEach(node => { node.textContent = selected().credit; });
    for (const kind of ["volume", "rain"]) {
      document.querySelectorAll(`[data-ambient-${kind}]`).forEach(node => {
        node.value = String(preferences[kind]);
        node.setAttribute("aria-valuetext", `${preferences[kind]} percent`);
      });
      document.querySelectorAll(`[data-ambient-${kind}-output]`).forEach(node => { node.textContent = `${preferences[kind]}%`; });
    }
  }
  function clearVoices(fade = 0.9) {
    if (usingNative) {
      usingNative = false;
      nativeMix.stop().catch(() => {});
    }
    const now = context?.currentTime || 0;
    for (const voice of voices.splice(0)) {
      const level = voice.gain.gain.value;
      voice.gain.gain.cancelScheduledValues(now);
      voice.gain.gain.setValueAtTime(level, now);
      voice.gain.gain.linearRampToValueAtTime(0, now + fade);
      voice.source.stop(now + fade);
      voice.source.onended = () => { voice.source.disconnect(); voice.gain.disconnect(); voice.rainTrim?.disconnect(); };
    }
  }
  function pause(reason = "Paused") {
    request++;
    linkedAudio = null;
    playing = false;
    loading = false;
    deadline = 0;
    clearInterval(ticker);
    ticker = 0;
    clearVoices();
    message = reason;
    publish();
  }
  function noiseBuffer(kind) {
    const buffer = context.createBuffer(1, Math.round(context.sampleRate * 12), context.sampleRate);
    const samples = buffer.getChannelData(0);
    let brown = 0, b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < samples.length; i++) {
      const white = Math.random() * 2 - 1;
      brown = (brown + white * 0.025) / 1.025;
      b0 = 0.99765 * b0 + white * 0.099046;
      b1 = 0.963 * b1 + white * 0.2965164;
      b2 = 0.57 * b2 + white * 1.0526913;
      samples[i] = kind === "brown" ? brown * 3.5 : kind === "pink" ? (b0 + b1 + b2 + white * 0.1848) * 0.08 : white * 0.22;
    }
    // Remove the join discontinuity without a silent gap.
    const seam = Math.min(512, samples.length / 2);
    const last = samples[samples.length - 1];
    for (let i = 0; i < seam; i++) samples[i] = last * (1 - i / seam) + samples[i] * i / seam;
    return balanceBuffer(buffer);
  }
  function balanceBuffer(buffer) {
    let energy = 0, peak = 0;
    for (let c = 0; c < buffer.numberOfChannels; c++) for (const value of buffer.getChannelData(c)) {
      energy += value * value;
      peak = Math.max(peak, Math.abs(value));
    }
    const rms = Math.sqrt(energy / (buffer.length * buffer.numberOfChannels));
    if (rms > 0) {
      const scale = Math.min(0.065 / rms, 0.7 / peak);
      for (let c = 0; c < buffer.numberOfChannels; c++) {
        const samples = buffer.getChannelData(c);
        for (let i = 0; i < samples.length; i++) samples[i] *= scale;
      }
    }
    return buffer;
  }
  async function bufferFor(sound) {
    if (!buffers.has(sound.key)) {
      const promise = sound.src ? (async () => {
        const response = await fetch(sound.src);
        if (!response.ok) throw new Error("Sound could not be loaded");
        const decoded = await context.decodeAudioData(await response.arrayBuffer());
        // MP3 decoder padding must never become part of the loop clock.
        const start = Math.round((sound.lead || 0) * decoded.sampleRate);
        const length = Math.min(decoded.length - start, Math.round(sound.seconds * decoded.sampleRate));
        const buffer = context.createBuffer(decoded.numberOfChannels, length, decoded.sampleRate);
        for (let c = 0; c < decoded.numberOfChannels; c++) {
          const channel = buffer.getChannelData(c);
          channel.set(decoded.getChannelData(c).subarray(start, start + length));
          // Circular handles contain the next samples. Blend out decoder differences.
          const samples = decoded.getChannelData(c);
          if (start && samples.length >= start + length + 128) {
            for (let i = 0; i < 128; i++) channel[i] += (samples[start + length + i] - channel[i]) * (1 - i / 128);
            continue;
          }
          const last = channel[length - 1];
          for (let i = 0; i < 128; i++) channel[i] = last * (1 - i / 128) + channel[i] * i / 128;
        }
        return balanceBuffer(buffer);
      })() : Promise.resolve(noiseBuffer(sound.key));
      // Avoid retaining every decoded song on phones. Playing sources own their buffers.
      if (sound.music) for (const item of catalog) if (item.music) buffers.delete(item.key);
      buffers.set(sound.key, promise);
      promise.catch(() => { if (buffers.get(sound.key) === promise) buffers.delete(sound.key); });
    }
    return buffers.get(sound.key);
  }
  function addVoice(buffer, layer, level) {
    const source = context.createBufferSource();
    const gain = context.createGain();
    source.buffer = buffer;
    source.loop = true;
    source.loopEnd = buffer.duration;
    // Keep level automation separate from the entrance/exit envelope. Cancelling
    // a new rain ramp at t=0 could expose the GainNode default of unity.
    const rainTrim = layer === "rain" ? context.createGain() : null;
    if (rainTrim) {
      rainTrim.gain.value = level;
      source.connect(rainTrim);
      rainTrim.connect(gain);
    } else {
      source.connect(gain);
    }
    gain.gain.value = 0;
    const now = context.currentTime;
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(1, now + 0.9);
    gain.connect(master);
    source.start();
    voices.push({ source, gain, rainTrim, level });
  }
  let soundtrackPlaying = false;
  function scheduleVolume(transition = false) {
    if (usingNative) {
      nativeMix.update(mixLevels()).catch(() => {});
      return;
    }
    if (!master || !context) return;
    const now = context.currentTime;
    const level = soundtrackPlaying ? 0 : preferences.volume / 100;
    const current = master.gain.value;
    master.gain.cancelScheduledValues(now);
    // Recompute from wall time so volume changes cannot cancel the sleep fade.
    const secondsLeft = deadline ? Math.max(0, (deadline - Date.now()) / 1000) : Infinity;
    const fade = transition ? Math.min(0.9, secondsLeft) : 0;
    const target = level * Math.min(1, (secondsLeft - fade) / 10);
    master.gain.setValueAtTime(fade ? current : target, now);
    if (fade) master.gain.linearRampToValueAtTime(target, now + fade);
    if (deadline) {
      if (secondsLeft > 10 + fade) master.gain.setValueAtTime(level, now + secondsLeft - 10);
      master.gain.linearRampToValueAtTime(0, now + secondsLeft);
    }
    for (const voice of voices) {
      if (!voice.rainTrim || voice.level === preferences.rain / 100) continue;
      voice.level = preferences.rain / 100;
      voice.rainTrim.gain.setTargetAtTime(voice.level, now, 0.1);
    }
  }
  function resetTimer() {
    deadline = playing && preferences.minutes ? Date.now() + preferences.minutes * 60000 : 0;
    scheduleVolume();
    syncControls();
  }
  function resumeLinkedContext() {
    if (!linkedAudio || !canPlay() || usingNative || !context || context.state === "running") return;
    if (context.state === "closed") {
      pause("Audio interrupted · press Play to resume");
      return;
    }
    // A hidden web view may defer resume until it returns to the foreground.
    // Keep the looping sources intact instead of turning off the user's mix.
    context.resume().catch(() => {});
  }
  async function startWebMix(token, sound) {
    if (!context || context.state === "closed") {
      const Constructor = window.AudioContext || window.webkitAudioContext;
      context = getContext?.() || (Constructor ? new Constructor() : null);
      if (!context) throw new Error("Audio is unavailable");
      master = context.createGain();
      master.connect(context.destination);
      context.addEventListener("statechange", () => {
        if (usingNative || !active() || context.state === "running") return;
        if (linkedAudio) resumeLinkedContext();
        else if (playing) pause("Audio interrupted · press Play to resume");
      });
    }
    await context.resume();
    if (token !== request) return;
    const [primary, rain] = await Promise.all([
      bufferFor(sound), sound.music ? bufferFor(catalog[0]) : Promise.resolve(null),
    ]);
    if (token !== request) return;
    if (!canPlay() || (context.state !== "running" && !linkedAudio)) throw new Error("Audio interrupted");
    addVoice(primary, "primary", 1);
    if (rain) addVoice(rain, "rain", preferences.rain / 100);
    resumeLinkedContext();
  }
  async function play(keepTimer = false) {
    if (!canPlay()) return;
    const previousDeadline = keepTimer ? deadline : 0;
    const token = ++request;
    clearVoices();
    playing = false;
    loading = true;
    publish();
    try {
      const sound = selected();
      const mixer = linkedAudio && narrationMixer();
      if (mixer) {
        usingNative = true;
        try {
          await mixer.start({ sound: sound.nativeKey || sound.key, music: !!sound.music, ...mixLevels() });
        } catch {
          if (token !== request) return;
          // Older app bundles may lack a newly added soundscape.
          usingNative = false;
        }
      }
      if (!usingNative && token === request) await startWebMix(token, sound);
      if (token !== request) return;
      playing = true;
      loading = false;
      if (previousDeadline) { deadline = previousDeadline; scheduleVolume(); }
      else resetTimer();
      clearInterval(ticker);
      ticker = setInterval(() => {
        if (deadline && Date.now() >= deadline) pause("Sleep timer finished");
        else syncControls();
      }, 1000);
      publish();
    } catch {
      if (token === request) pause("Unable to play this sound · try again");
    }
  }
  document.addEventListener("click", event => {
    if (event.target.closest?.("[data-ambient-play]")) { if (active()) pause(); else play(); }
    if (event.target.closest?.("[data-ambient-quick-pause]")) pause();
  });
  function choose(key) {
    if (preferences.sound === key || !catalog.some(s => s.key === key)) return;
    preferences.sound = key;
    save();
    if (active()) play(true); else syncControls();
  }
  document.addEventListener("change", event => {
    if (event.target.matches?.("[data-ambient-sound]")) choose(event.target.value);
    if (event.target.matches?.("[data-ambient-timer]")) {
      const value = Number(event.target.value);
      preferences.minutes = [0, 15, 30, 60].includes(value) ? value : 0;
      save();
      resetTimer();
    }
  });
  document.addEventListener("input", event => {
    for (const kind of ["volume", "rain"]) if (event.target.matches?.(`[data-ambient-${kind}]`)) {
      preferences[kind] = percent(event.target.value, preferences[kind]);
      save();
      scheduleVolume();
      syncControls();
    }
  });
  document.addEventListener("visibilitychange", () => {
    if (!active()) return;
    if (deadline && Date.now() >= deadline) pause("Sleep timer finished");
    else if (document.hidden && !linkedAudio) pause("Paused while away · press Play to resume");
    else if (!document.hidden) resumeLinkedContext();
  });
  window.addEventListener("pagehide", () => { if (active()) pause(); });
  function narrationControls(soundChoice) {
    return `<label><input type="checkbox" data-link-ambient> Background sounds</label>
      <span id="audioSoundtrackNote" hidden>This recording includes music.</span>
      <section data-soundscape-panel hidden>
        ${soundChoice}
        <label>Volume <input type="range" min="0" max="100" step="5" data-ambient-volume aria-label="Background volume"><output data-ambient-volume-output></output></label>
        <label data-ambient-rain-group>Rain <input type="range" min="0" max="100" step="5" data-ambient-rain aria-label="Rain mix"><output data-ambient-rain-output></output></label>
        <span data-ambient-status role="status"></span>
        <small data-ambient-credit>${selected().credit}</small>
      </section>`;
  }

  function bindNarration(panel, audio) {
    const link = panel.querySelector("[data-link-ambient]");
    const options = panel.querySelector("[data-soundscape-panel]");
    const note = panel.querySelector("#audioSoundtrackNote");
    let enabled = preferences.narration;
    link.checked = enabled;
    options.hidden = !link.checked;
    let owned = false;
    function refresh() {
      if (owned && !active()) {
        // A sleep timer, interruption or independent Pause must win over auto-advance.
        owned = false;
        enabled = link.checked = false;
        options.hidden = true;
      }
    }
    function stop() {
      if (!owned) return;
      owned = false;
      pause();
    }
    // Mute independent ambience only while the built-in soundtrack is playing.
    function syncSoundtrack() {
      const muted = link.disabled && !audio.paused && !audio.ended;
      if (soundtrackPlaying === muted) return;
      soundtrackPlaying = muted;
      scheduleVolume(true);
    }
    function setSoundtrack(included) {
      link.disabled = included;
      link.checked = !included && enabled;
      options.hidden = !link.checked;
      note.hidden = !included;
      if (included) link.setAttribute("aria-describedby", note.id);
      else link.removeAttribute("aria-describedby");
      if (included) stop();
      syncSoundtrack();
    }
    function start() {
      if (link.disabled || !link.checked || (document.hidden && audio.paused)) return;
      if (active()) {
        if (owned) resumeLinkedContext();
        return;
      }
      owned = true;
      linkedAudio = audio;
      play();
    }
    link.onchange = () => {
      if (link.disabled) return;
      enabled = preferences.narration = link.checked;
      save();
      options.hidden = !link.checked;
      if (!link.checked) stop();
      else if (!audio.paused) start();
      refresh();
    };
    // Unlock Web Audio in the same gesture as the narrator, including on iOS.
    function prime() {
      if (audio.paused && !narrationMixer()) start();
    }
    panel.querySelectorAll("[data-play], [data-mini-play]").forEach(button => button.addEventListener("click", prime, true));
    function paused() {
      if (audio.paused && !(audio.ended && panel.querySelector("[data-next]").checked && panel.dataset.hasNext)) stop();
    }
    for (const event of ["play", "pause", "ended"]) audio.addEventListener(event, syncSoundtrack);
    audio.addEventListener("playing", start);
    audio.addEventListener("pause", paused);
    audio.addEventListener("error", stop);
    document.addEventListener("bsb-ambient-change", refresh);
    syncControls();
    refresh();
    return {
      stop,
      setSoundtrack,
      dispose() {
        for (const event of ["play", "pause", "ended"]) audio.removeEventListener(event, syncSoundtrack);
        if (soundtrackPlaying) {
          soundtrackPlaying = false;
          scheduleVolume(true);
        }
        document.removeEventListener("bsb-ambient-change", refresh);
        audio.removeEventListener("playing", start);
        audio.removeEventListener("pause", paused);
        audio.removeEventListener("error", stop);
        stop();
      },
    };
  }
  window.bsbAmbient = Object.freeze({
    narrationControls, bindNarration,
    catalog, preferences, selected, active, play, pause, syncControls,
    configure(options) { getContext = options.getContext; },
  });
})();
