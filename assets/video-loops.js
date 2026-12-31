// Public selections sync via Bible settings. Device files and object URLs never enter state.
const videoLoops = (() => {
  const catalog = [
    ["northern-lights", "Northern Lights", 5509275],
    ["gentle-ocean", "Gentle Ocean", 6088484],
    ["heavenly-clouds", "Heavenly Clouds", 7768187],
    ["golden-particles", "Golden Particles", 10187588],
    ["peaceful-forest", "Peaceful Forest", 7975690],
    ["blue-waves", "Soft Blue Waves", 11228674],
  ].map(([id, name, bytes]) => ({ id, name, bytes, src: "./assets/loops/" + id + ".mp4" }));
  const builtin = id => catalog.find(item => item.id === id);
  const normalize = id => builtin(id)?.id || "";
  const size = bytes => (bytes / 1e6).toFixed(1) + " MB";
  const owner = () => "local:" + (state.authUser?.id || accountDataOwner() || guestDataOwner);
  const nativeFallback = () => window.bsbOffline?.active && !window.bsbOffline.browser;
  const preference = scope => "bsb-video-choice:" + scope;
  let library, playingBlob, objectUrl;
  let database;

  function openDatabase() {
    if (!database) database = new Promise((resolve, reject) => {
      const request = indexedDB.open("bsb-video-loops", 1);
      request.onupgradeneeded = () => {
        const files = request.result.createObjectStore("files", { keyPath: "id" });
        files.createIndex("scope", "scope");
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    return database;
  }

  async function transaction(mode, run) {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("files", mode);
      const requests = run(tx.objectStore("files"));
      tx.oncomplete = () => resolve(requests.map(request => request.result));
      tx.onabort = () => reject(tx.error);
    });
  }

  function current(lib) {
    return library === lib && lib.scope === owner();
  }

  // Read only this account's files and the shared public downloads, on demand.
  function prepare() {
    const scope = owner();
    if (library?.scope !== scope) library = undefined;
    if (library || state.mode !== "big" || state.presentationBackgroundMotion !== "video") return;
    const volume = Number(localStorage.getItem("bsb-video-volume:" + scope) ?? 25);
    const lib = library = {
      volume: Number.isInteger(volume) && volume >= 0 && volume <= 100 ? volume : 25,
      duck: localStorage.getItem("bsb-video-duck:" + scope) !== "off",
      scope, files: new Map(), active: localStorage.getItem(preference(scope)), busy: new Set(),
      ready: false, save: false, message: "", expanded: false, external: false,
    };
    transaction("readonly", store => [scope, "public"].map(key => store.index("scope").getAll(key)))
      .then(groups => {
        for (const entry of groups.flat()) lib.files.set(entry.id, entry);
      }).catch(() => {
        lib.unavailable = true;
        lib.message = "Storage unavailable. You can still play a temporary video.";
      }).finally(() => {
        if (!current(lib)) return;
        lib.ready = true;
        if (lib.active && !lib.files.has(lib.active)) {
          if (!lib.unavailable) localStorage.removeItem(preference(scope));
          lib.active = null;
          lib.message ||= "Saved video unavailable. Choose the file again.";
        }
        if (state.mode === "big" && state.presentationBackgroundMotion === "video") render();
      });
  }

  function selected() {
    return library?.active || state.presentationLoop || (state.presentationVideoUrl ? "" : catalog[0].id);
  }

  function source(enabled) {
    const id = selected();
    const ready = enabled && library?.ready;
    const blob = ready && library.files.get(id)?.blob;
    if (playingBlob !== blob) {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      playingBlob = blob;
      objectUrl = blob ? URL.createObjectURL(blob) : "";
    }
    if (!ready) return "";
    return objectUrl || (nativeFallback() ? "" : builtin(id)?.src || state.presentationVideoUrl);
  }

  function select(id) {
    const lib = library;
    lib.message = "";
    lib.active = id && !builtin(id) ? id : null;
    if (id !== "temporary") {
      if (lib.active) localStorage.setItem(preference(lib.scope), id);
      else localStorage.removeItem(preference(lib.scope));
    }
    if (!lib.active) {
      state.presentationLoop = normalize(id);
      localStorage.setItem("lw_presentation_loop", state.presentationLoop);
      scheduleCloudSync();
    }
    render();
  }

  function validate(blob) {
    return new Promise((resolve, reject) => {
      const video = document.createElement("video");
      const url = URL.createObjectURL(blob);
      const finish = ok => {
        clearTimeout(timer);
        video.onloadedmetadata = video.onerror = null;
        video.removeAttribute("src");
        video.load();
        URL.revokeObjectURL(url);
        if (ok) resolve();
        else reject(new Error("Choose a playable video. Try an H.264 MP4 file."));
      };
      const timer = setTimeout(() => finish(false), 15000);
      video.preload = "metadata";
      video.muted = video.playsInline = true;
      video.onloadedmetadata = () => finish(video.videoWidth > 0);
      video.onerror = () => finish(false);
      video.src = url;
    });
  }

  async function importFile(lib, file) {
    const save = lib.save;
    await validate(file);
    if (!current(lib)) return;
    let entry = { id: "temporary", scope: lib.scope, name: file.name, blob: file };
    if (save) {
      try {
        const saved = { ...entry, id: crypto.randomUUID(), blob: file.slice(0, file.size, file.type) };
        await transaction("readwrite", store => [store.put(saved)]);
        entry = saved;
      } catch {
        lib.save = false;
      }
    }
    if (!current(lib)) return;
    lib.files.set(entry.id, entry);
    select(entry.id);
    if (save && entry.id === "temporary") lib.message = "Couldn’t save a copy. Playing temporarily. Check available storage.";
  }

  async function download(lib, item) {
    try {
      const response = await fetch(item.src, { credentials: "omit" });
      if (!response.ok) throw Error();
      const blob = await response.blob();
      if (blob.size !== item.bytes) throw Error();
      await validate(blob);
      const entry = { id: item.id, scope: "public", name: item.name, blob };
      await transaction("readwrite", store => [store.put(entry)]);
      lib.files.set(item.id, entry);
      lib.message = item.name + " saved for offline playback.";
    } catch {
      throw Error("Download failed. Check your connection and available storage.");
    }
  }

  async function remove(lib, ids) {
    if (!ids.length || !confirm(ids.length === 1 ? "Remove “" + lib.files.get(ids[0]).name + "” from Big Screen Bible on this device? Your original file stays intact." : "Clear all built-in video downloads on this device? Personal videos will stay.")) return;
    if (ids.some(id => id !== "temporary")) {
      await transaction("readwrite", store => ids.map(id => store.delete(id)));
    }
    for (const id of ids) lib.files.delete(id);
    if (ids.includes(localStorage.getItem(preference(lib.scope)))) localStorage.removeItem(preference(lib.scope));
    if (current(lib) && ids.includes(lib.active)) select(localStorage.getItem(preference(lib.scope)) || state.presentationLoop);
    lib.message = "Removed from this device.";
  }

  async function run(lib, key, task) {
    if (!current(lib) || lib.busy.has(key)) return;
    lib.busy.add(key);
    lib.message = key === "file" ? "Checking video…" : "";
    render();
    try { await task(); }
    catch (error) { lib.message = error instanceof DOMException ? "Couldn’t update device storage." : error.message; }
    finally {
      lib.busy.delete(key);
      if (current(lib) && state.mode === "big" && state.presentationBackgroundMotion === "video") render();
    }
  }

  // Consent belongs to this playback only. Volume and ducking stay on this device.
  let mix;
  function audioMarkup(lib) {
    if (builtin(selected())) return "";
    return `<section class="loop-audio" aria-label="Video audio">
      <label class="loop-save"><input id="loopAudio" type="checkbox">Video audio</label>
      <label for="loopVolume">Video volume <output>${lib.volume}%</output></label>
      <input id="loopVolume" type="range" min="0" max="100" value="${lib.volume}">
      <label class="loop-save"><input id="loopDuck" type="checkbox" ${lib.duck ? "checked" : ""}>Lower volume during Audio Bible narration</label>
      <p class="setting-help" id="loopAudioStatus" role="status"></p>
    </section>`;
  }

  function attachAudio(video) {
    if (mix && mix.video !== video) {
      mix.video.muted = true;
      mix.source?.disconnect();
      mix.gain?.disconnect();
      mix = null;
    }
    if (!video || builtin(selected())) return;
    mix ||= { video, enabled: false, error: "" };
    syncAudio();
  }

  function syncAudio() {
    const checkbox = document.getElementById("loopAudio");
    if (checkbox) {
      checkbox.disabled = !mix || mix.linkBlocked || Boolean(mix.video.error);
      checkbox.checked = Boolean(mix?.enabled);
    }
    const status = document.getElementById("loopAudioStatus");
    if (!mix) {
      if (status) status.textContent = "Start video playback to enable audio.";
      return;
    }
    const { video, enabled, gain } = mix;
    const ambient = window.bsbAmbient?.active();
    const ducked = library.duck && document.querySelector("#audioBible.audio-playing");
    const volume = library.volume / 100 * (ducked ? 0.2 : 1);
    const muted = !enabled || ambient || !volume;
    // Set the level before unmuting, including when Ambient Sounds stop.
    if (gain) gain.gain.value = muted ? 0 : volume;
    else if (enabled) video.volume = volume;
    const unmuting = video.muted && !muted;
    video.muted = Boolean(muted);
    // WebKit can pause muted autoplay when the sound becomes audible.
    if (unmuting && video.isConnected) resumeVideo(video);
    if (status) status.textContent = mix.error || (!enabled ? "Starts muted each time you open a video."
      : ambient ? "Muted while Ambient Sounds are playing."
      : !volume ? "Muted at 0% volume."
      : ducked ? "Volume lowered during narration." : "Playing this video’s audio if available.");
  }

  function resumeVideo(video) {
    video.play().catch(error => {
      if (mix?.video !== video || !mix.enabled || video.error || error.name === "AbortError") return;
      muteAfterError(video, "Couldn’t start audio. Try again.");
      video.play().catch(() => {});
    });
  }

  function muteAfterError(video, message) {
    if (mix?.video !== video) return;
    mix.enabled = false;
    mix.error = message;
    syncAudio();
  }

  // Some mobile browsers ignore HTMLMediaElement.volume. Route through a gain
  // node only on those devices, and only in response to the audio gesture.
  function prepareVolume(channel) {
    const { video } = channel;
    if (channel.gain) return primeGameAudioPlayback();
    try {
      video.volume = 0.25;
      if (video.volume === 0.25) return;
    } catch { /* Fall through to Web Audio for read-only volume. */ }
    const context = primeGameAudioPlayback();
    const gain = context.createGain();
    gain.gain.value = 0;
    const source = context.createMediaElementSource(video);
    source.connect(gain);
    gain.connect(context.destination);
    Object.assign(channel, { source, gain });
    // Web Audio requires CORS for remote media. Keep ordinary muted playback
    // available even when the host won't authorize audio processing.
    if (new URL(video.src).origin !== location.origin && !video.src.startsWith("blob:")) {
      video.crossOrigin = "anonymous";
      video.load();
      resumeVideo(video);
    }
  }

  function restoreMutedLink(video) {
    if (mix?.video !== video || !video.crossOrigin) return false;
    mix.linkBlocked = true;
    muteAfterError(video, "This host doesn’t allow audio mixing. Choose a file from your device instead.");
    video.removeAttribute("crossorigin");
    video.load();
    video.play().catch(() => {});
    return true;
  }

  function bindAudio(panel, lib) {
    const checkbox = panel.querySelector("#loopAudio");
    if (!checkbox) return;
    checkbox.onchange = () => {
      if (!mix) return;
      const { video } = mix;
      mix.error = "";
      mix.enabled = checkbox.checked;
      if (mix.enabled) {
        try {
          prepareVolume(mix);
        } catch {
          muteAfterError(video, "Volume control unavailable. Try a local MP4 or another browser.");
          return;
        }
      }
      syncAudio();
    };
    const volume = panel.querySelector("#loopVolume");
    volume.oninput = () => {
      lib.volume = volume.valueAsNumber;
      panel.querySelector(".loop-audio output").textContent = lib.volume + "%";
      syncAudio();
      localStorage.setItem("bsb-video-volume:" + lib.scope, lib.volume);
    };
    panel.querySelector("#loopDuck").onchange = event => {
      lib.duck = event.target.checked;
      syncAudio();
      localStorage.setItem("bsb-video-duck:" + lib.scope, lib.duck ? "on" : "off");
    };
    syncAudio();
  }

  document.addEventListener("bsb-ambient-change", syncAudio);

  function markup(urlDraft) {
    const lib = library;
    if (!lib) return "";
    const files = [...lib.files.values()];
    const downloads = files.filter(file => file.scope === "public");
    const personal = files.filter(file => file.scope === lib.scope);
    const total = files.reduce((sum, file) => sum + (file.id === "temporary" ? 0 : file.blob.size), 0);
    const disabled = !lib.ready || lib.unavailable;
    const offlineHelp = nativeFallback()
      ? "Choose a video from this device. The app’s offline reader has separate storage."
      : window.bsbOffline && !window.bsbOffline.browser
        ? "Downloads work in this view. The app’s separate offline reader can’t access them."
        : "To reopen the site offline, also download or update Offline Bibles in Settings.";
    const row = file => `<div class="loop-row">
      <button type="button" data-loop="${file.id}" aria-pressed="${selected() === file.id}">${escapeHtml(file.name)}
        <small>${file.id === "temporary" ? "Temporary" : size(file.blob.size)}</small></button>
      <button type="button" data-remove-loop="${file.id}" aria-label="Remove ${escapeHtml(file.name)}">Remove</button></div>`;
    return `
      <section class="loop-builtins" ${nativeFallback() ? "hidden" : ""}>
      <strong>Built-in backgrounds</strong>
      <div class="loop-grid">${catalog.map(item => {
        const saved = lib.files.has(item.id);
        const busy = lib.busy.has(item.id);
        return `<div class="loop-card">
          <button type="button" data-loop="${item.id}" aria-pressed="${selected() === item.id}">
            <img src="./assets/loops/${item.id}.jpg" width="480" height="270" alt="">${item.name}
          </button>
          <button type="button" data-download-loop="${item.id}" ${disabled || busy || saved ? "disabled" : ""}
            aria-label="${saved ? "Saved" : "Download"} ${item.name} for offline playback">
            ${busy ? "Saving…" : saved ? "✓ Offline" : "↓ " + size(item.bytes)}
          </button></div>`;
      }).join("")}</div>
      <p class="setting-help">Select to play. Use ↓ to save for offline playback.</p>
      </section>
      <p class="setting-help" role="status">${escapeHtml(lib.message)}</p>
      <p class="setting-help">${offlineHelp}</p>
      <strong>Your videos</strong>
      ${personal.map(row).join("")}
      <input id="loopFile" type="file" accept="video/*" hidden>
      <label class="loop-save"><input id="saveLoop" type="checkbox" ${lib.save ? "checked" : ""} ${disabled ? "disabled" : ""}>Save on this device</label>
      <button type="button" class="ghost-btn" id="chooseLoop" ${!lib.ready || lib.busy.has("file") ? "disabled" : ""}>Choose video from device</button>
      <p class="setting-help">Your videos stay on this device. Choose Save before picking a file to keep a copy after closing the app.</p>
      <details id="loopStorage" ${lib.expanded ? "open" : ""}><summary>Video storage · ${size(total)}</summary>
        ${downloads.map(row).join("")}
        ${downloads.length ? '<button type="button" class="ghost-btn" id="clearLoops">Clear built-in downloads</button>' : ""}
        <p class="setting-help">Includes saved personal videos and built-in downloads. Remove personal copies under Your videos. Clearing site data can erase saved copies.</p>
      </details>

      <details id="loopExternal" ${nativeFallback() ? "hidden" : ""} ${lib.external || !selected() ? "open" : ""}><summary>Direct video URL</summary>
        <p class="setting-help">Use a direct HTTPS MP4 or WebM link. Webpages and YouTube links won’t play.</p>
        <input aria-label="Direct video URL" id="presentationVideoUrl" type="url" value="${escapeHtml(urlDraft)}" placeholder="https://example.com/background.mp4" autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false">
        <button type="button" class="ghost-btn" id="presentationVideoApply">Apply video</button>
      </details>
      ${audioMarkup(lib)}
      <p class="setting-help">Find videos to download at <a href="https://www.motionworship.com/" target="_blank" rel="noopener noreferrer">Motion Worship</a> or <a href="https://mixkit.co/free-stock-video/" target="_blank" rel="noopener noreferrer">Mixkit</a>. Check the license before use.</p>
      <p class="setting-help" id="presentationVideoStatus" role="status">The theme stays visible while loading.</p>`;
  }

  function bind() {
    const panel = document.querySelector(".presentation-video-settings");
    const lib = library;
    if (!panel || !lib) return;
    bindAudio(panel, lib);
    const input = panel.querySelector("#loopFile");
    panel.querySelector("#chooseLoop").onclick = () => input.click();
    input.onchange = () => {
      const file = input.files[0];
      if (file && current(lib)) run(lib, "file", () => importFile(lib, file));
    };
    panel.querySelector("#saveLoop").onchange = event => lib.save = event.target.checked;
    panel.querySelector("#loopStorage").ontoggle = event => lib.expanded = event.target.open;
    panel.querySelector("#loopExternal").ontoggle = event => lib.external = event.target.open;
    panel.querySelectorAll("[data-loop]").forEach(button => button.onclick = () => select(button.dataset.loop));
    panel.querySelectorAll("[data-download-loop]").forEach(button => button.onclick = () => {
      const item = builtin(button.dataset.downloadLoop);
      run(lib, item.id, () => download(lib, item));
    });
    panel.querySelectorAll("[data-remove-loop]").forEach(button => button.onclick = () =>
      run(lib, "remove", () => remove(lib, [button.dataset.removeLoop])));
    panel.querySelector("#clearLoops")?.addEventListener("click", () =>
      run(lib, "remove", () => remove(lib, [...lib.files.keys()].filter(builtin))));
  }

  return { prepare, normalize, source, select, markup, bind, catalog, attachAudio, syncAudio, muteAfterError, restoreMutedLink };
})();
