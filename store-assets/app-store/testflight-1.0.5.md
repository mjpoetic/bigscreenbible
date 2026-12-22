# Big Screen Bible 1.0.5 (23)

## What to Test

On iOS 26 or later, run Show Bible Passage from Shortcuts. Try “Jn 3:16”, “First Corinthians chapter thirteen verses four through seven” and “Psalm twenty-three”. Try typing and dictation. Check that you get one Scripture card, then tap Open in Big Screen Bible and confirm the passage and translation match.

Run Show Verse of the Day and check that the verse appears once. If you use a shortcut that passes Scripture to another action, check that it still receives the text.

Play John 3 in the Audio Bible and lock your phone. Check the chapter and translation, then tap the artwork to view it full screen. Pause, resume, and let playback advance to John 4. Check the new title and progress bar. Repeat with KJV and a background sound. Check that the player clears when you close the Audio Bible.

Please include your iPhone model, iOS version, translation, narrator, and steps to reproduce any issue in TestFlight feedback. Screenshots are helpful.

## Release checklist for the team

- Confirm the live reader includes the chapter metadata changes from web version 2026.12.22.10 before testing. The signed app loads the live site.
- Confirm version and build availability in App Store Connect. Validate and upload through Xcode Organizer for both tester groups.
- Run the checks above internally on an iPhone, including seeking, playback speed changes, sleep timer expiry and audio interruptions. Check whether Siri speaks or displays extra text.
- Use the What to Test section for external testing after internal checks and any required beta review. Keep public release separate.
