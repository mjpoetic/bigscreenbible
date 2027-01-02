import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import vm from "node:vm";
const script = readFileSync(new URL("../assets/ambient-audio.js", import.meta.url), "utf8");
const listeners = {}, starts = [], stops = [], gains = [], timers = new Map();
let now = 0, nextTimer = 0, resolveLoad, failLoad = false;
let pendingFetch = false, fetchCount = 0;
const storage = new Map();
const status = { textContent: "" };
const document = {
  hidden: false,
  querySelectorAll: selector => selector === "[data-ambient-status]" ? [status] : [],
  addEventListener: (name, fn) => { listeners[name] = fn; },
  dispatchEvent() {},
};
const gain = () => {
  const calls = [];
  const result = { gain: { value: 1, cancelScheduledValues(t) { calls.push(["cancel", t]); }, setValueAtTime(v, t) { this.value = v; calls.push(["set", v, t]); }, linearRampToValueAtTime(v, t) { calls.push(["ramp", v, t]); }, setTargetAtTime(v) { this.value = v; } }, connect() {}, disconnect() {}, calls };
  gains.push(result);
  return result;
};
const audioContext = {
  state: "running", currentTime: 0, sampleRate: 1000, destination: {},
  addEventListener(name, fn) { this.onStateChange = fn; },
  async resume() { this.state = "running"; },
  createGain: gain,
  createBuffer(channels, length, sampleRate) {
    const data = Array.from({ length: channels }, () => new Float32Array(length));
    return { length, sampleRate, numberOfChannels: channels, duration: length / sampleRate, getChannelData: i => data[i] };
  },
  async decodeAudioData() { return this.createBuffer(2, 150000, 1000); },
  createBufferSource() {
    return { connect() {}, disconnect() {}, start() { starts.push(this); }, stop(at) { stops.push(at); } };
  },
};
const sandbox = vm.createContext({
  window: { AudioContext: function () { return audioContext; }, addEventListener() {} }, document,
  localStorage: { getItem: key => storage.get(key) ?? null, setItem: (k, v) => storage.set(k, v) },
  CustomEvent: function (name) { this.type = name; },
  Date: { now: () => now },
  setInterval(fn) { const id = ++nextTimer; timers.set(id, fn); return id; },
  clearInterval: id => timers.delete(id),
  fetch: async () => {
    fetchCount++;
    if (pendingFetch) await new Promise(resolve => { resolveLoad = resolve; });
    return { ok: !failLoad, arrayBuffer: async () => new ArrayBuffer(8) };
  },
});
vm.runInContext(script, sandbox);
const player = sandbox.window.bsbAmbient;
const change = (attribute, value, type = "change") => listeners[type]({ target: { value, matches: selector => selector === `[data-ambient-${attribute}]` } });
assert.equal(player.active(), false, "Preferences never autoplay");
assert.equal(starts.length, 0);
assert.equal(player.preferences.sound, "piano");
assert.equal(player.preferences.volume, 50);
assert.equal(player.preferences.rain, 15);
assert.equal(player.preferences.narration, true);
change("sound", "rain");
pendingFetch = true;
sandbox.window.OfflineAudioContext = function () { return audioContext; };
const preparing = player.prepareQuiet();
assert.equal(fetchCount, 1);
assert.equal(player.active(), false);
assert.equal(starts.length, 0);
const cancelled = player.play();
await new Promise(resolve => setImmediate(resolve));
assert.equal(player.active(), true, "Pending playback can be cancelled");
player.pause();
resolveLoad();
assert.equal(fetchCount, 1, "Play shares the pending Quiet Time load");
await Promise.all([preparing, cancelled]);
assert.equal(starts.length, 0, "A late download cannot restart paused audio");
pendingFetch = false;
await player.play();
assert.equal(starts[0].loop, true);
assert.equal(starts[0].loopEnd, 23, "Rain loop excludes MP3 padding");
change("volume", 65, "input");
assert.equal(gains.at(-1).gain.value, 0.65, "Volume uses Web Audio gain, including iOS");
change("timer", 15);
const master = gains[0];
assert.ok(master.calls.some(call => call[0] === "ramp" && call[1] === 0 && call[2] === 900), "Sleep fade runs on the audio clock");
now = 895000;
audioContext.currentTime = 895;
change("volume", 80, "input");
const sets = master.calls.filter(call => call[0] === "set");
assert.equal(sets.at(-1)[1], 0.5, "Volume changes preserve a partially completed sleep fade");
change("sound", "piano");
await new Promise(resolve => setImmediate(resolve));
assert.equal(starts.at(-2).loopEnd, 128);
assert.equal(starts.at(-1).loopEnd, 23, "Music includes a separately adjustable rain layer");
assert.ok(status.textContent.includes("1 min left"), "Switching sounds preserves the current timer");
const rainEnvelope = gains.at(-2);
assert.equal(gains.at(-1).gain.value, 0.045, "Rain starts at the saved trim, never unity");
assert.deepEqual(rainEnvelope.calls, [["set", 0, 895], ["ramp", 1, 895.9]], "Initial volume sync preserves the fade");
change("rain", 30, "input");
assert.equal(rainEnvelope.calls.length, 2, "Slider changes cannot cancel the entrance");
assert.equal(gains.at(-1).gain.value, 0.09);
const mute = key => listeners.click({ target: { closest: selector => selector === "[data-mix-mute]" ? { dataset: { mixMute: key } } : null } });
mute("volume");
assert.equal(gains.at(-3).gain.value, 0);
assert.equal(gains.at(-1).gain.value, 0.09, "Muting music keeps rain audible");
mute("volume");
assert.equal(gains.at(-3).gain.value, 0.8);
mute("rain");
assert.equal(gains.at(-1).gain.value, 0);
assert.equal(gains.at(-3).gain.value, 0.8);
mute("rain");
now = 900001;
for (const tick of timers.values()) tick();
assert.equal(player.active(), false);
assert.equal(status.textContent, "Sleep timer finished");
assert.equal(timers.size, 0);
change("sound", "brown");
await player.play();
assert.equal(starts.at(-1).buffer.numberOfChannels, 1);
assert.ok(starts.at(-1).buffer.getChannelData(0).some(v => v !== 0));
const noise = starts.at(-1).buffer.getChannelData(0);
const rms = Math.sqrt(noise.reduce((sum, value) => sum + value * value, 0) / noise.length);
assert.ok(Math.abs(rms - 0.065) < 0.002, "Locally generated noise is balanced with the recording family");
document.hidden = true;
listeners.visibilitychange();
assert.equal(player.active(), false, "Leaving the app pauses audio without autoplay on return");
document.hidden = false;
change("sound", "ocean");
failLoad = true;
await player.play();
assert.equal(player.active(), false);
assert.match(status.textContent, /Unable to play/);
failLoad = false;
await player.play();
assert.equal(starts.at(-1).loopEnd, 56, "Failed loads can be retried");
audioContext.state = "interrupted";
audioContext.onStateChange();
assert.equal(player.active(), false, "Native audio interruption stops the player cleanly");
const settings = JSON.parse(storage.get("bsb_ambient_preferences_v1"));
assert.equal(settings.volume, 80);
assert.equal(settings.rain, 30);
assert.equal(settings.sound, "ocean");
assert.equal(settings.playing, undefined, "Playback is never persisted");
for (const sound of player.catalog.filter(s => s.src)) assert.ok(existsSync(new URL(`../${sound.src}`, import.meta.url)), `${sound.name} is bundled`);
const app = readFileSync(new URL("../assets/bible-app.js", import.meta.url), "utf8");
assert.match(app, /state\.gameMusicEnabled\s*&& !window\.bsbAmbient\?\.active\(\)/, "Game music yields to ambient audio");
assert.ok(stops.length >= 5);
const mixes = player.catalog.filter(sound => sound.key.startsWith("lofi-"));
assert.equal(mixes.length, 5);
assert.ok(mixes.every(sound => sound.group === "Lo-Fi"));
assert.deepEqual(Array.from(player.catalog.filter(sound => sound.group === "Hymns"), sound => sound.key),
  ["grace", "sweet-by-and-by", "jesus-paid-it-all"]);
