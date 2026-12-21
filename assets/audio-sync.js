// Timings belong to a particular recording, never just to a translation.
// Compact track rows: [track number, verse 1 onset, ..., exclusive chapter end] in seconds.
window.BibleAudioSync = (() => {
  function chapter(recording, reference) {
    const row = recording?.chapters[reference];
    if (!row) return null;
    const [track, start] = row;
    const end = row.at(-1);
    return {
      url: recording.trackUrl(track), start, end,
      supplement: recording.supplements?.[track],
      timings: row.slice(1, -1).flatMap((time, index) => time == null ? [] : [[index + 1, time - start]]),
      missing: row.slice(1, -1).flatMap((time, index) => time == null ? [index + 1] : []),
    };
  }

  // Give the transport one chapter-relative clock for both whole MP3s and
  // slices of longer tracks. Keep the same media element and audio session.
  function createClock(audio, onChapterEnd) {
    let segment = null;
    let timer;
    let positioned = false;
    let finished = false;
    function cancel() {
      clearTimeout(timer);
    }
    function checkBoundary() {
      cancel();
      if (!segment || !positioned || finished || audio.paused || audio.seeking) return;
      const remaining = segment.end - audio.currentTime;
      if (remaining > 0) {
        // Recheck the media clock after buffering, seeking, or rate changes.
        timer = setTimeout(checkBoundary, Math.max(25, remaining * 1000 / audio.playbackRate));
        return;
      }
      finished = true;
      audio.pause();
      onChapterEnd();
    }
    function position() {
      if (!segment || positioned || !audio.readyState) return;
      positioned = true;
      audio.currentTime = segment.start;
    }
    function replay() {
      if (segment && (finished || audio.currentTime >= segment.end)) clock.currentTime = 0;
      checkBoundary();
    }
    const listeners = {
      loadedmetadata: position, play: replay, playing: checkBoundary,
      ratechange: checkBoundary, seeked: checkBoundary, timeupdate: checkBoundary,
      pause: cancel, seeking: cancel,
    };
    for (const [name, fn] of Object.entries(listeners)) audio.addEventListener(name, fn);
    const clock = {
      setSegment(value) {
        cancel();
        segment = value;
        positioned = finished = false;
      },
      get duration() { return segment ? segment.end - segment.start : audio.duration; },
      get currentTime() {
        if (!segment) return audio.currentTime;
        return positioned ? Math.min(clock.duration, Math.max(0, audio.currentTime - segment.start)) : 0;
      },
      set currentTime(seconds) {
        finished = false;
        positioned = true;
        audio.currentTime = (segment?.start || 0) + seconds;
      },
      dispose() {
        cancel();
        for (const [name, fn] of Object.entries(listeners)) audio.removeEventListener(name, fn);
      },
    };
    return clock;
  }

  function estimate(verses, edition, duration) {
    let words = 0;
    const starts = [];
    for (const verse of verses) {
      const text = verse[edition]?.trim();
      if (!text) continue;
      starts.push([verse.n, words]);
      words += text.split(/\s+/).length;
    }
    return starts.map(([n, start]) => [n, start * duration / words]);
  }

  // Recordings mark verses. Estimate page breaks within a verse by word count.
  function presentationPosition(starts, seconds, duration, pagesFor) {
    const index = starts.findLastIndex(([, start]) => start <= seconds);
    if (index < 0) return null;
    const [verse, start] = starts[index];
    const end = starts[index + 1]?.[1] ?? duration;
    const weights = pagesFor(verse).map(text => text.trim().split(/\s+/).length);
    let remaining = weights.reduce((sum, count) => sum + count, 0) * (seconds - start);
    let part = 0;
    while (part + 1 < weights.length && remaining >= weights[part] * (end - start)) {
      remaining -= weights[part++] * (end - start);
    }
    return { verse, part };
  }

  return { chapter, createClock, estimate, presentationPosition };
})();
