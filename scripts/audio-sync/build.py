"""Build the Armenta track map from local recognition output. Never fetch media."""
import argparse
import json
from pathlib import Path
from align import align
from manifest import write_manifest

HERE = Path(__file__).resolve().parent
ASSETS = HERE.parents[1] / "assets"


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("work", type=Path)
    parser.add_argument("--review", action="store_true", help="Report issues without writing a production manifest")
    args = parser.parse_args()
    source = (ASSETS / "bibles/KJV.js").read_text().split("=", 1)[1].strip().rstrip(";")
    text = {ref: [v["text"] for v in c["verses"]] for ref, c in json.loads(source)["chapters"].items()}
    refs = list(text)
    starts = json.loads((HERE / "armenta-tracks.json").read_text())
    corrections = json.loads((HERE / "armenta-corrections.json").read_text())
    boundaries = [refs.index(ref) for ref in starts] + [len(refs)]
    rows, report, errors = {}, [], []
    supplements = json.loads((HERE / "supplements.json").read_text())
    replaced = {ref for item in supplements.values() for ref in item["use"]}
    tracks = [(i, refs[a:b]) for i, (a, b) in enumerate(zip(boundaries, boundaries[1:]), 1)]
    tracks += [(key, refs[refs.index(item["first"]):refs.index(item["last"])+1])
               for key, item in supplements.items()]
    for track, group in tracks:
        extra = track in supplements
        fixes = {} if extra else corrections
        group = [ref for ref in group if ref not in fixes]
        path = args.work / (f"extra/{track}.json" if extra else f"bible_{track:03}.json")
        if args.review and not path.exists():
            continue
        recording = json.loads(path.read_text())
        cuts, notes = align({ref: text[ref] for ref in group}, recording, fixes)
        report.extend(notes)
        prev = 0
        for ref in group:
            if extra and ref not in supplements[track]["use"]:
                continue
            if not extra and ref in replaced:
                continue
            times = cuts[ref]
            valid = [t for t in times if t is not None]
            if len(times) != len(text[ref])+1 or not times[0] or not times[-1] or times[0] < prev or times[-1] > recording[0]:
                errors.append(f"{track} {ref} invalid boundary after {prev}: {times[0]} to {times[-1]}")
            prev = times[-1] or prev
            if any(x >= y for x, y in zip(valid, valid[1:])):
                errors.append(f"{ref} out of order")
            for n, start in enumerate(times[:-1], 1):
                if start is None:
                    if f"{ref}:{n}" not in fixes:
                        errors.append(f"{ref}:{n} missing match")
                    continue
                if times[n] is None:
                    continue
                rate = (times[n]-start)/(len(text[ref][n-1].split())+2)
                if rate < .16 or rate > 1.1:
                    report.append([ref, 'rate', n, round(rate, 2), text[ref][n-1][:50]])
            rows[ref] = [track, *times]
    (args.work / "report.json").write_text(json.dumps(report))
    (args.work / "map.json").write_text(json.dumps(rows))
    print(f"{len(rows)} chapters, {len(errors)} issues")
    for error in errors:
        print(error)
    if not args.review:
        if errors or set(rows) != set(refs):
            raise SystemExit("Resolve timing issues before publishing")
        write_manifest({ref: rows[ref] for ref in refs}, ASSETS / "kjv-audio.js", supplements)


if __name__ == "__main__":
    main()