const plugin = readFileSync(new URL("../ios/App/App/BSBNarrationMixPlugin.swift", import.meta.url), "utf8");
const additions = player.catalog.filter(sound => ["rising-hope","the-ascent","day-of-awe","sweet-by-and-by","jesus-paid-it-all","garden-birdsong","night-crickets"].includes(sound.key));
assert.equal(additions.length, 7);
assert.equal(additions.filter(sound => sound.music).length, 5);
for (const sound of additions) {
  assert.equal(sound.lead, 0.25);
  assert.ok(sound.credit.includes("Pixabay"));
  assert.ok(plugin.includes(`"${sound.key}": ${sound.seconds},`));
}
const pianoMixes = player.catalog.filter(sound => ["piano", "grace"].includes(sound.key));
assert.deepEqual(Array.from(pianoMixes, sound => sound.seconds), [128, 120]);
for (const sound of [...mixes, ...pianoMixes]) {
  assert.equal(sound.lead, 0.25);
  assert.ok(sound.src.endsWith("/" + (sound.nativeKey || sound.key) + ".mp3"));
  assert.ok(sound.music && sound.credit.includes("Pixabay"));
  assert.ok(plugin.includes(`"${sound.nativeKey || sound.key}": ${sound.seconds},`));
}
assert.equal(stops.at(-1), audioContext.currentTime + 0.9);
console.log("Ambient audio cancellation, mixing, sleep fade, interruption, and persistence tests passed");

