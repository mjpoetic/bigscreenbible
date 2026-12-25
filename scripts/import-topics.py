"""Run with the topic-scores.zip from https://www.openbible.info/topics/."""
import json
import re
import sys
import zipfile
from pathlib import Path

# Only approved labels enter the app, including on future data updates.
approved = Path(__file__).with_name('topic-labels.txt').read_text().splitlines()
codes = "Gen Exod Lev Num Deut Josh Judg Ruth 1Sam 2Sam 1Kgs 2Kgs 1Chr 2Chr Ezra Neh Esth Job Ps Prov Eccl Song Isa Jer Lam Ezek Dan Hos Joel Amos Obad Jonah Mic Nah Hab Zeph Hag Zech Mal Matt Mark Luke John Acts Rom 1Cor 2Cor Gal Eph Phil Col 1Thess 2Thess 1Tim 2Tim Titus Phlm Heb Jas 1Pet 2Pet 1John 2John 3John Jude Rev".split()
root = Path(__file__).resolve().parents[1]
books = re.findall(r'\["([^"]+)", \d+\]', (root/'assets/bible-app.js').read_text().split('const books =')[0])
assert len(books) == len(codes) == 66
names = dict(zip(codes, books))
labels = {s.lower().replace("’", ""): s[0].upper()+s[1:] for s in approved}
data = {}
with zipfile.ZipFile(sys.argv[1]) as archive:
    rows = archive.read('topic-scores.txt').decode().splitlines()
for row in rows[1:]:
    key, passage, score = row.split('\t')
    label = labels.get(key.strip())
    if not label:
        continue
    start, _, end = passage.partition('-')
    book, chapter, verse = start.split('.')
    if end and not end.startswith(f'{book}.{chapter}.'):
        continue
    ref = f'{names[book]} {chapter}:{verse}'
    if end:
        ref += '-' + end.split('.')[-1]
    data.setdefault(label, {})[ref] = int(score)
# Curated passages for an approved topic missing from the source.
data["Belonging"] = dict.fromkeys(['Ephesians 2:19-22', '1 Corinthians 12:12-13', 'Romans 12:4-5', 'Galatians 3:26-29', '1 Peter 2:9-10', 'John 1:12', 'Psalm 68:6', 'Romans 15:7'], 0)
ranked = {label: sorted(scores, key=scores.get, reverse=True) for label, scores in sorted(data.items())}
# Keep support-focused passages for crisis topics, independent of voting.
for label in ('Suicide', 'Thoughts of suicide', 'Self harm'):
    ranked[label] = ['Psalm 34:17-18', 'Isaiah 41:10', 'Psalm 147:3', 'Matthew 11:28']
print(len(ranked), sum(map(len, ranked.values())))
(root/'assets/topic-data.js').write_text('// Selected and reformatted from https://www.openbible.info/topics/ (CC BY 4.0)\nwindow.bibleTopics = '+json.dumps(ranked, indent=2)+';\n')
