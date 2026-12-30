import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

import { appRelease } from './app-release.mjs';

const source = readFileSync(new URL('../assets/bible-app.js', import.meta.url), 'utf8');
const start = source.indexOf('function publishedAppAnnouncement(');
const end = source.indexOf('function syncAppUpdateNotification()', start);
const compare = source.slice(source.indexOf('function isPublishedAppVersionNewer('), source.indexOf('async function checkForAppUpdate('));
const storage = new Map();
let now = Date.UTC(2026, 11, 30, 12);
const context = vm.createContext({
  state: { appUpdateAvailable: true, mode: 'reader' },
  document: { visibilityState: 'visible' }, dataLoading: false, dataError: null,
  appAnnouncementMemory: {},
  localStorage: { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) },
  Date: { now: () => now },
});
vm.runInContext(source.slice(start, end) + compare, context);
const visible = () => context.shouldShowAppUpdateNotice();
const installed = '2026.12.30.4';
const announcement = (payload, current = installed) => context.publishedAppAnnouncement(payload, current, payload.version);
const routine = appRelease({ version: installed }, '2026.12.30.5');
assert.equal(routine.priority, 'routine');
assert.equal(announcement(routine), null);
assert.equal(announcement({ version: routine.version }), null, 'Legacy metadata stays quiet');
assert.equal(announcement({ version: routine.version, announcements: { critical: '2027.1.1', feature: 2 } }), null);
assert.throws(() => appRelease(routine, '2026.12.30.6', 'featre'), /priority/);
context.state.appUpdateAnnouncement = announcement(routine);
assert.equal(visible(), false, 'Routine patches never show a toast');
const feature = appRelease(routine, '2026.12.30.6', 'feature');
const patch = appRelease(feature, '2026.12.30.7');
assert.equal(announcement(patch).id, feature.version);
assert.equal(announcement(patch, feature.version), null, 'After installing the feature only a patch remains');
context.state.appUpdateAnnouncement = announcement(patch);
assert.equal(visible(), true);
for (const key of ['settingsOpen', 'accountOpen', 'focusMode', 'tutorialIntroVisible']) {
  context.state[key] = true;
  assert.equal(visible(), false, key);
  context.state[key] = false;
}
context.state.mode = 'big';
assert.equal(visible(), false, 'Presentations defer the notice');
context.state.mode = 'trivia';
for (const type of ['trivia', 'verse-order', 'book-sprint', 'reference-rush', 'word-search', 'crossword', 'hidden-word', 'verse-scramble']) {
  context.state.triviaGame = { type, complete: false };
  assert.equal(visible(), false, `${type} defers while active`);
  context.state.triviaGame.complete = true;
  assert.equal(visible(), true, `${type} allows notification after completion`);
}
context.state.mode = 'reader';
context.document.visibilityState = 'hidden';
assert.equal(visible(), false);
context.document.visibilityState = 'visible';
assert.equal(visible(), true, 'Returning to the page reveals a pending notice');
context.state.tutorialActive = true;
assert.equal(visible(), false);
context.state.tutorialActive = false;
context.state.appUpdateAvailable = false;
assert.equal(visible(), false);

context.state.appUpdateAvailable = true;
assert.equal(storage.size, 0, 'Deferred releases are not counted as shown');
assert.equal(context.appAnnouncementDelay(), 0);
context.rememberAppAnnouncement();
context.appAnnouncementMemory = {};
assert.equal(context.appAnnouncementDelay(), Infinity, 'Seen releases stay quiet after reopening');
const next = appRelease(patch, '2026.12.30.8', 'feature');
context.state.appUpdateAnnouncement = announcement(next);
now += 86400000 - 1;
assert.equal(context.appAnnouncementDelay(), 1, 'Rolling 24 hours, not midnight');
const critical = appRelease(next, '2026.12.30.9', 'critical');
const fix = appRelease(critical, '2026.12.30.10');
context.state.appUpdateAnnouncement = announcement(fix);
assert.equal(context.state.appUpdateAnnouncement.priority, 'critical');
assert.equal(context.appAnnouncementDelay(), 0, 'Critical announcements bypass the feature limit');
context.rememberAppAnnouncement();
assert.equal(context.appAnnouncementDelay(), Infinity);
assert.equal(announcement(fix, critical.version), null);
const urgent = appRelease(fix, '2026.12.30.11', 'critical');
context.state.appUpdateAnnouncement = announcement(urgent);
assert.equal(context.appAnnouncementDelay(), 0, 'Distinct urgent releases announce immediately');
context.state.appUpdateAnnouncement = announcement(next);
assert.equal(context.appAnnouncementDelay(), 1, 'Critical never resets the feature timer');
now++;
assert.equal(context.appAnnouncementDelay(), 0);
context.rememberAppAnnouncement();
context.state.appUpdateAnnouncement = announcement(feature);
assert.equal(context.appAnnouncementDelay(), Infinity, 'Stale tabs cannot repeat an older feature');
context.localStorage = null;
context.state.appUpdateAnnouncement = announcement(urgent);
context.rememberAppAnnouncement();
assert.equal(context.appAnnouncementDelay(), Infinity, 'In-memory fallback when storage is blocked');
console.log('Release priorities, persistent history, cooldown, critical override and quiet modes passed');
