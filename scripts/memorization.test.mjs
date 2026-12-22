import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const source = readFileSync(new URL('../assets/bible-app.js', import.meta.url), 'utf8');
const storage = new Map();
const notices = [];
let toastAction;
const chapter = { verses: [{ n: 16, BSB: 'For God so loved the world.', KJV: 'For God so loved the world,' }, { n: 17, BSB: 'For God did not send His Son.' }] };
const context = {
  updateStudyIndicators() {},
  translations: [{ code: 'BSB', name: 'Berean Standard Bible' }, { code: 'KJV', name: 'King James Version' }],
  icons: { chevronLeft: '<svg></svg>' },
  accountDataOwner: () => 'guest',
  localStorage: { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) },
  state: { versions: ['BSB'], mode: 'reader', memoryPractice: null },
  escapeHtml: value => String(value),
  showToast(text, options) { notices.push(text); toastAction = options; },
  render() {}, switchMode(mode) { context.state.mode = mode; },
  bibleData: { 'John 3': chapter },
  parsePassageReference: reference => /^John 3(?::|$)/.test(reference) ? { key: 'John 3', hasExplicitVerses: reference.includes(':') } : null,
  formatReferenceLabel: (key, numbers) => `${key}:${numbers.join(',')}`,
  translationDisplayCode: code => code,
  isRemoteTranslation: code => code === 'NIV',
  async loadBibleVersion() {}, async ensureRemoteBibleVersion() {}, rebuildBibleData() {},
  remoteVersionData: new Map(), remoteVersionLoadKey: (version, key) => `${version}:${key}`,
};
context.translationCodes = context.translations.map(item => item.code);
vm.createContext(context);
vm.runInContext(source.slice(source.indexOf('function recentBibleVersions()'), source.indexOf('function recentVersionButtons(')), context);
vm.runInContext(source.slice(source.indexOf('function memoryPassages()'), source.indexOf('function reader(chapterChange')), context);
await context.addMemoryPassage('John 3:16-17');
assert.equal(context.memoryPassages().length, 1);
assert.equal(context.memoryPassages()[0].text, 'For God so loved the world. For God did not send His Son.');
assert.equal(context.state.mode, 'reader');
assert.equal(context.state.memoryPractice, null);
assert.match(notices.at(-1), /added to Memorize/);
assert.equal(toastAction.actionLabel, 'Start Memorizing');
await context.addMemoryPassage('John 3:16-17');
assert.equal(context.memoryPassages().length, 1, 'Repeated additions retain one progress record');
assert.match(notices.at(-1), /already in Memorize/);
await toastAction.action();
assert.equal(context.state.mode, 'memorize');
assert.equal(context.state.memoryPractice.id, context.memoryPassages()[0].id);
context.state.memoryPractice = null;
await context.addMemoryPassage('John 3:16', 'KJV', { submitButton: { isConnected: false } });
assert.equal(context.memoryPassages().length, 2, 'Translations have independent records');
assert.equal(context.state.memoryPractice.id, 'KJV:John 3:16', 'Save & practice still starts immediately');
await context.addMemoryPassage('John 3:16-18');
assert.equal(context.memoryPassages().length, 2, 'Missing verses never save a partial passage');
await context.addMemoryPassage('John 3:16', 'NIV');
assert.equal(context.memoryPassages().length, 2, 'Unavailable translation never falls back to another wording');
const id = context.memoryPassages()[0].id;
context.startMemoryPractice(id, 'read');
const dashboard = context.memoryLibraryMarkup(context.memoryPassages());
assert.match(dashboard, /id="memoryNextTitle"[^>]*>.*class="memory-passage-progress"/);
assert.match(dashboard, /class="memory-saved-face".*<progress class="memory-mini-progress"/);
const readMarkup = context.memorizationView();
for (const verse of context.memoryPassages()[0].verseTexts) assert.ok(readMarkup.includes(verse));
assert.match(readMarkup, /data-memory-translation="BSB:John 3:16,17"/);
assert.match(readMarkup, /data-memory-read-verse="16" aria-label="Mark verse 16 as read" aria-disabled="false"/);
assert.match(readMarkup, /data-memory-read-verse="17" aria-label="Mark verse 17 as read" aria-disabled="false"/);
assert.doesNotMatch(readMarkup, /memory-verse-check|<progress/);
assert.match(readMarkup, /data-memory-library>.*My passages<\/button>/);
assert.doesNotMatch(readMarkup, /data-memory-reveal/);
assert.match(readMarkup, /data-memory-review="again"/);
assert.match(readMarkup, /data-memory-review="recalled"/);
context.markMemoryVerses(context.memoryPassages()[0], 'read', [16]);
assert.match(context.memorizationView(), /data-memory-read-verse="16" aria-label="Verse 16 read" aria-disabled="true".*✓.*>16</);
assert.match(context.memorizationView(), /data-memory-read-verse="17" aria-label="Mark verse 17 as read" aria-disabled="false"/);
for (const stage of ['recall', 'order', 'hide', 'letters']) {
  context.startMemoryPractice(id, stage);
  assert.match(context.memorizationView(), /data-memory-reveal>Reveal passage/);
  context.state.memoryPractice.revealed = true;
  assert.match(context.memorizationView(), /data-memory-reveal>Hide passage again/);
}
context.startMemoryPractice(id, 'recall');
assert.match(context.memorizationView(), /<textarea[^>]*data-memory-transcript/);
assert.doesNotMatch(context.memorizationView(), /For God so loved the world/);
assert.equal(context.memoryRecallFeedback('For God so loved the world!', ['For', 'God', 'so', 'loved', 'the', 'world.'], 'BSB').matched, true);
assert.match(context.memoryRecallFeedback('For God so loved the earth', ['For God so loved the world'], 'KJV').message, /difference is at word 6.*KJV/);
assert.match(context.memoryRecallFeedback('For God', ['For God so loved'], 'BSB').message, /ends before word 3/);
assert.doesNotMatch(context.memorizationView(), /data-memory-verse-label/);
context.state.memoryPractice.revealed = true;
assert.match(context.memorizationView(), /data-memory-verse-label="16".*For God so loved the world/);
context.startMemoryPractice(id, 'order');
const orderPractice = context.state.memoryPractice;
assert.equal(orderPractice.sequence.unit, 'phrase');
assert.equal(orderPractice.sequence.tiles.join(' '), context.memoryPassages()[0].text);
assert.equal(orderPractice.order.length, 2);
assert.equal(orderPractice.order[0], 1, 'The bank starts out of order');
assert.equal(context.placeMemoryOrderTile(orderPractice, 1), false);
assert.equal(orderPractice.chosen.length, 0);
assert.match(orderPractice.feedback, /different phrase/);
assert.equal(context.placeMemoryOrderTile(orderPractice, 0), true);
assert.match(context.memoryOrderMarkup(orderPractice), /memory-order-confirmed.*✓/);
context.recordMemoryExerciseProgress(context.memoryPassages()[0], orderPractice);
assert.equal(context.memoryPassages()[0].verseProgress[16], 5);
assert.equal(context.memoryPassages()[0].verseProgress[17], undefined);
assert.doesNotMatch(context.memorizationView(), /data-memory-verse-label/);
assert.doesNotMatch(context.memoryVerseLabel(context.memoryPassages()[0], 16, 'recall'), /memory-verse-check/);
assert.equal(context.placeMemoryOrderTile(orderPractice, 1), true);
assert.equal(orderPractice.feedback, "Verses 16,17 complete");
context.recordMemoryExerciseProgress(context.memoryPassages()[0], orderPractice);
assert.equal(context.memoryPassages()[0].verseProgress[17], 4);
assert.match(context.memoryOrderMarkup(orderPractice), /Practice again/);
assert.equal(context.placeMemoryOrderTile(orderPractice, 1), false, 'A placed tile cannot be reused');
assert.equal(context.memoryOrderTiles({ reference: 'John 3:16–17', text: context.memoryPassages()[0].text }).tiles.length, 2, 'Older passages use punctuation for phrase boundaries');
context.startMemoryPractice(context.memoryPassages()[1].id, 'order');
assert.equal(context.state.memoryPractice.sequence.unit, 'word');
assert.equal(context.state.memoryPractice.order.length, 6);
const duplicates = { sequence: { unit: 'word', tiles: ['God', 'is', 'God'] }, order: [2, 0, 1], chosen: [] };
assert.equal(context.placeMemoryOrderTile(duplicates, 2), true, 'Identical displayed words are interchangeable');
const repeated = { sequence: { unit: 'word', tiles: ['That', 'if', 'that,', 'the', 'Lord', 'the.'] }, order: [2, 1, 0, 5, 4, 3], chosen: [] };
for (const tile of repeated.order) assert.equal(context.placeMemoryOrderTile(repeated, tile), true);
assert.match(context.memoryOrderMarkup(repeated), /That .*that, .*the\./, 'Confirmed words use the passage’s original punctuation and case');
assert.equal(context.memoryWordHint('world,', 1, 'letters'), 'w＿＿＿＿,');
assert.equal(context.memoryWordHint('God', 0, 'hide'), '＿＿＿');
for (const word of ['the', 'of', 'and', 'unto', 'not', 'His']) assert.equal(context.memoryWordNeedsAnswer(word, 1, 'hide'), false);
for (const word of ['eternal', 'life', 'love', 'faith', 'God', 'shepherd', 'strength']) {
  assert.equal(context.memoryWordNeedsAnswer(word, 0, 'hide'), true);
  assert.equal(context.memoryWordNeedsAnswer(word, 1, 'hide'), true);
}
assert.equal(context.memoryWordHint('God', 1, 'hide'), '＿＿＿');
for (let i = 0; i < 8; i++) {
  context.state.memoryPractice = null;
  context.startMemoryPractice(id, 'read');
  context.reviewMemoryPassage(id, true);
}
assert.equal(context.memoryPassages()[0].interval, 30);
assert.ok(context.memoryPassages()[0].due > Date.now());
context.state.memoryPractice = null;
context.startMemoryPractice(id, 'read');
const reviewing = context.state.memoryPractice;
context.reviewMemoryPassage(id, false);
assert.equal(context.memoryPassages()[0].interval, 1);
assert.equal(context.state.memoryPractice, reviewing);
assert.match(context.memorizationView(), /Review saved · due tomorrow/);
const tomorrow = context.memoryPassages()[0].due;
context.reviewMemoryPassage(id, false);
assert.equal(context.memoryPassages()[0].due, tomorrow);
context.reviewMemoryPassage(id, true);
assert.equal(context.memoryPassages()[0].interval, 30, 'Changing the outcome uses the original interval');
const successfulDue = context.memoryPassages()[0].due;
context.reviewMemoryPassage(id, true);
assert.equal(context.memoryPassages()[0].due, successfulDue);
assert.equal(context.memoryPassages()[0].reviews, 9);
context.startMemoryPractice(id, 'hide');
let practice = context.state.memoryPractice;
assert.equal(context.memoryWordNeedsAnswer('God', 1, 'hide'), true);
assert.equal(context.memoryWordNeedsAnswer('For', 0, 'hide'), false);
assert.equal(context.memoryWordNeedsAnswer('—', 1, 'letters'), false);
assert.equal(context.normalizeMemoryAnswer('  GOD! '), 'god');
assert.equal(context.normalizeMemoryAnswer('age-during'), 'ageduring');
assert.equal(context.normalizeMemoryAnswer('Ｆｏｒ'), 'for');
practice.answers = { 1: 'god!', 3: 'wrong' };
context.checkMemoryAnswers();
assert.equal(practice.results[1], true);
assert.equal(practice.results[3], false);
assert.equal(practice.results[5], null, 'An empty answer is incomplete rather than incorrect');
assert.match(practice.feedback, /^1 of 6 missing words correct/);
assert.match(context.memoryTypingMarkup(context.memoryPassages()[0].text.split(/\s+/), practice), /data-memory-result="incomplete"/);
assert.match(context.memoryTypingMarkup(context.memoryPassages()[0].text.split(/\s+/), practice), /○ Incomplete/);
assert.equal(practice.answers[3], 'wrong', 'Checking retains drafts for correction');
const words = context.memoryPassages()[0].text.split(/\s+/);
const firstVerseWords = context.memoryPassages()[0].verseTexts[0].split(/\s+/);
firstVerseWords.forEach((word, index) => { if (context.memoryWordNeedsAnswer(word, index, 'hide')) practice.answers[index] = word; });
context.checkMemoryAnswers();
assert.equal(context.memoryPassages()[0].verseProgress[16], 13, 'Typing completes a verse independently');
assert.match(context.memorizationView(), /data-memory-verse-label="16".*Verse 16 complete in this mode.*memory-verse-circle is-complete.*✓/);
assert.match(context.memorizationView(), /data-memory-verse-label="17".*aria-label="Verse 17".*memory-verse-circle/);
assert.equal(context.memoryPassages()[0].verseProgress[17], 4, 'Unanswered verses keep their previous progress');
words.forEach((word, index) => { if (context.memoryWordNeedsAnswer(word, index, 'hide')) practice.answers[index] = word.toUpperCase(); });
context.checkMemoryAnswers();
assert.match(practice.feedback, /all 6 missing words correctly/);
for (const control of ['data-memory-hint', 'data-memory-check-typing']) {
  assert.match(context.memorizationView(), new RegExp(`<button[^>]*${control} disabled>`));
}
context.startMemoryPractice(id, 'letters');
practice = context.state.memoryPractice;
context.checkMemoryAnswers();
assert.match(practice.feedback, /^0 of 13/);
assert.doesNotMatch(context.memorizationView(), /<button[^>]*data-memory-(?:hint|check-typing) disabled>/);
words.forEach((word, index) => practice.answers[index] = word);
context.checkMemoryAnswers();
assert.match(practice.feedback, /all 13 missing words correctly/);
assert.match(context.memorizationView(), /<button[^>]*data-memory-hint disabled>/);
assert.match(context.memorizationView(), /<button[^>]*data-memory-check-typing disabled>/);
assert.equal(context.memoryPassages()[0].reviews, 9, 'Checking words does not automatically award a review');
assert.deepEqual({ ...context.memoryPassages()[0].verseProgress }, { 16: 29, 17: 28 });
context.startMemoryPractice(id, 'recall');
context.reviewMemoryPassage(id, true);
assert.match(context.memorizationView(), /Review saved · next review in 30 days/);
assert.equal(context.memoryPassages()[0].reviews, 9, 'Changing modes does not start a second review');
let current = context.memoryPassages()[0];
context.markMemoryVerses(current, 'read', [16, 17]);
current = context.memoryPassages()[0];
assert.deepEqual({ ...current.verseProgress }, { 16: 31, 17: 31 });
const summaryExample = { ...current, reference: 'John 3:16', verseProgress: { 16: 29 } };
const stageProgress = context.memoryStageProgress(summaryExample);
assert.equal(context.memoryRemainingModes(stageProgress), 'Still to complete: Recall');
assert.match(context.memoryStageButtonContent(stageProgress[0]), /memory-stage-check.*✓/);
assert.match(context.memoryPassageMeter(summaryExample, { ring: true }), /80%/);
assert.equal(context.memoryRemainingModes(context.memoryStageProgress(current)), 'All practice modes complete.');
const partialExample = { ...current, verseProgress: { 16: 1 } };
assert.match(context.memoryStageButtonContent(context.memoryStageProgress(partialExample)[0]), /1\/2/);
assert.deepEqual({ ...context.mergeMemoryPassages(
  [{ ...current, verseProgress: { 16: 1 }, updatedAt: 100 }],
  [{ ...current, verseProgress: { 16: 2, 17: 4 }, updatedAt: 200 }],
)[0].verseProgress }, { 16: 3, 17: 4 }, 'Sync preserves method completions from both devices');
const changeTranslation = (version) => context.addMemoryPassage('John 3:16-17', version, {
  switchPractice: { sourceId: context.state.memoryPractice.id, previous: context.state.memoryPractice, stage: 'order', isCurrent: () => true },
});
context.startMemoryPractice(id, 'order');
const originalPractice = context.state.memoryPractice;
await changeTranslation('KJV');
assert.equal(context.state.memoryPractice, originalPractice, 'A missing verse leaves the old exercise intact');
assert.equal(context.memoryPassages().length, 2);
chapter.verses[1].KJV = 'For God sent his Son.';
context.chooseMemoryTranslation = async () => 'cancel';
await changeTranslation('KJV');
assert.equal(context.state.memoryPractice, originalPractice);
assert.equal(context.memoryPassages().length, 2);
context.chooseMemoryTranslation = async () => 'keep';
await changeTranslation('KJV');
assert.equal(context.state.memoryPractice.id, 'KJV:John 3:16,17');
assert.equal(storage.get('lw_recent_bible_versions'), 'KJV,BSB');
assert.equal(context.state.memoryPractice.stage, 'read');
const switched = context.memoryPassages().find(item => item.id === context.state.memoryPractice.id);
assert.equal(switched.verseProgress, undefined);
assert.equal(switched.due, 0);
assert.equal(switched.reviews, 0);
assert.equal(context.memoryPassages().length, 3);
context.chooseMemoryTranslation = async () => 'cancel';
await changeTranslation('BSB');
assert.equal(context.state.memoryPractice.id, id);
assert.deepEqual({ ...context.memoryPassages()[0].verseProgress }, { 16: 31, 17: 31 });
context.saveMemoryPassages([{ ...switched, deleted: true, updatedAt: Date.now() }]);
context.chooseMemoryTranslation = async () => 'replace';
await changeTranslation('KJV');
assert.equal(context.memoryPassages().length, 2);
assert.ok(context.mergeMemoryPassages(context.captureMemoryPassages(), [current]).find(item => item.id === id).deleted);
assert.equal(context.state.memoryPractice.stage, 'read');
assert.equal(context.memoryPassages().find(item => item.id === switched.id).verseProgress, undefined);
await changeTranslation('BSB');
assert.equal(context.memoryPassages().length, 2);
context.state.memoryPractice = null;
chapter.verses = Array.from({ length: 24 }, (_, i) => ({ n: i + 1, BSB: `Word number ${i + 1}.` }));
await context.addMemoryPassage('John 3', 'BSB', { submitButton: { isConnected: false } });
const longId = context.state.memoryPractice.id;
assert.equal(context.state.memoryPractice.rows.length, 24, 'Read shows the full chapter');
context.startMemoryPractice(longId, 'order');
practice = context.state.memoryPractice;
assert.equal(practice.groupCount, 6);
assert.equal(practice.words.join(' '), 'Word number 1. Word number 2. Word number 3. Word number 4.');
for (let index = 0; index < practice.sequence.tiles.length; index++) assert.equal(context.placeMemoryOrderTile(practice, index), true);
assert.match(practice.feedback, /complete$/);
context.recordMemoryExerciseProgress(context.memoryPassages().find(item => item.id === longId), practice);
assert.deepEqual({ ...context.memoryPassages().find(item => item.id === longId).verseProgress }, { 1: 4, 2: 4, 3: 4, 4: 4 });
context.startMemoryPractice(longId, 'order', 1);
assert.equal(context.state.memoryPractice.rows[0].number, 5);
context.state.memoryPractice = null;
context.startMemoryPractice(longId, 'order');
assert.equal(context.state.memoryPractice.rows[0].number, 5, 'Resumes the group after reopening');
context.startMemoryPractice(longId, 'letters', 2);
practice = context.state.memoryPractice;
assert.equal(practice.rows[0].number, 9);
assert.equal(practice.rows[0].wordStart, 0);
practice.rows[0].words.forEach((word, index) => { practice.answers[index] = word; });
context.checkMemoryAnswers();
assert.match(context.memorizationView(), /data-memory-verse-label="9".*Verse 9 complete in this mode.*memory-verse-circle is-complete.*✓/);
assert.match(context.memorizationView(), /data-memory-verse-label="10".*aria-label="Verse 10".*memory-verse-circle/);
assert.doesNotMatch(context.memorizationView(), /data-memory-read-verse/);
assert.doesNotMatch(context.memorizationView(), /data-memory-verse-label="(?:8|13)"/);
context.startMemoryPractice(longId, 'hide');
assert.equal(context.state.memoryPractice.rows[0].number, 1, 'Each mode resumes independently');
const verboseRows = Array.from({ length: 5 }, (_, index) => ({ number: index + 1, text: 'text', words: Array(55).fill('word') }));
assert.equal(context.memoryPracticeGroups(verboseRows, 'hide').length, 5, 'Long verses use smaller groups');
context.startMemoryPractice(longId, 'hide');
practice = context.state.memoryPractice;
practice.chooseWords = true;
const longItem = context.memoryPassages().find(item => item.id === longId);
assert.match(context.memorizationView(), /Choices for the current blank in verse 1/);
const activeIndex = context.memoryChoiceIndex(practice);
const choices = context.memoryWordChoices(practice, activeIndex);
const correctChoice = choices.indexOf(practice.words[activeIndex]);
assert.equal(new Set(choices.map(context.normalizeMemoryAnswer)).size, choices.length);
assert.equal(context.chooseMemoryWord(longItem, practice, (correctChoice + 1) % choices.length), false);
assert.equal(context.memoryChoiceIndex(practice), activeIndex);
assert.equal(context.chooseMemoryWord(longItem, practice, correctChoice), true);
assert.equal(practice.results[activeIndex], true);
assert.ok(context.memoryChoiceIndex(practice) > activeIndex);
const legacyId = 'KJV:John 3:1-2';
const old = { id: legacyId, version: 'KJV', reference: 'John 3:1-2', chapter: 'John 3', text: 'Legacy words. Another verse.', verseProgress: { 1: 1 } };
context.saveMemoryPassages([old]);
context.startMemoryPractice(legacyId, 'read');
assert.match(context.memorizationView(), /1 of 2 read/);
assert.match(context.memorizationView(), /data-memory-restore-verses/);
assert.doesNotMatch(context.memorizationView(), /data-memory-read-verse/);
context.document = { querySelector: () => null };
chapter.verses[0].KJV = 'Legacy words.';
chapter.verses[1].KJV = 'Another verse.';
await context.restoreMemoryVerseBreaks(context.state.memoryPractice);
assert.match(context.memorizationView(), /data-memory-read-verse="1" aria-label="Verse 1 read"/);
assert.match(context.memorizationView(), /data-memory-read-verse="2" aria-label="Mark verse 2 as read"/);
delete context.document;
const savedMemory = storage.get('lw_memory_passages');
storage.set('lw_memory_passages', '{invalid');
assert.equal(context.memoryPassages().length, 0);
context.localStorage.setItem = () => { throw new Error('Quota'); };
assert.equal(context.saveMemoryPassages([]), false);
assert.match(notices.at(-1), /Could not save/);
console.log('Memorization passage, translation, hints, review scheduling, and storage tests passed');