// Narration only owns sounds it starts. Independent playback survives player dismissal.
document.removeEventListener = name => { delete listeners[name]; };
const link = { checked: false, setAttribute() {}, removeAttribute() {} };
const note = {};
const controls = player.narrationControls("<select></select>");
const shortcuts = controls.slice(0, controls.indexOf("<details data-mixer"));
assert.match(shortcuts, /data-link-ambient/);
assert.match(shortcuts, /aria-label="Manage Downloads"/);
assert.match(shortcuts, /data-soundscape-panel/);
assert.doesNotMatch(shortcuts, /data-mix-mute/);
const levels = {};
const options = {};
const panel = {
  querySelector: selector => selector === "[data-link-ambient]" ? link : selector === "#audioSoundtrackNote" ? note : selector === "[data-soundscape-panel]" ? options : selector === "[data-background-levels]" ? levels : {},
  querySelectorAll: () => [],
};
const narrator = new EventTarget();
narrator.paused = false;
let binding = player.bindNarration(panel, narrator);
assert.equal(link.checked, true);
assert.equal(options.hidden, false);
assert.equal(levels.hidden, false);
assert.equal(player.active(), false, "Opening Audio Bible doesn't start the mix");
link.checked = false;
link.onchange();
binding.dispose();
vm.runInContext(script, sandbox);
const reopened = sandbox.window.bsbAmbient;
const saved = reopened.preferences;
assert.deepEqual([saved.sound, saved.volume, saved.rain, saved.narration], ["ocean", 80, 30, false]);
binding = reopened.bindNarration(panel, narrator);
assert.equal(link.checked, false);
assert.equal(options.hidden, true);
assert.equal(levels.hidden, true);
narrator.dispatchEvent(new Event("playing"));
assert.equal(reopened.active(), false);
binding.setSoundtrack(true);
binding.setSoundtrack(false);
assert.equal(link.checked, false, "An opt-out survives a musical recording");
binding.dispose();
binding = player.bindNarration(panel, narrator);
narrator.dispatchEvent(new Event("playing"));
assert.equal(player.active(), false);
link.checked = true;
link.onchange();
assert.equal(player.active(), true);
narrator.paused = true;
narrator.dispatchEvent(new Event("pause"));
assert.equal(player.active(), false);
narrator.paused = false;
narrator.dispatchEvent(new Event("playing"));
assert.equal(player.active(), true);
binding.setSoundtrack(true);
assert.deepEqual([link.disabled, link.checked, options.hidden, note.hidden], [true, false, true, false]);
narrator.dispatchEvent(new Event("playing"));
assert.equal(player.active(), false, "Built-in soundtrack suppresses the mix");
assert.equal(player.preferences.narration, true);
binding.setSoundtrack(false);
assert.deepEqual([link.disabled, link.checked, options.hidden, note.hidden], [false, true, false, true]);
narrator.dispatchEvent(new Event("playing"));
assert.equal(player.active(), true);
binding.dispose();
assert.equal(player.active(), false);
await player.play();
binding = player.bindNarration(panel, narrator);
narrator.dispatchEvent(new Event("playing"));
binding.setSoundtrack(true);
assert.deepEqual(master.calls.at(-3), ["ramp", 0, audioContext.currentTime + 0.9], "Fade independent ambience under a soundtrack");
binding.dispose();
assert.deepEqual(master.calls.at(-3), ["ramp", 1, audioContext.currentTime + 0.9]);
assert.equal(player.active(), true);
player.pause();
assert.equal(JSON.parse(storage.get("bsb_ambient_preferences_v1")).narration, true);
console.log("Narration defaults, saved choices, pause, resume, dismissal and independent playback passed");

