# Ambient audio sources

All files are hosted by Big Screen Bible and included in the mobile web bundle.
Original source licenses checked October 5, 2026. No third-party streaming player, account,
audio service API, or sampled commercial instrument is used.

## Gentle rain

- Creator: Ylmir
- Recording: Rain (loopable), file `1.mp3` from `Rain MP3.zip`
- Source: https://opengameart.org/content/rain-loopable
- Download: https://opengameart.org/sites/default/files/Rain%20MP3.zip
- License: CC0 1.0, https://creativecommons.org/publicdomain/zero/1.0/
- Changes: first 27 seconds, four-second complementary overlap, volume normalization,
  conversion to stereo 32 kHz / 128 kbps MP3. Effective loop: 23 seconds.

## Ocean waves

- Creator: SamsterBirdies
- Recording: Calm ocean waves, sound 578524, recorded at Whidbey Island, Washington
- Source: https://freesound.org/people/SamsterBirdies/sounds/578524/
- Download: https://cdn.freesound.org/previews/578/578524_5487341-hq.mp3
- License: CC0 1.0, https://creativecommons.org/publicdomain/zero/1.0/
- Changes: first 60 seconds of the high-quality MP3 preview, four-second complementary
  overlap, volume normalization, stereo 32 kHz / 128 kbps MP3. Effective loop: 56 seconds.

## Piano reading mixes · December 21, 2026

Both recordings were adapted for reading under the [Pixabay Content License](https://pixabay.com/service/terms/).
The stereo mixes use circular room reflections and 250 ms of decoding padding at each end.

- Peaceful Piano by leberch, Pixabay track 576857, source `leberch-peaceful-piano-576857.mp3`. 128-second loop with a six-second overlap.
- Amazing Grace – William Walker Version (1835), arranged for piano by GregorQuendel, Pixabay track 239125, source `gregorquendel-amazing-grace-william-walker-version-1835-arranged-for-piano-239125.mp3`. 120-second loop with a four-second overlap.

The previous synthesized tracks are archived in `prototypes/game-music/audio/` as
`peaceful-piano.mp3` and `grace-lofi.mp3` (original arrangement of the traditional NEW BRITAIN tune).

## White, pink, and brown noise

Generated on the listener's device in `assets/ambient-audio.js`. No external assets.

## Reproduction

Requires Node.js and ffmpeg on PATH. Retrieve and unzip the CC0 inputs above, then:

```sh
node scripts/generate-ambient-audio.mjs --rain /path/to/1.mp3 --ocean /path/to/ocean.mp3
```

Without input arguments, only the original music is regenerated. The player excludes
encoder padding from its loop clock and applies a short boundary smoothing window.

## Still Waters, First Light and Evening Stars

Original 64-second stereo loops synthesized for Big Screen Bible. No samples or
third-party recordings. Regenerate with `node scripts/generate-ambient-audio.mjs --soundscapes-only`.

## Lo-fi reading mixes · December 21, 2026

Adapted for Scripture reading and narration under the [Pixabay Content License](https://pixabay.com/service/terms/).
These arrangements use overlapping musical phrases and a stereo layer of octave-down swells.
The source downloads are not bundled. Each mix includes 250 ms of circular audio on both sides for decoding.

- Café — Lofi Restaurant by alex-morgan (Pixabay track 568157, source file `alex-morgan-lofi-restaurant-568157.mp3`). Loop 88.025 s from 9 s, 4 s crossfade.
- Daybreak — Lofi Background by BLESKSOUND (Pixabay track 643152, source file `blesksound-lofi-background-643152.mp3`). Loop 108 s from 17 s, 4 s crossfade.
- Unwind — Lofi Relaxing by VelarioMusic (Pixabay track 598427, source file `velariomusic-lofi-relaxing-598427.mp3`). Loop 87.697 s from 11 s, 4 s crossfade.
- Glow — Beautiful Lofi by ZephiraMusic (Pixabay track 603162, source file `zephiramusic-beautiful-lofi-603162.mp3`). Loop 101.829 s from 13 s, 4 s crossfade.
- Focus — Lofi Focus by ZephiraMusic (Pixabay track 606303, source file `zephiramusic-lofi-focus-606303.mp3`). Loop 86.155 s from 9 s, 4 s crossfade.

## Cinematic music, hymns and nature

Pixabay recordings adapted for narration with loudness balancing, circular crossfades and 250 ms decoding handles.

- Rising Hope — Inspiring Cinematic Music by Tunetank (Pixabay 409347). Loop 124 s, 5 s crossfade.
- The Ascent — Dramatic - Dramatic Music by The_Mountain (Pixabay 508006). Loop 153 s, 4 s crossfade.
- Day of Awe — Dramatic by NastelBom (Pixabay 647446). Loop 140 s, 6 s crossfade.
- In the Sweet By and By — In the Sweet By and By (Acoustic Hymn) by JesseQuinn (Pixabay 171396). Loop 99 s, 4 s crossfade.
- Jesus Paid It All — Jesus Paid It All by Overbrook (Pixabay 387257). Loop 208 s, 7 s crossfade.
- Garden Birdsong — Garden birdsong with Curlew by freesound_community (Pixabay 16937). Loop 160 s, 5 s crossfade.
- Night Crickets — Night Ambience by freesound_community (Pixabay 17064). Loop 174 s, 5 s crossfade.

- Thunderstorm — Loud Rolling Thunder With Gentle Rainfall by haruudu (Pixabay 422430). Loop 56 s, 1.25 s crossfade. The optional rain layer is separate from the recorded rainfall.
