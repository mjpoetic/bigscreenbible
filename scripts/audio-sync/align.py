"""Align a verse transcript to timestamped words and silence intervals.

Input: an ordered {chapter: [verse text, ...]} and [duration, words, gaps].
Words are [seconds, token], gaps are [start, end]. Times are track-relative.
"""
import bisect
import re
from statistics import median_low
from rapidfuzz.distance import Levenshtein


def normalize(text):
    return re.sub("[^a-z]", "", text.lower().replace("æ", "ae"))


def speech_onset(onset, gaps, starts):
    j = bisect.bisect_left(starts, onset + .12)
    if j and abs(gaps[j-1][1] - onset) < .45:
        onset = gaps[j-1][1]
    return max(0, round(onset - .13, 2))


def align(chapters, recording, corrections=None):
    corrections = corrections or {}
    duration, spoken, gaps = recording
    words = []
    verses = []
    for chapter, lines in chapters.items():
        for n, line in enumerate(lines, 1):
            key = f"{chapter}:{n}"
            if key in corrections and corrections[key] is None:
                continue
            verses.append((chapter, n, len(words)))
            words.extend(filter(None, map(normalize, line.split())))
    times, tokens = zip(*spoken)
    # An edit path, rather than independent phrase searches, keeps repeated
    # verses in order. Insertions include spoken chapter numbers and credits.
    matches = {}
    heard = list(map(normalize, tokens))
    for tag, a, b, x, y in Levenshtein.opcodes(words, heard):
        if tag == "equal":
            matches.update(zip(range(a, b), range(x, y)))
    anchors = sorted(matches)
    if len(anchors) < len(words) * .45:
        raise ValueError("Wrong recording or text")
    starts = [a for a, b in gaps]
    rows = {ref: [None] * (len(lines)+1) for ref, lines in chapters.items()}
    diagnostics = []
    for i, (ref, n, first) in enumerate(verses):
        last = verses[i + 1][2] if i + 1 < len(verses) else len(words)
        left = bisect.bisect_left(anchors, first)
        right = bisect.bisect_left(anchors, last)
        key = f"{ref}:{n}"
        if left == right:
            rows[ref][n-1] = corrections.get(key)
            diagnostics.append([ref, 'check', n, last-first, 'no matched words'])
            continue
        # Project the first and last matched words across any unrecognized
        # leading/trailing words. Prefer nearby breaths to avoid clipped speech.
        a, b = anchors[left], anchors[right-1]
        # Ignore accidental matches in introductory material ("in the" is
        # common to both the LibriVox notice and Genesis 1:1).
        near = anchors[left:min(right, left+7)]
        projected = median_low([matches[k] - (k-first) for k in near])
        x = max(0, matches[a] - (a-first))
        if n == 1 and projected > x + 1:
            x = projected
        if left:
            x = max(x, matches[anchors[left-1]] + 1)
        y = min(len(times)-1, matches[b] + (last - b - 1))
        if right < len(anchors):
            y = min(y, matches[anchors[right]] - 1)
        # Chapter headings and credits can share words with scripture. Refine
        # either edge when a contiguous phrase is a stronger local anchor.
        if n == 1:
            count = min(6, last-first)
            for size in range(count, 2, -1):
                candidates = [k for k in range(max(0, x-6), min(len(times), x+24))
                              if heard[k:k+size] == words[first:first+size]]
                if candidates:
                    x = min(candidates, key=lambda k: abs(k-projected))
                    break
        start = speech_onset(times[x], gaps, starts)
        rows[ref][n-1] = corrections.get(key, start)
        if right-left < (last-first) * .4 or a-first > 5 or last-b > 6:
            diagnostics.append([ref, 'weak', n, last-first-(right-left), ' '.join(tokens[x:y+1])])
        if n == 1:
            diagnostics.append([ref, 'start', round(times[x], 2), a-first, ' '.join(tokens[max(0,x-4):x+5])])
        if i+1 == len(verses) or verses[i+1][0] != ref:
            j = bisect.bisect_left(starts, times[y]+.08)
            end = min(duration, times[y]+1.1)
            if j < len(gaps) and starts[j] < times[y]+2:
                end = min(gaps[j][1]-.05, starts[j]+.25)
            rows[ref][-1] = corrections.get(f"{ref}:end", round(end, 2))
            diagnostics.append([ref, 'end', round(end, 2), last-b-1, ' '.join(tokens[max(0,y-4):y+5])])
    return rows, diagnostics
