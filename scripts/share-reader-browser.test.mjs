import { strict as assert } from 'node:assert';
import { existsSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright-core';

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ serviceWorkers: 'block', reducedMotion: 'reduce', viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    const path = url.pathname === '/' ? 'index.html' : '.' + url.pathname;
    return url.origin === 'http://localhost' && existsSync(path) ? route.fulfill({ path }) : route.abort();
  });
  await page.addInitScript(() => {
    localStorage.setItem('lw_tutorial_seen', 'true');
    localStorage.setItem('lw_start_verse_of_day', 'false');
  });
  await page.goto('http://localhost/?mode=reader');
  await page.waitForSelector('.reader');
  await page.evaluate(() => {
    dismissStreakPopup();
    state.settingsOpen = true;
    state.settingsPage = 'sharing';
    render();
  });
  assert.equal(await page.locator('[data-settings-page-section="shareExtension"]').count(), 0);
  await page.evaluate(() => { window.bsbShareReaderV2 = true; render(); });
  const panel = page.locator('#mobileSettingsPopover');
  assert.equal(await panel.locator('#mobileShareReaderVersion').inputValue(), 'app');
  assert.equal(await panel.locator('#mobileShareReaderFallback option').count(), 13);
  await panel.locator('#mobileShareReaderVersionToggle').click();
  const search = page.locator('.bible-version-search:visible').first();
  await search.fill('World English Bible');
  await page.locator('[data-settings-choice-value="WEB"]:visible').first().click();
  await panel.locator('#mobileShareReaderFallback').selectOption('ASV', { force: true });
  await panel.locator('#mobileShareReaderRecents').click();
  const snapshotScript = readFileSync('ios/App/App/SceneDelegate.swift', 'utf8').match(/webView\?\.evaluateJavaScript\("""\n([\s\S]*?)\n        """\) \{ result/)[1];
  const snapshot = JSON.parse(await page.evaluate(snapshotScript)).shareReader;
  assert.equal(snapshot.preferred, 'WEB');
  assert.equal(snapshot.fallback, 'ASV');
  assert.equal(snapshot.showRecents, false);
  assert.equal(snapshot.showBadges, true);
  assert.notEqual(snapshot.versions[0], 'WEB');
  await page.evaluate(() => closeSettingsPopover());

  const initial = await page.evaluate(() => ({ bookmarks: state.bookmarks, notes: state.notes }));
  const ref = 'John 3:16-17, 19';
  const deliver = (id, kind, value, extra = {}) => page.evaluate(({ id, change }) =>
    window.bsbReceiveShareReaderChangeV2(JSON.stringify(change), id), { id, change: { kind, refs: [ref], value, owner: snapshot.owner, ...extra } });
  const read = key => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
  assert.equal(await deliver('range', 'bookmarks', ''), true);
  assert.deepEqual(await read('lw_bookmarks'), [...initial.bookmarks, ref]);
  assert.equal(await deliver('remove', 'bookmarks', 'remove'), true);
  assert.deepEqual(await read('lw_bookmarks'), initial.bookmarks);
  assert.equal(await deliver('range', 'bookmarks', ''), true);
  assert.deepEqual(await read('lw_bookmarks'), initial.bookmarks, 'A replay must not resurrect a removed bookmark');
  assert.equal(await deliver('range-note', 'notes', 'First', { base: '' }), true);
  for (const choice of ['keep', 'use']) {
    const pending = deliver('conflict-' + choice, 'notes', 'Shared edit', { base: 'Stale' });
    await page.locator('dialog[aria-label="Review note changes"] button[value="' + choice + '"]').click();
    assert.equal(await pending, true);
    assert.equal((await read('lw_notes'))[ref], choice === 'keep' ? 'First' : 'Shared edit');
  }
  assert.equal(await deliver('delete', 'notes', '', { base: 'Shared edit' }), true);
  assert.deepEqual(await read('lw_notes'), initial.notes);
  assert.equal(await deliver('list-1', 'list', 'Study'), true);
  assert.equal(await deliver('list-1', 'list', 'Study'), true);
  const lists = await read('lw_imported_passages_v1');
  assert.equal(lists.length, 1);
  assert.deepEqual(lists[0].refs, [ref]);
  assert.equal(await deliver('wrong-owner', 'bookmarks', '', { owner: 'different' }), 'defer');
  assert.deepEqual(await read('lw_bookmarks'), initial.bookmarks);
  assert.deepEqual(errors, []);
  console.log('Share settings, app snapshot, grouped bookmarks, replay, note conflicts, deletion, profile and list import passed.');
} finally {
  await browser.close();
}