assert.equal(context.memoryAnswerResult('wrold', 'world'), 'close');
assert.equal(context.memoryAnswerResult('belives', 'believes'), 'close');
assert.equal(context.memoryAnswerResult('word', 'world'), false, 'Short different words are not accepted as typos');
assert.equal(context.memoryAnswerResult('God', 'Son'), false);
assert.equal(context.memoryAnswerResult(' ', 'world'), null);
assert.equal(context.memoryAnswerResult('WORLD!', 'world'), true);
assert.equal(context.memoryAnswerResult('believes', '[believes'), true);
assert.equal(context.memoryAnswerResult('Him', 'Him]'), true);
assert.equal(context.memoryAnswerResult(']', 'Him]'), null);
assert.equal(context.memoryAnswerResult('wrong', 'world'), false);

storage.set('lw_memory_passages', savedMemory);
const swipeConstants = source.match(/^const horizontalSwipe(?:MaxMs|MinPx|Dominance) = .*;$/gm).join('\n');
vm.runInContext(swipeConstants + '\n' + source.slice(
  source.indexOf('function horizontalSwipeDirection('),
  source.indexOf('\n}', source.indexOf('function horizontalSwipeDirection(')) + 2,
), context);
let libraryFocusCount = 0;
context.document = { getElementById: () => ({ focus: () => libraryFocusCount++, scrollIntoView() {} }) };
context.window = { matchMedia: () => ({ matches: true }) };
const listeners = new Map();
context.bindMemoryBackSwipe({
  addEventListener: (type, listener) => listeners.set(type, listener),
  getBoundingClientRect: () => ({ left: 0 }),
});
const touch = (clientX, clientY) => ({ identifier: 1, clientX, clientY });
const swipe = (start, end, { editing = false, canceled = false } = {}) => {
  listeners.get('touchstart')({ touches: [start], target: { closest: () => editing } });
  listeners.get('touchmove')({ touches: [end] });
  if (canceled) listeners.get('touchcancel')();
  listeners.get('touchend')({ changedTouches: [end] });
};
context.startMemoryPractice(id, 'read');
for (const [start, end, options] of [
  [touch(80, 100), touch(165, 100)],
  [touch(18, 100), touch(25, 200)],
  [touch(18, 100), touch(40, 105)],
  [touch(18, 100), touch(105, 105), { editing: true }],
  [touch(18, 100), touch(105, 105), { canceled: true }],
]) {
  swipe(start, end, options);
  assert.equal(context.state.memoryPractice.id, id);
}
swipe(touch(18, 100), touch(105, 105));
assert.equal(context.state.memoryPractice, null);
assert.equal(libraryFocusCount, 1);

