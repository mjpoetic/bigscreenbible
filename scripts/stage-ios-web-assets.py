"""Copy Capacitor web assets into the iOS app without sync-generated copies."""

import re
import shutil
import sys
from pathlib import Path

source, destination, repo = map(Path, sys.argv[1:])
for required in ("index.html", "offline.html", "offline-bibles.json"):
    if not (source / required).is_file():
        sys.exit(f"Missing {required} in {source}. Run npm run cap:ios:live first.")


# Preserve the default piano, rain layer, waves and the three original loops.
# The three noise colors are generated on-device. Other sounds use the iOS cache.
ambient = Path("assets/audio/ambient")
built_in = {"peaceful-piano-leberch", "rain", "ocean", "still-waters", "first-light", "evening-stars"}


def ignored_files(directory, names):
    folder = Path(directory)
    authored_folder = repo / folder.relative_to(source)
    ignored = {".DS_Store"}
    if folder == source / ambient:
        ignored.update(name for name in names if name.endswith(".mp3"))
    for name in names:
        canonical = re.sub(r" \d+(\.[^.]+)$", r"\1", name)
        if (
            canonical != name
            and (folder / name).is_file()
            and (folder / canonical).is_file()
            and not (authored_folder / name).exists()
        ):
            ignored.add(name)
    return ignored


if destination.exists():
    shutil.rmtree(destination)
shutil.copytree(source, destination, ignore=ignored_files)

# Use the recordings matching this checkout even if the Capacitor tree is stale.
(destination / ambient).mkdir(parents=True, exist_ok=True)
for key in built_in:
    track = repo / ambient / (key + ".mp3")
    shutil.copy2(track, destination / ambient / track.name)
