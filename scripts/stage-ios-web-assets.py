"""Copy Capacitor web assets into the iOS app without sync-generated copies."""

import re
import shutil
import sys
from pathlib import Path

source, destination, repo = map(Path, sys.argv[1:])
for required in ("index.html", "offline.html", "offline-bibles.json"):
    if not (source / required).is_file():
        sys.exit(f"Missing {required} in {source}. Run npm run cap:ios:live first.")


def ignored_files(directory, names):
    folder = Path(directory)
    authored_folder = repo / folder.relative_to(source)
    ignored = {".DS_Store"}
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

# Live builds can use a newer native mixer than the last Capacitor web sync.
# Stage the matching recordings from this checkout, even with a stale public tree.
ambient = Path("assets/audio/ambient")
for track in (repo / ambient).glob("*.mp3"):
    (destination / ambient).mkdir(parents=True, exist_ok=True)
    shutil.copy2(track, destination / ambient / track.name)
