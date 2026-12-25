"""Rebuild local editions from eBible.org/Scriptures/{id}_usfx.zip archives.
Pass their directory as argument. Include sil_machine-1.8.4*.whl (pip download
--no-deps sil-machine==1.8.4) there for the Russian/English verse crosswalk.
"""
import hashlib
import json
import re
import sys
import xml.etree.ElementTree as ET
from collections import defaultdict
from pathlib import Path
from zipfile import ZipFile

source = Path(sys.argv[1])
dest = Path(__file__).resolve().parents[1] / "assets/bibles"
index = json.loads((dest / "index.js").read_text().split("=", 1)[1].strip().rstrip(";"))
books = {b["code"]: b["name"] for b in index["books"]}
editions = {
    "NEN": ("swhonen", "sw", "Open Kiswahili Contemporary Version 2015"),
    "CUVS": ("cmn-cu89s", "zh-Hans", "新标点和合本 · Chinese Union Version (Simplified)"),
    "CUVT": ("cmn-cu89t", "zh-Hant", "新標點和合本 · Chinese Union Version (Traditional)"),
    "IRVHI": ("hin2017", "hi", "इंडियन रिवाइज्ड वर्जन · Hindi 2019"),
    "BMYO": ("yor", "yo", "Open Yoruba Contemporary Bible 2017"),
    "SRK": ("hausa", "ha", "Sabon Rai Don Kowa 2020"),
    "RUSV": ("russyn", "ru", "Синодальный перевод · Russian Synodal"),
}


def mappings(table, reverse=False):
    result = defaultdict(list)
    for line in table.splitlines():
        line = line.split("#")[0].strip()
        if "=" not in line or line[:3] not in books:
            continue
        def expand(side):
            b, c, start, end = re.fullmatch(r"(\w+) (\d+):(\d+)(?:-(\d+))?", side.strip()).groups()
            return [(b, int(c), n) for n in range(int(start), int(end or start)+1)]
        left, right = map(expand, line.split("="))
        if len(right) == 1: right *= len(left)
        if len(left) == 1: left *= len(right)
        assert len(left) == len(right), line
        for a, b in zip(left, right):
            if reverse:
                a, b = b, a
            result[a].append(b)
    return result


with ZipFile(next(source.glob("sil_machine-1.8.4*.whl"))) as wheel:
    def vrs(name):
        return wheel.read(f"machine/scripture/{name}.vrs.txt").decode("utf-8-sig")
    russian = mappings(vrs("rsc"))
    english = mappings(vrs("eng"), True)
    limits = {(line[:3], int(c)): int(n) for line in vrs("eng").splitlines()
              if line[:3] in books and "=" not in line
              for c, n in re.findall(r"(\d+):(\d+)", line)}


def align(ref):
    # The two tables use a common original-language numbering. Psalm
    # superscriptions numbered zero in English stay with the first verse.
    # Two verses that share a Hebrew address but are separate in both editions.
    if ref in {("NEH", 7, 68), ("ISA", 64, 1)}:
        return [ref]
    b, c, n = ref
    # This USFX edition includes extra material in Proverbs and combines
    # several verses which are distinct in the app's base text.
    if b == "PRO" and c == 13 and n >= 14:
        return [(b, c, n - 1)]
    if ref == ("2CO", 13, 13):
        return [(b, c, 14)]
    if ref == ("PSA", 86, 1):
        return [(b, 87, 1)]
    bridges = {("PSA", 12, 6): ("PSA", 13, 5), ("ACT", 19, 40): ref, ("2CO", 13, 12): ref}
    if ref in bridges:
        book, chapter, start = bridges[ref]
        return [(book, chapter, start), (book, chapter, start + 1)]
    targets = []
    for original in russian.get(ref, [ref]):
        for b, c, n in english.get(original, [original]):
            target = (b, c, max(1, n))
            if target not in targets:
                targets.append(target)
    valid = [t for t in targets if t[2] <= limits[t[:2]]]
    if len({t[:2] for t in valid}) > 1 and ref in valid:
        return [ref]  # Keep a cross-chapter bridge at its source address.
    return valid or targets


def verses(book, chinese):
    # USFX verse milestones can cross paragraphs, quotes and table cells.
    active = None
    chunks = []
    def walk(node):
        nonlocal active
        if node.tag in {"f", "x", "s", "figure", "cl", "rem"}:
            return
        if node.tag == "v":
            assert not active
            active = node.attrib["bcv"].rsplit(".", 1)[0] + "." + node.attrib["id"]
        elif node.tag == "ve":
            assert active
            text = re.sub(r"[\t\r\n ]+", " ", "".join(chunks)).strip()
            if chinese:
                text = re.sub(r"(?<=[^\x00-\x7f]) +(?=[^\x00-\x7f])", "", text)
            yield active, text
            chunks.clear()
            active = None
        elif active and node.tag in {"p", "q", "tc", "tr", "b"}:
            chunks.append(" ")
        if active and node.text:
            chunks.append(node.text)
        for child in node:
            yield from walk(child)
            if active and child.tail:
                chunks.append(child.tail)
    yield from walk(book)
    assert not active


def dump(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


names = {}
for code, (slug, lang, title) in editions.items():
    path = source / (slug + ".zip")
    with ZipFile(path) as archive:
        raw = archive.read(slug + "_usfx.xml")
        root = ET.fromstring(raw)
    by_id = {book.attrib["id"]: book for book in root.findall("book")}
    assert by_id.keys() == books.keys()
    names[lang] = [by_id[b].findtext("h").strip() for b in books]
    rows = defaultdict(dict)
    empty = []
    for b in books:
        for ref, text in verses(by_id[b], lang.startswith("zh")):
            if not text:
                empty.append(ref)
                continue
            book, chapter, number = ref.split(".")
            assert book == b
            ends = list(map(int, number.split("-")))
            targets = [(b, int(chapter), n) for n in range(ends[0], ends[-1]+1)]
            if code == "RUSV":
                targets = align(targets[0])
            for _, c, n in targets:
                key = f"{books[b]} {c}"
                row = rows[key].setdefault(n, {"n": n, "text": ""})
                row["text"] = (row["text"] + " " + text).strip()
                if len(targets) > 1:
                    assert targets[0][1] == targets[-1][1], ref
                    row["range"] = {"start": targets[0][2], "end": targets[-1][2]}
    for chapter in rows.values():
        for row in chapter.values():
            if "range" in row:
                # Keep any superscription joined to the first half of a bridge.
                row["text"] = chapter[row["range"]["start"]]["text"]
    chapters = {k: {"title": k, "verses": [v[n] for n in sorted(v)]} for k, v in rows.items()}
    assert len(chapters) == 1189, len(chapters)
    chapters = {key: chapters[key] for book in index["books"]
                for n in range(1, book["chapters"] + 1) for key in [f"{book['name']} {n}"]}
    data = dict(code=code, name=title, source=f"https://ebible.org/{slug}/",
                sourceSHA256=hashlib.sha256(raw).hexdigest(), chapters=chapters)
    (dest / (code + ".js")).write_text(f"window.BIGSCREEN_BIBLE_{code}={dump(data)};\n")
    assert not empty, (code, empty)
    index["versions"][code] = dict(name=title, source=data["source"], chapters=len(chapters),
                                   verses=sum(map(len, rows.values())))
    print(code, index["versions"][code]["verses"], "indexed verse positions")
(dest / "index.js").write_text("window.BIGSCREEN_BIBLE_INDEX=" +
                               json.dumps(index, ensure_ascii=False, indent=2) + ";\n")
(source / "names.json").write_text(dump(names))
