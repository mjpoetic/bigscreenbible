# Bundled fonts

The journal and prayer walls offer [Kalam](https://github.com/google/fonts/tree/main/ofl/kalam)
by Indian Type Foundry and [Caveat](https://github.com/google/fonts/tree/main/ofl/caveat)
by the Caveat Project Authors. See Kalam-OFL.txt and Caveat-OFL.txt.

Patrick Hand Regular by Patrick Wagesreiter is the default handwriting.
The unmodified [font and SIL Open Font License](https://github.com/google/fonts/tree/main/ofl/patrickhand)
are bundled for online and offline reading.

Cinzel Black (900), Latin WOFF2, is used for branding throughout the website
and native offline reader. It is declared in `assets/bible-app.css` and preloaded
by the main, About, Privacy, and Terms pages. Downloaded unmodified from the
Google Fonts CSS API on 2026-09-26; its SIL Open Font License is included.

- Cinzel: https://github.com/google/fonts/tree/main/ofl/cinzel

## Big Screen display fonts

Montserrat and Jost variable Latin WOFF2 files (normal and italic, weights
100–900) are bundled for instant online and offline rendering in Big Screen
Mode and Reader Mode. They are declared in `assets/bible-app.css` with Latin
`unicode-range` descriptors so Google Fonts still supplies extended character
sets when online. Downloaded unmodified from the Google Fonts CSS API on
2026-12-29; their SIL Open Font Licenses are included as `Montserrat-OFL.txt`
and `Jost-OFL.txt`.

- Montserrat: https://github.com/google/fonts/tree/main/ofl/montserrat
- Jost: https://github.com/google/fonts/tree/main/ofl/jost

## Offline default reading fonts

Inter (400/500/600/700) and Literata (400/600/700) are bundled for the native
fallback reader. Other selected families fall back to the application's existing
system font stack when unavailable offline.

Downloaded from the Google Fonts CSS API on 2026-09-23. The font files are
unmodified. Each family's SIL Open Font License is included alongside it.

- Inter: https://github.com/google/fonts/tree/main/ofl/inter
- Literata: https://github.com/google/fonts/tree/main/ofl/literata

`offline.css` is included only in the generated native `offline.html` page.

## OpenDyslexic

Regular, bold, italic, and bold italic WOFF2 files are bundled for the website
and offline reader. Downloaded unmodified from the official repository on
2026-10-31; the SIL Open Font License is included as `opendyslexic-OFL.txt`.

- https://github.com/antijingoist/opendyslexic

Lexend is loaded through Google Fonts on the website.
