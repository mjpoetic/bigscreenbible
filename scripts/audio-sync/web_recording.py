"""Align Winfred W. Henson's individual eBible.org MP3s to WEB verse numbers."""
import argparse
import bisect
import json
import math
import re
from collections import Counter
from pathlib import Path

from rapidfuzz.distance import Levenshtein
from rapidfuzz.fuzz import ratio
from align import align, normalize, speech_onset

HERE = Path(__file__).resolve().parent
ASSETS = HERE.parents[1] / "assets"


def data_file(path):
    return json.loads(path.read_text().split("=", 1)[1].strip().rstrip(";"))


def spoken_text(text):
    # The classic recording says Yahweh where the bundled Update prints LORD.
    # Only normalize the recognition input, never the displayed Scripture.
    return re.sub(r"\b(?:[Tt]he )?LORD\b", "Yahweh", text)


def match_spellings(text, recording):
    # Whole verses in genealogies and lists of towns may have no exact word
    # matches. Use the character alignment to identify likely misspellings at
    # the same location, retaining every original token and its audio time.
    duration, tokens, gaps = recording
    expected = list(filter(None, map(normalize, " ".join(text).split())))
    heard = [normalize(w) for _, w in tokens]
    vocabulary = set(expected)

    def indices(words):
        return [i for i, word in enumerate(words) for _ in word + " "]

    left, right = indices(expected), indices(heard)
    overlaps = [Counter() for _ in expected]
    for tag, a, b, x, y in Levenshtein.opcodes(" ".join(expected), " ".join(heard)):
        if tag == "equal":
            for i, j in zip(range(a, b), range(x, y)):
                overlaps[left[i]][right[j]] += 1
    matched = list(tokens)
    for word, counts in zip(expected, overlaps):
        if len(word) < 3 or not counts:
            continue
        k, common = counts.most_common(1)[0]
        if common >= 3 and heard[k] not in vocabulary and ratio(word, heard[k]) >= 60:
            matched[k] = (tokens[k][0], word)
    return [duration, matched, gaps]


def align_web(ref, text, recording, corrections):
    try:
        cuts, notes = align({ref: text}, recording, corrections)
        if not any(note[1] == "check" for note in notes):
            return cuts, notes
    except ValueError:
        # The exact-word match threshold may fail on entire lists of names.
        pass
    return align({ref: text}, match_spellings(text, recording), corrections)


def skip_headings(text, recording, times, corrections, ref):
    # Henson often reads a section heading whose opening words also start
    # the verse. Prefer a single exact phrase over a scattered word match.
    _, tokens, gaps = recording
    seconds = [s for s, _ in tokens]
    heard = [normalize(w) for _, w in tokens]
    pauses = [s for s, _ in gaps]
    for i, line in enumerate(text):
        start, end = times[i:i+2]
        if start is None or end is None or f"{ref}:{i+1}" in corrections:
            continue
        expected = list(filter(None, map(normalize, line.split())))
        prefix = expected[:4]
        first = bisect.bisect_left(seconds, start)
        if len(prefix) < 3 or heard[first:first+len(prefix)] == prefix:
            continue
        stop = bisect.bisect_left(seconds, min(start+10, end))
        candidates = [j for j in range(first+1, stop)
                      if heard[j:j+len(prefix)] == prefix and seconds[j+len(prefix)-1] < end]
        if len(candidates) == 1:
            # Repeated phrases can also occur at the *end* of a verse.
            # Never trim words unless the full spoken verse matches better.
            j = candidates[0]
            limit = bisect.bisect_left(seconds, end)
            if ratio(expected, heard[j:limit]) > ratio(expected, heard[first:limit]):
                times[i] = speech_onset(seconds[j], gaps, pauses)


def build(work, review):
    files = data_file(ASSETS / "audio-chapters.js")
    chapters = data_file(ASSETS / "bibles/WEB.js")["chapters"]
    if len(files) != 1189 or set(files) != set(chapters) or len({f[1] for f in files.values()}) != len(files):
        raise ValueError("Check WEB recording catalog against the bundled Bible")
    fixes = json.loads((HERE / "web-corrections.json").read_text())
    unused = set(fixes)
    rows, report, errors = {}, [], []
    for index, (ref, (_, filename)) in enumerate(files.items(), 1):
        path = work / "web" / f"{index:04}.json"
        if not path.exists() and review:
            continue
        duration, words, gaps = json.loads(path.read_text())
        # Recognition may emit an empty token for an isolated space.
        recording = [duration, [(t, w) for t, w in words if normalize(w)], gaps]
        verses = chapters[ref]["verses"]
        text = [spoken_text(v["text"]) for v in verses]
        # Corrections use printed verse numbers. The shared aligner uses line indices.
        corrections = {}
        for i, verse in enumerate(verses, 1):
            key = f"{ref}:{verse['n']}"
            if key in fixes:
                unused.discard(key)
                corrections[f"{ref}:{i}"] = fixes[key]
        try:
            cuts, notes = align_web(ref, text, recording, corrections)
        except ValueError as exc:
            errors.append([ref, str(exc)])
            continue
        skip_headings(text, recording, cuts[ref], corrections, ref)
        for _, tag, i, *details in notes:
            if tag in ("weak", "check"):
                report.append([ref, verses[i-1]["n"], tag, *details])
        row = []
        for i, (v, start) in enumerate(zip(verses, cuts[ref])):
            n = v["n"]
            if start is None and fixes.get(f"{ref}:{n}", False) is None:
                continue  # Reviewed omission. Do not invent a cue.
            if (not isinstance(start, (float, int)) or not math.isfinite(start)
                    or not 0 <= start < duration or (row and start <= row[-1][1])):
                errors.append([ref, n, "invalid onset", start])
                continue
            row.append([n, start])
            end = cuts[ref][i+1]
            if end is not None:
                rate = (end-start) / (len(text[i].split())+2)
                if rate < .14 or rate > 1.1:
                    report.append([ref, n, "rate", round(rate, 2)])
        if not row:
            errors.append([ref, "no cues"])
        elif row[0][1] < 2 or row[0][1] > 25:
            report.append([ref, row[0][0], "intro", row[0][1]])
        if cuts[ref][-1] is not None and duration - cuts[ref][-1] > 5:
            report.append([ref, verses[-1]["n"], "tail", round(duration - cuts[ref][-1], 2)])
        rows[filename] = row
    for name, content in (("errors", errors), ("report", report), ("map", rows)):
        (work / f"web-{name}.json").write_text(json.dumps(content))
    print(f"WEB: {len(rows)} chapters, {sum(map(len, rows.values()))} cues, "
          f"{len(errors)} errors, {len(report)} review items")
    if not review:
        if errors or unused or len(rows) != len(files):
            raise ValueError(f"Check web-errors.json and unused corrections: {sorted(unused)}")
        lines = ["// Winfred W. Henson, eBible.org/eng-web/audio/. Generated by scripts/audio-sync/web_recording.py.",
                 "window.webAudioTimings = {"]
        for filename, row in rows.items():
            lines.append(f"  {json.dumps(filename)}: {json.dumps(row, separators=(',', ':'))},")
        (ASSETS / "web-audio-timings.js").write_text("\n".join(lines + ["};", ""]))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("work", type=Path)
    parser.add_argument("--review", action="store_true")
    args = parser.parse_args()
    build(args.work, args.review)
