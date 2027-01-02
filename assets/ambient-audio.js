/* Ambient playback starts with a user action and survives Scripture rerenders. */
(() => {
  "use strict";
  const catalog = [
    { key: "rain", name: "Gentle rain", src: "./assets/audio/ambient/rain.mp3", seconds: 23, credit: "Rain recording by Ylmir · CC0" },
    { key: "thunderstorm", name: "Thunderstorm", src: "./assets/audio/ambient/thunderstorm.mp3", seconds: 56, lead: 0.25, mixRain: true, credit: "Loud Rolling Thunder With Gentle Rainfall by haruudu · Pixabay" },
    { key: "ocean", name: "Ocean waves", src: "./assets/audio/ambient/ocean.mp3", seconds: 56, credit: "Ocean recording by SamsterBirdies · CC0" },
    { key: "brown", name: "Brown noise", credit: "A deep, soft noise generated on your device" },
    { key: "pink", name: "Pink noise", credit: "A balanced noise generated on your device" },
    { key: "white", name: "White noise", credit: "A brighter noise generated on your device" },
    { key: "still-waters", name: "Still Waters", src: "./assets/audio/ambient/still-waters.mp3", seconds: 64, music: true, credit: "Original soundscape for Big Screen Bible" },
    { key: "first-light", name: "First Light", src: "./assets/audio/ambient/first-light.mp3", seconds: 64, music: true, credit: "Original soundscape for Big Screen Bible" },
    { key: "evening-stars", name: "Evening Stars", src: "./assets/audio/ambient/evening-stars.mp3", seconds: 64, music: true, credit: "Original soundscape for Big Screen Bible" },
    { key: "piano", name: "Peaceful Piano", nativeKey: "peaceful-piano-leberch", src: "./assets/audio/ambient/peaceful-piano-leberch.mp3", seconds: 128, lead: 0.25, music: true, credit: "Peaceful Piano by leberch · Pixabay" },
    { key: "grace", group: "Hymns", name: "Amazing Grace · Piano", nativeKey: "amazing-grace-quendel", src: "./assets/audio/ambient/amazing-grace-quendel.mp3", seconds: 120, lead: 0.25, music: true, credit: "Amazing Grace · Piano arrangement by GregorQuendel · Pixabay" },
    { key: "lofi-cafe", group: "Lo-Fi", name: "Café · Lo-fi", src: "./assets/audio/ambient/lofi-cafe.mp3", seconds: 88.025, lead: 0.25, music: true, credit: "Lofi Restaurant by alex-morgan · Pixabay" },
    { key: "lofi-daybreak", group: "Lo-Fi", name: "Daybreak · Lo-fi", src: "./assets/audio/ambient/lofi-daybreak.mp3", seconds: 108, lead: 0.25, music: true, credit: "Lofi Background by BLESKSOUND · Pixabay" },
    { key: "lofi-unwind", group: "Lo-Fi", name: "Unwind · Lo-fi", src: "./assets/audio/ambient/lofi-unwind.mp3", seconds: 87.697, lead: 0.25, music: true, credit: "Lofi Relaxing by VelarioMusic · Pixabay" },
    { key: "lofi-glow", group: "Lo-Fi", name: "Glow · Lo-fi", src: "./assets/audio/ambient/lofi-glow.mp3", seconds: 101.829, lead: 0.25, music: true, credit: "Beautiful Lofi by ZephiraMusic · Pixabay" },
    { key: "lofi-focus", group: "Lo-Fi", name: "Focus · Lo-fi", src: "./assets/audio/ambient/lofi-focus.mp3", seconds: 86.155, lead: 0.25, music: true, credit: "Lofi Focus by ZephiraMusic · Pixabay" },
    { key: "rising-hope", name: "Rising Hope", src: "./assets/audio/ambient/rising-hope.mp3", seconds: 124, lead: 0.25, music: true, credit: "Inspiring Cinematic Music by Tunetank · Pixabay" },
    { key: "the-ascent", name: "The Ascent", src: "./assets/audio/ambient/the-ascent.mp3", seconds: 153, lead: 0.25, music: true, credit: "Dramatic - Dramatic Music by The_Mountain · Pixabay" },
    { key: "day-of-awe", name: "Day of Awe", src: "./assets/audio/ambient/day-of-awe.mp3", seconds: 140, lead: 0.25, music: true, credit: "Dramatic by NastelBom · Pixabay" },
    { key: "sweet-by-and-by", group: "Hymns", name: "In the Sweet By and By", src: "./assets/audio/ambient/sweet-by-and-by.mp3", seconds: 99, lead: 0.25, music: true, credit: "In the Sweet By and By (Acoustic Hymn) by JesseQuinn · Pixabay" },
    { key: "jesus-paid-it-all", group: "Hymns", name: "Jesus Paid It All", src: "./assets/audio/ambient/jesus-paid-it-all.mp3", seconds: 208, lead: 0.25, music: true, credit: "Jesus Paid It All by Overbrook · Pixabay" },
    { key: "garden-birdsong", name: "Garden Birdsong", src: "./assets/audio/ambient/garden-birdsong.mp3", seconds: 160, lead: 0.25, credit: "Garden birdsong with Curlew by freesound_community · Pixabay" },
    { key: "night-crickets", name: "Night Crickets", src: "./assets/audio/ambient/night-crickets.mp3", seconds: 174, lead: 0.25, credit: "Night Ambience by freesound_community · Pixabay" },
  ];
  // iOS build 24 calls the optional rain layer "music" in its bridge and offline metadata.
  const canMixRain = sound => !!(sound.music || sound.mixRain);
  const storageKey = "bsb_ambient_preferences_v1";
  const percent = (v, fallback) => Number.isFinite(Number(v)) ? Math.max(0, Math.min(100, Number(v))) : fallback;
  let stored = {};
  try { stored = JSON.parse(localStorage.getItem(storageKey) || "{}") || {}; } catch { /* Use defaults. */ }
  const defaults = { voice: 100, volume: 50, rain: 15 };
  const channels = Object.keys(defaults);
  const preferences = {
    voice: percent(stored.voice ?? 100, 100),
    muted: Object.fromEntries(channels.map(key => [key, stored.muted?.[key] === true])),
    sound: catalog.some(s => s.key === stored.sound) ? stored.sound : "piano",
    volume: percent(stored.volume ?? defaults.volume, defaults.volume),
    rain: percent(stored.rain ?? 15, 15),
    narration: stored.narration !== false,
    minutes: [0, 15, 30, 60].includes(stored.minutes) ? stored.minutes : 0,
  };
  let context = null, getContext = null, master = null;
  let quietPlayback = false, setQuietWebPlayback;
  let playing = false, loading = false, request = 0, deadline = 0, ticker = 0;
  let message = "Ready when you are";
  let linkedAudio = null, nativeMix = null, usingNative = false;
  const canPlay = () => !document.hidden || (linkedAudio && !linkedAudio.paused && !linkedAudio.ended);
  // The narration mixer has a separate mute switch. Explicit Quiet Time
  // playback uses the displayed slider without changing that saved mute.
  const levelFor = key => preferences.muted[key] && !(quietPlayback && key === "volume") ? 0 : preferences[key] / 100;
  // Preserve the old default rain balance (30% x 15%) without coupling the sliders.
  const rainGain = () => levelFor("rain") * 0.3;
  const mixLevels = () => ({ volume: soundtrackPlaying ? 0 : levelFor("volume"), rain: soundtrackPlaying ? 0 : levelFor("rain"), independent: true, deadline, sleepDeadline });
  let syncVoice, sleepGain = 1, sleepDeadline = 0, narrationTimer = false;
  // Earlier TestFlight builds only know the original bundled recordings.
  // Never wait for a rejected bridge call before unlocking Web Audio on a tap.
  let bundled = new Set(["rain", "ocean", "still-waters", "first-light", "evening-stars",
    "peaceful-piano-leberch", "amazing-grace-quendel", "lofi-cafe", "lofi-daybreak",
    "lofi-unwind", "lofi-glow", "lofi-focus"]);
  // Updated by version:app. A site release alone doesn't invalidate recordings.
  const hashes = {
    "rain": "336cdb947aa7e47023734d377e80920c8ad4676138b7f3b19a695b7deb91c343",
    "thunderstorm": "073b4158deb61445b54af2d41dd59c950fc8ae10a3980651e457dc41f507c1a5",
    "ocean": "a4a2cd69ac478bbb1a825c17c19f2b6395934674d2c02d7d926cc636ccd91555",
    "still-waters": "5a625cba7be9ade5a839406128c15813733025e7f410f24397cadbe585c75040",
    "first-light": "b87c51bdd10a47836f2602184dd7bb53c34d1a1db30a7fc9e6facb884d0613b1",
    "evening-stars": "02dd830ce419c84739cc20c73ee0d755713d279055222c7f64dd65d6aa35b94b",
    "peaceful-piano-leberch": "244f5e41d720f5129e18446eeef586ec9ccde9990cedfaa43470873169ea43ae",
    "amazing-grace-quendel": "ab1d0c9a4a3e13a214060f7203b5b705f02631b4dad3215b1484bf84183f2b16",
    "lofi-cafe": "05dceea0b7c231377b8deb7f5ffec8c33e70799f4b2a9f8f16227e188d1a5cbf",
    "lofi-daybreak": "67588a664b1a17031557db5bae07b058fe8c8fb0dc495d71b015a3be41bb6e11",
    "lofi-unwind": "1f5720cc3d7359c8ae357ac06a36d5a99d80becca9a6f18bbb67020343fb764c",
    "lofi-glow": "6cca4c8b2280963defa72020fcf63ca342b7820c0bab49f897e0ea291223ec3a",
    "lofi-focus": "8ee900fe61af34ca1ca73d0c983fb381e45797a867b922c990d317108962792e",
    "rising-hope": "210485458bb30ede2263e2aa5104f962f18c9169247aba0c293491b11d226b98",
    "the-ascent": "59f2f93beca5580de48596b11a52a843b4bbd91e5e10af69eacb7dde655db0dd",
    "day-of-awe": "71f6f4265706a1483b2b04cb65371f5a70d8a2c69420e23e86cd4e88a8fb3da1",
    "sweet-by-and-by": "64bdc81ba681dbfa26c7a8405eeedcb9f48675e6b55a8ebe1a40bd7aad90f641",
    "jesus-paid-it-all": "f80a3cff085b0cddf8315cfade5081024df91092c001d7cdacb50d67eb2c792b",
    "garden-birdsong": "3a5100b25a04b5d5fca507d11f91ec1983901b2e58a3dbd7f2743c3ec4daafe2",
    "night-crickets": "28cb709ed1489e4a0e03f5f12d1e55ab347046c6fb260bb0261669b45510b729"
  };
  const soundKey = sound => sound.nativeKey || sound.key;
  const localReader = () => window.location?.pathname === "/offline.html" || window.location?.protocol === "capacitor:";
  let inventory = null, inventoryReady;
  const fetching = new Map();
  let downloadNote = "";
  function applyInventory(data) {
    if (Array.isArray(data.keys)) bundled = new Set(data.keys);
    if (!data.hashes || !Array.isArray(data.downloads)) return;
    inventory = data;
    // A smaller app bundle may know about more recordings than are installed.
    // Keep the catalog array stable for open pickers. Removing a download offline
    // must also remove its option and leave a usable default.
    if (localReader()) {
      const available = catalog.filter(s => supportsNative(s) && (!s.offlineOnly || cached(s.key)));
      if (!available.some(s => s.key === preferences.sound) && active()) pause();
      catalog.splice(0, catalog.length, ...available);
      for (const row of data.downloads) {
        if (catalog.some(s => soundKey(s) === row.key)) continue;
        catalog.push({ key: row.key, name: row.name || row.key, music: !!row.music, mixRain: !!row.mixRain,
          src: "./assets/audio/ambient/" + row.key + ".mp3", credit: row.credit || "", offlineOnly: true });
      }
      if (!selected()) preferences.sound = catalog.some(s => s.key === "piano") ? "piano" : "rain";
      document.querySelectorAll("[data-ambient-sound]").forEach(select => {
        for (const option of [...select.options]) {
          if (!catalog.some(s => s.key === option.value)) option.remove();
        }
        for (const sound of catalog.filter(s => s.offlineOnly)) {
          if ([...select.options].some(option => option.value === sound.key)) continue;
          const option = new Option(sound.name, sound.key);
          option.dataset.choiceLabel = sound.name;
          option.dataset.choiceGroup = "Downloads";
          select.append(option);
        }
      });
      syncControls();
    }
    renderDownloads();
  }
  function cached(key) { return inventory?.downloads.find(row => row.key === key); }
  function needsDownload(sound) {
    const key = soundKey(sound);
    return !!(inventory && sound.src && hashes[key] && !localReader()
      && inventory.hashes[key] !== hashes[key] && cached(key)?.hash !== hashes[key]);
  }
  function download(sound) {
    const key = soundKey(sound);
    if (fetching.has(key)) return fetching.get(key);
    downloadNote = "";
    const pending = nativeMix.downloadSound({
      sound: key, hash: hashes[key], duration: Math.round(sound.seconds * 1000),
      lead: Math.round((sound.lead || 0) * 1000), name: sound.name, credit: sound.credit,
      isMusic: !!sound.music, mixRain: canMixRain(sound), music: canMixRain(sound),
    }).then(applyInventory).catch(() => {
      downloadNote = cached(key) || bundled.has(key)
        ? "Update failed. Using the previous recording." : "Download failed. Check your connection and retry.";
    }).finally(() => { fetching.delete(key); renderDownloads(); });
    fetching.set(key, pending);
    renderDownloads();
    return pending;
  }
  function downloadsMarkup(compact = false) {
    const summary = compact ? `<summary aria-label="Manage Downloads" title="Manage Downloads">
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M12 3v12m-5-5 5 5 5-5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/>
      </svg>
    </summary><b>Manage Downloads</b>` : "<summary>Manage Downloads</summary>";
    return `<details class="sound-downloads" hidden>${summary}<div data-sound-downloads></div></details>`;
  }
  function renderDownloads() {
    if (!inventory) return;
    const rows = inventory.downloads;
    const mb = bytes => (bytes / 1000000).toFixed(1) + " MB";
    const sound = selected();
    const signature = JSON.stringify([sound.key, rows, [...fetching.keys()], downloadNote]);
    document.querySelectorAll("[data-sound-downloads]").forEach(box => {
      if (box.dataset.signature === signature) return;
      box.dataset.signature = signature;
      box.parentElement.hidden = false;
      box.replaceChildren();
      function row(label, action, handler) {
        const line = document.createElement("div");
        const text = document.createElement("span");
        text.textContent = label;
        line.append(text);
        if (action) {
          const button = document.createElement("button");
          button.type = "button";
          button.textContent = action;
          button.setAttribute("aria-label", action + " " + label);
          button.onclick = handler;
          line.append(button);
        }
        box.append(line);
      }
      if (localReader()) row("Go online to download more sounds.");
      row(mb(rows.reduce((n, r) => n + r.bytes, 0)) + " downloaded. Built-in sounds stay on this device.");
      for (const key of fetching.keys()) row("Downloading " + (catalog.find(s => soundKey(s) === key)?.name || key) + "…");
      if (downloadNote) row(downloadNote);
      if (needsDownload(sound) && !fetching.has(soundKey(sound))) {
        row(sound.name, cached(soundKey(sound)) ? "Update" : "Download", () => download(sound));
      }
      const remove = async key => {
        if (!key && !window.confirm("Remove all downloaded soundscapes? Built-in sounds will remain.")) return;
        downloadNote = "";
        try {
          if (selected().offlineOnly && (!key || key === selected().key) && active()) pause();
          applyInventory(await nativeMix.removeSound(key ? { sound: key } : { all: true }));
        } catch { downloadNote = "Unable to remove downloads. Please retry."; renderDownloads(); }
      };
      for (const item of rows) {
        const title = catalog.find(s => soundKey(s) === item.key)?.name || item.name || item.key;
        row(title + " · " + mb(item.bytes), "Remove", () => remove(item.key));
      }
      if (rows.length) row("All downloads", "Clear", () => remove());
    });
  }
  function supportsNative(sound) {
    return !sound.src || bundled.has(soundKey(sound)) || !!cached(soundKey(sound));
  }
  function narrationMixer() {
    const cap = window.Capacitor;
    if (!nativeMix && cap?.getPlatform?.() === "ios" && cap.isPluginAvailable?.("BSBNarrationMix")) {
      nativeMix = cap.Plugins?.BSBNarrationMix || cap.registerPlugin?.("BSBNarrationMix");
      inventoryReady = nativeMix?.availableSounds?.().then(applyInventory)
        .catch(() => { /* Pre-inventory build. */ });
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
    renderDownloads();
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
      const action = loading ? "Cancel" : active() ? "Pause" : "Play";
      if (button.hasAttribute?.("data-quiet-play")) {
        if (button.dataset.action !== action) {
          button.dataset.action = action;
          button.dispatchEvent(new Event("quiet-playback"));
        }
        button.title = `${action} ${selected().name}`;
        button.nextElementSibling.querySelector("span").textContent = selected().name;
      } else button.textContent = action;
      button.setAttribute("aria-label", `${action} ambient sounds`);
      button.setAttribute("aria-pressed", String(active()));
    });
    const remaining = deadline ? Math.max(0, Math.ceil((deadline - Date.now()) / 60000)) : 0;
    const status = loading ? "Loading sound…" : playing
      ? `Playing ${selected().name}${deadline ? ` · ${remaining} min left` : ""}` : message;
    document.querySelectorAll("[data-quiet-status]").forEach(node => {
      const notice = !active() && !["Ready when you are", "Paused", "Quiet time ended"].includes(message) ? status : "";
      if (node.textContent !== notice) node.textContent = notice;
    });
    document.querySelectorAll("[data-ambient-status]").forEach(node => {
      if (node.textContent !== status) node.textContent = status;
      // The picker already names the active sound. Keep loading and error messages visible.
      if (node.closest?.("[data-soundscape-panel]")) node.hidden = playing && !deadline;
    });
    document.querySelectorAll("[data-ambient-now]").forEach(node => {
      node.textContent = active() ? selected().name : "";
      node.hidden = !active();
    });
    document.querySelectorAll("[data-ambient-quick-pause]").forEach(node => { node.hidden = !active(); });
    document.querySelectorAll("[data-ambient-rain-group]").forEach(node => { node.hidden = !canMixRain(selected()); });
    document.querySelectorAll("[data-ambient-credit]").forEach(node => { node.textContent = selected().credit; });
    syncVoice?.();
    document.querySelectorAll("[data-mix-background]").forEach(node => {
      node.textContent = selected().music ? "Music" : "Sound";
    });
    for (const kind of channels) {
      document.querySelectorAll(`[data-mix-mute="${kind}"]`).forEach(button => {
        const muted = preferences.muted[kind];
        button.setAttribute("aria-pressed", String(muted));
        const name = kind === "voice" ? "recording" : kind === "rain" ? "rain" : selected().music ? "music" : "sound";
        button.title = (muted ? "Unmute " : "Mute ") + name;
        button.setAttribute("aria-label", button.title);
      });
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
      nativeMix.stop({ fadeSeconds: fade }).catch(() => {});
    }
    const now = context?.currentTime || 0;
    for (const voice of voices.splice(0)) {
      const level = voice.gain.gain.value;
      voice.gain.gain.cancelScheduledValues(now);
      voice.gain.gain.setValueAtTime(level, now);
      voice.gain.gain.linearRampToValueAtTime(0, now + fade);
      voice.source.stop(now + fade);
      voice.source.onended = () => { voice.source.disconnect(); voice.gain.disconnect(); voice.trim.disconnect(); };
    }
  }
  function pause(reason = "Paused", fade) {
    request++;
    linkedAudio = null;
    if (quietPlayback) setQuietWebPlayback?.(false);
    quietPlayback = false;
    playing = false;
    loading = false;
    deadline = 0;
    clearInterval(ticker);
    ticker = 0;
    clearVoices(fade);
    message = reason;
    publish();
  }
  function noiseBuffer(kind, decoder) {
    const buffer = decoder.createBuffer(1, Math.round(decoder.sampleRate * 12), decoder.sampleRate);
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
  async function bufferFor(sound, decoder = context) {
    if (!buffers.has(sound.key)) {
      const promise = sound.src ? (async () => {
        const response = await fetch(sound.src);
        if (!response.ok) throw new Error("Sound could not be loaded");
        const decoded = await decoder.decodeAudioData(await response.arrayBuffer());
        // MP3 decoder padding must never become part of the loop clock.
        const start = Math.round((sound.lead || 0) * decoded.sampleRate);
        const length = Math.min(decoded.length - start, Math.round(sound.seconds * decoded.sampleRate));
        const buffer = decoder.createBuffer(decoded.numberOfChannels, length, decoded.sampleRate);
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
      })() : Promise.resolve(noiseBuffer(sound.key, decoder));
      // Avoid retaining every decoded song on phones. Playing sources own their buffers.
      if (sound.lead || sound.music) for (const item of catalog) if (item.lead || item.music) buffers.delete(item.key);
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
    const trim = context.createGain();
    trim.gain.value = level;
    source.connect(trim);
    trim.connect(gain);
    gain.gain.value = 0;
    const now = context.currentTime;
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(1, now + 0.9);
    gain.connect(master);
    source.start();
    voices.push({ source, gain, trim, level, layer });
  }
  let soundtrackPlaying = false;
  function scheduleVolume(transition = false) {
    if (usingNative) {
      nativeMix.update(mixLevels()).catch(() => {});
      return;
    }
    if (!master || !context) return;
    const now = context.currentTime;
    const level = soundtrackPlaying ? 0 : linkedAudio ? sleepGain : 1;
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
      const next = voice.layer === "rain" ? rainGain() : levelFor("volume");
      if (voice.level === next) continue;
      voice.level = next;
      voice.trim.gain.setTargetAtTime(next, now, 0.035);
    }
  }
  function resetTimer() {
    deadline = playing && !(linkedAudio && narrationTimer) && preferences.minutes ? Date.now() + preferences.minutes * 60000 : 0;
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
  async function prepareQuiet() {
    if (active() || !canPlay()) return;
    try {
      if (inventoryReady && !inventory) await inventoryReady;
      const sound = selected();
      if (needsDownload(sound)) return await download(sound);
      if (nativeMix && supportsNative(sound)) return;
      if (buffers.has(sound.key) && (!canMixRain(sound) || buffers.has(catalog[0].key))) return;
      // Decode silently without opening a live audio session or resuming narration.
      const Decoder = window.OfflineAudioContext || window.webkitOfflineAudioContext;
      const decoder = context || new Decoder(1, 1, 44100);
      await Promise.all([bufferFor(sound, decoder), canMixRain(sound) && bufferFor(catalog[0], decoder)]);
    } catch {
      // Play retries failed loads and reports any persistent error.
    }
  }
  async function unlockWebMix() {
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
    if (context.state !== "running") await context.resume();
  }
  async function startWebMix(token, sound) {
    if (quietPlayback) setQuietWebPlayback?.(true);
    await unlockWebMix();
    if (token !== request) return;
    const [primary, rain] = await Promise.all([
      bufferFor(sound), canMixRain(sound) ? bufferFor(catalog[0]) : Promise.resolve(null),
    ]);
    if (token !== request) return;
    if (!canPlay() || (context.state !== "running" && !linkedAudio)) throw new Error("Audio interrupted");
    addVoice(primary, "primary", levelFor("volume"));
    if (rain) addVoice(rain, "rain", rainGain());
    resumeLinkedContext();
  }
  async function play(keepTimer = false, quiet = false) {
    if (!canPlay()) return;
    if (!keepTimer) quietPlayback = quiet;
    if (quietPlayback && !preferences.volume) return pause("Raise the ambient volume to play");
    const previousDeadline = keepTimer ? deadline : 0;
    const token = ++request;
    clearVoices();
    playing = false;
    loading = true;
    publish();
    try {
      if (inventoryReady && !inventory && nativeMix) await inventoryReady;
      if (token !== request) return;
      const sound = selected();
      if (needsDownload(sound)) await download(sound);
      if (token !== request) return;
      const mixer = (linkedAudio || quietPlayback || cached(soundKey(sound))) && supportsNative(sound) && narrationMixer();
      if (mixer) {
        if (quietPlayback) setQuietWebPlayback?.(false);
        usingNative = true;
        try {
          await mixer.start({ linked: Boolean(linkedAudio), sound: soundKey(sound), mixRain: canMixRain(sound), music: canMixRain(sound), ...mixLevels() });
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
        else if (deadline) syncControls();
      }, 1000);
      publish();
    } catch {
      if (token === request) pause("Unable to play this sound · try again");
    }
  }
  document.addEventListener("click", event => {
    const mute = event.target.closest?.("[data-mix-mute]")?.dataset.mixMute;
    if (channels.includes(mute) || event.target.closest?.("[data-mix-reset]")) {
      if (mute) preferences.muted[mute] = !preferences.muted[mute];
      else {
        Object.assign(preferences, defaults);
        for (const key of channels) preferences.muted[key] = false;
      }
      save();
      if (mute !== "voice") scheduleVolume();
      syncControls();
      return;
    }
    const playButton = event.target.closest?.("[data-ambient-play]");
    if (playButton) {
      if (active()) pause();
      else play(false, !!playButton.hasAttribute?.("data-quiet-play"));
    }
    if (event.target.closest?.("[data-ambient-quick-pause]")) pause();
  });
  function choose(key) {
    if (preferences.sound === key || !catalog.some(s => s.key === key)) return;
    preferences.sound = key;
    save();
    if (active()) play(true);
    else {
      syncControls();
      const sound = selected();
      inventoryReady?.then(() => {
        if (selected() === sound && needsDownload(sound)) download(sound);
      });
    }
  }
  document.addEventListener("change", event => {
    if (event.target.matches?.("[data-ambient-sound]")) {
      choose(event.target.value);
      if (event.target.closest?.(".rp-silence[open]")) prepareQuiet();
    }
    if (event.target.matches?.("[data-ambient-timer]")) {
      const value = Number(event.target.value);
      preferences.minutes = [0, 15, 30, 60].includes(value) ? value : 0;
      save();
      resetTimer();
    }
  });
  document.addEventListener("input", event => {
    for (const kind of channels) if (event.target.matches?.(`[data-ambient-${kind}]`)) {
      preferences[kind] = percent(event.target.value, preferences[kind]);
      preferences.muted[kind] = false;
      save();
      if (quietPlayback && kind === "volume" && !preferences.volume) return pause("Raise the ambient volume to play");
      if (kind !== "voice") scheduleVolume();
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
  function mixerRow(key, label) {
    return `<div class="audio-mix-row" ${key === "rain" ? "data-ambient-rain-group" : ""}>
      <button type="button" data-mix-mute="${key}" aria-label="Mute ${label}">
        <svg viewBox="0 0 24 24" width="18" height="18" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M3 9h4l5-4v14l-5-4H3z"/><path class="waves" d="M16 9q3 3 0 6m3-9q6 6 0 12"/><path class="silent" d="m16 10 5 5m0-5-5 5"/>
        </svg>
      </button>
      <label for="mix-${key}" ${key === "volume" ? "data-mix-background" : ""}>${label}</label>
      <input id="mix-${key}" type="range" min="0" max="100" step="5" data-ambient-${key}>
      <output for="mix-${key}" data-ambient-${key}-output></output>
    </div>`;
  }
  function narrationControls(soundChoice) {
    return `<section class="audio-background">
      <label><input type="checkbox" data-link-ambient> Background sounds</label>
      ${downloadsMarkup(true)}
      <span id="audioSoundtrackNote" hidden>Music is built into this recording. Narration adjusts both together.</span>
      <div data-soundscape-panel hidden>
        ${soundChoice}
        <span data-ambient-status role="status"></span>
      </div>
    </section>
    <details data-mixer class="audio-section"><summary>Audio mixer</summary>
      ${mixerRow("voice", "Narration")}
      <small data-device-volume hidden>Use your device volume for narration.</small>
      <div data-background-levels hidden>
        ${mixerRow("volume", "Music")}
        ${mixerRow("rain", "Rain")}
        <small data-ambient-credit>${selected().credit}</small>
      </div>
      <button type="button" data-mix-reset>Reset mix</button>
    </details>`;
  }

  function bindNarration(panel, audio, atBoundary = () => false) {
    const link = panel.querySelector("[data-link-ambient]");
    const options = panel.querySelector("[data-soundscape-panel]");
    const levels = panel.querySelector("[data-background-levels]");
    const note = panel.querySelector("#audioSoundtrackNote");
    // Some mobile browsers expose a read-only media level. Keep mute usable there.
    const voice = panel.querySelector("[data-ambient-voice]");
    const deviceNote = panel.querySelector("[data-device-volume]");
    try { audio.volume = 0.5; } catch { /* Device-controlled level. */ }
    const adjustable = audio.volume === 0.5;
    let voiceGain = 1;
    syncVoice = () => {
      const level = preferences.voice / 100 * voiceGain;
      if (adjustable && audio.volume !== level) audio.volume = level;
      const muted = preferences.muted.voice || (adjustable && !preferences.voice);
      if (audio.muted !== muted) audio.muted = muted;
      voice.disabled = !adjustable;
      voice.hidden = !adjustable;
      const output = panel.querySelector("[data-ambient-voice-output]");
      output.hidden = !adjustable;
      deviceNote.hidden = adjustable;
    };
    let enabled = preferences.narration;
    link.checked = enabled;
    options.hidden = levels.hidden = !link.checked;
    let owned = false;
    function refresh() {
      if (owned && !active()) {
        // A sleep timer, interruption or independent Pause must win over auto-advance.
        owned = false;
        enabled = link.checked = false;
        options.hidden = levels.hidden = true;
      }
    }
    function stop(fade) {
      if (!owned) return;
      owned = false;
      pause("Paused", fade);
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
      options.hidden = levels.hidden = !link.checked;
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
      options.hidden = levels.hidden = !link.checked;
      if (!link.checked) stop();
      else if (!audio.paused) start();
      refresh();
    };
    // Unlock Web Audio in the same gesture as the narrator, including on iOS.
    narrationMixer();
    function unlockFallback() {
      if (!link.disabled && link.checked && nativeMix && !supportsNative(selected())) {
        unlockWebMix().catch(() => { /* Retry when the narrator starts. */ });
      }
    }
    function prime() {
      if (!audio.paused) return;
      if (!nativeMix) start();
      else unlockFallback();
    }
    panel.querySelectorAll("[data-play], [data-mini-play]").forEach(button => button.addEventListener("click", prime, true));
    function paused() {
      if (audio.paused && !(audio.ended && panel.querySelector("[data-next]").checked && panel.dataset.hasNext)) stop(atBoundary() ? 3 : undefined);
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
      unlockFallback,
      setSoundtrack,
      sleepFade(voiceLevel, mixLevel, until, armed) {
        // The linked mix follows the Bible timer, including untimed book stops.
        // Leave independent ambience and the saved standalone duration intact.
        const timerChanged = narrationTimer !== armed;
        narrationTimer = armed;
        if (voiceGain !== voiceLevel) {
          voiceGain = voiceLevel;
          syncVoice?.();
        }
        const changed = Math.abs(sleepDeadline - until) > 500 || Boolean(until) !== Boolean(sleepDeadline);
        if (changed) sleepDeadline = until;
        const previous = sleepGain;
        sleepGain = mixLevel;
        if (owned && timerChanged) resetTimer();
        else if (owned && (usingNative ? changed : previous !== sleepGain)) scheduleVolume();
      },
      dispose() {
        narrationTimer = false;
        sleepGain = 1;
        sleepDeadline = 0;
        syncVoice = null;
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
    narrationControls, bindNarration, downloadsMarkup,
    catalog, preferences, selected, active, play, pause, prepareQuiet, syncControls, canMixRain,
    configure(options) {
      getContext = options.getContext;
      setQuietWebPlayback = options.setQuietWebPlayback;
      narrationMixer();
    },
  });
})();