// Web and installed app builds without a native mixer should retain their
// existing loops even when the screen locks partway through decoding.
document.dispatchEvent = event => listeners[event.type]?.();
const flush = () => new Promise(resolve => setImmediate(resolve));
const newBinding = atBoundary => {
  link.disabled = false;
  vm.runInContext(script, sandbox);
  const mix = sandbox.window.bsbAmbient;
  const owner = mix.bindNarration(panel, narrator, atBoundary);
  return { mix, owner };
};
storage.clear();
narrator.paused = false;
const daily = newBinding(() => true);
daily.owner.sleepFade(1, 1, 0, true);
narrator.dispatchEvent(new Event("playing"));
await flush();
const beforeEnd = stops.length;
assert.equal(narrator.volume, 1);
narrator.paused = true;
narrator.dispatchEvent(new Event("pause"));
assert.equal(stops.length, beforeEnd + 2);
assert.deepEqual(stops.slice(-2), Array(2).fill(audioContext.currentTime + 3), "Music and rain fade only after narration stops");
daily.owner.dispose();
storage.clear();
narrator.paused = false;
const web = newBinding();
change("sound", "ocean");
pendingFetch = true;
narrator.dispatchEvent(new Event("playing"));
await flush();
document.hidden = true;
listeners.visibilitychange();
assert.equal(web.mix.active(), true, "A linked mix survives lock during loading");
web.owner.dispose();
pendingFetch = false;
resolveLoad();
await flush();
assert.equal(web.mix.active(), false, "Dismissal cancels a pending mix");
storage.clear();

const hiddenWeb = newBinding();
const before = starts.length;
narrator.dispatchEvent(new Event("playing"));
await flush();
assert.equal(starts.length, before + 2, "Background narration starts music and rain");
audioContext.state = "interrupted";
audioContext.onStateChange();
await flush();
assert.equal(audioContext.state, "running");
document.hidden = false;
listeners.visibilitychange();
assert.ok(link.checked && hiddenWeb.mix.active());
assert.equal(starts.length, before + 2, "Returning does not duplicate the loops");
hiddenWeb.owner.dispose();

const calls = [], events = {};
let rejectNative = false, attempts = 0;
sandbox.window.Capacitor = {
  getPlatform: () => "ios",
  isPluginAvailable: name => name === "BSBNarrationMix",
  Plugins: { BSBNarrationMix: {
    addListener(name, listener) { events[name] = listener; },
    async start(data) {
      attempts++;
      if (rejectNative) throw new Error("Not bundled");
      calls.push(["start", data]);
    },
    async update(data) { calls.push(["update", data]); },
    async stop() { calls.push(["stop"]); },
  } },
};
const native = newBinding();
const nativeStart = starts.length;
change("voice", 55, "input");
assert.equal(narrator.volume, 0.55);
mute("voice");
assert.equal(narrator.muted, true);
assert.equal(JSON.parse(storage.get("bsb_ambient_preferences_v1")).voice, 55);
mute("voice");
assert.equal(narrator.muted, false);
assert.equal(narrator.volume, 0.55);
narrator.dispatchEvent(new Event("playing"));
await flush();
assert.equal(calls[0][1].sound, "peaceful-piano-leberch");
assert.equal(calls[0][1].rain, .15);
document.hidden = true;
listeners.visibilitychange();
assert.equal(calls.filter(([k]) => k === "stop").length, 0);
assert.equal(starts.length, nativeStart, "Native playback never doubles the web mix");
narrator.paused = true;
narrator.dispatchEvent(new Event("pause"));
assert.equal(calls.at(-1)[0], "stop", "Lock-screen pause stops both layers");
narrator.paused = false;
narrator.dispatchEvent(new Event("playing"));
await flush();
assert.equal(calls.filter(([k]) => k === "start").length, 2);
document.hidden = false;
listeners.visibilitychange();
change("rain", 20, "input");
assert.equal(calls.at(-1)[1].rain, .2);
mute("volume");
assert.equal(calls.at(-1)[1].volume, 0);
assert.equal(calls.at(-1)[1].rain, .2);
assert.equal(calls.at(-1)[1].independent, true);
listeners.click({ target: { closest: selector => selector === "[data-mix-reset]" ? {} : null } });
assert.equal(narrator.volume, 1);
assert.equal(calls.at(-1)[1].volume, .5);
assert.equal(calls.at(-1)[1].rain, .15);
change("timer", 15);
assert.equal(calls.at(-1)[1].deadline, now + 900000);
native.owner.sleepFade(0.5, 0.5, now + 7500, true);
assert.equal(calls.at(-1)[1].deadline, 0);
assert.equal(calls.at(-1)[1].sleepDeadline, now + 7500);
assert.equal(narrator.volume, .5);
assert.equal(native.mix.preferences.voice, 100);
native.owner.sleepFade(1, 1, 0, false);
assert.equal(narrator.volume, 1);
assert.equal(calls.at(-1)[1].deadline, now + 900000);
now += 900001;
events.expired();
assert.equal(native.mix.active(), false);
assert.equal(link.checked, false);
native.owner.dispose();

