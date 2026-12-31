# Recording-specific verse alignment

The reader streams audio directly from its source. It never runs speech recognition on a user's device. The build tools match a known transcript to words recognized locally, then publish just a chapter map. Changing the reader, encoding or edit of a track requires rechecking that map.

## Inputs

- The app's bundled KJV text and [Michael Armenta's LibriVox recording](https://librivox.org/bible-complete-king-james-version/), Internet Archive item `bible_kjv_complete_2001_librivox`. Use the original 64 kbps MP3s, `bible_001_kjv_64kb.mp3` through `bible_127_kjv_64kb.mp3`.
- `armenta-tracks.json` identifies the first chapter of each track. The actual readings resolve ambiguous section titles, including Deuteronomy 25 and Acts 10.
- `armenta-corrections.json` records manual overrides in seconds from the beginning of the track. A null value excludes missing material from the transcript. `supplements.json` specifies replacement chapters from other human readers in the LibriVox KJV catalog. Use one continuous reading per chapter. Names, sources and chapter ranges are stored alongside those overrides.
- LibriVox designates these recordings public domain in the United States. Check the applicable rights before using them elsewhere. Only process recordings and transcripts for which the necessary permissions have been confirmed. This workflow does not process Crossway or YouVersion content.

## Rebuild

Use Python 3.9 or later, FFmpeg and an isolated environment. The tested local recognizer uses the [Sherpa ONNX NeMo small English CTC model](https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-nemo-ctc-en-conformer-small.tar.bz2) with its matching tokens. Set WORK to a directory outside the repository and MODEL to the extracted model directory. Place each supplemental MP3 in `$WORK/extra/<key>.mp3`, using the key in `supplements.json` and the recording path relative to `https://archive.org/download/`.

```sh
python3 -m venv "$WORK/env"
. "$WORK/env/bin/activate"
python -m pip install -r scripts/audio-sync/requirements.txt
python -B scripts/audio-sync/transcribe.py "$MODEL" "$WORK"/bible_*_kjv_64kb.mp3 "$WORK"/extra/*.mp3
python -B scripts/audio-sync/build.py "$WORK" --review
python -B scripts/audio-sync/build.py "$WORK"
node scripts/audio-sync.test.mjs
node scripts/audio-bible.test.mjs
```

Recognition resumes from completed JSON files. Remove stale recognition output from the working directory before changing a source. Keep audio, model weights and recognized text out of Git.

Review `report.json` locally. Check unmatched words, unusual durations, credits, repeated phrases and chapter boundaries against the recording. The production build rejects missing chapters, unreviewed omissions and invalid timing order. Machine-generated times can drift, particularly with repetitions and unfamiliar names.

## Other recordings

`transcribe.py` outputs a track duration, timestamped words and silence intervals. `align.py` accepts those and an ordered dictionary of chapter references to verse strings. It aligns in reading order and adjusts the beginnings to nearby speech onsets. A different recognizer can supply the same input format.

For a new recording, supply its own track partition, source URLs and corrections. The compact rows consumed by `BibleAudioSync.chapter` contain the track identifier, absolute verse starts in seconds and an exclusive end. Missing verses use null and keep their verse numbers. The player converts them to chapter-relative time for seeking and following. Provider-supplied timings still take precedence on existing recordings. Untimed whole chapters use word counts. For WEB and ESV, the estimate also weights word length and punctuation. Only the Henson WEB recording reserves time for the spoken chapter heading and trailing silence. These are approximations, not verse timestamps.

## ASV and Bible in Basic English

Use the same model and environment as above. Store the following inputs outside the checkout.

- [Ron Altman’s ASV](https://librivox.org/holy-bible-complete-american-standard-version/) uses 129 multi-chapter tracks from Internet Archive item `bible_asv_complete_2112_librivox`. Save `bible_001_asv_64kb.mp3` through `bible_129_asv_64kb.mp3` as `asv/001.mp3` through `asv/129.mp3`. The first chapter of each track is in `altman-tracks.json`.
- Save the [British BBE catalog](https://publicdomainaudiobibles.com/content/mp3/BBE/chapters.json) and [Indian BBE catalog](https://publicdomainaudiobibles.com/content/mp3/BBE/BBEI/chapters.json) as `BBE-chapters.json` and `BBEI-chapters.json`. In each catalog's book and chapter order, save the MP3 URLs relative to https://publicdomainaudiobibles.com as `uk/0001.mp3` through `uk/1189.mp3` and likewise for `in/`.

```sh
python -B scripts/audio-sync/transcribe.py "$MODEL" "$WORK"/{asv,uk,in}/*.mp3
python -B scripts/audio-sync/public_recordings.py "$WORK" --review
python -B scripts/audio-sync/public_recordings.py "$WORK"
node scripts/audio-bible.test.mjs
```

Inspect each voice's errors and report before publishing. Corrections in `public-corrections.json` use one-based spoken line numbers after excluding punctuation-only placeholders. Values are absolute seconds within the source MP3. Null marks reviewed omissions. The generated player maps restore canonical verse numbering and leave absent verses untimed.

## WEB (Winfred W. Henson)

Use the same recognizer as above and the [eBible.org WEB Classic recording](https://ebible.org/eng-web/audio/). The bundled WEB Update text differs in some phrases and names. Do not reuse the resulting times for another narration.

Store one MP3 per chapter at `$WORK/web/0001.mp3` through `$WORK/web/1189.mp3`. The order and URL-encoded relative paths come from `Object.values(window.bibleAudioFiles)` in `assets/audio-chapters.js` (second element of each pair, relative to `https://ebible.org/eng-web/audio/`). Keep the recordings and transcription output outside the checkout. Use a fresh work directory when changing recordings.

```sh
python -B scripts/audio-sync/transcribe.py "$MODEL" "$WORK"/web/*.mp3
python -B scripts/audio-sync/web_recording.py "$WORK" --review
# Inspect web-errors.json and web-report.json against the recordings.
python -B scripts/audio-sync/web_recording.py "$WORK"
node scripts/audio-bible.test.mjs
node scripts/audio-immersive-browser.test.mjs
```

The aligner retries chapters with unmatched verses using character matches to resolve phonetic spellings in lists of names. It checks for spoken headings before the verse. Inspect weak matches, short intervals and long introductions or endings. Record reviewed overrides in `web-corrections.json` by printed reference, in seconds from the MP3 start. Use null only for confirmed omissions. The final build requires every chapter and strictly increasing cues within each recording. It writes only the filename and [verse number, start seconds] pairs to `assets/web-audio-timings.js`. WEB preserves its own numbering gaps, including Acts 8:37.
