import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const context = { window: {}, setTimeout, clearTimeout, Promise };
for (const file of ["audio-sync", "kjv-audio", "bibles/KJV"]) {
  vm.runInNewContext(readFileSync(new URL("../assets/" + file + ".js", import.meta.url), "utf8"), context);
}
const { BibleAudioSync: sync, kjvAudio, BIGSCREEN_BIBLE_KJV: bible } = context.window;
const catalog = Object.entries(kjvAudio.chapters);
const omissions = [];
const lastEnd = new Map();
for (const [reference, row] of catalog) {
  const part = sync.chapter(kjvAudio, reference);
  assert.ok(part, reference);
  assert.ok(part.start >= (lastEnd.get(row[0]) || 0), reference);
  lastEnd.set(row[0], part.end);
  if (part.supplement) {
    assert.ok(part.supplement.reader && part.supplement.book);
    assert.equal(part.url, "https://archive.org/download/" + part.supplement.url);
  } else {
    assert.ok(Number.isInteger(row[0]) && row[0] > 0 && row[0] <= 127);
  }
  assert.equal(row.length, bible.chapters[reference].verses.length + 2, reference);
  assert.equal(part.timings[0][1], 0);
  assert.match(part.url, /^https:\/\/archive\.org\/download\/[a-z0-9_]+_librivox\/[a-z0-9_-]+_64kb\.mp3$/);
  let last = -1;
  for (const [n, start] of part.timings) {
    assert.equal(bible.chapters[reference].verses[n - 1].n, n, reference);
    assert.ok(start > last && start < part.end - part.start, reference + ":" + n);
    last = start;
  }
  for (const n of part.missing) omissions.push(reference + ":" + n);
}
assert.deepEqual(Object.keys(kjvAudio.chapters), Object.keys(bible.chapters));
assert.equal(sync.chapter(kjvAudio, "Exodus 22").supplement.reader, "Darren L. Slider");
assert.equal(catalog.length, 1189);
assert.deepEqual(omissions, []);
assert.equal(catalog.reduce((sum, [, row]) => sum + row.length - 2, 0), 31102);
assert.equal(sync.chapter(kjvAudio, "2 Timothy 4").supplement.reader, "David Lawrence");
assert.equal(sync.chapter(kjvAudio, "Unknown 1"), null);
const john = sync.chapter(kjvAudio, "John 3");
assert.ok(Math.abs(john.start + john.timings[15][1] - 889.48) < .3);
console.log("KJV chapter order, verse alignment, omissions and recording coverage passed.");

const audio = Object.assign(new EventTarget(), {
  readyState: 0, currentTime: 0, duration: 700, paused: true, playbackRate: 1,
  pause() { this.paused = true; this.dispatchEvent(new Event("pause")); },
});
let advances = 0;
const clock = sync.createClock(audio, () => advances++);
const fire = name => audio.dispatchEvent(new Event(name));
try {
  clock.setSegment({ start: 110, end: 200 });
  assert.equal(clock.duration, 90);
  assert.equal(clock.currentTime, 0);
  audio.readyState = 1;
  fire("loadedmetadata");
  assert.equal(audio.currentTime, 110);
  clock.currentTime = 35;
  assert.equal(audio.currentTime, 145);
  assert.equal(clock.currentTime, 35);
  fire("loadedmetadata");
  assert.equal(audio.currentTime, 145, "Late metadata must not undo Play from here");
  audio.paused = false;
  fire("play");
  audio.currentTime = 201;
  fire("timeupdate");
  fire("timeupdate");
  assert.equal(clock.currentTime, 90);
  assert.equal(advances, 1);
  assert.equal(audio.paused, true);
  audio.paused = false;
  fire("play");
  assert.equal(audio.currentTime, 110, "Replay the same chapter");
  clock.setSegment({ start: 210, end: 270 });
  fire("loadedmetadata");
  assert.equal(audio.currentTime, 210);
  clock.setSegment(null);
  assert.equal(clock.duration, 700);
  clock.currentTime = 7;
  assert.equal(audio.currentTime, 7);
  assert.equal(clock.currentTime, 7);
} finally {
  clock.dispose();
}
console.log("Chapter-relative clock, seek, replay, automatic advance and source switching passed.");

