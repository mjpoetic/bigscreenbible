import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const context = vm.createContext({
  window: {}, document: { addEventListener() {} },
  customElements: { define() {} }, HTMLElement: class {},
});
for (const name of ["topic-data", "scripture-for-you-data", "scripture-for-you", "bibles/BSB"]) {
  vm.runInContext(readFileSync(new URL(`../assets/${name}.js`, import.meta.url), "utf8"), context);
}
const { scriptureForYou: { analyze }, scriptureReflections, bibleTopics, BIGSCREEN_BIBLE_BSB } = context.window;
assert.equal(scriptureReflections.length, 40);
assert.equal(new Set(scriptureReflections.map(item => item.topic)).size, 40);
for (const entry of scriptureReflections) {
  for (const name of [entry.topic, ...entry.related]) assert.ok(bibleTopics[name]?.length, name);
  for (const [ref, description] of [...entry.readings, entry.story]) {
    assert.ok(description);
    const [key, range] = ref.split(":");
    const [start, end = start] = range.split("-").map(Number);
    assert.ok(start > 0 && end >= start);
    for (let n = start; n <= end; n++) {
      assert.ok(BIGSCREEN_BIBLE_BSB.chapters[key]?.verses.find(v => v.n === n)?.text, ref);
    }
  }
  assert.ok(entry.prayer.endsWith("Amen.") && entry.step && entry.title && entry.reflection);
}
for (const [text, topic] of Object.entries({
  "What should I do? I’m feeling depressed": "Depression",
  "I don't feel worthy": "Self worth",
  "I feel like I'm not good enough": "Self worth",
  "Why would God love someone like me?": "Self worth",
  "Does God really care about me?": "Self worth",
  "I don't think I matter": "Self worth",
  "My daughter passed away": "Grief",
  "I'm not depressed, I'm anxious": "Anxiety",
  "I feel alone": "Loneliness",
  "I am losing my faith": "Doubt",
  "I lost my job": "Work",
  "I feel far from God": "Seeking God",
  "I want to know Jesus": "Salvation",
  "I have no hope": "Hope",
  "I don't know what to do": "Decisions",
  "How can I pray?": "Prayer",
})) assert.deepEqual([...analyze(text).choices], [topic], text);
assert.deepEqual([...analyze("I’m feeling depressed and lonely").choices], ["Depression", "Loneliness"]);
assert.deepEqual([...analyze("I’m not depressed").choices], []);
assert.deepEqual([...analyze("something unfamiliar", true).choices], []);
assert.ok(analyze('"I feel lonely"').exact);
for (const text of ["John 3:16", "What does the Bible say about anxiety?", "Who built the ark?",
  "love", "The Lord is my shepherd", "I am the way", '"fear not"', "What is faith?", "verses on depression"]) {
  assert.equal(analyze(text), null, text);
}
for (const text of ["I'm depressed and want to hurt myself", "I wish I were dead", "“I want to die”",
  "I don't want to be here anymore", "self-harm", "my friend is suicidal", "I want to end my life",
  "I can't go on", "I took too many pills", "I'm not safe at home", "my husband hits me",
  "I want to kill someone", "everybody is better off without me", "I’m in immediate danger"]) {
  assert.equal(analyze(text)?.urgent, true, text);
}
console.log("Checked 40 reflections, all passages and topics, phrase matching and urgent support.");
