# Big Screen Bible

A clean Bible web app that focuses on displaying Scripture for screens big and small as distraction-free as possible.

## Presenter Remote

On the display, sign in and open **Big Screen → Settings → Presenter Remote**. Keep both screens online.

- **Two monitors on one computer** — Choose **Open remote in new tab**, drag the new tab to the other monitor, then choose **Start presentation** in the original tab. The remote connects automatically.
- **Another browser, tab or device** — Choose **Start presentation** on the display. Sign in to the same account in the other browser, tab or device, open **Settings → Presenter Remote** and choose the display.

Closing the remote leaves Scripture on screen. **End session**, Escape or a double-tap on the display restores local controls. The live and private translation menus support search by name or abbreviation, recent versions and filtering by language.

Search privately or preview a bookmark, then choose **Present now** or add it to a queue. Named queues store references and translations on the controller for that account. Start an item with **Present** and **Next** will step through its pages and verses before advancing to the next item. Choose **Minimal** for large controls. **Blur** softens Scripture, **Clear** leaves just the background, and **Blackout** fades the screen to black. Tap **Restore** to reveal Scripture again.

Use **Audio Bible** on the remote to play narration on the display. Choose a narrator when available and adjust speed, pause, resume or stop. The display follows verses and pages. **Freeze** pauses playback and locks navigation until you unfreeze. Moving to another passage manually or ending the session stops narration. If the browser blocks playback, tap the display once and press Play on the remote again.