const starts = [[1, 3], [2, 15]];
const position = seconds => sync.presentationPosition(starts, seconds, 24, () => ["One two", "three"]);
assert.equal(position(2), null);
assert.equal(position(3).verse, 1);
assert.equal(position(10.99).part, 0);
assert.equal(position(11).part, 1);
assert.equal(position(15).part, 0);
assert.equal(position(21).part, 1);
assert.equal(position(24).verse, 2);
console.log("Big Screen page timing and chapter boundaries passed.");

// Exercise the native volume path without depending on an iPhone audio session.
// Build 23 injects a synchronous listener handle. Other adapters return a promise.
for (const asyncListener of [false, true]) {
  const commands = [];
  let deliver, removed = false;
  Object.assign(context, { EventTarget, Event, crypto: { randomUUID: () => String(commands.length) } });
  const locked = { get volume() { return 1; }, set volume(value) {} };
  assert.equal(sync.narrationTransport(locked), locked);
  context.window.Capacitor = {
    getPlatform: () => "ios", isPluginAvailable: () => true,
    Plugins: { BSBVoicePlayer: {
      async control(command) { commands.push(command); },
      addListener(name, fn) {
        deliver = fn;
        const handle = { remove: () => { removed = true; } };
        return asyncListener ? Promise.resolve(handle) : handle;
      },
    } },
  };

  const transport = sync.narrationTransport(locked);
  transport.volume = .65;
  transport.src = "https://example.org/a.mp3";
  transport.setChapter("John 3", "KJV", { start: 10, end: 25 });
  await transport.play();
  const first = commands[0].id;
  assert.equal(commands[0].reference, "John 3");
  assert.equal(commands[0].edition, "KJV");
  assert.equal(commands[0].start, 10);
  assert.equal(commands[0].volume, .65);
  transport.onloadedmetadata = () => { transport.currentTime = 12; };
  deliver({ type: "ready", duration: 40, id: first });
  assert.deepEqual(commands.map(c => c.action), ["load", "seek", "play"]);
  deliver({ type: "timeupdate", time: 0, id: first, revision: 0 });
  assert.equal(transport.currentTime, 12);
  deliver({ type: "seeked", time: 12, id: first, revision: 1 });
  assert.equal(transport.seeking, false);
  transport.setChapter("John 4", "KJV", { start: 25, end: 40 });
  assert.equal(commands.at(-1).action, "chapter");
  assert.equal(commands.at(-1).reference, "John 4");
  assert.equal(commands.at(-1).end, 40);
  transport.muted = true;
  assert.equal(commands.at(-1).volume, 0);
  transport.muted = false;
  assert.equal(commands.at(-1).volume, .65);
  const beforeBoundary = commands.length;
  transport.setBoundary(20);
  assert.equal(commands.length, beforeBoundary + 1);
  assert.equal(commands.at(-1).action, "boundary");
  assert.equal(commands.at(-1).end, 20);
  transport.setSleep(90000, [10, 20]);
  assert.equal(commands.at(-1).action, "sleep");
  assert.equal(commands.at(-1).deadline, 90000);
  assert.equal(commands.at(-1).end, 0);
  transport.setBoundary(20);
  assert.equal(commands.at(-2).action, "sleep");
  assert.equal(commands.at(-2).deadline, 0, "Clear the old wall-clock timer");
  assert.equal(commands.at(-1).action, "boundary");
  assert.equal(commands.at(-1).end, 20);
  assert.ok(!commands.some(c => c.action === "sleep" && c.end > 0),
    "Legacy iOS fades every sleep end, regardless of fadeSeconds");
  deliver({ type: "sleepstop", id: first, time: 20 });
  assert.equal(transport.paused, true);
  assert.equal(transport.currentTime, 20);
  transport.src = "https://example.org/b.mp3";
  await transport.play();
  deliver({ type: "ended", id: first });
  assert.equal(transport.paused, false);
  transport.removeAttribute("src");
  transport.dispose();
  await Promise.resolve();
  assert.ok(removed);
  delete context.window.Capacitor;
}
console.log("Native narration gain, metadata seek and source isolation passed.");
