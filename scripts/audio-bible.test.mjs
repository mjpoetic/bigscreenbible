import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const read = file => readFileSync(new URL("../assets/" + file, import.meta.url), "utf8");
const context = { window: {} };
vm.runInNewContext(read("audio-chapters.js"), context);
vm.runInNewContext(read("audio-sync.js"), context);
vm.runInNewContext(read("kjv-audio.js"), context);
vm.runInNewContext(read("public-bible-audio.js"), context);
vm.runInNewContext(read("web-audio-timings.js"), context);
const catalog = context.window.bibleAudioFiles;
const { estimate } = context.window.BibleAudioSync;
// Approximate speaking onsets measured in the Henson John 3 recording.
// These are regression checks, not timing metadata for the player.
vm.runInNewContext(read("bibles/WEB.js"), context);
const john = context.window.BIGSCREEN_BIBLE_WEB.chapters["John 3"].verses;
const johnStarts = new Map(estimate(john.map(({ n, text }) => ({ n, WEB: text })), "WEB", 321.66));
assert.equal(johnStarts.get(1), 0);
for (const [verse, onset] of [[2, 11.61], [8, 70.82], [16, 133.53], [30, 266.37], [36, 309.23]]) {
  assert.ok(Math.abs(johnStarts.get(verse) - onset) < 3.5, "WEB John 3:" + verse);
}
for (const edition of ["ESV", "WEB", "NIV"]) {
  const verses = ["A pause.", "A pause"].map((text, i) => ({ n: i + 1, [edition]: text }));
  const second = estimate(verses, edition, 60)[1][1];
  if (edition === "NIV") assert.equal(second, 30);
  else assert.ok(second > 30 && second < 60);
}
const definitions = JSON.parse(read("bible-app.js").match(/const bookDefinitions = (\[[\s\S]*?\]);/)[1].replace(/,\s*\]$/, "]"));
const files = new Set();
for (const [index, [name, count]] of definitions.entries()) {
  const book = String(index + 1).padStart(2, "0");
  for (let chapter = 1; chapter <= count; chapter++) {
    const [bsb, web] = catalog[name + " " + chapter];
    assert.ok(bsb.startsWith("BSB_" + book + "_") && bsb.endsWith("_" + String(chapter).padStart(3, "0") + ".mp3"));
    assert.ok(web.startsWith(book + "_") && web.endsWith(".mp3"));
    files.add(bsb);
    files.add(web);
  }
}
assert.equal(files.size, 2378);
assert.match(catalog["Isaiah 16"][1], /Sixteen/);
assert.match(catalog["2 Thessalonians 3"][1], /Three/);
console.log("Both audio catalogs cover 1,189 chapters.");

const webMap = context.window.webAudioTimings;
const webBible = context.window.BIGSCREEN_BIBLE_WEB.chapters;
assert.equal(Object.keys(webMap).length, 1189);
const omitted = [];
for (const [ref, [, file]] of Object.entries(catalog)) {
  const timings = webMap[file];
  assert.ok(timings?.length, ref);
  const verses = new Set(webBible[ref].verses.map(v => v.n));
  let lastTime = -1, lastVerse = 0;
  for (const [n, start] of timings) {
    assert.ok(n > lastVerse && verses.delete(n), ref + ":" + n);
    assert.ok(Number.isFinite(start) && start >= 0 && start > lastTime, ref + ":" + n);
    lastTime = start;
    lastVerse = n;
  }
  for (const n of verses) omitted.push(ref + ":" + n);
}
assert.deepEqual(omitted, []);
const johnTimings = webMap[catalog["John 3"][1]];
assert.equal(new Map(johnTimings).get(16), 133.53);
assert.equal(webMap[catalog["Genesis 1"][1]][0][1], 12.15);
console.log("WEB recording coverage, numbering, ordering and sample verse onsets passed.");

