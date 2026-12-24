#!/usr/bin/env python3
"""Packs the readable source (everything in git except pictures, models and test results) into one JSON file that is shipped next to the game:
     python3 tools/pack_source.py OUT.json
   To get the project back:  python3 pack_source.py --unpack heatwave-source.json DIR   (or write each files[path] yourself),
   copy the game's assets/ folder (the files listed in assets/manifest.json) into DIR/public/assets, then  npm install  and  npx vite build."""
import json, os, subprocess, sys
SKIP = ('public/assets/', 'tests/results/')
if sys.argv[1] == '--unpack':
    d = json.load(open(sys.argv[2], encoding='utf-8'))
    for p, t in d['files'].items():
        q = os.path.normpath(os.path.join(sys.argv[3], p))
        assert q.startswith(os.path.normpath(sys.argv[3]) + os.sep), p
        os.makedirs(os.path.dirname(q), exist_ok=True); open(q, 'w', encoding='utf-8').write(t)
    print(len(d['files']), 'files'); sys.exit()
files, left = {}, []
for p in subprocess.run(['git', 'ls-files'], capture_output=True, text=True, check=True).stdout.splitlines():
    if p.startswith(SKIP): continue
    try: files[p] = open(p, encoding='utf-8').read()
    except (UnicodeDecodeError, FileNotFoundError): left.append(p)
head = subprocess.run(['git', 'log', '-1', '--format=%h %ad %s', '--date=short'], capture_output=True, text=True).stdout.strip()
doc = {'what': 'Readable source of HEATWAVE - Port Solana. Change this, not the built files in assets/. How: see AGENTS.md and tools/pack_source.py in "files".', 'commit': head, 'files': files}
os.makedirs(os.path.dirname(sys.argv[1]) or '.', exist_ok=True); json.dump(doc, open(sys.argv[1], 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
print(len(files), 'files', round(os.path.getsize(sys.argv[1]) / 1e6, 2), 'MB; not text:', left[:10])
