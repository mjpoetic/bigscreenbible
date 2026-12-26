// Private writing has its own owner-scoped device key. Unlike study settings a guest
// journal never becomes part of the first account that signs in on this browser.
(() => {
  "use strict";

  const storageKey = owner => "lw_plan_journal:" + encodeURIComponent(owner);
  const stamp = n => Number.isSafeInteger(n) && n > 0 && n < 8640000000000000;
  const fields = ["reflection", "prayer", "request"];
  const limit = 6000;
  const validValue = (field, value) => typeof value === "string" && (field === "request"
    ? ["", "open", "answered"].includes(value) : value.length <= limit);

  function owner() {
    const id = accountDataOwner() || "guest";
    if (window.bsbOffline?.active || (state.authUser?.id || "guest") === id) return id;
    return null; // Account switch or session still loading.
  }

  function context(key) {
    const match = /^([a-z-]+):([1-9]\d*):(0|[1-9]\d*):(\d)$/.exec(key);
    if (!match || !stamp(+match[2])) return null;
    const plan = window.BSBPlanCatalog().find(item => item.id === match[1]);
    const index = +match[3], slot = +match[4];
    const ref = plan?.days[index]?.chapters[slot];
    return ref ? { key, plan, run: +match[2], index, slot, ref } : null;
  }

  const keyFor = (plan, run, index, slot) => [plan.id, run, index, slot].join(":");
  const hasText = entry => Boolean(entry?.reflection?.value.trim() || entry?.prayer?.value.trim());
  const latest = entry => Math.max(entry?.deleted || 0, ...fields.map(field => entry?.[field]?.at || 0));
  const same = (a, b) => a?.deleted === b?.deleted && fields.every(field =>
    a?.[field]?.at === b?.[field]?.at && a?.[field]?.value === b?.[field]?.value);

  // A deletion starts a new generation. Even a later edit on a stale offline
  // device cannot restore deleted text. Merge the two texts and request separately.
  function merge(...sources) {
    const result = {};
    for (const source of sources) {
      if (!source || typeof source !== "object") continue;
      for (const [key, record] of Object.entries(source)) {
        if (!record || !context(key)) continue;
        const deleted = stamp(record.deleted) ? record.deleted : 0;
        const old = result[key];
        if (old && deleted < old.deleted) continue;
        const next = old?.deleted === deleted ? old : { deleted };
        for (const field of fields) {
          const { at, value } = record[field] || {};
          if (!stamp(at) || at <= deleted || !validValue(field, value)) continue;
          const prev = next[field];
          if (!prev || at > prev.at || (at === prev.at && value > prev.value)) next[field] = { at, value };
        }
        if (latest(next)) result[key] = next;
      }
    }
    return result;
  }

  // Normalize only on a new storage value (including writes from other tabs).
  let cachedKey, cachedRaw, cached;
  function capture(id = owner()) {
    if (!id || id !== owner()) return {};
    const key = storageKey(id);
    const raw = localStorage.getItem(key);
    if (cachedKey === key && raw === cachedRaw) return cached;
    const entries = merge(JSON.parse(raw || "{}"));
    cachedKey = key;
    cachedRaw = raw;
    cached = entries;
    return entries;
  }

  function write(id, entries) {
    const key = storageKey(id);
    const raw = JSON.stringify(entries);
    localStorage.setItem(key, raw);
    cachedKey = key;
    cachedRaw = raw;
    cached = entries;
  }

  function forget(id) {
    localStorage.removeItem(storageKey(id));
    cachedKey = cachedRaw = cached = null;
  }

  function save(id, key, field, value, expected) {
    if (!id || owner() !== id || !context(key)) return { error: "Your account changed. Reopen your journal." };
    try {
      const entries = capture(id);
      const current = entries[key];
      const changed = field === "delete" ? !same(current, expected)
        : current?.[field]?.at !== expected?.[field]?.at || current?.[field]?.value !== expected?.[field]?.value;
      if ((current?.deleted || 0) !== (expected?.deleted || 0) || changed) {
        return { conflict: true, error: "This entry changed elsewhere. Your edit hasn’t been saved." };
      }
      const at = Math.max(Date.now(), latest(current) + 1);
      let entry;
      if (field === "delete") entry = { deleted: at };
      else {
        if (!fields.includes(field) || !validValue(field, value)) throw new Error();
        entry = { deleted: 0, ...current, [field]: { value, at } };
        if (field === "prayer" && !value.trim()) entry.request = { value: "", at };
      }
      write(id, { ...entries, [key]: entry });
      if (id !== "guest" && !window.bsbOffline?.active) scheduleCloudSync();
      return { entry };
    } catch {
      return { error: "Couldn’t save. Copy your writing before leaving and check device storage." };
    }
  }

  // A damaged device cache must not block the rest of the account from syncing
  // or cause the cloud copy to be cleared.
  function forUpload(id, remote) {
    try { return merge(remote, capture(id)); }
    catch { return remote; }
  }

  function receive(id, remote) {
    if (!id || id === "guest" || owner() !== id) return false;
    let local, merged, changed;
    try {
      local = capture(id);
      merged = merge(local, remote);
      changed = Object.keys(merged).some(key => !same(merged[key], local[key]));
      if (changed) write(id, merged);
    } catch {
      if (state.mode === "plans") showToast("Journal sync couldn’t finish. Check device storage.");
      return false;
    }
    if (changed) window.BSBJournalView?.refresh();
    const cloud = merge(remote);
    return Object.keys(merged).some(key => !same(merged[key], cloud[key]));
  }

  window.BSBPlanJournal = { owner, context, keyFor, hasText, latest, limit, capture, forget, save, receive, merge, forUpload };
})();
