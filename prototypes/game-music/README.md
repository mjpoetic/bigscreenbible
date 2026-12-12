# Big Screen Bible Sound Library

Open Sound Library from the Admin Dashboard after signing in as a moderator and verifying your authenticator. The library plays the production game soundtracks, result cues, and ambient audio from `assets/audio`. The effects are standalone Web Audio previews using the corresponding site cues as reference.

Run `npm run audio:auditions` to regenerate the Victory Fanfare audition. The generator requires `ffmpeg` with the `libmp3lame` encoder. The cue is synthesized without third-party recordings.

- **To God Be the Glory** uses the opening of [W. Howard Doane’s public-domain tune](https://hymnary.org/tune/to_god_be_the_glory_doane).
- **Doxology** uses the opening of [Old Hundredth](https://hymnary.org/tune/old_hundredth_bourgeois).
- **Victory Fanfare** is an original gospel-style cue. [Victory in Jesus](https://hymnary.org/hymn/CCLI2024/93) carries a renewed copyright.

The two hymns are part of the game celebration rotation. The library previews the same files the game plays.