rejectNative = true;
const previousAttempts = attempts;
let playGesture;
panel.querySelectorAll = selector => selector.includes("[data-mini-play]")
  ? [{ addEventListener(_, fn) { playGesture = fn; } }] : [];
narrator.paused = true;
const fallback = newBinding();
change("sound", "rising-hope");
audioContext.state = "suspended";
playGesture();
assert.equal(audioContext.state, "running", "Unlock the missing track synchronously on the play gesture");
assert.equal(starts.length, nativeStart, "Do not play ahead of narration");
narrator.paused = false;
narrator.dispatchEvent(new Event("playing"));
await flush();
assert.equal(starts.length, nativeStart + 2, "Missing bundled sounds fall back to Web Audio");
for (const sound of additions) {
  change("sound", sound.key);
  await flush();
  assert.ok(fallback.mix.active() && link.checked && !narrator.paused, sound.key);
  assert.equal(fallback.mix.preferences.sound, sound.key);
}
assert.equal(attempts, previousAttempts, "Older native mixers never receive missing track IDs");
fallback.owner.dispose();

rejectNative = false;
const bridge = sandbox.window.Capacitor.Plugins.BSBNarrationMix;
bridge.availableSounds = async () => ({ keys: [...additions.map(s => s.key), "rain"] });
const updated = newBinding();
await flush();
const webStarts = starts.length;
narrator.dispatchEvent(new Event("playing"));
await flush();
for (const sound of additions) {
  change("sound", sound.key);
  await flush();
  assert.equal(calls.filter(([action]) => action === "start").at(-1)[1].sound, sound.key);
}
assert.equal(starts.length, webStarts, "Updated builds use bundled loops without Web Audio");
rejectNative = true;
change("sound", "rising-hope");
await flush();
assert.equal(starts.length, webStarts + 2, "A native decode failure still has a fallback");
updated.owner.dispose();
console.log("Linked background playback, hidden pause/resume, iOS mixing, timer and fallback passed");

// Simulate an iOS binary that predates a site release.
rejectNative = false;
storage.clear();
const downloaded = [];
const inventory = { keys: ["rain"], hashes: { rain: "older" }, downloads: [] };
bridge.availableSounds = async () => inventory;
bridge.downloadSound = async item => {
  downloaded.push(item);
  inventory.downloads = [{ key: item.sound, hash: item.hash, bytes: 1200000 }];
  return inventory;
};
const online = newBinding();
change("sound", "thunderstorm");
await flush();
assert.equal(downloaded.length, 1, "Selection downloads even when playback is paused");
const recording = downloaded[0];
assert.equal(recording.duration, 56000);
assert.equal(recording.lead, 250);
assert.equal(recording.music, true, "Build 24 stores rain support for offline playback");
assert.equal(online.mix.canMixRain(online.mix.selected()), true);
assert.ok(!online.mix.selected().music, "Thunderstorm stays in Nature");
assert.equal(online.mix.canMixRain(online.mix.catalog.find(s => s.key === "ocean")), false);
assert.match(recording.hash, /^[0-9a-f]{64}$/);
const { createHash } = await import("node:crypto");
for (const sound of online.mix.catalog.filter(sound => sound.src)) {
  const digest = createHash("sha256").update(readFileSync(new URL("../" + sound.src, import.meta.url))).digest("hex");
  assert.ok(script.includes(`"${sound.nativeKey || sound.key}": "${digest}"`), sound.name + " fingerprint");
}
narrator.dispatchEvent(new Event("playing"));
await flush();
assert.equal(downloaded.length, 1, "Cached playback uses no network");
assert.equal(calls.findLast(([cmd]) => cmd === "start")[1].sound, "thunderstorm");
assert.equal(calls.findLast(([cmd]) => cmd === "start")[1].music, true);
change("rain", 45, "input");
assert.equal(calls.at(-1)[1].rain, .45);
online.owner.dispose();