const source = read("bible-app.js");
const button = source.slice(source.indexOf("function audioBibleAvailable("), source.indexOf("function openAudioBible("));
context.state = { reference: "John 3", focusMode: true, versions: ["BSB"] };
vm.runInNewContext(button, context);
assert.match(context.audioBibleButton(), /aria-label="Audio Bible \(Beta\)"/);
assert.equal((source.match(/\$\{audioBibleButton\(\)\}\$\{window\.BSBVideos\?\.chapterButton\(\) \|\| ""\}<\/h1>/g) || []).length, 3);
context.state.versions = ["NKJV", "WEB"];
assert.equal(context.audioBibleButton(), "");
for (const version of ["ASV", "BBE", "KJV", "WEB", "ESV", "NIV", "NASB1995", "NASB2020"]) {
  context.state.versions = [version];
  assert.match(context.audioBibleButton(), /Audio Bible/);
}
for (const code of ["KJV", "BSB", "NASB2020", "LBLA", "NVIES", "TSI"]) assert.ok(context.versionHasAudio(code));
for (const code of ["NKJV", "NLT", "AMP"]) assert.ok(!context.versionHasAudio(code));
assert.equal(context.mappedNarrators("ASV", "John 3")[0].label, "Ron Altman");
assert.deepEqual(Array.from(context.mappedNarrators("BBE", "John 3"), n => n.value), ["british", "indian"]);
for (const [key, count] of [["asv", 129], ["uk", 1189], ["in", 1189]]) {
  const map = context.window.publicBibleAudio[key];
  const tracks = new Map();
  assert.equal(Object.keys(map.chapters).length, 1189);
  for (const ref of Object.keys(catalog)) {
    const segment = context.window.BibleAudioSync.chapter(map, ref);
    assert.ok(segment, key + " " + ref);
    const {url, start, end, timings} = segment;
    assert.match(url, /^https:\/\/.+\.mp3$/);
    assert.ok(start >= (tracks.get(url) || 0) && start < end, key + " " + ref);
    assert.equal(timings[0][1], 0);
    for (const [i, [verse, time]] of timings.entries()) {
      assert.ok(time > (timings[i - 1]?.[1] ?? -1) && time < end - start);
      assert.equal(time, map.chapters[ref][verse] - start);
    }
    tracks.set(url, end);
  }
  assert.equal(tracks.size, count);
}
for (const [ref, n] of [["Job 6", 30], ["Job 16", 22], ["Job 23", 17]]) {
  assert.equal(context.mappedNarrators("BBE", ref).length, 2);
  assert.deepEqual(Array.from(context.mappedNarrators("BBE", ref, n), v => v.value), ["indian"]);
}
let probes = 0;
context.window.BigScreenBibleSupabase = { anonKey: "public" };
context.escapeHtml = value => value;
context.supabaseFunctionUrl = (_, params) => params;
context.document = { querySelectorAll: () => [] };
context.fetch = async ({ version, availability }) => {
  probes++;
  assert.equal(availability, "1");
  return { ok: true, json: async () => ({ available: version !== "LSG" }) };
};
for (const version of ["NVIES", "NBLA", "LBLA", "NVIPT", "BDS", "LSG", "ASD", "HFA", "DELUT", "TSI"]) {
  context.state.versions = [version];
  assert.match(context.audioBibleButton(), /data-audio-pending/);
  await context.checkAudioCoverage(version, "John 3").ready;
  assert.equal(context.audioBibleButton().includes("display:none"), version === "LSG");
}
assert.equal(probes, 10);
context.state.versions = ["BSB"];
context.state.sharedPassage = true;
assert.equal(context.audioBibleButton(), "");
console.log("Audio glyph available in Focus Mode and both chapter headings.");

vm.runInNewContext(read("audio-timings.js"), context);
const timings = context.window.bsbAudioTimings;
for (const [file] of Object.values(catalog)) {
  const rows = timings[file];
  assert.ok(rows?.length, file);
  let lastVerse = 0, lastTime = -1;
  for (const [verse, start] of rows) {
    assert.ok(verse > lastVerse && Number.isFinite(start) && start >= lastTime && start >= 0, file);
    lastVerse = verse;
    lastTime = start;
  }
}
assert.equal(timings[catalog["John 4"][0]].findLast(([n, start]) => start <= 60)[0], 10);
console.log("Verified BSB timing coverage, ordering and John 4 playback position.");