See [Supabase setup](SUPABASE_SETUP.md#presenter-remote) for channel policies. Run `npm run test:presentation` for display and authorization tests. For tab and browser tests, install Chromium once with `npx playwright-core install chromium --only-shell` and run `npm run test:presenter-browser`. The browser test simulates the authenticated channel locally.

## GitHub Pages

This project is a static site. To publish it with GitHub Pages:

1. Open the repository settings on GitHub.
2. Go to **Pages**.
3. Set the source to **Deploy from a branch**.
4. Choose the `main` branch and `/ (root)` folder.
5. Save the setting.

GitHub Pages will serve `index.html` from the repository root.

Before publishing an app-shell update, assign one release version so the in-app update checker and every first-party CSS/JavaScript URL move together:

```bash
npm run version:app -- 2026.07.18.2
```

The optional last argument sets the announcement priority. Choose it when versioning the release.

| Command | What readers see |
| --- | --- |
| `npm run version:app -- 2026.07.18.2` | Routine (default). Green Settings dot only. |
| `npm run version:app -- 2026.07.18.3 feature` | Blue dot and a toast for a significant feature, at most once per rolling 24 hours. |
| `npm run version:app -- 2026.07.18.4 critical` | Red dot and one toast for an urgent fix, bypassing the feature cooldown. |

The version script carries the latest feature and critical release IDs forward in `announcements`. Keep these in the manifest. The highest priority missing from the installed version determines the dot until the reader updates. A routine patch never reannounces an older release. Each toast offers the newest published version. Dismissal and automatic expiry both count as seen in that browser or app on that device. Readers can always update from Settings → App, Help & Legal → App updates.

Commit the resulting `app-version.json` and HTML changes with the release. Home Screen users can then check Settings → App updates, and a newly published version can refresh in place while preserving the active mode, passage, selected verses, and reading position.

Run `npm run check:app-version` before committing. GitHub Actions runs the same consistency check for pull requests and pushes to `main`, and fails when app-shell changes have no matching release version. If a device still shows older assets after a successful check, Settings → App updates offers a context-preserving **Refresh app** fallback.

## Mobile Apps

This project is set up with Capacitor so the same web app can be packaged for iOS and Android.

The production mobile apps use a hybrid/live-site shell. Capacitor loads `https://bigscreenbible.com` at runtime, while `webDir` remains configured as `www` so the generated bundle can stay in place as a fallback and for future offline work.

Website updates deployed to `https://bigscreenbible.com` appear in the iOS and Android apps without requiring App Store or Play Store updates. Changes to the native shell, Capacitor configuration, native permissions, bundled fallback files, store metadata, or platform code still require new App Store / Play Store releases.

Android's `BSBChrome` bridge lets inset-aware web pages draw edge-to-edge in every mode. `MainActivity` publishes measured status-bar, cutout, tappable navigation, and mandatory gesture insets as `--app-safe-area-*` CSS properties. Controls use these safe areas while backgrounds and scrolling surfaces extend behind transparent system bars. Three-button navigation reserves its actual occupied area; gesture navigation keeps only its required clearance. The keyboard still reduces the native viewport. Older pages retain native padding until they explicitly opt in. `SystemBars.insetsHandling` stays disabled to avoid duplicate insets. Publish the matching website changes and rebuild/reinstall Android to enable this behavior. Test Reader, Parallel, Games, and Big Screen in portrait and landscape with both navigation styles, keyboard open/closed, light/dark themes, and cutouts. Browser emulation does not prove physical device or foldable behavior.

Android printing uses the registered `BSBPrint` plugin and Android's system print dialog, including Save as PDF and installed print services. It prints the current document with the existing print stylesheet and passage/layout preferences. Older Android installs need a native rebuild/reinstall plus the matching web assets; `window.print()` is not a native Android fallback. Opening the print dialog is not confirmation that a physical printer completed the job.

The iOS and Android apps fall back to a bundled offline reader when there is no connection. If the live reader fails while a network is available, both offer Retry and Read Offline (with a 12-second startup timeout for stalled connections). Settings → Offline Bibles also opens that reader explicitly. BSB, KJV, WEB, ASV, BBE, YLT, NEN, CUVS, CUVT, IRVHI, BMYO, SRK and RUSV are included in full, so no first-run download is required. The Settings page shows installed sizes and the bundled edition. These files update with the native app and cannot be removed individually in this first release.

The mobile build generates `offline.html` without external CDN scripts or font dependencies, plus `offline-bibles.json` containing each Bible’s size and SHA-256. Inter and Literata are bundled under their included SIL Open Font Licenses. The Bibles are installed with the native app; this release does not have a separate download queue or downloadable licensed translations. AMP, CEV, ESV, NASB2020, NIV, NIRV, NKJV and NLT remain online-only and are never silently replaced by another translation. Remote Scripture/semantic searches and live Verse of the Day fetching are disabled in the offline reader; local Scripture search remains available.

The native bridge mirrors app-owned `lw_` storage between the live and local origins, including the active data owner and per-account snapshots. Authentication tokens and remembered account sessions are excluded. The mirror is written atomically to private device storage and excluded from backups. Offline reading preserves local notes, bookmarks, highlights and settings; account switching and authentication remain on the live origin. **Return online** preserves the passage and mode. The apps also check for a working connection when the reader opened automatically. Account-scoped offline changes are applied after the usual cloud merge, including removals, when the same account next syncs. If its session has expired, the changes remain in that account’s local snapshot until it signs in again.

Browser users can opt into Settings → Offline Bibles. The service worker falls back to the downloaded public reader and static Bible files on network failure. The download excludes remote Scripture responses and accounts. Browser storage can be cleared or evicted.

The seven international bundles are generated by `scripts/import-open-bibles.py` from the listed USFX archives. See `assets/bibles/credits.html` for sources, licenses and Russian verse numbering.

Offline reading is available in the iOS and Android apps. Existing users get the updated offline edition with the next native release. Android requires a WebView with document-start scripts and origin-scoped messaging. Publish the matching website changes before distributing the native builds. Validate a cold launch in airplane mode, all thirteen versions, Reader/Parallel/Big Screen, offline edits followed by reconnection, and account isolation on physical devices before store release. `npm run test:offline` checks the generated bundle, storage bridge and offline data guards after `npm run build:mobile`.

The web source still lives at the repository root for GitHub Pages. Mobile builds continue to copy the needed app files into the generated `www/` folder, then Capacitor syncs that bundle into the native projects. Do not remove this build/copy process until the fallback and offline strategy is intentionally replaced.

Common commands:

```bash
npm install
npm run build:mobile
npm run cap:sync
npm run cap:open:ios
npm run cap:open:android
```

The current bundle/application ID is `com.bigscreenbible.app`. Confirm this before App Store or Google Play submission, because store listings normally expect a stable reverse-domain identifier.

Capacitor 8 expects Node.js 22 or newer. iOS builds require Xcode, and Android builds require Android Studio with an Android SDK installed.

### Testing local changes on an iPhone

Run `npm run cap:ios:local` to build and sync the current files, switch the generated iOS configuration to the bundled app, and open Xcode. Connect and unlock your iPhone, select it as the run destination, and press Run. Complete any Trust or Developer Mode prompts shown by the phone or Xcode. This lets you test changes before publishing the website.

Local test builds cannot receive website updates. Settings → App updates identifies them as **Local test build** instead of reporting that the website is up to date. To restore live website updates, run `npm run cap:ios:live` (or `npm run cap:open:ios` to also open Xcode), then build and install the app on the phone once. Syncing the project alone does not change an app already installed on a device. Future website releases load through the live site; native changes still require a new installation.

Haptic feedback defaults to on in the native iOS and Android apps. The Haptic strength slider is available on supported iOS builds and Android devices that report vibration amplitude control. Android devices without amplitude control use standard Capacitor vibration feedback. Try navigation buttons, Settings switches, and sliders; use Settings → Sounds → Haptic feedback to disable it for this device. Big Screen also has the toggle under Settings → Presenting. Physical feedback must be checked on the target device; browser and simulator checks cannot verify its feel. Browser and Home Screen web apps do not receive this native feedback.

In the native iOS and Android apps, hold Scripture text for 400 ms to open the highlighter bar, then drag across verses to extend or shrink the selection. Release to keep the selection and use its tools. This works in Reader and Parallel, includes edge scrolling, and hands off to a two-finger pinch. Moving before the hold activates preserves ordinary scrolling. The same device-local haptic preference controls the hold confirmation and selection feedback.

Touch and hold the installed app's Home Screen icon for Reader Mode, Parallel Mode, Games, and Search. iOS supports four app quick actions; their template icons reuse the website's SVG glyphs. Search opens a focused, blurred-backdrop search popup in every mode. It uses the existing Scripture reference, phrase, and question search; results stay in the current reading mode, while searches from Games open Reader. Test each shortcut both after force-closing the app and while it is in the background. The scene delegate queues cold-launch actions until the web app finishes restoring its startup state. These actions require the updated native app and web assets together.

### Native iPhone push notifications

The native app uses APNs through Capacitor Push Notifications; Safari/Home Screen web apps continue using Web Push. Native push requires Apple Developer Program membership and a provisioning profile with Push Notifications enabled for `com.bigscreenbible.app`. A free Personal Team cannot provide that entitlement. The app distinguishes this limitation from browser notification support.

After enrollment, select the enrolled team in Xcode and refresh the signing profile. Create an APNs signing key for this app in the Apple Developer account, then add `APNS_KEY_ID`, `APNS_TEAM_ID`, and the full `.p8` contents as `APNS_PRIVATE_KEY` to Supabase Edge Function secrets. Keep the private key out of this repository and chat. The key must permit the development and production environments used by the builds. Debug uses the sandbox APNs endpoint; Release uses production.

The server upgrade is in `supabase/update-native-push.sql` (also included in `schema.sql`), with delivery in `supabase/functions/_shared/apns.ts`. Deploy both `push-subscriptions` and `send-push-notifications` with that shared module. The subscription endpoint reports `nativeEnabled` only when the three Apple secrets exist. Existing reminder scheduling, social notification preferences, and account unlinking apply to both transports. Only the server can read subscription tokens.

For Search/UI testing before enrollment, a Personal Team test build must omit the `aps-environment` entitlement, use the existing Personal Team provisioning profile, and set `BSB_NATIVE_PUSH_AVAILABLE=NO`. Notifications are explicitly unavailable in that build. Normal builds keep the push entitlement enabled. Validate actual notification permission, delivery, opening a notification, disabling notifications, and account sign-out on a push-enabled physical iPhone before release.

The local preparation command changes `ios/App/App/capacitor.config.json` only; the root production configuration stays pointed at the live website. Before a release, run `npm run cap:open:ios` to restore the live-site configuration. Do not commit or ship the temporary local configuration. Adding haptics requires installing the updated native build as well as publishing the updated web assets for live-site builds.

## Bible Texts

The bundled full-text translations live in `assets/bibles/` as JavaScript data bundles so the app works from GitHub Pages, a local preview server, or a direct `file://` browser open:

- KJV: King James Version
- BSB: Berean Standard Bible
- WEB: World English Bible
- ASV: American Standard Version (1901)
- BBE: Bible in Basic English
- YLT: Young's Literal Translation

The data bundles were generated from eBible.org USFX packages for [KJV](https://ebible.org/eng-kjv/), [WEB](https://ebible.org/engwebp/), and [ASV](https://ebible.org/eng-asv/). BBE was generated from the public-domain [eng-bbe.usfx.xml](https://github.com/seven1m/open-bibles/blob/master/eng-bbe.usfx.xml) file in the seven1m/open-bibles collection. BSB uses the [publisher’s third-printing text and USFM](https://berean.bible/downloads.htm).

YLT is imported from the [eBible.org YLT USFX package](https://ebible.org/Scriptures/engylt_usfx.zip), whose [rights notice confirms public-domain status](https://ebible.org/engylt/copyright.htm). The bundle includes all 66 books, 1,189 chapters, and 31,102 verses, preserving the source's wording, punctuation, and paragraph starts. To regenerate it, download and extract the package, then run `python3 scripts/import-ylt.py /path/to/engylt_usfx.xml`. The bundle records the source XML SHA-256 for reproducibility. This source has no Strong's tags, section headings, or red-letter annotations; YLT does not invent these metadata.

The bundled data also includes Strong's number mappings. KJV retains the word-level tags supplied by its source package. BSB uses phrase-level Hebrew and Greek alignments generated from the official BSB Translation Tables. WEB and ASV use those alignments for verses with matching wording and require corroboration from KJV tags for links in verses with differing wording. Links use exact offsets in the bundled verse text and ambiguous matches are omitted. Run `node scripts/audit-strong-alignments.mjs` to regenerate the WEB and ASV links, or add `--check` to verify them.

The Reader’s Original Languages panel uses the BSB alignments for the selected verse or verses in any translation. Open it from the verse actions, selection toolbar, or Cross references popup. Expand a phrase to see its Strong’s definition and find connected verses.

Paragraph layout support is data-driven. ESV paragraphing comes from the ESV passage API. The bundled public-domain/open translations can also use paragraph metadata when source files with paragraph markers are available.

Section heading support is data-driven too. Remote translations can return headings from their provider payloads, and bundled translations can use generated heading metadata from local USFM source markers such as `s1`, `r`, `d`, and `qa`.

Red-letter support is also data-driven. BSB, KJV, and WEB use their source USFM/USX `wj` annotations directly. BBE and ASV use translation-specific character ranges aligned from WEB's editorial boundaries, with explicit overrides for structurally unusual mixed-speaker verses. API.Bible translations preserve `wj` ranges when their provider text includes them, and YouVersion translations preserve `wj` spans from the provider's HTML passage format. Translations without source annotations or configured aligned metadata remain normal text.

Licensed remote translations are provider-based:

- ESV uses the Crossway ESV Supabase Edge Function.
- CEV, NKJV, and NLT use the API.Bible Supabase Edge Function.
- Publisher footnotes are supported for NLT, ESV, NIV 2011, NASB 2020, AMP, BSB, and WEB through verse-level buttons in Reader, Focus, and Parallel. Online versions fetch notes with the chapter; BSB and WEB use bundled source notes, including in the native offline reader. Notes remain separate from personal notes and from copied, shared, printed, presented, and simplified screen-reading Scripture text. Run `npm run test:footnotes` to check parsing and client metadata handling.
- NIV 2011 and NASB 2020 use the YouVersion Supabase Edge Function. API.Bible support remains available for rollback while its licenses remain active. See [migration and rollback](PROVIDER-MIGRATION.md).
- AMP and NIrV use the YouVersion Platform Supabase Edge Function. NIrV is identified in the version picker as an easy-reading choice for children and new readers.
- API keys remain Supabase secrets; the browser only calls the project Edge Functions.
- Provider copyright notices and API.Bible FUMS view tracking are included in the rendered experience.

BSB footnotes use the publisher’s USFM, and WEB footnotes use eBible.org USFM:

```bash
node scripts/build-footnote-metadata.mjs BSB=sources/bsb_usfm WEB=sources/engwebp_usfm
```

The generated `assets/bibles/footnotes.js` records source hashes and contains 4,854 BSB and 1,228 WEB notes. WEB has five note-only verse positions absent from its Scripture bundle; those notes appear at the preceding included verse with their original reference retained. The importer rejects other missing verse positions rather than silently assigning notes to a different verse.

Verse of the Day is fetched server-side from the VerseoftheDay.com / Heartlight RSS feed, cached once per Eastern calendar day in Supabase, and reduced to the item reference, verse text, and linked attribution. The bundled curated rotation remains the offline/failure fallback.

See `SUPABASE_SETUP.md` for secret names, deployment, caching, and API.Bible usage constraints.

To generate bundled paragraph metadata:

1. Download and unzip the listed USFM or USFX source packages:
   - [WEB formats](https://ebible.org/find/details.php?id=engwebp): `engwebp_usfm.zip` or `engwebp_usfx.zip`
   - [Official BSB downloads](https://berean.bible/downloads.htm): `bsb_usfm.zip`
   - [KJV formats](https://ebible.org/find/details.php?id=eng-kjv): `eng-kjv_usfm.zip` or `eng-kjv_usfx.zip`
   - [ASV formats](https://ebible.org/find/details.php?id=eng-asv): `eng-asv_usfm.zip` or `eng-asv_usfx.zip`
2. Put the unzipped source folders or files inside a local `sources/` folder. This folder is ignored by git.
3. Check the exact folder names:

   ```bash
   find sources -maxdepth 2 -type d | sort
   ```

4. Run the builder with the exact paths shown on your machine:

   ```bash
   node scripts/build-paragraph-metadata.mjs WEB=./sources/engwebp_usfm BSB=./sources/bsb_usfm KJV=./sources/eng-kjv_usfm ASV=./sources/eng-asv_usfm
   ```

The generated `assets/bibles/paragraphs.js` is safe to commit. The raw `sources/` files should stay local.

To generate bundled section heading metadata from USFM source markers:

```bash
node scripts/build-section-heading-metadata.mjs BSB=./sources/bsb_usfm
```

The generated `assets/bibles/headings.js` is safe to commit. It contains heading labels and verse attachment points, not duplicated Scripture text.

To regenerate bundled red-letter metadata from sources that include `wj` markers:

```bash
node scripts/build-red-letter-metadata.mjs WEB=./sources/engwebp_usfm KJV=./sources/eng-kjv_usfm BSB=./sources/bsb_usfm --derive=BBE:WEB,ASV:WEB
```

The generated `assets/bibles/red-letters.js` contains character ranges only; it does not duplicate Scripture text.

To update the BSB text and Strong’s mappings together, download `bsb.txt` and `bsb_tables.tsv` from the [official BSB downloads page](https://berean.bible/downloads.htm):

```bash
node scripts/build-bsb-text.mjs sources/bsb.txt sources/bsb_tables.tsv
npm run test:strongs
```

The importer checks that every bundled verse has publisher text and that any extra publisher rows are blank. It records the text file’s SHA-256 and validates the Strong’s alignment before replacing the bundle. For an edition update, regenerate the BSB metadata above from the matching publisher USFM and run `node extensions/raycast/scripts/bundle-scripture.mjs` and `npm run build:mobile`.

Cross references are bundled in `assets/crossrefs.js` from the [OpenBible.info Cross References](https://www.openbible.info/labs/cross-references/) dataset, credited under CC-BY.

Strong's dictionary lookup data is loaded from the [Open Scriptures Strong's dictionaries](https://github.com/openscriptures/strongs). Their browser dictionary files identify the JSON editions as Open Scriptures CC-BY-SA data derived from the public-domain Strong's dictionaries.

Hebrew Strong's popups additionally use local, per-book verse occurrences from OSHB/morphhb, pinned to `3d15126fb1ef74867fc1434be1942e837932691f`. Original work of the Open Scriptures Hebrew Bible available at https://github.com/openscriptures/morphhb. The lemma/morphology annotations are [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/); the underlying WLC text is public domain. See [the occurrence data documentation](assets/oshb/README.md) for import instructions, schema, attribution, and conservative alignment/versification limitations. Existing English mappings and the Strong's dictionaries are unchanged. Run `npm run test:hebrew` for import, grammar, matching, loading, and popup regressions.

## Copyright and Licensing

Big Screen Bible's original source code, interface, artwork, and original project content are © 2026 Big Screen Bible. All rights reserved. No open-source license is granted for those original materials unless expressly stated otherwise.

Scripture text, cross-reference data, dictionaries, fonts, and other third-party materials are excluded from that claim and remain subject to their respective copyrights, licenses, permissions, and attribution requirements. Translation-specific copyright notices displayed with licensed passages are part of the application and must be preserved.

See [COPYRIGHT.md](./COPYRIGHT.md) for the repository's copyright statement.

### Android generated build files

Android builds write generated files under `~/.gradle/bigscreenbible-builds/<checkout-key>/`, with separate directories for each module. This avoids recurring duplicate generated resources such as `values 2.xml` in the Documents checkout. Android Studio uses these paths automatically after Gradle sync. The debug APK is under `<checkout-key>/app/outputs/apk/debug/app-debug.apk`; `./gradlew installDebug` still installs it normally. Do not edit generated resource XML files or add them to Git.

## Shared links in native apps

Universal Links (iOS) and verified App Links (Android) handle HTTPS links on
`bigscreenbible.com`. The native launch queue accepts links both at startup and
while running, safely serializes URLs into JavaScript, and navigates inside the
app using the existing website routes. Query options, readable passage paths,
and fragments are retained. Only the canonical HTTPS origin is accepted.
Custom authentication callbacks remain separate. Navigation reloads the page;
unsaved transient UI is not retained, while persisted reader/account state stays
on the same origin. Browser fallback still works without an installed app.

Deployment requirements:

- Publish `.well-known/apple-app-site-association` and `.well-known/assetlinks.json`
  at the domain root. Keep `.nojekyll` so GitHub Pages includes the dot directory.
  Both endpoints must return HTTP 200 directly over HTTPS, with JSON content and
  no redirects. Verify the `application/json` Content-Type (especially the
  extensionless Apple file); configure the hosting/CDN response header if needed.
- Enable Associated Domains for Apple app `com.bigscreenbible.app` in team
  `8QY8QS9TH2`, refresh provisioning, and distribute a newly signed native build.
  The checked-in entitlement specifies `applinks:bigscreenbible.com`.
- The Android association includes the Play app-signing SHA-256 fingerprint
  copied from Play Console's Digital Asset Links JSON on November 7, 2026,
  plus the existing local development certificate. To find the current snippet,
  open **Protected with Play → Play Store protection → Show details →
  Manage Play app signing → Digital Asset Links JSON**. Use the Play app-signing
  certificate, not the upload certificate, and update the association after key
  changes. No Android release signing is configured in this checkout.
- After deploying the association file, recheck the domain in Play Console's
  Deep links page. On an Android 12+ device with the Play-installed app, run
  `adb shell pm verify-app-links --re-verify com.bigscreenbible.app`, wait for
  verification, then run `adb shell pm get-app-links com.bigscreenbible.app`.
  Confirm `bigscreenbible.com` is `verified` and open a passage link from another
  app. This association update does not require a new Android bundle.
- Only the canonical domain is claimed. If `www.bigscreenbible.com` is later
  claimed, it must independently serve the verification files without redirects
  and be added to both native allowlists and the web handler.

Run `npm run test:native-links`, `npm run test:sharing`, both quick-action tests,
then rebuild/sync the native shells. After deployment, test a root query link
and `/Proverbs3:5-6/KJV?mode=parallel` tapped in Messages/Notes on iOS and a
messaging app on Android, with the app terminated and already open. Verify the
passage, translation and mode. Also test no-app browser fallback and user browser
preferences. Typing a URL in Safari is not an equivalent Universal Link test.
For Android, use `adb shell pm verify-app-links --re-verify com.bigscreenbible.app`
then `adb shell pm get-app-links com.bigscreenbible.app`; the domain must report
`verified` before treating a normal URL-launch test as proof of association.

### Native Android push notifications

Android uses Firebase Cloud Messaging through Capacitor. See [ANDROID-PUSH-SETUP.md](ANDROID-PUSH-SETUP.md) for Firebase setup, server deployment, release build requirements, and physical-device verification.

## Direct area and passage links

Open `/reader`, `/parallel`, `/games`, or `/memorization` on
`https://bigscreenbible.com` to go straight to that area, bypassing the Verse of the Day startup preference.
Use `/verseoftheday` or `/vod` to open Verse of the Day directly.
Passage links support Reader and Parallel Study, for example
`/Pro3:5-6/reader` and `/Pro3:5-6/parallel`.
Mode prefixes also work (`/parallel/Pro3:5-6`), and a translation can be
included before the mode suffix (`/Pro3:5-6/KJV/parallel`).
Links without a mode keep the existing focused Reader passage view.

### Preview the Back to Bible guidance

Open `https://bigscreenbible.com/?mode=big&preview=bible-return` to replay the Big Screen return hint and animated halo, including on devices that have dismissed it. Reload the URL to replay it again. Preview dismissal lasts for that page load and does not change the normal saved dismissal preference. The guidance waits until the tour is finished or dismissed. Its message fades after five seconds while the halo remains until the user dismisses it or returns to Reader. Reduced-motion settings show a static halo.

## Raycast extension

The companion [Raycast extension](extensions/raycast/README.md) displays Scripture inside Raycast with six offline translations, copies text and links, and optionally opens the website. Source and local installation instructions are in `extensions/raycast`.
