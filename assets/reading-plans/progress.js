// Account snapshots carry these records in settings.readingPlans. One current run per plan.
(() => {
  "use strict";
  const key = "lw_reading_plans";
  const validStamp = value => Number.isSafeInteger(value) && value > 0 && value < 8640000000000000;

  function validDate(key) {
    return typeof key === "string" && isDateKey(key) && key >= "1000-01-01" && key <= "9998-12-31"
      && dateKeyOffset(key, 0) === key;
  }

  // Positive timestamps mark a chapter read. A negative timestamp is an explicit undo.
  // Merge the schedule separately so pausing on one device never loses a second device's reading.
  function merge(...sources) {
    const result = {};
    for (const source of sources) {
      if (!source || typeof source !== "object") continue;
      for (const [id, record] of Object.entries(source)) {
        if (!validStamp(record?.run)) continue;
        const plan = window.BSBPlanCatalog().find(item => item.id === id);
        if (!plan) continue;
        const old = result[id];
        if (old && (record.run < old.run || (record.run === old.run && old.removed))) continue;
        if (record.removed === true) {
          result[id] = { run: record.run, removed: true };
          continue;
        }
        if (!validDate(record.start) || (record.paused && !validDate(record.paused)) ||
            !validStamp(record.changed) || record.changed < record.run) continue;
        const same = old && old.run === record.run;
        const marks = same ? old.marks : {};
        for (const day of plan.days) {
          for (const chapter of day.chapters) {
            const stamp = record.marks?.[chapter];
            if (!Number.isSafeInteger(stamp) || !validStamp(Math.abs(stamp)) || Math.abs(stamp) < record.run) continue;
            const previous = marks[chapter] || 0;
            if (Math.abs(stamp) > Math.abs(previous) || (stamp === -previous && stamp < 0)) marks[chapter] = stamp;
          }
        }
        const schedule = same && (old.changed > record.changed || (old.changed === record.changed
          && old.start + old.paused > record.start + (record.paused || ""))) ? old : record;
        result[id] = {
          run: record.run, start: schedule.start, paused: schedule.paused || "", changed: schedule.changed, marks,
        };
      }
    }
    return result;
  }

  function capture() {
    try { return merge(JSON.parse(localStorage.getItem(key) || "{}")); }
    catch { return {}; }
  }

  function apply(records) {
    const normalized = merge(records);
    if (Object.keys(normalized).length) localStorage.setItem(key, JSON.stringify(normalized));
    else localStorage.removeItem(key);
  }

  function receive(remote) {
    const local = capture();
    const merged = merge(local, remote);
    if (JSON.stringify(local) === JSON.stringify(merged)) return;
    apply(merged);
    if (state.mode === "plans" || window.BSBPlansView?.reading()) renderPreservingReaderScroll();
  }

  async function refresh() {
    const userId = state.authUser?.id;
    if (!userId || accountDataOwner() !== userId || window.bsbOffline?.active) return;
    const client = createSupabaseClient();
    if (!client) return;
    try {
      const { data, error } = await client.from(cloudSyncTable)
        .select("plans:settings->readingPlans,journal:settings->planJournal").eq("user_id", userId).maybeSingle();
      if (error) throw error;
      if (state.authUser?.id !== userId || accountDataOwner() !== userId) return;
      receive(data?.plans);
      const journalChanged = window.BSBPlanJournal?.receive(userId, data?.journal);
      // Retry changes made without a connection, including removals and restarts.
      const remote = merge(data?.plans);
      if (journalChanged || Object.entries(capture()).some(([id, item]) => JSON.stringify(item) !== JSON.stringify(remote[id]))) {
        scheduleCloudSync();
      }
    } catch (error) {
      console.warn("Reading plan refresh failed", error);
    }
  }

  function status(plan, record, today = localDateKey()) {
    if (!record || record.removed) return null;
    const { start, paused, marks } = record;
    const dayIndex = daysBetweenDateKeys(start, paused || today);
    let done = 0, total = 0, daysDone = 0, next = null, latest = record.changed;
    plan.days.forEach(({ chapters }, index) => {
      let dayDone = true;
      for (const ref of chapters) {
        latest = Math.max(latest, Math.abs(marks[ref] || 0));
        total++;
        if (marks[ref] > 0) done++;
        else {
          dayDone = false;
          next ??= { index, ref };
        }
      }
      if (dayDone) daysDone++;
    });
    return { record, done, total, daysDone, next, latest, dayIndex,
      complete: !next, future: dayIndex < 0, behind: !!next && next.index < dayIndex };
  }

  function change(plan, record, action, value, today = localDateKey(), now = Date.now()) {
    const progress = status(plan, record, today);
    const stamp = Math.max(now, (progress?.latest || record?.run || 0) + 1);
    if (action === "start" && validDate(value)) {
      return { run: stamp, start: value, paused: "", changed: stamp, marks: {} };
    }
    if (!progress) return null;
    if (action === "remove") return { run: stamp, removed: true };
    const { start, paused } = record;
    if (action === "pause" && !paused && !progress.complete) return { ...record, paused: today, changed: stamp };
    if (action === "resume" && paused) {
      return { ...record, start: dateKeyOffset(start, Math.max(0, daysBetweenDateKeys(paused, today))), paused: "", changed: stamp };
    }
    if (action === "today" && progress.next && !paused) {
      return { ...record, start: dateKeyOffset(today, -progress.next.index), changed: stamp };
    }
    if (["read", "undo"].includes(action) && !paused && !progress.future && plan.days.some(day => day.chapters.includes(value))) {
      return { ...record, marks: { ...record.marks, [value]: action === "read" ? stamp : -stamp } };
    }
    return null;
  }

  function save(plan, run, action, value) {
    const records = capture();
    const record = records[plan.id];
    if ((record && !record.removed ? record.run : undefined) !== run) {
      renderPreservingReaderScroll();
      showToast("This plan changed. Check your schedule and try again.");
      return false;
    }
    const next = change(plan, record, action, value);
    if (!next) return false;
    try {
      apply({ ...records, [plan.id]: next });
    } catch {
      showToast("Couldn’t save this reading plan. Check your device storage.");
      return false;
    }
    scheduleCloudSync();
    return true;
  }

  window.BSBReadingPlans = { capture, merge, apply, receive, refresh, status, change, save, validDate };
})();