const recall = text => context.memoryRecallFeedback(text, ['For God so loved the world.'], 'BSB');
assert.equal(recall('FOR GOD so loved the world!').matched, true);
assert.equal(recall('For God loved the world').comparison.score, 83);
assert.match(recall('For God loved the world').comparison.markup, /<ins [^>]*>so<\/ins> loved the world/);
assert.match(recall('For God so loved the earth').comparison.markup, /<del>earth<\/del> <ins>world<\/ins>/);
assert.match(recall('For God so so loved the world').comparison.markup, /<del>so<\/del>/);
assert.equal(recall('extra '.repeat(100)).comparison.score, 0);
assert.equal(context.memoryRecallComparison(Array(3000).fill('test'), Array(3000).fill('test')), null);
assert.equal(context.memoryRecallFeedback("God’s WORD!", ["God's", "word"], 'BSB').matched, true);
const voicePractice = { words: ['The', 'Word'], transcript: 'The' };
assert.doesNotMatch(context.memoryRecallMarkup(voicePractice), /data-memory-speak/);
let sendProgress, finishSpeech, removed = 0;
const plugin = {
  async addListener(event, cb) { assert.equal(event, 'progress'); sendProgress = cb; return { remove() { removed++; } }; },
  start() { return new Promise(resolve => { finishSpeech = resolve; }); },
  async finish() { finishSpeech({ text: 'Word' }); },
  async cancel() { finishSpeech({ text: 'stale' }); },
};
context.Capacitor = { isPluginAvailable: name => name === 'BSBVoiceRecall', Plugins: { BSBVoiceRecall: plugin } };
assert.match(context.memoryRecallMarkup(voicePractice), /data-memory-speak/);
context.state.memoryPractice = voicePractice;
const control = { querySelector: () => control, setAttribute() {} };
const field = { value: 'The', form: control, dispatchEvent() { voicePractice.transcript = this.value; } };
context.document = { querySelector: () => field };
context.Event = Event;
const listening = context.toggleMemoryVoice(voicePractice);
await new Promise(resolve => setImmediate(resolve));
sendProgress({ text: 'Wor' });
assert.equal(field.value, 'The Wor');
assert.equal(field.readOnly, true);
await context.toggleMemoryVoice(voicePractice);
await listening;
assert.equal(field.value, 'The Word');
assert.equal(field.readOnly, false);
const cancelled = context.toggleMemoryVoice(voicePractice);
await new Promise(resolve => setImmediate(resolve));
context.cancelMemoryVoice();
sendProgress({ text: 'late transcript' });
await cancelled;
assert.equal(field.value, 'The Word');
assert.equal(removed, 2);
console.log('Voice Recall alignment, native controls, partial speech, final results and cancellation passed.');