inventory.downloads[0].hash = "old";
bridge.downloadSound = async () => { throw new Error("Offline"); };
const stale = newBinding();
await flush();
narrator.dispatchEvent(new Event("playing"));
await flush();
assert.ok(stale.mix.active(), "Update failure preserves the previous download");
assert.equal(calls.findLast(([cmd]) => cmd === "start")[1].sound, "thunderstorm");
stale.owner.dispose();

sandbox.window.location = { pathname: "/offline.html" };
inventory.downloads = [{ key: "future-track", name: "Future track", music: true, bytes: 42 }];
const offline = newBinding();
await flush();
change("sound", "future-track");
narrator.dispatchEvent(new Event("playing"));
await flush();
assert.equal(calls.findLast(([cmd]) => cmd === "start")[1].sound, "future-track");
offline.owner.dispose();
console.log("Native selection, reuse, stale download and offline catalog passed");

storage.clear();
storage.set("bsb_ambient_preferences_v1", JSON.stringify({ sound: "rising-hope" }));
inventory.keys = ["peaceful-piano-leberch", "rain", "ocean", "still-waters", "first-light", "evening-stars"];
inventory.downloads = [{ key: "thunderstorm", hash: recording.hash, music: false, mixRain: true }];
const smaller = newBinding();
await flush();
assert.equal(smaller.mix.selected().key, "piano");
assert.equal(smaller.mix.catalog.length, 10, "Six recordings, three generated sounds and one download");
assert.equal(smaller.mix.catalog.some(s => s.key === "rising-hope"), false);
await smaller.mix.play(false, true);
const quietStart = calls.findLast(([cmd]) => cmd === "start")[1];
assert.equal(quietStart.sound, "peaceful-piano-leberch", "Quiet Time routes bundled piano through iOS playback");
assert.equal(quietStart.linked, false);
smaller.mix.pause();
change("sound", "thunderstorm");
assert.equal(smaller.mix.selected().music, undefined);
assert.equal(smaller.mix.canMixRain(smaller.mix.selected()), true);
assert.equal(recording.isMusic, false);
assert.equal(recording.mixRain, true);
await smaller.mix.play();
assert.equal(calls.findLast(([cmd]) => cmd === "start")[1].sound, "thunderstorm");
smaller.owner.dispose();
console.log("Smaller iOS bundle restores only installed sounds while offline.");

// Standalone Web Audio uses media routing and its visible slider, even when
// the narration mix has a saved mute.
delete sandbox.window.Capacitor;
storage.clear();
vm.runInContext(script, sandbox);
const quietPlayer = sandbox.window.bsbAmbient;
const routes = [];
quietPlayer.configure({ getContext: () => audioContext, setQuietWebPlayback: active => routes.push(active) });
change("sound", "brown");
change("volume", 0, "input");
await quietPlayer.play(false, true);
assert.equal(quietPlayer.active(), false);
assert.match(status.textContent, /Raise the ambient volume/);
change("volume", 55, "input");
mute("volume");
await quietPlayer.play(false, true);
assert.equal(gains.at(-1).gain.value, 0.55, "Explicit Quiet Time playback follows its visible volume slider");
assert.equal(quietPlayer.preferences.muted.volume, true, "Preserve the narration mixer mute");
quietPlayer.pause();
assert.deepEqual(routes.slice(-2), [true,false]);
mute("volume");