const dock = source.slice(source.indexOf("  panel.syncScrollTools ="), source.indexOf("  function showMiniMenu("));
const controls = {
  panel: { querySelector: () => ({ textContent: "Follow audio" }) },
  readerButton: {}, scrollButton: { setAttribute() {} }, scrollSpeed: { parentElement: {} },
  scrollTools: { querySelector: () => ({}) }, miniFollow: { setAttribute() {} }, follow: {},
  readerAutoScrollSpeedLabel: () => "1×", activeAutoScrollSpeed: () => ({ pixelsPerSecond: 24 }),
  state: {},
};
vm.runInNewContext(source.slice(source.indexOf("function readerAutoScrollEnabled("),
  source.indexOf("function readerAutoScrollSurface(")) + dock, controls);
for (const scriptureScreenReading of [true, false]) {
  for (const autoScrollEnabled of [false, true]) {
    Object.assign(controls.state, { scriptureScreenReading, autoScrollEnabled });
    controls.panel.syncScrollTools();
    assert.equal(controls.readerButton.hidden, !scriptureScreenReading);
    assert.equal(controls.scrollSpeed.parentElement.hidden, !autoScrollEnabled);
  }
}
console.log("Mini player respects independent Scripture reader and Auto Scroll settings.");

const sessions = source.slice(source.indexOf("let narrationSessionActive ="), source.indexOf("function ensureGameMusicAudio()"));
const routing = { navigator: { audioSession: { type: "ambient" } } };
vm.runInNewContext(sessions, routing);
routing.setNarrationSession(true);
routing.configureAmbientGameAudioSession();
assert.equal(routing.navigator.audioSession.type, "playback", "Mixer initialization must preserve narration routing");
routing.setNarrationSession(false);
assert.equal(routing.navigator.audioSession.type, "ambient", "Games return to ambient routing");
routing.setNarrationSession(true, true);
routing.configureAmbientGameAudioSession();
assert.equal(routing.navigator.audioSession.type, "ambient", "Web fallback must mix with native AVPlayer");
routing.setNarrationSession(false);
delete routing.navigator.audioSession;
routing.setNarrationSession(true);
routing.setNarrationSession(false);
assert.match(source, /<summary>Playback settings<\/summary>\s*<label><input type="checkbox" data-follow checked/);
assert.match(source, /audio\.setBoundary\?\.\(clip\.end\)/);
assert.doesNotMatch(source, /audio\.setSleep/);
assert.doesNotMatch(source.slice(source.indexOf("function focusFloatingControls()"), source.indexOf("function focusControlsInUse()")), /#audioBible/);
console.log("Audio session routing, Follow audio default and independent visibility passed.");

assert.match(source, /const seek = panel\.querySelector\("\[data-audio-seek\]"\)/);
assert.match(source, /<input type="range"[^>]*data-audio-seek[^>]*aria-label="Seek in chapter"/);
const scrub = {
  daily: null, dailyTimings: null,
  window: context.window,
  audio: {
    duration: 400, currentTime: 60, paused: false,
    pause() { this.paused = true; },
    async play() { this.paused = false; },
  },
  panel: { querySelector: () => scrub.title },
  title: {}, time: { setAttribute() {} }, seek: { setAttribute() {} }, reference: "Matthew 6",
  pendingVerse: null, follow: { checked: true }, chapterTimings: [[1, 0], [2, 60], [3, 90]],
  state: {}, offset: 0, matchMedia: () => ({ matches: false }),
  performance: { now: () => 0 },
  requestAnimationFrame(step) { scrub.frame = step; return 1; },
  cancelAnimationFrame() { scrub.frame = null; },
  readerAutoScrollSurface: () => scrub.surface,
  surface: {
    isConnected: true, scrollTop: 0, scrollHeight: 1400, clientHeight: 800,
    querySelectorAll: () => [1, 2, 3].map(verse => ({
      dataset: { verse }, isConnected: true, classList: { add(name) { if (name === "audio-preview-row") scrub.preview = verse; }, remove() {} },
      getBoundingClientRect: () => ({ top: verse * 100 - scrub.surface.scrollTop }),
    })),
    getBoundingClientRect: () => ({ top: 0, bottom: 800 }),
  },
};
scrub.clock = scrub.audio;
scrub.panel.getBoundingClientRect = () => ({ top: 400 });
const audioPlayer = source.slice(source.indexOf("function openAudioBible("));
vm.runInNewContext(
  audioPlayer.slice(audioPlayer.indexOf("  function clockLabel("), audioPlayer.indexOf("  const retry = panel.querySelector")) +
  audioPlayer.slice(audioPlayer.indexOf("  let timeline = [];"), audioPlayer.indexOf("  follow.onchange = ")),
  scrub,
);
scrub.updateProgress();
assert.equal(scrub.seek.value, 60);
assert.equal(scrub.time.textContent, "1:00");
scrub.time.onclick();
assert.equal(scrub.time.textContent, "−5:40");
scrub.time.onclick();
assert.equal(scrub.time.textContent, "1:00");
scrub.frame(300);
assert.equal(scrub.surface.scrollTop, 50, "Playback eases through the midpoint");
scrub.frame(600);
assert.equal(scrub.surface.scrollTop, 100);
scrub.seek.value = 90;
scrub.seek.oninput();
scrub.updateProgress();
assert.equal(scrub.title.textContent, "Matthew 6:3");
assert.equal(scrub.preview, 3);
scrub.frame(130);
assert.ok(scrub.surface.scrollTop > 100 && scrub.surface.scrollTop < 200);
scrub.seek.value = 30;
scrub.seek.oninput();
scrub.frame(260);
assert.equal(scrub.surface.scrollTop, 0, "Reversing a drag replaces the previous target");
scrub.seek.value = 90;
scrub.seek.oninput();
scrub.frame(260);
assert.equal(scrub.surface.scrollTop, 200);
assert.equal(scrub.audio.currentTime, 60);
assert.equal(scrub.audio.paused, true);
scrub.seek.onchange();
assert.equal(scrub.audio.currentTime, 90);
assert.equal(scrub.audio.paused, false);
scrub.audio.pause();
scrub.matchMedia = () => ({ matches: true });
scrub.follow.checked = false;
scrub.seek.value = 30;
scrub.seek.oninput();
assert.equal(scrub.title.textContent, "Matthew 6:1");
assert.equal(scrub.surface.scrollTop, 0, "Reduced motion skips the glide");
assert.equal(scrub.frame, null);
scrub.seek.onpointercancel();
assert.equal(scrub.seek.value, 90);
assert.equal(scrub.audio.paused, true);
assert.equal(scrub.follow.checked, false);
console.log("Audio seek preview, release and cancellation passed.");

scrub.pendingVerse = 2;
scrub.updateProgress();
assert.equal(scrub.pendingVerse, 2, "Wait for recording metadata before seeking");
scrub.audio.readyState = 1;
scrub.updateProgress();
assert.equal(scrub.audio.currentTime, 60);
assert.equal(scrub.pendingVerse, null);
scrub.audio.currentTime = 63;
scrub.updateProgress();
assert.equal(scrub.audio.currentTime, 63, "Apply a toolbar seek only once");
scrub.chapterTimings = null;
scrub.edition = "WEB";
scrub.currentChapter = () => ({ verses: [{ n: 1, WEB: "one two" }, { n: 2, WEB: "three four" }] });
scrub.pendingVerse = 2;
scrub.updateProgress();
const webStarts = context.window.BibleAudioSync.estimate(scrub.currentChapter().verses, "WEB", 400);
assert.equal(scrub.audio.currentTime, webStarts[1][1], "Untimed recordings use the Follow audio estimate");
assert.ok(webStarts[1][1] < 200, "The longer second verse gets more time");
scrub.chapterTimings = johnTimings;
assert.equal(scrub.verseStartTime(16), 133.53);
scrub.chapterTimings = webMap[catalog["Acts 8"][1]];
scrub.currentChapter = () => ({ verses: [{ n: 37, WEB: "Not in the recording" }] });
assert.equal(scrub.verseStartTime(37), undefined, "Never estimate a gap inside a timed WEB recording");
scrub.chapterTimings = null;
console.log("Play from here timing and metadata handling passed.");

// Daily audio starts at zero even when the first verse is mid-chapter.
scrub.resetFollow();
scrub.daily = { reference: "John 3:16-17" };
scrub.dailyTimings = [[16, 0], [17, 8]];
scrub.chapterTimings = [[1, 0], [16, 106], [17, 114], [18, 122]];
scrub.audio.duration = 16;
scrub.follow.checked = true;
scrub.state.mode = "reader";
let highlighted;
scrub.surface.querySelectorAll = selector => selector === "[data-focused-reader-verse]" ? [16, 17].map(n => ({
  dataset: { focusedReaderVerse: String(n) },
  querySelector: () => ({
    isConnected: true, getBoundingClientRect: () => ({ top: 100 }),
    classList: { add() { highlighted = n; }, remove() {} },
  }),
})) : [];
for (const [seconds, verse] of [[0, 16], [8, 17], [1, 16]]) {
  scrub.followPlayback(seconds);
  assert.equal(highlighted, verse);
}
scrub.resetFollow();
Object.assign(scrub, {
  reference: "John 3", playButton: { disabled: false }, render() {},
  verseOfDayPresentationPages: () => [
    { verse: 16, versePartIndex: 0, text: "First" },
    { verse: 16, versePartIndex: 1, text: "Second" },
    { verse: 17, versePartIndex: 0, text: "Third" },
  ],
});
scrub.panel.isConnected = true;
scrub.state.mode = "big";
for (const [seconds, verse, page] of [[0, 16, 0], [4, 16, 1], [8, 17, 2], [0, 16, 0]]) {
  scrub.followPlayback(seconds);
  assert.equal(scrub.state.verse, verse);
  assert.equal(scrub.state.presentationPart, page);
}
console.log("Daily Reader highlighting, Big Screen page transitions and replay passed.");

// Exercise idle expiry independently of the transport and any real-time waits.
{
  let timer, mini = false;
  const transitions = [];
  const idle = {
    panel: {
      isConnected: true,
      classList: { contains: name => name === "mini" && mini },
      contains: () => false,
      querySelector: () => null,
    },
    activeSettingsChoiceMenu: null,
    scrubbing: false,
    setTimeout(callback, delay) { assert.equal(delay, 10000); timer = callback; },
    clearTimeout() { timer = null; },
    modeViewTransitionAvailable: () => true,
    runLayoutViewTransition(name, update) { transitions.push(name); update(); },
    setMini(value) { mini = value; idle.scheduleMinimize(); },
  };
  vm.runInNewContext(
    audioPlayer.slice(audioPlayer.indexOf("let minimizeTimer;"), audioPlayer.indexOf('for (const event of ["pointerdown", "pointermove"')) +
    audioPlayer.slice(audioPlayer.indexOf("function resizePlayer("), audioPlayer.indexOf("panel.expand =")), idle);
  idle.scheduleMinimize();
  idle.scrubbing = true;
  timer();
  assert.equal(mini, false);
  idle.scrubbing = false;
  timer();
  assert.equal(mini, true);
  assert.equal(timer, null);
  idle.resizePlayer(false);
  assert.equal(mini, false);
  timer();
  assert.deepEqual(transitions, ["audio-minimize", "audio-expand", "audio-minimize"]);
}

// Automatic advances have independent audio and visual cues. Manual presentation
// advances the recording without changing the projected passage.
{
  let tones = 0, ducks = 0, loads = 0;
  const moves = [];
  const advanceContext = {
    daily: null,
    planChapter: null,
    sleep: { chapterEnded: () => false },
    advance: { checked: true }, announce: { checked: true }, chime: { checked: true },
    reference: "John 3", edition: "BSB", state: { mode: "reader" },
    adjacentChapterReference: () => "John 4", window: { bibleAudioFiles: { "John 4": [] } },
    internationalAudio: () => false, document: { hidden: false },
    cueContext: { state: "running", currentTime: 1 },
    background: { duckForChapter: () => ducks++ }, playModeTone: () => tones++,
    applyChapterMove: (_, ref, options) => moves.push([ref, options.transition, options.showIndicator]),
    load: () => loads++,
  };
  vm.runInNewContext(audioPlayer.slice(audioPlayer.indexOf("  async function advanceChapter()"), audioPlayer.indexOf("  audio.onended =")), advanceContext);
  await advanceContext.advanceChapter();
  advanceContext.daily = { reference: "John 3:16-17" };
  let stops = 0;
  advanceContext.background.stop = () => stops++;
  advanceContext.updateListening = () => {};
  await advanceContext.advanceChapter();
  assert.equal(stops, 1);
  assert.equal(moves.length, 1, "Daily playback cannot auto-advance");
  advanceContext.daily = null;
  advanceContext.planChapter = { ref: "John 4" };
  await advanceContext.advanceChapter();
  assert.equal(stops, 2);
  assert.equal(moves.length, 1, "Plan playback stops at the chosen chapter until the reader marks it read");
  advanceContext.planChapter = null;
  advanceContext.chime.checked = false;
  advanceContext.state.mode = "parallel";
  await advanceContext.advanceChapter();
  advanceContext.announce.checked = false;
  advanceContext.chime.checked = true;
  await advanceContext.advanceChapter();
  advanceContext.state.mode = "big";
  advanceContext.bigMode = "manual";
  await advanceContext.advanceChapter();
  advanceContext.sleep.chapterEnded = () => true;
  await advanceContext.advanceChapter();
  assert.deepEqual(moves, [["John 4", "audio", true], ["John 4", "audio", true], ["John 4", "audio", false]]);
  assert.deepEqual([tones, ducks, loads], [6, 0, 4], "Chapter cues leave the background mix untouched");
}

// Exercise the daily metadata handler with the real chapter-relative media clock.
Object.assign(context, { clearTimeout, setTimeout });
const estimateSource = source.slice(source.indexOf("  function estimatedTimings()"), source.indexOf("  function verseStartTime("));
const dailySource = source.slice(source.indexOf("    if (daily) {", source.indexOf("// Seeking and replay")),
  source.indexOf("    // Adjacent chapters often"));
for (const [edition, reference, number] of [
  ["ESV", "Isaiah 9", 6], ["WEB", "John 3", 16], ["WEB", "Acts 8", 36], ["BSB", "Isaiah 9", 6],
]) {
  const state = { reference, mode: "big", versions: [edition], isVerseOfDayActive: true };
  const verses = edition === "WEB" ? webBible[reference].verses : Array.from({ length: 21 }, (_, i) => ({ n: i + 1, [edition]: "two words" }));
  const audio = Object.assign(new EventTarget(), {
    duration: edition === "WEB" ? 500 : 210, paused: false, pause() { this.paused = true; },
  });
  const clock = context.window.BibleAudioSync.createClock(audio, () => {});
  const player = {
    window: context.window, state, edition, reference, bibleData: { [reference]: { verses } },
    daily: true, numbers: [number], audio, clock, segment: null, dailyTimings: null,
    chapterTimings: edition === "WEB" ? webMap[catalog[reference][1]]
      : edition === "BSB" ? [[6, 52], [7, 65]] : null,
    request: new AbortController(), status: { append() {} }, updateProgress() {},
  };
  vm.runInNewContext(button + estimateSource + dailySource, player);
  assert.match(player.audioBibleButton(), /data-audio-bible/);
  audio.dispatchEvent(new Event("loadedmetadata"));
  const expected = new Map(player.chapterTimings || context.window.BibleAudioSync.estimate(verses, edition, 210));
  const start = expected.get(number);
  const end = expected.get(reference === "Acts 8" ? 38 : number + 1);
  assert.equal(audio.currentTime, start);
  assert.equal(clock.duration, end - start);
  assert.equal(JSON.stringify(player.dailyTimings), JSON.stringify([[number, 0]]));
  audio.currentTime += clock.duration;
  audio.dispatchEvent(new Event("timeupdate"));
  assert.equal(audio.paused, true);
  clock.dispose();
}
