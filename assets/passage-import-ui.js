/* Website and native shells all enter the same review and saved-list workflow. */
(() => {
  const storageKey = 'lw_imported_passages_v1';
  if ('serviceWorker' in navigator && !window.Capacitor?.isNativePlatform?.()) {
    navigator.serviceWorker.register('./push-sw.js', { scope: './' }).catch(() => {});
  }
  let dialog, review = [], opener, generation = 0;
  let previewLoads = 0;
  const previewWaiters = [];
  const esc = value => escapeHtml(String(value));
  function readLists() {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || '[]');
      return Array.isArray(saved) ? saved.filter(item => item && typeof item.id === 'string' && typeof item.title === 'string' && Array.isArray(item.refs)).slice(0, 100) : [];
    } catch { return []; }
  }
  function writeLists(lists) {
    try { localStorage.setItem(storageKey, JSON.stringify(lists)); return true; }
    catch { showToast('The passage list could not be saved. Device storage may be full.'); return false; }
  }
  function shell(title) {
    generation++;
    if (!dialog) {
      dialog = document.createElement('dialog');
      dialog.className = 'passage-import-dialog';
      dialog.setAttribute('aria-labelledby', 'passageImportHeading');
      document.body.append(dialog);
      dialog.addEventListener('close', () => opener?.isConnected && opener.focus());
      dialog.addEventListener('keydown', event => event.stopPropagation());
    }
    if (!dialog.open) { opener = document.activeElement; dialog.showModal(); }
    dialog.innerHTML = `<header><h2 id="passageImportHeading">${esc(title)}</h2><button type="button" class="ghost-btn" data-import-close aria-label="Close imported passages">Close</button></header><div class="passage-import-body"></div>`;
    dialog.querySelector('[data-import-close]').onclick = () => dialog.close();
    dialog.querySelector('[data-import-close]').focus();
    dialog.scrollTop = 0;
    return dialog.querySelector('.passage-import-body');
  }
  function home() {
    const body = shell('Imported passages');
    body.innerHTML = `<p>Find Bible references in a devotional, message, or study text.</p><button class="primary-btn" data-import-new>Import from text</button><p class="muted">Lists are saved on this device. Your verse highlights, bookmarks, and notes use the usual app storage and sync settings.</p><div class="passage-import-saved">${readLists().map(list => `<article><button class="ghost-btn" data-import-list="${esc(list.id)}">${esc(list.title)} · ${list.refs.length} passages</button><button class="text-btn danger-text" data-import-delete="${esc(list.id)}" aria-label="Delete ${esc(list.title)}">Delete</button></article>`).join('') || '<p>No imported lists yet.</p>'}</div>`;
    body.querySelector('[data-import-new]').onclick = () => compose();
    body.querySelectorAll('[data-import-list]').forEach(button => button.onclick = () => showList(button.dataset.importList));
    body.querySelectorAll('[data-import-delete]').forEach(button => button.onclick = () => {
      if (!window.confirm('Delete this passage list? Your verse annotations will be kept.')) return;
      if (writeLists(readLists().filter(list => list.id !== button.dataset.importDelete))) home();
    });
  }
  function compose(text, reviewOnly = false, editingId = null, requestedAction = null) {
    const body = shell('Import from text');
    let draft = {};
    try { draft = JSON.parse(localStorage.getItem('lw_passage_import_draft') || '{}'); } catch {}
    requestedAction = requestedAction || draft.action || 'choose';
    body.innerHTML = `<label>List name<input id="passageImportTitle" maxlength="120" placeholder="My devotional passages"></label><label>Devotional or study text<textarea id="passageImportText" rows="9" maxlength="100000" placeholder="Paste text containing references such as Luke 1:37"></textarea></label><div class="passage-import-actions"><button class="primary-btn" data-import-find>Find passages</button><button class="ghost-btn" data-import-home>Saved lists</button><button class="ghost-btn" data-import-discard>Discard draft</button><label class="passage-import-file">Import a text file<input type="file" accept=".txt,text/plain" data-import-file></label></div><p role="status" data-import-status></p><div data-import-review></div>`;
    const input = body.querySelector('textarea');
    const title = body.querySelector('#passageImportTitle');
    input.value = text ?? draft.text ?? '';
    title.value = text != null ? String(text).split('\n').find(line => line.trim())?.slice(0, 120) || '' : draft.title || '';
    const remember = () => { try { localStorage.setItem('lw_passage_import_draft', JSON.stringify({ text: input.value, title: title.value, action: requestedAction })); } catch {} };
    input.oninput = () => { remember(); body.querySelector('[data-import-review]').replaceChildren(); };
    title.oninput = remember;
    body.querySelector('[data-import-home]').onclick = home;
    body.querySelector('[data-import-discard]').onclick = () => { localStorage.removeItem('lw_passage_import_draft'); compose(''); };
    body.querySelector('[data-import-file]').onchange = async event => {
      const file = event.target.files[0];
      if (!file) return;
      if (file.size > 400000) { body.querySelector('[data-import-status]').textContent = 'Please choose a smaller text file.'; return; }
      try { const value = await file.text(); if (value.length > 100000) throw new Error('Please import no more than 100,000 characters.'); input.value = value; input.oninput(); }
      catch (error) { body.querySelector('[data-import-status]').textContent = error.message; }
    };
    const find = (action = requestedAction) => {
      remember();
      body.querySelector('[data-import-review]').replaceChildren();
      if (dataLoading || !Object.keys(bibleData).length) { body.querySelector('[data-import-status]').textContent = 'Bible data is still loading. Please try again in a moment.'; return; }
      try { review = BSBPassageImport.extract(input.value, bookAliases, bibleData); }
      catch (error) { body.querySelector('[data-import-status]').textContent = error.message; return; }
      body.querySelector('[data-import-status]').textContent = review.length ? `${review.length} passages found. Review references before saving.` : 'No references found. Share or paste the devotional text itself; a webpage link alone does not include its text.';
      if (!reviewOnly && action === 'bookmarks') {
        const refs = review.filter(item => !item.error).map(item => item.ref);
        if (refs.length && review.every(item => !item.error)) {
          if (saveImportedBookmarks(refs)) { localStorage.removeItem('lw_passage_import_draft'); dialog.close(); }
          return;
        }
      }
      if (!reviewOnly && action === 'read') {
        const refs = review.filter(item => !item.error).map(item => item.ref);
        if (refs.length) {
          const lists = readLists();
          if (!editingId && lists.length >= 100) { body.querySelector('[data-import-status]').textContent = 'You have 100 saved lists. Delete a list before adding another.'; return; }
          const list = { id: crypto.randomUUID(), title: title.value.trim().slice(0, 120) || 'Imported passages', refs, createdAt: new Date().toISOString() };
          if (!writeLists([list, ...lists])) return;
          const invalid = review.filter(item => item.error).length;
          if (!invalid) localStorage.removeItem('lw_passage_import_draft');
          showList(list.id, input.value);
          if (invalid) showToast(`${invalid} invalid references omitted. Your original draft is saved for correction.`);
          return;
        }
      }
      const region = body.querySelector('[data-import-review]');
      const recognized = review.filter(item => !item.error);
      if (!reviewOnly && action === 'choose' && recognized.length) {
        region.innerHTML = `<p>${recognized.length} ${recognized.length === 1 ? 'passage' : 'passages'} ready.</p><div class="passage-import-actions"><button class="primary-btn" type="button" data-import-read>Read in Big Screen Bible</button><button class="ghost-btn" type="button" data-import-bookmarks>Save as bookmarks</button><button class="text-btn" type="button" data-import-review-references>Review references</button></div>`;
        region.querySelector('[data-import-read]').onclick = () => find('read');
        region.querySelector('[data-import-bookmarks]').onclick = () => find('bookmarks');
        region.querySelector('[data-import-review-references]').onclick = () => compose(input.value, true, editingId);
        return;
      }

      region.innerHTML = review.map((item, index) => `<article class="passage-import-candidate"><label><input type="checkbox" data-import-select="${index}" ${item.error ? 'disabled' : 'checked'}>Include passage</label><label>Reference<input data-import-correct="${index}" value="${esc(item.ref)}" aria-describedby="importIssue${index}"></label><p id="importIssue${index}" class="muted">${esc(item.error || `${item.verses.length} ${item.verses.length === 1 ? 'verse' : 'verses'}`)}</p><div data-import-preview="${index}"></div></article>`).join('') + (review.length ? '<div class="passage-import-actions"><button class="primary-btn" type="button" data-import-save>Read in Big Screen Bible</button><button class="ghost-btn" type="button" data-import-bookmark-selected>Save as bookmarks</button></div>' : '');
      region.querySelectorAll('[data-import-correct]').forEach(field => field.onchange = () => {
        const index = Number(field.dataset.importCorrect);
        let matches = [];
        try { matches = BSBPassageImport.extract(field.value, bookAliases, bibleData); } catch {}
        const item = matches.length === 1 && !matches[0].error ? matches[0] : null;
        const checkbox = region.querySelector(`[data-import-select="${index}"]`);
        checkbox.disabled = !item; checkbox.checked = Boolean(item);
        if (item) review[index] = item;
        region.querySelector(`#importIssue${index}`).textContent = item ? `${item.verses.length} verses` : 'Enter one valid reference, such as John 3:16–18.';
        const preview = region.querySelector(`[data-import-preview="${index}"]`); preview.dataset.previewRef = ""; preview.replaceChildren();
        if (item) void previewPassage(preview, item.ref, generation);
      });
      review.forEach((item, index) => { if (!item.error) void previewPassage(region.querySelector(`[data-import-preview="${index}"]`), item.ref, generation); });
      region.querySelector('[data-import-bookmark-selected]')?.addEventListener('click', () => {
        const refs = [...new Set([...region.querySelectorAll('[data-import-select]:checked:not(:disabled)')].map(box => review[Number(box.dataset.importSelect)].ref))];
        if (!refs.length) { body.querySelector('[data-import-status]').textContent = 'Select at least one valid passage.'; return; }
        if (saveImportedBookmarks(refs)) { localStorage.removeItem('lw_passage_import_draft'); dialog.close(); }
      });
      region.querySelector('[data-import-save]')?.addEventListener('click', () => {
        const refs = [...new Set([...region.querySelectorAll('[data-import-select]:checked:not(:disabled)')].map(box => review[Number(box.dataset.importSelect)].ref))];
        if (!refs.length) { body.querySelector('[data-import-status]').textContent = 'Select at least one valid passage.'; return; }
        const lists = readLists();
        if (!editingId && lists.length >= 100) { body.querySelector('[data-import-status]').textContent = 'You have 100 saved lists. Delete a list before adding another.'; return; }
        const list = { id: editingId || crypto.randomUUID(), title: title.value.trim().slice(0, 120) || 'Imported passages', refs, createdAt: lists.find(item => item.id === editingId)?.createdAt || new Date().toISOString() };
        if (!writeLists([list, ...lists.filter(item => item.id !== list.id)])) return;
        localStorage.removeItem('lw_passage_import_draft');
        showList(list.id, input.value);
      });
    };
    body.querySelector('[data-import-find]').onclick = () => find();
    if (text != null) find();
    else input.focus();
  }
  async function previewPassage(target, ref, token) {
    const parsed = parsePassageReference(ref);
    if (!parsed || !target) return;
    const version = state.versions[0] || 'BSB';
    target.dataset.previewRef = ref;
    target.textContent = `Loading ${translationDisplayCode(version)}…`;
    if (previewLoads >= 3) await new Promise(resolve => previewWaiters.push(resolve));
    previewLoads++;
    try {
      if (token !== generation || !target.isConnected || target.dataset.previewRef !== ref) return;
      if (isRemoteTranslation(version)) await ensureRemoteBibleVersion(version, parsed.key, { rerender: false });
      else { await loadBibleVersion(version); rebuildBibleData(); }
    } catch { /* The existing preview renderer discloses any fallback. */ }
    finally { previewLoads--; previewWaiters.shift()?.(); }
    if (token !== generation || !target.isConnected || target.dataset.previewRef !== ref) return;
    target.innerHTML = referencePreviewPassageMarkup(ref, version);
    target.querySelector('.reference-preview-actions')?.remove();
  }
  function showList(id, originalText = null) {
    const list = readLists().find(item => item.id === id);
    if (!list) return home();
    dialog?.close();
    generation++;
    window.BSBImportedReader.open(list, {
      onManage: home,
      onEdit: () => compose(originalText || `${list.title}\n\n${list.refs.join('\n')}`, true, list.id),
    });
  }
  document.addEventListener('click', event => {
    if (event.target.closest('[data-open-passage-import]')) compose();
  });
  function saveImportedBookmarks(refs, fromShareSheet = false) {
    const missing = [...new Set(refs)].filter(ref => !state.bookmarks.includes(ref));
    if (!missing.length) { showToast('All passages are already saved as bookmarks.'); return true; }
    const next = [...missing, ...state.bookmarks];
    try { localStorage.setItem('lw_bookmarks', JSON.stringify(next)); }
    catch { showToast('Bookmarks could not be saved. Device storage may be full.'); return false; }
    if (typeof recordAnnotationDate === 'function') missing.forEach(ref => recordAnnotationDate('bookmarks', ref));
    state.bookmarks = next;
    scheduleCloudSync();
    if (fromShareSheet) {
      queueAnnotationRefresh();
      return true;
    }
    renderPreservingReaderScroll();
    showToast(`${missing.length} ${missing.length === 1 ? 'passage saved' : 'passages saved'} as bookmarks`);
    return true;
  }
  // Explicit native actions require this newer receiver. Older live sites cannot
  // accidentally acknowledge a bookmark action as an ordinary text import.
  window.bsbReceiveSharedImport = (text, action) => {
    if (!['read', 'bookmarks', 'choose'].includes(action) || typeof text !== 'string' || text.length > 100000 || dataLoading || !Object.keys(bibleData).length) return false;
    if (dialog?.open) return false;
    if (action === 'bookmarks') {
      let entries;
      try { entries = BSBPassageImport.extract(text, bookAliases, bibleData); } catch { return false; }
      if (entries.length && entries.every(entry => !entry.error)) return saveImportedBookmarks(entries.map(entry => entry.ref), true);
    }
    try {
      const draft = JSON.parse(localStorage.getItem('lw_passage_import_draft') || '{}');
      if (draft.text && draft.text !== text) return false;
      localStorage.setItem('lw_passage_import_draft', JSON.stringify({ text, action }));
    } catch { return false; }
    compose(text, action === 'bookmarks', null, action);
    return true;
  };
  // Android, installed websites, and legacy queued iOS imports show both choices.
  window.bsbReceiveSharedText = text => window.bsbReceiveSharedImport(text, 'choose');
  function loadSharedKJV() {
    if (typeof loadBibleVersion !== 'function' || typeof loadedVersionData === 'undefined' || loadedVersionData.has('KJV')) return;
    void loadBibleVersion('KJV').then(() => rebuildBibleData()).catch(() => {});
  }
  // iOS delivers one edit every 500 ms. Keep a single status outside the
  // replaceable app shell and wait for a quiet interval before repainting.
  let importTimer, importStatus;
  function queueAnnotationRefresh() {
    clearTimeout(importTimer);
    importTimer = setTimeout(() => {
      importStatus?.remove();
      importStatus = null;
      renderPreservingReaderScroll({ preserveFloatingControls: true, preferLastReaderAnchor: true });
    }, 900);
    if (importStatus) return;
    importStatus = document.createElement('div');
    importStatus.className = 'share-import-status';
    importStatus.setAttribute('role', 'status');
    importStatus.textContent = 'Importing shared annotations…';
    document.body.append(importStatus);
  }

  function resolveSharedNote(ref, current, incoming) {
    return new Promise(resolve => {
      const panel = document.createElement('dialog');
      panel.className = 'passage-import-dialog';
      panel.setAttribute('aria-label', 'Review note changes');
      panel.innerHTML = `<h2>Review note for ${esc(ref)}</h2>
        <div class="passage-import-body"><p>This note changed after you opened the share sheet. Choose which version to keep.</p>
        <label>Current note<textarea readonly rows="5"></textarea></label>
        <label>Share Extension<textarea readonly rows="5"></textarea></label>
        <div class="passage-import-actions">
          <button type="button" class="ghost-btn" value="keep">Keep current</button>
          <button type="button" class="primary-btn" value="use">${incoming ? 'Use shared edit' : 'Delete note'}</button>
        </div></div>`;
      const fields = panel.querySelectorAll('textarea');
      fields[0].value = current || '(Deleted)';
      fields[1].value = incoming || '(Delete note)';
      for (const button of panel.querySelectorAll('button')) button.onclick = () => panel.close(button.value);
      panel.addEventListener('cancel', event => event.preventDefault());
      panel.addEventListener('close', () => { panel.remove(); resolve(panel.returnValue); }, { once: true });
      document.body.append(panel);
      panel.showModal();
    });
  }

  function storeSharedChange(key, next, receipts) {
    const previous = localStorage.getItem(key);
    localStorage.setItem(key, JSON.stringify(next));
    try { localStorage.setItem('lw_share_reader_receipts', JSON.stringify(receipts)); }
    catch (error) {
      if (previous === null) localStorage.removeItem(key); else localStorage.setItem(key, previous);
      throw error;
    }
  }

  // Never let a pre-upgrade receiver interpret removal as addition or skip a note conflict.
  window.bsbReceiveShareReaderChangeV2 = (text, id) => receiveReaderChange(text, id, true);
  window.bsbReceiveShareReaderChange = (text, id) => receiveReaderChange(text, id, false);
  let lastImportWarning = '';
  function warnOnce(id, message, options) {
    if (lastImportWarning === id) return;
    lastImportWarning = id;
    showToast(message, options);
  }

  function receiveReaderChange(text, id, enhanced, decision) {
    if (dataLoading || !Object.keys(bibleData).length || typeof id !== 'string' || !/^[a-zA-Z0-9-]{1,64}$/.test(id)
      || typeof text !== 'string' || text.length > 1000000) return false;
    const receiptsKey = 'lw_share_reader_receipts';
    try {
      const receipts = JSON.parse(localStorage.getItem(receiptsKey) || '[]');
      if (!Array.isArray(receipts)) return false;
      if (receipts.includes(id)) return true;
      const change = JSON.parse(text);
      if (enhanced && change.owner && change.owner !== (localStorage.getItem('lw_account_data_owner') || 'guest')) {
        warnOnce(id, 'Shared changes are waiting for the original profile.');
        return 'defer';
      }
      const { kind, refs, value } = change;
      const list = enhanced && kind === 'list';
      if ((!list && !['bookmarks', 'highlights', 'notes'].includes(kind)) || !Array.isArray(refs)
        || !refs.length || refs.length > (list ? 100 : 20000) || typeof value !== 'string') return false;
      if (kind === 'notes' && (refs.length !== 1 || value.length > 20000 || (enhanced && typeof change.base !== 'string'))) return false;
      if (kind === 'bookmarks' && value !== '' && !(enhanced && value === 'remove')) return false;
      if (kind === 'highlights' && !['none', 'yellow', 'blue', 'pink', 'green', 'orange', 'purple', '#fde68a', '#bfdbfe', '#fbcfe8', '#bbf7d0', '#ddd6fe'].includes(value)) return false;
      for (const ref of refs) {
        if (typeof ref !== 'string') return false;
        const verse = ref.match(/^(.*):([1-9][0-9]{0,2})$/);
        if (verse && bibleData[verse[1]]?.verses.some(item => item.n === Number(verse[2]))) continue;
        if (kind === 'highlights' && !verse) return false;
        const parsed = BSBPassageImport.extract(ref, bookAliases, bibleData);
        if (parsed.length !== 1 || parsed[0].ref !== ref.replace(/, /g, ',')) return false;
        if (parsed[0].error) {
          // The Reader might not have loaded the translation containing this verse yet.
          if (enhanced && Array.isArray(change.sources)) {
            const code = change.sources.find(c => translationCodes.includes(c) && isBundledTranslation(c) && !loadedVersionData.has(c) && !loadingVersions.has(c));
            if (code) { void loadBibleVersion(code).then(rebuildBibleData).catch(() => {}); return false; }
          }
          loadSharedKJV();
          return false;
        }
      }
      const updated = [...receipts, id].slice(-1000);
      if (list) {
        if (!value.trim() || value.length > 120) return false;
        const lists = readLists();
        if (lists.some(item => item.id === id)) return true;
        if (lists.length >= 100) {
          warnOnce(id, 'Shared list waiting. Delete a saved list to make room.', { actionLabel: 'Saved lists', action: home });
          return 'defer';
        }
        storeSharedChange(storageKey, [{ id, title: value, refs: [...new Set(refs)], createdAt: new Date().toISOString() }, ...lists], updated);
        try { showToast('Saved to Imported Passages', { actionLabel: 'View', action: () => showList(id) }); } catch {}
        return true;
      }
      if (enhanced && kind === 'notes') {
        const current = state.notes[refs[0]] || '';
        if (change.base !== current && value !== current) {
          if (decision?.current !== current) {
            return resolveSharedNote(refs[0], current, value).then(choice => {
              if (!choice) return false;
              return receiveReaderChange(text, id, true, { current, choice });
            });
          }
          if (decision.choice === 'keep') {
            localStorage.setItem(receiptsKey, JSON.stringify(updated));
            return true;
          }
          if (decision.choice !== 'use') return false;
        }
      }
      const removed = new Set(kind === 'bookmarks' && value === 'remove' ? refs : []);
      const next = kind !== 'bookmarks' ? { ...state[kind] } : removed.size
        ? state.bookmarks.filter(ref => !removed.has(ref)) : [...new Set([...state.bookmarks, ...refs])];
      if (kind !== 'bookmarks') for (const ref of refs) {
        if (value === 'none' && kind === 'highlights' || !value && kind === 'notes') delete next[ref];
        else next[ref] = value;
      }
      storeSharedChange('lw_' + kind, next, updated);
      const previous = state[kind];
      state[kind] = next;
      try {
        if (typeof recordAnnotationDate === 'function') {
          const added = kind === 'bookmarks' ? refs.filter(ref => !removed.size && !previous.includes(ref)) : refs.filter(ref => next[ref]);
          added.forEach(ref => recordAnnotationDate(kind, ref));
        }
      } catch {}
    } catch {
      if (enhanced) warnOnce(id, 'Shared changes are still waiting. Check device storage and reopen the app.');
      return false;
    }
    try { scheduleCloudSync(); } catch {}
    try { queueAnnotationRefresh(); } catch {}
    return true;
  }

  const params = new URLSearchParams(location.search);
  const inboxId = params.get('import-shared');
  if (inboxId && /^[a-f0-9-]{36}$/i.test(inboxId)) {
    const key = `${location.origin}/__shared_passages/${inboxId}`;
    let attempts = 0;
    const receive = async () => {
      if (++attempts > 200) return; // Retain the inbox entry for the next reload.
      if (dataLoading) { setTimeout(receive, 300); return; }
      try {
        const cache = await caches.open('bsb-share-inbox');
        const response = await cache.match(key);
        if (response && window.bsbReceiveSharedText(await response.text())) {
          await cache.delete(key);
          const url = new URL(location.href); url.searchParams.delete('import-shared'); history.replaceState(null, '', url);
        } else if (response) {
          if (!dialog?.open && attempts === 1) {
            compose();
            dialog.querySelector('[data-import-status]').textContent = 'Another shared text is waiting. Finish or discard this draft, then close the panel to review it.';
          }
          setTimeout(receive, 500);
        }
      } catch { showToast('Shared text could not be opened. Please use Import from text.'); }
    };
    void receive();
  }
})();
