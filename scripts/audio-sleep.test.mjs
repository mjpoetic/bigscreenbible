import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

let now = 1000, tick, gain, stops = 0, resumed, lastInBook = false;
const store = new Map();
const document = new EventTarget();
const env = { document, window: {}, Date: { now: () => now },
  localStorage: { getItem: k => store.get(k), setItem: (k,v) => store.set(k,v) },
  setInterval: fn => { tick = fn; return 1; }, clearInterval: () => { tick = null; } };
vm.runInNewContext(readFileSync(new URL("../assets/audio-sync.js",import.meta.url),"utf8"), env);
const { bindSleep, sleepPlan } = env.window.BibleAudioSync;
const starts = [[1,0],[2,10],[3,25],[4,38]];
const plan = { position: 5, duration: 60, rate: 2, deadline: 8500, now, starts, finish: true };
assert.equal(sleepPlan(plan).end, 25);
assert.equal(sleepPlan({ ...plan, finish: false }).gain, .5);
assert.equal(sleepPlan({ ...plan, boundary: true, deadline: 0 }).left, 27.5);
const nodes = {};
const presets = ["5","chapter","book"].map(sleep => ({dataset:{sleep}}));
const get = key => nodes[key] ||= { querySelector: get, querySelectorAll: () => presets, setAttribute() {}, scrollIntoView() {} };
const panel = { querySelector:get, classList:{ add(){},remove(){} } };
const audio = Object.assign(new EventTarget(), { paused:false, currentTime:12, duration:60, playbackRate:1, readyState:4 });
const options = {
  info: () => ({reference:"John 3", nextChapter:"John 4", edition:"BSB", recording:"souer",lastInBook}),
  valid: () => true, timings: () => starts, stop: () => { stops++; audio.paused = true; },
  notice(){}, resume: mark => { resumed = mark; }, fade: v => { gain = v; },
};
const sleep = bindSleep(panel,audio,audio,options);
assert.ok(!tick);
presets[0].onclick();
now += 292500;
tick();
assert.equal(gain,.5);
get("[data-extend]").onclick();
assert.equal(gain,1);
assert.match(get("[data-sleep-display]").textContent,/15:08/);
get("[data-cancel]").onclick();
assert.equal(tick,null);
assert.equal(stops,0);
get("input").value = "1";
get("form").onsubmit({ preventDefault(){} });
now += 60000;
tick();
assert.equal(stops,1);
get("[data-sleep-resume]").onclick();
assert.equal(resumed.seconds,12);
assert.equal(resumed.recording,"souer");
audio.paused=false;
get("[data-finish-verse]").checked=true;
presets[0].onclick();
now += 300000;
tick();
assert.equal(stops,1);
audio.currentTime=25;
tick();
assert.equal(stops,2);
presets[1].onclick();
assert.equal(sleep.chapterEnded(),true);
get("[data-sleep-resume]").onclick();
assert.equal(resumed.reference,"John 4");
assert.equal(resumed.seconds,0);
presets[2].onclick();
assert.equal(sleep.continueBook,true);
assert.equal(sleep.chapterEnded(),false);
lastInBook=true;
assert.equal(sleep.chapterEnded(),true);
assert.equal(stops,4);
presets[0].onclick();
sleep.beforeLoad();
now += 300001;
assert.equal(sleep.loaded(),false,"An expired timer must prevent playback after a slow load");
assert.equal(stops,5);
sleep.dispose();
assert.equal(tick,null);
console.log("Sleep timer fades, custom minutes, extend, cancel, resume, verse, chapter and book stops passed.");
